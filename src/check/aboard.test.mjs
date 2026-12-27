// node --test v2/client/src/check/aboard.test.mjs
// First-day round 4: aboard a balloon, the answer says when it takes off, and a refusal when the Soul can get off.
import test from 'node:test';
import assert from 'node:assert/strict';
import { aboardOf, aboardWords, callsOf, courseSpot, encodeCourse, nextReturn, offWords, onCourse } from './aboard.mjs';
import { decode } from '../brief/copy.mjs';

const S = 1_000_000;
// A balloon's loop: 60 s at its stop (0, 0, 0), then 120 s aloft, then back; world time 0 is a landing.
const course = new Map([[1, [[[0, 0, 0], 60 * S], [[0, 30_000_000, -150_000_000], 0]]], [2, 1], [3, 3_000_000], [4, 0], [5, 120 * S]]);
const courseAt = (field, t) => {
  assert.deepEqual(decode(field), course, 'the course is read from its own canonical bytes');
  const k = Number(t) % (180 * S);
  return k < 60 * S ? [0n, 0n, 0n, 0n, 0n, 0n] : [0n, 30_000_000n, BigInt(-k), 0n, 0n, -3_000_000n];
};
const rows = () => {
  const balloon = { id: 'b-1', name: 'eden-balloon', kind: 'eden:launch_balloon', moving: true };
  Object.defineProperty(balloon, 'course', { value: course });
  return new Map([['b-1', balloon], ['w-0', { id: 'w-0', name: 'Wren', soul: 'me', parent: 'b-1' }]]);
};

test('at its stop: aboard, and when it takes off; a refusal says rise to get off', () => {
  const a = aboardOf({ rows: rows(), me: 'me', courseAt, now: 18 * S });
  assert.deepEqual(a, { id: 'b-1', name: 'eden-balloon', atStop: true, takesOffInS: 42 });
  assert.equal(aboardWords(a), 'aboard eden-balloon; takes off in 42 s');
  assert.equal(aboardWords(a, { refused: true }), 'aboard eden-balloon, at its stop: rise to get off (it takes off in 42 s)');
});

test('under way: a refusal says when it is back at its stop, where rise gets off', () => {
  const a = aboardOf({ rows: rows(), me: 'me', courseAt, now: 100 * S });
  assert.deepEqual(a, { id: 'b-1', name: 'eden-balloon', atStop: false, backInS: 80 });
  assert.equal(aboardWords(a, { refused: true }), 'aboard eden-balloon; you can get off at its stop in 80 s (rise then)');
});

test('not aboard a thing on a course: nothing is said', () => {
  const r = rows();
  r.get('w-0').parent = null;
  assert.equal(aboardOf({ rows: r, me: 'me', courseAt, now: 0 }), null);
  assert.equal(aboardWords(null), null);
});

test('the course goes back to the bytes the record holds, big and negative numbers too', () => {
  const v = new Map([[1, [[[-5, 2 ** 40, 7], 0]]], [4, 1_795_614_752_869_000n]]);
  assert.deepEqual(decode(encodeCourse(v)), new Map([[1, [[[-5, 2 ** 40, 7], 0]]], [4, 1_795_614_752_869_000]]));
});

// soulsimulation/soulsimulation#9775: `describe` gave the place a ferry set out from and nothing of its being away
test('where a thing on a course is now, beside the place it was put: under way, held elsewhere, at its stop', () => {
  const balloon = rows().get('b-1');
  assert.deepEqual(courseSpot(balloon, [0, 0, 0], { courseAt, now: 18 * S }), {}, 'at its stop its record is right');
  assert.deepEqual(courseSpot(balloon, [0, 0, 0], { courseAt, now: 100 * S }), { moving: true, now: [0, 30_000, -100_000] });
  assert.deepEqual(courseSpot(balloon, [900, 0, 0], { courseAt, now: 18 * S }), { now: [0, 0, 0] }, 'it stands away from where it was put');
  assert.deepEqual(courseSpot(balloon, [0, 0, 0], { courseAt: () => { throw new Error('before-track-start'); }, now: 0 }), {}, 'a course the world does not move it by: it stands where it was put');
  assert.deepEqual(courseSpot(balloon, [0, 0, 0], { now: 0 }), { moving: true }, 'no library to ask: never said to stand');
  assert.deepEqual(courseSpot({ id: 't-1' }, [0, 0, 0], { courseAt, now: 100 * S }), {}, 'a thing with no course');
});

