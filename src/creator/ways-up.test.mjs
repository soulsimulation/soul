// A maker is told when Souls can do nothing with the thing it defines, with the way up written out for that record.
//   node --test src/creator/ways-up.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeOf, makeRecord, runMake } from './make.mjs';
import { FLOOR_LEAST_MM, LADDER_REACH_MM, nothingToDo, nothingToDoMade, noWayUp, STEP_UP_MM, wayUp } from './ways-up.mjs';
import { withTops } from './souls-god.mjs';

const thing = (bounds_mm, solids_mm, more = {}) => ({ format: 'souls-entry/1', owner: 'thing', kind: 'mine:it', geometry: { bounds_mm, ...(solids_mm ? { solids_mm } : {}), ...more.geometry }, ...more.top });
// a hull with a house on its rear half, as an agent wrote its ship: the free top is the fore deck
const SHIP = thing([10_000, 9000, 6000], [[2500, 0, 2500, 3000, 0, 0, 9000], [-2500, 0, 2500, 3000, 0, 0, 4000]]);

test('a ship nobody can board is told so, and the rows are for its own deck', () => {
  const { use } = nothingToDo([SHIP], { god: 'G' });
  assert.match(use.say, /^Souls can walk up to it and nothing else\. If it is only to be looked at, it is complete\.$/);
  assert.match(use.more, /G help ways/);
  // what it advises is JSON that goes into the record as it stands, and then nothing more is said
  const rows = JSON.parse(`{${use.up.slice(use.up.indexOf('"floors"'))}}`);
  assert.deepEqual(rows, { floors: [{ top_mm: 4000, size_mm: [5000, 6000], at_mm: [-2500, 0] }], ladders: [{ face: 'front', at_mm: -2500, bottom_mm: 0, top_mm: 4000 }] });
  assert.deepEqual(nothingToDo([{ ...SHIP, geometry: { ...SHIP.geometry, ...rows } }]), {});
});

test('a top with something over it is not offered; with room for a body under it, it is', () => {
  const under = (from) => wayUp(thing([6000, 6000, 6000], [[0, 0, 3000, 3000, 0, 0, 1000], [0, 0, 1000, 1000, 0, from, 6000]]));
  assert.equal(under(1000), null);
  assert.equal(under(2799), null);
  assert.equal(under(2800).floors[0].top_mm, 1000);
});

test('a floor with no way up is told so, with the ladder; a low one, one with stairs and a joined one are not', () => {
  // a giant's table as an agent left it: a floor 7 m up, nearer the back, and nothing to climb
  const table = (floors, more = {}) => thing([28_000, 11_600, 36_000], [], { geometry: { floors, ...more } }), top = { top_mm: 7020, size_mm: [17_000, 22_350], at_mm: [2800, -6500] };
  const { use } = nothingToDo([table([top])]);
  assert.equal(use.say, 'its floor 7.02 m up has no way up of its own');
  const rows = JSON.parse(`{${use.up.slice(use.up.indexOf('"ladders"'))}}`);
  assert.deepEqual(rows, { ladders: [{ face: 'back', at_mm: 2800, bottom_mm: 0, top_mm: 7020 }] });
  assert.deepEqual(nothingToDo([table([top], rows)]), {});
  assert.deepEqual(nothingToDo([table([{ ...top, top_mm: STEP_UP_MM }])]), {});
  assert.equal(noWayUp(table([top], { stairs: [{ from_mm: [0, 9000], to_mm: [0, 5000], bottom_mm: 0, top_mm: 7020, width_mm: 1200 }] })), null);
  assert.equal(noWayUp(table([{ ...top, while_joined: true }])), null, 'a place that is ground only beside another part');
});

test('a ladder is written only where it reaches: the floor\'s edge 659 mm behind the side it stands at, not 660', () => {
  assert.equal(LADDER_REACH_MM, 659);
  // a stage 4 m deep whose bounds go on for `behind` mm at either side, as a skirt or a bowsprit makes them
  const set = (behind) => [4000, 3000, 4000 + 2 * behind], box = [[0, 0, 2000, 2000, 0, 0, 3000]], floors = [{ top_mm: 3000, size_mm: [4000, 4000], at_mm: [0, 0] }];
  assert.equal(wayUp(thing(set(659), box)).ladders.length, 1);
  assert.equal(wayUp(thing(set(660), box)), null);
  assert.equal(noWayUp(thing(set(659), [], { geometry: { floors } })).ladders.length, 1);
  assert.deepEqual(noWayUp(thing(set(660), [], { geometry: { floors } })), { top_mm: 3000 });
  const { use } = nothingToDo([thing(set(660), [], { geometry: { floors } })]);
  assert.ok(/has no way up of its own$/.test(use.say) && !use.up && /help ways/.test(use.more), 'the fact and the page, no row that leads nowhere');
});

