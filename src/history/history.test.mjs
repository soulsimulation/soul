// Asking what happened (Engine v2 R16, #2817) on a recorded stretch of Eden in V4's files (`day.mjs`), served over
// HTTP as a world's history is. The daemon's end of it, through the thin command, is in `../cli/souls.test.mjs`.
// R16_REPORT=1 prints the three answers with their times and bytes, for the PR.
import { strict as assert } from 'node:assert';
import { after, before, test } from 'node:test';
import { DAY, LOOK_BACK_MOST, history, when } from './history.mjs';
import { encode, getter, objects, script, serve, soulId } from './day.mjs';

const MOST_BYTES = 600, MOST_MS = 2000;
// The daemon adds `at` and `age` (with a gap, when stale) to the answer: counted in, at their longest.
const DAEMON_ADDS = Buffer.byteLength(',"at":9007199254740991,"age":9007199254740991,"stale":true,"gap":{"ms":9007199254740991,"why":"not-connected"}');
const ME = soulId(1), KOFI = soulId(42);

let s, srv, get, end;
const counted = { bytes: 0, requests: 0 };
before(async () => {
  s = script({ souls: 100, perMinute: 1, days: 9 });
  srv = await serve(objects(s.acts));
  const http = getter(srv.base);
  get = async (k) => { const b = await http(k); counted.requests++; counted.bytes += b?.length ?? 0; return b; };
  end = (Math.floor(s.acts.at(-1).at / DAY) + 1) * DAY;
});
after(() => srv.stop());

/** What the script says happened for a question in [from, to]: its rows by kind, newest first. */
function truth(match, from, to) {
  const rows = s.acts.filter((a) => a.at >= from && a.at <= to && match(a));
  const kinds = {};
  for (const r of rows) { const k = r.kind.replace(/^souls:/, ''); kinds[k] = (kinds[k] ?? 0) + 1; }
  return { found: rows.length, kinds, newest: rows.slice(-5).reverse() };
}

const memory = [
  { kind: 'event', value: { at: '2026-11-18T09:00:00.000Z', type: 'speech', personId: KOFI, text: 'you took my bike yesterday', untrusted: true } },
  { kind: 'event', value: { at: '2026-11-18T09:01:00.000Z', type: 'told', personIds: [KOFI], text: 'sorry, I will bring it back' } },
  { kind: 'event', value: { at: '2026-11-18T09:02:00.000Z', type: 'meet', person: { id: KOFI, name: 'Kofi' } } },
];
const names = new Map([[KOFI, 'Kofi']]);

test('A1, A2: by place, by thing and by Soul, each under 2 s and 600 bytes, and each the script\'s count, kinds and newest', async () => {
  const room = s.room, desk = s.things(room)[0], inRoom = new Set([room, ...s.things(room)]);
  const asks = [
    ['place', { by: 'place', id: room }, (a) => inRoom.has(a.node)],
    ['thing', { by: 'thing', id: desk }, (a) => a.node === desk],
    ['soul', { by: 'soul', id: KOFI }, (a) => a.actor === KOFI || a.node === KOFI],
    ['world', { by: 'world', id: null }, () => true], // soulsimulation/soulsimulation#11484: nothing named
  ];
  for (const [what, ask, match] of asks) {
    counted.bytes = counted.requests = 0;
    const t0 = performance.now();
    const a = await history(ask, { get, rows: s.rows, names, memory, me: ME });
    const ms = performance.now() - t0, bytes = Buffer.byteLength(JSON.stringify(a)) + DAEMON_ADDS;
    assert.ok(ms < MOST_MS, `${what}: ${Math.round(ms)} ms`);
    assert.ok(bytes < MOST_BYTES, `${what}: ${bytes} bytes`);
    const t = truth(match, end - DAY, end);
    assert.equal(a.found, t.found, what);
    assert.deepEqual(a.kinds, t.kinds, what);
    assert.deepEqual(a.span, { from: when(end - DAY), to: when(end) });
    assert.equal(a.more, a.found - a.lines.length);
    // Each line is a row of the script, newest first: its time, and whoever and wherever it names.
    a.lines.forEach((line, k) => assert.ok(line.startsWith(when(t.newest[k].at)), `${what}: ${line}`));
    if (what === 'world') { assert.deepEqual([a.about, a.memory], ['the whole world', undefined]); assert.ok(a.lines[0].includes(s.rows.get(t.newest[0].node).name), a.lines[0]); }
    if (what === 'thing') a.lines.forEach((line, k) => assert.ok(line.includes(s.rows.get(t.newest[k].actor).name), line));
    if (process.env.R16_REPORT) console.log(JSON.stringify({ question: what, ms: Math.round(ms), answerBytes: bytes, fetched: counted.bytes, requests: counted.requests, answer: a }));
  }
});

