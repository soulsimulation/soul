// soulsimulation/soulsimulation#8466: `landOps` reads only the open ground's own children, reads heights by a tile index
// and skips the tiles a landform keeps, and the ops it makes are byte for byte the ones it made before. A small world
// in this file (a root, the open ground with tiles, 150 things on it in chunks, places, a water, a body, a thing in a
// slot of the ground) stands in for the copy; each verb's answer is compared with its digest from the client before
// the change (soul main at cc3e4c1dc). No world, no library.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { encode } from '../../history/day.mjs';
import { footprints, groundOf, heightsOn, landOps, landformOf } from './land.mjs';
import { waterOf } from './water.mjs';
import { requestOf } from '../souls-god.mjs';
import { reading } from '../unread.mjs';

const SCOPE = Uint8Array.from(Buffer.alloc(16, 0x4d)), S = '4d'.repeat(16);
const hashOf = (bytes) => createHash('sha256').update(bytes).digest('hex');
const N = 8, TILE_MM = 24_000;

/** The small world as a copy: `roots()` and `record(hash)` as `wire.Copy` answers them. */
function world({ dug = true, defs = [], level = false, house = null } = {}) {
  const records = new Map();
  const put = (m) => { const b = encode(m), h = hashOf(b); records.set(h, b); return Uint8Array.from(Buffer.from(h, 'hex')); };
  const id = (c) => [SCOPE, c];
  // 64 tiles of 24 m over [-96, 96] m, 8 cells a side, heights a tilted wave in mm
  const tiles = [];
  for (let tz = -4; tz < 4; tz++) {
    for (let tx = -4; tx < 4; tx++) {
      const h = new Int32Array((N + 1) * (N + 1));
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = tx * N + i, z = tz * N + j; h[j * (N + 1) + i] = level ? 0 : 200 * ((3 * x + z) % 7) - 35 * z; }
      tiles.push([tx, tz, new Uint8Array(h.buffer), Uint8Array.from({ length: N * N }, (_, k) => (k + tx + 4) % 3)]);
    }
  }
  const tilesRecord = put(new Map([[6, new Map([[25, dug ? tiles : []]])]]));
  const GROUND = 2;
  const pose = (x, y, z, extra = []) => new Map([[2, [x, y, z]], [3, [1_000_000, 0, 0, 0]], ...extra]);
  const children = [];
  for (let c = 0; c < 150; c++) {
    const x = ((c * 37) % 180 - 90) * 1_000_000 + 250_000, z = ((c * 53) % 180 - 90) * 1_000_000 + 125_000;
    const support = c % 5 === 0 ? [[4, new Map([[1, 1], [2, id(GROUND)], [3, 40_000]])]] : c % 7 === 0 ? [[4, new Map([[1, 2]])]] : [];
    children.push(put(new Map([[1, id(100 + c)], [2, 'eden:cup@1220aa'], [3, id(GROUND)], [5, new Map([[1, 1]])], [6, new Map([[4, c]])], [7, pose(x, c * 1000, z, support)]])));
  }
  // a body standing on the ground, a thing in a slot of it, places: a landform, a water, the world's extent
  children.push(put(new Map([[1, id(90)], [2, 'souls:body@1220bb'], [3, id(GROUND)], [7, pose(-80_000_000, 0, -80_000_000)], [9, [[1, new Map([[1, 'souls:body-of@1220cc']])]]]])));
  children.push(put(new Map([[1, id(91)], [2, 'eden:lamp@1220aa'], [3, id(GROUND)], [7, new Map([[1, [id(GROUND), 3]], [2, [0, 0, 0]]])]])));
  children.push(put(new Map([[1, id(92)], [2, 'eden:place@1220dd'], [3, id(GROUND)], [6, new Map([[11, [[0, 0], [1000, 0], [0, 1000]]], [20, 'eden:landform']])]])));
  children.push(put(new Map([[1, id(93)], [2, 'eden:place@1220dd'], [3, id(GROUND)], [6, new Map([[11, [[50_000, 50_000], [60_000, 50_000], [55_000, 60_000]]], [18, -400], [20, 'eden:water']])]])));
  children.push(put(new Map([[1, id(94)], [2, 'eden:place@1220dd'], [3, id(GROUND)], [6, new Map([[11, [[-96_000, -96_000], [96_000, -96_000], [96_000, 96_000], [-96_000, 96_000]]], [20, 'eden:extent']])]])));
  // a house of 12 by 8 m about `house`: a floor of its own that holds a room
  if (house) {
    const room = put(new Map([[1, id(702)], [2, 'eden:room@1220aa'], [3, id(701)], [7, pose(0, 0, 0)]]));
    const floor = put(new Map([[1, id(701)], [2, 'eden:floor@1220aa'], [3, id(700)], [6, new Map([[14, [[0, [[-6000, -4000], [6000, -4000], [6000, 4000], [-6000, 4000]]]]]])], [7, pose(0, 0, 0)], [10, [room]]]));
    children.push(put(new Map([[1, id(700)], [2, 'eden:house@1220aa'], [3, id(GROUND)], [7, pose(house[0] * 1_000_000, 0, house[1] * 1_000_000)], [10, [floor]]])));
  }
  // more than 64 children: listed in chunk records of 64 (replica `tree::CHUNK`)
  const chunks = [];
  for (let k = 0; k < children.length; k += 64) chunks.push(put(new Map([[5, new Map([[1, 1]])], [10, children.slice(k, k + 64)]])));
  const ground = put(new Map([[0, [[25, tilesRecord]]], [1, id(GROUND)], [2, 'eden:ground@1220ee'], [3, id(1)], [6, new Map([[24, TILE_MM]])], [10, chunks]]));
  // another child of the root, with a thing of its own: never read for the ground
  const room = put(new Map([[1, id(3)], [2, 'eden:room@1220ff'], [3, id(1)], [10, [put(new Map([[1, id(4)], [2, 'eden:cup@1220aa'], [3, id(3)], [7, pose(0, 0, 0)]]))]]]));
  const root = put(new Map([[1, id(1)], [2, 'souls:place@1220ab'], [10, [room, ground, ...defs.map(([name, record], k) => put(new Map([[1, id(5000 + k)], [2, 'souls:kind@1220ac'], [3, id(1)], [6, new Map([[1, name], [2, record]])]])))]]]));
  return { roots: () => JSON.stringify({ local: Buffer.from(root).toString('hex') }), record: (h) => records.get(h) ?? null };
}

