// soulsimulation/soulsimulation#8743: a joined Soul is told why its build waits. The words first, from rows; then the whole way: a small
// gateway in this file serves a real client process (the kit's replica library, no world program) a building whose node holds the world's
// reason in field 162, as the world writes it, and takes it away again.
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gateway } from '../../test/stand-in-gateway.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';
import { decode, waitOf } from '../brief/copy.mjs';
import { encode } from '../history/day.mjs';
import { atSocket, runtimeOf } from '../home/home.mjs';
import { BuildWaits, PARTS_OUT, waitLine, waitWords } from './build-waits.mjs';
import { DEFAULT_PKG, request } from './client.mjs';
import { overItem } from './mail-over.mjs';
import { NextQueue } from './next-queue.mjs';
import { lineOf, needsTurn } from './stream-lines.mjs';
import { unchargedWhy } from '../wake/turns.mjs';

const id = (n) => `${'2b'.repeat(16)}-${n}`, GROUND = id(1), SITE = id(2), BUILD = id(3), ME = id(4), BO = id(5), CRATE = id(6), MY_SOUL = id(90), BO_SOUL = id(91), mine = [MY_SOUL, ME];
const rowsWith = (wait, members = [{ role: 'mars:front', body: ME, soul: MY_SOUL }]) => new Map([
  [BUILD, { id: BUILD, kind: 'mars:carry_activity', members, ...(wait ? { wait } : {}) }], [BO, { id: BO, name: 'Bo', kind: 'souls:body', soul: BO_SOUL }], [CRATE, { id: CRATE, name: 'crate 6', kind: 'eden:crate' }]]);
const body = { name: 'part.way-blocked', tested: 'body', body: BO }, loose = { name: 'part.out-of-reach', tested: 'at-rest', thing: CRATE, loose: true }, bare = { name: 'member.part-missing' };

test('a body is named only where the world names one, and each wait says what would clear it', () => {
  const said = (w) => { const { waits, clears } = waitWords(rowsWith(w), w, mine); return `${waits}; ${clears}`; };
  assert.equal(said(body), 'Bo stands in the way; it goes on when Bo moves');
  assert.equal(said({ ...body, body: ME }), 'you stand in the way; it goes on when you are out of the way');
  assert.equal(said({ name: 'part.way-blocked', tested: 'body' }), 'someone stands in the way; it goes on when they move');
  assert.equal(said(loose), `crate 6 (${CRATE}) is in the way; it can be carried away, and the build goes on once it is`);
  assert.match(said({ ...loose, loose: undefined }), /the world does not say a Soul can carry it away$/);
  assert.equal(said({ name: 'part.way-blocked', tested: 'at-rest' }), 'the ground or something at rest is in the way; the world does not say what would clear it');
  assert.equal(said({ name: 'part.way-blocked' }), 'its part has no clear way; the world does not say what would clear it');
  assert.match(said(bare), /^no loose part .*; it goes on when one is put down/);
  // soulsimulation#9185, #9219: the world goes on by itself, so no builder is told to leave and join again.
  for (const name of ['member.place-unreachable', 'member.lift-held']) {
    assert.match(said({ name }), /the builders have nothing to do: /);
    assert.doesNotMatch(said({ name }), /leave|join/);
  }
  assert.equal(said({ name: 'member.place-unreachable' }), 'a member could not reach their working place; the builders have nothing to do: the world tries the place again by itself once the way there is clear; a thing that stands there has to be moved');
  assert.equal(said({ name: 'mars:new-reason' }), 'the world refuses its next step (mars:new-reason); the world does not say what would clear it');
  // the world's words name the carrier who moves: they are not read, so no name comes from them
  const raw = (pairs) => waitOf(new Map(pairs)), words = [[2, Buffer.from('part.way-blocked')], [3, Buffer.from(`${BO} needs room to pass`)]];
  assert.deepEqual(raw(words), { name: 'part.way-blocked' });
  assert.doesNotMatch(said(raw(words)), /Bo/);
  for (const none of [undefined, null, new Map(), 7]) assert.equal(waitOf(none), null);
});

test('soulsimulation#10180: a build that has too few says how many more it needs, each number once; an older world says it as before', () => {
  const wait = (n) => waitOf(new Map([[2, Buffer.from('member.crew-missing')], [3, Buffer.from('words')], ...(n === null ? [] : [[10, n]])]));
  const said = (n) => { const w = wait(n), { waits, clears } = waitWords(rowsWith(w), w, mine); return `${waits}; ${clears}`; };
  assert.equal(said(2), 'it needs 2 more Souls for its next step; it can go on once 2 more join it');
  assert.equal(said(1), 'it needs 1 more Soul for its next step; it can go on once one more joins it');
  assert.equal(said(3n), said(3));
  for (const none of [null, 0]) {
    assert.deepEqual(wait(none), { name: 'member.crew-missing' });
    assert.equal(said(none), 'it has too few free members for its next step; it goes on when more Souls join it or a busy member is free');
  }
  const waits = new BuildWaits(), notes = (n, at) => waits.notes(rowsWith(wait(n)), mine, at).map((x) => x.note);
  assert.equal(notes(2, 0).length, 1);
  assert.deepEqual(notes(2, 1000), []);
  assert.match(notes(1, 2000)[0], /needs 1 more Soul/);
  assert.deepEqual(waits.calls(rowsWith(wait(1)), mine, 3000), [], 'nobody is called to a turn for it');
});

