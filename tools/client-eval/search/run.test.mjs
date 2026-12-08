// The search runner's scoring (K06, #6056), as the README here defines it. The runner itself needs a built engine
// and a served world; this checks only what it counts.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { creatorBatches, creatorPass, creatorScript, failure, judge, measures, mismatched, pathFound, pathSample, passTitles, report, resolved, scaleOf, SET, unseen, waits } from './run.mjs';

const world = { regions: ['w-9'] };
const one = { id: 'x1', world: 'eden', q: 'the bench', class: 'exact', scale: 'thing', expect: 'one', accept: [{ id: 'w-1', name: 'bench' }, { id: 'w-2', name: 'bench 2' }], set: 'tune' };
const several = { ...one, id: 'x2', expect: 'several', want: 2 };
const none = { ...one, id: 'x3', expect: 'none', accept: [] };
const rows = new Map([['w-3', { id: 'w-3', kind: 'eden:hall' }], ['w-4', { id: 'w-4', kind: 'eden:bench' }], ['w-9', { id: 'w-9', kind: 'eden:zone' }], ['w-0', { id: 'w-0', kind: 'souls:world', root: true }]]);
const rowOf = (id) => rows.get(id);

test('a row\'s scale: its own field, then region (listed or root), then its kind without the namespace, then thing', () => {
  assert.equal(scaleOf({ id: 'w-3', kind: 'eden:hall', scale: 'place' }, world), 'place');
  assert.equal(scaleOf(rows.get('w-9'), world), 'region');
  assert.equal(scaleOf(rows.get('w-0'), world), 'region');
  assert.equal(scaleOf(rows.get('w-3'), world), 'building');
  assert.equal(scaleOf({ id: 'w-5', kind: 'eden:door@2' }, world), 'part');
  assert.equal(scaleOf(rows.get('w-4'), world), 'thing');
});

test('one: right at 1, in 3, a wrong scale only when the first answer is wrong and of another scale, false none', () => {
  assert.deepEqual(judge(one, ['w-1', 'w-3'], world, rowOf), { top1: true, top3: true, wrongScale: false, falseNone: false });
  assert.deepEqual(judge(one, ['w-3', 'w-4', 'w-2'], world, rowOf), { top1: false, top3: true, wrongScale: true, falseNone: false });
  assert.deepEqual(judge(one, ['w-4', 'w-3', 'w-0', 'w-1'], world, rowOf), { top1: false, top3: false, wrongScale: false, falseNone: false });
  assert.deepEqual(judge(one, [], world, rowOf), { top1: false, top3: false, wrongScale: false, falseNone: true });
});

test('several: the first answer accepted at 1; `want` different accepted answers in the first three', () => {
  assert.equal(judge(several, ['w-1', 'w-3', 'w-1'], world, rowOf).top3, false);
  assert.deepEqual(judge(several, ['w-3', 'w-1', 'w-2'], world, rowOf), { top1: false, top3: true, wrongScale: true, falseNone: false });
});

test('none: right when nothing comes back, a false hit otherwise; labels that do not exist yet match nothing', () => {
  assert.deepEqual(judge(none, [], world, rowOf), { top1: true, top3: true, falseHit: false });
  assert.deepEqual(judge(none, ['w-4'], world, rowOf), { top1: false, top3: false, falseHit: true });
  assert.equal(judge({ ...one, accept: [{ label: { type: 'place', name: 'cinema' } }] }, ['w-1'], world, rowOf).top1, false);
});

test('measures: shares over their own denominators, with counts; times by median and 95th percentile', () => {
  const r = (q, outcome, ms) => ({ q, outcome, ms });
  const m = measures([
    r(one, judge(one, ['w-1'], world, rowOf), 1), r(one, judge(one, ['w-3'], world, rowOf), 2),
    r(one, judge(one, [], world, rowOf), 3), r(none, judge(none, ['w-4'], world, rowOf), 10),
  ]);
  assert.deepEqual([m.top1, m.top3, m.wrongScale, m.falseNone, m.falseHit], [
    { n: 1, of: 4, share: 25 }, { n: 1, of: 4, share: 25 }, { n: 1, of: 3, share: 33.3 }, { n: 1, of: 3, share: 33.3 }, { n: 1, of: 1, share: 100 }]);
  assert.deepEqual(m.ms, { median: 2.5, p95: 10 });
});

