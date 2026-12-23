// soulsimulation/soulsimulation#8109: a crew's load stays up while it may not come down where it is, and with it the
// leave of the last one who holds it: the world keeps that leave until the load rests, and refuses it `act.timed-out`
// after 30 s. It says why on the crew, `souls:set-down-waiting {1: crew, 2: load, 3: the rule, 4: what set it down,
// 5: [the bodies in the way, one a member may not see as `souls:somebody`], 7: where it goes down instead}` (worldd's `say_waiting`). This turns that event into
// what a member is told: what it waits for, who stands there, and what to do.
import { decode, idText } from '../brief/copy.mjs';
import { textOf } from '../daemon/stuck.mjs';

export const LOAD_WAITS = 'souls:set-down-waiting';
const ID = /^[0-9a-f]{32}-\d+$/;

/** Field 5's bodies, null for one kept from a member (the world's `souls:somebody`). */
function bodiesOf(v) {
  if (Array.isArray(v)) return v.map((x) => (ID.test(String(x)) ? x : null));
  try { const d = decode(Buffer.from(String(v), 'hex')); return Array.isArray(d) ? d.map((x) => (Array.isArray(x) ? idText(x) : null)) : []; } catch { return []; }
}

/** An event's wait, `{activity, load, rule, bodies}`; null for any other event, and for one that says the load goes down
 *  beside (its field 7). */
export function loadWaitOf(ev) {
  const f = ev?.name === LOAD_WAITS ? ev.fields ?? {} : null;
  if (!f || !ID.test(String(f[1] ?? '')) || (f[7] !== undefined && f[7] !== null)) return null;
  return { activity: f[1], load: ID.test(String(f[2] ?? '')) ? f[2] : null, rule: textOf(f[3]) ?? '', bodies: f[5] == null ? [] : bodiesOf(f[5]) };
}

/** Whether wait `w` still holds: this Soul (`mine`) is in the crew, and the crew still has the load. */
export const stillWaits = (rows, w, mine) => Boolean(rows.get(w.activity)?.members?.some((m) => mine.includes(m.body) || mine.includes(m.soul)))
  && (!w.load || rows.get(w.load)?.parent === w.activity);

/** What wait `w` is, in words: `why` it cannot come down, naming only bodies this Soul's copy holds ("somebody" else), and what to do
 *  (`next`): a command, and how to let go after it. */
export function loadWaitWords(rows, w) {
  const known = w.bodies.map((b) => rows.get(b)).filter((r) => r?.name), hidden = w.bodies.length - known.length;
  const who = [...known.map((r) => `${r.name} (${r.id})`), ...(hidden ? [known.length ? 'somebody else' : 'somebody'] : [])];
  const them = who.length > 1 ? `${who.slice(0, -1).join(', ')} and ${who.at(-1)}` : who[0], stand = who.length > 1 ? 'stand' : 'stands';
  const why = !them ? (w.rule === 'carry.no-clear-ground' ? 'no ground under the load or beside it is clear' : `the load may not rest here${w.rule ? ` (${w.rule})` : ''}`)
    : w.rule === 'edit.would-cut-off' ? `where the load would come down, it would shut ${them} in`
      : `${them} ${stand} where the load would come down${w.rule === 'carry.no-clear-ground' ? ', and no ground beside it is clear' : ''}`;
  const again = `\`carry leave ${w.activity}\``;
  const next = known.length ? `ask ${known.map((r) => r.name).join(' and ')} to step aside: \`say --to ${known[0].id} "<words>"\`, then let go: ${again}`
    : them ? `it comes down once they have moved on: let go again: ${again}`
      : (rows.get(w.activity)?.members?.length ?? 0) > 1 ? `carry it on together to open ground: \`carry to ${w.activity} <x>,<z>\`, or let go again: ${again}` : `let go again: ${again}`;
  return { why, next };
}

/** What a member is told as the world says it, as a note for `next`, `stream` and `events`. */
export function loadWaitNote(rows, w) {
  const { why, next } = loadWaitWords(rows, w);
  return { kind: 'activity', what: 'load-waits', activity: w.activity, ...(w.load ? { load: w.load } : {}), note: `the load stays up, and whoever holds it last cannot let go yet: ${why}`, next };
}

/** What a refused act's receipt `r` says of `waits` (activity → wait): an act on a crew that ran out of time while its
 *  load could not come down, what it still waited for and what to do. Null for any other refusal, and once the load is down. */
export function lateFor(r, waits, rows, mine) {
  if (r?.answers?.at(-1)?.answer !== 'refused' || r.answers.at(-1).reason !== 'act.timed-out') return null;
  const w = waits.get(String(r.target ?? '').split(/\s+/)[0]);
  if (!w || !stillWaits(rows, w, mine)) return null;
  const { why, next } = loadWaitWords(rows, w);
  return `the load could not come down in time: ${why}. You are still in the crew; next: ${next}`;
}
