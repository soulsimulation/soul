// R4 (0.134): `souls-god recolor` reads the thing's tint from the copy, sets the one row and sends the whole field.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { F_TINT, WHOLE, recolorOf, runRecolor, tintRows, wholeRows } from './recolor.mjs';
import { requestOf } from './souls-god.mjs';

test('R4: recolor words make a node, a colour and a part', () => {
  assert.deepEqual(recolorOf(['aa-1', '#FF8800']), { node: 'aa-1', rgb: 0xff8800, part: WHOLE });
  assert.deepEqual(recolorOf(['aa-1', '0000ff', '--part', 'Seat']), { node: 'aa-1', rgb: 0xff, part: 'part:seat' });
  assert.deepEqual(requestOf(['recolor', 'aa-1', '#123456']).recolor, { node: 'aa-1', rgb: 0x123456, part: WHOLE });
  for (const bad of [['aa-1'], ['aa-1', 'red'], ['aa-1', '#12345'], ['aa-1', '#123456', '--part', 'a b']]) assert.throws(() => recolorOf(bad), /recolor <id>/);
});

test('R4: a part\'s row replaces its own and the rows keep one order', () => {
  const held = [['part:seat', 1], [WHOLE, 2]];
  assert.deepEqual(tintRows(held, 'part:seat', 3), [[WHOLE, 2], ['part:seat', 3]]);
  assert.deepEqual(tintRows(undefined, WHOLE, 4), [[WHOLE, 4]]);
  assert.deepEqual(tintRows(held, 'part:arm', 5), [[WHOLE, 2], ['part:arm', 5], ['part:seat', 1]]);
});

test('R4: the recolour is one set of the whole field, read from the copy first', async () => {
  const asked = [];
  const ask = async (r) => { asked.push(r); return r.op === 'fields' ? { ok: true, id: 'aa-1', at: 7, fields: { [F_TINT]: [[WHOLE, 0xff0000]] } } : { ok: true, sequence: 7 }; };
  const got = await runRecolor({ node: 'aa-1', rgb: 0xff, part: 'part:seat' }, ask);
  assert.deepEqual(asked, [{ op: 'fields', node: 'aa-1' }, { op: 'edit', read: 7, ops: [{ op: 'set', node: 'aa-1', field: F_TINT, value: [[WHOLE, 0xff0000], ['part:seat', 0xff]] }] }]);
  assert.deepEqual(got, { ok: true, sequence: 7, tint: { '*': '#ff0000', seat: '#0000ff' } });
  const refused = await runRecolor({ node: 'aa-1', rgb: 1, part: WHOLE }, async (r) => (r.op === 'fields' ? { ok: true, fields: {} } : { ok: false, code: 'edit.not-the-creator' }));
  assert.equal(refused.code, 'edit.not-the-creator');
});

test('soulsimulation/soulsimulation#10091: a whole colour is sent as one for each part, where the record has them all', async () => {
  const table = { kind: 'eden:table', looks: { shape: { palette: { top: '#8a5a33', legs: '#4a2f1a' }, shapes: [{ kind: 'box', at: [0, 700, 0], size: [1200, 40, 800], tint: 'top' }, { kind: 'box', at: [500, 350, 0], size: [60, 700, 60], tint: 'legs' }] } } };
  const rows = wholeRows(table, ['legs', 'top'], 0x2f6fb5);
  assert.deepEqual(rows.map(([p]) => p), ['part:legs', 'part:top']);
  assert.equal(rows[1][1], 0x2f6fb5);
  assert.notEqual(rows[0][1], rows[1][1], 'the legs stay darker');
  assert.equal(wholeRows(table, ['legs', 'top', 'cloth'], 1), null, 'a part the page paints and the record does not name');
  assert.equal(wholeRows(null, ['legs'], 1), null);
  const sent = [], ask = async (r) => { sent.push(r); return r.op === 'fields' ? { ok: true, fields: { [F_TINT]: [[WHOLE, 0xff0000]] } } : r.op === 'describe' ? { ok: true, nodes: [{ id: 'aa-1', kind: 'eden:table@1220' }] } : { ok: true }; };
  await runRecolor({ node: 'aa-1', rgb: 0x2f6fb5, part: WHOLE }, ask, () => rows);
  assert.deepEqual(sent.at(-1).ops[0].value, rows, 'and the old colour of the whole is gone');
  sent.length = 0;
  await runRecolor({ node: 'aa-1', rgb: 1, part: WHOLE }, async (r) => { sent.push(r.op); return { ok: true, kind: 'eden:table@1220', fields: {} }; }, (kind) => (kind === 'eden:table@1220' ? rows : null));
  assert.deepEqual(sent, ['fields', 'edit'], 'the thing says its own kind: the world is not described for one colour');
});
