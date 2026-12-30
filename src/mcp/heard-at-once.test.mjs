// soulsimulation/soulsimulation#11824: a chat that sends an act is told in the act's own answer when the world refused it.
import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { heardAtOnce } from './sessions.mjs';

const sent = { ok: true, sequence: 7, sent: true, end: 'comes as an act-end line' };
/** A daemon that has `word` on act 7 from its third ask on. */
const daemon = (word) => { const asked = []; return { asked, ask: async (q) => { asked.push(q); return { ok: true, receipt: { sequence: 7, answers: word && asked.length > 2 ? [word] : [] } }; } }; };
const quick = { within: 300, every: 5 };

test('refused as numbered too low: not said to be sent, but not done, and to be sent again', async () => {
  const d = daemon({ answer: 'refused', reason: 'intent.stale-seq', detail: 'it was not done: another computer has played this Soul since' });
  assert.deepEqual(await heardAtOnce(d.ask, sent, quick), { ok: false, code: 'intent.stale-seq', sequence: 7, say: 'Your Soul did not do this. Send it again.' });
  assert.ok(d.asked.every((q) => q.op === 'receipt' && q.sequence === 7 && q.quiet), 'it only asks');
});

test('refused for another reason: the world\'s own words, and no "send it again"', async () => {
  const d = daemon({ answer: 'refused', reason: 'claim-taken', detail: 'Bo sits there' });
  assert.deepEqual(await heardAtOnce(d.ask, sent, quick), { ok: false, code: 'claim-taken', sequence: 7, say: 'Your Soul did not do this.', detail: 'Bo sits there' });
});

test('taken by the world, done, or no word in time: the answer as it was', async () => {
  for (const word of [{ answer: 'accepted', left_s: 20 }, { answer: 'receipt' }, null]) assert.equal(await heardAtOnce(daemon(word).ask, sent, quick), sent);
  assert.equal(await heardAtOnce(async () => { throw new Error('gone'); }, sent, quick), sent, 'a daemon that does not answer');
});

test('an act that was never sent is asked about by nobody', async () => {
  for (const a of [{ ok: false, code: 'no-such-thing' }, { ok: true, arriving: true }]) { const d = daemon(null); assert.equal(await heardAtOnce(d.ask, a, quick), a); assert.equal(d.asked.length, 0); }
});

test('a hand-over, which lists the intents it sent: refused by the world is not said to be done', async () => {
  const word = { answer: 'refused', reason: 'out-of-reach', detail: 'Wren is 21 m away' }, not = { ok: false, code: 'out-of-reach', sequence: 7, say: 'Your Soul did not do this.', detail: 'Wren is 21 m away' };
  const given = { ok: true, sequence: 7, sent: [{ verb: 'activity:offer', sequence: 7, sent: true }], basis: 3 };
  assert.deepEqual(await heardAtOnce(daemon(word).ask, given, quick), not);
  const { sequence, ...said } = given;
  assert.deepEqual(await heardAtOnce(daemon(word).ask, said, quick), not, 'no sequence of its own: the first it sent');
  assert.equal(await heardAtOnce(daemon({ answer: 'receipt' }).ask, given, quick), given);
  const kinds = { ok: true, activities: [] };
  assert.equal(await heardAtOnce(daemon(word).ask, kinds, quick), kinds, 'nothing sent');
});
