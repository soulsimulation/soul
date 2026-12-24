// K51 (#6203): `cast` over a home made here. Running clients are stand-ins that answer `status`; no world.
import { strict as assert } from 'node:assert';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { ANSWER_MOST, LINE_MOST, castCommand, castLines, castView } from './cast.mjs';
import { runtimeOf } from './home.mjs';
import { readSchedule } from '../schedule/schedule.mjs';
import { planFile, writePlan } from '../schedule/plan.mjs';
import { recordTurn, setAutomation, writeWishes } from '../wake/turns.mjs';

const NOW = Date.UTC(2026, 11, 5, 12), MIN = 60_000;
const at = (ms) => new Date(ms).toISOString();

function home(souls) {
  const h = mkdtempSync(join(tmpdir(), 'k51-cast-'));
  for (const s of souls) mkdirSync(join(h, 'souls', s, 'memory'), { recursive: true });
  return h;
}
const status = (soul, cast, listener = { streams: 0 }) => ({ ok: true, soul, world: 'local', listener, cast });
const asks = [];
const answering = (by) => async (soul, req) => {
  asks.push({ soul, req });
  if (!by[soul]) throw Object.assign(new Error('no socket'), { code: 'ENOENT' });
  return by[soul];
};

test('a running Soul: its place, doing, plan, next wake, waiting, last turn and turns in 24 h, and the copy age; one peek each', async () => {
  const h = home(['s_ada']), rows = [{ id: 's_ada', name: 'Ada', world: 'local' }];
  writeFileSync(join(h, 'souls', 's_ada', 'memory', 'schedule.md'), `- s1 · ${at(NOW + 30 * MIN)} · wake meet Bo at the cafe\n`);
  writeFileSync(runtimeOf(h, 's_ada').state, JSON.stringify({ wake: { queue: [{ id: 'w1' }, { id: 'w2' }] } }));
  writePlan(planFile(h, 's_ada'), { v: 1, id: 'p1', setAt: NOW - MIN, endsAt: NOW + 20 * MIN, status: 'running', step: 1, steps: [{ text: 'a' }, { text: 'b' }, { text: 'c' }], current: null, done: [], paused: null });
  recordTurn(h, { at: NOW - 5 * MIN, cause: 'x', souls: ['s_ada'] });
  recordTurn(h, { at: NOW - 3 * 86_400_000, cause: 'old', souls: ['s_ada'] });
  asks.length = 0;
  const v = await castView({ home: h, souls: rows, askSoul: answering({ s_ada: status('s_ada', { place: 'the square', doing: 'standing', ageMs: 400 }) }), now: NOW });
  assert.deepEqual(asks, [{ soul: 's_ada', req: { op: 'status', peek: true, cast: true } }]);
  const s = v.souls[0];
  assert.deepEqual([s.client, s.place, s.doing, s.plan.step, s.plan.of, s.waiting, s.missed, s.turns24h, s.nextWake], ['running', 'the square', 'standing', 2, 3, { items: 0, wakes: 2 }, 0, 1, at(NOW + 30 * MIN)]);
  const line = castLines(v, NOW).souls[0];
  assert.equal(line, 'Ada s_ada local: the square; standing | plan step 2 of 3, ends in 20m | wake in 30m | 2 waiting | last turn 5m ago, 1 in 24h, 1 charged of its share 24 | listener: never | copy 0s');
  assert.deepEqual(JSON.parse(readFileSync(join(runtimeOf(h, 's_ada').dir, 'cast.json'), 'utf8')), { place: 'the square', doing: 'standing', at: NOW });
});

