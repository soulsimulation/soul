// soulsimulation/soulsimulation#8107: what is read of a copy is kept between readings (each record decoded once, the
// poses, the clock and the calendar made again only when the roots change), and must be what reading every record
// afresh gives. Here a real `wire.Copy` (replica's WASM package) follows a stream of 160 changes as the daemon does, an
// entry applied where one can be and a sync where not: things moved, set, placed and removed, the clock re-anchored,
// a big field of its own replaced, a chunked room, and a copy begun again as after a reconnect. After each, both.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { clockOf } from '../clock/clock.mjs';
import { stateOf } from '../check/state.mjs';
import { DEFAULT_PKG } from '../daemon/client.mjs';
import { calendarItems, calendarOf } from '../schedule/world.mjs';
import { applyEntry, encode, hashOf, indexAgrees } from '../sync/apply.mjs';
import { allFields, byRoots, childrenOf, decode, idText, ownFields, posesOf, rowsOf, takeRecords } from './copy.mjs';

const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });

const entry = JSON.parse(readFileSync(new URL('../../kit/share/content/kinds/calendar/entry.json', import.meta.url), 'utf8'));
const KINDS = { [entry.kind]: entry }, at = (f) => entry.state[f].n;
const S = Uint8Array.from(Buffer.alloc(16, 0x2b)), PUBLIC = new Map([[1, 1]]), hex = (b) => Buffer.from(b).toString('hex');
const id = (n) => [S, n], text = (n) => idText(id(n)), ROOT = 1, ROOM = 2;
const pose = (parent, slot, x) => new Map([[1, slot === undefined ? [id(parent)] : [id(parent), slot]], [2, [x, 0, 0]], [3, [1_000_000, 0, 0, 0]], [4, new Map([[1, 1]])]]);

/** The records of `nodes` (n → `{kind, parent, slot, x, fields, big}`), as a world seals them. */
function sealed(nodes, seq) {
  const records = new Map(), put = (m) => { const b = encode(m), h = hashOf(m, b); records.set(hex(h), b); return h; };
  const seal = (n) => {
    const x = nodes.get(n), kids = [...nodes].filter(([, c]) => c.parent === n).map(([k]) => k).sort((a, b) => a - b).map(seal);
    const m = new Map([[1, id(n)], [2, x.kind], [5, PUBLIC], [6, new Map([...x.fields].sort((a, b) => a[0] - b[0]))], [9, []]]);
    if (x.big) m.set(0, [[12, put(new Map([[1, id(n)], [5, PUBLIC], [6, new Map([[12, x.big]])]]))]]);
    if (x.parent) { m.set(3, id(x.parent)); m.set(7, pose(x.parent, x.slot, x.x)); if (x.slot !== undefined) m.set(4, x.slot); }
    if (kids.length) m.set(10, kids.length <= 64 ? kids : Array.from({ length: Math.ceil(kids.length / 64) }, (_, c) => put(new Map([[5, PUBLIC], [10, kids.slice(c * 64, c * 64 + 64)]]))));
    return put(m);
  };
  const root = seal(ROOT);
  return { records, root: hex(root), answer: encode(new Map([[1, [Uint8Array.from(Buffer.alloc(16, 1)), id(0), 1, seq]], [21, [root]], [25, [id(ROOT)]]])) };
}

function sync(copy, w) {
  copy.onHashes(w.answer);
  for (let n = 1; ; n++) {
    const ask = copy.next(BigInt(n));
    if (ask.length === 0) break;
    const answer = encode(new Map([[20, n], [22, decode(ask).get(22).map((h) => w.records.get(hex(h)))]]));
    copy.onRecords(answer); takeRecords(copy, answer, ask);
  }
  copy.finish();
}

