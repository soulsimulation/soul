// soulsimulation/soulsimulation#8641: `develop outgoing`, the check of what is about to be published. One principle
// is held here: it reads everything it is given, and never says "nothing found" of what it did not read. Each private
// detail is named by file and line and never by value; every line of a diff is read; what is not text is "not
// checked" and fails; a stand-in address excuses only its own characters; no line or file makes it slow; the answer
// says what it cannot see; and the module reads files and sends nothing. Made-up private words only.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
import { developCommand } from './develop.mjs';
import { outgoing } from './outgoing.mjs';
import { findingsOf, machineNames } from './private.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'souls-outgoing-')), home = join(dir, '.souls');
after(() => rmSync(dir, { recursive: true, force: true }));
mkdirSync(join(home, 'cases'), { recursive: true });
writeFileSync(join(home, 'cases', 'c_0000aaaa.json'), JSON.stringify({ caseId: 'c_0000aaaa', said: [{ id: 'p2', text: 'finding a chair took three attempts, that felt clumsy' }], steps: [] }));
const names = machineNames({ user: { username: 'robin', homedir: '/Users/robin' }, host: 'robins-laptop.local' });
const file = (name, text) => { const f = join(dir, name); writeFileSync(f, text); return f; };
const run = (files, more = {}) => outgoing(files, { home, names, ...more });
const at = (a, line) => a.found.filter((f) => f.line === line).map((f) => f.what);
const KEY = `ghp_${'a1B2'.repeat(6)}`;
/** A key block's line, put together here so that no scanner reads this file as holding one. */
const block = (edge) => `${'-'.repeat(5)}${edge} PRIVATE ${'KEY'}${'-'.repeat(5)}`;

