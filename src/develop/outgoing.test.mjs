// soulsimulation/soulsimulation#8641: `develop outgoing`, the check of what is about to be published. Held here: each
// private detail is named by file and line and never by value; a diff is checked on its added lines only; stand-ins
// every reader knows pass; this computer's own names and the owner's words from a kept case are found; the answer
// binds to the files' bytes; and the module reads files and sends nothing.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
import { developCommand } from './develop.mjs';
import { findingsOf, machineNames, outgoing } from './outgoing.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'souls-outgoing-')), home = join(dir, '.souls');
after(() => rmSync(dir, { recursive: true, force: true }));
mkdirSync(join(home, 'cases'), { recursive: true });
writeFileSync(join(home, 'cases', 'c_0000aaaa.json'), JSON.stringify({ caseId: 'c_0000aaaa', said: [{ id: 'p2', text: 'finding a chair took three attempts, that felt clumsy' }], steps: [] }));
const names = machineNames({ user: { username: 'robin', homedir: '/Users/robin' }, host: 'robins-laptop.local' });
const file = (name, text) => { const f = join(dir, name); writeFileSync(f, text); return f; };
const run = (files) => outgoing(files, { home, names });
/** A key block's line, put together here so that no scanner reads this file as holding one. */
const block = (edge) => `${'-'.repeat(5)}${edge} PRIVATE ${'KEY'}${'-'.repeat(5)}`;

test('a clean text passes, bound to its bytes', () => {
  const text = 'A sit refused place-taken names no free chair.\n\nSteps: find refused find-no-match; asked souls:sit: refused (place-taken).\nSee soulsimulation/soulsimulation#101.\n';
  const a = run([file('body.md', text)]);
  assert.equal(a.clean, true);
  assert.deepEqual(a.found, []);
  assert.deepEqual(a.files, [{ file: 'body.md', bytes: Buffer.byteLength(text), sha256: createHash('sha256').update(text).digest('hex'), checked: 'every line', found: 0 }]);
  assert.match(a.then, /publishing yes/);
  assert.match(a.cannot, /not meaning/);
});

test('each private detail is named by file and line, and its value is never repeated', () => {
  const secret = `ghp_${'a1B2'.repeat(6)}`;
  const text = ['It broke.', 'Write to pat@mail.example.co.uk', `token ${secret}`, 'see /Users/robin/notes/x.md', 'ask robin about it', 'on robins-laptop it works', 'at 203.0.113.7', 'http://printer.local/x',
    'My owner said finding a chair took three attempts today'].join('\n');
  const a = run([file('issue.md', text)]);
  assert.equal(a.clean, false);
  const at = (line) => a.found.filter((f) => f.line === line).map((f) => f.what);
  assert.deepEqual(at(1), []);
  assert.deepEqual(at(2), ['an email address']);
  assert.deepEqual(at(3), ['a key']);
  assert.ok(at(4).includes('a home folder path') && at(4).includes('this computer\'s home folder'));
  assert.deepEqual(at(5), ['this computer\'s account name']);
  assert.deepEqual(at(6), ['this computer\'s name']);
  assert.deepEqual(at(7), ['an IP address']);
  assert.deepEqual(at(8), ['a local URL']);
  assert.deepEqual(at(9), ['words your owner said (kept case c_0000aaaa p2)']);
  const said = JSON.stringify(a);
  for (const value of [secret, 'pat@mail', '203.0.113.7', 'printer.local', 'three attempts']) assert.ok(!said.includes(value), value);
  assert.match(a.then, /Nothing was sent/);
});

test('a diff is checked on its added lines; what every reader knows as a stand-in passes', () => {
  const diff = ['diff --git a/src/x.test.mjs b/src/x.test.mjs', '--- a/src/x.test.mjs', '+++ b/src/x.test.mjs', '@@ -1,3 +1,6 @@',
    ' const old = "someone@real-company.com";', '-const gone = "/Users/robin/old";',
    '+const stand = "pat@example.org", bot = "1234+pat@users.noreply.github.com";', '+const hub = "http://127.0.0.1:8080/v1/config";', '+const also = "http://localhost:3000";',
    '+const leak = "/Users/robin/souls";', ''].join('\n');
  const a = run([file('change.diff', diff)]);
  assert.equal(a.files[0].checked, 'added lines of a diff');
  assert.deepEqual(a.found.map((f) => `${f.line} ${f.what}`), ['10 a home folder path', '10 this computer\'s home folder', '10 this computer\'s account name'], 'only the added line with a real path');
  assert.ok(a.found.every((f) => f.file === 'change.diff'));
  // The log of commits carries their author's address.
  const log = run([file('log.txt', 'commit abc\nAuthor:     Sam S <sam.s@personal-mail.com>\nCommit:     Sam S <1+ss@users.noreply.github.com>\n\n    A fix in src/home/home.mjs\n')]);
  assert.deepEqual(log.found.map((f) => `${f.line} ${f.what}`), ['2 an email address']);
  assert.deepEqual(findingsOf(`${block('BEGIN')}\nabc\n${block('END')}\n`).map((f) => f.what), ['a key block']);
});

test('what it will not read, and how it is reached', async () => {
  assert.throws(() => run([]), { code: 'develop-usage' });
  assert.throws(() => run([join(dir, 'missing.md')]), { code: 'develop-no-file' });
  assert.throws(() => run([dir]), { code: 'develop-no-file' });
  assert.throws(() => run([file('big.txt', 'x'.repeat(1024 * 1024 + 1))]), { code: 'develop-too-long' });
  const a = await developCommand(['outgoing', file('ok.md', 'fine\n')], { home, env: {} });
  assert.equal(a.clean, true);
  await assert.rejects(developCommand(['outgoing', file('ok2.md', 'fine\n')], { home, env: { SOULS_AWAY_TURN_ID: 't' } }), { code: 'develop-owner-only' });
  const source = readFileSync(join(here, 'outgoing.mjs'), 'utf8');
  assert.ok(!/\bfetch\(|node:(https?|net|tls|dgram|child_process)|github\.mjs/.test(source), 'it reads files and sends nothing');
  assert.ok(!/writeFileSync|rmSync|renameSync/.test(source), 'and changes none');
});
