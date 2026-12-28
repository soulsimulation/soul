// soulsimulation/soulsimulation#10091: a kind of one's own from one that exists.
import { strict as assert } from 'node:assert';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { boxOf, shapesOf } from './kind.mjs';
import { asOwn, gapOf, insteadOps, makeOf, makeRecord, runMake, sized, spotsOn, withFullNames } from './make.mjs';

const slat = (z) => ({ kind: 'extrude', at: [0, 433, z], polygon: [[-785, -50], [785, -50], [785, 50], [-785, 50]], h: 15, tint: 'wood' });
const leg = (x) => ({ kind: 'box', at: [x, 220, 0], size: [40, 420, 470], tint: 'iron' });
const bench = { format: 'souls-entry/1', kind: 'eden:bench', owner: 'thing', geometry: { bounds_mm: [1600, 870, 550] },
  points: { front_left: { role: 'stand', at_mm: [-400, 0, 575] }, front_right: { role: 'stand', at_mm: [400, 0, 575] }, grip: { role: 'grip', at_mm: [785, 440, 0] } },
  slots: { left: { admits: 'body', posture: 'sit', most: 1, at_mm: [-400, 465, 20], stand: 'front_left' }, right: { admits: 'body', posture: 'sit', most: 1, at_mm: [400, 465, 20], stand: 'front_right' } },
  forms: { sit: { who: 'anyone' } }, looks: { model: 'look:bench', shape: { palette: { wood: '#9a6b46', iron: '#2f3633' }, shapes: [leg(-720), leg(720), slat(-160), slat(0), slat(160)] } },
  text: { card: 'A wooden bench with room for two.' }, card: { text: 'card', category: 'seating' } };
const lantern = { format: 'souls-entry/1', kind: 'eden:lantern', geometry: { bounds_mm: [200, 300, 200] }, state: { lit: { type: 'bool', default: false } },
  looks: { shape: { palette: { iron: '#111111', glow: '#ffcc66' }, shapes: [{ kind: 'cyl', at: [0, 150, 0], r: 100, h: 300, tint: 'iron', role: 'lid', pivot: [0, 0, 0] }, { kind: 'sphere', at: [0, 150, 0], r: 60, tint: 'glow', when: '@lit' }] } } };
const library = [bench, lantern], other = (n) => library.find((e) => e.kind === n || e.kind.endsWith(`:${n}`)) ?? null;
const make = (...words) => makeRecord(makeOf(['--name', 'mine:thing', '--like', 'bench', ...words]), bench, { other }).record;
const refused = (code, ...words) => assert.throws(() => make(...words), (e) => e.code === code, code);

test('a longer bench: its slats grow, its legs keep their thickness, four sit evenly on it and stand before it', () => {
  const r = make('--width', '3', '--seats', '4');
  assert.deepEqual(r.geometry.bounds_mm, [3000, 870, 550]);
  const [left, , plank] = shapesOf(r);
  assert.equal(left.size[0], 40);
  assert.ok(left.at[0] < -1300);
  assert.equal(Math.round(boxOf(plank).hi[0]), 1472);
  assert.deepEqual(Object.values(r.slots).map((s) => s.at_mm), [[-1050, 465, 20], [-350, 465, 20], [350, 465, 20], [1050, 465, 20]]);
  for (const s of Object.values(r.slots)) assert.deepEqual([r.points[s.stand].at_mm[0], r.points[s.stand].at_mm[2]], [s.at_mm[0], 575]);
  assert.equal(r.points.front_left, undefined);
  assert.deepEqual(r.forms, bench.forms);
  assert.equal(r.looks.model, undefined, 'the library\'s look by its name is not this one\'s');
  assert.deepEqual(r.card.synonyms.map((k) => r.text[k]), ['bench']);
  assert.equal(r.text.card, 'A thing.', 'the old card\'s "room for two" would be untrue');
});