/** An answer as text, BigInts and byte arrays spelled out, so equal text is equal ops. */
const text = (v) => JSON.stringify(v, (k, x) => (typeof x === 'bigint' ? `${x}n` : ArrayBuffer.isView(x) ? Buffer.from(x.buffer, x.byteOffset, x.byteLength).toString('hex') : x instanceof Map ? [...x] : x));
const digest = (v) => createHash('sha256').update(text(v)).digest('hex').slice(0, 16);

/** An answer without its words, which say more than they did (#11054, #11583). */
const asBefore = ({ says: _, ...r }) => r;

const CASES = [
  { land: 'hill', at: '10,-20', height: '8', radius: '30' },
  { land: 'hill', at: '-40,35', height: '20', radius: '60' },
  { land: 'mountain', at: '0,0', height: '60', radius: '90' },
  { land: 'knoll', at: '70,70', height: '3', radius: '10' },
  { land: 'pond', circle: '20,30,6' },
  { land: 'lake', circle: '-30,-30,25' },
  { land: 'raise', at: '5,5', radius: '20', amount: '2' },
  { land: 'flatten', at: '-60,10', radius: '15' },
  { land: 'valley', path: '[[-50,-50],[40,30]]' },
  { land: 'plateau', rect: '30,-40,20,16' },
  { land: 'hill', at: '-80,-80', height: '8', radius: '20' },
  { land: 'water', ref: '4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d-93', by: '1.5' },
  { land: 'extend', toward: 'e', metres: '48' },
  { verb: 'expand', extent: '260' },
];
/** Each case's digest from the client before #8466, and the ground's; the valley's since its outline has its whole width (#11583),
 *  the plateau's since its slopes fit in it (#11609). */
const BEFORE = {
  ground: 'd009b3eb1f2f170e',
  'hill 10,-20': 'bc5fd36425c8044d',
  'hill -40,35': '7aa35b7879772dd8',
  'mountain 0,0': 'bb9f73b1c455e7f6',
  'knoll 70,70': 'a785174a7a8ff56f',
  'pond 20,30,6': 'faf61020c1ec3274',
  'lake -30,-30,25': '6fffa27390941a5c',
  'raise 5,5': 'fde8f16803e66a55',
  'flatten -60,10': 'bd8de209cf0c1c1e',
  'valley [[-50,-50],[40,30]]': '8664bc8456429c53',
  'plateau 30,-40,20,16': 'dffff513891696f6',
  'hill -80,-80': '5a1261e612cef3d7',
  'water 4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d-93': '7ba10dc078c2040a',
  'extend e': '4a9de634b1ec368e',
  'expand 260': '3ea43ce4665dbcf1',
};

test('#8466: the ground and every land verb\'s ops are the ones the client made before, byte for byte', () => {
  const copy = world();
  const now = Date.now;
  Date.now = () => 1_797_000_000_000; // a landform's id is from the clock
  try {
    const got = { ground: digest(groundOf(copy)) };
    for (const a of CASES) got[`${a.land ?? a.verb} ${a.at ?? a.circle ?? a.path ?? a.rect ?? a.ref ?? a.toward ?? a.extent}`] = digest(asBefore(landOps(copy, ['pond', 'lake'].includes(a.land) ? { ...a, flood: true } : a)));
    assert.deepEqual(got, BEFORE);
  } finally {
    Date.now = now;
  }
});

test('#8466: groundOf reads only the ground\'s children: 150 things in chunks, the body, the places, no slot', () => {
  const g = groundOf(world());
  assert.equal(g.tiles.length, 64);
  assert.equal(g.tileMm, TILE_MM);
  assert.equal(g.things.length, 150, 'the thing in a slot of the ground is not resting on it; the room\'s cup is not on it');
  assert.equal(g.bodies.length, 1);
  assert.deepEqual([...g.waters], [['4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d-93', { level: -400 }]]);
  assert.equal(g.extent.id, '4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d-94');
  assert.equal(g.placeKind, 'eden:place@1220dd');
});

test('heightsOn: the ground\'s id and heights as groundOf has them, its tiles read once while they stay as they are', () => {
  const copy = world(), g = groundOf(copy), read = [];
  const seen = { roots: () => copy.roots(), record: (h) => { const b = copy.record(h); read.push(b?.length ?? 0); return b; } };
  const first = heightsOn(seen), most = Math.max(...read);
  assert.deepEqual(first, { id: g.id, tileMm: g.tileMm, tiles: g.tiles });
  read.length = 0;
  const again = heightsOn(seen);
  assert.deepEqual([again.id, again.tileMm, again.tiles === first.tiles], [g.id, g.tileMm, true]);
  assert.ok(read.every((n) => n < most), 'the tiles\' record is not read again');
});

test('#11054: a water is refused where a thing stands, with free ground named; --flood digs it and says what sank', () => {
  const copy = world(), g = groundOf(copy), [x, , z] = g.things[0].position.map((v) => Number(v) / 1e6);
  for (const a of [{ land: 'pond', circle: `${x},${z},6`, title: 'Duck pond' }, waterOf(['eden:pond', '--at', `${x},${z}`]), waterOf(['eden:river', '--path', `[[${x - 9},${z}],[${x + 9},${z}]]`])]) {
    const no = landOps(copy, a); assert.equal(no.code, 'land.things-there', JSON.stringify(no));
    assert.match(no.detail, new RegExp(`${g.things[0].id}, \\d[\\d.]* m from its middle`));
    assert.match(no.detail, /--flood digs it here/);
    // the command it gives is one that goes
    const free = /Free ground: (place|land) (.+?)\. (?:Or first|--flood)/.exec(no.detail); assert.ok(free, no.detail);
    const words = free[2].match(/'[^']*'|\S+/g).map((w) => w.replace(/^'|'$/g, ''));
    const again = free[1] === 'place' ? waterOf(words) : { land: words[0], circle: words[2], title: words[4] }, made = landOps(copy, again);
    assert.ok(made.ops, `${free[0]}: ${JSON.stringify(made)}`);
    const sunk = landOps(copy, { ...a, flood: true });
    assert.match(sunk.says, new RegExp(`under water now, or standing in it: .*${g.things[0].id}`));
    assert.deepEqual(sunk.ops[0].fields[4], a.title && { words: a.title });
  }
  const at = { land: 'pond', circle: `${x},${z},6`, flood: true };
  assert.equal(landOps(copy, { ...at, in: g.id }).ops.length, landOps(copy, at).ops.length);
  assert.equal(landOps(copy, { ...at, in: '4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d-3' }).code, 'land.in');
});