test('soulsimulation#7793: every member hears why the work waits, also when the world writes it on one crew of it', () => {
  // Bo and another carry; this Soul holds a frame in a crew of its own
  const CREW = id(7), HOLD = id(8), both = [{ body: ME, soul: MY_SOUL }, { body: BO, soul: BO_SOUL }];
  const at = (wait) => { const m = rowsWith(null, both); for (const [k, members, w] of [[CREW, [both[1]], wait], [HOLD, [both[0]], undefined]]) m.set(k, { id: k, kind: 'mars:carry_activity', members: members, memberActivity: BUILD, ...(w ? { wait: w } : {}) }); return m; };
  const rows = at(bare), w = new BuildWaits(null, (row) => (row.id === BUILD ? 'take-down' : 'a crew'));
  assert.deepEqual(w.notes(rows, mine, 0).map((n) => [n.activity, n.why, n.note.slice(0, 24)]), [[BUILD, 'member.part-missing', 'the take-down is waiting']]);
  assert.match(waitLine(rows, rows.get(BUILD), mine, 'take-down'), /^this take-down is waiting: no loose part/);
  assert.equal(waitLine(at(null), rows.get(BUILD), mine), null);
  const others = at(bare); others.set(BUILD, { ...others.get(BUILD), members: [both[1]] });
  assert.deepEqual([new BuildWaits().notes(others, mine, 0), waitLine(others, others.get(BUILD), mine)], [[], null], 'work of others');
  // one whose cause the world states calls, and the way out it names is the work's, never the crew's
  const mineWait = at({ ...body, body: ME }); w.notes(mineWait, mine, 1);
  const called = w.calls(mineWait, mine, 1);
  assert.deepEqual(called.map((l) => [l.activity, l.try.includes(`leave ${BUILD}`)]), [[BUILD, true]]);
  assert.equal(w.handed(called, mineWait, 1, mine), true);
  assert.deepEqual(w.calls(mineWait, mine, 2), []);
});

test('soulsimulation#7793: a take-down says why it waits in its own words, and once that it is over', () => {
  for (const name of ['member.part-kept', 'member.holder-missing', 'member.part-by-more', 'member.origin-missing', 'member.part-stands', 'member.lay-blocked', 'edit.would-bury', 'part.grip-out-of-reach', 'part.way-back-held']) {
    assert.doesNotMatch(waitWords(rowsWith({ name }), { name }, mine).waits, /refuses its next step/, name);
  }
  const line = (wait) => waitLine(rowsWith(wait), rowsWith(wait).get(BUILD), mine, 'take-down');
  assert.equal(line({ name: 'member.part-kept' }), 'this take-down is waiting: every part still in its place keeps another up; the world does not say what would clear it (member.part-kept)');
  // the names that come in the ordinary course ask nobody for more Souls, nor to clear a ground where somebody only stands
  assert.match(line({ name: 'member.part-assigned' }), /another crew of its members already has its next part; it goes on when that crew is done with it/);
  assert.match(line({ name: 'member.holder-missing' }), /do not all have hold of it yet; it goes on when they do/);
  assert.match(line({ name: 'edit.would-bury' }), /somebody stands where its part would be put down; it goes on when they step away/);
  assert.match(line(loose), /and the take-down goes on once it is/);
  assert.equal(line({ name: PARTS_OUT }), null, 'its end is no wait');

  const w = new BuildWaits(null, () => 'take-down'), t0 = 1_000_000, over = rowsWith({ name: PARTS_OUT });
  const [wait] = w.notes(rowsWith(body), mine, t0);
  assert.equal(wait.note, 'the take-down is waiting: Bo stands in the way; it goes on when Bo moves');
  const first = w.calls(rowsWith(body), mine, t0);
  assert.match(first[0].try, /you are still in the take-down$/);
  w.handed(first, rowsWith(body), t0);
  // it ends a moment later: said at once, though it has just called, and never again
  assert.deepEqual(w.notes(over, mine, t0 + 1000).map((n) => [n.what, n.note, n.next]), [['over', 'the take-down is over: nothing is left that it may take out', `you are free to go: \`leave ${BUILD}\``]]);
  const [end] = w.calls(over, mine, t0 + 1000);
  assert.deepEqual([end.what, end.try], ['over', `you are free to go: \`leave ${BUILD}\``]);
  assert.equal(w.handed([end], over, t0 + 1000), true);
  const later = t0 + 3_600_000;
  assert.deepEqual([w.notes(over, mine, later), w.calls(over, mine, later)], [[], []]);
  const again = new BuildWaits(w.kept(later), () => 'take-down'); // a restart
  again.notes(over, mine, later);
  assert.deepEqual(again.calls(over, mine, later), []);
});

