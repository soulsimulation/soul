// `souls-god.mjs apply-batch` (named.mjs): a souls-named-batch/1 file resolved on a copy shaped as import-eden's Eden
// (a building's floors and rooms, things on the open ground, a roof terrace, a deck with its floor) and sent as edits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { editsOf, heldIdsOf, heldOf, planOf, quatOfYaw, resolveName, indexOf, runNamed, sendPlan } from './named.mjs';

const S = 'ab'.repeat(16), id = (n) => `${S}-${n}`;
const hex = (t) => ({ hex: Buffer.from(t).toString('hex') });
const named = (t) => ({ hex: createHash('sha256').update(t).digest('hex') });
const I = [2 ** 30, 0, 0, 0];
const on = (parent, at, q = I) => ({ frame: id(parent), at, orientation: q, support: { which: 1, node: id(parent), height: 0 } });
const node = (n, parent, kind, fields, pose) => ({ id: id(n), kind, parent: parent === null ? null : id(parent), fields, ...(pose ? { pose } : {}) });
const thing = (name, def, more = {}) => ({ 1: hex(`e_${name}`), 2: hex(def), 4: named(name), ...more });
const ring = [[7500, -2800], [10500, -2800], [10500, -800], [7500, -800]];

/** Eden in small: two towers each with an `entrance-lamp`, a door and a deck on the ground, a planter on a roof. */
function world() {
  return { format: 'souls-world/1', words: {}, nodes: [
    node(0, null, 'souls:place', {}),
    node(1, 0, 'eden:ground', { 1: hex('ground'), 24: 64000, 25: [] }, on(0, [0, 0, 0])),
    node(2, 1, 'eden:tower@x', thing('tower-a', 'core-tower@3'), on(1, [82600000, 9810000, -150000000])),
    node(3, 2, 'eden:floor@x', { 1: hex('e_a/floor-0') }, on(2, [0, 0, 0])),
    node(4, 3, 'eden:room@x', { 1: hex('e_a/entrance'), 4: named('Entrance') }, on(3, [0, 100000, 0])),
    node(5, 4, 'eden:floor_lamp@x', thing('entrance-lamp', 'core-floor-lamp@2'), on(4, [-2020000, 0, -2020000])),
    node(6, 1, 'eden:tower@x', thing('tower-b', 'core-tower@3'), on(1, [0, 0, 50000000])),
    node(7, 6, 'eden:floor@x', { 1: hex('e_b/floor-0') }, on(6, [0, 0, 0])),
    node(8, 7, 'eden:room@x', { 1: hex('e_b/entrance') }, on(7, [0, 0, 0])),
    node(9, 8, 'eden:floor_lamp@x', thing('entrance-lamp', 'core-floor-lamp@2'), on(8, [-2020000, 0, -2020000])),
    node(10, 1, 'eden:door@x', thing('tower-a-door-1', 'core-door@2'), on(1, [82600000, 9810000, -147610000])),
    // a townhouse turned a quarter turn, its planter on its roof floor
    node(11, 1, 'eden:townhouse@x', thing('home-6', 'core-townhouse@3'), on(1, [121000000, 0, 6650000], quatOfYaw(Math.PI / 2))),
    node(12, 11, 'eden:floor@x', { 1: hex('e_h/floor-4') }, on(11, [0, 0, 0])),
    node(13, 12, 'eden:planter_box@1220aa', thing('home-6-roof-planter', 'core-planter-box@1', { 12: [[0, 0, 300, 300, 0, 0, 500, 0, 0]] }), on(12, [-1500000, 11620000, 3300000])),
    node(14, 1, 'eden:deck@x', thing('deck', 'core-deck@1', { 11: ring, 19: hex('{"height":0.24,"rails":false}') }), on(1, [0, 0, 0])),
    node(15, 14, 'eden:floor@x', { 1: hex('e_d/floor-0'), 14: [[240, ring]] }, on(14, [0, 0, 0])),
    node(16, 15, 'eden:podium@x', thing('podium', 'core-podium@1'), on(15, [9000000, 240000, -2000000])),
    node(17, 1, 'eden:place@x', { 1: hex('e_deck.area'), 4: named('deck'), 20: 'eden:area' }, on(1, [0, 0, 0])),
  ] };
}
const flat = (x, z) => 0;
const BATCH = { schema: 'souls-named-batch/1', ops: [
  { op: 'move', node: 'tower-a/entrance-lamp', room: 'entrance', from: [-2.02, 0, -2.02], at: [0.8, 0, -0.8] },
  { op: 'turn', node: 'tower-a', def: 'core/tower@3', at_ground: [82.6, -150], from_r: 0, r: 1.5708 },
  { op: 'move', node: 'tower-a-door-1', def: 'core/door@2', from: [82.6, 9.81, -147.61], at: [84.99, 9.81, -150], from_r: 0, r: 1.5708 },
  { op: 'move-to-ground', node: 'home-6/home-6-roof-planter', from_roof: [-1.5, 0, 3.3], at_ground: [125.99, 5.82], r: 1.571 },
  { op: 'set-param', node: 'deck', def: 'core/deck@1', param: 'height', from: 0.24, to: 0.2 },
  { op: 'move', node: 'podium', from: [9, 0.24, -2], at: [9, 0.2, -2] },
] };

