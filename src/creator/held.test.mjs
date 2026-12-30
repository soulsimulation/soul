// soulsimulation/soulsimulation#6470: an edit that waits. The flag and the three `held` forms as the command reads them; the
// Souls in an edit's box on a copy's rows; and the held edits themselves on a made copy and clock: sent once the Soul
// in the way has moved (A1), dropped at their time with nothing sent (A2), cancelled with nothing sent (A3), held again
// on a world refusal that a Soul is in the way, and dropped by a stop, which the next status says once.

import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { boxesOf, forASoul, Held, inTheWay, isAnew, namedIn } from './held.mjs';
import { requestOf } from './souls-god.mjs';

test('--when-clear [--within m] on place, move, remove, batch and select --remove; held, held cancel <n>, held --done', () => {
  assert.deepEqual(requestOf(['place', 'eden:table', '--in', 'g-1', '--at', '5,0,5', '--when-clear']).req.whenClear, {});
  assert.deepEqual(requestOf(['remove', 'a-1', '--when-clear', '--within', '1']).req, { op: 'edit', ops: [{ op: 'remove', node: 'a-1' }], taking: { owned: false, waits: true }, whenClear: { within: 1 } });
  assert.deepEqual(requestOf(['move', 'a-1', '--at', '1,0,1', '--when-clear', '--within', '60']).req.whenClear, { within: 60 });
  assert.deepEqual(requestOf(['batch', '--when-clear', '[{"op":"remove","node":"a-1"}]']).req.whenClear, {});
  assert.equal(requestOf(['move', 'a-1', '--by', '2,0', '--when-clear']).req.world.verb, 'move');
  assert.deepEqual([requestOf(['select', '--kind', 'eden:table', '--remove', '--when-clear', '--within', '5']).req].map((r) => [r.world.verb, r.world.waits, r.whenClear]), [['select', true, { within: 5 }]]);
  // another change of a selection waits too, and says nothing of who may be in what it takes away
  for (const change of [['--by', '5,0'], ['--recolor', '#ff0000'], ['--set', 'lit=true'], ['--replace', 'eden:chair']]) assert.deepEqual([requestOf(['select', '--kind', 'eden:table', ...change, '--when-clear']).req].map((r) => [r.world.waits, r.whenClear, isAnew(r)]), [[undefined, {}, true]], change[0]);
  assert.equal(requestOf(['place', 'eden:table', '--in', 'g-1', '--at', '5,0,5']).req.whenClear, undefined);
  for (const bad of [['place', 'eden:table', '--in', 'g-1', '--when-clear', '--within', '61'], ['remove', 'a-1', '--when-clear', '--within', '0'],
    ['remove', 'a-1', '--within', '5'], ['check', 'remove', 'a-1', '--when-clear'], ['set', 'a-1', 'lit', 'true', '--when-clear'],
    ['held', 'cancel'], ['held', 'cancel', 'x'], ['held', '--all']]) {
    assert.throws(() => requestOf(bad), (e) => e.code === 'usage', bad.join(' '));
  }
  assert.deepEqual(requestOf(['held']).req, { op: 'held' });
  assert.deepEqual(requestOf(['held', 'cancel', '3']).req, { op: 'held', cancel: 3 });
  assert.deepEqual(requestOf(['held', '--done']).req, { op: 'held', done: true });
});

const M = 1_000_000; // µm in a metre
/** A copy's rows: the open ground, Ada standing at (5, 5) m, Bo sitting in a chair at (20, 20) m. */
function world() {
  return new Map([
    ['g-1', { id: 'g-1', kind: 'eden:ground', parent: null, pos: [0, 0, 0] }],
    ['b-1', { id: 'b-1', kind: 'souls:body', parent: 'g-1', soul: 's_ada', name: 'Ada', pos: [5 * M, 0, 5 * M] }],
    ['c-1', { id: 'c-1', kind: 'eden:chair', parent: 'g-1', pos: [20 * M, 0, 20 * M] }],
    ['b-2', { id: 'b-2', kind: 'souls:body', parent: 'c-1', soul: 's_bo', name: 'Bo', pos: [0, 0, 0] }],
  ]);
}
const TABLE = { 'eden:table': { geometry: { bounds_mm: [1170, 735, 770] } } };
const names = (rows, ops) => inTheWay(rows, boxesOf(rows, ops, TABLE)).map((s) => s.name);