test('events says a wait once for each reason, its end once, and nothing to a Soul that is not in the build', () => {
  const waits = new BuildWaits();
  let now = 0;
  const notes = (rows, later = 10_000) => waits.notes(rows, mine, now += later);
  const ends = () => { assert.deepEqual(notes(rowsWith(null), 1), [], 'not at the first reading without it'); return notes(rowsWith(null), 5000).map((n) => n.what); };
  assert.deepEqual(notes(rowsWith(null)), [], 'no reason: nothing');
  const [first, ...more] = notes(rowsWith(body));
  assert.deepEqual(more, []);
  assert.deepEqual(first, { kind: 'build', what: 'waiting', activity: BUILD, why: 'part.way-blocked', note: 'the build is waiting: Bo stands in the way; it goes on when Bo moves', body: BO, who: 'Bo', act: true });
  assert.deepEqual(notes(rowsWith({ ...body })), [], 'the same wait, worded again');
  assert.equal(notes(rowsWith(loose))[0].thing, CRATE, 'another reason');
  assert.deepEqual(notes(rowsWith(body)), [], 'the first again, in the same wait');
  assert.deepEqual(ends(), ['going-on']);
  assert.deepEqual(notes(rowsWith(null)), [], 'its end once');
  assert.equal(notes(rowsWith(body)).length, 1, 'a new wait for a reason told before is news, and calls: the first called nobody');
  assert.equal(waits.calls(rowsWith(body), mine, now).length, 1);
  assert.deepEqual(notes(new Map()), [], 'a build the copy does not hold for a moment has not ended its wait');
  assert.deepEqual(notes(rowsWith(body), 4000), []);
  assert.deepEqual(notes(rowsWith(null, [])), [], 'left: nothing more of it');
  assert.equal(waits.now.size, 0);
  assert.deepEqual(notes(rowsWith(body, [{ role: 'mars:front', body: BO, soul: BO_SOUL }])), []);
  assert.equal(waitLine(rowsWith(body, []), rowsWith(body, []).get(BUILD), mine), null);
});

test('a listener\'s line says what to try only where the world states what is in the way', () => {
  const line = (wait) => lineOf(new BuildWaits().notes(rowsWith(wait), mine, 0)[0]);
  assert.match(line(body).try, new RegExp(`^ask Bo to step aside: \`say --to ${BO} `));
  assert.match(line({ ...body, body: ME }).try, new RegExp(`^\`leave ${BUILD}\`, walk out of the way`));
  assert.match(line(loose).try, /^tell your owner/);
  assert.equal(unchargedWhy([line(body)]), 'a build it is in waits');
  assert.deepEqual([needsTurn(line(bare)), line(bare).kind, line(bare).what], [false, 'member', 'waiting']);
  assert.equal(lineOf({ kind: 'build', what: 'going-on', activity: BUILD, note: 'x' }).try, undefined);
});

/** One client's waits with a clock: `see` a reading of the world, `next` a listener that is given what calls now. */
function client(saved) {
  const c = { now: 1_000_000, waits: new BuildWaits(saved), events: [] };
  let rows = rowsWith(null);
  c.see = (wait, part, seconds = 0) => {
    c.now += seconds * 1000; rows = rowsWith(wait);
    if (part) rows.set(id(50), { id: id(50), memberActivity: BUILD, goal: { bay: SITE, slot: part } });
    c.events.push(...c.waits.notes(rows, mine, c.now).map((n) => n.what));
    return c;
  };
  c.over = () => { c.see(null); return c.see(null, undefined, 5); };
  c.next = () => { const lines = c.waits.calls(rows, mine, c.now); c.waits.handed(lines, rows, c.now); return lines.map((l) => l.thing ?? l.body ?? 'unnamed'); };
  c.again = () => { const to = client(JSON.parse(JSON.stringify(c.waits.kept(c.now)))); to.now = c.now; return to; };
  return c;
}
const still = { name: 'part.way-blocked', tested: 'at-rest' };

test('a wait calls once, when its line is handed over; one nobody read leaves no mark', () => {
  const c = client().see(body, 1);
  c.over();
  assert.deepEqual(c.next(), [], 'over: it calls no one');
  assert.deepEqual([c.see(body, 1).next(), c.next()], [[BO], []], 'the same cause again: handed over, once');
  assert.deepEqual([c.see(loose, 1, 59).next(), c.see(loose, 1, 1).next(), c.next()], [[], [CRATE], []], 'a later cause in the same wait: a call too, a minute after the last');
  assert.deepEqual([c.see(loose, 2, 60).next(), c.see(loose, 1, 60).next()], [[CRATE], []], 'and so is another part; the first again is not');
  assert.deepEqual([c.over().see(bare, 3, 60).next(), c.see(loose, 3).next()], [[], [CRATE]], 'no stated cause calls no one, and uses nothing up');
  assert.deepEqual(c.over().see(body, 3, 60).waits.calls(rowsWith(body, []), mine, c.now), [], 'left, and not yet read for its waits');
  assert.deepEqual(c.waits.notes(rowsWith(null, []), mine, c.now), []);
  assert.deepEqual(c.next(), [], 'left');
});

test('the same cause at the same part calls again after ten minutes; at another part at once', () => {
  const c = client().see(still, 1);
  assert.deepEqual(c.next(), ['unnamed']);
  c.over();
  assert.deepEqual([c.see(still, 1, 9 * 60).next(), c.events.at(-1)], [[], 'waiting'], 'nine minutes: news, and no turn');
  assert.deepEqual(c.see(still, 1, 2 * 60).next(), ['unnamed'], 'eleven minutes, in the wait that goes on');
  assert.deepEqual(c.over().see(still, 2, 60).next(), ['unnamed'], 'another part: another thing in the way');
  assert.deepEqual([c.over().see(still, 1, 60).next(), c.over().see(still).next()], [[], []], 'a part that is not known is not known to be another');
  assert.deepEqual(c.over().see({ ...still, name: 'part.out-of-reach' }, 2, 60).next(), ['unnamed'], 'another cause');
});

