// soulsimulation/soulsimulation#7239: an entry applied to a real `wire.Copy` (replica's WASM package, which checks every record
// against its hash) gives the records and roots a world sealing the same state gives, chunks of children included;
// what it does not apply leaves the copy as it was.

import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { decode } from '../brief/copy.mjs';
import { DEFAULT_PKG } from '../daemon/client.mjs';
import { CopySaver, loadInto, readSaved } from '../daemon/saved-copy.mjs';
import { applyEntry, encode, hashOf, indexAgrees, placeNode } from './apply.mjs';
import { Near } from './near.mjs';

const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });

const S = Uint8Array.from(Buffer.alloc(16, 0x2b)), SOUL = Uint8Array.from(Buffer.alloc(16, 0x5a));
const PUBLIC = new Map([[1, 1]]);
const hex = (b) => Buffer.from(b).toString('hex');
const VERSION = [Uint8Array.from(Buffer.alloc(16, 1)), [S, 0], 1, 40];
const pose = (frame, x) => new Map([[1, frame], [2, [x, 0, 0]], [3, [1_000_000, 0, 0, 0]], [4, new Map([[1, 1]])]]);
const handOff = (id, frame, x, at) => new Map([[1, id], [2, at], [3, new Map([[1, 2]])], [4, new Map([[1, 1]])], [5, pose(frame, x)], [6, [1000, 0, 0]], [7, [0, 0, 0]]]);

/**
 * A world's records for a root holding a room with `n` bodies (chunked past 64, as a world with CHUNKED seals them:
 * here simply runs of 64), the room's big field held apart (key 0), and `state` giving each body's x and field 20.
 */
function sealed(n, state) {
  const records = new Map();
  const put = (m) => { const b = encode(m), h = hashOf(m, b); records.set(hex(h), b); return h; };
  const room = [S, 2], body = (k) => [SOUL, 100 + k];
  const bodies = [];
  for (let k = 0; k < n; k++) {
    const s = state(k), m = new Map([[1, body(k)], [2, 'souls:body'], [3, room], [5, PUBLIC], [6, new Map([[20, s.f]])], [9, []]]);
    if (s.slot !== undefined) m.set(4, s.slot);
    const frame = s.slot !== undefined ? [room, s.slot] : [room];
    if (s.moving) { const h = handOff(body(k), frame, s.x, s.at); h.set(3, h.get(4)); m.set(8, h); } else m.set(7, pose(frame, s.x));
    if (s.holds) m.set(10, s.holds.map(([c, f]) => put(new Map([[1, [SOUL, c]], [2, 'eden:cup'], [3, body(k)], [5, PUBLIC], [6, new Map([[20, f]])], [7, pose([body(k)], 0)], [9, []]]))));
    bodies.push(put(m));
  }
  const listed = n <= 64 ? bodies : Array.from({ length: Math.ceil(n / 64) }, (_, c) => put(new Map([[5, PUBLIC], [10, bodies.slice(c * 64, c * 64 + 64)]])));
  const terrain = put(new Map([[1, room], [5, PUBLIC], [6, new Map([[40, 'x'.repeat(2000)]])]]));
  const r = put(new Map([[0, [[40, terrain]]], [1, room], [2, 'souls:room'], [3, [S, 1]], [5, PUBLIC], [6, new Map()], [7, pose([[S, 1]], 0)], [9, []], [10, listed]]));
  const root = put(new Map([[1, [S, 1]], [2, 'souls:place'], [5, PUBLIC], [6, new Map([[3, 'Eden']])], [9, []], [10, [r]]]));
  return { records, root, answer: encode(new Map([[1, VERSION], [21, [root]], [25, [[S, 1]]]])) };
}

/** A copy synced from a world's records, as the daemon syncs one through the gateway. */
function synced(w) {
  const copy = new wire.Copy();
  copy.onHashes(w.answer);
  for (let n = 1; ; n++) {
    const ask = copy.next(BigInt(n));
    if (ask.length === 0) break;
    copy.onRecords(encode(new Map([[20, n], [22, decode(ask).get(22).map((h) => w.records.get(hex(h)))]])));
  }
  copy.finish();
  return copy;
}

const entry = (seq, changes, more = []) => new Map([[1, seq], [6, [SOUL, 100]], [7, changes], ...more]);
const motion = (k, x, at, room = [S, 2]) => new Map([[1, 7], [2, handOff([SOUL, 100 + k], [room], x, at)]]);
const set = (k, f, v) => new Map([[1, 4], [2, [SOUL, 100 + k]], [3, f], [4, v]]);
const rootOf = (copy) => Object.values(JSON.parse(copy.roots()))[0];