test('report: sets apart, waiting queries out of the measures and counted beside them', () => {
  const waiting = { ...one, id: 'x4', set: 'held', needs: { tasks: ['K19'], labels: [] } };
  const rep = report([{ q: one, outcome: { top1: true, top3: true }, ms: 1 }, { q: { ...one, set: 'held' }, outcome: { top1: false, top3: false }, ms: 1 }, { q: waiting, outcome: { top1: true }, ms: 1 }]);
  assert.equal(rep.tune.queries, 1); assert.equal(rep.held.queries, 1);
  assert.deepEqual(rep.held.waiting, { queries: 1, passing: 1 });
  assert.deepEqual(rep.tune.world.eden.top1, { n: 1, of: 1, share: 100 });
  // A query waits only for tasks its world's labels script does not give (K19): the Mars labels give K14 to K19 but K17.
  const mars = SET.worlds.mars;
  assert.equal(waits({ needs: { tasks: ['K14', 'K19'] } }, mars), false);
  assert.equal(waits({ needs: { tasks: ['K14', 'K17', 'K19'] } }, mars), true);
  assert.equal(waits({ needs: { tasks: ['K19'] } }, SET.worlds.eden), true);
  assert.equal(waits(one, mars), false);
  const counted = report([{ q: waiting, waiting: false, outcome: { top1: true, top3: true }, ms: 1 }]);
  assert.equal(counted.held.queries, 1); assert.equal(counted.held.waiting.queries, 0);
  // As committed: of Mars's 21 waiting queries, only the 8 that need K17 still wait.
  const still = SET.queries.filter((q) => waits(q, SET.worlds[q.world]));
  assert.equal(still.length, 8);
  assert.ok(still.every((q) => q.needs.tasks.includes('K17')));
});

test('a creator\'s script: the world\'s labels script, or the one given, from the souls checkout with this tree\'s souls-god', () => {
  const at = { home: '/h/.souls', pkg: '/p', checkout: '/souls' };
  assert.equal(creatorScript(SET.worlds.eden, {}, at), null);
  const mars = creatorScript(SET.worlds.mars, {}, at);
  assert.equal(mars.args[0], join('/souls', 'worlds/patches/mars-labels-20261205/labels.mjs'));
  assert.equal(mars.args[1], '--god'); assert.match(mars.args[2], /src[\\/]creator[\\/]souls-god\.mjs$/);
  assert.deepEqual(mars.opts, { cwd: '/souls', env: { SOULS_HOME: '/h/.souls', SOULS_REPLICA_PKG: '/p' } });
  assert.equal(creatorScript(SET.worlds.hamlet, { script: 'tools/x.mjs' }, at).args[0], join('/souls', 'tools/x.mjs'));
});

test('#6448: a world\'s batches, applied by its creator with this tree\'s souls-god apply-batch, each a committed file', () => {
  const at = { home: '/h/.souls', pkg: '/p' };
  for (const [name, world] of Object.entries(SET.worlds)) {
    const [b, ...more] = creatorBatches(world, {}, at);
    assert.equal(more.length, 0, name);
    assert.match(b.args[0], /src[\\/]creator[\\/]souls-god\.mjs$/); assert.equal(b.args[1], 'apply-batch');
    const file = JSON.parse(readFileSync(b.args[2], 'utf8'));
    assert.equal(file.schema, 'souls-named-batch/1', name);
    // what a thing is used for (#6447's convention): verb first, 1 to 4 words, and nothing but uses
    for (const op of file.ops) {
      assert.deepEqual(Object.keys(op).sort(), ['node', 'op', 'uses'], JSON.stringify(op));
      for (const u of op.uses) assert.ok(u.split(' ').length <= 4, u);
    }
    assert.deepEqual(b.opts.env, { SOULS_HOME: '/h/.souls', SOULS_REPLICA_PKG: '/p' });
  }
  assert.deepEqual(creatorBatches(SET.worlds.eden, { batches: [] }, at), []);
});

test('a failure says what was asked, what came back and what was expected', () => {
  const text = failure({ q: one, found: [{ name: 'great hall', kind: 'eden:hall', scale: 'building' }] });
  assert.match(text, /asked "the bench"/); assert.match(text, /got +great hall \[eden:hall, building\]/); assert.match(text, /expected bench \| bench 2/);
  assert.match(failure({ q: none, found: [] }), /expected nothing/);
});

test('the set as committed: every query scorable, and a renamed row refuses the world', () => {
  for (const q of SET.queries) {
    assert.ok(SET.worlds[q.world] && ['tune', 'held'].includes(q.set) && ['one', 'several', 'none'].includes(q.expect), q.id);
    assert.ok(q.expect === 'none' ? q.accept.length === 0 : q.accept.length > 0, q.id);
  }
  assert.deepEqual(mismatched([one], new Map([['w-1', { name: 'bench' }], ['w-2', { name: 'sofa' }]])), ['x1: w-2 is sofa, the set says bench 2']);
});