const plain = (v) => (v instanceof Uint8Array ? hex(v) : Array.isArray(v) ? v.map(plain) : v instanceof Map ? [...v].map(([k, x]) => [k, plain(x)]) : typeof v === 'bigint' ? String(v) : v);
/** Every record read afresh from the copy, nothing kept: what each reading must equal. */
function afresh(copy) {
  const out = { poses: new Map(), own: new Map(), fields: new Map(), solids: new Map(), items: [], clock: null, day: null };
  for (const todo = Object.values(JSON.parse(copy.roots())); todo.length;) {
    const m = decode(copy.record(todo.pop())), n = idText(m.get(1)), all = allFields(copy, m), p = m.get(7) ?? m.get(8)?.get(5), rest = new Map(m);
    rest.delete(10);
    todo.push(...childrenOf(copy, m));
    out.poses.set(n, { ...(m.get(7) ? { at: m.get(7).get(2).map((v) => Math.round(v / 1000)) } : {}), ...(m.has(4) ? { slot: m.get(4) } : {}) });
    out.own.set(n, JSON.stringify(plain(rest)));
    out.fields.set(n, plain(m.get(6)));
    if (all.has(12)) out.solids.set(n, plain(all.get(12)));
    if (m.get(2) === entry.kind) out.items.push([n, all.get(at('start')), all.get(at('end'))]);
    if (all.has(66)) out.clock = { world: all.get(66), real: all.get(67), rate: all.get(68) };
    if (all.has(60)) out.day = BigInt(all.get(60));
    assert.ok(p || !m.has(3));
  }
  return out;
}

test('what is kept of a copy reads as every record read afresh, over a stream with removals and a reconnect', () => {
  let seed = 7; const rand = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
  const nodes = new Map([
    [ROOT, { kind: 'souls:place', fields: new Map([[60, 86_400], [61, 0], [62, [[0, 0]]], [66, 5], [67, 9], [68, [1, 1]]]) }],
    [ROOM, { kind: 'eden:room', parent: ROOT, x: 0, fields: new Map([[4, 'Hall']]), big: Array.from({ length: 300 }, (_, k) => k * 1000) }],
  ]);
  let next = 10;
  const place = () => { const k = next++; nodes.set(k, k % 9 ? { kind: 'eden:lamp', parent: ROOM, x: k * 1000, ...(k % 4 ? {} : { slot: k }), fields: new Map([[12, [k, 0, 100, 100, 0]], [20, k]]) }
    : { kind: entry.kind, parent: ROOM, x: 0, fields: new Map([[at('start'), k * 1e6], [at('end'), k * 2e6]]) }); };
  for (let k = 0; k < 80; k++) place();
  let copy = new wire.Copy(), w = sealed(nodes, 1), hashes = w.answer, was = null, rowsWas = null, posesWas = null;
  const did = { applied: 0, synced: 0, removed: 0, placed: 0, again: 0 };
  sync(copy, w);
  for (let seq = 2; seq < 162; seq++) {
    const things = [...nodes.keys()].filter((k) => k >= 10), one = things[rand(things.length)], what = rand(10);
    let e = null, fresh = false; // fresh: a copy begun again keeps nothing
    if (what < 5) { const v = rand(1e6); nodes.get(one).fields.set(20, v); e = [new Map([[1, 4], [2, id(one)], [3, 20], [4, v]])]; }
    else if (what === 5) nodes.get(one).x = rand(1e6) * 1000;
    else if (what === 6) { nodes.delete(one); did.removed++; }
    else if (what === 7) { place(); did.placed++; }
    else if (what === 8) { nodes.get(ROOT).fields.set(66, seq * 1000); e = [new Map([[1, 4], [2, id(ROOT)], [3, 66], [4, seq * 1000]])]; }
    else nodes.get(ROOM).big = nodes.get(ROOM).big.map((v) => v + 1);
    w = sealed(nodes, seq);
    const put = e && applyEntry(copy, new Map([[1, seq], [6, id(one)], [7, e]]), hashes);
    if (put?.ok) { hashes = put.hashes; did.applied++; } else { if (seq % 40 === 0) { copy = new wire.Copy(); did.again++; fresh = true; } sync(copy, w); hashes = w.answer; did.synced++; }
    assert.equal(Object.values(JSON.parse(copy.roots()))[0], w.root, `the copy is the world's at ${seq}`);

    const want = afresh(copy), rows = rowsOf(copy), said = `after change ${seq} (${what})`;
    assert.deepEqual([...posesOf(copy)], [...want.poses], said);
    // soulsimulation/soulsimulation#6444: a place is worked out again only for a thing whose record changed
    if (posesWas && !fresh) for (const [n, p] of posesOf(copy)) if (rowsWas.get(n) === rows.get(n)) assert.equal(p, posesWas.get(n), said);
    posesWas = posesOf(copy);
    assert.deepEqual(clockOf(copy), want.clock, said);
    assert.equal(calendarOf(copy).day, want.day, said);
    assert.deepEqual(calendarItems(copy, KINDS).map((i) => [i.id, i.start, i.end]), want.items, said);
    assert.deepEqual([...rows.keys()], [...want.own.keys()], said);
    for (const [n, r] of rows) { assert.deepEqual(ownFields(r), want.fields.get(n), said); assert.deepEqual(r.solids, want.solids.get(n), said); assert.equal(r.slot, want.poses.get(n).slot, said); }
    assert.deepEqual(stateOf(copy, KINDS, 'me').nodes[text(one)]?.kind, nodes.get(one)?.kind, said);
    if (put?.ok) assert.ok(indexAgrees(copy), said); // the index is brought up to date by an apply, not by a sync
    // Which nodes changed, by the digest kept and by the records' own text.
    if (was) assert.deepEqual([...rows].filter(([n, r]) => rowsWas.get(n)?.own !== r.own).map(([n]) => n), [...want.own].filter(([n, t]) => was.get(n) !== t).map(([n]) => n), said);
    was = want.own; rowsWas = rows;
  }
  for (const [k, n] of Object.entries(did)) assert.ok(n > (k === 'again' ? 0 : 5), `the stream had too few ${k}: ${JSON.stringify(did)}`);
});

