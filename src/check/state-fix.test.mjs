// soulsimulation/soulsimulation#8532: a local `field_differs` that R2 names no fix for names, from the published forms,
// the form that sets the state (with what it needs first), another thing's form that does, another Soul's, or says
// that none does. R2's own rules from the kit's library; the kinds are the kit's entries.

import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { SEEN_FIELDS, SEEN_HELD, canOf, judge, sift } from './check.mjs';
import { stateNeedsOnly } from './state-fix.mjs';
import { stoppedWords } from './words.mjs';

const kit = join(import.meta.dirname, '../../kit');
const r = await import(pathToFileURL(join(kit, 'lib/replica.js')).href);
r.initSync({ module: readFileSync(join(kit, 'lib/replica_bg.wasm')) });
const entry = (path) => JSON.parse(readFileSync(join(kit, 'share/content/kinds', path), 'utf8'));
const CHECKERS = entry('games/checkers_table.json'), BLANK = entry('wood_carving/wooden_blank.json'), LINEN = entry('fibre/camp_linen.json');
const FISH = entry('food/camp_fish.json'), GRILL = entry('food/camp_grill.json');
const LANTERN = entry('lights/oil_lantern.json'), STATION = entry('lights/lantern_oil_station.json'), PIANO = entry('rest/piano.json');
// soulsimulation/soulsimulation#9938: what is done in a round asks that somebody holds the turn, not for a field `phase`: read so
// here also from a kit whose card table is older.
const inRound = (e) => {
  for (const f of ['play_card', 'play_fourth_card', 'take_the_pile']) e.forms[f].needs = e.forms[f].needs.map((n) => (n.field === 'phase' ? { need: 'linked', link: 'turn', says: n.says } : n));
  return e;
};
const CARDS = inRound(entry('games/card_table.json')), HAND = entry('games/table_hand.json'), CADDY = entry('food/tea_caddy.json');
const kinds = Object.fromEntries([CHECKERS, BLANK, LINEN, LANTERN, STATION, PIANO, FISH, GRILL, CARDS, HAND, CADDY].map((e) => [e.kind, e]));

/** R2's verdict on `form` of thing t1 (kind `e`, `fields`, `links`), with `more` other things in the copy. */
const ask = (e, form, { fields = {}, links = {}, args, more = {}, me = {}, things = {} } = {}) => {
  const nodes = { me, t1: { kind: e.kind, fields, links }, ...Object.fromEntries(Object.entries(more).map(([id, k]) => [id, { kind: k.kind, fields: {}, links: {} }])), ...things };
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
  // soulsimulation/soulsimulation#8925: a player plays from the table hand it holds, so this one holds one with cards
  const held = { me: { hands: { left: null, right: 'h1' } }, things: { h1: { kind: HAND.kind, fields: { cards: 5 }, links: {} } } };
  // A kind made from it asks for the pile alone, so the chain to its state is what is tried here.
  const PILE = { ...CARDS, kind: 'test:pile_table', forms: { ...CARDS.forms, take_the_pile: { ...CARDS.forms.take_the_pile, needs: CARDS.forms.take_the_pile.needs.filter((n) => n.need !== 'linked') } } };
  kinds[PILE.kind] = PILE;
  const v = ask(PILE, 'take_the_pile', { fields, links: { player: ['me'], turn: [], top: [], winner: [] }, ...held });
  assert.deepEqual([v.verdict, v.reason, v.detail.field], ['no', 'field_differs', 'pile']);
  // deal clears the pile, so four cards, not the three the pile lacks now
  assert.deepEqual(v.fix, { from: 'forms', form: 'play_card', times: 4, first: { said: 'it has no turn yet', next: 'deal' } });
  assert.match(v.words, /; next: play_card, 4 times \(not yet: it has no turn yet; first deal\)$/);
  // another Soul holds the turn: theirs to play, as before, and no deal is named
  const theirs = ask(PILE, 'take_the_pile', { fields, links: { player: ['me', 'other'], turn: ['other'], top: ['me'], winner: [] } });
  assert.deepEqual(theirs.fix, { from: 'forms', form: 'play_card', times: 3, by: 'turn' });
  // a Soul that has left the table, with nobody at it: deal is a player's, the world refuses it to anyone else, so it
  // sits in first (soulsimulation/soulsimulation#9220: sitting in takes a Soul with or without a hand): three steps
  // (sit_in, deal, play_card), each read on what the one before leaves.
  const nobody = { player: [], turn: [], top: [], winner: [] };
  const kept = ask(PILE, 'take_the_pile', { fields, links: nobody, ...held });
  assert.deepEqual(kept.fix, { from: 'forms', form: 'play_card', times: 4, first: { said: 'it has no turn yet', next: 'deal (not yet: it has no player yet; first sit_in)' } });
  assert.match(kept.words, /; next: play_card, 4 times \(not yet: it has no turn yet; first deal \(not yet: it has no player yet; first sit_in\)\)$/);
  // One with no hand is told to sit in first too; the hand it then draws is not in the chain, which ends at two steps
  // before the act: play_card's own refusal (no_cards) names it.
  for (const me of [{}, { hands: { left: null, right: null } }]) assert.deepEqual(ask(PILE, 'take_the_pile', { fields, links: nobody, me }).fix, kept.fix);
  // other Souls sit at the table and none holds the turn: dealing is theirs, not this Soul's, so it is not named
  const others = ask(PILE, 'take_the_pile', { fields, links: { player: ['other'], turn: [], top: [], winner: [] } });
  assert.deepEqual([others.fix, others.final], [null, undefined]);
  // a link the copy does not state: nothing is said of who holds it
  const unsaid = ask(PILE, 'take_the_pile', { fields, links: { turn: [] } });
  assert.deepEqual([unsaid.fix, unsaid.final], [null, undefined]);
});

