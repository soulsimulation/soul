// #6084 (K33): `dashboard` opens the page with one command; the page shows each Soul's basics from this home only.
import { TEST_HOME } from '../../test/home.mjs';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from '../../served/build.mjs';
import { atSocket, runtimeOf } from './home.mjs';
import { homeMoments, soulBasics } from './dashboard-data.mjs';
import { castView } from './cast.mjs';
import { homeCommand, listSouls } from './commands.mjs';
import { setRecordings } from '../shoot/recordings.mjs';

const CLI = resolve(dirname(fileURLToPath(import.meta.url)), '../cli/souls.mjs');
const A = 's_dash-a', B = 's_dash-b';
const put = (file, value) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value)); };
function fixture(t, more = {}) {
  const root = resolve('.local/dashboard-home'); mkdirSync(root, { recursive: true });
  const home = mkdtempSync(join(root, 'test-')); pages.set(t, []);
  // A page the test started ends before its home is removed: Windows removes no folder a running process works in.
  t.after(async () => { for (const pid of pages.get(t)) await ended(pid);
    // A process Windows has ended lets go of its folder a moment later: Node's own retry for EBUSY covers that moment.
    rmSync(home, { recursive: true, force: true, maxRetries: 5 }); });
  put(join(home, 'config.json'), { souls: { [A]: { name: 'Mira' }, [B]: { name: 'Say' } }, ...more });
  put(join(home, 'credentials.json'), '{}');
  for (const soul of [A, B]) mkdirSync(join(home, 'souls', soul), { recursive: true });
  // A: a Soul with a past on disk; B: a new Soul with nothing yet.
  const a = join(home, 'souls', A);
  put(join(a, 'worlds', 'eden.json'), { world: 'eden', place: 'eden:field', placeName: 'Green field', posture: 'standing', lastSeen: { real: '2026-12-04T10:00:00.000Z', tick: 5 }, worldDay: 45, time: '21:01' });
  put(join(a, 'worlds', 'old.json'), { world: 'old', placeName: 'Somewhere older', lastSeen: { real: '2026-11-01T10:00:00.000Z' } });
  put(join(a, 'runtime', 'daemon.json'), { lastActAt: '2026-12-04T09:59:00.000Z', now: { text: 'Resting by the fire' },
    wake: { rules: [{ id: 'w1', when: { name: 'souls:said' }, why: 'someone speaks to me', fired: 3, setAt: 1, expiresAt: null, called: true }], budget: { hour: 'quiet', day: 24 }, queue: [{ rule: 'w1' }], delivered: [Date.now() - 1000, Date.now() - 2 * 86_400_000] },
    reflex: { rules: [{ id: 'r1', when: { name: 'souls:waved' }, send: { verb: 'souls:wave' }, fired: 1 }], next: 2 } });
  put(join(a, 'memory', 'schedule.md'), '# Schedule\n\n- s1 · 2030-01-01T09:00:00.000Z · wake Breakfast\n- broken line\n');
  put(join(a, 'memory', 'journal', '2026-12-03.md'), '# 2026-12-03\n\n- 08:00:00Z Arrived at Green field \\[eden:field\\].\n');
  put(join(a, 'memory', 'journal', '2026-12-04.md'), '# 2026-12-04\n\n- 09:00:00Z completed: wave completed at field.\n- 09:59:00Z Said to Oriel: hello\n');
  return home;
}
async function daemon(t, home, soul, answer) {
  const seen = [], server = createServer((c) => { let buf = ''; c.on('data', (d) => { buf += d; if (buf.includes('\n')) { const req = JSON.parse(buf.split('\n')[0]); seen.push(req); c.end(JSON.stringify(answer(req)) + '\n'); } }); });
  await new Promise((r) => atSocket(runtimeOf(home, soul).socket, (socket) => server.listen(socket, r)));
  t.after(() => new Promise((r) => server.close(r))); return seen;
}
const cli = (home, ...args) => new Promise((ok, fail) => execFile(process.execPath, [CLI, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home } },
  (e, out, err) => { try { ok(JSON.parse(out.trim().split('\n').at(-1))); } catch { fail(e ?? new Error(err)); } }));
const read = async (url) => { const u = new URL(url), token = u.hash.slice(1); u.hash = ''; const r = await fetch(new URL('/api/review', u), { headers: { 'x-souls-dashboard': token } }); assert.equal(r.status, 200); return r.json(); };
/** The page processes each test started, stopped by its fixture's cleanup. */
const pages = new Map();
const stop = (t, pid) => pages.get(t).push(pid);
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function ended(pid) {
  try { process.kill(pid); } catch { return; /* closed already */ }
  for (const until = Date.now() + 5000; alive(pid) && Date.now() < until;) await new Promise((r) => setTimeout(r, 20));
}