test('the Souls in the way: standing where a thing goes or a thing moves to, or in a thing removed, moved or set', () => {
  const rows = world();
  assert.deepEqual(names(rows, [{ op: 'place', name: 1, kind: 'eden:table', in: 'g-1', at: [5600, 0, 5000] }]), ['Ada']);
  assert.deepEqual(names(rows, [{ op: 'place', name: 1, kind: 'eden:table', in: 'g-1', at: [9000, 0, 9000] }]), []);
  assert.deepEqual(inTheWay(rows, boxesOf(rows, [{ op: 'place', name: 1, kind: 'eden:table', in: 'g-1', at: [5000, 0, 5000] }], TABLE)), [{ soul: 's_ada', name: 'Ada', body: 'b-1', at: [5, 5] }]);
  assert.deepEqual(names(rows, [{ op: 'remove', node: 'c-1' }]), ['Bo']);
  assert.deepEqual(names(rows, [{ op: 'set', node: 'c-1', field: 'lit', value: true }]), ['Bo']);
  assert.deepEqual(names(rows, [{ op: 'move', node: 'c-1', at: [5000, 0, 5500] }]), ['Ada', 'Bo']);
  // a later op in the batch placed in an earlier one, by its name
  assert.deepEqual(names(rows, [{ op: 'place', name: 1, kind: 'eden:room', in: 'g-1', at: [4000, 0, 4000] }, { op: 'place', name: 2, kind: 'eden:table', in: 1, at: [1000, 0, 1000] }]), ['Ada']);
});

/** Held edits on a copy and clock of the test's own; what was sent, noted and kept. */
function made({ answers = [] } = {}) {
  const t = { rows: world(), version: 1, now: 1_000_000, sent: [], notes: [], kept: null };
  t.held = new Held({
    rows: () => t.rows, version: () => t.version, ready: () => true, entries: () => TABLE, now: () => t.now,
    check: async () => ({ ok: true }), send: async (req) => { t.sent.push(req); return answers.shift() ?? { ok: true, names: { 1: 'n-9' } }; },
    note: (e) => t.notes.push(e), keep: (k) => { t.kept = structuredClone(k); },
  });
  /** Ada walks off to (12, 5) m: a new copy. */
  t.walk = () => { t.rows = world(); t.rows.get('b-1').pos = [12 * M, 0, 5 * M]; t.version++; };
  t.hold = (within = 10) => {
    const req = { op: 'edit', ops: [{ op: 'place', name: 1, kind: 'eden:table', in: 'g-1', at: [5000, 0, 5000] }] };
    const { box, souls } = t.held.inTheWay(req.ops);
    return t.held.hold(req, box, souls, within);
  };
  return t;
}

test('A1: held while the Soul stands there; sent once it has moved, with a line for listen --follow', async () => {
  const t = made(), h = t.hold();
  assert.deepEqual(h.souls.map((s) => s.name), ['Ada']);
  assert.deepEqual(t.held.list().map((x) => [x.n, x.what, x.in_the_way[0].name, x.left_s]), [[1, 'place eden:table', 'Ada', 600]]);
  await t.held.tick();
  await t.held.tick();
  assert.equal(t.sent.length, 0, 'nothing is sent while Ada stands there');
  t.walk();
  await t.held.tick();
  assert.equal(t.sent.length, 1, 'sent once Ada has moved');
  assert.equal(t.sent[0].whenClear, undefined);
  assert.deepEqual(t.held.list(), []);
  assert.deepEqual([t.notes.length, t.notes[0].kind, t.notes[0].n, t.notes[0].outcome, t.notes[0].answer.ok], [1, 'held', 1, 'sent', true]);
  assert.match(t.notes[0].say, /was sent and done after 0 s$/);
  assert.deepEqual(t.held.done.map((d) => [d.n, d.outcome, d.sent]), [[1, 'sent', true]]);
  assert.equal(t.held.timer, null, 'nothing held, nothing looked at');
});

