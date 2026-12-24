// soulsimulation/soulsimulation#8668: on a runner whose disk stalled (#8638) each client's beat came 3.5 to 4.1 s
// apart. With every write under the Soul's home held 1000 ms (slow-storage-fixture.mjs) the daemon's beat comes as far
// apart (median 2 s, worst 4 s over 60 beats), and the loop is held only by the lines it appends to its own log
// (`daemon.log`) and trace (`trace.jsonl`). soulsimulation/soulsimulation#8723 moved those appends to a thread of
// their own (`appender.mjs`): with every write held 1000 ms, nothing spared, the beat keeps its second. That is what
// this test keeps: a new write on the loop's way (in the beat or in a command's answer) makes the beat late here, and
// the held calls it names say where. A beat is late here only by what the daemon's own loop was busy or held: a loaded
// runner that wakes an idle loop a second late is not the daemon's (soulsimulation/soulsimulation#8757). And a stop under
// the same holds ends within STOP_MS with every line written.
// No gateway is needed: the daemon's gateway refuses, and its beat and commands go on.

import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { request } from './client.mjs';
import { beatCalls, loopWrites, ownLate, spread, startSlow } from './slow-storage-fixture.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-slow-storage-'));
const kills = [];
after(async () => {
  for (const kill of kills) await kill();
  await removeDir(dir);
});

const BEATS = 12, WRITE_MS = 1000, LATE_MS = 500;
// A stop under held writes: the saver's last state (its open, write, flush and rename, each held) and the log's and
// trace's last appends (the open and the write each held), the lock released: about 11 s measured here; the bound leaves
// room for a busy runner.
const STOP_MS = 20_000;
/** Whether `r` is a held call of an append of log or trace lines: `appendEach` opens the file and writes (#8737). */
const isAppend = (r) => (r.call === 'openSync' || r.call === 'writeSync') && r.site.startsWith('daemon/log.mjs:');
const stamps = (text) => text.split('\n').filter(Boolean).map((l) => l.slice(0, 24));