test('#11054: where the ground cannot be dug, a pond asked for by its kind is laid as before, and the answer says it is no water', () => {
  const copy = world({ dug: false }), a = waterOf(['eden:pond', '--circle', '0,0,7', '--in', 'g-1']), made = landOps(copy, a);
  assert.deepEqual([made.ops.length, made.ops[0].kind, made.ops[0].in], [1, 'eden:pond', 'g-1']);
  assert.match(made.says, /a mark on the ground and no water/);
  assert.equal(landOps(copy, { land: 'pond', circle: '0,0,7' }).code, 'land.no-ground');
});

test('#11054: a thing counts by the ground it takes as it is turned, not by its middle', () => {
  const plan = (o) => ({ centre: [0, 0], half: [5, 1], yaw: 0, solid: true, outline: null, line: null, off: 0, ...o }), round = (r) => r.map((ring) => ring.map((p) => p.map((v) => Math.round(v * 10) / 10 + 0)));
  assert.deepEqual(round(footprints(plan({}))), [[[-5, -1], [5, -1], [5, 1], [-5, 1]]]);
  const turned = round(footprints(plan({ yaw: Math.PI / 2 })))[0]; assert.deepEqual([Math.max(...turned.map((p) => p[0])), Math.max(...turned.map((p) => p[1]))], [1, 5]);
  assert.deepEqual(round(footprints(plan({ solid: false }), { geometry: { bounds_mm: [8000, 3000, 6000] } })), [[[-4, -3], [4, -3], [4, 3], [-4, 3]]]);
  assert.equal(footprints(plan({ line: [[0, 0], [9, 0], [9, 9]], off: 0.3 })).length, 2, 'a fence, piece by piece');
  assert.deepEqual([footprints(plan({ solid: false, line: [[0, 0], [9, 0]] })), footprints(plan({ solid: false, outline: [[0, 0], [9, 0], [9, 9]] }))], [[], []], 'a road, a meadow');
});

test('#11054: a house whose middle is on the bank and whose wall is in the water; free ground is clear of houses, roads and older waters', () => {
  const copy = world(), g = groundOf(copy), [t, r] = g.things, [x, , z] = t.position.map((v) => Number(v) / 1e6), far = { centre: [500, 500], half: [0.2, 0.2], yaw: 0, solid: true, outline: null, line: null, off: 0 };
  const plans = (half, flat = {}) => () => ({ space: { planOf: (id) => (id === t.id ? { ...far, centre: [x, z], half } : id === r.id ? { ...far, ...flat } : far) }, entries: {} });
  const a = { land: 'pond', circle: `${x + 9},${z},6`, edge: 3 }, free = (no) => /Free ground: land pond --circle ([-\d.]+),([-\d.]+),6 --edge 3/.exec(no.detail)?.slice(1).map(Number);
  assert.ok(landOps(copy, a, plans([0.5, 0.5])).ops, 'a small thing there is beside it');
  const house = landOps(copy, a, plans([5, 5])); assert.equal(house.code, 'land.things-there', JSON.stringify(house));
  const [cx, cz] = free(house); assert.ok(Math.hypot(Math.max(0, Math.abs(cx - x) - 5), Math.max(0, Math.abs(cz - z) - 5)) >= 6, `${cx},${cz} is free of a house 10 m wide at ${x},${z}`);
  // a river keeps a metre from a wall along its whole length, not at its ends alone
  const river = landOps(copy, { land: 'river', path: JSON.stringify([[x - 30, z + 7], [x + 30, z + 7]]), width: 6 }, plans([12, 5])), way = JSON.parse(/--path '(.*?)'/.exec(river.detail)[1]);
  assert.ok(Math.abs(way[0][1] - z) >= 5 + 3 + 1, `${way[0][1]} keeps a metre from a wall at ${z + 5}`);
  // the same with a street, or a lake that is a thing, over that free ground
  for (const flat of [{ solid: false, line: [[cx - 60, cz], [cx + 60, cz]] }, { solid: false, outline: [[cx - 20, cz - 8], [cx + 20, cz - 8], [cx + 20, cz + 8], [cx - 20, cz + 8]] }]) {
    const no = landOps(copy, a, plans([5, 5], flat)), [ex, ez] = free(no) ?? [];
    assert.ok(ez !== undefined && Math.abs(ez - cz) >= 7 || Math.abs(ex - cx) >= 26, `${ex},${ez} is clear of what is laid at ${cx},${cz}`);
  }
});

test('#11069: a bridge does not come down on a thing; a boat on the water stays under it', () => {
  const copy = world(), t = groundOf(copy).things[0], far = { centre: [500, 500], half: [0.2, 0.2], yaw: 0, solid: true, outline: null, line: null, off: 0 };
  const at = (centre, half) => () => ({ space: { planOf: (id) => (id === t.id ? { ...far, centre, half } : far) }, entries: {} }), a = { land: 'bridge', path: '[[55,45],[55,65]]', width: 2, height: 2 };
  const laid = landOps(copy, a, at([500, 500], [1, 1])); assert.ok(laid.ops, JSON.stringify(laid));
  const no = landOps(copy, a, at([55, 45], [1, 1])); assert.equal(no.code, 'bridge.things-there'); assert.match(no.detail, new RegExp(`${t.id}, at 55,45`));
  assert.equal(landOps(copy, { ...a, only: 'kind' }, at([55, 45], [1, 1])).code, 'bridge.things-there', 'said before its kind is made');
  assert.ok(landOps(copy, a, at([55, 53], [1, 0.5])).ops, 'a boat on the water');
  assert.equal(landOps(copy, a, at([55, 55], [1, 10])).code, 'bridge.things-there', 'another bridge there');
});

