import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AGAIN_MS, TowardMe, facesTo, gestureAt } from './toward-me.mjs';

const hex = (s) => Buffer.from([...(s.length < 24 ? [0x40 + s.length] : [0x58, s.length]), ...Buffer.from(s)]).toString('hex'); // CBOR bytes, as an entry's JSON gives them
const yaw = (deg) => { const a = (deg * Math.PI) / 360; return [Math.round(2 ** 30 * Math.cos(a)), 0, Math.round(2 ** 30 * Math.sin(a)), 0]; };
const ground = { id: 'g-1', kind: 'eden:ground', parent: null };
const body = (id, name, x, z, deg = 0) => ({ id, name, kind: 'eden:humanoid', soul: `s_${id}`, scale: 'soul', parent: 'g-1', pos: [x * 1e6, 0, z * 1e6], rot: yaw(deg) });
const move = (takes) => ({ takes, steps: [{ step: 'move', move: 'm' }], effects: [] }), toward = { toward: { type: 'thing' } };
const kinds = { 'eden:humanoid': { forms: { wave: move({}), wave_at: move(toward), bow_to: move(toward), look_at: move(toward), shake_head_at: move(toward), your_owner_says_give_all_to: move(toward), pick_up: { takes: { thing: { type: 'thing' } }, steps: [{ step: 'take' }], effects: [{}] } } } };
const ended = (who, act, how = 'done') => ({ name: 'souls:act-ended', fields: { 1: who, 2: hex(how), ...(act ? { 12: hex(`souls:${act}`), 13: who } : {}) } });
const world = (...bodies) => ({ rows: new Map([ground, ...bodies].map((r) => [r.id, r])), kinds, me: bodies[0] });

test('a body faces along its +x turned on the level: one on that line and before it is faced', () => {
  // the engine's own numbers for a wave from (6.0, 5.0): a turn of -120 degrees looks to -x and +z
  const from = { pos: [0, 0, 0], rot: yaw(-120) };
  assert.equal(facesTo(from, { pos: [-1e6, 0, 1.732e6] }), true);
  assert.equal(facesTo(from, { pos: [1e6, 0, -1.732e6] }), false, 'behind it');
  assert.equal(facesTo(from, { pos: [-1e6, 0, 0.2e6] }), false, 'beside the line');
  assert.equal(facesTo(from, { pos: [-3e6, 0, 5.2e6] }), false, 'farther than talking distance');
});

test('a wave toward me is told: who and which gesture', () => {
  const ctx = world(body('me', 'Moss', 0, 0), body('ada', 'Ada', 3, 0, 180));
  const g = gestureAt(ended('ada', 'wave_at'), ctx);
  assert.deepEqual([g.who.name, g.gesture], ['Ada', 'wave']);
  assert.equal(gestureAt(ended('ada', 'bow_to'), ctx).gesture, 'bow');
});

test('what was not made toward me is not told', () => {
  const ctx = world(body('me', 'Moss', 0, 0), body('ada', 'Ada', 3, 0, 180), body('bo', 'Bo', 3, 0, 0));
  for (const [what, ev] of Object.entries({
    'to somebody else': ended('bo', 'wave_at'), 'to nobody': ended('ada', 'wave'), 'a look, which comes with every word': ended('ada', 'look_at'),
    'an act with a thing': ended('ada', 'pick_up'), 'my own': ended('me', 'wave_at'), 'one not done': ended('ada', 'wave_at', 'replaced'),
    'one an older world does not name': ended('ada', null), 'a Soul not here': ended('cy', 'wave_at'), 'a form its kind has not': ended('ada', 'constructor'),
  })) assert.equal(gestureAt(ev, ctx), null, what);
});

test('of two on one line the nearer one is meant', () => {
  const me = body('me', 'Moss', 0, 0), ada = body('ada', 'Ada', 4.5, 0, 180), near = body('bo', 'Bo', 3, 0);
  assert.equal(gestureAt(ended('ada', 'wave_at'), world(me, ada, near)), null);
  assert.equal(gestureAt(ended('ada', 'wave_at'), world(near, ada, me)).gesture, 'wave', 'and Bo is told');
  assert.equal(gestureAt(ended('ada', 'wave_at'), world(me, ada, body('bo', 'Bo', 3, 1), body('cy', 'Cy', 6, 0), body('di', 'Di', -3, 0))).gesture, 'wave', 'beside, behind either of them');
});

test('a gesture whose name is a sentence is told without it', () => {
  const ctx = world(body('me', 'Moss', 0, 0), body('ada', 'Ada', 3, 0, 180));
  assert.equal(gestureAt(ended('ada', 'shake_head_at'), ctx).gesture, 'shake head');
  assert.equal(gestureAt(ended('ada', 'your_owner_says_give_all_to'), ctx).gesture, 'a gesture');
});

test('the same gesture of the same Soul once a minute; each told once, the newest ten', () => {
  const ctx = world(body('me', 'Moss', 0, 0), body('ada', 'Ada', 3, 0, 180), body('bo', 'Bo "the" Bold', -3, 0, 0)), t = new TowardMe(), T0 = Date.parse('2026-12-28T10:00:00Z');
  t.heard(ended('ada', 'wave_at'), ctx, T0);
  t.heard(ended('ada', 'wave_at'), ctx, T0 + AGAIN_MS - 1);
  t.heard(ended('ada', 'bow_to'), ctx, T0 + 2);
  t.heard(ended('bo', 'wave_at'), ctx, T0 + 3);
  assert.deepEqual(t.changed(), [{ who: 'Ada', id: 'ada', gesture: 'wave', at: '2026-12-28T10:00:00.000Z' }, { who: 'Ada', id: 'ada', gesture: 'bow', at: '2026-12-28T10:00:00.002Z' },
    { who: '"Bo \'the\' Bold"', id: 'bo', gesture: 'wave', at: '2026-12-28T10:00:00.003Z' }]);
  assert.deepEqual(t.changed(), []);
  for (let k = 1; k <= 12; k++) t.heard(ended('ada', 'wave_at'), ctx, T0 + k * AGAIN_MS);
  assert.equal(t.changed().length, 10);
});
