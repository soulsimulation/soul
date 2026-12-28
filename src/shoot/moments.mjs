// K56 (soulsimulation/soulsimulation#6208; docs/design/multi-soul-director.md section 8): `moments`, the cast's shot list. The
// notable events of every Soul of the home, the ones the dashboard's day shows (../home/soul-day.mjs), merged into one
// list, newest first, so a director need not remember or re-read five days to know what is worth a picture.
//
//   moments [--day YYYY-MM-DD] [--days n] [--json]
//
// A row is one moment: events of the home's Souls at one place, each within TOGETHER_MS of the row's last, are one row
// (a meetup of three is one row). It says when (real time, and the world's day and time where memory has it), the named
// place, which Souls of the home were there, one line of what happened, the link that opens the world's page at that
// moment and place, whether a still exists, and whether the world still serves that moment. `recordings film <row id>`
// films a row as K35 films a record (`recall.mjs`, loaded by the home commands alone), on the filming Soul's own yes (`recordings on`).
//
// A read of the home's own records: each Soul's memory log and recordings index. The one question asked of a world is
// whether its public history still holds the moment's day (`history/everyone/events/<day>`, the index any viewer reads),
// one HEAD per world and day listed, with a short timeout; no answer is `unknown`. Nothing is started or sent.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readLog } from '../soul/digest.mjs';
import { fetchFresh } from '../home/fetch.mjs';
import { soulDay } from '../home/soul-day.mjs';
import { momentAddress, pageFor, placeOfRecord, readRecordings } from './recordings.mjs';
import { DAY, keys } from '../history/history.mjs';
import { cleanName } from '../soul/clean.mjs';

export const USAGE = 'moments [--day YYYY-MM-DD] [--days n] [--json]';
/** Events at one place this close to a row's last are that row, ms. */
export const TOGETHER_MS = 120_000;
/** The answer's characters by default; one row's line of what happened, characters. */
export const ANSWER_MOST = 2000, TEXT_MOST = 160;
export const DAYS = 7, DAYS_MOST = 31, ASK_MS = 1500, ASKS_MOST = 8;
/** A row's id: `m` and ten hex digits, from its first event. */
export const ROW_ID = /^m[0-9a-f]{10}$/;
const fail = (code, detail) => Object.assign(new Error(detail), { code });
const flat = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim();
const pad = (n) => String(n).padStart(2, '0');
/** A time on this computer's calendar, to the minute: the day the dashboard and `--day` use. */
const local = (at) => { const d = new Date(at); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const clip = (t, n) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

/** Where each record of a Soul's memory happened: id → {place, world, name, at}, and the placed ones in time order. */
function placesOf(soulDir) {
  const byId = new Map(), placed = [];
  for (const { value: v } of readLog(soulDir)) {
    const place = placeOfRecord(v);
    if (!place) continue;
    const world = typeof v.world === 'string' ? v.world : null;
    const row = { place, world, name: cleanName(v.seen?.[place]) || null, at: v.at };
    byId.set(v.id, row); placed.push(row);
  }
  placed.sort((a, b) => a.at.localeCompare(b.at));
  return { byId, placed };
}

/** The place of a day's entry: its own record's, else where the Soul last arrived before it that day. */
function placeOfEntry(entry, { byId, placed }) {
  const own = (entry.film && byId.get(entry.film)) ?? entry.refs.map((r) => byId.get(r)).find(Boolean);
  if (own) return own;
  const day = entry.at.slice(0, 10);
  return placed.filter((p) => p.at <= entry.at && p.at.slice(0, 10) === day).at(-1) ?? null;
}

/** A place as the page knows it (memory keys it by its world, "<world>:<id>", as recordings.mjs momentOf reads it) and named. */
const placeOf = (p) => {
  const bare = p.world && p.place.startsWith(`${p.world}:`) ? p.place.slice(p.world.length + 1) : p.place;
  return { id: p.place, bare, name: p.name ?? bare };
};

/**
 * The moments of the home: `souls` are listSouls's rows ({id, name, world}). Rows newest first, each with every event
 * in it. `day` keeps one calendar day; `days` the newest n days that have any; `of` the rows that Soul was in, told whole,
 * under the ids they have in the whole list.
 */
export function momentsOf(home, souls, { day = null, days = DAYS, of = null, env = {} } = {}) {
  const events = [];
  const on = new Map();
  for (const s of souls) {
    const dir = join(home, 'souls', s.id), places = placesOf(dir);
    on.set(s.id, readRecordings(dir).on);
    for (const d of soulDay(dir, { days: day || of ? 366 : days }).days) {
      if (day && d.day !== day) continue;
      for (const e of d.entries) {
        const p = placeOfEntry(e, places);
        events.push({ soul: s.id, name: s.name ?? s.id, world: p?.world ?? s.world ?? null, day: d.day, at: e.at, when: e.when ?? null, text: e.text, ...(e.said ? { said: e.said } : {}),
          refs: e.refs, film: e.film ?? null, recording: e.recording ?? null, place: p ? placeOf(p) : null });
      }
    }
  }
  events.sort((a, b) => a.at.localeCompare(b.at) || a.soul.localeCompare(b.soul));
  // One row per place and stretch: an event joins the open row at its place whose last event is within TOGETHER_MS.
  const rows = [], open = new Map();
  for (const e of events) {
    const key = e.place ? `${e.world} ${e.place.id}` : null, row = key ? open.get(key) : null;
    if (row && Date.parse(e.at) - Date.parse(row.last) <= TOGETHER_MS) { row.events.push(e); row.last = e.at; continue; }
    const fresh = { first: e, last: e.at, events: [e] };
    rows.push(fresh); if (key) open.set(key, fresh);
  }
  const shaped = rows.map((r) => shapeRow(home, r, on, env)).filter((r) => !of || r.souls.some((s) => s.id === of));
  const kept = [...new Set(shaped.map((r) => r.day))].sort((a, b) => b.localeCompare(a)).slice(0, day ? 1 : days);
  return shaped.filter((r) => kept.includes(r.day)).sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id));
}

