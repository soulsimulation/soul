// The kinds report's judgements (souls#6446): a slot's name from its facts, the parts a card must name, the misses
// read from the search runner's printed list, and that a printed miss with no line fails the report.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { autoName, missesReport, partsOf, printedMisses, worldReport } from './kinds-report.mjs';

test('a slot is named from its key and posture; a seat word in the key takes no other', () => {
  assert.equal(autoName('left', { posture: 'sit' }), 'left seat');
  assert.equal(autoName('seat_3', { posture: 'sit' }), 'seat 3');
  assert.equal(autoName('shelf2', { admits: 'thing' }), 'shelf 2');
  assert.equal(autoName('horse_1', { posture: 'sit' }), 'horse 1');
});

test('a card must name each point a person names, and a slot whose own name is not said; card.parts counts as named', () => {
  const bed = { kind: 'eden:bed', slots: { left: { posture: 'lie' } }, points: { foot: { role: 'grip' } } };
  assert.deepEqual(partsOf(bed), [{ at: 'left', of: 'slot', name: 'left side', auto: 'left place', needs: true }]);
  const tub = { kind: 'eden:bathtub', card: { parts: [{ name: 'taps', at: 'taps' }] }, text: { taps: 'taps' },
    slots: { soak: { posture: 'lie' } }, points: { taps: { role: 'contact' }, side: { role: 'stand' } } };
  assert.deepEqual(partsOf(tub), [{ at: 'taps', of: 'point', name: 'taps', needs: false }]);
});

test('the misses are the runner\'s printed tuning list, and each needs a line', () => {
  const printed = printedMisses('Not right at 1 (2, tuning set only):\ne024 eden alias/building: asked "the circus tent"\n    got      nothing\n    expected x\nz999 eden exact/thing: asked "a"\n    got      b [eden:b, thing] | c\n    expected d\n');
  assert.deepEqual(printed.map((m) => [m.id, m.q, m.got]), [['e024', 'the circus tent', null], ['z999', 'a', 'b']]);
  assert.throws(() => missesReport(printed), /z999/);
  assert.equal(missesReport(printed.slice(0, 1))[0].layer, 'the pass\'s also called');
});

test('a world: bare named places, and things named only by their kind', () => {
  const w = worldReport([
    { id: 'w-1', kind: 'eden:room', scale: 'place', name: 'Kitchen' },
    { id: 'w-2', kind: 'eden:room', scale: 'place', name: 'Cinema', aliases: ['movies'] },
    { id: 'w-3', kind: 'eden:chair', scale: 'thing', name: 'chair 3' },
    { id: 'w-4', kind: 'eden:golf_flag', scale: 'thing', name: 'golf-flag-2' },
    { id: 'w-5', kind: 'eden:lamp_post', scale: 'thing', name: 'lamp-street-34' },
  ]);
  assert.deepEqual([w.named.all, w.named.bare, w.things.kindOnly, w.things.slugOnly], [2, 1, 2, 1]);
});
