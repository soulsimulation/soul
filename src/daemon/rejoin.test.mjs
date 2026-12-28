// soulsimulation/soulsimulation#11615: the way out of a worn body, decided step by step. rejoin.world.test.mjs walks it in a
// real local world.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { outSaid, REJOIN_AGAIN_MS, rejoinBusy, rejoinNext } from './rejoin.mjs';

const params = '{"preset":"casual"}', robot = { id: 'b-1', worn: 'body', look: null }, born = (look, worn = look ? 'look' : 'none') => ({ id: 'b-2', worn, look });
const next = (r, body, how = {}, now = 0) => rejoinNext({ params, old: 'b-1', at: 0, ...r }, { body, now, stands: (n) => how[n] ?? 'lost', why: (n) => `why-${n}` });

test('it leaves, joins, and is in its look: each step once, and again only when it was lost', () => {
  assert.equal(next({}, robot).do, 'leave');
  for (const s of ['held', 'going', 'landed']) assert.equal(next({ leave: 5 }, robot, { 5: s }).do, 'wait', s);
  assert.equal(next({ leave: 5 }, robot, { 5: 'lost' }).do, 'leave', 'its connection was cut');
  assert.equal(next({ leave: 5 }, null).do, 'join', 'its body is gone, whatever is known of the leave');
  for (const s of ['held', 'going']) assert.equal(next({ out: true, join: 6 }, null, { 6: s }, 1e9).do, 'wait', s);
  assert.equal(next({ out: true, join: 6 }, null, { 6: 'lost' }).do, 'join');
  assert.deepEqual(next({ out: true, join: 6 }, born(params)), { do: 'end', ok: true });
});

test('a world that refuses the join is asked again after a while, never given up in silence', () => {
  assert.deepEqual(next({ out: true, join: 6 }, null, { 6: 'refused' }, REJOIN_AGAIN_MS - 1), { do: 'wait', reason: 'why-6' });
  assert.equal(next({ out: true, join: 6 }, null, { 6: 'refused' }, REJOIN_AGAIN_MS).do, 'join');
  assert.match(outSaid({ as: 'casual', reason: 'no-room' }), /out of the world.*refused your return \(no-room\).*tries again by itself.*`look set casual --rejoin`/);
  assert.doesNotMatch(outSaid({ as: 'casual', reason: null }), /refused/);
});

test('paired with another look, the wanted one goes over it; each other end is said', () => {
  assert.equal(next({ out: true, join: 6 }, born('{"hair":"bob"}')).do, 'look');
  assert.equal(next({ out: true, join: 6, look: 7 }, born('{"hair":"bob"}'), { 7: 'going' }).do, 'wait');
  assert.equal(next({ out: true, join: 6, look: 7 }, born('{"hair":"bob"}'), { 7: 'refused' }).code, 'rejoin-look-refused');
  assert.deepEqual([next({ leave: 5 }, robot, { 5: 'refused' })].map((x) => [x.do, x.code, x.reason]), [['end', 'rejoin-not-left', 'why-5']]);
  assert.equal(next({ out: true, join: 6 }, { ...robot, id: 'b-2' }).code, 'rejoin-body-given');
});

test('a refused leave that may have been done ends nothing: it goes on until its body is gone, or is asked again', () => {
  const no = (reason, now) => rejoinNext({ params, old: 'b-1', at: 0, leave: 5 }, { body: robot, now, stands: () => 'refused', why: () => reason });
  assert.equal(no('soul-not-embodied', 1e9).do, 'wait', 'it is out: the copy hears of it');
  for (const reason of ['act.timed-out', 'world.restarting']) assert.deepEqual([no(reason, 100).do, no(reason, 1e6).do], ['wait', 'leave'], reason);
  assert.equal(no('soul-retired', 100).do, 'end');
});

test('a look the world cannot read keeps no Soul outside: it comes in without one, and is told', () => {
  const at = (r, body) => rejoinNext({ params: '{"a":1e999}', old: 'b-1', at: 0, out: true, ...r }, { body, now: 1, stands: () => 'refused', why: () => 'look.malformed' });
  assert.deepEqual(at({ join: 6 }, null), { do: 'join', plain: true });
  assert.equal(at({ join: 7, look: 8 }, born('{}')).code, 'rejoin-look-refused');
});

test('seated, riding or with others it does not leave, and is told the command that ends it', () => {
  assert.equal(rejoinBusy({}), null);
  assert.equal(rejoinBusy({ activity: 'a-1' }).try, 'leave a-1');
  assert.equal(rejoinBusy({ on: 'bench-1' }).try, 'act rise --wait');
  assert.equal(rejoinBusy({ lying: true }).try, 'act rise --wait');
});
