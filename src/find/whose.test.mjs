// "Whose house is this", "what is mine", "walk home": thirty sentences a person says to their Soul in the first hour. The marks are the
// world's own (143 the owner, 144 the access), the search is `find` itself.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ownerSaid, ownsIt } from '../check/who.mjs';
import { oneMatch, needsAnId } from '../check/wrong-form.mjs';
import { find } from './find.mjs';
import { aroundMe, isTheMine, noHome, ownAnswer, ownAsked, ownedBy } from './whose.mjs';

const S = 'c341a6fc941e3ff7bfcc761b2695ea52', ADA = `${S}-1`, BEN = `${S}-2`, idOf = (n) => [Uint8Array.from(Buffer.from(S, 'hex')), n], N = (n) => `${'ab'.repeat(16)}-${n}`;
const row = (id, name, kind, parent, scale, marks = {}, more = {}) => [id, { id, name, kind, parent, scale, fields: new Map(Object.entries(marks).map(([k, v]) => [Number(k), v])), ...more }];
/** Two houses: the mill house, given to Ada, with a room, a chair and a chair of Ben's; the red house, nobody's. Ben stands in the mill house, Ada outside. */
const world = (mill = { 143: idOf(1) }) => new Map([row(N(1), 'the mill house', 'eden:house', null, 'building', mill), row(N(2), 'kitchen', 'eden:room', N(1), 'place'), row(N(3), 'oak chair', 'eden:chair', N(2), 'thing'),
  row(N(4), 'red house', 'eden:house', null, 'building'), row(N(5), 'green chair', 'eden:chair', N(2), 'thing', { 143: idOf(2) }), row(N(10), 'canal home 7', 'eden:townhouse', null, 'building'), row(N(11), 'canal home 8', 'eden:townhouse', null, 'building'),
  row(N(8), 'Ada', 'souls:body', null, 'soul', {}, { soul: ADA }), row(N(9), 'Ben', 'souls:body', N(2), 'soul', {}, { soul: BEN })]);
const far = { [N(1)]: 40, [N(4)]: 10, [N(5)]: 41, [N(10)]: 60, [N(11)]: 61 }, metres = (r) => far[r.id] ?? 1;
const asked = (words, me, rows = world(), holding = []) => ownAnswer(ownAsked(words), { rows, me: me === ADA ? N(8) : N(9), ask: (w) => find(rows, w, { self: me, metres }), owns: (r) => ownsIt(r, me), whose: (r) => ownerSaid({ rows, id: r.id, me }), metres, holding });

test('what asks whose, and what does not', () => {
  for (const w of ['whose house is this', 'Whose house is this?', 'who does this house belong to', 'who owns this house']) assert.deepEqual(ownAsked(w), { whose: 'house', here: true }, w);
  assert.deepEqual(ownAsked('whose is the red chair'), { whose: 'the red chair', here: false });
  assert.deepEqual(ownAsked('whose is this'), { whose: '', here: true });
  for (const w of ['what is mine', 'what\'s mine?', 'is anything here mine', 'what do I own', 'my things', 'which things belong to me']) assert.deepEqual(ownAsked(w), { mine: true }, w);
  for (const w of ['home', 'my home', 'my house', 'our own house']) assert.deepEqual(ownAsked(w), { home: true }, w);
  for (const w of ['a home', 'Ada\'s home', 'home by the canal', 'house', 'the mine', 'my cup', 'whose turn is it', 'whose move is it', 'what is in the mine', 'things in the mine', 'anything near the mine', 'what is in this mine', 'doors I can lock', '', undefined]) assert.equal(ownAsked(w), null, String(w));
});

test('"mine" said alone is the mine, where there is one; "what is mine" never is', () => {
  const at = (name) => new Map([...world(), row(N(12), name, 'eden:barn', null, 'building')]);
  for (const name of ['the mine', 'Mine', 'old-mine-2']) assert.ok(isTheMine(at(name), 'mine'), name);
  assert.equal(isTheMine(world(), 'mine'), false);
  assert.equal(isTheMine(at('the undermined wall'), 'mine'), false);
  assert.equal(isTheMine(at('the mine'), 'what is mine'), false);
});