test('soulsimulation/soulsimulation#11032: a kind from one with a pattern, faces or an arc no page draws is made without them, and one added too', () => {
  const [first, ...more] = bench.looks.shape.shapes, odd = { ...bench, looks: { ...bench.looks, shape: { ...bench.looks.shape, shapes: [{ ...first, pattern: 'planks', faces: [] }, { kind: 'cyl', at: [0, 200, 0], r: 50, h: 400, arc: 90000 }, { kind: 'torus', at: [0, 200, 0], r: 50, r2: 10, arc: 90000 }, ...more] } } };
  const { record } = makeRecord(makeOf(['--name', 'mine:thing', '--like', 'bench', '--with', 'bench@0,0.87,0']), odd, { other: () => odd });
  for (const s of shapesOf(record)) assert.ok(!('pattern' in s) && !('faces' in s) && (s.arc === undefined || s.kind === 'torus'), JSON.stringify(s));
  assert.deepEqual([shapesOf(record).length, shapesOf(record).filter((s) => s.arc === 90000).length], [14, 2]);
});

test('seats alone make it longer; too many for a length are refused with the length they need', () => {
  assert.equal(make('--seats', '3').geometry.bounds_mm[0], 2400);
  assert.throws(() => make('--width', '1.6', '--seats', '6'), (e) => e.code === 'make.seats-too-close' && /at least 2\.9 m/.test(e.message));
  assert.throws(() => makeRecord(makeOf(['--name', 'mine:l', '--like', 'lantern', '--seats', '2']), lantern), (e) => e.code === 'make.no-seat');
});

test('colours by part or whole, parts left out, and a part that is not there', () => {
  assert.equal(make('--colour', 'iron=#aa0000').looks.shape.palette.iron, '#aa0000');
  assert.equal(make('--colour', '#2f6fb5').looks.shape.palette.wood, '#2f6fb5');
  assert.equal(shapesOf(make('--without', 'iron')).length, 3);
  refused('make.no-part', '--colour', 'cushion=#aa0000');
  refused('make.no-part', '--without', 'arms');
});

test('another kind\'s look is added as it is at first, its colours under names of their own', () => {
  const r = make('--with', 'lantern@0.5,0.45,0'), added = shapesOf(r).at(-1);
  assert.equal(shapesOf(r).length, 6, 'the light it shows when lit is left out');
  assert.deepEqual([added.at, added.role, added.pivot, added.tint], [[500, 600, 0], undefined, undefined, 'iron_2']);
  assert.deepEqual([r.looks.shape.palette.iron, r.looks.shape.palette.iron_2], ['#2f3633', '#111111']);
  refused('make.unknown-kind', '--with', 'spaceship@0,1,0');
  assert.throws(() => makeRecord(makeOf(['--name', 'mine:a', '--like', 'bench', '--with', 'eden:lamp_pole@0,1,0']), bench, { other, near: (w) => [w] }), (e) => e.near[0] === 'lamp pole');
});

test('a round part that no longer is one is stretched, and an even size keeps every proportion', () => {
  const ball = { kind: 'sphere', at: [0, 500, 0], r: 500, tint: 'a' };
  assert.deepEqual(sized(ball, [2, 1, 1], [1000, 1000, 1000]).scale, [2000, 1000, 1000]);
  assert.deepEqual(sized(ball, [2, 2, 2], [1000, 1000, 1000]), { ...ball, at: [0, 1000, 0], r: 1000 });
  assert.equal(sized(leg(-720), [2, 2, 2], [1600, 870, 550]).size[0], 80);
});

