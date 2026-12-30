// soulsimulation/soulsimulation#8184: the local check says when the world itself changes a state an act needs, from the
// timers the stream set and a ride's seats' courses, and the way out is a wait. The carousel and the planter are the
// shared cases' (`packages/form-rules/cases/changes_over_time.json`), on the kit's own kinds and library.
//   node --test src/check/changes.test.mjs

import { strict as assert } from 'node:assert';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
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
const [carousel, cableCar, planter, humanoid] = ['rides/carousel.json', 'rides/cable_car.json', 'garden/planter.json', 'body/humanoid.json'].map(entry);
const kinds = Object.fromEntries([carousel, cableCar, planter, humanoid].map((e) => [e.kind, e]));
const NOW = 1_000_000_000;
const stateOf = (thing) => ({
  actor: 'b1', nodes: { room: { loose: ['b1', 't1'] }, t1: thing, b1: { kind: humanoid.kind, hands: { left: null, right: null }, effector_mm: [0, 1000, 0] } },
  moves: { press: { reach_mm: 600 }, steer: { reach_mm: 600 } },
});
const ask = (form, args, state) => judge(decide, { verb: form, this: 't1', form, args }, { kinds, state, asker: { sees: ['public'] } });
const ID = (n) => [Uint8Array.from({ length: 16 }, () => 0xab), n];
const timer = (node, set) => new Map([[1, 9], [6, ID(node)], [11, set]]);

// The shared cases, as the copy holds what they state: each timer as the stream's records leave it (`keepTimers`, in no
// order of its own), read back by `withChanges`; a ride's trip end as its seats' courses give it (`tripEndsAt`, below),
// here the one the case states. Cases on a kind the kit does not ship (the form rules' own test kinds) are the world's.
const shared = JSON.parse(readFileSync(join(KIT, 'share/packages/form-rules/cases/changes_over_time.json'), 'utf8')).cases;
const shipped = {};
(function walk(dir) {
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, f.name);
    if (f.isDirectory()) walk(p);
    else if (f.name.endsWith('.json')) {
      const e = JSON.parse(readFileSync(p, 'utf8'));
      if (typeof e.kind === 'string') shipped[e.kind] = e;
    }
  }
})(join(KIT, 'share/content/kinds'));
const known = shared.filter((c) => Object.values(c.state.nodes).every((n) => !n.kind || shipped[n.kind]));

test('#8184: the shared cases of a state the world changes in time are answered on the copy as the world answers them', { skip: decide ? false : 'no kit library' }, () => {
  // 15 until kit 2.54: the big wheel may be boarded under way since kit 2.55, so its case is gone (soulsimulation/soulsimulation#11859)
  assert.ok(known.length >= 14, `the shared cases on shipped kinds: ${known.length} of ${shared.length}`);
  let deferredCases = 0;
  for (const c of known) {
    const t1 = c.state.nodes[c.act.this];
    const held = new Map();
    for (const t of [...(t1.timers ?? [])].reverse()) held.set(t.id, { node: c.act.this, due: t.due_us, name: `eden:${t.form}` });
    const bare = { ...t1 };
    delete bare.timers;
    delete bare.trip_ends_us;
    const state = withChanges({ ...c.state, nodes: { ...c.state.nodes, [c.act.this]: bare } }, [c.act.this], { held, coursesOf: () => null, courseAt: null, now: c.state.now_us });
    if (t1.trip_ends_us !== undefined) state.nodes[c.act.this].trip_ends_us = t1.trip_ends_us;
    assert.deepEqual(state.nodes[c.act.this].timers, t1.timers ?? [], `${c.name}: the timers, in the world's order`);
    const kinds = Object.fromEntries(Object.values(c.state.nodes).filter((n) => n.kind).map((n) => [n.kind, shipped[n.kind]]));
    const v = judge(decide, { verb: c.act.form, ...c.act }, { kinds, state, asker: c.asker });
    // No time said: the copy may hold too few timers to know, so the world answers it (`deferred`).
    if (v.verdict === 'unknown' && v.why === 'not-seen:changes-in-time' && !c.expect.detail?.changes && c.expect.reason === 'field_differs') { deferredCases++; continue; }
    for (const k of ['verdict', 'reason', 'need', 'detail', 'fix']) if (k in c.expect) assert.deepEqual(v[k], c.expect[k], `${c.name}: ${k} ${JSON.stringify(v)}`);
    const met = c.expect.detail?.changes?.met_in_s;
    assert.equal(waitTry(v.detail, `${c.act.form}:t1`), Number.isInteger(met) ? `plan 'wait ${met + 2}s' 'act ${c.act.form}:t1'` : null, c.name);
  }
  assert.ok(deferredCases < known.length / 2, `most are answered on the copy: ${deferredCases} deferred`);
  console.log(`#8184 shared cases: ${known.length} of ${shared.length} on shipped kinds, ${deferredCases} left to the world`);
});

