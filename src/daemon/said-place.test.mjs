// soulsimulation/soulsimulation#9535: a place said by a side of a thing, through the daemon's own acts and its copy.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { encode } from 'cborg';
import { requestOf } from '../cli/request.mjs';
import { publicWordsOf } from '../brief/copy.mjs';
import { actsOf, bind } from './intents.mjs';
import { byOwnName, pointSaid } from './said-place.mjs';
import { bind as bindCarry, carry } from './ops-carry.mjs';

let floors = 0;
const scope = 'ab'.repeat(16), id = (n) => `${scope}-${n}`, ref = (n) => [Buffer.from(scope, 'hex'), n];
const half = (yaw) => [Math.round(Math.cos(yaw / 2) * 2 ** 30), 0, Math.round(Math.sin(yaw / 2) * 2 ** 30), 0];

/** Open ground with this Soul's body (1) at `me` ([x, z, yaw, floor, its pace as it walks, the thing it sits in, `[kind, fields]`, turned so in its place]), `things`: `[n, kind, name, x, z, yaw, links, what it holds, floor]`, and storeys with nothing on them. */
function ground(me, things, empty = []) {
  const held = new Map(), put = (m) => { const raw = encode(new Map(m)), h = `1220${createHash('sha256').update(raw).digest('hex')}`; held.set(h, raw); return Buffer.from(h, 'hex'); };
  const node = (n, kind, name, x, z, yaw = 0, links = [], holds = [], y = 0, up = 9, pace = null, seat = null, pose = new Map([[2, [x * 1e6, y * 1e6, z * 1e6]], [3, half(yaw)]])) => put([[1, ref(n)], [2, kind], [3, ref(up)], ...(seat?.slot ? [[4, seat.slot]] : []), [6, new Map([[4, new Map([[21, ref(n + 50)]])], ...(seat?.fields ?? [])])], pace ? [8, new Map([[5, pose], [6, pace]])] : [7, pose], [9, links], [10, holds]]);
  const made = ([n, kind, name, x, z, yaw, links, holds = [], floor]) => on(floor, (y, up) => node(n, kind, name, x, z, yaw, links, holds.map(made), y, up));
  const square = (h, half) => [[Math.round(h * 1000), [[-half, -half], [half, -half], [half, half], [-half, half]].map((p) => p.map((c) => c * 1000))]];
  const storey = ([level, h, wide = 15], holds) => put([[1, ref(400 + (floors += 1))], [2, 'eden:floor'], [3, ref(9)], [6, new Map([[5, level], [14, square(h, wide)]])], [7, new Map([[2, [0, 0, 0]], [3, half(0)]])], [9, []], [10, holds(400 + floors)]]);
  /** What `h(y, parent)` makes, on the storey `floor`, `[level, its height in m, half its side: 15, how far over it: 0]`, a square round the world's middle; `{ y }`: on the open ground at that height. */
  const on = (floor, h) => (Array.isArray(floor) ? storey(floor, (up) => [h(floor[1] + (floor[3] ?? 0), up)]) : h(floor?.y ?? 0));
  const mira = (x, z, yaw, y, up, pace, seat) => node(1, 'eden:humanoid', 'Mira', x, z, yaw, [[1, new Map([[1, 'souls:body-of'], [2, [ref(1), ref(101)]]])]], [], y, up, pace, seat);
  const body = on(me[3], (y, up) => (me[5] ? node(8, me[5][0], 'Seat', me[0], me[1], me[2], [], [mira(0, 0, 0, 0, 8, null, { slot: 1 })], y, up, null, { fields: me[5][1] ?? [] }) : mira(me[0], me[1], me[2] ?? 0, y, up, me[4])));
  const root = put([[1, ref(9)], [2, 'eden:ground'], [9, []], [10, [body, ...things.map(made), ...empty.map((f) => storey(f, () => []))]]]);
  const kinds = { 'eden:cup': { forms: {}, geometry: { bounds_mm: [90, 90, 90] } }, 'eden:bench': { forms: {}, geometry: { bounds_mm: [1800, 850, 600] } }, 'eden:chair': { slots: { seat: { at_mm: [0, 450, 0] } } }, 'eden:stool': { slots: { seat: { at_mm: [0, 450, 0], yaw_mdeg: 180_000 } } }, 'eden:mat': { geometry: { bounds_mm: [2000, 50, 1000] }, slots: { lie: { at_mm: [0, 50, 0] } } } };
  const findOne = (words) => { const w = words.toLowerCase().replace(/^the /, ''); const found = things.filter((t) => t[2].toLowerCase() === w).map((t) => ({ id: id(t[0]), name: t[2], ...(t[1] === 'eden:place' ? {} : { metres: 1 }) })); const room = found.length === 1 && found[0].metres === undefined ? [{ id: id(77), name: 'east room above', metres: 59 }] : []; return { found: [...found, ...room], ...(found.length > 1 ? { tied: found.length } : {}) }; };
  const copy = { roots: () => JSON.stringify({ 0: root.toString('hex') }), record: (h) => held.get(h) };
  for (const t of things) publicWordsOf(copy).set(id(t[0] + 50), t[2]); // a creator's titles, kept beside the records
  const d = { NS: 'eden', ME: id(101), heldKinds: () => kinds, groundIn: () => id(9), findOne, findRows: (w) => findOne(w).found, readyChoices: (verb, words) => findOne(words).found.map((r) => ({ ...r, act: `${verb}:${r.id}` })), copy };
  bind(d);
  bindCarry({ ...d, ageAfter: async () => 0, closing: (a) => a, logged: [], mineIn: () => [], save: () => {}, seat: {}, seeGoals: () => {}, soulsAround: () => [], state: {}, daemon: {} });
  return (words) => { const [c] = actsOf([`walk:${words}`], { resolve: true }); return [c.verb, c.this === id(9), c.point.map((v) => Math.round(v / 1e4) / 100 + 0), c.resolved.place]; };
}
const CUP = [2, 'eden:cup', 'Blue cup', 10, 10], BENCH = [3, 'eden:bench', 'Bench', 0, 0, Math.PI / 2];

