// What a save takes along of a thing's words and what it leaves behind, said (left-out.mjs, soulsimulation/soulsimulation#10890), and
// that a pack is never written without a kind it needs. No world runs here; pack.world.test.mjs does it between real ones.

import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { leftOut, saidFirst, wordsOf } from './left-out.mjs';
import { packArgs, runPack } from './pack.mjs';

const hash = (t) => createHash('sha256').update(t).digest('hex');
const rows = (things, words, fields, inside) => leftOut(things, { words: new Map(Object.entries(words)), fields: new Map(Object.entries(fields)), inside });

test('a title is read whichever way the world has it: as words, or as the hash of the name it tells', () => {
  assert.deepEqual(wordsOf({ name: 'Rose bed' }, { words: { 4: 'Rose bed' }, fields: {} }), { 4: 'Rose bed' });
  assert.deepEqual(wordsOf({ name: 'Rose bed' }, { words: {}, fields: { 4: hash('Rose bed') } }), { 4: 'Rose bed' });
  assert.deepEqual(wordsOf({ name: 'Rose bed', called: ['Rose  bed'] }, { fields: { 4: hash('Rose  bed') } }), { 4: 'Rose  bed' }, 'as it was written, where the copy prints it cleaned');
  assert.deepEqual(wordsOf({ name: 'bench 12' }, { fields: { 4: hash('Rose bed') } }), {}, 'a name the world does not tell is not made up');
  assert.deepEqual(wordsOf({ name: 'hall-bench-2' }, { fields: { 4: hash('hall-bench-2') } }), {}, 'the template\'s own name is no title');
  assert.deepEqual(wordsOf({ name: 'bench 12' }, { fields: {} }), {});
});

test('what stays behind is said, a row for each reason with the things it is of; nothing left, nothing said', () => {
  const a = { id: 'a', name: 'Rose bed' }, b = { id: 'b', name: 'hall-bench-2' };
  assert.deepEqual(rows([{ node: a, op: { title: 'Rose bed', aliases: ['the bed'] } }], { a: { 4: 'Rose bed', 101: 'the bed\nscene-corner-0a1b2c3d-1' } }, { a: { 12: [], 13: [] } }), [], 'the mark of a pack is no name');
  const said = rows([{ node: a, op: {} }, { node: b, op: {} }], { a: { 30: 'a letter' }, b: {} }, { a: { 4: hash('x'), 101: hash('y'), 81: [[540, 1020]], 80: [] }, b: { 4: hash('hall-bench-2') } }, new Map([['a', 3]]));
  assert.deepEqual(said.map((r) => [r.what.split(',')[0], r.things]), [['its title', ['"Rose bed"']], ['its other names', ['"Rose bed"']], ['what is written on it', ['"Rose bed"']], ['its opening hours', ['"Rose bed"']], ['what stands on its floors', ['"Rose bed"']], ['its template name', ['hall-bench-2']]]);
  assert.equal(saidFirst(2, said, { sizes: 1, inside: 3 }), 'Saved 2 things. Left behind: 3 things standing in the rooms of 1 of them; the title of 1; the other names of 1; what is written on 1; the opening hours of 1; the size of 1; the template name of 1. `left_out` says why.');
  assert.equal(saidFirst(9, []), null, 'nothing left behind: no sentence');
  assert.equal(saidFirst(1, [], { sizes: 1 }), 'Saved 1 thing. Left behind: the size of 1. `about_sizes` says why.');
  assert.ok(said.every((r) => r.why));
  const long = rows([{ node: a, op: { aliases: ['one'] } }], { a: { 101: 'one\ntwo', 106: 'x'.repeat(3000) } }, { a: {} });
  assert.deepEqual(long.map((r) => r.what), ['some of its other names', 'its description']);
  const many = rows(Array.from({ length: 11 }, (_, k) => ({ node: { id: `n${k}`, name: `bed ${k}` }, op: {} })), Object.fromEntries(Array.from({ length: 11 }, (_, k) => [`n${k}`, { 106: 'x'.repeat(3000) }])), {});
  assert.deepEqual([many.length, many[0].things.length, many[0].more], [1, 8, 3]);
});

test('a kind the world has from its start and not from the library: refused by its name, with what helps, and no file is written', async () => {
  const mine = join(mkdtempSync(join(tmpdir(), 'souls-left-')), 'packs'), kinds = { [`mine:chair@1220${'a'.repeat(64)}`]: {}, [`eden:bench@1220${'b'.repeat(64)}`]: {} };
  const thing = (id, kind) => ({ id, kind, parent: 'g', name: `${kind} ${id}`, pos: [0, 0, 0], rot: [2 ** 30, 0, 0, 0], solids: [[0, 0, 230, 230, 0, 0, 1050]] });
  const nodes = [{ id: 'g', kind: 'eden:ground', parent: null, name: 'ground' }, thing('n-1', 'mine:chair'), thing('n-2', 'eden:bench')];
  const world = async (r) => ({ uploads: { ok: true, uploads: [] }, describe: { ok: true, nodes, kinds }, space: { ok: true, nodes }, fields: { ok: true, fields: {} } })[r.op];
  const save = (...w) => runPack(packArgs(['save', 'corner', ...w, '--what', 'A corner']), world, { mine });
  for (const said of [await save('--around', 'n-1', 'n-2'), await save('--kind', 'mine:chair'), await save('--kind', 'chair')]) assert.deepEqual([said.ok, said.code, said.kinds], [false, 'pack.kind-from-start', ['mine:chair']], JSON.stringify(said));
  assert.ok(!existsSync(mine));
  const fine = await save('--around', 'n-2');
  assert.deepEqual([fine.ok, fine.things, fine.left_out], [true, 1, undefined], JSON.stringify(fine));
  assert.equal((await save('--kind', 'eden:bench')).code, 'pack.library-kind');
});
