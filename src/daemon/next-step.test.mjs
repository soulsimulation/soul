// soulsimulation/soulsimulation#9480: a refusal's next step as a fact (the answer's field 10), read from its bytes and
// given as the refusal's `try`. A world that sends none is answered from the words, as before.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { answerFree, answerNext, answerParted, nextOf, partsOf, stepTry } from './next-step.mjs';
import { againTry } from './refusal.mjs';

// `{1: 4, 2: {1: actor, 2: 9, 3: 2, 4: "field_differs", 5: 4, <more>}}`: the frame of world-stand.txt's first line with
// no words, `more` (a field's key and value) added.
const frame = (more, n) => Uint8Array.from(Buffer.from(`a2010402a${n}01a20101028250111111111111111111111111111111110302090302046d6669656c645f646966666572730504${more}`, 'hex'));
const ID = (b, n) => `8250${b.repeat(16)}0${n}`, RACK = `${'5a'.repeat(16)}-7`, CUP = `${'6b'.repeat(16)}-8`;
const text = (t) => (0x60 + t.length).toString(16) + Buffer.from(t).toString('hex');
const step = (args) => frame(`0aa${args ? 3 : 2}01${text('stow')}02${ID('5a', 7)}${args ? `03${args}` : ''}`, 6);

test('#11587: the free spot of a refused edit is a fact: which operation, in what, and where, in µm', () => {
  // 4,200,000; 0; -4,000,000
  const at = '09831a004016400' + '03a003d08ff', free = (more, n) => answerFree(2, frame(`0aa${n}${more}`, 6));
  assert.deepEqual(free(`070108${ID('5a', 7)}${at}`, 3), { op: 1, in: RACK, atUm: [4_200_000, 0, -4_000_000] });
  assert.deepEqual(free(`0700${at}`, 2), { op: 0, atUm: [4_200_000, 0, -4_000_000] }, 'on the open ground');
  assert.equal(nextOf(frame(`0aa20700${at}`, 6)), null, 'no act to do first');
  // a receipt, an older world, an act's step, and one not wholly read
  assert.equal(answerFree(1, frame(`0aa20700${at}`, 6)), null);
  for (const f of [frame('', 5), step(), frame('0aa10700', 6), frame(`0aa2070009820000`, 6), frame(`0aa30700080${at.slice(0, 1)}${at}`, 6), new Uint8Array([1])]) assert.equal(answerFree(2, f), null);
});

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

test('a refusal\'s next step has its own field: its words are read in their parts, or not at all', () => {
  const bytes = (t) => { const b = Buffer.from(t); return `58${b.length.toString(16).padStart(2, '0')}${b.toString('hex')}`; };
  const parts = (...of) => frame(`0da${of.length}${of.map(([n, t]) => `0${n}${t}`).join('')}`, 6);
  const whole = parts([1, bytes('it is rung')], [2, bytes('worn; next: stand by the old door')], [3, bytes('; its rung becomes no in 9 s')], [4, bytes('stop')]);
  assert.deepEqual(partsOf(whole), { what: 'it is rung', own: 'worn; next: stand by the old door', then: '; its rung becomes no in 9 s', step: 'stop' });
  assert.deepEqual(partsOf(parts([1, bytes('it is rung')])), { what: 'it is rung', own: '', then: '', step: '' });
  assert.equal(partsOf(frame('', 5)), null, 'an older world sends none');
  assert.equal(partsOf(parts([1, text('it is rung')])), null, 'not as the world writes them');
  assert.equal(partsOf(parts([4, bytes('stop')])), null, 'a step of nothing');
  assert.equal(answerParted('1', whole), null, 'only a refusal has them');
});

test('soulsimulation#10067: a thing to look for is read as its kinds and where the act takes it from; one not wholly read is none', () => {
  const find = (kinds, set, more = '') => nextOf(frame(`0aa${more ? 3 : 2}05${kinds}06${text(set)}${more}`, 6)), two = `82${text('eden:letter')}${text('eden:card')}`;
  assert.deepEqual(find(two, 'held'), { find: { kinds: ['eden:letter', 'eden:card'], set: 'held' } });
  assert.deepEqual([find(two, 'here').find.set, find(two, 'this').find.set], ['here', 'this']);
  assert.equal(find(two, 'beside'), null, 'a set this client does not know: the words are read');
  assert.equal(find('80', 'held'), null, 'no kind');
  assert.equal(find(`81${text('a cup; quit')}`, 'held'), null, 'no kind\'s name');
  assert.equal(find(text('eden:cup'), 'held'), null, 'no list');
  const many = (n) => (n < 24 ? (0x80 + n).toString(16) : `98${n.toString(16)}`) + text('eden:cup').repeat(n);
  assert.equal(find(many(16), 'here').find.kinds.length, 16);
  assert.equal(find(many(17), 'here'), null, 'more than the world ever tells');
  assert.equal(find(two, 'held', '0405'), null, 'and a wait');
  assert.equal(nextOf(frame(`0aa105${two}`, 6)), null, 'and not from where');
  assert.equal(stepTry(r({ find: { kinds: ['eden:cup'], set: 'held' } })), undefined, 'no act to send yet: the nearest is named from the copy');
});

