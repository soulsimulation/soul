// soulsimulation/soulsimulation#11484: a spot that is taken is no reason to stop. The world refuses a thing that would
// stand through another and names a free spot near by; the thing takes that one, and the answer's first line says both.
// One rule for a thing by itself and for a line of a batch; `--exact` keeps the refusal, with the spot in it.
//
// It steps aside only so far that it is still the place that was meant, and never
// - into another parent (out of its room), nor to another height there (another shelf);
// - onto a path, a road or water, before a door, or where a Soul stands to use something.

import { HOLDERS_MOST, NOT_TAKEN_IN, outOf, standsIn, standsWords } from './in-own-thing.mjs';
import { into, on } from './off-top.mjs';
import { inside, overlap, reachAlong } from './space.mjs';

/** The refusals that say a spot is taken. A spot in somebody else's claim or off the ground is another matter. */
export const TAKEN = new Set(['edit.overlaps-thing', 'edit.free-place-blocked', 'edit.place-in-passage', 'edit.would-bury', 'edit.would-cut-off']);
/** How far a thing steps aside, mm: on the open ground, in a room, and by a thing it was put close to; and how much its
 *  height may differ in a room or close by (a rug's), and on the open ground (a slope's). */
export const OUTSIDE_MM = 2000, INSIDE_MM = 500, LEVEL_MM = 50, SLOPE_MM = 1000;
/** What stands so high over the ground or its floor is held by something, mm: a cup on a table. */
export const RAISED_MM = 300;
/** The ground a kind's record takes: its walk boxes, else its bounds (`space.mjs`' `solids`). */
export const solidsOf = (entry) => {
  const g = entry?.geometry ?? {}, b = g.bounds_mm;
  if (Array.isArray(g.solids_mm) && g.solids_mm.length) return g.solids_mm;
  return Array.isArray(b) ? [[0, 0, Math.ceil(b[0] / 2), Math.ceil(b[2] / 2), 0, 0, b[1]]] : undefined;
};
const WAY = { water: 'in water', road: 'on a way', court: 'on a court or a bed', door: 'before a door', soul: 'where a Soul stands', claim: 'in another helper\'s area', edge: 'over the edge of the ground', steep: 'on a steep bank', room: 'out of its room', thing: 'where a Soul stands to use something', air: 'beside what it would stand on, in the air' };

/** An id as the world's words have it: the first byte of its scope and its number, `aa:3`. */
const shortOf = (id) => String(id).replace(/^([0-9a-f]{2})[0-9a-f]*-/, '$1:');
/** The free spot a refusal names, `{ parent?, at: [x, y, z] mm }`, or null: the world's fact (`answer.free`: `in`, null here
 *  when it is left out, the open ground; `atUm`), else its words, `free spot: (3.40, 0.00, 4.00) m in aa:5`, which name
 *  every parent but the open ground, short. */
