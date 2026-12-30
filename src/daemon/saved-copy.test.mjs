// K07 (#6057): the copy saved on disk and loaded at start. A small world in this file answers a real `wire.Copy`
// (replica's WASM package) as the gateway would; the saved copy is loaded into a new one, compared again, and every
// way a saved copy can be wrong (damaged, short, another world, another format, no head) is ignored and set aside.
// Needs replica's wasm-bindgen package in v2/target/wasm-load/pkg (`node v2/tools/dev/engine-build.mjs`).

import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { decode, rowsOf, takeRecords } from '../brief/copy.mjs';
import { encode } from '../history/day.mjs';
import { sealedBy, wallOf } from './age.mjs';
import { DEFAULT_PKG } from './client.mjs';
import { COPY_FORMAT, CopySaver, identityOf, loadInto, readSaved, setAside, WALK_SLICE } from './saved-copy.mjs';

const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });

const dir = mkdtempSync(join(tmpdir(), 'souls-k07-'));
after(() => rmSync(dir, { recursive: true, force: true })); // this test's own folder
let k = 0;
const pathsOf = () => { const d = join(dir, String(++k)); return { copy: `${d}.records`, copyHead: `${d}.json` }; };

const SCOPE = Uint8Array.from(Buffer.alloc(16, 0x2b)), WORDS = Uint8Array.from(Buffer.alloc(16, 0x3c));
const seat = { world: 'w_local', gateway: 'ws://gateway.test/agent', grant: { actor: 'soul', scope: '2b'.repeat(16) } };
const identity = identityOf(seat);
const LABEL = encode('souls/state-public/1');
const hashOf = (bytes) => Buffer.concat([Buffer.from([0x12, 32]), createHash('sha256').update(LABEL).update(bytes).digest()]);
const hex = (b) => Buffer.from(b).toString('hex');
const sha = (b) => createHash('sha256').update(b).digest();

/** A small world: a root room holding `n` things, a named one (key 26), a sign with words (key 27), one withheld. */
function world(n, extra = 0) {
  const records = new Map(), withheld = new Set();
  const put = (m) => { const b = encode(m), h = hashOf(b); records.set(hex(h), b); return h; };
  const thing = (c, fields = new Map()) => put(new Map([[1, [SCOPE, c]], [2, 'souls:thing'], [5, new Map([[1, 1]])], [6, fields]]));
  const children = [];
  for (let c = 10; c < 10 + n + extra; c++) children.push(thing(c, new Map([[2, c]])));
  const name = Buffer.from('The Lantern Shop');
  children.push(thing(2, new Map([[4, Uint8Array.from(sha(name))]])));
  // The withheld thing is inside the sign (a closed container), so no answer names a record beside a withheld one.
  const hidden = thing(4);
  withheld.add(hex(hidden));
  children.push(put(new Map([[1, [SCOPE, 3]], [2, 'souls:thing'], [5, new Map([[1, 1]])], [6, new Map([[30, new Map([[21, [WORDS, 7]]])]])], [10, [hidden]]])));
  const root = put(new Map([[1, [SCOPE, 1]], [2, 'souls:room'], [5, new Map([[1, 1]])], [6, new Map()], [10, children]]));
  return { records, withheld, root, names: [[Uint8Array.from(sha(name)), Uint8Array.from(name)]], words: [[[WORDS, 7], Uint8Array.from(Buffer.from('Fresh bread'))]] };
}
const hashesAnswer = (w, n, seq) => encode(new Map([[1, [0, 0, 0, seq]], [20, n], [21, [Uint8Array.from(w.root)]], [25, [[SCOPE, 1]]]]));
function recordsAnswerOf(w, ask) {
  const m = decode(ask), hs = m.get(22), out = hs.map((h) => (w.withheld.has(hex(h)) ? new Uint8Array() : w.records.get(hex(h))));
  const frame = new Map([[20, m.get(20)], [22, out]]);
  const here = new Set(hs.map(hex));
  const named = w.names.filter(([ref]) => [...here].some((h) => !w.withheld.has(h) && Buffer.from(w.records.get(h)).includes(Buffer.from(ref))));
  if (named.length) frame.set(26, named);
  frame.set(27, w.words);
  return encode(frame);
}
/** A sync through the world, as the daemon's (`syncAnswer`): R5's counts. */
function sync(copy, w, saver, seq = 1) {
  const hashes = hashesAnswer(w, 1, seq), version = copy.onHashes(hashes);
  for (let n = 2; ; n++) {
    const ask = copy.next(BigInt(n));
    if (ask.length === 0) break;
    const answer = recordsAnswerOf(w, ask);
    copy.onRecords(answer);
    takeRecords(copy, answer, ask);
    saver?.took(ask, answer);
  }
  const done = JSON.parse(copy.finish());
  rowsOf(copy); // the daemon reads its rows as each sync ends (`hearing`), before a save is due
  saver?.synced({ hashes, version, cursor: version, changed: done.changed > 0, held: done.held, heldBytes: done.heldBytes });
  return done;
}
const named = (copy) => [...rowsOf(copy).values()].map((r) => r.name).sort();

