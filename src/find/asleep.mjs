// soulsimulation/soulsimulation#11676: a Soul whose agent has long been silent lies down and sleeps. The world says so on
// its body (field 171, `[state, since]`, 3 asleep, since a world time in µs), and `look`, `find`, `inspect` and `say` say it
// here in the same words, with the hour on the world's own clock.
// soulsimulation/soulsimulation#11528: whoever sleeps before the only way through is walked aside in their sleep. The world
// writes a `souls:step-aside` on them: 1 who walks, 3 the sleeper, 5 to where, 7 the way it slept before, and no field 6
// (a build's word, `together/asked-aside.mjs`).

import { nameSaid } from '../soul/clean.mjs';
import { worldTimeOf } from '../schedule/world.mjs';

const F_AWAKE = 171, ASLEEP = 3;

/** Since when `row`'s Soul sleeps, world time µs; null for one that does not, or of which the world does not say it. */
export function asleepAt(row) {
  const f = row?.fields instanceof Map ? row.fields : null, v = f?.get(F_AWAKE) ?? f?.get(BigInt(F_AWAKE));
  return Array.isArray(v) && Number(v[0]) === ASLEEP && v[1] != null ? Number(v[1]) : null;
}

/** World times (µs) as the hour on the calendar `cal`, `18:43`, with its date when that is another day than `nowUs`'s; null
 *  without a calendar. */
export const hourOf = (cal, nowUs = null) => (us) => {
  const t = worldTimeOf(cal, us);
  if (!t) return null;
  return nowUs !== null && worldTimeOf(cal, nowUs)?.date === t.date ? t.time : `${t.date} ${t.time}`;
};

/** `asleep since 18:43` (`at` as `asleepAt` gives it, `hour` as `hourOf`), or `asleep` when the hour is not known. */
export function asleepSaid(at, hour = null) {
  if (at === null || at === undefined) return null;
  const since = hour?.(at);
  return since ? `asleep since ${since}` : 'asleep';
}

/** The gateway keeps the words said to an away Soul for a day after its client was last here (its inbox's lifetime). Whoever
 *  sleeps has been silent for up to an hour and 50 minutes before (the world's wind-down): of one asleep this long, ms, the
 *  day may be over. */
const KEPT_MS = 22 * 60 * 60 * 1000;
/** What becomes of words said to one who is `asleep` (as `asleepSaid` says it) since `sinceMs`, real time: said beside what
 *  `say` answers. `heard`: false or null when the world did not say that they heard it, then nothing is promised of these words. */
export const wordsWait = (asleep, sinceMs = null, nowMs = Date.now(), heard = true) => (heard !== true
  ? `${asleep}: no answer comes now, and the world did not say that they heard it`
  : sinceMs !== null && nowMs - sinceMs >= KEPT_MS
  ? `${asleep}: no answer comes now, and words are kept only for a day after a Soul's agent has left: say it again when they are awake`
  : `${asleep}: no answer comes now. Your words are kept, and their agent reads them if it is back within a day of leaving`);

/** The world walked `mine` (my Soul's and my body's id) aside in its sleep: `{ walker }`; null for any other event. */
export function movedAsleepOf(ev, mine) {
  const f = ev?.fields;
  return ev?.name === 'souls:step-aside' && f?.[7] != null && f[6] == null && mine.includes(f[3]) && f[1] !== f[3] ? { walker: f[1] } : null;
}

/** The note of it for this Soul's agent, told at its next reading: it calls nobody. */
export function movedAsleepNote(m, rows, sequence = null) {
  const who = nameSaid(rows.get(m.walker)?.name, 'somebody');
  return { kind: 'moved-asleep', what: 'moved-asleep', who: m.walker, sequence,
    note: `you slept on the floor before a way through, and ${who} had no other: the world walked you a few steps aside in your sleep. You lie there now`, next: '`look` says where' };
}
