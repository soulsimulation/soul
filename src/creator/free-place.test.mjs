// soulsimulation/soulsimulation#11484: the one rule for a spot that is taken. No world, no daemon.
import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { asideSaid, askAside, askNoSpot, freeIn, heldSaid, inTurn, NEXT_MOST, nextSpots, offSpot, solidsOf, spotsRound, stepAside, TAKEN } from './free-place.mjs';
import { requestOf } from './souls-god.mjs';
import { copySpace } from './space.mjs';

const op = (more = {}) => ({ op: 'place', name: 1, kind: 'eden:bench', in: '1-1', at: [3000, 0, 4000], ...more });
const no = (x, z, more = {}) => ({ ok: false, code: 'edit.overlaps-thing', op: 0, detail: `it would stand through a table; free spot: (${x}, 0.0, ${z})`, ...more });
const inRoom = (x, z, y = 0) => ({ ...no(x, z), free: { op: 0, in: '1-5', atUm: [x * 1e6, y * 1e6, z * 1e6] } });
const ground = { parent: '1-1' }, room = { parent: '1-5', indoors: true };

test('the free spot is the world\'s fact, else its words', () => {
  assert.deepEqual(freeIn(no(4.2, 4)), { at: [4200, 0, 4000] });
  assert.deepEqual(freeIn({ free: { op: 0, in: '1-1', atUm: [4.2e6, 0, -4e6] }, detail: 'free spot: (9, 0, 9)' }), { parent: '1-1', at: [4200, 0, -4000] });
  assert.equal(freeIn({ free: { op: 0, atUm: [0, 0, 0] } }).parent, null, 'the open ground');
  for (const none of [{}, null, { detail: 'no room at all' }, { free: { op: 0 } }]) assert.equal(freeIn(none), null);
});

test('up to 2 m on the open ground, 0.5 m in a room or by the thing it was put beside', () => {
  assert.deepEqual(stepAside(op(), no(5, 4), ground), { to: [5000, 0, 4000], by_mm: 2000 });
  assert.match(stepAside(op(), no(5.1, 4), ground).no, /2\.1 m away/);
  for (const [where, said] of [[room, inRoom], [{ ...ground, close: true }, no]]) {
    assert.deepEqual(stepAside(op(), said(3.5, 4), where), { to: [3500, 0, 4000], by_mm: 500 });
    assert.match(stepAside(op(), said(3.6, 4), where).no, /0\.6 m away/);
  }
  assert.equal(stepAside(op(), no(3.2, 4), room), null, 'words that name no parent: the open ground');
  const words = (where) => no(0, 0, { detail: `the edit's place 1 would stand through 4e:7 at (3.00, 0.00, 4.00) m; free spot: (3.20, 0.00, 4.00) m in ${where}` }), hall = { parent: '4e4e4e4e-5', indoors: true };
  assert.deepEqual(stepAside(op(), words('4e:5'), hall), { to: [3200, 0, 4000], by_mm: 200 }, 'the world\'s words for a room');
  assert.equal(freeIn({ detail: 'the edit\'s chair 1 would stand through chair 4 (1097fa99efd1cc1cc34ea996f7157200-4) at (0, 0, 0) m; free spot: (-1.00, 0.00, 0.00) m in room 1529 (1097fa99efd1cc1cc34ea996f7157200-1529)' }).parent, '1097fa99efd1cc1cc34ea996f7157200-1529', 'and as the client gives them');
  for (const other of ['4e:55', '4f:5']) assert.match(stepAside(op(), words(other), hall).no, /not in the same place/, other);
});

