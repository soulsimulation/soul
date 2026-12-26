// souls#6483: a god posts a whole programme from one file in one edit: `event --programme <file.json>`. Each part is a
// calendar item linked `part_of` the programme's item and `place` to the thing where it is; one unknown place refuses
// the whole programme before anything is sent.
import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { programmeNear, programmeOf, programmeOps, programmePlaces, requestOf } from './souls-god.mjs';
import { withRiders } from './places.mjs';

const PARTY = { title: 'Birthday party', parts: [
  { title: 'Meal', place: 'Shared meal table', in_min: 0, for_min: 20 },
  { title: 'Music', place: 'Party table', in_min: 20, for_min: 15 },
  { title: 'Dancing', place: 'Dance floor', in_min: 35, for_min: 30 },
] };
const NODES = [
  { id: 'aa-1', kind: 'souls:world', parent: null },
  { id: 'aa-2', kind: 'eden:ground@1220ab', parent: 'aa-1' },
  { id: 'aa-30', kind: 'eden:shared_meal', parent: 'aa-2', name: 'Shared meal table' },
  { id: 'aa-31', kind: 'eden:party', parent: 'aa-2', name: 'Party table' },
  { id: 'aa-32', kind: 'eden:dance_hall', parent: 'aa-2', name: 'Dance floor' },
];

test('the programme option reads its file; a bad file or shape is a usage', () => {
  const dir = mkdtempSync(join(tmpdir(), 'programme-'));
  try {
    const file = join(dir, 'party.json');
    writeFileSync(file, JSON.stringify(PARTY));
    const asked = requestOf(['event', '--programme', file]).event;
    assert.deepEqual(asked.programme.parts.map((p) => [p.title, p.place, p.in, p.for]),
      [['Meal', 'Shared meal table', 0, 20], ['Music', 'Party table', 20, 15], ['Dancing', 'Dance floor', 35, 30]]);
    assert.equal(requestOf(['event', '--programme', file, '--into', 'aa-9']).event.into, 'aa-9');
    assert.throws(() => requestOf(['event', '--programme', join(dir, 'none.json')]), (e) => e.code === 'file-unreadable');
    assert.throws(() => requestOf(['event', '--programme', file, 'extra']), (e) => e.code === 'usage');
  } finally { rmSync(dir, { recursive: true, force: true }); }
  for (const bad of [{}, { title: 'x', parts: [] }, { title: 'x', parts: [{ title: 'a', place: 'p', in_min: -1, for_min: 5 }] },
    { title: 'x', parts: [{ title: 'a', place: 'p', in_min: 0, for_min: 0 }] }, { title: 'x', parts: [{ title: 'a', in_min: 0, for_min: 5 }] }]) {
    assert.throws(() => programmeOf(bad), (e) => e.code === 'usage', JSON.stringify(bad));
  }
});

test('places resolve by id or by a thing\'s own name; one unknown place refuses the whole programme', () => {
  const { parts } = programmeOf(PARTY);
  assert.deepEqual(programmePlaces(parts, NODES), { ok: true, places: ['aa-30', 'aa-31', 'aa-32'] });
  assert.deepEqual(programmePlaces([{ ...parts[0], place: 'aa-31' }], NODES).places, ['aa-31'], 'an id is taken as it is');
  assert.deepEqual(programmePlaces([{ ...parts[0], place: 'dance FLOOR' }], NODES).places, ['aa-32'], 'a name, case aside');
  const unknown = programmePlaces([...parts, { title: 'Panel', place: 'Panel table', in: 70, for: 10 }], NODES);
  assert.equal(unknown.ok, false);
  assert.equal(unknown.code, 'programme.unknown-place');
  assert.match(unknown.detail, /Panel table .*nothing was posted/);
  const twice = programmePlaces(parts, [...NODES, { id: 'aa-40', kind: 'eden:party', parent: 'aa-2', name: 'Party table' }]);
  assert.deepEqual([twice.code, twice.choices], ['programme.place-ambiguous', ['aa-31', 'aa-40']]);
});

