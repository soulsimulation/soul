import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { bornHere } from '../home/holder.mjs';
import { lostTo, takeLock } from './take-lock.mjs';

const SOUL = 's_lock', OTHER = 2 ** 30 + 1;
const folder = (t) => { const dir = mkdtempSync(join(tmpdir(), 'souls-lock-')); t.after(() => rmSync(dir, { recursive: true, force: true })); return join(dir, 'daemon.lock'); };
const read = (lock) => JSON.parse(readFileSync(lock, 'utf8'));

test('#11901: another start that takes the old lock over while this one asks about it keeps it: one client, never two', (t) => {
  const lock = folder(t), asked = [];
  writeFileSync(lock, JSON.stringify({ pid: 2 ** 30, soul: SOUL, born: 't1' }));
  const holds = (file, held) => {
    asked.push(held.pid);
    if (asked.length > 1) return 'held';
    rmSync(file); writeFileSync(file, JSON.stringify({ pid: OTHER, soul: SOUL, born: 't2' })); // the other start, meanwhile
    return 'other';
  };
  assert.deepEqual(takeLock(lock, SOUL, { holds }), { held: OTHER });
  assert.deepEqual([asked, read(lock).pid], [[2 ** 30, OTHER], OTHER]);
});

test('#11901: the same process number started anew meanwhile is another holder too', (t) => {
  const lock = folder(t); let n = 0;
  writeFileSync(lock, JSON.stringify({ pid: OTHER, soul: SOUL, born: 't1' }));
  const holds = (file, held) => { if (n++) return 'held'; writeFileSync(file, JSON.stringify({ ...held, born: 't2' })); return 'other'; };
  assert.deepEqual(takeLock(lock, SOUL, { holds }), { held: OTHER });
  assert.equal(read(lock).born, 't2');
});

test('a free lock is made, and a dead one taken over: it names this process and when it started', (t) => {
  const lock = folder(t);
  assert.deepEqual(takeLock(lock, SOUL), { left: null });
  assert.deepEqual(read(lock), { pid: process.pid, soul: SOUL, born: bornHere() });
  writeFileSync(lock, JSON.stringify({ pid: 2 ** 30, soul: SOUL }));
  assert.match(takeLock(lock, SOUL).left, /^took over the lock left by process 1073741824, which has ended$/);
  assert.equal(read(lock).pid, process.pid);
  assert.equal(lostTo(lock), null);
  writeFileSync(lock, JSON.stringify({ pid: OTHER, soul: SOUL }));
  assert.equal(lostTo(lock), OTHER, 'another start slipped in: this one ends before it listens');
});
