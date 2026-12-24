// The second try: one goal for ten made-up Souls, led by one scripted conductor that follows the mended `help director-together` (soulsimulation/soulsimulation#9535).
// The goal is done only when the world's own state says so (read through the creator's `describe`, never from an answer
// a Soul got). Where the pages or the answers give no way on, the script says STUMBLE, does the least that helps, and
// the goal then does not count as done by the pages.
//   node again.mjs meal|game|bay
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { castOf, clock, cut, furnish, log, makeHome, sleep, startWorld } from './world.mjs';
import { lively } from './lively.mjs';

const GOAL = process.argv[2], N = 10, SIDE_BY_SIDE = 5, THINK_MS = 4000, QUIET_MS = 120_000, CREW = Number(process.env.CREW ?? 6);
const LIMIT_MS = { meal: 20, game: 45, bay: 25 }[GOAL] * 60_000;
const SAYS = { meal: 'Have all ten eat together at the two meal tables in a few minutes.', game: 'Play a whole game of petanque, three against three; the others may watch.', bay: 'Build the rack bay together.' }[GOAL];
const WORD = { meal: /meal/i, game: /petanque|pétanque/i, bay: /rack bay/i }[GOAL];

const world = await startWorld({ souls: resolve(process.env.SOULS_CHECKOUT), client: resolve(process.env.CLIENT_DIR) });
let h = null, code = 0, over = false;
const stumbles = [], turns = [], cmds = { n: 0, refused: 0 }, marks = {};
const stumble = (what, words) => { stumbles.push({ at: clock(), what }); log(`STUMBLE ${what}: ${cut(words ?? '', 900)}`); };
const mark = (k) => { if (!(k in marks)) { marks[k] = clock(); log(`WORLD ${k}`); } };

// ---- the world's record -------------------------------------------------------------------------------------------
const things = {}, seen = {};
const read = async (id) => { const r = await world.god('describe', id); return r.ok ? { f: r.fields ?? {}, slots: r.slots ?? {}, holds: r.holds ?? [], text: r.text ?? [] } : null; };
const bodiesIn = (t) => t.holds.filter((x) => x.kind === 'souls:body').length;
async function record() {
  const now = {};
  if (GOAL === 'meal') {
    for (const k of ['meal1', 'meal2']) { const t = await read(things[k]); if (t) now[k] = { members: bodiesIn(t), cook: (t.slots[1]?.holds ?? []).length, served: Boolean(t.f.served) }; }
    const a = now.meal1, b = now.meal2;
    if (a && b) {
      if (a.members + b.members === N) mark('all ten hold a place');
      if (a.served) mark('table 1 served'); if (b.served) mark('table 2 served');
      if (a.served && b.served && a.cook && b.cook && a.members + b.members === N) mark('DONE');
      if (marks.DONE && a.members + b.members === 0) mark('everyone let go');
    }
  } else if (GOAL === 'game') {
    const t = await read(things.piste); if (t) now.piste = { members: bodiesIn(t), a: t.f.side_a_score ?? 0, b: t.f.side_b_score ?? 0, turn: t.f.turn, phase: t.f.phase, winner: t.f.winner };
    if (t && bodiesIn(t) === 6) mark('both sides full');
    if (t && (now.piste.a || now.piste.b)) mark('first point');
    if (t && (now.piste.a >= 13 || now.piste.b >= 13)) mark('thirteen points');
    if (t && (now.piste.winner || /over/.test(JSON.stringify([t.f.phase, t.text])))) mark('DONE');
    if (marks.DONE && t && bodiesIn(t) === 0) mark('everyone let go');
  } else {
    const t = await read(things.bay); if (t) { const full = Object.values(t.slots).filter((s) => s.holds.length).length; now.bay = { filled: full, build: t.holds.filter((x) => /activity/.test(x.kind)).length };
      if (now.bay.build) mark('a build is open'); if (full) mark('first part in place'); if (full === 13) mark('DONE'); if (marks.DONE && !now.bay.build) mark('everyone let go'); }
  }
  const s = JSON.stringify(now);
  if (s !== seen.last) { seen.last = s; log(`WORLD ${s}`); }
  return now;
}
const recording = (async () => { while (!over) { if (things.meal1) await record().catch((e) => log(`record: ${e.message}`)); await sleep(3000); } })();