// soulsimulation/soulsimulation#10182: a bus goes from stop to stop. Four stops 100 m apart in a line, 20 s at each and
// 10 s between them; what it says of itself is field 114 as the world writes it.
const ID = (n) => [Buffer.from('scope'), n];
const LAP = 120 * S;
const round = new Map([[1, [0, 1, 2, 3].map((k) => [[k * 100_000_000, 0, 0], 20 * S])], [2, 1], [3, 10_000_000], [4, 0], [5, 10 * S]]);
/** Its place by its own clock; `held`: the world µs its clock stands still at, as the world holds it. */
const busAt = (held) => (field, t) => {
  assert.deepEqual(decode(field), round);
  const k = (held ?? Number(t)) % LAP, n = Math.floor(k / (30 * S)), on = k % (30 * S), goes = on >= 20 * S;
  return [BigInt(n * 100_000_000 + (goes ? 1 + Math.floor((on - 20 * S) / 10) : 0)), 0n, 0n, goes && held === undefined ? 10_000_000n : 0n, 0n, 0n];
};
const street = (calls, body = {}) => {
  const bus = { id: '73636f7065-9', name: 'round bus', parent: 'g' };
  Object.defineProperty(bus, 'course', { value: round });
  Object.defineProperty(bus, 'calls', { value: new Map([[1, [0, 1, 2, 3].map((k) => [k, ID(k + 1)])], ...calls]) });
  const stops = ['inn', 'beach', 'cafe', 'camp'].map((name, k) => [`73636f7065-${k + 1}`, { id: `73636f7065-${k + 1}`, name, parent: 'g' }]);
  return new Map([['73636f7065-9', bus], ...stops, ['73636f7065-20', { id: '73636f7065-20', name: 'Ada', parent: 'g' }], ['w', { id: 'w', name: 'Wren', soul: 'me', parent: '73636f7065-9', ...body }]]);
};
const said = (rows, now, held, o) => { const a = aboardOf({ rows, me: 'me', courseAt: busAt(held), now }); return [a, aboardWords(a, o)]; };

test('a bus at its second stop: which stop it is, when it leaves and which is next, and a rise gets off there', () => {
  const [a, words] = said(street([[2, 1], [3, 2]]), 35 * S, undefined, { refused: true });
  assert.equal(a.mayLeave, true, 'not only at the first stop of its course');
  assert.equal(words, 'aboard "round bus", at beach: rise to get off; it leaves in 15 s; next stop cafe in 25 s');
});

test('a bus under way: the next stop by name and when it is there', () => {
  const [a, words] = said(street([[3, 2]]), 52 * S);
  assert.deepEqual([a.atStop, a.mayLeave, a.backInS], [false, false, 8]);
  assert.equal(words, 'aboard "round bus", under way; next stop cafe in 8 s: rise there to get off');
});

test('a bus that waits says for whom, and on its way from when its riders may get off', () => {
  const boards = said(street([[2, 1], [3, 2], [4, [ID(20)]]]), 45 * S, 45 * S);
  assert.equal(boards[1], 'aboard "round bus", at beach; it waits for Ada; next stop cafe');
  const [a, stands] = said(street([[3, 2], [4, [ID(20), 72 * S]]]), 60 * S, 55 * S);
  assert.deepEqual([a.mayLeave, a.backInS], [false, 12]);
  assert.equal(stands, 'aboard "round bus", which stands on its way for Ada; if it still stands in 12 s, you can get off here; next stop cafe');
  const [b, down] = said(street([[3, 2], [4, [ID(20)]]]), 80 * S, 55 * S);
  assert.deepEqual([b.atStop, b.mayLeave, b.backInS], [false, true, 0]);
  assert.equal(down, 'aboard "round bus", which stands on its way for Ada; rise to get off here, or stay; next stop cafe');
});