test('a wait that flickers for a minute, as #8717 saw, is one begin, one end and one turn', () => {
  const c = client(), turns = [];
  for (let k = 0; k < 80; k++) for (const wait of [still, still, null]) { c.see(wait, wait ? 1 : undefined, 0.25); turns.push(...c.next()); }
  assert.deepEqual([c.events, turns], [['waiting'], ['unnamed']]);
  c.see(null, undefined, 4); assert.deepEqual(c.events, ['waiting']);
  c.see(null, undefined, 1); assert.deepEqual(c.events, ['waiting', 'going-on']);
  c.see(still, 2).see(null).see(still, 2, 6); assert.deepEqual(c.events.slice(2), ['waiting', 'going-on', 'waiting'], 'gone for 6 s, and only read again when it is back');
});

test('#8834: inside one wait that never stops, what stands in the way now calls: a crate after a person, each part, and a steady cause every ten minutes', () => {
  const crate = client().see(body, 1);
  assert.deepEqual(crate.next(), [BO]);
  assert.deepEqual(crate.see(loose, 1, 60).next(), [CRATE], 'the person moved, and a crate is in the way with no gap');
  const steady = client(), at = [];
  for (let s = 0; s < 3600; s++) if (steady.see(still, 1, 1).next().length) at.push(s);
  assert.deepEqual(at, [0, 600, 1200, 1800, 2400, 3000], 'also what makes good a listener that died with the line');
  const parts = client(), turns = [];
  for (let m = 1; m <= 9; m++) turns.push(...parts.see(still, m, 60).next());
  assert.equal(turns.length, 9, 'a wait whose part changes every minute');
  for (const c of [crate, steady, parts]) assert.equal(c.events.filter((e) => e !== 'waiting').length, 0, 'one wait');
});

test('#8834: a cause that changes every second for an hour costs at most a turn a minute, and events stays readable', () => {
  const c = client(), turns = [], said = [];
  for (let s = 0; s < 3600; s++) {
    const was = c.events.length;
    for (const _ of c.see({ ...still, thing: id(1000 + s) }, 1, 1).next()) turns.push(s);
    for (let k = was; k < c.events.length; k++) said.push(s);
  }
  assert.equal(turns.length, 60);
  assert.ok(turns.every((s, k) => k === 0 || s - turns[k - 1] >= 60));
  assert.ok(said.every((s, k) => k < 3 || s - said[k - 3] >= 60) && said.length === 180, 'three causes a minute');
  const two = client(); // two causes in turn: each said once, and each calls once in ten minutes
  let calls = 0;
  for (let s = 0; s < 600; s++) calls += two.see(s % 2 ? body : loose, 1, 1).next().length;
  assert.deepEqual([calls, two.events], [2, ['waiting', 'waiting']]);
});

test('a build that lacks Souls or parts calls once each time it stands, after a minute, also in a client begun again', () => {
  const few = (more) => ({ name: 'member.crew-missing', more }), c = client().see(few(2));
  assert.deepEqual([c.next(), c.see(few(1), undefined, 59).next(), c.see(few(1), undefined, 1).next(), c.next()], [[], [], ['unnamed'], []], 'one who comes does not begin the minute anew');
  assert.deepEqual([c.see(few(2), undefined, 3600).next(), c.again().see(few(1)).see(few(1), undefined, 61).next()], [[], []], 'nor does it call again');
  assert.deepEqual(c.see({ name: 'member.part-missing' }).see({ name: 'member.part-missing' }, undefined, 60).next(), ['unnamed'], 'what else it lacks: once too');
  assert.deepEqual(c.see(body, 1, 1).next(), [], 'no two calls of a build in a minute');
  assert.deepEqual([c.see(body, 1, 59).next(), client().see({ name: 'member.support-missing' }).see({ name: 'member.support-missing' }, undefined, 600).next()], [[BO], []]);
  const flicker = client();
  for (let k = 0; k < 40; k++) assert.deepEqual(flicker.see(few(1), 1, 3).over().next(), [], 'said for a moment between two parts');
  const says = new BuildWaits(), rows = rowsWith(few(1));
  says.notes(rows, mine, 0);
  const [line] = says.calls(rows, mine, 60_000);
  assert.match(line.note, /it needs 1 more Soul for its next step/);
  assert.match(line.try, /^`look` first, it may have them by now; if not, tell your owner, or end the turn/);
  rows.get(BUILD).wait = body; // Bo stands in the way by the time the line is printed
  says.notes(rows, mine, 60_000);
  assert.equal(says.handed([line], rows, 60_000, mine), false);
  assert.deepEqual(says.calls(rows, mine, 60_001).map((l) => l.body), [BO], 'the line said another thing: this is still to be told');
  // called as the Souls come one after another; then an hour of work, and one leaves
  const hour = client().see(few(3)).see(few(2), undefined, 61);
  assert.deepEqual(hour.next(), ['unnamed']);
  hour.over().see(few(1), undefined, 3600);
  assert.deepEqual([hour.next(), hour.see(few(1), undefined, 60).next(), hour.see(few(1), undefined, 7200).next()], [[], ['unnamed'], []], 'once more, a minute after it stands again');
  const soon = hour.over().see(few(1), undefined, 60);
  assert.deepEqual([soon.see(few(1), undefined, 60).next(), soon.again().see(few(1)).see(few(1), undefined, 61).next()], [['unnamed'], []], 'over two hours after the last call; and a client begun again knows it');
  assert.deepEqual([soon.over().see(few(1), undefined, 60).see(few(1), undefined, 60).next(), soon.see(few(1), undefined, 480).next()], [[], ['unnamed']], 'and not within ten minutes of it');
});

