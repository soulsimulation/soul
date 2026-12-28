// A model written by code (`god model`): its shapes are whole, its file is one a world takes, its picture is drawn, and the way from the home works.
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as path } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { answer } from '../catalog.mjs';
import { kitEntry } from '../kit.mjs';
import { requestOf } from '../souls-god.mjs';
import { plain } from '../whole-kit.mjs';
import { drawn } from './draw.mjs';
import { fileOf, finished } from './forms.mjs';
import { LIMITS } from './limits.mjs';
import * as M from './making.mjs';
import { readModel } from './read.mjs';
import { formOf, show } from './shown.mjs';
import { startModel, wayTo } from './workshop.mjs';

const dir = realpathSync(mkdtempSync(path(tmpdir(), 'souls-model-'))), CLIENT = fileURLToPath(new URL('../../../', import.meta.url));
after(() => rmSync(dir, { recursive: true, force: true }));

/** Edges with no neighbour (corners at one point are one), and the volume: negative when a piece is inside out. */
function whole(form) {
  const at = form.pieces.flatMap((p) => Array.from(p.at)), index = [];
  let first = 0;
  for (const p of form.pieces) index.push(...p.index.map((i) => i + first)), first += p.at.length / 3;
  const id = new Map(), v = [], edges = new Map();
  for (let i = 0; i < at.length; i += 3) {
    const key = [0, 1, 2].map((k) => Math.round(at[i + k] * 1e4)).join();
    if (!id.has(key)) id.set(key, id.size);
    v.push(id.get(key));
  }
  let volume = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => index[i + k]);
    if (new Set([v[a], v[b], v[c]]).size < 3) continue;
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const key = v[p] < v[q] ? `${v[p]} ${v[q]}` : `${v[q]} ${v[p]}`;
      edges.set(key, (edges.get(key) ?? 0) + (v[p] < v[q] ? 1 : -1));
    }
    const [p, q, r] = [a, b, c].map((k) => [at[k * 3], at[k * 3 + 1], at[k * 3 + 2]]);
    volume += (p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0])) / 6;
  }
  return { open: [...edges.values()].filter(Boolean).length, volume };
}
const near = (a, b, off = 0.02) => assert.ok(Math.abs(a - b) <= off * Math.abs(b), `${a}, expected ${b}`);

test('every shape is closed and faces outward, and holds as much as it should', () => {
  const square = [[-1, 0], [1, 0], [1, 2], [-1, 2]];
  const shapes = {
    box: [M.box(1, 2, 3), 6, 0.05], 'box without bevel': [M.box(1, 2, 3, { bevel: 0 }), 6], rod: [M.rod(0.5, 2, { sides: 64, bevel: 0 }), Math.PI / 2], ball: [M.ball(1, 1, 1, { sides: 48 }), 4 / 3 * Math.PI, 0.03],
    lathe: [M.lathe([[0, 0], [1, 0], [1, 1], [0, 1]], { sides: 64 }), Math.PI], bowl: [M.lathe([[0, 0], [1, 0], [1, 1], [0.8, 1], [0.8, 0.2], [0, 0.2]], { sides: 64 }), Math.PI * (1 - 0.64 * 0.8)],
    extrude: [M.extrude(square, 0.5), 2], 'extrude with a hole': [M.extrude(square, 0.5, { holes: [[[-0.5, 0.5], [0.5, 0.5], [0.5, 1.5], [-0.5, 1.5]]] }), 1.5],
    'mirrored box': [M.box(1, 1, 1, { bevel: 0 }).at(2).scale(-1, 1, 1), 1],
  };
  for (const [name, [form, volume, off]] of Object.entries(shapes)) {
    assert.equal(whole(form).open, 0, `${name}: open edges`);
    near(whole(form).volume, volume, off);
  }
  for (const [name, form] of Object.entries({ lump: M.lump(1), loft: M.loft([0, 1, 2].map((y) => [[1, y, 1], [1, y, -1], [-1, y, -1], [-1, y, 1]])), sheet: M.sheet((u, v) => [u, v, u * v], { thick: 0.05 }), wall: M.wall([0, 0], [4, 0], { holes: [{ at: 2, width: 1, arch: true }] }) })) {
    assert.ok(whole(form).open === 0 && whole(form).volume > 0, `${name}: ${JSON.stringify(whole(form))}`);
  }
  assert.ok(whole(M.tube([[0, 0, 0], [0, 1, 0]], 0.2)).volume > 0);
});

