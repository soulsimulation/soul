// soulsimulation/soul#776: a listener ends with the owner's quit and starts nothing; a crash is waited through as before.

import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { runtimeOf } from '../home/home.mjs';
import { quitSince, stillRuns, untilQuit, wasHeard } from './quit-mark.mjs';
import { NEXT_EXIT, next, stream } from './stream.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-quit-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const mark = (home, soul, at) => { const f = runtimeOf(home, soul).quit; mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify({ quitAt: new Date(at).toISOString() })); };
const closed = () => Object.assign(new Error('daemon-closed'), { code: 'daemon-closed' });

test('the mark counts from when the listener began; an older one, none or a broken one does not', () => {
  const home = join(dir, 'a'), t = Date.now();
  assert.equal(quitSince(home, 's_a', t)(), false);
  mark(home, 's_a', t - 5000); assert.equal(quitSince(home, 's_a', t)(), false);
  mark(home, 's_a', t + 5); assert.equal(quitSince(home, 's_a', t)(), true);
  assert.equal(quitSince(join(dir, 'b'), 's_a', t)(), false, 'the same Soul id in another home');
  writeFileSync(runtimeOf(home, 's_a').quit, '{'); assert.equal(quitSince(home, 's_a', t)(), false);
});

test('quit looks again when something listened, and when the mark is gone already: a start takes it away', () => {
  const home = join(dir, 'c'), said = (m) => writeFileSync(runtimeOf(home, 's_a').quit, JSON.stringify(m));
  mark(home, 's_a', Date.now()); assert.equal(wasHeard(home, 's_a'), false);
  said({ quitAt: new Date().toISOString(), listened: true }); assert.equal(wasHeard(home, 's_a'), true);
  rmSync(runtimeOf(home, 's_a').quit); assert.equal(wasHeard(home, 's_a'), true);
});

for (const hold of [true, false]) test(`stream: the owner's quit ends it with one line, and nothing is asked after it (${hold ? 'holding presence' : '--no-hold'})`, async () => {
  let gone = false; const asked = [], printed = [];
  const ask = untilQuit(async (r) => { asked.push(r.op + (r.do ? ` ${r.do}` : '')); if (r.op === 'stream') { gone = true; throw closed(); } return { ok: true }; }, () => gone);
  const code = await stream(ask, (l) => printed.push(l), { soul: 's_a', hold, pause: async () => {} });
  assert.equal(code, 0);
  assert.deepEqual(printed.map((l) => [l.kind, l.why]), [['stopped', 'quit']]);
  assert.deepEqual(asked, hold ? ['presence claim', 'stream'] : ['stream'], 'an ask after the quit would start the Soul again');
});

test('stream: a crash is still waited through', async () => {
  const printed = []; let k = 0;
  const ask = untilQuit(async () => { if (k++ === 0) throw closed(); return { ok: true, cursor: 1, daemon: 7, lines: [], stopped: k > 2 }; }, () => false);
  assert.equal(await stream(ask, (l) => printed.push(l), { soul: 's_a', hold: false, kinds: ['mail', 'error'], pause: async () => {} }), 0);
  assert.equal(printed[0].code, 'daemon-closed'); assert.ok(k > 1, 'asked again');
});

test('next: the owner\'s quit ends it (4), said why; of several Souls the others are still listened for', async () => {
  const lines = [], quitOne = { soul: 's_a', name: 'Ada', ask: untilQuit(async () => { throw new Error('asked after the quit'); }, () => true) };
  assert.equal(await next([quitOne], (l) => lines.push(l), { pause: async () => {} }), NEXT_EXIT.stopped);
  assert.equal(lines.at(-1).why, 'quit');
  const other = { soul: 's_b', name: 'Bo', ask: async (r) => (r.op === 'next' ? { ok: true, lines: [{ kind: 'mail', id: 'm1', text: 'hi', qid: 'm1', n: 1 }] } : { ok: true }) }, got = [];
  assert.equal(await next([quitOne, other], (l) => got.push(l), { several: { off: [], prefix: '' }, togetherMs: 5 }), NEXT_EXIT.items);
  assert.ok(got.some((l) => l.id === 'm1' && l.soul === 's_b'));
});

test('quit looks once more: nothing came back is null; a program started again is said, with what ends it', async () => {
  const none = async () => { throw Object.assign(new Error('none'), { code: 'ENOENT' }); };
  assert.equal(await stillRuns(dir, 's_a', { ask: none, ms: 30, every: 5 }), null);
  let k = 0; const back = async () => { if (k++ < 2) return none(); return { ok: true }; };
  const r = await stillRuns(dir, 's_a', { name: 'Ada', prefix: 'node soul.mjs ', ask: back, ms: 500, every: 5 });
  assert.deepEqual([r.ok, r.code], [false, 'still-running']); assert.match(r.next, /`node soul\.mjs Ada quit` again/);
});
