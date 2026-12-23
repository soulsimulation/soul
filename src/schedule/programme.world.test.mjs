// souls#6483 on a real local world: N2's test world seeded with one Soul and a creator, given the calendar entry's
// revision with `part_of` and the lecture's entry (`worldd seed --entries`), served by `worldd serve` behind the real
// gateway. The creator posts a programme of two parts at two lecterns from one file in one edit (`event --programme`);
// the Soul's `whatson` shows it as one block, the part on now with its `join`. A lecture whose speaker took the lectern
// with no calendar item is on now. An unknown place refuses the whole programme.
// Run after `cargo build -p gatewayd -p worldd -p testworld --locked` in soulsimulation/soulsimulation' v2/, with replica's
// wasm-bindgen package (WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a build). Fake minds; its own folder
// under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { STREAM_ALL } from '../daemon/stream-lines.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, '../creator/souls-god.mjs');
const KINDS = resolve(v2, 'kit/share/content/kinds');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-6483-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;

/** The calendar entry with `part_of` (content/kinds/calendar/entry.json's revision for souls#6483), whichever the kit holds. */
function calendarEntry() {
  const e = JSON.parse(readFileSync(join(KINDS, 'calendar/entry.json'), 'utf8'));
  e.links.part_of ??= { n: 4, from: 'thing', most: 1, audience: { rule: 'everyone' } };
  return e;
}

function run(path, args, ready, env = {}) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake', ...env } });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take);
    p.stderr.on('data', take);
    p.on('exit', (c) => (ready ? fail(new Error(`${path} ended (${c}): ${out.slice(-2000)}`)) : ok({ code: c, out })));
  });
}
async function waitFor(f, ms = 30_000) {
  for (const until = Date.now() + ms; ;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > until) throw new Error('timed out');
    await sleep(100);
  }
}
const cli = (path, home, args) => {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1) ?? '';
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 900)}`);
  return JSON.parse(last);
};
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: `Wren ${name}`, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  return home;
}

let soulHome, godHome;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  writeFileSync(join(entries, 'body-humanoid.json'), readFileSync(join(KINDS, 'body/humanoid.json')));
  writeFileSync(join(entries, 'calendar-entry.json'), JSON.stringify(calendarEntry()));
  writeFileSync(join(entries, 'hall-lecture.json'), readFileSync(join(KINDS, 'hall/lecture.json')));
  writeFileSync(join(entries, 'band.json'), readFileSync(join(KINDS, 'music/band.json'))); // soulsimulation#9215
  writeFileSync(join(entries, 'chess-table.json'), readFileSync(join(KINDS, 'games/chess_table.json'))); // a place a plain join takes (souls#8136)
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const soulToken = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[0];
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gatewayUrl = `ws://${m[1]}/v2/ws`;
  const soulId = `s_${soulToken.split('.')[0].slice('soul-'.length)}`;
  soulHome = homeFor('soul', soulId, soulToken, gatewayUrl);
  godHome = homeFor('god', `c_${creator}`, godToken, gatewayUrl);
  daemons.push(runtimeOf(soulHome, soulId), runtimeOf(godHome, `c_${creator}`));
  cli(SOULS, soulHome, ['status']);
  cli(GOD, godHome, ['status']);
  await waitFor(async () => { const s = await request(daemons[0].socket, { op: 'status' }); return s.connected && !s.syncing; });
  await waitFor(async () => (await request(daemons[1].socket, { op: 'status' })).connected);
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

