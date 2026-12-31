// #5375 (T5 of #5269): `look`'s `to_join`, `join <id> [place|any]` and `carry open <load> --to <bay> <slot>`, read from
// copy rows and the kind entries as the daemon holds them, and their steps driven against a recorded daemon.
import { strict as assert } from 'node:assert';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { encode } from 'cborg';
import { commandOf, shortJoin } from '../brief/brief.mjs';
import { SEEN_HELD, judge } from '../check/check.mjs';
import { stateOf } from '../check/state.mjs';
import { actWords, argDefault, argDefaults, offersOf, useCommand } from '../check/offers.mjs';
import { arrivesBy, requestOf } from '../cli/souls.mjs';
import { ACT_WAIT_LONGEST_MS, ACT_WAIT_MS, joinStepMs } from '../cli/act-wait.mjs';
import { carryIntents, nextStep, placer } from '../carry/carry.mjs';
/** The strangers' rule for the command in a line (tools/playtest/arena/new-engine/strangers-policy.mjs `commandIn`): its
 *  last backquoted span, else the words after its last ": "; none with a placeholder or a choice. */
const commandIn = (line) => {
  const q = [...String(line).matchAll(/`([^`]+)`/g)].map((m) => m[1].trim()), t = String(line);
  const cmd = q.length ? q.at(-1) : t.includes(': ') ? t.slice(t.lastIndexOf(': ') + 2).trim() : null;
  return cmd && !/[<>|]/.test(cmd) && /^[a-z][a-z-]*( |$)/.test(cmd) ? cmd : null;
};
import { slotsCard } from './members.mjs';
import { lagging } from './line.mjs';
import { notOffered } from '../check/wrong-form.mjs';
import { ARRIVE_M, buildAt, buildOf, takeDownLine, takeDownOf, NOBODY_BUILDS, opensBuild, floorLines, HOLD_WAIT, useReach, WORLD_RUN_NEXT, arrivedNext, awakeText, gatheringHere, gatheringStep, roleThingsNear, busyIn, joinOfAct, openPlaces, placesText, talkText, thingName, unheard, usesNear, usesText, fieldIs, leaveStatus, worldRunIn, worldRunLine, worldRunNext, crewLoad, fillsLast, floorLink, joinNamed, joinPlan, joinSteps, memberNext, openNear, openSteps, requiredRoles, rolesOf, spaceOf, toJoinLines, wantedNear } from './join.mjs';

const ROOT = join(import.meta.dirname, '../../kit/share/content/kinds');
const read = (f) => JSON.parse(readFileSync(join(ROOT, 'construction', `${f}.json`), 'utf8'));
const kinds = Object.fromEntries(['carry', 'rack_beam', 'rack_upright', 'rack_bay', 'frame_stand'].map((f) => { const e = read(f); return [e.kind, e]; }));
const id = (n) => `${'ab'.repeat(16)}-${n}`;
const DANCE = 'eden:dance_together';
// What the world serves of each kind (`souls-activities/1`): its roles in order, with how many places each has.
const served = { format: 'souls-activities/1', activities: [
  { kind: 'mars:carry', name: 'mars:carry_activity@1220aa', word: 'carry', roles: [{ role: 'mars:front', most: 1 }, { role: 'mars:back', most: 1 }, { role: 'mars:side', most: 4 }] },
  { kind: DANCE, name: `${DANCE}_activity@1220bb`, word: 'dance-together', roles: [{ role: 'eden:lead', most: 1 }, { role: 'eden:partner', most: 7 }] },
] };
const [ground, ada, bo, cy, me, frame, frame2, bay, stand, crew, dance, mineCrew] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(id);
const body = (n, name, x, z, soul = id(100 + n)) => [id(n), { id: id(n), name, kind: 'souls:body', soul, parent: ground, pos: [x * 1e6, 0, z * 1e6] }];
const rowsOf = (more = []) => new Map([
  [ground, { id: ground, kind: 'eden:ground', name: 'ground', parent: null }],
  body(2, 'Ada', 0, 0), body(3, 'Bo', 3, 0), body(4, 'Cy', 30, 0), body(5, 'Me', 6, 0, id(99)),
  [stand, { id: stand, name: 'frame stand', kind: 'mars:frame_stand', parent: ground, pos: [0, 0, 2e6] }],
  [frame, { id: frame, name: 'rack frame 1', kind: 'mars:rack_upright', parent: stand, pos: [0, 0, 0] }],
  [frame2, { id: frame2, name: 'rack frame 2', kind: 'mars:rack_upright', parent: ground, pos: [20e6, 0, 0] }],
  [bay, Object.defineProperty({ id: bay, name: 'rack bay', kind: 'mars:rack_bay', parent: ground, pos: [10e6, 0, 10e6] }, 'waits',
    { value: new Map([[1, []], [2, []], [3, [1, 2]], [4, [1, 2]], [5, [1, 2]], [6, [1, 2]]]) })],
  ...more,
]);
const mine = [id(99), me];
const entryOf = (r) => (r ? kinds[r.entry ?? r.kind] : null);
const metresOf = (rows) => (k) => { const r = rows.get(k), m = rows.get(me); return r?.pos ? Math.hypot(r.pos[0] - m.pos[0], r.pos[2] - m.pos[2]) / 1e6 : undefined; };
const atOf = (rows) => placer(rows, () => null, entryOf);
const withGoal = (row, g) => Object.defineProperty(row, 'goal', { value: g });

test('T5.1: look lists each open activity near with its exact join, and each wanted step with its exact carry open', () => {
  const rows = rowsOf([
    [crew, withGoal({ id: crew, name: 'carry 10', kind: 'mars:carry_activity', parent: ground, started: false, members: [{ role: 'mars:front', body: ada, soul: id(102) }] }, { bay, slot: 1 })],
    [dance, { id: dance, name: 'dance', kind: `${DANCE}_activity`, parent: ground, started: true, members: [{ role: 'eden:lead', body: bo, soul: id(103) }] }],
  ]);
  const metres = metresOf(rows), open = openNear(rows, { served, kinds, mine, metres, entryOf });
  assert.deepEqual(open.map((a) => a.id), [dance, crew], 'nearest first');
  const cards = [{ row: rows.get(bay), entry: kinds['mars:rack_bay'], card: slotsCard(rows, rows.get(bay), kinds['mars:rack_bay'], () => null, (k) => kinds[k]) }];
  const wanted = wantedNear(rows, cards, { metres, entryOf, kinds });
  const lines = toJoinLines(open, wanted, { nameOf: (k) => rows.get(k)?.name ?? k });
  assert.deepEqual(lines, [
    `Bo's dance-together (${dance}, 3 m, started) has free places: partner (7): \`join ${dance}\``,
    `Ada opened a carry crew to bring a rack upright to "rack bay", slot upright_a (${crew}, 6 m, 1 of 2 hands); free places: back, side (4): \`join ${crew}\``,
    // E303: the bay's count line; upright_a has a crew bringing it, so upright_b is the place listed, with the frame
    // nearest that fits.
    `"rack bay" (${bay}, 11 m): 0 of 6 places filled, 1 being brought, 1 more can be filled now: \`look ${bay}\``,
    `upright_b of "rack bay": a rack upright, 2 hands, a loose one 6 m away (${frame}): \`carry open ${frame} --to ${bay} upright_b\``,
  ]);
  // The frame an open crew is for is not offered to a second crew.
  assert.deepEqual(wantedNear(rows, cards, { metres, entryOf, kinds, claimed: new Set([frame]) }).flatMap((w) => w.places.map((p) => p.part.id)), [frame2]);
  // A crew this Soul is in, one whose load is up, or one with all the hands its load takes is not listed.
  const full = rowsOf([[crew, { id: crew, kind: 'mars:carry_activity', parent: ground, members: [{ role: 'mars:front', body: ada }, { role: 'mars:back', body: bo }] }],
    [frame, { id: frame, name: 'rack frame 1', kind: 'mars:rack_upright', parent: crew }]]);
  assert.deepEqual(openNear(full, { served, kinds, mine, metres: metresOf(full), entryOf }), []);
  const inIt = rowsOf([[crew, { id: crew, kind: 'mars:carry_activity', parent: ground, members: [{ role: 'mars:front', body: me }] }]]);
  assert.deepEqual(openNear(inIt, { served, kinds, mine, metres: metresOf(inIt), entryOf }), []);
  assert.equal(busyIn(inIt, mine)?.id, crew, 'and the daemon lists nothing to join while it is in one');
  // A slot the world says waits on others is no wanted step; a bay with no slot that can be filled now lists no place.
  const waiting = rowsOf();
  waiting.get(bay).waits.set(1, [3]).set(2, [3]);
  const card = slotsCard(waiting, waiting.get(bay), kinds['mars:rack_bay'], () => null, (k) => kinds[k]);
  assert.deepEqual(wantedNear(waiting, [{ row: waiting.get(bay), entry: kinds['mars:rack_bay'], card }], { metres: metresOf(waiting), entryOf, kinds }).map((w) => [w.now, w.places]), [[0, []]]);
  // Each line's command is the one the strangers' policy runs: no placeholder, no choice, at most 12 words.
  for (const l of lines) assert.match(l, /: `(join|carry open|look) [^`<>|]+`$/);
});

test('T5.2: join plans the place, by its plain name or any, and where to walk; its refusals name the free places', () => {
  const rows = rowsOf([[crew, withGoal({ id: crew, kind: 'mars:carry_activity', parent: ground, started: false, members: [{ role: 'mars:front', body: ada, soul: id(102) }] }, { bay, slot: 1 })],
    [dance, { id: dance, kind: `${DANCE}_activity`, parent: ground, started: true, members: [{ role: 'eden:lead', body: cy, soul: id(104) }] }]]);
  const ctx = { served, mine, me, at: atOf(rows), entryOf, kinds };
  // A crew: the first free place in the kind's order, at the end of the load its opener stands at (the goal's part).
  assert.deepEqual(joinPlan(rows, { activity: crew }, ctx), { activity: crew, word: 'carry', role: 'mars:back', place: 'back', crew: true, load: frame, walk: { carry: { thing: frame, end: 'back' } } });
  assert.deepEqual(joinPlan(rows, { activity: crew, place: 'side' }, ctx).walk, { carry: { thing: frame, end: 'side1' } });
  assert.deepEqual(joinPlan(rows, { activity: crew, place: 'front' }, ctx), { code: 'role-taken', detail: 'front by Ada; free: back, side (4)' });
  assert.equal(joinPlan(rows, { activity: crew, place: 'top' }, ctx).code, 'role-unknown');
  const two = rowsOf([[crew, withGoal({ id: crew, kind: 'mars:carry_activity', parent: ground, members: [{ role: 'mars:front', body: ada }, { role: 'mars:back', body: bo }] }, { bay, slot: 1 })]]);
  assert.equal(joinPlan(two, { activity: crew }, { ...ctx, at: atOf(two) }).code, 'carry-crew-full', 'a frame takes two');
  // Set down, its goal is cleared: the frame its opener stands at still says it takes two.
  const down = rowsOf([[crew, { id: crew, kind: 'mars:carry_activity', parent: ground, members: [{ role: 'mars:front', body: ada }, { role: 'mars:back', body: bo }] }]]);
  assert.equal(joinPlan(down, { activity: crew }, { ...ctx, at: atOf(down) }).code, 'carry-crew-full');
  assert.deepEqual(openNear(down, { served, kinds, mine, metres: metresOf(down), entryOf, at: atOf(down) }), []);
  // Another activity: beside its opener, 1 m short of it, the world walking the joiner to its stand.
  const d = joinPlan(rows, { activity: dance, place: 'any' }, ctx);
  assert.deepEqual({ ...d, walk: d.walk.point.map((v) => Math.round(v / 1e3)) }, { activity: dance, word: 'dance-together', role: 'eden:partner', place: 'partner', crew: false, walk: [29000, 0] });
  assert.equal(joinPlan(rows, { activity: id(77) }, ctx).code, 'activity-missing');
  assert.equal(joinPlan(rowsOf([[crew, { id: crew, kind: 'mars:carry_activity', parent: ground, members: [{ role: 'mars:front', body: me }] }]]), { activity: crew }, ctx).code, 'already-member');
  // soulsimulation/soulsimulation#11742: while its leave of it stands, a join says so, and how to take the leave back
  for (const [open, said] of [[null, `you are in ${crew} already`], [{ sequence: 7 }, `you are still in ${crew}, and your leave of it is open. To stay in it, take the leave back: \`stop 7\``], [{ sequence: 7, why: 'you hold a beam' }, `you are still in ${crew}, and your leave of it is open: it waits: you hold a beam. To stay in it, take the leave back: \`stop 7\``]]) {
    assert.deepEqual(joinPlan(rowsOf([[crew, { id: crew, kind: 'mars:carry_activity', parent: ground, members: [{ role: 'mars:front', body: me }] }]]), { activity: crew }, { ...ctx, leaveOpen: (x) => (x === crew ? open : null) }), { code: 'already-member', detail: said });
  }
  // In one activity already (its own crew), it joins no other.
  const busy = rowsOf([[crew, { id: crew, kind: 'mars:carry_activity', parent: ground, members: [{ role: 'mars:front', body: ada }] }],
    [mineCrew, { id: mineCrew, kind: 'mars:carry_activity', parent: ground, members: [{ role: 'mars:front', body: me }] }]]);
  assert.deepEqual(joinPlan(busy, { activity: crew }, ctx), { code: 'join-already-in', detail: `you are in carry (${mineCrew}): finish it, or leave it first (leave ${mineCrew})` });
  // The join that fills the last required place starts it.
  const required = requiredRoles(kinds['mars:carry'], 'mars');
  assert.deepEqual(required, ['mars:front', 'mars:back']);
  assert.equal(fillsLast({ members: [{ role: 'mars:front' }] }, required), false);
  assert.equal(fillsLast({ members: [{ role: 'mars:front' }, { role: 'mars:back' }] }, required), true);
  assert.equal(fillsLast({ started: true, members: [{ role: 'mars:front' }, { role: 'mars:back' }] }, required), false);
});

/** A recorded daemon: each request kept, answered by `reply(request)`. */
const recorder = (reply) => { const asked = []; const ask = async (r) => { asked.push(r); return reply(r); }; return { asked, ask, end: ask }; };

test('T5.2, T5.5: join walks to the place, joins and starts it in one call, then holds wait; a taken any is asked once more', async () => {
  const plan = { ok: true, activity: crew, word: 'carry', role: 'mars:back', place: 'back', walk: { carry: { thing: frame, end: 'back' } } };
  const d = recorder((r) => (r.step === 'plan' ? plan : r.step === 'start' ? { ok: true, phase: 'done', sequence: 9 } : { ok: true, phase: 'done', sequence: 8 }));
  const a = await joinSteps(d.ask, { activity: crew }, d.end);
  assert.deepEqual(d.asked, [{ op: 'join', step: 'plan', activity: crew }, { op: 'carry', do: 'grip', thing: frame, end: 'back' },
    { op: 'join', step: 'take', activity: crew, role: 'mars:back' }, { op: 'join', step: 'start', activity: crew }]);
  assert.deepEqual(a, { ok: true, joined: crew, word: 'carry', place: 'back', started: true, next: HOLD_WAIT });
  // `next` is a command the strangers' policy runs: `wait`.
  assert.match(a.next, /`wait`/);
  let takes = 0;
  const raced = recorder((r) => (r.step === 'plan' ? (r.place === 'any' ? { ...plan, role: 'mars:side', place: 'side' } : plan)
    : r.step === 'take' ? (takes++ ? { ok: true } : { ok: false, code: 'role-taken', detail: 'mars:back by x; free: mars:side (4)' }) : r.step === 'start' ? { ok: true, start: false } : { ok: true }));
  const b = await joinSteps(raced.ask, { activity: crew }, raced.end);
  assert.equal(b.place, 'side');
  assert.equal(b.started, undefined, 'not this join that starts it');
  // T5.4: refused, nothing is joined and the answer says the activity is as it was.
  const no = recorder((r) => (r.step === 'plan' ? plan : r.op === 'carry' ? { ok: true } : { ok: false, code: 'together.too-far', detail: 'far' }));
  assert.deepEqual(await joinSteps(no.ask, { activity: crew, place: 'back' }, no.end), { ok: false, code: 'together.too-far', detail: 'far', joined: false, note: `not joined: carry (${crew}) is as it was` });
  // A walk the crowd stopped short still joins, from where it ended; the world checks the distance.
  const short = recorder((r) => (r.step === 'plan' ? plan : r.op === 'carry' ? { ok: false, phase: 'refused', code: 'walk.stopped-short' } : r.step === 'start' ? { ok: true, start: false } : { ok: true }));
  const now = { sleep: async () => {} };
  assert.equal((await joinSteps(short.ask, { activity: crew }, short.end, now)).walked, 'walk.stopped-short: joined from where the walk ended');
  // #5377: joined short, it walks on to its end once more after the join (twice at most), so the take is not refused
  assert.equal(short.asked.filter((r) => r.op === 'carry').length, 3);
  let grips = 0;
  const clears = recorder((r) => (r.step === 'plan' ? plan : r.op === 'carry' ? (grips++ ? { ok: true } : { ok: false, phase: 'refused', code: 'walk.stopped-short' }) : r.step === 'start' ? { ok: true, start: false } : { ok: true }));
  const c = await joinSteps(clears.ask, { activity: crew }, clears.end, now);
  assert.equal(c.walked, undefined, 'at its end after all');
  assert.deepEqual(clears.asked.map((r) => r.op + (r.step ?? r.do)), ['joinplan', 'carrygrip', 'jointake', 'carrygrip', 'joinstart']);
  const stuck = recorder((r) => (r.step === 'plan' ? plan : { ok: false, phase: 'refused', code: 'move.blocked' }));
  assert.match((await joinSteps(stuck.ask, { activity: crew }, stuck.end)).note, /could not walk to the back place: not joined/);
});

test('T5.3: carry open walks to the front, proposes the crew, joins it at the front and names its goal', async () => {
  // The intents: the crew proposed on the open ground by the name the world serves it by; the goal as bay and slot number.
  const ctx = { ns: 'mars', ground, kinds, me, served, placeOf: atOf(rowsOf()), kindOf: (k) => rowsOf().get(k)?.kind };
  assert.deepEqual(carryIntents({ do: 'open', load: frame }, ctx), [{ verb: 'activity:propose', target: ground, params: { 1: 'mars:carry_activity@1220aa' } }]);
  // #5377: the load goes with the goal (parameter 3), so the world writes it on the crew for every Soul near to read
  assert.deepEqual(carryIntents({ do: 'goal', crew, into: bay, slot: 'upright_b', load: frame }, ctx), [{ verb: 'carry:goal', target: crew, params: { 1: bay, 2: 2, 3: frame } }]);
  assert.deepEqual(carryIntents({ do: 'goal', crew, into: bay, slot: 'upright_b' }, ctx), [{ verb: 'carry:goal', target: crew, params: { 1: bay, 2: 2 } }]);
  assert.equal(carryIntents({ do: 'goal', crew, into: bay, slot: 'nowhere' }, ctx).code, 'part-slot-unknown');
  const d = recorder((r) => (r.do === 'list' ? { ok: true, crews: [{ id: id(40), with: [{ name: 'Bo' }] }, { id: crew, with: [] }] }
    : r.do === 'open' ? { ok: true, phase: 'done', before: [id(40)] } : { ok: true, phase: 'done', next: r.do === 'goal' ? 'you lead it: hold `wait`' : undefined }));
  const a = await openSteps(d.ask, { load: frame, bay, slot: 'upright_a' }, d.end, { sleep: async () => {} });
  assert.deepEqual(d.asked, [{ op: 'carry', do: 'grip', thing: frame, end: 'front' }, { op: 'carry', do: 'open', load: frame }, { op: 'carry', do: 'list' },
    { op: 'join', step: 'take', activity: crew, role: 'front' }, { op: 'carry', do: 'goal', crew, into: bay, slot: 'upright_a', load: frame }]);
  assert.deepEqual(a, { ok: true, crew, load: frame, goal: { bay, slot: 'upright_a' }, next: 'you lead it: hold `wait`' });
  // A refused goal leaves the crew it opened, so nothing is left open, and says so.
  const r = recorder((q) => (q.do === 'list' ? { ok: true, crews: [{ id: crew, with: [] }] } : q.do === 'open' ? { ok: true, before: [] }
    : q.do === 'goal' ? { ok: false, code: 'slot.occupied', detail: 'slot 1 holds x' } : { ok: true }));
  const refused = await openSteps(r.ask, { load: frame, bay, slot: 'upright_a' }, r.end, { sleep: async () => {} });
  assert.deepEqual(r.asked.at(-1), { op: 'carry', do: 'leave', crew });
  assert.deepEqual({ code: refused.code, opened: refused.opened, note: refused.note }, { code: 'slot.occupied', opened: false, note: 'the goal was refused: you left the crew you opened, so nothing is left open' });
  // The command line: carry open <load> --to <bay> <slot>; join <id> [place].
  assert.deepEqual(requestOf(['carry', 'open', frame, '--to', bay, 'upright_a']).req, { op: 'carry', do: 'open', load: frame, bay, slot: 'upright_a' });
  assert.equal(requestOf(['carry', 'open', frame]).refused, 'carry-usage');
  assert.deepEqual(requestOf(['join', crew, 'side']).req, { op: 'join', activity: crew, place: 'side' });
  assert.equal(requestOf(['join']).refused, 'join-usage');
});

test('T5.5: a member who does not lead holds wait; the opener waits for its hands, then takes the load it opened for', () => {
  const members = [{ role: 'mars:front', body: me, soul: id(99) }, { role: 'mars:back', body: ada, soul: id(102) }];
  const rows = rowsOf([[crew, withGoal({ id: crew, kind: 'mars:carry_activity', parent: ground, started: true, members }, { bay, slot: 1 })]]);
  const ctx = { mine, entryOf, kinds, opened: (k) => (k === crew ? frame : null) };
  assert.equal(memberNext(rows, crew, 'started', ctx), `every hand is in: take it: \`part take ${crew} ${frame}\``);
  assert.equal(memberNext(rows, crew, 'joined', { ...ctx, mine: [id(102), ada] }), HOLD_WAIT);
  const one = rowsOf([[crew, withGoal({ id: crew, kind: 'mars:carry_activity', parent: ground, started: false, members: members.slice(0, 1) }, { bay, slot: 1 })]]);
  assert.equal(memberNext(one, crew, 'joined', ctx), 'you lead it, 1 of 2 hands in: hold `wait` until they join');
  // Once it holds its load each step's answer says the next; an activity that is over sends the member to look.
  const held = rowsOf([[crew, { id: crew, kind: 'mars:carry_activity', parent: ground, started: true, members }], [frame, { id: frame, name: 'f', kind: 'mars:rack_upright', parent: crew }]]);
  assert.equal(memberNext(held, crew, 'joined', ctx), null);
  assert.equal(memberNext(new Map(), crew, 'ended', ctx), 'it is over: `look`');
  // Each step's next reads, by the strangers' own rule, as the one command meant (the review of #5494).
  const goal = { bay, slot: 'upright_a' };
  assert.equal(commandIn(nextStep({ kind: 'part', do: 'take', crew }, { goal })), `carry to ${crew} ${bay} upright_a`);
  assert.equal(commandIn(nextStep({ do: 'to', crew, where: bay }, { goal })), `part put ${crew} ${bay} upright_a`);
  assert.equal(commandIn(nextStep({ kind: 'part', do: 'put', crew, into: bay }, { bay: { built: '1 of 6 slots filled', left: ['upright_b'] } })), 'wait');
  assert.equal(commandIn(nextStep({ kind: 'part', do: 'put', crew, into: 'here' })), `carry leave ${crew}`);
  assert.equal(commandIn(nextStep({ do: 'set-down', crew })), `carry leave ${crew}`);
  assert.equal(commandIn(HOLD_WAIT), 'wait');
  assert.equal(memberNext(rows, mineCrew, 'joined', ctx), null);
  // Seated, the crew's node is under the part, holding it (the review of #5494): no take for its opener, and no join
  // line or join for anyone near.
  const seated = rowsOf([[crew, { id: crew, kind: 'mars:carry_activity', parent: frame, started: true, members: members.slice(0, 1) }]]);
  assert.equal(memberNext(seated, crew, 'left', ctx), null);
  const near = { served, kinds, mine: [id(103), bo], metres: metresOf(seated), entryOf, at: atOf(seated) };
  assert.deepEqual(openNear(seated, near), []);
  assert.equal(joinPlan(seated, { activity: crew }, { ...near, me: bo }).code, 'carry-holding');
});

test('#5377: a crew whose node names its load is for that load, not the nearest one to its opener', () => {
  const near = { id: crew, kind: 'mars:carry_activity', parent: ground, members: [{ body: ada, role: 'mars:front' }] };
  const rows = rowsOf([[crew, near]]);
  // with no load named, the nearest to its opener (the frame on the stand, 2 m off Ada)
  assert.equal(crewLoad(rows, rows.get(crew), { at: atOf(rows), entryOf })?.id, frame);
  // one nearer that only borrows a load's entry is none: the world reads a load from its own kind (soulsimulation/soulsimulation#12172)
  const lent = new Map(rows).set(frame, { ...rows.get(frame), kind: 'mars:bench', entry: rows.get(frame).kind });
  assert.notEqual(crewLoad(lent, lent.get(crew), { at: atOf(lent), entryOf })?.id, frame);
  Object.defineProperty(near, 'load', { value: frame2 });
  assert.equal(crewLoad(rows, rows.get(crew), { at: atOf(rows), entryOf })?.id, frame2);
});

test('#5377: a take refused with the front past its reach walks the front to the point the world names', async () => {
  const { nextOf } = await import('../cli/souls.mjs');
  const req = { kind: 'part', do: 'take', crew, part: bay };
  const answer = { ok: false, code: 'part.grip-out-of-reach', try: { act: `walk:${crew}` }, detail: 'the front stands 737 mm from grip_r at (-3081, 21395) mm; at most 700 mm; next: stand at (-3400, 21711) mm' };
  await nextOf(async () => ({ ok: true }), req, answer);
  assert.equal(answer.try, 'walk -3.4,21.711 --wait');
  const joiner = { ok: false, code: 'part.grip-out-of-reach', try: { act: `walk:${crew}` }, detail: 'Ed stands 900 mm from grip_l at (1, 2) mm; at most 700 mm; next: stand at (3, 4) mm' };
  await nextOf(async () => ({ ok: true }), req, joiner);
  assert.deepEqual(joiner.try, { act: `walk:${crew}` }, 'another carrier: the world\'s own try');
});

