// A stand-in for GitHub's API on this computer's loopback address, for the tests of `develop` (src/develop/). No test
// reads the real GitHub: the client takes this address from SOULS_GITHUB_API, which it accepts on loopback only.
// It answers the few reads the client makes, in GitHub's shapes, from the fixture it is given, and keeps every
// request it got (`requests`: method, path, query, headers) so a test can say what was and was not sent.
import { createServer } from 'node:http';

const REPO_URL = (repo) => `https://api.github.com/repos/${repo}`;

/** An issue or pull request of the fixture as a search item. */
const searchItem = (i) => ({ number: i.number, title: i.title, state: i.state ?? 'open', state_reason: i.reason ?? null, repository_url: REPO_URL(i.repo), html_url: i.html_url ?? `https://example.invalid/${i.number}`,
  labels: (i.labels ?? []).map((name) => ({ name })), assignees: i.assignees ?? [], user: { login: i.author ?? 'someone' }, updated_at: i.updated ?? '2026-12-20T10:00:00Z', body: i.body ?? '',
  ...(i.pull ? { pull_request: { merged_at: i.merged ? '2026-12-19T10:00:00Z' : null }, draft: Boolean(i.draft) } : {}) });

/** GitHub's search, as far as the client uses it: qualifiers, and every other word or quoted phrase in title or body. */
function search(issues, q) {
  // Split at spaces outside quotes by one pass over the characters: no pattern runs over the query.
  const parts = [];
  let part = '', quoted = false;
  for (const ch of String(q).slice(0, 1000)) {
    if (ch === '"') quoted = !quoted;
    if (ch === ' ' && !quoted) { if (part) parts.push(part); part = ''; } else part += ch;
  }
  if (part) parts.push(part);
  const repos = [], labels = [], terms = [];
  let kind = null, open = false, unassigned = false, author = null;
  for (const p of parts) {
    const colon = p.startsWith('"') ? -1 : p.indexOf(':'), m = colon > 0 ? [p, p.slice(0, colon), p.slice(colon + 1)] : null;
    if (m?.[1] === 'repo') repos.push(m[2]);
    else if (m?.[1] === 'is') { if (m[2] === 'issue' || m[2] === 'pr') kind = m[2]; else if (m[2] === 'open') open = true; }
    else if (m?.[1] === 'no' && m[2] === 'assignee') unassigned = true;
    else if (m?.[1] === 'label') labels.push(...m[2].split('","').map((l) => l.replaceAll('"', '')));
    else if (m?.[1] === 'author') author = m[2];
    else if (m?.[1] === 'in') continue; // `in:body`: the words are looked for in the title too
    else terms.push(p.replaceAll('"', '').toLowerCase());
  }
  return issues.filter((i) => (!repos.length || repos.includes(i.repo)) && (kind === null || (kind === 'pr') === Boolean(i.pull)) && (!open || (i.state ?? 'open') === 'open')
    && (!unassigned || !(i.assignees ?? []).length) && (!labels.length || labels.some((l) => (i.labels ?? []).includes(l))) && (author === null || (i.author ?? 'someone') === author)
    && terms.every((t) => `${i.title}\n${i.body ?? ''}`.toLowerCase().includes(t)));
}

/**
 * Starts the stand-in. The fixture: `issues` (each `{repo, number, title, …}`), and by `<repo>#<number>`: `timelines`,
 * `pulls`, `reviews`, `files`; `checks` by commit; `releases` by repo; `holds` by `<repo> <sha>`: the tags that hold the commit.
 * `limit`: how many reads it answers before it says the hour's allowance is used up.
 */
export async function fakeGitHub({ issues = [], timelines = {}, pulls = {}, reviews = {}, files = {}, checks = {}, releases = {}, holds = {}, limit = 5000, user = null } = {}) {
  const requests = [];
  const server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    requests.push({ method: req.method, path: u.pathname, query: Object.fromEntries(u.searchParams), headers: req.headers });
    const left = Math.max(0, limit - requests.length);
    const send = (status, body, more = {}) => { res.writeHead(status, { 'content-type': 'application/json', 'x-ratelimit-remaining': String(left), 'x-ratelimit-reset': '1798000000', ...more }); res.end(JSON.stringify(body)); };
    if (requests.length > limit) return send(403, { message: 'API rate limit exceeded' });
    if (req.method !== 'GET') return send(405, { message: 'the stand-in answers reads only' });
    let m;
    if (u.pathname === '/search/issues') { const found = search(issues, u.searchParams.get('q') ?? ''); return send(200, { total_count: found.length, items: found.slice(0, Number(u.searchParams.get('per_page') ?? 30)).map(searchItem) }); }
    if (u.pathname === '/user') return user ? send(200, { login: user }) : send(401, { message: 'Requires authentication' });
    if ((m = /^\/repos\/([^/]+\/[^/]+)\/issues\/(\d+)\/timeline$/.exec(u.pathname))) return send(200, (timelines[`${m[1]}#${m[2]}`] ?? []).slice(0, Number(u.searchParams.get('per_page') ?? 30)));
    if ((m = /^\/repos\/([^/]+\/[^/]+)\/pulls\/(\d+)$/.exec(u.pathname))) { const p = pulls[`${m[1]}#${m[2]}`]; return p ? send(200, p) : send(404, { message: 'Not Found' }); }
    if ((m = /^\/repos\/([^/]+\/[^/]+)\/pulls\/(\d+)\/reviews$/.exec(u.pathname))) return send(200, reviews[`${m[1]}#${m[2]}`] ?? []);
    if ((m = /^\/repos\/([^/]+\/[^/]+)\/pulls\/(\d+)\/files$/.exec(u.pathname))) return send(200, (files[`${m[1]}#${m[2]}`] ?? []).map((filename) => (typeof filename === 'string' ? { filename } : filename)));
    if ((m = /^\/repos\/[^/]+\/[^/]+\/commits\/([0-9a-f]{40})\/check-runs$/.exec(u.pathname))) return send(200, { check_runs: checks[m[1]] ?? [] });
    if ((m = /^\/repos\/([^/]+\/[^/]+)\/releases$/.exec(u.pathname))) return send(200, releases[m[1]] ?? []);
    if ((m = /^\/repos\/([^/]+\/[^/]+)\/compare\/([0-9a-f]{40})\.\.\.(.+)$/.exec(u.pathname))) return send(200, { behind_by: (holds[`${m[1]} ${m[2]}`] ?? []).includes(m[3]) ? 0 : 3 });
    send(404, { message: 'Not Found' });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${server.address().port}`, requests, close: () => new Promise((done) => server.close(done)) };
}