test('a name is resolved on the copy by its template name, inside its building; never guessed', () => {
  const ix = indexOf(world());
  assert.equal(resolveName(ix, 'tower-a/entrance-lamp').node.id, id(5));
  assert.equal(resolveName(ix, 'tower-b/entrance-lamp').node.id, id(9));
  assert.deepEqual(resolveName(ix, 'entrance-lamp'), { status: 'ambiguous', detail: '2 things are named entrance-lamp', choices: [id(5), id(9)] });
  assert.equal(resolveName(ix, 'tower-c/entrance-lamp').status, 'unresolved');
  assert.equal(resolveName(ix, 'nothing-here').status, 'unresolved');
  // the deck's named place (an area derived from it) shares its name and is not it
  assert.equal(resolveName(ix, 'deck', 'core/deck@1').node.id, id(14));
  assert.equal(resolveName(ix, 'tower-a', 'core/tower@4').status, 'def-differs');
});

test('each op becomes the creator\'s operations, in the parent\'s frame, support kept', () => {
  const plan = planOf(BATCH, world(), flat);
  assert.deepEqual(plan.map((e) => e.status), ['ready', 'ready', 'ready', 'ready', 'ready', 'ready']);
  const [lamp, turn, door, planter, deck, podium] = plan;
  assert.deepEqual(lamp.ops, [{ op: 'move', node: id(5), atUm: [800000, 0, -800000], orientation: I, support: { which: 1, node: id(4), height: 0 } }]);
  // turned in place: the same spot, a quarter turn
  assert.deepEqual(turn.ops[0].atUm, [82600000, 9810000, -150000000]);
  assert.deepEqual(turn.ops[0].orientation, quatOfYaw(1.5708));
  assert.deepEqual(door.ops[0].atUm, [84990000, 9810000, -150000000]);
  // off the roof: removed, and placed again on the open ground with its fields and name
  assert.deepEqual(planter.ops.map((o) => o.op), ['remove', 'place']);
  assert.equal(planter.ops[1].in, id(1));
  assert.deepEqual(planter.ops[1].atUm, [125990000, 0, 5820000]);
  assert.deepEqual(planter.ops[1].fields[4], named('home-6-roof-planter'));
  assert.deepEqual(planter.ops[1].fields[12], [[0, 0, 300, 300, 0, 0, 500, 0, 0]]);
  // the deck's params; its floor, now a step high, is ground cover: it goes, and the podium on it stands on the open
  // ground, placed where the file's later move puts it (a point in the world's frame)
  assert.equal(Buffer.from(deck.ops[0].value.hex, 'hex').toString(), '{"height":0.2,"rails":false}');
  assert.deepEqual(deck.ops.slice(1).map((o) => [o.op, o.in ?? o.node]), [['place', id(1)], ['remove', id(15)]]);
  assert.deepEqual(deck.ops[1].atUm, [9000000, 200000, -2000000]);
  assert.deepEqual(deck.ops[1].fields[4], named('podium'));
  assert.deepEqual([podium.status, podium.ops, podium.with], ['ready', [], 4]);
  // raised (or lowered above a step), the floor stays and its walked surface goes with the height
  const higher = planOf({ ops: [{ op: 'set-param', node: 'deck', param: 'height', from: 0.24, to: 0.3 }] }, world(), flat)[0];
  assert.deepEqual(higher.ops[1], { op: 'set', node: id(15), field: 14, value: [[300, ring]] });
});

test('a thing already where the op puts it sends nothing; one moved since is reported and skipped', () => {
  const w = world();
  const at = (n) => w.nodes.find((x) => x.id === id(n)).pose;
  at(5).at = [800000, 0, -800000];
  at(2).orientation = quatOfYaw(1.5708);
  at(16).at = [9000000, 200000, -2000000];
  w.nodes.find((x) => x.id === id(14)).fields[19] = hex('{"height":0.2}');
  at(10).at = [80000000, 9810000, -147610000]; // moved by hand since
  const plan = planOf(BATCH, w, flat);
  assert.deepEqual(plan.map((e) => e.status), ['already', 'already', 'moved-since', 'ready', 'already', 'already']);
  assert.deepEqual(plan.filter((e) => e.status !== 'ready').flatMap((e) => e.ops), []);
  // the planter, placed on the ground under its name, is already there on a second run
  const ground = w.nodes.findIndex((x) => x.id === id(13));
  w.nodes[ground] = { ...w.nodes[ground], parent: id(1), pose: on(1, [125990000, 0, 5820000], quatOfYaw(1.571)) };
  assert.equal(planOf(BATCH, w, flat)[3].status, 'already');
});

test('edits carry at most 256 operations each, in file order, each place named within its edit', () => {
  const plan = Array.from({ length: 300 }, (_, i) => ({ i, status: 'ready', ops: i % 100 === 0 ? [{ op: 'remove', node: `n${i}` }, { op: 'place', name: 1, kind: 'k' }, { op: 'set', node: 1, field: 11, value: [] }] : [{ op: 'move', node: `n${i}` }] }));
  const edits = editsOf(plan);
  assert.deepEqual(edits.map((e) => e.ops.length), [256, 50]);
  assert.deepEqual(edits[0].ops.filter((o) => o.op === 'place').map((o) => o.name), [1, 2, 3]);
  assert.deepEqual(edits[0].ops.filter((o) => o.op === 'set').map((o) => o.node), [1, 2, 3]);
  assert.equal(edits.flatMap((e) => e.entries).length, 300);
});

