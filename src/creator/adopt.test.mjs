// soulsimulation/soulsimulation#6466: adopt an asset. Models built here from boxes (test/boxes-glb.mjs): a chair (a seat
// 0.45 m up and a back), a table (a top 0.75 m up on two legs), a lamp (a thin post on a small foot). The limits are
// held here before anything is sent; `--like` fits a kind's seats and surfaces to the model's own tops.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { boxesGlb } from '../../test/boxes-glb.mjs';
import { LIMITS, adoptOf, fitRecord, glbFacts, overLimit, ownRecord, runAdopt, withAliases } from './adopt.mjs';
import { keepUpload, withTops } from './souls-god.mjs';
import { find } from '../find/find.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const GOD = join(here, 'souls-god.mjs');
const KINDS = join(here, '../../kit/share/content/kinds');
const kindOf = (rel) => JSON.parse(readFileSync(join(KINDS, rel), 'utf8'));
const dir = mkdtempSync(join(tmpdir(), 'souls-adopt-'));
after(() => rmSync(dir, { recursive: true, force: true }));

export const CHAIR = [[-0.22, 0, -0.2, 0.22, 0.45, 0.22], [-0.22, 0.45, -0.22, 0.22, 0.9, -0.18]];
export const TABLE = [[-0.6, 0.7, -0.4, 0.6, 0.75, 0.4], [-0.55, 0, -0.35, -0.5, 0.7, -0.3], [0.5, 0, 0.3, 0.55, 0.7, 0.35]];
export const LAMP = [[-0.15, 0, -0.15, 0.15, 0.03, 0.15], [-0.02, 0.03, -0.02, 0.02, 1.5, 0.02]];
const HASH = `1220${'ab'.repeat(32)}`;

/** A GLB whose JSON says `triangles` triangles in one indexed primitive, and an image of `side` px. */
function sayingGlb({ triangles = 12, side = 0 } = {}) {
  const png = Buffer.alloc(24);
  png.writeUInt32BE(0x89504e47, 0); png.writeUInt32BE(side, 16); png.writeUInt32BE(side, 20);
  const bin = Buffer.concat([Buffer.alloc(36), png]);
  let text = JSON.stringify({ asset: { version: '2.0' }, buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 24 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 1] }, { bufferView: 0, componentType: 5125, count: triangles * 3, type: 'SCALAR' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }], nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }],
    ...(side ? { images: [{ bufferView: 1, mimeType: 'image/png' }] } : {}) });
  while (text.length % 4) text += ' ';
  const json = Buffer.from(text), head = Buffer.alloc(20), bh = Buffer.alloc(8);
  head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + json.length + 8 + bin.length, 8); head.writeUInt32LE(json.length, 12); head.write('JSON', 16);
  bh.writeUInt32LE(bin.length, 0); bh.write('BIN\0', 4);
  return Buffer.concat([head, json, bh, bin]);
}

test('the model is read here: its box, its triangles as the world counts them, its flat tops base-centred', () => {
  const chair = glbFacts(boxesGlb(CHAIR));
  assert.deepEqual(chair.bounds_mm, [440, 900, 440]);
  assert.equal(chair.triangles, 24);
  assert.deepEqual(chair.tops.map((t) => [t.top_mm, t.size_mm, t.at_mm]), [[450, [440, 420], [0, 10]]], 'the seat; the back\'s thin top is too small to be one');
  const table = glbFacts(boxesGlb(TABLE));
  assert.deepEqual([table.bounds_mm, table.tops.map((t) => t.top_mm)], [[1200, 750, 800], [750]]);
  // Moved and lifted in its scene: still measured from its own base and middle.
  const moved = glbFacts(boxesGlb(CHAIR.map(([a, b, c, d, e, f]) => [a + 3, b + 1, c - 2, d + 3, e + 1, f - 2])));
  assert.deepEqual([moved.bounds_mm, moved.tops[0].top_mm, moved.tops[0].at_mm], [[440, 900, 440], 450, [0, 10]]);
  assert.throws(() => glbFacts(Buffer.from('not a model at all')), { code: 'adopt.not-a-model' });
});

