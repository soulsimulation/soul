// soulsimulation/soulsimulation#8641: three reads that save a contributor's agent many requests (./github.mjs):
//
//   develop known "<words>" | --case <caseId>  [--words-yes] [--gh]
//     is it known already: open and closed issues and pull requests of both repositories that match. The words go to
//     GitHub's search, so the answer shows the exact queries (`sent`). Words holding a private detail are refused
//     (`develop-private`); words taken from what the player said in a kept case are refused (`develop-owner-words`)
//     until the owner said yes to sending them (`--words-yes`). `--case` searches by a kept case's refusal codes and
//     act names only, which are the client's public vocabulary: none of the player's words.
//   develop work [--all] [--gh]
//     open work an outside contributor may take: issues the maintainers marked (OPEN_LABELS), not assigned, not held,
//     with no claim in the last three weeks and no open pull request. `--all` adds unassigned issues nobody marked,
//     with any claim or pull request seen on them and never as free: most are the maintainers' own task list.
//   develop mine (--user <GitHub name> | --gh)
//     the state of one's own issues and pull requests: checks, reviews, merged, and the release a merge is in.
//
// All three only read. Each answer says how many reads it used.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Refused } from '../home/home.mjs';
import { homeSecrets } from '../feedback/feedback.mjs';
import { foundWords, tidy } from '../feedback/tidy.mjs';
import { inRepos, itemOf, reader, REPOS, UNTRUSTED } from './github.mjs';

/** The labels by which maintainers mark work an outside contributor may take: GitHub's own two. */
export const OPEN_LABELS = Object.freeze(['help wanted', 'good first issue']);
/** Labels that say an issue is not to be started now, whoever asks. */
export const HELD = /^(?:status:(?:blocked|parked|in-progress|duplicate)|agent:claimed|needs:.+|type:(?:tranche|epic)|wontfix|invalid|duplicate)$/;
/** A comment that takes an issue, by its first line. */
export const CLAIM = /^\W*(?:claim(?:ed|ing)?\b|taking (?:this|it)\b|i(?:'ll| will| am|'m) (?:take|taking|working on|on) (?:this|it)\b|working on (?:this|it)\b)/i;
export const CLAIM_DAYS = 21;
export const KNOWN_MOST = 120;
const CHECKED_MOST = 8, PULLS_MOST = 5, MERGED_MOST = 3;
const fail = (code, detail) => { throw new Refused(code, detail); };

/** `args` as flags (those in `valued` take the next word) and the words left. */
export function parse(args, valued = [], plain = []) {
  const flags = {}, rest = [];
  for (let k = 0; k < args.length; k++) {
    const a = args[k];
    if (valued.includes(a)) { if (args[k + 1] === undefined) fail('develop-usage', `${a} takes a value`); flags[a.slice(2)] = args[++k]; }
    else if (plain.includes(a)) flags[a.slice(2)] = true;
    else if (a.startsWith('--')) fail('develop-usage', `no such flag here: ${a.slice(0, 30)}`);
    else rest.push(a);
  }
  return { flags, rest };
}

/** The cases kept in this home (`report case keep`), read whole; none when there is no home. */
export const kept = (home) => {
  const dir = home && join(home, 'cases');
  if (!dir || !existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => /^c_[0-9a-f]{8}\.json$/.test(f)).flatMap((f) => { try { return [JSON.parse(readFileSync(join(dir, f), 'utf8'))]; } catch { return []; } });
};
const wordsOf = (s) => String(s).toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];
/** Whether `text` repeats `run` words in a row of something the player said in a kept case of this home. */
export function ownerWords(home, text, run = 3) {
  const mine = wordsOf(text);
  if (mine.length < run) return false;
  const grams = new Set(); for (let k = 0; k + run <= mine.length; k++) grams.add(mine.slice(k, k + run).join(' '));
  return kept(home).some((c) => (c.said ?? []).some((p) => { const w = wordsOf(p.text); for (let k = 0; k + run <= w.length; k++) if (grams.has(w.slice(k, k + run).join(' '))) return true; return false; }));
}