for (const n of [3, 150]) {
  test(`a set and a motion sample applied give the world's own records and root (${n} bodies)`, () => {
    const before = (k) => ({ x: k * 1000, f: k, moving: false });
    const copy = synced(sealed(n, before));
    const w = sealed(n, before);
    const r = applyEntry(copy, entry(40, [motion(1, 5000, 7_000_000), set(2, 20, 99)]), w.answer);
    assert.equal(r.ok, true, r.why);
    const after = sealed(n, (k) => (k === 1 ? { x: 5000, f: 1, moving: true, at: 7_000_000 } : k === 2 ? { ...before(k), f: 99 } : before(k)));
    assert.equal(rootOf(copy), hex(after.root), 'the root hash a world sealing the same state gives');
    // Every record the copy holds is one the world holds.
    const seen = [rootOf(copy)];
    for (let k = 0; k < seen.length; k++) {
      const b = copy.record(seen[k]);
      assert.ok(after.records.has(seen[k]), `record ${seen[k]} is the world's`);
      const m = decode(b);
      for (const c of m.get(10) ?? []) seen.push(hex(c));
    }
    // The records went in through the library, as answers to its own requests.
    assert.ok(r.records >= 3 && r.frames.length >= 1);
    // A second sample of the same body applies on the applied copy.
    const r2 = applyEntry(copy, entry(41, [motion(1, 6000, 8_000_000)]), w.answer);
    assert.equal(r2.ok, true, r2.why);
    const again = sealed(n, (k) => (k === 1 ? { x: 6000, f: 1, moving: true, at: 8_000_000 } : k === 2 ? { ...before(k), f: 99 } : before(k)));
    assert.equal(rootOf(copy), hex(again.root));
  });
}

test('applies to bodies in different chunks, one after another, keep the index the tree walk gives (souls#7611)', () => {
  const before = (k) => ({ x: k * 1000, f: k, moving: false });
  const copy = synced(sealed(150, before));
  const w = sealed(150, before);
  const f = new Map();
  for (const [seq, k] of [[40, 1], [41, 100], [42, 1], [43, 149], [44, 70], [45, 100]]) {
    f.set(k, seq);
    const r = applyEntry(copy, entry(seq, [set(k, 20, seq)]), w.answer);
    assert.equal(r.ok, true, r.why);
    assert.ok(indexAgrees(copy), `the index after entry ${seq}`);
  }
  const after = sealed(150, (k) => (f.has(k) ? { ...before(k), f: f.get(k) } : before(k)));
  assert.equal(rootOf(copy), hex(after.root));
});

test('a move to another slot of the same parent stands the node still there', () => {
  const st = (k) => ({ x: k, f: k, moving: k === 0, at: 5 });
  const w = sealed(3, st), copy = synced(w);
  const move = new Map([[1, 3], [2, [SOUL, 100]], [3, [[S, 2]]], [4, pose([[S, 2], 3], 70)]]);
  const r = applyEntry(copy, entry(40, [move]), w.answer);
  assert.equal(r.ok, true, r.why);
  assert.equal(rootOf(copy), hex(sealed(3, (k) => (k === 0 ? { x: 70, f: 0, moving: false, slot: 3 } : st(k))).root));
  const away = new Map([[1, 3], [2, [SOUL, 101]], [3, [[S, 2]]], [4, pose([[S, 9]], 70)]]);
  assert.deepEqual(applyEntry(copy, entry(41, [away]), w.answer).why, 'crosses-nodes');
});

