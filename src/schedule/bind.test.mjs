// A rule's acts, their names looked up when it is added (`bind.mjs`). No world, no daemon: the lookup is a stand-in.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { bindScheduled, wrongPlace } from './bind.mjs';

const id = (n) => `${'ab'.repeat(16)}-${n}`;
const never = () => assert.fail('nothing is looked up');

test('a rule that names no thing is kept as it is, with nothing asked of the client', async () => {
  for (const does of [undefined, 'wake look for the trout', 'plan ["act walk:pier"]', `act walk:${id(9)}`, 'act walk:-3.8,2 gait=jog', 'act life:join', 'act wave', 'act drive:the inn']) {
    assert.deepEqual(await bindScheduled(does, never), { does }, String(does));
  }
});

test('a name is looked up once, kept as its thing\'s id with the act\'s arguments, and told', async () => {
  const resolved = [{ words: 'tea house', id: id(9), name: 'Tea House' }];
  const out = await bindScheduled('act walk:tea house gait=run', async (acts) => {
    assert.deepEqual(acts, ['walk:tea', 'house', 'gait=run'], 'the words of a name that lost its quotes: the client puts them together');
    return { ok: true, resolved, acts: [`walk:${id(9)}`, 'gait=run'] };
  });
  assert.deepEqual(out, { does: `act walk:${id(9)} gait=run`, summary: { resolved } });
});

test('a name nothing, or several things, go by is refused now, and nothing is kept', async () => {
  for (const code of ['act-needs-an-id', 'act-word-ambiguous', 'copy-stale']) {
    assert.deepEqual(await bindScheduled('act walk:trout', async () => ({ ok: false, code })), { error: { ok: false, code, saved: false } });
  }
});

test('any free seat of a kind stays any: it is chosen when the rule is due', async () => {
  assert.deepEqual(await bindScheduled('act sit:stool', async (acts) => ({ ok: true, resolved: [], acts })), { does: 'act sit:stool' });
});

test('a command in an act\'s place is refused before anything is looked up', async () => {
  await assert.rejects(bindScheduled('act join:trout', never), { code: 'act-is-a-command' });
});

test('a place the thing has not is refused when the rule is made, with those it has; what cannot be told is left', () => {
  const punt = { slots: { bow: {}, stern: {} }, forms: { board: { takes: { place: { type: 'slot', select: { of: 'free_slots', in: 'this' } } } }, watch: { takes: { from: { type: 'slot', select: { in: 'hall' } } } }, wave: {} } };
  const says = (form, args, entry = punt, words = [`${form}:${id(9)}`]) => wrongPlace([{ verb: 'eden:walk' }, { this: id(9), form, args }], words, () => entry, () => 'Punt 3');
  assert.deepEqual(says('board', { place: 'middle' }), { code: 'act-slot-unknown', detail: 'Punt 3 has no place "middle" for board: it has bow, stern', choices: ['bow', 'stern'] });
  for (const args of [undefined, { place: 'bow' }, { place: '2' }, { place: { node: id(4), slot: 'x' } }, { other: 'middle' }]) assert.equal(says('board', args), null, JSON.stringify(args));
  const sofa = { slots: { seat_1: {}, seat_2: {}, arm_l: {} }, forms: { sit: { takes: { seat: { type: 'slot', of: ['seat_1', 'seat_2'], select: { in: 'this' } } } } } };
  assert.deepEqual(says('sit', { seat: 'middle' }, sofa).choices, ['seat_1', 'seat_2'], 'the places this act takes');
  assert.equal(says('sit', { seat: 'arm_l' }, sofa), null, 'a place it has is left to the world');
  const move = (args) => wrongPlace([{ this: id(9), verb: 'eden:sit', ...(args ? { args } : {}) }], [`sit:${id(9)}`], () => sofa, () => 'Sofa');
  assert.deepEqual([move({ seat: 'middle' })?.choices, move({ seat: 'seat_2' }), move()], [['seat_1', 'seat_2'], null, null], 'as the client reads a sit: a move with no form');
  assert.equal(says('board', { place: 'middle' }, punt, ['board:punt', 'place=middle']), null, 'a kind: which one is chosen when the rule is due');
  assert.deepEqual([says('watch', { from: 'row_9' }), says('wave', { place: 'x' }), says('board', { place: 'middle' }, undefined), says('board', { place: 'middle' }, null)], [null, null, says('board', { place: 'middle' }), null]);
});

test('a rule of ids with a place asks the client once: a wrong place keeps nothing, a client that cannot say keeps the rule', async () => {
  const does = `act board:${id(9)} place=middle`, wrong = { ok: false, code: 'act-slot-unknown', detail: 'x', choices: ['bow'] };
  assert.deepEqual(await bindScheduled(does, async (acts) => { assert.deepEqual(acts, [`board:${id(9)}`, 'place=middle']); return wrong; }), { error: { ...wrong, saved: false } });
  assert.deepEqual(await bindScheduled(does, async () => ({ ok: false, code: 'copy-stale' })), { does });
  assert.deepEqual(await bindScheduled(does, async () => ({ ok: false, code: 'act-slot-unknown', detail: 'are not in your copy' })), { does }, 'a place of another thing whose kind the client does not hold');
  assert.deepEqual(await bindScheduled(does, async () => { throw new Error('daemon-not-answering'); }), { does });
  assert.deepEqual(await bindScheduled(does, async (acts) => ({ ok: true, resolved: [], acts })), { does });
});
