// One goal for ten made-up Souls, led by one scripted conductor that does only what the help pages say (soulsimulation/soulsimulation#9535).
// The goal is done only when the world's own state says so (read through the creator's `describe`, never from an answer
// a Soul got). Where the pages or the answers give no way on, the script says STUMBLE, does the least that helps, and
// the goal then does not count as done by the pages.
//   node goal.mjs meal|game|bay
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { castOf, clock, cut, furnish, log, makeHome, sleep, startWorld } from './world.mjs';

const GOAL = process.argv[2], N = 10, SIDE_BY_SIDE = 5, THINK_MS = 4000, QUIET_MS = 150_000;
const LIMIT_MS = { meal: 30, game: 45, bay: 30 }[GOAL] * 60_000;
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
  const invited = items.find((i) => /^invited:/.test(i.rule ?? ''));
  if (GOAL === 'meal' && m.host && !m.posted && wishes.length) {
    m.posted = true;
    for (const [k, table] of [things.meal1, things.meal2].entries()) {
      await cmd(p, ['calendar', 'add', `Supper at table ${k + 1}`, '--place', table, '--in', '5', '--for', '15']);
      let item = null;
      for (let n = 0; !item && n < 8; n++) { await sleep(2000); item = ((await cmd(p, ['calendar'])).items ?? []).find((i) => new RegExp(`Supper at table ${k + 1}`).test(i.title ?? '')); }
      if (!item) { stumble('the notice never came up', ''); continue; }
      for (const q of h.people.filter((q, n) => q.id !== p.id && n % 2 === k)) await cmd(p, ['invite', q.name, '--to', item.id]);
      if (k === 0) m.event = item.id;
    }
    did = 'posted two suppers and asked the others';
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
  h = await makeHome(world, castOf(N));
  for (const p of h.people) mem.set(p.id, {});
  mem.get(h.people[0].id).host = true;
  const t0 = Date.now();
  log(`GOAL ${GOAL}: the owner says "${SAYS}"`);
  if (GOAL === 'meal') { await c('direct', 'all', 'Eat supper with the others at the meal tables when you are asked.'); await c('direct', h.people[0].id, `${SAYS} You ask the others: put it on the calendar and invite them.`); }
  else await c('direct', 'all', SAYS);
  let quiet = 0, items = await next(45_000);
  if (!items.length) {
    stumble('no Soul has its first turn after a wish', 'help director serves only Souls with items; `direct` answered that a wish starts no turn by itself');
    await sideBySide((GOAL === 'meal' ? h.people.slice(0, 1) : h.people).map((p) => () => turn(p, [], 'the conductor gives a first turn')));
  }
  while (Date.now() - t0 < LIMIT_MS && !marks['everyone let go']) {
    if (items.length) {
      const by = Map.groupBy(items, (i) => i.soul); log(`NEXT ${items.length} line(s) for ${by.size} Soul(s): ${[...by.keys()].map((id) => h.people.find((p) => p.id === id)?.name).join(', ')}`);
      await sideBySide([...by].map(([id, list]) => () => turn(h.people.find((p) => p.id === id), list, 'next'))); quiet = 0;
    } else if (quiet >= QUIET_MS) {
      const b = (await h.souls(['automation'])).lines.at(-1)?.budget;
      stumble('everything stands still', { quiet_s: quiet / 1000, budget: b, world: seen.last });
      const s = (await h.souls(['cast'])).lines.at(-1); log(`cast: ${cut(s, 3000)}`);
      await sideBySide(h.people.map((p) => () => turn(p, [], 'the conductor sees nobody move'))); quiet = 0;
    }
    const t = Date.now(); items = await next(30_000); if (!items.length) quiet += Date.now() - t;
  }
  const auto = (await h.souls(['automation'])).lines.at(-1) ?? {};
  log(`BUDGET ${JSON.stringify(auto.budget)} ${JSON.stringify(auto.spent?.lastHour)}`);
  for (const r of (auto.turns ?? []).toReversed()) log(`ROW ${r.charged ? 'CHARGED' : 'free'} ${r.at} ${r.souls.map((id) => h.people.find((p) => p.id === id)?.name).join('+')} ${r.cause}${r.why ? ` (${r.why})` : ''}`);
  await c('cast'); await c('cast', '--json');
  for (const p of h.people) { const dir = join(h.home, 'souls', p.id, 'runtime'); for (const f of existsSync(dir) ? readdirSync(dir).filter((f) => /\.log$/.test(f)) : []) for (const l of readFileSync(join(dir, f), 'utf8').split('\n').filter((l) => /schedule:|plan|missed|busy:/.test(l)).slice(-12)) console.log(`LOG ${p.name} ${l.slice(0, 260)}`); }
  const by = {}; for (const t of turns) by[t.why] = (by[t.why] ?? 0) + 1;
  for (const t of turns) console.log(`TURNROW ${JSON.stringify(t)}`);
  console.log(`RESULT ${JSON.stringify({ goal: GOAL, client: process.env.CLIENT_REF, done: marks.DONE ?? null, marks, minutes: Math.round((Date.now() - t0) / 6000) / 10, turns: turns.length, by, commands: cmds, stumbles, last: seen.last, budget: auto.spent?.lastHour })}`);
} catch (e) { console.log(e.stack); code = 1; } finally { over = true; await recording; await h?.stop().catch(() => {}); await world.stop(); }
process.exit(code);
