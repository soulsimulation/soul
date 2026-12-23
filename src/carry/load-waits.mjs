// soulsimulation/soulsimulation#8109: a crew's load stays up while it may not come down where it is, and with it the
// leave of the last one who holds it: the world keeps that leave until the load rests (one before
// soulsimulation/soulsimulation#9559 has it refused `act.timed-out` after 30 s all the same). It says why on the crew, `souls:set-down-waiting {1: crew, 2: load, 3: the rule, 4: what set it down,
// 5: [the bodies in the way, one a member may not see as `souls:somebody`], 7: where it goes down instead}` (worldd's `say_waiting`). This turns that event into
// what a member is told: what it waits for, who stands there, and what to do.
import { decode, idText } from '../brief/copy.mjs';
import { textOf } from '../daemon/stuck.mjs';
import { plainName } from '../soul/home.mjs';

export const LOAD_WAITS = 'souls:set-down-waiting';
const ID = /^[0-9a-f]{32}-\d+$/;
/** The acts that let go of a load. */
const LETS_GO = new Set(['activity:leave', 'carry:set-down']);
/** How long after the world said it a wait may still be an act's reason. The world says it once, not each tick. */
export const WAIT_FRESH_MS = 120_000;
/** One that has gone this far, mm, stands somewhere else. */
const MOVED_MM = 500;
/** Another's word for a reader: one line, short, with no mark that closes a command's quotes or is not seen. */
export const shown = (v, most = 40) => [...plainName(String(v ?? '').replace(/`/g, ' '), 400)].slice(0, most).join('').trim();

/** Field 5's bodies, null for one kept from a member (the world's `souls:somebody`). */
export function bodiesOf(v) {
  if (Array.isArray(v)) return v.map((x) => (ID.test(String(x)) ? x : null));
  try { const d = decode(Buffer.from(String(v), 'hex')); return Array.isArray(d) ? d.map((x) => (Array.isArray(x) ? idText(x) : null)) : []; } catch { return []; }
}

/** An event's wait, `{activity, load, rule, bodies}`; null for any other event, and for one that names no load or says
 *  that it goes down beside (its field 7). */
export function loadWaitOf(ev) {
  const f = ev?.name === LOAD_WAITS ? ev.fields ?? {} : null;
  if (!f || !ID.test(String(f[1] ?? '')) || !ID.test(String(f[2] ?? '')) || (f[7] !== undefined && f[7] !== null)) return null;
  return { activity: f[1], load: f[2], rule: textOf(f[3]) ?? '', bodies: f[5] == null ? [] : bodiesOf(f[5]) };
}

/** Whether wait `w` still holds: this Soul (`mine`) is in the crew, and the crew still has the load. */
export const stillWaits = (rows, w, mine) => Boolean(rows.get(w.activity)?.members?.some((m) => mine.includes(m.body) || mine.includes(m.soul)))
  && rows.get(w.load)?.parent === w.activity;

/** Where `poses` has `id` standing; null while it moves, or with no place. */
const standing = (poses, id) => { const p = poses.get(id); return p?.moving ? null : p?.at ?? null; };

/** Where this Soul's body and the bodies wait `w` names stand now, from the copy's `poses`: kept with the wait. */
export function standsOf(rows, poses, w, mine) {
  const own = [...rows.values()].filter((r) => mine.includes(r.soul)).map((r) => r.id);
  return new Map([...own, ...w.bodies.filter((b) => rows.has(b))].map((id) => [id, { in: rows.get(id).parent, at: standing(poses, id), own: own.includes(id) }]));
}

/** Whether wait `w` (its `at` when the world said it, its `stands` then) is still why the load stays up at `now`: it
 *  holds, is fresh, this Soul has not walked on with the load, and not every body in the way has gone. */
export function stillWhy(rows, poses, w, mine, now) {
  if (!stillWaits(rows, w, mine) || now - w.at > WAIT_FRESH_MS) return false;
  const there = ([id, was]) => { const p = standing(poses, id); return rows.get(id)?.parent === was.in && (!p || !was.at || Math.hypot(p[0] - was.at[0], p[2] - was.at[2]) <= MOVED_MM); };
  const stood = [...w.stands], others = stood.filter(([, s]) => !s.own);
  return stood.filter(([, s]) => s.own).every(there) && (!others.length || others.length < w.bodies.length || others.some(there));
}

/** What wait `w` is, in words: `why` it cannot come down, naming only bodies this Soul's copy holds ("somebody" else),
 *  and what to do (`next`), where another stands by its id alone: a name there would be read as part of a command.
 *  `asked`: this Soul's leave stands already, so `next` is what clears the way (null: nothing), never the leave again. */
export function loadWaitWords(rows, w, mine = [], asked = false) {
  const known = w.bodies.map((b) => rows.get(b)).filter((r) => r?.name), own = known.some((r) => mine.includes(r.id) || mine.includes(r.soul));
  const others = known.filter((r) => !mine.includes(r.id) && !mine.includes(r.soul)), named = others.slice(0, 3);
  const more = (w.rule === 'edit.would-bury' && !w.bodies.length ? 1 : w.bodies.length - known.length) + others.length - named.length;
  const who = [...(own ? ['you'] : []), ...named.map((r) => `${shown(r.name) || 'a body'} (${r.id})`), ...(more ? [own || named.length ? 'somebody else' : 'somebody'] : [])];
  const them = who.length > 1 ? `${who.slice(0, -1).join(', ')} and ${who.at(-1)}` : who[0], stand = own || who.length > 1 ? 'stand' : 'stands', rule = shown(w.rule, 60);
  const why = !them ? (w.rule === 'carry.no-clear-ground' ? 'no ground under the load or beside it is clear' : `the load may not rest here${rule ? ` (${rule})` : ''}`)
    : w.rule === 'edit.would-cut-off' ? `where the load would come down, it would shut ${them} in`
      : `${them} ${stand} where the load would come down${w.rule === 'carry.no-clear-ground' ? ', and no ground beside it is clear' : ''}`;
  const again = `\`carry leave ${w.activity}\``;
  const ask = named.length ? `ask ${named.length > 1 ? 'each of them' : 'them'} to step aside: ${named.map((r) => `\`say --to ${r.id} "<words>"\``).join(', ')}` : null;
  const clear = own || ask ? [...(own ? ['step clear of the load yourself'] : []), ...(ask ? [ask] : [])].join('; ') : null;
  if (asked) return { why, next: clear };
  const next = clear ? `${clear}; then let go: ${again}`
    : them ? `it comes down once they have moved on: let go again: ${again}`
      : (rows.get(w.activity)?.members?.length ?? 0) > 1 ? `carry it on together to open ground: \`carry to ${w.activity} <x>,<z>\`, or let go again: ${again}` : `let go again: ${again}`;
  return { why, next };
}

