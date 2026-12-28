// soulsimulation/soulsimulation#11620: a storey said as a list of rooms is divided so that a body walks into every one of them.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { SHAPES_MOST, drawable, kitEntry } from './kit.mjs';
import { building } from './storeys.mjs';
import { HOUSES } from '../../test/houses.mjs';

const said = (f) => { try { f(); } catch (e) { return `${e.code} ${e.message}`; } return ''; };
const within = (ring, [x, z]) => { let odd = false; ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; if ((a[1] > z) !== (b[1] > z) && x < a[0] + ((z - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) odd = !odd; }); return odd; };
const apart = ([x, z, hx, hz, yaw], [px, pz]) => { const a = (yaw / 180_000) * Math.PI, dx = px - x, dz = pz - z, u = dx * Math.cos(a) - dz * Math.sin(a), v = dx * Math.sin(a) + dz * Math.cos(a); return Math.hypot(Math.max(0, Math.abs(u) - hx), Math.max(0, Math.abs(v) - hz)); };

/**
 * The rooms of which a body from outside gets to most of the free floor, asked of what the world gets and of nothing else: squares of 0.1 m, on a floor
 * piece or in a doorway, 0.34 m clear of every box between a step's height and a head's; up a flight along its path.
 */
function visited({ section: s, solids }) {
  const got = new Set(), start = s.openings.find((o) => o.to === 'outside'), turn = (o, d) => { const a = (o.yaw / 180_000) * Math.PI; return [o.at[0] - Math.sin(a) * d, o.at[1] - Math.cos(a) * d]; };
  let from = [turn(start, 600)];
  for (let k = 0; from.length; k++) {
    const y = s.floors.find((f) => f.level === k).y, pieces = s.floors.filter((f) => f.level === k), ways = s.openings.filter((o) => o.level === k && o.kind !== 'window' && o.to !== 'outside'), there = solids.filter((b) => b[5] < y + 1_800 && b[6] > y + 220);
    const stands = (p) => (pieces.some((f) => within(f.polygon, p)) || ways.some((o) => Math.abs(turn(o, 0)[0] - p[0]) <= (o.yaw % 180_000 ? 70 : o.width / 2) && Math.abs(turn(o, 0)[1] - p[1]) <= (o.yaw % 180_000 ? o.width / 2 : 70))) && there.every((b) => apart(b, p) >= 340);
    const seen = new Set(), next = from.map((p) => p.map((v) => Math.round(v / 100))), key = (p) => p.join();
    for (const p of next) for (const n of [p, ...[[1, 0], [-1, 0], [0, 1], [0, -1]].map((d) => [p[0] + d[0], p[1] + d[1]])]) { if (seen.has(key(n)) || !stands(n.map((v) => v * 100))) continue; seen.add(key(n)); next.push(n); }
    const near = (p) => [...seen].some((c) => { const [a, b] = c.split(',').map(Number); return Math.hypot(a * 100 - p[0], b * 100 - p[1]) < 260; });
    for (const r of s.rooms.filter((x) => x.floor === k)) { const ring = r.polygon.map((p) => [p[0] + r.pose[0], p[1] + r.pose[2]]), xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]); let own = 0, all = 0;
      for (let i = Math.ceil(Math.min(...xs) / 100); i <= Math.max(...xs) / 100; i++) for (let j = Math.ceil(Math.min(...zs) / 100); j <= Math.max(...zs) / 100; j++) { const p = [i * 100, j * 100]; if (!within(ring, p) || !stands(p)) continue; all++; if (seen.has(key([i, j]))) own++; }
      if (all && own >= 0.85 * all) got.add(r.id); }
    from = s.stairs.filter((f) => f.from === k && near(f.path[0]) && climbed(f, solids)).map((f) => f.path.at(-1));
  }
  return got;
}
/** Whether nothing but its own steps is in the way of a body on the flight `f`. */
function climbed(f, solids) {
  const parts = f.path.slice(1).map((p, i) => ({ a: f.path[i], b: p, long: Math.hypot(p[0] - f.path[i][0], p[1] - f.path[i][1]) })), all = parts.reduce((s, p) => s + p.long, 0), own = (s) => Math.abs(2 * s[3] - f.width) < 3 && s[6] > f.y0 && s[6] <= f.y1 && s[6] - s[5] <= 251;
  let done = 0;
  for (const { a, b, long } of parts) {
    for (let t = 0; t < 1; t += 0.1) { const y = f.y0 + ((done + long * t) / all) * (f.y1 - f.y0), p = a.map((v, k) => v + (b[k] - v) * t); if (solids.some((s) => !own(s) && s[5] < y + 1_800 && s[6] > y + 220 && apart(s, p) < 300)) return false; }
    done += long;
  }
  return true;
}
/** What is wrong with a house that was built, in words; nothing where all is right. */
function wrong(b) {
  const made = building(b), { section: s } = made, got = visited(made), out = s.rooms.filter((r) => !got.has(r.id)).map((r) => `nobody gets into ${r.id}`);
  const ids = [...s.rooms, ...s.openings, ...s.stairs].map((x) => x.id); if (new Set(ids).size !== ids.length) out.push('two parts of one name');
  for (const r of s.rooms) if (s.rooms.some((x) => x !== r && x.floor === r.floor) && !s.openings.some((o) => o.from === r.id && o.kind !== 'window') && !s.openings.some((o) => o.to === r.id)) out.push(`${r.id} has no door`);
  // a window lies between its own room and the outside
  const room = (id) => { const r = s.rooms.find((x) => x.id === id); return r.polygon.map((p) => [p[0] + r.pose[0], p[1] + r.pose[2]]); };
  for (const o of s.openings.filter((x) => x.kind === 'window' || x.to === 'outside')) { const a = (o.yaw / 180_000) * Math.PI, p = (d, e) => [o.at[0] + Math.sin(a) * d + Math.cos(a) * e, o.at[1] + Math.cos(a) * d - Math.sin(a) * e], e = o.width / 2; if (![-e, 0, e].every((x) => within(room(o.from), p(-400, x)) && !s.rooms.some((r) => r.floor === o.level && within(room(r.id), p(400, x))))) out.push(`${o.id} is not in the outer wall of ${o.from}`); }
  if (made.shapes.length > SHAPES_MOST || made.solids.length > 256 || s.floors.length > 32 || s.openings.length > 64 || s.doors.length > 24) out.push(`too much: ${made.shapes.length} shapes, ${made.solids.length} boxes, ${s.floors.length} floors, ${s.openings.length} openings`);
  for (const p of made.shapes) if (p.polygon && (p.polygon.length > 64 || p.polygon.length < 3)) out.push(`an outline of ${p.polygon.length} points`);
  if (/-?\d+\.\d+|null/.test(JSON.stringify([s, made.solids]))) out.push('a number that is not whole');
  return out;
}

