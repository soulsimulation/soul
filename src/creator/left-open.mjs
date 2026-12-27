// soulsimulation/soulsimulation#11141: a hedge, a fence or a wall laid along a line before its kind stood in anybody's way
// gets its boxes when the world next starts. One with a Soul in it then stays open, so that nobody is shut in, and so does
// one a gate stands in, or that would shut in somebody's home; the world marks each. `status` tells the creator which ones, why, and
// what closes them; never who was there.

/** The world's mark on a thing it laid something along (`sim::decks::F_LAID`), and why one was left open, by its value. */
const F_LAID = 173;
const OPENING = 'Give it an opening (its field 172: [[how far along its line, how wide]], mm)';
const WHY = {
  2: 'somebody was in it when the world last started. It closes at the next start that finds nobody there; to close it now, take it away and lay it again.',
  3: `a gate stands in it, and it has no opening. ${OPENING} or take the gate away, and the rest closes at the next start.`,
  4: `it would shut in a house, or something to sit or lie on. ${OPENING}, and the rest closes at the next start.`,
};
const why = (r) => WHY[Number(at(r.fields, F_LAID) ?? 0)];
/** The most things an answer names; past them the rest are counted. */
export const SAID_MOST = 16;

const at = (fields, n) => fields?.get?.(n) ?? fields?.get?.(BigInt(n));

/** The things of the copy that stay open: `{ left_open: [{ id, name?, say }], left_open_more }`; `{}` for none. */
export function leftOpen(rows) {
  const open = [...rows.values()].filter(why);
  if (!open.length) return {};
  const left_open = open.slice(0, SAID_MOST).map((r) => {
    const word = String(r.entry ?? r.kind ?? 'thing').split('@')[0].split(':').pop().replaceAll('_', ' ');
    return { id: r.id, ...(r.titled && r.name ? { name: r.name } : {}), say: `Souls still walk through this ${word}: ${why(r)}` };
  });
  return { left_open, ...(open.length > SAID_MOST ? { left_open_more: open.length - SAID_MOST } : {}) };
}