test('a client that begins again: nothing is told twice, and the minute and the ten minutes hold', () => {
  const c = client().see(body, 1);
  c.next();
  const again = c.again().see(body, 1);
  assert.deepEqual([[...again.events], again.next(), again.see(loose, 1, 59).next(), again.see(loose, 1, 1).next()], [['waiting'], [], [], [CRATE]]);
  assert.deepEqual([c.again().see(body, 1, 599).next(), c.again().see(body, 1, 600).next(), c.again().see(body, 2, 60).next()], [[], [BO], [BO]]);
  c.over().see(null, undefined, 11 * 60); assert.deepEqual(c.waits.kept(c.now), { told: [] }, 'nothing is kept for longer');
});

const SCOPE = Uint8Array.from(Buffer.alloc(16, 0x2b)), LABEL = encode('souls/state-public/1');
/** The building as the world's records: the site with its first `filled` places filled, its build with this Soul and Bo (or this Soul alone, or `four`) in it, and the build's field 162 (`wait`, or none). */
function building(version, wait, entries, { alone = false, left = false, filled = 0, four = false } = {}) {
  const records = new Map();
  const put = (n, kind, parent, fields = [], children = [], links = [], slot = 0) => {
    const bytes = encode(new Map([[1, [SCOPE, n]], [2, kind], ...(parent ? [[3, [SCOPE, parent]]] : []), ...(slot ? [[4, slot]] : []), [5, new Map([[1, 1]])], [6, new Map(fields)], [7, new Map([[2, [n * 1_000_000, 0, 0]]])], ...(links.length ? [[9, links]] : []), [10, children]]));
    const hash = Buffer.concat([Buffer.from([0x12, 32]), createHash('sha256').update(LABEL).update(bytes).digest()]);
    records.set(hash.toString('hex'), bytes);
    return hash;
  };
  const bodyAt = (n, soul) => put(n, 'souls:body', 1, [], [], [[1, new Map([[1, 'souls:body-of'], [2, [[SCOPE, n], [SCOPE, soul]]]])]]);
  const member = (role, n, soul) => [role, [SCOPE, n], [SCOPE, soul], 0, [SCOPE, 200 + n]];
  const build = put(3, entries.activity, 2, [[2, 2], [4, [...(left ? [] : [member('mars:front', 4, 90)]), ...(alone ? [] : [member('mars:back', 5, 91)]), ...(four ? [member('mars:side', 7, 92), member('mars:side', 8, 93)] : [])]], ...(wait === undefined ? [] : [[162, new Map(wait)]])]);
  const root = put(1, 'eden:ground', null, [], [put(2, entries.site, 1, [], [build, ...Array.from({ length: filled }, (_, k) => put(20 + k, 'eden:crate', 2, [], [], [], k + 1))]), bodyAt(4, 90), bodyAt(5, 91), ...(four ? [bodyAt(7, 92), bodyAt(8, 93)] : []), put(6, 'eden:crate', 1)]);
  return { version, root: Uint8Array.from(root), records };
}

/** A real client process of the Soul `n` of this scope, in a home of its own that knows `kinds`, signed in at the gateway on `port`. */
function clientOf(t, port, kinds, n = 90) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), '8743-'))), home = join(root, '.souls'), soul = 's_wren', rt = runtimeOf(home, soul);
  for (const d of [join(home, 'kinds'), join(home, 'souls', soul, 'memory'), dirname(rt.state)]) mkdirSync(d, { recursive: true });
  for (const [name, entry] of Object.entries(kinds)) writeFileSync(join(home, 'kinds', `${name}.json`), JSON.stringify(entry));
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: `http://127.0.0.1:${port}/`, gateway: `ws://127.0.0.1:${port}/` } }, souls: { [soul]: { name: 'Wren', world: 'local' } }, default: soul }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { local: { token: `soul-${'2b'.repeat(16)}-${n}.${'cd'.repeat(32)}` } } } }), { mode: 0o600 });
  let child, gone;
  const start = () => { const out = openSync(rt.log, 'a', 0o600); child = spawn(process.execPath, [fileURLToPath(new URL('./daemon.mjs', import.meta.url)), '--home', home, '--soul', soul, '--pkg', process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG], { cwd: rt.dir, stdio: ['ignore', out, out], env: { PATH: process.env.PATH, BRAIN_MODE: 'fake' } });
  closeSync(out); gone = new Promise((ok) => child.on('exit', ok)); };
  start();
  const ask = (req) => request(rt.socket, req, 15_000), stop = async () => { await ask({ op: 'stop' }); await gone; };
  t.after(async () => { await ask({ op: 'stop' }).catch(() => child.kill()); await gone; await removeDir(root); });
  const until = async (what, f) => {
    for (const end = Date.now() + 30_000; ;) {
      const v = await Promise.resolve().then(f).catch(() => null);
      if (v) return v;
      assert.ok(child.exitCode === null && Date.now() < end, `${what}: ${readFileSync(rt.log, 'utf8').slice(-1200)}`);
      await new Promise((ok) => setTimeout(ok, 50));
    }
  };
  return { rt, ask, start, stop, until };
}
/** The wire's own library, and the kinds of a rack bay that the world builds with its members. */
async function wired() {
  const pkg = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, wire = await import(pathToFileURL(join(pkg, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(pkg, 'replica_bg.wasm')) });
  const kindsAt = fileURLToPath(new URL('../../kit/share/content/kinds/construction', import.meta.url)), read = (f) => JSON.parse(readFileSync(join(kindsAt, `${f}.json`), 'utf8'));
  const carry = { ...read('carry'), state: { ...read('carry').state, member_steps: { default: 'assembly' } } }, plan = read('rack_bay');
  return { wire, carry, plan, entries: { activity: `${carry.kind}_activity`, site: plan.kind } };
}

