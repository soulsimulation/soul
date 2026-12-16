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
const kinds = Object.fromEntries([CHECKERS, BLANK, LINEN, LANTERN, STATION, PIANO, FISH, GRILL].map((e) => [e.kind, e]));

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
