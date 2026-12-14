// soulsimulation/soulsimulation#8184: the local check says when the world itself changes a state an act needs, from the
// timers the stream set and a ride's seats' courses, and the way out is a wait. The carousel and the planter are the
// shared cases' (`packages/form-rules/cases/changes_over_time.json`), on the kit's own kinds and library.
//   node --test src/check/changes.test.mjs

import { strict as assert } from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { KIT } from '../../tools/kit.mjs';
import { judge } from './check.mjs';
import { changedInTime, deferred, keepTimers, timersOf, tripEndsAt, waitTry, withChanges } from './changes.mjs';

const lib = join(KIT, 'lib');
let decide = null;
if (existsSync(join(lib, 'replica_bg.wasm'))) {
  const r = await import(pathToFileURL(join(lib, 'replica.js')).href);
  r.initSync({ module: readFileSync(join(lib, 'replica_bg.wasm')) });
  decide = r.rules_decide;
}
const entry = (path) => JSON.parse(readFileSync(join(KIT, 'share/content/kinds', path), 'utf8'));
const [carousel, planter, humanoid] = ['rides/carousel.json', 'garden/planter.json', 'body/humanoid.json'].map(entry);
const kinds = Object.fromEntries([carousel, planter, humanoid].map((e) => [e.kind, e]));
const NOW = 1_000_000_000;
const stateOf = (thing) => ({
  actor: 'b1', nodes: { room: { loose: ['b1', 't1'] }, t1: thing, b1: { kind: humanoid.kind, hands: { left: null, right: null }, effector_mm: [0, 1000, 0] } },
  moves: { press: { reach_mm: 600 }, steer: { reach_mm: 600 } },
});
const ask = (form, args, state) => judge(decide, { verb: form, this: 't1', form, args }, { kinds, state, asker: { sees: ['public'] } });
const ID = (n) => [Uint8Array.from({ length: 16 }, () => 0xab), n];
const timer = (node, set) => new Map([[1, 9], [6, ID(node)], [11, set]]);

test('#8184: carousel board while under way is refused on the copy with when its trip ends, and the try waits for it', { skip: decide ? false : 'no kit library' }, () => {
  const held = new Map(), state = withChanges(stateOf({ kind: carousel.kind, fields: { under_way: 1 } }), ['t1'], { held, coursesOf: () => 'the courses', courseAt: null, now: NOW });
  // Its trip end is the seats' courses' (`tripEndsAt`, below); here the one the shared case states.
  state.nodes.t1.trip_ends_us = 1_142_500_000;
  const v = ask('board', { seat: 'horse_1' }, state);
  assert.equal(v.verdict, 'no', JSON.stringify(v));
  assert.equal(v.reason, 'field_differs');
  assert.deepEqual(v.detail.changes, { trip_end: true, to: false, in_s: 143, met_in_s: 143 });
  assert.equal(waitTry(v.detail, 'board:t1'), "plan 'wait 145s' 'act board:t1'");
});

test('#8184: planter pick while it sprouts says when it next grows and when it fruits, from the timer the stream set', { skip: decide ? false : 'no kit library' }, () => {
  // As `keepTimers` holds the stream's timer record (below): its node, due time and name.
  const held = new Map([['tm1', { node: 't1', due: 4_600_000_000, name: 'eden:leaf' }]]);
  const state = withChanges(stateOf({ kind: planter.kind, fields: { stage: 'sprout' } }), ['t1'], { held, coursesOf: () => null, courseAt: null, now: NOW });
  assert.deepEqual(state.nodes.t1.timers, [{ id: 'tm1', form: 'leaf', due_us: 4_600_000_000 }]);
  const v = ask('pick', { basket: 'k1' }, state);
  assert.equal(v.reason, 'field_differs', JSON.stringify(v));
  assert.deepEqual(v.detail.changes, { form: 'leaf', to: 'leafy', in_s: 3600, met_in_s: 176400 });
  assert.equal(waitTry(v.detail, 'pick:t1'), "plan 'wait 176402s' 'act pick:t1'");
});