test('what cannot be made is refused by name', () => {
  refused('kind.not-drawn', ...Array.from({ length: 92 }, () => ['--with', 'lantern@0,1,0']).flat());
  assert.throws(() => makeOf(['--name', 'eden:bench', '--like', 'bench']), (e) => e.code === 'make.name');
  assert.throws(() => makeOf(['--like', 'bench']), (e) => e.code === 'usage');
  assert.throws(() => makeOf(['--name', 'mine:a', '--like', 'bench', '--instead', '5', '--place', '--at', '0,0']), (e) => e.code === 'usage');
  assert.throws(() => makeRecord(makeOf(['--name', 'mine:a', '--like', 'x', '--width', '9']), { ...bench, building: {} }), (e) => e.code === 'make.size-fixed');
  assert.throws(() => makeRecord(makeOf(['--name', 'mine:a', '--like', 'x']), { ...bench, looks: { model: 'upload:1' } }), (e) => e.code === 'make.no-shape');
  // A model of one's own is adopted again in the size asked for: twice as wide is twice as high.
  const own = { kind: 'mine:hut', geometry: { bounds_mm: [4000, 3000, 5000] }, looks: { model: 'upload:1' } }, said = (...words) => { try { makeRecord(makeOf(['--name', 'mine:a', '--like', 'x', ...words]), own); } catch (e) { return `${e.code} ${e.message}`; } };
  assert.match(said('--width', '8'), /^make\.no-shape .*god adopt <its file> --name mine:a --height 6$/);
  assert.match(said('--height', '4.5'), /--height 4\.5$/);
  assert.match(said(), /--height <metres>$/);
  assert.match(said('--width', '4.8', '--height', '9'), /--height 9$/, 'a height asked for goes before a width');
  own.slots = { seat: {} };
  assert.match(said('--height', '6'), /--height 6 --like <the same kind as before>, or nobody can use it$/);
});

test('make defines, says what it started from, and puts it where the old one stood in one edit', async () => {
  const home = mkdtempSync(join(tmpdir(), 'souls-make-')), asked = [];
  const world = { nodes: [{ id: 'aabbccdd-1', kind: 'eden:ground@1220', parent: null }, { id: 'aabbccdd-7', kind: 'eden:bench@1220aa', parent: 'aabbccdd-1', fields: {}, pose: { at: [2000000, 0, -3000000], orientation: [1073741824, 0, 0, 0] } }], words: {} };
  const ask = async (r) => {
    asked.push(r);
    if (r.op === 'describe') return { ok: true, nodes: [{ id: 'aabbccdd-7', kind: 'eden:bench@1220aa', parent: 'aabbccdd-1' }] };
    if (r.op === 'fields') return { ok: true, fields: { 145: [['part:wood', 0x2f6fb5]] } };
    if (r.op === 'export') { writeFileSync(r.file, JSON.stringify(world)); return { ok: true }; }
    return { ok: true, sequence: 4 };
  };
  const said = await runMake(makeOf(['--name', 'mine:long', '--like', 'aabbccdd-7', '--seats', '4', '--instead', 'aabbccdd-7']), { home, ask, library: async () => library, place: null,
    instead: async (id, kind, record) => ask({ op: 'edit', ops: await insteadOps(id, kind, record, ask) }) });
  assert.deepEqual([said.ok, said.like, said.parts.wood, said.seats], [true, { kind: 'eden:bench', thing: 'aabbccdd-7' }, '#2f6fb5', 4]);
  const edits = asked.filter((r) => r.op === 'edit').map((r) => r.ops);
  assert.equal(edits[0][0].op, 'define');
  assert.deepEqual(edits[1].map((o) => [o.op, o.node ?? o.kind]), [['remove', 'aabbccdd-7'], ['place', 'mine:long']]);
  assert.deepEqual([edits[1][1].in, edits[1][1].atUm], ['aabbccdd-1', [2000000, 0, -3000000]]);
  assert.equal(JSON.parse(readFileSync(join(home, said.saved), 'utf8')).kind, 'mine:long');
});

