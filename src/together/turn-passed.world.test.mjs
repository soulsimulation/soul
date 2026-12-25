// soulsimulation#9141 on a real local world: when a thing's turn passes (the link its entry names in `roles.now.floor`),
// every member is told whose turn it is now and why, in one note, and the new holder "your turn". Told is not woken (a
// wake costs an owner tokens): the note ends the `wait` of a member who can hold that turn, but not of the one whose own
// act passed it, nor of one who cannot hold it (the panel's moderator and audience): they read it at their next reading.
// Of one thing's turn only the newest unread note is kept, and none wakes a `next` listener. Four Souls at the card table
// (a card played, a leave, eight plays with the wakes counted), then at the panel table, whose turn is its floor (taken
// from another speaker, then left). Neither kind is named in the client's code.
// Run with a world: WORLDD, GATEWAYD and TESTWORLD naming its programs (`node v2/tools/dev/engine-build.mjs` in
// soulsimulation/soulsimulation, or the kit's). Fake minds; its own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { nameSaid } from '../soul/clean.mjs';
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

const dir = mkdtempSync(join(tmpdir(), 'souls-9141-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;
let folder;

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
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
    await sleep(200);
  }
}
const cli = (path, home, args) => {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1) ?? '';
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 900)}`);
  return JSON.parse(last);
};
/** Whether `s`'s own copy holds thing `id` with its places, so it can join there: `look` names only the nearest it has room for. */
const knows = async (s, id) => { const p = await request(s.rt.socket, { op: 'join', step: 'plan', activity: id }); return p.ok || p.code !== 'activity-missing'; };
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: `Wren ${name}`, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  return home;
}

/** soulsimulation#9210: the card table whose players draw their hand themselves after sitting in, whichever the kit holds. */
function drawing(e) {
  const f = e.forms, deals = (x) => x.change === 'create' && x.into === 'actor_hand';
  if (!f.sit_in.effects.some(deals)) return e;
  const [hand, cards] = [f.sit_in.effects.find(deals), f.sit_in.effects.find((x) => x.change === 'set' && x.field === 'cards')];
  Object.assign(f.sit_in, { needs: f.sit_in.needs.filter((n) => n.need !== 'hand' && n.field !== 'cards'), effects: f.sit_in.effects.filter((x) => x !== hand && x !== cards) });
  f.draw_a_hand = { who: { link: 'player' }, starts: 'act', needs: [{ need: 'hand', free: true, says: 'hands_full' }, { need: 'state', field: 'cards', at_least: 5, says: 'pack_short' }], steps: [], effects: [cards, hand] };
  const play = f.play_card;
  delete play.takes;
  play.needs = [...play.needs.filter((n) => !n.of), { need: 'hand', holds: hand.kind, says: 'hand_empty' }];
  for (const x of play.effects) if (x.from?.arg === 'hand') x.from = { held: hand.kind };
  return e;
}

let four, god;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  folder = join(dir, 'world');
  const entries = join(dir, 'entries');
  mkdirSync(entries);
  writeFileSync(join(entries, 'games-card_table.json'), JSON.stringify(drawing(JSON.parse(readFileSync(join(KINDS, 'games/card_table.json'), 'utf8')))));
  for (const f of ['body/humanoid.json', 'games/table_hand.json', 'hall/panel_table.json']) copyFileSync(join(KINDS, f), join(entries, f.replace('/', '-')));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '4', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gatewayUrl = `ws://${m[1]}/v2/ws`, idOf = (t) => `s_${t.split('.')[0].slice('soul-'.length)}`;
  four = tokens.map((t, i) => ({ name: 'abcd'[i], home: homeFor('abcd'[i], idOf(t), t, gatewayUrl), id: idOf(t) }));
  god = { home: homeFor('god', `c_${creator}`, godToken, gatewayUrl), id: `c_${creator}` };
  for (const s of [...four, god]) { s.rt = runtimeOf(s.home, s.id); daemons.push(s.rt); cli(s === god ? GOD : SOULS, s.home, ['status']); }
  for (const s of four) await waitFor(async () => { const r = await request(s.rt.socket, { op: 'status' }); return r.connected && !r.syncing; });
  await waitFor(async () => (await request(god.rt.socket, { op: 'status' })).connected);
  for (const s of four) {
    assert.equal(cli(SOULS, s.home, ['act', 'life:join']).ok, true);
    s.body = await waitFor(() => cli(SOULS, s.home, ['status']).body, 20_000);
  }
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