test('an edit the world refuses is sent again an op at a time, so each op has its own outcome', async () => {
  const plan = planOf(BATCH, world(), flat), sent = [];
  const ask = async (req) => { sent.push(req.ops.length); return req.ops.some((o) => o.node === id(10)) ? { ok: false, code: 'edit.would-bury' } : { ok: true }; };
  assert.equal(await sendPlan(plan, ask), 6);
  assert.deepEqual(plan.map((e) => e.status), ['applied', 'applied', 'refused', 'applied', 'applied', 'applied']);
  assert.equal(plan[2].code, 'edit.would-bury');
  assert.equal(sent[0], 8); // one edit first: 1 + 1 + 1 + 2 + 3 operations; the podium goes with the deck's
});

test('the open ground\'s height is read from the export\'s tiles, as the engine reads it', async () => {
  const { liftOf } = await import('./named.mjs');
  // one 64 m tile, 2 x 2 cells: heights 1, 2 m along x at z 0, 3, 4 m at z 64 m (3 x 3 samples, little-endian i32 mm)
  const h = Buffer.alloc(9 * 4);
  [1000, 1500, 2000, 2000, 2500, 3000, 3000, 3500, 4000].forEach((v, i) => h.writeInt32LE(v, i * 4));
  const w = { nodes: [{ id: id(1), fields: { 24: 64000, 25: [[0, 0, { hex: h.toString('hex') }, { hex: '00000000' }]] } }] };
  const lift = await liftOf(w);
  assert.equal(lift(0, 0), 1_000_000);
  assert.equal(lift(32_000_000, 32_000_000), 2_500_000);
  assert.equal(lift(-1, 0), null);
});

test('a turn past half a turn is written with the pose\'s sign rule: the first non-zero part positive', () => {
  for (const r of [3.1416, 4.7122, -1.571, 6.2]) {
    const q = quatOfYaw(r);
    assert.ok(q.find((c) => c !== 0) > 0, `${r}: ${q}`);
    assert.ok(Math.abs(Math.abs(q[2] / 2 ** 30) - Math.abs(Math.sin(r / 2))) < 1e-6);
  }
  const lighthouse = planOf({ ops: [{ op: 'turn', node: 'tower-a', at_ground: [82.6, -150], from_r: 0, r: 3.1416 }] }, world(), flat)[0];
  assert.ok(lighthouse.ops[0].orientation.find((c) => c !== 0) > 0);
});

test('an edit the world does not answer in time is never sent again: its ops are unanswered', async () => {
  const plan = planOf(BATCH, world(), flat);
  let sent = 0;
  assert.equal(await sendPlan(plan, async () => { sent++; return { ok: false, code: 'edit.unanswered' }; }), 1);
  assert.equal(sent, 1);
  assert.deepEqual([...new Set(plan.map((e) => e.status))], ['unanswered']);
});

test('a copy whose ground came without its tiles takes them from the terrain file, at the ground\'s tile size', async () => {
  const { liftOf } = await import('./named.mjs');
  const h = Buffer.alloc(9 * 4);
  [1000, 1500, 2000, 2000, 2500, 3000, 3000, 3500, 4000].forEach((v, i) => h.writeInt32LE(v, i * 4));
  const tiles = [[0, 0, { hex: h.toString('hex') }, { hex: '00000000' }]];
  const bare = { nodes: [{ id: id(1), fields: { 1: hex('ground'), 24: 64000 } }] };
  assert.equal(await liftOf(bare), null); // no tiles, no file: no heights, as before (move-to-ground is bad-op)
  assert.equal((await liftOf(bare, { tileSize: 64000, tiles }))(32_000_000, 32_000_000), 2_500_000);
  await assert.rejects(liftOf(bare, { tileSize: 32000, tiles }), { code: 'named.terrain' });
  // a copy holding its own tiles reads them, never the file's
  const own = { nodes: [{ id: id(1), fields: { 24: 64000, 25: tiles } }] };
  assert.equal((await liftOf(own, { tileSize: 64000, tiles: [] }))(0, 0), 1_000_000);
  // the open ground is still the ground without its tiles: a roof planter goes to it
  const w = world();
  delete w.nodes[1].fields[25];
  assert.equal(indexOf(w).ground.id, id(1));
  assert.equal(planOf(BATCH, w, flat)[3].ops[1].in, id(1));
});

test('a deck whose def keeps no params (an older revision) has its floors moved alone, then is already', () => {
  const w = world();
  delete w.nodes.find((x) => x.id === id(14)).fields[19];
  const [deck, podium] = planOf({ ops: BATCH.ops.slice(4) }, w, flat);
  assert.equal(deck.status, 'ready');
  assert.match(deck.detail, /keeps no params: its floors only/);
  assert.deepEqual(deck.ops.map((o) => [o.op, o.in ?? o.node]), [['place', id(1)], ['remove', id(15)]]);
  assert.deepEqual([podium.status, podium.with], ['ready', 0]);
  // raised above a step, its floor's walked surface moves
  const higher = planOf({ ops: [{ op: 'set-param', node: 'deck', param: 'height', from: 0.24, to: 0.3 }] }, w, flat)[0];
  assert.deepEqual(higher.ops, [{ op: 'set', node: id(15), field: 14, value: [[300, ring]] }]);
  // after it: the floor (ground cover) gone, the podium on the ground
  const after = { ...w, nodes: w.nodes.filter((x) => x.id !== id(15)).map((x) => (x.id === id(16) ? { ...x, parent: id(1), pose: on(1, [9000000, 200000, -2000000]) } : x)) };
  assert.deepEqual(planOf({ ops: BATCH.ops.slice(4) }, after, flat).map((e) => e.status), ['already', 'already']);
  // a param the def does not keep, other than a height, is still a bad op
  assert.equal(planOf({ ops: [{ op: 'set-param', node: 'deck', param: 'rails', from: false, to: true }] }, w, flat)[0].status, 'bad-op');
});

