// soulsimulation/soulsimulation#8641: three reads that save a contributor's agent many requests (./github.mjs):
//
//   develop known "<words>" | --case <caseId>  [--words-yes] [--gh]  [--send <code>]
//     is it known already: open and closed issues and pull requests of both repositories that match. A search's
//     words leave this computer, so it is two steps. The first sends nothing: it prints the exact queries it would
//     send and where (`wouldSend`), what it left out of them and why (`leftOut`), and the command that sends them.
//     The second is the same command with `--send <code>`, the code being the start of the queries' hash: other
//     words, another code, nothing sent. What may be in a search is decided by the one rule in ./private.mjs, read
//     strictly: this computer's account or host, this home's Souls and worlds (ids, own names, display names), and any
//     Soul or world id are left out and counted; a file path or a private detail in what remains refuses the search
//     (`develop-private`); words the player said in a kept case (four in a row, or any two of them) refuse it
//     (`develop-owner-words`) until the owner said yes to sending them (`--words-yes`). `--case` searches by a kept
//     case's refusal codes and the names of the common acts (`souls:`) only, under the same rule: none of the
//     player's words, and no act a world named itself.
//   develop known --file <path>... [--world] [--gh] [--send <code>]
//     is someone changing one of those files: the open pull requests of the client's repository (`--world`: of the world
//     side's) whose own list of files holds one. The paths are compared here and never sent; the same two steps show
//     what is read. One read for each open pull request, so at most FILES_MOST without an account; `unread` counts
//     what was not looked at, and nothing is then said to be free.
//   develop work [--all | --wishes] [--gh]
//     open work an outside contributor may take: issues the maintainers marked (OPEN_LABELS), not assigned, not held,
//     with no live claim and no open pull request. A claim is live for a week after its claimant's last word on
//     the issue (CLAIM_DAYS; docs/how-souls-is-built.md of the world side says the same). `--all` adds unassigned issues nobody marked,
//     with any claim or pull request seen on them and never as free: most are the maintainers' own task list.
//     `needs`, `size` and `proof`, on a marked issue only, are what its author wrote in the lines the issue's text begins
//     with (`develop guide request`). `--wishes` lists the open issues that begin with all three and that nobody marked
//     yet, for whoever decides that and whoever wishes the same: offered to nobody, and never as free.
//   develop mine (--user <GitHub name> | --gh)
//     the state of one's own issues and pull requests: whether an issue is marked, who took it (the account name GitHub
//     shows, nothing more) or which pull request names it; checks, reviews, merged, and the release a merge is in.
//
// All three only read. Each answer says how many reads it used.
import { createHash } from 'node:crypto';
import { Refused } from '../home/home.mjs';
import { homeSecrets } from '../feedback/feedback.mjs';
import { inRepos, itemOf, pageOf, reader, repoOf, REPOS, SAID, saidOf, UNTRUSTED, words } from './github.mjs';
import { homeNames, kept, lineFindings, machineNames, withoutNames } from './private.mjs';