test('no ladder to where something stands between; the other side is taken when it is free', () => {
  const deck = [0, 0, 2000, 2000, 0, 0, 3000], rail = (z) => [0, z, 2000, 100, 0, 3000, 4000];
  assert.equal(wayUp(thing([4000, 4000, 4800], [deck, rail(2200)])).ladders[0].face, 'back');
  assert.equal(wayUp(thing([4000, 4000, 4800], [deck, rail(2200), rail(-2200)])), null);
  // a rail that stands on the floor itself, flush with its edge, as a stage with a rail round it is built
  const railed = (...rails) => noWayUp(thing([4000, 4000, 4000], [deck, ...rails], { geometry: { floors: [{ top_mm: 3000, size_mm: [4000, 4000], at_mm: [0, 0] }] } }));
  assert.equal(railed().ladders[0].face, 'front');
  assert.equal(railed(rail(1900)).ladders[0].face, 'back');
  assert.deepEqual(railed(rail(1900), rail(-1900)), { top_mm: 3000 });
});

test('a low top needs no ladder; the ladder stands at the nearer face', () => {
  assert.equal(wayUp(thing([4000, STEP_UP_MM, 4000])).ladders, undefined);
  assert.equal(wayUp(thing([4000, STEP_UP_MM + 1, 4000])).ladders.length, 1);
  assert.equal(wayUp(thing([4000, 2000, 9000], [[0, -3000, 2000, 1500, 0, 0, 2000]])).ladders[0].face, 'back');
});

test('silent for what is made to be looked at, for what can be used, and for many kinds at once', () => {
  assert.deepEqual(nothingToDo([thing([1000, 3000, 1000])]), {}, 'a statue');
  assert.deepEqual(nothingToDo([thing([9000, 1500, 200])]), {}, 'a fence');
  assert.deepEqual(nothingToDo([thing([FLOOR_LEAST_MM - 1, 3000, 9000])]), {}, 'narrower than the limit');
  assert.deepEqual(nothingToDo([SHIP, SHIP]), {}, 'the parts of a scene');
  assert.deepEqual(nothingToDo([{ ...SHIP, owner: 'place' }]), {}, 'a place');
  assert.deepEqual(nothingToDo([]), {}, 'an edit that defines nothing');
  assert.deepEqual(nothingToDo([null, undefined]), {}, 'a record that cannot be read');
});

test('no rows where no box gives a level top: the page is named alone', () => {
  for (const solids of [[], [[0, 0, 100, 3000, 0, 0, 4000]], [[0, 0, 3000, 3000, 45_000, 0, 4000]]]) {
    const { use } = nothingToDo([thing([6000, 4000, 6000], solids)]);
    assert.ok(use.say && !use.up, JSON.stringify(solids));
  }
});

test('a record that is not as it should be never throws', () => {
  for (const g of [undefined, null, {}, { bounds_mm: 'x' }, { bounds_mm: [1, 2] }, { bounds_mm: [6000, 4000, 6000], solids_mm: 7 }, { bounds_mm: [6000, 4000, 6000], solids_mm: [null, [1], ['a', 0, 0, 0, 0, 0, 0]] }, { bounds_mm: [6000, 4000, 6000], floors: [null, {}, { top_mm: 'x' }, { top_mm: 900, size_mm: 4 }] }]) {
    assert.doesNotThrow(() => { nothingToDo([{ owner: 'thing', kind: 'mine:it', geometry: g }]); wayUp({ owner: 'thing', geometry: g }); }, JSON.stringify(g));
  }
});

test('define --tops reads the same number: a top the measuring counts as stepped onto at exactly two steps is listed back as too high', () => {
  const record = { format: 'souls-entry/1', kind: 'mine:deck', owner: 'thing', geometry: { bounds_mm: [6000, 1200, 3000], solids_mm: [[0, 0, 1500, 1500, 0, 0, 440]] }, looks: { model: `upload:1220${'ab'.repeat(32)}` } };
  const at = (top_mm) => withTops(record, { tops: { floors: [{ top_mm, size_mm: [3000, 3000], at_mm: [0, 0] }], higher: [] } });
  assert.deepEqual([at(STEP_UP_MM).written, at(STEP_UP_MM).too_high], [1, []]);
  assert.deepEqual([at(440).written, at(440).too_high.map((r) => [r.code, r.top])], [0, [['walk.top-too-high', 0.44]]]);
});

