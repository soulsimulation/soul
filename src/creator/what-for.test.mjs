// What a look says beside its picture: read from the record and from what this client placed. The records are of the shape
// creators' agents wrote for the wishes of 27 Dec 2026.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { copySpace } from './space.mjs';
import { APART_M, NAMED_MOST, stillHere, useOf } from './what-for.mjs';

const T = 'cd5ce79e0e0cf90b312c5ba60b941f58', id = (n) => `${T}-${n}`, M = 1_000_000;
/** The boxes a thing of this record stands with, as a world gives them: its own, else one of its whole size. */
const stands = ({ geometry: g }) => g?.solids_mm ?? (g?.bounds_mm ? [[0, 0, g.bounds_mm[0] / 2, g.bounds_mm[2] / 2, 0, 0, g.bounds_mm[1]]] : null);
const use = (e, more) => useOf(id(9), { kind: 'mine:thing', owner: 'thing', ...e }, { boxes: stands(e), ...more });

test('a ship that is scenery is called that, with what leads on', () => {
  const said = use({ geometry: { bounds_mm: [34000, 17900, 11000], solids_mm: Array(6).fill([0, 0, 900, 900, 0, 0, 3000]) } }, { god: 'soul god' });
  assert.deepEqual(said.can, ['walk up to it']);
  assert.equal(use({ geometry: { bounds_mm: [1, 1, 1] } }, { boxes: null }).say, undefined, 'with no copy to read, not even that is said');
  assert.match(said.stops, /^6 boxes of it \(`solids_mm`\); the rest is walked through$/);
  assert.match(said.say, /can walk up to it and no more is said of it: .*no act of its own, no seat and no floor/);
  assert.equal(said.more, 'if it was to do more: soul god help acts');
  assert.match(use({ geometry: { bounds_mm: [34694, 16222, 9200] } }).stops, /one box of its whole size, 34\.7 by 9\.2 m: nobody walks through it/);
  assert.match(use({ geometry: { bounds_mm: [8960, 60, 16240] } }).stops, /nobody: it is low enough/);
});

test('a gate whose bars only look shut: its boxes are the same in every state', () => {
  const bells = { ring_sun: { who: 'anyone', starts: 'act' }, sun_right: { who: 'world', starts: 'timer' }, shut: { who: 'world', starts: 'timer' } };
  const said = use({ state: { open: { n: 28, type: 'bool', default: false } }, forms: bells, geometry: { bounds_mm: [8000, 5400, 2000], solids_mm: [[-3000, 0, 500, 500, 0, 0, 5000], [3000, 0, 500, 500, 0, 0, 5000]] } });
  assert.deepEqual(said.can, ['ring_sun'], 'what the world alone starts is no act of a Soul\'s');
  assert.match(said.stops, /^2 boxes of it .*, the same in every state it has; the rest is walked through$/);
  assert.equal(said.say, undefined);
  assert.doesNotMatch(use({ state: { down: { n: 28, type: 'bool' } }, geometry: { bounds_mm: [1, 1, 1], solids_mm: [[0, 0, 1, 1, 0, 0, 1000]], while: [{ field: 'down', is: ['true'] }] } }).stops, /every state/, 'a record whose boxes follow a state');
});

