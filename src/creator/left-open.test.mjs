import test from 'node:test';
import assert from 'node:assert/strict';
import { SAID_MOST, leftOpen } from './left-open.mjs';
import { opsOf } from './souls-god.mjs';

const thing = (id, mark, more = {}) => [id, { id, kind: 'eden:hedge@12', entry: 'eden:hedge', parent: 'g', fields: new Map(mark === undefined ? [] : [[173, mark]]), ...more }];

test('soulsimulation/soulsimulation#11141: status names what stays open, why, and what closes it', () => {
  const rows = new Map([thing('a', 1), thing('b', 2), thing('c', undefined), thing('d', 2n, { kind: 'way:garden_wall@1', entry: undefined, titled: true, name: 'The long wall', fields: new Map([[173n, 2n]]) }), ['g', { id: 'g', kind: 'eden:terrain', parent: null }]]);
  const { left_open: [hedge, wall, ...rest], left_open_more: more } = leftOpen(rows);
  assert.deepEqual([rest.length, more, hedge.id, hedge.name, wall.id, wall.name], [0, undefined, 'b', undefined, 'd', 'The long wall']);
  assert.equal(hedge.say, 'Souls still walk through this hedge: somebody was in it when the world last started. It closes at the next start that finds nobody there; to close it now, take it away and lay it again.');
  assert.match(wall.say, /^Souls still walk through this garden wall:/);
  const [fence, yard] = leftOpen(new Map([3, 4].map((mark) => thing(`f${mark}`, mark, { kind: 'eden:fence@3', entry: 'eden:fence' })))).left_open;
  assert.match(fence.say, /^Souls still walk through this fence: a gate stands in it, and it has no opening\. Give it an opening where the gate stands, for example 2 m wide and 4 m along its line: batch '.*'\. The rest closes at the next start\.$/);
  assert.match(yard.say, /^Souls still walk through this fence: it would shut in a house, or something to sit or lie on\. Give it an opening, /);
  // The command it names, typed as it stands, sets a list, which is what the world takes.
  for (const { id, say } of [fence, yard]) {
    const [, verb, words] = /: (\w+) '([^']*)'\. /.exec(say);
    assert.deepEqual(opsOf(verb, words.split(' ')), [{ op: 'set', node: id, field: 172, value: [[4000, 2000]] }]);
  }
});

test('soulsimulation/soulsimulation#12015: a thing left without its kind\'s boxes, since they would shut something off', () => {
  const { left_open: [desk] } = leftOpen(new Map([thing('e', 5, { kind: 'eden:desk@7', entry: 'eden:desk' })]));
  assert.equal(desk.say, 'Souls still walk through this desk: its kind has walls by now, and here they would shut off ground or a home. To close it, take it away and place it again where people still get by.');
});

test('soulsimulation/soulsimulation#11141: nothing is said when nothing stays open, and many are counted', () => {
  assert.deepEqual(leftOpen(new Map([thing('a', 1), thing('c', undefined)])), {});
  const many = leftOpen(new Map(Array.from({ length: SAID_MOST + 2 }, (_, i) => thing(`t${i}`, 2))));
  assert.deepEqual([many.left_open.length, many.left_open_more], [SAID_MOST, 2]);
});
