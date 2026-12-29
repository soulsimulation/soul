// soulsimulation/soulsimulation#11487: what an owner did not say about a look comes from the Soul itself.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appearanceFromSeed, seedOf } from '../../packages/form-rules/look-seeded.mjs';
import { lookOfRow, pageId, wholeLook } from './whole-look.mjs';

const ids = Array.from({ length: 400 }, (_, i) => pageId(`soul-abc-${i}`));
const own = (id) => appearanceFromSeed(seedOf(id));

test('only a height: the Soul keeps its own varied look, with that height', () => {
  assert.equal(ids[7], 's_abc-7');
  const three = ids.slice(0, 3).map((id) => wholeLook({ id, said: { height: 1.6 } }));
  for (const [k, look] of three.entries()) {
    const { beard, hair2, ...mine } = own(ids[k]);
    assert.deepEqual({ beard: look.hair1, hair2: look.hair1, ...look }, { ...mine, beard, hair2, height: 1.6 }, 'all but the height is what the page draws it in');
  }
  assert.equal(new Set(three.map((l) => JSON.stringify([l.hair, l.top, l.top1, l.skin]))).size, 3, 'three different people');
});

test('what was said stands, for every setting and every Soul, and the whole fits the world\'s limit', () => {
  const said = { frame: 'fem', hair: 'bob', hair1: 'auburn', top1: 'red', bottom: 'slacks', shoes: 'boots', skin: 'olive', glasses: 'round', weight: 1.3 };
  for (const id of ids) {
    const look = wholeLook({ id, said });
    for (const [k, v] of Object.entries(said)) assert.equal(look[k], v);
    assert.deepEqual([look.facialHair, look.hat, look.pattern, look.overshirt, look.skirt, look.feet, look.hairTone], ['none', 'none', 'plain', 'none', 'none', 'shoes', 'solid'], 'nothing by chance hides it');
    assert.deepEqual([look.beard, look.hair2, look.brows], [undefined, undefined, undefined], 'these follow the colour that was said');
    assert.ok(Buffer.byteLength(JSON.stringify(look)) < 1400);
  }
});

test('a beard asks for the frame it grows on, unless a frame was said', () => {
  for (const id of ids) {
    assert.equal(wholeLook({ id, said: { facialHair: 'beard' } }).frame, 'masc');
    assert.equal(wholeLook({ id, said: { facialHair: 'beard', frame: 'fem' } }).frame, 'fem');
  }
});

test('a skirt that was said is seen, and none is none', () => {
  for (const id of ids) {
    assert.equal(wholeLook({ id, said: { skirt: 'midi' } }).legs, 'shorts');
    assert.equal(wholeLook({ id, said: { skirt: 'none' } }).skirt, 'none');
  }
  assert.ok(ids.some((id) => wholeLook({ id, said: { skirt: 'none' } }).legs === 'auto'), 'no skirt is not shorts');
});

test('a Soul with a look of its own changes only what was said', () => {
  const [id] = ids, first = wholeLook({ id, said: { height: 1.9 } }), second = wholeLook({ id, worn: first, said: { top1: 'red' } });
  assert.deepEqual(second, { ...first, top1: 'red' }, 'the height of before is still there');
  // one from before this change, named in part: it stays the person it was
  assert.deepEqual(wholeLook({ id, worn: { height: 1.6 }, said: { top1: 'red' } }), { height: 1.6, top1: 'red' });
});

test('a classic look is itself; a size goes on it, anything else leaves it', () => {
  const [id] = ids;
  assert.deepEqual(wholeLook({ id, worn: { height: 1.9 }, said: { preset: 'punk' } }), { preset: 'punk' });
  assert.deepEqual(wholeLook({ id, worn: { preset: 'punk' }, said: { height: 1.8 } }), { preset: 'punk', height: 1.8 });
  const left = wholeLook({ id, worn: { preset: 'punk', height: 1.8 }, said: { hair: 'bob' } });
  assert.deepEqual([left.preset, left.hair, left.height, left.skin], ['none', 'bob', 1.8, own(id).skin]);
});

test('the look on a body\'s row is read, and one that does not read is none', () => {
  const row = (v) => ({ fields: new Map([[33, v]]) });
  assert.deepEqual(lookOfRow(row(new TextEncoder().encode('{"height":1.6}'))), { height: 1.6 });
  assert.deepEqual(lookOfRow({ fields: new Map([[33n, new TextEncoder().encode('{"hair":"bob"}')]]) }), { hair: 'bob' });
  for (const r of [undefined, {}, { fields: new Map() }, row(new TextEncoder().encode('[1]')), row(new TextEncoder().encode('{'))]) assert.equal(lookOfRow(r), null);
});