test('`walk 2 m left of the blue cup` goes to its left as this Soul sees it, and the answer says that place in compass words', () => {
  assert.deepEqual(ground([10, 14], [CUP])('2 m left of the blue cup'), ['eden:walk', true, [8, 10], `2 m W of "Blue cup" (${id(2)})`]);
  const other = ground([10, 6], [CUP]);
  assert.deepEqual(other('2 m left of the blue cup'), ['eden:walk', true, [12, 10], `2 m E of "Blue cup" (${id(2)})`], 'the one across from it means the other side');
  for (const told of [`2 m W of "Blue cup" (${id(2)})`, `2 m W of Blue cup (${id(2)})`]) assert.deepEqual(other(told)[2], [8, 10], 'the place as the first one was told it, word for word, and with its quotes lost on the way');
  assert.deepEqual(ground([4, 4, 0], [CUP])('2 m N'), ['eden:walk', true, [4, 2], '2 m N of where you stood']);
});

test('ahead and left of the Soul itself go by the way it stands, and while it walks by the way it goes', () => {
  const said = (me, ...words) => words.map((w) => ground(me, [CUP])(w).slice(2));
  assert.deepEqual(said([4, 4, 0], '2 m ahead', '2 m left of me'), [[[6, 4], '2 m E of where you stood'], [[4, 2], '2 m N of where you stood']]);
  assert.deepEqual(said([4, 4, Math.PI / 2], '2 m ahead', '1 m behind me'), [[[4, 2], '2 m N of where you stood'], [[4, 5], '1 m S of where you stood']], 'turned a quarter');
  // still turned as before the walk in the record, on its way south: what is seen is the way it goes
  assert.deepEqual(said([4, 4, 0, undefined, [0, 0, 1_400_000]], '2 m ahead', '2 m left of me'), [[[4, 6], '2 m S of where you stood'], [[6, 4], '2 m E of where you stood']]);
  assert.deepEqual(said([4, 4, 0, undefined, [0, 0, 0]], '2 m ahead'), [[[6, 4], '2 m E of where you stood']], 'come to rest, as it stands');
  assert.deepEqual([said([4, 4, 0], '2 m to my left', 'straight ahead 2 m', 'forward 2m', '2 m in front', '2 m behind'), said([4, 4, 0], '2 m N', '2 m ahead', '2 m ahead', '2 m ahead', '2 m behind me')].map((a) => a.map(([p]) => p)), Array(2).fill([[4, 2], [6, 4], [6, 4], [6, 4], [2, 4]]), 'as people say it');
});