test('whose house is this: the house one stands in, by its marks; the marks of the nearest thing count', () => {
  const ben = asked('whose house is this', BEN);
  assert.deepEqual(ben.found.map((r) => [r.name, r.owner]), [['the mill house', 'Ada']]);
  assert.equal(ben.note, '"the mill house" is Ada\'s.');
  assert.equal(asked('who owns the mill house', ADA).note, '"the mill house" is yours.');
  assert.equal(asked('whose is the green chair', ADA).note, '"green chair" is Ben\'s.');
  assert.equal(asked('whose is the oak chair', BEN).note, '"oak chair" is Ada\'s.', 'what stands in a house is its owner\'s');
  assert.equal(asked('whose is the red house', BEN).note, '"red house" belongs to no Soul: anybody may use it.');
  assert.equal(asked('whose house is this', BEN, world({ 143: idOf(1), 144: 2 })).note, '"the mill house" is Ada\'s, and private.');
  assert.match(asked('whose house is this', ADA).note, /^The nearest by those words: /, 'she stands outside');
  assert.equal(aroundMe(world(), N(9), 'kitchen').name, 'kitchen');
  // seated on it: the chair under one, not the nearest other
  const seated = new Map([...world(), row(N(9), 'Ben', 'souls:body', N(3), 'soul', {}, { soul: BEN })]);
  assert.deepEqual(asked('whose chair is this', BEN, seated).found.map((r) => r.name), ['oak chair']);
});

test('a Soul is nobody\'s, and is not anybody\'s to use', () => {
  for (const w of ['who owns Ada', 'who does Ada belong to', 'whose is Ada']) {
    const a = asked(w, BEN);
    assert.equal(a.note, 'Ada is a Soul: a Soul belongs to nobody here.', w);
    assert.equal(a.found[0].owner, undefined);
  }
});

test('what is mine: one\'s own, not each thing in it again; with none, so, and what is in the hand', () => {
  assert.deepEqual(asked('what is mine', ADA).found.map((r) => [r.name, r.owner]), [['the mill house', 'you']]);
  assert.deepEqual(asked('what is mine', BEN).found.map((r) => r.name), ['green chair']);
  const none = asked('is anything here mine', ADA, world({}), [{ id: N(20), name: 'cup' }]);
  assert.deepEqual([none.found, none.holding.length], [[], 1]);
  assert.match(none.note, /^Nothing in this world is marked as yours; what you hold is under `holding`\./);
  assert.match(asked('what do I own', ADA, world({})).note, /and your hands are empty\. What belongs to no Soul, anybody may use\.$/);
});

test('walk home goes to one\'s own house, and with none it names no stranger\'s', () => {
  const ctx = (me, rows) => { const findOne = (w, verb) => ({ ...find(rows, w, { self: me, metres, verb }), exact: [] }), owns = (r) => ownsIt(r, me);
    return { rows, kinds: {}, me: rows.get(me === ADA ? N(8) : N(9)), findOne, find: (w, v) => findOne(w, v).found, extra: new Set(['walk']),
      homeOf: (w) => { if (!ownAsked(w)?.home) return null; const its = ownedBy(rows, owns, { home: true, metres }); return its.length === 1 ? { row: its[0] } : its.length ? { note: `${its.length} places here are yours: say which`, rows: its } : { note: noHome(rows, owns) }; } }; };
  assert.equal(oneMatch('walk', 'home', ctx(ADA, world())).act, `walk:${N(1)}`);
  assert.equal(oneMatch('walk', 'home', ctx(BEN, world())), null);
  const e = needsAnId('walk', 'home', ctx(BEN, world()));
  assert.equal(e.message, 'nothing was sent: You have no home in this world yet: no house here is marked as yours (`find what is mine`: what is). Ask which place is meant, or pick one and go there by its name.');
  assert.deepEqual([e.try, e.choices], [undefined, undefined], 'and no canal home is the one to try');
  const two = needsAnId('walk', 'my house', ctx(ADA, new Map([...world(), row(N(4), 'red house', 'eden:house', null, 'building', { 143: idOf(1) })])));
  assert.deepEqual(two.choices.map((c) => c.name), ['red house', 'the mill house']);
});
