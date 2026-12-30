// What `define` and `check` say of a record's movements. The records are of the shape creators' agents wrote for the wishes of
// 27 and 28 Dec 2026: a windmill, a pocket watch, a music box on a rainy corner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { idleRows } from './kit.mjs';
import { MOVES_MOST, staysStill, movesOfDefines, movesSaid, unseenTold } from './moves-said.mjs';
import { creatorPageText } from './souls-god.mjs';

const BIG = 9_000_000_000_000;
const timed = (per_s, more) => ({ n: 28, type: 'timed', unit: 'count', default: { value: 0, per_s, set_us: 0 }, min: 0, max: BIG, ...more });
const turn = (part, field, more) => ({ part, field, do: 'rotate', axis: 'z', range: [0, BIG], to: [0, BIG], ...more });
const kind = (state, table, forms = {}, roles = [...new Set(table.map((r) => r.part))]) => ({ kind: 'mine:thing', state, forms, looks: { shape: { shapes: roles.map((role) => ({ kind: 'box', role })) }, table } });
const act = (...effects) => ({ who: 'anyone', starts: 'act', effects: effects.map((e) => ({ change: 'set', ...e })) });
const YET = /^not every world's page draws this yet: two pictures of it \(`god look <its id>`\), far enough apart in time for it to have moved, or before and after the act, show whether this one does$/;
/** The lines, without the last one on what not every world's page draws. */
const lines = (e, release = null) => (movesSaid(e, release).moves ?? []).filter((l) => !YET.test(l));

test('a windmill: how fast, and which act stops and starts it', () => {
  const mill = kind({ on: { n: 29, type: 'bool', default: true }, turn: timed(9000) }, [turn('blade', 'turn')], { switch_off: act({ field: 'on', to: false }, { field: 'turn', rate: 0 }), switch_on: act({ field: 'on', to: true }, { field: 'turn', rate: 9000 }) });
  assert.deepEqual(lines(mill), ['turning about z: `blade` once in 40 s; from when it is placed, until `switch_off`; again from `switch_on`']);
  mill.state.turn.default.per_s = 0;
  assert.deepEqual(lines(mill), ['turning about z: `blade` once in 40 s; from `switch_on`, until `switch_off`']);
  delete mill.forms.switch_off;
  assert.deepEqual(lines(mill), ['turning about z: `blade` once in 40 s; from `switch_on`; no act stops it']);
  delete mill.forms.switch_on;
  assert.match(lines(mill)[0], /^turning about z: `blade`; nothing starts it: `turn` has the rate 0 and no form gives it another \(an effect \{"change": "set", "field": "turn", "rate": <a second>\}\)$/);
});

test('acts that give different speeds are said each with its own', () => {
  const fan = kind({ turn: timed(0) }, [turn('blade', 'turn')], { slow: act({ field: 'turn', rate: 1000 }), fast: act({ field: 'turn', rate: 9000 }), halt: act({ field: 'turn', rate: 0 }) });
  assert.deepEqual(lines(fan), ['turning about z: `blade` once in 6 min; from `slow`, until `halt`; from `fast` on, turning about z: `blade` once in 40 s']);
  fan.state.turn.default.per_s = 9000;
  assert.deepEqual(lines(fan), ['turning about z: `blade` once in 40 s; from when it is placed, until `halt`; again from `fast`; from `slow` on, turning about z: `blade` once in 6 min']);
  delete fan.forms.fast;
  assert.match(lines(fan)[0], /until `halt`; from `slow` on, turning about z: `blade` once in 6 min$/, 'no act gives the first speed back');
  // an act that leaves the value where it is: how far it has come by then is not known
  const lift = kind({ up: timed(0, { max: 300 }) }, [turn('lid', 'up', { do: 'slide', axis: 'y', range: [0, 300], to: [0, 600] })], { raise: act({ field: 'up', rate: 20 }), lower: act({ field: 'up', to: 300, rate: -30 }) });
  assert.deepEqual(lines(lift), ['sliding along y: `lid` 40 mm a second, for at most 15 s and then not; from `raise`; no act stops it; from `lower` on, sliding along y: `lid` 60 mm a second, for 10 s and then not']);
});

test('an act that leaves the value where it is may find it at the far end', () => {
  const gate = kind({ up: timed(0, { max: 300 }) }, [turn('lid', 'up', { do: 'slide', axis: 'y', range: [0, 300], to: [0, 600] })], { open: act({ field: 'up', rate: 20 }), close: act({ field: 'up', rate: -20 }) });
  assert.deepEqual(lines(gate), ['sliding along y: `lid` 40 mm a second, for at most 15 s and then not; from `open`; no act stops it; from `close` on, sliding along y: `lid` 40 mm a second, for at most 15 s and then not']);
});

