// soulsimulation/soulsimulation#11316: a build's question to a Soul that stands where it needs the ground, as this client
// reads it and hands it to the Soul's agent (asked-aside.mjs), with no world.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { encode } from 'cborg';
import { lineOf } from '../daemon/stream-lines.mjs';
import { NextQueue } from '../daemon/next-queue.mjs';
import { LATE_US, askOver, askedAsideKeeper, askedAsideOf, asideEndOf, metresOf } from './asked-aside.mjs';
import { makeWayOf } from './make-way.mjs';
import { togetherIntents } from './together.mjs';

const Z = 'ab'.repeat(16), ground = `${Z}-1`, deck = `${Z}-2`, ada = `${Z}-5`, bo = `${Z}-7`, build = `${Z}-90`, other = `${Z}-91`;
const hex = (s) => Buffer.from(encode(new TextEncoder().encode(s))).toString('hex');
const place = (n, at) => Buffer.from(encode(new Map([[1, [Buffer.from(Z, 'hex'), n]], [2, at]]))).toString('hex');
// The world's event as worldd writes it for a build (soulsimulation#11082, `AsksAside`), on the builder's node.
const asks = (f = {}) => ({ name: 'souls:make-way', fields: { 1: ada, 2: 'i-9', 3: bo, 5: 60_000_000, 6: place(1, [1_000_000, 0, 0]), 7: place(1, [3_500_000, 0, -1_250_000]), 8: build, ...f } });
const mine = ['s_bo', bo];
const rows = new Map([[ground, { id: ground }], [deck, { id: deck, parent: ground, pos: [10_000_000, 2_000_000, 5_000_000], rot: [Math.SQRT1_2, 0, Math.SQRT1_2, 0] }],
  [ada, { id: ada, parent: ground, name: 'Ada' }], [build, { id: build, parent: ground, name: 'bay one' }]]);
const ctx = { rows, now: 0, realMs: (us) => Date.UTC(2026, 11, 27) + us / 1000 };

test('soulsimulation#11316: only a build\'s question to this body is read; every other make-way is as before', () => {
  assert.deepEqual(askedAsideOf(asks(), mine), { build, waiter: ada, until: 60_000_000, stepTo: { on: ground, at: [3_500_000, 0, -1_250_000] } });
  assert.equal(askedAsideOf(asks(), ['s_ada', ada]), null, 'not the builder');
  const plain = asks(); delete plain.fields[8];
  assert.equal(askedAsideOf(plain, mine), null, 'no build: not a question');
  assert.equal(makeWayOf(plain, mine).waiter, ada, 'the step aside of a waiting sit is read as before');
});

