// soulsimulation/soulsimulation#11540: a kit says a building in a few words; what it becomes can be walked, climbed and drawn.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { SHAPES_MOST, drawable, kitEntry } from './kit.mjs';
import { withFix } from './souls-god.mjs';
import { building } from './storeys.mjs';

const BUILDINGS = {
  tower: { round: 6, storeys: ['hall', 'library', 'reading room'] }, slim: { round: 4.4, storeys: ['a', 'b'] }, house: { size: [8, 6], storeys: ['living room', 'bedroom'], windows: 4 }, hut: { size: [3, 3] },
  hall: { size: [20, 12], storeys: [{ name: 'hall', high: 5 }, 'gallery'], doors: [{ wide: 2 }, { side: 'back' }] }, five: { polygon: [[-3, 4], [3, 4], [5, 0], [0, -4], [-5, 0]], storeys: ['a', 'b', 'c'] },
  corner: { polygon: [[-6, 6], [6, 6], [6, -1], [0, -1], [0, -7], [-6, -7]], storeys: ['a', 'b', 'c'], doors: [{}, { side: 'back' }] },
  high: { round: 9, storeys: ['a', 'b', 'c', 'd', 'e', 'f'], windows: 1 }, thick: { size: [7, 7], wall: { thick: 0.6 }, stairs: { wide: 1.2 }, storeys: ['a', { name: 'b', high: 4 }, 'c'] }, open: { size: [6, 4], doors: [{ leaf: false }, { side: 'back', leaf: false }], roof: 'none' },
};
const said = (f) => { try { f(); } catch (e) { return `${e.code} ${e.message}`; } return ''; };

const within = (ring, [x, z]) => { let odd = false; ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; if ((a[1] > z) !== (b[1] > z) && x < a[0] + ((z - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) odd = !odd; }); return odd; };
/** How far `[px, pz]` is from the box, seen from above. */
const apart = ([x, z, hx, hz, yaw], [px, pz]) => { const a = (yaw / 180_000) * Math.PI, dx = px - x, dz = pz - z, u = dx * Math.cos(a) - dz * Math.sin(a), v = dx * Math.sin(a) + dz * Math.cos(a); return Math.hypot(Math.max(0, Math.abs(u) - hx), Math.max(0, Math.abs(v) - hz)); };
/** What stops a body 0.6 m wide and 1.8 m high at `p` on a floor or step at `y`, but for the steps of `flight` it is on. */
function stops({ section, solids }, p, y, flight) {
  const own = (s) => flight && Math.abs(2 * s[3] - flight.width) < 3 && s[6] > flight.y0 && s[6] <= flight.y1 && s[6] - s[5] <= 250, over = (lo, hi) => lo < y + 1800 && hi > y + 220;
  return [...solids.filter((s) => !own(s) && over(s[5], s[6]) && apart(s, p) < 300), ...section.floors.filter((f) => over(f.y - 200, f.y) && within(f.polygon, p)).map((f) => f.tag)];
}

test('up every flight, on the floor at both ends and through every door there is room for a body', () => {
  for (const [name, b] of Object.entries(BUILDINGS)) {
    const made = building(b), { section } = made;
    assert.equal(section.stairs.length, (b.storeys ?? ['room']).length - 1, name);
    for (const f of section.stairs) {
      const parts = f.path.slice(1).map((p, i) => ({ from: f.path[i], to: p, long: Math.hypot(p[0] - f.path[i][0], p[1] - f.path[i][1]) })), all = parts.reduce((s, p) => s + p.long, 0);
      let done = 0;
      for (const { from, to, long } of parts) {
        for (let t = 0; t < 1; t += 0.1) assert.deepEqual(stops(made, from.map((v, k) => v + (to[k] - v) * t), f.y0 + ((done + long * t) / all) * (f.y1 - f.y0), f), [], `${name} ${f.id}`);
        done += long;
      }
      for (const [level, p, y] of [[f.from, f.path[0], f.y0], [f.to, f.path.at(-1), f.y1]]) {
        const floor = section.floors.find((x) => x.level === level);
        assert.ok(floor.y === y && within(floor.polygon, p), `${name} ${f.id} ends on floor ${level}`);
        assert.deepEqual(stops(made, p, y, f), [], `${name} ${f.id} at floor ${level}`);
      }
    }
    for (const o of section.openings.filter((x) => x.to)) for (const t of [-600, -300, 0, 300, 700]) { const a = (o.yaw / 180_000) * Math.PI; assert.deepEqual(stops(made, [o.at[0] - Math.sin(a) * t, o.at[1] - Math.cos(a) * t], 100), [], `${name} ${o.id}`); }
  }
});