test('ahead of a Soul in a seat, a bed or any place of a thing is the way that place faces, not its own body\'s +x', () => {
  const said = (turned, kind, fields, words = '2 m ahead') => ground([4, 4, turned, undefined, null, [kind, fields]], [CUP])(words)[2];
  assert.deepEqual([said(0, 'eden:chair'), said(Math.PI / 2, 'eden:chair'), said(0, 'eden:chair', [], '2 m left of me')], [[4, 6], [6, 4], [6, 4]], 'the chair\'s front, south as it is placed; its left is east');
  assert.deepEqual(said(0, 'eden:stool'), [4, 2], 'the place\'s own turn in the entry');
  assert.deepEqual([said(0, 'eden:stool', [[13, [[1, 0, 450, 0, 90_000]]]]), said(0, 'eden:stool', [[13, [[1, 0, 450, 0]]]])], [[6, 4], [4, 6]], 'the thing\'s own row of it first');
  assert.deepEqual(said(0, 'eden:mat', [[11, [[-500, -1000], [500, -1000], [500, 1000], [-500, 1000]]]]), [6, 4], 'a mat laid along its outline is turned a quarter');
});

test('a rule keeps the names it was given as ids, and a said place as its point: neither is asked again when it is due', () => {
  ground([10, 14], [CUP, BENCH]);
  const kept = (...words) => { const bound = []; actsOf(words, { resolve: true, bound }); return bound; };
  assert.deepEqual(kept('walk:blue', 'cup', 'gait=jog'), [`walk:${id(2)}`, 'gait=jog']);
  assert.deepEqual(kept('walk:blue cup', 'walk:bench'), [`walk:${id(2)}`, `walk:${id(3)}`]);
  assert.deepEqual(kept('walk:2 m left of the blue cup', 'gait=run'), ['walk:8,10', 'gait=run']);
  assert.deepEqual(actsOf(['walk:8,10'])[0].point, [8e6, 10e6], 'read when due, with nothing looked up');
  assert.deepEqual(kept(`walk:${id(2)}`), [], 'no name in it: the words stay the rule\'s own');
});

test('a thing with a front has its own front and back, turned as it stands; one with none has the side toward the Soul', () => {
  const walk = ground([0, -5], [CUP, BENCH]); // turned a quarter: its front looks east, its ends lie north and south
  assert.deepEqual([walk('2 m in front of the bench')[2], walk('2 m behind the bench')[2]], [[2, 0], [-2, 0]]);
  assert.deepEqual(walk('2 m left of the bench')[2], [2, 0], 'its left as seen from here, whichever way it looks');
  assert.deepEqual([walk('N of the bench')[2], walk('E of the bench')[2]], [[0, -1.5], [0.9, 0]], 'without a distance: beside its edge, not on it');
  assert.deepEqual(ground([10, 14], [CUP])('1 m behind the blue cup')[2], [10, 9]);
});

test('a place is looked up on the copy brought current; a name that is nothing here is said; a thing\'s own name is no side of another', () => {
  ground([10, 14], [CUP]);
  assert.throws(() => actsOf(['walk:2 m left of the blue cup']), (e) => e.resolvable === true);
  assert.throws(() => actsOf(['walk:2 m left of the red cup'], { resolve: true }), (e) => e.code === 'act-needs-an-id' && /red cup/.test(e.message));
  ground([10, 14], [CUP, [4, 'eden:cup', 'East of Eden', 3, 3]]);
  const [c] = actsOf(['walk:East of Eden'], { resolve: true });
  assert.deepEqual([c.this, c.point], [id(4), undefined]);
});

test('a side of one of two things with one name: the line and the choices give the same words on each id', () => {
  const walk = ground([10, 14], [CUP, [5, 'eden:cup', 'Blue cup', 12, 10]]), sent = [2, 5].map((n) => `walk:2 m left of ${id(n)}`);
  assert.throws(() => walk('2 m left of Blue cup'), (e) => e.code === 'act-needs-an-id' && sent.every((a) => e.message.includes(a)) && e.choices.map((c) => c.act).join() === sent.join());
  assert.match(walk(sent[1].slice(5))[3], new RegExp(`${id(5)}\\)$`));
});