test('#8184: with no time the copy knows, a field the world changes in time is the world\'s to answer, never refused here', { skip: decide ? false : 'no kit library' }, () => {
  const now = withChanges(stateOf({ kind: cableCar.kind, fields: { under_way: 1 } }), ['t1'], { held: new Map(), coursesOf: () => null, courseAt: null, now: NOW });
  assert.deepEqual(ask('board', { seat: 'red_cabin' }, now), { verdict: 'unknown', why: 'not-seen:changes-in-time' });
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

test('#8184: a ride\'s trip ends when every seat next stands still together, after one has moved', () => {
  // A seat course still from 20 s on, another from 50 s on (`courseAt` gives a velocity in places 3 to 5).
  const courseAt = (field, t) => { const stillFrom = field.length > 3 ? 50e6 : 20e6; const v = Number(t) - NOW >= stillFrom ? 0 : 1; return [0, 0, 0, v, 0, 0]; };
  const courses = new Map([[1, [1]], [2, [1, 2, 3, 4]]]);
  const at = tripEndsAt(courses, { courseAt, now: NOW });
  assert.ok(Math.abs(at - (NOW + 50e6)) <= 100_000, String(at - NOW));
  assert.equal(tripEndsAt(new Map([[1, [1]]]), { courseAt: () => [0, 0, 0, 0, 0, 0], now: NOW }), null, 'every seat stands and none ever leaves: no end in view');
  assert.equal(tripEndsAt(null, { courseAt, now: NOW }), null);
  assert.equal(tripEndsAt(courses, { courseAt: () => [0, 0, 0, 1, 0, 0], now: NOW }), null, 'no stop in view');
  // soulsimulation/soulsimulation#8184: under way and standing at its stop (a carousel, a locomotive between trips):
  // not an end now, again and again, but the next trip's: off at 30 s, every seat back at 90 s
  const waiting = (field, t) => { const s = (Number(t) - NOW) / 1e6, v = s > 30 && s < (field.length > 3 ? 90 : 75) ? 1 : 0; return [0, 0, 0, v, 0, 0]; };
  const next = tripEndsAt(courses, { courseAt: waiting, now: NOW });
  assert.ok(Math.abs(next - (NOW + 90e6)) <= 100_000, String(next - NOW));
  // a seat that stands first and leaves again before the other arrives: the end is when both stand at once
  const outOfStep = (field, t) => { const s = (Number(t) - NOW) / 1e6, v = field.length > 3 ? (s < 50 ? 1 : 0) : (s < 20 || (s > 40 && s < 70) ? 1 : 0); return [0, 0, 0, v, 0, 0]; };
  const both = tripEndsAt(courses, { courseAt: outOfStep, now: NOW });
  assert.ok(Math.abs(both - (NOW + 70e6)) <= 100_000, String(both - NOW));
});

test('#8184: the try waits only for a change that meets the need, from R2\'s detail or the world\'s words', () => {
  assert.equal(waitTry({ changes: { form: 'sprout', to: 'sprout', in_s: 60 } }, 'sow:t1'), null, 'a change that never meets it');
  assert.equal(waitTry({ changes: { stops: { form: 'sprout', in_s: 86400, field: 'water', found: 0, wanted: { at_least: 1360000 } } } }, 'pick:t1'), null, 'a change the world will refuse');
  assert.equal(waitTry({ field: 'x' }, 'sow:t1'), null);
  // The world's own words, from a served refusal (worldd acts `a_refused_state_need_says_when_the_worlds_own_timer_changes_it`).
  const served = "it is ringing; it must not be; its ringing becomes false in 2 s, by the world's fade; next: hush, or wait 2 s, then ask again";
  assert.equal(waitTry(served, 'strike:r1'), "plan 'wait 4s' 'act strike:r1'");
  assert.equal(waitTry("its under way becomes leafy in 3600 s, by the world's leaf, and as needed in 176400 s; next: wait 176400 s, then ask again", 'pick:t1'), "plan 'wait 176402s' 'act pick:t1'");
  assert.equal(waitTry("its stage becomes sprout in 60 s, by the world's sprout, which is not as needed", 'sow:t1'), null);
  assert.equal(waitTry("the world's sprout in 86400 s will be refused: its water will be 0 then, and must be at least 1360000", 'pick:t1'), null);
  assert.equal(waitTry('need 0 (state) {"field":"under_way","changes":{"in_s":5,"met_in_s":5}}', 'board:t1'), null, 'JSON is no longer read');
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
