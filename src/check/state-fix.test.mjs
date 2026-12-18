// soulsimulation/soulsimulation#8532: a local `field_differs` that R2 names no fix for names, from the published forms,
// the form that sets the state (with what it needs first), another thing's form that does, another Soul's, or says
// that none does. R2's own rules from the kit's library; the kinds are the kit's entries.

import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { SEEN_HELD, canOf, judge, sift } from './check.mjs';
import { stateNeedsOnly } from './state-fix.mjs';
import { stoppedWords } from './words.mjs';

const kit = join(import.meta.dirname, '../../kit');
const r = await import(pathToFileURL(join(kit, 'lib/replica.js')).href);
r.initSync({ module: readFileSync(join(kit, 'lib/replica_bg.wasm')) });
const entry = (path) => JSON.parse(readFileSync(join(kit, 'share/content/kinds', path), 'utf8'));
const CHECKERS = entry('games/checkers_table.json'), BLANK = entry('wood_carving/wooden_blank.json'), LINEN = entry('fibre/camp_linen.json');
const FISH = entry('food/camp_fish.json'), GRILL = entry('food/camp_grill.json');
const LANTERN = entry('lights/oil_lantern.json'), STATION = entry('lights/lantern_oil_station.json'), PIANO = entry('rest/piano.json');
const CARDS = entry('games/card_table.json'), CADDY = entry('food/tea_caddy.json');
const kinds = Object.fromEntries([CHECKERS, BLANK, LINEN, LANTERN, STATION, PIANO, FISH, GRILL, CARDS, CADDY].map((e) => [e.kind, e]));

/** R2's verdict on `form` of thing t1 (kind `e`, `fields`, `links`), with `more` other things in the copy. */
const ask = (e, form, { fields = {}, links = {}, args, more = {} } = {}) => {
  const nodes = { me: {}, t1: { kind: e.kind, fields, links }, ...Object.fromEntries(Object.entries(more).map(([id, k]) => [id, { kind: k.kind, fields: {}, links: {} }])) };
  return judge(r.rules_decide, { verb: form, this: 't1', form, ...(args ? { args } : {}) }, { kinds, state: { actor: 'me', nodes }, asker: { sees: [] }, seen: SEEN_HELD });
};

test('checkers move_dark before any game: fix begin, with the player begin still needs', () => {
  const v = ask(CHECKERS, 'move_dark', { fields: { phase: 'waiting' }, links: { dark: ['me'], light: [] } });
  assert.deepEqual([v.verdict, v.reason], ['no', 'field_differs']);
  assert.equal(v.fix?.form, 'begin');
  assert.equal(v.fix.first?.next, 'play_light', 'begin needs a light player first');
  assert.match(v.words, /; next: begin \(not yet: it has no light yet; first play_light\)$/);
  // stopped at send time, the dropped act names the fix
  const { dropped } = sift([{ verb: 'move_dark', this: 't1', form: 'move_dark' }], [v], true);
  assert.equal(dropped[0].fix.form, 'begin');
  assert.match(stoppedWords(dropped), /next: begin/);
});

test('a state only an earlier step sets names that step: fold needs wring, which needs wash', () => {
  const v = ask(LINEN, 'fold', { fields: { stage: 'dirty' } });
  assert.equal(v.fix?.form, 'wring');
  assert.equal(v.fix.first?.next, 'wash');
});

test('a carved blank says it cannot change back, and names no form', () => {
  const v = ask(BLANK, 'carve_leaf', { fields: { carving: 'bird' }, args: { bench: 'x' } });
  assert.deepEqual([v.verdict, v.reason, v.fix], ['no', 'field_differs', null]);
  assert.equal(v.final, true);
  assert.match(canOf(v, true, { form: 'carve_leaf' }).detail, /its carving is bird; it must be blank; nothing any act does makes it so: it cannot be done on this one; next: use another one$/);
  const { dropped } = sift([{ verb: 'carve_leaf', this: 't1', form: 'carve_leaf' }], [v], true);
  assert.equal(dropped[0].final, true);
});

test('a field another thing fills names that thing\'s form on one the copy holds, and none when the copy holds none', () => {
  const v = ask(LANTERN, 'light', { more: { s1: STATION } });
  assert.deepEqual([v.fix?.form, v.fix?.this, v.fix?.args], ['refill', 's1', { lantern: 't1' }]);
  assert.match(v.words, /; next: refill on s1/);
  const none = ask(LANTERN, 'light');
  assert.deepEqual([none.fix, none.final], [null, undefined], 'not final: a station out of the copy may fill it');
});