test('a copy saved after an entry was applied loads (K07): the saver is given the hashes answer the copy took', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'souls-apply-'));
  try {
    const paths = { copy: join(dir, 'copy.records'), copyHead: join(dir, 'copy.json') }, identity = { world: 'w' };
    const w = sealed(3, (k) => ({ x: k, f: k, moving: false })), copy = new wire.Copy();
    const saver = new CopySaver({ paths, identity, copy, every: 0 });
    copy.onHashes(w.answer);
    for (let n = 1; ; n++) {
      const ask = copy.next(BigInt(n));
      if (ask.length === 0) break;
      const answer = encode(new Map([[20, n], [22, decode(ask).get(22).map((h) => w.records.get(hex(h)))]]));
      copy.onRecords(answer);
      saver.took(ask, answer);
    }
    const done = JSON.parse(copy.finish());
    saver.synced({ hashes: w.answer, version: 'v', cursor: 'c', changed: true, held: done.held, heldBytes: done.heldBytes });
    const r = applyEntry(copy, entry(40, [set(1, 20, 99)]), w.answer);
    assert.equal(r.ok, true, r.why);
    for (const [ask, answer] of r.frames) saver.took(ask, answer);
    saver.synced({ hashes: r.hashes, version: 'v', cursor: 'c', changed: true, held: r.held, heldBytes: r.heldBytes });
    clearTimeout(saver.timer);
    saver.timer = null;
    await saver.save();
    const loaded = new wire.Copy();
    loadInto(loaded, readSaved(paths, identity));
    assert.equal(rootOf(loaded), rootOf(copy));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('what is not applied leaves the copy as it was, and says why', () => {
  const st = (k) => ({ x: k, f: k, moving: false });
  const w = sealed(3, st), copy = synced(w), root = rootOf(copy);
  const cases = [
    [entry(40, [new Map([[1, 2], [2, [SOUL, 100]]])]), 'change-2'],
    [entry(40, [motion(1, 5, 1, [S, 9])]), 'frame-mismatch'],
    [entry(40, [set(7, 20, 1)]), 'node-not-held'],
    [entry(40, [set(1, 20, 'y'.repeat(1100))]), 'field-large'],
    [entry(40, [set(1, 20, 1)], [[9, new Map()]]), 'transfer'],
    [entry(40, [set(1, 20, 1)], [[11, []]]), 'timers'],
  ];
  for (const [e, why] of cases) {
    const r = applyEntry(copy, e, w.answer);
    assert.deepEqual([r.ok, r.why], [false, why]);
    assert.equal(rootOf(copy), root);
  }
  // A set to the value a field holds changes nothing.
  assert.deepEqual(applyEntry(copy, entry(40, [set(1, 20, 1)]), w.answer), { ok: true, records: 0, frames: [] });
});

test('encode gives back the bytes decode read, BigInt and negative integers included', () => {
  for (const v of [0, 23, 24, 255, 256, 65535, 65536, 2 ** 32, 2n ** 63n, -1, -25, -(2 ** 40), 'souls', new Uint8Array([1, 2]), [1, [2]], new Map([[10, 1], [2, 2], [0, 3]])]) {
    const b = encode(v);
    assert.deepEqual(encode(decode(b)), b);
  }
  assert.equal(hex(encode(new Map([[10, 1], [2, 2]]))), 'a202020a01');
});

/** Fetches body `k` alone from world `w` into `copy`; → the fetch's end, with the records it asked for (`asked`). */
function nearOf(copy, w, ks, need = 0) {
  let n = 0, next = null;
  const asked = [], near = new Near({ copy, took() {}, askRoots: () => { next = w.answer; return ++n; },
    ask: (hs) => { asked.push(...hs); next = encode(new Map([[20, n + 1], [22, hs.map((h) => w.records.get(h))]])); return ++n; } });
  assert.ok(near.begin(ks.map((k) => `${hex(SOUL)}-${100 + k}`), need));
  for (;;) { const r = near.answer(n, false, next); if (!r?.going) return { ...r, asked }; }
}
const placed = (copy, w, r) => r.nodes.reduce((last, x) => { const p = placeNode(copy, x.id, x.bytes, x.below, last); assert.ok(p.ok, p.why); return p.hashes ?? last; }, w.answer);

for (const n of [3, 150]) {
  test(`a body come near is fetched alone, with what it holds, and nothing of the others (${n} bodies, souls#7611)`, () => {
    const before = (k) => ({ x: k * 1000, f: k, moving: false, ...(k === 1 ? { holds: [[900, 1]] } : {}) });
    // While away, body 1 walked and its cup was filled; body 2 changed too, which is the next compare's.
    const now = (k) => (k === 1 ? { x: 5000, f: 1, moving: true, at: 7_000_000, holds: [[900, 2]] } : k === 2 ? { ...before(k), f: 99 } : before(k));
    const copy = synced(sealed(n, before)), w = sealed(n, now), r = nearOf(copy, w, [1]);
    assert.equal(r.nodes?.length, 1, r.whole);
    const other = [...sealed(n, (k) => (k === 2 ? now(k) : before(k))).records.keys()].filter((h) => !sealed(n, before).records.has(h) && w.records.has(h));
    assert.equal(other.length, 1);
    assert.ok(!r.asked.includes(other[0]), 'the other body is not fetched');
    placed(copy, w, r);
    assert.equal(rootOf(copy), hex(sealed(n, (k) => (k === 1 ? now(k) : before(k))).root));
    assert.ok(indexAgrees(copy));
    // An entry for it applies on the record placed.
    assert.ok(applyEntry(copy, entry(50, [set(1, 20, 7)]), w.answer).ok);
    assert.equal(rootOf(copy), hex(sealed(n, (k) => (k === 1 ? { ...now(k), f: 7 } : before(k))).root));
  });
}

test('a fetch of a body that did not change, of one that took or left a thing, and of a list that changed', () => {
  const before = (k) => ({ x: k, f: k, moving: false, ...(k === 1 ? { holds: [[900, 1]] } : {}) });
  const copy = synced(sealed(5, before)), root = rootOf(copy);
  assert.deepEqual(nearOf(copy, sealed(5, before), [1]), { at: decode(sealed(5, before).answer).get(1), ids: [`${hex(SOUL)}-101`], nodes: [], asked: [] });
  assert.equal(nearOf(copy, sealed(5, (k) => ({ ...before(k), holds: k === 1 ? [[900, 1], [901, 1]] : undefined })), [1]).whole, 'holds');
  assert.equal(nearOf(copy, sealed(5, (k) => ({ ...before(k), holds: undefined })), [1]).whole, 'holds');
  assert.equal(nearOf(copy, sealed(6, before), [1]).whole ?? 'same', 'moved');
  assert.equal(nearOf(copy, sealed(5, (k) => ({ ...before(k), f: 50 })), [1], 1e9).early, true);
  assert.equal(rootOf(copy), root, 'nothing is put in the copy');
});
