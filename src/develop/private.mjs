// soulsimulation/soulsimulation#8641: the one rule for what may leave this computer in a contributor's own words:
// a search's words (`develop known`, ./reads.mjs) and a text about to be published (`develop outgoing`). It names
// what it finds by kind and never by value. It reads every line it is given, whole; a line too long to read
// (LINE_MOST) is a finding by itself, so nothing unread is ever passed as found clean. It finds:
//   - the private details `feedback` and `report` already know (../feedback/tidy.mjs): this home's own tokens, key
//     shapes, mail addresses, phone numbers, home folder paths, IP addresses, local URLs, URL queries, long runs;
//   - this computer's own account name, host name and home folder, on the line as written;
//   - words the player said in a kept case of this home: OWNER_RUN or more in a row, across line breaks too;
//   - under `strict` (a search's words) also: this home's own Souls and worlds by name, any Soul or world id by its
//     shape, any file path, and two or more of a kept case's own words anywhere, in any order. A draft the owner
//     reads may name a world or a public id; a search may not.
// Stand-ins every reader knows are not private: a loopback address (its own characters only: a path or a query
// after it is read like any other), the reserved example domains in a mail address, GitHub's no-reply addresses,
// and a folder named `home` inside a relative path (`../home/home.mjs`). Not under `strict`: a search needs none.
// Characters nobody sees (format characters) are taken out before reading, so one inside a name hides nothing.
// It knows shapes, not meaning: a name in a sentence it has never seen is the agent's and the owner's to catch.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { hostname, userInfo } from 'node:os';
import { join } from 'node:path';
import { tidy, WORDS } from '../feedback/tidy.mjs';

export const OWNER_RUN = 3, LINE_MOST = 1000;
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const wordsOf = (s) => String(s).toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];
/** Words too common to tell whose they are. */
const COMMON = new Set(['the', 'and', 'that', 'this', 'with', 'from', 'have', 'has', 'had', 'was', 'were', 'what', 'when', 'where', 'which', 'would', 'could', 'should', 'there', 'their', 'then', 'than', 'they', 'them',
  'you', 'your', 'for', 'not', 'but', 'are', 'can', "can't", 'cannot', 'did', "didn't", 'does', "doesn't", 'its', "it's", 'into', 'onto', 'about', 'after', 'again', 'just', 'like', 'some', 'felt', 'took', 'never', 'still', 'very']);

const LOOPBACK_URL = /\bhttps?:\/\/(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])(?::\d+)?(?![\w.-])/gi;
const LOOPBACK = /(?<![\w.])(?:127(?:\.\d{1,3}){3}|0\.0\.0\.0)(?![\w.])|\[::1\]/g;
const EXAMPLE_MAIL = /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]{1,64}@(?:(?:[A-Za-z0-9-]{1,63}\.){0,4}(?:example\.(?:org|com|net)|[A-Za-z0-9-]{1,63}\.(?:invalid|test|example))|users\.noreply\.github\.com|(?<=(?<![A-Za-z0-9._%+-])noreply@)(?:github|anthropic|openai)\.com)(?![A-Za-z0-9.-])/gi;
/** A relative path with a folder named `home` in it: `../home/home.mjs`, `b/src/home/x.mjs`; never one from a root. */
const RELATIVE_HOME = /^((?:\.{1,2}|[\w@-][\w@.-]*)(?:\/[\w@.-]+)*)\/home\//;
const GITHUB_FILE = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(?:blob|tree)\//;
/**
 * The line with its stand-ins made harmless, each over its own characters only: what follows a loopback address (a
 * path, a query) stays and is read.
 */