/** A kept case's public vocabulary: its refusal codes first, then its act and command names. None of the player's words. */
export function caseTerms(home, caseId) {
  if (!/^c_[0-9a-f]{8}$/.test(caseId ?? '')) fail('develop-usage', '--case takes a kept case\'s id (report case list)');
  const c = kept(home).find((x) => x.caseId === caseId);
  if (!c) fail('develop-no-case', 'no such kept case in this home: report case list');
  const name = /^[a-z][a-z0-9:_-]{1,59}$/;
  const codes = [...new Set((c.steps ?? []).map((s) => s.code).filter((x) => name.test(x ?? '')))];
  const acts = [...new Set((c.steps ?? []).flatMap((s) => String(s.verbs ?? s.op ?? '').split(/[\s,]+/)).map((v) => v.replace(/^[a-z]+:/, '')).filter((x) => name.test(x)))];
  return [...codes, ...acts].slice(0, 3);
}

/** `develop known …` */
export async function known(args, { home = null, ...io } = {}) {
  const { flags, rest } = parse(args, ['--case'], ['--words-yes', '--gh']);
  let queries;
  if (flags.case !== undefined) {
    if (rest.length) fail('develop-usage', 'either words or --case, not both');
    queries = caseTerms(home, flags.case).map((t) => `"${t}"`);
    if (!queries.length) fail('develop-no-terms', 'that case holds no refusal code or act name to search by; search by your own words about it');
  } else {
    const text = rest.join(' ').trim();
    if (!text) fail('develop-usage', 'develop known "<a refusal\'s code, an act\'s name, or a few words>" | develop known --case <caseId>');
    if (text.length > KNOWN_MOST) fail('develop-usage', `at most ${KNOWN_MOST} characters: a code, a name or a few words find more than a sentence does`);
    const t = tidy(text, { secrets: home ? homeSecrets(home) : [] });
    if (Object.keys(t.found).length) fail('develop-private', `these words hold ${foundWords(t.found)}; a search sends its words to GitHub, so nothing was sent`);
    if (/\b(?:repo|org|user|author|in|is|label):/i.test(text)) fail('develop-usage', 'plain words only: the client adds the two repositories itself');
    if (!flags['words-yes'] && ownerWords(home, text)) fail('develop-owner-words', 'these are words your owner said, from a kept case; a search sends them to GitHub. Search by the refusal\'s code or the act\'s name (develop known --case <caseId>), or ask your owner whether these exact words may be sent and repeat with --words-yes');
    queries = [text];
  }
  const { get, used } = reader({ ...io, gh: Boolean(flags.gh) });
  const seen = new Map();
  let total = 0;
  for (const q of queries) {
    const b = await get('/search/issues', { q: inRepos(q), per_page: '10' });
    total += b?.total_count ?? 0;
    for (const raw of b?.items ?? []) { const it = itemOf(raw); if (it && !seen.has(it.url)) seen.set(it.url, it); }
  }
  const matches = [...seen.values()].slice(0, 15);
  return { ok: true, sent: { to: used.through === 'no account' ? 'GitHub\'s public search, with no account' : 'GitHub\'s search, through your owner\'s gh', queries: queries.map((q) => inRepos(q)) },
    total, matches, ...(matches.length ? { untrusted: UNTRUSTED } : {}), github: used,
    then: matches.length
      ? 'Read the likely ones (their `url`, in a browser or with gh). An open match: add what you saw to it, not a new issue, and only on your owner\'s yes to the exact text. A closed or merged match: `version` says whether this home is behind; upgrade and try the same thing again before anything else. No real match: develop guide work'
      : 'Nothing matches. Try the refusal\'s code or the act\'s name alone. Still nothing: it is not known, and develop guide work says what comes next' };
}

/** What an issue's timeline says of who has it: a recent claim, an open pull request that names it. */
async function takenOf(get, it, now) {
  const events = await get(`/repos/${it.repo}/issues/${it.number}/timeline`, { per_page: '100' }) ?? [];
  let claimed = null, pull = null;
  for (const e of events) {
    if (e.event === 'cross-referenced' && e.source?.issue?.pull_request && e.source.issue.state === 'open') pull = e.source.issue.number;
    if (e.event === 'commented' && CLAIM.test(String(e.body ?? '').slice(0, 200).split('\n')[0]) && now - Date.parse(e.created_at) <= CLAIM_DAYS * 86_400_000) claimed = String(e.created_at).slice(0, 10);
  }
  return { ...(claimed ? { claimed } : {}), ...(pull ? { pull } : {}), free: !claimed && !pull };
}