test('a reading is made once while the roots are the same, and one that found nothing is made again', () => {
  let made = 0, value = null, roots = 'a';
  const read = byRoots(() => { made++; return value; }), copy = { roots: () => roots };
  read(copy); read(copy); assert.equal(made, 2);
  value = {}; assert.equal(read(copy), read(copy)); assert.equal(made, 3);
  roots = 'b'; read(copy); assert.equal(made, 4);
});

test('a record is decoded once for the rows, the state and the index, and a scope is one array', () => {
  const nodes = new Map([[ROOT, { kind: 'souls:place', fields: new Map() }], ...Array.from({ length: 50 }, (_, k) => [10 + k, { kind: 'eden:lamp', parent: ROOT, x: k, fields: new Map([[12, [k, 0, 1, 1, 0]]]) }])]);
  const w = sealed(nodes, 1), copy = new wire.Copy();
  sync(copy, w);
  const rows = rowsOf(copy), read = copy.record.bind(copy); let reads = 0;
  copy.record = (h) => { reads++; return read(h); };
  posesOf(copy); posesOf(copy); stateOf(copy, KINDS, 'me'); calendarItems(copy, KINDS); indexAgrees(copy);
  assert.equal(reads, 0, 'each record was held already');
  const lamp = rows.get(text(10));
  assert.equal(lamp.solids, lamp.fields.get(12), 'the row shares its record\'s list');
  assert.ok(lamp.own.length <= 24, 'what a row is compared by is a digest');
});

test('soulsimulation/soulsimulation#8109: a large field held as a record of its own is decoded again only when it changed', () => {
  const nodes = new Map([[ROOT, { kind: 'souls:place', fields: new Map() }],
    [ROOM, { kind: 'eden:room', parent: ROOT, x: 0, fields: new Map([[4, 'Hall']]), big: Array.from({ length: 300 }, (_, k) => k) }]]);
  const copy = new wire.Copy(), read = copy.record.bind(copy), asked = [];
  copy.record = (h) => { asked.push(h); return read(h); };
  const step = (seq) => { const w = sealed(nodes, seq); sync(copy, w); asked.length = 0; const room = rowsOf(copy).get(text(ROOM)); return { room, read: asked.includes(room.apart.get(12)) }; };
  const first = step(1);
  nodes.get(ROOM).x = 5000; // the room moved: its own record is new, its large field is not
  const moved = step(2);
  assert.equal(moved.room.pos[0], 5000);
  assert.equal(moved.read, false, 'not read again');
  assert.equal(moved.room.fields.get(12), first.room.fields.get(12), 'the same list');
  nodes.get(ROOM).big = nodes.get(ROOM).big.map((v) => v + 1);
  const grown = step(3);
  assert.equal(grown.read, true);
  assert.deepEqual(grown.room.solids, nodes.get(ROOM).big);
  delete nodes.get(ROOM).big;
  const w = sealed(nodes, 4); sync(copy, w);
  assert.equal(rowsOf(copy).get(text(ROOM)).fields.has(12), false, 'and one taken away is gone');
});
