// A creator's readers share the records a home keeps decoded (`brief/copy.mjs` heldRecord): none may write into one. Each
// is read here on a copy whose rows were read first, so that its records really are kept and shared.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { heldRecord, publicWordsOf, rowsOf } from '../brief/copy.mjs';
import { encode } from '../history/day.mjs';
import { exportOf, viewOf } from './genesis.mjs';
import { worldOf } from './world.mjs';

const SCOPE = Uint8Array.from(Buffer.alloc(16, 0x4d)), id = (n) => [SCOPE, n];
function world() {
  const records = new Map(), put = (m) => { const b = encode(m), h = createHash('sha256').update(b).digest('hex'); records.set(h, b); return Uint8Array.from(Buffer.from(h, 'hex')); };
  const outline = put(new Map([[6, new Map([[11, [[0, 0], [1, 0], [1, 1]]]])]])), tiles = put(new Map([[6, new Map([[25, [[0, 0, new Uint8Array([1, 2]), new Uint8Array([3])]]]])]]));
  const bench = put(new Map([[0, [[11, outline]]], [1, id(3)], [2, 'eden:bench@1220aa'], [3, id(2)], [6, new Map([[28, 1], [4, new Map([[21, id(9)]])]])], [7, new Map([[2, [1e6, 0, 0]], [3, [1 << 30, 0, 0, 0]]])]]));
  const ground = put(new Map([[0, [[25, tiles]]], [1, id(2)], [2, 'eden:field@1220bb'], [3, id(1)], [6, new Map([[24, 64000]])], [10, [bench]]]));
  const root = Buffer.from(put(new Map([[1, id(1)], [2, 'souls:place@1220dd'], [10, [ground]]]))).toString('hex');
  return { copy: { roots: () => JSON.stringify({ local: root }), record: (h) => records.get(h) ?? null }, bench: Buffer.from(bench).toString('hex'), records };
}

for (const [name, read] of Object.entries({ worldOf, exportOf, viewOf })) test(`${name} leaves every kept record as it came`, () => {
  const w = world(); rowsOf(w.copy);
  assert.equal(heldRecord(w.copy, w.bench), heldRecord(w.copy, w.bench), 'kept, so shared');
  read(w.copy);
  assert.equal(Buffer.from(encode(heldRecord(w.copy, w.bench))).toString('hex'), Buffer.from(w.records.get(w.bench)).toString('hex'));
});

test('words told with no change of the world are seen', () => {
  const w = world(), ref = `${'4d'.repeat(16)}-9`; viewOf(w.copy); publicWordsOf(w.copy).set(ref, 'Red bench');
  assert.deepEqual(viewOf(w.copy).words, { [ref]: 'Red bench' });
});
