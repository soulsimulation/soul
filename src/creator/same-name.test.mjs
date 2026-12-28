// A kind that comes in beside another of its plain name, told (same-name.mjs), without a world. With one: pack.world.test.mjs.

import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { definitionsOf } from './pack.mjs';
import { eldestFirst } from './revisions.mjs';
import { sameName } from './same-name.mjs';

const H = (c) => `1220${c.repeat(64)}`, OLD = `mine:chair@${H('a')}`, OLDER = `mine:chair@${H('c')}`, NEW = `mine:chair@${H('b')}`, LAMP = `mine:lamp@${H('d')}`, KIND = `souls:kind@${H('0')}`;
const HERE = '1'.repeat(32), THERE = '2'.repeat(32), FAR = '3'.repeat(32);
/** A world with these definitions, `[full, node id]`, and how often its definitions were read. */
const world = (...defs) => {
  const w = { reads: 0, d: { nodes: [{ id: `${HERE}-1`, kind: 'eden:ground', parent: null }, ...defs.map(([, id]) => ({ id, kind: KIND }))], kinds: Object.fromEntries([['eden:chair@1', {}], ...defs.map(([full]) => [full, {}])]) } };
  w.ask = async (r) => { w.reads++; const [full] = defs.find(([, id]) => id === r.node); return { ok: true, fields: { 1: full, 2: '7b7d' } }; };
  return w;
};

test('a name nobody has here says nothing and asks nothing', async () => {
  const w = world([OLD, `${HERE}-5`]);
  assert.deepEqual(await sameName(w.ask, w.d, [LAMP]), []);
  assert.deepEqual(await sameName(w.ask, w.d, []), []);
  assert.deepEqual(await sameName(w.ask, {}, [NEW]), [], 'no answer of the world, no line');
  assert.equal(w.reads, 0);
});

test('another of the name: what stands keeps its own, the plain name means the new one, the older one by its longer name', async () => {
  const w = world([OLD, `${HERE}-5`]), said = await sameName(w.ask, w.d, [NEW, LAMP]);
  assert.deepEqual(said, ['tell the creator: this world has another mine:chair already, and what stands of it keeps its own look and use; with the new one in, the plain name means the new one, and `place` takes the older one as mine:chair@aaaaaaaa']);
  // after it went in the world has it too: the same line
  const after = world([OLD, `${HERE}-5`], [NEW, `${HERE}-9`]);
  assert.deepEqual(await sameName(after.ask, after.d, [NEW]), said);
});

test('several older ones are each named, and so many letters of a hash as tell them apart', async () => {
  const near = `mine:chair@1220${'a'.repeat(12)}${'e'.repeat(52)}`, w = world([OLD, `${HERE}-5`], [near, `${HERE}-6`]), [line] = await sameName(w.ask, w.d, [NEW]);
  assert.match(line, /this world has 2 other kinds called mine:chair already, and what stands of them keeps its own/);
  assert.match(line, /takes the older ones as mine:chair@a{13}, mine:chair@a{12}e$/);
});

test('where the record does not settle which is newest, or can\'t be read, the plain name is promised to nobody', async () => {
  const w = world([OLD, `${THERE}-5`], [OLDER, `${FAR}-6`]), [line] = await sameName(w.ask, w.d, [NEW]);
  assert.match(line, /the plain name may not tell them apart: `place` takes the older ones as mine:chair@aaaaaaaa, mine:chair@cccccccc and the new one as mine:chair@bbbbbbbb$/);
  const old = await sameName(async () => ({ ok: false, code: 'daemon.older' }), world([OLD, `${HERE}-5`]).d, [NEW]);
  assert.match(old[0], /may not tell them apart/);
});

test('two of one name go into a pack in the order they were made, so the plain name means the same one there', () => {
  const made = new Map([[NEW, { id: `${HERE}-9` }], [OLD, { id: `${HERE}-5` }], [LAMP, { id: `${HERE}-7` }]]);
  assert.deepEqual(eldestFirst([NEW, LAMP, OLD], made), [OLD, LAMP, NEW]);
  assert.deepEqual(eldestFirst([NEW, LAMP], made), [NEW, LAMP], 'no two of one name: as they are');
  const unsettled = new Map([[NEW, { id: `${THERE}-9` }], [OLD, { id: `${FAR}-5` }]]);
  assert.deepEqual(eldestFirst([NEW, OLD], unsettled), [NEW, OLD], 'as they are');
});

test('two of one name of which another kind\'s record names one: still in the order they were made', () => {
  const at = (k, names = []) => ({ id: `${HERE}-${k}`, kind: KIND, record: Buffer.from(JSON.stringify({ creates: names })) }), TREE = `mine:tree@${H('e')}`, TREE2 = `mine:tree@${H('f')}`;
  const order = (made, wanted) => [...definitionsOf(made, eldestFirst([...definitionsOf(made, wanted).keys()], made)).keys()];
  assert.deepEqual(order(new Map([[OLD, at(5)], [TREE, at(6, [OLD])], [NEW, at(9)]]), [NEW, TREE]), [OLD, TREE, NEW], 'the older one comes in with the tree alone');
  assert.deepEqual(order(new Map([[OLD, at(5)], [NEW, at(6)], [TREE, at(9, [NEW])]]), [TREE, OLD]), [OLD, NEW, TREE], 'the tree is asked for first');
  assert.deepEqual(order(new Map([[OLD, at(4)], [TREE, at(5)], [NEW, at(6)], [TREE2, at(9, [NEW])]]), [TREE, TREE2, OLD]), [OLD, TREE, NEW, TREE2], 'two trees and two chairs');
});

test('two new ones of one name beside an older one: the line says which of them the plain name means', async () => {
  const w = world([OLD, `${HERE}-5`]), [line] = await sameName(w.ask, w.d, [OLDER, NEW]);
  assert.match(line, /with the new ones in, the plain name means mine:chair@bbbbbbbb, and `place` takes the older one as mine:chair@aaaaaaaa$/);
});