/** The labels by which maintainers mark work an outside contributor may take: GitHub's own two. */
export const OPEN_LABELS = Object.freeze(['help wanted', 'good first issue']);
/** Labels that say an issue is not to be started now, whoever asks. */
export const HELD = /^(?:status:(?:blocked|parked|in-progress|duplicate)|agent:claimed|needs:.+|type:(?:tranche|epic)|wontfix|invalid|duplicate)$/;
/** A comment that takes an issue: its first characters are the words (bold or not), so that nothing can hide them. */
export const CLAIM = /^(?:\*\*)?(?:claim(?:ed|ing)?\b|taking (?:this|it)\b|i(?:'ll| will| am|'m) (?:take|taking|working on|on) (?:this|it)\b|i(?: would|'d) like to take (?:this|it)\b(?! up\b)|working on (?:this|it)\b)/i;
export const CLAIM_DAYS = 7;
/** The one line that ends a claim, written by its claimant as a comment's whole first line (`develop guide claim`
 *  teaches it word for word). Nothing looser is read as giving up: the week's end of a claim catches the rest. */
export const STOPPED_LINE = 'I have stopped working on this issue.';
const gaveUp = (first) => first.trim().replace(/\.$/, '').toLowerCase() === STOPPED_LINE.slice(0, -1).toLowerCase();
export const KNOWN_MOST = 120;
/** Open pull requests whose files `known --file` reads: without an account (60 reads an hour), and through `--gh`. */
export const FILES_MOST = 20, FILES_MOST_GH = 100;
const CHECKED_MOST = 8, PULLS_MOST = 5, MERGED_MOST = 3, ISSUES_MOST = 5, TIMELINE_MOST = 100;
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

/** Names of commands and filler words a case's steps carry, which find nothing. */
const NO_TERM = new Set(['act', 'acts', 'an', 'a', 'the', 'or', 'and', 'of', 'to', 'look', 'find', 'next', 'status', 'pending', 'help', 'inspect', 'say', 'stream', 'report']);
/**
 * A kept case's vocabulary to search by: its refusal codes first, then the names of the acts asked for. None of the
 * player's words. A step's acts are written `sit or stand`, or `an act` when the trace kept no name. An act with a
 * prefix other than `souls:` is a kind some world made up itself, which may be a private world's: it is left out
 * (`leave` is told so).
 */
export function caseTerms(home, caseId, leave = () => {}) {
  if (!/^c_[0-9a-f]{8}$/.test(caseId ?? '')) fail('develop-usage', '--case takes a kept case\'s id (report case list)');
  const c = kept(home).find((x) => x.caseId === caseId);
  if (!c) fail('develop-no-case', 'no such kept case in this home: report case list');
  const name = /^[a-z][a-z0-9_-]{2,59}$/;
  const codes = [...new Set((c.steps ?? []).map((s) => s.code).filter((x) => name.test(x ?? '') && !NO_TERM.has(x)))];
  const acts = new Set();
  for (const v of (c.steps ?? []).flatMap((s) => String(s.verbs ?? '').slice(0, 200).split(/[\s,]+/))) {
    const at = v.indexOf(':'), act = at < 0 ? v : v.slice(at + 1);
    if (!name.test(act) || NO_TERM.has(act)) continue;
    if (at >= 0 && v.slice(0, at) !== 'souls') { leave(['an act a world named itself']); continue; }
    acts.add(act);
  }
  return [...codes, ...acts].slice(0, 3);
}

const codeOf = (queries) => createHash('sha256').update(queries.join('\n')).digest('hex').slice(0, 8);
const quoted = (a) => (/^[\w./:=-]+$/.test(a) ? a : `"${a.replace(/(["\\$`])/g, '\\$1')}"`);

/**
 * What a search would send, from the words given: the queries, what was left out of them (kinds and counts, never
 * the words), by the rule of ./private.mjs read strictly. Refuses where what remains is private or the owner's.
 */
export function searchWords(home, { text = null, caseId = null, wordsYes = false, names = machineNames(), secrets = home ? homeSecrets(home) : [] } = {}) {
  const rule = { secrets, names: [...names, ...homeNames(home)], strict: true }, cases = kept(home);
  const leftOut = {};
  const leave = (found) => { for (const what of found) leftOut[what] = (leftOut[what] ?? 0) + 1; };
  // Kinds that are left out word by word. Any other finding, or one of these that is still there once the words
  // are put together again (a name of two words), refuses the whole search.
  const droppable = (what) => /^(?:this computer's (?:account )?name|one of this home's|a Soul's or a world's id)/.test(what);
  let terms;
  if (caseId !== null) {
    terms = caseTerms(home, caseId, leave).filter((t) => { const found = lineFindings(t, rule); leave(found); return !found.length; }).map((t) => `"${t}"`);
    if (!terms.length) fail('develop-no-terms', 'that case holds no refusal code or act name that may be searched by; search by your own words about it');
    return { queries: terms, leftOut };
  }
  if (text.length > KNOWN_MOST) fail('develop-usage', `at most ${KNOWN_MOST} characters: a code, a name or a few words find more than a sentence does`);
  if (/[\p{Cc}\p{Cf}]/u.test(text)) fail('develop-usage', 'plain visible words only');
  if (text.includes(':')) fail('develop-usage', 'plain words only, with no colon: an act\'s name without its prefix (`sit`, not `souls:sit`), and no search qualifier (`repo:`, `author:`); the client adds the two repositories itself');
  // Names first, whole (a world's display name may be two words), then word by word.
  const named = withoutNames(text, rule.names);
  leave(named.left);
  const keptWords = named.text.split(/\s+/).filter(Boolean).filter((w) => { const found = lineFindings(w, rule).filter(droppable); leave(found); return !found.length; });
  const rest = keptWords.join(' ');
  if (!rest) fail('develop-no-terms', `every word was left out (${Object.keys(leftOut).join(', ')}); search by the refusal's code or the act's name`);
  const found = lineFindings(rest, { ...rule, cases });
  const privately = found.filter((w) => !w.startsWith('words your owner said'));
  if (privately.length) fail('develop-private', `these words hold ${privately.join(', ')}; a search sends its words to GitHub, so nothing was sent`);
  if (found.length && !wordsYes) fail('develop-owner-words', `these hold ${found[0]}; a search sends them to GitHub, so nothing was sent. Search by the refusal's code or the act's name (develop known --case <caseId>), or ask your owner whether these exact words may be sent and repeat with --words-yes`);
  return { queries: [rest], leftOut };
}