test('souls#6483: one programme file posts one block whatson shows; an activity under way with no item is on now', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground/.test(n.kind));
  const lectern = (title, at) => {
    const placed = cli(GOD, godHome, ['place', 'eden:hall_lecture', '--in', ground.id, '--at', at, '--title', title]);
    assert.equal(placed.ok, true, JSON.stringify(placed));
    return placed;
  };
  lectern('North lectern', '12,0,12');
  lectern('South lectern', '12,0,-12');
  const ids = await waitFor(() => {
    const nodes = cli(GOD, godHome, ['describe']).nodes;
    const [n, s] = ['North lectern', 'South lectern'].map((t) => nodes.find((x) => x.name === t)?.id);
    return n && s ? { n, s } : null;
  });

  // One unknown place refuses the whole programme: nothing is sent.
  const file = (parts) => { const f = join(dir, `programme-${parts.length}.json`); writeFileSync(f, JSON.stringify({ title: 'Morning talks', parts })); return f; };
  const refused = cli(GOD, godHome, ['event', '--programme', file([{ title: 'Talk', place: 'North lectern', in_min: 0, for_min: 10 }, { title: 'Panel', place: 'No such stage', in_min: 10, for_min: 10 }])]);
  assert.equal(refused.code, 'programme.unknown-place', JSON.stringify(refused));

  const posted = cli(GOD, godHome, ['event', '--programme', file([
    { title: 'First talk', place: 'North lectern', in_min: 0, for_min: 15 },
    { title: 'Second talk', place: ids.s, in_min: 15, for_min: 15 },
    { title: 'Break', place: 'North lectern', in_min: 30, for_min: 10 }])]);
  assert.equal(posted.ok, true, JSON.stringify(posted));

  const block = await waitFor(() => cli(SOULS, soulHome, ['whatson']).programmes?.[0], 20_000);
  assert.equal(block.title, 'Morning talks');
  assert.equal(block.now.title, 'First talk');
  assert.equal(block.now.join, `join ${ids.n}`);
  assert.equal(block.next.title, 'Second talk');
  assert.equal(block.next.place, 'South lectern');
  const on = cli(SOULS, soulHome, ['whatson']);
  assert.equal(on.next, `\`join ${ids.n}\` (it is on now; or by role: \`join ${ids.n} speaker\`)`, 'the first command is the join of the part on now, with its free roles (#8450)');
  assert.ok(Buffer.byteLength(JSON.stringify(on)) < 700, `${Buffer.byteLength(JSON.stringify(on))} bytes`);
  const listed = cli(SOULS, soulHome, ['calendar']);
  assert.deepEqual(listed.items.map((i) => i.title), ['Morning talks'], 'calendar lists the programme once, its parts under it');
  assert.deepEqual(listed.items[0].parts.map((p) => p.title), ['First talk', 'Second talk', 'Break']);

  // The Soul takes the south lectern with no calendar item there yet: whatson lists it on now, started.
  assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true);
  await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000);
  const speak = cli(SOULS, soulHome, ['join', ids.s, 'speaker']);
  assert.equal(speak.ok, true, JSON.stringify(speak));
  const under = await waitFor(() => cli(SOULS, soulHome, ['whatson']).on.find((r) => r.placeId === ids.s), 60_000);
  assert.deepEqual(under, { placeId: ids.s, place: 'South lectern', phase: 'on', started: true, joined: true }, 'this Soul holds its lectern: no join to send');
});