test('A2: over a limit is refused here, with the limit and the file\'s own number', () => {
  const tri = overLimit(glbFacts(sayingGlb({ triangles: 80_001 })));
  assert.equal(tri.code, 'adopt.too-many-triangles');
  assert.deepEqual([tri.limit, tri.yours], [80_000, 80_001]);
  assert.match(tri.message, /80,001 triangles; a world takes at most 80,000/);
  const tex = overLimit(glbFacts(sayingGlb({ side: 4096 })));
  assert.deepEqual([tex.code, tex.limit, tex.yours], ['adopt.texture-too-large', 2048, 4096]);
  const big = Buffer.concat([boxesGlb(CHAIR), Buffer.alloc(LIMITS.bytes)]);
  const size = overLimit(glbFacts(big));
  assert.deepEqual([size.code, size.limit, size.yours], ['adopt.too-large', 3_000_000, big.length]);
  assert.equal(overLimit(glbFacts(boxesGlb(CHAIR))), null);
  assert.equal(overLimit(glbFacts(sayingGlb({ triangles: 80_000, side: 2048 }))), null, 'at the limit is within it');
});

test('without --like: solid scenery with a card, its walk box what stands in the way', () => {
  const { record } = fitRecord({ kind: 'mine:post', facts: glbFacts(boxesGlb(LAMP)) });
  assert.deepEqual(record.geometry, { bounds_mm: [300, 1500, 300], solids_mm: [[0, 0, 20, 20, 0, 0, 1500]] }, 'its pole: one steps over its foot');
  assert.equal(record.card.text, 'card');
  assert.match(record.text.card, /post/);
  assert.equal(record.forms, undefined);
});

test('one walks through an arch of one\'s own: its record has two posts, not one closed box', () => {
  const facts = glbFacts(boxesGlb([[-2, 0, -0.4, -1.2, 3, 0.4], [1.2, 0, -0.4, 2, 3, 0.4], [-2, 2.6, -0.4, 2, 3.4, 0.4]])), { record } = fitRecord({ kind: 'mine:arch', facts });
  assert.deepEqual(record.geometry.solids_mm.sort((a, b) => a[0] - b[0]), [[-1600, 0, 400, 400, 0, 0, 3400], [1600, 0, 400, 400, 0, 0, 3400]]);
  assert.match(record.text.card, /between its parts too\.$/);
  // what the client can't read inside stays closed
  assert.equal(fitRecord({ kind: 'mine:arch', facts: { ...facts, solids: null } }).record.geometry.solids_mm.length, 1);
});

test('--like a chair: its forms and state, the seat at the model\'s own height, its stand point out in front', () => {
  const like = kindOf('seating/chair.json');
  const { record, fitted } = fitRecord({ kind: 'mine:chair', facts: glbFacts(boxesGlb(CHAIR)), like });
  assert.deepEqual(record.slots.seat.at_mm, [0, 450, 10], 'the seat\'s height is the model\'s, not the borrowed 470');
  assert.deepEqual(record.points.front.at_mm, [0, 0, 470], 'out of the model\'s front, and a body\'s room beyond it');
  assert.equal(record.points.front.yaw_mdeg, 180000);
  assert.deepEqual(Object.keys(record.forms), Object.keys(like.forms));
  assert.deepEqual([record.state, record.card], [like.state, like.card]);
  assert.equal(fitted.seat.top_mm, 450);
  assert.ok(record.points.back.at_mm[1] < 900, 'the grip scaled into the model');
  // A bench's two seats, spread along the model's seat.
  const bench = fitRecord({ kind: 'mine:bench', facts: glbFacts(boxesGlb([[-0.9, 0, -0.2, 0.9, 0.46, 0.2]])), like: kindOf('seating/bench.json') }).record;
  assert.deepEqual([bench.slots.left.at_mm, bench.slots.right.at_mm], [[-450, 460, 0], [450, 460, 0]]);
  assert.deepEqual([bench.points.front_left.at_mm, bench.points.front_right.at_mm], [[-450, 0, 450], [450, 0, 450]]);
  // A bed's sides stay at its sides: each stand point out the way the borrowed one was.
  const bed = fitRecord({ kind: 'mine:bed', facts: glbFacts(boxesGlb([[-0.75, 0, -1, 0.75, 0.5, 1]])), like: kindOf('rest/bed.json') }).record;
  assert.equal(bed.slots.left.at_mm[1], 500);
  assert.ok(bed.points.left_side.at_mm[0] < -750 && bed.points.right_side.at_mm[0] > 750, JSON.stringify(bed.points));
  assert.deepEqual(bed.links, kindOf('rest/bed.json').links, 'the links its forms name');
});

