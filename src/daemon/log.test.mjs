// The daemon's log (souls#6351): capped at 512 KB with one older file, and a line that repeats is written once.
import { strict as assert } from 'node:assert';
import fs, { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { LOG_CAP, makeLog, olderOf, writeLogLines } from './log.mjs';
import { makeAppender } from './appender.mjs';
import { TRACE_MOST, openTrace, writeTraceLines } from '../stats/trace.mjs';
import { whyEnded } from './why-ended.mjs';
import { reconnectWait } from './reconnect.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-log-'));
after(() => rmSync(dir, { recursive: true, force: true }));
let n = 0;
const fresh = () => join(mkdtempSync(join(dir, `${n++}-`)), 'daemon.log');
const lines = (file) => readFileSync(file, 'utf8').split('\n').filter(Boolean);

test('A1: 100,000 lines stay under the cap, in the log and one older file', () => {
  const file = fresh(), log = makeLog(file);
  for (let k = 0; k < 100_000; k++) log(`frame ${k} of a long run, each one different`);
  const names = readdirSync(join(file, '..')).sort();
  assert.deepEqual(names, ['daemon.1.log', 'daemon.log']);
  for (const f of [file, olderOf(file)]) assert.ok(statSync(f).size <= LOG_CAP, `${f}: ${statSync(f).size} B`);
  assert.match(lines(file).at(-1), / frame 99999 of a long run/, 'the newest line is in daemon.log');
  assert.ok(statSync(olderOf(file)).size > LOG_CAP - 100, 'the older file holds the content before the trim');
});

test('A1: the 189 reconnect lines of the bug audit become 2', () => {
  let t = Date.parse('2026-12-06T00:00:00Z');
  const file = fresh(), log = makeLog(file, { now: () => t });
  for (let k = 0; k < 189; k++) { log(`socket closed (1006, at hello); again in ${2500 + (k * 37) % 2500} ms`); t += 2857; }
  log('signed in: stream.resumed');
  const got = lines(file);
  assert.equal(got.length, 3, got.join('\n'));
  assert.match(got[0], /socket closed \(1006, at hello\); again in 2500 ms$/);
  assert.match(got[1], /… the same, 188 times in 8 min 57 s$/);
  assert.match(got[2], /signed in: stream\.resumed$/);
});

test('A3: a day with no world: the log of every dial stays a few kilobytes', () => {
  let t = 0;
  const file = fresh(), log = makeLog(file, { now: () => t });
  for (let attempt = 0; t < 86_400_000; attempt++) {
    const wait = reconnectWait(attempt, 0, Math.random, t);
    log(`socket closed (1006, at hello); again in ${wait} ms`);
    t += wait;
  }
  assert.ok(statSync(file).size < 20_000, `${statSync(file).size} B`);
});

test('a drop of two lines (given up, then closed) repeating is written once too', () => {
  let t = 0;
  const file = fresh(), log = makeLog(file, { now: () => t });
  for (let k = 0; k < 50; k++) {
    log('not signed in within 5000 ms (at hello, state 0); giving it up');
    log(`socket closed (1006, at hello); again in ${300 + k} ms`);
    t += 8000;
  }
  log('signed in: stream.resumed');
  const got = lines(file);
  assert.equal(got.length, 4, got.join('\n'));
  assert.match(got[2], /… the same, 98 times in 6 min 32 s$/);
});

test('a run of the same line is closed every 10 minutes, and a different number elsewhere is a different line', () => {
  let t = 0;
  const file = fresh(), log = makeLog(file, { now: () => t });
  for (let k = 0; k < 360; k++) { log('socket closed (1006, at hello); again in 5000 ms'); t += 5000; } // 30 min
  assert.equal(lines(file).length, 5, 'a line and its count for each 10 minutes; the last run still open');
  log('synced (resume): 3 of 4 records in 1 rounds, 120 B, 8 ms');
  log('synced (resume): 4 of 4 records in 1 rounds, 120 B, 8 ms');
  const got = lines(file);
  assert.equal(got.length, 8, got.join('\n'));
  assert.match(got[5], /… the same, 119 times in 9 min 55 s$/);
  assert.match(got.at(-1), /4 of 4 records/);
});