test('soulsimulation/soulsimulation#10091: a table made has spots on its top, as the world asks of a creator\'s own kind', () => {
  const table = (y, w = 1200, d = 800, more = {}) => ({ kind: 'mine:t', points: { front: { role: 'stand', at_mm: [0, 0, 700] } }, geometry: { bounds_mm: [w, y, d] }, looks: { shape: { shapes: [{ kind: 'box', at: [0, y - 20, 0], size: [w, 40, d] }] } }, ...more });
  const spots = spotsOn(table(740)), at = Object.values(spots).map((s) => s.at_mm);
  assert.deepEqual(spots.top_1, { admits: 'thing', most: 1, at_mm: [0, 740, 0], fits_mm: [340, 600, 340], stand: 'front' }, 'the middle first');
  assert.equal(at.length, 3);
  assert.ok(at.every(([x, y, z]) => Math.abs(x) <= 500 && y === 740 && Math.abs(z) <= 300));
  assert.equal(Object.keys(spotsOn(table(740, 6000, 6000))).length, 9);
  for (const none of [table(60), table(2600), table(740, 1200, 800, { slots: { seat: { admits: 'body' } } }), table(740, 1200, 800, { building: {} })]) assert.deepEqual(spotsOn(none), {});
  const t0 = Date.now(); spotsOn(table(740, 4_000_000, 4_000_000)); assert.ok(Date.now() - t0 < 1000, 'a lake is no longer a wait');
});

test('soulsimulation/soulsimulation#10091: what its forms make is named in full, as the world asks', () => {
  const bed = { kind: 'mine:bed', forms: { pick: { effects: [{ do: 'create', kind: 'eden:tomato' }, { do: 'set', field: 'stage' }] }, look: {} } };
  const named = withFullNames(bed, ['eden:tomato@1220ab', 'eden:bed@1220cd']);
  assert.deepEqual(named.forms.pick.effects, [{ do: 'create', kind: 'eden:tomato@1220ab' }, { do: 'set', field: 'stage' }]);
  assert.deepEqual(withFullNames(bed, []).forms, bed.forms, 'one the world has not is left for the world to refuse');
});

test('soulsimulation/soulsimulation#10091: what a creator\'s record may not say is left out, and said', () => {
  const shelf = { kind: 'mine:shelf', stock: { books: { kind: 'eden:book', count: 'books', take: 'take' } }, areas: {}, forms: { take: {}, dust: {} } };
  const own = asOwn(shelf);
  assert.deepEqual(own.record, { kind: 'mine:shelf', forms: { dust: {} } });
  assert.equal(own.left_out.length, 2);
  assert.deepEqual(asOwn({ kind: 'mine:a' }).left_out, []);
});

test('soulsimulation/soulsimulation#10091: a copy of a place, which no ground would take, is refused before it is defined', () => {
  assert.throws(() => makeRecord(makeOf(['--name', 'mine:footbridge', '--like', 'bridge', '--width', '6']), { ...bench, kind: 'eden:bridge', owner: 'place' }), (e) => e.code === 'make.place' && /place it as it is/.test(e.message));
});

test('soulsimulation/soulsimulation#10091: a place its forms walk to that only the library may call an area is a standing place', () => {
  const tree = { ...bench, kind: 'eden:tree', slots: undefined, areas: { shade: { at_mm: [0, 0, 1500], radius_mm: 3000 }, top: { at_mm: [0, 800, 0], radius_mm: 100 } }, forms: { go_to_shade: { who: 'anyone', steps: [{ step: 'walk_to', point: 'shade' }] } } };
  const { record, left_out } = makeRecord(makeOf(['--name', 'mine:oak', '--like', 'tree', '--depth', '1.1']), tree);
  assert.deepEqual([record.points.shade, record.points.top, record.areas], [{ role: 'stand', at_mm: [0, 0, 1775] }, undefined, undefined], 'as far from its edge as before');
  assert.deepEqual(left_out, ['a Soul cannot sit or lie anywhere on it']);
});

test('soulsimulation/soulsimulation#10091: `check make` says its size and parts and makes nothing; the same thing made again is placed', async () => {
  const home = mkdtempSync(join(tmpdir(), 'souls-make-')), asked = [];
  const ask = async (q) => { asked.push(q.op); return q.op === 'edit' ? { ok: false, code: 'kind.collision', detail: 'is defined already' } : { ok: true, kinds: {} }; };
  const run = (...words) => runMake(makeOf(['--name', 'mine:seat', '--like', 'bench', '--width', '2', ...words]), { home, ask, library: async () => library, place: async () => ({ ok: true, names: { 1: 'aa-9' } }) });
  const dry = await run('--place', '--at', '1,2', '--dry-run');
  assert.deepEqual([dry.ok, dry.sent, dry.size_m.width, asked.includes('edit'), existsSync(join(home, 'kinds-own'))], [true, false, 2, false, false]);
  assert.deepEqual((await run('--place', '--at', '1,2')).placed, { ok: true, names: { 1: 'aa-9' } });
  assert.equal((await run()).code, 'kind.collision', 'with no place asked, it says so');
});

