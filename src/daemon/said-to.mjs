// Whether the Soul a line was said to heard it (soulsimulation/soulsimulation#8719). The world answers a `say` before it
// works out who hears, then hands the speaker its own copy of the line: the view item `{1: 9, 2: entry, 3: words,
// 4: how many heard}`, with `5: 1|0` when the line named a Soul: that Soul heard it, or did not (out of reach, or gone).
// The copy is matched to the say by the intent that caused it, which the say's receipt names; either can come first.
// An older world sends no field 5: then nothing is known, and nothing is said of it.
import { idText } from '../brief/copy.mjs';
import { nameSaid } from '../soul/clean.mjs';

/** The item's field for whether the Soul named heard the line. */
const HEARD_TO = 5;
/** The world's refusal of a line said to what is no body there (it has left since the copy was read). */
const NOT_A_BODY = 'say.to-not-a-body';
/** The longest a say waits for its own copy, ms: what a line may take to reach a hearer (`heard.test.mjs`). */
export const SAID_WITHIN = 2500;

const id = (v) => (Array.isArray(v) && v[0] instanceof Uint8Array ? idText(v) : null);
/** The intent a receipt names (the answer frame's `{2: {3: 1, 4: intent id}}`), or null. */
export const intentOf = (frame) => { const a = frame.get(2); return a instanceof Map && a.get(3) === 1 ? id(a.get(4)) : null; };
/** The intent that caused an entry (its field 3, `{1: 1, 2: intent id}`), or null. */
export const intentBehind = (entry) => { const c = entry?.get(3); return c instanceof Map && c.get(1) === 1 ? id(c.get(2)) : null; };
/** Whether the Soul named heard the line, from the speaker's own copy of it; null when the world does not say. */
export const heardTo = (item) => ({ 1: true, 0: false })[item.get(HEARD_TO)] ?? null;

/** Whether a copy's row is a body, which a line can be said to: the world refuses one said to anything else. */
export const bodyIn = (row) => String(row?.kind ?? '').split('@')[0] === 'souls:body';

/** What `say --to` answers of it: nothing when it is not known. */
export function toldOf(heard, to) {
  if (heard === null) return {};
  return heard ? { heard } : { heard, note: `they did not hear it: out of reach, or gone. Go nearer and say it again, or say it to them alone: whisper ${to} "<words>"` };
}

/** soulsimulation#8747: what a say the world refused answers, from its refusal `{reason, detail}`: nobody heard it, the
 *  world's reason and words, and the next step. `name`: who it was said to. */
export function refusedSay({ reason, detail }, name) {
  const next = reason === NOT_A_BODY ? `${nameSaid(name)} is not there to be spoken to now: \`look\` says who is; without --to, \`say\` reaches whoever is near`
    : `${detail ? 'mend what the detail says' : '`look`'}, then say it again`;
  return { ok: false, phase: 'refused', code: reason ?? 'refused', ...(detail ? { detail } : {}), next: `nobody heard it: ${next}` };
}

/** The says waiting to be told, by sequence. */
export function saidTo({ within = SAID_WITHIN } = {}) {
  const waiting = new Map(), copies = new Map(); // sequence → {intent, end}; intent → heard, of copies come before the receipt
  const settle = (sequence, heard) => {
    const w = waiting.get(sequence);
    clearTimeout(w.timer);
    waiting.delete(sequence);
    if (!waiting.size) copies.clear();
    w.end(heard);
  };
  return {
    waits: (sequence) => waiting.has(sequence),
    any: () => waiting.size > 0,
    /** True or false once the world said; `{refused}` when it refused the say and why; null when it did not say, or was
     *  not heard from in time. */
    wait: (sequence) => new Promise((end) => { waiting.set(sequence, { intent: null, end, timer: setTimeout(() => settle(sequence, null), within) }); }),
    /** The say's answer: the intent its receipt names, or null for any other answer (unread), with a refusal's
     *  `{reason, detail}`. */
    answered(sequence, intent, refused = null) {
      const w = waiting.get(sequence);
      if (!w) return;
      if (intent === null) settle(sequence, refused ? { refused } : null);
      else if (copies.has(intent)) settle(sequence, copies.get(intent));
      else w.intent = intent;
    },
    /** This Soul's own copy of a line: the intent that caused it, and `heardTo` of it. */
    copied(intent, heard) {
      if (!waiting.size || intent === null) return;
      for (const [sequence, w] of waiting) if (w.intent === intent) { settle(sequence, heard); return; }
      copies.set(intent, heard);
    },
  };
}