test('the real client: look and events carry the reason while the build waits, and its end; a world that writes none changes nothing', async (t) => {
  const { wire, carry, plan, entries } = await wired(), roots = { now: building(1, undefined, entries) }, port = await gateway(t, wire, roots);

  const { rt, ask, start, stop, until } = clientOf(t, port, { carry, rack_bay: plan });
  const look = () => ask({ op: 'look', fresh: true }), told = async () => (await ask({ op: 'events', since: 0 })).events.filter((e) => e.kind === 'build');
  const shows = (what, want) => until(what, async () => { const a = await look(), lines = a.in ?? []; return lines.length && want(lines) ? lines : null; });

  const quiet = await shows('joined', (l) => l[0].startsWith('you are in'));
  assert.deepEqual([quiet.length, await told()], [1, []], 'an older world, which sends no reason');

  roots.now = building(2, [[2, Buffer.from('part.way-blocked')], [3, Buffer.from(`${ME} needs room to pass ${BO}`)], [4, 1], [5, [SCOPE, 5]]], entries);
  const waiting = await shows('waiting', (l) => l.length === 2);
  assert.match(waiting[1], /^this build is waiting: (.+) stands in the way; it goes on when \1 moves \(part\.way-blocked\)$/);
  const near = await ask({ op: 'look', this: SITE });
  assert.equal(near.build.waiting, waiting[1]);
  roots.now = building(3, [[2, Buffer.from('part.way-blocked')], [3, Buffer.from('worded anew')], [4, 1], [5, [SCOPE, 5]]], entries, { alone: true });
  assert.equal((await shows('the same wait, worded anew', (l) => l[0].includes('1 member')))[1], waiting[1]);
  const one = await until('said', async () => { const e = await told(); return e.length ? e : null; });
  assert.deepEqual(one.map((e) => [e.what, e.activity, e.why, e.body]), [['waiting', BUILD, 'part.way-blocked', BO]], 'once');

  roots.now = building(4, [], entries);
  assert.equal((await shows('going on', (l) => l.length === 1)).length, 1, 'look says nothing of it once it goes on');
  const all = await until('the end said', async () => { const e = await told(); return e.length > 1 ? e : null; });
  assert.deepEqual(all.map((e) => e.what), ['waiting', 'going-on']);
  assert.equal((await ask({ op: 'look', this: SITE })).build.waiting, undefined);

  // a wait nobody read leaves no mark: the same cause again is handed to `next`, once, as it stands when it is read
  const next = async () => (await ask({ op: 'next', listener: 'one', now: true })).lines.filter((l) => l.what === 'waiting').map((l) => l.thing ?? l.body ?? 'unnamed');
  // soulsimulation#10193: as the command asks it, saying which lines it printed: every one, or none (left out for room)
  const asCommand = async (listener, printed) => {
    const got = await ask({ op: 'next', listener, now: true, confirm: true });
    if (got.confirm) await ask({ op: 'printed', listener, lines: printed ? got.lines.map((_, k) => k) : [] });
    return got.lines.filter((l) => l.what === 'waiting').map((l) => l.thing ?? l.body ?? 'unnamed');
  };
  const stream = async (seconds = 0) => (await ask({ op: 'stream', stream: 'two', since: 0, kinds: ['member'], turns: true, seconds })).lines.filter((l) => l.what === 'waiting').map((l) => l.thing ?? l.body ?? 'unnamed');
  const crate = [[2, Buffer.from('part.way-blocked')], [4, 0], [6, [SCOPE, 6]], [7, 1]], bo = [[2, Buffer.from('part.way-blocked')], [4, 1], [5, [SCOPE, 5]]], rest = [[2, Buffer.from('part.way-blocked')], [4, 0]];
  let version = 4;
  const gives = async (what, wait, want, o) => { roots.now = building(++version, wait, entries, o); await shows(what, want); };
  const over = async () => { const ends = async () => (await told()).filter((e) => e.what === 'going-on').length, n = await ends(); await gives('gone', [], (l) => l.length === 1); await until('over', async () => (await ends()) > n); };
  assert.deepEqual([await next(), await stream()], [[], []], 'after the end');
  await gives('the same cause again', bo, (l) => l.length === 2);
  assert.deepEqual([await asCommand('a', false), await asCommand('b', true), await asCommand('c', true)], [[BO], [BO], []], 'left out: it comes again; printed: once');
  assert.deepEqual([await next(), await stream()], [[], []], 'once, over every kind of listener');
  await gives('another cause in the same wait', crate, (l) => l[1]?.includes(CRATE));
  assert.deepEqual([(await told()).at(-1).thing, await next()], [CRATE, []], 'news, and no second turn in a minute');
  // the client begun again, its calls `ms` older
  const later = async (ms) => {
    await stop();
    const kept = JSON.parse(readFileSync(rt.state, 'utf8'));
    for (const c of kept.waits.told) c.at -= ms;
    writeFileSync(rt.state, JSON.stringify(kept)); start();
    await until('the client again', async () => (await look()).in?.length > 0);
  };
  await later(50_000);
  await until('said', async () => (await told()).length > 0);
  // a plain stream that waits already is woken by time alone, in the same wait, and what it is given has called
  assert.deepEqual([(await told()).map((e) => e.what), await next(), await stream(20), await next(), await stream()], [['waiting'], [], [CRATE], [], []]);
  await over(); await later(61_000);
  // a stream whose reader is gone before the line came has told nobody: the next reader is given it
  const dead = atSocket(rt.socket, (path) => createConnection(path));
  await new Promise((ok, no) => dead.once('connect', ok).once('error', no));
  dead.write(JSON.stringify({ op: 'stream', stream: 'three', since: 0, kinds: ['member'], turns: true, seconds: 20 }) + '\n');
  await until('it listens', async () => (await ask({ op: 'status' })).listener?.streams === 1);
  dead.destroy();
  await gives('a wait after it', rest, (l) => l[1]?.includes('at rest'));
  roots.away = true; roots.cut();
  assert.deepEqual(await next(), [], 'the connection lost: whether it waits still, the client cannot say');
  roots.away = false;
  await shows('the world again', (l) => l[1]?.includes('at rest'));
  assert.deepEqual([await next(), await next()], [['unnamed'], []]);
  await later(592_000);
  assert.deepEqual([await next(), await stream(20)], [[], ['unnamed']], 'the same wait, ten minutes after that call');
  await stop(); Object.assign(roots, { away: true, now: building(++version, [], entries) }); start();
  assert.deepEqual(await until('a read with the world out of reach', next), [], 'whether it waits still, the client cannot say');
  roots.away = false;
  await shows('going on once more', (l) => l.length === 1);
  await gives('a fifth', rest, (l) => l[1]?.includes('at rest'));
  roots.now = building(++version, rest, entries, { left: true });
  await until('left', async () => !(await look()).in?.length);
  assert.deepEqual(await next(), [], 'after a leave');
});