// ---- one Soul's turn ----------------------------------------------------------------------------------------------
const tokens = (s) => [...s.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]);
const printed = (v) => [...JSON.stringify(v ?? '').replaceAll('\\"', '"').matchAll(/`([^`]+)`/g)].map((m) => m[1]).filter((c) => !/[<>|]/.test(c));
const mem = new Map();
async function cmd(p, words, note = '') {
  await sleep(THINK_MS); cmds.n++;
  const r = await h.souls([p.name, ...words], { ms: 150_000 }), a = r.lines.at(-1) ?? { ok: false, unread: (r.out + r.err).slice(-300) };
  if (a.ok === false) cmds.refused++;
  const quiet = ['look', 'pending'].includes(words[0]);
  log(`  ${p.name} $ ${words.join(' ')}${note ? ` (${note})` : ''} [${Math.round(r.ms / 100) / 10}s] ${quiet ? '' : cut(a, a.ok === false ? 700 : 420)}`);
  return a;
}
const own = (look) => [...(look.to_join ?? []), ...(look.in ?? [])].find((l) => WORD.test(l) && /^you are/.test(l));
const open = (look) => (look.to_join ?? []).filter((l) => WORD.test(l) && !/^you are/.test(l) && /join /.test(l));

async function takePlace(p, look, first = []) {
  const tried = new Set();
  // the commands an item or a line printed, in the order printed; a place for one alone (a cook) first where it is free
  for (const c of [...first, ...open(look).flatMap(printed)].filter((c) => c.startsWith('join '))) {
    if (tried.has(c)) continue; tried.add(c);
    const a = await cmd(p, tokens(c));
    if (a.ok !== false) { mem.get(p.id).joined = a.joined ?? true; return a; }
    if (tried.size >= 5) break;
  }
  if (GOAL === 'game') { log(`  ${p.name} found no place: watches`); return null; }
  stumble(tried.size ? 'no place taken' : 'no join printed', { soul: p.name, tried: [...tried], to_join: look.to_join, left: look.left });
  return null;
}
async function turn(p, items, why) {
  const t0 = Date.now(), m = mem.get(p.id), began = clock();
  const kinds = items.map((i) => i.what ?? i.rule ?? i.kind);
  log(`TURN ${p.name} (${why}): ${cut(items.map((i) => ({ kind: i.kind, what: i.what, rule: i.rule, why: i.why, try: i.try, moves: i.moves, yours: i.yours })), 900)}`);
  await cmd(p, ['pending']);
  const d = await h.souls(['direct', p.id]); cmds.n++;
  const wishes = d.lines.at(-1)?.souls?.[0]?.wishes ?? [];
  const look = await cmd(p, ['look']);
  const here = own(look);
  log(`  ${p.name} sees: ${cut(here ?? { open: open(look), left: look.left, soon: look.soon ?? look.events }, 700)}`);
  let did = '';
  // a member does what its line says: ask who stands in the way; an onlooker who is asked goes away, after ANSWER_S
  const ask = items.map((i) => /say --to (\S+) /.exec(i.try ?? '')).find(Boolean), called = items.find((i) => i.kind === 'called');
  if (ask && !mem.get(p.id).onlooker && process.env.ASKS === 'no') log(`TOLD TO ASK ${p.name}, and does not: ${ask[1]}`);
  else if (ask && !mem.get(p.id).onlooker) { const a = await cmd(p, ['say', '--to', ask[1], 'Please step aside: you stand where the build has to pass.']); log(`ASKED by ${p.name}: ${cut(a, 200)}`); turns.push({ at: began, soul: p.name, why, kinds, did: 'asked to step aside', s: Math.round((Date.now() - t0) / 1000) }); return; }
  if (called && mem.get(p.id).onlooker) {
    if (!mem.get(p.id).gone) { mem.get(p.id).gone = true; const wait = Number(process.env.ANSWER_S ?? 0); log(`CALLED ${p.name}: ${cut(called, 300)}; goes in ${wait} s`);
      void (async () => { await sleep(wait * 1000); const a = await cmd(p, ['act', `walk:${things.board}`, '--wait']); log(`STEPPED ASIDE ${p.name}: ${cut(a, 250)}`); })().catch((e) => log(e.message)); }
    turns.push({ at: began, soul: p.name, why, kinds, did: 'was asked', s: Math.round((Date.now() - t0) / 1000) }); return;
  }
  const invited = items.find((i) => /^invited:/.test(i.rule ?? ''));
  if (m.part && !m.did) {
    m.did = true; const { thing, role, host, name } = m.part;
    if (GOAL === 'meal') {
      if (host) await cmd(p, ['calendar', 'add', `Supper at ${name}`, '--place', thing, '--in', '3', '--for', '15']);
      let item = null;
      for (let n = 0; !item && n < 8; n++) { if (n) await sleep(2000); item = ((await cmd(p, ['calendar'])).items ?? []).find((i) => (i.title ?? '').startsWith(`Supper at ${name}`)); }
      if (!item) stumble('the notice never came up', name);
      else { const a = await cmd(p, ['rule', 'add', `item ${item.id}`, 'act', `join_${role}:${thing}`]); did = a.ok === false ? 'rule refused' : `follows ${name}`; if (a.ok === false) stumble('a rule that takes a place is refused', a); }
    } else { const a = await cmd(p, ['join', thing, ...(role ? [role] : [])]); did = a.ok === false ? 'join refused' : `joined as ${a.role ?? a.word}`; if (a.ok === false) stumble('the named place is refused', a);
      const g = a.ok !== false && printed(a.next).find((x) => x.startsWith('act ')); if (g) await cmd(p, [...tokens(g), '--wait']); }
  } else if (invited) {
    const yes = printed(invited.try).find((c) => /calendar interest/.test(c));
    if (!yes) stumble('an invitation prints no yes', invited);
    else { const a = await cmd(p, tokens(yes)); did = 'said yes';
      const on = printed(a).filter((c) => /^(join|rule) /.test(c)); if (on.length) log(`  ${p.name}: the yes prints ${JSON.stringify(on)}`); }
  } else if (here) {
    const mine = items.find((i) => ['your-turn', 'your-move'].includes(i.what));
    // what is open to it now: the item's own command, else the first of its `yours`
    const c = printed(mine?.try).find((x) => x.startsWith('act ')) ?? (mine?.what === 'your-turn' ? (/yours to send here: (\w+)/.exec(mine.yours ?? '')?.[1] && `act ${/yours to send here: (\w+)/.exec(mine.yours)[1]}:${mine.activity}`) : null)
      ?? (GOAL === 'game' && /your turn: send/.test(here) ? `act ${/yours to send here: (\w+)/.exec(here)[1]}:${/\(([0-9a-f]{32}-\d+)/.exec(here)[1]}` : null)
      ?? (GOAL === 'meal' && /the cook/.test(here) && !/\([0-9a-f]{32}-\d+, served/.test(here) ? `act serve:${/\(([0-9a-f]{32}-\d+)/.exec(here)[1]}` : null);
    const ended = marks.DONE && (GOAL !== 'meal' || !/, served/.test(here));
    if (ended) { const go = printed(here).find((x) => x.startsWith('leave ')); if (go) { await cmd(p, tokens(go)); did = 'let go'; for (const w of wishes) await h.souls(['direct', p.id, '--done', String(w.n)]); } else stumble('no way out printed', here); }
    else if (c) { let a = await cmd(p, [...tokens(c), '--wait']); did = `${c.split(':')[0]}${a.ok === false ? ' refused' : ''}`;
      for (let n = 0; n < 2 && a.ok !== false && GOAL === 'game'; n++) { const g = printed(a.next).find((x) => x.startsWith('act ')); if (!g) break; a = await cmd(p, [...tokens(g), '--wait']); } }
    else did = 'stays';
  } else if (m.part && !marks.DONE && why !== 'next') { const a = await cmd(p, ['join', m.part.thing, ...(m.part.role ? [m.part.role] : [])]); did = a.ok === false ? 'late: refused' : 'late: joined';
  } else if (!wishes.length) did = 'no wish';
  else if (GOAL === 'game' && open(look).length === 0 && !items.length) did = 'watches (no free place)';
  else if (marks.DONE) did = 'after the goal';
  else {
    const said = items.flatMap((i) => [i.try, i.why, i.join, i.words]).flatMap(printed);
    if (GOAL === 'meal' && !said.length && !(marks.start && Date.now() > marks.start)) { /* the wish says eat together: a table is open, go */ }
    const a = await takePlace(p, look, said);
    did = a ? `joined as ${a.role ?? a.word}` : 'no place';
    const g = a && printed(a.next).find((x) => x.startsWith('act ')); if (g) { const b = await cmd(p, [...tokens(g), '--wait']); did += `, ${g.split(':')[0]}${b.ok === false ? ' refused' : ''}`; }
  }
  turns.push({ at: began, soul: p.name, why, kinds, did, s: Math.round((Date.now() - t0) / 1000) });
  log(`END ${p.name}: ${did} (${Math.round((Date.now() - t0) / 1000)} s)`);
}
// everything said of the thing while nothing moves: by its members' look and by the world's own record
async function still() {
  const ids = { meal: [things.meal1, things.meal2], game: [things.piste], bay: [things.bay] }[GOAL];
  for (const id of ids) { const r = await world.god('describe', id); log(`STILL world ${cut(r, 3000)}`);
    if (GOAL === 'bay') for (const x of (r.holds ?? []).filter((x) => /activity/.test(x.kind))) log(`STILL build ${cut(await world.god('describe', x.id), 5000)}`); }
  for (const p of h.people.filter((p) => mem.get(p.id).part).slice(0, GOAL === 'bay' ? 9 : 2)) { const r = await h.souls([p.name, 'look']); log(`STILL ${p.name} ${cut(r.lines.at(-1), 1800)}`); }
}
async function sideBySide(list) { const q = [...list]; await Promise.all(Array.from({ length: SIDE_BY_SIDE }, async () => { while (q.length) await q.shift()(); })); }

// ---- the conductor --------------------------------------------------------------------------------------------------
const c = async (...words) => { const r = await h.souls(words); log(`$ ${words.join(' ')} [exit ${r.code}] ${cut(r.lines.at(-1) ?? r.out + r.err, 1600)}`); return r.lines.at(-1) ?? {}; };
async function next(ms) {
  let kid; const r = await Promise.race([h.souls(['next'], { ms: ms + 5000, onChild: (p) => { kid = p; } }), sleep(ms).then(() => null)]);
  if (!r) { kid?.kill('SIGTERM'); return []; }
  return r.lines.filter((l) => l.soul && l.kind);
}
try {
  const placed = await furnish(world);
  for (const k of ['board', 'meal1', 'meal2', 'piste', 'bay']) things[k] = placed[k].names?.['1'];
  await world.keep();
  h = await makeHome(world, castOf(N));
  for (const p of h.people) mem.set(p.id, {});
    const t0 = Date.now();
  log(`GOAL ${GOAL}: the owner says "${SAYS}"`);
  // 1. read once: what the thing's own page says (its places, who leads, what takes a place by a rule)
  const [first] = h.people, topic = { meal: 'shared meal', game: 'petanque piste', bay: 'rack bay' }[GOAL];
  await cmd(first, ['help', ...topic.split(' ')]); log(`look: ${cut(await cmd(first, ['look', { meal: things.meal1, game: things.piste, bay: things.bay }[GOAL]]), 2500)}`);
  // 2. a wish each: the thing, that Soul's place, who else comes
  const who = h.people, names = (l) => l.map((p) => p.name).join(', ');
  const parts = GOAL === 'meal' ? who.map((p, n) => ({ p, thing: n % 2 ? things.meal2 : things.meal1, name: n % 2 ? 'table 2' : 'table 1', role: n < 2 ? 'cook' : 'diner', host: n < 2 }))
    : GOAL === 'game' ? who.slice(0, 6).map((p, n) => ({ p, thing: things.piste, role: n % 2 ? 'side_b' : 'side_a', host: n === 0 }))
      : who.slice(0, CREW).map((p, n) => ({ p, thing: things.bay, role: null, host: n < Number(process.env.OPENERS ?? 1) }));
  for (const { p, ...part } of parts) { mem.get(p.id).part = part; const others = names(parts.filter((q) => q.p !== p && q.thing === part.thing).map((q) => q.p));
    await c('direct', p.id, `${SAYS} Your part: ${part.role ?? 'build'} at ${part.name ?? topic} (${part.thing})${GOAL === 'meal' && part.host ? ', and you put it on the calendar' : ''}. With you: ${others}.`); }
  // 3. the first turns at once: the leads', then the others' side by side
  let quiet = 0, items = [], watched = '';
  for (const lead of [true, false]) await sideBySide(parts.filter((x) => x.host === lead).map(({ p }) => () => turn(p, [], 'a first turn')));
  const looking = who.slice(CREW, CREW + Number(process.env.ONLOOKERS ?? 0)), find = async () => { for (let n = 0; n < 40; n++) { // the build the members are in: several joins in one second can open more than one, and the rest are empty
    const open = []; for (const x of (await world.god('describe', things.bay)).holds ?? []) if (/activity/.test(x.kind)) { const f = (await world.god('describe', x.id).catch(() => ({}))).fields ?? {}; open.push({ id: x.id, n: (f[4] ?? []).length }); }
    open.sort((a, b) => b.n - a.n); if (open.length > 1) log(`BUILDS ${JSON.stringify(open.map((o) => o.n))} members`); if (open[0]?.n) return open[0].id; await sleep(3000); } throw new Error('no build at the bay'); }, build = looking.length ? await find() : null;
  await sideBySide(looking.map((p) => async () => { mem.get(p.id).onlooker = true; await cmd(p, ['look']); const t = Date.now(), a = await cmd(p, ['join', things.bay]), s = Math.round((Date.now() - t) / 1000); log(`ONLOOKER ${p.name} ${a.ok === false ? `refused ${a.code ?? a.reason}` : 'got in'} after ${s} s`);
    if (a.ok === false) { const w = await cmd(p, ['act', `walk:${things.bay}`, '--wait']); log(`ONLOOKER ${p.name} walked to the bay: ${cut(w, 300)}`); } }));
  // the build's own record each time it changes, and where everyone stands once a minute
  log(`WATCHING build ${build}`);
  // for a reader: each stop with its reason, who is named and what that one holds, and where everyone stands then
  const bodies = new Map(), spot = async (p) => { const l = (await h.souls([p.name, 'look'])).lines.at(-1) ?? {}, near = [l.me ?? l.you ?? l.here ?? []].flat().find((x) => /^rack bay/.test(x)); return `${p.name}${mem.get(p.id).onlooker ? ' (onlooker)' : ''} ${/, ([\d.]+ m)\)/.exec(near ?? '')?.[1] ?? 'far'} ${l.doing ?? ''}`; };
  const bodyName = async (id) => { if (!bodies.has(id)) { const d = JSON.stringify(await world.god('describe', id).catch(() => null), (k, v) => typeof v === 'bigint' ? String(v) : v) ?? ''; bodies.set(id, h.people.find((p) => d.includes(p.id))?.name ?? id.slice(-6)); } return bodies.get(id); };
  let stopped = '';
  const stopLine = async (r) => { try {
    const words = JSON.stringify(r.fields?.[162] ?? r.fields?.['162'] ?? null, (k, v) => typeof v === 'bigint' ? String(v) : v) ?? '';
    let said = [...words.matchAll(/\[[23],"([0-9a-f]+)"\]/g)].map((m) => Buffer.from(m[1], 'hex').toString()).join(' | ');
    for (const [all, scope, n] of [...said.matchAll(/([0-9a-f]{32})[:-](\d+)/g)]) said = said.replaceAll(all, await bodyName(`${scope}-${n}`));
    if (said === stopped) return; stopped = said; log(`STOP ${said || 'none: it goes on'}`);
    if (said) log(`SPOTS ${(await Promise.all(who.slice(0, CREW + looking.length).map(spot))).join('; ')}`);
  } catch (e) { log(`stop line: ${e.message}`); } };
  const watching = build === null ? null : (async () => { for (let n = 0; !over && !marks['everyone let go']; n++) {
    const r = await world.god('describe', build).catch(() => ({})), f = JSON.stringify({ fields: r.fields, text: r.text });
    if (f !== watched) { watched = f; log(`BUILD ${cut(f, 2500)}`); await stopLine(r); }
    if (n % 20 === 0) for (const p of who.slice(0, CREW + looking.length)) { const l = (await h.souls([p.name, 'look'])).lines.at(-1) ?? {}; log(`WHERE ${p.name}${mem.get(p.id).onlooker ? ' (onlooker)' : ''} ${cut({ me: l.me ?? l.you ?? l.here, at: l.at_m ?? l.pos, doing: l.doing, in: own(l) }, 900)}`); }
    await sleep(3000); } })().catch((e) => log(`watching: ${e.message}`));
  while (Date.now() - t0 < LIMIT_MS && !marks['everyone let go']) {
    if (items.length) {
      const by = Map.groupBy(items, (i) => i.soul); log(`NEXT ${items.length} line(s) for ${by.size} Soul(s): ${[...by.keys()].map((id) => h.people.find((p) => p.id === id)?.name).join(', ')}`);
      await sideBySide([...by].map(([id, list]) => () => turn(h.people.find((p) => p.id === id), list, 'next'))); quiet = 0;
    } else if (quiet >= QUIET_MS) {
      const b = (await h.souls(['automation'])).lines.at(-1)?.budget;
      stumble('everything stands still', { quiet_s: quiet / 1000, budget: b, world: seen.last });
      const s = (await h.souls(['cast'])).lines.at(-1); log(`cast: ${cut(s, 3000)}`);
      await still();
      await sideBySide(parts.map(({ p }) => () => turn(p, [], 'the conductor looks after them'))); quiet = 0;
    }
    const t = Date.now(); items = await next(30_000); if (!items.length) quiet += Date.now() - t;
  }
  const auto = (await h.souls(['automation'])).lines.at(-1) ?? {};
  log(`BUDGET ${JSON.stringify(auto.budget)} ${JSON.stringify(auto.spent?.lastHour)}`);
  for (const r of (auto.turns ?? []).toReversed()) log(`ROW ${r.charged ? 'CHARGED' : 'free'} ${r.at} ${r.souls.map((id) => h.people.find((p) => p.id === id)?.name).join('+')} ${r.cause}${r.why ? ` (${r.why})` : ''}`);
  await c('cast'); await c('cast', '--json');
  for (const p of h.people) { const dir = join(h.home, 'souls', p.id, 'runtime'); for (const f of existsSync(dir) ? readdirSync(dir).filter((f) => /\.log$/.test(f)) : []) for (const l of readFileSync(join(dir, f), 'utf8').split('\n').filter((l) => /schedule:|plan|missed|busy:/.test(l)).slice(-12)) console.log(`LOG ${p.name} ${l.slice(0, 260)}`); }
  const after = await lively(world, h, Number(process.env.LIVELY_MIN ?? 11), placed.chairs).catch((e) => { log(`lively: ${e.stack}`); return { failed: e.message }; });
  const by = {}; for (const t of turns) by[t.why] = (by[t.why] ?? 0) + 1;
  for (const t of turns) console.log(`TURNROW ${JSON.stringify(t)}`);
  console.log(`RESULT ${JSON.stringify({ goal: GOAL, crew: GOAL === 'bay' ? CREW : undefined, openers: process.env.OPENERS, onlookers: process.env.ONLOOKERS, engine: process.env.ENGINE_ARM, client: process.env.CLIENT_REF, done: marks.DONE ?? null, marks, minutes: Math.round((Date.now() - t0) / 6000) / 10, turns: turns.length, by, commands: cmds, stumbles, last: seen.last, budget: auto.spent?.lastHour, after })}`);
} catch (e) { console.log(e.stack); code = 1; } finally { over = true; await recording; await h?.stop().catch(() => {}); await world.stop(); }
process.exit(code);
