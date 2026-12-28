// soulsimulation/soulsimulation#11707: what an act is done to is the thing its words name, or nothing. In a Mars camp's kitchen `take:prep-spoon` put a second
// bowl in the Soul's hands: the spoon's kind offered no take, and the bowl's description has "spoonfuls" in it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rowsOf } from '../brief/copy.mjs';
import { actsOf, bind } from '../daemon/intents.mjs';
import { exactlyNamed } from './exact.mjs';
import { find, verbsOf } from './find.mjs';

const id = (n) => `${'ab'.repeat(16)}-${n}`, ME = id(1), body = id(2), table = id(3), spoon = id(70), greens = id(69), beans = id(68);
/** The kitchen: `spoonKind`, what the prep spoon is; `more`, other things on the table; `bowls`, whether the two bowls are there. */
function kitchen({ spoonKind = 'eden:mars_spoon', bowls = true, more = [] } = {}) {
  const kinds = {
    'eden:humanoid': { forms: { pick_up: { takes: { thing: { type: 'thing' } }, needs: [{ need: 'moves', by: 'carry' }] }, look_at: { takes: { thing: { type: 'thing' } } } } },
    'eden:table': { forms: {} }, 'eden:spoon': { motion: { how: 'one_hand' }, forms: {} }, 'eden:post': { motion: { how: 'fixed' }, forms: { paint: {} } }, 'eden:radio': { motion: { how: 'fixed' }, forms: { louder: {}, softer: {}, switch_off: {}, switch_on: {}, tune: {} } },
    'eden:tap': { motion: { how: 'fixed' }, forms: { turn_on: {} } },
    'eden:bowl': { motion: { how: 'one_hand' }, forms: { take: {}, eat: {} }, card: { text: 'card' }, text: { card: 'A bowl with four spoonfuls of a warm stew.' } },
  };
  const on = (n, name, kind, up = table) => ({ id: n, name, kind, parent: up, path: [up === table ? 'prep-table' : 'basin'] });
  const copy = { roots: () => '{}' }, held = rowsOf(copy);
  for (const r of [{ id: body, name: 'Gia', kind: 'eden:humanoid', soul: ME, scale: 'soul' }, { id: table, name: 'prep-table', kind: 'eden:table' },
    ...(bowls ? [{ ...on(beans, 'beans-bowl', 'eden:bowl'), parent: body, path: ['Gia'] }, on(greens, 'greens-bowl', 'eden:bowl')] : []), on(spoon, 'prep-spoon', spoonKind), ...more.map((m) => on(...m))]) held.set(r.id, { scale: 'thing', path: [], ...r });
  const offers = (r, verb) => !verb || verbsOf(kinds[r.kind]).includes(verb);
  const findOne = (words, verb) => ({ ...find(held, words, { verb, kinds, self: ME }), exact: exactlyNamed(held, words, { self: ME, can: (r) => offers(r, verb) }) });
  // the choices `resolve` makes ready for a refusal: the things found that offer the act
  const readyChoices = (verb, words) => findOne(words, verb).found.map((r) => ({ id: r.id, name: r.name, act: `${verb}:${r.id}` }));
  bind({ copy, NS: 'mars', ME, heldKinds: () => kinds, findOne, findRows: (w, v) => findOne(w, v).found, readyChoices });
}
const act = (words) => actsOf([words], { resolve: true })[0];
const doneTo = (c) => c.args?.thing ?? c.this;
function refused(words, name, of) {
  assert.throws(() => act(words), (e) => {
    const said = JSON.stringify([e.message, e.try ?? null, e.choices ?? []]);
    assert.ok(e.message.includes(name), `${words}: ${e.message}`);
    assert.equal(e.try, undefined, words);
    assert.ok(said.includes(`walk:${of}`) && !said.includes(greens) && !said.includes(beans), `${words}: ${said}`);
    return true;
  }, words);
}

test('the spoon that cannot be taken is refused by its name, with what it offers; the bowl beside it is neither taken nor named', () => {
  kitchen();
  for (const words of ['take:prep-spoon', 'take:Prep-Spoon', 'take:"prep-spoon"', 'take:prep spoon', 'take:spoon', 'take the prep-spoon', 'eat:prep-spoon']) refused(words, 'prep-spoon', spoon);
});

test('the same with no bowl there whose description has the word', () => {
  kitchen({ bowls: false });
  refused('take:prep-spoon', 'prep-spoon', spoon);
  kitchen({ bowls: false, more: [[id(71), 'red post', 'eden:post']] });
  refused('take:red post', 'red post', id(71));
});

test('a refusal names every act the thing does have, and gives the first with its id', () => {
  kitchen({ more: [[id(71), 'stew spoonful post', 'eden:post'], [id(73), 'stew radio', 'eden:radio']] });
  assert.throws(() => act('eat:stew spoonful post'), (e) => e.message.includes('(it offers walk, paint)') && e.choices[0].act === `paint:${id(71)}`);
  assert.throws(() => act('eat:stew radio'), (e) => {
    assert.match(e.message, /"stew radio" offers no eat \(it offers walk, louder, softer, switch_off, switch_on, tune\)/);
    assert.equal(e.choices.length, 4);
    return true;
  });
});

test('another thing that has the words in its own name, or stands in the one named, is said to be another, and is not acted on', () => {
  for (const [named, more] of [['sink', [id(72), 'sink tap', 'eden:tap']], ['basin', [id(72), 'brass tap', 'eden:tap', id(71)]]]) {
    kitchen({ more: [[id(71), named, 'eden:post'], more] });
    assert.throws(() => act(`turn_on:${named}`), (e) => e.message.includes(`${named} offers no turn_on`) && e.message.endsWith(`; turn_on:${id(72)} is another thing, "${more[1]}"`) && e.choices.at(-1).act === `turn_on:${id(72)}`);
  }
});

test('a spoon hands can carry is taken, though its kind offers no take itself and the bowl does', () => {
  kitchen({ spoonKind: 'eden:spoon' });
  for (const words of ['take:prep-spoon', 'take:spoon', 'grab:prep-spoon', 'pick_up:prep-spoon', 'take the prep-spoon']) {
    const c = act(words);
    assert.deepEqual([c.form, doneTo(c)], ['pick_up', spoon], words);
  }
});

test('a word of a description finds its thing where no thing is named so, and a thing is taken by its own name', () => {
  kitchen({ more: [[id(72), 'ladle', 'eden:post']] });
  for (const words of ['eat:stew', 'take:greens', 'take:greens-bowl', 'take:the greens bowl']) if (words !== 'eat:stew') assert.equal(doneTo(act(words)), greens, words);
  assert.throws(() => act('eat:stew'), (e) => e.choices.length === 2, 'two bowls of stew: which one is asked');
});

test('two spoons of one name: which one is asked, and only they are named', () => {
  kitchen({ spoonKind: 'eden:spoon', more: [[id(71), 'prep-spoon', 'eden:spoon']] });
  assert.throws(() => act('take:prep-spoon'), (e) => {
    assert.deepEqual(e.choices.map((c) => c.act).sort(), [`take:${spoon}`, `take:${id(71)}`]);
    return true;
  });
  // one of the two alone can be carried: that one
  kitchen({ spoonKind: 'eden:spoon', more: [[id(71), 'prep-spoon', 'eden:post']] });
  assert.equal(doneTo(act('take:prep-spoon')), spoon);
});