test('#8668, #8723: with every write held 1 s, the beat keeps its second, idle and answering; a stop ends in time and loses nothing', async () => {
  const d = await startSlow(join(dir, 'held', '.souls'), { writeMs: WRITE_MS });
  kills.push(d.kill);
  const beats = () => d.records().filter((r) => r.k === 'beat' && r.gap !== null);
  const from = beats().length, start = d.records().length;
  // Idle: the beat alone.
  while (beats().length < from + BEATS) await new Promise((ok) => setTimeout(ok, 250));
  const idle = spread(beats().slice(from).map(ownLate)), answering = beats().length;
  // Answering: `status`, and a wake rule added, whose answer waits for its save on the saver's thread.
  const answers = [];
  for (let i = 0; beats().length < answering + BEATS; i++) {
    const op = i % 4 === 0 ? 'wake' : 'status';
    const said = await request(d.rt.socket, op === 'wake' ? { op, do: 'add', rule: { when: { event: `test:slow-${i}` }, why: 'A save under slow storage' } } : { op }, 60_000);
    // Its answer went out once the lines before it were written: its own trace line, which names its length, is on disk.
    answers.push(`${op} ${Buffer.byteLength(JSON.stringify(said)) + 1}`); // and its line end
    const traced = readFileSync(join(d.rt.dir, 'trace.jsonl'), 'utf8').split('\n').filter((l) => l.includes('"k":"cmd"')).map((l) => JSON.parse(l)).map((c) => `${c.op} ${c.bytes}`);
    // Each line stands for one answer. Others may ask this daemon too: a client command looks at every one that runs here.
    const missing = answers.filter((a) => { const at = traced.indexOf(a); if (at >= 0) traced.splice(at, 1); return at < 0; });
    assert.deepEqual(missing, [], 'each command answered is in the trace when its answer comes');
    await new Promise((ok) => setTimeout(ok, 250));
  }
  const records = d.records(), seen = beats().slice(answering), late = spread(seen.map(ownLate));
  assert.ok(idle.worst < LATE_MS, `idle, the daemon makes no beat ${LATE_MS} ms late: ${JSON.stringify(idle)}`);
  const held = Object.keys(beatCalls(records)).filter((c) => !/^(statSync|existsSync|readFileSync|readdirSync|lstatSync) /.test(c));
  assert.deepEqual(held, [], `no write is held inside a beat: ${held.join(', ')}`);
  assert.deepEqual(loopWrites(records.slice(start)), [], 'no write is held on the loop between beats');
  assert.ok(late.worst < LATE_MS, `the daemon makes no beat ${LATE_MS} ms late: ${JSON.stringify(late)}; ${
    JSON.stringify(seen.map((b) => [b.gap, b.active]))} [time since the beat before, of it busy or held]`);
  // The holds were real: the saver's writes, on its own thread, each took the stall.
  assert.ok(records.some((r) => r.k === 'call' && r.thread !== 'loop' && r.call === 'sync (promise)' && r.file === 'daemon.json.tmp' && r.ms >= WRITE_MS - 50), 'the saver\'s flush was held');
  assert.ok(records.some((r) => r.k === 'call' && r.thread !== 'loop' && isAppend(r) && r.call === 'writeSync' && r.file === 'daemon.log' && r.ms >= WRITE_MS - 50), 'the log\'s appends were held, off the loop');

  // A stop under the same holds: answered within STOP_MS, its own line last, every line in the order written.
  const mark = d.records().length, t0 = performance.now();
  const stopped = await request(d.rt.socket, { op: 'stop' }, 60_000);
  const stopMs = Math.round(performance.now() - t0);
  assert.equal(stopped.ok, true);
  assert.ok(stopMs < STOP_MS, `a stop under held writes ends within ${STOP_MS} ms: ${stopMs} ms`);
  const log = readFileSync(d.rt.log, 'utf8'), trace = readFileSync(join(d.rt.dir, 'trace.jsonl'), 'utf8');
  assert.match(log, / stopping\n$/, 'the stop\'s own line, written before its answer, is the last');
  for (const [name, text] of [['daemon.log', log], ['trace.jsonl', trace.replace(/^\{"t":(\d+).*$/gm, (_, t) => new Date(Number(t)).toISOString())]]) {
    const at = stamps(text);
    assert.deepEqual(at, [...at].sort(), `${name}: its lines in the order they were written`);
  }
  // The lock is released only once the stop's lines are written: a daemon started next never writes the same files
  // beside them. The lock's removal is the stop's first removal from daemon.mjs.
  const after = d.records().slice(mark);
  const unlock = after.findIndex((r) => r.k === 'holding' && r.call === 'rmSync' && r.site.startsWith('daemon/daemon.mjs:'));
  const appends = after.map((r, k) => [r, k]).filter(([r]) => isAppend(r));
  assert.ok(unlock > 0 && appends.length > 0, `the stop's held calls: ${JSON.stringify(after.map((r) => `${r.k} ${r.call} ${r.site}`))}`);
  assert.deepEqual(appends.filter(([, k]) => k > unlock).map(([r]) => `${r.k} ${r.thread} ${r.site}`), [], 'no log or trace append after the lock is released');
  console.log(JSON.stringify({ issue: 8723, idle, answering: late, gaps: spread(beats().slice(from).map((b) => b.gap)), stopMs }));
});

// On Windows a TERM sent to a process ends it outright, before any handler runs: there is no stop to test there.
const TERM_ENDS_OUTRIGHT = process.platform === 'win32' && 'a TERM on Windows ends the process before any handler runs';
test('#8723: a stop by TERM sends the answers already made, waiting for their lines, before the process ends', { skip: TERM_ENDS_OUTRIGHT }, async () => {
  const d = await startSlow(join(dir, 'term', '.souls'), { writeMs: WRITE_MS });
  kills.push(d.kill);
  const traceHolds = () => d.records().filter((r) => r.k === 'holding' && r.thread !== 'loop' && isAppend(r) && r.file === 'trace.jsonl').length;
  const before = traceHolds();
  // A status asked: its answer is made at once and waits for its trace line, whose append the disk holds 1 s.
  const asked = request(d.rt.socket, { op: 'status' }, 60_000);
  for (const until = Date.now() + 30_000; traceHolds() === before;) {
    assert.ok(Date.now() < until, 'the status\'s trace line was being written within 30 s');
    await new Promise((ok) => setTimeout(ok, 20));
  }
  d.signal('SIGTERM');
  const answer = await asked;
  assert.equal(answer.ok, true, 'the answer made before the stop was sent');
  assert.equal(await d.ended, 0);
  assert.match(readFileSync(d.rt.log, 'utf8'), / stopping\n$/);
});

test('#8723: a stop asked on another connection sends the answer already made, waiting for its lines, before the process ends', async () => {
  const d = await startSlow(join(dir, 'asked-stop', '.souls'), { writeMs: WRITE_MS });
  kills.push(d.kill);
  const traceHolds = () => d.records().filter((r) => r.k === 'holding' && r.thread !== 'loop' && isAppend(r) && r.file === 'trace.jsonl').length;
  const before = traceHolds();
  // A status asked: its answer is made at once and waits for its trace line, whose append the disk holds 1 s.
  const asked = request(d.rt.socket, { op: 'status' }, 60_000);
  for (const until = Date.now() + 30_000; traceHolds() === before;) {
    assert.ok(Date.now() < until, 'the status\'s trace line was being written within 30 s');
    await new Promise((ok) => setTimeout(ok, 20));
  }
  const stopped = await request(d.rt.socket, { op: 'stop' }, 60_000);
  assert.equal(stopped.ok, true);
  assert.equal((await asked).ok, true, 'the answer made before the stop was sent');
  assert.equal(await d.ended, 0);
  assert.match(readFileSync(d.rt.log, 'utf8'), / stopping\n$/);
});