test('--like a table, a shelf, a lamp: surfaces on the measured tops, points scaled, nothing to sit on asked for', () => {
  const table = fitRecord({ kind: 'mine:table', facts: glbFacts(boxesGlb(TABLE)), like: kindOf('furniture/table.json') }).record;
  assert.deepEqual(table.geometry.solids_mm, [[0, 0, 600, 400, 0, 0, 750]], 'its walk box, whose top a thing is set down on');
  assert.ok(Math.abs(table.points.top.at_mm[1] - 750) <= 20, JSON.stringify(table.points.top));
  assert.ok(table.points.side.at_mm[2] > 400, 'the side to stand at is outside the table');
  const desk = fitRecord({ kind: 'mine:desk', facts: glbFacts(boxesGlb(TABLE)), like: kindOf('furniture/school_desk.json') }).record;
  assert.equal(desk.slots.top.at_mm[1], 750, 'a slot a thing rests in, on the model\'s top');
  const lamp = fitRecord({ kind: 'mine:lamp', facts: glbFacts(boxesGlb(LAMP)), like: kindOf('lights/floor_lamp.json') }).record;
  assert.deepEqual(Object.keys(lamp.forms), ['switch_on', 'switch_off', 'dim', 'brighten']);
  assert.ok(lamp.points.switch.at_mm[1] > 1000, 'the switch scaled up the post');
});

test('--like a boat says that it is one, so that it lies in the water; the look stays the model\'s own', () => {
  const like = kindOf('vehicles/rowing_boat.json'), hull = glbFacts(boxesGlb([[-0.6, 0, -1.5, 0.6, 0.39, 1.5]]));
  const { record } = fitRecord({ kind: 'mine:skiff', facts: hull, like });
  assert.ok(like.looks.shape.tags.includes('boat'));
  assert.deepEqual(record.looks, { model: 'upload:pending', shape: { tags: like.looks.shape.tags } });
  assert.deepEqual(fitRecord({ kind: 'mine:post', facts: hull }).record.looks, { model: 'upload:pending' }, 'like nothing, it says nothing');
});

test('--like what is driven is driven: from the same place, at the same speed, a longer one turning wider (soulsimulation/soulsimulation#11169)', () => {
  const model = (long) => glbFacts(boxesGlb([[-0.6, 0, -long / 2, 0.6, 0.45, long / 2]])), made = (name, like, long) => fitRecord({ kind: `mine:${name}`, facts: model(long), like }).record;
  const boat = kindOf('vehicles/rowing_boat.json'), car = kindOf('vehicles/open_car.json'), chair = kindOf('seating/office_chair.json'), long = car.geometry.bounds_mm[2] / 1000;
  assert.deepEqual(made('skiff', boat, 3).vehicle, boat.vehicle);
  assert.deepEqual(made('buggy', car, long).vehicle, car.vehicle);
  assert.deepEqual(made('coach', car, 2 * long).vehicle, { ...car.vehicle, turn_mm: 2 * car.vehicle.turn_mm });
  for (const e of [made('skiff', boat, 3), made('buggy', car, long)]) assert.ok(e.slots[e.vehicle.drive] && e.forms[e.vehicle.steer], 'the place and the form it names are borrowed too');
  assert.equal('vehicle' in made('stool', chair, 0.6), false, 'what is not driven is not');
});

