// Checking an act locally and at send time (Engine v2 R8, #2703). A model thinks for seconds and the copy moves
// meanwhile, so the daemon checks a candidate on its own copy when asked (`can`) and again at the moment of sending
// (`act`), with R2's form rules (`rules_decide`, the same function the world runs, in replica's WASM build).
//
// - **A verdict** is R2's: `yes`; `no` with the need, reason, detail and fix; or `unknown`. A `no` is a local one
//   only for a reason the copy holds the data for (`seen`); any other `no`, and a `bad_input` (this client's own
//   input, not the world's state), counts as `unknown`.
// - **Current.** A local refusal is given only while the copy is current: confirmed within `CURRENT_MS` and no gap
//   (R10's `age`). Otherwise the candidate is sent and the world decides.
// - **Unknown never blocks.** At send time a candidate is dropped only on a current, definite `no`. Dropping one is
//   the client following the agent's own ranked list; it never adds one. If none is left, nothing is sent.
// - A candidate is `{verb, this, form, args}`: `verb` is what is sent; `this`, `form` and `args` say which form on
//   which thing it means. A bare verb names no form and is never checked.

import { SINCE_CONFIRMED } from '../daemon/age.mjs';
import { deferred } from './changes.mjs';
import { stateFix } from './state-fix.mjs';
import { refusalWords, worded } from './words.mjs';

/** The declared bound: a copy confirmed current longer ago than this is not used to refuse. */
export const CURRENT_MS = 1000;

/** The reasons whose data a copy of fields, links and slots holds. Reach and hands need the body's pose and hands. */
export const SEEN_ALL = new Set(['field_differs', 'slot_taken', 'not_linked', 'already_linked', 'no_room']);
/** A copy's fields alone. */
export const SEEN_FIELDS = new Set(['field_differs']);

/**
 * What the daemon's copy holds (`state.mjs`): its fields and its links (souls#8005, #8259). A link the copy holds is
 * there, so an `unlinked` need it fails is a definite no (`already_linked`: a notice tied to its place is not posted
 * on again, a part already played is not played twice). A link the copy lacks may be one it was not told, so
 * `not_linked` stays unknown, but for a link the kind tells everyone (`toldToAll`).
 */
export const SEEN_HELD = new Set(['field_differs', 'already_linked']);
/**
 * soulsimulation/soulsimulation#10005: whether `v` refuses a need that somebody holds a link of the thing which its kind
 * tells everyone, and which the copy states: with nobody at it there, nobody holds it (a card table's turn before a
 * deal). A copy of fields alone (`seen`) states no link, and a state read through a link asks for more than the link.
 * Never the `owner`: the world makes that link, not a form, and a copy that was not told of it states it empty beside
 * another link it holds (`state.mjs`).
 */
const toldToAll = (v, need, entry, node, seen) => v.reason === 'not_linked' && need?.need === 'linked' && seen.has('already_linked') && v.detail?.link !== 'owner'
  && entry.links?.[v.detail?.link]?.audience?.rule === 'everyone' && Array.isArray(node.links?.[v.detail.link]);
/** Whether a copy of this age may refuse locally. */
export function isCurrent(age, bound = CURRENT_MS) {
  const since = age[SINCE_CONFIRMED] ?? age.age;
  return !age.gap && !age.stale && typeof since === 'number' && since <= bound;
}

/**
 * souls#6429, souls#7441: a name's refusal (`resolvable`: the copy would look it up) as it stands on a copy of this
 * age: on a copy not current the name is not looked up, and the refusal is marked `stale` (the copy's age, not the
 * name, refused it; a plan's step waits for the copy and checks again). Null on a current copy: look the name up.
 * `e.read`: what else was read on the copy, where it was no name.
 */
export function notLookedUp(e, age, bound = CURRENT_MS) {
  if (isCurrent(age, bound)) return null;
  return Object.assign(e, { stale: true, message: `the copy is not current, so ${e.read ?? 'the name'} was not looked up (look --fresh): ${e.message}` });
}

/** A candidate as given: a verb, or `{verb, this, form, args}`. Throws by name on anything else. */
export function candidateOf(c) {
  if (typeof c === 'string') return { verb: c };
  if (!c || typeof c !== 'object' || typeof c.verb !== 'string') {
    throw Object.assign(new Error('a candidate is a verb or {verb, this, form, args}'), { code: 'act-candidate' });
  }
  const out = { verb: c.verb };
  if (c.this != null && c.form != null) Object.assign(out, { this: String(c.this), form: String(c.form), ...(c.args ? { args: c.args } : {}) });
  return out;
}