test('one batch: the programme item, an item per part, each linked part_of it and to its place', () => {
  const { title, parts } = programmeOf(PARTY), MIN = 60_000_000, T = 1_000_000_000;
  const at = parts.map((p) => [T + p.in * MIN, T + (p.in + p.for) * MIN]);
  const ops = programmeOps({ title, parts, places: ['aa-30', 'aa-31', 'aa-32'], at, into: 'aa-2' });
  assert.deepEqual(ops[0], { op: 'place', name: 1, kind: 'eden:calendar_entry', in: 'aa-2', fields: { 28: T, 29: T + 65 * MIN, 30: { words: 'Birthday party' } } });
  assert.deepEqual(ops.slice(1, 4).map((o) => [o.name, o.fields[28], o.fields[29], o.fields[30].words]),
    [[2, T, T + 20 * MIN, 'Meal'], [3, T + 20 * MIN, T + 35 * MIN, 'Music'], [4, T + 35 * MIN, T + 65 * MIN, 'Dancing']]);
  assert.deepEqual(ops.slice(4), [
    { op: 'link', name: 5, type: 'eden:part_of', ends: [2, 1], owner: 0, bare: true },
    { op: 'link', name: 6, type: 'eden:place', ends: [2, 'aa-30'], owner: 0, bare: true },
    { op: 'link', name: 7, type: 'eden:part_of', ends: [3, 1], owner: 0, bare: true },
    { op: 'link', name: 8, type: 'eden:place', ends: [3, 'aa-31'], owner: 0, bare: true },
    { op: 'link', name: 9, type: 'eden:part_of', ends: [4, 1], owner: 0, bare: true },
    { op: 'link', name: 10, type: 'eden:place', ends: [4, 'aa-32'], owner: 0, bare: true },
  ]);
});

test('each item stands beside its place, apart from the others: none at the ground\'s origin (edit.overlaps-thing)', () => {
  const SPACE = [
    { id: 'w-0', kind: 'eden:world@1', parent: null },
    { id: 'g-1', kind: 'eden:ground@1', parent: 'w-0', pos: [0, 0, 0] },
    { id: 'n-2', name: 'North lectern', kind: 'eden:hall_lecture@1', parent: 'g-1', pos: [12e6, 0, 12e6], solids: [[0, 0, 400, 400, 0]] },
    { id: 's-3', name: 'South lectern', kind: 'eden:hall_lecture@1', parent: 'g-1', pos: [12e6, 0, -12e6], solids: [[0, 0, 400, 400, 0]] },
  ];
  const world = { nodes: SPACE.map((n) => ({ id: n.id, kind: n.kind, parent: n.parent, ...(n.pos ? { at: n.pos.map((c) => c / 1000) } : {}) })), kinds: {}, space: SPACE,
    entries: { 'eden:calendar_entry': { kind: 'eden:calendar_entry', geometry: { bounds_mm: [700, 1120, 640] } } } };
  const parts = [{ title: 'First talk' }, { title: 'Second talk' }, { title: 'Break' }], places = ['n-2', 's-3', 'n-2'];
  const ops = programmeNear(programmeOps({ title: 'Morning talks', parts, places, at: parts.map(() => [1, 2]), into: 'g-1' }), places, world);
  const items = ops.filter((o) => o.op === 'place');
  assert.deepEqual(items.map((o) => [o.name, o.in]), [[1, 'g-1'], [2, 'g-1'], [3, 'g-1'], [4, 'g-1']]);
  assert.deepEqual(ops.filter((o) => o.op === 'link'), programmeOps({ title: 'Morning talks', parts, places, at: parts.map(() => [1, 2]), into: 'g-1' }).filter((o) => o.op === 'link'));
  // the programme's and the first and third parts' beside the north lectern, the second's beside the south one
  const by = (o, [x, z]) => Math.hypot(o.at[0] / 1000 - x, o.at[2] / 1000 - z);
  for (const [o, p] of items.map((o, i) => [o, [[12, 12], [12, 12], [12, -12], [12, 12]][i]])) assert.ok(by(o, p) < 2.5, `${o.name} at ${o.at} beside ${p}`);
  // no two stand through each other (each about 0.7 m across)
  for (const a of items) for (const b of items) if (a !== b) assert.ok(by(a, [b.at[0] / 1000, b.at[2] / 1000]) >= 0.7, `${a.name} and ${b.name}: ${a.at} ${b.at}`);
});

// soulsimulation#8526: a part's notice stood 0.3 m from a chess table's black stand point, and no Soul reached that seat
// (`souls:no-way`) all evening; removing the programme left its parts' notices standing.
const CHESS = { kind: 'eden:chess_table', points: { white_stand: { role: 'stand', at_mm: [-500, 0, -580] }, black_stand: { role: 'stand', at_mm: [500, 0, 580] }, board: { role: 'contact', at_mm: [0, 724, 0] } },
  slots: { white_seat: { admits: 'body', posture: 'sit', most: 1, at_mm: [0, 460, -580], stand: 'white_stand' }, black_seat: { admits: 'body', posture: 'sit', most: 1, at_mm: [0, 460, 580], stand: 'black_stand' } },
  geometry: { bounds_mm: [700, 940, 1600] } };
