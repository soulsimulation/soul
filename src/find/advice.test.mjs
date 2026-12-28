// A refusal names only acts that its thing offers. `drink:coffee` where a counter gives coffee said "try drink:<the counter>",
// which the counter then refused; a sign, a stove or whatever else the words found was advised the same way.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rowsOf } from '../brief/copy.mjs';
import { actsOf, bind } from '../daemon/intents.mjs';
import { exactlyNamed } from './exact.mjs';
import { find, verbsOf } from './find.mjs';

const id = (n) => `${'ab'.repeat(16)}-${n}`, ME = id(1);
const gives = (kind, field) => ({ who: 'anyone', starts: 'act', ...(field ? { needs: [{ need: 'state', field, at_least: 1 }] } : {}), effects: [{ change: 'create', kind, into: 'actor_hand' }] });
const kinds = {
  'eden:humanoid': { forms: { pick_up: { takes: { thing: { type: 'thing' } }, needs: [{ need: 'moves', by: 'carry' }] } } },
  'eden:cup_of_coffee': { motion: { how: 'one_hand' }, forms: { drink: {}, take: {} } }, 'eden:pie': { motion: { how: 'one_hand' }, forms: { eat: {} } },
  'eden:counter': { motion: { how: 'fixed' }, forms: { take: gives('eden:cup_of_coffee') } }, 'eden:oven': { motion: { how: 'fixed' }, forms: { bake: {}, take: gives('eden:pie') } },
  'eden:urn': { motion: { how: 'fixed' }, state: { cups: { n: 5, default: 0 } }, forms: { fill: {}, take: gives('eden:cup_of_coffee', 'cups') } },
  'eden:board': { motion: { how: 'fixed' }, forms: { paint: {} }, card: { text: 'card' }, text: { card: 'The coffee of the day is written here.' } },
};
/** A room with `things`: [n, name, kind]. */
function room(...things) {
  const copy = { roots: () => '{}' }, held = rowsOf(copy);
  held.set(id(2), { scale: 'soul', path: [], id: id(2), name: 'Gia', kind: 'eden:humanoid', soul: ME });
  for (const [n, name, kind, more] of things) held.set(id(n), { scale: 'thing', path: [], id: id(n), name, kind, ...more });
  const findOne = (words, verb) => ({ ...find(held, words, { verb, kinds, self: ME }), exact: exactlyNamed(held, words, { self: ME, can: (r) => !verb || (verbsOf(kinds[r.kind]).includes(verb)) }) });
  const readyChoices = (verb, words) => findOne(words, verb).found.map((r) => ({ id: r.id, name: r.name, act: `${verb}:${r.id}` }));
  bind({ copy, NS: 'eden', ME, heldKinds: () => kinds, findOne, findRows: (w, v) => findOne(w, v).found, readyChoices });
}
const refusal = (words) => { try { actsOf([words], { resolve: true }); } catch (e) { return e; } return assert.fail(`${words} was not refused`); };
/** Every act a refusal names, in its sentence, its \`try\` and its choices, is one its thing offers (a walk goes to anything). */
function onlyOffered(e, things) {
  const said = [...e.message.matchAll(/([a-z_]+):([0-9a-f]{32}-\d+)/g)].map((m) => [m[1], m[2]]), acts = [e.try, ...(e.choices ?? [])].filter(Boolean).map((c) => c.act.split(':'));
  for (const [verb, of] of [...said, ...acts]) { const t = things.find((x) => id(x[0]) === of); assert.ok(t && verbsOf(kinds[t[2]]).includes(verb), `${verb}:${of} in: ${e.message}`); }
}

test('a drink where a counter gives it: the act that gives it is advised, never the drink on the counter', () => {
  const things = [[10, 'counter', 'eden:counter'], [11, 'oven', 'eden:oven']];
  room(...things);
  for (const [words, name, what, act] of [['drink:coffee', 'counter', 'cup of coffee', `take:${id(10)}`], ['eat:pie', 'oven', 'pie', `take:${id(11)}`]]) {
    const e = refusal(words);
    assert.match(e.message, new RegExp(`${name}"? offers no ${words.split(':')[0]}; it gives "?${what}"?: try ${act}$`));
    assert.equal(e.try.act, act);
    onlyOffered(e, things);
  }
  assert.deepEqual(actsOf(['take:coffee'], { resolve: true }).map((c) => [c.form, c.this]), [['take', id(10)]], 'and that act is taken');
});

test('two counters: the act that gives it on each', () => {
  const things = [[10, 'counter', 'eden:counter'], [12, 'bar', 'eden:counter']];
  room(...things);
  const e = refusal('drink:coffee');
  assert.deepEqual([e.try, ...(e.choices ?? [])].filter(Boolean).map((c) => c.act).filter((a, i, l) => l.indexOf(a) === i).sort(), [`take:${id(10)}`, `take:${id(12)}`]);
  onlyOffered(e, things);
});

test('what only speaks of it, or has run out of it, is refused with what it does offer', () => {
  for (const things of [[[13, 'board', 'eden:board']], [[14, 'urn', 'eden:urn', { fields: { 5: 0 } }]]]) {
    room(...things);
    const e = refusal('drink:coffee');
    assert.match(e.message, new RegExp(`^nothing was sent: ${things[0][1]} offers no drink \\(it offers walk`));
    assert.equal(e.try, undefined);
    onlyOffered(e, things);
  }
});
