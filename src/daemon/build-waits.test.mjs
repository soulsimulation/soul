// soulsimulation/soulsimulation#8743: a joined Soul is told why its build waits. The words first, from rows; then the whole way: a small
// gateway in this file serves a real client process (the kit's replica library, no world program) a building whose node holds the world's
// reason in field 162, as the world writes it, and takes it away again.
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { removeDir } from '../../tools/lib/remove.mjs';
import { decode, waitOf } from '../brief/copy.mjs';
import { encode } from '../history/day.mjs';
import { runtimeOf } from '../home/home.mjs';
import { keptWaits, waitLine, waitNotes, waitNow, waitWords, waitsFrom } from './build-waits.mjs';
import { DEFAULT_PKG, request } from './client.mjs';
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
  assert.equal(said({ name: 'mars:new-reason' }), 'the world refuses its next step (mars:new-reason); the world does not say what would clear it');
  // the world's words name the carrier who moves: they are not read, so no name comes from them
  const raw = (pairs) => waitOf(new Map(pairs)), words = [[2, Buffer.from('part.way-blocked')], [3, Buffer.from(`${BO} needs room to pass`)]];
  assert.deepEqual(raw(words), { name: 'part.way-blocked' });
  assert.doesNotMatch(said(raw(words)), /Bo/);
  for (const none of [undefined, null, new Map(), 7]) assert.equal(waitOf(none), null);
});

test('events says a wait once for each reason, its end once, and nothing to a Soul that is not in the build', () => {
  const told = new Map(), notes = (rows) => waitNotes(rows, told, mine);
  assert.deepEqual(notes(rowsWith(null)), [], 'no reason: nothing');
  const [first, ...more] = notes(rowsWith(body));
  assert.deepEqual(more, []);
  assert.deepEqual(first, { kind: 'build', what: 'waiting', activity: BUILD, why: 'part.way-blocked', note: 'the build is waiting: Bo stands in the way; it goes on when Bo moves', body: BO, who: 'Bo', act: true });
  assert.deepEqual(notes(rowsWith({ ...body })), [], 'the same wait, worded again');
  assert.equal(notes(rowsWith(loose))[0].thing, CRATE, 'another reason');
  assert.deepEqual(notes(rowsWith(body)), [], 'the first again, in the same wait');
  assert.deepEqual(notes(rowsWith(null)).map((n) => n.what), ['going-on']);
  assert.deepEqual(notes(rowsWith(null)), [], 'its end once');
  assert.equal(notes(rowsWith(body))[0].act, undefined, 'a new wait for a reason told before is news, and asks for no turn');
  assert.deepEqual(notes(new Map()), [], 'a build the copy does not hold for a moment has not ended its wait');
  assert.deepEqual(notes(rowsWith(null, [])), [], 'left: nothing more of it');
  assert.equal(told.size, 0);
  assert.deepEqual(notes(rowsWith(body, [{ role: 'mars:front', body: BO, soul: BO_SOUL }])), []);
  assert.equal(waitLine(rowsWith(body, []), rowsWith(body, []).get(BUILD), mine), null);
});

test('a listener\'s line asks for a turn only where the world states what is in the way', () => {
  const line = (wait) => lineOf(waitNotes(rowsWith(wait), new Map(), mine)[0]);
  assert.match(line(body).try, new RegExp(`^ask Bo to step aside: \`say --to ${BO} `));
  assert.match(line({ ...body, body: ME }).try, new RegExp(`^\`leave ${BUILD}\`, walk out of the way`));
  assert.match(line(loose).try, /^tell your owner/);
  assert.equal(unchargedWhy([line(body)]), 'a build it is in waits');
  assert.deepEqual([needsTurn(line(bare)), line(bare).kind, line(bare).what], [false, 'member', 'waiting']);
  assert.equal(lineOf({ kind: 'build', what: 'going-on', activity: BUILD, note: 'x' }).try, undefined);
});

test('at most one turn for each wait of a build, over a restart too', () => {
  let told = new Map();
  const acts = (wait) => waitNotes(rowsWith(wait), told, mine).map((n) => n.act === true);
  assert.deepEqual([acts(bare), acts(body), acts(loose), acts(null)], [[false], [true], [false], [false]], 'the first cause the world states; a later one in the same wait is news');
  assert.deepEqual([acts(loose), acts(body)], [[true], [false]], 'the next wait: its own one turn');
  told = waitsFrom(JSON.parse(JSON.stringify(keptWaits(told))));
  assert.deepEqual([acts(loose), acts({ ...body, body: undefined })], [[false], [false]], 'the client began again in the same wait');
  assert.deepEqual([acts(null), acts({ ...body, body: undefined })], [[false], [true]]);
  assert.deepEqual(waitNotes(rowsWith(null, []), told, mine), []);
  assert.deepEqual(keptWaits(told), {}, 'left: nothing is kept');
});