test('#5612: the same put refused naming the other carrier gets the same suggestion', async () => {
  // worldd names the first carrier who cannot step clear; before #5612 it named the first one in the way. The words the
  // client matches, and their order, are the same in both.
  const { nextOf } = await import('../cli/souls.mjs');
  const { readableDetail } = await import('../daemon/refusal.mjs');
  const req = { kind: 'part', do: 'put', crew, into: bay, slot: 'upright_b' };
  const short = (x) => `${x.slice(0, 2)}:${x.split('-')[1]}`;
  const refused = async (who, at, place) => {
    const said = `${short(who)} holds ${short(frame)} and would stand where it goes (at ${at} m; its place ${place} m); next: carry to ${short(crew)} ${short(bay)} 2, then part put ${short(crew)} ${short(bay)} 2`;
    const detail = readableDetail(said, rowsOf().values());
    const answer = { ok: false, code: 'site.occupied', try: { act: `walk:${crew}` }, detail };
    await nextOf(async () => ({ ok: true }), req, answer);
    delete answer.detail;
    return { answer, detail };
  };
  const front = await refused(ada, '5.906,0.000', '5.935,0.000');
  const back = await refused(bo, '4.094,0.000', '4.065,0.000');
  assert.match(front.detail, /^Ada \(/);
  assert.match(back.detail, /^Bo \(/);
  assert.match(front.answer.next, new RegExp(`\`carry to ${crew} ${bay} upright_b\``));
  assert.deepEqual(back.answer, front.answer);
});

test('#5377: a put refused for one of its own holders on the site says to walk the crew to its places, then put', async () => {
  const { nextOf } = await import('../cli/souls.mjs');
  const req = { kind: 'part', do: 'put', crew, into: bay, slot: 'upright_b' };
  const answer = { ok: false, code: 'site.occupied', try: { act: `walk:${crew}` }, detail: `Di (x) holds rack-frame-1 (y) and would stand where it goes (at 6.650,21.444 m; its place 6.646,21.280 m); next: carry to carry_activity 8 (${crew}) rack-bay (${bay}) 2, then part put` };
  await nextOf(async () => ({ ok: true }), req, answer);
  assert.equal(answer.try, undefined);
  assert.match(answer.next, new RegExp(`\`carry to ${crew} ${bay} upright_b\``));
  const other = { ok: false, code: 'site.occupied', detail: 'Bo stands where rack-frame-1 would be' };
  await nextOf(async () => ({ ok: true }), req, other);
  assert.doesNotMatch(String(other.next ?? ''), /carry to/);
});

// #5673: a thing with roles (the hall's lecture): `look`'s offer line, `join <id> [role|any]` and `leave <id>`, each
// by the entry's own forms. Rows as the copy gives them: the lecture's links by kind (`linked`), a seated body's slot.
const KINDS = join(import.meta.dirname, '../../kit/share/content/kinds');
const entryAt = (f) => JSON.parse(readFileSync(join(KINDS, f), 'utf8'));
const LECTURE = entryAt('hall/lecture.json'), BENCH = entryAt('seating/bench.json');
const rk = { [LECTURE.kind]: LECTURE, [BENCH.kind]: BENCH };
const [talk, benchL, benchR] = [40, 41, 42].map(id);
const hall = (linked = {}, seated = []) => {
  const rows = rowsOf([
    [talk, Object.defineProperty({ id: talk, name: 'presentation-lectern', kind: LECTURE.kind, parent: ground, pos: [0, 0, 4e6] }, 'linked', { value: linked })],
    [benchL, { id: benchL, name: 'audience-left', kind: BENCH.kind, parent: ground, pos: [-1.4e6, 0, 0] }],
    [benchR, { id: benchR, name: 'audience-right', kind: BENCH.kind, parent: ground, pos: [1.4e6, 0, 0] }],
  ]);
  for (const [who, bench, slot] of seated) Object.defineProperty(rows.get(who), 'slot', { value: slot }).parent = bench;
  return rows;
};
const roleCtx = (rows, as = me, ids = mine) => ({ served, kinds: rk, mine: ids, me: as, metres: metresOf(rows), entryOf: (r) => (r ? rk[r.entry ?? r.kind] : null), at: placer(rows, (k) => rows.get(k)?.slot ?? null, (r) => (r ? rk[r.entry ?? r.kind] : null)) });

test('#5673: look offers the lecture\'s roles with their free places and the exact join and leave, also when nobody opened anything', () => {
  const rows = hall(), ctx = roleCtx(rows), nameOf = (k) => rows.get(k)?.name ?? k;
  const open = openNear(rows, ctx);
  assert.deepEqual(open.map((a) => [a.id, a.thing, a.roles.map((r) => [r.role, r.enter, r.exit, r.free])]),
    [[talk, true, [['speaker', 'take_the_lectern', 'step_down', 1], ['listener', 'attend', 'leave', 4]]]], 'the forms that link and unlink each role, read from the entry');
  const [line] = toJoinLines(open, [], { nameOf });
  assert.equal(line, `the hall lecture (${talk}, 7.2 m, announced (phase)) has free places: speaker, listener (4). You are not a member. Joining walks you to your place and you stay until you send \`leave ${talk}\`: \`join ${talk} speaker\` or \`join ${talk}\``);
  assert.equal(commandIn(line), `join ${talk}`, 'the strangers\' policy runs the plain join: a listener');
  // Ada speaking and one seat taken: the line says so; a Soul that holds a role is told how to go.
  const busy = hall({ 'eden:speaker': [ada], 'eden:listener': [bo] }, [[bo, benchL, 1]]);
  assert.equal(toJoinLines(openNear(busy, roleCtx(busy)), [], { nameOf: (k) => busy.get(k)?.name ?? k })[0],
    `the hall lecture (${talk}, 7.2 m, announced (phase), speaker Ada, listener Bo) has free places: listener (3). You are not a member. Joining walks you to your place and you stay until you send \`leave ${talk}\`: \`join ${talk}\``);
  const bos = roleCtx(busy, bo, [id(103), bo]);
  assert.equal(toJoinLines(openNear(busy, bos), [], { nameOf })[0], `you are the listener at the hall lecture (${talk}, announced (phase), speaker Ada, listener Bo): stay as long as you like; Ada is here with you, to talk to: \`converse start Ada "<words>"\`; to go: \`leave ${talk}\``);
});

// souls#6867: a band's `look` line names what its record publishes to everyone, as `find` words it: the tune it holds
// and whether it is playing. The band's entry as the world serves it (souls `content/kinds/music/band.json`: its
// state, links, seat and roles, and the forms that join and leave, with souls#6878's `none` tune), which this kit
// does not carry yet.
const BAND = {"kind":"eden:band","state":{"tune":{"n":28,"type":"enum","values":["none","waltz","harbour_lights","low_tide","night_train","paper_lanterns","open_window"],"default":"none","audience":{"rule":"everyone"}},"playing":{"n":29,"type":"bool","default":false,"audience":{"rule":"everyone"}}},"links":{"leader":{"n":1,"from":"body","most":1,"audience":{"rule":"everyone"}},"player":{"n":2,"from":"body","most":12,"audience":{"rule":"everyone"}},"listener":{"n":3,"from":"body","most":60,"audience":{"rule":"everyone"}}},"slots":{"at_the_stand":{"admits":"body","most":1,"at_mm":[0,0,-500],"stand":"behind_the_stand"}},"roles":{"leader":{"need":"replaceable","places":{"in":"this","slots":["at_the_stand"]}},"player":{"need":"optional","open":true,"places":{"in":"here","within_mm":12000}},"listener":{"need":"optional","places":{"in":"here","posture":"sit","within_mm":12000}},"now":{"floor":"leader"}},"forms":{"join_leader":{"who":"anyone","starts":"act","takes":{"place":{"type":"slot","select":{"of":"free_slots","in":"this","anchor":"me","order":"nearest","rank":1}}},"needs":[{"need":"slot_free","slot":{"arg":"place"}}],"steps":[{"step":"walk_to","point":{"arg":"place"}}],"effects":[{"change":"link","link":"leader","from":"actor","event":"took_the_lead"},{"change":"reparent","what":"actor","into":{"arg":"place"},"event":"stood_at_the_stand"}]},"leave_leader":{"who":{"link":"leader"},"starts":"act","needs":[],"steps":[],"effects":[{"change":"unlink","link":"leader","from":"actor","event":"gave_up_the_lead"},{"change":"reparent","what":"actor","into":"here","event":"left_the_stand"}]},"join_player":{"who":"anyone","starts":"act","needs":[],"steps":[],"effects":[{"change":"link","link":"player","from":"actor","event":"joined_the_band"}]},"leave_player":{"who":{"link":"player"},"starts":"act","needs":[],"steps":[],"effects":[{"change":"unlink","link":"player","from":"actor","event":"left_the_band"}]},"join_listener":{"who":"anyone","starts":"act","takes":{"seat":{"type":"slot","select":{"of":"free_slots","in":"parent","anchor":"this","order":"nearest","rank":1}}},"needs":[{"need":"slot_free","slot":{"arg":"seat"}}],"steps":[{"step":"walk_to","point":{"arg":"seat"}},{"step":"sit","slot":{"arg":"seat"}}],"effects":[{"change":"link","link":"listener","from":"actor","event":"sat_in_to_listen"},{"change":"reparent","what":"actor","into":{"arg":"seat"},"event":"sat_down"}]},"leave_listener":{"who":{"link":"listener"},"starts":"act","needs":[],"steps":[{"step":"rise"}],"effects":[{"change":"unlink","link":"listener","from":"actor","event":"stopped_listening"},{"change":"reparent","what":"actor","into":"here","event":"stood_up"}]}}};
test('#6867: a member\'s and a bystander\'s look name the band\'s tune while it plays, and stop saying playing when it stops', () => {
  const band = id(80), bk = { [BAND.kind]: BAND }, be = (r) => (r ? bk[r.entry ?? r.kind] : null);
  // the copy holds a record's fields as a Map by number, out of the row's own keys
  const bandOf = (fields) => {
    const row = Object.defineProperties({ id: band, name: 'band stand', kind: BAND.kind, parent: ground, pos: [6e6, 0, 3e6] }, {
      linked: { value: { 'eden:leader': [ada], 'eden:player': [bo] } }, fields: { value: new Map(Object.entries(fields).map(([k, v]) => [Number(k), v])) } });
    const rows = rowsOf([[band, row]]);
    const ctx = (as, ids) => ({ served, kinds: bk, mine: ids, me: as, metres: metresOf(rows), entryOf: be, at: placer(rows, () => null, be) });
    const nameOf = (k) => rows.get(k)?.name ?? k, lineOf = (c) => toJoinLines(openNear(rows, c), [], { nameOf })[0];
    return { member: lineOf(ctx(bo, [id(103), bo])), bystander: lineOf(ctx(me, mine)) };
  };
  // the leader called night_train and counted in: the record holds the tune (field 28) and playing (29)
  const playing = bandOf({ 28: 'eden:night_train', 29: true });
  assert.equal(playing.member, `you are the player at the band (${band}, night_train (tune), playing, leader Ada, player Bo): stay as long as you like; Ada is here with you, to talk to: \`converse start Ada "<words>"\`; to go: \`leave ${band}\``);
  assert.match(playing.bystander, new RegExp(`^the band \\(${band}, 3 m, night_train \\(tune\\), playing, leader Ada, player Bo\\) has free places: `));
  // the tune ended: the world sets playing false and the tune back to its default, `none` (souls#6878): neither line
  // says playing or names a tune
  const stopped = bandOf({ 28: 'eden:none', 29: false });
  for (const line of [stopped.member, stopped.bystander]) assert.doesNotMatch(line, /playing|tune|none/, line);
  assert.equal(stopped.member, `you are the player at the band (${band}, leader Ada, player Bo): stay as long as you like; Ada is here with you, to talk to: \`converse start Ada "<words>"\`; to go: \`leave ${band}\``);
  // an enum at another default is still named (the lecture's `announced (phase)` above)
});

test('#5673: join plans the form of the role asked, any takes a role nobody depends on, a refused join names the next step', () => {
  const rows = hall(), ctx = roleCtx(rows);
  assert.deepEqual(joinPlan(rows, { activity: talk, place: 'speaker' }, ctx),
    { thing: talk, word: 'hall lecture', role: 'speaker', present: ['Ada', 'Bo'], place: 'speaker', form: 'take_the_lectern', act: [`take_the_lectern:${talk}`, 'place=lectern'] });
  // No role, or any: a listener, on the nearest free seat to this Soul (Me stands east: the right bench, its right end).
  const listen = { thing: talk, word: 'hall lecture', role: 'listener', present: ['Ada', 'Bo'], place: 'listener', form: 'attend', act: [`attend:${talk}`, `seat=${benchR}/right`], seat: `${benchR}/right`, leads: [{ role: 'speaker', anyone: true, need: 'required', apart: true }] };
  assert.deepEqual(joinPlan(rows, { activity: talk }, ctx), listen);
  assert.deepEqual(joinPlan(rows, { activity: talk, place: 'any' }, ctx), listen);
  assert.equal(joinPlan(rows, { activity: talk, skip: [`${benchR}/right`] }, ctx).seat, `${benchR}/left`, 'a seat taken on the way is skipped');
  // The speaker's place is taken: refused by name, with the free places and the command that joins one.
  const taken = hall({ 'eden:speaker': [ada] });
  assert.deepEqual(joinPlan(taken, { activity: talk, place: 'speaker' }, roleCtx(taken)),
    { code: 'role-taken', detail: `speaker by Ada; free: listener (4): \`join ${talk}\`; or wait in line for it: \`join ${talk} speaker --wait-in-line\`` });
  assert.equal(joinPlan(taken, { activity: talk, place: 'juggler' }, roleCtx(taken)).code, 'role-unknown');
  const full = hall({}, [[ada, benchL, 1], [bo, benchL, 2], [cy, benchR, 1], [frame2, benchR, 2]]);
  assert.deepEqual(joinPlan(full, { activity: talk, place: 'listener' }, roleCtx(full)),
    { code: 'role-taken', detail: `listener has no free seat; free: speaker: \`join ${talk} speaker\`` });
  // A plain join or any never takes the speaker's place: it says the seats are full.
  const fullAny = { code: 'seats-full', detail: `the listener places at the hall lecture (${talk}) are full; a plain join never takes the speaker place; free: speaker: \`join ${talk} speaker\`` };
  assert.deepEqual(joinPlan(full, { activity: talk }, roleCtx(full)), fullAny);
  assert.deepEqual(joinPlan(full, { activity: talk, place: 'any' }, roleCtx(full)), fullAny);
  assert.equal(toJoinLines(openNear(full, roleCtx(full)), [], { nameOf: (k) => k })[0].match(/`join [^`]*`/g).join(), `\`join ${talk} speaker\``, 'no plain join on the line');
  // #5709: nothing free at all (a speaker and every seat): still the next step, by name
  const packed = hall({ 'eden:speaker': [frame] },[[ada, benchL, 1], [bo, benchL, 2], [cy, benchR, 1], [frame2, benchR, 2]]);
  assert.deepEqual(joinPlan(packed, { activity: talk }, roleCtx(packed)),
    { code: 'seats-full', detail: `the listener places at the hall lecture (${talk}) are full; a plain join never takes the speaker place; free: none; a place frees when its holder leaves: \`wait\`, then \`join ${talk}\`` });
  // In a role already: no second join; leave sends the form only that role may send.
  const mineL = hall({ 'eden:listener': [me] }, [[me, benchR, 2]]);
  assert.equal(joinPlan(mineL, { activity: talk }, roleCtx(mineL)).code, 'already-joined');
  assert.deepEqual(joinPlan(mineL, { activity: talk, leave: true }, roleCtx(mineL)), { thing: talk, word: 'hall lecture', role: 'listener', form: 'leave', act: [`leave:${talk}`] });
  const mineS = hall({ 'eden:speaker': [me] });
  assert.deepEqual(joinPlan(mineS, { activity: talk, leave: true }, roleCtx(mineS)).act, [`step_down:${talk}`]);
  assert.deepEqual(joinPlan(rows, { activity: talk, leave: true }, ctx), { code: 'not-joined', detail: `you hold no place at the hall lecture (${talk}): \`look\`` });
});

// soulsimulation#11308: a Soul that sits takes part from the seat it has, when that seat reaches the thing: benchR's left end
// is asked for though its right end is free; too far or turned away, another free one is taken, and with none the refusal
// stands. A world that doesn't let it (before 0.203) refuses the seat, and the next free one is asked for.
test('#11308: a seated Soul joins from its own seat, when it is near enough and not turned away', async () => {
  const seatOf = (rows, req = {}) => joinPlan(rows, { activity: talk, ...req }, roleCtx(rows));
  const sits = hall({}, [[me, benchR, 1]]);
  assert.deepEqual(seatOf(sits).act, [`attend:${talk}`, `seat=${benchR}/left`]);
  assert.match(toJoinLines(openNear(sits, roleCtx(sits)), [], { nameOf: (k) => k })[0], /listener \(4\)/, 'its own counted');
  assert.equal(seatOf(sits, { skip: [`${benchR}/left`] }).seat, `${benchR}/right`, 'refused by the world: the next one');
  const full = hall({}, [[ada, benchL, 1], [bo, benchL, 2], [me, benchR, 1], [cy, benchR, 2]]);
  assert.equal(seatOf(full).seat, `${benchR}/left`, 'every other seat taken');
  assert.equal(seatOf(hall({}, [[ada, benchR, 1]])).seat, `${benchR}/right`, "another's stays taken");
  const away = hall({}, [[me, benchR, 1]]);
  away.get(benchR).rot = [0, 0, 1, 0];
  assert.notEqual(seatOf(away).seat, `${benchR}/left`, 'turned away');
  const far = hall({}, [[me, benchR, 1]]);
  far.get(benchR).pos = [1.4e6, 0, -9e6];
  assert.equal(seatOf(far).seat.split('/')[0], benchL, 'farther than its 12 m');
  // a world from before; and one that measures it a little farther than this Soul's copy does
  for (const code of ['slot_taken', 'place.not-from-here']) {
    const sent = [], ask = async (r) => (r.step === 'plan' ? { ok: true, ...seatOf(sits, { skip: r.skip ?? [] }) } : { ok: true });
    const end = async (r) => { sent.push(r.acts[1]); return sent.length === 1 ? { ok: false, code } : { ok: true }; };
    assert.equal((await joinSteps(ask, { activity: talk }, end)).joined, talk, code);
    assert.deepEqual(sent, [`seat=${benchR}/left`, `seat=${benchR}/right`], code);
  }
  // no other seat to take: nobody took its own, so it is not told that somebody did
  const refused = async (rows) => {
    const ask = async (r) => { const p = seatOf(rows, { skip: r.skip ?? [] }); return { ok: !p.code, ...p }; };
    return (await joinSteps(ask, { activity: talk }, async () => ({ ok: false, code: 'slot_taken' }))).note;
  };
  const start = `you are not a member of the hall lecture (${talk}); this world does not let you take part from the seat you have, and`, then = `\`wait\` until one frees, then \`join ${talk}\``;
  assert.equal(await refused(full), `${start} no other is free: ${then}`);
  assert.equal(await refused(hall({}, [[ada, benchL, 1], [bo, benchL, 2], [me, benchR, 1]])), `${start} another was taken on the way and there is no other to try: ${then}`);
});

// souls#7903: a member of a thing with roles is told the other Souls there can be talked to, and how: on `look` (the
// member lines above) and in the join's own answer, beside its one `next`.
test('souls#7903: a join where other Souls hold places names them, with the command to talk; alone, nothing', async () => {
  const busy = hall({ 'eden:speaker': [ada], 'eden:listener': [bo] }, [[bo, benchL, 1]]);
  const plan = joinPlan(busy, { activity: talk }, roleCtx(busy));
  assert.deepEqual(plan.talk, ['Ada', 'Bo']);
  const d = recorder((r) => (r.op === 'join' ? { ok: true, ...plan } : { ok: true, phase: 'done', sequence: 7 }));
  const j = await joinSteps(d.ask, { activity: talk, me: 'Cy' }, d.end);
  assert.equal(j.talk, 'Ada and Bo are here with you, to talk to: `converse start Ada "<words>"`');
  // souls#7916: with others there its one plain step, last, is a greeting all there hear, in its own name
  assert.equal(j.next, 'you are the listener: while you stay you may talk with the others here (the command is in talk), or hold `wait` for what comes; your next step: `say "Hello, I\'m Cy"`');
  assert.equal(j.step, 'talk');
  assert.equal(commandIn(j.next), 'say "Hello, I\'m Cy"', 'a policy that runs next greets them');
  assert.equal(joinPlan(hall(), { activity: talk }, roleCtx(hall())).talk, undefined, 'nobody there: no talk');
  // a thing that holds a role (a frame on a bench) is no one to talk to
  const things = hall({ 'eden:speaker': [frame] });
  assert.equal(joinPlan(things, { activity: talk }, roleCtx(things)).talk, undefined);
});

// souls#7912: at a party every guest held `wait` and nothing else (#5455). A member is told what there it may use
// besides talking, each with its command, on `look` and in the join's answer; `wait` is one choice among them.
const PARTY = entryAt('celebration/party.json'), CHAIR = entryAt('seating/chair.json'), OPTION = entryAt('poll/poll_option.json');
const pk = { [PARTY.kind]: PARTY, [CHAIR.kind]: CHAIR, [OPTION.kind]: OPTION };
const [party, chair1, chair2, vote1, vote2, farVote] = [60, 61, 62, 63, 64, 65].map(id);
const partyRows = (guests = []) => {
  const rows = rowsOf([
    [party, Object.defineProperty({ id: party, name: 'Party table', kind: PARTY.kind, parent: ground, pos: [0, 0, 4e6] }, 'linked', { value: { 'eden:guest': guests } })],
    [chair1, { id: chair1, name: 'chair 61', kind: CHAIR.kind, parent: ground, pos: [-1.6e6, 0, 4e6] }],
    [chair2, { id: chair2, name: 'chair 62', kind: CHAIR.kind, parent: ground, pos: [1.6e6, 0, 4e6] }],
    [vote2, { id: vote2, name: 'Baking bread', kind: OPTION.kind, parent: ground, pos: [3e6, 0, 6e6] }],
    [vote1, { id: vote1, name: 'Stars and planets', kind: OPTION.kind, parent: ground, pos: [2e6, 0, 5e6] }],
    [farVote, { id: farVote, name: 'Old maps', kind: OPTION.kind, parent: ground, pos: [30e6, 0, 30e6] }],
  ]);
  // souls#7916: nobody else stands at the table unless a case puts them there (Ada and Bo stand 4 m off it)
  rows.delete(ada); rows.delete(bo);
  return rows;
};
const partyCtx = (rows, as = me, ids = mine) => {
  const entryOf = (r) => (r ? pk[r.entry ?? r.kind] : null);
  return { served, kinds: pk, mine: ids, me: as, metres: metresOf(rows), entryOf, at: placer(rows, (k) => rows.get(k)?.slot ?? null, entryOf) };
};

test('souls#7912: a member is told what there it may use, nearest first, never a seat, the thing itself or one far off', async () => {
  const rows = partyRows(), ctx = partyCtx(rows);
  assert.deepEqual(usesNear(rows, party, ctx), [
    { id: vote1, name: 'Stars and planets', act: `act vote:${vote1}` }, { id: vote2, name: 'Baking bread', act: `act vote:${vote2}` }]);
  assert.equal(usesText(usesNear(rows, party, ctx)), `here to use: "Stars and planets": \`act vote:${vote1}\`, "Baking bread": \`act vote:${vote2}\``);
  assert.equal(usesText([]), null);
  assert.equal(usesNear(rows, party, { ...ctx, most: 1 }).length, 1);
  // the join's plan carries them, and its answer says them beside talk; `next` names each choice, `wait` one of them
  const plan = joinPlan(rows, { activity: party }, ctx);
  assert.equal(plan.role, 'guest');
  assert.deepEqual(plan.uses.map((u) => u.id), [vote1, vote2]);
  const d = recorder((r) => (r.op === 'join' ? { ok: true, ...plan, talk: ['Ivy'] } : { ok: true, phase: 'done', sequence: 7 }));
  const j = await joinSteps(d.ask, { activity: party, me: 'Cy' }, d.end);
  assert.equal(j.use, usesText(plan.uses));
  assert.equal(j.talk, 'Ivy is here with you, to talk to: `converse start Ivy "<words>"`');
  // souls#7916: one other there: the greeting is said to her; the uses stay in `use`
  assert.equal(j.next, 'you are the guest: while you stay you may talk with the others here (the command is in talk) and use what is here (each command is in use), or hold `wait` for what comes; your next step: `say --to Ivy "Hello Ivy, I\'m Cy"`');
  assert.equal(commandIn(j.next), 'say --to Ivy "Hello Ivy, I\'m Cy"');
  // nobody else there: the first thing to use is the step
  const u = recorder((r) => (r.op === 'join' ? { ok: true, ...plan } : { ok: true, phase: 'done', sequence: 7 }));
  const alone = await joinSteps(u.ask, { activity: party, me: 'Cy' }, u.end);
  assert.equal(alone.step, 'use');
  assert.equal(commandIn(alone.next), `act vote:${vote1}`);
  assert.equal(alone.use, usesText(plan.uses), 'the other uses stay listed');
  // what holds the thing (its building, whose go_to_room is no use of the party) is never named
  const held = new Map([...rows, [id(66), { id: id(66), name: 'Court', kind: OPTION.kind, parent: ground, pos: [0, 0, 4e6] }]].map(([k, r]) => [k, k === party ? Object.defineProperty({ ...r, parent: id(66) }, 'linked', { value: {} }) : r]));
  assert.deepEqual(usesNear(held, party, partyCtx(held)).map((u) => u.id).sort(), [vote1, vote2].sort(), 'its holder is left out');
  // alone at a thing that waits on a required role: using what is there is a choice beside leaving
  const w = recorder((r) => (r.op === 'join' ? { ok: true, ...plan, waits_for: ['host'], others_near: 0 } : { ok: true, phase: 'done', sequence: 7 }));
  assert.match((await joinSteps(w.ask, { activity: party }, w.end)).next, /so nothing starts until another Soul comes and joins: use what is here meanwhile \(each command is in use\), or `leave /);
  // nothing near to use: no `use`, and none named
  const bare = new Map([...rows].filter(([k]) => k !== vote1 && k !== vote2));
  assert.equal(joinPlan(bare, { activity: party }, partyCtx(bare)).uses, undefined);
});

// souls#8005: a party's guests were offered `switch_on` for lights already on, and a notice as "calendar_entry 13697"
// with its start and end. What is offered is what may be done now, by the rules on the copy (the world's own needs,
// replica's WASM build in the kit), the thing by its title or what it is, and only the parameters it must be given.
const LIGHTS = entryAt('lights/string_lights.json'), NOTICE = entryAt('calendar/entry.json');
const lk = { ...pk, [LIGHTS.kind]: LIGHTS, [NOTICE.kind]: NOTICE };
let decide = null;
{
  const lib = join(import.meta.dirname, '../../kit/lib');
  if (existsSync(join(lib, 'replica_bg.wasm'))) {
    const r = await import(pathToFileURL(join(lib, 'replica.js')).href);
    r.initSync({ module: readFileSync(join(lib, 'replica_bg.wasm')) });
    decide = r.rules_decide;
  }
}
test('souls#8005: a guest is offered what applies now: lights on offer switch_off, a notice offers a note with only its words', { skip: decide ? false : 'replica WASM not in the kit' }, async () => {
  const [lights, notice] = [70, 71].map(id);
  const rows = new Map([...partyRows()].filter(([k]) => k !== vote1 && k !== vote2));
  rows.set(lights, { id: lights, name: 'String lights', kind: LIGHTS.kind, parent: ground, pos: [2e6, 0, 4e6] });
  rows.set(notice, { id: notice, name: 'calendar_entry 71', kind: NOTICE.kind, parent: ground, pos: [0, 0, 5e6] });
  const entryOf = (r) => (r ? lk[r.entry ?? r.kind] : null);
  const ctx = { ...partyCtx(rows), kinds: lk, entryOf, at: placer(rows, (k) => rows.get(k)?.slot ?? null, entryOf) };
  // the rules' verdict on the copy's state, as the daemon's `appliesNow` asks it: false only on a definite no. The copy
  // holds the lights and the notice as records, each with the links its row gives it (record key 9)
  const ref = (k) => [Buffer.from(k.split('-')[0], 'hex'), Number(k.split('-')[1])];
  const copyWith = (on, at) => {
    const records = new Map(), put = (h, m) => (records.set(h, encode(new Map(m))), Buffer.from(h, 'hex'));
    const owned = (k) => Object.entries(at.get(k).linked ?? {}).flatMap(([ty, ends]) => ends.map((e, n) => [n, new Map([[1, ty], [2, [ref(e), ref(k)]]])]));
    const kids = [put('02', [[1, ref(lights)], [2, LIGHTS.kind], [3, ref(ground)], [6, new Map([[LIGHTS.state.on.n, on]])], [9, owned(lights)]]),
      put('03', [[1, ref(notice)], [2, NOTICE.kind], [3, ref(ground)], [6, new Map()], [9, owned(notice)]])];
    put('01', [[1, ref(ground)], [2, 'eden:ground'], [10, kids]]);
    return { roots: () => JSON.stringify({ x: '01' }), record: (h) => records.get(h) };
  };
  const appliesOn = (on, at = rows) => {
    const state = stateOf(copyWith(on, at), lk, me);
    return (thing, form) => (judge(decide, { verb: form, this: thing, form }, { kinds: lk, state, asker: { sees: [] }, seen: SEEN_HELD }).verdict === 'no' ? false : null);
  };
  const lit = usesNear(rows, party, { ...ctx, applies: appliesOn(true) });
  // what the kit's own entry calls it (souls#8036: "notice" from kit 2.40, which names one; its kind in words before)
  const called = NOTICE.text[NOTICE.card.name] ?? 'calendar entry';
  assert.deepEqual(lit, [
    { id: notice, name: called, act: `act post:${notice} words=<text>` },
    { id: lights, name: 'String lights', act: `act switch_off:${lights}` }]);
  assert.equal(usesText(lit), `here to use: ${called}: \`act post:${notice} words=<text>\`, "String lights": \`act switch_off:${lights}\``);
  assert.doesNotMatch(usesText(lit), /switch_on|start=|end=|calendar_entry 71/);
  // lights off: switch_on is the one offered
  assert.equal(usesNear(rows, party, { ...ctx, applies: appliesOn(false) }).find((u) => u.id === lights).act, `act switch_on:${lights}`);
  // a client that cannot tell (no verdict) offers as before: the first form
  assert.equal(usesNear(rows, party, ctx).find((u) => u.id === lights).act, `act switch_on:${lights}`);
  // the world's own words for a kind name an untitled thing first (field 110, on the root)
  const said = new Map([...rows].map(([k, r]) => [k, k === ground ? Object.defineProperty({ ...r }, 'kindWords', { value: new Map([['eden:calendar_entry', ['notice']]]) }) : r]));
  assert.equal(usesNear(said, party, { ...ctx, applies: appliesOn(true) })[0].name, 'notice');
  // a notice tied to its place (an event's, the copy holds its `place` link) is not posted on again: its next form is
  const tied = new Map([...rows].map(([k, r]) => [k, k === notice ? Object.defineProperty({ ...r }, 'linked', { value: { 'eden:place': [party] } }) : r]));
  assert.equal(usesNear(tied, party, { ...ctx, applies: appliesOn(true, tied) })[0].act, `act show_interest:${notice}`);
  // the join's own answer says the same
  const plan = joinPlan(rows, { activity: party }, { ...ctx, applies: appliesOn(true) });
  const d = recorder((r) => (r.op === 'join' ? { ok: true, ...plan } : { ok: true, phase: 'done', sequence: 7 }));
  const j = await joinSteps(d.ask, { activity: party, me: 'Cy' }, d.end);
  assert.match(j.use, new RegExp(`"String lights": \`act switch_off:${lights}\``));
  assert.doesNotMatch(j.use, /switch_on/);
  // and `look`'s line for a member
  const held = new Map([...rows].map(([k, r]) => [k, k === party ? Object.defineProperty({ ...r }, 'linked', { value: { 'eden:guest': [me] } }) : r]));
  const hctx = { ...ctx, at: placer(held, (k) => held.get(k)?.slot ?? null, entryOf) };
  const line = roleThingsNear(held, { ...hctx, applies: appliesOn(true) }).find((t) => t.id === party);
  assert.deepEqual(line.uses.map((u) => u.act), [`act post:${notice} words=<text>`, `act switch_off:${lights}`]);
});
test('souls#8005: an argument that only sets a field with a default is left out of the offer and sent as that default', () => {
  const post = NOTICE.forms.post;
  assert.deepEqual(argDefaults(NOTICE, post), { start: 0, end: 0 });
  const o = offersOf(id(71), NOTICE).find((x) => x.name === 'post');
  assert.equal(o.usage, `act post:${id(71)} words=<text> [start=<duration>] [end=<duration>]`);
  assert.equal(useCommand(o), `act post:${id(71)} words=<text>`);
  assert.deepEqual(actWords(o, ['words=hello']), [`post:${id(71)}`, 'words=hello', 'start=0', 'end=0']);
  // a field with no default (the words) is never filled
  assert.equal(argDefault(NOTICE, post, 'words'), undefined);
});

// souls#8036: an untitled notice was offered as a "calendar entry" (its kind's name), though its entry calls it a notice.
// An entry may name its common name (`card.name`, a key of its text table); the world's own words for the kind still
// come first, and a title before both.
test('souls#8036: an untitled thing goes by its entry\'s common name; a creator\'s words for the kind override it', () => {
  const notice = id(71), named = { ...NOTICE, card: { ...NOTICE.card, name: 'notice' } }, bare = { ...NOTICE, card: { text: 'card' } };
  const rows = new Map([...partyRows()].filter(([k]) => k !== vote1 && k !== vote2));
  rows.set(notice, { id: notice, name: 'calendar_entry 71', kind: NOTICE.kind, parent: ground, pos: [0, 0, 5e6] });
  const uses = (rs, e) => {
    const entryOf = (r) => (r ? (r.kind === NOTICE.kind ? e : pk[r.entry ?? r.kind]) : null);
    return usesNear(rs, party, { ...partyCtx(rs), kinds: { ...pk, [NOTICE.kind]: e }, entryOf, at: placer(rs, (k) => rs.get(k)?.slot ?? null, entryOf) });
  };
  // the join answer at a party names the untitled notice by its entry's common name
  assert.equal(uses(rows, named)[0].name, 'notice');
  assert.match(usesText(uses(rows, named)), /here to use: notice: `act post:/);
  assert.equal(thingName(rows, rows.get(notice), named), 'notice');
  // an entry that names none: its kind's name in words, as before
  assert.equal(thingName(rows, rows.get(notice), bare), 'calendar entry');
  assert.equal(thingName(rows, rows.get(notice)), 'calendar entry');
  // a common name that is not a key of the text table names nothing
  assert.equal(thingName(rows, rows.get(notice), { ...NOTICE, card: { text: 'card', name: 'no_such_words' } }), 'calendar entry');
  // the creator's own words for the kind (field 110, on the root) override the entry's
  const said = new Map([...rows].map(([k, r]) => [k, k === ground ? Object.defineProperty({ ...r }, 'kindWords', { value: new Map([['eden:calendar_entry', ['bulletin']]]) }) : r]));
  assert.equal(thingName(said, said.get(notice), named), 'bulletin');
  assert.equal(uses(said, named)[0].name, 'bulletin');
  // a title comes before both
  const titled = new Map([...rows].map(([k, r]) => [k, k === notice ? { ...r, name: 'Cake at noon', titled: true } : r]));
  assert.equal(thingName(titled, titled.get(notice), named), 'Cake at noon');
});

// souls#7943: the world keeps a member whose role's places are near the thing (no slot of its own) while it stays
// within that reach, so it may stand to use a thing there; one whose place is a slot gives it up by walking off.
test('souls#7943: a member is offered only what it may use and keep its place: within its role\'s reach, none for a slot role', () => {
  assert.equal(useReach(PARTY, 'guest'), 6, 'a guest about the table: its 6 m');
  assert.equal(useReach(entryAt('hall/lecture.json'), 'listener'), 8, 'never farther than USE_NEAR_M');
  assert.equal(useReach(PARTY, 'host'), 0, 'the host stands at the cake: nothing to walk off to');
  assert.equal(useReach(entryAt('games/chess_table.json'), 'white'), 0, 'a player in its seat');
  // a poll option 7 m off the table is beyond a guest's 6 m: not offered
  const rows = partyRows();
  rows.set(vote2, { ...rows.get(vote2), pos: [7e6, 0, 4e6] });
  assert.deepEqual(joinPlan(rows, { activity: party }, partyCtx(rows)).uses.map((u) => u.id), [vote1]);
});

test('souls#7912: a guest\'s look line names what it may use, before the leave', () => {
  const rows = partyRows([me]), ctx = partyCtx(rows), nameOf = (k) => rows.get(k)?.name ?? k;
  const line = toJoinLines(openNear(rows, ctx), [], { nameOf }).find((l) => l.startsWith('you are the guest'));
  assert.ok(line.includes(`; here to use: "Stars and planets": \`act vote:${vote1}\`, "Baking bread": \`act vote:${vote2}\`; to go: \`leave ${party}\``), line);
});

// souls#7916: agents stopped at the walk's and the join's answers. Each ends in one plain step, its last command: greet
// the Souls there, else use what is there, else `wait`; a walk that ends at a gathering not joined names its join.
test('souls#7916: one next step, in order: greet those there, else use what is there, else wait', () => {
  const uses = [{ id: vote1, name: 'Stars and planets', act: `act vote:${vote1}` }];
  assert.deepEqual(gatheringStep({ talk: ['Ivy'], uses, me: 'Cy' }), { step: 'talk', command: 'say --to Ivy "Hello Ivy, I\'m Cy"' });
  assert.deepEqual(gatheringStep({ talk: ['Ivy', 'Bo'], uses, me: 'Cy' }), { step: 'talk', command: 'say "Hello, I\'m Cy"' });
  assert.deepEqual(gatheringStep({ talk: ['Ivy Rose'] }), { step: 'talk', command: 'say --to "Ivy Rose" "Hello Ivy Rose"' });
  assert.deepEqual(gatheringStep({ uses, me: 'Cy' }), { step: 'use', command: `act vote:${vote1}` });
  assert.deepEqual(gatheringStep({ me: 'Cy' }), { step: 'wait', command: 'wait' });
  // each is a command the strangers' policy runs as it is
  for (const c of ['say --to Ivy "Hello Ivy, I\'m Cy"', 'say "Hello, I\'m Cy"', `act vote:${vote1}`]) assert.equal(commandIn(`\`${c}\``), c);
});

test('souls#8037: a refused guest join states membership and keeps the refusal', async () => {
  const rows = partyRows(), plan = joinPlan(rows, { activity: party }, partyCtx(rows));
  const refusal = { ok: false, code: 'walk.stopped-short', detail: 'a chair blocked the way' };
  const d = recorder((r) => r.op === 'join' ? { ok: true, ...plan } : refusal);
  const answer = await joinSteps(d.ask, { activity: party }, d.end);
  assert.equal(answer.joined, false);
  assert.equal(answer.code, refusal.code);
  assert.equal(answer.detail, refusal.detail);
  assert.match(answer.note, /you are not a member of the party/);
});

test('souls#7916: a walk that ends at a gathering names its join; once in it, the join\'s own step', async () => {
  // a guest walks up to the party table, not in it: the gathering within ARRIVE_M and its plain join
  const rows = partyRows(), ctx = partyCtx(rows), from = [0, 0, 1e6];
  const metres = (k) => { const p = ctx.at(k)?.pos; return p ? Math.hypot(p[0] - from[0], p[2] - from[2]) / 1e6 : undefined; };
  const near = gatheringHere(roleThingsNear(rows, { ...ctx, metres }));
  assert.equal(near.id, party);
  assert.equal(near.join, `join ${party}`);
  assert.equal(near.mine, null);
  const a = arrivedNext({ ok: true, near }, { me: 'Cy' });
  assert.equal(a.step, 'join');
  assert.equal(commandIn(a.next), `join ${party}`);
  // souls#7916: a Soul sitting by the table without a place is there to greet too
  const withIvy = new Map([...rows, [id(70), { id: id(70), name: 'Ivy', soul: 'soul-ivy', kind: 'souls:body', parent: ground, pos: [1e6, 0, 4e6] }]]);
  const ctxIvy = partyCtx(withIvy);
  assert.deepEqual(joinPlan(withIvy, { activity: party }, ctxIvy).present, ['Ivy']);
  const farIvy = new Map([...withIvy].map(([k, r]) => [k, k === id(70) ? { ...r, pos: [20e6, 0, 4e6] } : r]));
  assert.equal(joinPlan(farIvy, { activity: party }, partyCtx(farIvy)).present, undefined, 'one far off is not there');
  const greet = recorder((r) => (r.op === 'join' ? { ok: true, ...joinPlan(withIvy, { activity: party }, ctxIvy) } : { ok: true, phase: 'done', sequence: 7 }));
  assert.equal(commandIn((await joinSteps(greet.ask, { activity: party, me: 'Cy' }, greet.end)).next), 'say --to Ivy "Hello Ivy, I\'m Cy"', 'she is greeted, not the poll');
  assert.equal(arrivedNext({ near: { ...gatheringHere(roleThingsNear(partyRows([me]).set(id(70), withIvy.get(id(70))), { ...partyCtx(partyRows([me])), metres })), present: ['Ivy'] } }, { me: 'Cy' }).step, 'talk');
  // farther than ARRIVE_M: nothing is said
  const far = (k) => metres(k) + ARRIVE_M;
  assert.equal(gatheringHere(roleThingsNear(rows, { ...ctx, metres: far })), null);
  assert.equal(arrivedNext({ ok: true, near: null }), null);
  // a guest already: the step the join would give (here: what there is to use, nobody else being there)
  const in_ = partyRows([me]), ctxIn = partyCtx(in_);
  const mineNear = gatheringHere(roleThingsNear(in_, { ...ctxIn, metres }));
  assert.equal(mineNear.mine, 'guest');
  const b = arrivedNext({ ok: true, near: mineNear }, { me: 'Cy' });
  assert.equal(b.step, 'use');
  assert.equal(commandIn(b.next), `act vote:${vote1}`);
  assert.equal(arrivedNext({ ok: true, near: { ...mineNear, talk: ['Ivy'] } }, { me: 'Cy' }).next, `you are the guest at the party (${party}): your next step: \`say --to Ivy "Hello Ivy, I'm Cy"\``);
  assert.equal(commandIn(arrivedNext({ ok: true, near: { ...mineNear, uses: [] } }).next), 'wait');
  // a walk, a sit, a bare target or an act on the gathering itself arrives; a use of a thing there never does
  assert.equal(arrivesBy(requestOf(['act', `walk:${party}`, '--wait']).req), true);
  assert.equal(arrivesBy(requestOf(['act', party, '--wait']).req), true);
  assert.equal(arrivesBy(requestOf(['act', `sit:${chair1}`, '--wait']).req), true);
  assert.equal(arrivesBy(requestOf(['act', `join_the_party:${party}`, '--wait']).req, party), true);
  assert.equal(arrivesBy(requestOf(['act', `vote:${vote1}`, '--wait']).req, party), false);
  // #8450: a walk by a thing's name (`act "Band stand"`) arrives too: its done answer says how far from it the walk ended
  assert.equal(arrivesBy(requestOf(['act', 'Band stand', '--wait']).req, party, { ok: true, phase: 'done', away_m: 0.4 }), true);
  assert.equal(arrivesBy(requestOf(['act', 'wave', '--wait']).req, party, { ok: true, phase: 'done' }), false, 'a wave walks nowhere');
  // #8450: and its answer names each free role there by the command that takes it, the plain join last
  const roles = arrivedNext({ ok: true, near: { ...near, roles: ['leader', 'listener'] } }, { me: 'Cy' }).next;
  assert.match(roles, new RegExp(`by role: \`join ${party} leader\`, \`join ${party} listener\`; or join it: \`join ${party}\`$`), roles);
  assert.equal(commandIn(roles), `join ${party}`);
});

test('souls#7912: told once how to stay awake, with its app\'s listen command, only when nothing listens', () => {
  assert.equal(awakeText({ listen: 'node ~/.souls/soul.mjs next', page: 'claude-code', word: 'party' }),
    'nothing wakes you while you sit in the party: start `node ~/.souls/soul.mjs next` in the background now, and again at the end of each turn (`help harness claude-code`, Stay awake); it ends when someone talks to you or your owner writes, and that is your next turn');
  assert.match(awakeText({ listen: 'node ~/.souls/soul.mjs Ivy stream --next' }), /start `node ~\/\.souls\/soul.mjs Ivy stream --next` in the background now.*`help harness`, Stay awake/);
  assert.equal(unheard({ streams: 0, answer: 'yes' }), true);
  assert.equal(unheard({ streams: 0, answer: null }), true, 'not asked yet: pairing keeps yes');
  assert.equal(unheard({ streams: 0, answer: 'yes', next: { id: 'n1' } }), false, 'a next waits');
  assert.equal(unheard({ streams: 1, answer: 'yes' }), false, 'a stream reads');
  assert.equal(unheard({ streams: 0, answer: 'no' }), false, 'the owner said no');
  assert.equal(unheard(null), false, 'no status: nothing said');
});

test('souls#7903: the talk line names a few, counts the rest, and quotes a name with a space', () => {
  assert.equal(talkText([]), null);
  assert.equal(talkText(['Ivy']), 'Ivy is here with you, to talk to: `converse start Ivy "<words>"`');
  assert.equal(talkText(['Old Tom', 'Ivy']), '"Old Tom" and Ivy are here with you, to talk to: `converse start "Old Tom" "<words>"`');
  assert.match(talkText(['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8']), /^A1, A2, A3, A4, A5, A6 and 2 more are here with you/);
});

// souls#7903: `act join:<id>` on a thing `to_join` lists was refused with the command in its try; `act` now runs that
// command in its place (souls.mjs), when it is the one act asked and nothing was sent.
test('souls#7903: act join:<id> or leave:<id>, refused as the join command, is that command', () => {
  const refused = { ok: false, code: 'bad_input', phase: 'refused', wrong: 'act-not-offered', sent: false, try: { command: `join ${talk}`, name: 'hall lecture' } };
  assert.deepEqual(joinOfAct({ op: 'act', acts: [`join:${talk}`] }, refused), { op: 'join', activity: talk });
  assert.deepEqual(joinOfAct({ op: 'act', acts: ['join:hall lecture'] }, refused), { op: 'join', activity: talk }, 'by name, as the check found it');
  assert.deepEqual(joinOfAct({ op: 'act', acts: [`leave:${talk}`, 'for=30'] }, { ...refused, try: { command: `leave ${talk}` } }), { op: 'join', activity: talk, leave: true });
  assert.equal(joinOfAct({ op: 'act', acts: [`join:${talk}`, 'wave'] }, refused), null, 'one of several acts: refused as before');
  assert.equal(joinOfAct({ op: 'act', acts: [`sit:${talk}`] }, refused), null, 'another verb');
  assert.equal(joinOfAct({ op: 'act', acts: [`join:${talk}`] }, { ...refused, sent: true }), null, 'sent: the world answered');
  assert.equal(joinOfAct({ op: 'act', acts: [`join:${talk}`] }, { ...refused, try: { act: `sit:${talk}` } }), null, 'a thing with no roles: its own offer');
  assert.equal(joinOfAct({ op: 'join', activity: talk }, refused), null);
});

test('#5673: join and leave send the one form, waited for to its end; a seat taken on the way is asked once more', async () => {
  const plan = { ok: true, thing: talk, word: 'hall lecture', role: 'listener', place: 'listener', form: 'attend', act: [`attend:${talk}`, `seat=${benchR}/right`], seat: `${benchR}/right` };
  const d = recorder((r) => (r.op === 'join' ? plan : { ok: true, phase: 'done', sequence: 7 }));
  assert.deepEqual(await joinSteps(d.ask, { activity: talk }, d.end),
    { ok: true, joined: talk, word: 'hall lecture', role: 'listener', seat: `${benchR}/right`, next: 'you are the listener: hold `wait` for whoever comes, then talk with them: look names them and says how', step: 'wait', to_go: `leave ${talk}` });
  assert.deepEqual(d.asked, [{ op: 'join', step: 'plan', activity: talk }, { op: 'act', acts: [`attend:${talk}`, `seat=${benchR}/right`] }]);
  let acts = 0;
  const raced = recorder((r) => (r.op === 'join' ? (r.skip ? { ...plan, act: [`attend:${talk}`, `seat=${benchR}/left`], seat: `${benchR}/left` } : plan)
    : acts++ ? { ok: true, phase: 'done' } : { ok: false, code: 'slot-taken', detail: 'taken' }));
  assert.equal((await joinSteps(raced.ask, { activity: talk }, raced.end)).seat, `${benchR}/left`);
  assert.deepEqual(raced.asked[2], { op: 'join', step: 'plan', activity: talk, skip: [`${benchR}/right`] });
  // Any other refusal of a listener's join ends it with its own words: no new plan.
  const other = recorder((r) => (r.op === 'join' ? plan : { ok: false, code: 'link-full', detail: 'full' }));
  assert.equal((await joinSteps(other.ask, { activity: talk }, other.end)).code, 'link-full');
  assert.equal(other.asked.filter((r) => r.op === 'join').length, 1, 'planned once');
  const no = recorder((r) => (r.op === 'join' ? { ...plan, seat: undefined, act: [`take_the_lectern:${talk}`], role: 'speaker' } : { ok: false, code: 'link-full', detail: 'full' }));
  assert.deepEqual(await joinSteps(no.ask, { activity: talk, place: 'speaker' }, no.end), { ok: false, code: 'link-full', detail: 'full', joined: false, note: `you are not a member of the hall lecture (${talk}); use \`look\` to see where you can join` });
  // leave <id>: the command line, then its plan and its one form.
  assert.deepEqual(requestOf(['leave', talk]).req, { op: 'join', activity: talk, leave: true });
  assert.deepEqual(requestOf(['leave']).req, { op: 'join', leave: true }, 'souls#6477: none, the one thing it is in');
  assert.equal(requestOf(['leave', talk, 'x']).refused, 'leave-usage');
  assert.deepEqual(requestOf(['join', talk, 'speaker']).req, { op: 'join', activity: talk, place: 'speaker' });
  const out = recorder((r) => (r.op === 'join' ? { ok: true, thing: talk, word: 'hall lecture', role: 'speaker', form: 'step_down', act: [`step_down:${talk}`] } : { ok: true, phase: 'done' }));
  assert.deepEqual(await joinSteps(out.ask, { activity: talk, leave: true }, out.end), { ok: true, left: talk, role: 'speaker', next: 'you are free: `look`' });
  // soulsimulation#8451: then whether the body is still in a place of the thing, before it is told it is free
  assert.deepEqual(out.asked, [{ op: 'join', step: 'plan', activity: talk, leave: true }, { op: 'act', acts: [`step_down:${talk}`] }, { op: 'join', step: 'in', activity: talk }]);
  // Three listeners leaving at once: the world holds the thing for one act at a time (`thing-reserved`); asked again.
  let held = 2;
  const busy = recorder((r) => (r.op === 'join' ? { ok: true, thing: talk, word: 'hall lecture', role: 'listener', form: 'leave', act: [`leave:${talk}`] }
    : held-- > 0 ? { ok: false, code: 'thing-reserved', detail: 'held' } : { ok: true, phase: 'done' }));
  assert.equal((await joinSteps(busy.ask, { activity: talk, leave: true }, busy.end, { sleep: async () => {} })).left, talk);
  assert.equal(busy.asked.filter((r) => r.op === 'act').length, 3);
});

// soulsimulation#9725: an audience that comes together. Another Soul on its way to a seat has it, and the copy does not
// show it: the join gave up after three such seats, with others free.
test('soulsimulation#9725: with N free seats and N-1 of them held by Souls on their way, one join takes the last; it ends when none is left', async () => {
  const benches = [benchL, benchR, ...Array.from({ length: 4 }, (_, k) => id(120 + k))];
  const all = hall();
  for (const [k, b] of benches.slice(2).entries()) all.set(b, { id: b, name: `audience-${k}`, kind: BENCH.kind, parent: ground, pos: [(k - 1.5) * 2e6, 0, -2e6] });
  const seats = benches.flatMap((b) => Object.keys(BENCH.slots).map((s) => `${b}/${s}`));
  assert.equal(seats.length, 12);
  /** Ada's join where the seats `held` are other Souls', who walk to them: refused by name, as the world does. */
  const join = async (held, place, gone = 0) => {
    const rows = new Map(all);
    let sent = 0;
    const d = recorder((r) => {
      if (r.op === 'join') { const p = joinPlan(rows, r, roleCtx(rows, ada, [id(102), ada])); return p.code ? { ok: false, ...p } : { ok: true, ...p }; }
      const seat = r.acts.find((x) => x.startsWith('seat=')).slice(5);
      const sequence = ++sent;
      if (gone === sequence) rows.delete(talk);
      return held.has(seat) ? { ok: false, code: 'place-taken', detail: `${seat} is taken by Pip`, sequence } : { ok: true, phase: 'done', sequence };
    });
    const answer = await joinSteps(d.ask, { activity: talk, ...(place ? { place } : {}) }, d.end);
    return { answer, tried: d.asked.filter((r) => r.op === 'act').map((r) => r.acts.find((x) => x.startsWith('seat=')).slice(5)) };
  };
  // whichever seat is the last one, near or far
  for (const last of seats) {
    const { answer, tried } = await join(new Set(seats.filter((x) => x !== last)));
    assert.deepEqual([answer.ok, answer.seat], [true, last], JSON.stringify(answer));
    assert.equal(new Set(tried).size, tried.length, 'no seat is asked for twice');
  }
  for (const place of [undefined, 'listener']) {
    const { answer, tried } = await join(new Set(seats), place);
    assert.deepEqual([answer.ok, answer.joined, answer.code, tried.length], [false, false, 'role-taken', 12], 'each once, then it ends');
    assert.deepEqual([answer.sent, answer.sequence], [true, 12], 'the last ask the world refused');
    // the client takes a place it waited in line for with this join, and asks again only while nothing was sent
    let asks = 0;
    for (let n = 0; n < 3; n++) { const again = await join(new Set(seats), place); asks += again.tried.length; if (!lagging(again.answer)) break; }
    assert.equal(asks, 12, 'the world is asked once for each place, not again');
    assert.equal(answer.note, `you are not a member of the hall lecture (${talk}); 12 places were taken on the way and there is no other to try: \`wait\` until one frees, then \`join ${talk}${place ? ' listener' : ''}\``);
  }
  // the lecture ends meanwhile: said plainly, with no advice to wait for a place
  const over = await join(new Set(seats), undefined, 3);
  assert.deepEqual([over.answer.code, over.tried.length, over.answer.sent, over.answer.sequence], ['activity-missing', 3, true, 3]);
  assert.match(over.answer.note, /; 3 places were taken on the way, and then no place could be planned there: no activity /);
  assert.doesNotMatch(over.answer.note, /wait/);
  // a planner that names a refused seat again (an older daemon) does not keep it going
  const same = recorder((r) => (r.op === 'join' ? { ok: true, thing: talk, word: 'hall lecture', role: 'listener', form: 'attend', act: [`attend:${talk}`, `seat=${benchR}/right`], seat: `${benchR}/right` } : { ok: false, code: 'place-taken', detail: 'taken' }));
  assert.equal((await joinSteps(same.ask, { activity: talk }, same.end)).code, 'place-taken');
  assert.equal(same.asked.filter((r) => r.op === 'act').length, 2);
});

// soulsimulation#8451: a leave the world ended `done` while the body still holds its place there (its way out blocked
// by bodies for the whole way-out wait, #7973) is never "you are free": the plain fact and the rise to try again. Let
// out, it is free; when the copy cannot say, the answer says that.
test('soulsimulation#8451: a leave done with the body still in its place says so, never free', async () => {
  const plan = { ok: true, thing: talk, word: 'band', role: 'leader', form: 'leave_leader', act: [`leave_leader:${talk}`] };
  const kept = recorder((r) => (r.op === 'join' ? (r.step === 'in' ? { ok: true, in: true } : plan) : { ok: true, phase: 'done' }));
  const a = await joinSteps(kept.ask, { activity: talk, leave: true }, kept.end);
  assert.deepEqual(a, { ok: false, code: 'still-in-place', left: false, left_role: 'leader', held: talk,
    note: `you gave up the leader at the band (${talk}), but you still hold its place: the way out was blocked, so the world kept you standing there`,
    next: 'once a way is open: `act rise`, then `look`' });
  assert.doesNotMatch(JSON.stringify(a), /you are free/);
  const out = recorder((r) => (r.op === 'join' ? (r.step === 'in' ? { ok: true, in: false } : plan) : { ok: true, phase: 'done' }));
  assert.deepEqual(await joinSteps(out.ask, { activity: talk, leave: true }, out.end), { ok: true, left: talk, role: 'leader', next: 'you are free: `look`' });
  // the copy is from before the leave: asked again until the world has said, and never told as a blocked way
  let late = 2;
  const slow = recorder((r) => (r.op === 'join' ? (r.step === 'in' ? (late-- > 0 ? { ok: true, in: true, stale: true } : { ok: true, in: false }) : plan) : { ok: true, phase: 'done' }));
  assert.equal((await joinSteps(slow.ask, { activity: talk, leave: true }, slow.end)).left, talk);
  assert.equal(slow.asked.filter((r) => r.step === 'in').length, 3);
  const behind = recorder((r) => (r.op === 'join' ? (r.step === 'in' ? { ok: true, in: true, stale: true } : plan) : { ok: true, phase: 'done' }));
  const notYet = { ok: true, left: talk, role: 'leader', next: 'you gave up the leader at the band; the world has not shown yet whether your way out was clear: `look` says where you stand; still in its place, `act rise` steps out' };
  assert.deepEqual(await joinSteps(behind.ask, { activity: talk, leave: true }, behind.end), notYet, 'neither free nor blocked: nobody knows it yet');
  assert.equal(behind.asked.filter((r) => r.step === 'in').length, 4, 'and it ends');
  const unknown = recorder((r) => { if (r.step === 'in') throw Object.assign(new Error('x'), { code: 'daemon-not-answering' }); return r.op === 'join' ? plan : { ok: true, phase: 'done' }; });
  assert.deepEqual(await joinSteps(unknown.ask, { activity: talk, leave: true }, unknown.end), notYet, 'no answer at all is the same');
});

// #5795: the world refuses a sit whose way another body stands in (`place-way-taken`, P4e), as the stage 3 hall did
// for the first listener: Bo, still standing where it arrived, was in the way of the seat nearest Ada.
test('#5795: four Souls join the lecture one after another and each gets its own seat, one seat\'s way taken by a Soul standing by it', async () => {
  const slotOf = (name) => Object.keys(BENCH.slots).indexOf(name) + 1;
  const world = (stands) => {
    const seated = [];
    const rows = () => hall({ 'eden:listener': seated.map(([w]) => w) }, seated);
    // the act of `who` sitting in `seat` (`<bench>/<slot>`): refused while a Soul `stands` in its way, else seated
    const sit = (who, seat) => {
      const [bench, slot] = seat.split('/'), by = stands(seat, seated);
      if (seated.some(([, b, s]) => b === bench && s === slotOf(slot))) return { ok: false, code: 'place-taken', detail: 'taken' };
      if (by && by !== who) return { ok: false, code: 'place-way-taken', detail: `audience: ${by} stands in the way; ask again once it has moved, or ask it to move` };
      seated.push([who, bench, slotOf(slot)]);
      return { ok: true, phase: 'done' };
    };
    const join = (who, ids) => joinSteps(async (r) => {
      const all = rows(), p = joinPlan(all, r, roleCtx(all, who, ids));
      return p.code ? p : { ok: true, ...p };
    }, { activity: talk }, async (r) => sit(who, r.acts.find((a) => a.startsWith('seat=')).slice(5)));
    return { join, seated };
  };
  // Bo stands in the way of the first seat anyone tries until Bo itself sits
  let first = null;
  const { join: joinHall, seated } = world((seat, all) => (all.some(([w]) => w === bo) ? null : (first ??= seat) === seat ? bo : null));
  const answers = [];
  for (const [who, ids] of [[ada, [id(102), ada]], [bo, [id(103), bo]], [cy, [id(104), cy]], [me, mine]]) answers.push(await joinHall(who, ids));
  for (const a of answers) assert.equal(a.ok, true, JSON.stringify(a));
  assert.equal(new Set(answers.map((a) => a.seat)).size, 4, 'four different seats');
  assert.deepEqual(seated.map(([w]) => w), [ada, bo, cy, me], 'each sat in turn');
  assert.deepEqual(answers[0].passed_over, [{ seat: first, code: 'place-way-taken', detail: `audience: ${bo} stands in the way; ask again once it has moved, or ask it to move` }]);
  assert.notEqual(answers[0].seat, first, 'Ada sat in the next free seat');
  // Every free seat's way taken: the world's refusal, each seat passed over named, and the one next step.
  const blocked = world(() => cy);
  const none = await blocked.join(ada, [id(102), ada]);
  assert.equal(none.ok, false);
  assert.equal(none.code, 'place-way-taken');
  assert.equal(none.passed_over.length, 4, 'each free seat tried once');
  assert.match(none.note, /you are not a member of the hall lecture/);
  assert.match(none.note, new RegExp(`the way to each of the 4 places tried is taken: \`wait\` until that clears, then \`join ${talk}\``));
  assert.deepEqual(blocked.seated, []);
});

// soulsimulation#8796: the same at a thing whose places are its own (a card table's four, a shared meal's six, a chess
// table's white then black): the card gathering's host gave up at a table with three free places.
for (const [kind, role, word] of [['games/card_table.json', 'player', 'card table'], ['food/shared_meal.json', 'diner', 'shared meal']]) {
  test(`soulsimulation#8796: a join passes over the ${word}'s own place whose way is taken, and says once when each is`, async () => {
    const entry = entryAt(kind), table = id(81), { rows, ctx } = thingAt(entry, table), places = rolesOf(entry).find((r) => r.role === role).slots;
    const tried = [];
    const join = (blocked) => joinSteps(async (r) => { const p = joinPlan(rows, r, { ...ctx(), skip: r.skip }); return p.code ? p : { ok: true, ...p }; },
      { activity: table }, async (r) => { const at = String(r.acts[1]).split('=')[1]; tried.push(at); return blocked(at) ? { ok: false, code: 'place-way-taken', detail: `Bo stands in the way of ${at}` } : { ok: true, phase: 'done' }; });
    const sat = await join((at) => at === places[0]);
    assert.deepEqual([sat.ok, sat.role, tried], [true, role, places.slice(0, 2)], JSON.stringify(sat));
    assert.deepEqual(sat.passed_over, [{ seat: places[0], code: 'place-way-taken', detail: `Bo stands in the way of ${places[0]}` }]);
    tried.length = 0;
    const none = await join(() => true);
    assert.deepEqual([none.ok, none.joined, none.code, tried], [false, false, 'place-way-taken', [...places]], JSON.stringify(none));
    assert.match(none.note, new RegExp(`the way to each of the ${places.length} places tried is taken: \`wait\` until that clears, then \`join ${table}\``));
  });
}

// soulsimulation/soulsimulation#8853: the world now holds a sit whose way a still body is in, at most 60 s, and says
// so on the sit (`waits`, the world's words) where it refused it at once before. While another place is free the join
// takes it now, as on the refusal (#5795), never standing 60 s beside free seats; the one place left, it waits there
// and says for whom. The plain refusal is as before.
test('soulsimulation#8853: a join passes over a place whose sit waits on a still body; the only place, it waits and says so', async () => {
  const entry = entryAt('games/card_table.json'), table = id(81), { rows, ctx } = thingAt(entry, table), places = rolesOf(entry).find((r) => r.role === 'player').slots;
  const words = (at) => `${at}: Bo stands in the way and is told so; your sit waits, at most 60 s, and starts by itself once the way is clear`;
  const tried = [], waitsAsked = [], receipts = [];
  // `held(at)`: the sit at `at` is held; `after`: how the held sit ends once waited on (`receipt <sequence> --wait`)
  const join = (held, after = { ok: true, phase: 'done' }, req = {}) => joinSteps(async (r) => { const p = joinPlan(rows, r, { ...ctx(), skip: r.skip }); return p.code ? p : { ok: true, ...p }; },
    { activity: table, ...req }, async (r, o = {}) => {
      if (r.op === 'receipt') { receipts.push(r.sequence); return after; }
      const at = String(r.acts[1]).split('=')[1];
      tried.push(at); waitsAsked.push(o.waits === true);
      return held(at) && o.waits ? { ok: true, sent: true, sequence: 40 + tried.length, phase: 'running', stillRunning: true, waits: words(at) } : { ok: true, phase: 'done' };
    });
  const sat = await join((at) => at === places[0]);
  assert.deepEqual([sat.ok, sat.role, tried, receipts], [true, 'player', places.slice(0, 2), []], JSON.stringify(sat));
  assert.deepEqual(sat.passed_over, [{ seat: places[0], code: 'place-way-waits', detail: words(places[0]) }]);
  assert.deepEqual(waitsAsked, [true, true], 'each enter form is sent asking to hear of a wait');
  // every place held: each tried once, then it waits on the last one tried, and says for whom
  tried.length = 0;
  const waited = await join(() => true);
  assert.deepEqual([waited.ok, waited.role, tried.length, receipts], [true, 'player', places.length, [40 + places.length]], JSON.stringify(waited));
  assert.deepEqual(waited.waited, { seat: places.at(-1), detail: words(places.at(-1)) });
  assert.equal(waited.passed_over.length, places.length - 1);
  // the wait ends at its bound refused `place-way-taken`: the refusal of before, with the wait named
  tried.length = 0; receipts.length = 0;
  const refused = await join(() => true, { ok: false, phase: 'refused', code: 'place-way-taken', detail: 'Bo stands in the way' });
  assert.deepEqual([refused.ok, refused.joined, refused.code], [false, false, 'place-way-taken'], JSON.stringify(refused));
  assert.equal(refused.waited.seat, places.at(-1));
  assert.match(refused.note, /is taken: `wait` until that clears/);
});

test('soulsimulation#8853: the way to a passed-over place clears first: the next join is refused already_linked, and the answer is joined, with the place it has', async () => {
  const entry = entryAt('games/card_table.json'), table = id(81), places = rolesOf(entry).find((r) => r.role === 'player').slots, names = Object.keys(entry.slots);
  const run = async (given) => {
    let { rows, ctx } = thingAt(entry, table);
    const tried = [];
    const out = await joinSteps(async (r) => { const p = joinPlan(rows, r, { ...ctx(), skip: r.skip }); return p.code ? p : { ok: true, ...p }; }, { activity: table }, async (r) => {
      const at = String(r.acts[1]).split('=')[1];
      tried.push(at);
      if (tried.length === 1) return { ok: true, sent: true, sequence: 41, phase: 'running', stillRunning: true, waits: `${at}: Bo stands in the way` };
      // Bo steps away before the second form comes: the world seats this Soul at the first place, and says no to the second
      if (given) {
        ({ rows, ctx } = thingAt(entry, table, { linked: { 'eden:player': [me] } }));
        Object.defineProperty(rows.get(me), 'slot', { value: names.indexOf(places[0]) + 1 }).parent = table;
      }
      return { ok: false, phase: 'refused', code: 'already_linked', detail: 'you are linked to it already' };
    });
    return { out, tried };
  };
  const { out, tried } = await run(true);
  assert.deepEqual(tried, places.slice(0, 2));
  assert.deepEqual([out.ok, out.joined, out.role, out.seat, out.passed_over], [true, table, 'player', places[0], undefined], JSON.stringify(out));
  assert.doesNotMatch(JSON.stringify(out), /not a member/);
  // refused so with no place there in the copy: said as the refusal it is
  const { out: no } = await run(false);
  assert.deepEqual([no.ok, no.joined, no.code], [false, false, 'already_linked'], JSON.stringify(no));
});

test('soulsimulation#8796: a holder the copy does not name is said so in the places line, never by a bare id', () => {
  const FLOOR = entryAt('together/dance_floor.json'), table = id(81), far = `99${'ab'.repeat(15)}-0`, { rows, ctx } = thingAt(FLOOR, table, { linked: { 'eden:dj': [far] } });
  const said = placesText(openPlaces(rows, rows.get(table), ctx()), table);
  assert.ok(said.startsWith('dj: one your copy does not name; ') && !said.includes(far), said);
});

test('soulsimulation#8796: a plain join whose role has one place, its way taken, takes the other role\'s; a named one does not', async () => {
  const table = id(81), { rows, ctx } = thingAt(entryAt('games/chess_table.json'), table);
  const join = (req) => joinSteps(async (r) => { const p = joinPlan(rows, r, { ...ctx(), skip: r.skip }); return p.code ? p : { ok: true, ...p }; },
    { activity: table, ...req }, async (r) => (r.acts[0].startsWith('play_white') ? { ok: false, code: 'place-way-taken', detail: 'Bo stands in the way' } : { ok: true, phase: 'done' }));
  assert.deepEqual([(await join({})).role, (await join({ place: 'black' })).role], ['black', 'black']);
  const white = await join({ place: 'white' });
  assert.deepEqual([white.ok, white.code, white.passed_over.length], [false, 'place-way-taken', 1], JSON.stringify(white));
  assert.match(white.note, /; the way to the one place tried is taken: /);
  assert.ok(white.note.endsWith(`then \`join ${table} white\``), `the place asked for stays in the next step: ${white.note}`);
});

test('#5673 review: beds, posters and swings near are not offered; activities and crews stay first, the talk after them', () => {
  const BED = entryAt('rest/bed.json'), POSTER = entryAt('posters/poster.json'), SWINGS = entryAt('play/swings.json');
  const all = { ...kinds, ...rk, [BED.kind]: BED, [POSTER.kind]: POSTER, [SWINGS.kind]: SWINGS };
  for (const e of [BED, POSTER, SWINGS]) assert.deepEqual(rolesOf(e), [], `${e.kind} is not a talk`);
  assert.equal(rolesOf(LECTURE).length, 2);
  const [bed, poster, swings, eve] = [43, 44, 45, 46].map(id);
  const rows = hall();
  for (const [k, r] of [
    [bed, { id: bed, name: 'bed', kind: BED.kind, parent: ground, pos: [6e6, 0, 1e6] }],
    [poster, { id: poster, name: 'poster', kind: POSTER.kind, parent: ground, pos: [7e6, 0, 0] }],
    [swings, { id: swings, name: 'swings', kind: SWINGS.kind, parent: ground, pos: [5e6, 0, -1e6] }],
    body(46, 'Eve', 14, 0),
    [crew, withGoal({ id: crew, name: 'carry 10', kind: 'mars:carry_activity', parent: ground, started: false, members: [{ role: 'mars:front', body: ada, soul: id(102) }] }, { bay, slot: 1 })],
    [dance, { id: dance, name: 'dance', kind: `${DANCE}_activity`, parent: ground, started: true, members: [{ role: 'eden:lead', body: eve, soul: id(146) }] }],
  ]) rows.set(k, r);
  const entry = (r) => (r ? all[r.entry ?? r.kind] : null);
  const ctx = { served, kinds: all, mine, me, metres: metresOf(rows), entryOf: entry, at: placer(rows, (k) => rows.get(k)?.slot ?? null, entry) };
  const lines = toJoinLines(openNear(rows, ctx), [], { nameOf: (k) => rows.get(k)?.name ?? k });
  assert.equal(lines.length, 3, lines.join('\n'));
  assert.match(lines[0], new RegExp(`carry crew .*\\(${crew}, 6 m`));
  assert.match(lines[1], new RegExp(`Eve's dance-together \\(${dance}, 8 m`));
  assert.match(lines[2], new RegExp(`^the hall lecture \\(${talk}`));
  assert.ok(!lines.some((l) => /bed|poster|swings/.test(l)), 'no bed, poster or swings line');
  assert.equal(joinPlan(rows, { activity: bed }, ctx).code, 'activity-missing', 'join is for activities and talks only');
});

// #5430: a thing whose open role stands on the thing's own named places (a dance floor: one DJ at the deck, dancers on
// its floor), no seat near. Each own place is a slot of the thing; a node in it has its 1-based index. #5883: the
// dancers' one slot holds 120, each its own place on the floor (E16), so it is free while fewer than 120 stand in it.
test('#5430: a role on the thing\'s own named standing places is offered; join takes a free one of its own, never another role\'s', async () => {
  const FLOOR = entryAt('together/dance_floor.json'), fk = { [FLOOR.kind]: FLOOR };
  assert.deepEqual(rolesOf(FLOOR).map((r) => [r.role, r.enter, r.exit, r.own, r.seat, r.slots?.length]),
    [['dj', 'play_the_deck', 'stop_playing', 'place', null, 1], ['dancer', 'join_the_dance', 'leave_the_dance', 'spot', null, 1]]);
  const floor = id(50), dancers = Array.from({ length: 120 }, (_, k) => id(200 + k));
  const at = (linked = {}, standing = []) => {
    const rows = rowsOf([[floor, Object.defineProperty({ id: floor, name: 'dance-floor', kind: FLOOR.kind, parent: ground, pos: [0, 0, 4e6] }, 'linked', { value: linked })]]);
    for (const [who, slot] of standing) {
      if (!rows.has(who)) rows.set(who, { id: who, name: `d${slot}`, kind: 'souls:body', soul: `${who}s`, parent: ground, pos: [0, 0, 4e6] });
      Object.defineProperty(rows.get(who), 'slot', { value: slot }).parent = floor;
    }
    return rows;
  };
  const fe = (r) => (r ? fk[r.entry ?? r.kind] : null);
  const ctx = (rows) => ({ served, kinds: fk, mine, me, metres: metresOf(rows), entryOf: fe, at: placer(rows, (k) => rows.get(k)?.slot ?? null, fe) });
  const empty = at(), nameOf = (k) => empty.get(k)?.name ?? k;
  const [line] = toJoinLines(openNear(empty, ctx(empty)), [], { nameOf });
  assert.match(line, new RegExp(`^the dance floor \\(${floor}, [0-9.]+ m\\) has free places: dj, dancer \\(120\\)\\.`));
  assert.equal(commandIn(line), `join ${floor}`, 'the plain join takes a dancer\'s place');
  // Nobody at the deck yet: a plain join takes a place on the floor, never the deck (the DJ's place).
  const onFloor = [`join_the_dance:${floor}`, 'spot=on_the_floor'];
  assert.deepEqual(joinPlan(empty, { activity: floor }, ctx(empty)),
    { thing: floor, word: 'dance floor', role: 'dancer', present: ['Ada', 'Bo'], place: 'dancer', form: 'join_the_dance', act: onFloor, part: { act: 'dance', while: { field: 'playing', is: true }, starter: 'dj', starter_by: [] } });
  // #5873: the DJ's join names the deck, its own place (#8306), so it never lands on a dancer's place
  assert.deepEqual(joinPlan(empty, { activity: floor, place: 'dj' }, ctx(empty)).act, [`play_the_deck:${floor}`, 'place=at_the_deck']);
  // Ada at the deck (slot 1) and Bo on the floor (slot 2): the next dancer takes the floor too; 119 places are free.
  const busy = at({ 'eden:dj': [ada], 'eden:dancer': [bo] }, [[ada, 1], [bo, 2]]);
  assert.deepEqual(joinPlan(busy, { activity: floor }, ctx(busy)).act, onFloor);
  assert.match(toJoinLines(openNear(busy, ctx(busy)), [], { nameOf: (k) => busy.get(k)?.name ?? k })[0], /, dj Ada, dancer Bo\) has free places: dancer \(119\)\./);
  // 119 on the floor: one place left. 120: refused by name; a plain join never takes the DJ's place.
  const most = at({}, dancers.slice(1).map((d) => [d, 2]));
  assert.deepEqual(joinPlan(most, { activity: floor }, ctx(most)).act, onFloor);
  const full = at({}, dancers.map((d) => [d, 2]));
  assert.equal(joinPlan(full, { activity: floor }, ctx(full)).code, 'seats-full');
  assert.equal(joinPlan(full, { activity: floor, place: 'dancer' }, ctx(full)).code, 'role-taken');
  // #5873: a join refused place-taken (the floor filled while this Soul walked) plans once more without it, and with no
  // other place of the dancer's answers that the dancer's places are taken.
  const planned = (skip = []) => joinPlan(empty, { activity: floor, skip }, ctx(empty));
  assert.equal(planned(['on_the_floor']).code, 'role-taken');
  const lost = recorder((r) => (r.op === 'join' ? (planned(r.skip).act ? { ok: true, ...planned(r.skip) } : planned(r.skip)) : { ok: false, code: 'place-taken', detail: 'full' }));
  assert.equal((await joinSteps(lost.ask, { activity: floor }, lost.end)).code, 'role-taken');
  assert.deepEqual(lost.asked.filter((r) => r.op === 'act').map((r) => r.acts[1]), ['spot=on_the_floor']);
});

