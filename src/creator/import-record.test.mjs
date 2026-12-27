// The record of an import under way (soulsimulation/soulsimulation#10986): what it keeps, and what an edit nobody answered made.
import { strict as assert } from 'node:assert';
import fs, { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { editOf, foundIn, highest, recordOf, rowsAsked, undone } from './import-record.mjs';

const W = 'a'.repeat(32), F = 'b'.repeat(32);
const folder = (t) => { const home = mkdtempSync(join(tmpdir(), 'souls-import-')); t.after(() => rmSync(home, { recursive: true, force: true })); return home; };

test('a record is one file\'s and one world\'s, is read again as it was, and goes when the import is whole', (t) => {
  const home = folder(t), a = recordOf(home, 'w1', Buffer.from('file'));
  assert.equal(a.begun(), false);
  a.matches([[`${F}-0`, `${W}-0`]]);
  a.asks({ sequence: 5, actor: 'x', seen: {}, rows: [] });
  const asked = recordOf(home, 'w1', Buffer.from('file'));
  assert.equal(asked.asked().sequence, 5);
  asked.took({ [`${F}-1`]: `${W}-7` });
  const again = recordOf(home, 'w1', Buffer.from('file'));
  assert.deepEqual([again.begun(), again.asked(), [...again.placed], [...again.matched]], [true, null, [[`${F}-1`, `${W}-7`]], [[`${F}-0`, `${W}-0`]]]);
  assert.equal(recordOf(home, 'w2', Buffer.from('file')).begun(), false);
  assert.equal(recordOf(home, 'w1', Buffer.from('file2')).begun(), false);
  again.end();
  assert.deepEqual(readdirSync(join(home, 'imports')), []);
});

test('a line the client did not finish writing was never written; a record that cannot be read is refused', (t) => {
  const home = folder(t), a = recordOf(home, 'w1', Buffer.from('file'));
  a.took({ [`${F}-1`]: `${W}-7` });
  const path = join(home, 'imports', readdirSync(join(home, 'imports'))[0]);
  appendFileSync(path, '{"took":{"');
  const b = recordOf(home, 'w1', Buffer.from('file'));
  assert.equal(b.placed.size, 1);
  b.took({ [`${F}-2`]: `${W}-8` });
  assert.equal(recordOf(home, 'w1', Buffer.from('file')).placed.size, 2);
  writeFileSync(path, readFileSync(path, 'utf8').replace('{"took"', '{"to'));
  assert.throws(() => recordOf(home, 'w1', Buffer.from('file')), { code: 'import.record-unread' });
});

test('the build of an import is in its record\'s first line only; taken back whole, its record goes and no other\'s', (t) => {
  const home = folder(t), pair = [[`${F}-0`, `${W}-0`]], of = (name) => recordOf(home, 'w1', Buffer.from(name));
  undone(home, 'import-a', [1]); // no folder yet
  of('file').matches(pair, false, 'import-a'); of('other').matches(pair, false, 'import-b');
  // begun by a client that named none: part of it is in no build, so none is said
  of('old').asks({ sequence: 5, actor: 'x', seen: {}, rows: [] }); of('old').matches(pair, false, 'import-c');
  assert.deepEqual(['file', 'other', 'old'].map((f) => of(f).build()), ['import-a', 'import-b', null]);
  // its edits are numbered as they are made, over a stop; taken back but for the first, it goes on from there
  const edit = (n, ids) => { const r = of('file'); r.asks({ sequence: n, actor: 'x', seen: {}, rows: [], sets: [`g ${n}`] }); r.took(ids); };
  edit(1, { [`${F}-1`]: `${W}-7` }); edit(2, null); edit(3, { [`${F}-2`]: `${W}-8` });
  assert.deepEqual([of('file').step(), [...of('file').set]], ['import 3', ['g 1', 'g 3']]);
  // what an edit taken back had set is set again when the import goes on
  undone(home, 'import-a', [2]);
  assert.deepEqual([of('file').step(), [...of('file').set], of('other').step()], ['import 3', ['g 1'], 'import 1']);
  // the client ended before the answer to the third: made, taken back with the rest, and then settled
  of('file').asks({ sequence: 4, actor: 'x', seen: {}, rows: [], sets: ['g 4'] });
  undone(home, 'import-a', [3]);
  of('file').took({});
  assert.deepEqual([of('file').step(), [...of('file').set]], ['import 4', ['g 1']]);
  edit(5, {});
  undone(home, 'import-a', [4]);
  assert.deepEqual([[...of('file').set], of('file').begun()], [['g 1'], true]);
  assert.deepEqual(['import 12', 'import', 'houses', undefined].map(editOf), [12, null, null, null]);
  undone(home, 'import-a', [1]);
  assert.deepEqual(['file', 'other', 'old'].map((f) => of(f).begun()), [false, true, true]);
});

test('after a write that failed this run writes nothing more, and the next reads what stood before it', (t) => {
  const home = folder(t), a = recordOf(home, 'w1', Buffer.from('file'));
  a.asks({ sequence: 5, actor: 'x', seen: {}, rows: [], sets: ['g 40'] });
  a.took({ [`${F}-1`]: `${W}-7` });
  const real = fs.appendFileSync;
  fs.appendFileSync = (p, s) => { real(p, s.slice(0, 20)); throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }); };
  syncBuiltinESMExports();
  try { assert.throws(() => a.asks({ sequence: 6, actor: 'x', seen: {}, rows: [], sets: [] }), { code: 'import.record' }); } finally { fs.appendFileSync = real; syncBuiltinESMExports(); }
  a.took(null);
  assert.throws(() => a.asks({ sequence: 7, actor: 'x', seen: {}, rows: [], sets: [] }), { code: 'import.record' });
  const b = recordOf(home, 'w1', Buffer.from('file'));
  assert.deepEqual([[...b.placed], [...b.set], b.asked()], [[[`${F}-1`, `${W}-7`]], ['g 40'], null]);
  b.asks({ sequence: 8, actor: 'x', seen: {}, rows: [], sets: ['g 41'] }); b.took(null);
  assert.deepEqual([...recordOf(home, 'w1', Buffer.from('file')).set], ['g 40'], 'one that was not made set nothing');
});