test('K17: about sets a thing\'s title, aliases and description as words; titled since, it goes by its import name, an alias', () => {
  const op = { op: 'about', node: 'tower-a/entrance-lamp', title: 'Entrance Lamp', aliases: ['door lamp', 'entrance-lamp'], what: 'A tall floor lamp just inside the door.' };
  const [first] = planOf({ ops: [op] }, world(), flat);
  assert.equal(first.status, 'ready');
  assert.deepEqual(first.ops, [
    { op: 'set', node: id(5), field: 4, value: { words: 'Entrance Lamp' } },
    { op: 'set', node: id(5), field: 101, value: { words: 'door lamp\nentrance-lamp' } },
    { op: 'set', node: id(5), field: 106, value: { words: 'A tall floor lamp just inside the door.' } },
  ]);
  // After it landed, and its tower was titled too: both go by their import names, now aliases; a second run sends nothing
  const w = world(), words = (k) => ({ map: [[21, { id: k }]] });
  w.words = { t: 'Entrance Lamp', a: 'door lamp\nentrance-lamp', d: 'A tall floor lamp just inside the door.', T: 'Tower A', A: 'tower-a' };
  w.nodes[5].fields = { ...w.nodes[5].fields, 4: words('t'), 101: words('a'), 106: words('d') };
  w.nodes[2].fields = { ...w.nodes[2].fields, 4: words('T'), 101: words('A') };
  assert.deepEqual(planOf({ ops: [op] }, w, flat).map((e) => [e.status, e.id, e.ops.length]), [['already', id(5), 0]]);
  assert.equal(resolveName(indexOf(w), 'Tower A/Entrance Lamp').node.id, id(5));
  // A creator who changed the description since keeps it; a field with no creator's words yet is set
  w.words.d = 'The lamp Ada moved.';
  w.nodes[5].fields[4] = named('entrance-lamp');
  const kept = planOf({ ops: [op] }, w, flat)[0];
  assert.deepEqual([kept.status, kept.ops.map((o) => o.field), kept.detail], ['ready', [4], 'kept the creator\'s own what']);
  assert.equal(planOf({ ops: [{ ...op, title: undefined }] }, w, flat)[0].status, 'changed-since');
  // never guessed: ambiguous stays ambiguous, and an about with nothing to say is a bad op
  assert.equal(planOf({ ops: [{ ...op, node: 'entrance-lamp' }] }, world(), flat)[0].status, 'ambiguous');
  assert.equal(planOf({ ops: [{ op: 'about', node: 'tower-a' }] }, world(), flat)[0].status, 'bad-op');
  assert.equal(planOf({ ops: [{ op: 'about', node: 'tower-a', aliases: [] }] }, world(), flat)[0].status, 'bad-op');
});

test('souls#6453: an about names its node by id if of its kind, else by kind and spot within 5 cm, else by node; never guessed', () => {
  const title = { title: 'Entrance Lamp' };
  const of = (op, w = world()) => { const [e] = planOf({ ops: [{ op: 'about', ...op, ...title }] }, w, flat); return [e.status, e.id ?? null]; };
  // the lamps stand at (80.58, 9.91, -152.02) in tower a's entrance and (-2.02, 0, 47.98) in tower b's
  assert.deepEqual(of({ id: id(5), kind: 'eden:floor_lamp' }), ['ready', id(5)]);
  assert.deepEqual(of({ id: id(5) }), ['ready', id(5)]);
  // another world born from the template: other ids, the same spots
  assert.deepEqual(of({ id: 'cd-5', kind: 'eden:floor_lamp', at: [-2.02, 0, 47.98] }), ['ready', id(9)]);
  assert.deepEqual(of({ id: 'cd-5', kind: 'eden:floor_lamp@1220ff', at: [80.58, 9.91, -152.02] }), ['ready', id(5)]);
  assert.deepEqual(of({ id: id(5), kind: 'eden:door', at: [82.6, 9.81, -147.61] }), ['ready', id(10)], 'an id of another kind is not it');
  assert.deepEqual(of({ kind: 'eden:floor_lamp', at: [-2.02, 0.04, 47.98] }), ['ready', id(9)], '4 cm off');
  assert.deepEqual(of({ kind: 'eden:floor_lamp', at: [-2.02, 0.06, 47.98] }), ['unresolved', null], '6 cm off');
  assert.deepEqual(of({ kind: 'eden:floor_lamp', at: [-2.02, 0.06, 47.98], node: 'tower-a/entrance-lamp' }), ['ready', id(5)], 'then by node');
  assert.deepEqual(of({ kind: 'eden:floor_lamp', at: [1, 2] }), ['bad-op', null]);
  // two of the kind within 5 cm: ambiguous, both named
  const w = world();
  w.nodes.push(node(18, 8, 'eden:floor_lamp@x', thing('second-lamp', 'core-floor-lamp@2'), on(8, [-2000000, 0, -2020000])));
  const [two] = planOf({ ops: [{ op: 'about', kind: 'eden:floor_lamp', at: [-2.01, 0, 47.98], ...title }] }, w, flat);
  assert.deepEqual([two.status, two.choices], ['ambiguous', [id(9), id(18)]]);
});