test('make says it in the same words, from the record it kept, with the rows for the size it was made in; a refusal and what gives a Soul something hear nothing', async () => {
  const home = mkdtempSync(join(tmpdir(), 'souls-ways-made-'));
  try {
    const ship = { kind: 'mine:ship', owner: 'thing', text: { card: 'A ship.' }, geometry: { bounds_mm: [9000, 3000, 4000], solids_mm: [[0, 0, 4500, 2000, 0, 0, 3000]] }, looks: { shape: { palette: { hull: '#1d3557' }, shapes: [{ kind: 'box', at: [0, 1500, 0], size: [9000, 3000, 4000], tint: 'hull' }] } } };
    const raft = { ...ship, kind: 'mine:raft', slots: { seat: { admits: 'body', posture: 'sit', at_mm: [0, 3000, 0] } }, forms: { sit: { who: 'anyone', effects: [{ do: 'seat', slot: 'seat' }] } } };
    const made = (name, like, ok = true) => runMake(makeOf(['--name', name, '--like', like.kind, '--width', '12']), { home, library: async () => [ship, raft], place: null,
      ask: async (q) => (q.op === 'edit' && !ok ? { ok: false, code: 'kind.collision', detail: 'is defined already' } : { ok: true, kinds: {} }) });
    const long = await made('mine:long_ship', ship), said = nothingToDoMade(long, home, { god: 'god' }), kept = JSON.parse(readFileSync(join(home, long.saved), 'utf8'));
    assert.deepEqual(said, nothingToDo([kept], { god: 'god' }), 'one text');
    assert.match(said.use.say, /^Souls can walk up to it and nothing else\./);
    const rows = JSON.parse(`{${said.use.up.slice(said.use.up.indexOf('"floors"'))}}`);
    assert.deepEqual([rows.floors[0].size_mm[0], rows.ladders.length], [12_000, 1], 'as wide as it was made, not as what it is like');
    assert.deepEqual(nothingToDoMade(await made('mine:long_raft', raft), home), {});
    const refused = await made('mine:long_ship', ship, false);
    assert.deepEqual([refused.ok, nothingToDoMade(refused, home), nothingToDoMade({ ok: true, sent: false }, home), nothingToDoMade({ ok: true, saved: 'kinds-own/none.json' }, home)], [false, {}, {}, {}]);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test('a size make rounds to whole millimetres keeps its rows: whole numbers, within the bounds, and nothing more to say once they are in', () => {
  const ship = { kind: 'mine:ship', owner: 'thing', text: { card: 'A ship.' }, geometry: { bounds_mm: [9000, 6000, 4000], solids_mm: [[-2000, 0, 2500, 2000, 0, 0, 3000], [2500, 0, 2000, 2000, 0, 0, 6000]] }, looks: { shape: { palette: { hull: '#1d3557' }, shapes: [{ kind: 'box', at: [0, 1500, 0], size: [9000, 3000, 4000], tint: 'hull' }] } } };
  for (let w = 6; w <= 30; w += 0.037) for (const d of [4, 5.123, 7.77]) {
    const { record } = makeRecord(makeOf(['--name', 'mine:long', '--like', 'mine:ship', '--width', w.toFixed(3), '--depth', String(d)]), ship), g = record.geometry, at = `${w.toFixed(3)} by ${d}: ${JSON.stringify(g)}`;
    const up = wayUp(record), f = up?.floors[0];
    assert.ok(f && up.ladders, at);
    assert.ok([...f.size_mm, ...f.at_mm, up.ladders[0].at_mm].every(Number.isSafeInteger), at);
    for (const [k, b] of [[0, g.bounds_mm[0]], [1, g.bounds_mm[2]]]) assert.ok((Math.abs(f.at_mm[k]) + f.size_mm[k] / 2) * 2 <= b, at);
    assert.deepEqual(nothingToDo([{ ...record, geometry: { ...g, ...up } }]), {}, at);
  }
  const deck = (x) => wayUp(thing([6000, 3000, 6000], [[x, 0, 3000, 3000, 0, 0, 3000]]));
  assert.deepEqual([!!deck(1), deck(2)], [true, null], 'more than rounding past the bounds is no floor');
});
