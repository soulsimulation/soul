// soulsimulation/soulsimulation#8435: every refusal the client makes before sending says its detail in words, as the
// world does (what is wrong, then `; next:`), never R2's JSON; R2's own detail stays as `facts`. One test per family:
// a `can` answer, an act's dropped alternatives, a plan step stopped locally, and a move the copy refuses. The verdicts
// are R2's own, from the kit's library.

import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { SEEN_ALL, canOf, judge, sift } from './check.mjs';
import { refusalWords, stoppedWords } from './words.mjs';
import { holderOf } from '../daemon/refusal.mjs';

const lib = join(import.meta.dirname, '../../kit/lib');
const r = await import(pathToFileURL(join(lib, 'replica.js')).href);
r.initSync({ module: readFileSync(join(lib, 'replica_bg.wasm')) });

const field = (n, type) => ({ n, type, default: type === 'bool' ? false : 0, audience: { rule: 'everyone' } });
const FEEDER = { format: 'souls-entry/1', kind: 'r2:feeder', owner: 'thing', state: { fed: field(1, 'int'), open: field(2, 'bool') },
  forms: { feed: { who: 'anyone', starts: 'act', needs: [{ need: 'state', field: 'fed', is: 0 }], effects: [] },
    board: { who: 'anyone', starts: 'act', needs: [{ need: 'state', field: 'open', is: true }], effects: [] } } };
// #8532: another kind's form fills a feeder and opens it, so a refusal here names no way of its own and is not final.
const KEEPER = { format: 'souls-entry/1', kind: 'r2:keeper', owner: 'thing', state: {},
  forms: { tend: { who: 'anyone', starts: 'act', takes: { feeder: { type: 'thing' } }, needs: [],
    effects: [{ change: 'transfer', field: 'fed', from: 'this', into: { arg: 'feeder' } }, { change: 'set', of: { arg: 'feeder' }, field: 'open', to: true }] } } };