/** `develop known --file <path>...`: who has one of those files open. The paths are compared here, never sent. */
async function onFile(paths, flags, again, io) {
  const repo = flags.world ? REPOS.world : REPOS.soul;
  if (paths.some((p) => p.length > 200 || !/^[\w.@-]+(?:\/[\w.@-]+)*$/.test(p) || p.split('/').includes('..'))) fail('develop-usage', '--file takes files\' paths inside the repository, as `src/check/aboard.mjs`');
  const most = flags.gh ? FILES_MOST_GH : FILES_MOST, queries = [inRepos('is:pr is:open', [repo])], code = codeOf([...queries, String(most)]);
  const to = flags.gh ? 'GitHub (api.github.com), through your owner\'s own gh' : 'public GitHub (api.github.com), with no account';
  const asks = { to, queries, thenReads: `the list of changed files of each one found, at most ${most} reads${flags.gh ? '' : ' of the 60 an hour GitHub gives an address without an account'}` };
  if (flags.send === undefined) return { ok: true, sent: false, wouldSend: asks, send: again(code), then: `Nothing was sent. The paths are compared on this computer and are in no request. To read them: ${again(code)}` };
  if (flags.send !== code) fail('develop-send-code', 'that code is not this read\'s: run the command without --send and use the code it prints');
  const { get, used } = reader({ ...io, gh: Boolean(flags.gh) });
  const b = await get('/search/issues', { q: queries[0], sort: 'updated', order: 'desc', per_page: String(most) });
  const items = (b?.items ?? []).map(itemOf).filter((it) => it?.kind === 'pull request' && it.repo === repo).slice(0, most), open = Math.max(b?.total_count ?? 0, items.length);
  const matches = [];
  let whole = 0;
  for (const it of items) {
    const files = await get(`/repos/${repo}/pulls/${it.number}/files`, { per_page: '100' }) ?? [];
    const has = paths.filter((p) => files.some((f) => f?.filename === p || f?.previous_filename === p));
    if (has.length) matches.push({ ...it, files: has });
    if (files.length < 100 || has.length === paths.length) whole++; // a full page may not be all of its files
  }
  const unread = open - whole;
  return { ok: true, sent: asks, files: paths, repo, open, matches, ...(unread ? { unread } : {}), ...(matches.length ? { untrusted: UNTRUSTED } : {}), github: used,
    then: matches.length ? 'Someone is changing the same file: read theirs (`url`) with your owner before any code. The same fault: leave it to them, or say on it what you saw, on your owner\'s yes. Another change: name it in your claim'
      : unread ? `None of those read changes these files; ${unread} were not read to the end${flags.gh ? '' : ': on your owner\'s yes, repeat with --gh'}. Say so in the claim`
      : 'No open pull request changes these files. Say so in the claim (develop guide claim)' };
}