function shapeRow(home, { first, last, events }, on, env) {
  const souls = [...new Map(events.map((e) => [e.soul, { id: e.soul, name: e.name }])).values()];
  // One line: each Soul's sentences in turn while they fit, arrivals last, the rest counted.
  const arrival = (e) => /^(?:Went to|Arrived at) /.test(e.text);
  const lines = [...new Set([...events.filter((e) => !arrival(e)), ...events.filter(arrival)].map((e) => `${e.name}: ${e.text}`))];
  let text = '';
  for (const [k, l] of lines.entries()) {
    const rest = lines.length - k - 1, next = text ? `${text} ${l}` : l;
    if (next.length <= TEXT_MOST - (rest ? 12 : 0)) { text = next; continue; }
    text = text ? `${text} (+${rest + 1} more)` : `${clip(l, TEXT_MOST - 12)}${rest ? ` (+${rest} more)` : ''}`;
    break;
  }
  const still = events.find((e) => e.recording);
  // The record to film: one with a place of its own, of a Soul whose owner said yes if any did; else a record placed
  // where its Soul last arrived, filmed at that place and its own time (`moment`).
  const pick = (list) => list.find((e) => on.get(e.soul)) ?? list[0] ?? null;
  const own = pick(events.filter((e) => e.film)), placed = own ? null : pick(events.filter((e) => e.place && e.refs.length));
  const film = own ? { soul: own.soul, record: own.film }
    : placed ? { soul: placed.soul, record: placed.refs[0], moment: { at: placed.at, worldUs: Date.parse(placed.at) * 1000, place: placed.place.bare, world: placed.world, name: placed.place.name } } : null;
  const worldUs = Date.parse(first.at) * 1000;
  let link = null;
  // The page as `recordings film` finds it: SOULS_PAGE, else the world's in config.json.
  if (first.place) try { link = momentAddress(pageFor(home, first.world, { env }), { place: first.place.bare, worldUs }); } catch { /* no page for this world */ }
  return {
    id: `m${createHash('sha256').update(`${first.soul}|${first.refs[0] ?? first.at}`).digest('hex').slice(0, 10)}`,
    day: first.day, at: first.at, last, world: first.world, worldTime: events.find((e) => e.when)?.when ?? null, worldUs,
    place: first.place, souls, text,
    link, still: still ? { soul: still.soul, record: still.recording } : null, film,
    events: events.map(({ soul, at, text: t, said, refs }) => ({ soul, at, text: t, ...(said ? { said } : {}), refs })),
  };
}

/** The world's history base for `world`, from config.json, or null. */
function historyBase(home, world) {
  try { const w = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).worlds?.[world]; return typeof w?.history === 'string' ? w.history : null; } catch { return null; }
}