test('never into another parent, to another height in a room, or where the guard says no', () => {
  assert.match(stepAside(op(), { ...no(3.2, 4), free: { op: 0, in: '1-9', atUm: [3.2e6, 0, 4e6] } }, room).no, /not in the same place/);
  const out = { ...no(3.2, 4), free: { op: 0, atUm: [3.2e6, 0, 4e6] } };
  assert.match(stepAside(op(), out, room).no, /not in the same place/, 'a room\'s thing is not put out on the ground');
  assert.equal(stepAside(op(), out, ground).by_mm, 200);
  assert.match(stepAside(op(), inRoom(3.2, 4, 0.8), room).no, /another height/);
  assert.equal(stepAside(op(), inRoom(3.2, 4, 0.03), room).by_mm, 200, 'a rug');
  assert.equal(stepAside(op(), no(3.2, 4, { detail: 'free spot: (3.2, 0.8, 4)' }), ground).by_mm, 200, 'the ground rises');
  assert.match(stepAside(op({ at: [3000, 2500, 4000] }), no(3.2, 4), ground).no, /another height/, 'a lamp on a wall is not set on the ground');
  for (const [why, words] of [['road', /on a way/], ['door', /before a door/], ['water', /in water/], ['room', /out of its room/]]) {
    const asked = [], step = stepAside(op(), no(4, 4), { ...ground, guard: (to) => { asked.push(to); return why; } });
    assert.match(step.no, words);
    assert.deepEqual(asked, [[4000, 0, 4000]]);
  }
});

test('a move too; not one in a slot, one refused for something else, or one the world names no spot for', () => {
  assert.ok(stepAside(op({ op: 'move', node: '1-7' }), no(4, 4), ground).to);
  assert.equal(stepAside(op({ slot: 2 }), no(4, 4), ground), null);
  assert.equal(stepAside(op({ at: undefined }), no(4, 4), ground), null);
  assert.equal(stepAside(op(), no(4, 4, { detail: 'nothing free near by' }), ground), null);
  for (const code of ['edit.claimed', 'edit.outside-claim', 'edit.off-ground', 'edit.child-not-admitted']) assert.ok(!TAKEN.has(code) && stepAside(op(), no(4, 4, { code }), ground) === null, code);
  assert.equal(stepAside(op(), { ok: true }, ground), null);
});

test('the words: both spots when it stepped aside, the reason when it did not', () => {
  assert.equal(asideSaid([3000, 0, 4000], { to: [3420, 0, 4000], by_mm: 420 }, { what: 'the bench' }), 'done: the bench is placed and stands at 3.42,4, 0.42 m from 3,4, where something else stands. Do not send it again');
  assert.equal(heldSaid('taken', { to: [1, 0, 1], no: 'it is on a way' }), 'taken. Not taken by itself: it is on a way');
  assert.equal(heldSaid('taken', null), 'taken');
});

test('what keeps it off a spot: its room\'s outline, the way through a doorway, and the guard of the open ground', () => {
  const Q = [2 ** 30, 0, 0, 0], node = (id, kind, parent, x, z, more = {}) => ({ id, kind, parent, pos: [x * 1e6, 0, z * 1e6], rot: Q, ...more });
  const nodes = [node('1', 'eden:ground@1', null, 0, 0), node('2', 'eden:cottage@1', '1', 10, 0), node('3', 'eden:floor@1', '2', 0, 0),
    node('4', 'eden:room@1', '3', 0, 0, { outline: [[-3000, -3000], [3000, -3000], [3000, 3000], [-3000, 3000]], doors: [[0, 3000, 0, 1000]] })];
  const asked = [], chair = { kind: 'eden:chair', solids: solidsOf({ geometry: { bounds_mm: [500, 900, 500] } }), rot: Q };
  const off = offSpot(copySpace(nodes), (...a) => { asked.push(a); return null; }, chair, { parent: '4', indoors: true, from: [500, 0, 0] });
  assert.equal(off([1000, 0, 0]), null);
  assert.deepEqual(asked, [[[11, 0], [0.5, 0.5], [10.5, 0], true]], 'in the world\'s plan, with the size it takes');
  assert.equal(off([3200, 0, 0]), 'room');
  assert.equal(off([0, 0, 2700]), 'door');
  assert.equal(offSpot(copySpace(nodes), () => 'road', chair, { parent: '1', indoors: false, from: [0, 0, 0] })([1000, 0, 0]), 'road');
});

