// The daemon's log (souls#6351): capped at 512 KB with one older file, and a line that repeats is written once.
import { strict as assert } from 'node:assert';
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { LOG_CAP, makeLog, olderOf } from './log.mjs';
import { lastLine } from './client.mjs';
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
  assert.equal(lastLine(file), 'not started: no-seat');
  assert.equal(lastLine(join(dir, 'none.log')), 'no log');
});