function standIns(line) {
  const out = line.replace(LOOPBACK_URL, 'https://host.invalid').replace(LOOPBACK, 'loopback').replace(EXAMPLE_MAIL, 'someone');
  if (!out.includes('/home/')) return out;
  return out.split(/([\s"'`()<>,;]+)/).map((t) => (GITHUB_FILE.test(t) ? t.replaceAll('/home/', '/h0me/') : t.replace(RELATIVE_HOME, '$1/h0me/'))).join('');
}
/** A Soul's or a world's id, by its shape. */
const ID = /(?<![\p{L}\p{N}_])(?:s_[0-9a-z]{4,}(?:-\d+)?|[0-9a-f]{32}-\d+)(?![\p{L}\p{N}_])/iu;
/** A file path: from a root, a home, a drive or a volume. */
const PATH = /(?:^|[\s"'(=])(?:~\/|\/(?!\/)[\w.-]+\/|[A-Za-z]:\\)/;
const whole = (name) => new RegExp(`(?<![\\p{L}\\p{N}_-])${escape(name)}(?![\\p{L}\\p{N}_-])`, 'iu');

/** This computer's own names, as whole words: its account, its host, its home folder. */
export function machineNames({ user = userInfo(), host = hostname() } = {}) {
  const names = [];
  if (user?.homedir && user.homedir.length > 3) names.push(['this computer\'s home folder', new RegExp(escape(user.homedir), 'i')]);
  if (user?.username && user.username.length >= 3 && !['root', 'user', 'runner', 'admin', 'ubuntu', 'node'].includes(user.username)) names.push(['this computer\'s account name', whole(user.username)]);
  const short = String(host ?? '').split('.')[0];
  if (short.length >= 4 && short !== 'localhost') names.push(['this computer\'s name', whole(short)]);
  return names;
}

/** This home's own Souls and worlds, as whole words: the names of its `souls/` folders and of the worlds its
 *  settings list (config.json; no credential is read for this). */
export function homeNames(home) {
  const names = [];
  if (!home) return names;
  try { for (const id of readdirSync(join(home, 'souls'))) if (id.length >= 3) names.push(['one of this home\'s Souls', whole(id)]); } catch { /* no Souls here */ }
  try {
    const worlds = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).worlds ?? {};
    for (const [key, w] of Object.entries(worlds)) {
      const called = new Set([key]);
      try { const u = new URL(w?.url); called.add(u.hostname); const last = u.pathname.split('/').filter(Boolean).at(-1); if (last) called.add(last); } catch { /* no address */ }
      for (const n of called) if (n.length >= 3 && !['soul.game', 'www', 'localhost'].includes(n)) names.push(['one of this home\'s worlds', whole(n)]);
    }
  } catch { /* no settings here */ }
  return names;
}

/** The cases kept in this home (`report case keep`), read whole; none when there is no home. */
export const kept = (home) => {
  const dir = home && join(home, 'cases');
  if (!dir || !existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => /^c_[0-9a-f]{8}\.json$/.test(f)).flatMap((f) => { try { return [JSON.parse(readFileSync(join(dir, f), 'utf8'))]; } catch { return []; } });
};

/** The kept cases' own words as runs of `run` in a row: run → whose. */
function runsOf(cases, run) {
  const runs = new Map();
  for (const c of cases) for (const p of c.said ?? []) {
    const w = wordsOf(p.text);
    for (let i = 0; i + run <= w.length; i++) { const k = w.slice(i, i + run).join(' '); if (!runs.has(k)) runs.set(k, `words your owner said (kept case ${c.caseId} ${p.id})`); }
  }
  return runs;
}

/**
 * Where a text holds `run` or more of the owner's kept words in a row, a line break or not between them:
 * `{line, what}`, once for each paragraph of a kept case.
 */
export function ownerRuns(text, cases, run = OWNER_RUN) {
  const runs = runsOf(cases, run), found = [], said = new Set();
  if (!runs.size) return found;
  const words = [], at = [];
  String(text).split(/\r?\n/).forEach((l, k) => { for (const w of wordsOf(l.replace(INVISIBLE, ''))) { words.push(w); at.push(k + 1); } });
  for (let i = 0; i + run <= words.length; i++) {
    const what = runs.get(words.slice(i, i + run).join(' '));
    if (what && !said.has(what)) { said.add(what); found.push({ line: at[i], what }); }
  }
  return found;
}

const INVISIBLE = /\p{Cf}/gu;

/**
 * What one line holds that should not leave: a list of kinds, in words (none: []). `names`: machineNames and, for
 * a search, homeNames. `strict` (a search's words): ids, paths, and with `cases` the bar for the owner's words.
 * The owner's words in a text of many lines are ownerRuns' to find, not this function's.
 */
export function lineFindings(raw, { secrets = [], names = [], cases = [], strict = false } = {}) {
  if (String(raw).length > LINE_MOST) return [`a line too long to read (over ${LINE_MOST} characters): not checked`];
  const seen = String(raw).replace(INVISIBLE, ''), line = strict ? seen : standIns(seen);
  const found = Object.keys(tidy(line, { secrets }).found).map((kind) => WORDS[kind]);
  for (const [what, re] of names) if (re.test(seen) && !found.includes(what)) found.push(what);
  if (strict && ID.test(seen)) found.push('a Soul\'s or a world\'s id');
  if (strict && PATH.test(seen)) found.push('a file path');
  if (strict && cases.length) {
    const w = wordsOf(seen), inARow = ownerRuns(seen, cases)[0];
    if (inARow) found.push(inARow.what);
    else for (const c of cases) for (const p of c.said ?? []) {
      const own = new Set(wordsOf(p.text).filter((x) => x.length >= 3 && !COMMON.has(x)));
      if (new Set(w.filter((x) => own.has(x))).size >= 2) return [...found, `words your owner said (kept case ${c.caseId} ${p.id})`];
    }
  }
  return found;
}

/**
 * The findings of one text, every line read whole: `{line, what}`, never the value found. In a text that holds a
 * diff, a finding also says `in` what kind of line it is (an added, removed or context line, or a header): that
 * changes how it is described, never whether the line is read. A removed line leaves this computer too.
 */
export function findingsOf(text, { cases = [], ...rule } = {}) {
  const found = [], lines = String(text).split(/\r?\n/);
  let diff = false;
  lines.forEach((raw, k) => {
    if (raw.startsWith('diff --git ')) diff = true;
    const sign = diff ? raw[0] : null, hunk = sign === '+' || sign === '-';
    const where = !diff ? null : /^(?:\+\+\+ |--- |diff --git |index |@@ )/.test(raw) || !(hunk || sign === ' ') ? 'a header or other line' : sign === '+' ? 'an added line' : sign === '-' ? 'a removed line' : 'a context line';
    // The sign of a diff's line is not part of its words (`-name` is `name` removed).
    for (const what of lineFindings(hunk ? ` ${raw.slice(1)}` : raw, rule)) found.push({ line: k + 1, what, ...(where ? { in: where } : {}) });
  });
  const stripped = diff ? lines.map((l) => (/^[+-](?![+-]{2} )/.test(l) ? l.slice(1) : l)).join('\n') : text;
  for (const f of ownerRuns(stripped, cases)) found.push(f);
  return found.sort((x, y) => x.line - y.line);
}