const BENCH = { kind: 'eden:bench', points: { front_left: { role: 'stand', at_mm: [-400, 0, 574] }, front_right: { role: 'stand', at_mm: [400, 0, 574] } },
  slots: { left: { admits: 'body', posture: 'sit', most: 1, at_mm: [-400, 465, 20], stand: 'front_left' }, right: { admits: 'body', posture: 'sit', most: 1, at_mm: [400, 465, 20], stand: 'front_right' } },
  geometry: { bounds_mm: [1600, 871, 549] } };
const NOTICE = { kind: 'eden:calendar_entry', geometry: { bounds_mm: [700, 1120, 640] } };
const ENTRIES = { 'eden:chess_table': CHESS, 'eden:bench': BENCH, 'eden:calendar_entry': NOTICE };
const worldOf = (space) => ({ nodes: space.map((n) => ({ id: n.id, kind: n.kind, parent: n.parent, ...(n.name ? { name: n.name } : {}), ...(n.pos ? { at: n.pos.map((c) => c / 1000) } : {}) })), kinds: {}, space, entries: ENTRIES });
const GROUND = [{ id: 'w-0', kind: 'eden:world@1', parent: null }, { id: 'g-1', kind: 'eden:ground@1', parent: 'w-0', pos: [0, 0, 0] }];
/** Each stand point of `entry` for a thing at `pos` (µm) turned `yaw` (radians), on the plan, m. */
const standsAt = (entry, pos, yaw = 0) => Object.values(entry.points).filter((p) => p.role === 'stand')
  .map(({ at_mm: [x, , z] }) => [pos[0] / 1e6 + (x * Math.cos(yaw) + z * Math.sin(yaw)) / 1000, pos[2] / 1e6 + (-x * Math.sin(yaw) + z * Math.cos(yaw)) / 1000]);
/** How near a notice placed at `o` (mm in the ground, unturned; its bounds 0.7 by 0.64 m) comes to `p` along x or z, m. */
const gapTo = (o, [x, z]) => Math.max(Math.abs(o.at[0] / 1000 - x) - 0.35, Math.abs(o.at[2] / 1000 - z) - 0.32, 0);

test('#8526: each notice stands clear of every stand point near it, a chess table\'s two and a bench\'s, so each seat stays reachable', () => {
  const chessAt = [4e6, 0, 0], benchAt = [-4e6, 0, 0];
  const SPACE = [...GROUND,
    { id: 'c-2', name: 'Chess table', kind: 'eden:chess_table@1', parent: 'g-1', pos: chessAt, solids: [[0, 0, 350, 800, 0]] },
    { id: 'b-3', name: 'Bench', kind: 'eden:bench@1', parent: 'g-1', pos: benchAt, solids: [[0, 0, 800, 275, 0]] }];
  const parts = [{ title: 'Chess' }, { title: 'Songs on the bench' }, { title: 'More chess' }], places = ['c-2', 'b-3', 'c-2'];
  const ops = programmeNear(programmeOps({ title: 'Games night', parts, places, at: parts.map(() => [1, 2]), into: 'g-1' }), places, worldOf(SPACE));
  const items = ops.filter((o) => o.op === 'place');
  assert.equal(items.length, 4);
  const stands = [...standsAt(CHESS, chessAt), ...standsAt(BENCH, benchAt)];
  // a body there (0.34 m with its walking margin) and one walking up to it: 0.68 m round each stand point is clear
  for (const o of items) for (const s of stands) assert.ok(gapTo(o, s) >= 0.68 - 1e-6, `${o.fields[30].words} at ${o.at} is ${gapTo(o, s).toFixed(2)} m from the stand point at ${s}`);
  // and still beside its place
  for (const [o, p] of items.map((o, i) => [o, [chessAt, chessAt, benchAt, chessAt][i]])) assert.ok(Math.hypot(o.at[0] / 1000 - p[0] / 1e6, o.at[2] / 1000 - p[2] / 1e6) < 4, `${o.name} at ${o.at}`);
});