test('a down Soul shows DOWN with its last known line, is not started, and counts what it missed', async () => {
  const h = home(['s_bo']), rows = [{ id: 's_bo', name: 'Bo', world: 'local' }];
  const file = join(h, 'souls', 's_bo', 'memory', 'schedule.md');
  writeFileSync(file, `- s1 · ${at(NOW - 90 * MIN)} · wake early\n- s2 · ${at(NOW - 10 * MIN)} · wake later\n- s3 · ${at(NOW + 60 * MIN)} · wake next\n`);
  const [m1] = readSchedule(file).entries;
  writeFileSync(runtimeOf(h, 's_bo').state, JSON.stringify({ schedule: { marks: { [m1.key]: { missed: true, at: NOW - 80 * MIN } } } }));
  writeFileSync(join(runtimeOf(h, 's_bo').dir, 'cast.json'), JSON.stringify({ place: 'the cafe', doing: 'sitting', at: NOW - 2 * 3_600_000 }));
  const v = await castView({ home: h, souls: rows, askSoul: answering({}), now: NOW });
  const s = v.souls[0];
  assert.deepEqual([s.client, s.place, s.missed, s.nextWake, s.copyAgeMs], ['down', 'the cafe', 2, at(NOW + 60 * MIN), null]);
  assert.equal(castLines(v, NOW).souls[0], 'Bo s_bo local: DOWN, last known 2h ago: the cafe; sitting | no plan | wake in 1h | 0 waiting | 2 missed | last turn never, 0 in 24h, 0 charged of its share 24');
  assert.equal(existsSync(runtimeOf(h, 's_bo').lock), false, 'no client was started');
});

test('soulsimulation#8629: no answer in time from a live lock is `not answering`; an ended lock or none is `down`', async () => {
  const ids = ['s_slow', 's_gone', 's_none', 's_up'], h = home(ids), rows = ids.map((id) => ({ id, name: id.slice(2), world: 'local' }));
  const ended = spawnSync(process.execPath, ['-e', '']).pid;
  assert.ok(Number.isSafeInteger(ended) && ended > 1, 'a process that has ended');
  for (const id of ids) {
    mkdirSync(runtimeOf(h, id).dir, { recursive: true });
    writeFileSync(join(h, 'souls', id, 'memory', 'schedule.md'), `- s1 · ${at(NOW - 10 * MIN)} · wake due\n`);
    writeFileSync(join(runtimeOf(h, id).dir, 'cast.json'), JSON.stringify({ place: 'the cafe', doing: 'sitting', at: NOW - 2 * MIN }));
  }
  writeFileSync(runtimeOf(h, 's_slow').lock, JSON.stringify({ pid: process.pid, soul: 's_slow' }) + '\n');
  writeFileSync(runtimeOf(h, 's_gone').lock, JSON.stringify({ pid: ended, soul: 's_gone' }) + '\n');
  writeFileSync(runtimeOf(h, 's_up').lock, JSON.stringify({ pid: process.pid, soul: 's_up' }) + '\n');
  // The slow client's ask fails as a timed-out ask does; the ended one's and the lockless one's as a missing socket.
  const timedOut = async (soul) => { if (soul === 's_up') return status('s_up', { place: 'the square', doing: 'standing', ageMs: 0 }); throw Object.assign(new Error('timed out'), { code: soul === 's_slow' ? 'ETIMEDOUT' : 'ENOENT' }); };
  const v = await castView({ home: h, souls: rows, askSoul: timedOut, now: NOW });
  const by = Object.fromEntries(v.souls.map((s) => [s.id, s]));
  assert.deepEqual(ids.map((id) => by[id].client), ['not answering', 'down', 'down', 'running']);
  assert.deepEqual([by.s_slow.place, by.s_slow.lastKnownAt, by.s_slow.missed, by.s_gone.missed], ['the cafe', at(NOW - 2 * MIN), 0, 1], 'a client still running may yet send its due wake');
  const lines = castLines(v, NOW).souls;
  assert.match(lines[0], /^slow s_slow local: NOT ANSWERING, last known 2m ago: the cafe; sitting \| /);
  assert.match(lines[1], /^gone s_gone local: DOWN, last known 2m ago: the cafe; sitting \| .*\| 1 missed \|/);
  assert.match(lines[2], /^none s_none local: DOWN, /);
  assert.match(lines[3], /^up s_up local: the square; standing \| /);
});