test('a wall leaves its door open and closes over the arch', () => {
  const wall = M.wall([-3, 0], [3, 0], { high: 3.6, thick: 0.4, holes: [{ at: 3, width: 1.4, top: 1.8, arch: true }] });
  const boxes = wall.pieces.map((p) => new wall.constructor([p]).box), at = (x, y) => boxes.some(([lo, hi]) => lo[0] < x && x < hi[0] && lo[1] < y && y < hi[1]);
  assert.deepEqual([[0, 1], [0.5, 0.2], [-0.6, 1.5], [0, 2.3]].map(([x, y]) => at(x, y)), [false, false, false, false]);
  assert.deepEqual([[0, 3.3], [1.5, 1], [-2.5, 2]].map(([x, y]) => at(x, y) || at(x + 0.1, y + 0.1)), [true, true, true]);
});

test('its file is one a world takes as it is: pictures, relief, colours and metal come back as they went', async () => {
  const form = M.join(M.box(1, 1, 1, { skin: M.wood('#8a5a34') }), M.ball(0.3, 0.3, 0.3, { skin: M.paint('#c02020') }).at(0, 1, 0), M.ball(0.2, 0.2, 0.2, { skin: M.paint('#2020c0') }).at(0, 1.5, 0), M.rod(0.05, 1, { skin: M.metal('#888888') }).at(1, 0, 0));
  const made = finished(form), file = path(dir, 'thing.glb');
  assert.equal(made.materials.filter((m) => m.name === 'paint').length, 1, 'plain colours share a material: one draw');
  writeFileSync(file, fileOf(made, 'thing'));
  const back = await readModel(file, { blender: null });
  assert.equal(back.pieces.reduce((n, p) => n + p.index.length / 3, 0), form.triangles);
  const of = (name) => back.materials.find((m) => m.name === name);
  assert.ok(Number.isInteger(of('wood').pictures.colour) && Number.isInteger(of('wood').pictures.relief));
  assert.equal(of('paint').metal, 0);
  assert.ok(back.pictures.every((p) => p.width <= LIMITS.picture_side || p.width <= 2048));
});

test('it says what hangs in the air, what is under the ground and what is too heavy', () => {
  const post = M.box(0.2, 2, 0.2), sign = M.box(1, 0.4, 0.05).at(0, 2.4, 0), small = { bytes: 1000, materials: 1 };
  assert.deepEqual(M.wrongWith(post.with(M.box(1, 0.4, 0.05).at(0, 1.5, 0.12)), small), []);
  assert.match(M.wrongWith(post.with(sign), small).join(), /one part touches nothing and would hang in the air: at 0, 2\.6, 0/);
  assert.match(M.wrongWith(post.at(0, 0.5, 0), small).join(), /begins 0\.5 m above the ground/);
  assert.match(M.wrongWith(post.at(0, -1, 0), small).join(), /1 m under the ground/);
  const board = M.box(1, 0.1, 1);
  assert.match(M.wrongWith(board.with(board.at(0.5, 0, 0.3)), small).join(), /one place .* flickers/);
  assert.deepEqual(M.wrongWith(M.join(board.at(-0.5), board.at(0.5), board.at(0, 0.1, 0.3)), small), [], 'edge to edge and one on another are fine');
  assert.match(M.wrongWith(post.scale(0.001), small).join(), /no size/);
  assert.match(M.wrongWith(post, { bytes: LIMITS.bytes + 1, materials: 1 }).join(), /too heavy/);
});

test('small round things take few sides by themselves, and a heavy model says where its triangles are', () => {
  const [apple, tower] = [M.ball(0.04), M.rod(3, 8)];
  assert.ok(apple.triangles <= 160, `${apple.triangles}`);
  assert.ok(tower.triangles >= 28 * 6, `${tower.triangles}`);
  assert.equal(M.lighter(M.row(20, [0.1, 0, 0], () => apple), 100_000), null);
  const heavy = M.join(M.row(100, [0.1, 0, 0], () => M.ball(0.04, 0.04, 0.04, { sides: 24, skin: M.paint('#a02020') })), M.box(1, 1, 1));
  assert.match(M.lighter(heavy, 900_000), /^usual for a thing of which many stand: about 12000 triangles and 0\.5 MB\. This has \d+ and 0\.9 MB: .*: 52800 in 100 parts of paint \(each 528, 0\.08 m\)/);
  // a cloth without thickness is one skin where its skin is seen from both sides, or the two would flicker
  const flat = (skin) => M.sheet((u, v) => [u, v, 0], { across: 4, along: 4, thick: 0, skin }).triangles;
  assert.deepEqual([flat(M.cloth('#ffffff')), flat(M.wood('#7d5634'))], [32, 64]);
});