test('a wait kept for `next` is handed as it stands then, or not at all', () => {
  const queue = new NextQueue(), hand = (rows, as = mine) => { const again = queue.refresh((l) => waitNow(rows, l, as)); return [again, queue.hand().map((l) => l.note)]; };
  const add = () => assert.ok(queue.add(lineOf(waitNotes(rowsWith(body), new Map(), mine)[0])));
  const bo = 'the build is waiting: Bo stands in the way; it goes on when Bo moves';
  add(); assert.deepEqual(hand(rowsWith(body)), [false, [bo]]);
  add(); assert.deepEqual([hand(rowsWith(null)), hand(rowsWith(body))], [[false, []], [false, []]], 'over: dropped');
  add(); assert.deepEqual([hand(rowsWith(body, [])), queue.view().waiting], [[false, []], 0], 'left: dropped');
  add(); assert.deepEqual([hand(rowsWith(bare)), hand(new Map(), [MY_SOUL]), queue.view().waiting], [[false, []], [false, []], 1], 'no stated cause, or no copy yet: kept back');
  assert.match(hand(rowsWith(loose))[1][0], /crate 6/, 'and handed in the words of now');
  add(); hand(rowsWith(bare)); assert.deepEqual(hand(rowsWith(body)), [true, [bo]]);
  queue.add({ kind: 'invite', note: 'hello' }); assert.deepEqual(hand(new Map()), [false, ['hello']], 'any other line as it is');
});

/** A gateway for one client: it signs it in and answers its syncs from `roots.now`, the records of a building. */
async function gateway(t, wire, roots) {
  const held = new Set();
  const server = createServer((_req, res) => { res.statusCode = 404; res.end(); });
  server.on('upgrade', (req, socket) => {
    if (roots.away) return socket.destroy();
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

  // `next`: the wait above is over, so it calls no one; a new one does, once, as it stands when it is read
  const next = async () => (await ask({ op: 'next', listener: 'one', now: true })).lines.filter((l) => l.what === 'waiting').map((l) => l.thing ?? l.body);
  assert.deepEqual(await next(), [], 'after the end');
  const crate = [[2, Buffer.from('part.way-blocked')], [4, 0], [6, [SCOPE, 6]], [7, 1]], bo = [[2, Buffer.from('part.way-blocked')], [4, 1], [5, [SCOPE, 5]]];
  roots.now = building(5, crate, entries);
  await shows('a new wait', (l) => l[1]?.includes(CRATE));
  assert.deepEqual([await next(), await next()], [[CRATE], []]);
  const stream = async () => (await ask({ op: 'stream', stream: 'two', since: 0, kinds: ['member'], turns: true, seconds: 0 })).lines.filter((l) => l.what === 'waiting').map((l) => l.thing ?? l.body);
  assert.deepEqual(await stream(), [CRATE, CRATE], 'a stream that reads both calls again is told how it stands now');
  roots.now = building(6, bo, entries);
  await shows('another cause in the same wait', (l) => l.length === 2 && !l[1].includes(CRATE));
  assert.deepEqual([(await told()).at(-1).body, await next()], [BO, []], 'news, and no turn');
  await ask({ op: 'stop' }); await gone; start();
  await until('the client again', async () => (await look()).in?.length === 2);
  assert.deepEqual([(await until('said', async () => { const e = await told(); return e.length ? e : null; })).map((e) => [e.what, e.act]), await next()], [[['waiting', undefined]], []], 'begun again in the same wait');
  roots.now = building(7, [], entries);
  await shows('going on again', (l) => l.length === 1);
  roots.now = building(8, [[2, Buffer.from('part.way-blocked')], [4, 1]], entries);
  await shows('a third wait', (l) => l[1]?.includes('someone'));
  assert.equal((await told()).at(-1).act, true, 'a turn is asked for');
  await ask({ op: 'stop' }); await gone; Object.assign(roots, { away: true, now: building(9, [], entries) }); start();
  assert.deepEqual(await until('a read with the world out of reach', next), [], 'whether it waits still, the client cannot say: kept back');
  roots.away = false;
  await shows('going on once more', (l) => l.length === 1);
  const rest = [[2, Buffer.from('part.way-blocked')], [4, 0]];
  roots.now = building(10, rest, entries);
  await shows('a fourth wait', (l) => l[1]?.includes('at rest'));
  assert.equal((await told()).at(-1).act, true);
  roots.now = building(11, rest, entries, { left: true });
  await until('left', async () => !(await look()).in?.length);
  assert.deepEqual(await next(), [], 'after a leave');
});