/** Whether a world still serves a day of its history: a HEAD of that day's public event index. yes, no or unknown. */
export async function servedDay(base, day, { fetchFn = fetchFresh, ms = ASK_MS } = {}) {
  if (!base) return 'unknown';
  try {
    const r = await fetchFn(new URL(keys.events(day), base), { method: 'HEAD', signal: AbortSignal.timeout(ms) });
    return r.ok ? 'yes' : r.status === 404 || r.status === 410 ? 'no' : 'unknown';
  } catch { return 'unknown'; }
}

/** Each row's `served`, asking each world and day once, at most ASKS_MOST of them, all at once. */
export async function markServed(home, rows, { served = null } = {}) {
  const asks = new Map();
  for (const r of rows) {
    const key = `${r.world} ${Math.floor(r.worldUs / DAY)}`;
    if (!asks.has(key) && asks.size < ASKS_MOST) asks.set(key, { world: r.world, day: Math.floor(r.worldUs / DAY) });
  }
  const answers = new Map(await Promise.all([...asks].map(async ([key, a]) => [key, served ? await served(a.world, a.day) : await servedDay(historyBase(home, a.world), a.day)])));
  for (const r of rows) r.served = answers.get(`${r.world} ${Math.floor(r.worldUs / DAY)}`) ?? 'unknown';
  return rows;
}

/** One row as the director reads it. */
export function lineOf(r) {
  const when = `${local(r.at)}${r.worldTime ? ` (world day ${r.worldTime.worldDay}${r.worldTime.time ? ` ${r.worldTime.time}` : ''})` : ''}`;
  return [`${r.id} ${when} ${r.place?.name ?? 'place unknown'}: ${r.souls.map((s) => s.name).join(', ')}`, r.text,
    `still ${r.still ? 'yes' : r.film ? 'no' : 'no (no place on record)'}, world ${r.served === 'yes' ? 'serves it' : r.served === 'no' ? 'no longer serves it' : 'not known to serve it'}`,
    ...(r.link ? [r.link] : [])].join(' | ');
}

/** The answer within ANSWER_MOST characters: rows newest first while they fit, the rest counted. */
export function fitRows(rows) {
  const answer = { ok: true, moments: [] };
  if (!rows.length) return { ...answer, note: 'no notable moment in these days\' memory' };
  const fits = (a) => JSON.stringify(a).length <= ANSWER_MOST;
  for (const [k, r] of rows.entries()) {
    const more = rows.length - k - 1;
    const next = { ...answer, moments: [...answer.moments, lineOf(r)], ...(more ? { more: `${more} more: moments --json` } : {}) };
    if (!fits(next)) { answer.more = `${rows.length - k} more: moments --json`; break; }
    Object.assign(answer, next);
  }
  return answer;
}

/** `moments …` for the home's Souls (`souls`, listSouls's rows). `served(world, day)` is for tests. */
export async function momentsCommand(home, args, { souls, of = null, served = null, env = {} } = {}) {
  const at = (flag) => { const k = args.indexOf(flag); if (k < 0) return undefined; const v = args[k + 1]; if (v === undefined || v.startsWith('--')) throw fail('moments-usage', USAGE); return v; };
  const day = at('--day') ?? null, daysWord = at('--days');
  const known = new Set(['--day', '--days', '--json']);
  if (args.some((a, k) => (a.startsWith('--') ? !known.has(a) : !['--day', '--days'].includes(args[k - 1])))) throw fail('moments-usage', USAGE);
  if (day !== null && !/^\d{4}-\d\d-\d\d$/.test(day)) throw fail('moments-usage', '--day is YYYY-MM-DD');
  const days = daysWord === undefined ? DAYS : Number(daysWord);
  if (!Number.isSafeInteger(days) || days < 1 || days > DAYS_MOST) throw fail('moments-usage', `--days is 1 to ${DAYS_MOST}`);
  const rows = await markServed(home, momentsOf(home, souls, { day, days, of, env }), { served });
  if (args.includes('--json')) return { ok: true, moments: rows.map(({ worldUs: _w, ...r }) => r) };
  return fitRows(rows);
}

/** A row of the list by its id, from every day memory keeps: what `recordings film <row id>` films. */
export function rowById(home, souls, id) {
  return momentsOf(home, souls, { days: 366 }).find((r) => r.id === id) ?? null;
}