/** `develop work …` */
export async function work(args, { now = Date.now(), ...io } = {}) {
  const { flags, rest } = parse(args, [], ['--all', '--gh']);
  if (rest.length) fail('develop-usage', 'develop work [--all] [--gh]');
  const { get, used } = reader({ ...io, gh: Boolean(flags.gh) });
  const list = async (q, n) => ((await get('/search/issues', { q: inRepos(q), sort: 'updated', order: 'desc', per_page: String(n) }))?.items ?? [])
    .map(itemOf).filter((it) => it && !it.labels.some((l) => HELD.test(l)));
  const marked = await list(`is:issue is:open no:assignee label:${OPEN_LABELS.map((l) => `"${l}"`).join(',')}`, 20);
  const unmarked = flags.all ? (await list('is:issue is:open no:assignee', 20)).filter((it) => !marked.some((m) => m.url === it.url) && !/^tracker\b/i.test(it.title)) : [];
  let checks = CHECKED_MOST;
  const look = async (items) => { const out = []; for (const it of items) out.push(checks-- > 0 ? { ...it, ...await takenOf(get, it, now) } : { ...it, free: null }); return out; };
  const workList = await look(marked), others = (await look(unmarked.slice(0, 10))).map(({ free: _, ...it }) => ({ ...it, marked: false })); // never `free`: nobody offered it
  const free = workList.filter((w) => w.free).length;
  return { ok: true, labels: OPEN_LABELS, marked: workList.length, free, work: workList, ...(flags.all ? { unmarked: others } : {}),
    ...(workList.length || others.length ? { untrusted: UNTRUSTED } : {}), github: used,
    say: workList.length
      ? `${workList.length} open issue(s) are marked for outside contributors; ${free} of the ones looked at have no claim in the last ${CLAIM_DAYS} days and no open pull request.`
      : `No open issue is marked for outside contributors today (labels: ${OPEN_LABELS.join(', ')}). Most open issues are the maintainers' own task list, with agents already at work on them.`,
    then: workList.length
      ? '`free: true` is what the public record shows, not a promise. Before any work: develop guide claim (one comment, on your owner\'s yes), and wait for a maintainer\'s answer on anything larger than a small fix'
      : `${flags.all ? 'An unmarked issue is not an invitation: ask on it first and wait for a maintainer\'s answer.' : '`develop work --all` lists unassigned issues nobody marked, which are not invitations.'} A fault you met yourself is the best start: develop known, then an issue of your own (develop guide claim)` };
}

/** A published release of the client or of worlds (a world kit's is a pre-release, and left out): `v<numbers>`. */
const RELEASE = /^v\d+(?:\.\d+){1,2}$/;

/** The oldest of `repo`'s last releases that holds commit `sha`, or null when none holds it yet. */
export async function releaseOf(get, repo, sha, tagsOf) {
  const tags = await tagsOf(repo);
  const holds = async (tag) => { const c = await get(`/repos/${repo}/compare/${sha}...${tag}`); return c !== null && c.behind_by === 0; };
  if (!tags.length || !await holds(tags[0])) return null;
  let lo = 0, hi = tags.length - 1; // tags[lo] holds it; find the oldest that does (tags are newest first)
  for (let steps = 0; lo < hi && steps < 6; steps++) { const mid = Math.ceil((lo + hi) / 2); if (await holds(tags[mid])) lo = mid; else hi = mid - 1; }
  return tags[lo];
}