test('two benches: the world names the spot before the first one\'s seats, so another is asked about first, that one last', () => {
  const Q = [2 ** 30, 0, 0, 0], node = (id, kind, parent, x, z, more = {}) => ({ id, kind, parent, pos: [x * 1e6, 0, z * 1e6], rot: Q, ...more });
  // a bench as the kit has it: where one stands before each seat, 0.3 m from its front edge
  const stand = (x) => ({ role: 'stand', at_mm: [x, 0, 574] }), seat = (x, at) => ({ admits: 'body', stand: at, at_mm: [x, 465, 20] });
  const entry = { geometry: { bounds_mm: [1600, 871, 549] }, points: { left: stand(-400), right: stand(400) }, slots: { a: seat(-400, 'left'), b: seat(400, 'right') } };
  const bench = { kind: 'eden:bench', solids: solidsOf(entry), rot: Q }, entryOf = (k) => (String(k).startsWith('eden:bench') ? entry : undefined), from = [5000, 0, 5000];
  const world = (...more) => copySpace([node('1', 'eden:ground@1', null, 0, 0), node('2', 'eden:bench@1', '1', 5, 5, { solids: bench.solids }), ...more]);
  const round = (space, more = {}) => spotsRound(space, bench, { parent: '1', indoors: false, from, entryOf, ...more });
  const its = { to: [5000, 0, 5600], by_mm: 600 }, one = round(world()), near = one.near(2000);
  assert.equal(one.reachable(its.to), false, 'right before its seats');
  assert.equal(one.reachable([5000, 0, 4400]), false, 'behind it nobody could walk up to the new one\'s own seats');
  assert.equal(near.length, 2);
  for (const { to: [x, , z], by_mm } of near) assert.ok(by_mm <= 2000 && one.reachable([x, 0, z]) && Math.hypot(x - 5000, z - 5000) >= 1100, `${x},${z}`);
  assert.deepEqual(near.map((s) => s.by_mm), near.map((s) => s.by_mm).sort((a, b) => a - b), 'nearest first');
  assert.deepEqual(inTurn(its, one, () => near), { ...near[0], next: [near[1], its] }, 'the world is still asked about its own');
  assert.deepEqual(inTurn({ ...its, no: 'it is on a way' }, one, () => []), { ...its, no: 'it is on a way' });
  assert.deepEqual(inTurn({ ...its, no: 'it is on a way' }, one, () => near), { ...near[0], next: [near[1]] });
  assert.deepEqual(round(world()).near(2000, () => 'road'), [], 'what keeps the thing itself off keeps it off these too');
  assert.deepEqual(round(world(), { lift: () => null }).near(2000), [], 'off the ground\'s edge');
  assert.ok(round(world(), { lift: () => 120 }).near(2000).every((s) => s.to[1] === 120), 'as high as the ground is there');
  // things all round leave no spot, and the one moved is not in its own way
  const posts = Array.from({ length: 169 }, (_, k) => node(`p${k}`, 'eden:post@1', '1', 2 + (k % 13) / 2, 2 + Math.floor(k / 13) / 2, { solids: [[0, 0, 100, 100, 0, 0, 1000]] }));
  assert.deepEqual(round(world(...posts)).near(2000), []);
  const space = world(), moved = spotsRound(space, { ...space.find('2') }, { parent: '1', indoors: false, from, entryOf });
  assert.equal(moved.near(2000)[0].by_mm, 100);
});

/** What `askAside` makes of a daemon that answers `answers` in turn: its answer, and what it sent. */
async function asked(answers, more = {}, req = { op: 'edit', ops: [op({ on_ground: true })] }) {
  const sent = [], left = [...answers];
  return { said: await askAside(async (r) => { sent.push(r); return left.shift(); }, req, more), sent };
}
const aside = { op: 0, from: [3000, 0, 4000], to: [3420, 700, 4000], by_mm: 420 };