test('the home once: the budget left this hour and day, whether a listener is attached, and whether automation is paused', async () => {
  const h = home(['s_ada', 's_bo']), rows = [{ id: 's_ada', name: 'Ada', world: 'local' }, { id: 's_bo', name: 'Bo', world: 'local' }];
  setAutomation(h, { hour: 4, day: 20 });
  setAutomation(h, { paused: true });
  recordTurn(h, { at: NOW - 5 * MIN, cause: 'x', souls: ['s_ada'] });
  const by = { s_ada: status('s_ada', { place: 'p', doing: 'd', ageMs: 0 }, { streams: 1 }) };
  const out = castLines(await castView({ home: h, souls: rows, askSoul: answering(by), now: NOW }), NOW);
  assert.equal(out.home, '2 Souls | budget 3 of 4 left this hour, 19 of 20 today | listener attached (1) | automation paused | memory 0 MB in 0 processes');
  // K59: each Soul's charged turns today against its share: 20 a day split over two, then the owner's 15 for Ada.
  assert.match(out.souls[0], /, 1 in 24h, 1 charged of its share 10 \|/);
  assert.match(out.souls[1], /, 0 in 24h, 0 charged of its share 10$/);
  setAutomation(h, { share: { soul: 's_ada', n: 15 } });
  const set = await castView({ home: h, souls: rows, askSoul: answering(by), now: NOW });
  assert.deepEqual(set.souls.map((s) => s.share), [{ charged: 1, n: 15, set: true }, { charged: 0, n: 5, set: false }]);
  const none = castLines(await castView({ home: h, souls: rows, askSoul: answering({}), now: NOW }), NOW);
  assert.match(none.home, /no listener attached/);
});

test('souls#6438: each Soul says whether a listener holds it, which, and since when; its line says how long', async () => {
  const h = home(['s_ada', 's_bo', 's_cy']), rows = ['s_ada', 's_bo', 's_cy'].map((id) => ({ id, name: id.slice(2), world: 'local' }));
  const by = {
    s_ada: status('s_ada', { place: 'p', doing: 'd', ageMs: 0 }, { streams: 0, next: { since: at(NOW - 5 * MIN), waiting: true } }),
    s_bo: status('s_bo', { place: 'p', doing: 'd', ageMs: 0 }, { streams: 1, since: at(NOW - 2 * MIN) }),
    s_cy: status('s_cy', { place: 'p', doing: 'd', ageMs: 0 }),
  };
  const v = await castView({ home: h, souls: rows, askSoul: answering(by), now: NOW });
  assert.deepEqual(v.souls.map((s) => s.listener), [{ attached: true, by: 'next', since: at(NOW - 5 * MIN), last: null, answer: null },
    { attached: true, by: 'stream', since: at(NOW - 2 * MIN), last: null, answer: null }, { attached: false, by: null, since: null, last: null, answer: null }]);
  assert.deepEqual(v.listener, { attached: true, souls: ['s_ada', 's_bo'] });
  const lines = castLines(v, NOW).souls;
  assert.match(lines[0], /\| listening 5m \|/);
  assert.doesNotMatch(lines[2], /listening/);
});

const LONG = { place: 'the long hall of the northern guild house by the harbour', doing: 'in the long meal table (0123456789abcdef0123456789abcdef-12), at most 40 s left', ageMs: 1200 };
/** A home of `n` Souls with everything a line can say: a paused plan, a wake, a wish, items waiting, a listener. */
async function busy(n, name = (k) => `Wanderer${k}`) {
  const ids = Array.from({ length: n }, (_, k) => `s_${String(k).padStart(32, '0')}-0`), h = home(ids);
  for (const id of ids) {
    writePlan(planFile(h, id), { v: 1, id: 'p1', setAt: NOW - MIN, endsAt: NOW + 20 * MIN, status: 'paused', step: 1, steps: [{ text: 'a' }, { text: 'b' }, { text: 'c' }], current: null, done: [], paused: { reason: 'refused', at: NOW - MIN } });
    writeWishes(join(h, 'souls', id), { n: 3, wishes: [{ n: 3, words: 'Eat supper with the others at the meal tables when you are asked, and say "thank you"', at: at(NOW) }] });
    recordTurn(h, { at: NOW - 29_000, cause: 'wake', souls: [id], mode: 'live', charged: false });
  }
  const by = Object.fromEntries(ids.map((id) => [id, { ...status(id, LONG, { streams: 0, next: { id: 'n', since: at(NOW - 5 * MIN) } }), upMs: 5 * MIN, rssBytes: 1048576, waiting: { items: 1, wakes: 1 } }]));
  return castView({ home: h, souls: ids.map((id, k) => ({ id, name: name(k), world: 'a-world-with-a-name' })), askSoul: answering(by), now: NOW });
}

