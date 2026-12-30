// Scenes (soulsimulation/soulsimulation#6465): loading, repeat, turning, the footprint check and the two refusals, on a small
// copy of a world (the daemon's `space` answer) and the kit's library; and every shipped scene parses, stays within its
// footprint and under one edit's operations, and names only kinds the library has.
import { strict as assert } from 'node:assert';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { sceneFor } from './catalog.mjs';
import { OPS_MOST } from './genesis.mjs';
import { alongSpots, checkScene, expandScene, kindsMissing, loadScene, partPlaces, runScene, sceneArgs, sceneList, sceneOps, SCENES_DIR, scenesHere, spotOf, spotsOf, streetEdits, turnedSize, UNEVEN_MOST_MM } from './scenes.mjs';
import { furnishAfter } from './furnish-after.mjs';
import { copySpace, overlap, runSpace } from './space.mjs';
import { requestOf, VERBS } from './souls-god.mjs';
import { groundedOps } from './things.mjs';
import { underGround } from './under-ground.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const KINDS = resolve(here, '../../kit/share/content/kinds');
/** The kit's library as a home keeps it: kind → entry. */
const library = () => Object.fromEntries(readdirSync(KINDS, { withFileTypes: true }).filter((d) => d.isDirectory())
  .flatMap((d) => readdirSync(join(KINDS, d.name)).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(KINDS, d.name, f), 'utf8'))))
  .filter((e) => e?.format === 'souls-entry/1').map((e) => [e.kind, e]));
const SHIPPED = ['bar', 'cafe-corner', 'cafe', 'camp-fire', 'cottage', 'dance-hall', 'games-table', 'market-stall', 'park-corner', 'picnic-lawn', 'rack-bay', 'stage', 'timber-shade', 'town-square'];
/** The shipped scenes that are a build's plan and the parts it takes (soulsimulation/soulsimulation#10032). */
const BUILDS = ['rack-bay', 'timber-shade'];
/** A thing's size as it stands loose, mm: a part with a foot (a rack frame) lies flat, its height along +x. */
const looseSize = (e) => { const [w, h, d] = e?.geometry?.bounds_mm ?? [500, 500, 500]; return e?.points?.foot ? [h, d, w] : [w, h, d]; };
const near = (a, b, eps = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) < eps);

test('every shipped scene parses, places at most one edit of things inside its footprint, and names kinds the library has', () => {
  assert.deepEqual(sceneList().map((s) => s.name), SHIPPED);
  const entries = library();
  for (const name of SHIPPED) {
    const s = loadScene(name), ops = expandScene(s);
    assert.ok(ops.length >= 5 && ops.length <= OPS_MOST, `${name}: ${ops.length} things`);
    assert.deepEqual(kindsMissing(ops, entries), [], `${name} names only the library's kinds`);
    const [w, d] = s.footprint_m;
    for (const o of ops.filter((x) => x.in === 'spot')) assert.ok(Math.abs(o.at[0]) <= w / 2 && Math.abs(o.at[2]) <= d / 2, `${name}: ${o.name} inside its footprint`);
    assert.ok(new Set(ops.map((o) => o.name)).size === ops.length, `${name}: one name each`);
    // Positions are the scene's own, never a world's: everything within a few metres of its middle
    assert.ok(ops.every((o) => o.in !== 'spot' || Math.hypot(o.at[0], o.at[2]) < 50), `${name}: relative positions`);
  }
  assert.deepEqual(readdirSync(SCENES_DIR).sort(), SHIPPED.map((n) => `${n}.json`));
});

test('#8149 the things of a shipped scene on its floor stand inside its footprint, and none through another (the world refuses that: edit.overlaps-thing)', () => {
  const entries = library();
  for (const name of SHIPPED) {
    // A plan to build on is marks on the ground: what fills its places is its parts, which lie on and round it
    const ops = expandScene(loadScene(name)).filter((o) => o.in === 'spot' && !entries[o.kind]?.children?.build);
    const boxes = ops.map((o) => {
      const b = looseSize(entries[o.kind]), hx = b[0] / 2000 - 0.02, hz = b[2] / 2000 - 0.02, c = Math.cos(o.yaw ?? 0), s = Math.sin(o.yaw ?? 0);
      // a floor (a rug, a blanket, a dance floor) is stood on, not stood through; things that only touch are apart (2 cm)
      return { o, flat: b[1] <= 300, poly: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, k]) => [o.at[0] + u * hx * c + k * hz * s, o.at[2] - u * hx * s + k * hz * c]) };
    });
    // and each stands inside the footprint (whatever stands round it is checked against the footprint alone)
    const [w, d] = loadScene(name).footprint_m;
    for (const b of boxes) assert.ok(b.poly.every(([x, z]) => Math.abs(x) <= w / 2 + 0.05 && Math.abs(z) <= d / 2 + 0.05), `${name}: ${b.o.name} reaches outside its ${w} by ${d} m footprint`);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      if (boxes[i].flat || boxes[j].flat) continue;
      assert.ok(!overlap(boxes[i].poly, boxes[j].poly), `${name}: ${boxes[i].o.name} and ${boxes[j].o.name} overlap`);
    }
  }
});

test('soulsimulation/soulsimulation#10032: a scene to build is a plan and one loose part for each of its places, no part on another', () => {
  const entries = library();
  assert.deepEqual(SHIPPED.filter((n) => loadScene(n).ops.some((o) => entries[o.kind]?.children?.build)), BUILDS);
  for (const name of BUILDS) {
    const [plan, ...parts] = expandScene(loadScene(name)), slots = entries[plan.kind].slots;
    assert.deepEqual(plan.at, [0, 0, 0], `${name}: its plan is where it is placed`);
    assert.equal(plan.title, name.replace('-', ' '), `${name}: Souls know the plan by the scene's name`);
    assert.deepEqual(parts.map((o) => o.name).sort(), Object.keys(slots).sort(), `${name}: a part named for each place`);
    for (const o of parts) assert.ok(slots[o.name].kinds.includes(o.kind) && o.in === 'spot' && o.at[1] === 0, `${name}: ${o.name} is of a kind its place takes, and lies on the ground`);
    const lies = parts.map((o) => {
      const [w, , d] = looseSize(entries[o.kind]), c = Math.cos(o.yaw ?? 0), s = Math.sin(o.yaw ?? 0);
      return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, k]) => [o.at[0] + (u * w * c + k * d * s) / 2000, o.at[2] + (k * d * c - u * w * s) / 2000]);
    });
    for (let i = 0; i < lies.length; i++) for (let j = i + 1; j < lies.length; j++) assert.ok(!overlap(lies[i], lies[j]), `${name}: ${parts[i].name} lies on ${parts[j].name}`);
  }
});

test('soulsimulation/soulsimulation#10032: an agent that has read only its guide finds the scenes to build', async () => {
  const guide = readFileSync(resolve(here, '../../skills/creator.md'), 'utf8'), page = readFileSync(resolve(here, '../../skills/creator/scenes.md'), 'utf8');
  assert.match(guide, /^\| `scene place <name> --at x,z` \| .*`rack-bay`/m, 'the guide itself names one beside its command');
  for (const name of BUILDS) {
    assert.ok(page.includes(`\`${name}\``), `god help scenes names ${name}`);
    assert.match(loadScene(name).what, /flat, open ground/, `${name}: scene list says where it can stand`);
    // and asked in the owner's words, `recommend` answers it with its command
    assert.equal(sceneFor(scenesHere(null), `the ${name.replace('-', ' ')}`)?.name, name);
  }
});

test('a scene to build is offered for the words an owner uses for it, by its own name and line; one of its words beside a word that is not its own is something else, and so is one that says where', () => {
  const offered = (q) => sceneFor(scenesHere(null), q)?.name;
  for (const q of ['build a rack', 'a rack to build', 'rack bay', 'pallet rack', 'build shelves together', 'racks', 'a rack for our things']) assert.equal(offered(q), 'rack-bay', q);
  assert.equal(offered('a bench in the shade'), 'park-corner');
  assert.equal(offered('a rack in the yard'), 'rack-bay', 'what is wanted counts, wherever it goes');
  for (const q of ['a timber shade', 'build a shade together', 'a shade to build']) assert.equal(offered(q), 'timber-shade', q);
  for (const q of ['a coat rack', 'a bike rack', 'build a wine rack', 'a bay window', 'a lamp shade', 'shade trees',
    'a bench in the shade', 'a house by the bay', 'flat ground for a football match', 'a table near the rack bay']) assert.ok(!BUILDS.includes(offered(q)), q);
});