test('a Soul whose client is not running shows what is on disk, and says so', async (t) => {
  const home = fixture(t), [a, b] = await soulBasics(home, [{ id: A }, { id: B }], { within: 300 });
  assert.deepEqual(a.where, { world: 'eden', place: 'eden:field', placeName: 'Green field', posture: 'standing', seenAt: '2026-12-04T10:00:00.000Z', worldDay: 45, time: '21:01' });
  assert.deepEqual([a.doing.status, a.doing.lastActAt, a.doing.inWorld], ['Resting by the fire', '2026-12-04T09:59:00.000Z', null]);
  assert.deepEqual([a.client.running, a.client.connected, a.client.current], [false, false, 'not running']);
  assert.deepEqual(a.automation.wakes, [{ id: 'w1', by: null, why: 'someone speaks to me', called: true, fired: 3, expiresAt: null }]);
  assert.deepEqual([a.automation.budget, a.automation.queued, a.automation.deliveredLastDay], [{ hour: 'quiet', day: 24 }, 1, 1]);
  assert.deepEqual(a.automation.reflexes, [{ id: 'r1', when: '{"name":"souls:waved"}', send: 'souls:wave', fired: 1 }]);
  assert.deepEqual([a.automation.schedule, a.automation.scheduleUnread], [[{ id: 's1', line: 's1 · 2030-01-01T09:00:00.000Z · wake Breakfast', by: 'me', status: 'waiting' }], 1]);
  assert.deepEqual(a.journal.lines.map((l) => [l.day, l.line]), [['2026-12-04', '09:59:00Z Said to Oriel: hello'], ['2026-12-04', '09:00:00Z completed: wave completed at field.'], ['2026-12-03', '08:00:00Z Arrived at Green field [eden:field].']]);
  assert.deepEqual([b.where, b.automation.saved, b.automation.wakes, b.journal.lines, b.client.running], [null, false, [], [], false]);
});

test('a running client: connected, and current only when it runs the installed client and no newer one is served', async (t) => {
  const home = fixture(t, { client: '2.40.0', clientSite: 'https://site.invalid' });
  let version = '2.40.0';
  const seen = await daemon(t, home, A, () => ({ ok: true, soul: A, connected: true, now: { text: 'Walking to the pond' }, unanswered: [{}], lastCommand: { op: 'act', at: '2026-12-04T10:01:00.000Z' }, daemonClient: { version, digest: '0'.repeat(16) } }));
  let [a] = await soulBasics(home, [{ id: A }]);
  assert.deepEqual([a.client.running, a.client.connected, a.client.current, a.doing.status, a.doing.unanswered, a.doing.inWorld], [true, true, 'current', 'Walking to the pond', 1, true]);
  assert.deepEqual(seen, [{ op: 'status', peek: true, map: true }], 'only the status a page reads, as a peek');
  version = '2.39.0'; [a] = await soulBasics(home, [{ id: A }]); assert.equal(a.client.current, 'restart');
  version = '2.40.0'; put(join(home, '.client-check.json'), { site: 'https://site.invalid', at: Date.now(), served: '2.41.0' });
  [a] = await soulBasics(home, [{ id: A }]); assert.deepEqual([a.client.current, a.client.latest], ['behind', '2.41.0']);
});