test('a world of an older release, which takes nothing of a creator\'s own to drive, gets it without, and the answer says so', async () => {
  const home = join(dir, 'older', '.souls'), file = join(dir, 'hull.glb');
  mkdirSync(home, { recursive: true });
  writeFileSync(file, boxesGlb([[-0.6, 0, -1.5, 0.6, 0.45, 1.5]]));
  const allowed = { ok: true, hash: HASH, state: 'allowed', format: 'glb', tops: { version: 1, floors: [], higher: [] } };
  const run = async (old) => {
    const asked = [], ask = async (r) => { asked.push(r); return r.op === 'upload' ? allowed : old && JSON.parse(r.ops[0].entry).vehicle ? { ok: false, code: 'kind.invalid', detail: old } : { ok: true }; };
    const said = await runAdopt({ file, kind: 'mine:hull', like: 'eden:rowing_boat' }, { home, ask, library: [kindOf('vehicles/rowing_boat.json')], keepUpload, withTops });
    return { said, defines: asked.filter((r) => r.op === 'edit').map((r) => JSON.parse(r.ops[0].entry)), saved: JSON.parse(readFileSync(ownRecord(home, 'mine:hull'), 'utf8')) };
  };
  for (const old of ['nothing a creator makes can be driven or steered yet: leave the vehicle section out', 'a creator\'s kind has no vehicle section']) {
    const { said, defines, saved } = await run(old);
    assert.equal(said.ok, true, JSON.stringify(said));
    assert.deepEqual(defines.map((e) => 'vehicle' in e), [true, false]);
    assert.deepEqual([saved, said.record], [defines[1], defines[1]], 'what is kept is what the world has');
    assert.match(said.still, /older release.*stays where it is put/);
  }
  const now = await run(null);
  assert.deepEqual([now.defines.length, now.said.still, 'vehicle' in now.saved], [1, undefined, true]);
  const wrong = await run('vehicle.speed_mm_s: its speed in whole millimetres a second, 1 to 30000');
  assert.deepEqual([wrong.said.ok, wrong.defines.length], [false, 1], 'a fault in it is said, never hidden');
});

test('A3: --like a seat on a model with no seat-high top is refused adopt.no-seat', () => {
  assert.throws(() => fitRecord({ kind: 'mine:chair', facts: glbFacts(boxesGlb(TABLE)), like: kindOf('seating/chair.json') }),
    (e) => e.code === 'adopt.no-seat' && /350 to 550 mm/.test(e.message) && /750 mm/.test(e.message) && /nothing was defined/.test(e.message));
});

test('the words: a name in the god\'s own namespace, --place with --at or --near', () => {
  assert.deepEqual(adoptOf(['m.glb', '--name', 'mine:chair', '--like', 'eden:chair', '--place', '--at', '3,4']).place, { at: [3, 4] });
  assert.deepEqual(adoptOf(['m.glb', '--name', 'mine:chair', '--place', '--near', '17']).place, { near: '17' });
  for (const bad of [['m.glb'], ['m.png', '--name', 'mine:x'], ['m.glb', '--name', 'chair'], ['m.glb', '--name', 'mine:x', '--at', '1,2'], ['m.glb', '--name', 'mine:x', '--place']]) {
    assert.throws(() => adoptOf(bad), (e) => ['usage', 'adopt.name'].includes(e.code), bad.join(' '));
  }
  assert.deepEqual(adoptOf(['m.glb', '--name', 'mine:chair', '--alias', 'Deck chair', '--alias', 'sunbed']).aliases, ['deck chair', 'sunbed']);
  assert.throws(() => adoptOf(['m.glb', '--name', 'mine:chair', '--alias', '<b>']), { code: 'usage' });
  assert.deepEqual(adoptOf(['m.glb', '--name', 'mine:chair', '--alias', 'Café chair']).aliases, ['café chair'], 'letters of any script');
  assert.throws(() => adoptOf(['m.glb', '--name', 'mine:chair', '--alias', 'x'.repeat(41)]), /at most 40 characters, not 41/);
  for (const ns of ['eden', 'souls']) assert.throws(() => adoptOf(['m.glb', '--name', `${ns}:chair`]), { code: 'adopt.name' });
});