test('#10005: an act of a round with no round on says deal first, and names deal; a link told to some stays unknown', () => {
  const held = { me: { hands: { left: null, right: 'h1' } }, things: { h1: { kind: HAND.kind, fields: { cards: 5 }, links: {} } } };
  const none = { player: ['me', 'other'], turn: [], top: [], winner: [] };
  // before anybody has dealt, and after a win
  for (const [when, fields, links] of [['before a deal', {}, none], ['after a win', { pile: 4, cards: 38 }, { ...none, winner: ['other'] }]]) {
    for (const form of ['play_card', 'play_fourth_card', 'take_the_pile']) {
      const v = ask(CARDS, form, { fields, links, ...held });
      assert.deepEqual([v.verdict, v.reason, v.fix?.form], ['no', 'not_linked', 'deal'], `${when}: ${form}`);
      assert.equal(v.words, 'it has no turn yet: "no round is on: deal first"; next: deal', `${when}: ${form}`);
      assert.equal(sift([{ verb: form, this: 't1', form }], [v], true).keep.length, 0, 'not sent');
      assert.equal(sift([{ verb: form, this: 't1', form }], [v], false).keep.length, 1, 'sent from a copy that is not current');
    }
  }
  const play = (K, links, more = {}) => judge(r.rules_decide, { verb: 'play_card', this: 't1', form: 'play_card' }, { kinds: { ...kinds, [K.kind]: K }, state: { actor: 'me', nodes: { me: held.me, t1: { kind: K.kind, fields: {}, links }, ...held.things } }, asker: { sees: [] }, seen: SEEN_HELD, ...more });
  // a round is on: the act goes to the world
  assert.notEqual(play(CARDS, { ...none, turn: ['me'] }).verdict, 'no');
  // told to some, not stated by the copy, or an act of this Soul's own (its deal) not answered yet: unknown, so sent
  const secret = { ...CARDS, links: { ...CARDS.links, turn: { ...CARDS.links.turn, audience: { rule: 'members' } } } };
  const { turn: _, ...unsaid } = none;
  for (const [why, v] of [['told to some', play(secret, none)], ['not stated', play(CARDS, unsaid)], ['own act', play(CARDS, none, { unsettled: true })], ['fields alone', play(CARDS, none, { seen: SEEN_FIELDS })]]) assert.equal(v.verdict, 'unknown', why);
});

test('#10005: a creator\'s kind whose act needs its owner is not refused here, though the copy states no owner', () => {
  const told = { n: 1, from: 'soul', most: 1, audience: { rule: 'everyone' } }, form = (link) => ({ who: 'anyone', starts: 'act', needs: [{ need: 'linked', link }], steps: [], effects: [{ change: 'set', field: 'loud', to: true }] });
  const K = { format: CADDY.format, kind: 'test:stall', owner: CADDY.owner, state: { loud: { n: 1, type: 'flag', default: false, audience: { rule: 'everyone' } } }, links: { owner: told, keeper: { ...told, n: 2 }, guest: { ...told, n: 3 } }, forms: { trade: form('owner'), greet: form('keeper') } };
  const of = (name) => judge(r.rules_decide, { verb: name, this: 't1', form: name }, { kinds: { [K.kind]: K }, state: { actor: 'me', nodes: { me: {}, t1: { kind: K.kind, fields: {}, links: { owner: [], keeper: [], guest: ['other'] } } } }, asker: { sees: [] }, seen: SEEN_HELD });
  assert.deepEqual([of('trade').verdict, of('trade').why], ['unknown', 'not-seen:not_linked'], 'sent: the world knows its owner');
  assert.deepEqual([of('greet').verdict, of('greet').reason], ['no', 'not_linked'], 'any other link told to everyone is refused as before');
});