test('souls#6451: a kind\'s own part is accepted by its thing\'s id and name with the slot or point; the part class holds 30 or more', () => {
  const seat = { id: 'x2', accept: [{ id: 'w-1/left', name: 'bench/left' }] };
  assert.deepEqual(mismatched([seat], new Map([['w-1', { name: 'bench' }]])), []);
  assert.deepEqual(mismatched([seat], new Map([['w-1', { name: 'sofa' }]])), ['x2: w-1/left is sofa/left, the set says bench/left']);
  assert.deepEqual(mismatched([seat], new Map()), ['x2: w-1/left is not in the copy, the set says bench/left']);
  const parts = SET.queries.filter((q) => q.class === 'part');
  assert.ok(parts.length >= 30 && parts.every((q) => q.scale === 'part'), `${parts.length} part queries`);
  for (const w of ['eden', 'mars', 'hamlet']) {
    const mine = parts.filter((q) => q.world === w);
    assert.equal(mine.filter((q) => q.set === 'held').length, Math.round(mine.length / 3), `${w}: a third held`);
  }
});

test('#6452 A3: the sample is named rows only, the same each run; a path given back is right first or tied with its twin', () => {
  const many = new Map([...Array.from({ length: 300 }, (_, i) => [`r${i}`, { id: `r${i}`, name: `bench ${i}b`, kind: 'eden:bench' }]),
    ['f', { id: 'f', name: 'floor 844', kind: 'eden:floor' }], ['k', { id: 'k', name: 'oven', kind: 'souls:kind' }]]);
  const s = pathSample('eden', many);
  assert.equal(s.length, 200);
  assert.ok(!s.some((r) => r.id === 'f' || r.id === 'k'));
  assert.deepEqual(pathSample('eden', many).map((r) => r.id), s.map((r) => r.id));
  assert.notDeepEqual(pathSample('mars', many).map((r) => r.id), s.map((r) => r.id), 'each world its own draw');
  const p = 'Eden / Cafe / counter';
  assert.equal(pathFound('a', p, { found: [{ id: 'a', path: p }] }), true);
  assert.equal(pathFound('b', p, { found: [{ id: 'a', path: p }, { id: 'b', path: p }], tied: 2 }), true, 'a twin: same name, same chain');
  assert.equal(pathFound('b', p, { found: [{ id: 'a', path: p }, { id: 'b', path: p }] }), false, 'second, not tied');
  assert.equal(pathFound('b', p, { found: [{ id: 'a', path: 'Eden / counter' }, { id: 'b', path: p }], tied: 2 }), false);
});

// #6574: the cast. What the test Soul's copy shows of it, as `find` gives it: each body by name, and `what is on`.
const castOf = [
  { name: 'Ada', act: 'sit', on: { id: 'w-12', name: 'bench' } },
  { name: 'Gus', act: 'stand', at: { id: 'w-54', name: 'lab-reading-room' } },
  { name: 'Ivy', act: 'hold', thing: { id: 'w-20', name: 'ceramic-mug' } },
  { name: 'Dee', act: 'offer', activity: 'dance-together', with: ['Eli'] },
  { name: 'Eli', act: 'accept', from: 'Dee' },
  { name: 'Lu', act: 'offer', activity: 'hold-hands', with: ['Mo'], full: true },
  { name: 'Mo', act: 'accept', from: 'Lu' },
  { name: 'Hal', act: 'join' },
];
const body = (name, id, more = {}) => [name, { id, name, kind: 'souls:body', in: 'ground 1', ...more }];
const staged = () => ({
  bodies: new Map([
    body('Ada', 'b-1', { doing: 'sitting on bench', in: 'cottage, knoll' }), body('Gus', 'b-2', { in: 'Hall, lab-reading-room' }),
    body('Ivy', 'b-3', { doing: 'holding ceramic-mug, table-cup' }), body('Dee', 'b-4', { doing: 'in a dance-together with Eli' }),
    body('Eli', 'b-5', { doing: 'in a dance-together with Dee' }), body('Lu', 'b-6'), body('Mo', 'b-7'), body('Hal', 'b-8'),
  ]),
  activities: [
    { id: 'a-1', kind: 'eden:dance_together_activity', activity: 'dance-together', members: ['Dee', 'Eli'], free: 'other (6)' },
    { id: 'a-2', kind: 'eden:hold_hands_activity@2', activity: 'hold-hands', members: ['Lu', 'Mo'] },
  ],
});