test('how it looks is its owner\'s to say: never the borrowed kind\'s words (soulsimulation/soulsimulation#11101)', () => {
  const like = kindOf('seating/chair.json'), facts = glbFacts(boxesGlb(CHAIR)), told = (more) => fitRecord({ kind: 'mine:red_chair', facts, like, ...more }).record;
  assert.match(like.text.card, /wooden/, 'what the library says of its own chair');
  const plain = told({});
  assert.match(plain.text.card, /^A red chair, [\d.]+ cm wide, [\d.]+ cm high and [\d.]+ cm deep\. What one can do with it: sit, /);
  assert.doesNotMatch(JSON.stringify(plain.text), /wooden|cushion/);
  assert.equal(told({ about: 'a red enamel chair' }).text.card, 'a red enamel chair');
  assert.deepEqual(find([{ id: 'c', name: 'thing 1', kind: 'mine:red_chair', scale: 'thing' }], 'seat', { kinds: { 'mine:red_chair': plain } }).found.map((r) => r.id), ['c'], 'and it is still found as a seat');
  // a kind whose description stands under another name of its own
  const { card, ...rest } = like.text, other = { ...like, text: { ...rest, told: card }, card: { ...like.card, text: 'told' } };
  assert.doesNotMatch(JSON.stringify(fitRecord({ kind: 'mine:red_chair', facts, like: other }).record.text), /wooden/);
  const words = ['m.glb', '--name', 'mine:chair'];
  assert.equal(adoptOf([...words, '--about', ' A red chair, scratched. ']).about, 'A red chair, scratched.');
  for (const bad of ['two\nlines', '<b>red</b>', 'x'.repeat(201)]) assert.throws(() => adoptOf([...words, '--about', bad]), /--about is one plain line/);
});

test('--facing turns what is placed; without --place, or with no direction, it is refused by name', () => {
  const words = ['m.glb', '--name', 'mine:chair'];
  assert.deepEqual(adoptOf([...words, '--place', '--at', '3,4', '--facing', 'e']).place, { at: [3, 4], facing: 'e' });
  assert.deepEqual(adoptOf([...words, '--place', '--near', '17', '--facing', '18']).place, { near: '17', facing: '18' });
  assert.throws(() => adoptOf([...words, '--facing', 'e']), /--facing goes with --place/);
  assert.throws(() => adoptOf([...words, '--place', '--at', '3,4', '--facing', 'left']), /--facing takes n, .* not left/);
});

test('--alias: another name is a word of the card beside those it borrows, and `find` finds the thing by it', () => {
  const like = kindOf('seating/chair.json'), record = withAliases(fitRecord({ kind: 'mine:lounger', facts: glbFacts(boxesGlb(CHAIR)), like }).record, ['deck chair']);
  assert.deepEqual(record.card.synonyms, [...(like.card.synonyms ?? []), 'also_deck_chair']);
  assert.equal(record.text.also_deck_chair, 'deck chair');
  const two = withAliases(record, ['deck-chair', 'deck chair', 'café chair']);
  assert.deepEqual([two.text.also_deck_chair, two.text.also_deck_chair_2, two.text.also_cafe_chair], ['deck chair', 'deck-chair', 'café chair'], 'two names, two keys');
  assert.equal(two.card.synonyms.filter((s) => s.startsWith('also_')).length, 3);
  assert.deepEqual(find([{ id: 'l', name: 'thing 1', kind: 'mine:lounger', scale: 'thing' }], 'deck chair', { kinds: { 'mine:lounger': record } }).found.map((r) => r.id), ['l']);
});

/** A creator's daemon that answers upload and define as the world does, and counts what it was asked. */
function standIn(upload) {
  const asked = [];
  return { asked, ask: async (r) => { asked.push(r); return r.op === 'upload' ? upload : r.op === 'edit' ? { ok: true, names: {} } : { ok: false, code: 'unexpected' }; } };
}