test('#8526: a turned chess table\'s stand points are kept clear where they are, not where an unturned one\'s would be', () => {
  const at = [0, 0, 0], yaw = Math.PI / 2, q = [Math.cos(yaw / 2) * 2 ** 30, 0, Math.sin(yaw / 2) * 2 ** 30, 0].map(Math.round);
  const SPACE = [...GROUND, { id: 'c-2', name: 'Chess table', kind: 'eden:chess_table@1', parent: 'g-1', pos: at, rot: q, solids: [[0, 0, 350, 800, 0]] }];
  const ops = programmeNear(programmeOps({ title: 'Chess', parts: [{ title: 'Game' }], places: ['c-2'], at: [[1, 2]], into: 'g-1' }), ['c-2'], worldOf(SPACE));
  for (const o of ops.filter((x) => x.op === 'place')) for (const s of standsAt(CHESS, at, yaw)) assert.ok(gapTo(o, s) >= 0.68 - 1e-6, `${o.at} near ${s}`);
});

test('#8526: with no spot clear of the stand points, the post is refused in words naming the seat it would block', () => {
  // the chess table in a pen 2.6 by 1.4 m, its walls reaching past the 10 m searched: the only free ground in it, beside
  // the table's long sides, is where its Souls stand to take its seats
  const wall = (id, x, z, hx, hz) => ({ id, kind: 'eden:wall@1', parent: 'g-1', pos: [x * 1e6, 0, z * 1e6], solids: [[0, 0, hx, hz, 0]] });
  const SPACE = [...GROUND, { id: 'c-2', name: 'Chess table', kind: 'eden:chess_table@1', parent: 'g-1', pos: [0, 0, 0], solids: [[0, 0, 350, 800, 0]] },
    wall('w-3', 0, -7.7, 14000, 7000), wall('w-4', 0, 7.7, 14000, 7000), wall('w-5', -8.3, 0, 7000, 14000), wall('w-6', 8.3, 0, 7000, 14000)];
  const world = worldOf(SPACE);
  // without the stand points kept, a notice fits beside the table
  assert.ok(programmeNear(programmeOps({ title: 'Games night', parts: [{ title: 'Chess' }], places: ['c-2'], at: [[1, 2]], into: 'g-1' }), ['c-2'], { ...world, entries: { 'eden:calendar_entry': NOTICE } }).length);
  assert.throws(() => programmeNear(programmeOps({ title: 'Games night', parts: [{ title: 'Chess' }], places: ['c-2'], at: [[1, 2]], into: 'g-1' }), ['c-2'], world), (e) => {
    assert.equal(e.code, 'place.blocks-stand');
    assert.match(e.message, /^Games night: .*"Chess table" \(c-2\)'s (white_seat|black_seat).*nothing was placed$/);
    assert.ok(e.blocks.every((b) => b.id === 'c-2' && b.stand.slots.length === 1), JSON.stringify(e.blocks));
    return true;
  });
});

test('#8526: removing a programme removes its parts\' notices with it, and nothing else', () => {
  const nodes = [
    { id: 'g-1', kind: 'eden:ground@1', parent: 'w-0', fields: {} },
    { id: 'p-1', kind: 'eden:calendar_entry@1', parent: 'g-1', fields: {} },
    { id: 'p-2', kind: 'eden:calendar_entry@1', parent: 'g-1', fields: {}, links: [{ id: 'l-1', type: 'eden:part_of@1', ends: ['p-2', 'p-1'], owner: 0 }, { id: 'l-2', type: 'eden:place@1', ends: ['p-2', 'c-2'], owner: 0 }] },
    { id: 'p-3', kind: 'eden:calendar_entry@1', parent: 'g-1', fields: {}, links: [{ id: 'l-3', type: 'eden:part_of@1', ends: ['p-3', 'p-1'], owner: 0 }] },
    { id: 'p-4', kind: 'eden:calendar_entry@1', parent: 'g-1', fields: {}, links: [{ id: 'l-4', type: 'eden:part_of@1', ends: ['p-4', 'p-9'], owner: 0 }] },
    { id: 'c-2', kind: 'eden:chess_table@1', parent: 'g-1', fields: {} },
  ];
  assert.deepEqual(withRiders(nodes, [{ op: 'remove', node: 'p-1' }]), [{ op: 'remove', node: 'p-1' }, { op: 'remove', node: 'p-2' }, { op: 'remove', node: 'p-3' }]);
  assert.deepEqual(withRiders(nodes, [{ op: 'remove', node: 'p-2' }]), [{ op: 'remove', node: 'p-2' }], 'a part goes alone; its programme and place stay');
  assert.deepEqual(withRiders(nodes, [{ op: 'remove', node: 'c-2' }]), [{ op: 'remove', node: 'c-2' }], 'a place\'s removal takes no notice with it');
});