test('a state another Soul\'s role changes names their form: wait for the player to stop', () => {
  const v = ask(PIANO, 'play', { fields: { music: 'sad' }, links: { player: ['other'] } });
  assert.deepEqual([v.fix?.form, v.fix?.by], ['stop', 'player']);
  assert.match(v.words, /next: wait for its player to stop, then ask again$/);
});

test('a world refusal on a state the copy cannot check whole (a hand need first) is answered on its state needs alone', () => {
  const nodes = { me: {}, t1: { kind: FISH.kind, fields: { heat: 0 }, links: {} }, g1: { kind: GRILL.kind, fields: {}, links: {} } };
  const state = { actor: 'me', nodes }, c = { verb: 'bite', this: 't1', form: 'bite' };
  const whole = judge(r.rules_decide, c, { kinds, state, asker: { sees: [] }, seen: SEEN_HELD });
  assert.equal(whole.verdict, 'unknown', 'the copy holds no hands');
  const v = judge(r.rules_decide, c, { kinds: stateNeedsOnly(kinds, state, [c]), state, asker: { sees: [] }, seen: SEEN_HELD });
  assert.deepEqual([v.reason, v.fix?.form, v.fix?.this, v.fix?.args], ['field_differs', 'cook', 'g1', { fish: 't1' }]);
});

// Two steps: the form that sets the state cannot do so until another form of the thing has run.

test('two steps on a thing that is no game: a caddy\'s restore needs a reserve, recover fills it, and recover needs a well that blend fills', () => {
  const v = ask(CADDY, 'restore');
  assert.deepEqual([v.verdict, v.reason, v.detail.fields], ['no', 'field_differs', ['reserve_green', 'reserve_mint']]);
  assert.deepEqual([v.fix?.from, v.fix?.form, v.fix?.first?.next], ['forms', 'recover', 'blend (give its green and mint)']);
  assert.match(v.fix.first.said, /^its well green and well mint together are 0; they must be at least 1/);
  assert.match(v.words, /; next: recover \(not yet: its well green and well mint together are 0; .*; first blend \(give its green and mint\)\)$/);
  const { dropped } = sift([{ verb: 'restore', this: 't1', form: 'restore' }], [v], true);
  assert.equal(dropped[0].fix.form, 'recover');
  // one step where one is enough: a well with leaves in it, and recover alone
  assert.deepEqual(ask(CADDY, 'restore', { fields: { green: 6, well_green: 2 } }).fix, { from: 'forms', form: 'recover' });
  assert.deepEqual(ask(CADDY, 'recover').fix, { from: 'forms', form: 'blend', takes: ['green', 'mint'] });
});

test('two steps through a role nobody holds: take_the_pile needs four cards played, play_card is the turn\'s, and deal gives the turn', () => {
  const fields = { phase: 'playing', pile: 1, cards: 51 };
  const v = ask(CARDS, 'take_the_pile', { fields, links: { player: ['me'], turn: [], top: [], winner: [] } });
  assert.deepEqual([v.verdict, v.reason, v.detail.field], ['no', 'field_differs', 'pile']);
  // deal clears the pile, so four cards, not the three the pile lacks now
  assert.deepEqual(v.fix, { from: 'forms', form: 'play_card', times: 4, first: { said: 'it has no turn yet', next: 'deal' } });
  assert.match(v.words, /; next: play_card, 4 times \(not yet: it has no turn yet; first deal\)$/);
  // another Soul holds the turn: theirs to play, as before, and no deal is named
  const theirs = ask(CARDS, 'take_the_pile', { fields, links: { player: ['me', 'other'], turn: ['other'], top: ['me'], winner: [] } });
  assert.deepEqual(theirs.fix, { from: 'forms', form: 'play_card', times: 3, by: 'turn' });
  // a Soul that has left the table: deal is a player's, and the world refuses it to anyone else, so the way is three
  // steps (sit_in, deal, play_card) and nothing is named
  const left = ask(CARDS, 'take_the_pile', { fields, links: { player: [], turn: [], top: [], winner: [] } });
  assert.deepEqual([left.fix, left.final], [null, undefined]);
  // other Souls sit at the table and none holds the turn: dealing is theirs, not this Soul's, so it is not named
  const others = ask(CARDS, 'take_the_pile', { fields, links: { player: ['other'], turn: [], top: [], winner: [] } });
  assert.deepEqual([others.fix, others.final], [null, undefined]);
  // a link the copy does not state: nothing is said of who holds it
  const unsaid = ask(CARDS, 'take_the_pile', { fields, links: { turn: [] } });
  assert.deepEqual([unsaid.fix, unsaid.final], [null, undefined]);
});