test('#6574 A1: a staged world is every act seen; a member that never sat (or left, or is not there) is named', () => {
  assert.deepEqual(unseen(castOf, staged()), []);
  const v = staged();
  v.bodies.get('Ada').doing = undefined;
  v.bodies.delete('Ivy');
  v.bodies.get('Gus').in = 'ground 1, place 0';
  assert.deepEqual(unseen(castOf, v), ['Ada (sit on bench): in cottage, knoll, doing nothing', 'Gus (stand alone at lab-reading-room): in ground 1, place 0, doing nothing', 'Ivy (hold ceramic-mug): no body']);
  // an activity is seen with exactly its members; one that should be full is not while it has a free place
  const w = staged();
  w.activities[0].members = ['Dee'];
  w.activities[1].free = 'b';
  assert.deepEqual(unseen(castOf, w).map((l) => l.split(':')[0]), ['Dee (dance-together with Eli)', 'Eli (accept Dee\'s offer)', 'Lu (hold-hands with Mo, full)', 'Mo (accept Lu\'s offer)']);
  // standing alone is doing nothing there
  const x = staged();
  x.bodies.get('Gus').doing = 'in a conversation with Bo';
  assert.equal(unseen(castOf, x).length, 1);
});

test('#6574: an answer naming a Soul or an activity is resolved on the copy by name, kind and members; one missing keeps no id', () => {
  const v = staged();
  assert.deepEqual(resolved([{ soul: 'Ada' }, { id: 'w-12', name: 'bench' }], v), [{ soul: 'Ada', id: 'b-1', name: 'Ada' }, { id: 'w-12', name: 'bench' }]);
  assert.deepEqual(resolved([{ activity: 'eden:hold_hands_activity', with: ['Mo', 'Lu'] }], v).map((a) => [a.id, a.name]), [['a-2', 'hold_hands_activity with Mo, Lu']]);
  assert.equal(resolved([{ activity: 'eden:dance_together_activity', with: ['Dee'] }], v)[0].id, null, 'the members must be exactly these');
  assert.equal(resolved([{ activity: 'souls:conversation', with: ['Dee', 'Eli'] }], v)[0].id, null, 'the kind must be this one');
  assert.equal(resolved([{ soul: 'Zed' }], v)[0].id, null);
});

test('#6574: the casts as committed are staged with what the director kit\'s home does, and the classes hold 30 queries each', () => {
  for (const name of ['hamlet', 'mars']) {
    const cast = SET.worlds[name].cast, names = new Set(cast.map((c) => c.name));
    assert.equal(names.size, cast.length, `${name}: one line a Soul`);
    for (const c of cast) {
      assert.ok(['sit', 'hold', 'stand', 'offer', 'accept', 'join'].includes(c.act), `${name}: ${c.name}`);
      if (c.act === 'offer') for (const n of c.with) assert.equal(cast.find((x) => x.name === n)?.from, c.name, `${name}: ${n} accepts ${c.name}'s offer`);
    }
    // the things the cast takes are no other query's answer (the trap: "somewhere to sit" must not become a cast seat)
    const taken = cast.flatMap((c) => [c.thing?.id].filter(Boolean));
    assert.ok(!SET.queries.some((q) => q.world === name && q.accept.some((a) => taken.includes(a.id))), `${name}: a held thing is another query's answer`);
  }
  for (const cls of ['soul', 'activity']) {
    const qs = SET.queries.filter((q) => q.class === cls);
    assert.ok(qs.length >= 30, cls);
    for (const q of qs) for (const a of q.accept) assert.ok(a.soul ? SET.worlds[q.world].cast.some((c) => c.name === a.soul) : a.activity && a.with.length, q.id);
  }
});

test('souls#6459: a world\'s pass is applied by its creator with apply-batch; its titles are what the copy must show', () => {
  const p = creatorPass('tools/client-eval/search/passes/hamlet.json', { home: '/h', pkg: '/p' });
  assert.equal(p.args[1], 'apply-batch');
  assert.match(p.args[0], /src[\\/]creator[\\/]souls-god\.mjs$/);
  assert.deepEqual(p.opts.env, { SOULS_HOME: '/h', SOULS_REPLICA_PKG: '/p' });
  assert.deepEqual(passTitles({ ops: [{ op: 'about', id: 'a', title: ' Pond Hall ' }, { op: 'about', id: 'b', aliases: ['x'] }, { op: 'place', name: 'Patio' }, { op: 'about', id: 'c', title: 'Pond Hall' }, { op: 'remove', node: 'd' }] }), ['Pond Hall', 'Patio']);
  for (const w of ['mars', 'hamlet']) {
    const file = SET.worlds[w].pass, batch = JSON.parse(readFileSync(join(import.meta.dirname, '../../..', file), 'utf8'));
    assert.equal(batch.schema, 'souls-named-batch/1', file);
    assert.ok(batch.ops.every((o) => o.op === 'about' && o.id), `${file}: about operations by id`);
  }
  assert.equal(SET.worlds.eden.pass, undefined, 'Eden has no pass: its measure is the yardstick');
});
