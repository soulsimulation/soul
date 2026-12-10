#!/usr/bin/env node
// The director kit (K54, soulsimulation/souls#6206; design: docs/design/multi-soul-director.md in soulsimulation/souls,
// sections 3, 4 and 9). Does the director's loop hold before a person trusts it for a week? Five Souls in ONE home on a
// local world with fake minds, a script as the director, and the real sizes behind the design's estimates:
//
//   node tools/client-eval/director/kit.mjs run --dir .local/<fresh> --souls <souls checkout> [--day 12m] [--out result.json]
//
// The director is a script that does what `help director` says: `next` in the background for every Soul of the home;
// when it exits with items, `cast`, then one turn per Soul with items, each turn starting from `turn --soul <id>`, a few
// acts as that Soul, and ending in a scheduled wake; then `next` again. Each Soul's mind is a few lines of script: no
// model is called. The owner is the kit: a wish with `direct`, messages from the Souls' pages (the directory's mailbox).
//
// The run, in a shortened day (--day, default 12 minutes; the table's first line gives the length used):
//   1. the owner gives Mira a wish (`direct`) and writes to her; her turn sees the wish, posts a picnic on the calendar
//      (a notice board placed by the kit), whispers an invitation to Bo and Cass, and schedules her walk to it;
//   2. fault: the listener is killed between a hand and its answer (the invitations' delivery); the director starts
//      again (`next --now`, `cast`, `next`) and Bo and Cass each take their invitation in their own turn, say they are
//      coming (`calendar interest`) and follow the item (`schedule add --item`): they come by their own schedule;
//   3. fault: Dov's background process is stopped (`quit`) while `next` waits; the owner writes to Dov, handed once;
//      Dov's turn plans two things for the evening, which falls in the sleep below;
//   4. an idle stretch (a day's eighth): no turn;
//   5. the sleep (a day's quarter): the director and every Soul's background process are stopped; Dov's evening passes;
//      after it, one catch-up round: `cast` shows what was missed, and only Souls with items get a turn.
// It passes when no item is lost or served twice, the owner's messages are closed exactly once, charged deliveries stay
// within the budget, the idle stretch has no turn, and after the sleep only Souls with items get one. It prints one
// table: bytes the director read per delivery and a Soul's turn read (against the design's 1,200 and 5,000 tokens, four
// bytes a token), deliveries and Soul turns, each background process's memory and the sum, and seconds from an item to
// its turn. Everything stays under --dir; loopback only; the world is the souls checkout's (`run.sh`, its engine build).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isMain } from '../../lib/is-main.mjs';
import { runtimeOf } from '../../../src/home/home.mjs';
import { readTurns as readTurnRows } from '../../../src/wake/turns.mjs';
import { CLI, command, makeHome } from './home.mjs';
import { atEnd, signalGroup } from '../ends.mjs';

export const TEMPLATE = 'worlds/templates/eden-district.json';
export const CAST = ['Mira', 'Bo', 'Cass', 'Dov', 'Eli'];
export const OWNER = 'kitowner';
export const ESTIMATES = { deliveryTokens: 1200, soulTurnTokens: 5000, bytesPerToken: 4 };
const SKILL = resolve(CLI, '../../../skill/SKILL.md');
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const secs = (ms) => (ms == null ? null : Math.round(ms / 100) / 10);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const stats = (xs) => (xs.length ? { min: Math.min(...xs), avg: Math.round(sum(xs) / xs.length), max: Math.max(...xs) } : { min: null, avg: null, max: null });

/** Waits for `f()` to be truthy, up to `ms`; → its value, or null. */
async function until(f, ms, every = 250) {
  for (const end = Date.now() + ms; ;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > end) return null;
    await sleep(every);
  }
}

/** The shortened day's parts: the picnic's start and length (whole minutes), the idle stretch and the sleep. */
export function phases(dayMs) {
  return { dayMs, inMin: Math.max(1, Math.round(dayMs / 4 / 60_000)), forMin: Math.max(1, Math.round(dayMs / 4 / 60_000)),
    idleMs: Math.round(dayMs / 8), sleepMs: Math.round(dayMs / 4) };
}