const place = async (kind, title, at) => {
  const ground = cli(GOD, god.home, ['describe']).nodes.find((n) => /:ground/.test(n.kind));
  assert.equal(cli(GOD, god.home, ['place', kind, '--in', ground.id, '--at', at, '--title', title]).ok, true);
  return waitFor(() => cli(GOD, god.home, ['describe']).nodes.find((x) => x.name === title)?.id);
};
const ok = (s, ...words) => { const r = cli(SOULS, s.home, words); assert.equal(r.ok, true, `${s.name} ${words.join(' ')}: ${JSON.stringify(r)}`); return r; };
const draw = (s, table) => { const said = ok(s, 'act', `draw_a_hand:${table}`, '--wait'); assert.ok(!said.next?.includes('draw_a_hand'), `a hand is held now: ${said.next}`); };
/** What `wait` shows `s` of a turn until one comes, at most `seconds`; every other event is read past. `woke`: it ended
 *  the wait by itself, which else ran to its time limit or ended for something else (the answer to its own act, a move
 *  of its own that opened). → {got, woke, ended} */
async function turnWait(s, seconds = 10) {
  const t0 = Date.now();
  for (const until = Date.now() + seconds * 1000; Date.now() < until;) {
    const a = await request(s.rt.socket, { op: 'wait', seconds: Math.max(0.1, (until - Date.now()) / 1000) }, seconds * 1000 + 10_000), got = a.events.filter((e) => e.kind === 'turn');
    const other = a.events.filter((e) => e.kind !== 'turn' && e.kind !== 'synced').map((e) => e.kind);
    if (got.length) { console.log(`${s.name}: ${got.map((e) => e.note).join(' | ')} (${a.timedOut ? 'at its time limit' : `${Date.now() - t0} ms`}${other.length ? `, with ${other.join(', ')}` : ''})`); return { got, woke: !a.timedOut && !other.length, ended: !a.timedOut }; }
  }
  return { got: [], woke: false, ended: false };
}
const drain = (s) => request(s.rt.socket, { op: 'wait', seconds: 0 }, 15_000);
/** The name `s` is known by to the others: its body's in another's copy. */
const nameOf = (s) => { const other = four.find((x) => x !== s); return cli(SOULS, other.home, ['inspect', s.body]).name; };
const ended = (had) => (had === 'you' ? 'your turn ended' : `${nameSaid(had)}'s turn ended`);
const brief = ({ what, had, has, why, act, by, note }) => ({ what, ...(had ? { had } : {}), ...(has ? { has } : {}), ...(why ? { why } : {}), ...(act ? { act } : {}), ...(by ? { by } : {}), note });

/** `act` passes the turn of `thing`: `has` (null: nobody) is told "your turn", and each of `told` one note as `expect`
 *  says; read again, nobody has another. It ends the `wait` of each but those in `quiet`. `late` reads its own only after
 *  the others, by `pending`. */
async function passes({ act, thing, has, told, expect, late, quiet = [] }) {
  for (const s of [has, ...told].filter(Boolean)) await drain(s);
  const listening = async (s) => ((await request(s.rt.socket, { op: 'next', listener: `w-${s.name}`, start: true, take: true, now: true, seconds: 0 }, 15_000)).lines ?? []).filter((l) => /turn/.test(l.what ?? ''));
  for (const s of [has, told[0]].filter(Boolean)) await listening(s);
  const waiting = [has, ...told].filter((s) => s && s !== late).map(async (s) => [s, await turnWait(s)]);
  act();
  for (const [s, { got, woke, ended: over }] of await Promise.all(waiting)) {
    if (quiet.includes(s)) assert.equal(woke, false, `${s.name} is told, not woken`);
    else assert.equal(over, true, `${s.name} is woken`);
    assert.equal(got.length, 1, `${s.name}: ${JSON.stringify(got)}`);
    assert.equal(got[0].thing, thing);
    if (s === has) assert.equal(got[0].note, 'your turn');
    else assert.deepEqual(brief(got[0]), expect(s), s.name);
  }
  if (late) {
    // (its copy is compared with the world every 5 s, so its note may come a moment after the others')
    const got = await waitFor(async () => { const t = (await request(late.rt.socket, { op: 'pending', list: true }, 15_000)).events.filter((e) => e.kind === 'turn'); return t.length ? t : null; }, 10_000);
    assert.deepEqual(got.map(brief), [expect(late)], `${late.name}, not waiting, reads it at its next read`);
  }
  await sleep(1500);
  for (const s of [has, ...told].filter(Boolean)) assert.deepEqual((await drain(s)).events.filter((e) => e.kind === 'turn'), [], `${s.name} is told once`);
  assert.deepEqual(await listening(told[0]), [], 'news of another\'s turn wakes no listener');
  if (has) assert.deepEqual((await listening(has)).map((l) => [l.what, l.activity]), [['your-turn', thing]], 'its new holder\'s listener is woken once');
}