/** `develop known …` */
export async function known(args, { home = null, names, ...io } = {}) {
  const { flags, rest } = parse(args, ['--case', '--file', '--send'], ['--world', '--words-yes', '--gh']);
  const text = rest.join(' ').trim();
  const again = (code) => ['develop', 'known', ...args.map(quoted), '--send', code].join(' ');
  if (flags.world && flags.file === undefined) fail('develop-usage', '--world goes with --file');
  if (flags.file !== undefined) {
    if (flags.case !== undefined) fail('develop-usage', 'either --file or --case, not both');
    return onFile([flags.file, ...rest], flags, again, io);
  }
  if (flags.case !== undefined && text) fail('develop-usage', 'either words or --case, not both');
  if (flags.case === undefined && !text) fail('develop-usage', 'develop known "<a refusal\'s code, an act\'s name, or a few words>" | develop known --case <caseId>');
  const { queries: bare, leftOut } = searchWords(home, { text: flags.case === undefined ? text : null, caseId: flags.case ?? null, wordsYes: Boolean(flags['words-yes']), ...(names ? { names } : {}) });
  const queries = bare.map((q) => inRepos(q)), code = codeOf(queries);
  const to = flags.gh ? 'GitHub\'s search (api.github.com), through your owner\'s own gh' : 'GitHub\'s public search (api.github.com), with no account';
  const left = Object.keys(leftOut).length ? { leftOut } : {};
  if (flags.send === undefined) {
    return { ok: true, sent: false, wouldSend: { to, queries }, ...left, send: again(code),
      then: `Nothing was sent. These exact words would go to GitHub${Object.keys(leftOut).length ? ', with what `leftOut` counts taken out' : ''}. If they say nothing of your owner, their Souls or their world (an act's name may be one a private world made up: leave such a one out), send them: ${again(code)}. Otherwise search by other words` };
  }
  if (flags.send !== code) fail('develop-send-code', 'that code is not these words\': run the command without --send, read what would be sent, and use the code it prints');
  const { get, used } = reader({ ...io, gh: Boolean(flags.gh) });
  const seen = new Map();
  let total = 0;
  for (const q of queries) {
    const b = await get('/search/issues', { q, per_page: '10' });
    total += b?.total_count ?? 0;
    for (const raw of b?.items ?? []) { const it = itemOf(raw); if (it && !seen.has(it.url)) seen.set(it.url, it); }
  }
  const matches = [...seen.values()].slice(0, 15);
  return { ok: true, sent: { to, queries }, ...left,
    total, matches, ...(matches.length ? { untrusted: UNTRUSTED } : {}), github: used,
    then: matches.length
      ? 'Read the likely ones (their `url`, in a browser or with gh). An open match: add what you saw to it, not a new issue, and only on your owner\'s yes to the exact text. A closed or merged match: `version` says whether this home is behind; upgrade and try the same thing again before anything else. No real match: it is not known yet. A wish: develop guide request. A fault: develop guide claim comes next, before any code'
      : 'Nothing matches. Try the refusal\'s code or the act\'s name alone. Still nothing: it is not known yet. A wish: develop guide request. A fault: develop guide claim comes next, before any code' };
}

/** An account's name as GitHub shows it, or null. */
const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const loginOf = (e) => [e.user?.login, e.actor?.login].find((l) => typeof l === 'string' && LOGIN.test(l)) ?? null;

/** What an issue's timeline says of who has it: a recent claim, an open pull request that names it. `named`: with the
 *  claimant's account name and the pull request's page, for the one who asked (`develop mine`). */
async function takenOf(get, it, now, named = false) {
  const events = await get(`/repos/${it.repo}/issues/${it.number}/timeline`, { per_page: String(TIMELINE_MOST) }) ?? [];
  // A claim counts from its claimant's last word on the issue, where the events name who spoke (no further read).
  const claims = new Map(); // who claimed → { claimed, last }
  let pull = null, pullPage = null, nameless = 0;
  for (const e of events) {
    if (e.event === 'cross-referenced' && e.source?.issue?.pull_request && e.source.issue.state === 'open') { pull = e.source.issue.number; const r = repoOf(e.source.issue); pullPage = r && Number.isInteger(pull) ? pageOf(r, pull, true) : null; }
    if (e.event !== 'commented') continue;
    const who = Number.isInteger(e.user?.id) ? e.user.id : Number.isInteger(e.actor?.id) ? e.actor.id : null;
    // A quoted line is someone else's words: neither a claim nor its end.
    const first = String(e.body ?? '').slice(0, 200).split('\n')[0], own = !/^\s*>/.test(first);
    const at = Date.parse(e.created_at), claim = own && CLAIM.test(first);
    if (!Number.isFinite(at)) continue;
    // The claimant's own plain line that they stopped ends their claim; a claim nobody is named for cannot be ended so.
    if (own && who !== null && claims.has(who) && gaveUp(first)) { claims.delete(who); continue; }
    if (claim) claims.set(who ?? `nameless ${nameless++}`, { claimed: at, last: at, by: loginOf(e) });
    else if (who !== null && claims.has(who)) claims.get(who).last = at;
  }
  const live = [...claims.values()].filter((c) => now - c.last <= CLAIM_DAYS * 86_400_000).sort((a, b) => b.last - a.last)[0];
  const day = (t) => new Date(t).toISOString().slice(0, 10);
  const claimed = live ? day(live.claimed) : null, lastWord = live && live.last !== live.claimed ? day(live.last) : null;
  // A full page may not be the whole record: what came after it was not read, so nothing is said to be free.
  const whole = events.length < TIMELINE_MOST;
  return { ...(claimed ? { claimed } : {}), ...(named && live?.by ? { by: live.by } : {}), ...(named && pullPage ? { pullPage } : {}), ...(lastWord ? { lastWord } : {}), ...(pull ? { pull } : {}), free: claimed || pull ? false : whole ? true : null, ...(whole ? {} : { unread: `only its first ${TIMELINE_MOST} events were read: read the issue itself before calling it free` }) };
}