/** A notice board added to a genesis's facts, as tools/playtest/arena/new-engine/battery.mjs `placeBoard` adds one (souls):
 *  the new engine's calendar is notices taken from a board, and the district template has none. */
export function placeBoard(facts, { name = 'notice board', at = [0, 0], yaw = 0 } = {}) {
  const ref = 'eden-notice-board@1';
  if (!facts.kinds.some((k) => k.ref === ref)) facts.kinds.push({ ref, hash: Buffer.from('souls/playtest/notice-board').toString('hex').padEnd(64, '0').slice(0, 64), name: 'eden:notice_board', form: 'point' });
  const [x, z] = at.map((m) => Math.round(m * 1000));
  facts.things.push({ id: `e_notice_board_${facts.things.filter((t) => t.ref === ref).length + 1}`, def: ref, ref, parent: null, pose: [x, 0, z, Math.round(yaw * 1000)], world: [x, 0, z, Math.round(yaw * 1000)], scale_ppm: 1_000_000, name, slots: [] });
  return facts;
}

/** The world: the district template with a notice board, served by the souls checkout's run.sh. */
async function startBoardWorld(souls, dir) {
  const W = await import(pathToFileURL(join(souls, 'tools/playtest/arena/new-engine/world.mjs')).href);
  const facts = W.exportFacts(TEMPLATE, join(dir, 'facts', 'genesis.facts.json'), null, { checkout: souls });
  writeFileSync(facts, JSON.stringify(placeBoard(JSON.parse(readFileSync(facts, 'utf8')), { name: 'commons notice board', at: [6, 6] })));
  const world = await W.startWorld({ facts, dir: join(dir, 'world'), checkout: souls });
  const off = atEnd(() => W.stopWorld(world), signalGroup(world.pid));
  return { world, stop: async () => { await W.stopWorld(world); off(); } };
}

/** An item's identity across hands: its id, or (words of others and wakes have none) its Soul, kind and content. */
export function keyOf(line) {
  if (line.id) return line.id;
  const { v: _v, clientNowUtc: _c, again: _a, n: _n, ...rest } = line;
  return JSON.stringify(Object.keys(rest).sort().map((k) => [k, rest[k]]));
}

/** The resident memory of a process in MB, or null when it is gone. */
function rssMb(pid) {
  try { return Math.round(Number(execFileSync('ps', ['-o', 'rss=', '-p', String(pid)], { encoding: 'utf8' }).trim()) / 1024); } catch { return null; }
}

/**
 * The scripted director (`help director`): `next` in the background; on exit 0, `cast`, then one turn per Soul with
 * items, in order (a script has no helpers: it takes each turn itself, one Soul at a time, `turn` first); then `next`
 * again. `killOnDelivery` = n ends it after the nth hand and before it serves it, as a dying harness would.
 */