async function savedOf(n = 40) {
  const paths = pathsOf(), copy = new wire.Copy(), w = world(n), saver = new CopySaver({ paths, identity, copy, every: 0 });
  sync(copy, w, saver);
  await saver.save();
  return { paths, copy, w, saver };
}

test('a saved copy loads whole, with its names and words, and the next compare fetches only what changed', async () => {
  const { paths, copy, w } = await savedOf();
  const head = JSON.parse(readFileSync(paths.copyHead, 'utf8'));
  assert.equal(head.format, COPY_FORMAT);
  assert.equal(head.world, 'w_local');
  assert.equal(head.length, statSync(paths.copy).size);
  assert.equal(existsSync(`${paths.copyHead}.tmp`), false, 'the head is written beside and renamed in');

  const saved = readSaved(paths, identity), again = new wire.Copy(), loaded = loadInto(again, saved);
  assert.equal(again.roots(), copy.roots());
  assert.equal(loaded.held, w.records.size); // the withheld one held as withheld
  assert.deepEqual(named(again), named(copy));
  assert.ok(named(again).includes('The Lantern Shop'), 'a public name (key 26) is loaded with its record');
  assert.ok(named(again).includes('Fresh bread'), 'public words (key 27) are loaded with their record');

  // The world changed one thing: the compare fetches the root and that thing, nothing else.
  const changed = world(40, 1);
  const done = sync(again, changed, null, 2);
  assert.equal(done.fetched, 2, `fetched ${done.fetched}`);
  assert.deepEqual(named(again).length, named(copy).length + 1);
});

test('words stay with a record that changed after they came: a Soul that moved keeps its name over a restart, and the next', async () => {
  const { paths, copy, w, saver } = await savedOf();
  // The sign's record is another now (it moved, say), with the same words in it; the world sends no words again.
  const root = decode(w.records.get(hex(w.root))), old = root.get(10).at(-1), sign = decode(w.records.get(hex(old)));
  sign.get(6).set(2, 7);
  const put = (m) => { const b = encode(m), h = hashOf(b); w.records.set(hex(h), b); return h; };
  root.set(10, [...root.get(10).slice(0, -1), put(sign)]);
  const moved = { ...w, root: put(root), words: [] };
  sync(copy, moved, saver, 2);
  await saver.save();
  assert.ok(named(copy).includes('Fresh bread'));

  const saved = readSaved(paths, identity), again = new wire.Copy();
  loadInto(again, saved);
  assert.ok(named(again).includes('Fresh bread'), 'after a restart');
  const next = new CopySaver({ paths, identity, copy: again, loaded: saved, every: 0 });
  sync(again, { ...moved, ...world(40, 1), words: [] }, next, 3);
  await next.save();
  const third = new wire.Copy();
  loadInto(third, readSaved(paths, identity));
  assert.ok(named(third).includes('Fresh bread'), 'after the next one');
});

