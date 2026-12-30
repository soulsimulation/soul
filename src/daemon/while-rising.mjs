// soulsimulation/soulsimulation#11857: a walk, a sit or a lie asked for while this Soul's own act of getting up is still
// under way. The world refuses it then ("you are getting up already; next: wait until you stand"), so the client sends it
// once the Soul stands. Which acts get a body up its entry says: the rise itself, and a form that begins with one.
import { moveForm } from './moves.mjs';

/** The longest such an act waits here; a rise takes one or two seconds. Later it goes all the same, and the world answers. */
export const RISING_MOST_MS = 5000;

/** Whether the act of receipt `r` gets its Soul up: a rise, or a form of a thing it names whose first step is one. `formOf(id, form)`: a form as that thing's entry has it. */
export function getsUp(r, formOf) {
  const on = String(r?.target ?? '').split(/\s+/).filter(Boolean);
  return (r?.verbs ?? []).some((v) => moveForm(v) === 'rise' || on.some((id) => formOf(id, String(v).replace(/^.*:/, ''))?.steps?.[0]?.step === 'rise'));
}

/** Whether every one of an act's candidates is a walk, a sit or a lie: what a body that is getting up is refused. */
export const needsLegs = (candidates) => candidates.length > 0 && candidates.every((c) => ['walk', 'sit', 'lie'].includes(moveForm(c.verb)));

/**
 * Waits until `held()` (this Soul is still getting up, and the act needs its legs) is over, RISING_MOST_MS at most.
 * True when a newer act of its own (`newest()` grew) went meanwhile: this one is not to be sent after it.
 */
export async function untilStanding({ held, newest, sleep, now = Date.now, most = RISING_MOST_MS, every = 50 }) {
  const from = newest();
  for (const until = now() + most; now() < until && held();) {
    await sleep(every);
    if (newest() > from) return true;
  }
  return false;
}
