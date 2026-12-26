// soulsimulation/soulsimulation#9535: one compass word beside every distance, and the same words read back as a place.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { awayText, dirOf, metresText, nearestOf, placeWords, pointOfPlace } from './where.mjs';

const near = (a, b, why) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6, `${why ?? ''} ${a} is not ${b}`);

test('a way is one of eight compass words, x east and z south, and none for what is at hand', () => {
  const ways = { N: [0, -3], NE: [3, -3], E: [3, 0], SE: [3, 3], S: [0, 3], SW: [-3, 3], W: [-3, 0], NW: [-3, -3] };
  for (const [w, [x, z]] of Object.entries(ways)) assert.deepEqual([dirOf(x, z), dirOf(x + 0.9 * Math.sign(x), z)], [w, w]);
  assert.deepEqual([dirOf(0.1, 0.1), metresText(2.31, 'NE'), metresText(45.2, 'W'), metresText(3), awayText(3), awayText(3, 'N')], [undefined, '2.3 m NE', '45 m W', '3 m', '3 m away', '3 m N']);
  const metres = Object.assign((id) => ({ a: 5, b: 2 })[id], { dir: (id) => ({ a: 'N', b: 'W' })[id] });
  assert.deepEqual([nearestOf(metres, ['a', 'c', 'b']), nearestOf(metres, ['c'])], [{ m: 2, dir: 'W' }, { m: Infinity, dir: undefined }]);
});

test('the words of a place by a side are read as people say them; other words are no such place', () => {
  const said = {
    '2 m left of bench': [2, 'left', 'bench'], '2m to the left of the blue cup': [2, 'left', 'the blue cup'], 'on the right side of the tea house': [null, 'right', 'the tea house'],
    '1.5 metres NE of e_1f': [1.5, 'NE', 'e_1f'], 'north-east of the well': [null, 'NE', 'the well'], '3 m south west of Bo': [3, 'SW', 'Bo'], 'in front of the shop': [null, 'front', 'the shop'], '1 meter behind the car': [1, 'behind', 'the car'],
    '2 m N': [2, 'N', 'me'], '2 m left': [2, 'left', 'me'], '2 m left of me': [2, 'left', 'me'], '3 m ahead': [3, 'front', 'me'], 'behind me': [null, 'behind', 'me'],
    '2 m W of Wooden bench (0f3a-12)': [2, 'W', 'Wooden bench (0f3a-12)'], '2 m W of Table (3)': [2, 'W', 'Table (3)'],
  };
  for (const [words, [by, side, of]] of Object.entries(said)) assert.deepEqual(placeWords(words), { by, side, of }, words);
  for (const words of ['bench', 'the left bench', 'left', 'Westgate', '3,4', '', 'the north', `${'9'.repeat(400)} m N of bench`, '2 m W and 3 m of the bench', 'a mile north of here'.replace('north of', 'off'), undefined]) assert.equal(placeWords(words), null, words);
});

test('left and right are as the one who asks sees the thing: two who face each other mean opposite places, and the compass word tells them apart', () => {
  const at = [10, 10], left = (me) => pointOfPlace(placeWords('2 m left of the cup'), { at, me });
  const [south, north] = [left([10, 14]), left([10, 6])];
  near(south.point, [8, 10]); near(north.point, [12, 10]);
  assert.deepEqual([south.said, north.said], ['2 m W', '2 m E']);
  assert.deepEqual(placeWords('2.1 m W and 0.8 metres north of the cup'), { off: [-2.1, -0.8], of: 'the cup' });
  near(pointOfPlace(placeWords('2 m W of the cup'), { at, me: [10, 6] }).point, south.point, 'what the one is told by the other');
  near(pointOfPlace(placeWords('2 m right of the cup'), { at, me: [14, 10] }).point, [10, 8]);
  // standing on it, or of the Soul itself where the way it faces is not known, only a compass word says a side
  for (const words of ['2 m left of the cup', '2 m left of me', '2 m ahead', 'behind me']) assert.equal(pointOfPlace(placeWords(words), { at, me: at }), null, words);
  const facingSouth = (words) => { const p = pointOfPlace(placeWords(words), { at, me: at, front: [0, 3] }); return [p.point.map((v) => Math.round(v * 10) / 10), p.said]; };
  assert.deepEqual(['2 m ahead', '2 m left of me', '2 m right', '2 m back'].map(facingSouth), [[[10, 12], '2 m S'], [[12, 10], '2 m E'], [[8, 10], '2 m W'], [[10, 8], '2 m N']]);
  near(pointOfPlace(placeWords('2 m N of me'), { at, me: at }).point, [10, 8]);
  assert.equal(pointOfPlace(placeWords('2 m left of the cup'), { at }), null);
});

test('front and back are the thing\'s own where it has a front; a distance counts from its middle, and from its edge where it would end on it', () => {
  const at = [0, 0], edge = [[-1, -0.3], [1, -0.3], [1, 0.3], [-1, 0.3]], me = [0, -5], of = (words, more = {}) => pointOfPlace(placeWords(words), { at, me, edge, ...more });
  near(of('2 m in front of the bench', { front: [0, 1] }).point, [0, 2]); near(of('2 m behind the bench', { front: [0, 1] }).point, [0, -2]);
  near(of('2 m in front of the cup').point, [0, -2], 'none of its own: the side toward the one who asks'); near(of('2 m behind the cup').point, [0, 2]);
  near(of('2 m E of the bench').point, [2, 0]); near(of('1 m E of the bench').point, [2, 0], 'on the bench itself: from its end');
  near(of('E of the bench').point, [1.6, 0]); near(of('N of the bench').point, [0, -0.9]);
  const pond = [[-20, -20], [20, -20], [20, 20], [-20, 20]];
  near(of('2 m N of the pond', { edge: pond }).point, [0, -22]); near(of('30 m N of the pond', { edge: pond }).point, [0, -30]);
});