// soulsimulation#10469: the line of messages let go wakes nobody, so a build's call has it beside it; a turn has every line already.
test('a `wait` by hand says how to stop only when it ran out with nothing to tell, and why the build waits if it does', async (t) => {
  const { wire, carry, plan, entries } = await wired(), roots = { now: building(1, undefined, entries) }, port = await gateway(t, wire, roots);
  const { ask, until } = clientOf(t, port, { carry, rack_bay: plan });
  const joined = (want) => until('the build', async () => { const l = (await ask({ op: 'look', fresh: true })).in ?? []; return want(l) ? l : null; });
  await joined((l) => l.length === 1);
  const wait = (seconds) => ask({ op: 'wait', seconds });
  await wait(0);
  const held = wait(20);
  roots.now = building(2, [[2, Buffer.from('part.way-blocked')], [4, 1], [5, [SCOPE, 4]]], entries);
  const told = await held;
  assert.deepEqual([told.timedOut, told.next, told.events.filter((e) => e.kind === 'build').map((e) => e.who)], [undefined, undefined, ['you']], JSON.stringify(told));
  assert.match((await wait(0.2)).next, new RegExp(`^this build is waiting: you stand in the way; .*: \`leave ${BUILD}\`, walk out of the way, then \`join ${BUILD}\` again$`));
  roots.now = building(3, [[2, Buffer.from('member.crew-missing')]], entries);
  await joined((l) => l[1]?.includes('crew-missing'));
  await wait(0);
  const few = await wait(0.2);
  assert.equal(few.timedOut, true);
  assert.match(few.next, /^this build is waiting: it has too few free members .*: end your turn, with no more `wait`; .* wakes you for what is in the way or missing/);
  roots.now = building(4, undefined, entries, { left: true });
  await joined((l) => l.length === 0);
  await until('in anything else, from the third', async () => (/^\d+ waits in a row, each a turn of yours: end your turn; .* wakes you for what needs you$/.test((await wait(0.2)).next) ? true : null));
});

test('#10469: a turn that is given the line of messages let go and a build\'s call has each once', async (t) => {
  const { wire, carry, plan, entries } = await wired(), rest = [[2, Buffer.from('part.way-blocked')], [4, 0]], roots = { now: building(1, rest, entries) }, port = await gateway(t, wire, roots);
  const { rt, ask, start, stop, until } = clientOf(t, port, { carry, rack_bay: plan });
  const waits = () => until('waiting', async () => (await ask({ op: 'look', fresh: true })).in?.length === 2), kinds = (lines) => lines.map((l) => (l.kind === 'mail-over' ? l.kind : l.what));
  await waits(); await stop();
  const kept = JSON.parse(readFileSync(rt.state, 'utf8')), now = Date.now();
  const queue = new NextQueue(kept.next); queue.add(overItem([{ id: 'm_1', at: now / 1000 - 1000, came: now - 1_000_000, gone: now - 100_000, text: 'the words' }]), now); kept.next = queue.snapshot();
  writeFileSync(rt.state, JSON.stringify(kept)); start(); await waits();
  assert.deepEqual(kinds((await ask({ op: 'turn', tell: true })).items), ['mail-over', 'waiting'], 'the line stays until it is shown whole, and comes once');
});