test('the wheels of a watch are one movement, each with its own speed', () => {
  const to = (n) => ({ to: [0, n * BIG] });
  assert.deepEqual(lines(kind({ train: timed(20_000) }, [turn('wheel', 'train', to(0.5)), turn('crank', 'train', to(-0.5)), turn('key', 'train'), turn('knob', 'train', { axis: 'y' })])),
    ['turning about z: `wheel` and `crank` once in 36 s, `key` once in 18 s; turning about y: `knob` once in 18 s; from when it is placed; no act stops it']);
});

test('what ends is said to end, and what goes in steps to go in steps', () => {
  assert.match(lines(kind({ up: timed(20, { max: 500 }) }, [turn('lid', 'up', { do: 'slide', axis: 'y', range: [0, 300], to: [0, 600] })]))[0], /^sliding along y: `lid` 40 mm a second, for 15 s and then not; from when/);
  assert.match(lines(kind({ up: timed(30, { max: 1_000_000 }) }, [turn('blade', 'up', { range: [0, 1_000_000], to: [0, 1_000_000_000] })]))[0], /`blade` once in 12 s, for 9\.3 h and then not/);
  // a whole turn goes on beyond the row's own end, up to the field's
  assert.match(lines(kind({ t: timed(6000) }, [turn('needle', 't', { range: [0, 360_000], to: [0, 360_000] })]))[0], /`needle` once in 60 s; from when/);
  // but not when it takes a time of its own: then it stops at its ends
  assert.match(lines(kind({ t: timed(6000) }, [turn('needle', 't', { range: [0, 360_000], to: [0, 360_000], over_us: 500_000 })]))[0], /`needle` once in 60 s, for 60 s and then not; from when/);
  assert.match(lines(kind({ day: timed(1) }, [turn('wheel', 'day', { range: [0, 9_000_000_000], to: [0, 63_000_000_000_000] })]))[0], /`wheel` once in 51 s \(in steps of 7°, 1 a second\)/);
  assert.match(lines(kind({ t: timed(5) }, [turn('wheel', 't', { to: [0, 0] })]))[0], /`wheel` not at all: its two amounts are the same/);
  assert.match(lines(kind({ t: timed(5) }, [turn('lid', 't', { do: 'tint', axis: undefined, to: ['#000000', '#ffffff'] })]))[0], /^changing colour: `lid` at one moment;/);
});

