// soulsimulation/soulsimulation#11484: a thing put into one of one's own that takes nothing into itself. No world, no daemon.
import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { askAside, choseNow } from './free-place.mjs';
import { HOLDERS_MOST, outOf } from './in-own-thing.mjs';

const Q = (deg) => { const h = (deg * Math.PI) / 360; return [Math.cos(h), 0, Math.sin(h), 0].map((v) => Math.round(v * 2 ** 30)); };
const shelf = { id: '1-7', name: 'my shelf', kind: 'mine:shelf@1220ab', parent: '1-1', pos: [10e6, 0.1e6, 20e6], rot: Q(90) };
const op = (more = {}) => ({ op: 'place', name: 1, kind: 'eden:book', in: '1-7', at: [1000, 1200, 0], ...more });
const refused = { ok: false, code: 'edit.child-not-admitted', op: 0, detail: 'mine:shelf (1-7) does not admit eden:book (name 1) (slot None)' };

test('the same spot, height and turn in what the holder stands in', () => {
  // a quarter turn: the shelf's own +x is the ground's -z
  assert.deepEqual(outOf(op({ yaw: 45_000 }), shelf), { op: 'place', name: 1, kind: 'eden:book', in: '1-1', at: [10_000, 1300, 19_000], yaw: 135_000 });
  assert.equal(outOf(op({ support: { which: 1, node: '1-7', height: 0 } }), shelf).support, undefined, 'it rests on no holder it is not in (#12174)');
  assert.deepEqual(outOf(op({ at: undefined, on_ground: true }), { ...shelf, rot: undefined, parent: '4' }), { op: 'place', name: 1, kind: 'eden:book', in: 4, at: [10_000, 100, 20_000], yaw: 0 }, 'one the same batch makes');
});

test('not into a slot, not out of a room, a place or a Soul, and never a move', () => {
  for (const [o, h] of [[op({ slot: 2 }), shelf], [{ ...op(), op: 'move' }, shelf], [op(), undefined], [op(), { ...shelf, parent: null }], [op(), { ...shelf, slot: 1 }], [op(), { ...shelf, soul: true }],
    ...['eden:room@1', 'eden:floor@1', 'souls:place@1', 'souls:body@1', 'eden:ground@1'].map((kind) => [op(), { ...shelf, kind }])]) assert.equal(outOf(o, h), null, JSON.stringify([o, h]));
});

/** What `askAside` makes of a daemon that answers `answers` in turn. */
async function asked(answers, more = {}, req = { op: 'edit', ops: [op()] }) {
  const sent = [], left = [...answers];
  return { said: await askAside(async (r) => { sent.push(r); return left.shift(); }, req, { plan: async () => [shelf], ...more }), sent };
}

test('it stands there, and the answer says first where, in what, and that it is no part of the holder', async () => {
  const { said, sent } = await asked([refused, { ok: true, names: { 1: '1-9' } }]);
  assert.deepEqual([sent.length, sent[1].ops[0].in, sent[1].ops[0].at], [2, '1-1', [10_000, 1300, 19_000]]);
  assert.deepEqual(Object.keys(said).slice(0, 2), ['ok', 'says']);
  assert.equal(said.says, 'it stands at 10,1.3,19 in 1-1, where it was meant in my shelf (1-7), but is no part of that: a mine:shelf takes nothing into itself, so moving it leaves this behind');
  assert.deepEqual([said.stands, said.names], [{ in: '1-1', at: [10, 1.3, 19], not_in: '1-7' }, { 1: '1-9' }]);
  assert.deepEqual(choseNow({ in: '1-7', at: [1, 1.2, 0], yaw: 0 }, said), { chose: { in: '1-1', at: [10, 1.3, 19], yaw: 0 } });
  const check = await asked([refused, { ok: true }], { exact: true }, { op: 'check', ops: [op()] });
  assert.match(check.said.says, /^it would stand at /);
});

test('taken there, it steps aside as by any thing it was put close to; refused there, both are said', async () => {
  const detail = 'it would stand through a cup; free spot: (10.2, 1.3, 19)', aside = { op: 0, from: [10_000, 1300, 19_000], to: [10_200, 1300, 19_000], by_mm: 200 };
  const { said, sent } = await asked([refused, { ok: false, code: 'edit.overlaps-thing', op: 0, detail, aside }, { ok: true }]);
  assert.deepEqual([sent[1].aside, said.stands.at], [{ close: [0] }, [10.2, 1.3, 19]]);
  assert.match(said.says, /^it stands at 10\.2,1\.3,19 in 1-1, 0\.2 m from where it was meant in my shelf/);
  const no = await asked([refused, { ok: false, code: 'edit.overlaps-thing', op: 0, detail: 'through a wall' }]);
  assert.deepEqual([no.said.ok, no.said.code], [false, 'edit.child-not-admitted']);
  assert.match(no.said.detail, /does not admit.*at that spot in 1-1, where that stands: through a wall$/);
  const lost = { ok: false, code: 'edit.unanswered', sent: true };
  assert.deepEqual((await asked([refused, lost])).said, lost);
});

test('a holder in a holder is left too, not for ever; a room that takes no such thing is refused as before', async () => {
  const chain = Array.from({ length: 9 }, (_, k) => ({ ...shelf, id: `1-${k}`, parent: `1-${k + 1}` }));
  const all = await asked(Array(9).fill(refused), { plan: async () => chain }, { op: 'edit', ops: [op({ in: '1-0' })] });
  assert.equal(all.sent.length, 1 + HOLDERS_MOST);
  assert.equal(all.said.ok, false);
  const room = await asked([refused], { plan: async () => [{ ...shelf, kind: 'eden:room@1' }] });
  assert.deepEqual([room.sent.length, room.said], [1, refused]);
});