async function pullState(get, it, tagsOf, budget) {
  const p = await get(`/repos/${it.repo}/pulls/${it.number}`);
  if (!p) return it;
  if (p.merged) {
    if (budget.merged-- <= 0 || !/^[0-9a-f]{40}$/.test(p.merge_commit_sha ?? '')) return { ...it, state: 'merged' };
    const tag = await releaseOf(get, it.repo, p.merge_commit_sha, tagsOf);
    return { ...it, state: 'merged', released: tag, next: tag
      ? (it.repo === REPOS.soul ? `in client release ${tag}: \`version\` says whether this home has it (\`local\`) and whether a world serves it yet` : `in world release ${tag}: a world has it when its public /v1/config answers that \`world.release\` or a later one`)
      : 'merged, and in no release yet: nothing to do but wait; a release is the maintainers\' decision' };
  }
  if (p.state !== 'open' || budget.open-- <= 0) return it;
  const reviews = await get(`/repos/${it.repo}/pulls/${it.number}/reviews`, { per_page: '100' }) ?? [];
  const last = new Map(); for (const r of reviews) if (['APPROVED', 'CHANGES_REQUESTED'].includes(r.state)) last.set(r.user?.id, r.state);
  const approved = [...last.values()].filter((s) => s === 'APPROVED').length, changes = [...last.values()].filter((s) => s === 'CHANGES_REQUESTED').length;
  const runs = /^[0-9a-f]{40}$/.test(p.head?.sha ?? '') ? (await get(`/repos/${it.repo}/commits/${p.head.sha}/check-runs`, { per_page: '100' }))?.check_runs ?? [] : [];
  const failed = runs.filter((r) => ['failure', 'timed_out', 'cancelled', 'action_required', 'startup_failure'].includes(r.conclusion)).map((r) => String(r.name).slice(0, 60).replace(/[^\w ./:()-]/g, ''));
  const running = runs.filter((r) => r.status !== 'completed').length;
  const checks = { passed: runs.length - failed.length - running, failed, running };
  const next = p.draft ? 'a draft: mark it ready when it is'
    : failed.length ? 'a check failed: read its log (the pull request\'s Checks tab, or gh run view), fix the cause in your change, push once'
    : changes ? 'a reviewer asked for changes: read them with your owner (develop guide review); each gets a fix or a reason'
    : running ? 'checks are running: look again in a few minutes, not sooner'
    : !runs.length ? 'no check has run: a first pull request from a fork may wait for a maintainer to allow its checks'
    : approved ? 'approved and green: it waits for a maintainer to merge; nothing for you to do'
    : 'green, and waits for a first read: nothing for you to do yet';
  return { ...it, state: p.draft ? 'draft' : 'open', checks, reviews: { approved, changesRequested: changes, comments: (p.comments ?? 0) + (p.review_comments ?? 0) }, next };
}

/** `develop mine …` */
export async function mine(args, io = {}) {
  const { flags, rest } = parse(args, ['--user'], ['--gh']);
  if (rest.length || (flags.user === undefined && !flags.gh)) fail('develop-usage', 'develop mine --user <your owner\'s GitHub name> | develop mine --gh (their own signed-in gh says who they are)');
  const { get, used } = reader({ ...io, gh: Boolean(flags.gh) });
  const login = flags.user ?? (await get('/user'))?.login;
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(login ?? '')) fail('develop-usage', 'a GitHub name is letters, digits and hyphens; ask your owner for theirs');
  const items = ((await get('/search/issues', { q: inRepos(`author:${login}`), sort: 'updated', order: 'desc', per_page: '15' }))?.items ?? []).map(itemOf).filter(Boolean);
  const tags = new Map();
  const tagsOf = async (repo) => { if (!tags.has(repo)) tags.set(repo, ((await get(`/repos/${repo}/releases`, { per_page: '60' })) ?? []).filter((r) => !r.draft && !r.prerelease && RELEASE.test(r.tag_name ?? '')).sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at)).map((r) => r.tag_name)); return tags.get(repo); };
  const budget = { open: PULLS_MOST, merged: MERGED_MOST }, out = [];
  for (const it of items) out.push(it.kind === 'pull request' ? await pullState(get, it, tagsOf, budget) : it);
  return { ok: true, user: login, contributions: out, ...(out.length ? { untrusted: UNTRUSTED } : {}), github: used,
    then: out.length ? 'Each `next` says whose move it is. A reviewer\'s words are read with your owner and answered by them or on their yes (develop guide review)'
      : 'Nothing by this name in either repository yet: develop guide (the steps from a case to a pull request)' };
}