// ---- soulsimulation/soulsimulation#11169: a boat or a cart of one's own, in one's own size
const driven = (name) => JSON.parse(readFileSync(new URL(`../../kit/share/content/kinds/vehicles/${name}.json`, import.meta.url), 'utf8'));
const like = (e, ...words) => makeRecord(makeOf(['--name', 'mine:own', '--like', e.kind, ...words]), e).record;
const off = (r, point, slot) => r.points[point].at_mm.map((v, k) => v - r.slots[slot].at_mm[k]);

test('soulsimulation/soulsimulation#11169: a longer boat keeps its uses and its rower: the hull grows, the oars stay in the hands', () => {
  const boat = driven('rowing_boat'), r = like(boat, '--depth', '4');
  assert.equal(r.geometry.bounds_mm[2], 4000);
  assert.deepEqual(r.vehicle, boat.vehicle);
  assert.deepEqual(r.forms, boat.forms);
  for (const p of ['oar_left', 'oar_right', 'oar_grips']) assert.deepEqual(off(r, p, 'oars'), off(boat, p, 'oars'), p);
  const grown = (e) => shapesOf(e).map((s) => [s.role ?? s.tint, s.h, boxOf(s)]), [hull, rim] = grown(r), oar = (e) => shapesOf(e).find((s) => s.role === 'lever');
  assert.deepEqual([hull[2].hi[2], Math.abs(rim[2].hi[2] - 2060) < 2], [2000, true], 'the rim that lies on the hull grows with it');
  assert.equal(oar(r).h, oar(boat).h, 'no longer oar');
  assert.equal(oar(r).at[2] - oar(boat).at[2], r.slots.oars.at_mm[2] - boat.slots.oars.at_mm[2]);
  assert.deepEqual([r.points.grip_bow.at_mm[2], r.points.landing.at_mm[2]], [1850, 2800], 'where it is carried is the boat\'s, and one still steps in from beside it');
});

test('soulsimulation/soulsimulation#11169: a small cart for two: round wheels on the ground, a tighter bend, two seats and no empty ones drawn', () => {
  const car = driven('open_car'), r = like(car, '--width', '1.4', '--depth', '2.4', '--seats', '2');
  assert.deepEqual(r.geometry.bounds_mm, [1400, 1400, 2400]);
  assert.equal(r.vehicle.turn_mm, Math.round((car.vehicle.turn_mm * 2400) / car.geometry.bounds_mm[2]));
  assert.deepEqual(Object.keys(r.slots), ['driver', 'front'], 'the driver\'s and the one beside it');
  assert.deepEqual(Object.keys(r.points).sort(), ['floor_driver', 'floor_front', 'left_front', 'right_front', 'wheel']);
  assert.deepEqual(off(r, 'wheel', 'driver'), off(car, 'wheel', 'driver'), 'the steering wheel is as near as it was');
  const wheels = shapesOf(r).filter((s) => s.role === 'wheel' && s.kind === 'cyl'), backs = (e) => shapesOf(e).filter((s) => s.tint === 'seat').length;
  assert.equal(wheels.length, 4);
  for (const w of wheels) assert.deepEqual([w.scale, w.r, w.at[1], w.pivot], [undefined, 310, 310, w.at]);
  assert.equal(backs(r), backs(car) / 2);
});

