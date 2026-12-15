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

const lib = join(import.meta.dirname, '../../kit/lib');
const r = await import(pathToFileURL(join(lib, 'replica.js')).href);
r.initSync({ module: readFileSync(join(lib, 'replica_bg.wasm')) });

const field = (n, type) => ({ n, type, default: type === 'bool' ? false : 0, audience: { rule: 'everyone' } });
const FEEDER = { format: 'souls-entry/1', kind: 'r2:feeder', owner: 'thing', state: { fed: field(1, 'int'), open: field(2, 'bool') },
  forms: { feed: { who: 'anyone', starts: 'act', needs: [{ need: 'state', field: 'fed', is: 0 }], effects: [] },
    board: { who: 'anyone', starts: 'act', needs: [{ need: 'state', field: 'open', is: true }], effects: [] } } };
const kinds = { [FEEDER.kind]: FEEDER };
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
  assert.equal(refusalWords({ reason: 'already_linked', detail: { link: 'rider' } }), 'its rider place is taken');
  assert.equal(refusalWords({ reason: 'already_linked', detail: { link: 'rider', most_per: 1, on: ['b2'] } }), 'you are already its rider on 1 of these here: b2');
  assert.equal(refusalWords({ reason: 'slot_taken', detail: { slot: 'seat_1' } }), 'its seat_1 is taken');
  for (const i of [{ verb: 'eden:sit', has: false, this: 'x1' }, { verb: 'eden:walk', has: false, gait: 'fly' }, { verb: 'eden:rise', has: false, seated: false }]) {
    const v = JSON.parse(r.move_check(JSON.stringify(i)));
    const can = canOf(v, true, i);
    assert.equal(can.can, 'no');
    assert.ok(words(can.detail) && !can.detail.includes('move.'), `${v.reason}: ${can.detail}`);
  }
  // A reason the client has no words for is still words: the reason and its detail spelled out.
  assert.equal(refusalWords({ reason: 'not_held', detail: { thing: 'cup_1' } }), 'not held: thing cup_1');
});