test('a gate that is a doorway: what it keeps out is the world\'s to say, by its release', () => {
  const gate = { state: { open: { n: 28, type: 'bool', default: false } }, geometry: { bounds_mm: [3000, 2500, 300], doorway: 'open' } };
  for (const [release, words] of [['0.202', /A shut gate stops nobody in this world/], ...['0.203', '1.0', null, 'next'].map((x) => [x, /Not every world's shut gate keeps out whoever may not open it: a Soul that may not open it, sent through this one while it is shut, shows whether it does/])]) assert.match(use(gate, { release }).stops, words, String(release));
  assert.deepEqual(use(gate).can, ['walk through']);
});

test('a seat, a house and a kind nobody has a record of', () => {
  assert.deepEqual(use({ slots: { seat: { admits: 'body', posture: 'sit', at_mm: [0, 450, 0] } }, geometry: { bounds_mm: [1500, 900, 500] } }).can, ['sit']);
  const house = use({ building: { rooms: [{ id: 'r' }] }, geometry: { bounds_mm: [8000, 5000, 8000] } });
  assert.deepEqual([house.can, house.stops], [['go in'], 'its walls; Souls go in and out by its doors']);
  assert.equal(useOf(id(9), null), null);
});

const row = (n, kind, x, z, more = {}) => ({ id: id(n), kind, parent: id(1), pos: [x * M, 0, z * M], solids: [[0, 0, 500, 500, 0, 0, 1000]], ...more });
const ground = { id: id(1), name: 'ground', kind: 'eden:ground@1', parent: null }, at = (...ns) => ns.map((n) => [id(n), Date.UTC(2026, 11, 28, 6, n)]);

test('what was tried out far off is named by id and place, and one command takes away exactly that', () => {
  const nodes = [ground, row(5, 'mine:watch@1', -3, -22, { name: 'Giant watch' }), row(6, 'mine:gears@1', -3, -20), row(7, 'mine:watch_test@1', 195, 195), row(8, 'eden:windmill@1', 185, 200), row(9, 'eden:bench@1', 100, 100), row(10, 'eden:cup@1', 0, 0, { parent: id(8) })];
  const { still_here: s } = stillHere(copySpace(nodes), at(5, 6, 7, 8, 10, 77), id(5), { god: 'soul god' });
  assert.equal(s.say, '2 things this client placed since 2026-12-28T06:07:00.000Z stand 20 m or more from this and from what it placed next to it: were any only tried out?');
  assert.deepEqual(s.things.map((t) => [t.id, t.kind, t.at]), [[id(7), 'mine:watch_test', [195, 195]], [id(8), 'eden:windmill', [185, 200]]]);
  assert.equal(s.remove, `only what you tried out: soul god select --ids ${id(7)},${id(8)} --remove`, 'neither what stood there before, what is gone, nor what goes with its table');
});

test('what holds something this client did not place is named, and is in no command', () => {
  const nodes = [ground, row(5, 'mine:a@1', 0, 0), row(6, 'eden:table@1', 90, 0), row(7, 'eden:bench@1', 120, 0), row(8, 'eden:cup@1', 0, 0, { parent: id(6) }), row(9, 'eden:cup@1', 0, 0, { parent: id(7) })];
  const s = stillHere(copySpace(nodes), at(5, 6, 7, 9), id(5), { nodes }).still_here;
  assert.deepEqual(s.things.map((t) => [t.id, !!t.holds]), [[id(6), true], [id(7), false]]);
  assert.match(s.remove, new RegExp(`--ids ${id(7)} --remove$`));
  assert.equal(stillHere(copySpace(nodes), at(5, 6), id(5), { nodes }).still_here.remove, undefined);
});

test('one work is not called left over from itself, and a look at another\'s thing says nothing', () => {
  const garden = [ground, ...[0, 1, 2, 3].map((k) => row(5 + k, 'garden:bells@1', k * (APART_M - 2), 0)), row(20, 'eden:bench@1', 300, 0)];
  assert.deepEqual(stillHere(copySpace(garden), at(5, 6, 7, 8), id(5)), {});
  assert.deepEqual(stillHere(copySpace(garden), at(5, 6), id(20)), {});
  assert.deepEqual(stillHere(copySpace(garden), [], id(5)), {});
  // of a whole second work only the number is said, and nothing to remove it with
  const many = [ground, row(5, 'mine:a@1', 0, 0), ...Array.from({ length: NAMED_MOST + 1 }, (_, k) => row(30 + k, 'mine:b@1', 200 + k, 0))];
  const { still_here: s } = stillHere(copySpace(many), at(5, ...Array.from({ length: NAMED_MOST + 1 }, (_, k) => 30 + k)), id(5));
  assert.deepEqual(Object.keys(s), ['say', 'where']);
  assert.match(s.say, /^17 things this client placed since/);
});

test('a name another wrote is printed as a name', () => {
  const nodes = [ground, row(5, 'mine:a@1', 0, 0), row(6, 'mine:b@1', 90, 0, { name: 'x`; rm "y"\u001b[2J' })];
  const s = stillHere(copySpace(nodes), at(5, 6), id(5)).still_here;
  assert.doesNotMatch(s.things[0].name, /\u001b/);
  assert.doesNotMatch(s.remove, /rm "y"/);
});

test('every kind of the library: words, never a value; and no place outdoors is called solid', () => {
  const root = new URL('../../kit/share/content/kinds/', import.meta.url);
  const kinds = readdirSync(root, { recursive: true }).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(new URL(f, root), 'utf8'))).filter((e) => e.kind);
  assert.ok(kinds.length > 500, `${kinds.length} kinds`);
  for (const e of kinds) for (const boxes of [null, [], stands(e)]) {
    if (e.owner === 'place' && boxes?.length) continue; // a world gives it none
    const said = useOf(id(9), e, { boxes, release: '0.202' });
    assert.doesNotMatch(JSON.stringify(said), /\[object|undefined|\{\\"/, e.kind);
    if (Object.values(e.slots ?? {}).some((s) => s?.admits === 'body')) assert.equal(said.say, undefined, `${e.kind} has a place for a body`);
    if (e.owner === 'place') assert.deepEqual([said.stops, said.say, said.can.length > 0], [undefined, undefined, true], e.kind);
  }
  const of = (kind) => kinds.find((e) => e.kind === `eden:${kind}`);
  assert.ok(useOf(id(9), of('party')).can.some((w) => /^leave_the_party \(the \w+\)$/.test(w)), 'who may, in words');
  const can = (kind) => { const e = of(kind) ?? kinds.find((k) => k.kind === `mars:${kind}`), u = useOf(id(9), e, { boxes: stands(e) }); assert.equal(u.say, undefined, kind); return u.can; };
  assert.deepEqual([can('group_jumping_jacks'), can('speaker_introduction')].map((c) => c.includes('join it')), [true, true]);
  assert.ok(can('deck_beam').includes('carry it with others') && can('stage_floor').includes('step on it'));
  for (const small of ['cup', 'book']) assert.ok(!useOf(id(9), of(small), { boxes: stands(of(small)) }).can.includes('step on it'), small);
  for (const e of kinds) if (e.roles || e.crew) assert.equal(useOf(id(9), e, { boxes: stands(e) }).say, undefined, e.kind);
  assert.deepEqual([useOf(id(9), of('hill')).can, useOf(id(9), of('lake')).can], [['walk on it'], ['go to it']]);
});
