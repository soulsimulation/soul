// What the world says beside a receipt, in its own words (the receipt's field 8, UTF-8 bytes): what an undo left as it is
// (soulsimulation/soulsimulation#9771), and which state values an edit gave that their kinds do not take, and what each
// became (soulsimulation/soulsimulation#9928). An answer carries them as `note`. What an undo or a redo left the receipt
// says as facts too (its field 12, soulsimulation/soulsimulation#10439), which an answer carries as `stays`.

import { idText } from '../brief/copy.mjs';

/** The most different notes one answer repeats; the rest are counted. */
export const NOTES_MOST = 8;
/** The most facts of what stayed that one answer lists, as many as the world says of one undo; the rest are counted. */
export const STAYS_MOST = 32;

/** `{ note }` of the answer frame `frame` when the world says something beside its receipt, else `{}`. */
export function noteIn(frame) {
  const words = frame?.get(2)?.get(8);
  return words instanceof Uint8Array && words.length ? { note: new TextDecoder().decode(words) } : {};
}

/** `{ note }` of several edits' answers as one, each different note once, or `{}`. */
export function noteOf(answers) {
  const said = [...new Set(answers.map((a) => a?.note).filter((n) => typeof n === 'string' && n))], more = said.length - NOTES_MOST;
  return said.length ? { note: [...said.slice(0, NOTES_MOST), ...(more > 0 ? [`and ${more} more edits' notes`] : [])].join('; ') } : {};
}

/** `{ stays }` of the answer frame `frame`: each fact an undo or a redo left as it is now, `{thing, fact, field?, why,
 *  other?}` in the world's own names, those this client does not know among them. `{}` when it left none, or in a world
 *  that does not say. */
export function staysIn(frame) {
  const said = frame?.get(2)?.get(12), id = (v) => Array.isArray(v) && v[0] instanceof Uint8Array;
  const stays = (Array.isArray(said) ? said : []).filter((m) => m instanceof Map && id(m.get(1))).map((m) => ({
    thing: idText(m.get(1)), fact: String(m.get(2)), ...(m.has(3) ? { field: Number(m.get(3)) } : {}), why: String(m.get(4)),
    ...(id(m.get(5)) ? { other: idText(m.get(5)) } : {}),
  }));
  return stays.length ? { stays } : {};
}

/** `{ note, stays }` of several undos' answers as one: each different note and each fact once, facts over `STAYS_MOST`
 *  counted in `stays_more`. */
export function leftOf(answers) {
  const each = new Map(answers.flatMap((a) => a?.stays ?? []).map((s) => [JSON.stringify(s), s])), more = each.size - STAYS_MOST;
  return { ...noteOf(answers), ...(each.size ? { stays: [...each.values()].slice(0, STAYS_MOST) } : {}), ...(more > 0 ? { stays_more: more } : {}) };
}
