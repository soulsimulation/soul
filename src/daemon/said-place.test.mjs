// soulsimulation/soulsimulation#9535: a place said by a side of a thing, through the daemon's own acts and its copy.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { encode } from 'cborg';
import { requestOf } from '../cli/request.mjs';
import { publicWordsOf } from '../brief/copy.mjs';
import { actsOf, bind } from './intents.mjs';
import { bind as bindCarry, carry } from './ops-carry.mjs';

const scope = 'ab'.repeat(16), id = (n) => `${scope}-${n}`, ref = (n) => [Buffer.from(scope, 'hex'), n];
const half = (yaw) => [Math.round(Math.cos(yaw / 2) * 2 ** 30), 0, Math.round(Math.sin(yaw / 2) * 2 ** 30), 0];

/** Open ground with this Soul's body (1) at `me` ([x, z, yaw]) and `things`: `[n, kind, name, x, z, yaw, links, what it holds]`. */
function ground(me, things) {
  const held = new Map(), put = (m) => { const raw = encode(new Map(m)), h = `1220${createHash('sha256').update(raw).digest('hex')}`; held.set(h, raw); return Buffer.from(h, 'hex'); };
  const node = (n, kind, name, x, z, yaw = 0, links = [], holds = []) => put([[1, ref(n)], [2, kind], [3, ref(9)], [6, new Map([[4, new Map([[21, ref(n + 50)]])]])], [7, new Map([[2, [x * 1e6, 0, z * 1e6]], [3, half(yaw)]])], [9, links], [10, holds]]);
  const made = ([n, kind, name, x, z, yaw, links, holds = []]) => node(n, kind, name, x, z, yaw, links, holds.map(made));
  const body = node(1, 'eden:humanoid', 'Mira', me[0], me[1], me[2] ?? 0, [[1, new Map([[1, 'souls:body-of'], [2, [ref(1), ref(101)]]])]]);
  const root = put([[1, ref(9)], [2, 'eden:ground'], [9, []], [10, [body, ...things.map(made)]]]);
  const kinds = { 'eden:cup': { forms: {}, geometry: { bounds_mm: [90, 90, 90] } }, 'eden:bench': { forms: {}, geometry: { bounds_mm: [1800, 850, 600] } } };
  const names = new Map(things.map((t) => [t[2].toLowerCase(), id(t[0])]));
  const findOne = (words) => { const w = words.toLowerCase().replace(/^the /, ''), at = names.get(w); return { found: at ? [{ id: at, name: w, metres: 1 }] : [] }; };
  const copy = { roots: () => JSON.stringify({ 0: root.toString('hex') }), record: (h) => held.get(h) };
  for (const t of things) publicWordsOf(copy).set(id(t[0] + 50), t[2]); // a creator's titles, kept beside the records
  const d = { NS: 'eden', ME: id(101), heldKinds: () => kinds, groundIn: () => id(9), findOne, findRows: (w) => findOne(w).found, readyChoices: () => [], copy };
  bind(d);
  bindCarry({ ...d, ageAfter: async () => 0, closing: (a) => a, logged: [], mineIn: () => [], save: () => {}, seat: {}, seeGoals: () => {}, soulsAround: () => [], state: {}, daemon: {} });
  return (words) => { const [c] = actsOf([`walk:${words}`], { resolve: true }); return [c.verb, c.this === id(9), c.point.map((v) => Math.round(v / 1e4) / 100 + 0), c.resolved.place]; };
}
const CUP = [2, 'eden:cup', 'Blue cup', 10, 10], BENCH = [3, 'eden:bench', 'Bench', 0, 0, Math.PI / 2];

test('`walk 2 m left of the blue cup` goes to its left as this Soul sees it, and the answer says that place in compass words', () => {
  assert.deepEqual(ground([10, 14], [CUP])('2 m left of the blue cup'), ['eden:walk', true, [8, 10], `2 m W of Blue cup (${id(2)})`]);
  const other = ground([10, 6], [CUP]);
  assert.deepEqual(other('2 m left of the blue cup'), ['eden:walk', true, [12, 10], `2 m E of Blue cup (${id(2)})`], 'the one across from it means the other side');
  assert.deepEqual(other(`2 m W of Blue cup (${id(2)})`)[2], [8, 10], 'the place as the first one was told it, word for word');
  assert.deepEqual(ground([4, 4, 0], [CUP])('2 m N'), ['eden:walk', true, [4, 2], '2 m N of where you stood']);
  assert.throws(() => actsOf(['walk:2 m ahead'], { resolve: true }), (e) => e.code === 'place-no-side' && /can't be told of yourself: say N, E, S or W$/.test(e.message));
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

test('`carry to <crew> 2 m left of the blue cup` plans the same point, and says the place', async () => {
  ground([10, 14], [CUP, [7, 'eden:carry_activity', 'Crew', 10, 14, 0, [], [[8, 'eden:bench', 'Garden bench', 0, 0]]]]);
  const a = await carry({ op: 'carry', kind: 'carry', do: 'to', crew: id(7), where: '2 m left of the blue cup', plan: true });
  assert.deepEqual([a.ok, a.place, a.where], [true, `2 m W of Blue cup (${id(2)})`, '8.000,10.000'], JSON.stringify(a));
  assert.equal((await carry({ op: 'carry', kind: 'carry', do: 'to', crew: id(7), where: '2 m left of the red cup', plan: true })).ok, false);
});

test('on the command line the words after `walk` and `carry to <crew>` are one place, up to a flag, a parameter or a next act', () => {
  const acts = (...words) => { const r = requestOf(['walk', ...words], {}); return r.refused ?? r.req.acts; };
  assert.deepEqual([acts('2', 'm', 'left', 'of', 'the', 'bench', '--wait'), acts('2 m left of the bench'), acts('notice', 'board', 'gait=run')], [['walk:2 m left of the bench'], ['walk:2 m left of the bench'], ['walk:notice board', 'gait=run']]);
  assert.deepEqual([acts('3,-4', `sit:${id(3)}`), acts('N', 'of', 'the', 'well', `sit:${id(3)}`), acts(), acts('--wait'), acts('north'), acts('2', 'm', 'north')], [['walk:3,-4', `sit:${id(3)}`], ['walk:N of the well', `sit:${id(3)}`], 'walk-usage', 'walk-usage', 'walk-usage', ['walk:2 m north']]);
  const to = (...words) => { const { crew, where, slot } = requestOf(['carry', 'to', id(7), ...words], {}).req; return [crew === id(7), where, slot]; };
  assert.deepEqual([to('2', 'm', 'E', 'of', 'bench'), to('behind', 'bench'), to('E of bench'), to('3,4'), to(id(3), 'left')], [[true, '2 m E of bench', undefined], [true, 'behind bench', undefined], [true, 'E of bench', undefined], [true, '3,4', undefined], [true, id(3), 'left']]);
});
