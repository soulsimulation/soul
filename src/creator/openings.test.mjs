// soulsimulation/soulsimulation#11667: a creator says wall by wall where the doors and windows of a house go.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { drawable, kitEntry } from './kit.mjs';
import { building } from './storeys.mjs';

const HOUSES = {
  family: { size: [10, 8], storeys: [['kitchen', 'hall', 'living room'], ['bedroom', 'bath', 'landing']], openings: { south: ['door', { window: 2.4, sill: 0.5 }], north: [], east: [{ door: 1.2, at: 'kitchen' }], '2 south': ['window', 'window'] } },
  cottage: { size: [8, 6], storeys: ['living room', 'bedroom'], openings: { south: [{ window: 3, sill: 0.2 }], east: ['door'], north: [], 'bedroom west': [{ window: 1.6 }] } },
  tower: { round: 6, storeys: ['hall', 'library'], openings: { south: ['window', 'door', 'window'], north: [], '2 north': [{ window: 1 }] } },
  corner: { polygon: [[-6, 6], [6, 6], [6, -1], [0, -1], [0, -7], [-6, -7]], storeys: [['hall', 'kitchen', 'studio']], openings: { 'wall 1': ['window', 'door', 'window', 'window'], 'wall 4': [{ way: 2.5, high: 2.4 }], west: [] } },
  cafe: { size: [12, 7], storeys: [['cafe', 'kitchen', 'store']], windows: 0, openings: { front: [{ window: 3, sill: 0.3, at: 'cafe' }, 'door'], right: [{ window: 1, at: ['kitchen', 'store'] }] } },
};
const said = (f) => { try { f(); } catch (e) { return `${e.code} ${e.message}`; } return ''; };
const NORTH = 180_000, SOUTH = 0, EAST = 90_000, WEST = 270_000;
const outer = (r, level = 0) => r.section.openings.filter((o) => o.level === level && (o.kind === 'window' || o.to === 'outside'));
/** What faces `yaw` on a storey, from left to right as one sees it from outside. */
const facing = (r, yaw, level) => { const a = (yaw / 180_000) * Math.PI; return outer(r, level).filter((o) => o.yaw === yaw).sort((p, q) => (p.at[0] - q.at[0]) * Math.cos(a) - (p.at[1] - q.at[1]) * Math.sin(a)); };
const kinds = (list) => list.map((o) => o.kind).join();
/** How many walk boxes a line from `d0` inside to `d1` outside meets, `h` mm over the floor of the opening `o`, `aside` from its middle. */
function met({ section, solids }, o, h, d0 = -500, d1 = 1_500, aside = 0) {
  const a = (o.yaw / 180_000) * Math.PI, y = section.rooms.find((x) => x.floor === o.level).pose[1] + h, hits = new Set();
  for (let d = d0; d <= d1; d += 20) {
    const p = [o.at[0] + Math.sin(a) * d + Math.cos(a) * aside, o.at[1] + Math.cos(a) * d - Math.sin(a) * aside];
    solids.forEach(([x, z, hx, hz, yaw, y0, y1], i) => { const b = (yaw / 180_000) * Math.PI, dx = p[0] - x, dz = p[1] - z; if (y > y0 && y < y1 && Math.abs(dx * Math.cos(b) - dz * Math.sin(b)) < hx && Math.abs(dx * Math.sin(b) + dz * Math.cos(b)) < hz) hits.add(i); });
  }
  return hits.size;
}
/** Each opening is a hole in the wall as wide and high as it says, with wall beside it; nobody walks out of a window. */
function whole(name, r) {
  for (const o of [...outer(r), ...outer(r, 1)]) {
    const edge = o.width / 2 - 30, [lo, hi] = o.kind === 'window' ? [Math.max(o.sill, 1_010), o.sill + o.height] : [30, o.height];
    for (const h of [lo + 20, hi - 40]) for (const e of [-edge, 0, edge]) if (h < hi) assert.equal(met(r, o, h, -90, 400, e), 0, `${name}: ${o.id} is open ${h} over the floor`);
    for (const e of [-1, 1]) assert.ok(met(r, o, Math.min(lo + 20, hi - 40), -90, 90, e * (o.width / 2 + 30)) > 0, `${name}: there is wall beside ${o.id}`);
    if (o.kind === 'window') assert.ok(met(r, o, 650, -90, 90) > 0 || o.sill + o.height < 650, `${name}: nobody walks out of ${o.id}`);
  }
}