test('#11069: a bridge is laid in a world that a release gave a kind, whose definition holds no record', () => {
  const given = world({ defs: [[`eden:table_hand@1220${'a'.repeat(64)}`, new Uint8Array(0)]] }), laid = landOps(given, { land: 'bridge', path: '[[55,45],[55,65]]', width: 2, height: 2 }, () => ({ space: { planOf: () => ({ centre: [500, 500], half: [0.2, 0.2], yaw: 0, solid: true, outline: null, line: null, off: 0 }) }, entries: {} }));
  assert.deepEqual(laid.ops?.map((o) => o.op), ['define', 'place'], JSON.stringify(laid));
});

test('#11069: a path with a bend lays the world\'s own bridge where the world walks it along its line, and is refused elsewhere', () => {
  const copy = world(), g = groundOf(copy), t = g.things[0], far = { centre: [500, 500], half: [0.2, 0.2], yaw: 0, solid: true, outline: null, line: null, off: 0 }, entries = { 'eden:bridge': { kind: 'eden:bridge', geometry: { bounds_mm: [10_000, 1000, 3000], deck: { width_mm: 3000, rise_mm: 1400 } } } }; // the home's file, which another world of it may have written
  const plans = (deck, centre = [500, 500]) => () => ({ space: { planOf: (id) => (id === t.id ? { ...far, centre } : far) }, entries, walks: deck ? ['eden:bridge'] : [] }), deck = true;
  const a = waterOf(['eden:bridge', '--path', '[[55,45],[57,55],[55,65]]', '--width', '2']), laid = landOps(copy, { ...a, only: 'bridge' }, plans(deck)), [op] = laid.ops;
  assert.deepEqual([laid.ops.length, op.op, op.kind, op.in, op.atUm, op.fields[16], op.fields[17], op.fields[4]], [1, 'place', 'eden:bridge', g.id, [0, 0, 0], [[55_000, 45_000], [57_000, 55_000], [55_000, 65_000]], 2000, { words: 'bridge' }]);
  assert.match(laid.says, /along 3 points, 2 m wide, which Souls walk along its bends/);
  assert.deepEqual(landOps(copy, { ...a, only: 'kind' }, plans(deck)), { ok: false, code: 'bridge.kind-here', detail: 'eden:bridge' }, 'its kind is the world\'s own: one edit');
  // a world that draws it and no more: as before, no picture that carries nobody
  const no = landOps(copy, a, plans()); assert.deepEqual([no.code, no.detail], ['bridge.bent', 'a bridge is straight here: this path leaves the line between its ends by 2 m']);
  // a straight one is the one with flights and rails in both, and takes a height
  for (const d of [deck, undefined]) assert.deepEqual(landOps(copy, { ...a, path: '[[55,45],[55.1,55],[55,65]]', height: 2 }, plans(d)).ops.map((o) => o.op), ['define', 'place']);
  const refusal = (more, centre) => { const r = landOps(copy, { ...a, ...more }, plans(deck, centre)); return r.code ?? r.says; };
  assert.deepEqual([refusal({ path: '[[55,51],[57,55],[55,65]]' }), refusal({ width: 0.5 }), refusal({ height: 2 }), refusal({}, [56.6, 53]), refusal({}, [57, 60]), refusal({}, [55, 44.4]), refusal({}, [53, 55])],
    ['bridge.wet-end', 'bridge.width', 'bridge.height', laid.says, 'bridge.things-there', 'bridge.things-there', laid.says], 'an end in the water, its sizes, a boat, a thing on its way, one before its end, one inside its bend');
});

test('#11069: on ground without heights a bridge is one edit and one bridge, and says whether it is walked', () => {
  const flat = world({ dug: false }), a = waterOf(['eden:bridge', '--path', '[[0,0],[4,6],[0,12]]', '--in', 'g-1']), plans = (deck) => () => ({ entries: {}, walks: deck ? ['eden:bridge'] : [] });
  assert.equal(landOps(flat, { ...a, only: 'kind' }, plans()).code, 'bridge.kind-here');
  assert.match(landOps(flat, { ...a, only: 'bridge' }, plans()).says, /a picture that carries nobody/);
  assert.match(landOps(flat, { ...a, only: 'bridge' }, plans(true)).says, /Souls walk it along its line/);
});

/** `god <words>`' answer on `copy`, as the daemon asks for it: its flags read by the verb, or refused. */
const god = (copy, ...words) => {
  const asked = reading(requestOf(words).req.world), out = landOps(copy, asked.words);
  return out.ok === false ? out : asked.unread() ?? out;
};

