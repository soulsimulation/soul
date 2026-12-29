// #6084 (K33): the page's basics for each Soul, read from this home's files and each Soul's own running client only.
// It sends nothing anywhere, starts no client and no model turn: a Soul whose client is down shows what is on disk.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { request } from '../daemon/client.mjs';
import { planOf, readSchedule } from '../schedule/schedule.mjs';
import { clientVersions } from '../upgrade/served.mjs';
import { openTrace } from '../stats/trace.mjs';
import { runtimeOf } from './home.mjs';
import { ruleMaker } from '../wake/wake.mjs';
import { habitSaid } from '../reflex/habit.mjs';
import { castView } from './cast.mjs';

const JOURNAL_LINES = 30;
const text = (v, most = 400) => (typeof v === 'string' ? v.slice(0, most) : null);
const json = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
const files = (dir) => { try { return readdirSync(dir); } catch { return []; } };
// A journal line is Markdown-escaped when written (memory-folder.mjs `md`); shown here as the words it holds.
const plain = (line) => line.replace(/^- /, '').replace(/\\([\\`*_{}[\]()#+\-.!|<>])/g, '$1');
const when = (w) => { const s = JSON.stringify(w ?? null); return s.length > 120 ? `${s.slice(0, 117)}…` : s; };

/** Where the Soul was last seen, from its presence files (`worlds/<key>.json`): the newest sighting first. */
function whereOf(dir) {
  const seen = files(join(dir, 'worlds')).filter((f) => f.endsWith('.json')).map((f) => json(join(dir, 'worlds', f))).filter((p) => p && typeof p === 'object');
  seen.sort((a, b) => String(b.lastSeen?.real ?? '').localeCompare(String(a.lastSeen?.real ?? '')));
  const p = seen[0];
  if (!p) return null;
  return { world: text(p.world, 80), place: text(p.place, 200), placeName: text(p.placeName, 200), posture: text(p.posture, 40),
    seenAt: text(p.lastSeen?.real, 40), worldDay: Number.isSafeInteger(p.worldDay) ? p.worldDay : null, time: text(p.time, 20) };
}

// #6201 (K50): where it stands now, from its client's own copy (`status` with `map`, as the overhead map reads it), or the
// last map kept on this computer (`runtime/map.json`): the named place its body is in, else the nearest and how far.
const inside = (outline, x, z) => {
  let a = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, zi] = outline[i], [xj, zj] = outline[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) a = !a;
  }
  return a;
};
function placeOnMap(map) {
  if (!Array.isArray(map?.me?.at)) return null;
  const [x, z] = map.me.at, places = Array.isArray(map.places) ? map.places : [];
  const within = places.find((p) => Array.isArray(p.outline) && p.outline.length > 2 && inside(p.outline, x, z));
  if (within) return { placeName: text(within.name, 200), metres: 0 };
  const near = places[0];
  return near ? { placeName: text(near.name, 200), metres: Math.round(Math.hypot(near.at[0] - x, near.at[1] - z)) } : { placeName: null, metres: null };
}
function whereNow(dir, status) {
  let map = status?.map ?? null, seenAt = null;   // live: now (no time, so an unchanged page reads the same)
  if (!map) { const kept = json(join(dir, 'runtime', 'map.json')); map = kept?.map ?? null; seenAt = text(kept?.readAt, 40); }
  const on = placeOnMap(map);
  return on ? { ...on, seenAt, live: !!status?.map } : null;
}

// #6201 (K50): the acts its client sent, newest first, from the client's own trace (`runtime/trace.jsonl`, `../stats/trace.mjs`):
// when, which verbs, and how each went. Its first act is there as soon as it is sent; nothing is asked of anyone.
const ACTS = 12;
function actsOf(dir) {
  const sent = new Map(), refusedHere = [];
  for (const r of openTrace(join(dir, 'runtime')).read()) {
    if (r?.k === 'send' && !r.bulk) sent.set(String(r.seq), { at: Number.isFinite(r.t) ? new Date(r.t).toISOString() : null, verbs: Array.isArray(r.verbs) ? r.verbs.slice(0, 5).map((v) => text(v, 60)) : null, local: r.cause === 'stopped-locally', answers: [] });
    else if (r?.k === 'answer') sent.get(String(r.seq))?.answers.push(r);
    else if (r?.k === 'cmd' && r.op === 'act' && typeof r.code === 'string') refusedHere.push({ at: Number.isFinite(r.t) ? new Date(r.t).toISOString() : null, verbs: null, outcome: 'refused', code: text(r.code, 60), by: 'client' });
  }
  const acts = [...sent.values()].map((a) => {
    const last = a.answers.at(-1), code = text([...a.answers].reverse().find((x) => typeof x.code === 'string')?.code, 60);
    const outcome = a.local ? 'refused' : !last ? 'waiting' : a.answers.some((x) => x.achieved) ? 'done'
      : /^refused|^expired/.test(String(last.cause)) ? 'refused' : a.answers.length > 1 ? 'ended' : 'going';
    return { at: a.at, verbs: a.verbs, outcome, ...(code ? { code } : {}), ...(a.local ? { by: 'client' } : {}) };
  });
  const all = [...acts, ...refusedHere].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { count: all.length, lastAt: all[0]?.at ?? null, list: all.slice(0, ACTS) };
}

/** The newest journal lines, newest first, from `memory/journal/<day>.md`: today's client and Souls brought over alike. */
function journalOf(dir) {
  const folder = join(dir, 'memory', 'journal'), days = files(folder).filter((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f)).sort().reverse();
  const lines = [];
  for (const f of days) {
    if (lines.length >= JOURNAL_LINES) break;
    let body; try { body = readFileSync(join(folder, f), 'utf8'); } catch { continue; }
    const day = f.slice(0, 10), rows = body.split('\n').filter((l) => l.startsWith('- ')).reverse();
    for (const l of rows.slice(0, JOURNAL_LINES - lines.length)) lines.push({ day, line: text(plain(l), 600) });
  }
  return { days: days.length, newest: days[0]?.slice(0, 10) ?? null, lines };
}

/** The automatic parts as the Soul's client last saved them: wake rules and their budget, reflexes and the schedule. */
export function automationOf(dir, state, now) {
  const wake = state?.wake ?? {}, reflex = state?.reflex ?? {}, marks = state?.schedule?.marks ?? {};
  const read = readSchedule(join(dir, 'memory', 'schedule.md'));
  return {
    saved: !!state,
    wakes: (Array.isArray(wake.rules) ? wake.rules : []).map((r) => ({ id: text(r.id, 40), by: ruleMaker(r), why: text(r.why, 200) ?? when(r.when), called: r.called === true, fired: Number(r.fired) || 0, expiresAt: Number.isFinite(r.expiresAt) ? new Date(r.expiresAt).toISOString() : null })),
    budget: wake.budget ? { hour: typeof wake.budget.hour === 'number' || typeof wake.budget.hour === 'string' ? wake.budget.hour : null, day: Number.isSafeInteger(wake.budget.day) ? wake.budget.day : null } : null,
    queued: Array.isArray(wake.queue) ? wake.queue.length : 0,
    deliveredLastDay: Array.isArray(wake.delivered) ? wake.delivered.filter((t) => Number.isFinite(t) && now - t < 86_400_000).length : 0,
    habits: (Array.isArray(state?.habits?.rules) ? state.habits.rules : []).map((r) => { try { return text(habitSaid(r, now), 600); } catch { return null; } }).filter(Boolean),
    reflexes: (Array.isArray(reflex.rules) ? reflex.rules : []).map((r) => ({ id: text(r.id, 40), when: when(r.when), send: text(r.send?.verb, 80), fired: Number(r.fired) || 0 })),
    schedule: read.entries.map((e) => ({ id: text(e.id, 40), line: text(planOf(e.line).text, 300), by: planOf(e.line).by, status: marks[e.key]?.missed ? 'missed' : marks[e.key] ? 'due or sent' : 'waiting' })),
    scheduleUnread: read.bad.length,
  };
}

/** Connected, and current: the client running is the one installed, and no newer one is known to be served. */
function clientOf(status, versions) {
  const running = text(status?.daemonClient?.version, 20), installed = versions.local, latest = versions.latest;
  const current = !status ? 'not running'
    : !running ? (installed ? 'unknown' : 'source')
      : installed && running !== installed ? 'restart'
        : latest && latest !== running ? 'behind' : 'current';
  return { running: !!status, connected: !!status?.connected, version: running, installed, latest, current };
}

/** One answer per Soul in `souls` (`{id}` rows). `now` is ms. */
export async function soulBasics(home, souls, { now = Date.now(), within = 1500 } = {}) {
  let versions = { local: null, latest: null };
  try { versions = clientVersions(home); } catch { /* none readable */ }
  return Promise.all(souls.map(async ({ id }) => {
    const dir = join(home, 'souls', id), state = json(join(dir, 'runtime', 'daemon.json')); // the daemon's saved state
    let status = null;
    // `peek`: the page's read takes nothing the agent's next answer carries (reflexes fired, a missed schedule) (#6110)
    try { const st = await request(runtimeOf(home, id).socket, { op: 'status', peek: true, map: true }, within); if (st?.ok && st.soul === id) status = st; } catch { /* not running */ }
    const line = status ? status.now : state?.now, acts = actsOf(dir);
    return {
      soul: id,
      where: whereOf(dir),
      now: whereNow(dir, status),
      acts,
      doing: { status: text(line?.text ?? line, 200), inWorld: status ? status.in_world !== false : null, say: text(status?.say, 300),
        lastActAt: text(state?.lastActAt, 40) ?? acts.lastAt, unanswered: Array.isArray(status?.unanswered) ? status.unanswered.length : null, lastCommand: status?.lastCommand ? { op: text(status.lastCommand.op, 40), at: text(status.lastCommand.at, 40) } : null },
      client: clientOf(status, versions),
      automation: automationOf(dir, state, now),
      journal: journalOf(dir),
    };
  }));
}

/** souls#6439: the home's unattended Souls, the items waiting for them and since when no listener held them, as
 *  `cast` counts them (cast.mjs `unattendedOf`): the first screen's banner. A read: nothing is sent, no turn starts. */
export async function unattendedNow(home, souls, opts = {}) {
  return (await castView({ home, souls: souls.map(({ id, name, world }) => ({ id, name, world })), ...opts })).unattended;
}

/** A link the page may open: an https: address, or the page of a world on this machine itself (a local world). */
const SERVED_MS = 10 * 60_000, asked = new Map();
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);
const openable = (link) => { try { const u = new URL(link); return u.protocol === 'https:' || (u.protocol === 'http:' && LOOPBACK.has(u.hostname)); } catch { return false; } };

/**
 * souls#6440: the first screen's Moments, the home's rows of `moments` (../shoot/moments.mjs) for seven days, newest
 * first, each with what the page may offer: the moment's link on the world's page (none when the world no longer serves
 * its day), its kept still and clip, and a clip to make (recordings on for the Soul that would film it, and a browser
 * that can draw); with recordings on and no browser, the client's own sentence (`cannotDraw`) instead. `browser` is
 * whether this machine has one; `served(world, day)` is for tests. A read: one HEAD per world and day, nothing sent.
 */
export async function homeMoments(home, souls, { browser = false, env = {}, served = null } = {}) {
  const [{ momentsOf, markServed, servedDay }, { readRecordings, summaryOf }, { cannotDraw, MISSING }] = await Promise.all([import('../shoot/moments.mjs'), import('../shoot/recordings.mjs'), import('../shoot/clip.mjs')]);
  // The page reads every few seconds: each world and day is asked once in SERVED_MS, not on every read.
  const worlds = json(join(home, 'config.json'))?.worlds ?? {};
  served ??= (world, day) => {
    const base = typeof worlds[world]?.history === 'string' ? worlds[world].history : null, key = `${base} ${day}`, had = asked.get(key);
    if (had && Date.now() - had.at < SERVED_MS) return had.answer;
    const answer = servedDay(base, day); asked.set(key, { at: Date.now(), answer }); return answer;
  };
  const rows = await markServed(home, momentsOf(home, souls, { days: 7, env }), { served });
  const kept = new Map(souls.map(({ id }) => { const dir = join(home, 'souls', id), r = readRecordings(dir); return [id, { on: r.on && !r.unreadable, ...summaryOf(r, dir) }]; }));
  // The sentence is the agent's (`recordings clip`); its note to the agent is left out for the owner's page.
  const cannot = (link) => cannotDraw(MISSING.browser.replace(/ \(.*\)$/, ''), link);
  const shaped = rows.map((r) => {
    const gone = r.served === 'no', link = !gone && r.link && openable(r.link) ? r.link : null, by = r.film?.soul ?? null, rec = by ? kept.get(by) : null;
    const clip = by && rec?.clips?.some((c) => c.record === r.film.record) ? { soul: by, record: r.film.record } : null;
    const still = r.still ?? (by && rec?.items.some((i) => i.record === r.film.record) ? { soul: by, record: r.film.record } : null);
    const canClip = !!(link && rec?.on && !clip);
    return { id: r.id, at: r.at, worldTime: r.worldTime, place: r.place?.name ?? null, souls: r.souls, text: r.text, served: r.served, gone, link,
      film: by, still, clip, make: canClip && browser, cannot: canClip && !browser ? cannot(link) : null };
  });
  const off = souls.filter(({ id }) => { const r = kept.get(id); return r && !r.on && !r.unreadable; }).map(({ id, name }) => ({ soul: id, name: name ?? id }));
  return { days: 7, rows: shaped, browser: !!browser, off };
}
