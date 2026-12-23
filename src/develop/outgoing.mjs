// soulsimulation/soulsimulation#8641: `develop outgoing <file>...`, a check of what is about to be published (an
// issue's or a pull request's text, a comment, a diff, the commits' log) before the owner is asked for their
// publishing yes. On this computer only: it reads the named files and sends nothing.
//
// It names, by file and line and never by value:
//   - the private details `feedback` and `report` already know (../feedback/tidy.mjs): this home's own tokens, key
//     shapes, mail addresses, phone numbers, home folder paths, IP addresses, local URLs, URL queries, long runs;
//   - this computer's own account name, host name and home folder;
//   - words the player said in a kept case of this home (four or more in a row).
// In a diff only added lines are checked: what a change removes or leaves is published already. Loopback addresses,
// the reserved example domains and GitHub's no-reply mail addresses are not private and are passed.
//
// It cannot judge meaning (a name in a sentence, a place someone would recognise) or read a picture: the agent reads
// the text too, and the owner sees exactly what leaves. The answer carries each file's SHA-256, so the owner's yes is
// to those bytes.
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { hostname, userInfo } from 'node:os';
import { basename } from 'node:path';
import { Refused } from '../home/home.mjs';
import { homeSecrets } from '../feedback/feedback.mjs';
import { tidy, WORDS } from '../feedback/tidy.mjs';
import { kept, parse } from './reads.mjs';

export const FILE_MOST = 1024 * 1024, FILES_MOST = 12, FOUND_MOST = 60, OWNER_RUN = 4;
const fail = (code, detail) => { throw new Refused(code, detail); };
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordsOf = (s) => String(s).toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];

/** What is not private though it has a private shape: stand-ins every reader knows. */
const PUBLIC = [
  /\b127(?:\.\d{1,3}){3}\b|\b0\.0\.0\.0\b|\[::1\]/g, // loopback
  /\bhttps?:\/\/(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])(?::\d+)?(?:\/[^\s"'<>)\]?#]*)?/gi,
  /\b[A-Za-z0-9._%+-]+@(?:[A-Za-z0-9-]+\.)*(?:example\.(?:org|com|net)|[A-Za-z0-9-]+\.(?:invalid|test|example)|users\.noreply\.github\.com)(?!\.?[A-Za-z0-9-])/gi,
  /\bnoreply@(?:github|anthropic|openai)\.com\b/gi,
  /(?<=[\w.-])\/(?:home|Users)\/(?=[\w.-])/g, // a folder named home inside a path (`../home/home.mjs`), not a home folder at a path's start
];

/** This computer's own names, as whole words: its account, its host, its home folder. */
export function machineNames({ user = userInfo(), host = hostname() } = {}) {
  const names = [];
  if (user?.homedir && user.homedir.length > 3) names.push(['this computer\'s home folder', new RegExp(escape(user.homedir), 'i')]);
  if (user?.username && user.username.length >= 3 && !['root', 'user', 'runner', 'admin', 'ubuntu', 'node'].includes(user.username)) names.push(['this computer\'s account name', new RegExp(`(?<![\\p{L}\\p{N}_])${escape(user.username)}(?![\\p{L}\\p{N}_])`, 'iu')]);
  const short = String(host ?? '').split('.')[0];
  if (short.length >= 4 && short !== 'localhost') names.push(['this computer\'s name', new RegExp(`(?<![\\p{L}\\p{N}_-])${escape(short)}(?![\\p{L}\\p{N}_-])`, 'iu')]);
  return names;
}

/** The findings of one text: `{line, what}`, never the value found. */
export function findingsOf(text, { secrets = [], names = [], cases = [], diff = /^diff --git /m.test(text) } = {}) {
  const found = [];
  const grams = new Map(); // a run of the player's words → where it is kept
  for (const c of cases) for (const p of c.said ?? []) { const w = wordsOf(p.text); for (let k = 0; k + OWNER_RUN <= w.length; k++) grams.set(w.slice(k, k + OWNER_RUN).join(' '), `${c.caseId} ${p.id}`); }
  const lines = text.split(/\r?\n/);
  lines.forEach((raw, k) => {
    if (diff && (!raw.startsWith('+') || raw.startsWith('+++'))) return;
    let line = diff ? raw.slice(1) : raw;
    for (const p of PUBLIC) line = line.replace(p, ' ');
    for (const kind of Object.keys(tidy(line, { secrets }).found)) found.push({ line: k + 1, what: WORDS[kind] });
    for (const [what, re] of names) if (re.test(line)) found.push({ line: k + 1, what });
    const w = wordsOf(line);
    for (let i = 0; i + OWNER_RUN <= w.length; i++) { const at = grams.get(w.slice(i, i + OWNER_RUN).join(' ')); if (at) { found.push({ line: k + 1, what: `words your owner said (kept case ${at})` }); break; } }
  });
  if (!diff && /-----BEGIN [A-Z0-9 ]*KEY-----/.test(text) && !found.some((f) => f.what === WORDS['key-block'])) found.push({ line: lines.findIndex((l) => /-----BEGIN [A-Z0-9 ]*KEY-----/.test(l)) + 1, what: WORDS['key-block'] });
  return found;
}

/** `develop outgoing <file>...` */
export function outgoing(args, { home = null, names = machineNames(), read = readFileSync } = {}) {
  const { rest } = parse(args);
  if (!rest.length || rest.length > FILES_MOST) fail('develop-usage', `develop outgoing <file>... (at most ${FILES_MOST}): the texts about to be published, each written to a file first`);
  const secrets = home ? homeSecrets(home) : [], cases = kept(home);
  const files = [], found = [];
  for (const name of rest) {
    let st; try { st = lstatSync(name); } catch { fail('develop-no-file', `no such file: ${basename(name)}`); }
    if (!st.isFile()) fail('develop-no-file', `${basename(name)} is not a plain file`);
    if (st.size > FILE_MOST) fail('develop-too-long', `${basename(name)} is over ${FILE_MOST} bytes: a change this large is several pull requests`);
    const bytes = read(name), text = bytes.toString('utf8'), diff = /^diff --git /m.test(text);
    const here = findingsOf(text, { secrets, names, cases, diff });
    files.push({ file: basename(name), bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), checked: diff ? 'added lines of a diff' : 'every line', found: here.length });
    for (const f of here) found.push({ file: basename(name), ...f });
  }
  const clean = found.length === 0;
  return { ok: true, clean, files, found: found.slice(0, FOUND_MOST), ...(found.length > FOUND_MOST ? { more: found.length - FOUND_MOST } : {}),
    cannot: 'This check knows shapes, not meaning: read the text yourself for a name, a place or a detail someone would recognise, and look at any picture.',
    then: clean
      ? 'Show your owner these files as they are and ask for their publishing yes; it is a yes to these bytes (`sha256`), so publish exactly them, and check again after any edit'
      : 'Nothing was sent. Fix each line and run it again. A finding that is not private after all (a made-up address in a test) may go only if your owner, shown the line, says so' };
}
