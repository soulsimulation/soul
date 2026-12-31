// soulsimulation/soulsimulation#9480: a refusal's next step as a fact (the world's answer field 10, intents.md rule 8):
// `{1: act, 2: node, 3: [[argument, value], ...]}`, or `{4: seconds}`, or a thing to look for first, `{5: [kind, ...], 6: set}`
// (soulsimulation/soulsimulation#10067). Written by the code that refused, so nothing a
// person named can make one, as words read back could. Read from the answer's own bytes, whatever the kit's library
// knows of it. A world older than the field sends none, and a refusal without one says only "read the words": both are
// answered from the words, as before.

import { decode, idText } from '../brief/copy.mjs';
import { waitTry } from '../check/changes.mjs';
import { sameAgain } from './refusal.mjs';

const num = (v) => (typeof v === 'bigint' ? Number(v) : v);
/** An id as the engine reads one (replica effects.rs `read_id`), as text; null for anything else. */
const idOf = (v) => (Array.isArray(v) && v.length === 2 && v[0] instanceof Uint8Array && v[0].length === 16 && Number.isSafeInteger(num(v[1])) && num(v[1]) >= 0 ? idText(v) : null);
const WORD = /^[\w.:/@-]{1,100}$/;
/** An act's name and an argument's, as a command is written with them. */
const PLAIN = /^[a-z][a-z0-9_]{0,99}$/;
/** What a step may hold, whoever runs the world: arguments, and a wait in seconds (a day). More is not read. */
const ARGS_MOST = 16, WAIT_MOST_S = 86_400;
/** The most kinds a thing to look for is told by, and where the act then takes it from: the Soul's hand, its hand or near, or
 *  in the thing asked of. */
const KINDS_MOST = 16, SETS = ['held', 'here', 'this'];

/** The daemon's read of an answer frame's next step: a refusal's (`code` 2), from its bytes (`nextOf`); else none. */
export const answerNext = (code, bytes) => (Number(code) === 2 ? nextOf(bytes) : null);

/** The answer frame `bytes`' next step: `{act, this, args?}`, `{wait_s}` or `{find: {kinds, set}}`; null for none, or one not
 *  wholly read. */
export function nextOf(bytes) {
  let frame;
  try { frame = decode(bytes); } catch { return null; }
  const a = frame instanceof Map ? frame.get(2) : null, s = a instanceof Map && num(a.get(3)) === 2 ? a.get(10) : null;
  if (!(s instanceof Map)) return null;
  if (s.has(5) || s.has(6)) {
    const kinds = s.get(5), set = s.get(6);
    const whole = s.size === 2 && Array.isArray(kinds) && kinds.length >= 1 && kinds.length <= KINDS_MOST && kinds.every((k) => typeof k === 'string' && WORD.test(k));
    return whole && SETS.includes(set) ? { find: { kinds, set } } : null;
  }
  const wait = num(s.get(4));
  if (wait !== undefined) return !s.has(1) && Number.isSafeInteger(wait) && wait >= 0 && wait <= WAIT_MOST_S ? { wait_s: wait } : null;
  const act = s.get(1), on = idOf(s.get(2)), given = s.get(3) ?? [], args = {};
  if (typeof act !== 'string' || !PLAIN.test(act) || !on || !Array.isArray(given) || given.length > ARGS_MOST) return null;
  for (const one of given) {
    const [k, v] = Array.isArray(one) && one.length === 2 ? one : [];
    const value = typeof v === 'string' && WORD.test(v) ? v : Number.isSafeInteger(num(v)) ? num(v) : idOf(v);
    // `k in args`: one given twice, or a name every object has (`__proto__`), which would be lost without a word
    if (typeof k !== 'string' || !PLAIN.test(k) || k in args || value === null) return null;
    args[k] = value;
  }
  return { act, this: on, ...(given.length ? { args } : {}) };
}

/** The daemon's read of a refused edit's free spot (`code` 2): the same field's fourth form, `{7: operation, 8: parent, 9: [x, y, z]}`
 *  (soulsimulation/soulsimulation#11587): the operation, from 0, that would put a thing through another, and where that thing
 *  stands clear, µm in the frame of `in`, which is left out on the open ground: `{ op, in?, atUm }`. Null for none, or one
 *  not wholly read. It is the nearest spot the world found, not one that was asked for: who takes it says so. */