test('soulsimulation/soulsimulation#9928: a held edit of which the world changed something says so when it is sent', async () => {
  const t = made({ answers: [{ ok: true, names: {}, note: '99 becomes 6' }] });
  t.hold();
  t.walk();
  await t.held.tick();
  assert.match(t.notes[0].say, /was sent and done after 0 s; 99 becomes 6$/);
});

test('A2: --within 1 with the Soul never moving: dropped after a minute, nothing sent, said in held --done', async () => {
  const t = made();
  t.hold(1);
  t.now += 59_000; t.version++;
  await t.held.tick();
  assert.equal(t.held.list().length, 1);
  t.now += 1_000;
  await t.held.tick();
  assert.deepEqual([t.sent.length, t.held.list().length], [0, 0]);
  const [d] = t.held.done;
  assert.deepEqual([d.outcome, d.sent, d.in_the_way[0].name], ['dropped', false, 'Ada']);
  assert.match(d.why, /^"?Ada"? \(at 5, 5\) did not move within 1 min$/);
  assert.equal(d.waited_s, 60);
  assert.equal(t.notes[0].outcome, 'dropped');
  assert.match(t.notes[0].say, /; nothing was changed$/);
});

/** An edit worked out anew each time: `refused(soul)` is the answer that names a Soul in the way. */
const ADA = `${'0a'.repeat(16)}-7`;
const LAKE = { op: 'edit', world: { verb: 'land', land: 'lake', at: '5,5' } };
const refused = (id) => ({ ok: false, code: 'edit.terrain-under-soul', detail: `${id} stands at (5, 5) m, where the ground changes` });

test('soulsimulation/soulsimulation#11633: land, expand, furnish, select and define take --when-clear; a check and set do not', () => {
  for (const words of [['land', 'lake', '--at', '5,5'], ['expand', '200'], ['furnish', 'b-1'], ['select', '--kind', 'eden:chair', '--by', '1,0']]) {
    const { req } = requestOf([...words, '--when-clear', '--within', '5']);
    assert.deepEqual([req.whenClear, isAnew(req)], [{ within: 5 }, true], words[0]);
    assert.throws(() => requestOf(['check', ...words, '--when-clear']), { code: 'usage' }, words[0]);
  }
  assert.ok(isAnew({ ops: [{ op: 'define' }] }));
  assert.ok(!isAnew(requestOf(['select', '--kind', 'eden:chair', '--remove', '--when-clear']).req), 'what a selection takes away is what it found when it was asked');
  assert.ok(![{ ops: [] }, { ops: [{ op: 'define' }, { op: 'place' }] }, { world: { verb: 'move' } }].some(isAnew));
});

test('soulsimulation/soulsimulation#11633: a lake waits for the Soul its refusal names, whoever else walks, and is sent again as it was asked', async () => {
  const t = made({ answers: [refused(ADA), { ok: true }] });
  t.rows.set(ADA, { ...t.rows.get('b-1'), id: ADA });
  t.rows.delete('b-1');
  const souls = namedIn(t.rows, refused(ADA).detail);
  assert.deepEqual(souls.map((s) => [s.name, s.at]), [['Ada', [5, 5]]]);
  t.held.hold(LAKE, null, souls, 10, 'edit.terrain-under-soul');
  assert.deepEqual([t.held.list()[0].what, t.held.list()[0].last_refused], ['land lake', 'edit.terrain-under-soul']);
  t.now += 5_000; t.rows.get('b-2').pos = [1, 0, 1]; t.version++;
  await t.held.tick();
  assert.equal(t.sent.length, 0, 'Bo is not the one in the way');
  t.rows.get(ADA).pos = [6 * M, 0, 5 * M]; t.version++;
  await t.held.tick();
  assert.deepEqual([t.sent, t.held.list().length], [[LAKE], 1], 'still in the lake');
  t.rows.get(ADA).pos = [12 * M, 0, 5 * M]; t.version++;
  t.now += 1_000;
  await t.held.tick();
  assert.equal(t.sent.length, 1, 'not more than once in two seconds, however it walks');
  t.now += 1_000;
  await t.held.tick();
  assert.deepEqual([t.sent.length, t.held.list().length, t.held.done[0].outcome], [2, 0, 'sent']);
  assert.match(t.notes.at(-1).say, /land lake\) was sent and done after 7 s$/);
});

