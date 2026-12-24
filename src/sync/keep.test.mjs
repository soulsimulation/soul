// soulsimulation/soulsimulation#8347: the copy's keeper (`keep.mjs`) on a real `wire.Copy`, at the edges the daemon meets:
// an entry held during a compare and applied after it, a body that leaves and comes back while it is fetched, an
// addressed entry older than a fetched body's record, and the newest entry seen begun again at a sign-in.

import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { decode } from '../brief/copy.mjs';
import { DEFAULT_PKG } from '../daemon/client.mjs';
import { behindOf } from '../daemon/age.mjs';
import { encode, hashOf } from './apply.mjs';
import { Keep } from './keep.mjs';

const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });

const S = Uint8Array.from(Buffer.alloc(16, 0x2b)), SOUL = Uint8Array.from(Buffer.alloc(16, 0x5a));
const PUBLIC = new Map([[1, 1]]);
const hex = (b) => Buffer.from(b).toString('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pose = (frame, x) => new Map([[1, frame], [2, [x, 0, 0]], [3, [1_000_000, 0, 0, 0]], [4, new Map([[1, 1]])]]);

/** A world's records at sequence `seq`: a root holding a room with three bodies, `state(k)` each body's x and field 20. */
function sealed(state, seq = 40) {
  const records = new Map();
  const put = (m) => { const b = encode(m), h = hashOf(m, b); records.set(hex(h), b); return h; };
  const room = [S, 2], bodies = [];
  for (let k = 0; k < 3; k++) {
    const s = state(k);
    bodies.push(put(new Map([[1, [SOUL, 100 + k]], [2, 'souls:body'], [3, room], [5, PUBLIC], [6, new Map([[20, s.f]])], [7, pose([room], s.x)], [9, []]])));
  }
  const r = put(new Map([[1, room], [2, 'souls:room'], [3, [S, 1]], [5, PUBLIC], [6, new Map()], [7, pose([[S, 1]], 0)], [9, []], [10, bodies]]));
  const root = put(new Map([[1, [S, 1]], [2, 'souls:place'], [5, PUBLIC], [6, new Map([[3, 'Eden']])], [9, []], [10, [r]]]));
  const version = [Uint8Array.from(Buffer.alloc(16, 1)), [S, 0], 1, seq];
  return { seq, records, root: hex(root), answer: encode(new Map([[1, version], [21, [root]], [25, [[S, 1]]]])) };
}
/** `copy` compared with world `w` from its roots, as the daemon's sync does. */
function syncTo(copy, w) {
  copy.onHashes(w.answer);
  for (let n = 1; ; n++) {
    const ask = copy.next(BigInt(n));
    if (ask.length === 0) break;
    copy.onRecords(encode(new Map([[20, n], [22, decode(ask).get(22).map((h) => w.records.get(hex(h)))]])));
  }
  copy.finish();
  return copy;
}
const rootOf = (copy) => Object.values(JSON.parse(copy.roots()))[0];
const id = (k) => `${hex(SOUL)}-${100 + k}`;
const entry = (seq, changes, more = []) => new Map([[1, seq], [6, [SOUL, 100]], [7, changes], ...more]);
const set = (k, v) => new Map([[1, 4], [2, [SOUL, 100 + k]], [3, 20], [4, v]]);
const came = (...ks) => new Map([[1, 2], [2, ks.map((k) => [SOUL, 100 + k])]]);
const left = (...ks) => new Map([[1, 2], [3, ks.map((k) => [SOUL, 100 + k])]]);
const still = (k) => ({ x: k * 1000, f: k });

/** A keeper of a copy compared with `w`, as a daemon signed in has it, with the near fetch's requests kept to answer. */
function kept(w) {
  const copy = syncTo(new wire.Copy(), w), at = { version: w.seq, comparing: false }, asks = [], follows = [];
  let n = 0;
  const keep = new Keep({ copy, version: () => at.version, comparing: () => at.comparing, follow: (why) => follows.push(why), nearAfter: 5,
    near: { askRoots: () => { asks.push({ n: ++n }); return n; }, ask: (hs) => { asks.push({ n: ++n, hs }); return n; }, took() {} } });
  keep.compared({ hashes: w.answer, now: 0 });
  /** A compare with world `w2` that ends at its version. */
  const compare = (w2) => { syncTo(copy, w2); at.version = w2.seq; keep.compared({ hashes: w2.answer, now: 1 }); };
  /** The fetch's requests answered from world `w2` until it ends. */
  const answer = (w2) => {
    for (let k = asks.length - 1; k < asks.length; k++) {
      const a = asks[k];
      assert.ok(keep.nearAnswer(a.n, false, a.hs ? encode(new Map([[20, a.n], [22, a.hs.map((h) => w2.records.get(h))]])) : w2.answer));
    }
  };
  return { copy, keep, at, asks, follows, compare, answer };
}

test('an entry heard during a compare is held, and applied after it on the copy at the compare\'s version', () => {
  const w = sealed(still), k = kept(w);
  k.at.comparing = true;
  assert.equal(k.keep.entry(entry(41, [set(1, 7)]), { seq: 41, changes: 1 }), 'applied');
  assert.equal(rootOf(k.copy), w.root, 'held, not applied beside the compare');
  // The compare's seal lags the stream: it is at 40, before the entry.
  k.at.comparing = false;
  k.compare(w);
  assert.equal(rootOf(k.copy), sealed((j) => (j === 1 ? { ...still(j), f: 7 } : still(j))).root, 'the world\'s own records after the entry');
  assert.equal(k.keep.counts.replayed, 1);
  assert.ok(k.keep.holds(42) && k.keep.at() === 42 && k.keep.lacking() === Infinity);
  // A compare past it holds it already: nothing is applied again, and an entry before its version is held as heard.
  const w42 = sealed((j) => (j === 1 ? { ...still(j), f: 7 } : still(j)), 42);
  k.compare(w42);
  assert.equal(k.keep.counts.replayed, 1);
  assert.equal(k.keep.entry(entry(41, [set(1, 8)]), { seq: 41, changes: 1 }), 'applied');
  assert.equal(rootOf(k.copy), w42.root);
  assert.deepEqual(k.follows, []);
});

test('soulsimulation#8796: `look` is behind for a change the copy lacks, never for an event that changes no record', () => {
  const w = sealed(still), k = kept(w), said = () => behindOf({ applies: true, lacking: k.keep.lacking() }).behind !== undefined;
  // A neighbour nods: an event, no change; also while a body has come near, when no entry counts toward the copy's version.
  k.keep.entry(entry(41, []), { seq: 41, changes: 0 });
  k.keep.item(2, came(2));
  k.keep.entry(entry(42, []), { seq: 42, changes: 0 });
  assert.deepEqual([k.keep.entrySeq, said()], [42, false]);
  // It walks: the change is applied, so the copy has it.
  assert.equal(k.keep.entry(entry(43, [set(1, 7)]), { seq: 43, changes: 1 }), 'applied');
  assert.equal(said(), false);
  // A change the copy was told of and could not apply: behind until a compare brings it.
  assert.equal(k.keep.entry(null, { seq: 44, changes: 1 }), 'follow');
  assert.equal(said(), true);
  k.keep.entry(entry(45, []), { seq: 45, changes: 0 });
  assert.equal(said(), true, 'a later event does not make up for it');
  k.compare(sealed((j) => (j === 1 ? { ...still(j), f: 8 } : still(j)), 46));
  assert.equal(said(), false);
});

test('a compare that ends the fetch of a body come near has brought it, and is counted; one before the fetch is not', async () => {
  const moved = (j) => (j === 1 ? { x: 5000, f: 9 } : still(j)), w2 = sealed(moved, 60);
  const k = kept(sealed(still)), counts = () => [k.keep.counts.near, k.keep.counts.nearCovered, k.keep.nearWanted.size];
  k.keep.item(2, came(1));
  k.compare(sealed(still));
  assert.deepEqual(counts(), [0, 0, 1], 'not asked for yet: wanted still');
  await sleep(20);
  assert.equal(k.asks.filter((q) => !q.hs).length, 1, 'the fetch began');
  k.keep.begin('command');
  k.compare(w2);
  assert.equal(rootOf(k.copy), w2.root, 'the body as the world holds it');
  assert.deepEqual(counts(), [0, 1, 0]);
  k.compare(w2);
  assert.deepEqual(counts(), [0, 1, 0], 'nothing was wanted');
});

test('a body that leaves and comes back while it is fetched is fetched again', async () => {
  const w = sealed(still), k = kept(w);
  // While away, body 1 walked and its field changed.
  const away = (j) => (j === 1 ? { x: 5000, f: 9 } : still(j)), w2 = sealed(away);
  k.keep.item(2, came(1));
  await sleep(20);
  const roots = () => k.asks.filter((a) => !a.hs).length;
  assert.equal(roots(), 1, 'the fetch began');
  k.keep.item(2, left(1));
  k.keep.item(2, came(1));
  k.answer(w2);
  assert.equal(rootOf(k.copy), w2.root, 'the body as the world holds it');
  assert.equal(k.keep.counts.near, 1);
  assert.ok(k.keep.nearWanted.has(id(1)), 'it came again during the fetch, so it is wanted still');
  await sleep(20);
  assert.equal(roots(), 2, 'fetched again');
  k.answer(w2);
  assert.equal(k.keep.nearWanted.size, 0);
  assert.deepEqual(k.keep.counts.nearWhole, {});
  assert.deepEqual(k.follows, []);
});

test('an addressed entry older than a fetched body\'s record is not applied, and the copy follows; a newer one applies', async () => {
  const w = sealed(still), k = kept(w);
  const away = (j) => (j === 1 ? { x: 5000, f: 9 } : still(j)), w45 = sealed(away, 45);
  k.keep.item(2, came(1));
  await sleep(20);
  k.answer(w45);
  assert.equal(rootOf(k.copy), w45.root);
  // Sent on its own way, it comes after the fetch that already holds its change and later ones.
  assert.equal(k.keep.addressed(entry(43, [set(1, 5)])), 'follow');
  assert.equal(k.keep.counts.notApplied.older, 1);
  assert.equal(rootOf(k.copy), w45.root, 'the newer record is kept');
  assert.equal(k.keep.brokenUntil, 44, 'the copy is not taken as holding it until a compare passes it');
  assert.equal(k.keep.entry(entry(46, [set(1, 11)]), { seq: 46, changes: 1 }), 'applied');
  assert.equal(rootOf(k.copy), sealed((j) => (j === 1 ? { x: 5000, f: 11 } : still(j))).root);
});

test('at a sign-in the newest entry seen begins again: a world restarted from an older seal fetches near bodies', async () => {
  const w = sealed(still), k = kept(w);
  assert.equal(k.keep.entry(entry(50, [set(1, 3)]), { seq: 50, changes: 1 }), 'applied');
  assert.equal(k.keep.entrySeq, 50);
  k.keep.signedIn();
  assert.equal(k.keep.entrySeq, -1);
  assert.equal(k.keep.lacking(), Infinity, 'the versions named on the old socket are forgotten');
  // Nothing is applied on the new socket before a compare on it.
  assert.equal(k.keep.entry(entry(41, [set(2, 4)]), { seq: 41, changes: 1 }), 'follow');
  assert.equal(k.keep.entrySeq, 41);
  k.compare(sealed(still, 10));
  assert.equal(rootOf(k.copy), sealed((j) => (j === 2 ? { ...still(j), f: 4 } : still(j))).root, 'the entry heard is applied after the compare');
  // A body come near is fetched from the world past the newest entry seen since the sign-in (42), not the one before
  // it (51, which a world restarted from an older seal answers early every time).
  k.keep.item(2, came(1));
  await sleep(20);
  k.answer(sealed((j) => (j === 1 ? { x: 1, f: 1 } : j === 2 ? { ...still(j), f: 4 } : still(j)), 42));
  assert.equal(k.keep.counts.near, 1);
  assert.deepEqual(k.keep.counts.nearWhole, {});
});

test('every entry with changes, of the stream or addressed, is heard first, before it is held, dropped or applied (#8184)', () => {
  const w = sealed(still), heard = [];
  const at = { version: 40, comparing: false };
  const keep = new Keep({ copy: syncTo(new wire.Copy(), w), version: () => at.version, comparing: () => at.comparing, heard: (e) => heard.push(Number(e.get(1))), near: { askRoots() {}, ask() {}, took() {} } });
  // Before any compare on the socket (not applied), older than the copy's version, during a compare, and applied.
  keep.entry(entry(41, [set(1, 1)]), { seq: 41, changes: 1 });
  keep.compared({ hashes: w.answer, now: 0 });
  keep.entry(entry(39, [set(1, 2)]), { seq: 39, changes: 1 });
  keep.addressed(entry(42, [set(1, 3)]));
  at.comparing = true;
  keep.addressed(entry(43, [set(1, 4)]));
  at.comparing = false;
  keep.entry(entry(44, [set(1, 5)]), { seq: 44, changes: 1 });
  // An entry without changes is not one.
  keep.entry(entry(45, [], [[8, [new Map([[1, 'souls:said']])]]]), { seq: 45, changes: 0 });
  assert.deepEqual(heard, [41, 39, 42, 43, 44]);
});

test('a say changes no record and is held as it is; a keeper that is off keeps only the newest entry seen', () => {
  const w = sealed(still), k = kept(w);
  const said = entry(41, [], [[8, [new Map([[1, 'souls:said']])]]]);
  assert.equal(k.keep.entry(said, { seq: 41, changes: 0 }), 'as-is');
  assert.ok(k.keep.holds(42));
  const off = new Keep({ copy: syncTo(new wire.Copy(), w), on: false, version: () => 40, near: {} });
  assert.equal(off.entry(null, { seq: 41, changes: 1 }), 'follow');
  assert.equal(off.entry(null, { seq: 42, changes: 0 }), null);
  assert.equal(off.entrySeq, 42);
  assert.ok(!off.holds(42) && off.holds(40) && off.at() === 40);
});

test('the keeper ships in the released client, where a world\'s served tests import it (`client.module(\'sync/keep.mjs\')`)', async () => {
  const { payloadFiles } = await import('../../served/build.mjs');
  assert.ok(payloadFiles().includes('src/sync/keep.mjs'));
});