/** A daemon whose open ground is `height(x, z)` m, `null` off it: it answers `space` with the heights asked for, too. */
const onGround = (height, sent = []) => async (r) => {
  if (r.heights) { sent.push(r); return { ok: true, heights: r.heights.map(([x, z]) => { const h = height(x / 1000, z / 1000); return h === null ? null : h * 1000; }) }; }
  return askOf(copied(), sent)(r);
};

test('a scene that holds a plan is refused scene.uneven where the ground under its places is over 2 cm off the plan\'s, with the nearest flat spot; nothing is sent', async () => {
  const entries = library(), run = (height, sent, o = {}) => runScene({ act: 'place', scene: 'rack-bay', at: [60, 60], ...o }, onGround(height, sent), { entries, suffix: 'ab' });
  // its two frames are farthest from its middle: a tenth of a slope over them is what they stand off
  const reach = Math.max(...partPlaces(entries['mars:deck_single']).map(([, z]) => Math.abs(z))) / 1000;
  assert.ok(reach > 1.3, `${reach} m`);
  const slope = (_x, z) => Math.max(0, z - 40) * 0.1, sent = [];
  const no = await run(slope, sent);
  assert.deepEqual([no.ok, no.code, no.uneven_m, no.most_m], [false, 'scene.uneven', Math.round(reach * 100) / 1000, UNEVEN_MOST_MM / 1000], JSON.stringify(no));
  assert.match(no.detail, new RegExp(`up to ${Math.round(reach * 100) / 10} cm over or under`));
  assert.ok(sent.every((r) => r.op === 'space'), 'only the copy was asked');
  // the spot it names is flat, and the scene goes down there
  assert.ok(Math.abs(no.nearest.distance - Math.hypot(no.nearest.at[0] - 60, no.nearest.at[1] - 60)) < 0.06, JSON.stringify(no.nearest));
  const there = await run(slope, sent, { at: no.nearest.at });
  assert.deepEqual([there.ok, there.placed], [true, 14], JSON.stringify(there).slice(0, 300));
  // level ground at any height, and unevenness within the limit, are taken; just past it, over or under, is not
  const at = (mm) => (_x, z) => 12 + ((z - 60) / reach) * (mm / 1000);
  for (const [height, ok] of [[() => 12, true], [at(UNEVEN_MOST_MM - 1), true], [at(UNEVEN_MOST_MM + 1), false], [at(-UNEVEN_MOST_MM - 1), false]]) assert.equal((await run(height, [])).ok, ok);
  // turned a quarter, its frames stand along x
  const turnedOn = await run((x) => x * 0.1, [], { yaw: Math.PI / 2 });
  assert.deepEqual([turnedOn.code, turnedOn.uneven_m], ['scene.uneven', Math.round(reach * 100) / 1000]);
  // all uneven: no spot; the check refuses as the placing does; off the ground's edge it says so
  const none = await run((_x, z) => z * 0.2, []);
  assert.deepEqual([none.code, none.nearest], ['scene.uneven', null]);
  assert.equal((await run(slope, [], { dry: true })).code, 'scene.uneven');
  const edge = await run((_x, z) => (z > 61 ? null : 0), []);
  assert.deepEqual([edge.code, edge.uneven_m, /off the world's ground/.test(edge.detail)], ['scene.uneven', undefined, true]);
});

test('only a plan needs flat ground: other scenes ask for no heights, and a room\'s floor or a world with no heights is taken; a street names its uneven copy', async () => {
  const entries = library(), sent = [], hill = onGround((x) => x * 0.3, sent);
  assert.equal((await runScene({ act: 'place', scene: 'games-table', at: [60, 60] }, hill, { entries })).ok, true);
  assert.equal((await runScene({ act: 'place', scene: 'timber-shade', in: 'hall room' }, hill, { entries })).ok, true);
  assert.ok(sent.every((r) => !r.heights));
  assert.equal((await runScene({ act: 'place', scene: 'timber-shade', at: [60, 60] }, askOf(copied()), { entries })).ok, true);
  // a kind whose places hold what stands alone (a shelf, a table's seats) is no plan; a rack bay with no build of its own is
  assert.deepEqual(['eden:table', 'mars:rack_upright_12ft', 'mars:rack_bay', 'mars:shade_site'].map((k) => partPlaces(entries[k]).length > 0), [false, false, true, true]);
  const street = [], a = await runScene({ act: 'place', scene: 'timber-shade', along: [[50, 60], [90, 60]], count: 4 }, onGround((x) => Math.max(0, x - 72) * 0.2, street), { entries });
  assert.deepEqual([a.ok, a.code, a.copy], [false, 'scene.uneven', 3], JSON.stringify(a).slice(0, 300));
  assert.ok(street.every((r) => r.op === 'space'));
});

test('repeat: a row centred on at, a ring facing its middle, and a thing in a repeated thing placed in each', () => {
  const row = spotsOf({ at: [1, 0, 2], yaw: 0.5, repeat: { count: 3, row_m: 2 } });
  assert.deepEqual(row.map((s) => s.at), [[-1, 0, 2], [1, 0, 2], [3, 0, 2]]);
  assert.ok(row.every((s) => s.yaw === 0.5));
  assert.deepEqual(spotsOf({ at: [0, 0, 0], repeat: { count: 2, row_m: 4, along: 'z' } }).map((s) => s.at), [[0, 0, -2], [0, 0, 2]]);
  const ring = spotsOf({ at: [0, 0, 0], repeat: { count: 4, ring_m: 2, start: Math.PI / 4 } });
  for (const s of ring) {
    // its +z (yaw 0 faces +z) points at the ring's middle
    const facing = [Math.sin(s.yaw), Math.cos(s.yaw)], toMiddle = [-s.at[0] / 2, -s.at[2] / 2];
    assert.ok(near(facing, toMiddle, 1e-5), `faces the middle from ${s.at}`);
    assert.ok(Math.abs(Math.hypot(s.at[0], s.at[2]) - 2) < 1e-5);
  }
  const s = checkScene({ schema: 'souls-scene/1', name: 'two', what: 'Two tables.', about: 'x', footprint_m: [6, 2], ops: [
    { op: 'place', name: 'table', kind: 'eden:table', in: 'spot', at: [0, 0, 0], repeat: { count: 2, row_m: 3 } },
    { op: 'place', name: 'mug', kind: 'eden:coffee_mug', in: 'table', at: [0, 0.75, 0], repeat: { count: 2, row_m: 0.2 } }] });
  const ops = expandScene(s);
  assert.deepEqual(ops.map((o) => `${o.name}<${o.in}`), ['table-1<spot', 'table-2<spot', 'mug-1-1<table-1', 'mug-1-2<table-1', 'mug-2-1<table-2', 'mug-2-2<table-2']);
});

test('turning and moving: the things on the spot turn about the middle, those in a thing keep its frame', () => {
  const entries = library();
  const s = checkScene({ schema: 'souls-scene/1', name: 'corner', what: 'A corner.', about: 'x', footprint_m: [4, 4], ops: [
    { op: 'place', name: 'table', kind: 'eden:table', in: 'spot', at: [1, 0, 0], yaw: 0.25, title: 'Oak table', aliases: ['table'], what: 'Old.' },
    { op: 'place', name: 'mug', kind: 'eden:coffee_mug', in: 'table', at: [0.1, 0.75, 0], yaw: 1 },
    { op: 'place', name: 'fridge', kind: 'eden:fridge', in: 'spot', at: [0, 0, -1.5] },
    { op: 'place', name: 'pitcher', kind: 'eden:pitcher', in: 'spot', at: [0, 0, 1.5], state: { water: 1000 } }] });
  const ops = sceneOps(s, expandScene(s), { parent: 'g-1', centre: [10_000, 20_000], yaw: Math.PI / 2, suffix: 'ab12', entries });
  // +x of the scene is -z of the world when turned a quarter (yaw: x' = x cos + z sin, z' = -x sin + z cos)
  assert.deepEqual(ops[0].at, [10_000, 0, 19_000]);
  assert.equal(ops[0].yaw, Math.round(((0.25 + Math.PI / 2) * 180_000) / Math.PI));
  assert.equal(ops[0].in, 'g-1');
  assert.deepEqual([ops[1].in, ops[1].at, ops[1].yaw], [1, [100, 750, 0], Math.round((1 * 180_000) / Math.PI)], 'in the table, its own frame');
  assert.deepEqual(ops[0].fields[101], { words: 'scene-corner-ab12-1\ntable' }, 'named scene-<scene>-<suffix>-<n> first');
  assert.deepEqual([ops[0].fields[4], ops[0].fields[106]], [{ words: 'Oak table' }, { words: 'Old.' }]);
  assert.equal(ops[2].fields[29], 3, 'a container placed stocked: each count full');
  assert.equal(ops[3].fields[28], 1000, 'state by its name');
  assert.deepEqual(turnedSize([4, 2], Math.PI / 2), [2, 4]);
  assert.deepEqual(turnedSize([2, 2], Math.PI / 4), [2.83, 2.83]);
});

// A small copy: open ground, a 2 x 1 m bench at 0,-3, a room from x 10 to 20, z -5 to 5, and a plaza (a named place).
const um = (x, y, z) => [x * 1e6, y * 1e6, z * 1e6];
const copied = () => [
  { id: 'w-0', name: 'the world', kind: 'souls:place@x', parent: null },
  { id: 's-0', name: 'ground 0', kind: 'eden:ground@x', parent: 'w-0' },
  { id: 's-1', name: 'plaza', kind: 'eden:place@x', parent: 's-0', outline: [[-40000, 20000], [-20000, 20000], [-20000, 40000], [-40000, 40000]] },
  { id: 's-2', name: 'hall room', kind: 'eden:room@x', parent: 's-0', outline: [[10000, -5000], [20000, -5000], [20000, 5000], [10000, 5000]] },
  { id: 's-3', name: 'bench 3', kind: 'eden:bench@x', parent: 's-0', pos: um(0, 0, -3), solids: [[0, 0, 1000, 500, 0, 0, 450]] },
];

test('a scene is never set in a pond or a river: refused, by the water\'s name, with the nearest dry spot', () => {
  const nodes = [...copied(), { id: 's-20', name: 'Mill Pond', kind: 'eden:pond@x', parent: 's-0', outline: [[30000, 30000], [50000, 30000], [50000, 50000], [30000, 50000]] },
    { id: 's-21', name: 'river', kind: 'eden:river@x', parent: 's-0', line: [[30000, -40000], [30000, -20000], [50000, -20000]], width: 4000 }], space = copySpace(nodes);
  const no = (at) => { try { spotOf(space, nodes, { at }, [8, 8]); } catch (e) { return e; } assert.fail('refused'); };
  for (const [at, water] of [[[40, 40], '"Mill Pond"'], [[27, 40], '"Mill Pond"'], [[34, -30], 'river'], [[31, -19], 'river']]) {
    const e = no(at);
    assert.equal(e.code, 'scene.no-room');
    assert.match(e.message, new RegExp(`: it would stand in the water of ${water}$`));
    assert.equal(spotOf(space, nodes, { at: e.nearest.at }, [8, 8]).parent, 's-0', 'the spot given is dry');
  }
  assert.equal(spotOf(space, nodes, { at: [25, 40] }, [8, 8]).parent, 's-0', 'the shore is dry');
});

test('the footprint: free ground takes it; a thing or a building there refuses it, with the nearest free spot', () => {
  const nodes = copied(), space = copySpace(nodes);
  const ok = spotOf(space, nodes, { at: [0, 6] }, [4, 4]);
  assert.deepEqual([ok.parent, ok.centre, ok.yaw], ['s-0', [0, 6000], 0]);
  const no = (asked, fp) => { try { spotOf(space, nodes, asked, fp); } catch (e) { return e; } assert.fail('refused'); };
  const bench = no({ at: [0, -2] }, [4, 4]);
  assert.equal(bench.code, 'scene.no-room');
  assert.deepEqual(bench.blocked_by.map((b) => b.name), ['bench 3']);
  assert.ok(bench.nearest.at.length === 2 && bench.nearest.distance > 0, 'the nearest free spot of the footprint');
  assert.equal(no({ at: [10, 0] }, [4, 4]).code, 'scene.no-room', 'a building is not open ground');
  // In a room: at its middle, inside its outline; a footprint larger than the room is refused
  const room = spotOf(space, nodes, { in: 'hall room' }, [6, 6]);
  assert.deepEqual([room.parent, room.world], ['s-2', [15, 0]]);
  assert.equal(no({ in: 'hall room' }, [12, 4]).code, 'scene.no-room');
  // soulsimulation/soulsimulation#11656: a point in a room is in the room, at that point, and what does not fit there is refused
  const there = spotOf(space, nodes, { at: [16, 1] }, [4, 4]);
  assert.deepEqual([there.parent, there.centre, there.open], ['s-2', [16_000, 1000], false]);
  assert.match(no({ at: [19, 0] }, [4, 4]).message, /it does not fit inside the room/);
  // of rooms over each other the one on the ground storey, whichever the copy has first; the others are in nobody's way
  const tall = [...nodes, ...[['s-10', 3], ['s-11', 0], ['s-12', -3]].flatMap(([id, y]) => [{ id: `${id}0`, name: 'floor', kind: 'eden:floor@x', parent: 's-0', pos: um(0, y, 0) }, { id, name: 'room', kind: 'eden:room@x', parent: `${id}0`, outline: [[60000, 0], [70000, 0], [70000, 10000], [60000, 10000]] }])];
  assert.equal(spotOf(copySpace(tall), tall, { at: [65, 5] }, [4, 4]).parent, 's-11');
  assert.equal(spotOf(copySpace(tall), tall, { in: 's-10' }, [4, 4]).parent, 's-10');
  const byRoom = tall.map((n) => ({ ...n, ...(/^s-1[012]0$/.test(n.id) ? { pos: um(0, 0, 0) } : /^s-1[012]$/.test(n.id) ? { pos: tall.find((f) => f.id === `${n.id}0`).pos } : {}) }));
  assert.equal(spotOf(copySpace(byRoom), byRoom, { at: [65, 5] }, [4, 4]).parent, 's-11', 'the height may be in the rooms');
  // a middle that is 0 but for the last bit of a number is a point too
  const middle = [...nodes, { id: 's-20', name: 'middle', kind: 'eden:place@x', parent: 's-0', outline: [[-100, 12000], [300, 12000], [-200, 12300]] }];
  assert.equal(spotOf(copySpace(middle), middle, { in: 'middle' }, [1, 1]).parent, 's-0');
  // A named place is not a parent: the ground under its middle
  const plaza = spotOf(space, nodes, { in: 'plaza' }, [6, 6]);
  assert.deepEqual([plaza.parent, plaza.world], ['s-0', [-30, 30]]);
  assert.equal(no({ in: 'bench 3' }, [2, 2]).code, 'scene.where');
  assert.equal(no({ in: 'nothing' }, [2, 2]).code, 'scene.where');
  // Turned a quarter, a long footprint fits where it did not
  assert.equal(no({ in: 'hall room' }, [12, 4]).code, 'scene.no-room');
  assert.equal(spotOf(space, nodes, { in: 'hall room', yaw: Math.PI / 2 }, [9, 4]).parent, 's-2');
});

test('soulsimulation/soulsimulation#8254: the spot free gives, scene place takes, on the same copy', async () => {
  // A house's room whose wall stands 1 cm clear of the nearest free footprint from 0.04,0, and 3 cm into it
  // where `at` gives it, to the decimetre
  const scene = loadScene('games-table'), [w, d] = scene.footprint_m, wall = Math.round((0.04 + Math.ceil(w / 2) - w / 2 - 0.01) * 1000);
  const nodes = [...copied().slice(0, 2), { id: 's-9', name: 'house room', kind: 'eden:room@x', parent: 's-0', outline: [[-30000, -30000], [wall, -30000], [wall, 30000], [-30000, 30000]] }];
  const ask = askOf(nodes), entries = library();
  for (const near of ['0.04,0', '0.04,0.04']) {
    const f = await runSpace('free', [`${w}x${d}`, '--near', near], { home: tmpdir(), ask });
    assert.equal(f.ok, true, JSON.stringify(f));
    const placed = await runScene({ act: 'place', scene: 'games-table', at: f.at, dry: true }, ask, { entries });
    assert.equal(placed.ok, true, `free ${near} gave ${f.at}: ${JSON.stringify(placed).slice(0, 300)}`);
  }
});

test('scene place: one edit, all or none; scene.kind-missing and scene.no-room send nothing', async () => {
  const entries = library(), sent = [];
  let made = []; // the kinds the creator defined in this world
  const ask = async (r) => {
    sent.push(r);
    if (r.op === 'describe') return { ok: true, nodes: made.map((_, i) => ({ id: `k-${i}`, kind: 'souls:kind@1' })) };
    if (r.op === 'fields') { const e = made[Number(r.node.slice(2))]; return { ok: true, fields: { 1: `${e.kind}@1220${'a'.repeat(64)}`, 2: Buffer.from(JSON.stringify(e)).toString('hex') } }; }
    return r.op === 'space' ? { ok: true, nodes: copied() } : { ok: true, names: Object.fromEntries(r.ops.map((o) => [o.name, `id-${o.name}`])) };
  };
  const a = await runScene({ act: 'place', scene: 'games-table', at: [0, 10] }, ask, { entries, suffix: 'cafe' });
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.deepEqual(sent.map((r) => r.op), ['space', 'edit'], 'one edit');
  assert.equal(sent[1].ops.length, expandScene(loadScene('games-table')).length);
  assert.equal(a.things.cards, 'id-1');
  assert.equal(a.in, 's-0');
  sent.length = 0;
  const dry = await runScene({ act: 'place', scene: 'games-table', at: [0, 10], dry: true }, ask, { entries });
  assert.deepEqual([dry.ok, sent.at(-1).op], [true, 'check'], 'check scene place sends nothing');
  sent.length = 0;
  const { 'eden:card_table': _, ...lacking } = entries;
  const missing = await runScene({ act: 'place', scene: 'games-table', at: [0, 10] }, ask, { entries: lacking });
  assert.deepEqual([missing.ok, missing.code, missing.kinds], [false, 'scene.kind-missing', ['eden:card_table']]);
  assert.deepEqual(sent.map((r) => r.op), ['describe'], 'the copy is read for the creator\'s own kinds; nothing sent');
  sent.length = 0;
  made = [entries['eden:card_table']];
  const own = await runScene({ act: 'place', scene: 'games-table', at: [0, 10] }, ask, { entries: lacking });
  assert.deepEqual([own.ok, sent.at(-1).op], [true, 'edit'], `soulsimulation/soulsimulation#10091: a kind the creator made is one the world has: ${JSON.stringify(own).slice(0, 200)}`);
  sent.length = 0;
  const full = await runScene({ act: 'place', scene: 'dance-hall', at: [0, -3] }, ask, { entries });
  assert.deepEqual([full.ok, full.code], [false, 'scene.no-room']);
  assert.ok(full.nearest?.at);
  assert.deepEqual(sent.map((r) => r.op), ['space'], 'no edit');
  const unknown = await runScene({ act: 'place', scene: 'bandstand' }, ask, { entries });
  assert.equal(unknown.code, 'scene.unknown');
  assert.equal(loadScene('Dance hall').name, loadScene('dance-hall').name, 'a name as it is said');
  assert.throws(() => loadScene('../dance-hall'), (e) => e.code === 'scene.unknown');
  const list = await runScene({ act: 'list' });
  assert.deepEqual(list.scenes.map((s) => s.name), SHIPPED);
});

test('a scene file of one\'s own, by its path; a bad one is scene.format, naming what is wrong', () => {
  const dir = mkdtempSync(join(tmpdir(), 'scenes-'));
  const scene = { schema: 'souls-scene/1', name: 'mine', what: 'Mine.', about: 'x', footprint_m: [2, 2], ops: [{ op: 'place', name: 'chair', kind: 'eden:chair', in: 'spot', at: [0, 0, 0] }] };
  writeFileSync(join(dir, 'mine.json'), JSON.stringify(scene));
  assert.equal(loadScene(join(dir, 'mine.json')).name, 'mine');
  const bad = (patch, why) => assert.throws(() => checkScene({ ...scene, ...patch }), (e) => e.code === 'scene.format' && why.test(e.message), String(why));
  bad({ schema: 'souls-named-batch/1' }, /schema/);
  bad({ footprint_m: [2] }, /footprint_m/);
  bad({ ops: [{ ...scene.ops[0], op: 'move' }] }, /place ops/);
  bad({ ops: [{ ...scene.ops[0], in: 'eden-dome/Living' }] }, /in is "spot"/);
  bad({ ops: [{ ...scene.ops[0], repeat: { count: 1, row_m: 1 } }] }, /repeat/);
  bad({ ops: [{ ...scene.ops[0], repeat: { count: 300, row_m: 1 } }] }, /at most 256/);
});

test('the verb: scene list, scene place, check scene place', () => {
  assert.ok(VERBS.includes('scene'));
  assert.deepEqual(sceneArgs(['list']), { act: 'list' });
  assert.deepEqual(sceneArgs(['place', 'cafe-corner', '--at', '3,-4', '--yaw', '1.5']), { act: 'place', scene: 'cafe-corner', dry: false, at: [3, -4], yaw: 1.5 });
  assert.deepEqual(requestOf(['check', 'scene', 'place', 'stage', '--in', 'hall']).scene, { act: 'place', scene: 'stage', dry: true, in: 'hall' });
  for (const w of [['place', 'stage'], ['place', 'stage', '--at', '1,2', '--in', 'hall'], ['place', '--at', '1,2'], ['place', 'stage', '--at', '1,2,3'], ['drop', 'stage']]) {
    assert.throws(() => sceneArgs(w), (e) => e.code === 'usage', w.join(' '));
  }
});

// souls#6580: a god's own scene. A copy with a table (a mug on it), a chair beside it turned, a lamp in the table's
// slot, and a Soul sitting on the chair, on open ground away from the middle.
const Q = 2 ** 30, rotOf = (yaw) => [Math.round(Math.cos(yaw / 2) * Q), 0, Math.round(Math.sin(yaw / 2) * Q), 0];
const mine = () => [
  ...copied(),
  { id: 't-1', name: 'Oak table', kind: 'eden:table@x', parent: 's-0', pos: um(30, 0.02, -20), rot: rotOf(0.3), solids: [[0, 0, 800, 500, 0, 0, 750]], slots: [[1, 300, 750, 0, 90_000]] },
  { id: 't-2', name: 'mug 2', kind: 'eden:coffee_mug@x', parent: 't-1', pos: um(0.1, 0.75, 0.05), rot: rotOf(1) },
  { id: 't-3', name: 'desk lamp 3', kind: 'eden:desk_lamp@x', parent: 't-1', slot: 1, pos: um(0.1, 0, 0) },
  { id: 't-4', name: 'chair 4', kind: 'eden:chair@x', parent: 's-0', pos: um(31.5, 0.02, -19), rot: rotOf(-1.2), solids: [[0, 0, 250, 250, 0, 0, 900]], aliases: ['scene-old-ab12-3', 'the red chair'] },
  { id: 'b-1', name: 'Ada', kind: 'souls:body@x', parent: 't-4', soul: 's_ada', pos: um(0, 0.45, 0) },
  { id: 'b-2', name: 'cup 9', kind: 'eden:coffee_mug@x', parent: 'b-1', pos: um(0.2, 1, 0) },
];
const WORDS_OF = { 't-1': { 4: 'Oak table', 106: 'Old and round.', 109: 'eat at it\nplay cards' }, 't-4': { 101: 'scene-old-ab12-3\nthe red chair' } };
/** The daemon's answers on that copy: space, fields, and an edit that names each placed thing. */
const askOf = (nodes, sent = []) => async (r) => {
  sent.push(r);
  if (r.op === 'space') return { ok: true, nodes };
  if (r.op === 'fields') return { ok: true, id: r.node, fields: {}, ...(WORDS_OF[r.node] ? { words: WORDS_OF[r.node] } : {}) };
  return { ok: true, names: Object.fromEntries(r.ops.map((o) => [o.name, `id-${o.name}`])) };
};
/** Each thing's pose in the world's plan from a copy's node (ground at the origin): [x, y, z] m and yaw. */
const worldOf = (nodes, id) => {
  const space = copySpace(nodes), p = space.planOf(id), n = nodes.find((m) => m.id === id);
  return { xz: space.toLocal('s-0', p.centre).map((v) => v / 1000), yaw: p.yaw, y: n.pos[1] / 1e6 };
};

test('A1 scene save, then scene place elsewhere: the same things in the same relative poses; no Soul, nothing a Soul holds', async () => {
  const home = mkdtempSync(join(tmpdir(), 'scenes-home-')), dir = join(home, 'scenes'), entries = library(), sent = [];
  const saved = await runScene({ act: 'save', name: 'tea-corner', around: ['t-1', 'chair 4'], what: 'A table for tea, a chair by it.' }, askOf(mine(), sent), { mine: dir });
  assert.equal(saved.ok, true, JSON.stringify(saved));
  assert.deepEqual(sent.map((r) => r.op), ['space', 'fields', 'fields', 'fields', 'fields'], 'read only: nothing sent');
  assert.deepEqual([saved.saved, saved.kinds, saved.file], [4, ['eden:chair', 'eden:coffee_mug', 'eden:desk_lamp', 'eden:table'], join(dir, 'tea-corner.json')]);
  assert.match(saved.place, /god scene place tea-corner --at <x,z>$/);
  const scene = loadScene('tea-corner', [dir, SCENES_DIR]);
  assert.deepEqual(scene.ops.map((o) => [o.name, o.kind, o.in]), [['table-1', 'eden:table', 'spot'], ['coffee_mug-1', 'eden:coffee_mug', 'table-1'], ['desk_lamp-1', 'eden:desk_lamp', 'table-1'], ['chair-1', 'eden:chair', 'spot']]);
  const [table, mug, lamp, chair] = scene.ops;
  assert.deepEqual([table.title, table.what, table.uses], ['Oak table', 'Old and round.', ['eat at it', 'play cards']], 'its words');
  assert.deepEqual(chair.aliases, ['the red chair'], 'a placing\'s own name is not kept');
  assert.ok(scene.ops.every((o) => o.state === undefined && o.fields === undefined), 'no state');
  assert.ok(Math.hypot(table.at[0], table.at[2]) < 3 && Math.hypot(chair.at[0], chair.at[2]) < 3, 'relative to the middle, not the world');
  assert.deepEqual([mug.at, mug.yaw], [[0.1, 0.75, 0.05], 1], 'in the table: its pose in the table');
  assert.ok(near(lamp.at, [0.3, 0.75, -0.1], 1e-3) && Math.abs(lamp.yaw - Math.PI / 2) < 1e-6, 'in a slot: the slot\'s point and turn, then its own');
  assert.ok(scene.footprint_m.every((v) => v > 1 && v < 4), `footprint ${scene.footprint_m}`);

  // Placed elsewhere: each pair keeps its distance and turn
  const placedSent = [];
  const a = await runScene({ act: 'place', scene: 'tea-corner', at: [-20, 12] }, askOf(copied(), placedSent), { entries, mine: dir, suffix: 'cd34' });
  assert.equal(a.ok, true, JSON.stringify(a));
  const edit = placedSent.at(-1).ops;
  assert.equal(edit.length, 4);
  const was = { table: worldOf(mine(), 't-1'), chair: worldOf(mine(), 't-4') };
  const at = (o) => [o.at[0] / 1000, o.at[2] / 1000], yawOf = (o) => (o.yaw / 180_000) * Math.PI;
  const d0 = [was.chair.xz[0] - was.table.xz[0], was.chair.xz[1] - was.table.xz[1]];
  const [tOp, , , cOp] = edit;
  // The table's and the chair's origins (their solids are centred), and their turns
  const d1 = [at(cOp)[0] - at(tOp)[0], at(cOp)[1] - at(tOp)[1]];
  assert.ok(near(d1, d0, 2e-3), `the chair from the table: ${d1} against ${d0}`);
  const turn = (r) => ((r % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  assert.ok(Math.abs(turn(yawOf(cOp) - yawOf(tOp)) - turn(was.chair.yaw - was.table.yaw)) < 1e-3, 'the same turn between them');
  assert.deepEqual([tOp.at[1], cOp.at[1]], [0, 0], 'on the floor where they stood');
  assert.deepEqual([edit[1].in, edit[1].at], [1, [100, 750, 50]], 'the mug in the table, where it was');
  assert.equal(edit[3].fields[101].words, 'scene-tea-corner-cd34-4\nthe red chair');
});

test('A3 scene list: the saved and the shipped, marked; a saved one by a shipped one\'s name wins', async () => {
  const home = mkdtempSync(join(tmpdir(), 'scenes-home-')), dir = join(home, 'scenes');
  const ask = askOf(mine());
  assert.equal((await runScene({ act: 'save', name: 'stage', around: ['t-4'], what: 'Just a chair.' }, ask, { mine: dir })).over_shipped, true);
  assert.equal((await runScene({ act: 'save', name: 'nook', around: ['t-1'], what: 'A table.' }, ask, { mine: dir })).replaced, undefined);
  assert.equal((await runScene({ act: 'save', name: 'nook', around: ['t-1'], what: 'A table again.' }, ask, { mine: dir })).replaced, true);
  const list = await runScene({ act: 'list' }, null, { mine: dir });
  assert.deepEqual(list.scenes.map((s) => [s.name, s.from, s.over_shipped ?? s.hidden_by ?? null]),
    [['nook', 'saved', null], ['stage', 'saved', true], ...SHIPPED.map((n) => [n, 'shipped', n === 'stage' ? 'saved' : null])]);
  assert.deepEqual(loadScene('stage', [dir, SCENES_DIR]).ops.map((o) => o.kind), ['eden:chair'], 'the saved one wins');
  // Refused, nothing written: a Soul, nothing by that name, things on two floors
  const no = async (around, re) => { const r = await runScene({ act: 'save', name: 'x', around, what: 'x' }, ask, { mine: dir }); assert.equal(r.code, 'scene.around', JSON.stringify(r)); assert.match(r.detail, re); };
  await no(['b-1'], /a Soul/);
  await no(['hall room'], /eden:room/);
  await no(['nothing-here'], /nothing here/);
  await no(['t-4', 't-2', 'bench 3', 's-1'], /eden:place/);
  assert.deepEqual(readdirSync(dir).sort(), ['nook.json', 'stage.json']);
  const both = await runScene({ act: 'save', name: 'two', around: ['t-1', 't-2', 'bench 3'], what: 'x' }, ask, { mine: dir });
  assert.equal(both.saved, 4, 'a named thing in another named thing comes with it');
  assert.deepEqual([sceneArgs(['save', 'nook', '--around', 't-1', '7', '--what', 'A nook.']), sceneArgs(['save', 'nook', '--what', 'A.', '--around', 't-1'])],
    [{ act: 'save', name: 'nook', around: ['t-1', '7'], what: 'A nook.' }, { act: 'save', name: 'nook', around: ['t-1'], what: 'A.' }]);
  for (const w of [['save', 'nook', '--around', 't-1'], ['save', 'nook', '--what', 'x'], ['save', 'Nook', '--around', 't-1', '--what', 'x'], ['save', '--around', 't-1', '--what', 'x']]) {
    assert.throws(() => sceneArgs(w), (e) => e.code === 'usage', w.join(' '));
  }
  assert.throws(() => sceneArgs(['save', 'nook', '--around', 't-1', '--what', 'x'], true), (e) => e.code === 'usage', 'check scene save');
});

// soulsimulation/soulsimulation#8149: a street of copies along a path. The small copy with a footpath along z = 20 m,
// from x -15 to 15, 1 m to its edge each side.
const street = () => [...copied(), { id: 'p-5', name: 'footpath', kind: 'eden:footpath@1', parent: 's-0', pos: [0, 0, 0], line: [[-15000, 20000], [15000, 20000]], outline: [[-15000, 21000], [15000, 21000], [15000, 19000], [-15000, 19000]] }];
const named = (r) => ({ ok: true, sequence: 7, names: Object.fromEntries(r.ops.map((o) => [o.name, `id-${o.name}`])) });

test('A1 four market stalls along a path in one call: one edit, each copy facing the path, evenly spread', async () => {
  const entries = library(), sent = [], stall = expandScene(loadScene('market-stall'));
  const ask = async (r) => { sent.push(r); return r.op === 'space' ? { ok: true, nodes: street() } : named(r); };
  const a = await runScene({ act: 'place', scene: 'market-stall', along: 'footpath', count: 4 }, ask, { entries, suffix: 'ab12' });
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.deepEqual(sent.map((r) => r.op), ['space', 'edit'], 'one call, one edit');
  assert.equal(sent[1].ops.length, 4 * stall.length);
  assert.deepEqual([a.count, a.edits, a.placed, a.along, a.sides], [4, 1, 4 * stall.length, 'p-5', ['left']]);
  assert.equal(a.undo, 'one undo takes the whole street back');
  // Left of the line (it runs toward +x, east): the -z side (north), the footprint's half depth past the edge and the gap
  assert.deepEqual(a.copies.map((c) => c.at), [[-11.25, 16.75], [-3.75, 16.75], [3.75, 16.75], [11.25, 16.75]]);
  // Facing kept: each copy's front (+z) faces the path, the stall behind its middle, away from it
  const stalls = sent[1].ops.filter((o) => o.kind === 'eden:market_stall');
  assert.equal(stalls.length, 4);
  for (const [k, o] of stalls.entries()) {
    assert.equal(o.yaw, 0, 'its front faces the path');
    assert.deepEqual([o.at[0], o.at[2]], [[-11250, -3750, 3750, 11250][k], 16450]);
  }
  // Every copy its own names, and the things of each by their scene names
  assert.equal(new Set(sent[1].ops.map((o) => o.name)).size, sent[1].ops.length);
  assert.ok(sent[1].ops.every((o) => typeof o.in !== 'number' || o.in < o.name), 'a thing in another names an earlier op of its edit');
  assert.equal(a.copies[2].things.stall, `id-${2 * stall.length + 1}`);
  assert.ok(sent[1].ops[0].fields[101].words.startsWith('scene-market-stall-ab12-1-1'), 'a copy\'s things named scene-<scene>-<suffix>-<copy>-<n>');
  // Right of the line, and both sides: n on each
  const right = await runScene({ act: 'place', scene: 'market-stall', along: 'p-5', count: 2, side: 'right' }, ask, { entries });
  assert.deepEqual([right.copies.map((c) => c.at), right.copies.map((c) => c.yaw)], [[[-7.5, 23.25], [7.5, 23.25]], [3.14, 3.14]]);
  const both = await runScene({ act: 'place', scene: 'market-stall', along: [[-15, 20], [15, 20]], count: 4, side: 'both' }, ask, { entries });
  assert.deepEqual([both.ok, both.count, both.sides, both.along], [true, 8, ['left', 'right'], 'line']);
});

test('A1 a refusal names the copy: the footprint check here, and the world\'s refusal of one operation', async () => {
  const entries = library(), sent = [];
  // A bench where the third stall would stand
  const nodes = [...street(), { id: 's-9', name: 'bench 9', kind: 'eden:bench@x', parent: 's-0', pos: um(3.75, 0, 17), solids: [[0, 0, 1000, 500, 0, 0, 450]] }];
  let world = named;
  const ask = async (r) => { sent.push(r); return r.op === 'space' ? { ok: true, nodes } : world(r); };
  const no = await runScene({ act: 'place', scene: 'market-stall', along: 'footpath', count: 4, side: 'left' }, ask, { entries });
  assert.deepEqual([no.ok, no.code, no.copy], [false, 'scene.no-room', 3], JSON.stringify(no));
  assert.match(no.detail, /^copy 3 of 4 \(left side, at 3\.75,16\.75\): /);
  assert.deepEqual(sent.map((r) => r.op), ['space'], 'nothing sent');
  // No side asked: the left is not free, so the right
  const other = await runScene({ act: 'place', scene: 'market-stall', along: 'footpath', count: 4 }, ask, { entries });
  assert.deepEqual([other.ok, other.sides], [true, ['right']]);
  // The world refuses one operation of the edit (0-based `op`): its copy is named, and nothing else went in
  sent.length = 0;
  world = (r) => (r.op === 'edit' ? { ok: false, code: 'edit.would-bury', detail: 'a Soul stands there', op: 13 } : named(r));
  const buried = await runScene({ act: 'place', scene: 'market-stall', along: 'footpath', count: 4, side: 'right' }, ask, { entries });
  assert.deepEqual([buried.ok, buried.code, buried.copy, buried.edit, buried.sent], [false, 'edit.would-bury', 3, 1, 0]);
  assert.match(buried.detail, /^copy 3 of 4 \(right side, at 3\.75,23\.25\): a Soul stands there/);
  // Too many for the path: the copies would overlap
  const crowded = await runScene({ act: 'place', scene: 'market-stall', along: 'footpath', count: 8, side: 'right' }, ask, { entries });
  assert.deepEqual([crowded.ok, crowded.code], [false, 'scene.no-room']);
  assert.match(crowded.detail, /8 copies 5 m wide do not fit along a line 30 m long/);
  assert.throws(() => alongSpots([[0, 0], [0, 0]], 0, 2, 1, [2, 2]), (e) => e.code === 'scene.where');
  const lost = await runScene({ act: 'place', scene: 'market-stall', along: 'the high street', count: 2 }, ask, { entries });
  assert.equal(lost.code, 'scene.where');
});

test('over 256 operations the copies split into edits of at most 256, a copy never split, all checked before any is sent', async () => {
  const entries = library(), sent = [], square = expandScene(loadScene('town-square')).length;
  let checks = (r) => named(r);
  const ask = async (r) => { sent.push(r); return r.op === 'space' ? { ok: true, nodes: copied() } : r.op === 'check' ? checks(r) : r.op === 'as-one' ? { ok: true } : named(r); };
  const a = await runScene({ act: 'place', scene: 'town-square', along: [[100, 100], [700, 100]], count: 32, side: 'both' }, ask, { entries });
  assert.equal(a.ok, true, JSON.stringify(a).slice(0, 400));
  const per = Math.floor(256 / square), copies = 64, want = Math.ceil(copies / per);
  assert.deepEqual(sent.map((r) => r.op), ['space', ...Array(want).fill('check'), ...Array(want).fill('edit'), 'as-one']);
  assert.deepEqual([sent.at(-1).what, sent.at(-1).sequences.length], ['a street of 64 times town-square', want]);
  const edits = sent.filter((r) => r.op === 'edit');
  assert.ok(edits.every((e) => e.ops.length <= 256 && e.ops.length % square === 0), 'whole copies, at most 256 an edit');
  assert.equal(edits.reduce((n, e) => n + e.ops.length, 0), copies * square);
  assert.deepEqual([a.edits, a.count, a.copies.length], [want, copies, copies]);
  assert.equal(a.undo, 'one undo takes the whole street back');
  // a daemon from before keeps them apart (soulsimulation/soulsimulation#12198)
  const old = await runScene({ act: 'place', scene: 'town-square', along: [[100, 100], [700, 100]], count: 32, side: 'both' }, async (r) => (r.op === 'as-one' ? { ok: false, code: 'unknown-op' } : ask(r)), { entries });
  assert.equal(old.undo, `${want} edits of at most 256 operations: one undo takes back one edit, ${want} undos the whole street`);
  // one edit of the street refused, or never answered, after two went in: the first undo takes both, or the list says what stands
  const cut = async (code) => { const asked = []; let n = 0; const r = await runScene({ act: 'place', scene: 'town-square', along: [[100, 100], [700, 100]], count: 32, side: 'both' }, async (q) => { asked.push(q.op); return q.op === 'edit' && ++n === 3 ? { ok: false, code, detail: 'no' } : ask(q); }, { entries }); return [r.undo, asked.includes('as-one')]; };
  assert.deepEqual(await cut('edit.overlaps-thing'), ['2 edits went in before this one: one undo takes back all of them', true]);
  assert.deepEqual(await cut('edit.unanswered'), ['2 edits went in before this one: nobody knows whether this one did too, `undo --list` shows which stand, each to be taken back by its number', false]);
  assert.equal(a.copies[per].things.fountain, 'id-1', 'the first copy of the second edit');
  // soulsimulation/soulsimulation#9928: what the world changed of any of the edits is said once
  let k = 0;
  const changed = await runScene({ act: 'place', scene: 'town-square', along: [[100, 100], [700, 100]], count: 32, side: 'both' }, async (r) => ({ ...await ask(r), ...(r.op === 'edit' && k++ < 2 ? { note: '99 becomes 6' } : {}) }), { entries });
  assert.deepEqual([k > 1, changed.note, 'note' in a], [true, '99 becomes 6', false]);
  // soulsimulation/soulsimulation#11583: and where its things stand, of every edit, as one edit alone says it
  const across = await runScene({ act: 'place', scene: 'town-square', along: [[100, 100], [700, 100]], count: 32, side: 'both' }, async (r) => ({ ...await ask(r), ...(r.op === 'edit' ? { crosses: [{ id: 'id-1' }], crosses_more: 2 } : {}) }), { entries });
  assert.deepEqual([across.crosses?.length, across.crosses_more, 'crosses' in a], [want, 2 * want, false]);
  // One check refused: nothing is sent, and its copy is named
  sent.length = 0;
  checks = (r) => (r.ops.length < per * square ? { ok: false, code: 'edit.would-bury', op: square } : named(r));
  const no = await runScene({ act: 'place', scene: 'town-square', along: [[100, 100], [700, 100]], count: 32, side: 'both' }, ask, { entries });
  assert.deepEqual([no.ok, no.code, no.edit, no.copy, no.sent], [false, 'edit.would-bury', want, (want - 1) * per + 2, 0]);
  assert.ok(!sent.some((r) => r.op === 'edit'), 'nothing sent');
  // The packing itself
  const packed = streetEdits([1, 2, 3].map((copy) => ({ copy, ops: Array.from({ length: 100 }, (_, i) => ({ op: 'place', name: i + 1, in: i ? 1 : 'g' })) })));
  assert.deepEqual(packed.map((e) => [e.ops.length, e.copies.map((c) => [c.copy, c.from, c.to])]), [[200, [[1, 0, 99], [2, 100, 199]]], [100, [[3, 0, 99]]]]);
  assert.deepEqual([packed[0].ops[100].name, packed[0].ops[101].in, packed[0].ops[100].in], [101, 101, 'g']);
});

test('the verb: scene place --along --count --side', () => {
  assert.deepEqual(sceneArgs(['place', 'market-stall', '--along', 'p-5', '--count', '4']), { act: 'place', scene: 'market-stall', dry: false, along: 'p-5', count: 4 });
  assert.deepEqual(requestOf(['check', 'scene', 'place', 'market-stall', '--along', '[[0,0],[30,0]]', '--count', '4', '--side', 'both']).scene,
    { act: 'place', scene: 'market-stall', dry: true, along: [[0, 0], [30, 0]], count: 4, side: 'both' });
  for (const w of [['place', 'stall', '--along', 'p-5'], ['place', 'stall', '--count', '4'], ['place', 'stall', '--along', 'p-5', '--count', '0'], ['place', 'stall', '--along', 'p-5', '--count', '33'],
    ['place', 'stall', '--along', 'p-5', '--count', '2', '--side', 'up'], ['place', 'stall', '--along', 'p-5', '--count', '2', '--yaw', '1'], ['place', 'stall', '--along', 'p-5', '--count', '2', '--at', '1,2'],
    ['place', 'stall', '--along', '[[0,0]]', '--count', '2'], ['place', 'stall', '--along', '[[0,0],[1,x]]', '--count', '2']]) {
    assert.throws(() => sceneArgs(w), (e) => e.code === 'usage', w.join(' '));
  }
});

test('a building marked furnish is furnished once it stands, the next edit of the same call; its file says so', async () => {
  const entries = library(), sent = [];
  let early = 2;
  const ask = async (r) => {
    sent.push(r);
    if (r.op === 'space') return { ok: true, nodes: street() };
    if (r.world?.verb === 'furnish') return early-- > 0 ? { ok: false, code: 'furnish.no-rooms', detail: 'not yet' } : { ok: true, sequence: 9, says: 'furnished: 6 pieces' };
    return named(r);
  };
  const a = await runScene({ act: 'place', scene: 'cottage', along: 'footpath', count: 2 }, ask, { entries });
  assert.equal(a.ok, true, JSON.stringify(a));
  const furnishes = sent.filter((r) => r.world?.verb === 'furnish');
  assert.equal(furnishes.length, 4, 'retried while its rooms reach the copy');
  assert.deepEqual(a.furnished.map((f) => [f.copy, f.name, f.thing, f.ok]), [[1, 'cottage', 'id-1', true], [2, 'cottage', 'id-6', true]]);
  assert.deepEqual(furnishes.at(-1).world, { verb: 'furnish', ref: 'id-6' }, 'its own style');
  assert.equal(a.edits, 3);
  assert.match(a.undo, /1 edit of at most 256 operations and 2 furnishings: one undo takes back one edit, 3 undos the whole street/);
  // furnished, its answer no longer says that its rooms are empty; not furnished, it does
  const put = async (ok) => runScene({ act: 'place', scene: 'cafe', at: [0, 40] }, async (r) => (r.op === 'space' ? { ok: true, nodes: street() } : r.world?.verb === 'furnish' ? (ok ? { ok: true, says: 'done' } : { ok: false, code: 'furnish.none', detail: 'no room' }) : { ...named(r), furnish: 'its rooms are empty' }), { entries });
  assert.deepEqual([(await put(true)).furnish, (await put(false)).furnish], [undefined, 'its rooms are empty']);
  // of two houses only one is marked: the other's rooms are empty still, and it alone is named
  const two = loadScene('cottage'), house = two.ops.find((o) => o.furnish), { furnish: _, ...bare } = house, mine = mkdtempSync(join(tmpdir(), 'scene-two-'));
  writeFileSync(join(mine, 'two.json'), JSON.stringify({ ...two, name: 'two', footprint_m: [60, 60], ops: [{ ...house, at: [-14, 0, 0] }, { ...bare, name: 'other', at: [14, 0, 0] }] }));
  const mixed = await runScene({ act: 'place', scene: 'two', at: [0, 40] }, async (r) => (r.op === 'space' ? { ok: true, nodes: street() } : r.world ? { ok: true, says: 'done' } : { ...named(r), furnish: 'the rooms of 2 buildings are empty' }), { entries, mine });
  assert.equal(mixed.furnish, `its rooms are empty: \`furnish ${mixed.things.other}\` puts in what belongs there`);
  const one = loadScene('cottage');
  // soulsimulation/soulsimulation#11592: one limit for them all: the houses not come to are left out
  let clock = 0; // the test's own: each house takes 30 ms of it
  const slow = await furnishAfter([1, 2, 3].map((n) => ({ name: n, thing: `id-${n}` })), async () => { clock += 30; return { ok: true }; }, { all: 40, now: () => clock });
  assert.deepEqual(slow.map((f) => f.thing), ['id-1', 'id-2']);
  const bad = (patch) => assert.throws(() => checkScene({ ...one, ops: [{ ...one.ops[0], ...patch }, ...one.ops.slice(1)] }), (e) => e.code === 'scene.format' && /furnish/.test(e.message));
  bad({ furnish: 'No Style!' });
  bad({ furnish: true, repeat: { count: 2, row_m: 9 } });
});

const M = 1_000_000;
/** What the daemon stands `ops` at on the ground `s-0` whose height is `lift`, and the things of them wholly under it. */
function stoodOn(ops, lift, entries) {
  const out = groundedOps(ops, { ground: 's-0', lift });
  assert.notEqual(out.ok, false, JSON.stringify(out));
  const list = out.ops.map(({ atUm, ...o }) => ({ ...o, at: atUm ?? o.at.map((v) => v * 1000) }));
  return { list, under: underGround(list, { ground: 's-0', lift, entryOf: (k) => entries[k], rowOf: () => undefined, nodes: () => [] }) };
}

test('soulsimulation/soulsimulation#9634: every shipped scene on a hillside, a level hill and a hollow stands on the ground, nothing under it; stood level at its middle some would be', () => {
  const entries = library(), slope = (x) => 40 * M + Math.round(x * 0.3), hill = () => 40 * M, hollow = (x, z) => (Math.hypot(x, z) < 4 * M ? -2 * M : 0);
  let level = 0;
  for (const name of SHIPPED) {
    const scene = loadScene(name), ops = sceneOps(scene, expandScene(scene), { parent: 's-0', centre: [0, 0], yaw: 0.4, suffix: 'aa', entries });
    for (const lift of [slope, hill, hollow]) {
      const { list, under } = stoodOn(ops, lift, entries);
      assert.deepEqual(under.things, [], name);
      for (const [i, o] of list.entries()) if (o.in === 's-0') assert.equal(o.at[1], lift(o.at[0], o.at[2]), `${name}: thing ${i + 1} on the ground under it`);
        else assert.deepEqual(o.at, ops[i].at.map((v) => v * 1000), `${name}: thing ${i + 1} where it is in its thing`);
    }
    level += underGround(ops.map((o) => ({ ...o, at: [o.at[0] * 1000, o.at[1] * 1000 + (o.in === 's-0' ? slope(0) : 0), o.at[2] * 1000] })), { ground: 's-0', lift: slope, entryOf: (k) => entries[k], rowOf: () => undefined, nodes: () => [] }).things.length;
  }
  assert.ok(level > 0, 'the whole scene at its middle\'s height buries its uphill side');
});

test('soulsimulation/soulsimulation#9634: scene save keeps heights over the ground under each thing, so what was saved on one slope stands on another; in a room, on its floor', async () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'scenes-home-')), 'scenes'), entries = library(), slope = (x) => Math.round(x / 5), asked = [];
  // the table and the chair on a slope, and a lamp 1.8 m over it
  const nodes = [...mine().filter((n) => !n.id.startsWith('b-')), { id: 't-9', name: 'lantern', kind: 'eden:desk_lamp@x', parent: 's-0', pos: um(29, 0, -20) }]
    .map((n) => (n.parent === 's-0' && /^t-/.test(n.id) ? { ...n, pos: [n.pos[0], slope(n.pos[0]) + (n.id === 't-9' ? 1.8 * M : 0), n.pos[2]] } : n));
  const daemon = askOf(nodes.map((n) => (/^t-/.test(n.id) && n.parent === 's-0' ? { ...n, over: n.pos[1] - slope(n.pos[0]) } : n)), asked);
  const saved = await runScene({ act: 'save', name: 'hillside', around: ['t-1', 't-4', 't-9'], what: 'Tea on a hill.' }, daemon, { mine: dir });
  assert.equal(saved.ok, true, JSON.stringify(saved));
  assert.deepEqual(asked[0], { op: 'space', over: true, written: true });
  const tops = loadScene('hillside', [dir]).ops.filter((o) => o.in === 'spot');
  assert.deepEqual(tops.map((o) => [o.kind, o.at[1]]), [['eden:table', 0], ['eden:chair', 0], ['eden:desk_lamp', 1.8]]);

  const placed = async (where) => { const sent = []; const a = await runScene({ act: 'place', scene: 'hillside', ...where }, askOf(copied(), sent), { entries, mine: dir, suffix: 'ee' }); assert.equal(a.ok, true, JSON.stringify(a)); return stoodOn(sent.at(-1).ops, (x, z) => Math.round(z / 4), entries).list; };
  const hill = (await placed({ at: [-20, 12] })).filter((o) => o.in === 's-0');
  assert.deepEqual(hill.map((o) => o.at[1] - Math.round(o.at[2] / 4)), [0, 0, 1.8 * M]);
  const indoors = (await placed({ in: 'hall room' })).filter((o) => o.in === 's-2');
  assert.deepEqual(indoors.map((o) => o.at[1]), [0, 0, 1.8 * M], 'over the room\'s floor');
});