test('soulsimulation/soulsimulation#11633: a Soul the world still has where it stood, named as a thing to be moved with the ground, is one in the way; a chair named so is not', async () => {
  const said = (id) => ({ ok: false, code: 'edit.terrain-unsettled', detail: `Ada (${id}) rests where the ground changes; the batch must move it to y = -0.03 m` });
  const t = made({ answers: [said(ADA), { ok: true }, said('0a'.repeat(16) + '-99')] });
  t.rows.set(ADA, { ...t.rows.get('b-1'), id: ADA, pos: [20 * M, 0, 5 * M] }); t.rows.delete('b-1');
  t.held.hold(LAKE, null, namedIn(t.rows, ADA), 10, 'edit.body-stale');
  t.now += 2_000; await t.held.tick();
  assert.deepEqual([t.sent.length, t.held.list()[0]?.last_refused, t.held.list()[0]?.in_the_way.map((s) => s.name)], [1, 'edit.terrain-unsettled', ['Ada']]);
  t.now += 2_000; await t.held.tick();
  assert.deepEqual([t.sent.length, t.held.done[0].answer.ok], [2, true], 'tried again by itself');
  t.held.hold(LAKE, null, [], 10, 'edit.body-stale');
  t.now += 2_000; await t.held.tick();
  assert.deepEqual([t.held.list().length, t.held.done.at(-1).answer.code], [0, 'edit.terrain-unsettled'], 'the edit forgot a thing: said, not waited for');
});

test('soulsimulation/soulsimulation#11633: one that names nobody is tried again by itself; one refused for another reason ends, and says so', async () => {
  const t = made({ answers: [{ ok: false, code: 'edit.in-use' }, { ok: false, code: 'select.nothing' }] });
  t.held.hold({ op: 'edit', world: { verb: 'select' } }, null, [], 10, 'edit.body-stale');
  t.now += 2_000;
  await t.held.tick();
  assert.equal(t.sent.length, 1);
  t.now += 14_000;
  await t.held.tick();
  assert.equal(t.sent.length, 1);
  t.now += 1_000;
  await t.held.tick();
  assert.deepEqual([t.sent.length, t.held.list().length, t.held.done[0].answer.code], [2, 0, 'select.nothing']);
});

test('soulsimulation/soulsimulation#11610: a send that breaks off may have been done, so it is not sent again', async () => {
  const t = made();
  t.held.send = async (r) => { t.sent.push(r); throw new Error('the state file cannot be written'); };
  t.held.hold({ op: 'edit', world: { verb: 'land', land: 'raise' } }, null, [], 10, 'edit.body-stale');
  for (let k = 0; k < 100; k++) { t.now += 5_000; t.version++; await t.held.tick(); }
  assert.deepEqual([t.sent.length, t.held.list().length, t.held.done[0].answer.code], [1, 0, 'edit.unanswered']);
  assert.match(t.notes[0].say, /was sent and not answered: `undo --list` shows whether it was done$/);
});

test('soulsimulation/soulsimulation#11633: of an edit that went as several, some made and one refused for a Soul: never sent again whole, and what stands is said', async () => {
  const half = { ...refused(ADA), code: 'edit.would-bury', edits: 1, undo: 'undo --build many-1', detail: 'a Soul stands there. The first 256 of 300 operations are made, 1 edit: `undo --build many-1` takes them back' };
  const t = made({ answers: [half, { ok: true }] });
  assert.equal(forASoul(t.rows, half), false);
  assert.equal(forASoul(t.rows, { ...half, edits: undefined }), true);
  t.held.hold({ op: 'edit', world: { verb: 'select' } }, null, [], 10, 'edit.body-stale');
  t.now += 2_000; await t.held.tick();
  t.now += 60_000; await t.held.tick();
  assert.deepEqual([t.sent.length, t.held.list().length, t.held.done[0].answer.undo], [1, 0, 'undo --build many-1']);
  assert.match(t.notes.at(-1).say, /stopped half way: .*takes them back$/);
});