function makeDirector({ h, ids, names, minds, log }) {
  let child = null, running = false, loop = null;
  const d = { deliveries: [], turns: [], reads: [], killOnDelivery: null, killed: false, stopped: null };
  const nameOf = (soul) => names[ids.indexOf(soul)] ?? soul;

  async function soulTurn(soul, items) {
    const t = { soul, name: nameOf(soul), at: Date.now(), items: items.map((l) => ({ id: l.id ?? null, kind: l.kind, again: l.again === true })), bytes: 0, commands: [], closed: [], ended: null };
    const run = async (...words) => {
      const r = await command(h, [...words, '--soul', soul]);
      t.bytes += r.bytes;
      t.commands.push(words[0] === 'schedule' || words[0] === 'calendar' ? `${words[0]} ${words[1] ?? ''}`.trim() : words[0]);
      return r.lines.at(-1) ?? { ok: false, code: `exit ${r.code}`, err: r.err.slice(-200) };
    };
    const tr = await run('turn');
    t.turnBytes = t.bytes;
    t.wishes = (tr.wishes?.words ?? []).map((w) => w.words);
    t.seen = [...(tr.open ?? []), ...(tr.items ?? []), ...(tr.wakes ?? [])].map((x) => x.id).filter(Boolean);
    for (const m of tr.open ?? []) {
      const a = await run('ack', m.id, `${t.name} here: on it.`, '--close', 'done');
      if (a.ok !== false) t.closed.push(m.id);
    }
    t.line = await (minds[t.name] ?? minds.rest)({ run, tr, t });
    t.ms = Date.now() - t.at;
    d.turns.push(t);
    return t;
  }

  async function serve(r, how) {
    const del = { n: d.deliveries.length + 1, how, at: Date.now(), nextBytes: r.bytes, lines: r.lines.map((l) => ({ soul: l.soul, id: l.id ?? null, key: keyOf(l), kind: l.kind, again: l.again === true })), souls: [], lineBytes: 0 };
    d.deliveries.push(del);
    if (d.killOnDelivery === del.n) { d.killOnDelivery = null; del.dropped = true; running = false; d.killed = true; log(`director: killed after hand ${del.n}`); return; }
    const c = await command(h, ['cast']);
    del.castBytes = c.bytes;
    del.cast = c.lines.at(-1);
    const by = new Map();
    for (const l of r.lines) if (l.soul) by.set(l.soul, [...(by.get(l.soul) ?? []), l]);
    for (const [soul, items] of by) {
      const t = await soulTurn(soul, items);
      del.souls.push(t.name);
      del.lineBytes += Buffer.byteLength(t.line) + 1;
      log(`  ${t.line}`);
    }
    del.ms = Date.now() - del.at;
  }

  Object.assign(d, {
    /** Start of a session (`help director`): what waits without waiting, then `cast`, then serve it. */
    async resume() {
      const r = await command(h, ['next', '--now']);
      if (r.code === 0 && r.lines.length) return serve(r, 'now');
      const c = await command(h, ['cast']);
      d.reads.push({ at: Date.now(), nextBytes: r.bytes, castBytes: c.bytes, cast: c.lines.at(-1) });
    },
    start() {
      if (running) return;
      running = true; d.killed = false;
      loop = (async () => {
        while (running) {
          const r = await command(h, ['next'], { onChild: (c) => { child = c; }, timeoutMs: 24 * 3_600_000 });
          child = null;
          if (!running) return;
          if (r.code === 4 || r.code === 1 || r.code === 2) { d.stopped = { code: r.code, line: r.lines.at(-1) }; running = false; log(`director: next ended ${r.code}`); return; }
          if (r.code === 0 && r.lines.length) await serve(r, 'next');
        }
      })();
    },
    /** Ends the director at once: its `next` child is killed through its own handle, as a closed app leaves it. */
    async kill() { running = false; child?.kill('SIGKILL'); await loop?.catch(() => {}); },
    get running() { return running; },
  });
  return d;
}