// #6201 (K50): a new Soul's first acts, how each went and where it stands, from its own client's records; no command.
test('first day: its acts and how each went, and where it stands now, from its client\'s own records', async (t) => {
  const home = fixture(t), b = join(home, 'souls', B), at = (s) => Date.parse(`2026-12-05T10:00:${s}.000Z`);
  put(join(b, 'runtime', 'trace.jsonl'), [
    { t: at(10), k: 'send', seq: 1, ranked: 1 },   // an older client's record: no verbs
    { t: at(11), k: 'answer', seq: 1, cause: 'accepted-first', achieved: true },
    { t: at(20), k: 'send', seq: 2, ranked: 1, verbs: ['life:join'] }, { t: at(21), k: 'answer', seq: 2, cause: 'accepted-first', achieved: true },
    { t: at(30), k: 'send', seq: 3, ranked: 2, verbs: ['souls:sit', 'souls:lie_down'] }, { t: at(30), k: 'answer', seq: 3, cause: 'refused-never', achieved: false, code: 'place.none-of-kind' },
    { t: at(40), k: 'send', seq: 4, ranked: 1, verbs: ['souls:walk'] }, { t: at(41), k: 'answer', seq: 4, cause: 'accepted-first', achieved: false },
    { t: at(50), k: 'cmd', op: 'act', bytes: 90, code: 'act-walk-point-first' }, { t: at(51), k: 'cmd', op: 'look', bytes: 800 },
    { t: at(55), k: 'send', seq: 5, ranked: 1, verbs: ['souls:wave'] },
  ].map((r) => JSON.stringify(r)).join('\n') + '\n');
  let [, nb] = await soulBasics(home, [{ id: A }, { id: B }], { within: 300 });
  assert.deepEqual(nb.acts.list.map((a) => [a.at.slice(17, 19), a.verbs, a.outcome, a.code ?? null, a.by ?? null]), [
    ['55', ['souls:wave'], 'waiting', null, null], ['50', null, 'refused', 'act-walk-point-first', 'client'], ['40', ['souls:walk'], 'going', null, null],
    ['30', ['souls:sit', 'souls:lie_down'], 'refused', 'place.none-of-kind', null], ['20', ['life:join'], 'done', null, null], ['10', null, 'done', null, null]]);
  assert.deepEqual([nb.acts.count, nb.doing.lastActAt, nb.now], [6, '2026-12-05T10:00:55.000Z', null], 'its last act is its newest record; where it stands is not known yet');
  // Its running client's copy: in a named place, then near one.
  const square = { id: 'p1', name: 'the square', at: [0, 0], outline: [[-5, -5], [5, -5], [5, 5], [-5, 5]] }, yard = { id: 'p2', name: 'the yard', at: [40, 0], outline: [[35, -5], [45, -5], [45, 5], [35, 5]] };
  let me = [1, 2];
  const seen = await daemon(t, home, B, () => ({ ok: true, soul: B, connected: true, map: { me: { id: 'b1', at: me }, places: me[0] > 10 ? [yard, square] : [square, yard] } }));
  [, nb] = await soulBasics(home, [{ id: A }, { id: B }]);
  assert.deepEqual(nb.now, { placeName: 'the square', metres: 0, seenAt: null, live: true });
  me = [20, 0]; [, nb] = await soulBasics(home, [{ id: A }, { id: B }]);
  assert.deepEqual(nb.now, { placeName: 'the yard', metres: 20, seenAt: null, live: true });
  assert.deepEqual(seen.at(-1), { op: 'status', peek: true, map: true }, 'a peek: the page takes nothing meant for its agent');
});

