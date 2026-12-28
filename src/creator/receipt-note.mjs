// What the world says beside a receipt, in its own words (the receipt's field 8, UTF-8 bytes): what an undo left as it is
// (soulsimulation/soulsimulation#9771), and which state values an edit gave that their kinds do not take, and what each
// became (soulsimulation/soulsimulation#9928). An answer carries them as `note`. What an undo or a redo left the receipt
// says as facts too (its field 12, soulsimulation/soulsimulation#10439), which an answer carries as `stays`; and what went
// with the things an edit took away (its field 14, soulsimulation/soulsimulation#11587), as `went`.

import { idText } from '../brief/copy.mjs';
import { cleanText } from '../soul/clean.mjs';

/** The most different notes one answer repeats; the rest are counted. */
export const NOTES_MOST = 8;
/** The most facts of what stayed that one answer lists, as many as the world says of one undo; the rest are counted. */
export const STAYS_MOST = 32;

/** Whether `v` is an id as the engine writes one: 16 bytes and a whole number, so nothing a world writes there is read as words. */
const isId = (v) => Array.isArray(v) && v.length === 2 && v[0] instanceof Uint8Array && v[0].length === 16 && ['number', 'bigint'].includes(typeof v[1]) && Number.isSafeInteger(Number(v[1])) && v[1] >= 0;

/** `{ note }` of the answer frame `frame` when the world says something beside its receipt, else `{}`. */
export function noteIn(frame) {
  const words = frame?.get(2)?.get(8);
  return words instanceof Uint8Array && words.length ? { note: cleanText(new TextDecoder().decode(words)) } : {};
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
  const has = (m, key, name, as) => ((m.get(key) ?? null) === null ? {} : { [name]: as(m.get(key)) });
  const stays = (Array.isArray(said) ? said : []).filter((m) => m instanceof Map && id(m.get(1))).map((m) => ({
    thing: idText(m.get(1)), ...has(m, 2, 'fact', String), ...has(m, 3, 'field', Number), ...has(m, 4, 'why', String),
    ...(id(m.get(5)) ? { other: idText(m.get(5)) } : {}),
  }));
  return stays.length ? { stays } : {};
}

/** `{ went }` of the answer frame `frame`: what went with the things an edit took away (of a check, what would go): how many
 *  `things`, and of them those that are a Soul's `own`, `[{ thing, soul }]`, at most 32 (`own_in_all`, how many there are
 *  when that is more). The world's words say it too (`noteIn`). `{}` when nothing did, or in a world that does not say. */
export function wentIn(frame) {
  const m = frame?.get(2)?.get(14), count = (v) => (Number.isSafeInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);
  const things = m instanceof Map ? count(m.get(1)) : null;
  if (things === null) return {};
  const rows = Array.isArray(m.get(2)) ? m.get(2) : [], own = rows.filter((r) => Array.isArray(r) && isId(r[0]) && isId(r[1])).slice(0, STAYS_MOST).map(([t, s]) => ({ thing: idText(t), soul: idText(s) })), all = count(m.get(3) ?? 0);
  return { went: { things, ...(own.length ? { own } : {}), ...(all !== null ? { own_in_all: all } : {}) } };
}

/** Of the things an undo's edit had `placed`, those the undo took away: each it says nothing of. An undo that says as many
 *  facts as one can may have left more, so nothing is known to be gone. The world names at most 8 things of an edit, and
 *  none that was placed inside another it placed: of those nothing is known either, and facts about them stay in `stays`. */
export const goneOf = (placed, stays = []) => (stays.length >= STAYS_MOST ? [] : placed.filter((id) => !stays.some((s) => s.thing === id)));

/** `{ note, stays }` of several undos' answers as one, oldest first: each different note and each fact once, facts over
 *  `STAYS_MOST` counted in `stays_more`. What one says of a thing that a later one took away (`gone(answer)`: the ids)
 *  is left out of the facts: there is nothing of it to look at. The world says no more than `STAYS_MOST` of one undo as
 *  facts and counts the rest in its words, so `stays_more` is the least there are. */
export function leftOf(answers, gone = () => []) {
  const each = new Map();
  for (const a of answers) {
    const away = new Set(gone(a));
    for (const [key, s] of each) if (away.has(s.thing)) each.delete(key);
    for (const s of a?.stays ?? []) each.set(JSON.stringify(s), s);
  }
  const more = each.size - STAYS_MOST;
  return { ...noteOf(answers), ...(each.size ? { stays: [...each.values()].slice(0, STAYS_MOST) } : {}), ...(more > 0 ? { stays_more: more } : {}) };
}