test('#8184: with no time the copy knows, a field the world changes in time is the world\'s to answer, never refused here', { skip: decide ? false : 'no kit library' }, () => {
  const now = withChanges(stateOf({ kind: carousel.kind, fields: { under_way: 1 } }), ['t1'], { held: new Map(), coursesOf: () => null, courseAt: null, now: NOW });
  assert.deepEqual(ask('board', { seat: 'horse_1' }, now), { verdict: 'unknown', why: 'not-seen:changes-in-time' });
  assert.deepEqual(ask('pick', { basket: 'k1' }, stateOf({ kind: planter.kind, fields: { stage: 'sprout' } })), { verdict: 'unknown', why: 'not-seen:changes-in-time' });
});

test('#8184: the stream\'s timer records set and clear a thing\'s timers; one long past due is let go', () => {
  const held = new Map();
  keepTimers(held, timer(1, [new Map([[1, 1], [2, ID(2)], [3, NOW + 5_000_000], [4, 'eden:restock']]), new Map([[1, 1], [2, ID(3)], [3, NOW - 60_000_000], [4, 'eden:fade']])]));
  const [node] = new Set([...held.values()].map((t) => t.node));
  assert.equal(held.size, 2);
  assert.deepEqual(timersOf(held, node, NOW).map((t) => [t.form, t.due_us]), [['restock', NOW + 5_000_000]]);
  assert.equal(held.size, 1, 'the one long past due is let go');
  keepTimers(held, timer(1, [new Map([[1, 2], [2, ID(2)]])]));
  assert.deepEqual(timersOf(held, node, NOW), []);
  keepTimers(held, new Map([[1, 9], [6, ID(1)], [7, []]]));
  assert.equal(held.size, 0, 'an entry with no timer records changes none');
});

test('#8184: a ride\'s trip ends when its last moving seat next stands still', () => {
  // A seat course still from 20 s on, another from 50 s on (`courseAt` gives a velocity in places 3 to 5).
  const courseAt = (field, t) => { const stillFrom = field.length > 3 ? 50e6 : 20e6; const v = Number(t) - NOW >= stillFrom ? 0 : 1; return [0, 0, 0, v, 0, 0]; };
  const courses = new Map([[1, [1]], [2, [1, 2, 3, 4]]]);
  const at = tripEndsAt(courses, { courseAt, now: NOW });
  assert.ok(Math.abs(at - (NOW + 50e6)) <= 100_000, String(at - NOW));
  assert.equal(tripEndsAt(new Map([[1, [1]]]), { courseAt: () => [0, 0, 0, 0, 0, 0], now: NOW }), NOW, 'every seat stands still: it ends now');
  assert.equal(tripEndsAt(null, { courseAt, now: NOW }), null);
  assert.equal(tripEndsAt(courses, { courseAt: () => [0, 0, 0, 1, 0, 0], now: NOW }), null, 'no stop in view');
});

test('#8184: the try waits only for a change that meets the need, from R2\'s detail or the world\'s words', () => {
  assert.equal(waitTry({ changes: { form: 'sprout', to: 'sprout', in_s: 60 } }, 'sow:t1'), null, 'a change that never meets it');
  assert.equal(waitTry({ field: 'x' }, 'sow:t1'), null);
  const words = 'need 0 (state) {"field":"under_way","found":true,"wanted":{"is":false},"changes":{"trip_end":true,"to":false,"in_s":5,"met_in_s":5}}; its under way becomes false in 5 s, when its trip ends; next: wait 5 s, then ask again';
  assert.equal(waitTry(words, 'board:t1'), "plan 'wait 7s' 'act board:t1'");
  assert.equal(waitTry('need 0 (state) {"field":"stage"}', 'pick:t1'), null);
});

test('#8184: what the world changes in time is read from the entry alone: its timer forms and its ride\'s start', () => {
  assert.equal(changedInTime(carousel, 'under_way'), true);
  assert.equal(changedInTime(planter, 'stage'), true);
  assert.equal(changedInTime(humanoid, 'stage'), false);
  const refused = { verdict: 'no', reason: 'field_differs', detail: { field: 'under_way' }, fix: null };
  assert.equal(deferred(refused, carousel), true);
  assert.equal(deferred({ ...refused, fix: { form: 'stop' } }, carousel), false, 'a fix is a way out the copy names');
  assert.equal(deferred({ ...refused, detail: { field: 'under_way', changes: { in_s: 1 } } }, carousel), false);
});