test('off a bus: where this Soul stands, and that the bus goes on', () => {
  const off = (calls, now, held) => offWords(onCourse(street(calls, { parent: 'g' }).get('73636f7065-9'), { courseAt: busAt(held), now, rows: street(calls) }));
  assert.equal(off([[2, 1], [3, 2]], 35 * S), 'off "round bus", on the ground at beach; it goes on to cafe in 15 s');
  assert.equal(off([[2, 1], [3, 2], [4, [ID(20)]]], 45 * S, 45 * S), 'off "round bus", on the ground at beach; it waits for Ada, then goes on to cafe');
  assert.equal(off([[3, 2], [4, [ID(20)]]], 80 * S, 55 * S), 'off "round bus", on the ground between two stops; it goes on to cafe once its way is free');
  assert.equal(off([[3, 2]], 52 * S), 'off "round bus", on the ground; it has gone on to cafe');
  assert.equal(offWords({ id: 'b', name: 'the balloon', atStop: true, takesOffInS: 9 }), 'off "the balloon", on the ground at its stop; it goes on in 9 s');
  assert.equal(offWords(null), null);
});

test('one that not everybody may be told of is somebody', () => {
  assert.equal(said(street([[2, 1], [3, 2], [4, ['souls:somebody', 90 * S]]]), 45 * S, 45 * S)[1], 'aboard "round bus", at beach; it waits for somebody, 45 s at most; next stop cafe');
  assert.equal(said(street([[3, 2], [4, ['souls:somebody']]]), 80 * S, 55 * S)[1], 'aboard "round bus", which stands on its way for somebody; rise to get off here, or stay; next stop cafe');
  // A name this Soul's copy does not have: at a stop only somebody holds it, on its way a thing may too.
  assert.match(said(street([[2, 1], [3, 2], [4, [ID(77)]]]), 45 * S, 45 * S)[1], /it waits for somebody;/);
  assert.match(said(street([[3, 2], [4, [ID(77)]]]), 80 * S, 55 * S)[1], /stands on its way for something in its way;/);
});

test('waiting for a bus: it is back at the stop this Soul stands at, not at the next one it makes', () => {
  const at = (x, calls, now, held) => nextReturn(street(calls, { parent: 'g', pos: [x, 0, 3_000_000] }).get('73636f7065-9'), { courseAt: busAt(held), now, rows: street(calls, { parent: 'g', pos: [x, 0, 3_000_000] }), me: 'me' }).backInS;
  assert.equal(at(302_000_000, [[3, 2]], 52 * S), 38, 'the last stop, one after the next');
  assert.equal(at(99_000_000, [[2, 1], [3, 2]], 49 * S), 101, 'it leaves this stop in a second: once round');
  assert.equal(at(302_000_000, [[3, 2], [4, [ID(20)]]], 60 * S, 55 * S), 20, 'it stands for somebody: look again');
  assert.deepEqual(callsOf({}), null);
});

// soulsimulation/soulsimulation#10926: a bus goes only while somebody sits at its wheel. Nobody there: the world says so
// (key 8, the number of the place it is driven from), and names no time.
test('a bus that nobody drives: it stands, its wheel is free, and a rise gets off', () => {
  const alone = [8, 4];
  const [a, words] = said(street([[2, 1], [3, 2], [4, ['souls:somebody']], alone]), 45 * S, 45 * S);
  assert.equal(words, 'aboard "round bus", at beach; nobody drives it, so it stands here until somebody does: rise, then act drive:73636f7065-9');
  assert.deepEqual([a.mayLeave, a.takesOffInS], [true, null]);
  assert.equal(said(street([[2, 1], [3, 2], [4, ['souls:somebody']], alone]), 45 * S, 45 * S, { refused: true })[1], 'aboard "round bus", at beach: rise to get off; nobody drives it, so it stands here until somebody does: rise, then act drive:73636f7065-9');
  assert.equal(said(street([[3, 2], alone]), 52 * S)[1], 'aboard "round bus", under way; nobody drives it, so it stays at its next stop, cafe in 8 s: at that stop, rise to get off; from the ground, act drive:73636f7065-9 takes the wheel');
  assert.equal(offWords(onCourse(street([[2, 1], [3, 2], [4, ['souls:somebody']], alone], { parent: 'g' }).get('73636f7065-9'), { courseAt: busAt(45 * S), now: 45 * S, rows: street([]) })), 'off "round bus", on the ground at beach; nobody drives it, so it stands there');
});

test('waiting for a bus that nobody drives: it comes to its next stop and no farther', () => {
  const rows = street([[3, 2], [8, 4]], { parent: 'g', pos: [0, 0, 3_000_000] });
  const a = nextReturn(rows.get('73636f7065-9'), { courseAt: busAt(), now: 52 * S, rows, me: 'me' });
  assert.deepEqual([a.next.stop, a.backInS], ['cafe', 8], 'not the inn, the stop this Soul stands at');
});