test('one thing at a taken spot is sent again at the free one, once, and both spots are said first', async () => {
  const { said, sent } = await asked([{ ...no(3.42, 4), aside }, { ok: true, names: { 1: '1-9' } }]);
  assert.deepEqual([sent.length, sent[0].aside, sent[1].aside, sent[1].ops[0].at], [2, { close: [] }, { close: [] }, [3420, 0, 4000]], 'its height stays the ground\'s');
  assert.deepEqual(Object.keys(said).slice(0, 2), ['ok', 'says']);
  assert.match(said.says, /^done: bench 9 is placed and stands at 3\.42,4, 0\.42 m from 3,4, where something else stands\. Do not send it again: to put it elsewhere, `[^`]*god move 1-9 --at <x,z>`$/);
  assert.deepEqual([said.shifted, said.names], [{ from: [3, 4], at: [3.42, 4], by_m: 0.42 }, { 1: '1-9' }]);
  const check = await asked([{ ...no(3.42, 4), aside }, { ok: true }], { hint: false, close: true }, { op: 'check', ops: [op()] });
  assert.deepEqual([check.said.says, check.sent[0].aside, check.sent[1].ops[0].at], ['bench would stand at 3.42,4, 0.42 m from 3,4, where something else stands', { close: [0] }, [3420, 700, 4000]]);
  assert.match((await asked([{ ...no(3.42, 4), aside }, { ok: true, sent: false, held: 3 }])).said.says, /^bench would stand at /, 'held until a Soul has moved');
  assert.equal((await asked([{ ...no(3.42, 4), aside }, { ok: true }], { turned: (o) => ({ ...o, yaw: o.at[0] }) })).sent[1].ops[0].yaw, 3420, 'it faces what it faced');
});

test('--exact, a row, a refusal with a reason and a second refusal: nothing is moved, and the answer says why', async () => {
  const exact = await asked([no(3.42, 4)], { exact: true });
  assert.deepEqual([exact.sent.length, exact.sent[0].aside, exact.said], [1, undefined, no(3.42, 4)]);
  assert.equal((await asked([no(3.42, 4)], {}, { op: 'edit', ops: [op(), op({ name: 2 })] })).sent[0].aside, undefined);
  const later = await asked([{ ...no(3.42, 4), aside: { ...aside, next: [{ to: [3000, 700, 5000], by_mm: 1000 }] } }, no(9, 9, { code: 'edit.blocks' }), { ok: true }]);
  assert.deepEqual([later.sent.length, later.sent[2].ops[0].at, later.said.shifted], [3, [3000, 0, 5000], { from: [3, 4], at: [3, 5], by_m: 1 }], 'the second free spot, when the world refuses the first');
  const held = await asked([{ ...no(3.42, 4), aside: { ...aside, no: 'it is on a way' } }]);
  assert.deepEqual([held.sent.length, held.said.aside], [1, undefined]);
  assert.match(held.said.detail, /free spot: .*Not taken by itself: it is on a way$/);
  const twice = await asked([{ ...no(3.42, 4), aside }, no(9, 9)]);
  assert.deepEqual([twice.sent.length, twice.said.ok], [2, false]);
  assert.match(twice.said.detail, /\(3\.42, 0\.0, 4\).*the world refused that too/);
  const lost = { ok: false, code: 'edit.unanswered', sent: true };
  assert.deepEqual((await asked([{ ...no(3.42, 4), aside }, lost])).said, lost, 'it may stand there: never told as refused');
});

test('--exact is a word of place, move and batch, and of each line of one; of no other command', () => {
  for (const words of [['place', 'eden:bench', '--at', '1,2'], ['move', '1-7', '--at', '1,2'], ['check', 'place', 'eden:bench', '--at', '1,2'], ['batch', '[{"op":"remove","node":"1-7"}]']]) {
    const plain = requestOf(words), exact = requestOf([...words, '--exact']);
    assert.deepEqual([exact.exact, exact.req, plain.exact], [true, plain.req, undefined], words.join(' '));
  }
  assert.equal(requestOf(['batch', 'market.txt', '--exact']).lines.exact, true);
  assert.throws(() => requestOf(['remove', '1-7', '--exact']), { code: 'usage' });
});

test('in a room the whole thing stays within its outline and out of the walls: the world makes one that stands half in a wall', () => {
  const Q = [2 ** 30, 0, 0, 0], node = (id, kind, parent, x, z, more = {}) => ({ id, kind, parent, pos: [x * 1e6, 0, z * 1e6], rot: Q, ...more });
  const walls = [[0, -1900, 3000, 100], [0, 1900, 3000, 100], [-2900, 0, 100, 2000], [2900, 0, 100, 2000]].map(([x, z, hx, hz]) => [x, z, hx, hz, 0, 0, 2500]);
  const room = { id: '4', kind: 'eden:room@1', parent: '3', outline: [[-2800, -1800], [2800, -1800], [2800, 1800], [-2800, 1800]] }, chair = { kind: 'eden:chair', rot: Q, solids: [[0, 0, 250, 250, 0, 0, 800]] };
  for (const [turned, ring] of [[Q, true], [[Math.round(Math.cos(0.3) * 2 ** 30), 0, Math.round(Math.sin(0.3) * 2 ** 30), 0], true], [Q, false]]) {
    const space = copySpace([node('1', 'eden:ground@1', null, 0, 0), node('2', 'eden:house@1', '1', 20, 20, { rot: turned, solids: walls }), node('3', 'eden:floor@1', '2', 0, 0, { level: 0 }), ...(ring ? [room] : []), node('5', 'eden:chair@1', ring ? '4' : '3', -2.5, 0, { solids: chair.solids })]);
    const near = spotsRound(space, chair, { parent: ring ? '4' : '3', indoors: true, from: [-2500, 0, 100], entryOf: () => undefined }).near(500);
    assert.ok(near.length > 0);
    for (const { to: [x, , z] } of near) assert.ok(x - 250 >= -2800 && Math.abs(z) + 250 <= 1800, `${x},${z} reaches into the wall`);
  }
});

test('each kind is looked up once; the seats of a thing whose kind comes in the same edit are read from its own record', () => {
  const Q = [2 ** 30, 0, 0, 0], ground = { id: '1', kind: 'eden:ground@1', parent: null, pos: [0, 0, 0], rot: Q }, asked = [];
  const crates = Array.from({ length: 400 }, (_, k) => ({ id: `c${k}`, kind: `a:k${k % 4}@1`, parent: '1', pos: [(5 + (k % 20)) * 1e6, 0, (5 + Math.floor(k / 20)) * 1e6], rot: Q, solids: [[0, 0, 100, 100, 0, 0, 500]] }));
  const record = { points: { front: { role: 'stand', at_mm: [0, 0, 600] } }, slots: { seat: { admits: 'body', stand: 'front', at_mm: [0, 400, 0] } } };
  const wall = { id: 'w', kind: 'a:k0@1', parent: '1', pos: [0, 0, 1e6], rot: Q, solids: [[0, 0, 3000, 50, 0, 0, 2000]] }, thing = { kind: { defined: 1 }, rot: Q, solids: [[0, 0, 200, 200, 0, 0, 500]] };
  const round = (more) => spotsRound(copySpace([ground, ...crates, wall]), thing, { parent: '1', indoors: false, from: [0, 0, 0], entryOf: (k) => { asked.push(k); return undefined; }, ...more });
  assert.deepEqual([round({}).reachable([0, 0, 400]), round({ record }).reachable([0, 0, 400])], [true, false], 'nobody could get to its seat');
  assert.ok(asked.length <= 2 * 6, `${asked.length} looked up`);
});

test('a refusal that is no fault of the spot ends it: no other spot is asked about', async () => {
  const next = [{ to: [3000, 700, 5000], by_mm: 1000 }], { said, sent } = await asked([{ ...no(3.42, 4), aside: { ...aside, next } }, { ok: false, code: 'agent.slow-down', detail: 'too many' }, { ok: true }]);
  assert.equal(sent.length, 2);
  assert.match(said.detail, /the world refused that too: too many$/);
});

test('a notice given no spot goes to the free one the world names in the same place, however far, and says so', async () => {
  const notice = { op: 'place', name: 1, kind: 'eden:calendar_entry', in: `aa${'0'.repeat(30)}-3` }, link = { op: 'link', name: 2 };
  const run = async (answers, more = {}, req = { op: 'edit', ops: [notice, link] }) => {
    const sent = [], left = [...answers];
    return { said: await askNoSpot(async (r) => { sent.push(r); return left.shift(); }, req, more), sent };
  };
  const ground = await run([no(4, 0), { ok: true, names: { 1: '1-9' } }], { onGround: true });
  assert.deepEqual([ground.sent.length, ground.sent[1].ops], [2, [{ ...notice, at: freeIn(no(4, 0)).at }, link]]);
  assert.deepEqual([ground.said.names, ground.said.says], [{ 1: '1-9' }, `no spot was given, and 0,0 of ${notice.in} is taken: the notice stands at 4,0 there (--at x,y,z chooses another spot)`]);
  assert.match((await run([no(4, 0), { ok: true }], { onGround: true }, { op: 'check', ops: [notice] })).said.says, /the notice would stand at 4,0 there/);
  // the spot is the open ground's, and the notice was for a room; the free spot is refused too; another refusal; a spot that is free
  assert.deepEqual([(await run([no(4, 0)])).sent.length, (await run([no(4, 0), no(9, 9)], { onGround: true })).said], [1, no(4, 0)]);
  assert.equal((await run([no(4, 0, { code: 'edit.claimed' })], { onGround: true })).sent.length, 1);
  assert.deepEqual(await run([{ ok: true }], { onGround: true }).then(({ said, sent }) => [said, sent.length]), [{ ok: true }, 1]);
});

test('#11650: a chosen spot the world refuses, for a Soul gets into a bed there, is given up for the next; the refusal is told when none is left', async () => {
  const blocked = (n) => ({ ok: false, code: 'edit.free-place-blocked', detail: `stand ${n}` }), at = (x) => ({ op: 'place', name: 1, kind: 'eden:lamp', in: '1-4', at: [x, 0, 0] });
  const run = async (answers, spots, req = { op: 'edit', ops: [at(0), { op: 'set', node: 1 }] }) => {
    const sent = [], told = [];
    const got = await nextSpots(async (r) => { sent.push(r.ops[0].at[0]); assert.deepEqual(r.ops.slice(1), req.ops.slice(1)); return answers[sent.length - 1]; }, req, {
      first: at(0), stand: (d) => d.replace('stand ', '') || null,
      choose: (clear) => { told.push([...clear]); const x = spots[clear.length - 1]; if (x === undefined) throw Object.assign(new Error('no room'), { code: 'place.no-room' }); return { ops: [at(x)], chose: { at: [x] } }; },
    });
    return { ...got, sent, told };
  };
  assert.deepEqual(await run([blocked('a'), blocked('b'), { ok: true }], [5, 7]), { answer: { ok: true, passed: 2 }, chose: { at: [7] }, sent: [0, 5, 7], told: [['a'], ['a', 'b']] });
  assert.deepEqual((await run([blocked('a'), blocked('b')], [5])).answer, blocked('a'), 'no spot left: the first refusal');
  assert.deepEqual((await run([{ ok: true }], [])), { answer: { ok: true }, chose: undefined, sent: [0], told: [] });
  assert.deepEqual((await run([{ ok: false, code: 'edit.would-bury' }], [5])).sent, [0], 'another refusal is another matter');
  assert.deepEqual((await run([blocked('a')], [5], { op: 'edit', ops: [{ ...at(0), at: [1, 0, 0] }] })).sent, [1], 'not the spot that was chosen: as it was asked');
  assert.equal((await run(Array.from({ length: 9 }, () => blocked('a')), [1, 2, 3, 4, 5, 6, 7])).sent.length, NEXT_MOST + 1);
});