test('soulsimulation#9535: ten Souls with much to say all fit 2,000 characters, and each line keeps what a director acts on', async () => {
  const out = castLines(await busy(10), NOW);
  assert.ok(JSON.stringify(out).length <= ANSWER_MOST, `${JSON.stringify(out).length}`);
  assert.equal(out.souls.length, 10);
  assert.equal(out.more, undefined);
  assert.match(out.home, / \| world a-world-with-a-name \| short lines: `cast --json` has all$/);
  for (const [k, l] of out.souls.entries()) {
    assert.ok(Buffer.byteLength(l) <= LINE_MOST, l);
    assert.ok(l.startsWith(`Wanderer${k}: the long hall`), l);
    assert.match(l, /; in the long meal table, at most 40 s left \| plan paused step 2 of 3/, 'no id of a thing');
    assert.match(l, / \| 2 waiting \|/);
    assert.match(l, / \| listening 5m( \||$)/, 'the end of a line is not cut off');
    assert.doesNotMatch(l, /a-world|copy |up 5m|s_0/, 'said once, or as usual');
  }
});

test('soulsimulation#9535: the wish stands in a line with room, and two Souls of one name keep their ids', async () => {
  const [one] = castLines(await busy(1), NOW).souls;
  assert.match(one, /\| listening 5m/);
  assert.ok(Buffer.byteLength(one) <= LINE_MOST, one);
  const v = await busy(2);
  for (const s of v.souls) { s.place = 'a hall'; s.doing = 'standing'; s.plan = null; }
  assert.match(castLines(v, NOW).souls[0], /\| wish 3: Eat supper with the others at the mea/);
  const same = castLines(await busy(10, () => 'Mira'), NOW).souls;
  assert.equal(new Set(same.map((l) => l.split(':')[0])).size, same.length, 'each is told from the others');
});

test('a home of more Souls than the answer holds: the last are counted, not cut silently', async () => {
  const out = castLines(await busy(30), NOW);
  assert.ok(JSON.stringify(out).length <= ANSWER_MOST);
  assert.ok(out.souls.length > 10);
  assert.equal(out.souls.length + Number(/^(\d+) more/.exec(out.more)[1]), 30, 'every Soul is shown or counted');
});

test('soulsimulation#9535: a listener with no moment it began says no span', async () => {
  const h = home(['s_ada']), by = { s_ada: status('s_ada', { place: 'p', doing: 'd', ageMs: 0 }, { streams: 0, next: { id: 'n', since: new Date(0).toISOString() } }) };
  const v = await castView({ home: h, souls: [{ id: 's_ada', name: 'Ada', world: 'local' }], askSoul: answering(by), now: NOW });
  assert.equal(v.souls[0].listener.since, null);
  assert.match(castLines(v, NOW).souls[0], /\| listening \|/);
});

test('cast --json gives the same facts as data; other words are refused', async () => {
  const h = home(['s_ada']), rows = [{ id: 's_ada', name: 'Ada', world: 'local' }];
  const askSoul = answering({ s_ada: status('s_ada', { place: 'the square', doing: 'standing', ageMs: 0 }) });
  const data = await castCommand(h, ['--json'], { souls: rows, askSoul, now: NOW });
  assert.deepEqual([data.ok, data.paused, data.budget.hourLeft, data.listener.attached, data.souls[0].place, data.souls[0].client], [true, false, data.budget.hour, false, 'the square', 'running']);
  const text = await castCommand(h, [], { souls: rows, askSoul, now: NOW });
  assert.match(text.souls[0], /^Ada s_ada local: the square; standing/);
  assert.equal((await castCommand(h, ['--all'], { souls: rows, askSoul })).code, 'cast-usage');
});