test('soulsimulation/soulsimulation#12197: an about whose id is another\'s by now goes to the node of its spot or its name, and says so', () => {
  const title = { title: 'New Name' };
  const w = world();
  w.nodes.push(node(20, 1, 'eden:place@x', { 1: hex('e_pond.area'), 4: named('pond'), 20: 'eden:area' }, on(1, [0, 0, 0])));
  w.nodes.push(node(21, 1, 'eden:place@x', thing('bed-3', 'core-garden-bed@1'), on(1, [0, 0, 0])));
  const of = (op) => { const [e] = planOf({ ops: [{ op: 'about', ...op, ...title }] }, w, flat); return [e.status, e.id ?? null, e.detail ?? null]; };
  const said = (n, kind, name) => `${id(n)} is another ${kind} here; ${name} is found by its name or where it stands`;
  // an area has no spot: its name finds it, not the pond that has its old id
  assert.deepEqual(of({ id: id(20), kind: 'eden:place', node: 'bed-3' }), ['ready', id(21), said(20, 'place', 'bed-3')]);
  // a thing: the same name in another building, by name and by spot
  assert.deepEqual(of({ id: id(9), kind: 'eden:floor_lamp', node: 'tower-a/entrance-lamp' }), ['ready', id(5), said(9, 'floor_lamp', 'tower-a/entrance-lamp')]);
  assert.deepEqual(of({ id: id(9), kind: 'eden:floor_lamp', at: [80.58, 9.91, -152.02], node: 'old-lamp' }), ['ready', id(5), said(9, 'floor_lamp', 'old-lamp')]);
  // the id agrees with the name: an area and the thing it was made from share one, and a thing moved since keeps its words
  assert.deepEqual(of({ id: id(17), kind: 'eden:place', node: 'deck' }), ['ready', id(17), null]);
  assert.deepEqual(of({ id: id(5), kind: 'eden:floor_lamp', at: [-2.02, 0, 47.98], node: 'tower-a/entrance-lamp' }), ['ready', id(5), null]);
  // only a node of the row's kind is taken: the deck's area, not the deck; and an area renamed since, with no import name left, keeps its row
  assert.deepEqual(of({ id: id(20), kind: 'eden:place', node: 'deck' }), ['ready', id(17), said(20, 'place', 'deck')]);
  w.nodes.find((n) => n.id === id(17)).fields[4] = named('sun-terrace');
  assert.deepEqual(of({ id: id(17), kind: 'eden:place', node: 'deck' }), ['ready', id(17), null]);
  // a row with no kind: the thing of that name
  assert.deepEqual(of({ id: id(20), node: 'podium' }), ['ready', id(16), said(20, 'place', 'podium')]);
  // nothing here goes by the name, or several do: the id decides
  assert.deepEqual(of({ id: id(20), kind: 'eden:place', node: 'gone' }), ['ready', id(20), null]);
  assert.deepEqual(of({ id: id(21), kind: 'eden:place', node: 'entrance-lamp' }), ['ready', id(21), null]);
});

test('souls#6453: merge adds aliases and uses to the creator\'s own, those first, no word twice, the import name kept; a second run sends nothing', () => {
  const w = world(), words = (k) => ({ map: [[21, { id: k }]] });
  w.words = { t: 'Entrance Lamp', a: 'door lamp\nentrance-lamp', u: 'read by' };
  w.nodes[5].fields = { ...w.nodes[5].fields, 4: words('t'), 101: words('a'), 109: words('u') };
  const op = { op: 'about', node: 'tower-a/entrance-lamp', merge: true, title: 'Hall Lamp', aliases: ['reading lamp', 'Door Lamp', 'tall lamp'], uses: ['read a book'] };
  // without merge, the creator's own aliases and uses are kept, as today
  assert.equal(planOf({ ops: [{ ...op, merge: undefined, title: undefined }] }, w, flat)[0].status, 'changed-since');
  const [e] = planOf({ ops: [op] }, w, flat);
  assert.equal(e.status, 'ready');
  assert.deepEqual(e.ops, [
    { op: 'set', node: id(5), field: 101, value: { words: 'door lamp\nentrance-lamp\nreading lamp\ntall lamp' } },
    { op: 'set', node: id(5), field: 109, value: { words: 'read by\nread a book' } },
  ]);
  assert.equal(e.detail, 'kept the creator\'s own title', 'a title that differs is still kept');
  w.words.a = e.ops[0].value.words;
  w.words.u = e.ops[1].value.words;
  const [again] = planOf({ ops: [op] }, w, flat);
  assert.deepEqual([again.status, again.ops], ['changed-since', []]);
  assert.deepEqual(planOf({ ops: [{ ...op, title: undefined }] }, w, flat)[0].status, 'already');
  // a field with no creator's words yet is set; over the world's limits the op is bad
  assert.deepEqual(planOf({ ops: [{ op: 'about', node: 'tower-b/entrance-lamp', merge: true, aliases: ['b'] }] }, world(), flat)[0].ops[0].value, { words: 'b' });
  const many = Array.from({ length: 62 }, (_, k) => `lamp ${k}`);
  assert.equal(planOf({ ops: [{ ...op, title: undefined, uses: undefined, aliases: many }] }, w, flat)[0].status, 'bad-op');
  assert.equal(planOf({ ops: [{ ...op, title: undefined, uses: Array.from({ length: 7 }, (_, k) => `use ${k}`) }] }, w, flat)[0].status, 'bad-op');
  assert.equal(planOf({ ops: [{ ...op, merge: 'yes' }] }, w, flat)[0].status, 'bad-op');
});