test('a hand by the world\'s time of day: no act starts it', () => {
  assert.deepEqual(lines(kind({}, [turn('needle', '@time_of_day', { range: [0, 86_400], to: [0, 720_000] }), turn('handle', '@time_of_day', { range: [0, 3600], to: [0, 360_000] })])),
    ['turning about z: `needle` once in 12 h, `handle` once in 60 min; by the world\'s time of day, which no act starts or stops']);
  // what is not whole turns apart rests outside its range
  assert.match(lines(kind({}, [turn('needle', '@time_of_day', { range: [0, 43_200], to: [0, 180_000] })]))[0], /`needle` by 180° from 0:00 to 12:00, and then not until the next day; by the world's/);
  assert.match(lines(kind({}, [turn('fill', '@time_of_day', { do: 'slide', axis: 'y', range: [21_600, 64_800], to: [0, -900] })]))[0], /sliding along y: `fill` by 900 mm from 6:00 to 18:00, and/);
});

test('what goes from one state to the next in its time, by which acts', () => {
  const box = kind({ playing: { n: 29, type: 'bool', default: false } }, [{ part: 'lid', field: 'playing', do: 'rotate', axis: 'x', at: { false: 0, true: -75_000 }, over_us: 900_000 }], { wind: act({ field: 'playing', to: true }), run_down: { who: 'world', starts: 'timer', effects: [{ change: 'set', field: 'playing', to: false }] } });
  assert.deepEqual(lines(box, '0.202'), ['turning about x: `lid` by 75° in 0.9 s; when `playing` changes, by `wind` and `run_down` (by its timer)'], 'every page draws this');
  assert.match(lines({ ...box, forms: {} })[0], /when `playing` changes, which no act does$/);
  delete box.looks.table[0].over_us;
  assert.deepEqual(lines(box), [], 'what is at once in its other state does not move');
});

test('what begins by itself, and an outcome of a draw, are said to change it too', () => {
  const page = (name) => JSON.parse(/```json\n([\s\S]*?)```/.exec(creatorPageText(name))[1]);
  assert.match(lines(page('by-itself'))[0], /when `lit` changes, by `goes_out` \(by its timer\) and `lights` \(by itself\)/);
  assert.match(lines(page('chance'))[0], /when `answer` changes, by `wish` and `calms` \(by its timer\)/);
});

test('what the page of this world does not draw is said, by its release', () => {
  const mill = kind({ turn: timed(9000) }, [turn('blade', 'turn')]);
  assert.deepEqual(['0.142', '0.202', '0.203', '1.0', null, 'dev'].map(staysStill), [true, true, false, false, false, false]);
  assert.match(lines(mill, '0.202')[0], /no act stops it\. The page of this world \(release 0\.202\) does not draw it: whoever looks sees it stand still$/);
  const hatch = kind({ open: { n: 29, type: 'bool', default: false } }, [{ part: 'top_hatch', field: 'open', do: 'slide', axis: 'x', range: [0, 1], to: [0, 400], over_us: 2_000_000 }]);
  assert.match(lines(hatch, '0.202')[0], /`top_hatch` by 400 mm in 2 s; .*\. The page of this world \(release 0\.202\) moves no part named `top_hatch`$/);
  assert.doesNotMatch(lines(hatch)[0], /page/);
  // of a later release, or one not known, nothing is promised: how to find out, once, and no number of a release
  const yet = (e, release) => (movesSaid(e, release).moves ?? []).filter((l) => YET.test(l)).length;
  for (const release of ['0.203', '1.0', null]) assert.deepEqual([yet(mill, release), yet(hatch, release)], [1, 1], String(release));
  assert.deepEqual([yet(mill, '0.202'), yet(hatch, '0.202')], [0, 0], 'it is known, and said in the line itself');
  assert.equal(yet(kind({ t: timed(9000) }, [turn('blade', 't')], {}, ['body']), null), 0, 'nothing of it is seen anywhere');
  assert.equal(yet(kind({ open: { n: 29, type: 'bool', default: false } }, [{ part: 'lid', field: 'open', do: 'slide', axis: 'x', range: [0, 1], to: [0, 400], over_us: 2_000_000 }]), null), 0, 'a part every page moves');
});

test('a row for a part that no shape is, is said', () => {
  assert.match(lines(kind({ t: timed(9000) }, [turn('blade', 't')], {}, ['body']))[0], /\. Nothing of it is seen: no shape has that name as its `role`$/);
  assert.match(lines(kind({ t: timed(9000) }, [turn('blade', 't'), turn('wheel', 't')], {}, ['wheel']))[0], /\. Not seen: `blade`, for no shape has that name as its `role`$/);
});

test('only of a kind drawn by its own shapes, and never by a mistake of the record', () => {
  assert.deepEqual(movesSaid({ kind: 'mine:model', looks: { model: 'upload:aa', table: [turn('blade', 't')] }, state: { t: timed(1) } }, '0.203'), {});
  for (const bad of [null, {}, { looks: null }, { looks: { table: 7, shape: { shapes: [null, 3] } } }, { state: 4, forms: 5, looks: { shape: { shapes: [{ role: 'lid' }] }, table: [null, 3, turn('lid', 't')] } },
    { state: { t: { type: 'timed' } }, looks: { shape: { shapes: [{ role: 'lid' }] }, table: [turn('lid', 't'), turn('lid', 't', { range: 4 })] } }]) assert.deepEqual(movesSaid(bad, '0.203'), {});
  const many = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`t${i}`, timed(9000)]));
  assert.deepEqual([lines(kind(many, Object.keys(many).map((f) => turn('lid', f)))).length, lines(kind(many, Object.keys(many).map((f) => turn('lid', f)))).at(-1)], [MOVES_MOST + 1, 'and 3 more']);
});

test('a batch that defines several says of which each is, and the release is asked only for a define', () => {
  const mill = kind({ turn: timed(9000) }, [turn('blade', 'turn')]), op = { op: 'define', name: 1, entry: JSON.stringify(mill) };
  assert.match(movesOfDefines([op], () => '0.203').moves[0], /^turning about z/);
  const two = movesOfDefines([op, { ...op, entry: { ...mill, kind: 'mine:other' } }], () => '0.203').moves;
  assert.match(two[1], /^mine:other: turning about z/);
  assert.deepEqual([two.length, YET.test(two[2])], [3, true], 'what not every page draws is said once, last');
  assert.deepEqual(movesOfDefines([{ op: 'place', kind: 'mine:thing' }, null], () => assert.fail('not asked')), {});
  assert.deepEqual(movesOfDefines([{ op: 'define', entry: '{' }], () => null), {});
});

test('a part no shape has is told once: in the line of its movement, or, with none, by its looks row', () => {
  const both = kind({ turn: timed(9000), lit: { type: 'bool', default: true } }, [turn('sail', 'turn'), { part: 'lamp', field: 'lit', do: 'show' }], {}, ['mill']);
  assert.match(movesSaid(both, '0.203').moves[0], /no shape has that name as its `role`$/);
  assert.deepEqual([...unseenTold(both)], ['sail']);
  const said = idleRows(both, unseenTold(both));
  assert.ok(said.includes('lamp') && !said.includes('sail'), said);
  const alone = kind({ turn: timed(9000) }, [turn('sail', 'turn')], {}, ['mill']);
  assert.equal(idleRows(alone, unseenTold(alone)), null);
  assert.deepEqual([null, {}, { looks: { table: [turn('sail', 'turn')] } }].map((e) => unseenTold(e).size), [0, 0, 0]);
});
