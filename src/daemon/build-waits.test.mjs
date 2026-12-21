// soulsimulation/soulsimulation#8743: a joined Soul is told why its build waits. The words first, from rows; then the whole way: a small
// gateway in this file serves a real client process (the kit's replica library, no world program) a building whose node holds the world's
// reason in field 162, as the world writes it, and takes it away again.
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { removeDir } from '../../tools/lib/remove.mjs';
import { decode, waitOf } from '../brief/copy.mjs';
import { encode } from '../history/day.mjs';
import { atSocket, runtimeOf } from '../home/home.mjs';
import { BuildWaits, PARTS_OUT, waitLine, waitWords } from './build-waits.mjs';
import { DEFAULT_PKG, request } from './client.mjs';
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
  // soulsimulation#9185: the world tries such a place again by itself: nobody leaves and joins again for it
  assert.equal(said({ name: 'member.place-unreachable' }), 'a member could not reach their working place; the world tries it again by itself once the way there is clear; a thing that stands there has to be moved');
  assert.equal(said({ name: 'mars:new-reason' }), 'the world refuses its next step (mars:new-reason); the world does not say what would clear it');
  // the world's words name the carrier who moves: they are not read, so no name comes from them
  const raw = (pairs) => waitOf(new Map(pairs)), words = [[2, Buffer.from('part.way-blocked')], [3, Buffer.from(`${BO} needs room to pass`)]];
  assert.deepEqual(raw(words), { name: 'part.way-blocked' });
  assert.doesNotMatch(said(raw(words)), /Bo/);
  for (const none of [undefined, null, new Map(), 7]) assert.equal(waitOf(none), null);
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
  assert.deepEqual(w.notes(over, mine, t0 + 1000).map((n) => [n.what, n.note]), [['over', 'the take-down is over: nothing is left that it may take out']]);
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

test('a client that begins again: nothing is told twice, and the minute and the ten minutes hold', () => {
  const c = client().see(body, 1);
  c.next();
  const again = c.again().see(body, 1);
  assert.deepEqual([[...again.events], again.next(), again.see(loose, 1, 59).next(), again.see(loose, 1, 1).next()], [['waiting'], [], [], [CRATE]]);
  assert.deepEqual([c.again().see(body, 1, 599).next(), c.again().see(body, 1, 600).next(), c.again().see(body, 2, 60).next()], [[], [BO], [BO]]);
  c.over().see(null, undefined, 11 * 60); assert.deepEqual(c.waits.kept(c.now), { told: [] }, 'nothing is kept for longer');
});