test('A1 trap: output written to the file by others (a crash trace) is counted within 100 lines', () => {
  const file = fresh(), log = makeLog(file);
  log('started');
  appendFileSync(file, 'x'.repeat(LOG_CAP)); // the process's own error stream, open on the same file
  for (let k = 0; k < 150; k++) log(`line ${k}`);
  assert.ok(statSync(file).size < LOG_CAP, `${statSync(file).size} B`);
});

test('A4: a failed start\'s last line is read from the log\'s tail', () => {
  const file = fresh();
  writeFileSync(file, `${'2026-12-06T00:00:00.000Z an old line\n'.repeat(11_000)}2026-12-06T00:00:01.000Z not started: no-seat\n`);
  assert.ok(statSync(file).size > 400_000);
  assert.deepEqual(whyEnded(file), { line: 'not started: no-seat', broke: false });
  assert.equal(whyEnded(join(dir, 'none.log')).line, 'no log');
});

// soulsimulation/soulsimulation#8723: the daemon hands its lines to a thread that appends them (`appender.mjs`).
const numbers = (file) => lines(file).map((l) => Number(/ line (\d+)$/.exec(l)[1]));
const consecutive = (xs) => xs.every((x, k) => k === 0 || x === xs[k - 1] + 1);

test('#8723: lines handed to the thread are written in order, the cap and older file kept; flushed() once all are on disk', async () => {
  const file = fresh(), appender = makeAppender(), log = makeLog(file, { appender, cap: 16 * 1024 });
  for (let k = 0; k < 5000; k++) log(`line ${k}`);
  assert.ok(appender.pending > 0, 'handed over, not written on the loop');
  await appender.flushed();
  assert.equal(appender.pending, 0);
  assert.equal(appender.flushed(), null, 'nothing waits');
  const now = numbers(file), older = numbers(olderOf(file));
  assert.ok(consecutive(now) && consecutive(older), 'each file in the order written');
  assert.equal(now.at(-1), 4999, 'the last line written');
  assert.equal(older.at(-1) + 1, now[0], 'the older file ends where the log begins');
  for (const f of [file, olderOf(file)]) assert.ok(statSync(f).size <= 16 * 1024, `${f}: ${statSync(f).size} B`);
  appender.stopSync();
});

test('#8723: a stop writes what the thread has not, in order, on the loop; a line after it is written at once', () => {
  const file = fresh(), appender = makeAppender(), log = makeLog(file, { appender });
  for (let k = 0; k < 3000; k++) log(`line ${k}`);
  appender.stopSync();
  assert.equal(appender.pending, 0);
  assert.deepEqual(numbers(file), Array.from({ length: 3000 }, (_, k) => k), 'every line, once, in order');
  log('line 3000');
  assert.equal(numbers(file).at(-1), 3000);
});

test('#8723: the trace through the thread: read after flushed() gives every record, in order', async () => {
  const rt = mkdtempSync(join(dir, 'trace-')), appender = makeAppender(), tr = openTrace(rt, { appender });
  for (let k = 0; k < 200; k++) tr.write({ k: 'cmd', op: 'look', bytes: k });
  await appender.flushed();
  assert.deepEqual(tr.read().map((r) => r.bytes), Array.from({ length: 200 }, (_, k) => k));
  appender.stopSync();
});

test('#8723: a process that exits with lines still handed over writes them first', () => {
  const file = fresh();
  const child = `
    import { makeAppender } from ${JSON.stringify(new URL('./appender.mjs', import.meta.url).href)};
    import { makeLog } from ${JSON.stringify(new URL('./log.mjs', import.meta.url).href)};
    const appender = makeAppender(), log = makeLog(${JSON.stringify(file)}, { appender });
    log('line 0');
    await appender.flushed();
    for (let k = 1; k < 2000; k++) log('line ' + k);
    process.exit(appender.pending ? 5 : 6); // 6: no thread took them, each was written here at once
  `;
  // A file, not `-e`: Node starts no thread under `--input-type`, and each line would be written on the loop at once.
  writeFileSync(`${file}.mjs`, child);
  const r = spawnSync(process.execPath, [`${file}.mjs`], { encoding: 'utf8' });
  assert.equal(r.status, 5, r.stderr);
  assert.deepEqual(numbers(file), Array.from({ length: 2000 }, (_, k) => k));
});

