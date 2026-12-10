// The world's no-reach fact (soulsimulation/souls#7462, after souls#7365): the forms of the world's things whose walk
// point no body reaches, as the world worked them out at its start and serves them after its entries
// (`souls-no-reach/1`: `{format, body, uses: [{thing, form, point, why}]}`, kept by `pair/pair.mjs` `noReachServed`).
// A listed form is never offered (`offers.mjs` `offersOf`'s `unreached`) and an act on one is stopped here, before it
// is sent, by the world's own reason (`no-place-to-stand`, `not-reached`) in the world's own words. The fact is the
// world's for a standard body; this client takes it as said for its own.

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
  return { reason: u.why, detail: `${form} walks to ${u.point} of ${thing}: ${WORDS[u.why] ?? u.why} (for a standard body)` };
}

/**
 * The verdict on candidate `c` (`check.mjs`'s `{verb, this, form}`) from the fact alone: a definite `no` by the
 * world's reason, `fixed` (it is the world's start, not the copy's state, so it stands on a copy of any age), or null.
 */
export function noReachVerdict(unreached, c) {
  if (!c?.form || c.this == null) return null;
  const r = noReachOf(unreached, c.this, c.form);
  return r ? { verdict: 'no', ...r, fixed: true } : null;
}