export function freeIn(answer) {
  const f = answer?.free;
  if (Array.isArray(f?.atUm) && f.atUm.length === 3) return { parent: f.in === undefined ? null : String(f.in), at: f.atUm.map((v) => Math.round(Number(v) / 1000)) };
  const m = /free spot: \((-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\)(?: m in ([0-9a-f]{2}:\d+))?/.exec(String(answer?.detail ?? ''));
  return m ? { ...(m[4] === undefined ? {} : { parent: m[4] }), at: m.slice(1, 4).map((v) => Math.round(Number(v) * 1000)) } : null;
}

/**
 * Where the thing of operation `op` goes instead of its taken spot: `{ to: [x, y, z] mm, by_mm }`; `{ no, to?, by_mm? }`
 * with the reason in words when it stays refused; null when the refusal is of another kind. `parent` is the thing's own,
 * `indoors` whether that is a room or a floor, `close` whether it was put beside or against something, and
 * `guard(to)` says what keeps it off a spot (`guardOf`'s words, `room` for one outside its room), or null.
 */
export function stepAside(op, answer, { parent, indoors = false, close = false, guard = () => null }) {
  if (answer?.ok !== false || !TAKEN.has(answer.code) || !Array.isArray(op?.at) || op.slot !== undefined || !['place', 'move'].includes(op.op)) return null;
  const free = freeIn(answer);
  // words that name no parent mean the open ground: no spot for a room's thing
  if (!free || (free.parent === undefined && indoors)) return null;
  const by_mm = Math.round(Math.hypot(free.at[0] - op.at[0], free.at[2] - op.at[2])), most = indoors || close ? INSIDE_MM : OUTSIDE_MM, said = { to: free.at, by_mm };
  if (free.parent === null ? indoors : free.parent !== undefined && ![String(parent), shortOf(parent)].includes(free.parent)) return { no: 'the free spot is not in the same place' };
  if (by_mm > most) return { ...said, no: `it is ${(by_mm / 1000).toFixed(1)} m away` };
  if (Math.abs(free.at[1] - op.at[1]) > (indoors || close ? LEVEL_MM : SLOPE_MM)) return { ...said, no: 'it is at another height' };
  const why = guard(free.at);
  return why ? { ...said, no: `it is ${WAY[why] ?? 'not clear'}` } : said;
}

/**
 * What keeps thing `t` (`{ kind, solids, rot, scale }`, as `space` holds one) off a spot of `parent`: `(to mm) => a word of WAY, or
 * null`. `space`: the copy's plan (space.mjs `copySpace`); `guard`: many-places.mjs `guardOf`; `from`: the taken spot, mm.
 */
export function offSpot(space, guard, t, { parent, indoors, from }) {
  const room = indoors ? space.planOf(parent)?.outline : null, floor = indoors ? space.aboveOf(parent, 'eden:floor') : null, keep = floor ? space.waysOf(floor) : [];
  let n = 0;
  return (to) => {
    const id = `aside-${++n}`;
    space.add({ ...t, id, parent, pos: to.map((v) => v * 1000) });
    const { centre: [x, z], half, yaw } = space.planOf(id), [w, d] = [[1, 0], [0, 1]].map((u) => reachAlong(half, yaw, u));
    if (room && !inside(room, [x, z])) return 'room';
    if (keep.some((k) => overlap([[x - w, z - d], [x + w, z - d], [x + w, z + d], [x - w, z + d]], k.poly))) return 'door';
    return guard([x, z], [2 * w, 2 * d], space.pointOf(parent, from), indoors);
  };
}

/** Whether one of `things` (`{ at µm, q, boxes, scale }` in one frame, boxes as under-ground.mjs `boxesOf` has them) holds a thing up
 *  at `p`, µm: on its top, or on a board within it. The world names a free spot at the same height, whatever is under it. */
export const heldUp = (things, p) => things.some(({ at, q, boxes, scale }) => on(boxes, scale, into({ at, q }, p), true));

const m = (mm) => Math.round(mm / 10) / 100;
const spot = (at) => `${m(at[0])},${m(at[2])}`;
/** The first line of an answer whose thing stepped aside: both spots, and why. */
export const asideSaid = (from, { to, by_mm }, { what = 'it', would = false, hint = true } = {}) => `${what} ${would ? 'would stand' : 'stands'} at ${spot(to)}, ${m(by_mm)} m from ${spot(from)}, which is taken${hint ? ' (--exact refuses instead)' : ''}`;
/** The same as fields, metres. */
export const shiftedSaid = ({ from, to, by_mm }) => ({ from: [m(from[0]), m(from[2])], at: [m(to[0]), m(to[2])], by_m: m(by_mm) });
/** The refusal's text of one that did not: the free spot is named, and why it was not taken by itself. */
export const heldSaid = (detail, step) => (step?.to ? `${detail}. Not taken by itself: ${step.no}` : detail);

/** What an edit's `ops` tell the daemon, so that a refusal comes with `aside`, where the thing goes instead (`stepAside`'s): the
 *  operations put close to another thing. */
export const asideAsked = (close = []) => ({ aside: { close } });
/** `op` put at `aside`'s spot: on the open ground its height stays the ground's there. */
export const putAside = (op, { to }) => ({ ...op, at: op.on_ground === undefined ? to : [to[0], op.at?.[1] ?? 0, to[2]] });

/** `askAside` for a thing whose parent takes it. */
async function askOnce(ask, req, put, { exact, close, hint, turned }) {
  if (exact) return ask(req);
  const { aside, ...a } = await ask({ ...req, ...asideAsked(close ? [put] : []) });
  if (a.ok !== false || !aside || aside.op !== put) return a;
  if (aside.no) return { ...a, detail: heldSaid(a.detail, aside) };
  let ops;
  try { ops = req.ops.map((o, k) => (k === put ? turned(putAside(o, aside)) : o)); } catch { return a; }
  const b = await ask({ ...req, ops });
  if (b.ok !== false) return { ok: true, says: asideSaid(aside.from, aside, { would: notYet(req, b), hint }), ...b, shifted: shiftedSaid(aside) };
  return unsure(b) ? b : { ...a, detail: heldSaid(a.detail, { ...aside, no: `the world refused that too: ${b.detail ?? b.code}` }) };
}
/** Only looked at, or held until a Soul has moved (--when-clear): nothing stands there yet. */
const notYet = (req, a) => req.op === 'check' || a.held !== undefined;
/** Nobody knows whether that edit was made: its own answer stands. */
const unsure = (a) => a.code === 'edit.unanswered' || a.sent === true;

/**
 * Sends `req`, an edit or a check that puts one thing at one spot; where that is taken, the thing goes to the free spot beside
 * it, once, and where it was put in a thing that takes none, it stands at that spot beside the holder (in-own-thing.mjs).
 * `exact`: it does not step aside. `close`: it was put beside or against something. `turned(op)`: the operation again at
 * its new spot, for one that faces a thing. `hint`: whether its command has `--exact`. `plan()`: the copy's plan (`space`).
 */
export async function askAside(ask, req, { exact = false, close = false, hint = true, turned = (op) => op, plan = async () => (await ask({ op: 'space', now: true })).nodes } = {}) {
  const puts = (req.ops ?? []).flatMap((o, k) => (['place', 'move'].includes(o.op) ? [k] : []));
  if (puts.length !== 1 || !['edit', 'check'].includes(req.op)) return ask(req);
  const [put] = puts, a = await askOnce(ask, req, put, { exact, close, hint, turned }), said = [];
  let ops = req.ops, b = a, nodes;
  while (b.ok === false && b.code === NOT_TAKEN_IN && b.op === put && said.length < HOLDERS_MOST) {
    nodes ??= await plan();
    const holder = nodes?.find((n) => String(n.id) === String(ops[put].in)), op = outOf(ops[put], holder);
    if (!op) break;
    ops = ops.map((o, k) => (k === put ? op : o));
    said.push([op, holder]);
    b = await askOnce(ask, { ...req, ops }, put, { exact, close: true, hint, turned });
  }
  if (!said.length || unsure(b)) return b;
  if (b.ok === false) return { ...a, detail: `${a.detail ?? a.code}; and at that spot in ${ops[put].in}, where that stands: ${b.detail ?? b.code}` };
  const [op] = said.at(-1), holder = said[0][1];
  return { ok: true, says: '', ...b, says: standsWords(op, holder, notYet(req, b), b.shifted), stands: standsIn(op, holder, b.shifted) };
}

/** What a command says it chose (`chose`), with the spot and the parent the thing has now. */
export const choseNow = (chose, { shifted, stands }) => (!chose ? {} : { chose: { ...chose, ...(shifted ? { at: shifted.at } : {}), ...(stands ? { in: stands.in, at: stands.at } : {}) } });