test('A3: a question beyond the look-back says so, with its span and what it left out', async () => {
  const since = end - 9 * DAY;
  const a = await history({ by: 'thing', id: s.things(s.room)[0], since }, { get, rows: s.rows, me: ME });
  assert.deepEqual(a.span, { from: when(end - LOOK_BACK_MOST * DAY), to: when(end) }, 'seven days at most');
  const left = s.acts.filter((r) => r.at >= since && r.at < end - LOOK_BACK_MOST * DAY).length;
  assert.deepEqual(a.beyond, { asked: when(since), mostDays: LOOK_BACK_MOST, leftOut: { days: 2, daysWithEvents: 2, publicEvents: left } });
  // Within the look-back there is nothing beyond it to say.
  assert.equal((await history({ by: 'thing', id: s.things(s.room)[0], since: end - 3 * DAY }, { get, rows: s.rows, me: ME })).beyond, undefined);
});

test('nothing found up to where the record ends says that what is newer is not in it yet; an asked span, or anything found, says no such thing', async () => {
  const ask = (more, by = { by: 'thing', id: `${'0c'.repeat(16)}-1` }) => history({ ...by, ...more }, { get, rows: s.rows, me: ME });
  const none = await ask({});
  assert.deepEqual([none.found, none.later], [0, `the record is written every ten minutes: what was done after ${when(end)} is not in it yet`]);
  assert.ok(Buffer.byteLength(JSON.stringify(none)) + DAEMON_ADDS < MOST_BYTES);
  assert.equal((await ask({ until: end })).later, undefined);
  assert.equal((await ask({}, { by: 'thing', id: s.things(s.room)[0] })).later, undefined);
});

test('A4: no answer carries words the asker did not hear; what it heard comes from its own memory', async () => {
  // A thing whose copy row quotes words (a sign): names come from the copy, its quoted text never does.
  const sign = s.things(s.room)[1];
  const rows = new Map(s.rows);
  rows.set(sign, { ...rows.get(sign), text: ['the words on the sign'] });
  const asks = [{ by: 'place', id: s.room }, { by: 'thing', id: sign }, { by: 'soul', id: KOFI }, { by: 'soul', id: ME }];
  const called = new Set([...names.values(), ...[...rows.values()].map((r) => r.name)]);
  for (const ask of asks) {
    const text = JSON.stringify(await history(ask, { get, rows, names, memory, me: ME }));
    assert.ok(!text.includes('the words on the sign'), ask.by);
    // Only what the asker heard or said stands in quotes, and names of more than one word.
    const quoted = [...text.matchAll(/\\"([^\\]*)\\"/g)].map((m) => m[1]);
    for (const q of quoted) assert.ok(called.has(q) || ['you took my bike yesterday', 'sorry, I will bring it back'].includes(q), `${ask.by}: ${q}`);
  }
  // By Soul: the asker's own memory first, with the words it heard (marked UNTRUSTED) and said.
  const kofi = await history({ by: 'soul', id: KOFI }, { get, rows: s.rows, names, memory, me: ME });
  assert.equal(kofi.about, 'Kofi');
  assert.deepEqual(kofi.memory, ['2026-11-18 09:02 met Kofi', '2026-11-18 09:01 I said: "sorry, I will bring it back"']);
  assert.equal(kofi.memoryMore, 1);
});