/** The Souls' minds: a few lines of script each, as that Soul, from its own `turn` read. Each ends in a scheduled wake. */
function makeMinds({ shared, ph, log }) {
  const later = (run, why) => run('schedule', 'add', 'in 3h', 'wake', why);
  const minds = {
    async Mira({ run, t }) {
      if (!t.wishes.some((w) => /picnic/.test(w)) || shared.picnic) { await later(run, 'see how the picnic went'); return 'Mira: nothing new; wake in 3h'; }
      const board = (await run('find', 'notice board')).found?.find((f) => /notice/.test(f.name))?.id;
      const add = await run('calendar', 'add', 'Picnic by the notice board', '--place', board ?? '', '--in', String(ph.inMin), '--for', String(ph.forMin));
      const posted = add.ok !== false ? await until(async () => ((await run('wait', '20')).events ?? []).find((e) => e.kind === 'calendar'), 90_000, 0) : null;
      const item = (await run('calendar')).items?.find((i) => /Picnic/.test(i.title ?? i.words ?? ''));
      shared.picnic = { board, item: item?.id ?? null, startsAt: item?.start ? Date.parse(item.start) : Date.now() + ph.inMin * 60_000, posted: posted?.what ?? null, add };
      for (const name of ['Bo', 'Cass']) {
        const body = (await run('find', name)).found?.find((f) => f.kind === 'souls:body')?.id;
        await run('whisper', body ?? name, `${name}, a picnic by the notice board in ${ph.inMin} minutes. Come?`);
        shared.invited[name] = Date.now();
      }
      if (item?.id) await run('schedule', 'add', '--item', item.id, `walk:${board}`);
      await later(run, 'see how the picnic went');
      t.ended = 'schedule';
      return `Mira: posted "Picnic by the notice board" (${item?.id ? 'on the calendar' : `not posted: ${posted?.detail ?? add.code ?? '?'}`}), invited Bo and Cass; walk at its start; wake in 3h`;
    },
    Bo: (a) => guest(a, 'Bo'),
    Cass: (a) => guest(a, 'Cass'),
  };
  async function guest({ run, t }, name) {
      const item = shared.picnic?.item ? (await run('calendar')).items?.find((i) => i.id === shared.picnic.item) : null;
      if (item) {
        await run('calendar', 'interest', item.id);
        await run('schedule', 'add', '--item', item.id, `walk:${shared.picnic.board}`);
      }
      await later(run, 'after the picnic');
      t.ended = 'schedule';
      return `${name}: ${item ? 'coming to the picnic; walk at its start' : 'no picnic on the calendar'}; wake in 3h`;
  }
  return {
    ...minds,
    async Dov({ run, t }) {
      if (shared.evening && !shared.eveningSet) {
        // The evening: a wake that may fire up to 10 minutes late, and a walk that is only told if missed.
        const at = new Date(shared.evening).toISOString();
        await run('schedule', 'add', at, 'wake', 'evening: look at the pond', '--missed', 'late 10m');
        await run('schedule', 'add', new Date(shared.evening + 5000).toISOString(), `walk:${shared.picnic?.board ?? 'notice board'}`);
        shared.eveningSet = true;
        t.ended = 'schedule';
        return `Dov: answered; evening wake at ${at.slice(11, 19)} and a walk after it`;
      }
      await later(run, 'tomorrow');
      t.ended = 'schedule';
      return 'Dov: looked around after the evening; wake in 3h';
    },
    async rest({ run, t }) { await later(run, 'later'); t.ended = 'schedule'; return `${t.name}: rested; wake in 3h`; },
  };
}

/** The result as one short Markdown table of numbers, then the checks. */
export function table(r) {
  const tok = (b) => (b == null ? '' : `${b} B (${Math.round(b / ESTIMATES.bytesPerToken)} tokens)`);
  const st = (s, f = tok) => (s.avg == null ? '' : `${f(s.avg)}; ${s.min} to ${s.max} B`);
  const head = `director kit · ${r.date} · day ${secs(r.phases.dayMs)} s (picnic in ${r.phases.inMin} min for ${r.phases.forMin}, idle ${secs(r.phases.idleMs)} s, sleep ${secs(r.phases.sleepMs)} s) · run ${secs(r.runMs)} s · ${r.note}`;
  const rows = [
    ['director, per delivery (next + cast + one line per Soul)', st(r.bytes.delivery), `${ESTIMATES.deliveryTokens} tokens`],
    ['director, whole run (context growth)', tok(r.bytes.directorTotal), `${r.counts.deliveries} × ${ESTIMATES.deliveryTokens} tokens`],
    ['a Soul turn, commands read (turn + acts)', st(r.bytes.soulTurn), ''],
    ['a Soul turn with the skill read first', st(r.bytes.soulTurnWithSkill), `${ESTIMATES.soulTurnTokens} tokens`],
    ['the `turn` read alone', st(r.bytes.turnRead), 'at most 6,000 B'],
    ['deliveries (charged by the contract, charged on the record / free / dropped by the kill)', `${r.counts.deliveries} (${r.counts.charged}, ${r.counts.recorded ?? '?'} / ${r.counts.free} / ${r.counts.dropped})`, `budget ${r.budget.hour} an hour, ${r.budget.day} a day`],
    ['Soul turns (per Soul)', `${r.counts.turns} (${Object.entries(r.counts.perSoul).map(([k, v]) => `${k} ${v}`).join(', ')})`, ''],
    ['background processes, memory', `${r.memory.each.map((m) => `${m.name} ${m.mb ?? '?'}`).join(', ')} MB; ${r.memory.total} MB in all`, '240 to 430 MB each'],
    ...r.latency.map((l) => [`seconds, ${l.what}`, l.s == null ? 'not seen' : `${l.s} s`, '']),
  ];
  const checks = r.checks.map((c) => `| ${c.check} | ${c.pass ? 'pass' : 'FAIL'} | ${String(c.note ?? '').replace(/\|/g, '/')} |`);
  return [head, '', '| measure | measured | design estimate |', '|---|---|---|', ...rows.map((x) => `| ${x.join(' | ')} |`), '',
    '| check | pass | note |', '|---|---|---|', ...checks].join('\n');
}