test('`check adopt` measures the model and has its record checked; nothing is uploaded, defined or kept', async () => {
  const home = join(dir, 'dry', '.souls'), file = join(dir, 'dry.glb');
  mkdirSync(home, { recursive: true });
  writeFileSync(file, boxesGlb(CHAIR));
  const go = async (answer) => { const asked = [], a = await runAdopt({ file, kind: 'mine:tried', like: 'eden:chair', place: { at: [1, 1] }, dry: true }, { home, ask: async (r) => { asked.push(r); return answer; }, library: [kindOf('seating/chair.json')], keepUpload, withTops }); return { a, asked }; };
  const { a, asked } = await go({ ok: true, checked: true });
  assert.deepEqual([a.ok, a.sent, asked.map((r) => r.op)], [true, false, ['check']]);
  assert.equal(JSON.parse(asked[0].ops[0].entry).looks.model, undefined, 'its name in the world only the upload gives');
  assert.match(a.note, /Nothing was sent.*not tried: the upload itself, and the place/);
  assert.equal(existsSync(ownRecord(home, 'mine:tried')), false);
  const { a: bad } = await go({ ok: false, code: 'kind.invalid', detail: 'no' });
  assert.deepEqual([bad.ok, bad.code, bad.sent], [false, 'kind.invalid', false]);
});

test('A4: the record is printed and saved in kinds-own, as defined; a held upload defines nothing', async () => {
  const home = join(dir, 'a4', '.souls'), file = join(dir, 'chair.glb');
  mkdirSync(home, { recursive: true });
  writeFileSync(file, boxesGlb(CHAIR));
  const allowed = { ok: true, hash: HASH, state: 'allowed', format: 'glb', tops: { version: 1, floors: [], higher: [] } };
  const d = standIn(allowed);
  const said = await runAdopt({ file, kind: 'mine:chair', like: 'eden:chair' }, { home, ask: d.ask, library: [kindOf('seating/chair.json')], keepUpload, withTops });
  assert.equal(said.ok, true, JSON.stringify(said));
  assert.deepEqual(d.asked.map((r) => r.op), ['upload', 'edit']);
  const saved = JSON.parse(readFileSync(ownRecord(home, 'mine:chair'), 'utf8'));
  assert.deepEqual(saved, said.record, 'what is printed is what is saved');
  assert.deepEqual(JSON.parse(d.asked[1].ops[0].entry), saved, 'and what is defined');
  assert.equal(saved.looks.model, `upload:${HASH}`);
  assert.equal(said.saved, 'kinds-own/mine.chair.json');
  assert.match(said.names, /only as "chair".*--alias/, 'no other name given: the answer asks for one');

  const named = standIn(allowed), n = await runAdopt({ file, kind: 'mine:named', like: 'eden:chair', aliases: ['deck chair'] }, { home, ask: named.ask, library: [kindOf('seating/chair.json')], keepUpload, withTops });
  assert.equal(JSON.parse(named.asked[1].ops[0].entry).text.also_deck_chair, 'deck chair', 'the other names reach the card that is defined');
  assert.equal(n.names, undefined);

  // soulsimulation/soulsimulation#11101: what stands keeps its words, so the thing just placed goes first, by its id
  const placing = async (extra, placed) => runAdopt({ file, kind: 'mine:placed', like: 'eden:chair', place: { at: [1, 1] }, ...extra }, { home, ask: standIn(allowed).ask, library: [kindOf('seating/chair.json')], keepUpload, withTops, place: () => placed });
  const stands = await placing({}, { ok: true, names: { 1: 'w-17' } });
  for (const line of [stands.about, stands.names]) assert.match(line, /`remove w-17` \(what stands keeps its words\), then the same command with --/);
  assert.doesNotMatch(said.about + said.names, /remove/, 'nothing was placed');
  const none = await placing({}, { ok: false, code: 'in-the-way' }); assert.equal(none.ok, false); assert.doesNotMatch(none.about + none.names, /remove/);
  const both = await placing({ about: 'a red enamel chair', aliases: ['stool'] }, { ok: true, names: { 1: 'w-17' } }); assert.equal(both.about ?? both.names, undefined);
  const held = standIn({ ...allowed, state: 'held', reason: 'held for the owner\'s review' });
  const h = await runAdopt({ file, kind: 'mine:held', like: 'eden:chair' }, { home, ask: held.ask, library: [kindOf('seating/chair.json')], keepUpload, withTops });
  assert.deepEqual([h.ok, h.code, h.hash], [false, 'adopt.held', HASH]);
  assert.match(h.detail, /host/);
  assert.deepEqual(held.asked.map((r) => r.op), ['upload'], 'nothing defined');
  assert.equal(existsSync(ownRecord(home, 'mine:held')), false);
});