// souls#6714: the DJ's exit form (`stop_playing`) needs the music off; its own `stop_the_music` sets it. Leave while the
// music plays sends that first, then the exit, so the DJ's leave is taken; with the music off, the exit alone. A
// dancer's leave needs nothing and is sent alone.
// souls#6488's rehearsal: a dancer on a floor with nobody at the deck heard only "(not now)", and its look said "stay as
// long as you like"; it waited out its run with no music. The member's line now says the part is not under way, who
// starts it (the role whose own form sets the field), and who holds that role or the command that takes it.
test('souls#6488: a dancer\'s look line says the dance is not under way and who starts it', () => {
  const FLOOR = entryAt('together/dance_floor.json'), fk = { [FLOOR.kind]: FLOOR }, floor = id(50);
  const at = (playing, linked, standing) => {
    const row = Object.defineProperty({ id: floor, name: 'dance-floor', kind: FLOOR.kind, parent: ground, pos: [0, 0, 4e6] }, 'linked', { value: linked });
    Object.defineProperty(row, 'fields', { value: new Map([[FLOOR.state.playing.n, playing ? 1 : 0]]) });
    const rows = rowsOf([[floor, row]]);
    for (const [who, slot] of standing) Object.defineProperty(rows.get(who), 'slot', { value: slot }).parent = floor;
    return rows;
  };
  const fe = (r) => (r ? fk[r.entry ?? r.kind] : null);
  const line = (rows) => toJoinLines(openNear(rows, { served, kinds: fk, mine, me, metres: metresOf(rows), entryOf: fe, at: placer(rows, (k) => rows.get(k)?.slot ?? null, fe) }), [], { nameOf: (k) => rows.get(k)?.name ?? k })[0];
  const alone = line(at(false, { 'eden:dancer': [me] }, [[me, 2]]));
  assert.match(alone, new RegExp(`^you are the dancer at the dance floor .*: stay as long as you like; dance is not under way: the dj starts it \\(taking that place sets playing true\\); nobody holds it: \`join ${floor} dj\` takes it \\(it leaves your own place first\\), or ask a Soul near; to go: \`leave ${floor}\`$`));
  const dj = at(false, { 'eden:dj': [ada], 'eden:dancer': [me] }, [[ada, 1], [me, 2]]);
  assert.match(line(dj), /dance is not under way: the dj starts it \(taking that place sets playing true\); Ada holds it/);
  assert.doesNotMatch(line(at(true, { 'eden:dj': [ada], 'eden:dancer': [me] }, [[ada, 1], [me, 2]])), /not under way/);
  // not a member: the line is as it was
  assert.doesNotMatch(line(at(false, {}, [])), /not under way/);
});