test('twelve houses as people ask for them: a body gets into every room, and each has a door (one alone on its storey has the stairs)', () => {
  for (const [name, b] of Object.entries(HOUSES)) assert.deepEqual(wrong(b), [], name);
});

test('nobody is shut in on a landing, and no part of a room is cut off by the stairs', () => {
  for (const b of [
    { size: [6.7, 6.7], storeys: [['hall', 'hall', 'library'], 'living room'], wall: { thick: 0.15 } },
    { size: [10.4, 7.2], storeys: ['gym', { rooms: ['kitchen', 'library', 'office', 'shop', 'bath', 'gym'], high: 3.6 }, ['library', 'hall']] },
    { size: [7.6, 5.5], storeys: ['hall', 'bedroom', 'attic'], stairs: { wide: 1.4 }, wall: { thick: 0.3 } },
    ...[[7.6, 5.5, 1.2, 0.2], [4, 6.2, 1.4, 0.15], [3.7, 8.7, 1.4, 0.2], [5.4, 4.7, 1.2, 0.2]].map(([w, d, wide, thick]) => ({ size: [w, d], storeys: ['hall', 'bedroom', 'attic'], stairs: { wide }, wall: { thick } })),
    // the second flight went through the rail round the well below it
    { round: 3.6, storeys: [{ name: 'hall', high: 4.2 }, { name: 'b', high: 3 }, { name: 'c', high: 2.9 }], stairs: { wide: 1.3 }, wall: { thick: 0.3 } },
  ]) { let bad = []; const no = said(() => { bad = wrong(b); }); assert.ok(!no || /^kit\.building no room (for|to walk to) .*: (size \[|make)/.test(no), no); assert.deepEqual(bad, [], JSON.stringify(b)); }
  assert.equal(building({ size: [8, 6], storeys: [['constructor', 'hall']] }).section.rooms[0].id, 'constructor');
});

test('any list of rooms is built so, or refused with a size that would do', () => {
  let seed = 11_620; const some = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647, any = (l) => l[Math.floor(some() * l.length)], m = (a, b) => Math.round((a + some() * (b - a)) * 10) / 10;
  const words = ['hall', 'kitchen', 'living room', 'bedroom', 'bedroom', 'bath', 'store', 'studio', 'library', 'dining room', 'office', 'Küche', '寝室'];
  let made = 0, refused = 0;
  for (let i = 0; i < 20; i++) {
    const b = { size: [m(5, 15), m(5, 13)], storeys: Array.from({ length: any([1, 1, 2, 2, 3]) }, () => Array.from({ length: 1 + Math.floor(some() * 6) }, () => any(words))) };
    let bad; try { bad = wrong(b); made++; } catch (e) { assert.equal(e.code, 'kit.building', `${JSON.stringify(b)}: ${e.stack}`); refused++; continue; }
    assert.deepEqual(bad, [], JSON.stringify(b));
  }
  assert.ok(made > 13, `${made} built, ${refused} refused`);
});

test('the world gets its rooms by name, a window in each with an outer wall, and one that fits none of its rooms is refused with what to do', () => {
  const { entry, building: told } = kitEntry({ name: 'family house', building: HOUSES.family }, { ns: 'mine' }), s = drawable(entry).building;
  assert.deepEqual(s.rooms.map((r) => [r.id, entry.text[r.name], r.floor]), [['kitchen', 'kitchen', 0], ['hall', 'hall', 0], ['bedroom', 'bedroom', 0], ['bedroom-2', 'bedroom 2', 0], ['studio', 'studio', 1], ['bath', 'bath', 1]]);
  for (const r of s.rooms) assert.ok(s.openings.some((o) => o.kind === 'window' && o.from === r.id), `${r.id} has a window`);
  assert.equal(s.openings.find((o) => o.to === 'outside').from, 'hall');
  assert.match(told, /^kitchen \d\.\d x \d\.\d m, hall .* \/ studio .*: 2 storeys, 1 way in, 1 flight/);
  const no = said(() => building({ size: [5, 4], storeys: [['hall', 'bedroom', 'bedroom', 'kitchen', 'bath']] })), size = JSON.parse(no.match(/: size (\[[^\]]*\]) would do/)[1]);
  assert.match(no, /^kit\.building no room for the \w+ on storey 1 \(hall, bedroom, /); assert.deepEqual(wrong({ size, storeys: [['hall', 'bedroom', 'bedroom', 'kitchen', 'bath']] }), []);
  assert.match(said(() => building({ round: 9, storeys: [['hall', 'bath']] })), /take straight walls with right corners/);
  assert.match(said(() => building({ size: [9, 9], storeys: [['hall', '']] })), /storeys\[0\] has a name for each room/);
  assert.deepEqual(building(HOUSES.inn), building(HOUSES.inn), 'said twice, built twice alike');
});

test('a roof said as a terrace is a floor one gets up to, with a wall as high as a rail round it and no window', () => {
  for (const b of [{ size: [7, 6], storeys: ['living room'] }, { round: 6, storeys: ['hall', 'library'] }, HOUSES.family, HOUSES.corner, { polygon: [[0, -4], [4, -1], [2.5, 3.5], [-2.5, 3.5], [-4, -1]], storeys: ['office'] },
    // the last step of a flight, beside a wall, a rail or the next flight
    { size: [9.7, 7.7], storeys: [['office', 'dining room', 'library', 'office', 'store', 'bedroom']], stairs: { wide: 1 }, wall: { thick: 0.4 } }, { size: [8.6, 6.8], storeys: [{ name: 's0', high: 3.9 }, { name: 's1', high: 3.9 }], stairs: { wide: 1.4 } },
    { round: 3.6, storeys: [{ name: 's0', high: 4.2 }, { name: 's1', high: 3 }, { name: 's2', high: 2.9 }], stairs: { wide: 1.3 }, wall: { thick: 0.3 } }]) {
    const it = { ...b, roof: 'terrace' }, made = building(it), { section: s, solids } = made, k = b.storeys.length, y = s.floors.find((f) => f.level === k).y, [room] = s.rooms.filter((r) => r.floor === k);
    assert.deepEqual(wrong(it), [], JSON.stringify(b));
    assert.deepEqual([room.id, s.stairs.at(-1).to, s.openings.filter((o) => o.level === k).length], ['terrace', k, 0]);
    assert.equal(Math.max(...solids.map((x) => x[6])), y + 1_000, 'nothing stands higher than its rail');
    assert.ok(made.bounds[1] >= y + room.height && !made.shapes.some((x) => x.tint === 'roof'));
    assert.match(made.said, new RegExp(`: ${k} storeys? and a roof terrace, `));
    // the rail is whole: from every point just inside the outline the wall is right there
    const ring = room.polygon.map((p) => [p[0] + room.pose[0], p[1] + room.pose[2]]);
    ring.forEach((a, i) => { const c = ring[(i + 1) % ring.length]; for (let t = 0.02; t < 1; t += 0.02) { const p = a.map((v, j) => v + (c[j] - v) * t); assert.ok(solids.some((x) => x[5] <= y + 1 && x[6] === y + 1_000 && apart(x, p) < 15), `a gap in the rail at ${p}`); } });
  }
  assert.match(said(() => building({ size: [8, 8], storeys: Array.from({ length: 16 }, () => 'hall'), roof: 'terrace' })), /16 storeys at most, its terrace one of them/);
});