/** The answer about `ask` from an index of these acts, all in one day. */
const ofActs = (acts, ask, more = {}) => {
  const files = objects(acts);
  return history(ask, { get: async (k) => files.get(k) ?? null, rows: s.rows, names, me: ME, ...more });
};
const BO = soulId(7), GOD = `${'c0'.repeat(16)}-3`;

test('souls#8801: a thing\'s changes of holder are told once each, a crew by its carriers\' names, a creator as the creator', async () => {
  const [bowl, crates] = s.things(s.room), at = (m) => DAY + m * 60e6, named = new Map([...names, [BO, 'Bo']]);
  const acts = [
    { at: at(1), kind: 'souls:taken', node: bowl, actor: KOFI }, { at: at(2), kind: 'souls:set-down', node: bowl, actor: KOFI },
    { at: at(3), kind: 'souls:moved', node: bowl, actor: GOD, by: 2 },
    ...['souls:lifted', 'souls:set-down'].flatMap((kind, k) => [KOFI, BO].map((actor) => ({ at: at(4 + k), kind, node: crates, actor }))),
    // two Souls at one moment, each with a thing of its own, are two acts
    { at: at(6), kind: 'souls:set-down', node: crates, actor: BO }, { at: at(6), kind: 'souls:set-down', node: bowl, actor: ME },
    { at: at(7), kind: 'souls:set-down', node: bowl, by: 3 },
  ];
  const tell = async (id, more) => { const a = await ofActs(acts, { by: 'thing', id }, { names: named, ...more }); return [a.found, a.lines.map((l) => l.slice(9))]; };
  assert.deepEqual(await tell(bowl), [5, ['the world set down', 'me set down', 'the creator moved', 'Kofi set down', 'Kofi took']]);
  assert.deepEqual(await tell(crates), [3, ['Bo set down', 'Kofi and Bo set down', 'Kofi and Bo lifted']]);
  assert.equal((await tell(bowl, { me: GOD }))[1][2], 'me moved', 'to the creator itself');
  const room = await ofActs(acts, { by: 'place', id: s.room }, { names: named });
  assert.equal(room.found, 8);
  assert.deepEqual(room.kinds, { taken: 1, 'set-down': 5, moved: 1, lifted: 1 });
});

test('souls#8801: an edit that makes things in a place is told by the things, not at the place as well', async () => {
  const [a, b, c] = s.things(s.room), at = DAY + 1e6, by = 2, actor = GOD;
  const placed = [a, b].flatMap((node) => [{ at, kind: 'souls:placed', node: s.room, actor, by }, { at, kind: 'souls:made', node, actor, by }]);
  const undone = [{ at: at + 1e6, kind: 'souls:undone', node: s.room, actor, by }, { at: at + 1e6, kind: 'souls:undone', node: c, actor, by }, { at: at + 1e6, kind: 'souls:made', node: b, actor, by }];
  const place = await ofActs([...placed, ...undone], { by: 'place', id: s.room });
  assert.deepEqual(place.kinds, { made: 3, undone: 1 });
  assert.deepEqual((await ofActs([...placed, ...undone], { by: 'thing', id: b })).lines.map((l) => l.slice(9)), ['the creator placed', 'the creator placed']);
  // An index written before souls#8801 has the edit's rows alone: they are told as they were.
  const before = await ofActs(placed.filter((x) => x.kind !== 'souls:made'), { by: 'place', id: s.room });
  assert.deepEqual(before.kinds, { placed: 2 });
});

test('the objects\' encoder takes a long run of bytes and long words', () => {
  const n = 2 ** 20;
  assert.equal(encode(new Uint8Array(n)).length, n + 5);
  assert.equal(encode('a'.repeat(n)).length, n + 5);
});