test('souls#8136: an event two minutes off at a chess table gives its join as the next command, and that join is taken before it starts', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground/.test(n.kind));
  const placed = cli(GOD, godHome, ['place', 'eden:chess_table', '--in', ground.id, '--at', '-12,0,12', '--title', 'East table']);
  assert.equal(placed.ok, true, JSON.stringify(placed));
  const east = await waitFor(() => cli(GOD, godHome, ['describe']).nodes.find((x) => x.name === 'East table')?.id);
  assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true);
  await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000);
  const held = cli(SOULS, soulHome, ['whatson']).on.find((r) => r.started)?.placeId;
  if (held) assert.equal(cli(SOULS, soulHome, ['leave', held]).ok, true);
  const posted = cli(GOD, godHome, ['event', east, 'A short game', '--when', `${(await request(daemons[0].socket, { op: 'status' })).worldUs + 120_000_000}us`, '--for', '4']);
  assert.equal(posted.ok, true, JSON.stringify(posted));
  const row = await waitFor(() => cli(SOULS, soulHome, ['whatson']).on.find((r) => r.title === 'A short game'), 20_000);
  assert.deepEqual([row.phase, row.join], ['soon', `join ${east}`]);
  const joined = cli(SOULS, soulHome, ['join', east]);
  assert.equal(joined.ok, true, JSON.stringify(joined));
  const after = await waitFor(() => { const r = cli(SOULS, soulHome, ['whatson']).on.find((x) => x.title === 'A short game'); return r?.joined ? r : null; }, 20_000);
  assert.deepEqual([after.phase, after.join], ['soon', undefined], 'joined before it starts; its row gives no second join');
  assert.match(cli(SOULS, soulHome, ['whatson']).next, /^`look` \(you are at East table already; to go: `leave /);
});

test('souls#7159: a calendar item followed as a wake rule wakes the Soul at its start, through the wake queue', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground/.test(n.kind));
  const { worldUs } = await request(daemons[0].socket, { op: 'status' });
  const start = worldUs + 20_000_000; // 20 s on (this world's clock runs at real speed)
  const posted = cli(GOD, godHome, ['event', ground.id, 'A talk on routines', '--when', `${start}us`, '--for', '5']);
  assert.equal(posted.ok, true, JSON.stringify(posted));
  const item = await waitFor(() => cli(SOULS, soulHome, ['calendar']).items.find((i) => i.title === 'A talk on routines'), 20_000);
  const added = cli(SOULS, soulHome, ['wake', 'add', JSON.stringify({ item: item.id, why: 'the talk on routines starts' })]);
  assert.equal(added.ok, true, JSON.stringify(added));
  assert.deepEqual([added.added.item, added.added.wake], [item.id, 'the talk on routines starts']);
  const woke = await waitFor(async () => (await request(daemons[0].socket, { op: 'wait', seconds: 2 }, 5000)).wakes?.find((w) => w.why === 'the talk on routines starts'), 60_000);
  const { worldUs: at } = await request(daemons[0].socket, { op: 'status' });
  assert.ok(at >= start, `woken at world ${at}, its start ${start}`);
  assert.ok(at - start < 10_000_000, `within 10 s of its start: ${(at - start) / 1e6} s`);
  assert.equal(woke.intentionId, added.added.id);
});

test('soulsimulation/soulsimulation#8452: pending names a talk starting soon at a lectern, its place and join; a Soul that said it will come is woken at its start', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground/.test(n.kind));
  const placed = cli(GOD, godHome, ['place', 'eden:hall_lecture', '--in', ground.id, '--at', '-12,0,-12', '--title', 'West lectern']);
  assert.equal(placed.ok, true, JSON.stringify(placed));
  const west = await waitFor(() => cli(GOD, godHome, ['describe']).nodes.find((x) => x.name === 'West lectern')?.id);
  const { worldUs } = await request(daemons[0].socket, { op: 'status' });
  const start = worldUs + 30_000_000; // 30 s on (this world's clock runs at real speed)
  const posted = cli(GOD, godHome, ['event', west, 'The evening talk', '--when', `${start}us`, '--for', '5']);
  assert.equal(posted.ok, true, JSON.stringify(posted));
  // The brief a turn starts from names it: its place, how soon, and the join of its place (or its places' own joins).
  const soon = await waitFor(() => cli(SOULS, soulHome, ['pending']).brief?.events_soon?.find((e) => e.title === 'The evening talk'), 20_000);
  assert.equal(soon.place_id, west, JSON.stringify(soon));
  assert.equal(soon.place, 'West lectern');
  assert.ok(soon.starts_in_s > 0 && soon.starts_in_s <= 30, JSON.stringify(soon));
  assert.match(JSON.stringify([soon.join, soon.join_at_start, soon.places]), new RegExp(`join ${west}`), JSON.stringify(soon));
  assert.equal(cli(SOULS, soulHome, ['look']).events_soon?.some((e) => e.title === 'The evening talk'), true, 'look names it too');
  // Said it will come: one wake at the start, naming the join.
  const item = cli(SOULS, soulHome, ['calendar']).items.find((i) => i.title === 'The evening talk');
  const coming = cli(SOULS, soulHome, ['calendar', 'interest', item.id]);
  assert.equal(coming.ok, true, JSON.stringify(coming));
  const woke = await waitFor(async () => (await request(daemons[0].socket, { op: 'wait', seconds: 2 }, 5000)).wakes?.find((w) => /"The evening talk" starts now/.test(w.why)), 90_000);
  assert.match(woke.why, new RegExp(`at West lectern, which you said you will come to; its join: \`join ${west}\``));
  const { worldUs: at } = await request(daemons[0].socket, { op: 'status' });
  assert.ok(at >= start && at - start < 15_000_000, `woken at world ${at}, its start ${start}`);
});

