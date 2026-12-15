// soul#328: a save never ends a Soul's daemon. On Windows the rename that replaces `runtime/daemon.json` can fail with
// EPERM while another program (a virus scanner, an indexer) holds the file open for a moment. Here the daemon runs
// with its file system's renameSync stubbed to fail like that, for daemon.json only: a few times, then every time.
// No gateway is needed: the daemon's gateway refuses, and its commands still answer.

import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from './client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOUL = 's_savetest';
const DAEMON = join(dirname(fileURLToPath(import.meta.url)), 'daemon.mjs');
const dir = mkdtempSync(join(tmpdir(), 'souls-save-'));
const running = [];

// Loaded before the daemon: a rename onto daemon.json fails with EPERM, as Windows says it, RENAME_FAILS times.
const STUB = `data:text/javascript,${encodeURIComponent(`
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
const most = process.env.RENAME_FAILS === 'all' ? Infinity : Number(process.env.RENAME_FAILS);
const real = fs.renameSync;
let failed = 0;
fs.renameSync = (from, to) => {
  if (String(to).endsWith('daemon.json') && String(from).endsWith('.tmp') && failed < most) {
    failed++;
    throw Object.assign(new Error(\`EPERM: operation not permitted, rename '\${from}' -> '\${to}'\`), { code: 'EPERM', syscall: 'rename' });
  }
  return real(from, to);
};
syncBuiltinESMExports();
`)}`;

after(async () => {
  for (const rt of running) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await removeDir(dir);
});

async function start(name, fails) {
  const home = join(dir, name, '.souls');
  mkdirSync(home, { recursive: true });
  // A gateway on a port nothing listens on: the daemon runs, reconnecting, and answers its socket.
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: 'ws://127.0.0.1:1/v2/ws' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [SOUL]: { local: { token: `soul-${'5e'.repeat(16)}-2.${randomBytes(32).toString('hex')}` } } } }), { mode: 0o600 });
  const rt = runtimeOf(home, SOUL), out = openSync(rt.log, 'a', 0o600);
  const child = spawn(process.execPath, ['--import', STUB, DAEMON, '--home', home, '--soul', SOUL, '--pkg', PKG],
    { cwd: rt.dir, stdio: ['ignore', out, out], env: { PATH: process.env.PATH ?? '', RENAME_FAILS: String(fails) } });
  closeSync(out);
  running.push(rt);
  let ended = null;
  child.on('exit', (code) => { ended = code; });
  for (const until = Date.now() + 30_000; ;) {
    const s = await request(rt.socket, { op: 'status' }, 3000).catch(() => null);
    if (s?.ok) return { rt, ended: () => ended };
    assert.equal(ended, null, `the daemon ended (${ended}): ${existsSync(rt.log) ? readFileSync(rt.log, 'utf8').slice(-800) : ''}`);
    assert.ok(Date.now() < until, 'the daemon answers its status within 30 s');
    await new Promise((ok) => setTimeout(ok, 100));
  }
}

const rule = (n) => ({ when: { event: `test:save-${n}` }, why: `Saved ${n}` });
const saveLines = (rt) => readFileSync(rt.log, 'utf8').split('\n').filter((l) => / save(-failed)?: /.test(l));
const saved = (rt) => (existsSync(rt.state) ? readFileSync(rt.state, 'utf8') : '');
// soulsimulation/soulsimulation#8391: a save is written by the saver's thread, after the answer: waited for here.
async function until(f, ms = 10_000) {
  for (const end = Date.now() + ms; !f();) { assert.ok(Date.now() < end, 'in time'); await new Promise((ok) => setTimeout(ok, 50)); }
}

test('a rename held twice (EPERM): the daemon answers, the save is made on a later try, one log line', async () => {
  const { rt, ended } = await start('held', 2);
  for (const n of [1, 2]) assert.equal((await request(rt.socket, { op: 'wake', do: 'add', rule: rule(n) }, 5000)).ok, true);
  assert.equal((await request(rt.socket, { op: 'status' }, 5000)).ok, true, 'still answering');
  await until(() => /test:save-2/.test(saved(rt)) && saveLines(rt).length > 0);
  assert.match(saved(rt), /test:save-2/, 'daemon.json holds the last rule');
  const lines = saveLines(rt);
  assert.equal(lines.length, 1, lines.join('\n'));
  assert.match(lines[0], /save: daemon\.json made after 2 held tries$/);
  assert.equal(ended(), null);
});

test('every rename fails (EPERM): the daemon answers, and the failure is logged once', async () => {
  const { rt, ended } = await start('failing', 'all');
  for (const n of [1, 2, 3]) assert.equal((await request(rt.socket, { op: 'wake', do: 'add', rule: rule(n) }, 5000)).ok, true);
  const status = await request(rt.socket, { op: 'status' }, 5000);
  assert.equal(status.ok, true, 'still answering');
  await until(() => saveLines(rt).length > 0);
  await new Promise((ok) => setTimeout(ok, 1000)); // the saves after the first, each failing, logged no more
  assert.doesNotMatch(saved(rt), /test:save-/, 'nothing replaced daemon.json');
  const lines = saveLines(rt);
  assert.equal(lines.length, 1, lines.join('\n'));
  assert.match(lines[0], /save-failed: daemon\.json not replaced \(EPERM, 6 tries\); the daemon runs on and the next save tries again$/);
  assert.equal(ended(), null);
});