test('soulsimulation/soulsimulation#11169: in another size nothing of it comes apart: the hull rises with the deck, a rod joins the handlebar and the steering column', () => {
  const apart = (e, one, rest) => Math.min(...shapesOf(e).filter(rest).map((s) => gapOf(shapesOf(e).find(one), s).mm));
  const hull = (s) => s.kind === 'lathe', bar = (s) => s.tint === 'dark' && s.roll === 90000 && !s.role, column = (s) => s.tint === 'dark' && s.pitch === 116000;
  const size = (e, k, by) => String((e.geometry.bounds_mm[k] * by) / 1000), all = (e, by) => ['--width', size(e, 0, by), '--height', size(e, 1, by), '--depth', size(e, 2, by)];
  const [sailboat, bicycle, car] = ['sailboat', 'bicycle', 'open_car'].map(driven);
  for (const by of [1, 1.2, 1.5]) assert.ok(apart(like(sailboat, '--height', size(sailboat, 1, by)), hull, (s) => s.tint === 'deck') <= 5, `the deck lies on the hull, ${by} times as high`);
  for (const by of [1, 0.8, 1.2, 1.5]) assert.ok(apart(like(bicycle, '--depth', size(bicycle, 2, by)), bar, (s) => s.tint === 'frame') <= 5, `the handlebar is on the frame, ${by} times as long`);
  for (const by of [1, 1.5]) assert.ok(apart(like(car, ...all(car, by)), column, (s) => s.tint === 'paint' || s.tint === 'glass') <= 5, `the column is on the car, ${by} times as large`);
  for (const by of [0.8, 1, 1.2, 1.5]) {
    const r = like(bicycle, '--depth', size(bicycle, 2, by)), basket = boxOf(shapesOf(r).find((s) => s.tint === 'basket')), spot = r.slots.basket.at_mm;
    assert.ok([0, 2].every((k) => spot[k] >= basket.lo[k] && spot[k] <= basket.hi[k]), `what is put in the basket lies in it, ${by} times as long`);
  }
  assert.equal(shapesOf(like(bicycle, '--colour', 'frame=#aa3322')).length, shapesOf(bicycle).length, 'no rod where nothing came apart');
});

test('soulsimulation/soulsimulation#11169: a world that takes nothing driven of a creator\'s own gets it without, and the answer says so', async () => {
  const boat = driven('rowing_boat'), home = mkdtempSync(join(tmpdir(), 'make-still-')), sent = [];
  const ask = async (m) => {
    if (m.op !== 'edit') return { ok: true, kinds: { [boat.kind]: {} } };
    sent.push(JSON.parse(m.ops[0].entry));
    return sent.at(-1).vehicle ? { ok: false, code: 'kind.refused', detail: 'nothing a creator makes can be driven or steered yet' } : { ok: true };
  };
  const got = await runMake(makeOf(['--name', 'mine:own', '--like', boat.kind, '--depth', '4']), { home, ask, library: async () => [boat], place: null, instead: null });
  assert.equal(got.ok, true, JSON.stringify(got));
  assert.deepEqual([sent.length, 'vehicle' in sent[1]], [2, false]);
  assert.match(got.still, /older release.*stays where it is put/);
});

test('soulsimulation/soulsimulation#11169: a driven thing too small for its seats, or asked for more of them, is refused with what to ask', () => {
  const said = (name, ...words) => { try { return like(driven(name), ...words) && 'made'; } catch (e) { return `${e.code} ${e.message}`; } };
  assert.match(said('open_car', '--width', '0.9', '--depth', '2'), /^make\.seats-too-close in this size two .*: larger, or fewer seats, e\.g\. --seats 3$/);
  assert.match(said('bicycle', '--seats', '2'), /^make\.seats-fixed eden:bicycle has 1 seat, .*can't have more: --like one with 2 or more/);
  assert.equal(said('rowing_boat', '--seats', '1'), 'made');
  // Whatever of the library is driven, over land or water, comes in another size, and says as much of its driving.
  for (const name of ['bicycle', 'canoe', 'motorboat', 'narrowboat', 'open_car', 'rowing_boat', 'sailboat']) {
    const e = driven(name), r = like(e, '--depth', String((e.geometry.bounds_mm[2] * 1.2) / 1000));
    assert.deepEqual(Object.keys(r.vehicle), Object.keys(e.vehicle), name);
    assert.deepEqual(Object.keys(r.slots), Object.keys(e.slots), name);
  }
});
