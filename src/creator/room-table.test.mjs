// soulsimulation/soulsimulation#11650: a house of one's own is furnished as its rooms are named. Twelve houses of a kit put down as rows,
// furnished with the library's own records, no world; storeys.world.test.mjs has a Soul use the pieces.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { furnishOps } from './furnish.mjs';
import { RECIPES } from './recipes.mjs';
import { kitEntry } from './kit.mjs';
import { ROOM_NAMES, rowOf } from './room-table.mjs';
import { quatOfYaw } from './named.mjs';
import { building as built } from './storeys.mjs';
import { HOUSES, library, pinnedOf, putDown } from '../../test/houses.mjs';
import { visited } from '../../test/walker.mjs';

const all = library(), kinds = pinnedOf(all), top = `${'0'.repeat(32)}-2`;
/** The house of `building` furnished: `{ section, out, rooms }`, `rooms` the pieces that stand on each room's floor, by its id. */
/** Whether the world takes this turn: a unit one, its first part that is not zero above zero (`pose.rs`, `OrientationSign`). */
const taken = (q) => q.find((c) => c !== 0) > 0 && Math.abs(Number(q.reduce((n, c) => n + BigInt(c) ** 2n, 0n) - 2n ** 60n)) < 2 ** 32;
function furnished(building, asked = {}) {
  const section = kitEntry({ name: 'house', building }, { ns: 'mine' }).entry.building, out = furnishOps(putDown(section, 'mine:house'), top, { kinds, entries: all, ...asked });
  assert.equal(out.ok, undefined, JSON.stringify(out));
  for (const o of out.ops.filter((o) => o.orientation)) assert.ok(taken(o.orientation), `${o.name} turned ${o.orientation}`);
  const rooms = Object.fromEntries(section.rooms.map((r, i) => [r.id, { room: r, pieces: [] }]));
  for (const o of out.ops.filter((o) => o.at)) rooms[section.rooms[Number(o.in.split('-')[1]) - 10].id].pieces.push({ kind: o.kind.split(/[:@]/)[1], at: [o.at[0], o.at[2]], yaw: 2 * Math.atan2(o.orientation[2], o.orientation[0]) });
  return { section, out, rooms };
}
const turn = ([x, z], a) => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];
const cornersOf = (p, less = 0) => { const [w, , d] = all[`eden:${p.kind}`].geometry.bounds_mm; return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => { const c = turn([i * (w / 2 - less), j * (d / 2 - less)], p.yaw); return [p.at[0] + c[0], p.at[1] + c[1]]; }); };
const inside = (ring, [x, z]) => ring.reduce((on, [ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length]; return (az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax ? !on : on; }, false);
const has = (r, ...want) => { for (const k of want) assert.ok(r.pieces.some((p) => p.kind === k), `${r.room.id}: ${k} among ${r.pieces.map((p) => p.kind)}`); };

test('each room of twelve houses gets what its name asks, whole in the room and never two in one place', () => {
  for (const [name, building] of Object.entries(HOUSES)) {
    const { rooms, out } = furnished(building);
    assert.deepEqual(out.notes, [], name);
    for (const r of Object.values(rooms)) {
      assert.ok(r.pieces.length, `${name}: nothing in ${r.room.id}`);
      if (/^(bath|toilet)/.test(r.room.id)) has(r, 'washbasin', 'toilet');
      if (/^kitchen/.test(r.room.id)) has(r, 'stove', 'sink', 'counter');
      if (/^(studio|office)/.test(r.room.id)) has(r, 'desk', 'office_chair');
      if (/^living/.test(r.room.id)) has(r, 'sofa', 'armchair', 'round_table', 'floor_lamp');
      if (/^(bedroom|guest)/.test(r.room.id)) assert.ok(r.pieces.some((p) => /^(bed|bunk)$/.test(p.kind)), `${name}: no bed in ${r.room.id}`);
      if (/^exam/.test(r.room.id)) has(r, 'bunk', 'desk', 'office_chair', 'washbasin');
      if (/^library/.test(r.room.id)) has(r, 'bookcase', 'armchair'); // a table only with a chair at it
      if (/^store/.test(r.room.id)) has(r, 'provision_rack', 'basket');
      for (const p of r.pieces) for (const c of cornersOf(p)) assert.ok(inside(r.room.polygon, c), `${name}: ${p.kind} out of ${r.room.id}`);
      const solid = r.pieces.filter((p) => all[`eden:${p.kind}`].geometry.bounds_mm[1] >= 60);
      solid.forEach((p, i) => solid.slice(i + 1).forEach((q) => {
        for (const [a, b] of [[p, q], [q, p]]) assert.ok(![...cornersOf(a, 15), a.at].some((c) => inside(cornersOf(b, 15), c)), `${name}: ${p.kind} in ${q.kind}, ${r.room.id}`);
      }));
    }
  }
});

test('no piece shuts a doorway as the world counts it: a body gets straight in, 490 mm past the wall, clear of every piece', () => {
  // the engine's numbers (`sim::ground`): a body's radius 280 (HUMAN_RADIUS), 60 kept clear (MARGIN), and 150 more of passage (PASSAGE_REACH)
  const clear = 280 + 60, deep = clear + 150;
  const library_ = Object.entries(all).filter(([, e]) => e.building?.rooms?.length).map(([kind, e]) => [kind, e.building, furnishOps(putDown(e.building, kind), top, { kinds, entries: all })]);
  const own = Object.entries(HOUSES).map(([name, b]) => { const { section, out } = furnished(b); return [name, section, out]; });
  const off = (p, k) => (inside(k, p) ? 0 : Math.min(...k.map(([a, b], j) => { const [c, d] = k[(j + 1) % 4], t = Math.max(0, Math.min(1, ((p[0] - a) * (c - a) + (p[1] - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2))); return Math.hypot(p[0] - a - t * (c - a), p[1] - b - t * (d - b)); })));
  const shut = [];
  let doors = 0;
  for (const [name, section, out] of [...library_, ...own]) section.rooms.forEach((r, i) => {
    const pieces = out.ops.filter((o) => o.at && Number(o.in.split('-')[1]) === 10 + i).map((o) => ({ kind: o.kind.split(/[:@]/)[1], at: [o.at[0], o.at[2]], yaw: 2 * Math.atan2(o.orientation[2], o.orientation[0]) })).filter((p) => all[`eden:${p.kind}`].geometry.bounds_mm[1] > 60).map((p) => cornersOf(p));
    const at = ([x, z]) => turn([x - r.pose[0], z - r.pose[2]], (-(r.pose[3] ?? 0) / 1000) * (Math.PI / 180));
    for (const o of section.openings.filter((q) => q.kind === 'door' && q.level === r.floor && (q.from === r.id || q.to === r.id))) {
      const yaw = (o.yaw / 1000) * (Math.PI / 180), n = [Math.sin(yaw), Math.cos(yaw)], into = [1, -1].map((k) => { for (let t = 0; t <= 300; t += 5) if (inside(r.polygon, at([o.at[0] + n[0] * k * t, o.at[1] + n[1] * k * t]))) return [k, t]; return null; }).filter(Boolean).sort((p, q) => p[1] - q[1])[0];
      if (!into) continue;
      doors += 1;
      const [k, face] = into, side = Math.max(0, o.width / 2 - clear);
      let open = false;
      for (let s = -side; s <= side && !open; s += 20) { open = true; for (let t = 0; t <= deep && open; t += 10) { const d = (face + t) * k, p = at([o.at[0] + n[0] * d + n[1] * s, o.at[1] + n[1] * d - n[0] * s]); open = pieces.every((q) => off(p, q) >= clear); } }
      if (!open) shut.push(`${name}: ${o.id} in ${r.id}`);
    }
  });
  assert.deepEqual(shut, []);
  assert.ok(doors > 100, `${doors} doorways looked at`);
});

test('a walk to a furnished room ends in it: floor is left farther from every doorway than nobody stops within', () => {
  // the engine's number (`sim::spots`): no place within 700 of a doorway's end (CLEAR), which lies 340 to 490 past the wall; a body
  // keeps 340 clear of a piece, whose corners the world grows square, and 20 more here, as a strip that wide is no place
  const clear = 360, toSide = ([x, z], [a, b], [c, d]) => { const t = Math.max(0, Math.min(1, ((x - a) * (c - a) + (z - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2 || 1))); return Math.hypot(x - a - t * (c - a), z - b - t * (d - b)); };
  const past = (p, { at, yaw, half }) => { const [x, z] = turn([p[0] - at[0], p[1] - at[1]], -yaw); return Math.max(Math.abs(x) - half[0], Math.abs(z) - half[1]); };
  const library_ = Object.entries(all).filter(([, e]) => e.building?.rooms?.length).map(([kind, e]) => [kind, e.building, furnishOps(putDown(e.building, kind), top, { kinds, entries: all })]);
  const own = Object.entries(HOUSES).map(([name, b]) => { const { section, out } = furnished(b); return [name, section, out]; });
  const none = [];
  let rooms = 0;
  for (const [name, section, out] of [...library_, ...own]) section.rooms.forEach((r, i) => {
    const pieces = out.ops.filter((o) => o.at && Number(o.in.split('-')[1]) === 10 + i).map((o) => ({ kind: o.kind.split(/[:@]/)[1], at: [o.at[0], o.at[2]], yaw: 2 * Math.atan2(o.orientation[2], o.orientation[0]) })).filter((p) => all[`eden:${p.kind}`].geometry.bounds_mm[1] > 60).map((p) => ({ ...p, half: [0, 2].map((k) => all[`eden:${p.kind}`].geometry.bounds_mm[k] / 2) }));
    const at = ([x, z]) => turn([x - r.pose[0], z - r.pose[2]], (-(r.pose[3] ?? 0) / 1000) * (Math.PI / 180));
    const ends = section.openings.filter((q) => q.kind === 'door' && q.level === r.floor && (q.from === r.id || q.to === r.id)).flatMap((o) => { const yaw = (o.yaw / 1000) * (Math.PI / 180); return [400, 550, -400, -550].map((d) => at([o.at[0] + Math.sin(yaw) * d, o.at[1] + Math.cos(yaw) * d])).filter((p) => inside(r.polygon, p)); });
    const xs = r.polygon.map((p) => p[0]), zs = r.polygon.map((p) => p[1]), stops = [];
    for (let x = Math.min(...xs); x < Math.max(...xs); x += 40) for (let z = Math.min(...zs); z < Math.max(...zs); z += 40) if (inside(r.polygon, [x, z]) && r.polygon.every((q, j) => toSide([x, z], q, r.polygon[(j + 1) % r.polygon.length]) >= clear) && ends.every((e) => Math.hypot(x - e[0], z - e[1]) >= 700)) stops.push([x, z]);
    if (!stops.length) return; // the empty room has none either
    rooms += 1;
    if (!stops.some((p) => pieces.every((q) => past(p, q) >= clear))) none.push(`${name}: ${r.id}`);
  });
  assert.deepEqual(none, []);
  assert.ok(rooms > 60, `${rooms} rooms looked at`);
});

test('every bed is got into: at one of its sides there is floor within reach that a body walks to from a door, in every house', () => {
  // the engine's number: a body lies down from up to 300 mm off the bed's own spot (`SIT_REACH`, less a walk's `AT_GOAL`)
  const reach = 300, clear = 340, cell = 40, toSide = ([x, z], [a, b], [c, d]) => { const t = Math.max(0, Math.min(1, ((x - a) * (c - a) + (z - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2 || 1))); return Math.hypot(x - a - t * (c - a), z - b - t * (d - b)); };
  const library_ = Object.entries(all).filter(([, e]) => e.building?.rooms?.length).map(([kind, e]) => [kind, e.building, furnishOps(putDown(e.building, kind), top, { kinds, entries: all })]);
  const own = Object.entries(HOUSES).map(([name, b]) => { const { section, out } = furnished(b); return [name, section, out]; });
  const shut = [];
  let beds = 0;
  for (const [name, section, out] of [...library_, ...own]) section.rooms.forEach((r, i) => {
    const pieces = out.ops.filter((o) => o.at && Number(o.in.split('-')[1]) === 10 + i).map((o) => ({ entry: all[o.kind.replace(/@.*/, '')], kind: o.kind.split(/[:@]/)[1], at: [o.at[0], o.at[2]], yaw: 2 * Math.atan2(o.orientation[2], o.orientation[0]) })).filter((p) => p.entry.geometry.bounds_mm[1] > 60);
    const lain = pieces.filter((p) => Object.values(p.entry.slots ?? {}).some((q) => q.posture === 'lie'));
    if (!lain.length) return;
    const poly = r.polygon, x0 = Math.min(...poly.map((p) => p[0])), z0 = Math.min(...poly.map((p) => p[1])), nx = Math.ceil((Math.max(...poly.map((p) => p[0])) - x0) / cell), nz = Math.ceil((Math.max(...poly.map((p) => p[1])) - z0) / cell);
    const centre = (k) => [x0 + ((k % nx) + 0.5) * cell, z0 + (Math.floor(k / nx) + 0.5) * cell];
    const off = (p, q) => { const [x, z] = turn([p[0] - q.at[0], p[1] - q.at[1]], -q.yaw), [w, , d] = q.entry.geometry.bounds_mm; return Math.hypot(Math.max(Math.abs(x) - w / 2, 0), Math.max(Math.abs(z) - d / 2, 0)); };
    const free = Array.from({ length: nx * nz }, (_, k) => { const p = centre(k); return inside(poly, p) && poly.every((q, j) => toSide(p, q, poly[(j + 1) % poly.length]) >= clear) && pieces.every((q) => off(p, q) >= clear); });
    const doors = section.openings.filter((q) => q.kind === 'door' && q.level === r.floor && (q.from === r.id || q.to === r.id)).map((o) => turn([o.at[0] - r.pose[0], o.at[1] - r.pose[2]], (-(r.pose[3] ?? 0) / 1000) * (Math.PI / 180)));
    const walked = new Set(free.flatMap((on, k) => (on && doors.some((d) => Math.hypot(centre(k)[0] - d[0], centre(k)[1] - d[1]) < 560) ? [k] : []))), todo = [...walked];
    while (todo.length) { const k = todo.pop(), x = k % nx; for (const n of [x ? k - 1 : -1, x < nx - 1 ? k + 1 : -1, k - nx, k + nx]) if (free[n] && !walked.has(n)) { walked.add(n); todo.push(n); } }
    for (const b of lain) {
      beds += 1;
      const sides = Object.values(b.entry.slots).filter((q) => q.posture === 'lie').map((q) => b.entry.points[q.stand].at_mm).map((q) => { const [x, z] = turn([q[0], q[2]], b.yaw); return [b.at[0] + x, b.at[1] + z]; });
      if (!sides.some((p) => [...walked].some((k) => Math.hypot(centre(k)[0] - p[0], centre(k)[1] - p[1]) <= reach))) shut.push(`${name}: ${r.id}, ${b.kind}`);
    }
  });
  assert.deepEqual(shut, []);
  assert.ok(beds > 15, `${beds} beds looked at`);
});

test('a lamp stands where a body gets beside it: clear of the pieces and of the open well of the stairs', () => {
  const toLine = ([x, z], [a, b], [c, d]) => { const t = Math.max(0, Math.min(1, ((x - a) * (c - a) + (z - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2 || 1))); return Math.hypot(x - a - t * (c - a), z - b - t * (d - b)); };
  for (const [name, building] of Object.entries(HOUSES)) {
    const { section, rooms } = furnished(building);
    for (const r of Object.values(rooms)) for (const lamp of r.pieces.filter((p) => p.kind === 'floor_lamp')) {
      const wells = (section.stairs ?? []).filter((s) => s.to === r.room.floor).map((s) => [s.path, s.width / 2 + 100]), others = r.pieces.filter((p) => p !== lamp && all[`eden:${p.kind}`].geometry.bounds_mm[1] >= 60);
      const free = [[0, 560], [560, 0], [-560, 0], [0, -560]].map((v) => { const c = turn(v, lamp.yaw); return [lamp.at[0] + c[0], lamp.at[1] + c[1]]; }).filter((c) => inside(r.room.polygon, c)
        && wells.every(([path, half]) => path.slice(1).every((q, i) => toLine([c[0] + r.room.pose[0], c[1] + r.room.pose[2]], path[i], q) >= half + 340)) && others.every((o) => { const k = cornersOf(o); return !inside(k, c) && k.every((q, i) => toLine(c, q, k[(i + 1) % 4]) >= 339); }));
      assert.ok(free.length, `${name}: nobody gets to the lamp in ${r.room.id}, at ${lamp.at}`);
    }
  }
});

test('the kitchen\'s pieces stand in one line along one wall, a pot on the stove, chairs that face the table', () => {
  const { rooms: { kitchen }, out } = furnished(HOUSES.corner), line = kitchen.pieces.filter((p) => ['fridge', 'counter', 'sink', 'stove'].includes(p.kind));
  assert.equal(line.length, 5);
  assert.equal(new Set(line.map((p) => p.yaw.toFixed(2))).size, 1);
  const along = line.map((p) => turn(p.at, -line[0].yaw)[0]).toSorted((a, b) => a - b);
  assert.ok(along.at(-1) - along[0] < 4_500, String(along));
  assert.ok(out.placed.some((p) => p.on === 'stove'));
  const table = kitchen.pieces.find((p) => p.kind === 'table');
  for (const c of kitchen.pieces.filter((p) => p.kind === 'chair')) { const f = turn([0, 1], c.yaw), d = [table.at[0] - c.at[0], table.at[1] - c.at[1]]; assert.ok((f[0] * d[0] + f[1] * d[1]) / Math.hypot(...d) > 0.95, 'faces the table'); }
});

test('a bath with no room for a tub has its basin and toilet, and the tub is named', () => {
  const { rooms, out } = furnished({ size: [2.4, 2.4], storeys: ['bathroom'] });
  assert.deepEqual(rooms.bath.pieces.map((p) => p.kind).toSorted(), ['toilet', 'washbasin']);
  assert.ok(out.dropped.some((d) => /bath-tub$/.test(d.name)), JSON.stringify(out.dropped));
  has(furnished({ size: [4, 3], storeys: ['bathroom'] }).rooms.bath, 'bathtub', 'washbasin', 'toilet');
});

test('the words people use for a room lead to its furniture; one nobody knows says so and gets a lamp', () => {
  const to = (name) => rowOf(name, RECIPES, {}).row;
  const said = { WC: 'toilet', 'shower room': 'bath', study: 'office', library: 'library', 'reading room': 'library', garage: 'workshop', larder: 'pantry', "Anna's bedroom": 'bedroom', 'anna-s-room': 'bedroom', 'kids-room': 'nursery', 'dining-room': 'dining', 'games room': 'playroom', loft: 'attic', lounge: 'living', 'master bath': 'bath', 'first floor': 'living', cafe: 'cafe', classroom: 'classroom', closet: 'dressing', restaurant: 'cafe', pub: 'bar', 'main room': 'living', upstairs: 'living', 'bunk room': 'bedroom', lab: 'workshop', wash: 'bath', washroom: 'bath', gym: 'gym', observatory: null, constructor: null };
  assert.deepEqual(Object.fromEntries(Object.keys(said).map((n) => [n, to(n)])), said);
  for (const n of ROOM_NAMES) assert.equal(to(n), n);
  const { out, rooms } = furnished({ size: [9, 7], storeys: [['hall', 'observatory', 'office']] });
  assert.deepEqual(rooms.observatory.pieces.map((p) => p.kind), ['floor_lamp']);
  assert.match(out.notes[0], /no furniture is known for "observatory", which got a lamp; rooms that are known: bath, /);
});

test('storeys of one room each are furnished by their names too, in a round tower and one with five sides', () => {
  const round = furnished({ round: 7, storeys: ['dining room', 'kitchen', 'office'] }).rooms;
  has(round['dining-room'], 'long_table', 'chair'); has(round.kitchen, 'stove', 'sink'); has(round.office, 'desk', 'office_chair');
  const five = furnished({ polygon: [[0, -4], [4, -1], [2.5, 3.5], [-2.5, 3.5], [-4, -1]], storeys: ['office', 'nursery'] }).rooms;
  has(five.office, 'desk', 'office_chair'); has(five.nursery, 'bunk', 'dresser');
});

test('a style asked for is that style; a world without the library\'s washbasin and stove is told so', () => {
  assert.match(furnished(HOUSES.two, { style: 'cottage' }).out.says, /cottage/);
  const few = Object.fromEntries(Object.entries(kinds).filter(([k]) => !/washbasin|stove/.test(k))), section = kitEntry({ name: 'house', building: HOUSES.two }, { ns: 'mine' }).entry.building;
  assert.match(furnishOps(putDown(section, 'mine:house'), top, { kinds: few, entries: all }).notes[0], /no .* furnish recipe/);
});

/** The rooms a body from outside no longer gets to once the house stands furnished. */
function shutOff(building) {
  const { section, rooms } = furnished(building), made = built(building), first = visited(made), boxes = Object.values(rooms).flatMap(({ room, pieces }) => pieces.filter((p) => all[`eden:${p.kind}`].geometry.bounds_mm[1] >= 60).map((p) => {
    const [w, h, d] = all[`eden:${p.kind}`].geometry.bounds_mm, y = made.section.floors.find((f) => f.level === room.floor).y;
    return [p.at[0] + room.pose[0] * 1_000, p.at[1] + room.pose[2] * 1_000, w / 2, d / 2, Math.round((p.yaw * 180_000) / Math.PI), y, y + h];
  }));
  assert.equal(section.rooms.length, made.section.rooms.length);
  const now = visited({ section: made.section, solids: [...made.solids, ...boxes] });
  return [...first].filter((id) => !now.has(id));
}
test('furniture shuts nobody off from a room, a door or the stairs', () => {
  const up = ['landing', 'bedroom', 'bedroom', 'bath'], plans = [[['hall', 'kitchen', 'living room', 'toilet'], up], [['living room', 'kitchen', 'dining room'], ['bedroom', 'bedroom', 'bath']], [['dining room', 'kitchen', 'bath'], ['bedroom', 'studio']]];
  for (const [name, b] of Object.entries(HOUSES)) assert.deepEqual(shutOff(b), [], name);
  for (const size of [[7, 9], [8, 10], [10, 10]]) for (const storeys of plans) {
    let ok = true; try { built({ size, storeys }); } catch (e) { assert.equal(e.code, 'kit.building'); ok = false; }
    if (ok) assert.deepEqual(shutOff({ size, storeys }), [], JSON.stringify({ size, storeys }));
  }
  assert.deepEqual(shutOff({ round: 5.8, storeys: ['kitchen', 'office', 'bedroom'] }), []);
});

test('a shop, a cafe and a classroom of any shape: whole in the room, nothing tall before a window, a chair at every school desk', () => {
  const shop = furnished({ polygon: [[-3.1, 2.65], [3.1, 2.65], [3.1, 0], [0, 0], [0, -2.65], [-3.1, -2.65]], storeys: ['shop'] }).rooms.shop;
  has(shop, 'shop_shelving');
  for (const p of shop.pieces) for (const c of cornersOf(p)) assert.ok(inside(shop.room.polygon, c), `${p.kind} out of the shop`);
  const { section, rooms } = furnished({ size: [12, 9], storeys: [['shop', 'store', 'cafe'], ['classroom', 'hall']] }), { classroom, cafe } = rooms, of = (r, k) => r.pieces.filter((p) => p.kind === k);
  assert.ok(of(classroom, 'school_desk').length >= 6 && of(classroom, 'school_desk').length === of(classroom, 'chair').length, classroom.pieces.map((p) => p.kind).join());
  has(cafe, 'shop_counter', 'round_table', 'chair');
  for (const w of section.openings.filter((o) => o.kind === 'window')) { const r = rooms[w.from]; for (const p of r.pieces) if (all[`eden:${p.kind}`].geometry.bounds_mm[1] > 1_300) assert.ok(Math.hypot(p.at[0] + r.room.pose[0] * 1_000 - w.at[0], p.at[1] + r.room.pose[2] * 1_000 - w.at[1]) > 500, `${p.kind} before ${w.id}`); }
});

test('where the first choice finds no place the room is still what its name says', () => {
  const { living } = furnished({ size: [9, 7], storeys: [['living room', 'kitchen', 'dining room'], ['bedroom', 'bedroom', 'bath']] }).rooms;
  assert.ok(living.pieces.some((p) => /^(sofa|bench_seat)$/.test(p.kind))); has(living, 'round_table', 'armchair', 'bookshelf');
});

test('soulsimulation/soulsimulation#11667: before each way in that is said wall by wall, a door or an open one, a body has room', () => {
  for (const openings of [{ east: [{ way: 1.6 }], north: [] }, { west: [{ way: 2.5, at: 'left' }], south: [{ window: 2.8, sill: 0.3 }] }, { south: [{ door: 1.2, at: 'right' }], north: [{ way: 1.2, at: 'kitchen' }] }]) {
    const { section, rooms } = furnished({ size: [10, 8], storeys: [['kitchen', 'hall', 'living room']], openings }), boxes = Object.values(rooms).flatMap((r) => r.pieces.filter((p) => all[`eden:${p.kind}`].geometry.bounds_mm[1] >= 60).map((p) => ({ kind: p.kind, ring: cornersOf(p) })));
    assert.ok(boxes.length > 12);
    for (const o of section.openings.filter((o) => o.to === 'outside')) for (let d = 100; d <= 700; d += 100) for (const e of [-340, 0, 340]) {
      const a = (o.yaw / 180_000) * Math.PI, room = section.rooms.find((r) => r.id === o.from).pose, p = turn([e, -d], a), at = [o.at[0] + p[0], o.at[1] + p[1]];
      for (const b of boxes.filter((b) => rooms[o.from].pieces.some((q) => q.kind === b.kind))) assert.ok(!inside(b.ring, [at[0] - room[0], at[1] - room[2]]), `${JSON.stringify(openings)}: ${b.kind} stands ${d} mm behind ${o.id}`);
    }
  }
});

test('a piece may face any way there is: each turn is written as the world takes it, and is the same turn', () => {
  for (let deg = -720; deg <= 720; deg++) {
    const q = quatOfYaw((deg * Math.PI) / 180), back = 2 * Math.atan2(q[2], q[0]), off = back - (deg * Math.PI) / 180;
    assert.ok(taken(q), `${deg}: ${q}`);
    assert.ok(Math.abs(Math.sin(off)) < 1e-6 && Math.cos(off) > 0, `${deg} comes back as ${back}`);
  }
});