// #8306: the DJ's exit turns the music off and leaves the deck in one act (`stop_playing` sets `playing` false), so it
// is never refused while the music plays and nothing is sent before it.
test('souls#6714: a DJ\'s leave while the music plays is one act, which stops the music and leaves the deck', async () => {
  const FLOOR = entryAt('together/dance_floor.json'), fk = { [FLOOR.kind]: FLOOR }, floor = id(50);
  assert.deepEqual(rolesOf(FLOOR).map((r) => [r.role, r.ready ?? null]), [['dj', null], ['dancer', null]]);
  const at = (playing, linked) => {
    const row = Object.defineProperty({ id: floor, name: 'dance-floor', kind: FLOOR.kind, parent: ground, pos: [0, 0, 4e6] }, 'linked', { value: linked });
    Object.defineProperty(row, 'fields', { value: new Map([[FLOOR.state.playing.n, playing ? 1 : 0]]) });
    const rows = rowsOf([[floor, row]]);
    for (const [who, slot] of [[me, 1], [bo, 2]]) Object.defineProperty(rows.get(who), 'slot', { value: slot }).parent = floor;
    return rows;
  };
  const fe = (r) => (r ? fk[r.entry ?? r.kind] : null);
  const ctx = (rows) => ({ served, kinds: fk, mine, me, metres: metresOf(rows), entryOf: fe, at: placer(rows, (k) => rows.get(k)?.slot ?? null, fe) });
  const on = at(true, { 'eden:dj': [me], 'eden:dancer': [bo] });
  assert.deepEqual(joinPlan(on, { activity: floor, leave: true }, ctx(on)),
    { thing: floor, word: 'dance floor', role: 'dj', form: 'stop_playing', act: [`stop_playing:${floor}`] });
  const dancer = at(true, { 'eden:dj': [bo], 'eden:dancer': [me] });
  assert.deepEqual(joinPlan(dancer, { activity: floor, leave: true }, ctx(dancer)),
    { thing: floor, word: 'dance floor', role: 'dancer', form: 'leave_the_dance', act: [`leave_the_dance:${floor}`] });
  // The music on: the exit alone is sent, and the leave is taken.
  const out = recorder((r) => (r.op === 'join' ? { ok: true, ...joinPlan(on, r, ctx(on)) } : { ok: true }));
  assert.deepEqual(await joinSteps(out.ask, { activity: floor, leave: true }, out.end), { ok: true, left: floor, role: 'dj', next: 'you are free: `look`' });
  assert.deepEqual(out.asked.filter((r) => r.op === 'act').map((r) => r.acts), [[`stop_playing:${floor}`]]);
  // The exit refused: not left.
  const no = recorder((r) => (r.op === 'join' ? { ok: true, ...joinPlan(on, r, ctx(on)) } : { ok: false, code: 'field_differs' }));
  assert.equal((await joinSteps(no.ask, { activity: floor, leave: true }, no.end)).left, false);
});

// #5883: a role's seats come from the activity's room or place, at any distance, never from the room next door;
// outdoors only, the role's radius (12 m), and only seats outdoors too.
test('#5883: a lecture in a large hall fills the hall\'s seats beyond 12 m and never takes a seat in the room next door', () => {
  const [floorId, hallRoom, side, far, near, sideBench, pavilion, out1, out2] = [60, 61, 62, 63, 64, 65, 66, 67, 68].map(id);
  const box = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  const room = (rid, name, parent, outline) => [rid, Object.defineProperty({ id: rid, name, kind: 'eden:room', parent, pos: [0, 0, 0] }, 'outline', { value: outline })];
  const bench = (bid, name, parent, x, z) => [bid, { id: bid, name, kind: BENCH.kind, parent, pos: [x * 1e6, 0, z * 1e6] }];
  const lecture = (parent, x, z, linked) => [talk, Object.defineProperty({ id: talk, name: 'presentation-lectern', kind: LECTURE.kind, parent, pos: [x * 1e6, 0, z * 1e6] }, 'linked', { value: linked })];
  const sit = (rows, seated) => { for (const [who, b, slot] of seated) Object.defineProperty(rows.get(who), 'slot', { value: slot }).parent = b; return rows; };
  // One floor, two rooms: a hall 40 m deep (x -10..10 m, z 0..40 m) and a small room beside it (x 10..16 m), the wall
  // between them at x 10 m. The lecture stands in the hall at (8, 4); the side room's bench is 4 m from it, the hall's
  // back bench 22 m.
  const building = (linked = {}, seated = [], more = []) => sit(rowsOf([
    [floorId, { id: floorId, name: 'hall floor', kind: 'eden:floor', parent: ground, pos: [0, 0, 0] }],
    room(hallRoom, 'great hall', floorId, box(-10_000, 0, 10_000, 40_000)),
    room(side, 'side room', floorId, box(10_000, 0, 16_000, 6_000)),
    lecture(floorId, 8, 4, linked),
    bench(far, 'hall back bench', floorId, 8, 26),
    bench(sideBench, 'side room bench', floorId, 12, 4),
    ...more,
  ]), seated);
  const rows = building();
  assert.equal(spaceOf(rows, talk), hallRoom, 'the lecture is in the hall, found by the hall\'s outline on its floor');
  assert.equal(spaceOf(rows, sideBench), side);
  const plan = joinPlan(rows, { activity: talk }, roleCtx(rows));
  assert.equal(plan.role, 'listener');
  assert.match(plan.seat, new RegExp(`^${far}/`), 'the hall\'s bench 22 m away, not the side room\'s 4 m away');
  // The hall's two seats held: full, though the room next door has two free seats within 12 m.
  const full = building({ 'eden:listener': [ada, bo] }, [[ada, far, 1], [bo, far, 2]]);
  assert.equal(joinPlan(full, { activity: talk }, roleCtx(full)).code, 'seats-full');
  // A hall with a front bench too: nearest first, the back one still the hall's.
  const two = building({}, [], [bench(near, 'hall front bench', floorId, 6, 8)]);
  assert.match(joinPlan(two, { activity: talk }, roleCtx(two)).seat, new RegExp(`^${near}/`), 'nearest first in the hall');
  assert.match(joinPlan(two, { activity: talk, skip: [`${near}/left`, `${near}/right`] }, roleCtx(two)).seat, new RegExp(`^${far}/`));
  // Outdoors (on the open ground): the radius, and only seats outdoors. A bench 8 m off counts; one 15 m off does not,
  // nor one in a pavilion 3 m off.
  const open = (seated = []) => sit(rowsOf([
    room(pavilion, 'pavilion', ground, box(-3_000, 2_000, 3_000, 6_000)),
    lecture(ground, 0, 0, seated.length ? { 'eden:listener': seated.map(([w]) => w) } : {}),
    bench(out1, 'field bench', ground, 0, -8),
    bench(out2, 'far field bench', ground, 0, -15),
    bench(sideBench, 'pavilion bench', pavilion, 0, 3),
  ]), seated);
  assert.equal(spaceOf(open(), talk), null, 'on the open ground');
  assert.match(joinPlan(open(), { activity: talk }, roleCtx(open())).seat, new RegExp(`^${out1}/`));
  const fullOut = open([[ada, out1, 1], [bo, out1, 2]]);
  assert.equal(joinPlan(fullOut, { activity: talk }, roleCtx(fullOut)).code, 'seats-full', 'neither the far field bench nor the pavilion\'s');
});

// #6090: several presenters (the hall panel, #6092): `look` names each holder of a role held by several and who has the
// floor, read from the entry's own `roles.now.floor`; a plain `join` or `any` takes only an `optional` role, never
// the `replaceable` moderator, and its refusal names the commands that do. Nothing here names a kind.
test('#6090: look names every speaker and who has the floor; a plain join never takes the moderator\'s place', () => {
  const PANEL = entryAt('hall/panel.json');
  assert.equal(floorLink(PANEL), 'floor', 'the panel\'s floor is a link of its own');
  assert.equal(floorLink(LECTURE), null, 'the lecture\'s floor is its speaker role: its lines read as before');
  assert.deepEqual(rolesOf(PANEL).map((r) => [r.role, r.need, r.enter, r.exit]),
    [['speaker', 'required', 'take_a_place', 'step_down'], ['listener', 'optional', 'attend', 'leave'], ['moderator', 'replaceable', 'moderate', 'stop_moderating']],
    'the floor is not a role: no join takes it');
  const panel = id(70);
  // speakers stand at the panel's own places (`[body, 1-based slot]`), others sit on the benches (`[body, bench, slot]`)
  const panelOf = (entry, linked = {}, standing = [], seated = []) => {
    const pk = { [entry.kind]: entry, [BENCH.kind]: BENCH }, pe = (r) => (r ? pk[r.entry ?? r.kind] : null);
    const rows = rowsOf([
      [panel, Object.defineProperty({ id: panel, name: 'panel', kind: entry.kind, parent: ground, pos: [0, 0, 4e6] }, 'linked', { value: linked })],
      [benchL, { id: benchL, name: 'audience-left', kind: BENCH.kind, parent: ground, pos: [-1.4e6, 0, 0] }],
      [benchR, { id: benchR, name: 'audience-right', kind: BENCH.kind, parent: ground, pos: [1.4e6, 0, 0] }],
    ]);
    for (const [who, slot] of standing) Object.defineProperty(rows.get(who), 'slot', { value: slot }).parent = panel;
    for (const [who, bench, slot] of seated) Object.defineProperty(rows.get(who), 'slot', { value: slot }).parent = bench;
    const ctx = (as = me, ids = mine) => ({ served, kinds: pk, mine: ids, me: as, metres: metresOf(rows), entryOf: pe, at: placer(rows, (k) => rows.get(k)?.slot ?? null, pe) });
    return { rows, ctx, nameOf: (k) => rows.get(k)?.name ?? k };
  };
  const lineOf = ({ rows, ctx, nameOf }, c = ctx()) => toJoinLines(openNear(rows, c), [], { nameOf })[0];
  const stays = `You are not a member. Joining walks you to your place and you stay until you send \`leave ${panel}\``;

  // 2.3: nobody holds the floor: the line says it is open; the plain join comes last (the strangers' policy runs it)
  const empty = panelOf(PANEL);
  const open = lineOf(empty);
  assert.equal(open, `the hall panel (${panel}, 7.2 m, the floor is open) has free places: speaker (4), listener (4), moderator. ${stays}: \`join ${panel} speaker\` or \`join ${panel} moderator\` or \`join ${panel}\``);
  assert.equal(commandIn(open), `join ${panel}`);
  assert.equal(joinPlan(empty.rows, { activity: panel }, empty.ctx()).role, 'listener');
  assert.deepEqual(joinPlan(empty.rows, { activity: panel, place: 'moderator' }, empty.ctx()),
    { thing: panel, word: 'hall panel', role: 'moderator', present: ['Ada', 'Bo'], place: 'moderator', form: 'moderate', act: [`moderate:${panel}`, `seat=${benchR}/right`], seat: `${benchR}/right`, acts: ['open_the_floor'] });

  // 2.1, 2.3: two speakers at their own places, Bo with the floor, Cy moderating, Frame listening
  const linked = { 'eden:speaker': [ada, bo], 'eden:floor': [bo], 'eden:moderator': [cy], 'eden:listener': [frame] };
  const two = panelOf(PANEL, linked, [[ada, 1], [bo, 2]], [[cy, benchL, 1], [frame, benchL, 2]]);
  assert.equal(lineOf(two), `the hall panel (${panel}, 7.2 m, speakers Ada and Bo, listener "rack frame 1", moderator Cy, Bo has the floor) has free places: speaker (2), listener (2). ${stays}: \`join ${panel} speaker\` or \`join ${panel}\``);
  assert.deepEqual(joinPlan(two.rows, { activity: panel, place: 'speaker' }, two.ctx()).act, [`take_a_place:${panel}`, 'place=place_3'], 'a third speaker gets the next free place');
  // each speaker's own line says who has the floor
  assert.equal(lineOf(two, two.ctx(bo, [id(103), bo])), `you are the speaker at the hall panel (${panel}, speakers Ada and Bo, listener "rack frame 1", moderator Cy), you have the floor: stay as long as you like; yours to send here: take_the_floor (\`act <verb>:${panel}\`); Ada and Cy are here with you, to talk to: \`converse start Ada "<words>"\`; to go: \`leave ${panel}\``);
  assert.equal(lineOf(two, two.ctx(ada, [id(102), ada])), `you are the speaker at the hall panel (${panel}, speakers Ada and Bo, listener "rack frame 1", moderator Cy), Bo has the floor: stay as long as you like; yours to send here: take_the_floor (\`act <verb>:${panel}\`); Bo and Cy are here with you, to talk to: \`converse start Bo "<words>"\`; to go: \`leave ${panel}\``);
  // four speakers: the place is refused naming each of them
  const four = panelOf(PANEL, { 'eden:speaker': [ada, bo, cy, frame2] }, [[ada, 1], [bo, 2], [cy, 3], [frame2, 4]]);
  assert.match(lineOf(four), new RegExp(`, speakers Ada, Bo, Cy and "rack frame 2", the floor is open\\) has free places: listener \\(4\\), moderator\\.`));
  assert.match(joinPlan(four.rows, { activity: panel, place: 'speaker' }, four.ctx()).detail, /^speaker by Ada, Bo, Cy, "rack frame 2";/);

  // 2.2: the same panel with its moderator listed first and two seats for listeners (no kind named: any entry so made):
  // a plain join or any takes a listener's seat, never the moderator's, and with the listeners full it names the
  // commands that join the others
  const MOD_FIRST = structuredClone(PANEL), { moderator: mod, ...rest } = MOD_FIRST.links;
  MOD_FIRST.links = { moderator: mod, ...rest, listener: { ...rest.listener, most: 2 } };
  const { moderator: modRole, ...otherRoles } = MOD_FIRST.roles;
  MOD_FIRST.roles = { moderator: modRole, ...otherRoles }; // souls#6477: the roles' order is the entry's roles
  const firstFree = panelOf(MOD_FIRST);
  for (const place of [undefined, 'any']) assert.equal(joinPlan(firstFree.rows, { activity: panel, place }, firstFree.ctx()).role, 'listener', `${place ?? 'plain'}: a listener`);
  const heard = panelOf(MOD_FIRST, { 'eden:listener': [ada, bo] }, [], [[ada, benchL, 1], [bo, benchL, 2]]);
  const refused = { code: 'seats-full', detail: `the listener places at the hall panel (${panel}) are full, held by Ada and Bo; a plain join never takes the moderator or speaker place; free: moderator, speaker (4): \`join ${panel} moderator\` or \`join ${panel} speaker\`` };
  for (const place of [undefined, 'any']) assert.deepEqual(joinPlan(heard.rows, { activity: panel, place }, heard.ctx()), refused);
  assert.equal(joinPlan(heard.rows, { activity: panel, place: 'moderator' }, heard.ctx()).form, 'moderate', 'asked by name, the moderator\'s form');
  assert.equal(lineOf(heard).match(/`join [^`]*`/g).join(), `\`join ${panel} moderator\`,\`join ${panel} speaker\``, 'no plain join on the line');
});

// souls#6477: one `join` and one `leave` for every activity. A thing is joinable when a declared role has one form that
// links it and one that unlinks it; a plain join takes a role that says `open` (entries here carry `open: true` and
// `part` as fixtures, as souls#6592 writes them), the one with the fewest holders first.
const GAMES = ['games/chess_table', 'games/card_table', 'play/pool_table', 'play/petanque_piste', 'play/tennis_court', 'play/see_saw', 'play/frisbee'];
const opened = (e) => ({ ...e, roles: Object.fromEntries(Object.entries(e.roles).map(([k, v]) => [k, k === 'now' ? v : { ...v, open: true }])) });
const thingAt = (entry, tid, { linked = {}, standing = [], x = 0, z = 4, more = [] } = {}) => {
  const ek = { [entry.kind]: entry }, ee = (r) => (r ? ek[r.entry ?? r.kind] : null);
  const rows = rowsOf([[tid, Object.defineProperty({ id: tid, name: local6477(entry.kind), kind: entry.kind, parent: ground, pos: [x * 1e6, 0, z * 1e6] }, 'linked', { value: linked })], ...more]);
  for (const [who, slot] of standing) Object.defineProperty(rows.get(who), 'slot', { value: slot }).parent = tid;
  const ctx = (as = me, ids = mine) => ({ served, kinds: ek, mine: ids, me: as, metres: metresOf(rows), entryOf: ee, at: placer(rows, (k) => rows.get(k)?.slot ?? null, ee) });
  return { rows, ctx };
};
const local6477 = (k) => k.replace(/^[^:]*:/, '');

test('souls#6477 A2: each of the seven games is joinable, listed in to_join with its plain join, and join plans its own form', () => {
  const game = id(80);
  for (const f of GAMES) {
    const raw = entryAt(`${f}.json`), entry = opened(raw);
    assert.ok(rolesOf(raw).length > 0, `${raw.kind}: its declared roles join and leave by its own forms`);
    const { rows, ctx } = thingAt(entry, game);
    const lines = toJoinLines(openNear(rows, ctx()), [], { nameOf: (k) => rows.get(k)?.name ?? k });
    assert.equal(lines.length, 1, `${raw.kind}: ${lines.join('\n')}`);
    assert.equal(commandIn(lines[0]), `join ${game}`, `${raw.kind}: the line ends in the plain join`);
    const plan = joinPlan(rows, { activity: game }, ctx());
    assert.ok(plan.form && plan.act[0].startsWith(`${plan.form}:${game}`), `${raw.kind}: ${JSON.stringify(plan)}`);
    assert.equal(joinPlan(rows, { activity: game, leave: true }, ctx()).code, 'not-joined');
  }
  // souls#6592: the see-saw's rider is open, so a plain join takes an end.
  const seesaw = entryAt('play/see_saw.json');
  assert.equal(joinPlan(thingAt(seesaw, game).rows, { activity: game }, thingAt(seesaw, game).ctx()).role, 'rider');
  // Saying nothing of `open`, a required role is never taken by a plain join: asked for by name only (today's rule).
  const { open: _, ...rider } = seesaw.roles.rider;
  const { rows, ctx } = thingAt({ ...seesaw, roles: { rider } }, game);
  assert.match(joinPlan(rows, { activity: game }, ctx()).detail, new RegExp(`\`join ${game} rider\``));
  // A bed's or the swings' link with forms is no declared role: still not offered.
  for (const f of ['rest/bed.json', 'play/swings.json', 'posters/poster.json']) assert.deepEqual(rolesOf(entryAt(f)), [], f);
});

test('souls#6477 A1: a plain join at the chess table seats the first as white and the next as black; leave frees each', () => {
  const chess = opened(entryAt('games/chess_table.json')), table = id(81);
  const first = thingAt(chess, table);
  assert.deepEqual(joinPlan(first.rows, { activity: table }, first.ctx()), { thing: table, word: 'chess table', role: 'white', present: ['Ada', 'Bo'], place: 'white', form: 'play_white', act: [`play_white:${table}`], acts: ['move_white', 'resign_white'], asks: { move_white: 'from=<count> to=<count> (`help chess table` says what to write)' }, turn: { field: 'turn', is: 'white', begins: ['begin'] } });
  const second = thingAt(chess, table, { linked: { 'eden:white': [ada] }, standing: [[ada, 1]] });
  assert.equal(joinPlan(second.rows, { activity: table }, second.ctx()).role, 'black');
  assert.match(toJoinLines(openNear(second.rows, second.ctx()), [], { nameOf: (k) => second.rows.get(k)?.name ?? k })[0], new RegExp(`white Ada\\) has free places: black\\. .*: \`join ${table}\`$`));
  const both = thingAt(chess, table, { linked: { 'eden:white': [ada], 'eden:black': [me] }, standing: [[ada, 1], [me, 2]] });
  assert.equal(joinPlan(both.rows, { activity: table }, both.ctx(ada, [id(102), ada])).code, 'already-joined');
  assert.deepEqual(joinPlan(both.rows, { activity: table, leave: true }, both.ctx()).act, [`leave_black:${table}`]);
  assert.deepEqual(joinPlan(both.rows, { activity: table, leave: true }, both.ctx(ada, [id(102), ada])).act, [`leave_white:${table}`]);
  // Full: the refusal names no closed role (every role is open) and the next step
  const eve = id(46);
  both.rows.set(eve, { id: eve, name: 'Eve', kind: 'souls:body', soul: id(146), parent: ground, pos: [5e6, 0, 0] });
  assert.equal(joinPlan(both.rows, { activity: table }, both.ctx(eve, [id(146), eve])).detail,
    `the white and black places at the chess table (${table}) are full, held by Ada and Me; free: none; a place frees when its holder leaves: \`wait\`, then \`join ${table}\`; or wait in line for a white place: \`join ${table} --wait-in-line\``);
});

// souls#6488's rehearsal: two Souls joined the chess table with a plain `join` a second apart. The first walked to
// white; the second's copy still showed white free, so its join planned white too and was refused place-taken, twice,
// before it sent `play_black` itself. A plain join whose role another took on the way plans once more without it.
test('souls#6488: a plain join whose role another Soul took on its way takes the next free role; a named role does not', async () => {
  const chess = opened(entryAt('games/chess_table.json')), table = id(81), { rows, ctx } = thingAt(chess, table);
  const planned = (req) => joinPlan(rows, req, ctx()), plan = (r) => { const p = planned(r); return p.code ? p : { ok: true, ...p }; };
  assert.equal(planned({ activity: table, skip: ['role:white'] }).role, 'black');
  const taken = { ok: false, code: 'place-taken', detail: 'slot 1 of chess-table is taken by Ada' };
  const d = recorder((r) => (r.op === 'join' ? plan(r) : r.acts[0].startsWith('play_white') ? taken : { ok: true, phase: 'done' }));
  const a = await joinSteps(d.ask, { activity: table }, d.end);
  assert.deepEqual([a.ok, a.joined, a.role], [true, table, 'black']);
  assert.deepEqual(d.asked.filter((r) => r.op === 'act').map((r) => r.acts[0]), [`play_white:${table}`, `play_black:${table}`]);
  // white asked for by name: the refusal is the answer, nothing else is tried
  const named = recorder((r) => (r.op === 'join' ? plan(r) : taken));
  assert.equal((await joinSteps(named.ask, { activity: table, place: 'white' }, named.end)).code, 'place-taken');
  assert.equal(named.asked.filter((r) => r.op === 'act').length, 1);
  // both taken on the way: the second refusal is the answer, after one more plan
  const both = recorder((r) => (r.op === 'join' ? plan(r) : taken));
  const b = await joinSteps(both.ask, { activity: table }, both.end);
  assert.deepEqual([b.code, b.joined], ['place-taken', false]);
  assert.match(b.note, /the black place was taken on the way and no other place is free: `wait`, then `look`$/);
  assert.equal(both.asked.filter((r) => r.op === 'act').length, 2);
});

// souls#6488's rehearsal: the speaker who joined a lecture with slides heard only "hold `wait`" and found show_slide by
// inspect four minutes on. A role's own acts (the forms only its holder sends, its leave apart) are named after the wait.
test('souls#6488: the join answer names the acts only the role\'s holder sends there; a role with none is as it was', async () => {
  const LECTURE = entryAt('hall/screen_lecture.json');
  const speaker = rolesOf(LECTURE).find((r) => r.role === 'speaker'), listener = rolesOf(LECTURE).find((r) => r.role === 'listener');
  assert.ok(speaker.acts.includes('show_slide') && !speaker.acts.includes(speaker.exit), JSON.stringify(speaker.acts));
  assert.equal(listener.acts, undefined);
  const talk = id(60), plan = { ok: true, thing: talk, word: 'screen lecture', role: 'speaker', place: 'speaker', form: speaker.enter, act: [`${speaker.enter}:${talk}`], acts: speaker.acts };
  const d = recorder((r) => (r.step === 'plan' ? plan : { ok: true, phase: 'done' }));
  const a = await joinSteps(d.ask, { activity: talk, place: 'speaker' }, d.end);
  assert.equal(a.yours, `yours to send here: ${speaker.acts.join(', ')} (\`act <verb>:${talk}\`)`);
  assert.equal(a.next, 'you are the speaker: while you stay you may send what is yours to send (the commands are in yours), or hold `wait` for what comes', 'one message; its one command stays wait');
  assert.equal(commandIn(a.next), 'wait');
  const none = recorder((r) => (r.step === 'plan' ? { ...plan, role: 'listener', acts: undefined } : { ok: true, phase: 'done' }));
  assert.equal((await joinSteps(none.ask, { activity: talk }, none.end)).yours, undefined);
});

test('souls#6477 A3: four plain joins at the tennis court are four players; two open roles of two places each fill two and two', () => {
  const court = opened(entryAt('play/tennis_court.json')), cid = id(82), who = [ada, bo, cy, me];
  const holders = [];
  for (const w of who) {
    const { rows, ctx } = thingAt(court, cid, { linked: holders.length ? { 'eden:player': holders.map(([b]) => b) } : {}, standing: holders });
    const p = joinPlan(rows, { activity: cid }, ctx(w, [w]));
    assert.equal(p.role, 'player', JSON.stringify(p));
    holders.push([w, Object.keys(court.slots).indexOf(p.act[1].split('=')[1]) + 1]);
  }
  assert.equal(new Set(holders.map(([, s]) => s)).size, 4, 'four places');
  // A fixture: two sides, each open with two places; no side rule, the fewest holders first, then the entry's order.
  const SIDES = structuredClone(court);
  SIDES.links = { red: { ...court.links.player, n: 1, most: 2 }, blue: { ...court.links.player, n: 2, most: 2 } };
  SIDES.roles = { red: { need: 'required', open: true }, blue: { need: 'required', open: true } };
  const formsOf = (side) => ({ [`join_${side}`]: { who: 'anyone', starts: 'act', effects: [{ change: 'link', link: side, from: 'actor' }] },
    [`leave_${side}`]: { who: { link: side }, starts: 'act', effects: [{ change: 'unlink', link: side, from: 'actor' }] } });
  SIDES.forms = { ...formsOf('red'), ...formsOf('blue') };
  const linked = { 'eden:red': [], 'eden:blue': [] }, took = [];
  for (const w of who) {
    const { rows, ctx } = thingAt(SIDES, cid, { linked: structuredClone(linked) });
    const p = joinPlan(rows, { activity: cid }, ctx(w, [w]));
    linked[`eden:${p.role}`].push(w);
    took.push(p.role);
  }
  assert.deepEqual(took, ['red', 'blue', 'red', 'blue']);
});