test('#11583: a flag the shape does not go by is refused by name, with those it has, and nothing is made', () => {
  const copy = world(), says = (...w) => { const a = god(copy, 'land', ...w); return a.code ? [a.code, a.flags, /goes by (.*) here/.exec(a.detail)?.[1]] : a.says; };
  const [code, flags, goes] = says('raise', '--at', '20,20', '--face', '5');
  assert.deepEqual([code, flags, ['--at', '--radius', '--amount', '--height'].every((f) => goes.split(', ').includes(f)), goes.includes('--face')], ['flag.does-nothing', ['--face'], true, false]);
  assert.deepEqual(says('plateau', '--rect', '30,-40,20,16', '--level', '4').slice(0, 2), ['flag.does-nothing', ['--level']]);
  assert.deepEqual(says('terrace', '--rect', '30,-40,20,16', '--step', '1', '--level', '2').slice(0, 2), ['flag.does-nothing', ['--level']], 'steps have no level');
  assert.deepEqual(says('hill', '--at', '0,0', '--path', '[[0,0],[9,9]]').slice(0, 2), ['flag.does-nothing', ['--at']]);
  assert.deepEqual(says('water', `${S}-93`, '--level', '-0.3', '--by', '2').slice(0, 2), ['flag.does-nothing', ['--by']]);
  assert.deepEqual(says('extend', '--toward', 'e', '--metres', '48', '--bounds', '0,0,900,900').slice(0, 2), ['flag.does-nothing', ['--toward', '--metres']]);
  const pond = god(copy, 'place', 'eden:pond', '--at', '-20,-60', '--width', '8');
  assert.match(pond.detail, /^--width does nothing in this command, so nothing was sent\. `place eden:pond` goes by --at, --size, /, 'in the words it was asked in');
  // what each one does take goes as it did
  for (const w of [['raise', '--at', '20,20', '--amount', '5'], ['cliff', '--path', '[[-50,0],[50,0]]', '--steps', '3', '--side', '-1', '--face', '2', '--width', '9'], ['pond', '--circle', '-20,-60,8', '--depth', '2', '--edge', '1', '--title', 'Pond', '--flood'],
    ['extend', '--bounds', '0,0,900,900']]) assert.equal(typeof says(...w), 'string', w.join(' '));
  assert.ok(god(copy, 'place', 'eden:river', '--at', '-20,-60', '--size', '20x4', '--title', 'Brook', '--flood').ops);
  assert.deepEqual([says('cliff', '--path', '[[0,0],[9,0]]', '--side', '0.3')[0], says('cliff', '--path', '[[0,0],[9,0]]', '--steps', '2.6')[0]], ['land.flag', 'land.flag'], 'no value is rounded to another');
});

test('#11583: the answer says what the ground does, measured, and a shape\'s size as it is', () => {
  const copy = world(), says = (...w) => { const a = god(copy, 'land', ...w); return a.says ?? a.detail; };
  assert.match(says('hill', '--at', '10,-20', '--height', '8', '--radius', '30'), /^a hill 8 m high and 60 m across, its middle at 10,-20; the ground itself rises 7\.\d+ m at most: /);
  // ten metres of slope from each side of a 16 m wide plateau: its middle is not at its height; with none said, they fit in it (#11609)
  assert.match(says('plateau', '--rect', '30,-40,20,16', '--edge', '10'), /^a plateau 4 m high, 20 by 16 m, its outer 10 m a slope; the ground itself rises 3\.1\d* m at most: /);
  assert.match(says('plateau', '--rect', '30,-40,20,16'), /^a plateau 4 m high, 20 by 16 m, its outer 4 m a slope; the ground itself rises 4 m at most: /);
  assert.match(says('cliff', '--path', '[[-50,0],[50,0]]'), /^a cliff 10 m high and 100 m long, its south side up, /);
  assert.match(says('cliff', '--path', '[[0,-50],[0,50]]', '--side', '-1'), /, its east side up, /);
  assert.match(says('raise', '--at', '95,95', '--radius', '60'), /; part of it lies past the edge of the ground, where nothing changed: land extend makes more$/);
  assert.match(says('water', `${S}-93`, '--level', '30'), /^the water's level is 30 m, 30\.\d+ m over its lowest bank, so it stands higher than the ground beside it; at -\d\.\d+ m it lies within its banks$/);
  assert.match(says('water', `${S}-93`, '--level', '-30'), /under its bed, .*: no water is seen$/);
});

test('#11583: a cliff\'s high side is where the answer says, a floor is as wide as asked, and a long ditch goes to its end', () => {
  const copy = world(), before = groundOf(copy), rowsOf = (a) => new Map(a.ops.find((o) => o.op === 'rows').rows.map(([tx, tz, h]) => [`${tx},${tz}`, Buffer.from(h.hex, 'hex')]));
  const changeAt = (a, x, z) => { // how much the nearest point of the ground went up, mm
    const rows = rowsOf(a), size = before.tileMm / 1000, tx = Math.floor(x / size), tz = Math.floor(z / size), t = before.tiles.find((q) => q.tx === tx && q.tz === tz), n = Math.sqrt(t.heights.length) - 1;
    const k = Math.round(((z - tz * size) / size) * n) * (n + 1) + Math.round(((x - tx * size) / size) * n), to = rows.get(`${tx},${tz}`);
    return to ? to.readInt32LE(k * 4) - t.heights[k] : 0;
  };
  const cliff = god(copy, 'land', 'cliff', '--path', '[[-50,0],[50,0]]');
  assert.ok(changeAt(cliff, 0, 12) > 9000 && changeAt(cliff, 0, -12) === 0, 'south is +z');
  const ditch = god(copy, 'land', 'ditch', '--path', '[[-60,0],[60,0]]', '--width', '12', '--depth', '5', '--edge', '1'), form = JSON.parse(Buffer.from(ditch.ops[0].fields[Object.keys(ditch.ops[0].fields).find((k) => ditch.ops[0].fields[k]?.hex)].hex, 'hex'));
  assert.equal(form.w, 6, 'the landform counts it to either side');
  assert.ok(changeAt(ditch, 0, 0) < -4000 && changeAt(ditch, 0, 9) === 0, 'and 9 m from its middle nothing is dug');
  const long = god(copy, 'land', 'ditch', '--path', '[[-90,0],[2000,0]]'), path = JSON.parse(Buffer.from(Object.values(long.ops[0].fields).find((v) => v?.hex).hex, 'hex')).path;
  assert.ok(path.length <= 512); assert.deepEqual(path.at(-1), [2000, 0]);
  assert.match(long.says, /2090 m long/);
});

test('#11583: the points a landform\'s path may hold are no limit for the banks of a water', () => {
  const copy = world(), round = (n) => JSON.stringify(Array.from({ length: n }, (_, i) => [Math.round((-20 + 8 * Math.cos((i * 2 * Math.PI) / n)) * 1000) / 1000, Math.round((-60 + 8 * Math.sin((i * 2 * Math.PI) / n)) * 1000) / 1000]));
  const pond = god(copy, 'land', 'pond', '--area', round(512), '--flood');
  assert.ok(pond.ops, JSON.stringify(pond)); assert.match(pond.says, /; the ground itself /);
  assert.equal(god(copy, 'land', 'ditch', '--path', JSON.stringify(Array.from({ length: 513 }, (_, i) => [i / 10, 0]))).code, 'land.flag', 'a path has one');
});

test('#11583: a hill is in the way by its round foot, not by the corners of its square; what has boxes, an outline or no round foot stays as it was', () => {
  const plan = (o) => ({ centre: [0, 0], half: [0.25, 0.25], yaw: 0, solid: false, outline: null, line: null, off: 0, ...o }), reach = (rings) => Math.round(Math.max(...rings.flat().map(([x, z]) => Math.hypot(x, z))));
  const inside = (ring, x, z) => ring.every((p, i) => { const q = ring[(i + 1) % ring.length]; return (q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]) >= 0; });
  for (const [kind, r] of [['hill', 80], ['mountain', 200]]) {
    const e = JSON.parse(readFileSync(new URL(`../../../kit/share/content/kinds/places/${kind}.json`, import.meta.url), 'utf8')), [ring] = footprints(plan(), e);
    assert.equal(ring.length, 24, kind); assert.ok(inside(ring, r - 0.1, 0) && inside(ring, 0, -(r - 0.1)), 'its foot is in the way');
    assert.ok(!inside(ring, r * 0.8, r * 0.8), 'the corner of its square is free');
    assert.ok(Math.abs(reach(footprints(plan({ scale: 0.5 }), e)) - r / 2) <= 1, 'half as large, half the foot');
    assert.equal(footprints(plan({ outline: [[0, 0], [9, 0], [9, 9]] }), e).length, 0);
    assert.deepEqual(footprints(plan({ solid: true, half: [3, 1] }), e)[0].length, 4, 'one with boxes, by them');
  }
  const made = (shapes) => footprints(plan(), { geometry: { bounds_mm: [8000, 3000, 6000], parts: shapes } })[0], cyl = { kind: 'cyl', at: [0, 1000, 0], r: 1000, h: 2000 };
  assert.equal(made([cyl]).length, 24);
  for (const other of [[{ kind: 'box', at: [0, 500, 0], size: [1000, 1000, 1000] }], [cyl, { ...cyl, at: [3000, 1000, 0] }], [{ ...cyl, roll: 90_000 }], [{ ...cyl, scale: [1000, 1000, 2000] }]]) assert.equal(reach([made(other)]), 5, 'its whole size, as before');
  // a crown over a trunk: room for a pond beside the trunk, not for a bridge through the crown
  const tree = { geometry: { bounds_mm: [6000, 7000, 6000], parts: [{ ...cyl, r: 300, h: 3000, at: [0, 1500, 0] }, { kind: 'sphere', at: [0, 5500, 0], r: 3000 }] } };
  assert.deepEqual([reach(footprints(plan(), tree)), reach(footprints(plan(), tree, 4000))], [0, 4]);
  assert.equal(reach(footprints(plan({ scale: 0.5 }), tree)), 2, 'half as large, its crown comes under a body\'s height and is in the way');
});

