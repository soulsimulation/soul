// A wish that no act here serves, and apples that lie in a crate: sentences of a Soul's first hour in Eden (`wrong-form.mjs`).
// "Buy me that house" was answered with a stove's acts, "pick some apples" with picking up the market's whole crate.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { find } from '../find/find.mjs';
import { exactlyNamed } from '../find/exact.mjs';
import { bodyChoices, needsAnId, noSuchAct, oneMatch } from './wrong-form.mjs';

const kind = (path) => JSON.parse(readFileSync(new URL(`../../kit/share/content/kinds/${path}.json`, import.meta.url), 'utf8'));
const N = (n) => `${'ab'.repeat(16)}-${n}`, body = kind('body/humanoid'), chess = kind('games/chess_table');
const crate = { kind: 'eden:crate', motion: { how: 'two_hands' }, links: {}, fields: {}, forms: { take: { who: 'anyone', gives: 'eden:apple', effects: [{ change: 'create', kind: 'eden:apple' }] } } };
const kinds = { [body.kind]: body, [chess.kind]: chess, 'eden:crate': crate };
const row = (n, name, k, more = {}) => ({ id: N(n), name, kind: k, parent: null, scale: 'thing', fields: new Map(), ...more });
const me = row(1, 'Cy', body.kind, { soul: N(100), scale: 'soul' });
const rows = new Map([me, row(2, 'commons-chess-table', chess.kind), row(3, 'house-2-stove', 'eden:stove'), row(4, 'house-3-stove', 'eden:stove'), row(5, 'street-crate-4', 'eden:crate'), row(6, 'street-crate-5', 'eden:crate')].map((r) => [r.id, r]));
const gives = (a) => ({ ...a, found: a.found.map((r) => (r.kind === 'eden:crate' ? { ...r, why: ['gives: apple (take)'] } : r)) });
const findOne = (words, verb) => (/apple/.test(words) ? (verb ? { found: [] } : gives({ found: [rows.get(N(5)), rows.get(N(6))], tied: 2 })) : { ...find(rows, words, { kinds, verb, self: N(100) }), exact: [] });
const ctx = { rows, kinds, me, findOne, find: (w, v) => findOne(w, v).found, extra: new Set(['walk', 'sit', 'take', 'pick']), hands: { take: 'pick_up', pick: 'pick_up' } };

test('pick some apples: the act that gives one, never the crate they lie in', () => {
  assert.equal(bodyChoices('pick', 'apples', ctx), null);
  const e = needsAnId('pick', 'apples', ctx);
  assert.deepEqual([e.try.act, ...e.choices.map((c) => c.act)], [`take:${N(5)}`, `take:${N(5)}`, `take:${N(6)}`]);
  assert.deepEqual(e.choices.map((c) => c.gives), ['apple', 'apple']);
  // the crate itself, asked for, is still picked up
  assert.equal(bodyChoices('pick', 'street crate', ctx)[0].act, `pick:${N(5)}`);
});

test('one crate alone, as the world has it: no act carries it off for its apples, and looking at the apples looks at it', () => {
  const real = [body, kind('storage/crate'), kind('food/apple')], held = Object.fromEntries(real.map((k) => [k.kind, k])), c = row(5, 'street-crate-4', real[1].kind), all = new Map([me, c].map((r) => [r.id, r])), metres = (r) => (r.id === me.id ? 0 : 5);
  const one = (w, verb) => ({ ...find(all, w, { kinds: held, verb, self: N(100), metres }), exact: exactlyNamed(all, w, { self: N(100), metres, can: () => true }) });
  const at = { rows: all, kinds: held, me, metres, findOne: one, find: (w, v) => one(w, v).found, extra: new Set(['walk', 'sit', 'take', 'pick', 'grab']), hands: { take: 'pick_up', pick: 'pick_up', grab: 'pick_up' } };
  for (const [v, w] of [['pick', 'apples'], ['pick', 'some apples'], ['grab', 'an apple'], ['pick_up', 'apples']]) {
    assert.equal(oneMatch(v, w, at), null, `${v}:${w}`);
    assert.equal(needsAnId(v, w, at).try.act, `take:${N(5)}`, `${v}:${w}`);
  }
  assert.equal(oneMatch('take', 'apples', at).act, `take:${N(5)}`);
  assert.equal(oneMatch('pick', 'the crate', at).act, `pick:${N(5)}`);
  assert.equal(oneMatch('look_at', 'the apples', at).act, `look_at:${N(5)}`);
});

test('that house is a house: a word that points is no word of a stove\'s description', () => {
  const stove = { kind: 'eden:stove', card: { text: 'card' }, text: { card: 'A stove that cooks and bakes.' }, forms: {}, links: {}, fields: {} }, all = new Map([...rows, [N(7), row(7, 'mill-house', 'eden:hall', { scale: 'building' })]]);
  for (const w of ['that house', 'this house', 'those houses']) assert.equal(find(all, w, { kinds: { ...kinds, 'eden:stove': stove }, self: N(100) }).found[0].name, 'mill-house', w);
  assert.match(find(all, 'the lecture that cooks', { kinds: { ...kinds, 'eden:stove': stove }, self: N(100) }).note ?? '', /lecture/, 'a clause stays one');
});

test('an act nothing here has: no other thing stands in for the one meant, and who can be asked is said', () => {
  const house = noSuchAct('buy', 'that house', ctx);
  assert.equal(house.message, 'nothing was sent: no act here is called buy; 2 things here go by "that house"; what no act does, ask the world\'s god for: pray "buy that house"');
  assert.deepEqual([house.try, house.choices], [undefined, undefined], 'no stove is switched on for it');
  assert.equal(noSuchAct('fly', 'the moon', ctx).message, 'nothing was sent: no act here is called fly, and nothing is called "the moon"; what no act does, ask the world\'s god for: pray "fly the moon"');
  assert.match(noSuchAct('destroy', 'the chess table', ctx).message, /^commons-chess-table offers no destroy \(it offers walk, .+\); what no act does, ask the world's god for: pray "destroy the chess table"$/);
  assert.equal(noSuchAct('fly', 'moon', ctx), null, 'one word goes to the world as it is, which may know it');
  assert.doesNotMatch(needsAnId('walk', 'the moon', ctx).message, /pray/, 'a walk nowhere is no prayer');
});