test('the chain ends at two steps: a state three steps away names no fix', () => {
  // fold needs wrung, wring needs washed: two steps were named before this rule and still are, by their own refusals
  const v = ask(LINEN, 'fold', { fields: { stage: 'dirty' } });
  assert.deepEqual([v.fix.form, v.fix.first.next], ['wring', 'wash']);
  // a kind made for this test: d needs c's count, c moves b's, b moves a's, and a is empty with nothing but `fill`
  const moves = (from, into) => ({ who: 'anyone', starts: 'act', needs: [{ need: 'state', field: from, at_least: 1 }], effects: [{ change: 'transfer', field: from, from: 'this', into: 'this', into_field: into, amount: 1 }] });
  const int = (n, def = 0) => ({ n, type: 'int', unit: 'count', default: def, min: 0, max: 4, audience: { rule: 'everyone' } });
  const CHAIN = { format: CADDY.format, kind: 'test:chain', owner: CADDY.owner, state: { a: int(1), b: int(2), c: int(3), d: int(4) },
    forms: { use: { who: 'anyone', starts: 'act', needs: [{ need: 'state', field: 'd', at_least: 1 }], effects: [] }, c_to_d: moves('c', 'd'), b_to_c: moves('b', 'c'), a_to_b: moves('a', 'b') } };
  const on = (fields) => judge(r.rules_decide, { verb: 'use', this: 't1', form: 'use' }, { kinds: { [CHAIN.kind]: CHAIN }, state: { actor: 'me', nodes: { me: {}, t1: { kind: CHAIN.kind, fields, links: {} } } }, asker: { sees: [] }, seen: SEEN_HELD });
  assert.equal(on({ c: 1 }).fix.form, 'c_to_d', 'one step');
  assert.deepEqual([on({ b: 1 }).fix?.form, on({ b: 1 }).fix?.first?.next], ['c_to_d', 'b_to_c'], 'two steps');
  assert.deepEqual([on({ a: 1 }).fix, on({ a: 1 }).final], [null, undefined], 'three steps: none named, and not final');
});

test('a form reached through a role is not named when it is refused once the actor holds that role', () => {
  // a kind made for this: `quiet` is the primo's, `keep` is a player's and makes the actor primo and secondo, and
  // `quiet` may need the actor not to be secondo
  const flag = { n: 1, type: 'bool', default: true, audience: { rule: 'everyone' } };
  const kind = (quietNeeds) => ({ format: CADDY.format, kind: 'test:role', owner: CADDY.owner, state: { loud: flag }, links: PIANO.links,
    forms: { use: { who: 'anyone', starts: 'act', needs: [{ need: 'state', field: 'loud', is: false }], effects: [] },
      quiet: { who: { link: 'primo' }, starts: 'act', needs: quietNeeds, effects: [{ change: 'set', field: 'loud', to: false, event: 'x' }] },
      keep: { who: { link: 'player' }, starts: 'act', needs: [], effects: [{ change: 'link', link: 'primo', from: 'actor', event: 'x' }, { change: 'link', link: 'secondo', from: 'actor', event: 'x' }] } } });
  const on = (K) => judge(r.rules_decide, { verb: 'use', this: 't1', form: 'use' }, { kinds: { [K.kind]: K }, state: { actor: 'me', nodes: { me: {}, t1: { kind: K.kind, fields: {}, links: { player: ['me'], primo: [], secondo: [] } } } }, asker: { sees: [] }, seen: SEEN_HELD });
  assert.deepEqual(on(kind([])).fix, { from: 'forms', form: 'quiet', first: { said: 'it has no primo yet', next: 'keep' } });
  assert.deepEqual(on(kind([{ need: 'unlinked', link: 'secondo', end: 'actor' }])).fix, null, 'quiet is refused once keep has made the actor secondo');
});