/** What a member is told as the world says it, as a note for `next`, `stream` and `events`. `asked`: its leave stands. */
export function loadWaitNote(rows, w, mine = [], asked = false) {
  const { why, next } = loadWaitWords(rows, w, mine, asked);
  return { kind: 'activity', what: 'load-waits', activity: w.activity, load: w.load, note: `the load stays up, and whoever holds it last cannot let go yet: ${why}`, next: asked ? `${next ? `${next}; ` : ''}${LEAVE_KEPT}` : next };
}

/** What a leave that stands comes to by itself. */
export const LEAVE_KEPT = 'your leave is kept and goes through once that clears';

/** The line a Soul outside the crew is told when it stands where that crew's load has to come down. */
export const IN_LOADS_WAY = 'in-loads-way';
/** How far past where it stands a step clear of a load is, µm: a load goes down at most about its own length beside. */
const CLEAR_UM = 2_000_000;
/** It has gone that far when it is this near the end of that walk, µm: the walk is told to a tenth of a metre. */
const THERE_UM = 200_000;
/** A load further off than this, µm, is not where the copy has it: no walk is worked out from it. */
const NEAR_UM = 5_000_000;

/**
 * soulsimulation/soulsimulation#10083: wait `w` can name a body that is not in the crew. The one who let go first stood
 * on at the load's end, told nothing, and the other could not let go for over a minute. So a Soul (`mine`) so named is
 * told, with a walk that takes it clear: straight away from the load, in metres. `at(id)`: a node's `[x, y, z]` µm in
 * the zone's frame, or null. Null when `w` does not name it, for a member (told by `loadWaitNote`), and for one told
 * already until it has gone that far. `told`: activity → what it was told of and where it stood, kept by the caller.
 */
export function inLoadsWay(rows, at, w, mine, told) {
  const body = w.bodies.find((b) => b && mine.includes(b)), was = told.get(w.activity);
  if (!body || rows.get(w.load)?.parent !== w.activity || stillWaits(rows, w, mine)) return null;
  if (stillInLoadsWay(rows, at, was)) return null;
  const me = at(body), load = at(w.load), d = me && load ? [me[0] - load[0], me[2] - load[2]] : [0, 0], len = Math.hypot(...d);
  told.delete(w.activity);
  told.set(w.activity, { activity: w.activity, load: w.load, body, at: me });
  if (told.size > 32) told.delete(told.keys().next().value);
  const to = len > 0 && len <= NEAR_UM ? [me[0] + (d[0] / len) * CLEAR_UM, me[2] + (d[1] / len) * CLEAR_UM].map((v) => Math.round(v / 1e5) / 10) : null;
  return { kind: 'activity', what: IN_LOADS_WAY, activity: w.activity, load: w.load,
    note: `${w.rule === 'edit.would-cut-off' ? 'you would be shut in' : 'you stand'} where ${shown(rows.get(w.load)?.name) || 'a load'} (${w.load}) has to come down: whoever holds it last cannot let go until you have moved`,
    next: to ? `step clear of it: \`walk ${to[0]},${to[1]}\`` : 'step clear of it' };
}

/** Whether what `inLoadsWay` told of (`t`) still holds: the crew has the load, and this body has not gone the two metres
 *  it was told to. The world names the same body for the same reason once, so one that went half a metre keeps its line. */
export function stillInLoadsWay(rows, at, t) {
  const p = t && rows.get(t.load)?.parent === t.activity ? at(t.body) : null;
  return Boolean(p && t.at) && Math.hypot(p[0] - t.at[0], p[2] - t.at[2]) < CLEAR_UM - THERE_UM;
}

/** What a refused act's receipt `r` says of `waits` (activity → wait): a leave or a set-down that ran out of time while
 *  its crew's load could not come down, what it still waited for and what to do. Null for any other act or refusal, and
 *  once that wait is no longer why ([`stillWhy`]). `poses` gives the copy's places. */
export function lateFor(r, waits, rows, mine, poses, now = Date.now()) {
  if (r?.answers?.at(-1)?.answer !== 'refused' || r.answers.at(-1).reason !== 'act.timed-out' || !r.verbs?.some((v) => LETS_GO.has(v))) return null;
  const w = waits.get(String(r.target ?? '').split(/\s+/)[0]);
  if (!w || !stillWhy(rows, poses(), w, mine, now)) return null;
  const { why, next } = loadWaitWords(rows, w, mine);
  return `the load could not come down in time: ${why}. You are still in the crew; next: ${next}`;
}
