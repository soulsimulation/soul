// What one command sent as several edits (an import, a batch file, an edit too large for one, a house with its furniture) is one
// thing to whoever says "undo that" (soulsimulation/soulsimulation#11592, #12198): the edits are kept as a set, `{ name, edits, what }`,
// which one undo takes back and one redo brings back. The sets are the client's; what stands and what is undone is the world's to say.

/** The sets of a daemon's `state`: its own (`as_one`), and those a client from before kept as bare lists (`sets`), which it reads still. */
export const setsIn = (state) => [...(state.sets ?? []), ...(state.as_one ?? [])];
/** The most sets kept. */
export const SETS_MOST = 64;
/** What an edit in the world's list is known by, whoever undoes and redoes it: when it was made and its first thing. Its number is
 *  another after each, and a world put back from an older copy gives the numbers again. */
export const editKey = (e) => `${e.at} ${e.things?.[0]?.id ?? ''}`;
/** `sets` and one more of the edits `edits` as the world lists them, which came of `what` (words, such as `the import of 12 things`).
 *  An edit is in one set: a set whose edits are all in the new one goes, as that of an import that stopped and went on. */
export function withSet(sets, edits, what) {
  const keys = edits.map(editKey), has = new Set(keys), build = edits[0].build;
  // a build the client named for this one command names the set too; one of the creator's own may hold more than it
  const name = /^(import|many)-/.test(build ?? '') && edits.every((e) => e.build === build) ? build : `set-${edits.at(-1).at}-${edits.length}`;
  return [...(sets ?? []).filter((s) => !(s.edits ?? s).every((k) => has.has(k))), { name, edits: keys, ...(what ? { what } : {}) }].slice(-SETS_MOST);
}
/** The set that the edit `e` is one of, or null. */
export function setOf(sets, e) {
  const s = e ? (sets ?? []).findLast((x) => (x.edits ?? x).includes(editKey(e))) : undefined;
  return s ? (Array.isArray(s) ? { edits: s } : s) : null;
}
/** What the answer to an undo or a redo of `n` edits of the set `s` says of it. */
export const turnedSaid = (op, s, n) => {
  const all = n === s.edits.length, of = s.what ?? 'what one command made';
  return `${op === 'undo' ? 'Taken back' : 'Brought back'}: ${all ? of : `what stood of ${of}`}, ${n} edit${n === 1 ? '' : 's'} as one.`;
};
/** The world's note on one edit of a set, without its opening on how much of that one edit went ("nothing is taken back; what has no
 *  undo stays (10): ..."): of the whole set that is said by `turnedSaid`. */
export const noteOfSet = (note) => note.replace(/(^|; )(?:nothing is|the rest is) (?:taken back|done again); (?=what )/g, '$1');
/** Asks the daemon to keep the edits of `sequences`, all that one command sent, as one (`what`: in words). Whether one undo takes them
 *  all; not where there is one edit alone, one without its sequence, or a daemon from before. */
export const asOne = async (ask, sequences, what) => sequences.length > 1 && !sequences.includes(undefined) && (await Promise.resolve(ask({ op: 'as-one', sequences, what })).catch(() => null))?.ok === true;