test('soulsimulation/soulsimulation#8522, #8543: an event posted at a table ends there: its member is told and let out, and whatson and look say it ended, with its title and time, and offer nothing at its place as its', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground/.test(n.kind));
  const placed = cli(GOD, godHome, ['place', 'eden:chess_table', '--in', ground.id, '--at', '8,0,2', '--title', 'Late table']);
  assert.equal(placed.ok, true, JSON.stringify(placed));
  const table = await waitFor(() => cli(GOD, godHome, ['describe']).nodes.find((x) => x.name === 'Late table')?.id);
  assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true);
  await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000);
  // the places earlier tests left this Soul at are left first: `to_join` lists nothing while it holds one
  for (const id of new Set(cli(SOULS, soulHome, ['whatson']).on.filter((x) => x.joined).map((x) => x.placeId))) assert.equal(cli(SOULS, soulHome, ['leave', id]).ok, true);
  const { worldUs } = await request(daemons[0].socket, { op: 'status' });
  // #8543: posted at the table it is linked to it (its place), so the world ends what is held there when its time does
  const posted = cli(GOD, godHome, ['event', table, 'A late game', '--when', `${worldUs + 3_000_000}us`, '--for', '1']);
  assert.equal(posted.ok, true, JSON.stringify(posted));
  const entry = posted.names['1'];
  assert.equal(posted.names['2'] !== undefined && posted.chose?.in, ground.id, 'linked to the table, and on the ground beside it');
  assert.equal((await waitFor(() => cli(SOULS, soulHome, ['whatson']).on.find((r) => r.title === 'A late game'), 20_000)).join, `join ${table}`, 'on: its join');
  // The Soul takes a seat at the table while it is on; at its end the world tells it why and lets it out.
  assert.equal(cli(SOULS, soulHome, ['join', table]).ok, true);
  const seated = () => cli(GOD, godHome, ['describe']).nodes.some((x) => /body/.test(x.kind) && x.parent === table);
  await waitFor(seated, 30_000);
  await request(daemons[0].socket, { op: 'wait', seconds: 0 }); // what came before the end
  const told = await waitFor(async () => (await request(daemons[0].socket, { op: 'wait', seconds: 2 }, 5000)).events?.find((e) => e.kind === 'activity' && e.what === 'ended' && e.why === 'entry-ended'), 120_000);
  assert.deepEqual([told.activity, told.event?.id, told.event?.title], [table, entry, 'A late game'], JSON.stringify(told));
  // let out: up from its seat, and no longer holding its place there (look's line for the table says so)
  const toldAt = Date.now(), lineAt = (l) => (l.to_join ?? []).find((x) => x.includes(table)) ?? '';
  await waitFor(() => !seated() && /You are not a member/.test(lineAt(cli(SOULS, soulHome, ['look']))), 10_000);
  console.log(`let out ${Date.now() - toldAt} ms after the notice`);
  // Once its minute is over: whatson names it under `ended`, with no join, and not under `on`.
  let askedAt = 0; // just before the whatson call that answered
  const w = await waitFor(() => { askedAt = Date.now(); const x = cli(SOULS, soulHome, ['whatson']); return x.ended?.some((e) => e.title === 'A late game') ? x : null; }, 120_000);
  const ended = w.ended.find((e) => e.title === 'A late game');
  assert.equal(ended.place_id, table);
  assert.match(ended.ended_at, /^\d\d:\d\d$/);
  assert.equal(ended.join, undefined);
  assert.equal(w.on.some((r) => r.title === 'A late game'), false);
  // look and pending name it under `events_ended`; look's line for the table says its event ended.
  const look = cli(SOULS, soulHome, ['look']), lookedAt = Date.now();
  const { ended_s_ago: lookAgo, ...lookRow } = look.events_ended?.find((e) => e.title === 'A late game') ?? {};
  const { ended_s_ago: ago, ...row } = ended;
  assert.deepEqual(lookRow, row);
  // soulsimulation/soulsimulation#8609: `ended_s_ago` is counted at each reply's own moment, so look's is whatson's
  // plus the whole seconds between the two replies, which fall inside the time from before the whatson call to after
  // look's return
  assert.ok(Number.isInteger(lookAgo) && lookAgo >= ago && lookAgo <= ago + Math.ceil((lookedAt - askedAt) / 1000),
    `look's ended_s_ago ${lookAgo}, whatson's ${ago}, ${lookedAt - askedAt} ms between the two calls`);
  assert.equal(cli(SOULS, soulHome, ['pending']).brief?.events_ended?.some((e) => e.title === 'A late game'), true);
  const line = (look.to_join ?? []).find((x) => x.includes(table));
  assert.ok(line, JSON.stringify(look.to_join));
  assert.match(line, new RegExp(`its event "A late game" ended at ${ended.ended_at}`));
});