// S01 (#6218): place and remove
const PLACES = { schema: 'souls-named-batch/1', ops: [
  { op: 'place', name: 'showcase-jukebox', kind: 'eden:jukebox', in: 'tower-a/Entrance', at: [1, 0, 2], yaw: Math.PI / 2, title: 'Jukebox', fields: { 106: { words: 'Plays a tune.' } } },
  { op: 'place', name: 'showcase-mug', kind: 'eden:mug', on: 'showcase-jukebox' },
  { op: 'place', name: 'showcase-bench', kind: 'eden:bench', in: 'ground', at: [3, 0, 4] },
  { op: 'remove', node: 'tower-b/entrance-lamp' },
] };
const KINDS = { 'eden:jukebox@1220aa': { admits: ['thing'], slots: { 0: ['body'], 1: ['eden:record'], 2: ['thing'] } } }; // as describe gives them
/** The copy after the edit landed: each place a node with its fields (words by reference, as the export writes them). */
function landed(w, plan) {
  let n = 100;
  const ids = new Map();
  for (const e of plan) for (const o of e.ops) {
    if (o.op === 'remove') { w.nodes = w.nodes.filter((x) => x.id !== o.node && x.parent !== o.node); continue; }
    const fields = {};
    for (const [k, v] of Object.entries(o.fields)) { if (v?.words !== undefined) { w.words[`w${n}${k}`] = v.words; fields[k] = { map: [[21, { id: `w${n}${k}` }]] }; } else fields[k] = v; }
    const parent = typeof o.in === 'object' ? ids.get(o.in.entry) : o.in;
    ids.set(e.i, id(n));
    w.nodes.push({ id: id(n++), kind: `${o.kind}@1220bb`, parent, fields, pose: { frame: parent, at: o.atUm ?? [0, 0, 0], orientation: I, ...(o.slot !== undefined ? { slot: o.slot } : {}), support: { which: o.slot !== undefined ? 2 : 0 } } });
  }
  return w;
}

test('S01: a place names its parent by template name, the open ground or an earlier place; it keeps its name as its first alias', () => {
  const plan = planOf(PLACES, world(), flat, KINDS);
  assert.deepEqual(plan.map((e) => [e.op, e.node, e.status]), [['place', 'showcase-jukebox', 'ready'], ['place', 'showcase-mug', 'ready'], ['place', 'showcase-bench', 'ready'], ['remove', 'tower-b/entrance-lamp', 'ready']]);
  const [juke, mug, bench, gone] = plan;
  assert.deepEqual(juke.ops, [{ op: 'place', name: 1, kind: 'eden:jukebox', in: id(4), atUm: [1000000, 0, 2000000], yaw: 90000, support: { which: 1, node: id(4), height: 0 }, fields: { 106: { words: 'Plays a tune.' }, 101: { words: 'showcase-jukebox' }, 4: { words: 'Jukebox' } } }]);
  // on: the jukebox's first free slot a mug may take (not a body's, not one for records), in the jukebox this file places
  assert.deepEqual([mug.ops[0].in, mug.ops[0].slot, mug.after], [{ entry: 0 }, 2, 0]);
  assert.equal(bench.ops[0].in, id(1));
  assert.deepEqual(gone.ops, [{ op: 'remove', node: id(9) }]);
  // in one edit: the mug's parent is the jukebox's name there
  const [edit] = editsOf(plan);
  assert.deepEqual(edit.ops.map((o) => [o.op, o.name, o.in]), [['place', 1, id(4)], ['place', 2, 1], ['place', 3, id(1)], ['remove', undefined, undefined]]);
});

test('S01: a second run sends nothing: each placed thing is found by its name, a removed one is gone', () => {
  const w = landed(world(), planOf(PLACES, world(), flat, KINDS));
  const again = planOf(PLACES, w, flat, KINDS);
  assert.deepEqual(again.map((e) => [e.status, e.ops.length]), [['already', 0], ['already', 0], ['already', 0], ['already', 0]]);
  assert.equal(again[0].id, id(100));
  assert.equal(again[1].id, id(101));
  // a later file places into the jukebox by its name; the name of something else's kind is not guessed to be it
  const more = planOf({ ops: [{ op: 'place', name: 'showcase-cup', kind: 'eden:mug', in: 'showcase-jukebox', slot: 1 }, { op: 'place', name: 'showcase-bench', kind: 'eden:sofa', in: 'ground', at: [0, 0, 0] }] }, w, flat);
  assert.deepEqual(more.map((e) => [e.status, e.ops[0]?.in]), [['ready', id(100)], ['kind-differs', undefined]]);
  // souls#7503: a second mug on the jukebox: its one slot for a thing is held, refused with each slot tried
  const second = planOf({ ops: [{ op: 'place', name: 'showcase-mug-2', kind: 'eden:mug', on: 'showcase-jukebox' }] }, w, flat, KINDS)[0];
  assert.equal(second.status, 'no-free-slot');
  assert.deepEqual(second.tried, [{ slot: 0, not: 'admits body' }, { slot: 1, not: 'admits eden:record' }, { slot: 2, not: 'held' }]);
  // by the home's record that slot takes two (soulsimulation/soulsimulation#11484)
  const kinds = { 'eden:jukebox@1220aa': { slots: { 1: ['body'], 2: ['thing'] } } }, records = (most) => ({ 'eden:jukebox': { slots: { seat: { admits: 'body' }, top: { admits: 'thing', most } } } });
  const third = (most) => planOf({ ops: [{ op: 'place', name: 'showcase-mug-2', kind: 'eden:mug', on: 'showcase-jukebox' }] }, w, flat, kinds, undefined, undefined, most && records(most))[0];
  assert.deepEqual([third(2).status, third(2).ops[0].slot, third(1).status, third(undefined).status], ['ready', 2, 'no-free-slot', 'no-free-slot']);
  // two things of one name: never guessed
  w.nodes.push({ ...w.nodes.find((n) => n.id === id(102)), id: id(199) });
  assert.equal(planOf(PLACES, w, flat, KINDS)[2].status, 'ambiguous');
  // removed things: a removed parent's children went with it, and a name in no building is unresolved, not gone
  assert.equal(planOf({ ops: [{ op: 'remove', node: 'tower-b/entrance-lamp' }] }, w, flat)[0].status, 'already');
  assert.equal(planOf({ ops: [{ op: 'remove', node: 'entrance-lamp/x/y' }] }, w, flat)[0].status, 'unresolved');
});