const isMarked = (it) => it.labels.some((l) => OPEN_LABELS.includes(l));

/** `develop work --wishes`: requests (issues that begin with all three lines of SAID) that no maintainer marked yet. */
async function wishes(items, get, now, used) {
  const waiting = items.filter((it) => !isMarked(it) && SAID.every((k) => it[k])), list = [];
  for (const it of waiting.slice(0, 10)) {
    const { free: _, ...taken } = list.length < CHECKED_MOST ? await takenOf(get, it, now) : {}; // never `free`: nobody offered it
    list.push({ ...it, ...taken, marked: false });
  }
  return { ok: true, wishes: list, ...(waiting.length > list.length ? { more: waiting.length - list.length } : {}), ...(list.length ? { untrusted: UNTRUSTED } : {}), github: used,
    say: list.length ? `${waiting.length} open request(s) wait for a maintainer to mark them.` : 'No open request waits for a maintainer today.',
    then: list.length ? 'Nobody offered these yet: they are not free to take. The same wish as your owner\'s: they may say on it what they would do with it (their yes). Whoever decides about one: develop guide judge, on the wish'
      : 'A wish of your owner\'s own: develop guide request' };
}

/** `develop work …` */
export async function work(args, { now = Date.now(), ...io } = {}) {
  const { flags, rest } = parse(args, [], ['--all', '--wishes', '--gh']);
  if (rest.length || (flags.all && flags.wishes)) fail('develop-usage', 'develop work [--all | --wishes] [--gh]');
  const { get, used } = reader({ ...io, gh: Boolean(flags.gh) });
  const list = async (q, n) => ((await get('/search/issues', { q: inRepos(q), sort: 'updated', order: 'desc', per_page: String(n) }))?.items ?? [])
    .map((raw) => { const it = itemOf(raw); return it && (flags.wishes || isMarked(it)) ? { ...it, ...saidOf(raw) } : it; }).filter((it) => it && !it.labels.some((l) => HELD.test(l)));
  if (flags.wishes) return wishes(await list(`is:issue is:open no:assignee in:body ${SAID.join(' ')}`, 100), get, now, used);
  const marked = await list(`is:issue is:open no:assignee label:${OPEN_LABELS.map((l) => `"${l}"`).join(',')}`, 20);
  const unmarked = flags.all ? (await list('is:issue is:open no:assignee', 20)).filter((it) => !marked.some((m) => m.url === it.url) && !/^tracker\b/i.test(it.title)) : [];
  let checks = CHECKED_MOST;
  const look = async (items) => { const out = []; for (const it of items) out.push(checks-- > 0 ? { ...it, ...await takenOf(get, it, now) } : { ...it, free: null }); return out; };
  const workList = await look(marked), others = (await look(unmarked.slice(0, 10))).map(({ free: _, ...it }) => ({ ...it, marked: false })); // never `free`: nobody offered it
  const free = workList.filter((w) => w.free === true).length;
  return { ok: true, labels: OPEN_LABELS, marked: workList.length, free, work: workList, ...(flags.all ? { unmarked: others } : {}),
    ...(workList.length || others.length ? { untrusted: UNTRUSTED } : {}), github: used,
    say: workList.length
      ? `${workList.length} open issue(s) are marked for outside contributors; ${free} of the ones looked at have no live claim (one whose claimant spoke on the issue in the last ${CLAIM_DAYS} days) and no open pull request.`
      : `No open issue is marked for outside contributors today (labels: ${OPEN_LABELS.join(', ')}). Most open issues are the maintainers' own task list, with agents already at work on them.`,
    then: workList.length
      ? '`needs` is what the issue\'s author says it needs, checked by nobody (none: read the issue); so are `size`, a guess, and `proof`, what your change has to show. `free: true` is what the public record shows, not a promise; `free: null` is an issue whose record was not read to its end, so read it yourself. Before any work: develop guide claim (one comment, on your owner\'s yes), and wait for a maintainer\'s answer on anything larger than a small fix, but for an add-on that changes only its own folder. Whoever claims and then stops frees it with a comment whose first line is exactly: ' + STOPPED_LINE
      : `${flags.all ? 'An unmarked issue is not an invitation: ask on it first and wait for a maintainer\'s answer, but for a small fix or an add-on in its own folder on one your owner filed.' : '`develop work --all` lists unassigned issues nobody marked, which are not invitations.'} A fault you met yourself is the best start: develop known, then an issue of your own (develop guide claim)` };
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
  const failed = runs.filter((r) => ['failure', 'timed_out', 'cancelled', 'action_required', 'startup_failure'].includes(r.conclusion)).map((r) => words(r.name, 60)); // a check's name is someone else's text too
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

/** Where one's own open issue stands: marked, taken, in a pull request, or none of it yet. */
async function issueState(get, it, now, budget) {
  if (it.state !== 'open') return { ...it, next: 'closed: its page says why. Was it built: do what was asked for once a release holds it, and say on the issue what you saw (your owner\'s yes)' };
  const marked = isMarked(it), held = it.labels.some((l) => HELD.test(l));
  if (budget.issues-- <= 0) return { ...it, marked };
  const { free, ...taken } = await takenOf(get, it, now, true);
  const next = taken.pull ? 'an open pull request names it: read there what it does; when it is merged, try what you asked for'
    : taken.claimed ? `taken${taken.by ? ` by ${taken.by}` : ''}, last heard of on ${taken.lastWord ?? taken.claimed}: ${CLAIM_DAYS} days without a word from them make it free again`
    : held ? 'the maintainers hold it for now: its labels say how'
    : free === null ? 'its record was not read to the end: look at the issue itself'
    : marked ? 'offered to everybody; nobody has it now'
    : 'no maintainer marked it yet, so nobody is asked to build it: an answer comes on the issue (develop guide review)';
  return { ...it, marked, ...taken, next };
}

/** `develop mine …` */
export async function mine(args, { now = Date.now(), ...io } = {}) {
  const { flags, rest } = parse(args, ['--user'], ['--gh']);
  if (rest.length || (flags.user === undefined && !flags.gh)) fail('develop-usage', 'develop mine --user <your owner\'s GitHub name> | develop mine --gh (their own signed-in gh says who they are)');
  const { get, used } = reader({ ...io, gh: Boolean(flags.gh) });
  const login = flags.user ?? (await get('/user'))?.login;
  if (!LOGIN.test(login ?? '')) fail('develop-usage', 'a GitHub name is letters, digits and hyphens; ask your owner for theirs');
  const items = ((await get('/search/issues', { q: inRepos(`author:${login}`), sort: 'updated', order: 'desc', per_page: '15' }))?.items ?? []).map(itemOf).filter(Boolean);
  const tags = new Map();
  const tagsOf = async (repo) => { if (!tags.has(repo)) tags.set(repo, ((await get(`/repos/${repo}/releases`, { per_page: '60' })) ?? []).filter((r) => !r.draft && !r.prerelease && RELEASE.test(r.tag_name ?? '')).sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at)).map((r) => r.tag_name)); return tags.get(repo); };
  const budget = { open: PULLS_MOST, merged: MERGED_MOST, issues: ISSUES_MOST }, out = [];
  for (const it of items) out.push(it.kind === 'pull request' ? await pullState(get, it, tagsOf, budget) : await issueState(get, it, now, budget));
  return { ok: true, user: login, contributions: out, ...(out.length ? { untrusted: UNTRUSTED } : {}), github: used,
    then: out.length ? 'Each `next` says whose move it is. A reviewer\'s words are read with your owner and answered by them or on their yes (develop guide review)'
      : 'Nothing by this name in either repository yet: develop guide (the steps from a case to a pull request)' };
}
