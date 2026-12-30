// soulsimulation/soulsimulation#11070: what an edit laid that Souls walk above the ground: a bridge, a pier or a raised
// path, whose planks the world lays along its line. The answer says how it is walked, in words a creator can check against
// what they meant: how far it rises, how long it is, and that no plank lies higher over the one before than so much.
//
// It is read from the planks of the world's own floor in the copy, and from no list of kinds: a thing with no such floor
// (one laid before, a kind that is drawn and no more, a world that lays none) is not named, nor one whose floor is of
// another form than the world's own planks, four corners each.

/** Fields of a node: the mark on a floor that the world laid itself (`sim::decks::F_LAID`), and a floor's surfaces. */
const F = { LAID: 173, SURFACES: 14 };
/** Less than this between two heights is level, mm. */
const LEVEL = 50;
/** The most things an answer says it of; past them the rest are counted. */
export const SAID_MOST = 16;

const at = (fields, n) => fields?.get?.(n) ?? fields?.get?.(BigInt(n));
const metres = (mm) => (mm / 1000).toFixed(2);
const far = (p, q) => Math.hypot(Number(p[0]) - Number(q[0]), Number(p[1]) - Number(q[1]));
const mid = (p, q) => [(Number(p[0]) + Number(q[0])) / 2, (Number(p[1]) + Number(q[1])) / 2];

/** How `surfaces` (`[y mm, ring]` each, in turn from the first end) are walked: `{ rises_m, long_m, step_m, words }`.
 *  `step_m` is the highest step from plank to plank; the one onto an end depends on the ground there. The rise is over
 *  the end planks, not over the ground: a bridge whose middle is 0.42 m high rises 0.30 m over planks at 0.12 m. */
export function deckWalked(surfaces) {
  const ys = surfaces.map(([y]) => Number(y)), [a, b] = [ys[0], ys[ys.length - 1]], [low, high, top] = [Math.min(a, b), Math.max(a, b), Math.max(...ys)];
  const long = surfaces.reduce((sum, [, r]) => sum + far(mid(r[0], r[1]), mid(r[3], r[2])), 0);
  const step = ys.reduce((most, y, i) => Math.max(most, i ? Math.abs(y - ys[i - 1]) : 0), 0), up = top - low;
  const words = up < LEVEL ? 'is level' : top - high < LEVEL ? `rises ${metres(up)} m from one end to the other`
    : high - low < LEVEL ? `rises ${metres(up)} m in the middle` : `rises ${metres(up)} m from its lower end`;
  return { rises_m: up / 1000, long_m: Math.round(long / 10) / 100, step_m: step / 1000, words };
}

/** Whether the world laid this row, a floor, itself. */
export const isLaid = (r) => at(r.fields, F.LAID) !== undefined;

/** What the answer to an edit of the things `ids` says: `{ walked: [{ id, rises_m, long_m, step_m, say }], walked_more }`;
 *  `{}` for none. `rows`: the copy's, by id, brought current with the edit. */
export function walkedIn(rows, ids) {
  const asked = new Set(ids), walked = [];
  let more = 0;
  for (const r of asked.size ? rows.values() : []) {
    if (!asked.has(r.parent) || !isLaid(r)) continue;
    const surfaces = at(r.fields, F.SURFACES);
    if (!Array.isArray(surfaces) || !surfaces.length || !surfaces.every((s) => s?.[1]?.length === 4)) continue;
    if (walked.length === SAID_MOST) { more++; continue; }
    const thing = rows.get(r.parent), called = String(thing?.entry ?? thing?.kind ?? 'thing').split('@')[0].split(':').pop().replaceAll('_', ' ');
    const { words, ...numbers } = deckWalked(surfaces), step = Math.ceil(numbers.step_m * 100);
    walked.push({ id: r.parent, ...numbers, say: `this ${called} ${words}${numbers.rises_m * 1000 < LEVEL ? '' : ', counted from its end planks, which may lie up to 20 cm over the ground themselves'}, and a Soul walks its ${numbers.long_m} m${step ? ` with no step on it higher than ${step} cm` : ''}` });
  }
  return walked.length ? { walked, ...(more ? { walked_more: more } : {}) } : {};
}