test('S01: a remove of what a Soul owns is refused; a refused place leaves the places in it unsent', async () => {
  const w = world();
  w.nodes[16].fields[143] = { id: id(77) }; // a Soul owns the deck's podium
  const [deck, lamp] = planOf({ ops: [{ op: 'remove', node: 'deck' }, { op: 'remove', node: 'tower-a/entrance-lamp' }] }, w, flat);
  assert.deepEqual([deck.status, deck.code, deck.ops], ['refused', 'edit.owned', []]);
  assert.equal(lamp.status, 'ready');
  // the world's own owner and a group's are not a Soul's
  w.nodes[16].fields[143] = 'owner:god';
  assert.equal(planOf({ ops: [{ op: 'remove', node: 'deck' }] }, w, flat)[0].status, 'ready');
  // the world refuses the jukebox (a Soul stands there): the mug for it is not sent, the bench and the remove are
  const plan = planOf(PLACES, world(), flat, KINDS), sent = [];
  const ask = async (req) => { sent.push(req.ops.map((o) => o.op)); return req.ops.some((o) => o.kind === 'eden:jukebox') ? { ok: false, code: 'edit.would-bury', op: 0 } : { ok: true, names: { 1: id(150) } }; };
  await sendPlan(plan, ask);
  assert.deepEqual(plan.map((e) => [e.status, e.code]), [['refused', 'edit.would-bury'], ['parent-unplaced', undefined], ['applied', undefined], ['applied', undefined]]);
  assert.deepEqual(sent, [['place', 'place', 'place', 'remove'], ['place'], ['place'], ['remove']]);
});