/** Whether a body gets from `from` to `to` on the floor of storey `k`, 0.34 m clear of all that stands there; asked on squares of 0.1 m. */
function goes({ section, solids }, k, from, to) {
  const { y, polygon } = section.floors.find((f) => f.level === k), there = solids.filter((s) => s[5] < y + 1800 && s[6] > y + 220), key = (p) => p.join(), asked = new Set(), next = [];
  const visit = (p) => { if (asked.has(key(p))) return; asked.add(key(p)); const at = p.map((v) => v * 100); if (within(polygon, at) && there.every((s) => apart(s, at) >= 340)) next.push(p); }, near = (p, q) => Math.hypot(p[0] * 100 - q[0], p[1] * 100 - q[1]) < 350;
  const [i, j] = from.map((v) => Math.round(v / 100)); for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) if (near([i + a, j + b], from)) visit([i + a, j + b]);
  while (next.length) { const p = next.pop(); if (near(p, to)) return true; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) visit([p[0] + a, p[1] + b]); }
  return false;
}

test('whoever comes in gets to the stairs, and from the top of each flight to the foot of the next', () => {
  let seed = 11540; const some = () => (seed = (seed * 48271) % 2147483647) / 2147483647, from = (a, b) => Math.round((a + some() * (b - a)) * 10) / 10;
  const high = (...h) => h.map((x, i) => ({ name: `s${i}`, high: x }));
  const caught = [{ size: [6, 8], storeys: high(4, 4.3, 3.9), windows: 1 }, { size: [4.3, 13.2], storeys: high(3.7, 4.2, 2.9, 4.1, 4.2), doors: [{}, { side: 'right' }], windows: 1 }, { size: [11.5, 10.4], storeys: high(2.9, 3.7, 3.7, 3.2), windows: 1 }];
  const any = Array.from({ length: 150 }, () => ({ ...(some() < 0.4 ? { round: from(3.5, 12) } : { size: [from(4, 14), from(4, 14)] }), storeys: high(...Array.from({ length: 2 + Math.floor(some() * 4) }, () => from(2.6, 4.5))), windows: 1 }));
  let made = 0;
  for (const b of [...Object.values(BUILDINGS), ...caught, ...any]) {
    let r; try { r = building(b); } catch (e) { assert.equal(e.code, 'kit.building'); continue; }
    const { stairs, openings } = r.section; made++;
    if (!stairs.length) continue;
    for (const o of openings.filter((x) => x.to)) { const a = (o.yaw / 180_000) * Math.PI; assert.ok(goes(r, 0, o.at.map((v, k) => v - (k ? Math.cos(a) : Math.sin(a)) * 1100), stairs[0].path[0]), `${JSON.stringify(b)}: from ${o.id}`); }
    stairs.slice(1).forEach((f, i) => assert.ok(goes(r, i + 1, stairs[i].path.at(-1), f.path[0]), `${JSON.stringify(b)}: ${f.id}`));
  }
  assert.ok(made > 130, `${made} made`);
});

test('a page draws all of it, and the world takes its numbers: whole, within its bounds and the limits', () => {
  for (const [name, b] of Object.entries(BUILDINGS)) {
    const { entry } = kitEntry({ name, building: b }, { ns: 'mine' }), { geometry: g, building: s } = drawable(entry), [w, h, d] = g.bounds_mm;
    assert.ok(g.parts.length <= SHAPES_MOST && g.solids_mm.length <= 256 && JSON.stringify(entry).length < 65_536, name);
    assert.ok(JSON.stringify([s, g]).match(/-?\d+\.\d+/) === null, `${name}: whole numbers`);
    for (const [x, z, hx, hz, yaw, y0, y1] of g.solids_mm) {
      const a = (yaw / 180_000) * Math.PI, c = Math.abs(Math.cos(a)), n = Math.abs(Math.sin(a));
      assert.ok(Math.abs(x) + hx * c + hz * n <= w / 2 + 1 && Math.abs(z) + hx * n + hz * c <= d / 2 + 1 && y0 >= 0 && y1 > y0 && y1 <= h, name);
    }
    for (const p of [...s.floors, ...s.stairs]) assert.ok((p.polygon ?? p.path).length <= 32, name);
    assert.deepEqual(s.rooms.map((r) => entry.text[r.name]), (b.storeys ?? ['room']).map((x) => x.name ?? x));
    for (const x of s.doors) assert.equal(s.openings.find((o) => o.id === x.opening).kind, 'door');
  }
});