// soulsimulation#10351: two pick into a basket; what `look` names is the activity on it, what anybody says is the basket.
test('soulsimulation#10351: leave by the thing an activity is played at, or by its words, is the leave of that activity', () => {
  const basket = id(60), pick = id(61), talkId = id(62), other = id(63);
  const list = { ...served, activities: [...served.activities, { kind: 'eden:harvest_together', name: 'eden:harvest_together', word: 'harvest-together', at: 'eden:harvest_together', roles: [{ role: 'eden:one', most: 1 }, { role: 'eden:other', most: 1 }] }] };
  const thing = (n) => [n, { id: n, name: 'harvest basket', kind: 'eden:harvest_together', parent: ground, pos: [0, 0, 4e6] }];
  const picking = (who) => [pick, { id: pick, kind: 'eden:harvest_together_activity', parent: basket, started: true, members: [{ role: 'eden:one', body: who, soul: id(98) }, { role: 'eden:other', body: ada }] }];
  const talk = [talkId, { id: talkId, kind: 'souls:conversation', parent: ground, members: [{ role: 'souls:opener', body: me, soul: id(99) }, { role: 'souls:member', body: bo }] }];
  const leave = (activity, more) => { const rows = rowsOf(more); return joinPlan(rows, { activity, leave: true }, { served: list, kinds, mine, me, at: atOf(rows), entryOf }); };
  const gone = { leave: pick, word: 'harvest-together', send: { op: 'give', do: 'leave', offer: pick } }, both = [thing(basket), thing(other), picking(me), talk];
  for (const said of [pick, basket, 'harvest', 'the harvest basket', 'Harvest-together']) assert.deepEqual(leave(said, both), gone, said);
  // where it is not in one: another basket, one others pick at, the ground a talk stands on
  assert.equal(leave(other, both).code, 'not-joined');
  assert.equal(leave(basket, [thing(basket), picking(bo), talk]).code, 'not-joined');
  assert.equal(leave(ground, both).code, 'not-joined');
  // words that fit nothing it is in name what does; in nothing, or no word at all: refused too
  const none = leave('the piano', both);
  assert.equal(none.code, 'not-joined');
  for (const n of [pick, talkId]) assert.ok(none.detail.includes(`\`leave ${n}\``), none.detail);
  assert.equal(leave('basket', [thing(basket)]).code, 'not-joined');
  assert.equal(leave('the', both).code, 'leave-usage');
  assert.deepEqual(requestOf(['leave', 'the', 'harvest', 'basket']).req, { op: 'join', activity: 'the harvest basket', leave: true });
  assert.equal(requestOf(['leave', basket, 'one']).refused, 'leave-usage');
});

// One `leave` for each row a Soul can be in, routed by what the row is to that row's own leave; none: the one it is in.
test('souls#6477 A4: leave with no id leaves a dance floor, an offered dance, a carry crew and a conversation; in two it answers leave-which', async () => {
  const FLOOR = entryAt('together/dance_floor.json'), floor = id(50), talkId = id(51);
  const fk = { [FLOOR.kind]: FLOOR }, fe = (r) => (r ? fk[r.entry ?? r.kind] : null);
  const floorRow = (linked) => [floor, Object.defineProperty({ id: floor, name: 'dance-floor', kind: FLOOR.kind, parent: ground, pos: [0, 0, 4e6] }, 'linked', { value: linked })];
  const crewRow = [crew, { id: crew, kind: 'mars:carry_activity', parent: ground, members: [{ role: 'mars:front', body: me, soul: id(99) }, { role: 'mars:back', body: ada }] }];
  const danceRow = [dance, { id: dance, kind: `${DANCE}_activity`, parent: ground, started: false, members: [{ role: 'eden:lead', body: me, soul: id(99) }] }];
  const convRow = [talkId, { id: talkId, kind: 'souls:conversation', parent: ground, members: [{ role: 'souls:opener', body: me, soul: id(99) }, { role: 'souls:member', body: bo }] }];
  const ctx = (rows) => ({ served, kinds, mine, me, at: atOf(rows), entryOf: fe });
  const leaveOf = (more) => { const rows = rowsOf(more); return joinPlan(rows, { leave: true }, ctx(rows)); };
  assert.deepEqual(leaveOf([floorRow({ 'eden:dancer': [me] })]), { thing: floor, word: 'dance floor', role: 'dancer', form: 'leave_the_dance', act: [`leave_the_dance:${floor}`] });
  assert.deepEqual(leaveOf([danceRow]), { leave: dance, word: 'dance-together', send: { op: 'give', do: 'leave', offer: dance } });
  assert.deepEqual(leaveOf([crewRow]), { leave: crew, word: 'carry', send: { op: 'carry', do: 'leave', crew } });
  assert.deepEqual(leaveOf([convRow]), { leave: talkId, word: 'conversation', send: { op: 'converse', do: 'leave', conversation: talkId } });
  // by its id, the same routes
  const all = rowsOf([floorRow({ 'eden:dancer': [me] }), crewRow, convRow]);
  assert.deepEqual(joinPlan(all, { activity: crew, leave: true }, ctx(all)).send, { op: 'carry', do: 'leave', crew });
  assert.deepEqual(joinPlan(all, { activity: talkId, leave: true }, ctx(all)).send, { op: 'converse', do: 'leave', conversation: talkId });
  assert.equal(joinPlan(all, { activity: id(77), leave: true }, ctx(all)).code, 'not-joined');
  // in none, and in two at once (a talk while on a dance floor): refused by name, one `leave <id>` per line
  assert.equal(leaveOf([]).code, 'not-joined');
  const two = leaveOf([floorRow({ 'eden:dancer': [me] }), convRow]);
  assert.equal(two.code, 'leave-which');
  assert.deepEqual(two.detail.split('\n').slice(1).map(commandIn).sort(), [`leave ${floor}`, `leave ${talkId}`].sort());
  // the command sends the row's own leave and answers left
  for (const [plan, sent] of [[{ leave: crew, word: 'carry', send: { op: 'carry', do: 'leave', crew } }, { op: 'carry', do: 'leave', crew }],
    [{ leave: talkId, word: 'conversation', send: { op: 'converse', do: 'leave', conversation: talkId } }, { op: 'converse', do: 'leave', conversation: talkId }]]) {
    const d = recorder((r) => (r.op === 'join' ? { ok: true, ...plan } : { ok: true, phase: 'done' }));
    assert.deepEqual(await joinSteps(d.ask, { leave: true }, d.end), { ok: true, left: plan.leave, word: plan.word, next: 'you are free: `look`' });
    assert.deepEqual(d.asked.at(-1), sent);
  }
  const no = recorder((r) => (r.op === 'join' ? { ok: true, leave: crew, word: 'carry', send: { op: 'carry', do: 'leave', crew } } : { ok: false, code: 'x' }));
  assert.equal((await joinSteps(no.ask, { activity: crew, leave: true }, no.end)).note, `not left: the carry (${crew}) is as it was`);
});

test('#8392: the join answer names every place there, this Soul\'s own counted: the deck free with its command, then by its holder', async () => {
  const floor = id(51), plan = { ok: true, thing: floor, word: 'dance floor', role: 'dancer', place: 'dancer', form: 'join_the_dance', act: [`join_the_dance:${floor}`, 'spot=on_the_floor'] };
  const run = async (dj) => {
    const p = { ...plan, places: [{ role: 'dj', most: 1, room: 1, held: dj }, { role: 'dancer', most: 120, room: 24, held: ['Bo'] }] };
    const d = recorder((r) => (r.step === 'plan' ? p : { ok: true, phase: 'done', sequence: 3 }));
    return { a: await joinSteps(d.ask, { activity: floor }, d.end), asked: d.asked };
  };
  const free = await run([]);
  assert.equal(free.a.places, `dj: free (\`join ${floor} dj\`); dancer: 2 of 24`);
  assert.equal(free.asked.length, 2, 'the plan and the join only: the places come with the plan');
  assert.equal((await run(['Ada'])).a.places, 'dj: Ada; dancer: 2 of 24');
  // a plan with no places (a thing with no roles, or an older daemon): nothing said
  const d = recorder((r) => (r.step === 'plan' ? plan : { ok: true, phase: 'done', sequence: 3 }));
  assert.equal((await joinSteps(d.ask, { activity: floor }, d.end)).places, undefined);
});

// soulsimulation#8747: the plan's copy may be older than the join: a dj who came while this dancer walked was "free".
for (const [word, lead, role, form] of [['dance floor', 'dj', 'dancer', 'join_the_dance'], ['hall lecture', 'speaker', 'listener', 'sit_down_to_listen']]) {
  test(`soulsimulation#8747: a join's answer never says the ${lead}'s place is free from a copy older than the join`, async () => {
    const thing = id(51), places = (held) => [{ role: lead, most: 1, room: 1, held }, { role, most: 120, room: 24, held: ['Bo'] }];
    const part = (by) => ({ act: 'dance', while: { field: 'playing', is: true }, starter: lead, starter_by: by });
    const plan = { ok: true, at: 90, thing, word, role, place: role, form, act: [`${form}:${thing}`], places: places([]), part: part([]), leads: [{ role: lead, leads: [role] }], waits_for: [lead], others_near: 0, take_lead: lead };
    const run = async (now, req = {}) => {
      const d = recorder((r) => (r.step === 'plan' ? (r.member ? now : plan) : r.step === 'part' ? { ok: true, holds: false } : { ok: true, phase: 'done', sequence: 3 }));
      return { a: await joinSteps(d.ask, { activity: thing, ...req }, d.end), asked: d.asked };
    };
    const { leads, waits_for, take_lead, ...held } = plan;
    const fresh = await run({ ...held, member: true, at: 95, places: places(['Ada']), part: part(['Ada']) });
    assert.equal(fresh.a.places, `${lead}: Ada; ${role}: 2 of 24`);
    assert.equal(fresh.a.lead, undefined);
    assert.ok(!/nobody holds/.test(JSON.stringify(fresh.a)), JSON.stringify(fresh.a));
    assert.equal(fresh.asked.filter((r) => r.member).length, 1, 'read once more, after the join');
    // the copy has not caught up (this Soul is in no place of it yet): said so, and nothing called free
    for (const late of [plan, { ok: false, code: 'activity-missing' }]) {
      const { a } = await run(late, { told: true });
      assert.deepEqual([a.ok, a.role], [true, role]);
      assert.match(a.places, new RegExp(`^${lead}: nobody seen there; ${role}: 2 of 24; seen before you joined, so it may have changed`));
      assert.ok(!/\bfree\b|nobody holds/.test(JSON.stringify(a)), JSON.stringify(a));
    }
  });
}

test('soulsimulation#8747: a daemon that closes, restarts or is slow just after a confirmed join leaves it joined', async () => {
  const thing = id(51), plan = { ok: true, at: 90, thing, word: 'dance floor', role: 'dancer', place: 'dancer', form: 'join_the_dance', act: [`join_the_dance:${thing}`], places: [] };
  for (const code of ['daemon-closed', 'ECONNREFUSED', 'ENOENT', 'daemon-not-answering', undefined]) {
    const d = recorder((r) => {
      if (r.member) throw Object.assign(new Error(code ?? 'not JSON'), code ? { code } : {});
      return r.op === 'join' ? plan : { ok: true, phase: 'done', sequence: 3 };
    });
    const a = await joinSteps(d.ask, { activity: thing }, d.end);
    assert.deepEqual([a.ok, a.joined, a.role, a.code], [true, thing, 'dancer', undefined], JSON.stringify(a));
    assert.match(a.next, /^Your join was confirmed\. Check `look`/);
    assert.equal(d.asked.filter((r) => r.op === 'act').length, 1, 'sent once');
  }
});

test('souls#7120: after a join the client sends no act of its own for the role\'s part; the answer says the world keeps it, and when', async () => {
  const FLOOR = structuredClone(entryAt('together/dance_floor.json'));
  FLOOR.roles.dancer.part = { act: 'dance', while: { field: 'playing', is: true }, on_beat: true };
  // the deck's player (whose play_the_deck sets playing) is the one who starts the dancers' part
  assert.deepEqual(rolesOf(FLOOR).find((r) => r.role === 'dancer').part, { act: 'dance', while: { field: 'playing', is: true }, starter: 'dj' });
  const floor = id(50), plan = { ok: true, thing: floor, word: 'dance floor', role: 'dancer', place: 'dancer', form: 'join_the_dance', act: [`join_the_dance:${floor}`, 'spot=on_the_floor'], part: { act: 'dance', while: { field: 'playing', is: true } } };
  const run = async (holds, p = plan) => {
    const d = recorder((r) => (r.step === 'plan' ? p : r.step === 'part' ? { ok: true, holds } : { ok: true, phase: 'done', sequence: 3 }));
    return { a: await joinSteps(d.ask, { activity: floor }, d.end), asked: d.asked };
  };
  // the join's one act, then only a read of the floor's field: no act after it, music on or off
  const on = await run(true);
  assert.deepEqual([on.a.ok, on.a.joined, on.a.to_go], [true, floor, `leave ${floor}`]);
  assert.deepEqual(on.a.part, { act: 'dance', by: 'the world', while: 'playing is true at the dance floor', now: true });
  assert.deepEqual(on.asked.slice(1), [{ op: 'act', acts: [`join_the_dance:${floor}`, 'spot=on_the_floor'] },
    { op: 'join', step: 'part', activity: floor, field: 'playing', is: true }], 'the join, then no act');
  assert.equal(commandIn(on.a.next), 'wait');
  assert.match(on.a.next, /the world keeps you doing dance while playing is true at the dance floor, and stops it when not/);
  const off = await run(false);
  assert.deepEqual(off.a.part, { act: 'dance', by: 'the world', while: 'playing is true at the dance floor', now: false });
  assert.match(off.a.next, /while playing is true at the dance floor \(not now\)/);
  assert.equal(commandIn(off.a.next), 'wait');
  assert.equal(off.a.starts, undefined, 'no starter in the plan: nothing more said');
  // the rehearsal for souls#6488: a dancer on a floor with no DJ was told only "(not now)" and waited out its run;
  // with the starter role in the plan, the answer says who starts it and, nobody holding it, the command that does
  const lone = await run(false, { ...plan, part: { ...plan.part, starter: 'dj', starter_by: [] } });
  assert.equal(lone.a.starts, `the dj starts it (taking that place sets playing true); nobody holds it: \`join ${floor} dj\` takes it (it leaves your own place first), or ask a Soul near`);
  // souls#8012: the empty starting place comes first in next, with its one command
  assert.ok(lone.a.next.startsWith(`nobody holds the dj: \`join ${floor} dj\` starts it`), lone.a.next);
  assert.equal(commandIn(lone.a.next), 'wait', 'next stays the one command');
  const held = await run(false, { ...plan, part: { ...plan.part, starter: 'dj', starter_by: ['Ada'] } });
  assert.equal(held.a.starts, 'the dj starts it (taking that place sets playing true); Ada holds it');
  assert.equal((await run(true, { ...plan, part: { ...plan.part, starter: 'dj', starter_by: [] } })).a.starts, undefined, 'under way: nothing more said');
  // a part with no while: still the world's, nothing read, nothing sent
  const always = await run(false, { ...plan, part: { act: 'dance' } });
  assert.deepEqual(always.a.part, { act: 'dance', by: 'the world' });
  assert.equal(always.asked.length, 2, 'the plan and the join only');
  const none = await run(true, { ...plan, part: undefined });
  assert.equal(none.a.part, undefined);
  assert.equal(none.asked.length, 2, 'the plan and the join only');
  for (const r of [on, off, always, none]) assert.equal(r.asked.filter((q) => q.op === 'act' && !String(q.acts?.[0]).startsWith('join_the_dance:')).length, 0, 'no client-sent act after the join');
  // the copy holds a bool field as 1 or 0 (a local Eden's dance hall: `playing` 1 once its DJ plays)
  assert.deepEqual([fieldIs(1, true), fieldIs(0, false), fieldIs(true, true), fieldIs(0, true), fieldIs(undefined, true), fieldIs('on', 'on')], [true, true, true, false, false, true]);
});

test('souls#6710: an enter form still going when the wait ends has not joined: no joined, no part act; a leave still going has not left', async () => {
  const floor = id(50), plan = { ok: true, thing: floor, word: 'dance floor', role: 'dancer', place: 'dancer', form: 'join_the_dance', act: [`join_the_dance:${floor}`, 'spot=on_the_floor'], part: { act: 'dance' } };
  // the local Eden's run: the walk to a far place outlasted the wait, the answer said joined and sent `act dance`, which
  // ended the enter form on its way; the world never wrote the dancer's link, and the dancer's `leave` found none
  const going = { ok: true, phase: 'running', stillRunning: true, sequence: 6, detail: 'still running after 60 s' };
  const d = recorder((r) => (r.step === 'plan' ? plan : going));
  const a = await joinSteps(d.ask, { activity: floor }, d.end);
  assert.deepEqual([a.ok, a.code, a.joined, a.to_go, a.part], [false, 'still-going', false, undefined, undefined]);
  assert.match(a.note, /not joined yet: the dance floor .*: on its way to the dancer place, still going \(sequence 6\); `wait`, then `look` says when it is done; `stop 6` ends it/);
  assert.equal(d.asked.filter((r) => r.acts?.[0] === 'dance').length, 0, 'no part act ends the enter form');
  // the chess table's leave form still going: not said left
  const white = { ok: true, thing: floor, word: 'chess table', role: 'white', form: 'leave_white', act: [`leave_white:${floor}`] };
  const l = await joinSteps(recorder((r) => (r.step === 'plan' ? white : going)).ask, { activity: floor, leave: true }, async () => going);
  assert.deepEqual([l.ok, l.code, l.left], [false, 'still-going', false]);
  // the join's steps wait to their end: the longest wait, whatever ACT_WAIT_MS is; any other command's act as before
  assert.equal(joinStepMs({ op: 'join' }, { op: 'act', acts: [`join_the_dance:${floor}`] }), ACT_WAIT_LONGEST_MS);
  assert.equal(joinStepMs({ op: 'carry', do: 'open' }, { op: 'carry', do: 'grip' }), ACT_WAIT_MS);
});

test('souls#6477 A5: no answer under src/together names together leave, carry leave or converse leave', () => {
  const dir = import.meta.dirname;
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.mjs') && !n.endsWith('.test.mjs'))) {
    const code = readFileSync(join(dir, f), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*\*)/.test(l)).join('\n');
    assert.doesNotMatch(code, /(together|carry|converse) leave/, f);
  }
});

// soulsimulation/soulsimulation#6490: two sides and a score, as the pétanque piste's and the quiz's short files write them
// (`content/activities/` on the world side): two open roles of the same most, one own place each per member, a stage
// (`roles.now.stage`), a winner and one `_score` count per side. A fixture of the generated entry's roles, forms and
// state until the kit carries them.
const sidesEntry = (kind, most) => {
  const sides = ['side_a', 'side_b'], field = (n, type, more) => ({ n, type, ...more, audience: { rule: 'everyone' } });
  const slots = Object.fromEntries(sides.flatMap((s) => Array.from({ length: most }, (_, k) => [`${s}_${k + 1}`, { admits: 'body', most: 1, at_mm: [0, 0, 0], stand: `by_${s}_${k + 1}` }])));
  const forms = Object.fromEntries(sides.flatMap((s) => [
    [`join_${s}`, { who: 'anyone', starts: 'act', takes: { place: { type: 'slot', select: { of: 'free_slots', in: 'this', anchor: 'me', order: 'nearest', rank: 1 } } },
      effects: [{ change: 'link', link: s, from: 'actor' }, { change: 'reparent', what: 'actor', into: { arg: 'place' } }] }],
    [`leave_${s}`, { who: { link: s }, starts: 'act', effects: [{ change: 'unlink', link: s, from: 'actor' }, { change: 'reparent', what: 'actor', into: 'here' }] }],
  ]));
  const own = (s) => Object.keys(slots).filter((k) => k.startsWith(s));
  return { kind, state: { phase: field(28, 'enum', { values: ['playing', 'over'], default: 'playing' }), winner: field(29, 'enum', { values: ['none', 'side_a', 'side_b'], default: 'none' }),
    side_a_score: field(30, 'int', { unit: 'count', default: 0 }), side_b_score: field(31, 'int', { unit: 'count', default: 0 }) },
  links: { side_a: { n: 1, from: 'body', most }, side_b: { n: 2, from: 'body', most } }, slots, forms,
  roles: { side_a: { need: 'required', open: true, places: { in: 'this', slots: own('side_a') } }, side_b: { need: 'required', open: true, places: { in: 'this', slots: own('side_b') } }, now: { stage: 'phase' } } };
};
const [eve6490, fay, gus] = [46, 47, 48].map(id);
const extra = [body(46, 'Eve', 5, 0), body(47, 'Fay', 5, 1), body(48, 'Gus', 5, 2)];
/** The plan of a plain join by `w` at a sides entry, the earlier joiners (`held`: [body, role, slot]) linked and standing in their places. */
const sidesPlan = (entry, tid, w, held) => {
  const linked = Object.fromEntries(['side_a', 'side_b'].map((r) => [`eden:${r}`, held.filter(([, x]) => x === r).map(([b]) => b)]));
  const { rows, ctx } = thingAt(entry, tid, { linked, standing: held.map(([b, , s]) => [b, s]), more: extra });
  return joinPlan(rows, { activity: tid }, ctx(w, [w]));
};
/** Plain joins one after another; each takes the role and own place its plan names. */
const joinsAt = (entry, tid, who, held = []) => who.map((w) => {
  const p = sidesPlan(entry, tid, w, held);
  assert.ok(p.form, JSON.stringify(p));
  held.push([w, p.role, Object.keys(entry.slots).indexOf(p.act[1].split('=')[1]) + 1]);
  return p.role;
});

test('souls#6490 A1: four plain joins at a piste of two sides end two and two; a fifth goes to the smaller side', () => {
  const piste = sidesEntry('eden:petanque_piste', 3), pid = id(83), held = [];
  assert.deepEqual(joinsAt(piste, pid, [ada, bo, cy, me], held), ['side_a', 'side_b', 'side_a', 'side_b']);
  assert.equal(new Set(held.map(([, , s]) => s)).size, 4, 'four own places');
  // Ada (side_a) leaves: one against two, so Eve takes side_a
  held.splice(0, 1);
  assert.deepEqual(joinsAt(piste, pid, [eve6490], held), ['side_a']);
  // two and two again plus one: the next fills the other side; three and three is every place
  assert.deepEqual(joinsAt(piste, pid, [ada, fay], held), ['side_a', 'side_b']);
  assert.equal(sidesPlan(piste, pid, gus, held).code, 'seats-full');
});

test('souls#6490 A2, A3: look reads a game\'s stage, its winner and each side\'s count; a new game clears them', () => {
  for (const [kind, most, target] of [['eden:petanque_piste', 3, 13], ['eden:quiz', 4, 5]]) {
    const entry = sidesEntry(kind, most), tid = id(84), word = kind.replace(/^eden:/, '').replace(/_/g, ' ');
    const at = (fields, as = me) => {
      const { rows, ctx } = thingAt(entry, tid, { linked: { 'eden:side_a': [ada], 'eden:side_b': [bo] }, standing: [[ada, 1], [bo, most + 1]] });
      Object.defineProperty(rows.get(tid), 'fields', { value: new Map(fields) });
      return toJoinLines(openNear(rows, ctx(as, as === me ? mine : [as])), [], { nameOf: (k) => rows.get(k)?.name ?? k })[0];
    };
    // Over: the winner and the count, as the record holds them (an enum by its name, a count as a big integer)
    const over = [[28, 'eden:over'], [29, 'eden:side_a'], [30n, BigInt(target)], [31n, 9n % BigInt(target)]];
    const said = `over (phase), side_a (winner), ${target} (side_a_score), ${9 % target} (side_b_score)`;
    const seen = at(over);
    assert.ok(seen.startsWith(`the ${word} (${tid}, `) && seen.includes(` m, ${said}, side_a Ada, side_b Bo) has free places: side_a (${most - 1}), side_b (${most - 1}). `) && seen.endsWith(`\`join ${tid}\``), seen);
    assert.equal(at(over, ada), `you are the side_a at the ${word} (${tid}, ${said}, side_a Ada, side_b Bo): stay as long as you like; Bo is here with you, to talk to: \`converse start Bo "<words>"\`; to go: \`leave ${tid}\``);
    // A new game: every field at its default again (a field never written reads as its default); a winner of `none`
    // says nothing, as any enum at its `none` default (souls#6867)
    const fresh = 'playing \\(phase\\), 0 \\(side_a_score\\), 0 \\(side_b_score\\)';
    assert.match(at([[28, 'eden:playing'], [29, 'eden:none'], [30, 0], [31, 0]]), new RegExp(`, ${fresh}, side_a Ada, side_b Bo\\) has free places`));
    assert.match(at([]), new RegExp(`, ${fresh}, side_a Ada, side_b Bo\\) has free places`));
  }
  // No stage, nothing said: the tennis court's line is as it was
  const court = thingAt(opened(entryAt('play/tennis_court.json')), id(85));
  assert.doesNotMatch(toJoinLines(openNear(court.rows, court.ctx()), [], { nameOf: (k) => k })[0], /phase|_score/);
});

// souls#7326: a lone Soul at a two-player table. Its roles both `need: required`, so the table waits until both are
// held: alone, `look` says one more is needed besides it and nobody is near, the join's answer says what it waits for
// and that its end is the leave, and a Soul who holds white sees the same wait.
test('souls#7326: alone at the chess table, look and join say it needs another Soul to start and none is near', async () => {
  const chess = opened(entryAt('games/chess_table.json')), table = id(83);
  const lone = thingAt(chess, table);
  for (const k of [ada, bo, cy]) lone.rows.delete(k);
  const nameOf = (k) => lone.rows.get(k)?.name ?? k;
  const line = toJoinLines(openNear(lone.rows, lone.ctx()), [], { nameOf })[0];
  assert.match(line, new RegExp(`has free places: white, black; it needs its white and black held to start: 1 more besides you, and no other Soul is near\\. .*\`join ${table}\`$`));
  const plan = joinPlan(lone.rows, { activity: table }, lone.ctx());
  assert.deepEqual([plan.form, plan.waits_for, plan.others_near], ['play_white', ['black'], 0]);
  const ended = { ok: true, phase: 'done' };
  const d = recorder((r) => (r.step === 'plan' ? { ok: true, ...plan } : ended));
  const a = await joinSteps(d.ask, { activity: table }, async () => ended);
  assert.deepEqual([a.ok, a.joined, a.waits_for, a.others_near, a.to_go], [true, table, ['black'], 0, `leave ${table}`]);
  assert.equal(a.next, `you are the white, waiting: it starts only when its black is held too, and no other Soul is near, so nothing starts until another Soul comes and joins: \`leave ${table}\` and do something you can do alone`);
  // holding white, alone: look's line says the wait and its leave
  const held = thingAt(chess, table, { linked: { 'eden:white': [me] }, standing: [[me, 1]] });
  for (const k of [ada, bo, cy]) held.rows.delete(k);
  assert.equal(toJoinLines(openNear(held.rows, held.ctx()), [], { nameOf })[0],
    `you are the white at the chess table (${table}, white (turn), waiting (phase), white Me), waiting: it starts only when its black is held too, and no other Soul is near; to go: \`leave ${table}\``);
  // another Soul near: no wait said; the join is as before
  const two = thingAt(chess, table);
  assert.doesNotMatch(toJoinLines(openNear(two.rows, two.ctx()), [], { nameOf })[0], /no other Soul is near/);
  assert.equal(joinPlan(two.rows, { activity: table }, two.ctx()).waits_for, undefined);
});

// souls#6498: an activity the world runs (its entry's `state.member_steps`), joined with one `activity:join`
const runs = (how) => ({ ...kinds, 'mars:carry': { ...kinds['mars:carry'], state: { ...kinds['mars:carry'].state, member_steps: { default: how } } } });
// Kit 2.43's carry entry says `member_steps` itself (assembly): "without the entry's fact" is that entry with it taken out.
const without = (() => { const { member_steps: _, ...state } = kinds['mars:carry'].state ?? {}; return { ...kinds, 'mars:carry': { ...kinds['mars:carry'], state } }; })();
const entryWithout = (r) => (r ? without[r.entry ?? r.kind] : null);
const buildRow = (members = [], parent = bay, pos = undefined) => [crew, { id: crew, name: 'carry 10', kind: 'mars:carry_activity', parent, started: false, members, ...(pos ? { pos } : {}) }];

test('soulsimulation/soulsimulation#10228: what is offered is what a plain join gets: a place apart from the crew is offered to nobody, a full crew is not offered, and it is taken by name', () => {
  const apart = { ...served, activities: served.activities.map((a) => (a.kind === 'mars:carry' ? { ...a, roles: [...a.roles, { role: 'mars:stay', most: 4, crew: false }] } : a)) };
  const wk = runs('assembly'), ek = (r) => (r ? wk[r.entry ?? r.kind] : null), six = ['front', 'back', 'side', 'side', 'side', 'side'].map((r, i) => ({ role: `mars:${r}`, body: id(40 + i) }));
  const look = (members) => { const rows = rowsOf([buildRow(members)]), ctx = { served: apart, kinds: wk, mine, me, at: atOf(rows), entryOf: ek };
    const open = openNear(rows, { ...ctx, at: null, metres: metresOf(rows), slotOf: () => null });
    return { lines: toJoinLines(open, [], { nameOf: (k) => k }), join: joinPlan(rows, { activity: crew }, ctx), stay: joinPlan(rows, { activity: crew, place: 'stay' }, ctx), side: joinPlan(rows, { activity: crew, place: 'side' }, ctx) }; };
  // six in: a seventh is offered nothing and told so before it walks; a member apart from them takes none of their places
  for (const members of [six, [...six, { role: 'mars:stay', body: id(50) }]]) {
    const full = look(members);
    assert.deepEqual(full.lines, []);
    assert.deepEqual(full.join, { code: 'activity-full', detail: `build (${crew}) has no free place: stay away from it while they build` });
    assert.match(full.side.detail, /; free: none$/);
    assert.equal(full.stay.role, 'mars:stay');
  }
  // one leaves: its place is offered, and the plain join takes it
  const five = look(six.slice(0, 5));
  assert.match(five.lines[0], new RegExp(`has free places: side \\(1\\): \`join ${crew}\`$`));
  assert.equal(five.join.role, 'souls:any');
  assert.equal(five.stay.role, 'mars:stay');
  // a crew a Soul opened: who is apart from it is none of its hands
  const goal = (members) => rowsOf([[crew, withGoal({ id: crew, kind: 'mars:carry_activity', parent: ground, members }, { bay, slot: 1 })]]), one = [{ role: 'mars:front', body: ada }, { role: 'mars:stay', body: bo }];
  const at = (rows) => ({ served: apart, mine, me, at: atOf(rows), entryOf, kinds }), rows = goal(one), two = goal([...one, { role: 'mars:back', body: cy }]);
  assert.match(toJoinLines(openNear(rows, { ...at(rows), metres: metresOf(rows) }), [], { nameOf: (k) => k })[0], /1 of 2 hands\); free places: back, side \(4\): /);
  assert.equal(joinPlan(rows, { activity: crew }, at(rows)).role, 'mars:back');
  assert.equal(joinPlan(two, { activity: crew }, at(two)).code, 'carry-crew-full');
  assert.equal(joinPlan(two, { activity: crew, place: 'stay' }, at(two)).role, 'mars:stay');
});

test('souls#6498 A1: an assembly\'s build the world runs is listed with no member, its filled places and its one join', () => {
  const rows = rowsOf([buildRow()]), metres = metresOf(rows), wk = runs('assembly');
  const ek = (r) => (r ? wk[r.entry ?? r.kind] : null);
  const open = openNear(rows, { served, kinds: wk, mine, metres, entryOf: ek, slotOf: () => null });
  assert.deepEqual(open.map((a) => a.id), [crew]);
  assert.deepEqual(toJoinLines(open, [], { nameOf: (k) => rows.get(k)?.name ?? k }),
    [`"rack bay"'s build (${crew}, 11 m, 0 members, not started yet, 0 of 6 places filled) has free places: front, back, side (4): \`join ${crew}\``]);
  // the plan is one join at the world's first free place: no walk, no start
  assert.deepEqual(joinPlan(rows, { activity: crew }, { served, kinds: wk, mine, me, at: atOf(rows), entryOf: ek }),
    { activity: crew, word: 'build', role: 'souls:any', place: 'any', world_run: true });
  assert.equal(joinPlan(rows, { activity: crew, place: 'back' }, { served, kinds: wk, mine, me, at: atOf(rows), entryOf: ek }).role, 'mars:back');
  // without the entry's fact, a crew with no member is not listed, and one under a structure is refused as today
  assert.deepEqual(openNear(rows, { served, kinds: without, mine, metres, entryOf: entryWithout }), []);
  assert.equal(joinPlan(rows, { activity: crew }, { served, kinds: without, mine, me, at: atOf(rows), entryOf: entryWithout }).code, 'carry-holding');
});