/** A gateway for one client: it signs it in and answers its syncs from `roots.now`, the records of a building. */
async function gateway(t, wire, roots) {
  const held = new Set();
  const server = createServer((_req, res) => { res.statusCode = 404; res.end(); });
  server.on('upgrade', (req, socket) => {
    if (roots.away) return socket.destroy();
    roots.cut = () => { for (const s of held) s.destroy(); };
    held.add(socket);
    socket.on('close', () => held.delete(socket)); socket.on('error', () => {});
    const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    const send = (bytes) => {
      const n = bytes.length, head = n < 126 ? Buffer.from([0x82, n]) : n < 65536 ? Buffer.from([0x82, 126, n >> 8, n & 255]) : null;
      assert.ok(head, 'a frame of this small world');
      socket.write(Buffer.concat([head, bytes]));
    };
    let step = 0, data = Buffer.alloc(0);
    const frame = (bytes) => {
      if (step++ === 0) return send(Buffer.from(wire.wireHello()));
      if (step === 2) return send(encode(new Map([[4, 'stream.snapshot']])));
      const m = decode(bytes), n = m.get(20);
      if (n === undefined) return;
      const w = roots.now;
      if (m.has(22)) return send(encode(new Map([[20, n], [22, m.get(22).map((h) => w.records.get(Buffer.from(h).toString('hex')) ?? new Uint8Array())]])));
      send(encode(new Map([[1, [0, 0, 0, w.version]], [20, n], [21, [w.root]], [25, [[SCOPE, 1]]]])));
    };
    socket.on('data', (chunk) => {
      data = Buffer.concat([data, chunk]);
      while (data.length >= 6) {
        let n = data[1] & 127, at = 2;
        assert.ok(n < 127, 'a frame of this small world');
        if (n === 126) { if (data.length < 8) return; n = data.readUInt16BE(2); at = 4; }
        if (data.length < at + 4 + n) return;
        const op = data[0] & 15, mask = data.subarray(at, at + 4), bytes = Buffer.from(data.subarray(at + 4, at + 4 + n).map((b, k) => b ^ mask[k & 3]));
        data = data.subarray(at + 4 + n);
        if (op === 2) frame(bytes); else if (op === 8) socket.end(); else if (op === 9) socket.write(Buffer.from([0x8a, 0]));
      }
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  t.after(() => { for (const s of held) s.destroy(); server.close(); });
  return server.address().port;
}

const SCOPE = Uint8Array.from(Buffer.alloc(16, 0x2b)), LABEL = encode('souls/state-public/1');
/** The building as the world's records: the site, its build with this Soul and Bo (or this Soul alone) in it, and the build's field 162 (`wait`, or none). */
function building(version, wait, entries, { alone = false, left = false } = {}) {
  const records = new Map();
  const put = (n, kind, parent, fields = [], children = [], links = []) => {
    const bytes = encode(new Map([[1, [SCOPE, n]], [2, kind], ...(parent ? [[3, [SCOPE, parent]]] : []), [5, new Map([[1, 1]])], [6, new Map(fields)], [7, new Map([[2, [n * 1_000_000, 0, 0]]])], ...(links.length ? [[9, links]] : []), [10, children]]));
    const hash = Buffer.concat([Buffer.from([0x12, 32]), createHash('sha256').update(LABEL).update(bytes).digest()]);
    records.set(hash.toString('hex'), bytes);
    return hash;
  };
  const bodyAt = (n, soul) => put(n, 'souls:body', 1, [], [], [[1, new Map([[1, 'souls:body-of'], [2, [[SCOPE, n], [SCOPE, soul]]]])]]);
  const member = (role, n, soul) => [role, [SCOPE, n], [SCOPE, soul], 0, [SCOPE, 200 + n]];
  const build = put(3, entries.activity, 2, [[2, 2], [4, [...(left ? [] : [member('mars:front', 4, 90)]), ...(alone ? [] : [member('mars:back', 5, 91)])]], ...(wait === undefined ? [] : [[162, new Map(wait)]])]);
  const root = put(1, 'eden:ground', null, [], [put(2, entries.site, 1, [], [build]), bodyAt(4, 90), bodyAt(5, 91), put(6, 'eden:crate', 1)]);
  return { version, root: Uint8Array.from(root), records };
}

test('the real client: look and events carry the reason while the build waits, and its end; a world that writes none changes nothing', async (t) => {
  const wire = await import(pathToFileURL(join(process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, 'replica_bg.wasm')) });
  const kindsAt = fileURLToPath(new URL('../../kit/share/content/kinds/construction', import.meta.url)), read = (f) => JSON.parse(readFileSync(join(kindsAt, `${f}.json`), 'utf8'));
  const carry = { ...read('carry'), state: { ...read('carry').state, member_steps: { default: 'assembly' } } }, plan = read('rack_bay'), entries = { activity: `${carry.kind}_activity`, site: plan.kind };
  const roots = { now: building(1, undefined, entries) }, port = await gateway(t, wire, roots);

  const root = realpathSync(mkdtempSync(join(tmpdir(), '8743-'))), home = join(root, '.souls'), soul = 's_wren', rt = runtimeOf(home, soul);
  for (const d of [join(home, 'kinds'), join(home, 'souls', soul, 'memory'), dirname(rt.state)]) mkdirSync(d, { recursive: true });
  for (const [name, entry] of [['carry', carry], ['rack_bay', plan]]) writeFileSync(join(home, 'kinds', `${name}.json`), JSON.stringify(entry));
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: `http://127.0.0.1:${port}/`, gateway: `ws://127.0.0.1:${port}/` } }, souls: { [soul]: { name: 'Wren', world: 'local' } }, default: soul }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { local: { token: `soul-${'2b'.repeat(16)}-90.${'cd'.repeat(32)}` } } } }), { mode: 0o600 });
  let child, gone;
  const start = () => { const out = openSync(rt.log, 'a', 0o600); child = spawn(process.execPath, [fileURLToPath(new URL('./daemon.mjs', import.meta.url)), '--home', home, '--soul', soul, '--pkg', process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG], { cwd: rt.dir, stdio: ['ignore', out, out], env: { PATH: process.env.PATH, BRAIN_MODE: 'fake' } });
  closeSync(out); gone = new Promise((ok) => child.on('exit', ok)); };
  start();
  const ask = (req) => request(rt.socket, req, 15_000);
  t.after(async () => { await ask({ op: 'stop' }).catch(() => child.kill()); await gone; await removeDir(root); });
  const until = async (what, f) => {
    for (const end = Date.now() + 30_000; ;) {
      const v = await Promise.resolve().then(f).catch(() => null);
      if (v) return v;
      assert.ok(child.exitCode === null && Date.now() < end, `${what}: ${readFileSync(rt.log, 'utf8').slice(-1200)}`);
      await new Promise((ok) => setTimeout(ok, 50));
    }
  };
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
  const stream = async (seconds = 0) => (await ask({ op: 'stream', stream: 'two', since: 0, kinds: ['member'], turns: true, seconds })).lines.filter((l) => l.what === 'waiting').map((l) => l.thing ?? l.body ?? 'unnamed');
  const crate = [[2, Buffer.from('part.way-blocked')], [4, 0], [6, [SCOPE, 6]], [7, 1]], bo = [[2, Buffer.from('part.way-blocked')], [4, 1], [5, [SCOPE, 5]]], rest = [[2, Buffer.from('part.way-blocked')], [4, 0]];
  let version = 4;
  const gives = async (what, wait, want, o) => { roots.now = building(++version, wait, entries, o); await shows(what, want); };
  const over = async () => { const ends = async () => (await told()).filter((e) => e.what === 'going-on').length, n = await ends(); await gives('gone', [], (l) => l.length === 1); await until('over', async () => (await ends()) > n); };
  assert.deepEqual([await next(), await stream()], [[], []], 'after the end');
  await gives('the same cause again', bo, (l) => l.length === 2);
  assert.deepEqual([await next(), await next(), await stream()], [[BO], [], []], 'once, over both kinds of listener');
  await gives('another cause in the same wait', crate, (l) => l[1]?.includes(CRATE));
  assert.deepEqual([(await told()).at(-1).thing, await next()], [CRATE, []], 'news, and no second turn in a minute');
  // the client begun again, its calls `ms` older
  const later = async (ms) => {
    await ask({ op: 'stop' }); await gone;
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
  await ask({ op: 'stop' }); await gone; Object.assign(roots, { away: true, now: building(++version, [], entries) }); start();
  assert.deepEqual(await until('a read with the world out of reach', next), [], 'whether it waits still, the client cannot say');
  roots.away = false;
  await shows('going on once more', (l) => l.length === 1);
  await gives('a fifth', rest, (l) => l[1]?.includes('at rest'));
  roots.now = building(++version, rest, entries, { left: true });
  await until('left', async () => !(await look()).in?.length);
  assert.deepEqual(await next(), [], 'after a leave');
});