test('its own shapes and colours go beside it, and there is no building without a word of it', () => {
  const vane = { kind: 'cyl', at: [0, 13, 0], r: 0.05, h: 2 }, { entry, building: told, not_carried } = kitEntry({ name: 'tower', building: BUILDINGS.tower, shapes: [vane], palette: { roof: '#224466' } });
  assert.equal(entry.geometry.parts.at(-1).kind, 'cyl'); assert.ok(entry.geometry.bounds_mm[1] >= 14_000);
  assert.deepEqual([entry.geometry.palette.roof, entry.geometry.palette.wall], ['#224466', '#e6dcc8']);
  assert.match(told, /^hall, library, reading room: 3 storeys, 1 way in, 2 flights/); assert.deepEqual(not_carried, []);
  assert.equal(kitEntry({ name: 'post', shapes: [vane] }).entry.building, undefined);
  assert.match(said(() => kitEntry({ name: 'nothing' })), /^kit\.invalid .*"building"/);
});

test('soulsimulation/soulsimulation#11577: with a shape beside it that only the newer pages draw, those pages still take the whole house: no outline of it touches itself', () => {
  const sign = { kind: 'box', at: [0, 1, 9], size: [1, 0.5, 0.05], pattern: 'planks' };
  const rooms = { size: [12, 9], storeys: [['kitchen', 'hall', 'bedroom'], ['studio', 'bath']] };
  for (const [name, b] of Object.entries({ ...BUILDINGS, rooms, terrace: { ...rooms, roof: 'terrace' } })) {
    const { entry } = kitEntry({ name, building: b, shapes: [sign] });
    assert.equal(drawable(entry), entry, name);
  }
});

test('it stands about the middle of its plan, wherever that was drawn, and what it could not give is said', () => {
  const far = building({ polygon: [[10, 10], [16, 10], [16, 16], [10, 16]] });
  assert.ok(Math.max(...far.bounds) < 7_000, `${far.bounds}`);
  assert.match(far.said, /about the middle of its plan, \[13,13\]/);
  assert.match(building({ size: [8, 6], windows: { each: 6, wide: 6 } }).said, /; \d windows? a storey, not 6: /);
  assert.throws(() => building({ size: [8, 6], doors: [{ wide: 2 }] }), /1\.45 m wide at most here\. .*"leaf": false/);
});

test('what finds no room is refused with what to change', () => {
  for (const [b, why] of [
    [{ round: 3, storeys: ['a', 'b'] }, /no room for the stairs from a to b: they go .* Make the building larger/],
    [{ size: [8, 6], polygon: [[0, 0]] }, /one of round .*, size .* or polygon/],
    [{ polygon: [[-4, 4], [4, -4], [4, 4], [-4, -4]] }, /in order round the building/],
    [{ size: [8, 6], storeys: [{ name: 'a', high: 2 }] }, /storeys\[0\]\.high is 2\.6 to 12 m, not 2/],
    [{ size: [8, 6], doors: [{ side: 'north' }] }, /side is front, right, back, left/],
    [{ size: [8, 6], doors: [{}, {}] }, /doors\[1\] is in the same wall as another/],
    [{ size: [8, 6], door: 1 }, /building\.door is no word of it: round, size/],
    [{ round: 9, storeys: Array.from({ length: 12 }, (_, i) => `r${i}`) }, /12 storeys take \d+ shapes and a page draws 96 of one kind: fewer storeys$/],
  ]) assert.match(said(() => building(b)), new RegExp(`^kit\\.building .*${why.source}`), JSON.stringify(b));
});

test('a world too old for such a house is said to be that, not a record to be mended', () => {
  const { fix } = withFix({ ok: false, code: 'kind.invalid', detail: "a creator's kind has no building section" });
  assert.match(fix, /older version.*god find house.*god help shapes/);
  assert.doesNotMatch(withFix({ ok: false, code: 'kind.invalid', detail: 'x' }).fix, /older version/);
});