test('a side of a named place is found by the place\'s own name, though find gives it no distance and lists a room in it', () => {
  const walk = ground([10, 14], [[4, 'eden:place', 'Reading nook', 10, 10]]);
  assert.deepEqual(walk('2 m N of the reading nook').slice(2), [[10, 8], `2 m N of "Reading nook" (${id(4)})`]);
  assert.equal(byOwnName({ found: [{ id: id(4), name: 'Reading nook' }] }, 'nook'), undefined, 'a likeness is no name');
  assert.equal(byOwnName({ found: [{ id: id(4), name: 'Stage' }, { id: id(5), name: 'Stage' }], tied: 2 }, 'the stage'), undefined, 'nor one of two');
});

test('the place an answer says leads whoever is told it to the same point, seen at a slant and from far too', () => {
  for (const [far, me] of [['2 m', [12.8, 12.8]], ['10 m', [20, 16.7]], ['0.3 m', [13, 11]], ['7.3 m', [4, 7]]]) for (const side of ['left', 'right', 'behind']) for (const thing of [CUP, [3, 'eden:bench', 'Blue cup', 10, 10, 0.4]]) {
    const walk = ground(me, [thing]), [, , point, place] = walk(`${far} ${side === 'behind' ? side : `${side} of`} the blue cup`);
    const told = ground([-30, 5], [thing])(place)[2];
    assert.ok(Math.hypot(told[0] - point[0], told[1] - point[1]) <= 0.31, `${far} ${side} from ${me}: ${point}, but "${place}" is ${told}`);
  }
  assert.equal(ground([20, 16.7], [CUP])('10 m left of the blue cup')[3], `5.6 m W and 8.3 m S of "Blue cup" (${id(2)})`);
});

test('what stands in brackets is an id only when it is a whole one; else it is part of the name', () => {
  const walk = ground([0, 5], [[2, 'eden:cup', 'cup 3', 1, 1], [4, 'eden:cup', 'Table (3)', 10, 10]]);
  assert.deepEqual([walk('2 m N of Table (3)')[2], walk(`2 m N of Table (3) (${id(4)}, 11.2 m SE)`)[2]], [[10, 8], [10, 8]]);
});

test('a place beside a thing on another floor is refused with both floors named: a point names none, and the world takes the Soul\'s own', async () => {
  const house = (me, thing) => ground([...me.slice(0, 2), 0, me[2]], [[...thing.slice(0, 5), 0, [], [], thing[5]], [7, 'eden:carry_activity', 'Crew', 10, 14, 0, [], [[8, 'eden:bench', 'Garden bench', 0, 0]]]], [[0, 0]]), one = [1, 2.8];
  const up = house([10, 14], [2, 'eden:cup', 'Blue cup', 10, 10, one]);
  assert.throws(() => up('2 m N of the blue cup'), (e) => e.code === 'place-other-floor' && e.message === `"Blue cup" (${id(2)}) is on floor 1 and you are on the ground floor: go to it first (walk ${id(2)}), then say the place again`);
  assert.equal((await carry({ op: 'carry', kind: 'carry', do: 'to', crew: id(7), where: '2 m N of the blue cup', plan: true })).code, 'place-other-floor');
  assert.throws(() => house([10, 14, one], [2, 'eden:cup', 'Blue cup', 10, 10, [0, 0]])('2 m N of the blue cup'), (e) => /is on the ground floor and you are on floor 1/.test(e.message));
  assert.deepEqual(house([10, 14, one], [2, 'eden:cup', 'Blue cup', 10, 10, one])('2 m N of the blue cup')[2], [10, 8]);
});