/** souls-god in a home with a paired creator and no world: what reaches a daemon would fail otherwise. */
function god(home, ...args) {
  const r = spawnSync(process.execPath, [GOD, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home }, encoding: 'utf8', timeout: 30_000 });
  return JSON.parse(r.stdout.trim().split('\n').at(-1));
}

/** The model of `boxesGlb` with these movements, each a name: the box is turned by them. */
function movingGlb(boxes, names) {
  const b = boxesGlb(boxes), n = b.readUInt32LE(12), json = JSON.parse(b.toString('utf8', 20, 20 + n)), rest = b.subarray(20 + n);
  json.animations = names.map((name) => ({ name, samplers: [{ input: 0, output: 0 }], channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }] }));
  let text = JSON.stringify(json); while (Buffer.byteLength(text) % 4) text += ' ';
  const head = Buffer.from(b.subarray(0, 20)); head.writeUInt32LE(Buffer.byteLength(text), 12); head.writeUInt32LE(20 + Buffer.byteLength(text) + rest.length, 8);
  return Buffer.concat([head, Buffer.from(text), rest]);
}
test('a model that moves and fits is told to go on moving, and which of its movements the page plays', async () => {
  const home = join(dir, 'moves', '.souls'), file = join(dir, 'mill.glb'); mkdirSync(home, { recursive: true });
  const adopted = async (names) => {
    writeFileSync(file, movingGlb(TABLE, names));
    const d = standIn({ ok: true, hash: HASH, state: 'allowed', format: 'glb', tops: { version: 1, floors: [], higher: [] } });
    const said = await runAdopt({ file, kind: 'mine:mill' }, { home, ask: d.ask, library: [], keepUpload, withTops });
    assert.deepEqual(d.asked.map((r) => r.op), ['upload', 'edit'], 'the file goes as it is');
    return said.movement;
  };
  assert.equal(await adopted([]), undefined, 'nothing moves');
  assert.equal(await adopted(['Turn']), 'Its movement stays: the page plays "Turn" over and over.');
  assert.match(await adopted(['Walk', 'idle', 'Run']), /plays "idle" over and over, one of its 3: the one called "Idle", else "Swim" or "Fly", else the first\.$/);
  assert.match(await adopted(['Walk', 'Run']), /plays "Walk" /);
  assert.match(await adopted(['Walk', 'Fly']), /plays "Fly" /, 'the page takes these two for a rest');
});