test('soulsimulation#11316: the agent is handed the question as a turn, with who asks, both answers and what silence does', () => {
  const line = lineOf(askedAsideKeeper().told(askedAsideOf(asks(), mine), ctx));
  assert.equal(line.kind, 'member');
  assert.equal(line.activity, build);
  assert.match(line.note, /^Ada asks you to make room: the build "bay one" \(/);
  // The world's own work on a plan bears a name nobody gave it: the plan is what is named.
  const onPlan = new Map([...rows, [other, { id: other, parent: ground, name: 'shade' }], [build, { id: build, parent: other, kind: 'mars:carry_activity', name: 'carry_activity 0' }]]);
  assert.match(lineOf(askedAsideKeeper().told(askedAsideOf(asks(), mine), { ...ctx, rows: onPlan })).note, /: the build shade \(/);
  onPlan.set(build, { id: build, parent: ground, kind: 'mars:carry_activity', name: 'carry_activity 0' }).set(ground, { id: ground, kind: 'eden:ground', name: 'Eden' });
  assert.match(lineOf(askedAsideKeeper().told(askedAsideOf(asks(), mine), { ...ctx, rows: onPlan })).note, new RegExp(`: the build \\(${build}\\) needs`), 'offered work lies on the ground, which is not what is built');
  assert.equal(line.until, '2026-12-27T00:01:00Z');
  assert.ok(line.try.includes(`\`together decline ${build}\``), 'stay, whole');
  assert.ok(line.try.includes('`act walk:3.5,-1.25 --wait`'), 'go, whole');
  assert.match(line.try, /If you answer neither, you are led aside from 2026-12-27T00:01:00Z on; anything else you do puts that off once$/);
  assert.equal(new NextQueue().add(line), true, 'it is queued for `next`, so it wakes the agent');
  assert.deepEqual(togetherIntents({ do: 'decline', offer: build }, {}), [{ verb: 'activity:decline', target: build }], 'and its command is the world\'s "I stay"');
});

test('soulsimulation#11316: with no place to step to, or one this copy lacks, no place is made up', () => {
  for (const f of [{ 7: undefined }, { 7: place(44, [0, 0, 0]) }]) {
    const n = askedAsideKeeper().told(askedAsideOf(asks(f), mine), ctx);
    assert.equal(n.go, undefined);
    assert.match(n.next, /To go: walk a few steps off\./);
  }
  // a place on a floor that is turned a quarter is said where it is on the map
  assert.deepEqual(metresOf(rows, { on: deck, at: [1_000_000, 0, 0] }), [10, 4]);
});

test('soulsimulation#11316: one question is told once, whoever of the builders waits; a new one again; one long over never', () => {
  const k = askedAsideKeeper();
  assert.ok(k.told(askedAsideOf(asks(), mine), ctx));
  assert.equal(k.told(askedAsideOf(asks({ 1: `${Z}-6`, 2: 'i-10' }), mine), ctx), null, 'the same question from another builder');
  assert.ok(k.told(askedAsideOf(asks({ 5: 120_000_000 }), mine), ctx), 'asked anew');
  assert.ok(k.told(askedAsideOf(asks({ 8: other }), mine), ctx), 'another build');
  assert.equal(askedAsideKeeper().told(askedAsideOf(asks(), mine), { ...ctx, now: 60_000_000 + LATE_US + 1 }), null);
});

test('soulsimulation#11316: what came of it is news, and the question that waited goes', () => {
  const k = askedAsideKeeper(), stays = asideEndOf({ name: 'souls:stays', fields: { 1: bo, 2: build } }, mine);
  assert.deepEqual(stays, { stays: build });
  const news = lineOf(k.over(stays));
  assert.equal(news.what, 'you-stay');
  assert.equal(news.try, undefined, 'no turn for it');
  const led = asideEndOf({ name: 'souls:step-aside', fields: { 1: ada, 2: 'i-9', 3: bo, 6: hex('a floor goes in where you stand') } }, mine);
  assert.match(k.over(led).say, /a floor goes in where you stand$/);
  assert.equal(asideEndOf({ name: 'souls:step-aside', fields: { 1: ada, 2: 'i-9', 3: bo } }, mine), null, 'a walk\'s own step aside is none of a build\'s');
  assert.equal(asideEndOf({ name: 'souls:stays', fields: { 1: ada, 2: build } }, mine), null, 'another\'s');
  const point = (at) => Buffer.from(encode(at)).toString('hex'), step = (from, to) => asideEndOf({ name: 'souls:step-aside', fields: { 1: ada, 2: 'i-9', 3: bo, 4: point(from), 5: point(to), 6: hex('a post goes in where you stand') } }, mine);
  assert.deepEqual(step([0, 100_000, 0], [600_000, 0, 0]), { led: 'a post goes in where you stand' }, 'a step on the ground: over');
  // up on a floor: the walk down begins, and "I stay" still counts; the build is the one that asked last
  const down = step([0, 3_000_000, 0], [4_000_000, 0, 0]), up = askedAsideKeeper();
  assert.equal(lineOf(up.over(down)).try, undefined, 'no build known: no command made up');
  up.told(askedAsideOf(asks(), mine), ctx);
  const line = lineOf(up.over(down));
  assert.deepEqual([line.what, line.activity], ['led-down', build]);
  assert.match(line.note, /walked down, out of a build's way: a post goes in where you stand$/);
  assert.equal(line.try, `you can still stay up here: \`together decline ${build}\`. Without that answer another act only interrupts the walk down`);
  assert.equal(new NextQueue().add(line), true, 'it wakes the agent');
  assert.equal(askOver(build)(line), true, 'and goes once the build knows that it stays');
  const q = new NextQueue();
  q.add(lineOf(k.told(askedAsideOf(asks(), mine), ctx)));
  q.add(lineOf(k.told(askedAsideOf(asks({ 8: other }), mine), ctx)));
  assert.equal(q.drop(askOver(build)), 1, 'only that build\'s');
  assert.equal(q.drop(askOver()), 1);
});