test('levels go by their height, as the world\'s do, not by a floor\'s number: a terrace, a slope, two unlike houses', () => {
  /** What is said, or the point, from `floor` at 10,14 to 2 m north of the cup at 10,10 on `its`, with `empty` storeys over it. */
  const from = (floor, its, empty = [], at = [10, 10]) => { try { return ground([10, 14, 0, floor], [[2, 'eden:cup', 'Blue cup', ...at, 0, [], [], its]], empty)('2 m N of the blue cup')[2]; } catch (e) { assert.equal(e.code, 'place-other-floor'); return /\) is (.*): go to it first/.exec(e.message)[1]; } };
  assert.equal(from(undefined, [0, 3]), '3 m higher than you', 'on a terrace, or a rack\'s second storey, from the garden');
  assert.equal(from([0, 3], undefined), '3 m lower than you', 'under the terrace this Soul stands on');
  assert.equal(from({ y: 3 }, [0, 0], [[1, 2.4]]), '3 m lower than you', 'the ground floor of a house, from the slope over it: its upper floor is nearer');
  assert.equal(from([1, 5], [1, 2.4], [[2, 4.8]]), '2.6 m lower than you', 'floor 1 of a hall and floor 1 of a house');
  assert.deepEqual(from([1, 2.8], undefined, [], [10, -30]), [10, -32], 'a tree in the garden, from upstairs: only the open ground lies there');
  assert.deepEqual(from({ y: 3 }, undefined, []), [10, 8], 'down a slope');
  assert.throws(() => ground([10, 14, 0, { y: 3 }], [[2, 'eden:cup', 'Blue cup', 10, -14, 0, [], [], [1, 2]]])('2 m N of the blue cup'), (e) => e.code === 'place-off-floor' && e.message === `2 m N of "Blue cup" (${id(2)}) is off the edge of the floor it stands on: say a place on that floor`, 'a raised top ends before it, though its height is about this Soul\'s');
  assert.deepEqual(ground([10, 14], [[2, 'eden:cup', 'Blue cup', 10, -14, 0, [], [], [0, 0.5]]])('2 m N of the blue cup')[2], [10, -16], 'out of a ground floor\'s door');
  assert.deepEqual([from([1, 2.8], [1, 2.4]), from(undefined, [0, 0.5])], [[10, 8], [10, 8]], 'a storey of about this height in the next house; a raised ground floor');
  assert.equal(from(undefined, { y: 3 }, [[1, 3]]), '3 m higher than you', 'one put on a deck and kept by no floor in the tree');
  assert.deepEqual(from(undefined, { y: 3 }, [[1, 9]]), [10, 8], 'on a rise under a roof: only the open ground is near it');
  assert.equal(from(undefined, { y: 3 }, [[0, 0]]), '3 m higher than you', 'on a rise over a cellar: not on the cellar\'s floor');
  assert.deepEqual(from(undefined, [1, 3, 5], [[0, 0]]), [10, 8], 'a lamp the gallery keeps, hung over the hall: this Soul is in the hall');
  assert.deepEqual(from([1, 3], [2, 6, 5], [[0, 0]]), [10, 8], 'and hung over the gallery this Soul is on');
});

test('of the Soul itself too: past the edge of the raised floor it stands on is refused, with how far it may go', () => {
  const said = (z, words, floor = [1, 3]) => { try { return ground([10, z, 0, floor], [])(words)[2]; } catch (e) { assert.equal(e.code, 'place-off-floor'); return e.message; } };
  assert.deepEqual([said(14, '2 m N'), said(14, '0.9 m S')], [[10, 12], [10, 14.9]]);
  assert.equal(said(13, '3 m S'), '3 m S of where you stand is off the edge of the floor you stand on: at most 1.6 m that way');
  assert.equal(said(14.8, '3 m S'), '3 m S of where you stand is off the edge of the floor you stand on: the edge is right there: say another side');
  assert.deepEqual([said(14, '3 m S', [0, 0.4]), said(14, '3 m S', { y: 3 })], [[10, 17], [10, 17]], 'out of a ground floor\'s door, or on the open ground of a hill');
  assert.deepEqual([said(14, '2 m N', [0, 0, 15, 1.5]), said(14, '2 m N', [1, 3, 15, 1.5])], [[10, 12], [10, 12]], 'half way up a stair, or in an upper bunk: the floor under it counts');
});