test('soulsimulation/soulsimulation#9634: a set saved on a deck 3 m up is saved from its lowest thing, a lamp hung over it as far over it; one with a thing sunk into the ground as it stands', async () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'scenes-home-')), 'scenes'), nodes = [...mine().filter((n) => !n.id.startsWith('b-')), { id: 't-9', name: 'lantern', kind: 'eden:desk_lamp@x', parent: 's-0', pos: um(29, 0, -20) }];
  const heights = async (name, over, y = over) => {
    const up = nodes.map((n) => (n.id in over ? { ...n, pos: [n.pos[0], y[n.id] * M, n.pos[2]], over: over[n.id] * M } : n));
    const a = await runScene({ act: 'save', name, around: ['t-1', 't-4', 't-9'], what: 'Tea.' }, askOf(up, []), { mine: dir });
    assert.equal(a.ok, true, JSON.stringify(a));
    return loadScene(name, [dir]).ops.filter((o) => o.in === 'spot').map((o) => o.at[1]);
  };
  assert.deepEqual(await heights('on-a-deck', { 't-1': 3, 't-4': 3, 't-9': 4.8 }), [0, 0, 1.8]);
  assert.deepEqual(await heights('on-a-lawn', { 't-1': 0, 't-4': 0, 't-9': 1.8 }), [0, 0, 1.8], 'the lamp hangs as it did');
  assert.deepEqual(await heights('sunk', { 't-1': -0.2, 't-4': 0, 't-9': 1.8 }), [-0.2, 0, 1.8]);
  const level = { 't-1': 3, 't-4': 3, 't-9': 4.8 };
  assert.deepEqual(await heights('on-a-deck-over-a-slope', { 't-1': 1, 't-4': 0.5, 't-9': 1.8 }, level), [0, 0, 1.8], 'level as it stood');
  assert.deepEqual(await heights('from-the-bank-over-a-pond', { 't-1': 0, 't-4': 1.5, 't-9': 3.3 }, level), [0, 0, 1.8], 'level as it stood');
});