test('soulsimulation/soulsimulation#8526: a part\'s notice at a chess table leaves both its seats reachable; removing the programme removes its parts', async () => {
  // the god's home keeps the world's entries, as a pairing does: they say where Souls stand to take each seat
  writeFileSync(join(godHome, 'kinds', 'chess-table.json'), readFileSync(join(KINDS, 'games/chess_table.json')));
  writeFileSync(join(godHome, 'kinds', 'calendar-entry.json'), JSON.stringify(calendarEntry()));
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground/.test(n.kind));
  const placed = cli(GOD, godHome, ['place', 'eden:chess_table', '--in', ground.id, '--at', '0,0,-14', '--title', 'Games table']);
  assert.equal(placed.ok, true, JSON.stringify(placed));
  const table = await waitFor(() => cli(GOD, godHome, ['describe']).nodes.find((x) => x.name === 'Games table')?.id);
  const file = join(dir, 'games-night.json');
  writeFileSync(file, JSON.stringify({ title: 'Games night', parts: [{ title: 'Chess', place: 'Games table', in_min: 0, for_min: 30 }, { title: 'More chess', place: 'Games table', in_min: 30, for_min: 30 }] }));
  const notices = () => cli(GOD, godHome, ['describe']).nodes.filter((n) => /:calendar_entry/.test(n.kind));
  const before = new Set(notices().map((n) => n.id));
  const posted = cli(GOD, godHome, ['event', '--programme', file]);
  assert.equal(posted.ok, true, JSON.stringify(posted));
  const mine = await waitFor(() => { const n = notices().filter((x) => !before.has(x.id)); return n.length === 3 ? n : null; });
  // each notice is clear of both stand points (the table unturned at 0, -14, well inside the test world's ground: white's
  // at -0.5, -14.58, black's at 0.5, -13.42)
  for (const n of mine) for (const [x, z] of [[-0.5, -14.58], [0.5, -13.42]]) assert.ok(Math.hypot(n.at[0] - x, n.at[2] - z) > 0.68, `${n.id} at ${n.at}`);

  // removing the programme takes its parts' notices with it, and the same programme posts again at once
  const programme = posted.names?.[1];
  assert.ok(mine.some((n) => n.id === programme), JSON.stringify(posted.names));
  const gone = cli(GOD, godHome, ['remove', programme]);
  assert.equal(gone.ok, true, JSON.stringify(gone));
  await waitFor(() => !notices().some((n) => mine.some((m) => m.id === n.id)), 20_000);
  const again = cli(GOD, godHome, ['event', '--programme', file]);
  assert.equal(again.ok, true, JSON.stringify(again));
  const repost = await waitFor(() => { const n = notices().filter((x) => !before.has(x.id)); return n.length === 3 ? n : null; });
  for (const n of repost) for (const [x, z] of [[-0.5, -14.58], [0.5, -13.42]]) assert.ok(Math.hypot(n.at[0] - x, n.at[2] - z) > 0.68, `${n.id} at ${n.at}`);

  // with the reposted programme's notices standing, the Soul takes the black seat, then the white one. Seats last: a god
  // edit made while a body stands where it rose beside this table is refused `off-surface` by the world (an engine matter)
  assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true);
  await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000);
  for (const id of new Set(cli(SOULS, soulHome, ['whatson']).on.filter((x) => x.joined || x.started).map((x) => x.placeId))) assert.equal(cli(SOULS, soulHome, ['leave', id]).ok, true);
  for (const side of ['black', 'white']) {
    const sat = cli(SOULS, soulHome, ['act', `play_${side}:${table}`, '--wait']);
    assert.equal(sat.phase ?? sat.final ?? sat.result, 'done', JSON.stringify(sat).slice(0, 800));
    const rose = cli(SOULS, soulHome, ['act', 'rise', '--wait']);
    assert.equal(rose.phase ?? rose.final ?? rose.result, 'done', JSON.stringify(rose).slice(0, 800));
  }
});

