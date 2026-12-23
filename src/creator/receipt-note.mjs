// What the world says beside a receipt, in its own words (the receipt's field 8, UTF-8 bytes): what an undo left as it is
// (soulsimulation/soulsimulation#9771), and which state values an edit gave that their kinds do not take, and what each
// became (soulsimulation/soulsimulation#9928). An answer carries them as `note`.

/** The most different notes one answer repeats; the rest are counted. */
export const NOTES_MOST = 8;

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
