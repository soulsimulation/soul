// An answer longer than a pipe holds arrives whole, though the command ends at once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { printWhole } from './whole.mjs';

const path = (file) => fileURLToPath(new URL(file, import.meta.url)), sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** What `node <args>` prints for a reader that takes nothing for `lateMs`; with `most`, it goes after so many characters. */
const read = (args, { lateMs = 0, most = Infinity, env = process.env } = {}) => new Promise((ok, no) => {
  const p = spawn(process.execPath, args, { env, stdio: ['ignore', 'pipe', 'pipe'] }), all = { out: '', err: '' };
  for (const [name, stream] of [['out', p.stdout], ['err', p.stderr]]) stream.setEncoding('utf8').on('data', (d) => { if ((all[name] += d).length >= most) stream.destroy(); });
  p.on('error', no);
  p.on('close', (code) => ok({ ...all, code }));
  sleep(lateMs); // this whole process: nothing is read
});
/** `code` in a process of its own, `printWhole` at hand. */
const script = (code) => ['--input-type=module', '-e', `import { ifRead, printWhole } from ${JSON.stringify(new URL('./whole.mjs', import.meta.url).href)}; ${code}`];
// 84 KB, more than a pipe holds, in 28,000 characters: Windows takes no more than 32,767 on a command line.
const LONG = '長'.repeat(28_000);

