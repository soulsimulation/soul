// The world's no-reach fact (soulsimulation/soulsimulation#7462, after souls#7365): the forms of the world's things whose walk
// point no body reaches, as the world worked them out at its start and serves them after its entries
// (`souls-no-reach/1`: `{format, body, uses: [{thing, form, point, why}]}`, kept by `pair/pair.mjs` `noReachServed`).
// A listed form is never offered or planned (`offers.mjs` `offersOf`'s `unreached`, `reachableEntry` for a role's
// forms); `inspect` names each with the world's reason and words (`noReachOf`). An act on one is still sent: the world judged the fact for a standard body on the world as it started, and
// refuses only while that holds (a thing moved since, or a body of another size, is accepted), so its refusal, by the
// same reason (`no-place-to-stand`, `not-reached`) and words (`noReachOf`), is the answer.

export const NO_REACH_FORMAT = 'souls-no-reach/1';

/** The world's words for each reason, as its act refuses it (worldd `no_reach::NoReach::refusal`). */
const WORDS = {
  'no-place-to-stand': 'no place a body may stand is within reach of it',
  'not-reached': 'no place within reach of it is joined to the main ground',
};

/** The served fact as a Map by thing, each a Map by form of `{point, why}`; empty for none or another format. */
export function unreachedOf(served) {
  const out = new Map();
  if (served?.format !== NO_REACH_FORMAT || !Array.isArray(served.uses)) return out;
  for (const u of served.uses) {
    if (typeof u?.thing !== 'string' || typeof u.form !== 'string' || typeof u.why !== 'string') continue;
    if (!out.has(u.thing)) out.set(u.thing, new Map());
    out.get(u.thing).set(u.form, { point: String(u.point ?? ''), why: u.why });
  }
  return out;
}

/** The forms of thing `id` the fact lists (a Set, empty for none). */
export function unreachedForms(unreached, id) {
  return new Set(unreached?.get(String(id))?.keys() ?? []);
}

/** Why form `form` of thing `thing` is listed, `{reason, detail}` in the world's words, or null. */
export function noReachOf(unreached, thing, form) {
  const u = unreached?.get(String(thing))?.get(String(form));
  if (!u) return null;
  if (u.detail !== undefined) return { reason: u.why, detail: u.detail }; // refused to this Soul (`shut.mjs`), in the world's words
  return { reason: u.why, detail: `${form} walks to ${u.point} of ${thing}: ${WORDS[u.why] ?? u.why} (for a standard body)` };
}

/**
 * Entry `entry` of thing `id` without the forms the fact lists for it (a copy; the same entry when it lists none), so
 * what reads a thing's forms from its entry (a role's enter form, `together/join.mjs` `rolesOf`) never takes one.
 */
export function reachableEntry(entry, unreached, id) {
  if (!entry?.forms || !unreached?.has(String(id))) return entry; // asked of every thing in each answer: most have none
  const gone = unreachedForms(unreached, id);
  return { ...entry, forms: Object.fromEntries(Object.entries(entry.forms).filter(([name]) => !gone.has(name))) };
}