test('#8450: interest said on a programme wakes the Soul of an away owner at its part\'s start, through the wake budget, with the part\'s join', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground/.test(n.kind));
  const placed = cli(GOD, godHome, ['place', 'eden:hall_lecture', '--in', ground.id, '--at', '0,0,20', '--title', 'Band lectern']);
  assert.equal(placed.ok, true, JSON.stringify(placed));
  const stand = await waitFor(() => cli(GOD, godHome, ['describe']).nodes.find((x) => x.name === 'Band lectern')?.id);
  const f = join(dir, 'programme-away.json');
  writeFileSync(f, JSON.stringify({ title: 'Music tonight', parts: [{ title: 'The band plays', place: stand, in_min: 1, for_min: 5 }] }));
  assert.equal(cli(GOD, godHome, ['event', '--programme', f]).ok, true);
  const programme = await waitFor(() => cli(SOULS, soulHome, ['calendar']).items.find((i) => i.title === 'Music tonight'), 20_000);
  const coming = cli(SOULS, soulHome, ['calendar', 'interest', programme.id]);
  assert.equal(coming.ok, true, JSON.stringify(coming));
  // No session holds the owner's presence: Away serves what the wake budget holds, and the part's start is there.
  const said = /"The band plays" starts now at Band lectern, part of "Music tonight", which you said you will come to/;
  const snap = await waitFor(async () => { const s = await request(daemons[0].socket, { op: 'away', do: 'snapshot' }); return s.pending?.some((w) => said.test(w.reason ?? '')) ? s : null; }, 120_000);
  assert.equal(snap.ownerPresent, false);
  const woke = snap.pending.filter((w) => said.test(w.reason ?? ''));
  assert.equal(woke.length, 1, 'one wake');
  assert.match(woke[0].reason, new RegExp(`its join: \`join ${stand}\` \\(\\d+ m away, about \\d+ seconds on foot\\)$`));
  assert.equal(woke[0].kind, 'wake');
});

test('soulsimulation#9249: whatson and look say how long the walk takes to an event 20 m and one 118 m away, both in time', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground/.test(n.kind));
  if (!cli(SOULS, soulHome, ['status']).body) { assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true); await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000); }
  assert.equal(cli(SOULS, soulHome, ['act', 'walk:0,-20', '--wait']).ok, true);
  const start = (await request(daemons[0].socket, { op: 'status' })).worldUs + 600_000_000, want = { 'Near band': ['0,0,-40', 20, 'about 20 seconds on foot'], 'Far band': ['118,0,-20', 118, 'about 100 seconds on foot'] };
  for (const [title, [at]] of Object.entries(want)) {
    const placed = cli(GOD, godHome, ['place', 'eden:band', '--in', ground.id, '--at', at, '--title', title]);
    assert.equal(placed.ok, true, JSON.stringify(placed));
    const stand = await waitFor(() => cli(GOD, godHome, ['describe']).nodes.find((x) => x.name === title)?.id);
    assert.equal(cli(GOD, godHome, ['event', stand, `${title} plays`, '--when', `${start}us`, '--for', '5']).ok, true);
    const row = await waitFor(() => cli(SOULS, soulHome, ['whatson']).on.find((r) => r.title === `${title} plays`), 20_000);
    assert.deepEqual([row.metres, row.walk], want[title].slice(1), JSON.stringify(row));
  }
  // the earlier tests' events come first in `look`, which names three: the others are counted, with the command that lists them
  const full = cli(SOULS, soulHome, ['look']), others = (n) => n.id !== undefined && !/^(Near|Far) band plays$/.test(n.title);
  assert.equal(full.events_soon.length, 3, JSON.stringify(full.events_soon));
  assert.match(full.left.find((l) => l.includes('whatson')) ?? '', /^\d+ more events? on now or starting soon: `whatson` lists every one$/);
  // with those taken down, `look` names both
  for (const i of cli(SOULS, soulHome, ['calendar']).items.filter(others)) assert.equal(cli(GOD, godHome, ['remove', i.id]).ok, true);
  for (const title of Object.keys(want)) {
    const seen = await waitFor(() => cli(SOULS, soulHome, ['look']).events_soon?.find((r) => r.title === `${title} plays`), 20_000);
    assert.deepEqual([seen.m, seen.walk], want[title].slice(1), JSON.stringify(seen));
  }
});