test('whoever sits at the wheel is told that they drive it, and that alone', () => {
  const me = () => ({ id: 'w', name: 'Wren' }), at = (driver) => aboardWords(aboardOf({ rows: street([[3, 2]]), me: 'me', courseAt: busAt(), now: 52 * S, driver }));
  assert.equal(at(me), 'aboard "round bus", under way; next stop cafe in 8 s: rise there to get off; you sit at its wheel, and it goes from stop to stop while you do');
  assert.equal(at(() => null), 'aboard "round bus", under way; next stop cafe in 8 s: rise there to get off');
  assert.equal(at(() => ({ id: 'b', name: 'Bo' })), at(() => null), 'somebody else drives: nothing to say of them');
  // Sitting down, or just back: the line still says that nobody drives it.
  const back = (calls, now, held) => aboardWords(aboardOf({ rows: street([...calls, [8, 4]]), me: 'me', courseAt: busAt(held), now, driver: me }));
  assert.equal(back([[2, 1], [3, 2], [4, ['souls:somebody']]], 45 * S, 45 * S), 'aboard "round bus", at beach; you sit at its wheel, and it goes from stop to stop while you do');
  assert.equal(back([[3, 2]], 52 * S), at(me));
});

test('somebody has the wheel and is away: a rider is told so, and is not sent to a wheel that is taken', () => {
  const driver = () => ({ id: 'b', name: 'Bo' }), alone = [8, 4], stands = [[2, 1], [3, 2], [4, ['souls:somebody']], alone];
  const at = (calls, now, held, o) => aboardWords(aboardOf({ rows: street(calls), me: 'me', courseAt: busAt(held), now, driver }), o);
  assert.equal(at(stands, 45 * S, 45 * S), 'aboard "round bus", at beach; Bo has its wheel and is away, so it stands here until they are back or leave it');
  assert.equal(at(stands, 45 * S, 45 * S, { refused: true }), 'aboard "round bus", at beach: rise to get off; Bo has its wheel and is away, so it stands here until they are back or leave it');
  assert.equal(at([[3, 2], alone], 52 * S), 'aboard "round bus", under way; next stop cafe in 8 s; Bo has its wheel and is away, so it stays at that stop until they are back or leave it: rise there to get off');
  assert.equal(offWords(onCourse(street(stands, { parent: 'g' }).get('73636f7065-9'), { courseAt: busAt(45 * S), now: 45 * S, rows: street([]) }), driver()), 'off "round bus", on the ground at beach; Bo has its wheel and is away, so it stands there until they are back or leave it');
});

test('a bus that runs no line says why to whoever is in it, and a rise gets off (soulsimulation#11250)', () => {
  const words = 'it stands 0 mm off its way and turned 30 degrees from it, with somebody in it: it goes on once they have got off';
  const why = (text) => new Map([[5, Buffer.from('line-off-its-way')], [6, Buffer.from(text)]]);
  const at = (calls, wagon) => {
    const bus = { id: '73636f7065-9', name: 'round bus', parent: 'g' };
    Object.defineProperty(bus, 'calls', { value: calls });
    const wren = { id: 'w', name: 'Wren', soul: 'me', parent: wagon ? '73636f7065-8' : bus.id };
    return aboardOf({ rows: new Map([['73636f7065-8', { id: '73636f7065-8', name: 'wagon', parent: 'g' }], [bus.id, bus], ['w', wren]]), me: 'me', courseAt: () => assert.fail('it has no course'), now: S });
  };
  const a = at(why(words));
  assert.deepEqual([a.mayLeave, a.name], [true, 'round bus']);
  assert.equal(aboardWords(a, { refused: true }), `aboard "round bus", which runs no line now: ${words}; rise to get off, or stay`);
  assert.match(aboardWords(at(why('it stands 0 mm off its way, with 73:8 in between: it goes on once that is free'))), /with wagon \(73636f7065-8\) in between/, 'by its name');
  assert.equal(at(new Map()), null, 'a thing that was never on a line says nothing');
  assert.equal(at(why(words), true), null, 'a wagon that is not the one it stands for');
  assert.equal(aboardWords(at(why(words.replace('it stands', '73:8 stands')), true)), `aboard wagon, which runs no line now: ${words}; rise to get off, or stay`);
});