const kinds = { [FEEDER.kind]: FEEDER, [KEEPER.kind]: KEEPER };
const state = (fields) => ({ actor: 'me', nodes: { me: {}, f1: { kind: FEEDER.kind, fields, links: {} } } });
const verdict = (form, fields) => judge(r.rules_decide, { verb: `eden:${form}`, this: 'f1', form }, { kinds, state: state(fields), asker: { sees: [] }, seen: SEEN_ALL });
// Words, not JSON: no braces, no quoted keys.
const words = (s) => typeof s === 'string' && s.length > 0 && !/[{}[\]"]/.test(s);

test('a can answer says its no in words and keeps R2\'s detail as facts', () => {
  const v = verdict('feed', { fed: 2 });
  assert.equal(v.verdict, 'no');
  assert.equal(typeof v.detail, 'object'); // R2's own, before the client answers with it
  const can = canOf(v, true, { form: 'feed' });
  assert.equal(can.can, 'no');
  assert.equal(can.reason, 'field_differs');
  assert.equal(can.detail, 'its fed is 2; it must be 0');
  assert.deepEqual(can.facts, v.detail);
  assert.equal('verdict' in can, false);
  // A yes is as it was.
  assert.deepEqual(canOf({ verdict: 'yes' }, true, { form: 'feed' }), { can: 'yes', current: true });
  // A yes-or-no field reads as what the thing is.
  assert.equal(canOf(verdict('board', { open: false }), true, { form: 'board' }).detail, 'it is not open; it must be');
});

test('an act stopped locally names each dropped alternative in words, with its facts and the whole in detail', () => {
  const c = [{ verb: 'eden:feed', this: 'f1', form: 'feed' }, { verb: 'eden:board', this: 'f1', form: 'board' }];
  const { keep, dropped } = sift(c, [verdict('feed', { fed: 1 }), verdict('board', { open: false })], true);
  assert.equal(keep.length, 0);
  assert.ok(dropped.every((d) => words(d.detail) && typeof d.facts === 'object'), JSON.stringify(dropped));
  assert.deepEqual(dropped.map((d) => d.reason), ['field_differs', 'field_differs']);
  assert.equal(stoppedWords(dropped), 'not sent: feed on f1: its fed is 1; it must be 0; and board on f1: it is not open; it must be');
});

test('a plan step stopped locally says the dropped acts in words', () => {
  // The words the plan hands back are stoppedWords over sift's dropped (plan-run's stop): an alternative already in
  // words (an act that names no thing) is said as it is, one with R2's detail from its facts.
  const { dropped } = sift([{ verb: 'eden:feed', this: 'f1', form: 'feed' }], [verdict('feed', { fed: 3 })], true);
  const all = [{ verb: 'eden:sit', reason: 'act-names-no-thing', detail: 'sit names no thing: beside other acts it needs one' }, ...dropped];
  const said = stoppedWords(all);
  assert.ok(words(said), said);
  assert.match(said, /^not sent: sit: sit names no thing: beside other acts it needs one; and feed on f1: its fed is 3; it must be 0$/);
  // The plan's own run hands these words back: ../schedule/plan.test.mjs, 'a refused step pauses the plan'.
});

test('every local refusal reason reads as words: fixes, waits, links, slots and moves', () => {
  assert.equal(refusalWords({ reason: 'field_differs', detail: { field: 'lit', found: true, wanted: { is: false } }, fix: { form: 'switch_off' } }), 'it is lit; it must not be; next: switch_off');
  assert.equal(refusalWords({ reason: 'field_differs', detail: { field: 'gate', found: 'shut', wanted: { is: 'open' }, changes: { in_s: 4, to: 'open', met_in_s: 4 } } }),
    'its gate is shut; it must be open; its gate becomes open in 4 s, when its trip ends; next: wait 4 s, then ask again');
  assert.equal(refusalWords({ reason: 'field_differs', detail: { field: 'lit', found: true, already: true } }), 'it is already lit; nothing needs doing');
  // soulsimulation/soulsimulation#8122: a yes or no the copy keeps as 1 or 0 is said as the world says it; a count stays a count
  assert.equal(refusalWords({ reason: 'field_differs', detail: { field: 'lit', found: 1, wanted: { is: false } }, fix: { form: 'put_out' } }), 'it is lit; it must not be; next: put_out');
  assert.equal(refusalWords({ reason: 'field_differs', detail: { field: 'open', found: 0, wanted: { is: true } } }), 'it is not open; it must be');
  assert.equal(refusalWords({ reason: 'field_differs', detail: { field: 'under_way', found: 1, wanted: { not: true } } }), 'it is under way; it must not be');
  assert.equal(refusalWords({ reason: 'field_differs', detail: { field: 'letters', found: 0, wanted: { at_least: 1 } } }), 'its letters is 0; it must be at least 1');
  assert.equal(refusalWords({ reason: 'already_linked', detail: { link: 'rider' } }), 'its rider place is taken');
  assert.equal(refusalWords({ reason: 'already_linked', detail: { link: 'rider', most_per: 1, on: ['b2'] } }), 'you are already its rider on 1 of these here: b2');
  assert.equal(refusalWords({ reason: 'slot_taken', detail: { slot: 'seat_1' } }), 'its seat_1 is taken');
  for (const i of [{ verb: 'eden:sit', has: false, this: 'x1' }, { verb: 'eden:walk', has: false, gait: 'fly' }, { verb: 'eden:rise', has: false, seated: false }]) {
    const v = JSON.parse(r.move_check(JSON.stringify(i)));
    const can = canOf(v, true, i);
    assert.equal(can.can, 'no');
    assert.ok(words(can.detail) && !can.detail.includes('move.'), `${v.reason}: ${can.detail}`);
  }
  // soulsimulation/soulsimulation#12048: it is the asker's own place, not somebody else's; to name none doesn't help
  assert.equal(refusalWords({ reason: 'place-already-held' }), 'you have a place already (`look` says where); next: rise, then send it again');
  // A reason the client has no words for is still words: the reason and its detail spelled out, or the form's.
  assert.equal(refusalWords({ reason: 'too_far', need: 0, detail: { metres: 4 } }), 'too far: metres 4');
  assert.equal(refusalWords({ reason: 'not_now' }), 'the form: not now');
  assert.equal(refusalWords({ reason: 'bad_input', detail: { what: 'argument_missing', arg: 'seat' } }), 'it needs its seat argument');
});

test('the kind\'s own words for a need follow what is wrong, as the world says them', () => {
  const kind = { ...FEEDER, text: { full: 'the trough is "full" to the brim' },
    forms: { feed: { ...FEEDER.forms.feed, needs: [{ ...FEEDER.forms.feed.needs[0], says: 'full' }] } } };
  const v = judge(r.rules_decide, { verb: 'eden:feed', this: 'f1', form: 'feed' }, { kinds: { ...kinds, [kind.kind]: kind }, state: state({ fed: 2 }), asker: { sees: [] }, seen: SEEN_ALL });
  assert.equal(v.says, 'full'); // R2's, by its key
  assert.equal(canOf(v, true, { form: 'feed' }).detail, 'its fed is 2; it must be 0: "the trough is \'full\' to the brim"');
  // An entry with no text for the key: the key itself.
  assert.equal(refusalWords({ reason: 'field_differs', detail: { field: 'fed', found: 2, wanted: { is: 0 } }, says: 'full' }), 'its fed is 2; it must be 0: "full"');
});

test('a form the world starts that will be refused on the way is said, with its values as the world gives them', () => {
  const stops = { form: 'refill', in_s: 6, field: 'open', found: false, wanted: { is: true } };
  assert.equal(refusalWords({ reason: 'field_differs', detail: { field: 'fed', found: 2, wanted: { is: 0 }, changes: { stops } } }),
    'its fed is 2; it must be 0; the world\'s refill in 6 s will be refused: its open will be false then, and must be true');
  assert.equal(refusalWords({ reason: 'field_differs', detail: { field: 'gate', found: 'shut', wanted: { is: 'open' }, changes: { in_s: 2, to: 'open', met_in_s: 9, form: 'swing', stops: { ...stops, wanted: { at_least: 3 } } } }, fix: { form: 'push' } }),
    'its gate is shut; it must be open; its gate becomes open in 2 s, by the world\'s swing, and as needed in 9 s; the world\'s refill in 6 s will be refused: its open will be false then, and must be at least 3; next: push, or wait 9 s, then ask again');
  // A `stops` said only in part says no change at all, as the world's.
  assert.equal(refusalWords({ reason: 'field_differs', detail: { field: 'fed', found: 2, wanted: { is: 0 }, changes: { in_s: 2, to: 0, met_in_s: 2, stops: { form: 'refill' } } } }), 'its fed is 2; it must be 0');
});

test('hands, a Soul\'s own link and its own slot read as the world says them', () => {
  const me = (hands) => ({ actor: 'me', nodes: { me: { hands }, f1: { links: { rider: ['me'] }, slots: { seat_1: ['me'] } } } });
  assert.equal(refusalWords({ reason: 'no_free_hand', detail: { thing: 'f1', hands: 2 } }, { this: 'f1', state: me({ left: 'c1', right: null }) }), 'f1 takes 2 free hands; you have 1');
  assert.equal(refusalWords({ reason: 'no_free_hand', detail: { thing: 'f1' } }, { this: 'f1', state: me({ left: 'c1', right: 'c2' }) }), 'f1 takes a free hand; you have none');
  assert.equal(refusalWords({ reason: 'hand_not_empty' }), 'your hands must be empty');
  assert.equal(refusalWords({ reason: 'not_holding_kind', detail: { kind: 'eden:cup' } }), 'you hold no eden:cup');
  assert.equal(refusalWords({ reason: 'in_hand', detail: { node: 'b7' } }), 'it is in the hand of b7');
  assert.equal(refusalWords({ reason: 'not_held', detail: { thing: 'cup_1' } }), 'cup_1 is not in your hand');
  // A take that needs both hands, one full: put down first.
  assert.equal(refusalWords({ reason: 'hand_not_empty', fix: { step: 'take', thing: 'f1', kind: 'eden:crate' } }, { this: 'f1', state: me({ left: 'c1', right: null }), kinds: { 'eden:crate': { motion: { how: 'two_hands' } } } }),
    'your hands must be empty; next: put down what you hold, then pick_up f1');
  const link = { need: 'unlinked', link: 'rider', end: 'actor' };
  assert.equal(refusalWords({ reason: 'already_linked', detail: { link: 'rider' } }, { this: 'f1', need: link, state: me({}) }), 'you are already its rider');
  assert.equal(refusalWords({ reason: 'not_linked', detail: { link: 'rider' } }, { this: 'f1', need: { ...link, need: 'linked' }, state: me({}) }), 'you are not its rider');
  assert.equal(refusalWords({ reason: 'not_linked', detail: { link: 'place' } }, { this: 'f1', need: { need: 'state', link: 'place', field: 'rain_now', is: true }, state: me({}) }), 'it has no place in sight to read its rain now from');
  // soulsimulation/soulsimulation#9990: with the kind at hand, no act of which makes that link, another act is all there is.
  const rain = (forms) => refusalWords({ reason: 'not_linked', detail: { link: 'place' } }, { this: 'f1', need: { need: 'state', link: 'place', field: 'rain', at_least: 101 }, entry: { forms }, state: me({}) });
  const barrel = 'it has no place in sight to read its rain from';
  assert.equal(rain({ collect: { starts: 'act', effects: [] } }), `${barrel}; next: choose another act`);
  assert.equal(rain({ stand: { starts: 'act', effects: [{ change: 'link', link: 'place' }] } }), barrel);
  assert.equal(refusalWords({ reason: 'already_linked', detail: { link: 'rider' } }, { this: 'f1', state: me({}) }), 'you are already its rider');
  assert.equal(refusalWords({ reason: 'already_linked', detail: { link: 'rider' } }, { this: 'f1', state: { actor: 'me', nodes: { f1: { links: { rider: ['b2', 'b3'] } } } } }), 'its rider place is taken by b2, b3');
  // The Soul's own slot is taken by itself: no other place is its next step.
  assert.equal(refusalWords({ reason: 'slot_taken', detail: { node: 'f1', slot: 'seat_1' }, fix: { form: 'sit', args: { seat: 'seat_2' } } }, { this: 'f1', state: me({}) }), 'you are already in its seat_1');
  assert.equal(refusalWords({ reason: 'slot_taken', detail: { node: 'f1', slot: 'seat_2' }, fix: { form: 'sit', args: { seat: 'seat_3' } } }, { this: 'f1', state: me({}) }), 'its seat_2 is taken; next: sit with seat seat_3');
});

test('soulsimulation#9904: one who has what an act gives is not sent to the act that undoes it', () => {
  // A chest whose look in is a link alone, which `close` ends; `sort` does more; a table's own words name `leave`.
  const needs = (link, says) => [{ need: 'unlinked', link, end: 'actor', ...(says ? { says } : {}) }];
  const give = (link) => ({ change: 'link', link, from: 'actor', to: 'this' }), end = (link) => ({ change: 'unlink', link, from: 'actor', to: 'this' });
  const CHEST = { format: 'souls-entry/1', kind: 'r2:chest', owner: 'thing', state: { sorted: field(1, 'int') },
    links: { looker: { audience: { rule: 'everyone' } }, player: { audience: { rule: 'everyone' } } }, text: { again: 'to start afresh, leave, then sit in' },
    forms: { look_in: { who: 'anyone', starts: 'act', needs: needs('looker'), effects: [give('looker')] },
      sort: { who: 'anyone', starts: 'act', needs: needs('looker'), effects: [give('looker'), { change: 'set', field: 'sorted', by: 1 }] },
      close: { who: 'anyone', starts: 'act', needs: [], effects: [end('looker')] },
      sit_in: { who: 'anyone', starts: 'act', needs: needs('player', 'again'), effects: [give('player')] },
      leave: { who: 'anyone', starts: 'act', needs: [], effects: [end('player')] } } };
  const say = (form) => {
    const c = { verb: `r2:${form}`, this: 'c1', form };
    const v = judge(r.rules_decide, c, { kinds: { [CHEST.kind]: CHEST }, state: { actor: 'me', nodes: { me: {}, c1: { kind: CHEST.kind, fields: { sorted: 0 }, links: { looker: ['me'], player: ['me'] } } } }, asker: { sees: [] }, seen: SEEN_ALL });
    return [v.fix?.form, canOf(v, true, c).detail];
  };
  assert.deepEqual(say('look_in'), ['close', 'you are already its looker; next: choose another act']);
  assert.deepEqual(say('sort'), ['close', 'you are already its looker; next: close']);
  assert.deepEqual(say('sit_in'), ['leave', 'you are already its player: "to start afresh, leave, then sit in"; next: leave']);
});

test('#8435: a thing in another body\'s hand: a local not_held names its holder, as the world does, and no take is the next step', () => {
  // The copy's rows: cup c1 in body b7's hand (another Soul's), cup c2 on the table, this Soul's body b1.
  const rows = new Map([
    ['b1', { id: 'b1', kind: 'souls:body', soul: 's_me' }], ['b7', { id: 'b7', kind: 'souls:body', soul: 's_other' }],
    ['t1', { id: 't1', kind: 'eden:table' }],
    ['c1', { id: 'c1', kind: 'eden:cup', parent: 'b7' }], ['c2', { id: 'c2', kind: 'eden:cup', parent: 't1' }], ['c3', { id: 'c3', kind: 'eden:cup', parent: 'b1' }],
  ]);
  assert.deepEqual(['c1', 'c2', 'c3', 'nope'].map((t) => holderOf(rows, 'b1', t)), ['b7', null, null, null]);
  const kinds = { 'eden:cup': { kind: 'eden:cup', forms: { drink: { needs: [{ need: 'held_by_actor', thing: 'this' }] } } } };
  const state = { actor: 's_me', nodes: { s_me: { hands: { left: null, right: null } }, c1: { kind: 'eden:cup' }, c2: { kind: 'eden:cup' } } };
  const decide = (text) => { const { act } = JSON.parse(text); return JSON.stringify({ verdict: 'no', need: 0, reason: 'not_held', detail: { thing: act.this }, fix: { step: 'take', thing: act.this } }); };
  const ask = (id) => judge(decide, { verb: 'drink', this: id, form: 'drink' }, { kinds, state, asker: { sees: [] }, seen: new Set(['not_held']), holderOf: (t) => holderOf(rows, 'b1', t) }).words;
  assert.equal(ask('c1'), 'c1 is not in your hand: b7 holds it');
  assert.equal(ask('c2'), 'c2 is not in your hand; next: pick_up c2');
});

// soulsimulation/soulsimulation#8531: an amount the act moves, refused `no_room` or `not_enough`, says what the thing
// has or has room for, what the act asks, and the act that empties or refills it, or that none does (`needs::words`).
test('an amount refused says what it holds, what the act asks, and the act that empties or refills it', () => {
  const int = (n, max) => ({ n, type: 'int', unit: 'count', default: 0, min: 0, max, audience: { rule: 'everyone' } });
  const creel = { format: 'souls-entry/1', kind: 'r2:creel', owner: 'thing', state: { fish: int(1, 1) }, forms: {} };
  const select = { creel: { type: 'thing', select: { of: 'things', kind: 'r2:creel', in: 'here', anchor: 'me', order: 'nearest', rank: 1 } } };
  const pool = { format: 'souls-entry/1', kind: 'r2:pool', owner: 'thing', state: { fish: int(1, 3) },
    text: { creel_full: 'This creel already holds one fish.' },
    forms: {
      catch: { who: 'anyone', starts: 'act', takes: select, needs: [{ need: 'enough' }, { need: 'room', says: 'creel_full' }],
        effects: [{ change: 'transfer', field: 'fish', from: 'this', into: { arg: 'creel' }, amount: 1 }] },
      release: { who: 'anyone', starts: 'act', takes: select, needs: [{ need: 'enough' }, { need: 'room' }],
        effects: [{ change: 'transfer', field: 'fish', from: { arg: 'creel' }, into: 'this', amount: 1 }] } } };
  const press = { format: 'souls-entry/1', kind: 'r2:press', owner: 'thing', state: { cutter_uses: int(1, 4) }, forms: {} };
  const panel = { format: 'souls-entry/1', kind: 'r2:panel', owner: 'thing', state: { cutter_uses: int(1, 4) },
    forms: { bore: { who: 'anyone', starts: 'act', takes: { press: { type: 'thing' } }, needs: [{ need: 'enough' }],
      effects: [{ change: 'transfer', field: 'cutter_uses', from: { arg: 'press' }, into: 'this', amount: 1 }] } } };
  const kinds = { 'r2:creel': creel, 'r2:pool': pool, 'r2:press': press, 'r2:panel': panel };
  const nodes = { me: {}, p1: { kind: 'r2:pool', fields: { fish: 3 }, links: {} }, c1: { kind: 'r2:creel', fields: { fish: 1 }, links: {} },
    d1: { kind: 'r2:panel', fields: {}, links: {} }, x1: { kind: 'r2:press', fields: { cutter_uses: 0 }, links: {} } };
  const v = (thing, form, args) => judge(r.rules_decide, { verb: `r2:${form}`, this: thing, form, args }, { kinds, state: { actor: 'me', nodes }, asker: { sees: [] }, seen: new Set([...SEEN_ALL, 'not_enough']) });
  // the pool full and the creel full: each act that would empty the other is refused now, so neither is the way on
  const caught = v('p1', 'catch', { creel: 'c1' });
  assert.equal(caught.reason, 'no_room');
  assert.equal(caught.words, "c1's fish has room for 0; the act puts in 1: \"This creel already holds one fish.\"; next: find another like c1 with room for fish");
  assert.equal(v('p1', 'release', { creel: 'c1' }).words, 'its fish has room for 0; the act puts in 1; next: find another like it with room for fish');
  // the pool with room: release empties the creel and is not refused now
  nodes.p1.fields.fish = 2;
  assert.equal(v('p1', 'catch', { creel: 'c1' }).words, "c1's fish has room for 0; the act puts in 1: \"This creel already holds one fish.\"; next: release");
  nodes.p1.fields.fish = 3;
  const bored = v('d1', 'bore', { press: 'x1' });
  assert.equal(bored.reason, 'not_enough');
  assert.equal(bored.words, "x1's cutter uses is 0; the act takes 1, and no act the world's kinds offer refills it; next: find another like x1 that has cutter uses left");
  // a set to a value, and a set on the thing an argument names, are ways too
  press.forms.reset = { who: 'anyone', starts: 'act', effects: [{ change: 'set', field: 'cutter_uses', to: 4 }] };
  assert.equal(v('d1', 'bore', { press: 'x1' }).words, "x1's cutter uses is 0; the act takes 1; next: reset on x1");
  delete press.forms.reset;
  panel.forms.fit = { who: 'anyone', starts: 'act', takes: { press: { type: 'thing' } }, effects: [{ change: 'set', of: { arg: 'press' }, field: 'cutter_uses', by: 4 }] };
  assert.equal(v('d1', 'bore', { press: 'x1' }).words, "x1's cutter uses is 0; the act takes 1; next: fit");
});

// soulsimulation/soulsimulation#8531 (world PR soulsimulation/soulsimulation#8536): the cases of the world's fixture
// (worldd `tests/fixtures/needs-refusals.json`) on the kit's real kinds, said by the client as the world says them: a
// step refused now is no way out; with none of this thing's, another kind's act; with none, another thing like it.
test('#8531: an amount refused on real kinds reads as the world reads it, never naming a step refused now', () => {
  const dir = join(import.meta.dirname, '../../kit/share/content/kinds');
  const files = ['field/angling_pool', 'field/creel', 'food/marshmallow_fire', 'food/marshmallow_skewer', 'panel_drilling/camp_drill_press', 'panel_drilling/drilling_panel',
    'food/tea_caddy', 'games/chess_table', 'gathering/lecture', 'kitchen/pot', 'land/sand_garden', 'music/guitar', 'puzzles/abacus', 'seating/bench', 'seating/sofa',
    'storage/provision_rack', 'body/humanoid', 'water/pitcher', 'water/rain_collector'];
  const kinds = Object.fromEntries(files.map((f) => JSON.parse(readFileSync(join(dir, `${f}.json`), 'utf8'))).map((e) => [e.kind, e]));
  const hands = { hands: { left: null, right: null } };
  const pool = (fish) => ({ kind: 'eden:angling_pool', ...(fish === undefined ? {} : { fields: { fish } }) });
  const cases = [
    [{ this: 'd1', form: 'bore_cell_4', args: { press: 'p1' } }, { d1: { kind: 'eden:drilling_panel', fields: { cell_1: true, cell_2: true, cell_3: true } }, p1: { kind: 'eden:camp_drill_press', fields: { cutter_uses: 0 } }, b1: hands },
      "p1's cutter uses is 0; the act takes 1; next: fit_new_cutter on p1"],
    [{ this: 'a1', form: 'catch', args: { creel: 'c1' } }, { a1: pool(), c1: { kind: 'eden:creel', fields: { fish: 1 } }, b1: hands },
      "c1's fish has room for 0; the act puts in 1: \"This creel already holds one fish; release it before catching again.\"; next: find another like c1 with room for fish"],
    [{ this: 'a1', form: 'release', args: { creel: 'c1' } }, { a1: pool(), c1: { kind: 'eden:creel', fields: { fish: 1 } }, b1: hands },
      "its fish has room for 0; the act puts in 1: \"The pool's fish stock is already full.\"; next: find another like it with room for fish"],
    [{ this: 'a1', form: 'catch', args: { creel: 'c1' } }, { a1: pool(2), c1: { kind: 'eden:creel', fields: { fish: 1 } }, b1: hands },
      "c1's fish has room for 0; the act puts in 1: \"This creel already holds one fish; release it before catching again.\"; next: release"],
    [{ this: 'a1', form: 'release', args: { creel: 'c1' } }, { a1: pool(2), c1: { kind: 'eden:creel', fields: { fish: 0 } }, b1: hands },
      "c1's fish is 0; the act takes 1: \"Release needs one caught fish in the creel.\"; next: catch"],
    [{ this: 'm1', form: 'turn' }, { m1: { kind: 'eden:marshmallow_skewer', fields: { heat: 0, back: 0 } }, b1: { hands: { left: 'm1', right: null } } },
      "its heat is 0; the act takes 1: \"Toast the side facing the fire before turning the skewer.\"; next: toast, an act of eden:marshmallow_fire (find one)"],
  ];
  const seen = new Set([...SEEN_ALL, 'not_enough']);
  for (const [act, nodes, says] of cases) {
    const v = judge(r.rules_decide, { verb: act.form, ...act }, { kinds, state: { actor: 'b1', nodes }, asker: { sees: [] }, seen });
    assert.equal(v.verdict, 'no', JSON.stringify(act));
    assert.equal(v.words, says);
  }
});

// soulsimulation/soulsimulation#8531: the world's own cases of a way (worldd `needs::tests`, `i8531_a_set_to_a_value_or_on_an_argument_is_the_way`):
// a set to a value, a set on the thing an argument names, another kind's act, and the claim that none does only when
// every form was judged and none may.
test('#8531: a set to a value or on an argument is the way; another kind\'s act; none said only when every form was judged', () => {
  const kettle = { forms: {
    pour: { starts: 'act', effects: [{ change: 'transfer', field: 'water', from: 'this', into: 'this', into_field: 'spare', amount: 1 }] },
    fill: { starts: 'act', effects: [{ change: 'set', field: 'water', to: 4 }] },
    pour_out: { starts: 'act', effects: [{ change: 'set', field: 'water', to: 0 }] } } };
  const say = (entry, act, nodes, verdict, kinds) => refusalWords(verdict, { this: act.this, form: act.form, args: act.args, entry, state: { nodes }, kinds });
  const k1 = { k1: { kind: 't:kettle' } };
  assert.equal(say(kettle, { this: 'k1', form: 'pour' }, k1, { reason: 'not_enough', detail: { node: 'k1', field: 'water', has: 0, amount: 1 } }), 'its water is 0; the act takes 1; next: fill');
  assert.equal(say(kettle, { this: 'k1', form: 'pour' }, k1, { reason: 'no_room', detail: { node: 'k1', field: 'water', room: 0, amount: 1 } }), 'its water has room for 0; the act puts in 1; next: pour_out');
  const tap = { forms: {
    rinse: { starts: 'act', takes: { vessel: { type: 'thing' } }, effects: [{ change: 'transfer', field: 'water', from: { arg: 'vessel' }, into: 'this', amount: 1 }] },
    fill: { starts: 'act', takes: { vessel: { type: 'thing' } }, effects: [{ change: 'set', of: { arg: 'vessel' }, field: 'water', by: 2 }] } } };
  const act = { this: 't1', form: 'rinse', args: { vessel: 'v1' } }, nodes = { t1: { kind: 't:tap' }, v1: { kind: 't:jug' } };
  const short = { reason: 'not_enough', detail: { node: 'v1', field: 'water', has: 0, amount: 1 } };
  assert.equal(say(tap, act, nodes, short), "v1's water is 0; the act takes 1; next: fill");
  // nothing of these two things refills it, and the kinds are not known: another like it, with no claim that none does
  const dry = { forms: { rinse: { starts: 'act', effects: [] } } };
  assert.equal(say(dry, act, nodes, short), "v1's water is 0; the act takes 1; next: find another like v1 that has water left");
  // another kind's act that takes a jug by an argument refills it (a well's draw, the kinds it selects a list)
  const well = (jug) => ({ forms: { draw: { starts: 'act', takes: { into: { type: 'thing', select: { of: 'things', kind: [jug] } } },
    effects: [{ change: 'transfer', field: 'water', from: 'this', into: { arg: 'into' }, amount: 1 }] } } });
  assert.equal(say(dry, act, nodes, short, { 't:tap': { forms: {} }, 't:well': well('t:jug') }), "v1's water is 0; the act takes 1; next: draw, an act of t:well (find one)");
  // the kinds known and none of their acts refills a jug (the well's fills a pail): said, with the way on
  const known = { 't:jug': { forms: {} }, 't:well': well('t:pail') };
  assert.equal(say(dry, act, nodes, short, known), "v1's water is 0; the act takes 1, and no act the world's kinds offer refills it; next: find another like v1 that has water left");
  assert.equal(say(dry, act, nodes, { reason: 'no_room', detail: { node: 'v1', field: 'water', room: 0, amount: 1 } }, known),
    "v1's water has room for 0; the act puts in 1, and no act the world's kinds offer empties it; next: find another like v1 with room for water");
  // an act that may refill it in a way not judged (rain's rate, on a thing of any kind it takes): no claim that none does
  const rain = { 't:rain': { forms: { fall: { starts: 'timer', takes: { under: { type: 'thing' } }, effects: [{ change: 'set', of: { arg: 'under' }, field: 'water', rate: 1 }] } } } };
  assert.equal(say(dry, act, nodes, short, rain), "v1's water is 0; the act takes 1; next: find another like v1 that has water left");
});