test('what an unanswered edit made is found by its place and the order of its operations; a like thing from before is not taken for it', () => {
  const thing = (n, at, kind = 'k:cup@1') => ({ id: `${W}-${n}`, kind, parent: `${W}-1`, pose: { at } });
  const ops = [1, 2, 3].map((k) => ({ op: 'place', name: k, kind: 'k:cup@1', in: `${W}-1`, atUm: [k, 0, 0] })), names = new Map([[1, `${F}-1`], [2, `${F}-2`], [3, `${F}-3`]]);
  const before = [thing(5, [1, 0, 0]), thing(6, [2, 0, 0])], ask = { rows: rowsAsked(ops, names), seen: highest(before.map((n) => n.id)) };
  assert.equal(foundIn(ask, before), null, 'not made');
  assert.deepEqual(foundIn(ask, [...before, thing(20, [1, 0, 0]), thing(21, [2, 0, 0]), thing(22, [3, 0, 0])]), { [`${F}-1`]: `${W}-20`, [`${F}-2`]: `${W}-21`, [`${F}-3`]: `${W}-22` });
  assert.deepEqual(foundIn(ask, [...before, thing(20, [9, 0, 9]), thing(22, [3, 0, 0])]), { [`${F}-1`]: `${W}-20`, [`${F}-3`]: `${W}-22` }, 'one moved since is known, one taken away is not there');
});

test('what an older client took to be the same, by number alone, is found anew; what it placed stands', (t) => {
  const home = folder(t), a = recordOf(home, 'w1', Buffer.from('file'));
  a.matches([[`${F}-0`, `${W}-0`]]); a.asks({ sequence: 5, actor: 'x', seen: {}, rows: [] }); a.took({ [`${F}-1`]: `${W}-7` });
  const path = join(home, 'imports', readdirSync(join(home, 'imports'))[0]);
  writeFileSync(path, readFileSync(path, 'utf8').replace(',"rule":2', ''));
  const old = recordOf(home, 'w1', Buffer.from('file'));
  assert.deepEqual([old.begun(), old.matched.size, [...old.placed]], [true, 0, [[`${F}-1`, `${W}-7`]]]);
  old.matches([[`${F}-0`, `${W}-0`]], true);
  const next = recordOf(home, 'w1', Buffer.from('file'));
  assert.deepEqual([next.matched.size, next.land], [1, true]);
});