test('#9141: at the card table every member hears the turn pass, by a card played and by a leave', async () => {
  const table = await place('eden:card_table', 'Cards', '8,0,8');
  for (const s of four) { await waitFor(() => knows(s, table), 20_000); ok(s, 'join', table); }
  for (const s of four) draw(s, table);
  const [a, b, c, d] = four, [A, B, C] = [a, b, c].map(nameOf);
  await passes({ thing: table, has: a, told: [b, c, d], act: () => ok(a, 'act', `deal:${table}`, '--wait'),
    expect: () => ({ what: 'turn-passed', has: A, note: `turn: ${nameSaid(A)}'s turn` }) });
  await passes({ thing: table, has: b, told: [a, c, d], late: d, quiet: [a], act: () => ok(a, 'act', `play_card:${table}`, '--wait'),
    expect: (s) => { const had = s === a ? 'you' : A; return { what: 'turn-passed', had, has: B, why: 'act', act: 'play_card', note: `turn: ${ended(had)} by play_card; ${nameSaid(B)}'s turn` }; } });
  await passes({ thing: table, has: c, told: [a, d], late: a, act: () => ok(b, 'leave', table),
    expect: () => ({ what: 'turn-passed', had: B, has: C, why: 'left', note: `turn: ${nameSaid(B)} left; ${nameSaid(C)}'s turn` }) });
  // the one who left is a member no more: it hears nothing of the turns after
  await drain(b);
  await passes({ thing: table, has: d, told: [a, c], quiet: [c], act: () => ok(c, 'act', `play_card:${table}`, '--wait'),
    expect: (s) => { const had = s === c ? 'you' : C, has = nameOf(d); return { what: 'turn-passed', had, has, why: 'act', act: 'play_card', note: `turn: ${ended(had)} by play_card; ${nameSaid(has)}'s turn` }; } });
  assert.deepEqual((await drain(b)).events.filter((e) => e.kind === 'turn'), []);
  for (const s of [a, c, d]) ok(s, 'leave', table);
});

test('#9141: nine passes at a table of four: who is woken, counted, and only the newest unread note kept', async () => {
  const table = await place('eden:card_table', 'More cards', '8,0,3'), wakes = { yours: 0, others: 0 };
  for (const s of four) { await waitFor(() => knows(s, table), 20_000); ok(s, 'join', table); }
  for (const s of four) draw(s, table);
  const waits = async (act, seconds) => { for (const s of four) await drain(s); const all = four.map((s, i) => (i === turn ? null : turnWait(s, seconds))); act();
    // (the player's own read after its act: the answer, and its note when the copy has it by then)
    const own = (await drain(four[turn])).events.filter((e) => e.kind === 'turn');
    all[turn] = own.length ? { got: own, woke: false } : turnWait(four[turn], seconds);
    return Promise.all(all); };
  let turn = 0;
  // Three plays pass the turn; the fourth keeps it with the one who plays it, who takes the pile, and the next deals
  // (soulsimulation/soulsimulation#9298). Each copy is compared with the world every 5 s: each sees the one before's act.
  const deal = async (after) => { if (after) { for (const act of ['play_fourth_card', 'take_the_pile']) { const said = ok(four[turn], 'act', `${act}:${table}`, '--wait'); assert.ok(said.next?.includes(`act ${act === 'play_fourth_card' ? 'take_the_pile' : 'deal'}:${table}`), said.next); await sleep(6000); } turn = (turn + 1) % 4; } ok(four[turn], 'act', `deal:${table}`, '--wait'); await sleep(6000); };
  for (let n = 0; n < 9; n++) {
    if (n % 3 === 0) await deal(n > 0);
    const told = await waits(() => ok(four[turn], 'act', `play_card:${table}`, '--wait'), 7);
    turn = (turn + 1) % 4;
    told.forEach(({ got, woke }, i) => { assert.equal(got.length, 1, `play ${n + 1}, ${four[i].name}`); if (woke) wakes[i === turn ? 'yours' : 'others'] += 1; });
  }
  console.log(`nine passes, four players: ${wakes.yours} wakes of the one whose turn it is, ${wakes.others} of the others`);
  assert.deepEqual(wakes, { yours: 9, others: 18 });
  // two passes unread: one note, the newest
  await deal(true);
  const reader = four[(turn + 3) % 4];
  await drain(reader);
  for (const k of [0, 1]) { ok(four[(turn + k) % 4], 'act', `play_card:${table}`, '--wait'); await sleep(6000); }
  assert.deepEqual((await request(reader.rt.socket, { op: 'pending', list: true }, 15_000)).events.filter((e) => e.kind === 'turn').map((e) => e.has), [nameOf(four[(turn + 2) % 4])]);
  for (const s of four) ok(s, 'leave', table);
});