test('a damaged record fails its hash, and the copy is left empty, to be rebuilt', async () => {
  const { paths, copy } = await savedOf();
  const file = readFileSync(paths.copy);
  file[38 + 5] ^= 0xff; // one byte inside the first record (after its 34-byte hash and 4-byte length)
  writeFileSync(paths.copy, file);
  const again = new wire.Copy();
  assert.throws(() => loadInto(again, readSaved(paths, identity)), /sync-hash|does not hash/);
  assert.equal(again.empty(), true);
  // The next sync from the world builds it whole again.
  sync(again, world(40), null);
  assert.equal(again.roots(), copy.roots());
});

test('a records file cut short, a record missing, or a head that does not parse is not loaded', async () => {
  const { paths } = await savedOf();
  const file = readFileSync(paths.copy);
  writeFileSync(paths.copy, file.subarray(0, file.length - 10));
  assert.equal(readSaved(paths, identity).why, 'records');

  const b = await savedOf();
  const head = JSON.parse(readFileSync(b.paths.copyHead, 'utf8'));
  writeFileSync(b.paths.copyHead, JSON.stringify({ ...head, length: 0 })); // every record past the valid length
  assert.throws(() => loadInto(new wire.Copy(), readSaved(b.paths, identity)), /copy-missing/);

  writeFileSync(b.paths.copyHead, '{"format": "souls-copy/1", "wor');
  assert.equal(readSaved(b.paths, identity).why, 'head');
});

test('a saved copy of another world, gateway, seat or format version is ignored and set aside', async () => {
  const { paths } = await savedOf();
  assert.equal(readSaved(paths, { ...identity, world: 'w_other' }).why, 'world');
  assert.equal(readSaved(paths, { ...identity, gateway: 'ws://elsewhere.test/agent' }).why, 'world');
  assert.equal(readSaved(paths, { ...identity, scope: '2c'.repeat(16) }).why, 'world');
  const head = JSON.parse(readFileSync(paths.copyHead, 'utf8'));
  writeFileSync(paths.copyHead, JSON.stringify({ ...head, format: 'souls-copy/3' }));
  assert.equal(readSaved(paths, identity).why, 'format');
  setAside(paths);
  assert.equal(readSaved(paths, identity).why, 'none');
  assert.ok(existsSync(`${paths.copyHead}.set-aside`) && existsSync(`${paths.copy}.set-aside`));
  // A new saver begins the file anew.
  const copy = new wire.Copy(), saver = new CopySaver({ paths, identity, copy, every: 0 });
  sync(copy, world(5), saver);
  await saver.save();
  assert.equal(loadInto(new wire.Copy(), readSaved(paths, identity)).held, 5 + 4); // 5 things, the named, the sign, the withheld, the room
});

/**
 * `save()` watched from the loop: a turn of the loop, queued again each turn, counts the records the save reads from the
 * copy between two of its turns. Gives the most read in one turn and how many turns the loop took while the save ran.
 * Counts, not milliseconds, so a loaded machine changes neither (soulsimulation/soulsimulation#7110).
 */
async function watched(copy, save) {
  const record = copy.record;
  let read = 0, most = 0, turns = 0, on = true;
  copy.record = (h) => { read++; return record.call(copy, h); };
  const turn = () => { most = Math.max(most, read); read = 0; turns++; if (on) setImmediate(turn); };
  setImmediate(turn);
  try { await save(); } finally { on = false; most = Math.max(most, read); delete copy.record; }
  return { most, turns };
}

test('saving appends only what is new, never reads more than a slice in one turn of the loop, and a stop writes at once', async () => {
  const paths = pathsOf(), copy = new wire.Copy(), w = world(3000), saver = new CopySaver({ paths, identity, copy, every: 0 });
  sync(copy, w, saver);
  // The first save of a cold start: every record, a slice a turn, the loop turning between.
  const cold = await watched(copy, () => saver.save());
  assert.equal(loadInto(new wire.Copy(), readSaved(paths, identity)).held, 3000 + 4);
  assert.ok(cold.most <= WALK_SLICE, `a save read ${cold.most} records in one turn of the loop`);
  assert.ok(cold.turns >= Math.ceil(3000 / WALK_SLICE), `the loop turned ${cold.turns} times while 3,000 records were saved`);
  const first = statSync(paths.copy).size;
  sync(copy, world(3000, 1), saver, 2);
  const warm = await watched(copy, () => saver.save());
  const second = statSync(paths.copy).size;
  assert.ok(second > first && second - first < 200_000, `appended ${second - first} B`); // the new root and thing
  assert.ok(warm.most <= WALK_SLICE, `a save read ${warm.most} records in one turn of the loop`);
  sync(copy, world(3000, 2), saver, 3);
  saver.stop();
  const loaded = loadInto(new wire.Copy(), readSaved(paths, identity));
  assert.equal(loaded.held, 3000 + 2 + 4);
});