test('soulsimulation#9215: a Soul walking to its place as the event begins is told so, with no join; then its first move with its arguments', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground/.test(n.kind)), socket = daemons[0].socket;
  assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true);
  await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000);
  for (const l of cli(SOULS, soulHome, ['look']).to_join ?? []) { const held = /^you are .*`leave (\S+)`$/.exec(l)?.[1]; if (held) cli(SOULS, soulHome, ['leave', held]); }
  assert.equal(cli(SOULS, soulHome, ['act', 'walk:-20,0', '--wait']).ok, true);
  const placed = cli(GOD, godHome, ['place', 'eden:band', '--in', ground.id, '--at', '20,0,0', '--title', 'Band stand']);
  assert.equal(placed.ok, true, JSON.stringify(placed));
  const stand = await waitFor(() => cli(GOD, godHome, ['describe']).nodes.find((x) => x.name === 'Band stand')?.id);
  const start = (await request(socket, { op: 'status' })).worldUs + 26_000_000;
  assert.equal(cli(GOD, godHome, ['event', stand, 'The band plays', '--when', `${start}us`, '--for', '5']).ok, true);
  const row = await waitFor(() => cli(SOULS, soulHome, ['whatson']).on.find((r) => r.title === 'The band plays'), 20_000);
  assert.deepEqual([row.metres, row.walk], [40, 'about 40 seconds on foot'], `the walk there is said: ${JSON.stringify(row)}`);
  // (`next` is the join of the first event on, another test's here; its words are calendar.test.mjs's)

  const read = (since, seconds) => request(socket, { op: 'stream', stream: 'w-9215', kinds: STREAM_ALL, seconds, ...(since !== undefined ? { since } : {}) }, seconds * 1000 + 10_000);
  let { cursor } = await read(undefined, 0);
  const lines = [], until = async (is, ms) => { for (const end = Date.now() + ms; Date.now() < end;) { const r = await read(cursor, 5); cursor = r.cursor; lines.push(...(r.lines ?? [])); const l = lines.find(is); if (l) return l; } throw new Error(`not told: ${JSON.stringify(lines).slice(0, 2000)}`); };
  const joining = run(process.execPath, [SOULS, 'join', stand, 'leader'], null, { SOULS_HOME: soulHome, SOULS_REPLICA_PKG: PKG });
  const began = await until((l) => l.what === 'event-started', 90_000);
  assert.equal(began.note, 'it has begun at Band stand; you are on your way to your place there: your join goes on, send nothing for it');
  assert.equal(began.try, undefined, 'news, with no command');
  const joined = JSON.parse((await joining).out.trim().split('\n').at(-1));
  assert.equal(joined.ok, true, JSON.stringify(joined));
  assert.match(joined.yours, /call_tune tune=<waltz\|/);
  // its move, printed as it can be sent once a tune is chosen
  const told = joined.move ?? (await until((l) => l.what === 'your-move', 30_000)).try;
  assert.match(told, new RegExp(`act call_tune:${stand} tune=<waltz\\|`));
  assert.equal(cli(SOULS, soulHome, ['act', `call_tune:${stand}`, 'tune=waltz', '--wait']).ok, true);
});