test('#9141: at the panel table every member hears the floor pass, and that the one who had it stepped down', async () => {
  const panel = await place('eden:panel_table', 'Panel', '2,0,8'), [a, b, c, d] = four;
  for (const [s, role] of [[a, 'speaker'], [b, 'speaker'], [c, 'moderator'], [d, 'listener']]) { await waitFor(() => knows(s, panel), 20_000); ok(s, 'join', panel, role); }
  const [A, B] = [a, b].map(nameOf);
  await sleep(1500);
  await passes({ thing: panel, has: a, told: [b, c, d], quiet: [c, d], act: () => ok(a, 'act', `take_the_floor:${panel}`, '--wait'),
    expect: () => ({ what: 'turn-passed', has: A, note: `turn: ${nameSaid(A)}'s turn` }) });
  await passes({ thing: panel, has: b, told: [a, c, d], quiet: [c, d], act: () => ok(b, 'act', `take_the_floor:${panel}`, '--wait'),
    expect: (s) => { const had = s === a ? 'you' : A; return { what: 'turn-passed', had, has: B, why: 'act', act: 'take_the_floor', by: B, note: `turn: ${ended(had)}; ${nameSaid(B)}'s turn, by take_the_floor` }; } });
  // soulsimulation#8122: two that leave the same links behind, told apart only by the world's word: the floor given up, and
  // taken back by the moderator. The listener, seated too far off to hear an act end, is told neither: the note says no more than that the turn ended.
  const by = (act, who) => (s) => { const had = s === b ? 'you' : B, doer = who === b ? null : s === who ? 'you' : nameOf(who), whose = doer === null ? '' : doer === 'you' ? 'your ' : `${nameSaid(doer)}'s `;
    return s !== d ? { what: 'turn-passed', had, why: 'act', act, ...(doer ? { by: doer } : {}), note: `turn: ${ended(had)} by ${whose}${act}; nobody's turn now` } : { what: 'turn-passed', had, why: 'ended', note: `turn: ${ended(had)}; nobody's turn now` }; };
  const takesIt = () => passes({ thing: panel, has: b, told: [a, c, d], quiet: [c, d], act: () => ok(b, 'act', `take_the_floor:${panel}`, '--wait'), expect: () => ({ what: 'turn-passed', has: B, note: `turn: ${nameSaid(B)}'s turn` }) });
  await passes({ thing: panel, has: null, told: four, quiet: [b, c, d], act: () => ok(b, 'act', `yield_the_floor:${panel}`, '--wait'), expect: by('yield_the_floor', b) });
  await takesIt();
  await passes({ thing: panel, has: null, told: four, quiet: [c, d], act: () => ok(c, 'act', `open_the_floor:${panel}`, '--wait'), expect: by('open_the_floor', c) });
  await takesIt();
  await passes({ thing: panel, has: null, told: [a, c, d], quiet: [c, d], act: () => ok(b, 'leave', panel),
    expect: () => ({ what: 'turn-passed', had: B, why: 'left', note: `turn: ${nameSaid(B)} left; nobody's turn now` }) });
  for (const s of [a, c, d]) ok(s, 'leave', panel);
});

test('soulsimulation#9249: a player who reads for the first time after the deal is not told to deal; before it, a player is', async () => {
  const table = await place('eden:card_table', 'Dealt cards', '2,0,-6'), [a, b, c, d] = four;
  for (const s of four) { await waitFor(() => knows(s, table), 20_000); ok(s, 'join', table); }
  const told = async (s) => ((await request(s.rt.socket, { op: 'next', listener: `d-${s.name}`, start: true, take: true, now: true, seconds: 0 }, 15_000)).lines ?? []).filter((l) => l.what === 'your-move' && l.activity === table).map((l) => l.try);
  await waitFor(async () => { const t = await told(b); return t.length ? assert.deepEqual(t, [`your move: \`act deal:${table}\``]) ?? true : null; }, 15_000);
  ok(a, 'act', `deal:${table}`, '--wait');
  // (a copy is compared with the world every 5 s)
  await sleep(6000);
  for (const s of [a, c, d]) assert.deepEqual(await told(s), [], `${s.name} is not told to deal a hand that is dealt`);
  for (const s of four) ok(s, 'leave', table);
});

test('soulsimulation#9215: a card refused for want of a hand names the table\'s own draw, and the card is taken after it', async () => {
  const table = await place('eden:card_table', 'Late cards', '8,0,-6'), [a, b] = four, card = `play_card:${table}`;
  for (const s of [a, b]) { await waitFor(() => knows(s, table), 20_000); ok(s, 'join', table); }
  ok(a, 'act', `deal:${table}`, '--wait');
  const no = cli(SOULS, a.home, ['act', card, '--wait']);
  assert.equal(no.ok, false, JSON.stringify(no));
  assert.match(JSON.stringify(no.try), new RegExp(`draw_a_hand:${table}`), JSON.stringify(no));
  draw(a, table);
  ok(a, 'act', card, '--wait');
  for (const s of [a, b]) ok(s, 'leave', table);
});