test('#9480: a step too large, a wait over a day, or an argument that would be lost is no step', () => {
  const pair = (k, v) => `82${text(k)}${v}`, long = (n) => `78${n.toString(16)}${'61'.repeat(n)}`;
  assert.deepEqual(nextOf(frame('0aa1041a00015180', 6)), { wait_s: 86_400 });
  assert.equal(nextOf(frame('0aa1041a00015181', 6)), null, 'over a day');
  assert.equal(nextOf(frame(`0aa301${text('stow')}02${ID('5a', 7)}0405`, 6)), null, 'an act and a wait');
  assert.equal(nextOf(step(`81${pair('bay', long(100))}`)).args.bay.length, 100);
  assert.equal(nextOf(step(`81${pair('bay', long(101))}`)), null, 'a value too long');
  assert.equal(nextOf(frame(`0aa201${long(101)}02${ID('5a', 7)}`, 6)), null, 'an act too long');
  const many = (n) => (0x80 + n < 0x98 ? (0x80 + n).toString(16) : `98${n.toString(16)}`) + Array.from({ length: n }, (_, k) => pair(`a${k}`, '01')).join('');
  assert.equal(Object.keys(nextOf(step(many(16))).args).length, 16);
  assert.equal(nextOf(step(many(17))), null, 'too many arguments');
  assert.equal(nextOf(step(`82${pair('bay', '01')}${pair('__proto__', '02')}`)), null, 'a name every object has');
  assert.equal(nextOf(step(`82${pair('bay', '01')}${pair('bay', '02')}`)), null, 'one given twice');
  assert.equal(nextOf(frame(`0aa201${text('next:leave')}02${ID('5a', 7)}`, 6)), null, 'an act no command is written with');
  assert.equal(nextOf(step(`81${pair('next:x', '01')}`)), null, 'an argument no command is written with');
});

const r = (step, more = {}) => ({ verbs: ['eden:strike'], target: RACK, answers: [{ answer: 'refused', reason: 'field_differs', detail: 'words; next: take everything', step }], ...more });
test('#9480: the step is the try, then the act again; without one the words are left to say it', () => {
  const said = (t) => t && { act: t.act ?? t.command, then: t.then };
  assert.deepEqual(said(stepTry(r({ act: 'hush', this: RACK }))), { act: `hush:${RACK}`, then: `strike:${RACK}` });
  assert.deepEqual(said(stepTry(r({ act: 'pick_up', this: 'me-1', args: { thing: CUP } }), { me: 'me-1' })), { act: `pick_up ${CUP}`, then: `strike:${RACK}` });
  assert.deepEqual(said(stepTry(r({ act: 'strike', this: RACK, args: { with: 'left' } }, { args: { with: 'right' } }))), { act: `strike:${RACK} with=left`, then: undefined }, 'the same act with another choice takes its place');
  assert.equal(stepTry(r({ act: 'hush', this: RACK })).checked, 'unknown', 'the world says so: nothing was judged here');
  assert.equal(stepTry(r({ wait_s: 5 })), `plan 'wait 7s' 'act strike:${RACK}'`);
  assert.equal(stepTry(r(undefined)), undefined);
});

test('#9480: what was sent is given back as a command only when it can be whole; else words say to send it again', () => {
  const hush = { act: 'hush', this: RACK }, printed = (t) => [t.act, t.command, t.then].filter(Boolean).join(' | ');
  for (const [what, more] of [
    ['a value with a space', { args: { words: 'hello there', n: 2 } }],
    ['a value with a quote and a semicolon', { args: { words: "it's; quit" } }],
    ['two acts sent together', { verbs: ['eden:strike', 'eden:ring'], target: `${RACK} ${CUP}` }],
    ['two acts on one thing', { verbs: ['eden:strike', 'eden:ring'] }],
    ['a target that does not go bare', { target: "it's;x" }],
    ['a kept command with such a word', { command: `set-down ${CUP} next_to it's;x` }],
  ]) {
    const told = stepTry(r(hush, more));
    assert.equal(printed(told), `hush:${RACK}`, what);
    assert.match(told.why, /then send the same again$/, what);
    assert.deepEqual(stepTry(r({ wait_s: 5 }, more)), { name: 'wait', checked: 'unknown', why: "the world's way on: wait 7 s, then send the same again" }, what);
    // the same rule where the act is refused because something there changed (soulsimulation#8796)
    const again = againTry({ ...r(undefined, more), answers: [{ reason: 'edit.stale' }] });
    assert.equal(printed(again), '', what);
    assert.match(again.why, /send the same again$/, what);
  }
  const put = `set-down ${CUP} next_to ${RACK}`, kept = { verbs: ['hands:set-down'], target: CUP, command: put };
  assert.equal(stepTry(r(hush, kept)).then, put, 'a set-down as it was sent');
  assert.equal(stepTry(r({ wait_s: 5 }, kept)).act, undefined, 'a plan takes no set-down');
});
