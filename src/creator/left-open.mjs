// soulsimulation/soulsimulation#11141: a hedge, a fence or a wall laid along a line before its kind stood in anybody's way
// gets its boxes when the world next starts. One with a Soul in it then stays open, so that nobody is shut in, and so does
// one a gate stands in, or that would shut in somebody's home; the world marks each. A thing on its own whose kind has got
// boxes since it was put down gets them at a start too, unless they would shut off ground or a home (soulsimulation/soulsimulation#12015).
// `status` tells the creator which ones, why, and what closes them; never who was there.

/** The world's mark on a thing it laid along a line or gave its kind's boxes (`sim::decks::F_LAID`), and why one was left
 *  open, by its value. */
const F_LAID = 173;
/** What closes it: an opening, with the creator's own command that gives thing `id` one, as it is typed. */
const opening = (id, where = '') => `Give it an opening${where}, for example 2 m wide and 4 m along its line: batch '[{"op":"set","node":"${id}","field":172,"value":[[4000,2000]]}]'. The rest closes at the next start.`;
const WHY = {
  2: () => 'somebody was in it when the world last started. It closes at the next start that finds nobody there; to close it now, take it away and lay it again.',
  3: (id) => `a gate stands in it, and it has no opening. ${opening(id, ' where the gate stands')}`,
  4: (id) => `it would shut in a house, or something to sit or lie on. ${opening(id)}`,
  5: () => 'its kind has walls by now, and here they would shut off ground or a home. To close it, take it away and place it again where people still get by.',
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
    return { id: r.id, ...(r.titled && r.name ? { name: r.name } : {}), say: `Souls still walk through this ${word}: ${why(r)(r.id)}` };
  });
  return { left_open, ...(open.length > SAID_MOST ? { left_open_more: open.length - SAID_MOST } : {}) };
}