/**
 * The verdict on one candidate: R2's `decide` (a function from JSON text to JSON text) over `{kinds, act, state,
 * asker}`, reduced to what a client may act on: `{verdict, reason?, need?, detail?, fix?, node?, field?}`.
 * `unsettled`: an act of the actor's own is not answered yet, or the copy does not hold what it changed (#8259). A link
 * of the actor's own may be gone by then (it leaves a side and takes it again at once), so `already_linked` on one is
 * unknown; another's link is still a no. `holderOf(thing)`: the id of the other body whose hand holds `thing`, or null.
 */
export function judge(decide, c, { kinds, state, asker, seen = SEEN_FIELDS, unsettled = false, holderOf = () => null }) {
  if (!c.form) return { verdict: 'unknown', why: 'no-form' };
  const node = state.nodes?.[c.this];
  if (!node) return { verdict: 'unknown', why: 'not-in-copy' };
  if (!kinds[node.kind]) return { verdict: 'unknown', why: 'kind-not-held' };
  const act = { this: c.this, form: c.form, ...(c.args ? { args: c.args } : {}) };
  const v = JSON.parse(decide(JSON.stringify({ kinds, act, state, asker })));
  delete v.read;
  const entry = kinds[node.kind], need = Number.isInteger(v.need) ? entry.forms?.[c.form]?.needs?.[v.need] : undefined;
  if (v.verdict === 'no' && (v.reason === 'bad_input' || (!seen.has(v.reason) && !toldToAll(v, need, entry, node, seen)))) return { verdict: 'unknown', why: `not-seen:${v.reason}` };
  // A link the copy lacks may be the one that act makes (a deal, and at once a play).
  if (unsettled && v.verdict === 'no' && (v.reason === 'not_linked' || (v.reason === 'already_linked' && ownLink(v, node, state.actor)))) return { verdict: 'unknown', why: 'own-act-unsettled' };
  // #8184: a field the world changes in time, refused with no time it changes (a timer set before this Soul came
  // near is in no copy): the world's answer says when.
  if (deferred(v, kinds[node.kind])) return { verdict: 'unknown', why: 'not-seen:changes-in-time' };
  // #8435: a no in the world's words, worked out here, where the kind, its refused need and the copy are known. The
  // other body whose hand holds the thing a `take` fix names (`holderOf`, from the copy) is named, and no take is.
  // soulsimulation#8631: R2 itself (`decide`) and `seen` go with it, so a way that R2 refuses now is passed over.
  // #8532: a state no form of R2's choosing sets now: the form that sets it, with what it needs first, or that none does.
  if (v.verdict === 'no' && v.reason === 'field_differs' && !v.fix) {
    const s = stateFix(decide, v, c, { kinds, state, asker });
    if (s?.final) v.final = true; else if (s) v.fix = s;
  }
  const holder = v.verdict === 'no' && typeof v.fix?.thing === 'string' ? holderOf(v.fix.thing) : null;
  if (v.verdict === 'no') v.words = refusalWords(v, { this: c.this, form: c.form, args: c.args, need, entry, state, kinds, holder, decide, seen });
  return v;
}

/** Whether an `already_linked` is on a link the actor is an end of: here, or (`most_per`) on the things `on` lists. */
const ownLink = (v, node, actor) => (node.links?.[v.detail?.link] ?? []).includes(actor) || (Array.isArray(v.detail?.on) && v.detail.on.length > 0);

/** `can`'s answer: the verdict and whether the copy was current enough to refuse with it; a `no` in words (#8435). */
export function canOf({ verdict, ...rest }, current, c = {}) {
  const v = verdict === 'no' ? worded({ verdict, ...rest }, { form: c.form, args: c.args }) : { verdict, ...rest };
  delete v.verdict;
  return { can: verdict, ...v, current };
}

/**
 * At send time: the candidates left after dropping each one with a current, definite `no`, in their order, and the
 * dropped ones with their reasons. `verdicts[k]` is candidate k's.
 */
export function sift(candidates, verdicts, current) {
  const keep = [], dropped = [];
  candidates.forEach((c, k) => {
    const v = verdicts[k];
    if (current && v?.verdict === 'no') {
      const { detail, facts } = worded(v, { form: c.form, args: c.args });
      dropped.push({ verb: c.verb, this: c.this, form: c.form, reason: v.reason, detail, ...(facts ? { facts } : {}), fix: v.fix ?? null, ...(v.final ? { final: true } : {}) });
    } else keep.push(c);
  });
  return { keep, dropped };
}