/** Runs the kit; → the result. `world`: an already running world (`{ page, directory, gateway, world }`), for a re-run. */
export async function run({ dir, souls, dayMs = 12 * 60_000, world: given = null, log = console.log }) {
  dir = resolve(dir);
  mkdirSync(dir, { recursive: true });
  const ph = phases(dayMs);
  const t0 = Date.now();
  const w = given ? { world: given, stop: async () => {} } : await startBoardWorld(souls, dir);
  const world = w.world;
  const h = makeHome(dir, process.env.SOULS_REPLICA_PKG ?? join(souls, 'v2/target/wasm-load/pkg'));
  const ids = [];
  let director = null;
  try {
    // K60: the cast comes up as an owner's would, from one command: the picnic example (these five), the local
    // world's own pairing approved by the kit's test person, each Soul joined in its own body.
    const up = await command(h, ['cast', 'up', 'picnic', '--world', world.page, '--owner', OWNER], { timeoutMs: 600_000 });
    const cast = up.lines.at(-1);
    if (!cast?.souls?.every((s, k) => s.name === CAST[k] && s.joined)) throw new Error(`cast up: ${up.out.slice(-400)} ${up.err.slice(-300)}`);
    ids.push(...cast.souls.map((s) => s.id));
    log(`cast up: ${cast.souls.length} Souls in ${Math.round(up.ms / 1000)} s (${cast.souls.map((s) => `${s.name} ${s.paired}${s.dressed === true ? `, ${s.body}` : ''}`).join('; ')})`);
    const idOf = Object.fromEntries(CAST.map((n, k) => [n, ids[k]]));
    log(`world up; ${CAST.length} Souls in one home: ${CAST.join(', ')}`);

    // The owner: messages from a Soul's page (the directory's mailbox), and their state as the owner's card shows it.
    const post = (path, body) => fetch(new URL(path, world.directory), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, test_person: OWNER }) }).then((r) => r.json());
    const mails = [];
    const send = async (name, text) => {
      const r = await post('/v1/mailbox/put', { soul: idOf[name].replace(/^s_/, 'soul-'), text });
      if (!r?.id) throw new Error(`mailbox put refused: ${JSON.stringify(r).slice(0, 200)}`);
      const m = { id: r.id, name, at: Date.now() }; mails.push(m); return m;
    };
    const mailState = async (id) => (await post('/v1/mailbox/read', { id }))?.state ?? null;

    const shared = { invited: {}, picnic: null, evening: null, eveningSet: false };
    director = makeDirector({ h, ids, names: CAST, minds: makeMinds({ shared, ph, log }), log });
    const turnsOf = (name, after = 0) => director.turns.filter((t) => t.name === name && t.at >= after);
    const turnWith = (id, after = 0) => until(() => director.turns.find((t) => t.at >= after && t.seen.includes(id)), 180_000, 200);
    const memory = () => CAST.map((name) => {
      let pid = null;
      try { pid = JSON.parse(readFileSync(runtimeOf(h.home, idOf[name]).lock, 'utf8')).pid ?? null; } catch { /* no lock: not running */ }
      return { name, pid, mb: pid ? rssMb(pid) : null };
    });
    const checks = [];
    const check = (name, pass, note = '') => { checks.push({ check: name, pass: Boolean(pass), note }); log(`${pass ? 'pass' : 'FAIL'} ${name}${note ? `: ${note}` : ''}`); };

    // Start of the session, then the listener.
    await director.resume();
    director.start();

    // 1. A wish and a message for Mira.
    const wish = 'host a picnic today and invite Bo and Cass';
    const directed = (await command(h, ['direct', 'Mira', wish])).lines.at(-1);
    director.killOnDelivery = director.deliveries.length + 2; // the delivery after Mira's: the invitations
    const m1 = await send('Mira', 'Morning, Mira. What is on today?');
    const mira = await turnWith(m1.id, m1.at);
    check('wish shown in the next turn', directed?.ok !== false && mira?.wishes?.includes(wish), mira ? `wishes: ${JSON.stringify(mira.wishes)}` : 'no turn');

    // 2. The listener killed between a hand and its answer; the director starts again.
    const handed = await until(() => director.killed && director.deliveries.find((x) => x.dropped), 120_000, 200);
    await director.kill();
    const back = Date.now();
    await director.resume();
    director.start();
    const [bo, cass] = await Promise.all(['Bo', 'Cass'].map((n) => until(() => turnsOf(n, back)[0], 120_000, 200)));
    // What the dropped hand held is handed again after the restart: the same Soul and kind (and id, where it has one).
    const dropped = handed?.lines ?? [];
    const afterLines = director.deliveries.filter((x) => x.at >= back && !x.dropped).flatMap((x) => x.lines);
    const reHanded = afterLines.filter((a) => dropped.some((l) => a.soul === l.soul && a.kind === l.kind && (!l.id || a.id === l.id)));
    const nameOf = (soul) => CAST[ids.indexOf(soul)] ?? soul;
    const shown = (ls) => ls.map((l) => `${nameOf(l.soul)} ${l.kind}${l.again ? ' again' : ''}`).join(', ') || 'nothing';
    check('listener killed after a hand: handed again, served once', handed && bo && cass && dropped.every((l) => reHanded.some((a) => a.soul === l.soul && a.kind === l.kind)),
      handed ? `dropped delivery ${handed.n} held ${shown(dropped)}; after the restart ${shown(reHanded)}` : 'no hand was killed');

    // 3. Dov's background process stopped while `next` waits; the owner writes to Dov.
    await sleep(3000);
    const quit = (await command(h, ['quit', '--soul', idOf.Dov])).lines.at(-1);
    await sleep(3000);
    const picnicStart = shared.picnic?.startsAt ?? Date.now();
    const idleFrom = Math.max(Date.now() + 30_000, picnicStart + 30_000);
    shared.evening = idleFrom + ph.idleMs + Math.round(ph.sleepMs / 2);
    const m3 = await send('Dov', 'Dov, plan something for this evening?');
    const dov = await turnWith(m3.id, m3.at);
    const dovHanded = director.deliveries.flatMap((x) => x.lines).filter((l) => l.id === m3.id).length;
    check('a Soul\'s background process stopped: its message handed once', quit?.ok !== false && dov && dovHanded === 1, `quit ${quit?.ok === false ? 'refused' : 'ok'}; handed ${dovHanded}`);

    // The picnic: Bo and Cass come by their own schedule (their walk sent at its start).
    await until(() => Date.now() >= idleFrom, 30 * 60_000, 500);
    const near = {};
    for (const name of ['Mira', 'Bo', 'Cass']) {
      const f = (await command(h, ['find', 'notice board', '--soul', idOf[name]])).lines.at(-1);
      near[name] = f?.found?.find((x) => /commons notice board/.test(x.name))?.metres ?? null;
    }
    const came = ['Bo', 'Cass'].filter((n) => near[n] !== null && near[n] <= 5);
    check('two others came by their own schedule', shared.picnic?.item && came.length >= 2, `metres from the board: ${Object.entries(near).map(([k, v]) => `${k} ${v ?? '?'}`).join(', ')}`);

    // 4. An idle stretch: no turn.
    const before = { d: director.deliveries.length, t: director.turns.length };
    log(`idle for ${secs(ph.idleMs)} s`);
    await sleep(ph.idleMs);
    const idleTurns = director.turns.length - before.t, idleDeliveries = director.deliveries.length - before.d;
    check('an idle stretch causes no turn', idleTurns === 0 && idleDeliveries === 0, `idle ${secs(ph.idleMs)} s: ${idleDeliveries} deliveries, ${idleTurns} turns`);

    // 5. The sleep: every client process stopped; Dov's evening passes meanwhile.
    const memAwake = memory();
    await director.kill();
    for (const id of ids) await command(h, ['quit', '--soul', id]);
    const asleep = Date.now();
    log(`asleep for ${secs(ph.sleepMs)} s (Dov's evening at +${secs(shared.evening - asleep)} s)`);
    await sleep(ph.sleepMs);
    const woke = Date.now();
    await director.resume();
    const catchUp = director.reads.at(-1)?.at >= woke ? director.reads.at(-1).cast : director.deliveries.at(-1)?.cast;
    director.start();
    const dovAfter = await until(() => turnsOf('Dov', woke)[0], 120_000, 200);
    await sleep(10_000); // a turn for a Soul with nothing would land here
    const after = director.turns.filter((t) => t.at >= woke);
    const withItems = after.filter((t) => t.items.length > 0);
    const missedLine = (catchUp?.souls ?? []).find((l) => /missed/.test(l)) ?? null;
    check('after the sleep: only Souls with items get a turn', dovAfter && after.length === withItems.length && after.every((t) => t.name === 'Dov'),
      `turns after: ${after.map((t) => `${t.name} (${t.items.map((i) => i.kind).join(', ') || 'no items'})`).join(', ') || 'none'}`);
    check('after the sleep: cast shows what was missed', Boolean(missedLine), missedLine ? missedLine.replace(/^(\S+) \S+ /, '$1 ') : 'no line says missed');

    // The ledger: no item lost or served twice; messages closed exactly once; the budget.
    // An item is served when a delivery that printed it was served (its Soul's turn ran, `turn` first); a dropped hand
    // serves nothing. Items are known by id, else by Soul, kind and content (keyOf).
    const served = new Map();
    for (const x of director.deliveries.filter((y) => !y.dropped)) for (const l of x.lines) served.set(l.key, (served.get(l.key) ?? 0) + 1);
    const printed = new Set(director.deliveries.flatMap((x) => x.lines).map((l) => l.key));
    const twice = [...served].filter(([, k]) => k > 1).map(([key]) => key);
    const lost = [...printed].filter((key) => !served.has(key));
    const kinds = Object.entries(director.deliveries.filter((y) => !y.dropped).flatMap((x) => x.lines).reduce((a, l) => ({ ...a, [l.kind]: (a[l.kind] ?? 0) + 1 }), {})).map(([k, v]) => `${v} ${k}`).join(', ');
    check('no item lost, none served twice', lost.length === 0 && twice.length === 0, `${printed.size} items printed (${kinds}); lost ${lost.length}, twice ${twice.length}`);
    const closes = mails.map((m) => ({ ...m, closes: director.turns.reduce((k, t) => k + t.closed.filter((x) => x === m.id).length, 0) }));
    for (const m of closes) m.state = await mailState(m.id);
    check('owner messages closed exactly once', closes.every((m) => m.closes === 1 && m.state === 'done'), closes.map((m) => `${m.name}: ${m.closes} close, ${m.state}`).join('; '));
    const auto = (await command(h, ['automation'])).lines.at(-1) ?? {};
    const budget = auto.budget ?? {};
    const live = director.deliveries.filter((x) => !x.dropped);
    // The contract (section 4) charges a served delivery that holds no owner's message; the home's record says what was.
    const free = live.filter((x) => x.lines.some((l) => l.kind === 'mail' || l.kind === 'act-end')).length;
    const charged = live.length - free;
    const record = readTurnRows(h.home).filter((x) => x.at >= t0);
    const recorded = record.filter((x) => x.charged).length;
    check('charged deliveries within the budget', budget.spentLastHour <= budget.hour && budget.spentLastDay <= budget.day && charged <= budget.hour,
      `the record: ${budget.spentLastHour} of ${budget.hour} this hour, ${budget.spentLastDay} of ${budget.day} today; the contract would charge ${charged} served deliveries (no message in them)${recorded < charged ? `; ${charged - recorded} not charged (words of others: K29)` : ''}`);
    check('every turn ends in a scheduled wake or plan', director.turns.every((t) => t.ended === 'schedule'), `${director.turns.filter((t) => t.ended !== 'schedule').length} did not`);

    const memEnd = memory();
    const mem = memAwake.map((m) => ({ ...m, mb: m.mb ?? memEnd.find((e) => e.name === m.name)?.mb ?? null }));
    const skillBytes = existsSync(SKILL) ? readFileSync(SKILL).length : 0;
    const perDelivery = live.map((x) => x.nextBytes + (x.castBytes ?? 0) + x.lineBytes);
    const directorTotal = sum(perDelivery) + sum(director.reads.map((x) => x.nextBytes + x.castBytes));
    const lat = (what, from, to) => ({ what, s: from && to ? secs(to - from) : null });
    const firstGuest = [bo, cass].filter(Boolean).sort((a, b) => a.at - b.at)[0];
    return {
      date: new Date().toISOString().slice(0, 10), phases: ph, runMs: Date.now() - t0,
      note: 'the district template with one notice board, smaller than Eden; laptop not quiet (other lanes running): times are an upper bound',
      bytes: {
        delivery: stats(perDelivery), directorTotal,
        soulTurn: stats(director.turns.map((t) => t.bytes)),
        soulTurnWithSkill: stats(director.turns.map((t) => t.bytes + skillBytes)),
        turnRead: stats(director.turns.map((t) => t.turnBytes)), skill: skillBytes,
      },
      counts: { deliveries: director.deliveries.length, charged, recorded, free, dropped: director.deliveries.filter((x) => x.dropped).length,
        turns: director.turns.length, perSoul: Object.fromEntries(CAST.map((n) => [n, turnsOf(n).length])) },
      budget: { hour: budget.hour ?? null, day: budget.day ?? null, spentLastHour: budget.spentLastHour ?? null, spentLastDay: budget.spentLastDay ?? null },
      memory: { each: mem, total: sum(mem.map((m) => m.mb ?? 0)) },
      latency: [
        lat('owner message to its turn (Mira)', m1.at, mira?.at),
        lat('owner message to its turn (Dov, client stopped)', m3.at, dov?.at),
        lat('invitation to the first guest\'s turn (across the kill and restart)', shared.invited.Bo, firstGuest?.at),
        lat('director started again to the invitations served', back, firstGuest?.at),
        lat('woken to the catch-up turn (Dov\'s evening wake)', woke, dovAfter?.at),
      ],
      checks,
      deliveries: director.deliveries.map(({ cast, ...x }) => x),
      turns: director.turns.map(({ line, ...t }) => ({ ...t, line })),
    };
  } finally {
    await director?.kill().catch(() => {});
    for (const id of ids) await command(h, ['quit', '--soul', id]).catch(() => {});
    await w.stop();
  }
}

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2), opt = (k) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
  const souls = opt('souls') ?? process.env.SOULS_CHECKOUT;
  if (argv[0] !== 'run' || !opt('dir') || !souls) {
    console.error('usage: node tools/client-eval/director/kit.mjs run --dir .local/<fresh> --souls <souls checkout> [--day 12m] [--out <result.json>]');
    process.exit(2);
  }
  const m = /^(\d{1,4})(m|h)$/.exec(opt('day') ?? '12m');
  const dayMs = m ? Number(m[1]) * { m: 60_000, h: 3_600_000 }[m[2]] : null;
  if (!dayMs || dayMs < 4 * 60_000) { console.error('--day: at least 4m, as 12m or 2h'); process.exit(2); }
  const result = await run({ dir: opt('dir'), souls: resolve(souls), dayMs });
  console.log(table(result));
  if (opt('out')) writeFileSync(opt('out'), JSON.stringify(result, null, 2) + '\n');
  process.exit(result.checks.every((c) => c.pass) ? 0 : 1);
}
