// soul#427 (soulsimulation/soulsimulation#8936): the creator's question for the edits the world keeps for undo, as the
// kit's own library writes it from what this client passes: the newest is asked with no first (`{8: []}`), those before
// an edit with `{8: [first]}`, 0 among them. A kit whose library cannot ask it (2.45 has no `wireEditsKept`) asks
// nothing, and the test says so. soulsimulation/soulsimulation#10541: an undo or a redo that names its edit is
// `{5: 1 | 2, 9: first}`; a kit from before has no `wireTurnOf`, and this client then refuses to name one.
import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { decode } from '../brief/copy.mjs';
import { DEFAULT_PKG } from './client.mjs';
import { bind, creatorOp, keptEdits } from './ops-creator.mjs';

const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });

/** The value under key 8 in the intent's parameters, wherever the frame holds them. */
function param8(v) {
  if (v instanceof Map) {
    if (v.has(8) && Array.isArray(v.get(8)) && [...v.keys()].length === 1) return v.get(8);
    for (const x of v.values()) { const f = param8(x); if (f !== undefined) return f; }
  } else if (Array.isArray(v)) for (const x of v) { const f = param8(x); if (f !== undefined) return f; }
  return undefined;
}

test('soul#427: the kept edits are asked as the world reads them: the newest with no first, then before each page\'s last, 0 too', { skip: typeof wire.wireEditsKept !== 'function' && 'this kit\'s library cannot ask for kept edits (no wireEditsKept): the client asks nothing' }, async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'souls-kept-wire-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const sent = [], editsWaiting = new Map();
  // two pages: the newest ends at the edit of first 0's neighbour, and the next is asked before it
  const pages = [{ edits: Array.from({ length: 64 }, (_, k) => ({ first: 64 - k, at: 64 - k, state: 'made', things: [] })), older: 1 }, { edits: [{ first: 0, at: 0, state: 'made', things: [] }], older: 0 }];
  bind({
    editsWaiting, home, save() {}, scope: new Uint8Array(16).fill(0x1a), seat: { world: 'local', grant: { actor: 'creator', counter: 1n } }, state: { sequence: 0 },
    unhex: (h) => new Uint8Array(Buffer.from(h, 'hex')),
    send: (bytes, sequence) => { sent.push(bytes); queueMicrotask(() => editsWaiting.get(sequence)({ kept: pages[sent.length - 1] })); },
    // a version as the copy holds one: [lineage, zone, epoch, sequence]
    wire, daemon: { copyVersion: `8450${'2b'.repeat(16)}8250${'3c'.repeat(16)}010104`, signedIn: true },
  });
  const told = await keptEdits(0);
  assert.equal(told.length, 65);
  assert.deepEqual(sent.map((b) => param8(decode(b))), [[], [1]], 'the newest as {8: []}, then before the last edit told');
  // and the edit of first 0 is a first like any other: {8: [0]}, never the newest
  pages.splice(0, 2, { edits: [{ first: 0, at: 0, state: 'made', things: [] }], older: 1 }, { edits: [], older: 0 });
  sent.length = 0;
  await keptEdits(0);
  assert.deepEqual(sent.map((b) => param8(decode(b))), [[], [0]]);
});

/** The parameters that hold key 5, an undo's or a redo's, wherever the frame holds them. */
function turnOf(v) {
  if (v instanceof Map) {
    if ([1, 2].includes(v.get(5)) && [...v.keys()].every((k) => k === 5 || k === 9)) return [...v];
    for (const x of v.values()) { const f = turnOf(x); if (f) return f; }
  } else if (Array.isArray(v)) for (const x of v) { const f = turnOf(x); if (f) return f; }
  return null;
}

test('soulsimulation/soulsimulation#10541: an undo and a redo name their edit as the world reads it, 0 too', { skip: typeof wire.wireTurnOf !== 'function' && 'this kit\'s library cannot name the edit an undo means (no wireTurnOf): the client refuses to' }, async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'souls-named-wire-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const sent = [], editsWaiting = new Map();
  bind({
    ageAfter: async () => 0, closing: (a) => a, creatorTrace: { add() {} }, editsWaiting, home, INTENT_MOST: 1024, note() {}, queued: [], save() {},
    scope: new Uint8Array(16).fill(0x1a), seat: { world: 'local', grant: { actor: 'creator', counter: 1n } }, state: { sequence: 0 },
    unhex: (h) => new Uint8Array(Buffer.from(h, 'hex')),
    send: (bytes, sequence) => { sent.push(bytes); queueMicrotask(() => editsWaiting.get(sequence)({ kind: 'answer', answer: 2, reason: 'undo.not-the-newest' })); },
    wire, daemon: { copyVersion: `8450${'2b'.repeat(16)}8250${'3c'.repeat(16)}010104`, signedIn: true },
  });
  for (const [op, of] of [['undo', 41], ['redo', 7], ['undo', 0]]) assert.equal((await creatorOp({ op, of })).code, 'undo.not-the-newest');
  assert.deepEqual(sent.map((b) => turnOf(decode(b))), [[[5, 1], [9, 41]], [[5, 2], [9, 7]], [[5, 1], [9, 0]]]);
});
