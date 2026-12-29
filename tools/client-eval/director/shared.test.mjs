// soulsimulation/soulsimulation#6444: how shared.mjs reads a process's footprint, ranks its times, and which Souls it may start.
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { alive } from '../../../src/home/held.mjs';
import { footprintMb, isLocal, rank, refusal, table } from './shared.mjs';

const SCRIPT = fileURLToPath(new URL('./shared.mjs', import.meta.url));

test('footprint: megabytes, whatever unit it is written in; null when there is no line', () => {
  assert.equal(footprintMb('node [41]: 64-bit    Footprint: 287 MB (16384 bytes per page)'), 287);
  assert.equal(footprintMb('node [41]: 64-bit    Footprint: 1.5 GB (16384 bytes per page)'), 1536);
  assert.equal(footprintMb('node [41]: 64-bit    Footprint: 5120 KB (16384 bytes per page)'), 5);
  assert.equal(footprintMb('no such process'), null);
});

test('rank: the nearest rank, of any order; null of nothing', () => {
  const xs = [9, 1, 5, 3, 7, 2, 8, 4, 6, 10];
  assert.equal(rank(xs, 0.5), 5);
  assert.equal(rank(xs, 0.95), 10);
  assert.deepEqual(xs.slice(0, 3), [9, 1, 5], 'the times given are left in their order');
  assert.equal(rank([], 0.5), null);
});

test('only a world on this machine is local', () => {
  const at = (host) => `ws://${host}:7402/v2/ws`, four = [127, 0, 0, 1].join('.'), six = `[${'::'}1]`;
  for (const host of [four, 'localhost', six]) assert.ok(isLocal({ gateway: at(host) }), host);
  for (const host of ['soul.game', `${four}.example.com`, 'localhost.example.com']) assert.ok(!isLocal({ gateway: at(host) }), host);
  for (const gateway of ['', undefined]) assert.ok(!isLocal({ gateway }), String(gateway));
});

/** A home with a Soul for each `[gateway, pid of its client]`. */
const homeOf = (t, souls) => {
  const home = mkdtempSync(join(tmpdir(), 'souls-shared-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  souls.forEach(([gateway, pid], k) => {
    const runtime = join(home, 'souls', `s_${String(k).repeat(32)}-0`, 'runtime');
    mkdirSync(runtime, { recursive: true });
    if (gateway) writeFileSync(join(runtime, 'copy.json'), JSON.stringify({ world: 'eden', gateway, scope: '0', actor: 'soul' }));
    if (pid) writeFileSync(join(runtime, 'daemon.lock'), JSON.stringify({ pid }));
  });
  return home;
};
const here = 'ws://localhost:7402/v2/ws', away = 'wss://soul.game/w/eden/v2/ws';

test('only a test home is measured: not the owner\'s own, none with a Soul of a world elsewhere or of none, none whose client runs', (t) => {
  const ended = spawnSync(process.execPath, ['-e', '']).pid;
  assert.equal(refusal(homeOf(t, [[here], [here, ended]])), null);
  const own = homeOf(t, [[here]]);
  assert.match(refusal(own, own), /home of this computer's owner/);
  assert.match(refusal(homeOf(t, [[here], [away]])), /^s_1+-0 is not known to be of a world on this machine/, 'one is enough');
  assert.match(refusal(homeOf(t, [[here], [null]])), /is not known to be/);
  assert.match(refusal(homeOf(t, [[here, process.pid]])), /the client of s_0+-0 runs/);
});

test('a refused home: said, and nothing started', (t) => {
  const home = homeOf(t, [[away]]), r = spawnSync(process.execPath, [SCRIPT, 'real', '--home', home, '--pkg', home, '--counts', '1'], { encoding: 'utf8', timeout: 60_000 });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^refused: s_0+-0 is not known/);
  assert.deepEqual(readdirSync(join(home, 'souls', `s_${'0'.repeat(32)}-0`, 'runtime')), ['copy.json']);
});

test('told to stop, it ends what it started first', { skip: process.platform === 'win32' && 'no signals' }, async () => {
  const code = `import { spawn } from 'node:child_process'; import { stopsWith } from ${JSON.stringify(new URL('./shared.mjs', import.meta.url).href)};
    const c = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000); console.log("up")'], { stdio: ['ignore', 'pipe', 'ignore'] });
    stopsWith(new Set([c])); c.stdout.once('data', () => console.log(c.pid)); setInterval(() => {}, 1000);`;
  const p = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'pipe', 'inherit'] });
  const pid = Number(await new Promise((ok) => p.stdout.once('data', ok)));
  assert.ok(pid > 0 && alive(pid));
  const code1 = new Promise((ok) => p.once('exit', ok));
  p.kill('SIGTERM');
  assert.equal(await code1, 143);
  assert.ok(!alive(pid), 'the one it started ended too');
});

test('the table has a row for each sample, the loop\'s longest hold of either kind', () => {
  const look = { alone: { p50: 1, p95: 2 }, together: { p50: 3, p95: 4 } };
  const rows = table([{ n: 2, kind: 'reads', arm: 'one', totalMb: 300, look, loopMs: { p95: 5, max: 6 } }, { n: 2, kind: 'real', arm: 'separate', totalMb: 640, look, beatLateMs: 9 }]).split('\n').slice(2);
  assert.deepEqual(rows, ['| 2 | reads, one | 300 MB | 150 MB | 1 / 2 ms | 3 / 4 ms | 6 ms |', '| 2 | real, separate | 640 MB | 320 MB | 1 / 2 ms | 3 / 4 ms | 9 ms |']);
});