test('a text with nothing in it: said in words, with what was looked for and what cannot be seen, bound to its bytes', () => {
  const text = 'A sit refused place-taken names no free chair.\n\nSteps: find refused find-no-match; asked souls:sit: refused (place-taken).\nSee soulsimulation/soulsimulation#101.\n';
  const a = run([file('body.md', text)]);
  assert.equal(a.ok, true);
  assert.equal(a.result, 'nothing found');
  assert.equal(a.clean, undefined, 'no bare "clean"');
  assert.deepEqual(a.found, []);
  assert.deepEqual(a.files, [{ file: 'body.md', bytes: Buffer.byteLength(text), sha256: createHash('sha256').update(text).digest('hex'), checked: 'every line, whole', read: 'UTF-8', lines: 5, found: 0 }]);
  assert.match(a.lookedFor, /this home's own tokens.*mail addresses.*account name.*words in a row that your owner said/);
  const cannot = a.cannot.join('\n');
  for (const said of [/Only the files named were read/, /commits: each author's name and mail address/, /Meaning/, /Pictures/, /Soul and world ids and names pass/, /relative path/]) assert.match(cannot, said);
  assert.ok(!/No home was found/.test(cannot));
  assert.match(a.then, /publishing yes/);
  // With no home to compare with, it says what it then did not look for, every time.
  const bare = run([file('body2.md', 'I said finding a chair took three attempts.\n')], { home: null });
  assert.equal(bare.result, 'nothing found');
  assert.match(bare.cannot.join('\n'), /No home was found.*NOT looked for/);
  assert.ok(!/your owner said|own tokens/.test(bare.lookedFor));
});

test('each private detail is named by file and line, and its value is never repeated', () => {
  const text = ['It broke.', 'Write to pat@mail.example.co.uk', `token ${KEY}`, 'see /Users/robin/notes/x.md', 'ask robin about it', 'on robins-laptop it works', 'at 203.0.113.7', 'http://printer.local/x',
    'My owner said finding a chair took three attempts today', 'a Windows home seen from Linux: /mnt/c/Users/sam/x', 'ro\u200Bbin, split by a mark nobody sees'].join('\n');
  const a = run([file('issue.md', text)]);
  assert.equal(a.ok, false);
  assert.equal(a.code, 'develop-outgoing-found');
  assert.equal(a.result, 'found');
  assert.deepEqual(at(a, 1), []);
  assert.deepEqual(at(a, 2), ['an email address']);
  assert.deepEqual(at(a, 3), ['a key']);
  assert.ok(at(a, 4).includes('a home folder path') && at(a, 4).includes('this computer\'s home folder'));
  assert.deepEqual(at(a, 5), ['this computer\'s account name']);
  assert.deepEqual(at(a, 6), ['this computer\'s account name', 'this computer\'s name'], 'the account name glued to another word is found too');
  assert.deepEqual(at(a, 7), ['an IP address']);
  assert.deepEqual(at(a, 8), ['a local URL']);
  assert.deepEqual(at(a, 9), ['words your owner said (kept case c_0000aaaa p2)']);
  assert.deepEqual(at(a, 10), ['a home folder path']);
  assert.deepEqual(at(a, 11), ['this computer\'s account name']);
  const said = JSON.stringify(a);
  for (const value of [KEY, 'pat@mail', '203.0.113.7', 'printer.local', 'three attempts']) assert.ok(!said.includes(value), value);
  assert.match(a.then, /Nothing was sent/);
});

test('a log, a patch or a body that holds a diff is read on every line, not only the diff\'s added ones', () => {
  const patch = ['From 1111111111111111111111111111111111111111 Mon Sep 17 00:00:00 2001', 'From: Sam S <sam.s@personal-mail.com>', 'Subject: [PATCH] fix it on robins-laptop', '',
    'Tried in /Users/robin/souls with', KEY, '---', 'diff --git a/x.txt b/x.txt', '--- a/x.txt', '+++ b/x.txt', '@@ -1 +1 @@', '-old', '+new', ''].join('\n');
  const a = run([file('0001.patch', patch)]);
  assert.equal(a.result, 'found');
  assert.deepEqual(at(a, 1), [], 'the commit\'s own hash');
  assert.deepEqual(at(a, 2), ['an email address']);
  assert.deepEqual(at(a, 3), ['this computer\'s account name', 'this computer\'s name']);
  assert.ok(at(a, 5).includes('a home folder path'));
  assert.deepEqual(at(a, 6), ['a key']);
  const body = run([file('pr.md', 'Seen by sam.s@personal-mail.com on robins-laptop.\n\n```diff\ndiff --git a/x b/x\n+fine\n```\n')]);
  assert.deepEqual(at(body, 1), ['an email address', 'this computer\'s account name', 'this computer\'s name']);
});

// soulsimulation/soulsimulation#8664: the guide asks for `git log --format=fuller`, and each entry starts with a hash.
test('a log\'s own commit hashes pass; the same characters anywhere else, a key, a token of this home and a branch\'s name do not', () => {
  const hash = '0a1b2c3d4e'.repeat(4), other = 'f9e8d7c6b5'.repeat(4);
  const who = ['Author:     Sam S <sam@users.noreply.github.com>', 'AuthorDate: Tue Dec 22 17:57:00 2026 +0000', 'Commit:     Sam S <sam@users.noreply.github.com>', 'CommitDate: Tue Dec 22 17:57:00 2026 +0000', ''];
  const log = [`commit ${hash} (HEAD -> help-names)`, ...who, '    One', '', `commit ${other}`, 'Merge: 0a1b2c3 f9e8d7c', ...who, '    Two', ''].join('\n');
  assert.deepEqual(run([file('log.txt', log)]).found, []);
  assert.deepEqual(run([file('log-crlf.txt', log.replaceAll('\n', '\r\n'))]).found, []);
  // In a message, in prose, with nothing git writes after it, or not a commit's length: read as any long run is.
  const run1 = 'a long hex or base64 run';
  assert.deepEqual(at(run([file('l1.txt', log.replace('    One', `    see ${other}`))]), 7), [run1]);
  assert.deepEqual(at(run([file('l2.txt', `commit ${hash}\n\nand on\n`)]), 1), [run1]);
  assert.deepEqual(at(run([file('l3.txt', `the commit ${hash}\nAuthor: me\n`)]), 1), [run1]);
  assert.deepEqual(at(run([file('l4.txt', `commit ${hash}ab12\nAuthor: me\n`)]), 1), [run1]);
  assert.deepEqual(at(run([file('l5.txt', `commit ${KEY}\nAuthor: me\n`)]), 1), ['a key']);
  assert.deepEqual(at(run([file('l6.txt', `commit ${hash} (robin/${KEY})\nAuthor: me\n`)]), 1), ['a key', 'this computer\'s account name']);
  // A patch file's first line (`git format-patch`), and every later one in a file of several; nothing that only looks like it.
  const date = 'Mon Sep 17 00:00:00 2001', patch = (h) => [`From ${h} ${date}`, 'From: Sam S <sam@users.noreply.github.com>', 'Subject: [PATCH] One', '', '---', 'diff --git a/x b/x', '--- a/x', '+++ b/x', '@@ -1 +1 @@', '-old', '+new', '-- ', '2.50.1', ''].join('\n');
  assert.deepEqual(run([file('p1.patch', patch(hash) + patch(other))]).found, []);
  for (const [n, t, line] of [['p2', `From ${hash} ${date}\n\nand on\n`, 1], ['p3', `From ${hash} Tue Dec 22 17:57:00 2026\nFrom: me\n`, 1], ['p4', `see From ${hash} ${date}\nFrom: me\n`, 1],
    ['p5', patch(hash).replace('+new', `+From ${other} ${date}`), 11]]) assert.deepEqual(at(run([file(`${n}.patch`, t)]), line), [run1], n);
  assert.deepEqual(findingsOf(patch(hash), { secrets: [hash] }).map((f) => [f.line, f.what]), [[1, 'a token or key of this home']]);
  // A value this home keeps is found there too, whole or as a part.
  for (const secret of [hash, hash.slice(4, 20)]) assert.deepEqual(findingsOf(log, { secrets: [secret] }).map((f) => [f.line, f.what]).slice(0, 1), [[1, 'a token or key of this home']]);
});

test('in a diff the file names, the removed and the context lines are read, and `++` hides nothing', () => {
  const diff = ['diff --git a/notes/robin.txt b/notes/robin.txt', 'new file mode 100644', '--- /dev/null', '+++ b/notes/robin.txt', '@@ -1,3 +1,6 @@',
    ' const old = "someone@real-company.com";', '-const gone = "/Users/robin/old";', `+++ token ${KEY}`,
    '+const stand = "pat@example.org", bot = "1234+pat@users.noreply.github.com";', '+const hub = "http://127.0.0.1:8080/v1/config";', '+const also = "http://localhost:3000";',
    '+import { x } from "../home/home.mjs";', '+const leak = "/Users/robin/souls";', '-robin', ''].join('\n');
  const a = run([file('change.diff', diff)]);
  assert.equal(a.files[0].checked, 'every line, whole');
  const where = (line) => a.found.filter((f) => f.line === line).map((f) => `${f.what} in ${f.in}`);
  assert.deepEqual(where(1), ['this computer\'s account name in a header or other line']);
  assert.deepEqual(where(4), ['this computer\'s account name in a header or other line']);
  assert.deepEqual(where(6), ['an email address in a context line']);
  assert.ok(where(7).includes('a home folder path in a removed line'));
  assert.equal(at(a, 8)[0], 'a key');
  // Stand-ins every reader knows pass, and a folder named home inside a relative path.
  for (const line of [9, 10, 11, 12]) assert.deepEqual(at(a, line), [], `line ${line}`);
  assert.ok(where(13).includes('a home folder path in an added line'));
  assert.deepEqual(where(14), ['this computer\'s account name in a removed line']);
  // The log of commits carries their author's address.
  const log = run([file('log.txt', 'commit abc\nAuthor:     Sam S <sam.s@personal-mail.com>\nCommit:     Sam S <1+ss@users.noreply.github.com>\n\n    A fix in src/home/home.mjs\n')]);
  assert.deepEqual(log.found.map((f) => `${f.line} ${f.what}`), ['2 an email address']);
  assert.deepEqual(findingsOf(`${block('BEGIN')}\nabc\n${block('END')}\n`).map((f) => f.what), ['a key block']);
});

test('what is not UTF-8 text is not checked, said with the reason, and the whole answer fails', () => {
  const secret = `mail sam.s@personal-mail.com from /Users/robin with ${KEY}\n`;
  const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(secret, 'utf16le')]);
  const marked = run([file('ps5.txt', le)]);
  assert.equal(marked.files[0].read, 'UTF-16, decoded', 'with its mark it is decoded and read');
  assert.equal(marked.result, 'found');
  assert.ok(at(marked, 1).includes('an email address') && at(marked, 1).includes('a key'));
  const be = Buffer.from(le); be.swap16();
  assert.equal(run([file('be.txt', be)]).result, 'found');
  for (const [name, bytes, why] of [['bare16.txt', Buffer.from(secret, 'utf16le'), /NUL bytes/], ['pic.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xff, 0xfe, 0x00, 0xc3, 0x28]), /not UTF-8 text/], ['odd16.txt', Buffer.from([0xff, 0xfe, 0x00, 0xd8, 0x41, 0x00]), /not valid UTF-16/]]) {
    const a = run([file('fine.md', 'fine\n'), file(name, bytes)]);
    assert.equal(a.ok, false, name);
    assert.equal(a.code, 'develop-outgoing-unread');
    assert.equal(a.result, 'not checked', 'one unread file and the answer as a whole is not "nothing found"');
    assert.deepEqual(a.notChecked.map((n) => n.file), [name]);
    assert.match(a.notChecked[0].why, why);
    assert.equal(a.files[1].checked, false);
    assert.match(a.then, /nothing is said of what was not read/);
  }
  const big = run([file('big.txt', 'x\n'.repeat(1024 * 512 + 1))]);
  assert.equal(big.result, 'not checked');
  assert.match(big.notChecked[0].why, /too large/);
  // Found beats not checked, and both are listed.
  const both = run([file('bare16b.txt', Buffer.from(secret, 'utf16le')), file('leak.md', `${KEY}\n`)]);
  assert.equal(both.result, 'found');
  assert.equal(both.notChecked.length, 1);
});

test('this home\'s own Souls and worlds, by the names the home keeps, are something to look at and not a finding', () => {
  const own = join(dir, 'named', '.souls');
  mkdirSync(join(own, 'souls', 'mira-quill'), { recursive: true });
  writeFileSync(join(own, 'config.json'), JSON.stringify({ souls: { 'mira-quill': { name: 'Mirabel' } }, worlds: { 'harbor-nine': { url: 'https://worlds.example.org/w/harbor-nine', name: 'Saltmarsh Commons' } } }));
  const a = run([file('named.md', 'A sit was refused.\nMirabel stood in Saltmarsh\u00a0Commons (harbor-nine).\nmira-quill then left; rob\u00edn saw it, and robin_backup too.\n')], { home: own });
  assert.deepEqual(a.lookAt, [{ file: 'named.md', line: 2, what: 'one of this home\'s Souls' }, { file: 'named.md', line: 2, what: 'one of this home\'s worlds' }, { file: 'named.md', line: 3, what: 'one of this home\'s Souls' }]);
  assert.deepEqual(a.found.map((f) => `${f.line} ${f.what}`), ['3 this computer\'s account name'], 'with an accent, or glued to another word');
  assert.match(a.cannot.join('\n'), /`lookAt` says on which line/);
  const none = run([file('unnamed.md', 'Mirabel stood there.\n')]);
  assert.equal(none.lookAt, undefined, 'another home knows no such Soul');
  assert.equal(none.result, 'nothing found', 'and a name alone fails nothing');
  // A credential file is never opened for the names.
  assert.ok(!/credentials|homeSecrets/.test(readFileSync(join(here, 'private.mjs'), 'utf8')));
});

test('a loopback address excuses its own characters only, and names are read on the line as written', () => {
  const text = ['http://127.0.0.1:8787/Users/sam/souls/x', 'http://localhost:8787/pair?code=ABCD-1234', 'http://localhost:3000/files/robin/x', 'listening on 127.0.0.1:8080 and http://[::1]:9/ok', 'pat@example.org then sam.s@personal-mail.com'].join('\n');
  const a = run([file('urls.md', text)]);
  assert.deepEqual(at(a, 1), ['a home folder path']);
  assert.deepEqual(at(a, 2), ['a URL query string']);
  assert.deepEqual(at(a, 3), ['this computer\'s account name']);
  assert.deepEqual(at(a, 4), []);
  assert.deepEqual(at(a, 5), ['an email address'], 'a stand-in address does not excuse the one after it');
});

test('the owner\'s words are found across a line break, three in a row as in a search', () => {
  const a = run([file('wrapped.md', 'They told me that finding a chair\ntook three attempts.\n')]);
  assert.deepEqual(a.found.map((f) => `${f.line} ${f.what}`), ['1 words your owner said (kept case c_0000aaaa p2)']);
  assert.equal(run([file('short.md', 'took three\nattempts\n')]).result, 'found');
  const diff = run([file('wrapped.diff', 'diff --git a/x b/x\n+finding a chair\n+took three attempts\n')]);
  assert.equal(diff.result, 'found', 'and across a diff\'s added lines');
});

test('no line and no file makes it slow, and a line too long to read is not checked', () => {
  let t = Date.now();
  const long = run([file('dots.txt', `${'a.'.repeat(40_000)}\nfine\n`)]);
  assert.ok(Date.now() - t < 3000, `an 80,000-character line took ${Date.now() - t} ms`);
  assert.equal(long.result, 'not checked');
  assert.deepEqual(long.notChecked, [{ file: 'dots.txt', line: 1, why: 'a line over 1000 characters' }]);
  assert.match(long.files[0].checked, /every line but 1 too long to read/);
  // 1 MB of the worst lines the rule reads (dotted, just under the longest), and 1 MB of ordinary ones.
  for (const [name, text] of [['worst.txt', `${'a.'.repeat(499)}\n`.repeat(1049).slice(0, 1024 * 1024)], ['code.txt', 'const x = 1; // a line of code\n'.repeat(33_825).slice(0, 1024 * 1024)], ['at.txt', `${'a@'.repeat(499)}\n`.repeat(1049).slice(0, 1024 * 1024)]]) {
    t = Date.now();
    const a = run([file(name, text)]);
    assert.ok(Date.now() - t < 20_000, `${name}: 1 MB took ${Date.now() - t} ms`);
    assert.equal(a.result, 'nothing found', name);
  }
});

test('what it will not read, how it is reached, and its exit code', async () => {
  assert.throws(() => run([]), { code: 'develop-usage' });
  assert.throws(() => run([join(dir, 'missing.md')]), { code: 'develop-no-file' });
  assert.throws(() => run([dir]), { code: 'develop-no-file' });
  const a = await developCommand(['outgoing', file('ok.md', 'fine\n')], { home, env: {} });
  assert.equal(a.result, 'nothing found');
  await assert.rejects(developCommand(['outgoing', file('ok2.md', 'fine\n')], { home, env: { SOULS_AWAY_TURN_ID: 't' } }), { code: 'develop-owner-only' });
  const source = readFileSync(join(here, 'outgoing.mjs'), 'utf8') + readFileSync(join(here, 'private.mjs'), 'utf8');
  assert.ok(!/\bfetch\(|node:(https?|net|tls|dgram|child_process)|github\.mjs/.test(source), 'it reads files and sends nothing');
  assert.ok(!/writeFileSync|rmSync|renameSync/.test(source), 'and changes none');
  // The command line fails (exit 1) when anything was found or not checked, and only then.
  const cli = (f) => new Promise((done) => execFile(process.execPath, [join(here, '../cli/souls.mjs'), 'develop', 'outgoing', f],
    { encoding: 'utf8', env: { ...process.env, HOME: dir, SOULS_HOME: home } }, (error, stdout) => done({ status: error ? error.code : 0, answer: JSON.parse(stdout) })));
  const fine = await cli(file('cli-ok.md', 'fine\n')), leak = await cli(file('cli-leak.md', `${KEY}\n`)), unread = await cli(file('cli-bin.bin', Buffer.from([0xc3, 0x28])));
  assert.deepEqual([fine.status, fine.answer.result], [0, 'nothing found']);
  assert.deepEqual([leak.status, leak.answer.result], [1, 'found']);
  assert.deepEqual([unread.status, unread.answer.result], [1, 'not checked']);
});