test('#11609: every shape takes every way of saying where, and another word for it; the answer says how it was read', () => {
  const copy = world(), says = (...w) => { const a = god(copy, 'land', ...w); return a.ok === false ? `${a.code}: ${a.detail}` : a.says; };
  const WAYS = [['--at', '20,20'], ['--at', '20,20', '--radius', '8'], ['--at', '20,20', '--size', '12x8'], ['--rect', '20,20,12,8'], ['--circle', '20,20,8'], ['--area', '[[10,10],[30,10],[30,20],[10,20]]'], ['--path', '[[10,20],[40,20]]'], ['--near', '20,20']];
  for (const land of ['raise', 'lower', 'flatten', 'fill', 'smooth', 'knoll', 'hill', 'mountain', 'plateau', 'terrace', 'valley', 'ditch', 'cliff', 'ramp']) for (const way of WAYS) {
    const a = god(copy, 'land', land, ...way);
    if (land === 'mountain' && a.code === 'edit.terrain-under-soul') continue; // 400 m across
    assert.ok(a.ops?.some((o) => o.op === 'rows' && o.rows.length), `land ${land} ${way.join(' ')}: ${JSON.stringify(a).slice(0, 300)}`);
    assert.match(a.says, /; the ground itself /);
  }
  for (const land of ['pond', 'lake', 'river', 'channel']) for (const way of WAYS) {
    const a = god(copy, 'land', land, ...way, '--flood');
    assert.ok(a.ops || a.code === 'land.steep', `land ${land} ${way.join(' ')}: ${JSON.stringify(a).slice(0, 300)}`); // a river has one level; this ground is wavy
  }
  // a word that means a shape; a height and a depth by what the shape does
  assert.match(says('hole', '--at', '20,20', '--radius', '8', '--depth', '2'), /^hole as lower: the ground is lowered by 2 m at 20,20, /);
  assert.match(says('Trench', '--path', '[[10,20],[40,20]]', '--height', '2'), /^Trench as ditch: a ditch 2 m deep and 30 m long, /);
  assert.match(says('raise', '--at', '20,20', '--height', '5'), /^the ground is raised by 5 m at 20,20, /);
  assert.match(says('lower', '--path', '[[10,20],[40,20]]', '--amount', '2'), /^a ditch 2 m deep/);
  assert.deepEqual([/lowered by 3 m/.test(says('lower', '--at', '20,20')), /^a ditch 3 m deep/.test(says('lower', '--path', '[[10,20],[40,20]]'))], [true, true], 'as deep along a path as at a spot');
  // a size its name does not go: made, and what it is by its size
  assert.match(says('hill', '--at', '20,20', '--radius', '8', '--height', '3'), /^a hill, by its size a knoll, 3 m high and 16 m across, /);
  assert.match(says('hill', '--at', '20,20', '--height', '3'), /^a hill, by its size a knoll, 3 m high and 19\.2 m across, /, 'as wide as a hill of its height');
  assert.match(says('hill', '--at', '20,20', '--height', '20'), /^a hill 20 m high and 160 m across, /, 'one within its sizes as before');
  for (const [h, name] of [['15', 'a hill, by its size a knoll,'], ['16', 'a hill'], ['60', 'a hill']]) assert.ok(says('hill', '--at', '20,20', '--radius', '5', '--height', h).startsWith(`${name} ${h} m high and 10 m across, `), `${h} m high, 10 across`);
  // over an area all of it goes up, with a slope at its edge
  assert.match(says('raise', '--rect', '20,20,40,24', '--amount', '2'), /^the ground is raised by 2 m over 40 by 24 m, its outer 4 m a slope; the ground itself rises 2 m at most: /);
  assert.match(says('hill', '--rect', '20,20,60,12', '--height', '4'), /^a ridge along it, for the area is long: a ridge, for a hill, by its size a knoll, 4 m high, 48 m long and 12 m across/);
  assert.match(says('valley', '--at', '20,20', '--radius', '8'), /^16 m from west to east, --path .* lays it another way: a valley 8 m deep and 16 m long/);
  assert.match(says('terrace', '--at', '20,20', '--width', '12', '--height', '3'), /^a terrace level at [-\d.]+ m, 12 by 12 m, /);
  // a hole is filled whole, level with the ground at its edge: not less and less from its middle
  const hole = landformOf('fill', { at: '20,20', radius: '6' }, (x, z) => (Math.hypot(x - 20, z - 20) < 5.9 ? -3 : 0), 'l').landform;
  assert.deepEqual([hole.kind, hole.level, hole.edge, hole.area.length, Math.round(Math.max(...hole.area.map(([x]) => x)))], ['terrace', 0, 2, 24, 28], 'and its slope lies outside of it');
  // what is no shape names the command that makes it
  for (const [w, how] of [['wall', /`place <kind> --at x,z`/], ['island', /`land lake /], ['beach', /`ground <palette> --area <place>`/], ['move', /`undo`/]]) assert.throws(() => requestOf(['land', w, '--at', '1,2']), how);
  assert.throws(() => requestOf(['land', 'swamp', '--at', '1,2']), /land raise, lower, .*, not swamp$/);
  assert.match(says('hill'), /^land\.flag: where\? --at x,z with --radius m or /);
});

test('#11609: a landform is named, goes beside a thing or over a place, and ground that is level already is no refusal', () => {
  const copy = world(), g = groundOf(copy), outline = (a) => a.ops[0].fields[11].map(([x, z]) => [x / 1000, z / 1000]), mid = (a) => [0, 1].map((k) => outline(a).reduce((s, p) => s + p[k], 0) / outline(a).length);
  assert.deepEqual(god(copy, 'land', 'hill', '--at', '10,-20', '--title', 'Lookout').ops[0].fields[4], { words: 'Lookout' });
  // beside a cup: near it, and over no thing, no water and nobody
  const cup = g.things[3], at = [Number(cup.position[0]) / 1e6, Number(cup.position[2]) / 1e6], a = god(copy, 'land', 'knoll', '--near', cup.id, '--radius', '5', '--height', '2');
  assert.ok(a.ops, JSON.stringify(a)); assert.match(a.says, new RegExp(`^beside ${cup.id}, round [-\\d.,]+: a knoll 2 m high`));
  const far = Math.hypot(mid(a)[0] - at[0], mid(a)[1] - at[1]);
  assert.ok(far > 5 && far < 40, `${far} m away`);
  for (const t of g.things) assert.ok(Math.hypot(Number(t.position[0]) / 1e6 - mid(a)[0], Number(t.position[2]) / 1e6 - mid(a)[1]) >= 5, `${t.id} stands free`);
  for (const w of [['place', 'eden:pond', '--near', cup.id, '--size', '6x6'], ['place', 'eden:hill', '--beside', cup.id, '--radius', '5', '--height', '2'], ['land', 'pond', '--near', cup.id, '--size', '6x6']]) assert.match(god(copy, ...w).says ?? JSON.stringify(god(copy, ...w)), /^beside /, w.join(' '));
  assert.equal(god(copy, 'land', 'knoll', '--near', `${S}-9999`).code, 'land.near');
  assert.equal(god(copy, 'land', 'mountain', '--near', cup.id).code, 'land.things-there', 'no room for 400 m');
  // what changes the ground there is means the place it is near; a new shape, and what is near a thing, goes beside it
  const water = `${S}-93`, tri = [[50, 50], [60, 50], [55, 60]];
  for (const [land, ...more] of [['fill', '--level', '1'], ['flatten', '--level', '1'], ['raise', '--amount', '2'], ['lower']]) {
    const it = god(copy, 'land', land, '--near', water, ...more);
    // what is filled is filled to its own edge: the slope lies round it
    assert.deepEqual([outline(it), it.says.startsWith(`over ${water} itself: `)], [land === 'fill' ? [[48.21, 50.89], [48.3, 48.95], [50, 48], [60, 48], [61.7, 48.95], [61.79, 50.89], [56.79, 60.89], [55, 62], [53.21, 60.89]] : tri, true], land);
  }
  assert.match(god(copy, 'land', 'smooth', '--near', water).says, new RegExp(`^over ${water} itself: the ground is evened out by 50% at 55,55, `));
  assert.match(god(copy, 'land', 'fill', '--near', water, '--radius', '9', '--level', '1').says, new RegExp(`^round the middle of ${water}: the ground is levelled to 1 m over 22 by 22 m`));
  assert.deepEqual(outline(god(copy, 'fill', water, '--level', '1')), outline(god(copy, 'land', 'fill', '--near', water, '--level', '1')), '`fill <id>` is over that place');
  assert.deepEqual(outline(god(copy, 'land', 'fill', '--near', water, '--level', '1', '--edge', '0.5')).length, 9, 'as steep as said');
  assert.match(god(copy, 'land', 'flatten', '--near', cup.id, '--radius', '3').says, /^beside /);
  assert.match(god(copy, 'land', 'knoll', '--near', water, '--radius', '5', '--height', '2').says, /^beside /);
  // a water stays where the ground goes over it: said, with what takes it away
  const gone = new RegExp(`; water ${water} is still there, under the ground: .remove ${water}. takes it away`), part = new RegExp(`; water ${water} is still there, seen over \\d+% of where it was: `);
  assert.match(god(copy, 'land', 'fill', '--near', water, '--level', '1').says, gone);
  assert.match(god(copy, 'land', 'hill', '--at', '55,55', '--height', '20', '--radius', '40').says, gone);
  assert.match(god(copy, 'land', 'raise', '--at', '50,50', '--radius', '6', '--amount', '4').says, part);
  for (const w of [['flatten', '--rect', '20,20,10,10'], ['lower', '--near', water, '--amount', '2']]) assert.doesNotMatch(god(copy, 'land', ...w).says, /still there/, w.join(' '));
  assert.match(god(copy, 'land', 'bridge', '--near', cup.id).detail, /is no water: a bridge goes --near <id of a water>/);
  // over a place, or at a spot in it; another thing is no ground
  assert.match(god(copy, 'land', 'knoll', '--in', `${S}-94`, '--at', '10,-20', '--radius', '5').says, /^a knoll /, 'a place that is no water');
  assert.deepEqual(outline(god(copy, 'land', 'raise', '--in', `${S}-93`, '--amount', '1')), [[50, 50], [60, 50], [55, 60]]);
  assert.match(god(copy, 'land', 'knoll', '--in', `${S}-93`, '--at', '55,54', '--radius', '4').says, /^a knoll /);
  assert.deepEqual([god(copy, 'land', 'knoll', '--in', `${S}-93`, '--at', '10,-20', '--radius', '5').code, god(copy, 'land', 'knoll', '--in', cup.id).code], ['land.in', 'land.in']);
  // on ground that is level all over
  const flat = [['flatten', '--rect', '60,-60,20,20', '--level', '0'], ['raise', '--at', '900,900'], ['raise', '--at', '20,20', '--amount', '0']].map((w) => god(world({ level: true }), 'land', ...w));
  assert.deepEqual([flat[0].now, flat[1].code, flat[2].code], [true, 'land.nothing', 'land.nothing'], JSON.stringify(flat));
  assert.match(flat[0].says, /^the ground is so already, so nothing was sent: the ground is levelled to 0 m over 20 by 20 m/);
  assert.match(flat[1].detail, /past the edge/); assert.match(flat[2].detail, /too low or too small/);
});

test('#11633: a hill or a lake whose edge reaches a house keeps clear of it by itself, and says how; --exact refuses with both as commands', () => {
  const copy = world({ level: true, house: [30, 0] }), h = `${S}-700`, ask = (...w) => god(copy, 'land', ...w);
  // the cells are 3 m wide, so the ground changes to the end of the one that the edge is in
  const small = ask('hill', '--at', '0,0', '--height', '6', '--radius', '30');
  assert.ok(small.ops, JSON.stringify(small));
  assert.match(small.says, new RegExp(`^2\\d(\\.5)? m from its middle to its edge, not 30: eden:house ${h} stands 24 m from its middle; --exact keeps to what was asked\\. a hill 6 m high`));
  const beside = ask('hill', '--at', '22,0', '--height', '4', '--radius', '16');
  assert.ok(beside.ops, JSON.stringify(beside));
  assert.match(beside.says, new RegExp(`^\\d+(\\.\\d+)? m further on \\(.*\\): eden:house ${h} stands where the ground would change; --exact keeps`));
  const exact = ask('hill', '--at', '22,0', '--height', '4', '--radius', '16', '--exact');
  assert.equal(exact.code, 'land.building-there', JSON.stringify(exact));
  // each command it gives is one that goes as it stands
  const given = [...exact.detail.matchAll(/`land ([^`]+)`/g)].map((m) => m[1].match(/'[^']*'|\S+/g).map((w) => w.replace(/^'|'$/g, '')));
  assert.equal(given.length, 1 + /smaller:/.test(exact.detail), exact.detail);
  for (const w of given) { const made = ask(...w, '--exact'); assert.ok(made.ops, `${w.join(' ')}: ${JSON.stringify(made)}`); }
  // a shape about its very ground is not made elsewhere; one that reaches no house says nothing new
  const flat = ask('flatten', '--at', '30,0', '--radius', '5', '--height', '2'); assert.equal(flat.code, 'land.building-there', JSON.stringify(flat));
  for (const far of [ask('hill', '--at', '-50,0', '--height', '6', '--radius', '20'), ask('hill', '--at', '-50,0', '--height', '6', '--radius', '20', '--exact')]) assert.match(far.says, /^a hill 6 m high/);
});

test('#11610: a lake made smaller for a house leaves ground to walk on before its wall', () => {
  const copy = world({ level: true, house: [30, 0] });
  for (const x of [0, 1, 2, 3]) {
    const lake = god(copy, 'land', 'lake', '--at', `${x},0`, '--radius', '30', '--flood'), edge = Number(/^([\d.]+) m from its middle to its edge, not 30/.exec(lake.says)?.[1]);
    assert.ok(edge > 0 && x + edge <= 22, `${x}: ${lake.says ?? JSON.stringify(lake)}`);
  }
});

test('#11633: a lake is made clear of the things too, and what is asked for as a thing goes the same way', () => {
  const copy = world({ level: true, house: [30, 0] }), lake = god(copy, 'place', 'eden:lake', '--circle', '22,0,14', '--flood');
  assert.ok(lake.ops, JSON.stringify(lake));
  assert.match(lake.says, /--exact keeps to what was asked/);
  const exact = god(copy, 'place', 'eden:lake', '--circle', '22,0,14', '--flood', '--exact');
  assert.equal(exact.code, 'land.building-there', JSON.stringify(exact));
  // without --flood it lies where no thing would sink
  const dry = god(copy, 'place', 'eden:lake', '--circle', '22,0,14'); assert.ok(dry.ops ?? dry.code === 'land.things-there', JSON.stringify(dry));
  // what was said yes to is in the commands it gives, and goes as it stands
  const given = [...exact.detail.matchAll(/`place ([^`]+)`/g)].map((m) => m[1].split(' ')); assert.ok(given.length, exact.detail);
  for (const w of given) { assert.equal(w.at(-1), '--flood'); assert.ok(god(copy, 'place', ...w, '--exact').ops, w.join(' ')); }
});
