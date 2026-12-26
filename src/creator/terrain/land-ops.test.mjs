// soulsimulation/soulsimulation#8466: `landOps` reads only the open ground's own children, reads heights by a tile index
// and skips the tiles a landform keeps, and the ops it makes are byte for byte the ones it made before. A small world
// in this file (a root, the open ground with tiles, 150 things on it in chunks, places, a water, a body, a thing in a
// slot of the ground) stands in for the copy; each verb's answer is compared with its digest from the client before
// the change (soul main at cc3e4c1dc). No world, no library.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { encode } from '../../history/day.mjs';
import { footprints, groundOf, heightsOn, landOps } from './land.mjs';
import { waterOf } from './water.mjs';

const SCOPE = Uint8Array.from(Buffer.alloc(16, 0x4d));
const hashOf = (bytes) => createHash('sha256').update(bytes).digest('hex');
const N = 8, TILE_MM = 24_000;

/** The small world as a copy: `roots()` and `record(hash)` as `wire.Copy` answers them. */
function world({ dug = true, defs = [] } = {}) {
  const records = new Map();
  const put = (m) => { const b = encode(m), h = hashOf(b); records.set(h, b); return Uint8Array.from(Buffer.from(h, 'hex')); };
  const id = (c) => [SCOPE, c];
  // 64 tiles of 24 m over [-96, 96] m, 8 cells a side, heights a tilted wave in mm
  const tiles = [];
  for (let tz = -4; tz < 4; tz++) {
    for (let tx = -4; tx < 4; tx++) {
      const h = new Int32Array((N + 1) * (N + 1));
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = tx * N + i, z = tz * N + j; h[j * (N + 1) + i] = 200 * ((3 * x + z) % 7) - 35 * z; }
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

/** An answer without the words #11054 added after the ones it had (what stands under water now). */
const asBefore = (r) => (r.says ? { ...r, says: r.says.replace(/; under water now, .*$/, '') } : r);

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
/** Each case's digest from the client before #8466, and the ground's. */
const BEFORE = {
  ground: 'd009b3eb1f2f170e',
  'hill 10,-20': '7afb6dc4ee26aad7',
  'hill -40,35': '9517f17766c6284d',
  'mountain 0,0': 'cd5551443c966887',
  'knoll 70,70': '70817abd85324754',
  'pond 20,30,6': '069050bae844ad24',
  'lake -30,-30,25': '3ee61235bd4b0fe1',
  'raise 5,5': '9b0de5ab1dd8ca5f',
  'flatten -60,10': '11ab109477c00aae',
  'valley [[-50,-50],[40,30]]': '56fb8f670fcceb61',
  'plateau 30,-40,20,16': '1db8fb3ce538bd29',
  'hill -80,-80': '5a1261e612cef3d7',
  'water 4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d-93': '6ddc8b5d1a97d484',
  'extend e': '82bbe569c1d8ab47',
  'expand 260': 'a2388f47104e83d4',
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