test('#10034: a build with every place filled is over: told once, at once, whatever wait stands, and not again after a restart', () => {
  let full = false; const w = new BuildWaits(null, () => 'build', () => full), rows = rowsWith(body), t0 = 1_000_000;
  w.notes(rows, mine, t0); w.handed(w.calls(rows, mine, t0), rows, t0, mine);
  full = true; // a moment after a wait called, and the world has not taken its reason back
  assert.deepEqual(w.notes(rows, mine, t0 + 1000).map((n) => [n.what, n.note, n.next]), [['over', 'the build is done: all its places are filled, and you are still in it', `you are free to go: \`leave ${BUILD}\``]]);
  const [line, ...more] = w.calls(rows, mine, t0 + 1000);
  assert.deepEqual([more, line.kind, line.what, line.try, needsTurn(line)], [[], 'member', 'over', `you are free to go: \`leave ${BUILD}\``, true]);
  assert.equal(w.handed([line], rows, t0 + 1000, mine), true);
  const later = t0 + 3_600_000, again = new BuildWaits(JSON.parse(JSON.stringify(w.kept(later))), () => 'build', () => full);
  for (const x of [w, again]) assert.deepEqual([x.notes(rows, mine, later), x.calls(rows, mine, later)], [[], []]);
  // nobody was given the line before the restart: it is told then
  const unread = new BuildWaits(null, () => 'build', () => full); unread.notes(rowsWith(null), mine, t0);
  const next = new BuildWaits(unread.kept(t0), () => 'build', () => full);
  assert.deepEqual([next.notes(rowsWith(null), mine, t0).length, next.calls(rowsWith(null), mine, t0).length], [1, 1]);
  // a build of others, however full, is none of this Soul's
  const others = rowsWith(null, [{ role: 'mars:back', body: BO, soul: BO_SOUL }]), of = new BuildWaits(null, () => 'build', () => true);
  assert.deepEqual([of.notes(others, mine, t0), of.calls(others, mine, t0)], [[], []]);
});

test('#10034: four real clients wait in one build: as its last place is filled each is told once, with its leave, also when it is started again', async (t) => {
  const { wire, carry, plan, entries } = await wired(), slots = Object.fromEntries(Object.entries(plan.slots).slice(0, 2));
  const at = (version, filled, o) => building(version, undefined, entries, { four: true, filled, ...o }), world = { now: at(1, 1) };
  const seats = [];
  for (const n of [90, 91, 92, 93]) { // a gateway serves one client: four of them, of one world
    const port = await gateway(t, wire, Object.defineProperty({}, 'now', { get: () => world.now }));
    seats.push(clientOf(t, port, { carry, rack_bay: { ...plan, slots } }, n));
  }
  const inBuild = (c, want) => c.until('look', async () => (await c.ask({ op: 'look', fresh: true })).in?.some((l) => want.test(l)));
  const ends = (lines) => lines.filter((l) => l.activity === BUILD).map((l) => [l.kind, l.what, l.try]), told = [['member', 'over', `you are free to go: \`leave ${BUILD}\``]];
  const next = async (c) => ends((await c.ask({ op: 'next', listener: 'one', now: true })).lines);
  await Promise.all(seats.map((c) => inBuild(c, /1 of 2 places filled.*end your turn; `next` wakes you/)));
  assert.deepEqual(await Promise.all(seats.map(next)), [[], [], [], []], 'a place is empty: nothing');
  // two hold a `next`, two a stream, as the last part goes in
  const waits = seats.map((c, k) => (k < 2 ? c.ask({ op: 'next', listener: 'one', seconds: 12 }) : c.ask({ op: 'stream', stream: 'two', since: 0, kinds: ['member'], turns: true, seconds: 12 })));
  for (const c of seats) await c.until('it listens', async () => { const s = await c.ask({ op: 'status' }); return s.listener; });
  world.now = at(2, 2);
  assert.deepEqual((await Promise.all(waits)).map((r) => ends(r.lines)), [told, told, told, told]);
  await Promise.all(seats.map((c) => inBuild(c, /all places are filled, and you are still joined/)));
  assert.deepEqual(await Promise.all(seats.map(next)), [[], [], [], []], 'once');
  const heard = await Promise.all(seats.map(async (c) => (await c.ask({ op: 'events', since: 0 })).events.filter((e) => e.kind === 'build').map((e) => [e.what, e.next])));
  assert.deepEqual(heard, seats.map(() => [['over', `you are free to go: \`leave ${BUILD}\``]]), 'in `events` and `wait` too, with its leave');
  for (const c of seats) { await c.stop(); c.start(); }
  await Promise.all(seats.map((c) => inBuild(c, /all places are filled/)));
  assert.deepEqual(await Promise.all(seats.map(next)), [[], [], [], []], 'once, also after a restart');
  assert.deepEqual((await seats[0].ask({ op: 'events', since: 0 })).events.filter((e) => e.kind === 'build'), []);
});

test('#10034: a member who has asked to leave is not told that the build is done', async (t) => {
  const { wire, carry, plan, entries } = await wired(), slots = Object.fromEntries(Object.entries(plan.slots).slice(0, 2));
  const at = (version, filled) => building(version, undefined, entries, { filled }), roots = { now: at(1, 1) };
  const c = clientOf(t, await gateway(t, wire, roots), { carry, rack_bay: { ...plan, slots } });
  const line = (want) => c.until(`${want}`, async () => (await c.ask({ op: 'look', fresh: true })).in?.some((l) => want.test(l)));
  await line(/1 of 2 places filled/);
  await c.ask({ op: 'carry', do: 'leave', crew: BUILD });
  await line(/leave asked/);
  roots.now = at(2, 2);
  await line(/2 of 2 places filled.*leave asked/);
  assert.deepEqual((await c.ask({ op: 'next', listener: 'one', now: true })).lines.filter((l) => l.activity === BUILD), []);
});
