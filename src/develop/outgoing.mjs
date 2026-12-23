// soulsimulation/soulsimulation#8641: `develop outgoing <file>...`, a check of what is about to be published (an
// issue's or a pull request's text, a comment, a diff, the commits' log) before the owner is asked for their
// publishing yes. On this computer only: it reads the named files and sends nothing.
//
// One principle: it reads everything it is given, and never says "nothing found" of what it did not read.
//   - Every line of every file is read whole by the one rule in ./private.mjs: in a diff the headers, the file
//     names, the author lines, context, removed and added lines alike. Being a diff changes only how a finding is
//     described (`in`).
//   - What it cannot read as text is `notChecked`, with the reason: bytes that are not UTF-8 text (a picture, a
//     binary file, UTF-16 without its mark), a file over FILE_MOST, a line over the rule's longest. UTF-16 with its
//     byte-order mark (what a redirect in Windows PowerShell 5 writes) is decoded and read.
//   - Where a file names one of this home's own Souls or worlds, `lookAt` says on which line: not a finding (a
//     draft may name a public world), something for the agent and the owner to look at.
//   - The answer is a failure (`ok: false`, exit 1) when anything was found or not checked. Otherwise it says in
//     words what was looked for, and lists what this check cannot see.
// Every finding is by file and line, never by value. The answer carries each file's SHA-256, so the owner's yes is to
// those bytes; nothing here ties those bytes to what a later push sends, and the answer says so.
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { Refused } from '../home/home.mjs';
import { homeSecrets } from '../feedback/feedback.mjs';
import { findingsOf, homeNames, kept, LINE_MOST, machineNames, namedIn, OWNER_RUN } from './private.mjs';
import { parse } from './reads.mjs';

export const FILE_MOST = 1024 * 1024, FILES_MOST = 12, FOUND_MOST = 60;
const fail = (code, detail) => { throw new Refused(code, detail); };

/** The bytes as text, or why they cannot be read as text. */
export function textOf(bytes) {
  const utf16 = bytes.length >= 2 && ((bytes[0] === 0xff && bytes[1] === 0xfe) ? 'utf-16le' : (bytes[0] === 0xfe && bytes[1] === 0xff) ? 'utf-16be' : null);
  let text;
  try { text = new TextDecoder(utf16 || 'utf-8', { fatal: true }).decode(bytes); } catch { return { why: utf16 ? 'marked as UTF-16 and not valid UTF-16' : 'not UTF-8 text (a picture, a binary file, or UTF-16 without its mark): save it as UTF-8' }; }
  if (text.includes('\u0000')) return { why: 'not text: it holds NUL bytes (a binary file, or UTF-16 without its mark): save it as UTF-8' };
  return { text, as: utf16 ? 'UTF-16, decoded' : 'UTF-8' };
}

/** What this check cannot see, said every time; `home`: whether there was a home to compare with. */
const cannotSee = (home) => [
  'Only the files named were read. A push publishes commits: each author\'s name and mail address, every message and every file, pictures and binary files too. Nothing here ties these files to what a push sends: write `git log -p origin/main..HEAD` to a file and check that as well',
  'Meaning: a name in a sentence, a place or a detail someone would recognise. Read the text yourself',
  'Pictures, and anything inside a binary file',
  'Soul and world ids and names pass: a report needs them, and a draft may name a public world. Where one of this home\'s own Souls or worlds is named, `lookAt` says on which line: leave out any your owner would not want named',
  `The owner's words are found only ${OWNER_RUN} or more in a row from a case kept in this home; other words of theirs are yours to catch`,
  'A home folder written as a relative path (`home/<name>/…` with no leading slash)',
  ...(home ? [] : ['No home was found from here (a rehearsal\'s throwaway home has none of your owner\'s): this home\'s own tokens and the owner\'s kept words were NOT looked for. Run it again from where the owner\'s home is found']),
];

/** `develop outgoing <file>...` */
export function outgoing(args, { home = null, names = machineNames(), read = readFileSync, stat = lstatSync } = {}) {
  const { rest } = parse(args);
  if (!rest.length || rest.length > FILES_MOST) fail('develop-usage', `develop outgoing <file>... (at most ${FILES_MOST}): the texts about to be published, each written to a file first`);
  const secrets = home ? homeSecrets(home) : [], cases = kept(home);
  const files = [], found = [], notChecked = [], lookAt = [], own = homeNames(home);
  for (const name of rest) {
    const file = basename(name);
    let st; try { st = stat(name); } catch { fail('develop-no-file', `no such file: ${file}`); }
    if (!st.isFile()) fail('develop-no-file', `${file} is not a plain file`);
    if (st.size > FILE_MOST) { files.push({ file, bytes: st.size, checked: false }); notChecked.push({ file, why: `over ${FILE_MOST} bytes: too large to read here` }); continue; }
    const bytes = read(name), sha256 = createHash('sha256').update(bytes).digest('hex'), got = textOf(bytes);
    if (got.why) { files.push({ file, bytes: bytes.length, sha256, checked: false }); notChecked.push({ file, why: got.why }); continue; }
    const here = findingsOf(got.text, { secrets, names, cases });
    for (const n of namedIn(got.text, own)) lookAt.push({ file, ...n });
    const unread = here.filter((f) => f.what.startsWith('a line too long to read'));
    files.push({ file, bytes: bytes.length, sha256, checked: unread.length ? `every line but ${unread.length} too long to read` : 'every line, whole', read: got.as, lines: got.text.split(/\r?\n/).length, found: here.length - unread.length });
    for (const f of here) (f.what.startsWith('a line too long to read') ? notChecked : found).push(f.what.startsWith('a line too long to read') ? { file, line: f.line, why: `a line over ${LINE_MOST} characters` } : { file, ...f });
  }
  const result = found.length ? 'found' : notChecked.length ? 'not checked' : 'nothing found';
  const lookedFor = `${home ? 'this home\'s own tokens; ' : ''}key shapes, signed tokens, key blocks, long hex or base64 runs; mail addresses, phone numbers, home folder paths, IP addresses, local URLs, URL queries; this computer's account name, host name and home folder${home ? `; ${OWNER_RUN} or more words in a row that your owner said in a kept case` : ''}`;
  return { ok: result === 'nothing found', ...(found.length ? { code: 'develop-outgoing-found' } : notChecked.length ? { code: 'develop-outgoing-unread' } : {}),
    result, lookedFor, files, found: found.slice(0, FOUND_MOST), ...(found.length > FOUND_MOST ? { more: found.length - FOUND_MOST } : {}),
    ...(notChecked.length ? { notChecked: notChecked.slice(0, FOUND_MOST) } : {}), ...(lookAt.length ? { lookAt: lookAt.slice(0, FOUND_MOST) } : {}), cannot: cannotSee(home),
    then: found.length
      ? 'Nothing was sent. Fix each line and run it again. A finding that is not private after all (a made-up address in a test) may go only if your owner, shown the line, says so'
      : notChecked.length ? 'Nothing was sent, and nothing is said of what was not read (`notChecked`): make each readable as UTF-8 text with shorter lines and run it again, or show it to your owner as it is and say this check did not read it'
      : 'None of what was looked for is in these files; `cannot` is what that does not cover. Show your owner the files as they are and ask for their publishing yes; it is a yes to these bytes (`sha256`), so publish exactly them, and check again after any edit' };
}