test('soulsimulation/soulsimulation#9634: a street whose copy runs off the ground is refused by its copy, nothing sent', async () => {
  const entries = library(), sent = [];
  const daemon = askOf(copied(), sent), ask = async (r) => { if (r.op !== 'edit') return daemon(r); sent.push(r); const g = groundedOps(r.ops, { ground: 's-0', lift: (x) => (x > 20 * M ? null : 0) }); return g.ok === false ? g : { ok: true, names: {} }; };
  const a = await runScene({ act: 'place', scene: 'market-stall', along: [[-60, 60], [40, 60]], count: 4 }, ask, { entries });
  assert.deepEqual([a.ok, a.code, a.copy], [false, 'place.off-the-ground', 4], JSON.stringify(a).slice(0, 300));
});

// soulsimulation/soulsimulation#10890: a saved thing keeps its look
test('a saved scene keeps each thing\'s colours and size, placed alone and along a street: a size goes as a set in the edit that places its thing', async () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'scenes-home-')), 'scenes'), entries = library(), base = askOf(mine());
  const FIELDS = { 't-1': { 23: 1_500_000, 145: [['tint:whole', 0xcc2211]], 175: [60, 20], 144: 1 }, 't-4': { 23: 1_000_000, 175: [] } };
  const saved = await runScene({ act: 'save', name: 'big-tea', around: ['t-1', 't-4'], what: 'A large red table.' }, async (r) => (r.op === 'describe' ? { ok: true, nodes: [], kinds: {} } : r.op === 'fields' ? { ...await base(r), fields: FIELDS[r.node] ?? {} } : base(r)), { mine: dir });
  assert.equal(saved.ok, true, JSON.stringify(saved));
  const scene = loadScene('big-tea', [dir, SCENES_DIR]), of = (k) => scene.ops.find((o) => o.name === k).fields;
  assert.deepEqual([of('table-1'), of('chair-1')], [{ 23: 1_500_000, 145: [['tint:whole', 0xcc2211]], 175: [60, 20] }, undefined], 'its colours, its wear and its size, no owner\'s mark; a kind\'s own size is not said');
  const sent = [], one = await runScene({ act: 'place', scene: 'big-tea', at: [-20, 12] }, askOf(copied(), sent), { entries, mine: dir, suffix: 'cd34' });
  assert.equal(one.ok, true, JSON.stringify(one));
  const ops = sent.at(-1).ops, table = ops.find((o) => o.kind === 'eden:table');
  assert.deepEqual(ops.filter((o) => o.op === 'set'), [{ op: 'set', node: table.name, field: 23, value: 1_500_000 }]);
  assert.deepEqual([table.fields[23], table.fields[145], table.fields[175]], [undefined, [['tint:whole', 0xcc2211]], [60, 20]]);
  assert.match(Buffer.from(table.fields[1].hex, 'hex').toString(), /^e_[0-9a-f]{8}$/, 'it says it was brought');
  assert.deepEqual(Object.keys(one.things), scene.ops.map((o) => o.name), 'the answer names the things, not the sets');
  sent.length = 0;
  const row = await runScene({ act: 'place', scene: 'big-tea', along: 'p-5', count: 3 }, async (r) => { sent.push(r); return r.op === 'space' ? { ok: true, nodes: street() } : named(r); }, { entries, mine: dir, suffix: 'ab12' });
  assert.equal(row.ok, true, JSON.stringify(row));
  const all = sent.at(-1).ops, tables = all.filter((o) => o.kind === 'eden:table');
  assert.deepEqual(all.filter((o) => o.op === 'set').map((o) => o.node), tables.map((o) => o.name), 'each copy\'s own table');
  assert.equal(new Set(tables.map((o) => o.fields[1].hex)).size, 3);
  assert.equal(saved.without_size, undefined);
  // the same table of a kind the creator made: at its kind's own size, and the answer says so
  const S = 'ab'.repeat(16), full = `mine:table@1220${'c'.repeat(64)}`, record = Buffer.from('{"kind":"mine:table"}').toString('hex');
  const of2 = mine().map((n) => (n.id === 't-1' ? { ...n, kind: 'mine:table' } : n));
  const own = await runScene({ act: 'save', name: 'own-tea', around: ['t-1', 't-4'], what: 'A large table of mine.' }, async (r) => {
    if (r.op === 'describe') return { ok: true, nodes: [{ id: `${S}-5`, kind: 'souls:kind' }, { id: 't-1', kind: 'mine:table', revision: 'mine:table@cccccccc' }], kinds: {} };
    if (r.op === 'fields') return r.node === `${S}-5` ? { ok: true, fields: { 1: full, 2: record } } : { ok: true, fields: FIELDS[r.node] ?? {} };
    return { ok: true, nodes: of2 };
  }, { mine: dir });
  assert.deepEqual([own.ok, own.without_size], [true, ['"Oak table"']], JSON.stringify(own));
  assert.deepEqual(loadScene('own-tea', [dir, SCENES_DIR]).ops[0].fields, { 145: [['tint:whole', 0xcc2211]], 175: [60, 20] }, 'its colours and its wear, no size');
});