export function answerFree(code, bytes) {
  let frame;
  if (Number(code) !== 2) return null;
  try { frame = decode(bytes); } catch { return null; }
  const a = frame instanceof Map ? frame.get(2) : null, s = a instanceof Map && num(a.get(3)) === 2 ? a.get(10) : null;
  if (!(s instanceof Map) || !s.has(7)) return null;
  return s.has(10) ? null : spotOf(s);
}
/** The operation and the spot of such a field: `{ op, in?, atUm }`, or null. */
function spotOf(s) {
  const op = num(s.get(7)), at = Array.isArray(s.get(9)) ? s.get(9).map(num) : [], parent = s.has(8) ? idOf(s.get(8)) : undefined;
  if (!Number.isSafeInteger(op) || op < 0 || at.length !== 3 || !at.every(Number.isSafeInteger) || parent === null) return null;
  return { op, ...(parent === undefined ? {} : { in: parent }), atUm: at };
}
/** soulsimulation/soulsimulation#11654: what the same field says of a thing that may stand through another on purpose:
 *  `{ op }`, the operation to say it of (its key 11); or, once that is said, `{ op, into: { in, atUm, turn } }` when it stands on the
 *  floors of a building it is not in: the operation and where it is in that one (7 to 9, and 10, the turn, ×2^30; the world leaves 11
 *  out then). Null for a refusal that no such word would change. */
export function answerMeant(code, bytes) {
  let frame;
  if (Number(code) !== 2) return null;
  try { frame = decode(bytes); } catch { return null; }
  const a = frame instanceof Map ? frame.get(2) : null, s = a instanceof Map && num(a.get(3)) === 2 ? a.get(10) : null, op = s instanceof Map ? num(s.get(s.has(10) && !s.has(11) ? 7 : 11)) : undefined;
  if (!Number.isSafeInteger(op) || op < 0) return null;
  const spot = s.has(10) ? spotOf(s) : null, turn = s.has(10) && Array.isArray(s.get(10)) ? s.get(10).map(num) : [];
  const { in: into, atUm } = spot ?? {};
  return { op, ...(into !== undefined && spot.op === op && turn.length === 4 && turn.every(Number.isSafeInteger) ? { into: { in: into, atUm, turn } } : {}) };
}
/** And a receipt's own (`frame`): the edit shut something off, and where the thing of its operation would leave it open. */
export function keepsOpen(frame) {
  const a = frame instanceof Map ? frame.get(2) : null, s = a instanceof Map && num(a.get(3)) === 1 ? a.get(10) : null;
  return s instanceof Map && s.has(7) ? spotOf(s) : null;
}

/** The answer frame `bytes`' words in their parts (a refusal's field 13, `{1: what, 2: own, 3: then, 4: step}`), `{what, own, then, step}`, each `''` where
 *  it has none: the world's words, the kind's own, what changes by itself, and what to do next. Null where the answer gives none, or not all as text. */
export function partsOf(bytes) {
  let frame;
  try { frame = decode(bytes); } catch { return null; }
  const a = frame instanceof Map ? frame.get(2) : null, p = a instanceof Map && num(a.get(3)) === 2 ? a.get(13) : null;
  if (!(p instanceof Map)) return null;
  const parts = [1, 2, 3, 4].map((n) => p.get(n) ?? new Uint8Array());
  if (!parts.every((v) => v instanceof Uint8Array)) return null;
  const [what, own, then, step] = parts.map((v) => new TextDecoder().decode(v));
  return what ? { what, own, then, step } : null;
}
/** The daemon's read of them: a refusal's (`code` 2); else none. */
export const answerParted = (code, bytes) => (Number(code) === 2 ? partsOf(bytes) : null);

/** The `try` of refused act `r` (its receipt) from its answer's `step` (`nextOf`), or undefined when it has none: that
 *  act, then the refused one again unless the step is it with another choice; or the wait, then it again. What was sent is
 *  given back as a command only where it can be whole (`sameAgain`); else `why` says to send the same again. `checked` is
 *  `unknown`: the world says so, and this client judged nothing. `me`: this Soul's body, whose own acts are sent on the
 *  thing (`pick_up <id>`). A thing to look for (`find`) is no act yet: undefined too, and `suggestionFor` names the nearest
 *  one this Soul's copy shows. */
export function stepTry(r, { me = null } = {}) {
  const step = r?.answers?.at(-1)?.step;
  if (!step || step.find) return undefined;
  const again = sameAgain(r);
  if (step.wait_s !== undefined) {
    if (again.act) return waitTry({ changes: { met_in_s: step.wait_s } }, again.act);
    return { name: 'wait', checked: 'unknown', why: `the world's way on: wait ${step.wait_s + 2} s, then send the same again` };
  }
  const given = Object.entries(step.args ?? {}).map(([k, v]) => ` ${k}=${v}`).join('');
  const own = step.this === me && Object.keys(step.args ?? {}).join() === 'thing';
  const act = own ? `${step.act} ${step.args.thing}` : `${step.act}:${step.this}${given}`;
  const same = r.verbs?.length === 1 && step.act === String(r.verbs[0]).replace(/^.*:/, '') && step.this === r.target;
  const then = same ? undefined : again.command ?? again.act;
  return { act, name: step.act, checked: 'unknown', ...(then ? { then } : {}), why: `the world's way on: ${step.act}${same ? ' with that' : ', then send the same again'}` };
}
