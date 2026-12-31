// soulsimulation/soulsimulation#11786. A second walk and a second delivery of one walk have different meanings.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { carryIntents, goOn } from './carry.mjs';
import { actEnd } from '../cli/act-wait.mjs';
import { named } from '../daemon/client.mjs';
import { bind, keyed, keyAnswered } from '../daemon/intents.mjs';
import { repeats } from '../daemon/repeats.mjs';

const crew = 'b'.repeat(32) + '-0', move = { op: 'carry', do: 'to', crew, where: '6,0' };
const ctx = {
  ns: 'dev', ground: 'a'.repeat(32) + '-0', me: 'body', crewMiddle: () => [0, 0],
  kinds: { obstacle: { geometry: { bounds_mm: [300, 1000, 300] } } },
  loose: () => ['stone'], kindOf: () => 'obstacle',
  placeOf: (id) => ({ pos: id === 'stone' ? [700000, 0, 0] : [0, 0, 0] }),
};

function fixture(last = 'receipt') {
  const cache = repeats(), targets = [];
  // The daemon receives a named request. The world response is simulated, the cache and caller keys are real.
  async function answer(req) {
    const steps = carryIntents(req, ctx);
    assert.equal(steps.length, 1);
    assert.equal(steps[0].params[4], crew);
    targets.push(steps[0].params[1]);
    const { then, via, clear } = steps;
    return { ok: true, sequence: targets.length, ...(then ? { then, via, clear } : {}) };
  }
  bind({ answer, state: {}, save: () => {}, ageNow: () => ({}) });
  async function send(req) {
    const hit = cache.first(req.asked);
    if (hit) return JSON.parse(await hit);
    const out = await (req.key === undefined ? answer(req) : keyed(req));
    const wire = JSON.stringify(out);
    cache.tell(req.asked, wire);
    return JSON.parse(wire);
  }
  async function ended(req) {
    const wire = named(req);
    const [out, retry] = await Promise.all([send(wire), send(wire)]);
    assert.deepEqual(retry, out);
    assert.deepEqual(await send(wire), out);
    const { sequence } = out, verdict = sequence === 1 ? 'receipt' : last;
    const fact = { sequence, answer: verdict };
    if (verdict !== 'accepted') keyAnswered(fact);
    const receipt = { sequence, answers: [fact], in_place: verdict === 'receipt' };
    return actEnd(async () => ({ ok: true, receipt }), out, { ms: 0, line: false });
  }
  return { targets, ended };
}

for (const via of [undefined, '1,2']) {
  test('carry delivers both walks once with ' + (via ? 'an explicit waypoint' : 'an automatic sidestep'), async () => {
    const { targets, ended } = fixture();
    const first = await ended({ ...move, via, go: 123 });
    const kept = structuredClone(first);
    const result = await goOn(first, ended);
    assert.deepEqual(first, kept);
    assert.equal(result.sequence, 2);
    assert.equal(result.receipt.sequence, 2);
    assert.equal(result.phase, 'done');
    assert.equal(result.then, undefined);
    assert.deepEqual(result.cleared, { via: first.via, ...first.clear });
    assert.deepEqual(targets, [via ? [1000000, 0, 2000000] : [0, 0, 700000], [6000000, 0, 0]]);
  });
}

test('a final refusal wins, and a repeated key cannot turn it into a successful carry', async () => {
  const { targets, ended } = fixture('refused');
  const request = { ...move, key: 'once' };
  const result = await goOn(await ended(request), ended);
  assert.equal(result.phase, 'refused');
  assert.equal(result.sequence, 2);
  // The caller key records only the first walk. Repeating it cannot establish the outcome of the second.
  const again = await goOn(await ended(request), ended);
  assert.equal(again.repeat, true);
  assert.equal(again.sent, false);
  assert.equal(again.ok, false);
  assert.equal(again.phase, 'not-known');
  assert.equal(again.in_place, undefined);
  assert.equal(again.sidestep.receipt.sequence, 1);
  assert.equal(targets.length, 2);
});

test('a destination in progress stays in progress after a successful sidestep', async () => {
  const { targets, ended } = fixture('accepted');
  const result = await goOn(await ended(move), ended);
  assert.equal(result.sequence, 2);
  assert.equal(result.stillRunning, true);
  assert.equal(targets.length, 2);
});

test('a carry never sends ahead of the first outcome, and a direct walk is unchanged', async () => {
  const stop = () => assert.fail('unexpected walk');
  for (const outcome of [
    { ok: false, phase: 'refused' },
    { ok: true, phase: 'interrupted' }, { ok: false, phase: 'not-known' }, { ok: true },
    { ok: true, phase: 'done', sent: false }, { ok: true, phase: 'done', in_place: false },
  ]) await goOn({ ...outcome, then: move }, stop);
  // a side step longer than the wait: the answer says that the walk to the goal is not sent, and how it is
  const slow = await goOn({ ok: true, phase: 'running', stillRunning: true, via: [1, 2], then: move }, stop);
  assert.equal(slow.stillRunning, true);
  assert.equal(slow.say, `still on the way to the side point 1,2: the walk to 6,0 is not sent yet. Once the crew stands there: \`carry to ${crew} 6,0\``);
  const { targets, ended } = fixture();
  const straight = await ended({ ...move, clear: false });
  assert.deepEqual(await goOn(straight, stop), straight);
  assert.deepEqual(targets, [[6000000, 0, 0]]);
});