test('for a named place on another floor the refusal names the nearest room of that floor: a walk to the place itself ends below it', () => {
  const row = (n, kind, parent, x, more = {}) => [id(n), { id: id(n), name: `n${n}`, kind, parent: parent && id(parent), pos: [x * 1e6, 0, 0], rot: [2 ** 30, 0, 0, 0], ...more }];
  const UPPER = [[2800, [[-9000, -9000], [9000, -9000], [9000, 9000], [-9000, 9000]]]];
  const nook = (within) => new Map([row(9, 'eden:ground', null, 0), row(1, 'eden:humanoid', 9, 3), row(20, 'x:house', 9, 0), row(30, 'x:house', 9, 0), row(21, 'eden:floor', 20, 0, { level: 0 }), row(22, 'eden:floor', 20, 0, { level: 1, surfaces: UPPER }), row(32, 'eden:floor', 30, 0, { level: 1, surfaces: UPPER }),
    row(23, 'eden:room', 21, 5, { level: 0 }), row(24, 'eden:room', 22, 1, { level: 1 }), row(25, 'eden:room', 22, 5.5, { level: 1 }), row(33, 'eden:room', 32, 5, { level: 1 }), row(4, 'eden:place', 9, 5, { name: 'Reading nook', within })]);
  const said = (rows) => pointSaid({ side: 'n', metres: 1, of: id(4) }, rows.get(id(4)), { rows, kinds: {}, me: rows.get(id(1)) });
  assert.equal(said(nook({ in: id(20), level: 1 })).detail, `"Reading nook" (${id(4)}) is on floor 1 and you are on the ground floor: go to that floor first (walk ${id(25)}), then say the place again`);
  assert.match(said(nook({ in: id(40), level: 1 })).detail, new RegExp(`go to it first \\(walk ${id(4)}\\)`), 'no room of it in the copy');
});

test('`carry to <crew> 2 m left of the blue cup` plans the same point, and says the place', async () => {
  ground([10, 14], [CUP, [7, 'eden:carry_activity', 'Crew', 10, 14, 0, [], [[8, 'eden:bench', 'Garden bench', 0, 0]]]]);
  const a = await carry({ op: 'carry', kind: 'carry', do: 'to', crew: id(7), where: '2 m left of the blue cup', plan: true });
  assert.deepEqual([a.ok, a.place, a.where], [true, `2 m W of "Blue cup" (${id(2)})`, '8.000,10.000'], JSON.stringify(a));
  assert.equal((await carry({ op: 'carry', kind: 'carry', do: 'to', crew: id(7), where: '2 m left of the red cup', plan: true })).ok, false);
});

test('on the command line the words after `walk` and `carry to <crew>` are one place, up to a flag, a parameter or a next act', () => {
  const acts = (...words) => { const r = requestOf(['walk', ...words], {}); return r.refused ?? r.req.acts; };
  assert.deepEqual([acts('2', 'm', 'left', 'of', 'the', 'bench', '--wait'), acts('2 m left of the bench'), acts('notice', 'board', 'gait=run')], [['walk:2 m left of the bench'], ['walk:2 m left of the bench'], ['walk:notice board', 'gait=run']]);
  assert.deepEqual([acts('3,-4', `sit:${id(3)}`), acts('N', 'of', 'the', 'well', `sit:${id(3)}`), acts(), acts('--wait'), acts('north'), acts('2', 'm', 'north')], [['walk:3,-4', `sit:${id(3)}`], ['walk:N of the well', `sit:${id(3)}`], 'walk-usage', 'walk-usage', 'walk-usage', ['walk:2 m north']]);
  for (const words of [['3,', '4'], ['3', '4'], ['(3,4)'], ['3, 4'], ['3', ',4']]) assert.deepEqual(acts(...words, '--wait'), ['walk:3,4'], `${words}: a point, never a thing with a 3 in its name`);
  assert.deepEqual([acts('-3,', '4.5', `sit:${id(3)}`), acts('3,-4')], [['walk:-3,4.5', `sit:${id(3)}`], ['walk:3,-4']]);
  const to = (...words) => { const { crew, where, slot } = requestOf(['carry', 'to', id(7), ...words], {}).req; return [crew === id(7), where, slot]; };
  assert.deepEqual([to('2', 'm', 'E', 'of', 'bench'), to('behind', 'bench'), to('E of bench'), to('3,4'), to(id(3), 'left')], [[true, '2 m E of bench', undefined], [true, 'behind bench', undefined], [true, 'E of bench', undefined], [true, '3,4', undefined], [true, id(3), 'left']]);
});