test('five houses have on each wall that is named what its list says, from left to right, and nothing on one with an empty list', () => {
  const made = Object.fromEntries(Object.entries(HOUSES).map(([k, b]) => [k, building(b)]));
  for (const [name, r] of Object.entries(made)) {
    whole(name, r);
    const { entry } = kitEntry({ name, building: HOUSES[name] }, { ns: 'mine' });
    assert.ok(JSON.stringify([entry.building, drawable(entry).geometry]).match(/-?\d+\.\d+/) === null, `${name}: whole numbers`);
  }
  const { family, cottage, tower, corner, cafe } = made;
  assert.deepEqual([kinds(facing(family, SOUTH)), kinds(facing(family, NORTH)), kinds(facing(family, NORTH, 1)), kinds(facing(family, EAST)), kinds(facing(family, SOUTH, 1))], ['door,window', '', '', 'door', 'window,window']);
  assert.equal(facing(family, EAST)[0].from, 'kitchen');
  assert.deepEqual(facing(family, SOUTH).map((o) => [o.width, o.sill]), [[1_200, undefined], [2_400, 500]]);
  assert.ok(facing(family, WEST).length > 0, 'a wall nobody names keeps its windows');
  assert.deepEqual([kinds(facing(cottage, SOUTH)), kinds(facing(cottage, EAST)), facing(cottage, WEST, 1)[0].width], ['window', 'door', 1_600]);
  assert.ok(facing(cottage, SOUTH, 1).length > 0, '"south" is the ground floor\'s');
  assert.deepEqual([outer(tower).filter((o) => o.to).length, facing(tower, NORTH).length, facing(tower, NORTH, 1).length], [1, 0, 1]);
  assert.deepEqual([kinds(facing(corner, SOUTH)), kinds(facing(corner, WEST)), corner.section.openings.find((o) => o.kind === 'arch').width], ['window,door,window,window', '', 2_500]);
  assert.deepEqual([kinds(facing(cafe, SOUTH)), outer(cafe).length, facing(cafe, EAST)[0].from], ['window,door', 3, 'kitchen']);
  assert.match(cafe.said, /front: window at 2\.\d+ m, door at \d\.\d+ m; right: window at/);
});

test('with no wall named a house is what it was', () => {
  for (const { openings, ...b } of Object.values(HOUSES)) { const { said: a, ...one } = building(b), { said: c, ...two } = building({ ...b, openings: {} }); assert.deepEqual(two, one); assert.ok(c.startsWith(a)); }
});

test('at the inner corner of an L an opening keeps clear of the wall that crosses its own, at every end of every wall', () => {
  const polygon = [[-6, 6], [6, 6], [6, -1], [0, -1], [0, -7], [-6, -7]];
  for (const storeys of [['hall'], [['hall', 'kitchen', 'studio']]]) for (const wall of [{}, { thick: 0.4 }]) for (const n of [1, 2, 3, 4, 5, 6]) for (const item of [{ door: 1.2, at: 0.3 }, { door: 1.2, at: 'left' }, { door: 1.2, at: 'Right' }, { window: 1, at: 'right' }, { window: 1, at: 'center' }]) {
    const what = JSON.stringify({ storeys, wall, n, item }), openings = { ...(item.window ? { [`wall ${n === 1 ? 2 : 1}`]: ['door'] } : {}), [`wall ${n}`]: [item] };
    let r; try { r = building({ polygon, storeys, wall, openings }); } catch (e) { assert.equal(e.code, 'kit.building', e.stack); assert.ok(Array.isArray(storeys[0]), `${what}: ${e.message}`); continue; }
    whole(what, r);
    const [a, b] = [polygon[n - 1], polygon[n % 6]], long = Math.hypot(b[0] - a[0], b[1] - a[1]) * 1000, s = Number(new RegExp(`wall ${n}: (?:door|window) at ([\\d.]+) m`).exec(r.said)[1]) * 1000, half = 500 * (item.door ?? item.window);
    if (storeys[0] === 'hall') { const ends = [s - half, long - s - half]; assert.ok(Math.min(...ends) >= 140 && (item.at === 'center' ? Math.abs(ends[0] - ends[1]) < 20 : Math.min(...ends) < 600), `${what}: ${ends}`); assert.ok(item.at !== 'left' || ends[0] < ends[1], what); assert.ok(!/right/i.test(item.at) || ends[1] < ends[0], what); }
  }
});