test('a house on a plinth: its steps are written as a stair and its level as one floor, where the world measured one; other tops are told too high', async () => {
  const home = join(dir, 'plinth', '.souls'), file = join(dir, 'house.glb'); mkdirSync(home, { recursive: true });
  // A plinth of 0.51 m with two steps before it, one post and a roof on it.
  writeFileSync(file, boxesGlb([[-5, 0, -4.3, 5, 0.51, 3.7], [-0.9, 0, 3.7, 0.9, 0.34, 4], [-0.9, 0, 4, 0.9, 0.17, 4.3], [-4, 0.51, -4, -3.8, 3, -3.8], [-5, 3, -4.3, 5, 3.2, 3.7]]));
  const row = (top_mm, size_mm, at_mm) => ({ top_mm, size_mm, at_mm }), roof = row(3200, [9900, 7800], [0, -300]);
  const adopted = async (floors, higher) => runAdopt({ file, kind: 'mine:house' }, { home, ask: standIn({ ok: true, hash: HASH, state: 'allowed', format: 'glb', tops: { version: 1, floors, higher } }).ask, library: [], keepUpload, withTops });
  const stair = { from_mm: [0, 4300], to_mm: [0, 3700], bottom_mm: 0, top_mm: 510, width_mm: 1800 }, floor = row(510, [10_000, 8000], [0, -300]);
  // As the world measures it: in one piece, or a strip at a time.
  for (const its of [[row(510, [9900, 7800], [0, -300])], [row(510, [4950, 7800], [-2475, -300]), row(510, [4950, 7800], [2475, -300])]]) {
    const said = await adopted([], [...its, roof]), g = said.record.geometry;
    assert.deepEqual([g.floors, g.stairs, said.floors_written], [[floor], [stair], 1]);
    assert.deepEqual(said.not_written.map((r) => [r.code, r.top]), [['walk.top-too-high', 3.2]], 'the stair leads to its floor, not to the roof');
    assert.ok(!g.solids_mm.some((b) => b[1] + b[3] > 3800), 'and no box stands on it');
    assert.match(said.steps, /one goes up them to its floor at 0\.51 m/);
  }
  // Without steps the same level stays too high, and one of 0.3 m is one floor, whatever strips it comes in.
  const level = (top) => boxesGlb([[-5, 0, -4, 5, top, 4], [-4, top, -3.6, -3.8, 3, -3.4]]);
  writeFileSync(join(dir, 'high.glb'), level(0.51));
  writeFileSync(join(dir, 'low.glb'), level(0.3));
  const bare = async (name, floors, higher) => (await runAdopt({ file: join(dir, `${name}.glb`), kind: `mine:${name}` }, { home, ask: standIn({ ok: true, hash: HASH, state: 'allowed', format: 'glb', tops: { version: 1, floors, higher } }).ask, library: [], keepUpload, withTops }));
  const high = await bare('high', [], [row(510, [9900, 7800], [0, 0])]);
  assert.deepEqual([high.record.geometry.floors, high.record.geometry.stairs, high.not_written.map((r) => r.top), high.steps], [undefined, undefined, [0.51], undefined]);
  const low = await bare('low', Array.from({ length: 10 }, (_, i) => row(300, [900, 7000], [-4500 + i * 1000, 0])), []);
  assert.deepEqual([low.record.geometry.floors, low.record.geometry.stairs, low.floors_written], [[row(300, [10_000, 8000], [0, 0])], undefined, 1]);
  // Nobody has headroom there, says the world: then its steps are what they were, a box.
  const none = await adopted([], [roof]);
  assert.deepEqual([none.record.geometry.floors, none.record.geometry.stairs, none.steps], [undefined, undefined, undefined]);
  assert.ok(none.record.geometry.solids_mm.some((b) => b[0] === 0 && b[1] === 3850 && b[6] === 340));
});

test('A2, A3 at the command: refused before anything is sent or saved', () => {
  const home = join(dir, 'cmd', '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1:9/' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { c_x: { local: { token: 'creator-x' } } } }), { mode: 0o600 });
  writeFileSync(join(home, 'kinds', 'eden.chair.json'), readFileSync(join(KINDS, 'seating/chair.json')));
  const many = join(dir, 'many.glb'), table = join(dir, 'table.glb');
  writeFileSync(many, sayingGlb({ triangles: 90_000 }));
  writeFileSync(table, boxesGlb(TABLE));
  const t = god(home, 'adopt', many, '--name', 'mine:many');
  // Too heavy, it is made light first (models/convert.test.mjs); this one only says that it has 90,000 triangles and holds none.
  assert.deepEqual([t.ok, t.code], [false, 'file.unreadable'], JSON.stringify(t));
  const s = god(home, 'adopt', table, '--name', 'mine:seat', '--like', 'eden:chair');
  assert.deepEqual([s.ok, s.code], [false, 'adopt.no-seat'], JSON.stringify(s));
  assert.equal(existsSync(join(home, 'kinds-own')), false, 'nothing saved');
  assert.equal(existsSync(join(home, 'uploads')), false, 'nothing uploaded');
});

test('adopt names a word it does not know, and what stands a model where another thing is', () => {
  assert.throws(() => adoptOf(['a.glb', '--name', 'mine:cart', '--title', 'My cart']), { code: 'usage', message: /^--title: not a word it knows here; nothing was sent\. adopt / });
  assert.throws(() => adoptOf(['a.glb', '--name', 'mine:cart', '--instead', 'ab-12']), { code: 'usage', message: /^--instead goes with define: .*`define kinds-own\/<namespace>\.<name>\.json --instead <id>`/ });
});
