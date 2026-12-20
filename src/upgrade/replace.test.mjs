import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { replaceFile } from './replace.mjs';

function files(t) {
  const dir = mkdtempSync(join(tmpdir(), 'soul-replace-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const from = join(dir, 'next'), to = join(dir, 'installed');
  writeFileSync(from, 'new'); writeFileSync(to, 'old');
  return { from, to };
}

test('a temporary Windows reader leaves the old client whole until the atomic replacement succeeds', t => {
  const { from, to } = files(t), sleeps = [], errors = ['EPERM', 'EACCES', 'EBUSY'];
  let calls = 0;
  replaceFile(from, to, { platform: 'win32', sleep: ms => sleeps.push(ms), rename: (a, b) => {
    assert.equal(readFileSync(b, 'utf8'), 'old');
    assert.equal(readFileSync(a, 'utf8'), 'new');
    const code = errors[calls++];
    if (code) throw Object.assign(new Error('held'), { code });
    renameSync(a, b);
  } });
  assert.deepEqual(sleeps, [10, 20, 30]);
  assert.equal(readFileSync(to, 'utf8'), 'new');
  assert.equal(existsSync(from), false);
});

test('a permanent Windows hold fails within the existing retry count and preserves both files', t => {
  const { from, to } = files(t), held = Object.assign(new Error('held'), { code: 'EPERM' });
  let calls = 0, sleeps = 0;
  assert.throws(() => replaceFile(from, to, { platform: 'win32', sleep: () => sleeps++, rename: () => { calls++; throw held; } }), e => e === held);
  assert.equal(calls, 20); assert.equal(sleeps, 19);
  assert.equal(readFileSync(to, 'utf8'), 'old');
  assert.equal(readFileSync(from, 'utf8'), 'new');
});

test('#8782: a client that stays open is moved aside for the new one, and put back when the new one is held too', t => {
  const { from, to } = files(t), fails = { from: false };
  const rename = (a, b) => {
    if ((b === to && existsSync(to)) || (fails.from && a === from && !existsSync(to))) throw Object.assign(new Error('held'), { code: 'EPERM' });
    renameSync(a, b);
  };
  const go = (aside) => replaceFile(from, to, { platform: 'win32', sleep: () => {}, rename, aside });
  assert.throws(() => go(false), { code: 'EPERM' }, 'only where it is asked for');
  fails.from = true;
  assert.throws(() => go(true), { code: 'EPERM' });
  assert.deepEqual([readFileSync(to, 'utf8'), readFileSync(from, 'utf8')], ['old', 'new']);
  fails.from = false;
  go(true);
  assert.equal(readFileSync(to, 'utf8'), 'new');
  assert.deepEqual(readdirSync(dirname(to)), ['installed']);
});

test('non-sharing errors and non-Windows failures are not retried', () => {
  for (const [platform, code] of [['win32', 'ENOENT'], ['linux', 'EPERM']]) {
    const error = Object.assign(new Error('failed'), { code });
    let calls = 0;
    assert.throws(() => replaceFile('next', 'installed', { platform, sleep: () => assert.fail('no wait'), rename: () => { calls++; throw error; } }), e => e === error);
    assert.equal(calls, 1);
  }
});