test('soulsimulation/soulsimulation#11633: a Soul that sleeps where the lake is to be: asked less and less often; a slow edit is not sent back to back', async () => {
  const t = made({ answers: Array.from({ length: 99 }, () => refused(ADA)) });
  t.rows.set(ADA, { ...t.rows.get('b-1'), id: ADA }); t.rows.delete('b-1');
  t.held.hold(LAKE, null, namedIn(t.rows, ADA), 10, 'edit.terrain-under-soul');
  for (let s = 0; s < 599; s++) { t.now += 1_000; await t.held.tick(); }
  assert.ok(t.sent.length >= 4 && t.sent.length <= 6, `sent ${t.sent.length} times in 10 min`);
  const slow = made({ answers: Array.from({ length: 99 }, () => refused(ADA)) }), send = slow.held.send;
  slow.rows.set(ADA, { ...slow.rows.get('b-1'), id: ADA }); slow.rows.delete('b-1');
  slow.held.send = async (r) => { slow.now += 20_000; return send(r); };
  slow.held.hold(LAKE, null, namedIn(slow.rows, ADA), 10, 'edit.terrain-under-soul');
  for (let s = 0; s < 100; s++) { slow.now += 1_000; slow.rows.get(ADA).pos = [s * M, 0, 5 * M]; slow.version++; await slow.held.tick(); }
  assert.ok(slow.sent.length <= 3, `sent ${slow.sent.length} times while it walked`);
});

test('A3: held cancel drops it: nothing is sent when the Soul moves; an unknown number is refused', async () => {
  const t = made(), h = t.hold();
  assert.deepEqual(t.held.cancel(h.n), { ok: true, cancelled: 1, sent: false });
  assert.equal(t.held.cancel(h.n).code, 'held.unknown');
  t.walk();
  await t.held.tick();
  assert.deepEqual([t.sent.length, t.held.done[0].outcome], [0, 'cancelled']);
});

test('a world refusal that a Soul is in the way keeps it held, sent again only once a Soul has moved; another refusal ends it', async () => {
  const t = made({ answers: [{ ok: false, code: 'edit.would-bury' }, { ok: false, code: 'edit.node-missing' }] });
  t.hold();
  t.walk();
  await t.held.tick();
  assert.deepEqual([t.sent.length, t.held.list()[0].last_refused], [1, 'edit.would-bury']);
  t.version++; // the copy changed, the Souls did not move
  await t.held.tick();
  assert.equal(t.sent.length, 1);
  t.rows.get('b-1').pos = [14 * M, 0, 5 * M]; t.version++;
  await t.held.tick();
  assert.equal(t.sent.length, 2);
  assert.deepEqual([t.held.list().length, t.held.done[0].outcome, t.held.done[0].answer.code], [0, 'sent', 'edit.node-missing']);
});

test('souls#6894: sent while the Soul still walks, refused edit.body-stale: still held, sent again once it has moved on', async () => {
  const t = made({ answers: [{ ok: false, code: 'edit.body-stale' }, { ok: true }] });
  t.hold();
  t.walk();
  await t.held.tick();
  assert.deepEqual([t.sent.length, t.held.list()[0].last_refused], [1, 'edit.body-stale']);
  t.rows.get('b-1').pos = [14 * M, 0, 5 * M]; t.version++;
  await t.held.tick();
  assert.deepEqual([t.sent.length, t.held.list().length, t.held.done[0].outcome, t.held.done[0].answer.ok], [2, 0, 'sent', true]);
});

test('a stop drops what is held: the next status says so once, and held --done lists it', () => {
  const t = made();
  t.hold();
  assert.deepEqual(t.held.status(), { held: 1 });
  const again = new Held({ rows: () => t.rows, version: () => 1, ready: () => true, check: async () => ({ ok: true }), send: async () => assert.fail('nothing is sent'),
    note: () => {}, keep: () => {}, kept: t.kept });
  const s = again.status();
  assert.deepEqual(s.held_dropped.edits, [{ n: 1, what: 'place eden:table' }]);
  assert.match(s.held_dropped.say, /dropped when the client stopped/);
  assert.deepEqual(again.status(), {}, 'said once');
  assert.deepEqual(again.done.map((d) => [d.n, d.outcome, d.why]), [[1, 'dropped', 'the client stopped']]);
  assert.equal(again.hold({ op: 'edit', ops: [] }, { boxes: [], touched: [], used: [] }, [], 10).n, 2, 'numbers go on from the last');
  again.stop();
});