// souls#6439: a Soul is unattended when items wait for it and no listener is attached; its owner's `listening no` is off.
const queue = (...states) => ({ items: states.map((state, k) => ({ id: `m${k}`, kind: 'mail', state })) });
test('souls#6439: attached, or nothing waiting, says nothing; none with items waiting says since when, and the home says it first', async () => {
  const ids = ['s_ada', 's_bo', 's_cy', 's_di'], h = home(ids), rows = ids.map((id) => ({ id, name: id.slice(2), world: 'local' }));
  const by = {
    // attached, with items waiting
    s_ada: { ...status('s_ada', { place: 'p', doing: 'd', ageMs: 0 }, { streams: 0, next: { since: at(NOW - 5 * MIN), waiting: true }, last: at(NOW - MIN) }), waiting: { items: 2, wakes: 0 } },
    // none, nothing waiting
    s_bo: { ...status('s_bo', { place: 'p', doing: 'd', ageMs: 0 }, { streams: 0, last: at(NOW - 3 * 3_600_000), answer: null }), waiting: { items: 0, wakes: 0 } },
    // none, an item and a wake waiting
    s_cy: { ...status('s_cy', { place: 'p', doing: 'd', ageMs: 0 }, { streams: 0, last: at(NOW - 40 * MIN), answer: null }), waiting: { items: 1, wakes: 1 } },
    // none, never listened, one item waiting
    s_di: { ...status('s_di', { place: 'p', doing: 'd', ageMs: 0 }, { streams: 0, last: null, answer: null }), waiting: { items: 1, wakes: 0 } },
  };
  const v = await castView({ home: h, souls: rows, askSoul: answering(by), now: NOW });
  assert.deepEqual(v.souls.map((s) => s.waiting), [{ items: 2, wakes: 0 }, { items: 0, wakes: 0 }, { items: 1, wakes: 1 }, { items: 1, wakes: 0 }]);
  assert.deepEqual(v.unattended, { souls: 2, items: 3, since: at(NOW - 40 * MIN) });
  const out = castLines(v, NOW);
  assert.match(out.home, /^UNATTENDED: 2 Souls, 3 items waiting, no listener since 40m ago \| 4 Souls \| budget /);
  assert.match(out.souls[0], /\| listening 5m \|/);
  assert.doesNotMatch(out.souls[1], /listen/);
  assert.match(out.souls[2], /\| 2 waiting \|.*\| listener: none since 40m ago \|/);
  assert.match(out.souls[3], /\| listener: never \|/);
  // A3: with the listener back, or nothing waiting, neither says anything.
  by.s_cy.listener = { streams: 1, since: at(NOW - MIN) }; by.s_di.waiting = { items: 0, wakes: 0 };
  const quiet = await castView({ home: h, souls: rows, askSoul: answering(by), now: NOW });
  assert.deepEqual(quiet.unattended, { souls: 0, items: 0, since: null });
  const lines = castLines(quiet, NOW);
  assert.doesNotMatch(lines.home, /UNATTENDED/);
  for (const l of lines.souls) assert.doesNotMatch(l, /listener: /);
});

test('souls#6439: an owner who said `listening no` is shown as off and not counted', async () => {
  const h = home(['s_ada', 's_bo']), rows = [{ id: 's_ada', name: 'Ada', world: 'local' }, { id: 's_bo', name: 'Bo', world: 'local' }];
  writeFileSync(join(h, 'souls', 's_bo', 'listening.json'), JSON.stringify({ answer: 'no', at: at(NOW - MIN) }));
  writeFileSync(runtimeOf(h, 's_bo').state, JSON.stringify({ next: queue('waiting'), listenerLast: NOW - 9 * MIN }));
  const by = { s_ada: { ...status('s_ada', { place: 'p', doing: 'd', ageMs: 0 }, { streams: 0, last: at(NOW - 9 * MIN), answer: 'no' }), waiting: { items: 3, wakes: 0 } } };
  const v = await castView({ home: h, souls: rows, askSoul: answering(by), now: NOW });
  assert.deepEqual(v.souls.map((s) => s.listener.answer), ['no', 'no'], 'running from its status, down from its listening file');
  assert.deepEqual(v.unattended, { souls: 0, items: 0, since: null });
  const out = castLines(v, NOW);
  assert.doesNotMatch(out.home, /UNATTENDED/);
  for (const l of out.souls) assert.match(l, /\| listening off( \||$)/);
});