test('a door out of the middle has its stairs beside it, and a place in metres is kept, or the new one said', () => {
  for (const at of [0.95, 2, 4, 6, 7.05]) {
    const r = building({ size: [8, 6], storeys: ['a', 'b'], openings: { south: [{ door: 1.2, at }] } }), [d] = facing(r, SOUTH);
    assert.equal(d.at[0], Math.round(at * 1000 - 4_000));
    for (const h of [250, 900, 1_700]) assert.equal(met(r, d, h, -900, 900), 0, `at ${at} nothing hangs in the door`);
  }
  assert.match(building({ size: [8, 6], openings: { south: [{ door: 1.2, at: 0.5 }] } }).said, /the door in south is 0\.95 m from the left end, not 0\.5 m/);
});

test('what does not fit is refused with the nearest that does; a house nobody gets into, too', () => {
  const box = { size: [6, 4] };
  for (const [more, why] of [
    [{ openings: { south: [{ window: 7 }], north: ['door'] } }, /window in south is 7 m wide and finds no room: 5\.3 m is the widest that does/],
    [{ openings: { south: ['window'] } }, /the front wall has no way in.*"door" in its list/],
    [{ openings: { south: [] }, doors: [] }, /at least one: nobody gets in/],
    [{ storeys: ['a', 'b'], openings: { '2 south': ['door'] } }, /up there leads into the air/],
    [{ openings: { south: [{ 'french doors': 2 }] } }, /no door, way or window\. A door has one leaf: \{"way": 2\}/],
    [{ openings: { southeast: [] } }, /names a wall by front, back.*not "southeast"/],
    [{ openings: { '3 south': [] } }, /there is no storey 3; the building has one/],
    [{ openings: { 'wall 5': ['door'] } }, /no such wall; they are 1 to 4/],
    [{ openings: { south: [{ door: 1.2, at: 9 }] } }, /finds no room 9 m from the wall's left end: 5\.05 m is the nearest/],
    [{ openings: { south: ['door'], front: ['window'] } }, /south and front name the same wall/],
    [{ doors: [{}], openings: { south: ['door'] } }, /doors\[0\] is in a wall that building\.openings names/],
    [{ openings: { south: [{ door: 2 }] } }, /1\.45 m wide at most here, or \{"way": 2\}/],
    [{ openings: { south: ['door', { window: 1, high: 2.6, sill: 0.5 }] } }, /holds 2\.7 m: 2\.2 m high with that sill/],
    [{ openings: { south: ['door'], east: [{ window: 1, at: 'garden' }] } }, /there is no room garden on that storey/],
    [{ openings: { south: 'door' } }, /is a list of its doors and windows/],
    [{ size: [10, 8], storeys: [['kitchen', 'hall', 'bath']], openings: { south: ['door'], north: [{ window: 9.8, at: 'bath' }] } }, /window in north is 9\.8 m wide and finds no room in the bath: \d.* is the widest/],
  ]) assert.match(said(() => building({ ...box, ...more })), new RegExp(`^kit\\.building .*${why.source}`), JSON.stringify(more));
});

test('of many houses each has every opening its lists name, open and in its own wall, or is refused in words', () => {
  let seed = 11_667, made = 0; const some = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647, any = (l) => l[Math.floor(some() * l.length)], m = (a, b) => Math.round((a + some() * (b - a)) * 10) / 10;
  const names = [['hall', 'kitchen', 'bedroom'], ['cafe', 'store'], ['hall', 'living room', 'bath', 'kitchen']];
  for (let t = 0; t < 70; t++) {
    const rooms = some() < 0.4, ground = rooms ? any(names) : 'hall', list = () => Array.from({ length: Math.floor(some() * 4) }, () => any(['window', { window: m(0.6, 3) }, { window: m(0.6, 2), sill: m(0, 1) }, { window: 1, at: m(0.5, 6) }, ...(rooms ? [{ window: 1.2, at: any(ground) }] : [])]));
    const b = { ...(rooms || some() < 0.6 ? { size: [m(7, 14), m(6, 12)] } : { round: m(4, 10) }), storeys: [ground, ...(some() < 0.5 ? ['loft'] : [])], openings: { south: some() < 0.5 ? ['door', ...list()] : [...list(), { door: 1.2 }], [any(['north', 'east', 'west'])]: list() } };
    let r; try { r = building(b); } catch (e) { assert.equal(e.code, 'kit.building', `${JSON.stringify(b)} ${e.stack}`); continue; }
    made++;
    for (const [key, items] of Object.entries(b.openings)) if (b.size) assert.deepEqual(facing(r, { south: SOUTH, north: NORTH, east: EAST, west: WEST }[key]).map((o) => o.kind).sort(), items.map((o) => (typeof o === 'string' ? o : Object.keys(o)[0])).sort(), JSON.stringify(b));
    whole(JSON.stringify(b), r);
  }
  assert.ok(made > 45, `${made} made`);
});