test('a stop while a save is under way finishes it: the copy on disk is whole', async () => {
  const paths = pathsOf(), copy = new wire.Copy(), saver = new CopySaver({ paths, identity, copy, every: 60_000 });
  sync(copy, world(3000), saver); // the first save of a cold start: every record
  const saving = saver.save();
  saver.stop(); // as the daemon stops right after its first look
  await saving;
  const again = new wire.Copy();
  assert.equal(loadInto(again, readSaved(paths, identity)).held, 3000 + 4);
  assert.equal(again.roots(), copy.roots());
});

test('a stop while the head is being written off the loop leaves a whole copy at once: the process may end before that write does', async () => {
  const paths = pathsOf(), copy = new wire.Copy(), saver = new CopySaver({ paths, identity, copy, every: 60_000 });
  sync(copy, world(5), saver);
  const saving = saver.save();
  while (!saver.headWriting) await new Promise((r) => setImmediate(r));
  saver.stop();
  const loaded = readSaved(paths, identity); // what a start finds if the process ended here
  await saving;
  for (const saved of [loaded, readSaved(paths, identity)]) {
    const again = new wire.Copy();
    loadInto(again, saved);
    assert.equal(again.roots(), copy.roots());
  }
});

test('a file holding more than twice what the copy holds is rewritten whole beside and renamed', async () => {
  const paths = pathsOf(), copy = new wire.Copy(), saver = new CopySaver({ paths, identity, copy, every: 0, compactLeast: 0 });
  let grew = 0;
  for (let s = 1; s < 12; s++) {
    // Each version a new room record of 600 children's hashes: the old one is no longer the copy's.
    const done = sync(copy, world(600, s), saver, s);
    await saver.save();
    grew = Math.max(grew, statSync(paths.copy).size / (done.heldBytes + 38 * done.held)); // 38: an entry's hash and length
  }
  // At most twice what is held, and the one save's new records past that.
  assert.ok(grew <= 2.5, `the file grew to ${grew.toFixed(2)} times what the copy holds`);
  const saved = readSaved(paths, identity);
  const again = new wire.Copy();
  loadInto(again, saved);
  assert.equal(again.roots(), copy.roots());
  assert.equal(existsSync(`${paths.copy}.tmp`), false);
});

test('soulsimulation/soulsimulation#8243: a saved copy is as old as the state the world confirmed, however late it is saved or changed by an entry', async () => {
  const paths = pathsOf(), copy = new wire.Copy(), w = world(3), saver = new CopySaver({ paths, identity, copy, every: 0 });
  const head = async () => { clearTimeout(saver.timer); saver.timer = null; saver.dirty = true; await saver.save(); return readSaved(paths, identity).head.confirmedAt; };
  sync(copy, w, saver);
  const last = { ...saver.last, hashes: hashesAnswer(w, 1, 1), changed: true, held: saver.held, heldBytes: saver.heldBytes };
  // A compare asked 3 s ago and answered now: the state may be of the seal before the ask.
  const asked = performance.now() - 3000, of = wallOf(sealedBy(asked));
  assert.ok(Date.now() - of >= 3250, `${Date.now() - of} ms`);
  saver.synced({ ...last, asOf: of });
  assert.equal(await head(), of);
  // An entry applied later saves the copy again, and confirms nothing.
  saver.synced({ ...last, asOf: of });
  assert.equal(await head(), of);
  // None known is none said, never now.
  saver.synced(last);
  assert.equal(await head(), null);
});