// soulsimulation/soulsimulation#11745: three ships of three makers were turned whole, so that nobody could stand on a deck of theirs, and no answer said so.
test('a ship turned whole is told that nobody stands on its decks; one whose deck is level, and a roof, are not', () => {
  const hull = M.join(M.box(6, 4, 20), M.box(5, 2, 14).at(0, 4, 0), M.box(4, 2, 9).at(0, 6, 0)), sunk = hull.turn(0, 0, 10);
  assert.match(M.leans(sunk), /^its wide surfaces lean 10 degrees, the largest \d+ by \d+ m, and a thing's floors are level: no Soul can stand on these\. If someone is meant to stand there, keep that deck level and tilt only the hull around it: join\(hull\.turn\(\.\.\.\), deck\)\. How it becomes a floor, with a stair up to it: `node ~\/\.souls\/soul\.mjs god help assets`, `--tops`$/);
  assert.match(M.leans(hull.turn(0, 12, 0)), /lean 12 degrees/, 'the bow down, as well as to one side');
  assert.match(M.leans(sunk.turn(40)), /lean 10 degrees/, 'whichever way it lies');
  // what the line says to do, done: it is silent
  assert.equal(M.leans(M.join(sunk, M.box(6, 0.2, 12).at(0, 9, 0))), null, 'a level deck on the leaning hull');
  assert.equal(M.leans(M.join(sunk, M.box(3, 0.2, 5).at(0, 9, 0))), null, 'and a small one');
  assert.equal(M.leans(hull), null, 'nothing leans');
  assert.equal(M.leans(hull.turn(0, 0, 1)), null, 'as good as level');
  assert.equal(M.leans(hull.turn(0, 0, 35)), null, 'a slope nobody takes for a deck');
  const walls = M.box(6, 3, 8), slab = (w, d) => M.box(w, 0.1, d).turn(0, 12, 0);
  assert.equal(M.leans(M.join(walls, slab(7, 9).at(0, 3.8, 0))), null, 'a house with one flat slope of a roof');
  assert.equal(M.leans(M.join(walls, slab(7, 9).at(0, 3.8, 0), slab(4, 5).at(0, 2.2, 6))), null, 'and with a porch that slopes as it does, lower down');
  assert.equal(M.leans(slab(7, 9).at(0, 3, 0)), null, 'a roof on its own');
  assert.equal(M.leans(M.box(1, 2, 1).turn(0, 0, 10)), null, 'a small thing that leans');
});

test('its picture leaves out what a page leaves out: a side seen from behind', () => {
  const wall = M.sheet((u, v) => [u - 0.5, v, 0], { across: 1, along: 1, thick: 0, skin: M.paint('#ff0000') }), one = new wall.constructor([wall.pieces[0]]);
  const red = (way) => { const { data } = drawn(finished(one), { sides: [way], side: 64, person: false }); let n = 0; for (let i = 0; i < data.length; i += 4) if (data[i] > 2 * data[i + 1]) n++; return n; };
  assert.deepEqual([red([0, 0, -1]) > 500, red([0, 0, 1]) > 500].sort(), [false, true]);
});

test('god model: a script in the home that works as it is, is never written over, and finds the client after an upgrade', () => {
  const home = path(dir, 'a home/.souls'), said = startModel('stone_well', { home, command: 'node ~/.souls/soul.mjs' });
  assert.equal(said.script, path(home, 'models-own/stone_well.mjs'));
  assert.equal(said.run, `node "${said.script.replaceAll('\\', '/')}"`, 'a path with a space is one word');
  const run = (file) => { const r = spawnSync(process.execPath, [file], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
  const made = run(said.script);
  assert.equal(made.mend, undefined, String(made.mend));
  assert.ok(made.bytes < LIMITS.bytes / 2 && existsSync(made.file));
  assert.equal(readFileSync(made.look).subarray(1, 4).toString(), 'PNG');
  assert.match(made.next, /^node ~\/\.souls\/soul\.mjs god adopt ".*stone_well\.glb" --name mine:stone_well --about "[^"]+" --place --at <x,z>$/);
  assert.doesNotThrow(() => requestOf(['adopt', made.file, '--name', 'mine:stone_well', '--about', 'a well', '--place', '--at', '1,2']));
  writeFileSync(said.script, "import { box, make } from './shapes.mjs';\nmake('stone_well', box(1, 1, 1));\n");
  assert.ok(startModel('stone_well', { home, command: 'x' }).kept);
  assert.match(readFileSync(said.script, 'utf8'), /box\(1, 1, 1\)/);
  // the client it was written by is gone; the one in the home now is found
  mkdirSync(path(home, 'bin/client'), { recursive: true });
  symlinkSync(CLIENT, path(home, 'bin/client/9.9.9-abc'));
  writeFileSync(path(home, 'models-own/shapes.mjs'), wayTo(new URL('file:///gone/making.mjs').href, 'node ~/.souls/soul.mjs'));
  assert.equal(run(said.script).triangles, 44);
  assert.throws(() => startModel('../x', { home, command: 'x' }), { code: 'usage' });
  // with neither, it says what to do; and the file every script imports is no model's
  rmSync(path(home, 'bin'), { recursive: true });
  assert.match(spawnSync(process.execPath, [said.script], { encoding: 'utf8' }).stderr, /the Soul client moved: run `god model <name>` once more/);
  assert.throws(() => startModel('shapes', { home, command: 'x' }), { code: 'usage' });
  assert.throws(() => requestOf(['model', 'shapes']), { code: 'usage' });
});

test('soulsimulation/soulsimulation#11577: god look draws a hull, a hole, a swept outline, a part of a round and words where they stand', async () => {
  const sq = (a) => [[-a, -a], [a, -a], [a, a], [-a, a]], one = (s) => whole(formOf({ name: 'x', shapes: [{ at: [0, 0, 0], ...s }] })), at = (s) => formOf({ name: 'x', shapes: [{ at: [0, 0, 0], ...s }] }).box;
  for (const way of [sq, (a) => sq(a).reverse()]) near(one({ kind: 'loft', h: 1, polygon: way(1), top: way(0.5) }).volume, 7 / 3, 0.001);
  for (const hole of [sq(0.3), sq(0.3).reverse()]) near(one({ kind: 'extrude', h: 0.5, round: 0, polygon: sq(1), holes: [hole] }).volume, 1.82, 0.001);
  for (const profile of [sq(0.05), sq(0.05).reverse()]) near(one({ kind: 'sweep', path: [[0, 0, 0], [0, 0, 1], [0, 0, 2]], profile }).volume, 0.02, 0.01);
  // a quarter goes from the front to the right, as a page lays it; a ball's from its left to the front
  const box = (s) => at(s).map((p) => p.map((x) => Math.round(x * 100) / 100 + 0));
  assert.deepEqual(box({ kind: 'cyl', r: 1, h: 1, arc: Math.PI / 2, segments: 16 }), [[0, -0.5, 0], [1, 0.5, 1]]);
  assert.deepEqual(box({ kind: 'lathe', profile: [[1, 0], [0, 1]], arc: Math.PI / 2, segments: 16 }), [[0, 0, 0], [1, 1, 1]]);
  assert.deepEqual(box({ kind: 'sphere', r: 1, arc: Math.PI / 2, segments: 16 }), [[-1, -1, 0], [0, 1, 1]]);
  assert.deepEqual(box({ kind: 'torus', r: 1, r2: 0.001, arc: Math.PI / 2, segments: 16 }).map((p) => p.slice(0, 2)), [[0, 0], [1, 1]]);
  // words stand out of the side they are named for, whichever way the box was turned
  const sign = (more, side) => at({ kind: 'box', size: [2, 1, 0.1], round: 0, ...more, faces: [{ side, text: 'IVY' }] });
  assert.ok(sign({}, 'back')[0][2] < -0.05 && sign({}, 'back')[1][2] === 0.05 && sign({ yaw: Math.PI }, 'front')[1][2] > 0.05 && sign({}, 'top')[1][1] > 0.5);
  const file = path(dir, 'sign.json'), kit = (faces) => writeFileSync(file, JSON.stringify({ name: 'sign', shapes: [{ kind: 'box', at: [0, 1, 0], size: [2, 1, 0.1], ...faces }] }));
  kit({ faces: [{ text: 'IVY' }] });
  assert.match((await show(file)).letters, /each letter of a side as a bar/);
  kit({});
  assert.equal('letters' in await show(file), false);
});

test('soulsimulation/soulsimulation#11577: what an older page gets of a loft holds as much and lies where it lay, turned, stretched or mirrored', () => {
  const foot = [[-1, -0.4], [1, -0.4], [1.2, 0.6], [-1, 0.6]], top = [[-0.2, -0.3], [0.9, -0.3], [0.9, 0.2], [-0.2, 0.2]];
  for (const more of [{}, { yaw: 1.1, pitch: -0.7, roll: 2.2 }, { scale: [1.5, 0.6, 1] }, { scale: [-1, 1.4, 1], roll: 0.8 }, { scale: [1, -1, 0.7], yaw: -2, pitch: 0.4 }]) {
    const record = kitEntry({ name: 'hull', shapes: [{ kind: 'loft', at: [0.5, 1, -2], h: 1.6, polygon: foot, top, ...more }] }).entry, [a, b] = [record, plain(record).record].map(formOf);
    near(whole(b).volume, whole(a).volume, 0.01);
    for (const side of [0, 1]) for (const k of [0, 1, 2]) assert.ok(Math.abs(a.box[side][k] - b.box[side][k]) < 0.15, `${JSON.stringify(more)}: ${a.box} and ${b.box}`);
  }
});

test('soulsimulation/soulsimulation#11577: what an older page gets of an outline with two holes is that outline, also where both slits leave from one corner', () => {
  const s = { kind: 'extrude', at: [0, 0, 0], h: 1, round: 0, polygon: [[0.52, -0.19], [-0.12, -0.58], [-0.75, -0.29], [-0.45, 0.44], [0.67, 0.37]], holes: [[[-0.385, 0.33], [-0.41, 0.325], [-0.4, 0.3]], [[-0.13, 0.21], [-0.27, 0.13], [-0.16, 0.07]]] };
  const { entry } = kitEntry({ name: 'plate', shapes: [s] });
  near(whole(formOf(plain(entry).record)).volume, whole(formOf(entry)).volume, 0.001);
});

test('god look <file>: a kit and a model from four sides, with no world and no browser', async () => {
  const kit = path(dir, 'post.kit.json');
  writeFileSync(kit, JSON.stringify({ name: 'post', palette: { red: '#c02020' }, shapes: [{ kind: 'cyl', at: [0, 1, 0], r: 0.1, h: 2, material: 'wood' }, { kind: 'box', at: [0, 1.8, 0.1], size: [0.8, 0.3, 0.05], tint: 'red', yaw: 0.3 }, { kind: 'torus', at: [0, 2.3, 0], r: 0.3, r2: 0.04 }, { kind: 'wedge', at: [0, 0.2, 0.3], size: [0.4, 0.4, 0.4] }, { kind: 'extrude', at: [0, 0, 0], polygon: [[-0.5, -0.5], [0.5, -0.5], [0, 0.5]], h: 0.1 }, { kind: 'sweep', path: [[0, 2, 0], [0.5, 2.2, 0], [1, 2, 0]], r: 0.03 }] }));
  const said = await show(kit);
  assert.equal(said.look, path(dir, 'post.kit-look.png'));
  assert.ok((await show(kit)).ok, 'its own picture is drawn again');
  // soul#827: a model's own texture beside it stays as it is, and so does whatever else is there
  writeFileSync(path(dir, 'table.png'), 'a texture');
  writeFileSync(path(dir, 'table.obj'), 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n');
  assert.equal((await show(path(dir, 'table.obj'))).look, path(dir, 'table-look.png'));
  assert.equal(readFileSync(path(dir, 'table.png'), 'utf8'), 'a texture');
  await assert.rejects(show(kit, { out: path(dir, 'table.png') }), { code: 'look.file-there', message: /--out <f\.png>/ });
  near(said.size_m.high, 2.64, 0.01);
  assert.equal(readFileSync(said.look).subarray(1, 4).toString(), 'PNG');
  writeFileSync(path(dir, 'none.json'), '{"kind":"souls:thing"}');
  await assert.rejects(show(path(dir, 'none.json')), { code: 'look.no-shapes' });
  assert.equal(requestOf(['look', kit]).show, kit);
  assert.throws(() => requestOf(['look', 'a.glb', '--eyes']), { code: 'usage' });
  assert.deepEqual(requestOf(['look', 'stone_well']).look, ['stone_well']);
});

test('find and recommend name it when the library has nothing by that name', () => {
  const entries = [{ kind: 'eden:ceramic_sculpture', card: { category: 'decor', what: 'a glazed statue' }, looks: { shape: { shapes: [] } } }, { kind: 'eden:bench', card: { category: 'seating' }, looks: { shape: { shapes: [] } } }];
  assert.match(answer('find', ['dragon'], entries).your_own, /god model dragon` \(help model\)/);
  assert.equal(answer('find', ['bench'], entries).your_own, undefined);
  assert.match(answer('recommend', ['a', 'dragon', 'and', 'a', 'bench', '--undrawn'], entries).your_own, /god model dragon/);
});