test('a chain of state needs ends at two steps: a state three steps away names no fix', () => {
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

test('three steps through two roles nobody holds, on a thing that is no game, and no further', () => {
  // a kind made for this: `quiet` is the top's, `take_top` is the turn's and gives the top, `take_turn` is a player's
  // and gives the turn, and `join` makes anyone a player
  const flag = { n: 1, type: 'bool', default: true, audience: { rule: 'everyone' } };
  const gives = (who, link, needs = [], also = []) => ({ who, starts: 'act', needs, effects: [link, ...also].map((l) => ({ change: 'link', link: l, from: 'actor', event: 'x' })) });
  const kind = (topNeeds = [], also = []) => ({ format: CADDY.format, kind: 'test:roles', owner: CADDY.owner, state: { loud: flag }, links: CARDS.links,
    forms: { use: { who: 'anyone', starts: 'act', needs: [{ need: 'state', field: 'loud', is: false }], effects: [] },
      quiet: { who: { link: 'top' }, starts: 'act', needs: [], effects: [{ change: 'set', field: 'loud', to: false, event: 'x' }] },
      take_top: gives({ link: 'turn' }, 'top', topNeeds), take_turn: gives({ link: 'player' }, 'turn', [], also), join: gives('anyone', 'player') } });
  const on = (K, links) => judge(r.rules_decide, { verb: 'use', this: 't1', form: 'use' }, { kinds: { [K.kind]: K }, state: { actor: 'me', nodes: { me: {}, t1: { kind: K.kind, fields: {}, links: { player: [], turn: [], top: [], winner: [], ...links } } } }, asker: { sees: [] }, seen: SEEN_HELD });
  const none = (v) => assert.deepEqual([v.fix, v.final], [null, undefined]);
  assert.deepEqual(on(kind(), { player: ['me'], turn: ['me'] }).fix, { from: 'forms', form: 'quiet', first: { said: 'it has no top yet', next: 'take_top' } }, 'two steps');
  const three = on(kind(), { player: ['me'] });
  assert.deepEqual(three.fix, { from: 'forms', form: 'quiet', first: { said: 'it has no top yet', next: 'take_top (not yet: it has no turn yet; first take_turn)' } });
  assert.match(three.words, /; next: quiet \(not yet: it has no top yet; first take_top \(not yet: it has no turn yet; first take_turn\)\)$/);
  none(on(kind(), {})); // four steps (join first): the chain ends at three
  none(on(kind(), { player: ['me', 'other'], turn: ['other'] })); // another Soul holds the turn: take_top is theirs
  none(on(kind(), { player: ['other'] })); // another Soul is the player: take_turn is theirs
  // each step is read on what the one before leaves: take_top refused once take_turn has made the actor the winner too
  none(on(kind([{ need: 'unlinked', link: 'winner', end: 'actor' }], ['winner']), { player: ['me'] }));
  assert.equal(on(kind([{ need: 'unlinked', link: 'winner', end: 'actor' }]), { player: ['me'] }).fix?.form, 'quiet', 'and named when it is not');
});

test('a step the copy can refuse for any other reason is no way: a giver that needs a link no form makes', () => {
  // a kind made for this: `quiet` is the top's, and `take_top` is anyone's, gives the top and needs the actor to be
  // the winner, which no form makes. R2 refuses take_top (`not_linked`) on the links the copy states. (The body's own
  // data stays the world's to refuse: the card table's sit_in above.)
  const flag = { n: 1, type: 'bool', default: true, audience: { rule: 'everyone' } };
  const K = (needs) => ({ format: CADDY.format, kind: 'test:giver', owner: CADDY.owner, state: { loud: flag }, links: CARDS.links,
    forms: { use: { who: 'anyone', starts: 'act', needs: [{ need: 'state', field: 'loud', is: false }], effects: [] },
      quiet: { who: { link: 'top' }, starts: 'act', needs: [], effects: [{ change: 'set', field: 'loud', to: false, event: 'x' }] },
      take_top: { who: 'anyone', starts: 'act', needs, effects: [{ change: 'link', link: 'top', from: 'actor', event: 'x' }] } } });
  const on = (k, links) => judge(r.rules_decide, { verb: 'use', this: 't1', form: 'use' }, { kinds: { [k.kind]: k }, state: { actor: 'me', nodes: { me: {}, t1: { kind: k.kind, fields: {}, links } } }, asker: { sees: [] }, seen: SEEN_HELD });
  const winner = [{ need: 'linked', link: 'winner', end: 'actor' }], all = { player: [], turn: [], top: [], winner: [] };
  assert.equal(JSON.parse(r.rules_decide(JSON.stringify({ kinds: { 'test:giver': K(winner) }, act: { this: 't1', form: 'take_top' }, state: { actor: 'me', nodes: { me: {}, t1: { kind: 'test:giver', fields: {}, links: all } } }, asker: { sees: [] } }))).reason, 'not_linked');
  assert.deepEqual([on(K(winner), all).fix, on(K(winner), all).final], [null, undefined]);
});