// soulsimulation/soulsimulation#8737: a write that fails partway, as on a full disk: `bytes` of it are written, `then` runs
// (another process's append), and it fails. Once, or each time for a write that holds `holding`.
const real = { appendFileSync: fs.appendFileSync, writeSync: fs.writeSync };
function failing({ bytes, then = () => {}, holding = null }, run) {
  let armed = true, partway = false;
  const full = () => { partway = false; armed = holding !== null; then(); throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' }); };
  const fails = (data) => armed && (holding === null || String(data).includes(holding));
  fs.appendFileSync = (file, data, options) => {
    if (!fails(data)) return real.appendFileSync(file, data, options);
    if (bytes) real.appendFileSync(file, Buffer.from(data).subarray(0, bytes), options);
    return full();
  };
  fs.writeSync = (fd, data, at = 0, ...rest) => {
    if (partway) return full();
    if (!fails(data)) return real.writeSync(fd, data, at, ...rest);
    if (!bytes) return full();
    partway = true;
    return real.writeSync(fd, data, at, bytes);
  };
  syncBuiltinESMExports();
  try { run(); } finally { Object.assign(fs, real); syncBuiltinESMExports(); }
}
const BATCH = [1, 2, 3, 4, 5].map((k) => `line ${k}\n`).join(''); // 7 bytes a line
for (const [what, write] of [['log', (file, text) => writeLogLines(file, text, LOG_CAP, new Map())], ['trace', (file, text) => writeTraceLines(file, text, TRACE_MOST)]]) {
  const after = (fault, { held = 'line 0\n' } = {}) => {
    const file = fresh();
    writeFileSync(file, held);
    failing({ ...fault, ...(fault.then ? { then: () => fault.then(file) } : {}) }, () => write(file, BATCH));
    write(file, 'line 6\n');
    return readFileSync(file, 'utf8');
  };
  test(`#8737 the ${what}: a batch whose write fails partway stands once, but the line it broke off in`, () => {
    assert.equal(after({ bytes: 17 }), 'line 0\nline 1\nline 2\nlin\nline 4\nline 5\nline 6\n', 'in line 3');
    assert.equal(after({ bytes: 31 }), 'line 0\nline 1\nline 2\nline 3\nline 4\nlin\nline 6\n', 'in the last line');
    assert.equal(after({ bytes: 14 }), `line 0\n${BATCH}line 6\n`, 'between two lines: none lost');
    assert.equal(after({ bytes: 20 }), `line 0\n${BATCH}line 6\n`, 'before a line\'s end alone: none lost');
    assert.equal(after({ bytes: 0 }), `line 0\n${BATCH}line 6\n`, 'nothing written: none lost');
  });
  test(`#8737 the ${what}: a line whose every write fails is the only one lost`, () => {
    assert.equal(after({ bytes: 0, holding: 'line 3' }), 'line 0\nline 1\nline 2\nline 4\nline 5\nline 6\n');
  });
  test(`#8737 the ${what}: a line another process appends after the failed write stays, on the line of the part left there`, () => {
    assert.equal(after({ bytes: 17, then: (file) => real.appendFileSync(file, 'theirs\n') }), 'line 0\nline 1\nline 2\nlintheirs\nline 4\nline 5\nline 6\n');
    assert.equal(after({ bytes: 14, then: (file) => real.appendFileSync(file, 'theirs\n') }), 'line 0\nline 1\nline 2\ntheirs\nline 3\nline 4\nline 5\nline 6\n');
  });
  test(`#8737 the ${what}: a part an earlier process left is ended before the first line`, () => {
    const file = fresh();
    writeFileSync(file, 'line 0\nlin');
    write(file, BATCH);
    assert.equal(readFileSync(file, 'utf8'), `line 0\nlin\n${BATCH}`);
  });
}