test('soulsimulation#12147: the line names who is in it, three at most, and a join finds it by its name, by who is in it, or asks which one', () => {
  const wk = runs('assembly'), ek = (r) => (r ? wk[r.entry ?? r.kind] : null), names = { 60: 'Ada', 61: 'Tom', 62: "O'Neil Bly", 63: 'Cy', 64: 'Di' }, nameOf = (k) => names[Number(k.split('-')[1])];
  const at = (...who) => who.map((n) => ({ role: 'mars:side', body: id(n) }));
  const line = (members) => { const rows = rowsOf([buildRow(members)]); return toJoinLines(openNear(rows, { served, kinds: wk, mine, metres: metresOf(rows), entryOf: ek }), [], { nameOf })[0]; };
  assert.match(line(at(60)), /11 m, with Ada, not started yet, /);
  assert.match(line(at(60, 61, 62)), /, with Ada, Tom and "O'Neil Bly", /);
  assert.match(line(at(60, 61, 62, 63, 64)), /, with Ada, Tom, "O'Neil Bly" and 2 more, /);
  const deck = (n, members, more = {}) => ({ id: id(n), word: 'build', members, places: [], m: n - 700, build: { assembly: { id: id(n + 100), name: 'the tea deck' } }, ...more });
  const open = [deck(701, at(60, 61)), deck(702, at(62)), { id: id(703), word: 'dance', members: at(63), places: [], m: 3 }], asked = (words, list = open) => joinNamed(words, list, { nameOf });
  for (const [words, n] of [["Ada's tea deck", 701], ['tom\u2019s deck', 701], ['the tea deck with Ada', 701], ['Ada', 701], ["O'Neil Bly's deck", 702], ["Cy's dance", 703], ['the dance', 703], ['Dance', 703]]) assert.deepEqual(asked(words), { id: id(n) }, words);
  const which = asked('the tea deck');
  assert.equal(which.code, 'join-which');
  assert.deepEqual(which.choices, [`"the tea deck", with Ada and Tom, 1 m: \`join ${id(701)}\``, `"the tea deck", with "O'Neil Bly", 2 m: \`join ${id(702)}\``]);
  for (const words of ["Ada's dance", "Bo's deck", 'the boat', 'tea deck party', "Ada's", '  ']) assert.equal(asked(words).code, 'join-unknown', words);
  // a take-down is never joined by a name alone: the thing's own id, whose plain join says what goes on
  assert.deepEqual(asked("Ada's deck", [deck(701, at(60), { apart: true })]), { id: id(801) });
});

test('soulsimulation#12147: joined by name, each step after the first has the id; a name that fits none or several joins nothing', async () => {
  const plan = { ok: true, activity: crew, word: 'carry', role: 'souls:any', place: 'any', world_run: true };
  const d = recorder((r) => (r.step === 'named' ? { ok: true, id: crew } : r.step === 'plan' ? plan : { ok: true, phase: 'done', sequence: 8 }));
  assert.equal((await joinSteps(d.ask, { activity: "Ada's rack" }, d.end)).joined, crew);
  assert.deepEqual(d.asked, [{ op: 'join', step: 'named', activity: "Ada's rack" }, { op: 'join', step: 'plan', activity: crew }, { op: 'join', step: 'take', activity: crew, role: 'souls:any' }]);
  const no = recorder(() => ({ ok: false, code: 'join-which', detail: 'two', choices: ['a', 'b'] }));
  assert.deepEqual(await joinSteps(no.ask, { activity: 'rack' }, no.end), { ok: false, code: 'join-which', detail: 'two', choices: ['a', 'b'], joined: false });
  assert.equal(no.asked.length, 1);
});

test('soulsimulation#12147: an activity the world does not run, with nobody in it, is planned without a walk, and nothing breaks', () => {
  const rows = rowsOf([[crew, { id: crew, kind: 'mars:carry_activity', parent: ground, members: [] }]]);
  assert.doesNotThrow(() => joinPlan(rows, { activity: crew }, { served, kinds: without, mine: [], me, at: atOf(rows), entryOf: entryWithout }));
});

test('soulsimulation#10059: a build with every place filled is not listed as one to join; one place short, it is', () => {
  const wk = runs('assembly'), ek = (r) => (r ? wk[r.entry ?? r.kind] : null), places = Object.keys(wk['mars:rack_bay'].slots).length;
  const listed = (filled) => {
    const parts = Array.from({ length: filled }, (_, k) => [id(500 + k), { id: id(500 + k), name: `part ${k + 1}`, kind: 'mars:rack_beam', parent: bay }]);
    const rows = rowsOf([buildRow(), ...parts]);
    return openNear(rows, { served, kinds: wk, mine, metres: metresOf(rows), entryOf: ek, slotOf: (k) => { const n = parts.findIndex(([p]) => p === k); return n < 0 ? null : n + 1; } }).map((a) => a.build?.filled);
  };
  assert.deepEqual([listed(places - 1), listed(places)], [[`${places - 1} of ${places} places filled`], []]);
});

test('souls#6498 A1: an activity whose entry says moves is listed with no member wherever it is', () => {
  const rows = rowsOf([buildRow([], ground, [8e6, 0, 0])]), wk = runs('moves'), ek = (r) => (r ? wk[r.entry ?? r.kind] : null);
  const lines = toJoinLines(openNear(rows, { served, kinds: wk, mine, metres: metresOf(rows), entryOf: ek }), [], { nameOf: (k) => k });
  assert.equal(lines.length, 1);
  assert.match(lines[0], new RegExp(`^carry \\(${crew}, .*0 members, not started yet\\) has free places: .*: \`join ${crew}\`$`));
});

test('souls#6498 A2: join on an activity the world runs sends one join, waited for to its end, and no walk or start', async () => {
  const plan = { ok: true, activity: crew, word: 'carry', role: 'souls:any', place: 'any', world_run: true };
  const d = recorder((r) => (r.step === 'plan' ? plan : { ok: true, phase: 'done', sequence: 8 }));
  const a = await joinSteps(d.ask, { activity: crew }, d.end);
  assert.deepEqual(d.asked, [{ op: 'join', step: 'plan', activity: crew }, { op: 'join', step: 'take', activity: crew, role: 'souls:any' }]);
  assert.equal(a.joined, crew);
  const no = recorder((r) => (r.step === 'plan' ? plan : { ok: false, code: 'activity-full', detail: 'full' }));
  assert.deepEqual(await joinSteps(no.ask, { activity: crew }, no.end), { ok: false, code: 'activity-full', detail: 'full', joined: false, note: `not joined: carry (${crew}) is as it was` });
  assert.equal(no.asked.length, 2, 'refused: no retry');
});

// soulsimulation/soulsimulation#10042: an assembly whose entry names a build among its children, and nobody has opened it
const plans = (() => {
  const at = (f) => JSON.parse(readFileSync(join(ROOT, `${f}.json`), 'utf8'));
  return { ...kinds, ...Object.fromEntries(['construction/deck_single', 'carpentry/shade_site', 'carpentry/timber_bent', 'construction/rack_upright_12ft'].map(at).map((e) => [e.kind, e])) };
})();
const planOf = (kind) => {
  const site = id(20), ek = (r) => (r ? plans[r.entry ?? r.kind] : null), names = Object.keys(plans[kind].slots);
  const rows = rowsOf([[site, { id: site, name: 'the plan', kind, parent: ground, pos: [6e6, 0, 5e6] }]]);
  const build = (n, members = []) => rows.set(id(n), { id: id(n), name: `carry ${n}`, kind: 'mars:carry_activity', parent: site, started: false, members });
  const ctx = () => ({ served, kinds: plans, mine, me, at: atOf(rows), entryOf: ek });
  const open = () => openNear(rows, { served, kinds: plans, mine, metres: metresOf(rows), entryOf: ek, slotOf: (k) => rows.get(k)?.slot ?? null });
  const fill = () => names.forEach((_, k) => rows.set(id(40 + k), { id: id(40 + k), kind: 'mars:two_by_four', name: 'part', parent: site, slot: k + 1 }));
  return { site, rows, build, ctx, open, fill, places: names.length };
};

test('#10042: a plan whose entry names a build is offered by its own id while nobody builds it, whatever its kind', () => {
  for (const kind of ['mars:deck_single', 'mars:shade_site']) {
    const w = planOf(kind), lines = () => toJoinLines(w.open(), [], { nameOf: (k) => k });
    assert.deepEqual(lines(), [`"the plan" (${w.site}, 5 m, 0 of ${w.places} places filled): ${NOBODY_BUILDS}: \`join ${w.site}\``], kind);
    assert.deepEqual(joinPlan(w.rows, { activity: w.site }, w.ctx()),
      { opens: w.site, name: 'the plan', word: 'build', role: 'souls:any', place: 'any', world_run: true, starts_with: 2 });
    assert.equal(joinPlan(w.rows, { activity: w.site, place: 'roof' }, w.ctx()).code, 'role-unknown');
    assert.equal(joinPlan(w.rows, { activity: w.site, leave: true }, w.ctx()).code, 'not-joined');
    // `act join:<plan>` is refused naming that command, which `act` then runs in its place
    const byAct = (form, on) => notOffered(form, on, { rows: w.rows, kinds: w.ctx().kinds, find: () => [] });
    assert.deepEqual([byAct('join', w.site).try.command, byAct('leave', w.site).try.command], [`join ${w.site}`, `leave ${w.site}`], kind);
    assert.match(byAct('join', w.site).message, /is joined by the join command, not `act`: try `join /);
    assert.deepEqual(joinOfAct({ op: 'act', acts: [`join:${w.site}`] }, { wrong: 'act-not-offered', sent: false, try: byAct('join', w.site).try }), { op: 'join', activity: w.site });
    // one is open: its line and its join, and the plan's id means it
    w.build(30, [{ role: 'mars:front', body: ada, soul: id(102) }]);
    assert.equal(lines().length, 1);
    assert.match(lines()[0], new RegExp(`^"the plan"'s build \\(${id(30)}, .*: \`join ${id(30)}\`$`));
    const plan = joinPlan(w.rows, { activity: w.site }, w.ctx());
    assert.deepEqual([plan.activity, plan.word, plan.world_run, plan.opens], [id(30), 'build', true, undefined]);
    // in it: the plan's id joins no second time, and leaves it
    w.build(30, [{ role: 'mars:back', body: me, soul: id(99) }]);
    assert.equal(joinPlan(w.rows, { activity: w.site }, w.ctx()).code, 'already-member');
    assert.match(joinPlan(w.rows, { activity: w.site }, { ...w.ctx(), leaveOpen: () => ({ sequence: 7 }) }).detail, /your leave of it is open\. .*`stop 7`$/, 'by the assembly\'s id too');
    assert.equal(joinPlan(w.rows, { activity: w.site, leave: true }, w.ctx()).leave, id(30));
    assert.equal(byAct('join', id(30)).try.command, `join ${id(30)}`, 'the open build, by its own id');
  }
});

test('#10042: two builds opened on one plan at the same moment are one to every Soul; a full plan and a kind with no build open none', () => {
  const w = planOf('mars:deck_single');
  w.build(31); w.build(30); w.build(100);
  assert.deepEqual(w.open().map((a) => a.id), [id(30)], 'the one opened first');
  assert.equal(joinPlan(w.rows, { activity: w.site }, w.ctx()).activity, id(30));
  w.build(31, [{ role: 'mars:front', body: ada, soul: id(102) }]);
  assert.equal(joinPlan(w.rows, { activity: w.site }, w.ctx()).activity, id(31), 'the one with somebody in it');
  // `look <plan>` shows that same one, wherever the empty one stands among the rows; to a member, the one it is in
  const shown = (mine) => buildAt(w.rows, w.rows.get(w.site), mine, w.ctx())?.id;
  assert.equal(shown([me]), id(31));
  w.build(30, [{ role: 'mars:front', body: me, soul: id(99) }]); w.build(31, [{ role: 'mars:front', body: ada, soul: id(102) }, { role: 'mars:back', body: id(103), soul: id(104) }]);
  assert.deepEqual([shown([me]), shown([ada]), shown([id(105)])], [id(30), id(31), id(31)]);
  // an activity whose moves the world gives, on the plan: no build, so the plan's id still opens one
  const other = planOf('mars:deck_single'), ctx = other.ctx();
  ctx.kinds = { ...ctx.kinds, 'mars:sweep': { state: { member_steps: { default: 'moves' } } } };
  other.rows.set(id(32), { id: id(32), kind: 'mars:sweep_activity', parent: other.site, started: true, members: [] });
  assert.equal(buildAt(other.rows, other.rows.get(other.site), mine, ctx), null);
  assert.equal(joinPlan(other.rows, { activity: other.site }, ctx).opens, other.site);
  const full = planOf('mars:shade_site'); full.fill();
  assert.deepEqual(full.open(), []);
  assert.equal(joinPlan(full.rows, { activity: full.site }, full.ctx()).code, 'assembly-built');
  // a part that names a crew's activity among its children, but has no places for things, is no plan
  const none = planOf('mars:deck_single');
  assert.equal(buildOf(none.rows.get(bay), none.ctx()), null, 'the rack bay names no build');
  assert.equal(buildOf({ kind: 'mars:rack_upright_12ft' }, none.ctx()), null);
  // a Soul in something else opens nothing
  none.rows.set(dance, { id: dance, kind: `${DANCE}_activity`, parent: ground, started: true, members: [{ role: 'eden:lead', body: me, soul: id(99) }] });
  assert.equal(joinPlan(none.rows, { activity: none.site }, none.ctx()).code, 'join-already-in');
  // asked of every row by `look`: the rows are walked only for a plan, never once for each row
  let walks = 0; const values = none.rows.values.bind(none.rows);
  none.rows.values = () => { walks++; return values(); };
  for (const r of [...values()]) if (r.id !== none.site) opensBuild(none.rows, r, none.ctx());
  const before = walks; opensBuild(none.rows, none.rows.get(none.site), none.ctx());
  assert.deepEqual([before, walks > 0], [0, true]);
});

test('#10042: join on such a plan opens its build and joins it, in one command', async () => {
  const site = id(20), opens = { ok: true, opens: site, name: 'the plan', word: 'build', role: 'souls:any', place: 'any', world_run: true, starts_with: 2 };
  const joins = { ok: true, activity: crew, word: 'build', role: 'souls:any', place: 'any', world_run: true }, done = { ok: true, phase: 'done', sequence: 5 };
  const run = async (say, seen) => {
    let k = 0; const d = recorder((r) => (r.step === 'plan' ? seen[Math.min(k++, seen.length - 1)] : say(r)));
    return { a: await joinSteps(d.ask, { activity: site }, d.end, { sleep: async () => {} }), sent: d.asked.filter((r) => r.step !== 'plan').map((r) => [r.step ?? r.op, r.activity]) };
  };
  // the copy holds the new build a moment later
  const first = await run(() => done, [opens, opens, joins]);
  assert.deepEqual(first.sent, [['open', site], ['take', crew]]);
  assert.deepEqual([first.a.ok, first.a.joined, first.a.opened, first.a.next], [true, crew, true, WORLD_RUN_NEXT]);
  assert.match(first.a.note, new RegExp(`it starts once 2 have joined\\. Others come in with \`join ${site}\`; a build that has not started may end after a minute, and the same command opens it again$`));
  // refused because another opened it first: that one is joined, and nothing is said of opening
  const refused = { ok: false, code: 'child-most', detail: 'one already' };
  const second = await run((r) => (r.step === 'open' ? refused : done), [opens, joins]);
  assert.deepEqual([second.a.ok, second.a.joined, second.a.opened, second.a.note], [true, crew, undefined, undefined]);
  // refused with none open: the world's refusal, and nothing joined
  const none = await run(() => refused, [opens]);
  assert.deepEqual(none.sent, [['open', site]]);
  assert.deepEqual([none.a.ok, none.a.joined, none.a.code, none.a.next], [false, false, 'child-most', `\`look\`, then \`join ${site}\` once more`]);
  // the build ended between the plan and the join: the same command is the next step; joined by its own id, it is not
  const gone = { ok: false, code: 'activity-missing', detail: 'gone' };
  const late = await run(() => gone, [joins]);
  assert.deepEqual([late.a.joined, late.a.code, late.a.next], [false, 'activity-missing', `\`join ${site}\` once more: it joins the build open now, or opens one`]);
  // opened and not yet in the copy: the same command again
  assert.deepEqual((await run(() => done, [opens])).a.next, `\`join ${site}\` once more`);
  // not answered yet: never called joined
  const slow = await run(() => ({ ok: true, stillRunning: true, sequence: 9 }), [opens]);
  assert.deepEqual([slow.a.joined, slow.a.pending], [false, true]);
});

// Taking apart what others built (`join <thing id> down`): the deck bay and the timber shade, by their own entries.
const downKinds = { ...plans, 'mars:take_apart': read('take_apart') };
const downServed = { ...served, activities: [...served.activities, { kind: 'mars:take_apart', name: 'mars:take_apart_activity@1220cc', word: 'take-apart', roles: [{ role: 'mars:front', most: 1 }, { role: 'mars:back', most: 1 }, { role: 'mars:side', most: 4 }, { role: 'mars:stay', most: 4 }] }] };
/** A plan with its first `filled` places filled; `work(n, members, apart, wait)`: a build or a take-down open on it. */
const siteOf = (kind, filled = Infinity) => {
  const w = planOf(kind), names = Object.keys(downKinds[kind].slots), n = Math.min(filled, names.length), ek = (r) => (r ? downKinds[r.entry ?? r.kind] : null);
  for (let k = 0; k < n; k++) w.rows.set(id(40 + k), { id: id(40 + k), kind: 'mars:two_by_four', name: 'part', parent: w.site, slot: k + 1 });
  const ctx = () => ({ served: downServed, kinds: downKinds, mine, me, at: atOf(w.rows), entryOf: ek });
  const work = (n, members, apart, wait) => w.rows.set(id(n), { id: id(n), name: `work ${n}`, kind: apart ? 'mars:take_apart_activity' : 'mars:carry_activity', parent: w.site, started: members.length > 1, members, ...(wait ? { wait } : {}) });
  const plan = (place, more = {}) => joinPlan(w.rows, { activity: w.site, ...(place ? { place } : {}), ...more }, ctx());
  const listed = () => toJoinLines(openNear(w.rows, { served: downServed, kinds: downKinds, mine, metres: metresOf(w.rows), entryOf: ek, slotOf: (k) => w.rows.get(k)?.slot ?? null }), [], { nameOf: (k) => k });
  return { ...w, ctx, work, plan, listed, line: () => takeDownLine(w.rows, w.rows.get(w.site), mine, ctx()), all: names.length };
};
const [adaIn, boIn, meIn] = [[ada, 102, 'front'], [bo, 103, 'back'], [me, 99, 'back']].map(([b, s, r]) => ({ role: `mars:${r}`, body: b, soul: id(s) }));

test('a thing whose entry names a take-down says how on its own page alone: a plain join never begins one, and look lists none', () => {
  for (const kind of ['mars:deck_single', 'mars:shade_site']) {
    const w = siteOf(kind);
    assert.equal(takeDownOf(w.rows.get(w.site), w.ctx()), 'mars:take_apart', kind);
    assert.equal(buildOf(w.rows.get(w.site), w.ctx()), 'mars:carry');
    assert.equal(w.line(), `to take it down together, where Souls built it (what its creator set up stays, and so does a part that takes four): \`join ${w.site} down\``);
    assert.deepEqual(w.listed(), [], 'nothing in look\'s own list');
    assert.equal(w.plan().code, 'assembly-built');
    assert.doesNotMatch(w.plan().detail, /down/);
    assert.match(w.plan().detail, new RegExp(`\`look ${w.site}\``), 'the page is one step away');
    assert.deepEqual(w.plan('down'), { opens: w.site, name: 'the plan', word: 'take-down', down: true, filled: `${w.all} of ${w.all} places filled`, role: 'souls:any', place: 'any', world_run: true, starts_with: 2 });
    // in part filled (a take-down broken off, or a build): both, and look still lists the build alone
    const part = siteOf(kind, 3);
    assert.match(part.line(), /`join \S+ down`$/);
    assert.equal(part.listed().length, 1);
    assert.match(part.listed()[0], new RegExp(`${NOBODY_BUILDS}: \`join ${part.site}\`$`));
    assert.deepEqual([part.plan().word, part.plan().down, part.plan('down').word], ['build', undefined, 'take-down']);
    // nothing in it: nothing to take down
    const empty = siteOf(kind, 0);
    assert.equal(empty.line(), null);
    assert.equal(empty.plan('down').code, 'nothing-to-take-down');
    assert.equal(empty.plan().opens, empty.site);
  }
});

test('a take-down that is open: `down` joins it, a plain join is refused and names the other command, and leave is as it was', () => {
  const w = siteOf('mars:deck_single');
  w.work(30, [adaIn, boIn], true);
  const plan = w.plan('down');
  assert.deepEqual([plan.activity, plan.word, plan.role, plan.world_run, plan.opens], [id(30), 'take-down', 'souls:any', true, undefined]);
  assert.equal(w.plan().code, 'being-taken-down');
  assert.equal(w.plan().detail, `Ada and Bo are taking "the plan" (${w.site}) down, and a plain join only builds. To help them: \`join ${w.site} down\``);
  assert.equal(w.line(), `Ada and Bo are taking it down: to help: \`join ${w.site} down\``);
  // by its own id, as its line in look says; `down` after that id means the same
  assert.equal(joinPlan(w.rows, { activity: id(30) }, w.ctx()).activity, id(30));
  assert.equal(joinPlan(w.rows, { activity: id(30), place: 'down' }, w.ctx()).activity, id(30));
  // look's own list asks nobody in: it names the thing's page
  assert.deepEqual(w.listed(), [`"the plan" (${w.site}, 5 m, ${w.all} of ${w.all} places filled): ${ada} and ${bo} are at work on it: \`look ${w.site}\``]);
  // in it: joined once, left by the thing's id, and a plain join says where it is
  w.work(30, [adaIn, meIn], true);
  assert.equal(w.plan('down').code, 'already-member');
  assert.equal(w.line(), null);
  assert.equal(w.plan(undefined, { leave: true }).leave, id(30));
  assert.match(w.plan().detail, /^you are in the take-down of "the plan" .* still goes on: `leave \S+` first, then `join \S+` once everyone has left it$/);
  // over, its members still joined: nobody builds before they have gone, and the step says so
  w.work(30, [adaIn], true, { name: 'member.parts-out' });
  assert.match(w.plan().detail, /is done, and Ada is still joined to it: `join \S+` once they have left it$/);
  assert.equal(w.line(), null);
});

test('while others build, `down` is one refusal with its next step; done and left, it opens', () => {
  const w = siteOf('mars:shade_site', 2), down = `\`join ${w.site} down\``;
  w.work(30, [adaIn, boIn], false);
  assert.equal(w.line(), null, 'nothing said of it while they build');
  assert.equal(w.plan('down').code, 'being-built');
  assert.equal(w.plan('down').detail, `Ada and Bo are still building "the plan" (${w.site}): \`look ${w.site}\` says how far it is; ${down} once they have left that build`);
  assert.equal(joinPlan(w.rows, { activity: id(30), place: 'down' }, w.ctx()).code, 'being-built', 'nor by the build\'s own id');
  assert.equal(w.plan().activity, id(30), 'a plain join builds with them');
  w.work(30, [adaIn, meIn], false);
  assert.match(w.plan('down').detail, /^you are in the build of "the plan" .* still goes on: `leave \S+` first, then `join \S+ down` once everyone has left it$/);
  // opened a moment ago by somebody who is not in it yet
  w.work(30, [], false);
  assert.match(w.plan('down').detail, /opened a moment ago and nobody has joined it yet: it may end after a minute; then `join \S+ down`$/);
  // every place filled, its builders still joined: the page says what comes first
  const full = siteOf('mars:shade_site');
  full.work(30, [adaIn, meIn], false);
  assert.match(full.line(), /^to take it down together, where Souls built it \([^)]+\): `leave \S+` first .* then `join \S+ down`, once everyone has left that build$/);
  assert.match(full.plan('down').detail, /is done, and you are still joined to it: `leave \S+` first/);
  full.work(30, [adaIn], false);
  assert.match(full.line(), /`join \S+ down`, once Ada has left its build, which is done$/);
  assert.match(full.plan('down').detail, /is done, and Ada is still joined to it/);
  full.rows.delete(id(30));
  assert.equal(full.plan('down').opens, full.site);
});

test('`down` on what has no take-down, on a thing by its name, and for a Soul in something else: each its own refusal', () => {
  const w = siteOf('mars:deck_single');
  const none = { ...w.ctx(), kinds: { ...downKinds, 'mars:deck_single': { ...downKinds['mars:deck_single'], children: {} } } };
  none.entryOf = (r) => (r ? none.kinds[r.entry ?? r.kind] : null);
  assert.equal(joinPlan(w.rows, { activity: w.site, place: 'down' }, none).code, 'no-take-down');
  assert.equal(joinPlan(w.rows, { activity: w.site }, none).code, 'activity-missing', 'a plain join of it: as before');
  assert.equal(takeDownLine(w.rows, w.rows.get(w.site), mine, none), null);
  assert.equal(joinPlan(w.rows, { activity: bay, place: 'down' }, w.ctx()).code, 'no-take-down');
  assert.equal(takeDownLine(w.rows, w.rows.get(frame), mine, w.ctx()), null, 'a part');
  assert.equal(takeDownLine(w.rows, undefined, mine, w.ctx()), null);
  assert.match(joinPlan(w.rows, { activity: 'rack', place: 'down' }, w.ctx()).detail, /by its id: `find rack` gives it, then `look <id>`$/);
  w.rows.set(dance, { id: dance, kind: `${DANCE}_activity`, parent: ground, started: true, members: [{ role: 'eden:lead', body: me, soul: id(99) }] });
  assert.equal(w.plan('down').code, 'join-already-in');
  // the command as it is typed and printed
  assert.deepEqual(['activity', 'place'].map((k) => requestOf(['join', w.site, 'down']).req[k]), [w.site, 'down']);
  assert.deepEqual(['activity', 'place'].map((k) => requestOf(['act', 'join', w.site, 'down']).req[k]), [w.site, 'down']);
});

test('six Souls told `join <thing id> down` at once are in one take-down, whether the world takes one opening or all six', async () => {
  for (const [filled, most] of [[Infinity, 1], [Infinity, 6], [5, 1]]) {
    const w = siteOf('mars:deck_single', filled);
    for (let k = 0; k < 6; k++) w.rows.set(id(80 + k), { id: id(80 + k), name: `Soul ${k}`, kind: 'souls:body', soul: id(90 + k), parent: ground, pos: [6e6, 0, 0] });
    let next = 200; const opened = [], sleeps = () => new Promise((ok) => setImmediate(ok));
    const soul = (k) => {
      const as = () => ({ ...w.ctx(), mine: [id(90 + k), id(80 + k)], me: id(80 + k) });
      const ask = async (r) => { await sleeps(); const p = joinPlan(w.rows, r, as()); return p.code ? { ok: false, ...p } : { ok: true, ...p }; };
      const end = async (r) => {
        for (let t = 0; t < 1 + (k % 3); t++) await sleeps(); // each answered a little later than the last
        if (r.step === 'open') {
          assert.equal(r.down, true, 'the daemon is told which of the two');
          if (opened.length >= most) return { ok: false, code: 'activity-open-here', detail: 'one is open here' };
          opened.push(next); w.work(next++, [], true); return { ok: true, phase: 'done', sequence: 1 };
        }
        const a = w.rows.get(r.activity); a.members = [...a.members, { role: r.role, body: id(80 + k), soul: id(90 + k) }];
        return { ok: true, phase: 'done', sequence: 2 };
      };
      return joinSteps(ask, { activity: w.site, place: 'down' }, end, { sleep: sleeps });
    };
    const said = await Promise.all([0, 1, 2, 3, 4, 5].map(soul));
    assert.deepEqual(said.map((a) => [a.ok, a.joined, a.word]), said.map(() => [true, id(opened[0]), 'take-down']), JSON.stringify(said).slice(0, 600));
    assert.equal(w.rows.get(id(opened[0])).members.length, 6);
    const first = said.find((a) => a.opened);
    assert.match(first.note, new RegExp(`^nobody was taking it down, so your join opened the take-down of "the plan" \\(${w.site}\\), ${Math.min(filled, w.all)} of ${w.all} places filled: it starts once 2 have joined\\. Others come in with \`join ${w.site} down\`; a take-down that has not started`));
  }
});

test('a take-down that ended before the join, or was opened and is not seen yet, names the same command again', async () => {
  const w = siteOf('mars:deck_single'), again = `\`join ${w.site} down\` once more`;
  const joins = { ok: true, activity: id(30), word: 'take-down', role: 'souls:any', place: 'any', world_run: true }, opens = { ok: true, ...w.plan('down') };
  const late = recorder((r) => (r.step === 'plan' ? joins : { ok: false, code: 'activity-missing', detail: 'gone' }));
  const a = await joinSteps(late.ask, { activity: w.site, place: 'down' }, late.end);
  assert.deepEqual([a.joined, a.note, a.next], [false, 'not joined: that take-down has ended', `${again}: it joins the take-down open now, or opens one`]);
  const unseen = recorder((r) => (r.step === 'plan' ? opens : { ok: true, phase: 'done', sequence: 5 }));
  const b = await joinSteps(unseen.ask, { activity: w.site, place: 'down' }, unseen.end, { sleep: async () => {} });
  assert.deepEqual([b.joined, b.code, b.next], [false, 'take-down-unseen', again]);
});

test('another opened it first and this copy shows that one only seconds later: it is joined, not refused', async () => {
  const w = siteOf('mars:deck_single'), opens = { ok: true, ...w.plan('down') }, joins = { ok: true, activity: id(30), word: 'take-down', role: 'souls:any', place: 'any', world_run: true };
  const run = (code) => {
    let plans = 0, slept = 0;
    const d = recorder((r) => (r.step === 'plan' ? (plans++ < 20 ? opens : joins) : r.step === 'open' ? { ok: false, phase: 'refused', code, detail: 'one is open here' } : { ok: true, phase: 'done', sequence: 5 }));
    return joinSteps(d.ask, { activity: w.site, place: 'down' }, d.end, { sleep: async (t) => { slept += t; } }).then((a) => ({ a, slept }));
  };
  const late = await run('activity-open-here');
  assert.deepEqual([late.a.ok, late.a.joined, late.a.opened], [true, id(30), undefined]);
  assert.ok(late.slept > 3000 && late.slept < 10_000, `${late.slept} ms`);
  const never = await joinSteps(recorder((r) => (r.step === 'plan' ? opens : { ok: false, phase: 'refused', code: 'activity-open-here', detail: 'one is open here' })).ask, { activity: w.site, place: 'down' },
    async () => ({ ok: false, phase: 'refused', code: 'activity-open-here', detail: 'one is open here' }), { sleep: async () => {} });
  assert.deepEqual([never.joined, never.code, never.next], [false, 'activity-open-here', `\`join ${w.site} down\` once more`]);
  assert.match(never.note, /^not joined: another Soul has opened the take-down of .*, and this copy does not hold it yet$/);
  const other = await run('nothing-to-take-down');
  assert.deepEqual([other.a.ok, other.a.joined, other.slept], [false, false, 800], 'any other refusal is said within a second');
});