test('souls#6905: an about on a thing a Soul holds is resolved by its id and applies', async () => {
  const w = landed(world(), planOf(PLACES, world(), flat, KINDS));
  // a Soul holds the mug: the copy's export leaves it out; the world's rows still hold it, in the body
  w.nodes = w.nodes.filter((n) => n.id !== id(101));
  delete w.nodes.find((n) => n.id === id(1)).fields[25];
  const rows = [{ id: id(300), kind: 'souls:body', aliases: [] }, { id: id(101), kind: 'eden:mug', parent: id(300), aliases: ['showcase-mug'] }, { id: id(100), kind: 'eden:jukebox', aliases: ['showcase-jukebox'] }];
  const about = { op: 'about', id: id(101), kind: 'eden:mug', title: 'the blue mug', uses: ['drink tea'] };
  const batch = { schema: 'souls-named-batch/1', ops: [about] };
  assert.equal(planOf(batch, w, flat, KINDS)[0].status, 'unresolved'); // the copy alone does not hold it
  const heldIds = heldIdsOf(rows, [id(101), id(100)], indexOf(w));
  assert.deepEqual([...heldIds.keys()], [id(101)]); // the jukebox is in the copy: not held
  assert.equal(planOf({ ...batch, ops: [{ ...about, kind: 'eden:lamp' }] }, w, flat, KINDS, new Map(), heldIds)[0].status, 'unresolved'); // another kind is not guessed
  const dir = mkdtempSync(join(tmpdir(), 'named-held-about-')), file = join(dir, 'batch.json');
  writeFileSync(file, JSON.stringify(batch));
  const asked = [], sent = [];
  const ask = async (req) => {
    asked.push(req.op);
    if (req.op === 'export') { writeFileSync(req.file, JSON.stringify(w)); return { ok: true }; }
    if (req.op === 'space') return { ok: true, nodes: rows };
    if (req.op === 'edit') sent.push(...req.ops);
    return { ok: true };
  };
  try {
    const lines = [], said = await runNamed({ file, dry: false }, ask, (l) => lines.push(l));
    assert.deepEqual([said.ok, said.counts], [true, { applied: 1 }]);
    assert.deepEqual(asked, ['export', 'space', 'edit']);
    assert.equal(lines[0].id, id(101));
    assert.deepEqual(sent, [{ op: 'set', node: id(101), field: 4, value: { words: 'the blue mug' } }, { op: 'set', node: id(101), field: 109, value: { words: 'drink tea' } }]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('S01: a dry run checks each edit on the copy, sends nothing and says what it would send', async () => {
  const plan = planOf({ ops: [...PLACES.ops, { op: 'place', name: 'showcase-ghost', kind: 'eden:no_such_thing', in: 'ground', at: [0, 0, 0] }] }, world(), flat, KINDS), asked = [];
  const ask = async (req) => { asked.push(req.op); return req.ops.some((o) => o.kind === 'eden:no_such_thing') ? { ok: false, code: 'edit.kind-unknown', local: true } : { ok: true, local: true }; };
  await sendPlan(plan, ask, 'check');
  assert.deepEqual([...new Set(asked)], ['check']);
  assert.deepEqual(plan.map((e) => [e.status, e.code]), [['ready', undefined], ['ready', undefined], ['ready', undefined], ['ready', undefined], ['refused', 'edit.kind-unknown']]);
  assert.deepEqual(plan[0].sends, plan[0].ops);
  assert.deepEqual(plan[1].sends[0].in, { entry: 0 }); // checked alone after the edit's refusal: its parent is the jukebox to be placed
});

test('S01: a file larger than one edit is sent in edits of at most 256 operations, in order; places find their parents across edits', async () => {
  const ops = [{ op: 'place', name: 'showcase-shelf', kind: 'eden:shelf', in: 'ground', at: [0, 0, 0] }];
  for (let k = 1; k < 300; k++) ops.push({ op: 'place', name: `showcase-cup-${k}`, kind: 'eden:mug', in: k < 280 ? 'ground' : 'showcase-shelf', at: [k, 0, 0] });
  const plan = planOf({ ops }, world(), flat), asked = [];
  let next = 500;
  const ask = async (req) => { asked.push(req.ops); return { ok: true, names: Object.fromEntries(req.ops.map((o) => [o.name, id(next++)])) }; };
  assert.equal(await sendPlan(plan, ask), 2);
  assert.deepEqual(asked.map((a) => a.length), [256, 44]);
  assert.deepEqual(asked.flat().map((o) => o.fields[101].words), ops.map((o) => o.name)); // file order
  // the cups placed in the shelf in the second edit name it by the id the first edit's answer gave it
  assert.deepEqual([...new Set(asked[1].slice(-20).map((o) => o.in))], [id(500)]);
  assert.deepEqual([...new Set(plan.map((e) => e.status))], ['applied']);
});

test('souls#6234: a placed thing a Soul holds is there: a second run never places it again', async () => {
  const w = landed(world(), planOf(PLACES, world(), flat, KINDS));
  // a Soul took the mug: it is in its body now, which the copy's export leaves out; the world's rows still hold it
  const mug = w.nodes.find((n) => n.id === id(101));
  w.nodes = w.nodes.filter((n) => n !== mug);
  const rows = [{ id: id(300), kind: 'souls:body', aliases: [] }, { id: id(101), kind: 'eden:mug', parent: id(300), aliases: ['showcase-mug'] }, { id: id(100), kind: 'eden:jukebox', aliases: ['showcase-jukebox'] }];
  const held = heldOf(rows, ['showcase-mug', 'showcase-jukebox'], indexOf(w));
  assert.deepEqual([...held], [['showcase-mug', { id: id(101), kind: 'eden:mug' }]]); // the jukebox is in the copy: not held
  const again = planOf(PLACES, w, flat, KINDS, held);
  assert.deepEqual(again.map((e) => [e.status, e.ops.length]), [['already', 0], ['already', 0], ['already', 0], ['already', 0]]);
  assert.equal(again[1].id, id(101));
  // the same name on a thing of another kind is not guessed to be it
  assert.equal(planOf(PLACES, w, flat, KINDS, new Map([['showcase-mug', { id: id(101), kind: 'eden:lamp' }]]))[1].status, 'kind-differs');
  // through apply-batch: the export lacks the mug, `space` is asked once, and nothing is sent
  delete w.nodes.find((n) => n.id === id(1)).fields[25]; // no tiles: the places here stand in rooms or on flat ground
  const dir = mkdtempSync(join(tmpdir(), 'named-held-')), file = join(dir, 'batch.json');
  writeFileSync(file, JSON.stringify(PLACES));
  const asked = [];
  const ask = async (req) => {
    asked.push(req.op);
    if (req.op === 'export') { writeFileSync(req.file, JSON.stringify(w)); return { ok: true }; }
    if (req.op === 'describe') return { ok: true, kinds: KINDS };
    if (req.op === 'space') return { ok: true, nodes: rows };
    return { ok: true };
  };
  try {
    const said = await runNamed({ file, dry: false }, ask, () => {});
    assert.deepEqual([said.ok, said.counts], [true, { already: 4 }]);
    assert.deepEqual(asked, ['export', 'describe', 'space']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('soulsimulation/soulsimulation#9928: a file\'s last line says once what the world changed of it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'souls-named-note-')), file = join(dir, 'b.json');
  const w = world(), note = "eden:campfire's fuel is a whole number, 0 to 6: 99 becomes 6";
  writeFileSync(file, JSON.stringify({ schema: 'souls-named-batch/1', ops: PLACES.ops.slice(0, 1) }));
  const ask = async (req) => {
    if (req.op === 'export') { writeFileSync(req.file, JSON.stringify(w)); return { ok: true }; }
    if (req.op !== 'edit') return { ok: true, nodes: [], kinds: KINDS };
    return { ok: true, names: Object.fromEntries(req.ops.filter((o) => o.name).map((o, k) => [o.name, id(700 + k)])), note };
  };
  try {
    const said = await runNamed({ file, dry: false }, ask, () => {});
    assert.deepEqual([said.ok, said.note], [true, note]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