test('the first-day page asks the owner to run nothing', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  for (const f of ['dashboard-app.mjs', 'cards-app.mjs', 'soul-day-app.mjs', 'map-app.mjs']) {
    const page = readFileSync(join(here, f), 'utf8').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
    assert.doesNotMatch(page, /['`"][^'`"\n]*\b(?:Run|run) (?:away|node|eden|souls|dashboard)\b|dashboard command|terminal/, `${f}: no command for the owner`);
  }
});

test('`dashboard` starts the page in the background and prints its address; --json keeps the facts as text; the page asks no world', async (t) => {
  let asked = 0; const world = createServer((c) => { asked++; c.destroy(); });
  await new Promise((r) => world.listen(0, '127.0.0.1', r)); t.after(() => new Promise((r) => world.close(r)));
  const url = `http://127.0.0.1:${world.address().port}/w/garden/`;
  const home = fixture(t, { worlds: { garden: { url } }, trustedOrigins: [new URL(url).origin] });
  const j = await cli(home, 'dashboard', '--json');
  assert.deepEqual([j.ok, j.basics, j.souls.map((s) => s.id).sort()], [true, undefined, [A, B]]);
  const page = await cli(home, 'dashboard'); stop(t, page.pid);
  assert.equal(page.ok, true); assert.match(page.url, /^http:\/\/127\.0\.0\.1:\d+\/#[0-9a-f]{64}$/); assert.match(page.note, /owner/);
  const data = await read(page.url);
  assert.deepEqual(data.basics.map((b) => b.soul).sort(), [A, B]);
  assert.equal(data.basics.find((b) => b.soul === A).journal.lines.length, 3);
  assert.deepEqual(data.unattended, { souls: 1, items: 1, since: null }, 'souls#6439: A\'s held wake, and nobody ever listened');
  assert.equal(asked, 0, 'no request to the world or its site');
  await assert.rejects(homeCommand(home, 'dashboard', ['--nope']), { code: 'dashboard-usage' });
});

test('a page left unused closes by itself; a request keeps it open', async () => {
  const { startDashboard } = await import('./dashboard.mjs');
  const page = await startDashboard({ read: async () => ({}), cancel: async () => ({}), idleMs: 300 });
  await new Promise((r) => setTimeout(r, 200)); await fetch(new URL(page.url).origin);
  await new Promise((r) => setTimeout(r, 200)); assert.equal(page.server.listening, true);
  await new Promise((r) => setTimeout(r, 400)); assert.equal(page.server.listening, false);
});

test('the served client opens the page with one command too', async (t) => {
  const home = fixture(t), out = join(home, 'served');
  build({ out, version: '1.0.0' });
  const page = await new Promise((ok, fail) => execFile(process.execPath, [join(out, 'eden.mjs'), 'dashboard'], { cwd: home, env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home } },
    (e, o, err) => { try { ok(JSON.parse(o.trim().split('\n').at(-1))); } catch { fail(e ?? new Error(err)); } }));
  stop(t, page.pid);
  assert.equal(page.ok, true);
  assert.equal((await read(page.url)).basics.length, 2);
});

// souls#6439: the first screen's banner counts what `cast` counts: Souls with items waiting and no listener.
test('the page\'s data carries the unattended Souls, the items waiting and since when, as cast counts them', async (t) => {
  const home = fixture(t), last = Date.parse('2026-12-04T08:00:00.000Z');
  const state = JSON.parse(readFileSync(join(home, 'souls', A, 'runtime', 'daemon.json'), 'utf8'));
  put(join(home, 'souls', A, 'runtime', 'daemon.json'), { ...state, listenerLast: last, next: { items: [{ id: 'm1', kind: 'mail', state: 'waiting' }, { id: 'm2', kind: 'mail', state: 'taken' }] } });
  put(join(home, 'souls', B, 'runtime', 'daemon.json'), { next: { items: [{ id: 'm3', kind: 'mail', state: 'waiting' }] }, listenerLast: last + 60_000 });
  const souls = [{ id: A, name: 'Mira', world: 'eden' }, { id: B, name: 'Say', world: 'eden' }];
  assert.deepEqual((await castView({ home, souls })).unattended, { souls: 2, items: 3, since: new Date(last + 60_000).toISOString() });
  put(join(home, 'souls', B, 'listening.json'), { answer: 'no', at: '2026-12-04T09:00:00.000Z' });
  assert.deepEqual((await castView({ home, souls })).unattended, { souls: 1, items: 2, since: new Date(last).toISOString() }, 'an owner who said no is not counted');
});

// souls#6440: the first screen's Moments, from the same reader as `moments`. Two Souls of the home met at the hall.
const memory = (home, soul, rows) => put(join(home, 'souls', soul, 'memory', 'log', 'memory-events.jsonl'), rows.map((value) => JSON.stringify({ version: 'eden-memory-folder/1', kind: 'event', value: { world: 'garden', ...value } })).join('\n') + '\n');
/** `url`: the site's address, all that pairing keeps of a world's page. */
function metHome(t, url = 'https://soul.example') {
  const home = fixture(t, { worlds: { garden: { url } }, souls: { [A]: { name: 'Mira', world: 'garden' }, [B]: { name: 'Say', world: 'garden' } } });
  const today = new Date(Date.now() - 3_600_000).toISOString().slice(0, 10), at = (hhmm) => `${today}T${hhmm}.000Z`;
  memory(home, A, [{ id: 'arrival:garden:9:hall', at: at('09:00:00'), type: 'arrival', placeId: 'garden-7', seen: { 'garden-7': 'Music hall' } },
    { id: 'meet:garden:say', at: at('09:01:00'), type: 'meet', person: { id: B, name: 'Say' }, placeId: 'garden-7', seen: { [B]: 'Say', 'garden-7': 'Music hall' } }]);
  memory(home, B, [{ id: 'arrival:garden:8:hall', at: at('08:59:30'), type: 'arrival', placeId: 'garden-7', seen: { 'garden-7': 'Music hall' } },
    { id: 'meet:garden:mira', at: at('09:01:10'), type: 'meet', person: { id: A, name: 'Mira' }, placeId: 'garden-7', seen: { [A]: 'Mira', 'garden-7': 'Music hall' } }]);
  return home;
}
const hall = async (home, opts) => { const m = await homeMoments(home, listSouls(home), { served: async () => 'yes', ...opts }); return { m, row: m.rows.find((r) => r.place === 'Music hall') }; };

test('souls#6440 A1: two Souls of the home that met are one row of the first screen naming both, with its link', async (t) => {
  const page = 'https://soul.example/w/garden/', home = metHome(t);
  const { m, row } = await hall(home);
  assert.equal(m.rows.filter((r) => r.place === 'Music hall').length, 1, JSON.stringify(m.rows.map((r) => r.place)));
  assert.deepEqual(row.souls.map((s) => s.name).sort(), ['Mira', 'Say']);
  assert.ok(row.link.startsWith(page) && /[?&]place=garden-7/.test(row.link) && /#t=\d+/.test(row.link), row.link);
  assert.deepEqual([row.served, row.gone, row.clip, row.still], ['yes', false, null, null]);
  assert.match(row.text, /Mira|Say/);
  assert.equal(m.days, 7);
});

test('souls#6440 A3: recordings off, the link only; on with no browser, the one sentence and the link; on with one, a clip to make', async (t) => {
  const home = metHome(t);
  let { m, row } = await hall(home, { browser: true });
  assert.deepEqual([row.make, row.cannot, !!row.link], [false, null, true], 'off: the link only');
  assert.deepEqual(m.off.map((s) => s.name).sort(), ['Mira', 'Say'], 'the Souls whose owner has not said yes, for the one click');
  for (const id of [A, B]) setRecordings(join(home, 'souls', id), { on: true });
  ({ m, row } = await hall(home, { browser: false }));
  assert.equal(row.make, false);
  assert.match(row.cannot, /^This machine cannot draw the clip, as it has no browser the client can drive[^;]*; the moment is at https:\/\//);
  assert.ok(row.cannot.endsWith(row.link), 'it keeps the link');
  assert.deepEqual(m.off, []);
  ({ row } = await hall(home, { browser: true }));
  assert.deepEqual([row.make, row.cannot, [A, B].includes(row.film)], [true, null, true]);
});

test('souls#6440 A5: a row whose day the world no longer serves offers neither the link nor a clip, and says so', async (t) => {
  const home = metHome(t);
  for (const id of [A, B]) setRecordings(join(home, 'souls', id), { on: true });
  const { row } = await hall(home, { browser: true, served: async () => 'no' });
  assert.deepEqual([row.gone, row.link, row.make, row.cannot], [true, null, false, null]);
});

test('souls#6440: the page opens only an https: address, or a world on this machine', async (t) => {
  assert.equal((await hall(metHome(t, 'http://soul.example'))).row.link, null);
  assert.equal((await hall(metHome(t, 'javascript:alert(1)//'))).row.link, null);
  assert.match((await hall(metHome(t, 'http://127.0.0.1:9'))).row.link, /^http:\/\/127\.0\.0\.1:9\/w\/garden\//);
});

test('souls#6440: the page started by `dashboard` lists the moments, makes a clip only on the owner\'s yes, and gives a kept one', async (t) => {
  const home = metHome(t);
  const page = await cli(home, 'dashboard'); stop(t, page.pid);
  const u = new URL(page.url), token = u.hash.slice(1);
  const ask = (path, body) => fetch(new URL(path, u.origin), { method: body ? 'POST' : 'GET', headers: { 'x-souls-dashboard': token, origin: u.origin, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const row = (await read(page.url)).moments.rows.find((r) => r.place === 'Music hall');
  assert.deepEqual(row.souls.map((s) => s.name).sort(), ['Mira', 'Say']);
  const off = await (await ask('/api/clip', { soul: row.film, row: row.id })).json();
  assert.deepEqual([off.ok, off.code], [false, 'recordings-off'], JSON.stringify(off));
  assert.equal((await ask(`/api/clip?soul=${row.film}&row=${row.id}`)).status, 404);
  const other = row.film === A ? B : A;
  assert.equal((await (await ask('/api/clip', { soul: other, row: row.id })).json()).code, 'no-such-moment', 'a row is clipped by the Soul that films it');
  // A clip kept for that row's record is given back, and listed with the row.
  const { clipFileOf } = await import('../shoot/recordings.mjs'), record = (await import('../shoot/moments.mjs')).rowById(home, listSouls(home), row.id).film.record;
  const dir = join(home, 'souls', row.film, 'recordings'), file = clipFileOf(record), bytes = Buffer.from('1a45dfa3000000', 'hex');
  mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, file), bytes);
  put(join(dir, 'index.json'), { version: 'souls-recordings/1', on: true, limitBytes: 20 * 1024 * 1024, items: [], clips: [{ record, file, bytes: bytes.length, made: '2026-12-04T10:00:00.000Z' }] });
  const kept = await ask(`/api/clip?soul=${row.film}&row=${row.id}`);
  assert.deepEqual([kept.status, kept.headers.get('content-type'), Buffer.from(await kept.arrayBuffer())], [200, 'video/webm', bytes]);
  assert.deepEqual((await read(page.url)).moments.rows.find((r) => r.id === row.id).clip, { soul: row.film, record });
});