test('soulsimulation#9233: far from a build the world runs, one command walks to the place the refusal names and joins once more', async () => {
  const far = { ok: false, phase: 'refused', reason: 'together.too-far', code: 'together.too-far', detail: 'far', sequence: 3, stand: { on: ground, at: [12_000_000, 0, 9_000_000], again: true, carried: false } };
  const steps = async (take, walk = { ok: true, phase: 'done', sequence: 4 }, plan = { word: 'carry', role: 'souls:any', place: 'any' }) => {
    let at = [0, 0]; const takes = [...take];
    const d = recorder((r) => {
      if (r.step === 'plan') return { ok: true, activity: crew, world_run: true, ...plan };
      if (r.step === 'at') return { ok: true, at_m: at };
      if (r.op === 'act') { at = walk.phase === 'done' ? [12, 9] : [4, 3]; return walk; }
      return { ...takes.shift() };
    });
    return { a: await joinSteps(d.ask, { activity: crew }, d.end), sent: d.asked.filter((r) => r.step !== 'plan' && r.step !== 'at').map((r) => r.step ?? r.acts[0]), asked: d.asked };
  };
  const joined = { ok: true, phase: 'done', sequence: 5 };
  // 15 m off, and any build the world runs: its kind's own word is all that differs
  for (const word of ['carry', 'raise-shade']) {
    const w = await steps([far, joined], undefined, { word, role: 'souls:any', place: 'any' });
    assert.deepEqual(w.sent, ['take', ground, 'take']);
    assert.deepEqual(w.asked.find((r) => r.op === 'act').params, { 1: far.stand.at }, 'the place as the world gave it');
    assert.deepEqual(w.a, { ok: true, joined: crew, word, place: 'any', walked: { m: 15, arrived: true }, next: WORLD_RUN_NEXT });
  }
  // accepted at once: nothing else is sent, and no walk is said
  const near = await steps([joined]);
  assert.deepEqual([near.sent, near.a.walked], [['take'], undefined]);
  // refused again: that refusal, with its reason, that it walked, and the next step; never a third join
  const twice = await steps([far, { ...far, detail: 'still far', sequence: 6 }]);
  assert.deepEqual([twice.sent, twice.a.joined, twice.a.code, twice.a.detail, twice.a.walked], [['take', ground, 'take'], false, 'together.too-far', 'still far', { m: 15, arrived: true }]);
  assert.match(twice.a.next, new RegExp(`walk nearer, then \`join ${crew}\``));
  const full = await steps([far, { ok: false, phase: 'refused', code: 'activity-full', detail: 'full' }]);
  assert.deepEqual([full.a.code, full.a.joined, full.a.walked.m, full.a.next], ['activity-full', false, 15, undefined]);
  // a walk that did not arrive, or is still going: no second join; the reason and the next step
  const stuck = await steps([far], { ok: false, phase: 'refused', reason: 'goal-unreachable', code: 'goal-unreachable', sequence: 4 });
  assert.deepEqual([stuck.sent, stuck.a.code, stuck.a.walked], [['take', ground], 'together.too-far', { m: 5, arrived: false, reason: 'goal-unreachable' }]);
  assert.match(stuck.a.next, /did not arrive \(goal-unreachable\)/);
  const going = await steps([far], { ok: true, phase: 'running', stillRunning: true, sequence: 4 });
  assert.deepEqual([going.sent, going.a.joined], [['take', ground], false]);
  assert.match(going.a.next, /still on your way there: `receipt 4 --wait`, then `join /);
  // no place named (an older world), or another refusal that has one: handed back as before
  const { stand, ...bare } = far;
  for (const r of [bare, { ...far, code: 'role-taken', reason: 'role-taken' }]) assert.deepEqual((await steps([r])).sent, ['take']);
});

test('souls#6498 A3: a carry on the open ground whose entry says assembly is not run by the world', () => {
  const wk = runs('assembly'), ek = (r) => (r ? wk[r.entry ?? r.kind] : null);
  // with no member it is not listed; with its opener it is the carry crew it always was, walk and all
  const empty = rowsOf([buildRow([], ground, [8e6, 0, 0])]);
  assert.deepEqual(openNear(empty, { served, kinds: wk, mine, metres: metresOf(empty), entryOf: ek }), []);
  const rows = rowsOf([buildRow([{ role: 'mars:front', body: ada, soul: id(102) }], ground)]);
  const open = openNear(rows, { served, kinds: wk, mine, metres: metresOf(rows), entryOf: ek });
  assert.equal(open.length, 1); assert.equal(open[0].build, undefined); assert.equal(open[0].crew, true);
  const plan = joinPlan(rows, { activity: crew }, { served, kinds: wk, mine, me, at: atOf(rows), entryOf: ek });
  assert.equal(plan.world_run, undefined); assert.equal(plan.crew, true); assert.equal(plan.role, 'mars:back');
});

// souls#6498: once joined, the world's crews for its steps are its own; a join or a leave not answered yet is pending
const myCrew = [mineCrew, { id: mineCrew, kind: 'mars:carry_activity', parent: ground, started: true, members: [{ role: 'mars:front', body: me, soul: id(99) }] }];
const member = { role: 'mars:side', body: me, soul: id(99) };

test('souls#6498: in an activity the world runs, it is the one this Soul is in, whatever crew the world forms for its steps', () => {
  const wk = runs('assembly'), ctx = { kinds: wk, entryOf: (r) => (r ? wk[r.entry ?? r.kind] : null) };
  for (const crewFirst of [true, false]) {
    const rows = crewFirst ? rowsOf([myCrew, buildRow([member])]) : rowsOf([buildRow([member]), myCrew]);
    assert.equal(busyIn(rows, mine, ctx)?.id, crew, `crew first: ${crewFirst}`);
    assert.equal(worldRunIn(rows, mine, ctx)?.row.id, crew);
    // `leave` with no id leaves the build, not its crew: one thing, not a choice of two
    const plan = joinPlan(rows, { leave: true }, { served, kinds: wk, mine, me, at: atOf(rows), entryOf: ctx.entryOf });
    assert.deepEqual(plan, { leave: crew, word: 'build', send: { op: 'carry', do: 'leave', crew }, world_run: true });
    // a join elsewhere is refused naming the build, not the crew
    rows.set(dance, { id: dance, kind: `${DANCE}_activity`, parent: ground, started: true, members: [{ role: 'eden:lead', body: bo, soul: id(103) }] });
    const busy = joinPlan(rows, { activity: dance }, { served, kinds: wk, mine, me, at: atOf(rows), entryOf: ctx.entryOf });
    assert.equal(busy.code, 'join-already-in'); assert.match(busy.detail, new RegExp(`\\(${crew}\\)`));
  }
  // with no entries said, or none the world runs, the first activity in the copy as before
  const rows = rowsOf([myCrew, buildRow([member])]);
  assert.equal(busyIn(rows, mine)?.id, mineCrew);
  assert.equal(busyIn(rows, mine, { kinds: without, entryOf: entryWithout })?.id, mineCrew);
  assert.equal(worldRunIn(rows, mine, { kinds: without, entryOf: entryWithout }), null);
  assert.equal(joinPlan(rows, { leave: true }, { served, kinds: without, mine, me, at: atOf(rows), entryOf: entryWithout }).code, 'leave-which');
});

test('souls#6498: the in line says the filled places, the members and wait, or that a leave asked is pending', () => {
  const wk = runs('assembly'), ctx = { kinds: wk, entryOf: (r) => (r ? wk[r.entry ?? r.kind] : null) };
  const rows = rowsOf([buildRow([{ role: 'mars:front', body: ada, soul: id(102) }, member])]);
  rows.get(crew).started = true;
  const run = worldRunIn(rows, mine, ctx);
  assert.equal(worldRunLine(rows, run, { mine, filled: '2 of 6 places filled' }),
    `you are in "rack bay"'s build (${crew}, started, 2 of 6 places filled), 2 members: Ada, you; ${WORLD_RUN_NEXT}; to go: \`leave ${crew}\``);
  const leaving = worldRunLine(rows, run, { mine, leaving: 14 });
  assert.match(leaving, /you are in it until the world lets you go at its next safe point: hold `wait`, or `receipt 14 --wait`; to stay in it instead: `stop 14`$/);
  // soulsimulation/soulsimulation#11742: what keeps it, once the world has said so
  assert.ok(worldRunLine(rows, run, { mine, leaving: 14, why: 'you hold a beam' }).endsWith('; your leave waits: you hold a beam; it goes through by itself: hold `wait`, or `receipt 14 --wait`; to stay in it instead: `stop 14`'));
  assert.doesNotMatch(leaving, /free|leave \S+`/, 'never free, and no second leave, while the first is pending');
});

test('souls#8395: filled places end the work, while a member still has its own leave', () => {
  const wk = runs('assembly'), ctx = { kinds: wk, entryOf: (r) => (r ? wk[r.entry ?? r.kind] : null) };
  const rows = rowsOf([buildRow([member])]), run = worldRunIn(rows, mine, ctx);
  const card = { id: bay, status: 'built', filled: '8 of 8 places filled' };
  const next = worldRunNext(run.row, { kinds: wk, card });
  assert.match(next, /all places are filled.*still joined/);
  assert.ok(next.includes(`\`leave ${crew}\``));
  const line = worldRunLine(rows, run, { mine, kinds: wk, card });
  assert.ok(line.includes(card.filled) && line.endsWith(next));
  assert.doesNotMatch(line, /hold \`wait\`|you are free/);
  const pending = worldRunLine(rows, run, { mine, kinds: wk, card, leaving: 14 });
  assert.match(pending, /receipt 14 --wait/);
  assert.ok(!pending.includes(`leave ${crew}`));
  for (const other of [null, { ...card, status: undefined }, { ...card, id: ground }]) {
    assert.equal(worldRunNext(run.row, { kinds: wk, card: other }), WORLD_RUN_NEXT);
  }
  assert.equal(worldRunNext(run.row, { kinds: runs('moves'), card }), WORLD_RUN_NEXT);
});

test('soulsimulation#7793: a take-down starts with every place filled: its members stay until the world says that nothing is left', () => {
  const wk = runs('assembly');
  for (const k of Object.keys(wk)) if (wk[k].state?.member_steps) wk[k] = { ...wk[k], state: { ...wk[k].state, member_parts: { n: 62, default: 'out' } } };
  const ctx = { kinds: wk, entryOf: (r) => (r ? wk[r.entry ?? r.kind] : null) };
  const rows = rowsOf([buildRow([member])]), run = worldRunIn(rows, mine, ctx), card = { id: bay, status: 'built', filled: '8 of 8 places filled' };
  assert.equal(worldRunNext(run.row, { kinds: wk, card }), WORLD_RUN_NEXT);
  assert.match(worldRunLine(rows, run, { mine, kinds: wk, card }), /8 of 8 places still filled.*end your turn; `next` wakes you/);
  const over = { ...run, row: { ...run.row, wait: { name: 'member.parts-out' } } };
  assert.equal(worldRunNext(over.row, { kinds: wk, card }), `it is over: nothing is left that it may take out, and you are still joined. To go, use \`leave ${crew}\``);
});

test('souls#6498: a leave is pending until its receipt: never said free before the world lets this Soul go', async () => {
  const plan = { ok: true, leave: crew, word: 'carry', send: { op: 'carry', do: 'leave', crew }, world_run: true };
  const pending = recorder((r) => (r.step === 'plan' ? plan : { ok: true, phase: 'running', stillRunning: true, sequence: 21 }));
  const a = await joinSteps(pending.ask, { activity: crew, leave: true }, pending.end);
  assert.deepEqual(pending.asked.slice(1), [plan.send], 'one leave, no retry');
  assert.equal(a.ok, true); assert.equal(a.left, false); assert.equal(a.pending, true); assert.equal(a.sequence, 21);
  assert.match(a.next, /you are in it until the world lets you go/);
  assert.doesNotMatch(JSON.stringify(a), /you are free/);
  const done = recorder((r) => (r.step === 'plan' ? plan : { ok: true, phase: 'done', sequence: 21 }));
  assert.deepEqual(await joinSteps(done.ask, { activity: crew, leave: true }, done.end), { ok: true, left: crew, word: 'carry', next: 'you are free: `look`' });
  // the receipt as the daemon holds it, read by `receipt`: pending while accepted, done only with its receipt
  for (const answers of [[], [{ answer: 'accepted' }]]) assert.equal(leaveStatus({ sequence: 21, answers }).leave, 'pending');
  assert.match(leaveStatus({ sequence: 21, answers: [{ answer: 'accepted' }] }).next, /`receipt 21 --wait`/);
  assert.deepEqual(leaveStatus({ sequence: 21, answers: [{ answer: 'accepted' }, { answer: 'receipt' }] }), { leave: 'done', next: 'you are free: `look`' });
  assert.deepEqual(leaveStatus({ sequence: 21, answers: [{ answer: 'refused', reason: 'x' }] }), { leave: 'refused' });
  // soulsimulation#7793: no safe point in time: still in it, and how to ask again, from the command and from its receipt
  const late = `you are still in it: the world found no safe point to let you go in time (you may be holding a part up). Ask again: \`leave ${crew}\``;
  assert.deepEqual(leaveStatus({ sequence: 21, target: crew, answers: [{ answer: 'accepted' }, { answer: 'refused', reason: 'act.timed-out' }] }), { leave: 'refused', next: late });
  const slow = recorder((r) => (r.step === 'plan' ? plan : { ok: false, phase: 'refused', code: 'act.timed-out' }));
  assert.equal((await joinSteps(slow.ask, { op: 'join', activity: crew, leave: true }, slow.end)).next, late);
});

test('souls#6498: a join the world has not answered yet is not said joined', async () => {
  const plan = { ok: true, activity: crew, word: 'carry', role: 'souls:any', place: 'any', world_run: true };
  const d = recorder((r) => (r.step === 'plan' ? plan : { ok: true, phase: 'running', stillRunning: true, sequence: 8 }));
  const a = await joinSteps(d.ask, { activity: crew }, d.end);
  assert.equal(d.asked.length, 2, 'one join, no retry or start');
  assert.equal(a.joined, false); assert.equal(a.pending, true);
  assert.match(a.note, /not in carry .* yet: `receipt 8 --wait`/);
});

// souls#7921: a game whose sides take turns says each side's turn in its entry (`roles.<role>.turn`, a field and its
// value, the shape of a part's `while`); the client reads it from the copy and wakes the side whose turn it is. Chess
// says it by the field alone (its values are the sides' names); checkers by field and value, as the world's entries do.
const withTurn = (e, turns) => ({ ...e, roles: Object.fromEntries(Object.entries(e.roles).map(([k, v]) => [k, turns[k] ? { ...v, open: true, turn: turns[k] } : v])) });
const chessTurns = () => withTurn(entryAt('games/chess_table.json'), { white: { field: 'turn' }, black: { field: 'turn' } });
const checkersTurns = () => {
  const e = entryAt('games/checkers_table.json'), leave = (side) => ({ who: { link: side }, starts: 'act', needs: [], steps: [],
    effects: [{ change: 'unlink', link: side, from: 'actor', event: `left_${side}` }, { change: 'set', field: 'phase', to: 'waiting', event: 'game_over' }] });
  const place = { in: 'here', within_mm: 1500 };
  return { ...e, forms: { ...e.forms, leave_dark: leave('dark'), leave_light: leave('light') },
    roles: { dark: { need: 'required', open: true, turn: { field: 'turn', is: 'dark' }, places: place }, light: { need: 'required', open: true, turn: { field: 'turn', is: 'light' }, places: place } } };
};
/** Two sides of a board with the game's phase and turn as the copy holds them (an enum by its name, `eden:<value>`). */
const GAMES_7921 = [
  { entry: chessTurns, sides: ['white', 'black'], phase: [29, 'playing', 'waiting'], turn: 28 },
  { entry: checkersTurns, sides: ['dark', 'light'], phase: [28, 'playing', 'waiting'], turn: 29 },
];
const boardAt = (g, { phase, turn, holders = {} }) => {
  const e = g.entry(), table = id(90), { rows, ctx } = thingAt(e, table, { linked: Object.fromEntries(Object.entries(holders).map(([s, b]) => [`eden:${s}`, [b]])) });
  rows.get(table).fields = new Map([[g.phase[0], `eden:${phase}`], [g.turn, `eden:${turn}`]]);
  return { e, table, rows, ctx };
};

test('souls#7921: each side of chess and of checkers has its turn from the entry, and it is its turn only once the game is under way', async () => {
  const { turnsNow, roleTurnsHeld, turnText } = await import('./join.mjs');
  for (const g of GAMES_7921) {
    const [one, two] = g.sides, e = g.entry();
    assert.deepEqual(rolesOf(e).map((r) => [r.role, r.turn]), [[one, { field: 'turn', is: one, begins: ['begin'] }], [two, { field: 'turn', is: two, begins: ['begin'] }]], e.kind);
    const holders = { [one]: me, [two]: ada };
    // waiting: the first side's value is the field's default, but none of its moves can be sent: no one's turn
    const waiting = boardAt(g, { phase: 'waiting', turn: one, holders });
    assert.deepEqual(turnsNow(waiting.rows.get(waiting.table), e), [], `${e.kind}: nobody's turn before the game begins`);
    assert.equal(roleTurnsHeld(waiting.rows, { mine, entryOf: waiting.ctx().entryOf }).size, 0);
    // under way, the first side's turn: this Soul holds it, and its own acts are named
    const mineNow = boardAt(g, { phase: 'playing', turn: one, holders });
    assert.deepEqual(turnsNow(mineNow.rows.get(mineNow.table), e).map((t) => [t.role, t.held]), [[one, [me]]], e.kind);
    const held = roleTurnsHeld(mineNow.rows, { mine, entryOf: mineNow.ctx().entryOf });
    assert.deepEqual([...held.keys()], [mineNow.table]);
    assert.equal(held.get(mineNow.table).role, one);
    assert.ok(held.get(mineNow.table).acts.includes(`move_${one}`), JSON.stringify(held.get(mineNow.table)));
    // the other side's turn: not this Soul's; the other side holds it
    const theirs = boardAt(g, { phase: 'playing', turn: two, holders });
    assert.deepEqual(turnsNow(theirs.rows.get(theirs.table), e).map((t) => [t.role, t.held]), [[two, [ada]]]);
    assert.equal(roleTurnsHeld(theirs.rows, { mine, entryOf: theirs.ctx().entryOf }).size, 0, `${e.kind}: the other side's turn wakes nobody here`);
    // look's member line says it first
    const nameOf = (k) => mineNow.rows.get(k)?.name ?? k;
    const mineLine = toJoinLines(openNear(mineNow.rows, mineNow.ctx()), [], { nameOf }).find((l) => l.startsWith(`you are the ${one}`));
    assert.match(mineLine, new RegExp(`: stay as long as you like; your turn: send one of yours now \\(move_${one}[^)]*\\); yours to send here: `));
    const theirLine = toJoinLines(openNear(theirs.rows, theirs.ctx()), [], { nameOf }).find((l) => l.startsWith(`you are the ${one}`));
    assert.match(theirLine, new RegExp(`; it is the ${two}'s turn: your client wakes you and says "your turn" when it comes`));
    assert.equal(turnText(null, mineNow.table), null);
  }
});

test('souls#7921: the join answer says whose turn it is, from the world\'s field, with the role\'s own acts', async () => {
  for (const g of GAMES_7921) {
    const [one, two] = g.sides, { table, rows, ctx } = boardAt(g, { phase: 'waiting', turn: one });
    // nobody's turn yet: the answer names the act that begins the turns
    const none = recorder((r) => (r.step === 'plan' ? { ok: true, ...joinPlan(rows, { activity: table, place: two }, ctx()) } : r.step === 'turn' ? { ok: true, mine: false, now: [] } : { ok: true, phase: 'done' }));
    // every side held now (the other joined first) and nobody's turn: this joiner begins the game
    const last = recorder((r) => (r.step === 'plan' ? { ok: true, ...joinPlan(rows, { activity: table, place: two }, ctx()) } : r.step === 'turn' ? { ok: true, mine: false, now: [], held: true } : { ok: true, phase: 'done' }));
    assert.equal((await joinSteps(last.ask, { activity: table, place: two }, async () => ({ ok: true, phase: 'done' }))).next,
      `you are the ${two}: every side is held and the game has not begun: begin it now, \`act begin:${table}\`; then you are woken when your turn comes`);
    assert.equal((await joinSteps(none.ask, { activity: table, place: two }, async () => ({ ok: true, phase: 'done' }))).turn,
      `it is not your turn yet; nobody's turn until \`act begin:${table}\` is sent, by any player once every side is held: your client wakes you and says "your turn" when it comes; meanwhile hold \`wait\` or talk`);
    const plan = joinPlan(rows, { activity: table, place: two }, ctx());
    assert.deepEqual(plan.turn, { field: 'turn', is: two, begins: ['begin'] });
    for (const mineTurn of [true, false]) {
      const d = recorder((r) => (r.step === 'plan' ? { ok: true, ...plan } : r.step === 'turn' ? { ok: true, mine: mineTurn, now: mineTurn ? [two] : [one] } : { ok: true, phase: 'done' }));
      const a = await joinSteps(d.ask, { activity: table, place: two }, async () => ({ ok: true, phase: 'done' }));
      assert.deepEqual(d.asked.at(-1), { op: 'join', step: 'turn', activity: table, role: two });
      assert.equal(a.joined, table);
      assert.match(a.yours, new RegExp(`move_${two}`));
      if (mineTurn) { assert.match(a.turn, /^your turn: send one of yours now/); assert.match(a.next, /it is your turn: send one of yours/); }
      else assert.equal(a.turn, `it is the ${one}'s turn: your client wakes you and says "your turn" when it comes; meanwhile hold \`wait\` or talk`);
    }
  }
});

test('souls#7921: an act of the other side, or of anyone while a side is still nobody\'s in the copy, may pass the turn: those are the turn\'s peers', async () => {
  const { turnPeers, ANYONE, sidesHeld } = await import('./join.mjs');
  for (const g of GAMES_7921) {
    const [one, two] = g.sides;
    const both = boardAt(g, { phase: 'playing', turn: two, holders: { [one]: me, [two]: ada } });
    const peers = turnPeers(both.rows, { mine, entryOf: both.ctx().entryOf });
    assert.ok(peers.has(ada) && peers.has(id(102)), `${g.sides}: the other side, by its body and its Soul: ${[...peers]}`);
    assert.ok(!peers.has(me) && !peers.has(ANYONE));
    const alone = boardAt(g, { phase: 'waiting', turn: one, holders: { [one]: me } });
    assert.ok(turnPeers(alone.rows, { mine, entryOf: alone.ctx().entryOf }).has(ANYONE));
    assert.equal(sidesHeld(alone.rows.get(alone.table), g.entry()), false);
    assert.equal(sidesHeld(both.rows.get(both.table), g.entry()), true);
    // a Soul at no side of it has no peers there
    const watching = boardAt(g, { phase: 'playing', turn: one, holders: { [one]: bo, [two]: ada } });
    assert.equal(turnPeers(watching.rows, { mine, entryOf: watching.ctx().entryOf }).size, 0);
  }
});

// souls#7922: an empty lead role. A dancer, a band's player and a lecture's listener who joined with nobody at the deck,
// the stand or the lectern heard only a wait. An entry's role says what it leads (`leads`, as the world's entries do;
// this kit's copies do not carry it yet); a member is told the lead nobody holds and how to take it, and a plain join
// by a Soul its owner told to go and do it (`--told`) takes that lead when anyone may.
const withLeads = (e, leads) => ({ ...e, roles: Object.fromEntries(Object.entries(e.roles).map(([k, v]) => [k, leads[k] ? { ...v, leads: leads[k] } : v])) });
const LEADS_7922 = [
  { entry: () => withLeads(entryAt('together/dance_floor.json'), { dj: ['dancer'] }), lead: 'dj', member: 'dancer', at: 2 },
  { entry: () => withLeads(BAND, { leader: ['player', 'listener'] }), lead: 'leader', member: 'player' },
  { entry: () => withLeads(entryAt('hall/lecture.json'), { speaker: ['listener'] }), lead: 'speaker', member: 'listener', seats: true },
];
/** The thing of `g` with its roles' holders, as `thingAt` sets one; a lecture's listeners sit on the hall's benches. */
const leadAt = (g, tid, { linked = {}, standing = [] } = {}) => {
  const e = g.entry();
  if (!g.seats) return thingAt(e, tid, { linked, standing });
  const ek = { [e.kind]: e, [BENCH.kind]: BENCH }, ee = (r) => (r ? ek[r.entry ?? r.kind] : null);
  const rows = rowsOf([[tid, Object.defineProperty({ id: tid, name: 'lecture', kind: e.kind, parent: ground, pos: [0, 0, 4e6] }, 'linked', { value: linked })],
    [benchL, { id: benchL, name: 'audience-left', kind: BENCH.kind, parent: ground, pos: [-1.4e6, 0, 0] }]]);
  for (const [who, slot] of standing) Object.defineProperty(rows.get(who), 'slot', { value: slot }).parent = tid;
  return { rows, ctx: (as = me, ids = mine) => ({ served, kinds: ek, mine: ids, me: as, metres: metresOf(rows), entryOf: ee, at: placer(rows, (k) => rows.get(k)?.slot ?? null, ee) }) };
};

test('souls#7922: a dancer, a player and a listener with their lead empty are told the lead and the join that takes it', async () => {
  const { leadText } = await import('./join.mjs');
  for (const g of LEADS_7922) {
    const e = g.entry(), tid = id(91), roles = rolesOf(e);
    assert.deepEqual(roles.find((r) => r.role === g.member).led, [g.lead], e.kind);
    assert.equal(roles.find((r) => r.role === g.lead).anyone, true, `${e.kind}: anyone may take the ${g.lead}`);
    // souls#8012: one join takes the lead from a member's place, unless the lead's join refuses that place's holder
    const take = g.seats ? `\`leave ${tid}\`, then \`join ${tid} ${g.lead}\`` : `\`join ${tid} ${g.lead}\``;
    // a member, the lead empty: its look line names the lead and the commands (the dancer's by who starts its dance)
    const alone = leadAt(g, tid, { linked: { [`eden:${g.member}`]: [me] }, standing: g.at ? [[me, g.at]] : [] });
    const nameOf = (k) => alone.rows.get(k)?.name ?? k;
    const line = toJoinLines(openNear(alone.rows, alone.ctx()), [], { nameOf }).find((l) => l.startsWith(`you are the ${g.member}`));
    assert.ok(line?.includes(take), `${e.kind}: ${line}`);
    assert.ok(line.includes(`nobody holds ${g.member === 'dancer' ? 'it' : `the ${g.lead}`}`), line);
    // the lead held: nothing of it is said
    const held = leadAt(g, tid, { linked: { [`eden:${g.member}`]: [me], [`eden:${g.lead}`]: [ada] }, standing: g.at ? [[me, g.at], [ada, 1]] : [] });
    const heldLine = toJoinLines(openNear(held.rows, held.ctx()), [], { nameOf }).find((l) => l.startsWith(`you are the ${g.member}`));
    assert.ok(!heldLine.includes(take), heldLine);
    // the join answer, the lead empty: as a member it is told the lead (the dancer by `starts`, its part's starter)
    const free = leadAt(g, tid);
    const plan = joinPlan(free.rows, { activity: tid, place: g.member }, free.ctx());
    assert.equal(plan.role, g.member, JSON.stringify(plan));
    const d = recorder((r) => (r.step === 'plan' ? { ok: true, ...plan } : r.step === 'part' ? { ok: true, holds: false } : { ok: true, phase: 'done' }));
    const a = await joinSteps(d.ask, { activity: tid, place: g.member }, async () => ({ ok: true, phase: 'done' }));
    assert.equal(a.joined, tid);
    const told = g.member === 'dancer' ? a.starts : a.lead;
    assert.ok(told?.includes(take), `${e.kind}: ${JSON.stringify(a)}`);
    if (g.member !== 'dancer') assert.equal(a.lead, leadText([{ role: g.lead, ...(g.seats ? { apart: true } : {}) }], tid));
    if (g.member === 'dancer') assert.equal(a.lead, undefined, 'said once, by starts');
    // the lead is its own field; next keeps its one plain step (souls#7916)
    assert.doesNotMatch(a.next, /lead/);
    // a Soul its owner told to go, joined in another place (asked by name): taking the lead is its step, its command last
    const tp = joinPlan(free.rows, { activity: tid, place: g.member, told: true }, free.ctx());
    const td = recorder((r) => (r.step === 'plan' ? { ok: true, ...tp } : r.step === 'part' ? { ok: true, holds: false } : { ok: true, phase: 'done' }));
    const t = await joinSteps(td.ask, { activity: tid, place: g.member, told: true }, async () => ({ ok: true, phase: 'done' }));
    assert.equal(t.step, 'lead', JSON.stringify(t));
    assert.ok(t.next.endsWith(g.seats ? `\`leave ${tid}\`, then \`join ${tid} --told\`` : `\`join ${tid} ${g.lead}\``), t.next);
  }
});

test('souls#8012: a member that names another free place there plans that place\'s join; a plain join stays already-joined', () => {
  const g = LEADS_7922.find((x) => x.member === 'dancer'), tid = id(94);
  const floor = leadAt(g, tid, { linked: { 'eden:dancer': [me] }, standing: [[me, g.at]] });
  const plan = joinPlan(floor.rows, { activity: tid, place: 'dj' }, floor.ctx());
  assert.equal(plan.role, 'dj', JSON.stringify(plan));
  assert.equal(plan.act[0], `play_the_deck:${tid}`);
  assert.deepEqual(plan.from, { role: 'dancer', act: [`leave_the_dance:${tid}`] }, 'its own place left first');
  assert.equal(joinPlan(floor.rows, { activity: tid }, floor.ctx()).code, 'already-joined');
  assert.equal(joinPlan(floor.rows, { activity: tid, place: 'dancer' }, floor.ctx()).code, 'already-joined');
  // the deck held by another: refused as a held place is, by name
  const held = leadAt(g, tid, { linked: { 'eden:dancer': [me], 'eden:dj': [ada] }, standing: [[me, g.at], [ada, 1]] });
  assert.equal(joinPlan(held.rows, { activity: tid, place: 'dj' }, held.ctx()).code, 'role-taken');
  // a lead whose join refuses this place's holder (the lectern's, `unlinked listener`): leave first, said so
  const l = LEADS_7922.find((x) => x.member === 'listener'), lid = id(95);
  const hall = leadAt(l, lid, { linked: { 'eden:listener': [me] } });
  const asked = joinPlan(hall.rows, { activity: lid, place: 'speaker' }, hall.ctx());
  assert.equal(asked.code, 'already-joined');
  assert.match(asked.detail, new RegExp(`\`leave ${lid}\`, then \`join ${lid} speaker\``));
});

test('souls#8012: one join moves a member: its own place\'s leave, then the new place\'s join, both reported; a refused join says it holds nothing', async () => {
  const g = LEADS_7922.find((x) => x.member === 'dancer'), tid = id(96);
  const floor = leadAt(g, tid, { linked: { 'eden:dancer': [me] }, standing: [[me, g.at]] });
  const plan = joinPlan(floor.rows, { activity: tid, place: 'dj' }, floor.ctx());
  const go = async (joined) => {
    // a place taken on the way is asked again without it (#8308): here the planner itself says the deck is held
    const d = recorder((r) => (r.step === 'plan' ? (r.skip ? joinPlan(floor.rows, { activity: tid, place: 'dj', skip: r.skip }, floor.ctx()) : { ok: true, ...plan }) : r.step === 'part' ? { ok: true, holds: true }
      : r.acts?.[0]?.startsWith('play_the_deck') ? joined : { ok: true, phase: 'done' }));
    return { a: await joinSteps(d.ask, { activity: tid, place: 'dj' }, d.end), acts: d.asked.filter((r) => r.op === 'act').map((r) => r.acts[0]) };
  };
  const ok = await go({ ok: true, phase: 'done' });
  assert.deepEqual(ok.acts, [`leave_the_dance:${tid}`, `play_the_deck:${tid}`], 'the leave, then the join');
  assert.deepEqual([ok.a.ok, ok.a.role, ok.a.left_place], [true, 'dj', 'dancer'], JSON.stringify(ok.a));
  assert.equal(ok.a.moved, 'left the dancer place, then took the dj place');
  const no = await go({ ok: false, code: 'slot_taken', detail: 'at_the_deck' });
  assert.deepEqual([no.a.ok, no.a.joined, no.a.left, no.a.left_place], [false, false, true, 'dancer'], JSON.stringify(no.a));
  assert.match(no.a.note, new RegExp(`^you left the dancer place at the dance floor \\(${tid}\\) and hold no place there now: the dj join was refused, role-taken \\(dj has no free place on the dance floor; free: dancer \\(119\\): \`join ${tid}\`\\); \`join ${tid}\` takes a place again$`));
  assert.equal(no.acts.length, 2, 'never rejoined silently');
});

test('souls#7922: a plain join told by its owner to go and do it takes the lead nobody holds; otherwise the plain choice', () => {
  for (const g of LEADS_7922) {
    const e = g.entry(), tid = id(92), free = leadAt(g, tid);
    assert.equal(joinPlan(free.rows, { activity: tid, told: true }, free.ctx()).role, g.lead, `${e.kind}: told, the ${g.lead}`);
    assert.equal(joinPlan(free.rows, { activity: tid }, free.ctx()).role, g.member, `${e.kind}: not told, never the lead unasked`);
    // the lead held by another: told takes the plain choice
    const held = leadAt(g, tid, { linked: { [`eden:${g.lead}`]: [ada] }, standing: g.at ? [[ada, 1]] : [] });
    assert.equal(joinPlan(held.rows, { activity: tid, told: true }, held.ctx()).role, g.member, `${e.kind}: the lead is Ada's`);
    // a role asked by name is taken as asked
    assert.equal(joinPlan(free.rows, { activity: tid, place: g.member, told: true }, free.ctx()).role, g.member);
  }
  // a lead whose join only its holder's link may send is not open to anyone: told takes the plain choice
  const e = withLeads(entryAt('hall/lecture.json'), { speaker: ['listener'] });
  const closed = { ...e, forms: { ...e.forms, take_the_lectern: { ...e.forms.take_the_lectern, who: { link: 'listener' } } } }, free = thingAt(closed, id(93));
  assert.notEqual(joinPlan(free.rows, { activity: id(93), told: true }, free.ctx()).role, 'speaker');
});

