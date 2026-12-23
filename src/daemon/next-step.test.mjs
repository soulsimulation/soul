// soulsimulation/soulsimulation#9480: a refusal's next step as a fact (the answer's field 10), read from its bytes and
// given as the refusal's `try`. A world that sends none is answered from the words, as before.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { answerNext, nextOf, stepTry } from './next-step.mjs';

// `{1: 4, 2: {1: actor, 2: 9, 3: 2, 4: "field_differs", 5: 4, <more>}}`: the frame of world-stand.txt's first line with
// no words, `more` (a field's key and value) added.
const frame = (more, n) => Uint8Array.from(Buffer.from(`a2010402a${n}01a20101028250111111111111111111111111111111110302090302046d6669656c645f646966666572730504${more}`, 'hex'));
const ID = (b, n) => `8250${b.repeat(16)}0${n}`, RACK = `${'5a'.repeat(16)}-7`, CUP = `${'6b'.repeat(16)}-8`;
const text = (t) => (0x60 + t.length).toString(16) + Buffer.from(t).toString('hex');
const step = (args) => frame(`0aa${args ? 3 : 2}01${text('stow')}02${ID('5a', 7)}${args ? `03${args}` : ''}`, 6);

test('#9480: the step is read from the bytes: an act, its arguments, or a wait; none for any other answer', () => {
  assert.equal(nextOf(frame('', 5)), null, 'an older world sends no field 10');
  assert.deepEqual(nextOf(step()), { act: 'stow', this: RACK });
  assert.deepEqual(nextOf(step(`83 82${text('bay')}${text('bay_2')} 82${text('count')}02 82${text('thing')}${ID('6b', 8)}`.replace(/ /g, ''))), { act: 'stow', this: RACK, args: { bay: 'bay_2', count: 2, thing: CUP } });
  assert.deepEqual(nextOf(frame('0aa10405', 6)), { wait_s: 5 });
  assert.equal(answerNext('1', step()), null, 'only a refusal has one');
  // one not wholly read is none: the words are read then
  assert.equal(nextOf(step(`8182${text('bay')}80`)), null);
  assert.equal(nextOf(frame('0aa10420', 6)), null, 'a wait below zero');
});

const r = (step, more = {}) => ({ verbs: ['eden:strike'], target: RACK, answers: [{ answer: 'refused', reason: 'field_differs', detail: 'words; next: take everything', step }], ...more });
test('#9480: the step is the try, then the act again; without one the words are left to say it', () => {
  const said = (t) => t && { act: t.act ?? t.command, then: t.then };
  assert.deepEqual(said(stepTry(r({ act: 'hush', this: RACK }))), { act: `hush:${RACK}`, then: `strike:${RACK}` });
  assert.deepEqual(said(stepTry(r({ act: 'pick_up', this: 'me-1', args: { thing: CUP } }), { me: 'me-1' })), { act: `pick_up ${CUP}`, then: `strike:${RACK}` });
  assert.deepEqual(said(stepTry(r({ act: 'strike', this: RACK, args: { with: 'left' } }, { args: { with: 'right' } }))), { act: `strike:${RACK} with=left`, then: undefined }, 'the same act with another choice takes its place');
  assert.equal(stepTry(r({ wait_s: 5 })), `plan 'wait 7s' 'act strike:${RACK}'`);
  assert.equal(stepTry(r(undefined)), undefined);
});