// Two made-up Souls: which one is meant is asked back with the whole command, once with each one's name.
const TWO = ['a', 'b'].map((c) => `s_${c.repeat(32)}-1`);
// The creator of two worlds with a long name each: which one is meant is asked back, both named.
const GOD = `c_${'ab'.repeat(16)}-4`, CREATES = { eden: GOD, mars: `${GOD}-in-mars` };
for (const [who, file, args] of [['god mode', '../creator/souls-god.mjs', ['status']], ['a Soul', './souls.mjs', ['act', LONG]]]) test(`${who}'s long refusal comes whole to a slow reader, and its code`, async () => {
  const home = mkdtempSync(join(tmpdir(), 'whole-'));
  mkdirSync(join(home, '.souls'));
  writeFileSync(join(home, '.souls', 'config.json'), JSON.stringify({ worlds: Object.fromEntries(Object.keys(CREATES).map((world) => [world, { url: 'http://127.0.0.1:1/', name: LONG }])),
    souls: Object.fromEntries([...TWO.map((id, i) => [id, { name: ['Juno', 'Pip'][i], world: 'eden' }]), ...Object.entries(CREATES).map(([world, id]) => [id, { name: 'Creator', world }])]) }));
  writeFileSync(join(home, '.souls', 'credentials.json'), JSON.stringify({ souls: Object.fromEntries([...TWO.map((id) => [id, { eden: { token: `soul-${id.slice(2)}.${'cd'.repeat(32)}` } }]),
    ...Object.entries(CREATES).map(([world, id]) => [id, { [world]: { token: `creator-${GOD.slice(2)}.${'cd'.repeat(32)}` } }])]) }), { mode: 0o600 });
  try {
    const { out, code } = await read([path(file), ...args], { lateMs: 2_000, env: { ...process.env, HOME: home, SOULS_HOME: join(home, '.souls') } });
    assert.ok(out.length > LONG.length, `${out.length} of more than ${LONG.length} characters came`);
    assert.deepEqual([JSON.parse(out).ok, code], [false, 1]);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test('output and errors, characters of several bytes, 300,000 of them each, in their order, and the exit code after them', async () => {
  const { out, err, code } = await read(script("for (const s of [process.stdout, process.stderr]) { printWhole('ä'.repeat(300_000), s); printWhole('end', s); } process.exit(3);"), { lateMs: 500 });
  assert.deepEqual([out === `${'ä'.repeat(300_000)}end`, err === out, code], [true, true, 3]);
});

test('a pipe of 8 KB, as Linux gives one to who has many open', { skip: process.platform !== 'linux' && 'only Linux sets a pipe\'s size' }, () => {
  const reader = 'import fcntl, os, subprocess, sys, time\nr, w = os.pipe()\nassert fcntl.fcntl(w, 1031, 8192) == 8192\np = subprocess.Popen(sys.argv[1:], stdout=w)\nos.close(w)\ntime.sleep(1)\nprint(len(os.fdopen(r, "rb").read()), p.wait())';
  const p = spawnSync('python3', ['-c', reader, process.execPath, ...script("printWhole('x'.repeat(200_000)); process.exit(3);")], { encoding: 'utf8' });
  assert.equal(p.stdout.trim(), '200000 3', p.stderr);
});

test('whatever a pipe takes at once, all of it goes in, in order', () => {
  for (const takes of [1, 8_192, 65_536]) {
    let got = '', room = 0, waits = 0;
    const write = (fd, bytes, at) => {
      if (!room) throw Object.assign(new Error('full'), { code: 'EAGAIN' });
      const n = Math.min(room, bytes.length - at);
      got += bytes.toString('latin1', at, at + n);
      room -= n;
      return n;
    };
    const text = Array.from({ length: takes === 1 ? 50 : 20_000 }, (_, i) => `${i},`).join('');
    assert.equal(printWhole(text, { fd: 1, writableLength: 0 }, { write, wait: () => { waits++; room = takes; }, windows: false }), true);
    assert.deepEqual([got === text, waits], [true, Math.ceil(text.length / takes)]);
  }
});

test('a reader that goes ends nothing: no error, the same code; and what prints for ever can end on it', async () => {
  const { code, err } = await read(script("printWhole('x'.repeat(2_000_000)); printWhole('more'); process.exitCode = 3;"), { most: 1 });
  assert.deepEqual([code, err], [3, '']);
  // Windows' own way of it is taken here too: there the stream alone hears that the reader has gone.
  for (const way of ['{}', '{ windows: true }']) {
    const on = await read(script(`let n = 0; while (printWhole('x'.repeat(10_000), process.stdout, ${way}) && n < 20_000) { n++; await new Promise((ok) => setImmediate(ok)); } process.exitCode = n < 20_000 ? 0 : 1;`), { most: 1 });
    assert.deepEqual([on.code, on.err], [0, ''], way);
  }
});

test('what nobody read is not told as shown; what was read is', async () => {
  const code = script("await ifRead(printWhole('x'.repeat(2_000_000)), () => printWhole('told', process.stderr));");
  assert.deepEqual([(await read(code, { most: 1 })).err, (await read(code)).err], ['', 'told']);
  // It went after the last of it was printed: seen only by asking once more, as always on Windows.
  const later = await read(script("printWhole('x'.repeat(2_000_000)); await ifRead(true, () => printWhole('told', process.stderr)); process.exitCode = 3;"), { most: 1 });
  assert.deepEqual([later.err, later.code], ['', 3]);
  const tells = readFileSync(path('./souls.mjs'), 'utf8').split('\n').filter((l) => /if \(req\.tell\)/.test(l));
  assert.deepEqual([tells.length, tells.every((l) => l.includes('await ifRead(!unread, () => ask({ op: \'told\''))], [1, true], 'an owner\'s words count as shown only when they were read');
});

test('what stands in line before it goes first; any other fault is told', () => {
  const handed = [];
  printWhole('b', { writableLength: 1, fd: 1, write: (t) => handed.push(t) }, { write: () => assert.fail('not past the line') });
  assert.deepEqual(handed, ['b']);
  assert.throws(() => printWhole('b', { writableLength: 0, fd: 1 }, { write: () => { throw Object.assign(new Error('disk'), { code: 'EIO' }); }, windows: false }), { code: 'EIO' });
});

test('every way out of the two commands: what is not printed whole is waited for', () => {
  for (const file of ['../creator/souls-god.mjs', './souls.mjs']) {
    const left = readFileSync(path(file), 'utf8').split('\n').filter((l) => /process\.std(out|err)\.write\(|console\.(log|error)\(/.test(l) && !/^\s*(\/\/|\*)/.test(l));
    // The two streams (`next`, `listen`) and `turn`: each waits until its last line is taken.
    assert.deepEqual(left.filter((l) => !/new Promise\(\(ok(, no)?\) => process\.stdout\.write\(|^export async function nextCommand|await stream\(/.test(l)), [], file);
  }
});