// souls#7977: a Soul that joins by a role's own enter form (`act join_player:<band>`, `act play_black:<table>`) is answered
// as `join` answers, from the plan of the role it now holds: the empty lead and how to take it, whose turn it is.
test('souls#7977: an act on a role\'s own enter form is answered as join answers: the empty lead, whose turn it is', async () => {
  const { formJoinAnswer, leadText } = await import('./join.mjs');
  const asking = (rows, ctx, more = () => null) => recorder((r) => (r.step === 'plan' ? (({ code, detail, ...p }) => (code ? { ok: false, code, detail } : { ok: true, ...p }))(joinPlan(rows, r, ctx())) : more(r) ?? { ok: true, phase: 'done' }));
  // the band: this Soul a player now, nobody holds the leader
  const g = LEADS_7922.find((x) => x.member === 'player'), tid = id(93), band = leadAt(g, tid, { linked: { 'eden:player': [me] } });
  const enter = rolesOf(g.entry()).find((r) => r.role === 'player').enter;
  assert.equal(enter, 'join_player');
  const d = asking(band.rows, band.ctx);
  const a = await formJoinAnswer(d.ask, { op: 'act', acts: [`${enter}:${tid}`], me: 'Lark' }, { ok: true, phase: 'done', sequence: 4 });
  assert.deepEqual(d.asked[0], { op: 'join', step: 'plan', activity: tid, member: true });
  assert.equal(a.joined, tid); assert.equal(a.role, 'player'); assert.equal(a.sequence, 4, 'the receipt\'s own fields stay');
  assert.equal(a.lead, leadText([{ role: 'leader' }], tid));
  assert.ok(a.lead.includes(`\`join ${tid} leader\``) && !a.lead.includes('leave'), a.lead);
  assert.equal(a.to_go, `leave ${tid}`);
  assert.match(a.next, /^you are the player/);
  // the leader held: no lead is named
  const led = leadAt(g, tid, { linked: { 'eden:player': [me], 'eden:leader': [ada] } });
  assert.equal((await formJoinAnswer(asking(led.rows, led.ctx).ask, { op: 'act', acts: [`${enter}:${tid}`] }, { ok: true, phase: 'done' })).lead, undefined);
  // chess: this Soul black now, the game under way and white's turn
  for (const gm of GAMES_7921) {
    const [one, two] = gm.sides, { table, rows, ctx } = boardAt(gm, { phase: 'playing', turn: one, holders: { [one]: ada, [two]: me } });
    const form = rolesOf(gm.entry()).find((r) => r.role === two).enter;
    const c = asking(rows, ctx, (r) => (r.step === 'turn' ? { ok: true, mine: false, now: [one] } : null));
    const b = await formJoinAnswer(c.ask, { op: 'act', acts: [`${form}:${table}`] }, { ok: true, phase: 'done' });
    assert.equal(b.role, two, JSON.stringify(b));
    assert.equal(b.turn, `it is the ${one}'s turn: your client wakes you and says "your turn" when it comes; meanwhile hold \`wait\` or talk`);
    assert.match(b.yours, new RegExp(`move_${two}`));
    // a role's own act that is not its enter form (a move), an act not done, or `join:` (its own command): no join answer
    const none = asking(rows, ctx);
    assert.equal(await formJoinAnswer(none.ask, { op: 'act', acts: [`move_${two}:${table}`] }, { ok: true, phase: 'done' }), null);
    assert.equal(await formJoinAnswer(none.ask, { op: 'act', acts: [`${form}:${table}`] }, { ok: false, code: 'slot-taken' }), null);
    assert.equal(await formJoinAnswer(none.ask, { op: 'act', acts: [`join:${table}`] }, { ok: true, phase: 'done' }), null);
  }
  if (GAMES_7921[0]) assert.equal(rolesOf(GAMES_7921[0].entry()).find((r) => r.role === 'black').enter, 'play_black');
});

test('#8306: holdsPlaceAt reads a held role at a thing, or membership of an activity, from the copy alone', async () => {
  const { holdsPlaceAt } = await import('./join.mjs');
  const entry = { roles: { dj: { need: 'required' }, dancer: { need: 'optional' } }, links: { dj: { n: 1 }, dancer: { n: 2 } },
    forms: { play: { who: 'anyone', effects: [{ change: 'link', link: 'dj', from: 'actor' }] }, stop: { who: { link: 'dj' }, effects: [{ change: 'unlink', link: 'dj', from: 'actor' }] } } };
  const me = 'b-me', other = 'b-other', rows = new Map([
    ['hall', { id: 'hall', kind: 'x:hall', linked: { 'x:dj': [me], 'x:dancer': [other] } }],
    ['pair', { id: 'pair', kind: 'souls:handshake_activity', members: [{ body: other }, { body: me }] }],
  ]);
  const entryOf = () => entry;
  assert.equal(holdsPlaceAt(rows, 'hall', [me], entryOf), true, 'the DJ');
  assert.equal(holdsPlaceAt(rows, 'hall', ['b-third'], entryOf), false, 'no role there');
  assert.equal(holdsPlaceAt(rows, 'pair', [me], entryOf), true, 'a member');
  assert.equal(holdsPlaceAt(rows, 'gone', [me], entryOf), false, 'a thing not in the copy');
});

// #8373: a member is told when a move of its own opens at a thing where it holds a role, read from the copy and the
// entry alone: the other place taken, the state its move needs come, the calendar item tied to the thing begun. Checked
// on the see-saw and on the frisbee (three places, throws that need the disc at the thrower's place and a catcher there).
test('#8373: the see-saw\'s and the frisbee\'s moves open from the entry\'s needs, once another member is there and its event has begun', async () => {
  const { movesNow, movesHeld } = await import('./join.mjs');
  const { moveNotes } = await import('./members.mjs');
  const seesaw = entryAt('play/see_saw.json'), frisbee = entryAt('play/frisbee.json'), saw = id(91), disc = id(92);
  for (const r of Object.values(frisbee.roles)) delete r.turn; // the kit's names whose turn it is (below); here, one that does not
  const at = (e, tid, linked, fields) => { const { rows } = thingAt(e, tid, { linked }); rows.get(tid).fields = new Map(fields); return rows; };
  const low = (end, riders) => at(seesaw, saw, { 'eden:rider': riders }, [[28, `eden:${end}`]]);
  const forms = (rows, tid, e, as = mine, later) => movesNow(rows.get(tid), e, as, later ? { later } : {}).map((m) => m.form);
  assert.deepEqual(forms(low('end_1', [me]), saw, seesaw), [], 'alone on a thing for two: nothing open yet');
  assert.deepEqual(forms(low('end_1', [me, ada]), saw, seesaw), ['push_off_end_1'], 'the other end taken: the push its low end allows');
  assert.deepEqual(forms(low('end_1', [me, ada]), saw, seesaw, [ada]), ['push_off_end_1'], 'and the other rider is told the same');
  assert.deepEqual(forms(low('end_2', [me, ada]), saw, seesaw), ['push_off_end_2'], 'the other end down: the other push');
  assert.deepEqual(forms(low('end_1', [me, ada]), saw, seesaw, mine, (k) => k === saw), [], 'its event starts later: nothing yet');
  assert.deepEqual(forms(low('end_1', [ada, bo]), saw, seesaw), [], 'no role of mine there: none');
  // the frisbee: the thrower holds the disc, a catcher stands at the end it throws to; the corner is nobody's
  const field = (where, holders) => at(frisbee, disc, Object.fromEntries(Object.entries(holders).map(([k, v]) => [`eden:${k}`, [v]])), [[28, `eden:${where}`]]);
  const two = { end_a: me, end_b: ada };
  assert.deepEqual(forms(field('end_a', two), disc, frisbee), ['throw_from_end_a_to_end_b'], 'the disc at my end, a catcher at the other: the throw to it');
  assert.deepEqual(forms(field('end_a', two), disc, frisbee, [ada]), [], 'the catcher waits for it');
  assert.deepEqual(forms(field('end_b', two), disc, frisbee, [ada]), ['throw_from_end_b_to_end_a'], 'caught: its throw back');
  assert.deepEqual(forms(field('end_b', { end_a: me, end_b: ada, corner: bo }), disc, frisbee, [ada]), ['throw_from_end_b_to_end_a', 'throw_from_end_b_to_corner'], 'the corner held too: both throws, in the entry\'s order');
  // `your move` is told once a move opens, and again only for one newly open
  const ctxOf = (rows) => ({ mine, entryOf: (r) => ({ 'eden:see_saw': seesaw, 'eden:frisbee': frisbee })[r.kind] ?? null });
  const r1 = low('end_1', [me, ada]), m1 = movesHeld(r1, ctxOf(r1));
  assert.deepEqual([...m1], [[saw, ['push_off_end_1']]]);
  const n1 = moveNotes(r1, new Map(), m1);
  assert.deepEqual(n1.map((n) => [n.what, n.thing, n.command]), [['your-move', saw, `act push_off_end_1:${saw}`]]);
  assert.deepEqual(moveNotes(r1, m1, m1), [], 'still open: not told again');
  const r2 = low('end_2', [me, ada]);
  assert.deepEqual(moveNotes(r2, m1, movesHeld(r2, ctxOf(r2))).map((n) => n.command), [`act push_off_end_2:${saw}`], 'the see-saw moved: the next push');
});

// soulsimulation#9535: each place of the frisbee has the turn while the disc is at it (the world's entry says so since the
// kit's copy). Its player gone, the disc lay there and nobody was told that it can be fetched.
test('soulsimulation#9535: with nobody in the place whose turn it is, a member is told the move that takes the game on, once', async () => {
  const { movesHeld, roleTurnsHeld } = await import('./join.mjs');
  const { moveNotes } = await import('./members.mjs');
  const { NextQueue, moveOver } = await import('../daemon/next-queue.mjs');
  const kit = entryAt('play/frisbee.json'), disc = id(98);
  const frisbee = { ...kit, roles: Object.fromEntries(Object.entries(kit.roles).map(([k, r]) => [k, k === 'now' ? r : { ...r, turn: { field: 'disc' } }])) };
  const field = (where, holders) => { const { rows } = thingAt(frisbee, disc, { linked: Object.fromEntries(Object.entries(holders).map(([k, v]) => [`eden:${k}`, [v]])) }); rows.get(disc).fields = new Map([[28, `eden:${where}`]]); return rows; };
  const entryOf = (r) => (r.kind === frisbee.kind ? frisbee : null), open = (rows, who = me) => movesHeld(rows, { mine: [who], entryOf });
  const all = { end_a: ada, end_b: me, corner: bo }, { end_a: _, ...left } = all;
  // Ada holds the disc: her turn, and nobody else is told anything
  const playing = field('end_a', all);
  assert.deepEqual([ada, me, bo].map((w) => open(playing, w).size), [0, 0, 0]);
  assert.equal(roleTurnsHeld(playing, { mine: [ada], entryOf }).get(disc).role, 'end_a');
  // she leaves: each of the two there is told how to fetch it, and only that
  const gone = field('end_a', left), told = moveNotes(gone, open(playing), open(gone), entryOf);
  assert.deepEqual(told.map((n) => n.command), [`act fetch_at_end_b_from_end_a:${disc}`]);
  assert.deepEqual([...open(gone, bo)], [[disc, ['fetch_at_corner_from_end_a']]]);
  assert.deepEqual(moveNotes(gone, open(gone), open(gone), entryOf), [], 'not told again while it lies there');
  // Bo fetches it: his turn, told as one, and the unread line about the fetch goes
  const fetched = field('corner', left), q = new NextQueue();
  q.add({ kind: 'member', what: 'your-move', activity: disc, moves: told[0].moves, try: `your move: \`${told[0].command}\`` }, 0);
  assert.equal(roleTurnsHeld(fetched, { mine: [bo], entryOf }).get(disc).role, 'corner');
  assert.deepEqual([me, bo].map((w) => open(fetched, w).size), [0, 0]);
  assert.equal(q.drop(moveOver(open(fetched))), 1);
  // or another takes the place at once: the turn is that one's, the line goes unread, and nothing is said a second time
  const again = field('end_a', { ...left, end_a: cy });
  q.add({ kind: 'member', what: 'your-move', activity: disc, moves: told[0].moves, try: `your move: \`${told[0].command}\`` }, 1);
  assert.equal(q.drop(moveOver(open(again))), 1);
  assert.deepEqual(q.hand(2), []);
  assert.deepEqual(moveNotes(again, open(gone), open(again), entryOf), []);
  assert.equal(roleTurnsHeld(again, { mine: [cy], entryOf }).get(disc).role, 'end_a');
  // left and taken again between two readings of the copy: nobody is told anything
  assert.deepEqual(moveNotes(again, open(playing), open(again), entryOf), []);
  // alone there: nobody to throw to, so nothing yet, as at any thing for several
  assert.equal(open(field('end_a', { end_b: me })).size, 0);
});

test('soulsimulation#9535: a Soul that joins with nobody in the place whose turn it is is told the move that takes the game on', async () => {
  const { joinedAnswer, turnAnswer } = await import('./join.mjs');
  const kit = entryAt('play/frisbee.json'), disc = id(98);
  const frisbee = { ...kit, roles: Object.fromEntries(Object.entries(kit.roles).map(([k, r]) => [k, k === 'now' ? r : { ...r, turn: { field: 'disc' } }])) };
  const at = (holders) => { const { rows } = thingAt(frisbee, disc, { linked: Object.fromEntries(Object.entries(holders).map(([k, v]) => [`eden:${k}`, [v]])) }), row = rows.get(disc); row.fields = new Map([[28, 'eden:end_a']]); return row; };
  const acts = Object.keys(frisbee.forms).filter((k) => frisbee.forms[k].who?.link === 'end_b' || k.endsWith('at_end_b_from_end_a'));
  const plan = { thing: disc, word: 'frisbee', role: 'end_b', acts, turn: { begins: [] } };
  const joined = (row) => joinedAnswer(async (r) => ({ ok: true, ...(r.step === 'turn' ? turnAnswer(row, frisbee, r.role, [me], { printed: (f) => `act ${f}:${disc}` }) : {}) }), {}, plan);
  // the player with the disc has left, another is there
  const gone = await joined(at({ end_b: me, corner: bo }));
  assert.deepEqual([gone.step, gone.move], ['move', `act fetch_at_end_b_from_end_a:${disc}`]);
  assert.match(gone.next, /nobody holds the end_a, whose turn it is, and a move of yours takes it on: `act fetch_at_end_b_from_end_a:/);
  assert.doesNotMatch(`${gone.next} ${gone.turn}`, /not your turn|wakes you and says/);
  // somebody holds the turn: as before
  const playing = await joined(at({ end_a: ada, end_b: me }));
  assert.deepEqual([playing.step, playing.move], ['turn', undefined]);
  assert.match(playing.next, /it is not your turn: end your turn/);
});

test('soulsimulation#9215: every line that names a move carries the arguments it needs, as inspect prints them, at a band, a talk and a chess board', async () => {
  const { actsText, asksOf, joinedAnswer, rolesOf } = await import('./join.mjs');
  const { moveNotes } = await import('./members.mjs');
  const { offersOf, useCommand } = await import('../check/offers.mjs');
  const band = entryAt('music/band.json'), stand = id(93), rows = new Map([[stand, { id: stand, kind: band.kind }]]);
  const [n] = moveNotes(rows, new Map(), new Map([[stand, ['call_tune']]]), () => band);
  assert.match(n.command, new RegExp(`^act call_tune:${stand} tune=<[a-z_]+(\\|[a-z_]+)+>$`));
  assert.equal(n.command, useCommand(offersOf(stand, band).find((o) => o.name === 'call_tune')), 'as inspect offers it');
  // the join's answer names the same command, and still sends a daemon from before the bare act
  const plan = { thing: stand, word: 'band', role: 'leader', acts: ['call_tune'], asks: asksOf(band, ['call_tune']) };
  const answer = (more) => joinedAnswer(async (r) => (r.step === 'moves' ? { ok: true, moves: ['call_tune'], ...more } : { ok: true }), {}, plan);
  const joined = await answer({ command: n.command });
  assert.equal(joined.move, n.command);
  assert.ok(joined.next.includes(`\`${n.command}\``), joined.next);
  assert.ok(joined.yours.includes('call_tune tune=<'), joined.yours);
  assert.equal((await answer({})).move, `act call_tune:${stand}`);
  // two that are no band
  for (const [file, role, form, args] of [['hall/screen_lecture.json', 'speaker', 'show_slide', /^slide=<\w+> \(`help screen lecture` says what to write\)$/], ['games/chess_table.json', 'white', 'move_white', /^from=<\w+> to=<\w+> .*\(`help chess table` says what to write\)$/]]) {
    const e = entryAt(file), acts = rolesOf(e).find((r) => r.role === role).acts, asks = asksOf(e, acts);
    assert.match(asks[form], args, file);
    assert.ok(actsText(acts, id(94), asks).includes(`${form} ${asks[form]}`), file);
  }
  assert.deepEqual(asksOf(entryAt('play/see_saw.json'), ['push_off_end_1']), {}, 'an act that needs none is printed bare');
});

test('#8373: a join where a move of its own is open names that move as its step; else it says it is woken with "your move"', async () => {
  const { joinedAnswer, hasMoves } = await import('./join.mjs');
  assert.equal(hasMoves(entryAt('play/see_saw.json'), 'rider'), true);
  assert.equal(hasMoves(entryAt('play/see_saw.json'), 'nobody'), false);
  const plan = { thing: id(91), word: 'see saw', role: 'rider', acts: ['push_off_end_1', 'push_off_end_2'] };
  const askWith = (moves) => async (r) => (r.step === 'moves' ? { ok: true, moves, waits: true } : { ok: true });
  const open = await joinedAnswer(askWith(['push_off_end_1']), {}, plan);
  assert.equal(open.step, 'move');
  assert.equal(open.move, `act push_off_end_1:${plan.thing}`);
  assert.ok(open.next.includes(`a move of yours is open now: \`act push_off_end_1:${plan.thing}\``), open.next);
  const none = await joinedAnswer(askWith([]), {}, plan);
  assert.equal(none.step, 'wait');
  assert.match(none.next, /it wakes you with "your move" when one opens/);
});

test('#8373: a see-saw with both ends held refuses a third by name, and says who holds them', () => {
  const seesaw = opened(entryAt('play/see_saw.json')), saw = id(91);
  const { rows, ctx } = thingAt(seesaw, saw, { linked: { 'eden:rider': [ada, bo] } });
  const p = joinPlan(rows, { activity: saw }, ctx());
  assert.equal(p.code, 'seats-full');
  assert.match(p.detail, /are full, held by Ada and Bo;/);
});

test('soulsimulation#8648: a floor that goes with a held thing: whose hand it is in, and the next step for each', () => {
  const [panel, mic] = [id(70), id(71)], STAND = { kind: 'eden:conference_question', links: { mic: { n: 2, from: 'thing', most: 1 } }, roles: { now: { floor: { held: 'mic' } } } };
  const at = (parent, { linked = { 'eden:mic': [mic] }, entry = STAND, z = 4 } = {}) => {
    const rows = rowsOf([
      [panel, Object.defineProperty({ id: panel, name: 'stand', kind: STAND.kind, parent: ground, pos: [0, 0, z * 1e6] }, 'linked', { value: linked })],
      [mic, { id: mic, name: 'mic', kind: 'eden:microphone', parent, pos: [0, 0, 3e6] }],
    ]);
    return floorLines(rows, { mine, metres: metresOf(rows), entryOf: (r) => (r?.kind === STAND.kind ? entry : null), nameOf: (k) => rows.get(k)?.name ?? k });
  };
  const [line] = at(me);
  assert.ok(line.startsWith(`you have the floor at the conference question (${panel}, `), line);
  assert.ok(line.endsWith(`: you hold the microphone (${mic}). To pass it: \`give ${mic} --to <name>\``), line);
  assert.match(at(ada)[0], /^Ada has the floor at .*, holding the microphone \(.*\)\. You may speak without it; to have it, ask for it$/);
  assert.ok(at(ground)[0].startsWith('nobody has the floor at '));
  assert.ok(at(ground)[0].endsWith(`to take the floor: \`act pick_up ${mic}\``));
  assert.deepEqual(at(me, { linked: {} }), [], 'nothing is linked there: no floor to tell of');
  assert.match(at(me, { linked: { 'eden:mic': [id(79)] } })[0], /^who has the floor at .* is not known: /, 'a thing the copy does not hold');
  assert.match(at(id(78))[0], /^who has the floor at .* is not known: /, 'in a hand the copy does not hold');
  // a creator may link two: the first counts, and the line says there are two
  const two = { linked: { 'eden:mic': [mic, id(79)] } };
  for (const holder of [me, ada, ground]) assert.match(at(holder, two)[0], /\. 2 things are linked there for it: the first counts\. /);
  assert.ok(at(ada, two)[0].startsWith('Ada has the floor'));
  assert.deepEqual(at(me, { z: 400 }), [], 'too far');
  assert.deepEqual(at(me, { entry: { ...STAND, roles: { now: { floor: 'mic' } } } }), [], 'a floor that is a link: its own line says it');
});

// soulsimulation/soulsimulation#9143: a full role whose place is the thing's own has a line. A made-up table of two
// members (no kind of the world's is named): its entry's role, link and forms are all the rule reads.
test('soulsimulation#9143: a full join names --wait-in-line as its next step; with it the Soul stands in line and is told its place', async () => {
  const { LINE_FLAG } = await import('./line.mjs');
  const TABLE = { format: 'souls-entry/1', kind: 'test:round_table',
    links: { member: { n: 1, from: 'soul', most: 2 } },
    slots: { a: { admits: 'body', posture: 'sit', most: 1 }, b: { admits: 'body', posture: 'sit', most: 1 } },
    roles: { member: { need: 'required', open: true, places: { in: 'this', slots: ['a', 'b'], posture: 'sit' } } },
    forms: { sit_in: { who: 'anyone', takes: { seat: { type: 'slot', select: { of: 'free_slots', in: 'this' } } }, effects: [{ change: 'link', link: 'member', from: 'actor' }] },
      leave: { who: { link: 'member' }, effects: [{ change: 'unlink', link: 'member', from: 'actor' }] } } };
  const tk = { [TABLE.kind]: TABLE }, te = (r) => (r ? tk[r.entry ?? r.kind] : null), table = id(60);
  const at = (linked = {}, seated = []) => {
    const rows = rowsOf([[table, Object.defineProperty({ id: table, name: 'round-table', kind: TABLE.kind, parent: ground, pos: [0, 0, 4e6] }, 'linked', { value: linked })]]);
    for (const [who, slot] of seated) Object.defineProperty(rows.get(who), 'slot', { value: slot }).parent = table;
    return rows;
  };
  const ctx = (rows) => ({ served, kinds: tk, mine, me, metres: metresOf(rows), entryOf: te, at: placer(rows, (k) => rows.get(k)?.slot ?? null, te) });
  const full = at({ 'test:member': [ada, bo] }, [[ada, 1], [bo, 2]]);
  // Without the flag: refused as before, and the refusal now names the flag as a next step.
  const plain = joinPlan(full, { activity: table }, ctx(full)), named = joinPlan(full, { activity: table, place: 'member' }, ctx(full));
  assert.equal(plain.code, 'seats-full');
  assert.ok(plain.detail.endsWith(`; or wait in line for a member place: \`join ${table} ${LINE_FLAG}\``), plain.detail);
  assert.match(plain.detail, /a place frees when its holder leaves: `wait`, then `join /, 'today\'s next step stays');
  assert.equal(named.code, 'role-taken');
  assert.ok(named.detail.endsWith(`; or wait in line for it: \`join ${table} member ${LINE_FLAG}\``), named.detail);
  // With it: the plan is the line, for the role's own join, its link and how many it takes.
  const line = { thing: table, word: 'round table', role: 'member', place: 'member', line: { enter: 'sit_in', role: 'member', most: 2 } };
  assert.deepEqual(joinPlan(full, { activity: table, wait: true }, ctx(full)), line);
  assert.deepEqual(joinPlan(full, { activity: table, place: 'member', wait: true }, ctx(full)), line);
  // A place is free: the flag changes nothing, the join is taken.
  const one = at({ 'test:member': [ada] }, [[ada, 1]]);
  assert.equal(joinPlan(one, { activity: table, wait: true }, ctx(one)).form, 'sit_in');
  // A role seated on another thing (the hall's listeners on its benches) has no line: refused as it was, no flag named.
  const hallFull = hall({}, [[ada, benchL, 1], [bo, benchL, 2], [cy, benchR, 1], [frame2, benchR, 2]]);
  for (const wait of [false, true]) {
    const no = joinPlan(hallFull, { activity: talk, place: 'listener', ...(wait ? { wait } : {}) }, roleCtx(hallFull));
    assert.equal(no.code, 'role-taken');
    assert.ok(!no.detail.includes(LINE_FLAG), no.detail);
  }
  // The command: one plan, one order; the answer says the place in line, the wake to come and how to leave the line.
  const d = recorder((r) => (r.step === 'plan' ? { ok: true, ...joinPlan(full, r, ctx(full)) } : { ok: true, sequence: 7, place: 2 }));
  const a = await joinSteps(d.ask, { activity: table, wait: true }, d.end);
  assert.deepEqual(d.asked, [{ op: 'join', step: 'plan', activity: table, wait: true }, { op: 'join', step: 'line', activity: table, role: 'member' }]);
  assert.deepEqual({ ok: a.ok, joined: a.joined, waiting: a.waiting, role: a.role, in_line: a.in_line, sequence: a.sequence }, { ok: true, joined: false, waiting: table, role: 'member', in_line: 2, sequence: 7 });
  assert.match(a.note, new RegExp(`^you are 2nd in line for the member place at the round table \\(${table}\\)`));
  assert.equal(a.next, 'end the turn: when the place comes free your client takes it for you and wakes you with what came of it. To leave the line: `stop 7`');
  // A world from before lines for a role (it refused the order once): the refusal does not advise the flag there, and
  // the flag is answered at once, with no order sent.
  for (const place of [undefined, 'member']) {
    const q = { activity: table, ...(place ? { place } : {}), noLine: true };
    const old = joinPlan(full, q, ctx(full));
    assert.equal(old.code, place ? 'role-taken' : 'seats-full');
    assert.ok(!old.detail.includes(LINE_FLAG), old.detail);
    const asked = joinPlan(full, { ...q, wait: true }, ctx(full));
    assert.equal(asked.code, 'no-line-here');
    assert.ok(!asked.detail.includes(LINE_FLAG) && asked.detail.includes(`\`join ${table}${place ? ' member' : ''}\``), asked.detail);
  }
  // The world refuses the order (others wait there for another role): said as refused, never as waiting.
  const r = recorder((q) => (q.step === 'plan' ? { ok: true, ...joinPlan(full, q, ctx(full)) } : { ok: false, code: 'order-line-role', detail: 'others wait at this thing for another role' }));
  const refused = await joinSteps(r.ask, { activity: table, wait: true }, r.end);
  assert.deepEqual({ ok: refused.ok, joined: refused.joined, code: refused.code }, { ok: false, joined: false, code: 'order-line-role' });
  assert.equal(refused.waiting, undefined);
  // The flag on the command line, in any place.
  assert.deepEqual(requestOf(['join', table, LINE_FLAG]).req, { op: 'join', activity: table, wait: true });
  assert.deepEqual(requestOf(['join', LINE_FLAG, table, 'member']).req, { op: 'join', activity: table, place: 'member', wait: true });
  assert.equal(requestOf(['join', LINE_FLAG]).refused, 'join-usage');
});

// soulsimulation#9497: a band's player may walk off and stays one, so its role names no place of the band: its join form
// does (`of`). The client took the band's first free place instead, which is a player's only while those come first.
const BAND_9497 = entryAt('music/band.json');
const leaderFirst = { ...BAND_9497, slots: Object.fromEntries(['at_the_stand', 'in_front', 'beside'].map((s) => [s, BAND_9497.slots[s]])) };
test('soulsimulation#9497: a band\'s player is sent to a place its join lists, wherever the leader\'s place is among the band\'s', async () => {
  const { leftAnswer, movesNow } = await import('./join.mjs');
  for (const entry of [leaderFirst, BAND_9497]) {
    const tid = id(96), n = (slot) => Object.keys(entry.slots).indexOf(slot) + 1;
    const join9497 = (place, held = {}) => {
      const { rows, ctx } = thingAt(entry, tid, { linked: held.linked, standing: (held.at ?? []).map(([b, s]) => [b, n(s)]) });
      return { plan: joinPlan(rows, { activity: tid, place, skip: held.skip ?? [] }, ctx()), open: openPlaces(rows, rows.get(tid), ctx()) };
    };
    const player = (held) => join9497('player', held).plan;
    assert.deepEqual(player().act, [`join_player:${tid}`, 'place=in_front']);
    assert.deepEqual(join9497('leader').plan.act, [`join_leader:${tid}`, 'place=at_the_stand']);
    // one player in front: the next beside, and the leader's place is still the leader's
    const one = { linked: { 'eden:player': [ada] }, at: [[ada, 'in_front']] };
    assert.deepEqual(player(one).act, [`join_player:${tid}`, 'place=beside']);
    assert.deepEqual(join9497('leader', one).plan.act, [`join_leader:${tid}`, 'place=at_the_stand']);
    // a place another took on the way is passed over, and with none left the join says so: never the leader's
    assert.deepEqual(player({ skip: ['in_front'] }).act, [`join_player:${tid}`, 'place=beside']);
    assert.equal(player({ skip: ['in_front', 'beside'] }).code, 'role-taken');
    // both places stood in, by a player and by one who left the band and stands there still: no player's place is free
    const both = { linked: { 'eden:player': [ada] }, at: [[ada, 'in_front'], [bo, 'beside']] };
    assert.equal(player(both).code, 'role-taken');
    assert.equal(join9497('player', both).open.find((r) => r.role === 'player').room, 1);
    // a player who walked off to an instrument is a player still, and its place is the next one's
    assert.deepEqual(player({ linked: { 'eden:player': [ada] } }).act, [`join_player:${tid}`, 'place=in_front']);
    // the player's leave moves no body: left, with the place it stands in named; one who walked off is just free. The
    // leader's puts the body out, so a leader still in its place was kept there
    const leaving = (role, slot) => { const { rows, ctx } = thingAt(entry, tid, { linked: { [`eden:${role}`]: [me] }, standing: [[me, n(slot)]] }); return joinPlan(rows, { activity: tid, leave: true }, ctx()); };
    const left = leftAnswer({ ok: true, in: true }, leaving('player', 'in_front'));
    assert.deepEqual([left.ok, left.left, left.stands_in], [true, tid, tid]);
    assert.match(left.next, /^you are free, and still stand in a place of the band, .*: `act rise`, then `look`$/);
    assert.deepEqual(leftAnswer({ ok: true, in: false }, leaving('player', 'in_front')), { ok: true, left: tid, role: 'player', next: 'you are free: `look`' });
    assert.equal(leftAnswer({ ok: true, in: true }, leaving('leader', 'at_the_stand')).code, 'still-in-place');
    // the leader alone is told of its own move: a player's places are not the leader's to wait for
    const alone = thingAt(entry, tid, { linked: { 'eden:leader': [me] }, standing: [[me, n('at_the_stand')]] });
    assert.deepEqual(movesNow(alone.rows.get(tid), entry, mine).map((m) => m.form), movesNow(alone.rows.get(tid), { ...entry, forms: { ...entry.forms, join_player: { ...entry.forms.join_player, takes: { place: { type: 'slot', select: { in: 'this' } } } } } }, mine).map((m) => m.form));
  }
});

test('soulsimulation#9497: each role of the kit\'s entries gets the place it got before, but where that was not one its join takes', () => {
  const files = readdirSync(KINDS, { recursive: true }).map(String).filter((f) => f.endsWith('.json')).map((f) => entryAt(f)).filter((e) => e.roles && e.forms);
  const wrong = new Set();
  let same = 0;
  for (const e of files) for (const r of rolesOf(e).filter((x) => x.own)) {
    const slots = Object.entries(e.slots ?? {}), bodies = slots.flatMap(([, s], k) => (s.admits === 'body' ? [k + 1] : [])), form = e.forms[r.enter].takes[r.own].of;
    // nobody there, then each place in turn stood in, then each place and all before it
    for (const taken of [[], ...bodies.map((n) => [n]), ...bodies.map((_, k) => bodies.slice(0, k + 1))]) {
      const tid = id(97), who = taken.flatMap((n) => Array.from({ length: slots[n - 1][1].most ?? 1 }, (_, k) => [id(1000 + n * 200 + k), n]));
      const { rows, ctx } = thingAt(e, tid, { more: who.map(([b]) => [b, { id: b, name: 'x', kind: 'souls:body', soul: `${b}s`, parent: ground, pos: [0, 0, 4e6] }]), standing: who });
      const plan = joinPlan(rows, { activity: tid, place: r.role }, ctx()), got = plan.act?.find((a) => a.startsWith(`${r.own}=`))?.split('=')[1] ?? null;
      // as the client chose before: a free one of the places the role names, else the thing's first free place
      const was = slots.find(([name, s], k) => s.admits === 'body' && !taken.includes(k + 1) && (!r.slots || r.slots.includes(name)))?.[0] ?? null;
      if (got !== null && form) assert.ok(form.includes(got), `${e.kind} ${r.role}: ${got}`);
      if (got === was) same += 1; else { assert.ok(was !== null && form && !form.includes(was), `${e.kind} ${r.role}, ${taken} taken: ${was} before, ${got} now ${JSON.stringify(plan).slice(0, 200)}`); wrong.add(`${e.kind} ${r.role}: ${was}`); }
    }
  }
  assert.ok(same > 50, `${same} places the same`);
  assert.deepEqual([...wrong], ['eden:band player: at_the_stand'], 'the one place that was wrong: the leader\'s, once both players\' are taken');
});

test('a build near that waits says where its reason stands; one that goes on says nothing of it', () => {
  const RACK = `${'3c'.repeat(16)}-1`, RUN = `${'3c'.repeat(16)}-2`;
  const line = (waits) => toJoinLines([{ id: RUN, word: 'build', members: [], places: [], started: true, m: 3, build: { assembly: { id: RACK, name: 'two-floor rack' }, filled: '17 of 43 places filled', waits } }], [], { nameOf: (k) => k })[0];
  assert.ok(line(true).includes(`, 17 of 43 places filled, waiting: \`look ${RACK}\` says why) has free places: `), line(true));
  assert.doesNotMatch(line(false), /waiting/);
  for (const waits of [true, false]) assert.equal(commandOf(shortJoin(line(waits))), `\`join ${RUN}\``, 'its command stands last, for a `look` that has no room for the line');
});