test('souls#6439: a Soul whose process is down: its waiting items and its last listener from the saved state', async () => {
  const h = home(['s_bo']), rows = [{ id: 's_bo', name: 'Bo', world: 'local' }];
  writeFileSync(runtimeOf(h, 's_bo').state, JSON.stringify({ next: queue('waiting', 'handed', 'taken'), wake: { queue: [{ id: 'w1' }], held: [{ at: 1, wakes: [{ id: 'w2' }] }] }, listenerLast: NOW - 2 * 3_600_000 }));
  const v = await castView({ home: h, souls: rows, askSoul: answering({}), now: NOW });
  const s = v.souls[0];
  assert.deepEqual([s.client, s.waiting, s.listener.last], ['down', { items: 2, wakes: 2 }, at(NOW - 2 * 3_600_000)]);
  assert.deepEqual(v.unattended, { souls: 1, items: 4, since: at(NOW - 2 * 3_600_000) });
  const out = castLines(v, NOW);
  assert.match(out.home, /^UNATTENDED: 1 Soul, 4 items waiting, no listener since 2h ago \| 1 Soul \|/);
  assert.match(out.souls[0], /: DOWN, .*\| 4 waiting \|.*\| listener: none since 2h ago$/);
  const data = await castCommand(h, ['--json'], { souls: rows, askSoul: answering({}), now: NOW });
  assert.deepEqual([data.unattended, data.souls[0].listener], [{ souls: 1, items: 4, since: at(NOW - 2 * 3_600_000) },
    { attached: false, by: null, since: null, last: at(NOW - 2 * 3_600_000), answer: null }]);
});

test('souls#6437: the memory the home\'s processes hold in all, and each one\'s time since start; --json carries both', async () => {
  const h = home(['s_ada', 's_bo', 's_cy']), rows = [{ id: 's_ada', name: 'Ada', world: 'local' }, { id: 's_bo', name: 'Bo', world: 'local' }, { id: 's_cy', name: 'Cy', world: 'local' }];
  const by = {
    s_ada: { ...status('s_ada', { place: 'p', doing: 'd', ageMs: 0 }), rssBytes: 280 * 1048576, upMs: 12 * MIN },
    s_bo: { ...status('s_bo', { place: 'q', doing: 'e', ageMs: 0 }), rssBytes: 300 * 1048576, upMs: 45_000 },
  };
  const v = await castView({ home: h, souls: rows, askSoul: answering(by), now: NOW });
  assert.deepEqual(v.memory, { bytes: 580 * 1048576, processes: 2 });
  assert.deepEqual(v.souls.map((s) => [s.rssBytes, s.upMs]), [[280 * 1048576, 12 * MIN], [300 * 1048576, 45_000], [null, null]]);
  const out = castLines(v, NOW);
  assert.match(out.home, / \| memory 580 MB in 2 processes$/);
  assert.match(out.souls[0], /^Ada s_ada local: p; d \| up 12m \| no plan/);
  assert.match(out.souls[1], /^Bo s_bo local: q; e \| up 45s \| no plan/);
  assert.doesNotMatch(out.souls[2], / up /);
  const json = await castCommand(h, ['--json'], { souls: rows, askSoul: answering(by), now: NOW });
  assert.deepEqual([json.memory, json.souls[0].upMs, json.souls[0].rssBytes], [{ bytes: 580 * 1048576, processes: 2 }, 12 * MIN, 280 * 1048576]);
});
