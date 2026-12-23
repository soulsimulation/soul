// soulsimulation/soulsimulation#9480: a refusal's next step as a fact (the world's answer field 10, intents.md rule 8):
// `{1: act, 2: node, 3: [[argument, value], ...]}`, or `{4: seconds}`. Written by the code that refused, so nothing a
// person named can make one, as words read back could. Read from the answer's own bytes, whatever the kit's library
// knows of it. A world older than the field sends none, and a refusal without one says only "read the words": both are
// answered from the words, as before.

import { decode, idText } from '../brief/copy.mjs';
import { waitTry } from '../check/changes.mjs';

const num = (v) => (typeof v === 'bigint' ? Number(v) : v);
/** An id as the engine reads one (replica effects.rs `read_id`), as text; null for anything else. */
const idOf = (v) => (Array.isArray(v) && v.length === 2 && v[0] instanceof Uint8Array && v[0].length === 16 && Number.isSafeInteger(num(v[1])) && num(v[1]) >= 0 ? idText(v) : null);
const WORD = /^[\w.:/@-]+$/;

/** The daemon's read of an answer frame's next step: a refusal's (`code` 2), from its bytes (`nextOf`); else none. */
export const answerNext = (code, bytes) => (Number(code) === 2 ? nextOf(bytes) : null);

/** The answer frame `bytes`' next step: `{act, this, args?}` or `{wait_s}`; null for none, or one not wholly read. */
export function nextOf(bytes) {
  let frame;
  try { frame = decode(bytes); } catch { return null; }
  const a = frame instanceof Map ? frame.get(2) : null, s = a instanceof Map && num(a.get(3)) === 2 ? a.get(10) : null;
  if (!(s instanceof Map)) return null;
  const wait = num(s.get(4));
  if (wait !== undefined) return Number.isSafeInteger(wait) && wait >= 0 ? { wait_s: wait } : null;
  const act = s.get(1), on = idOf(s.get(2)), given = s.get(3) ?? [], args = {};
  if (typeof act !== 'string' || !WORD.test(act) || !on || !Array.isArray(given)) return null;
  for (const one of given) {
    const [k, v] = Array.isArray(one) && one.length === 2 ? one : [];
    const value = typeof v === 'string' && WORD.test(v) ? v : Number.isSafeInteger(num(v)) ? num(v) : idOf(v);
    if (typeof k !== 'string' || !/^\w+$/.test(k) || value === null) return null;
    args[k] = value;
  }
  return { act, this: on, ...(given.length ? { args } : {}) };
}

/** The `try` of refused act `r` (its receipt) from its answer's `step` (`nextOf`), or undefined when it has none: that
 *  act, then the refused one again unless the step is it with another choice; or the wait, then it again. `me`: this
 *  Soul's body, whose own acts are sent on the thing (`pick_up <id>`). */
export function stepTry(r, { me = null } = {}) {
  const step = r?.answers?.at(-1)?.step;
  if (!step) return undefined;
  const words = (args) => Object.entries(args ?? {}).map(([k, v]) => ` ${k}=${v && typeof v === 'object' ? JSON.stringify(v) : v}`).join('');
  const target = String(r.target ?? '').split(' ')[0], verb = String(r.verbs?.[0] ?? '').replace(/^.*:/, ''), again = `${verb}:${target}${words(r.args)}`;
  if (step.wait_s !== undefined) return waitTry({ changes: { met_in_s: step.wait_s } }, again);
  const own = step.this === me && Object.keys(step.args ?? {}).join() === 'thing';
  const act = own ? `${step.act} ${step.args.thing}` : `${step.act}:${step.this}${words(step.args)}`;
  const same = step.act === verb && step.this === target;
  return { act, name: step.act, checked: 'yes', ...(same ? {} : { then: again }), why: `the world's way on: ${step.act}${same ? ' with that' : ', then send yours again'}` };
}
