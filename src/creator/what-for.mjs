// What `god look` says beside its picture (soulsimulation/soulsimulation#11484): what a Soul can do with the thing looked at, and what else
// this creator placed that stands elsewhere. A picture shows neither: a ship nobody gets aboard looks like any ship, and what
// was placed to try something out stands where no picture is taken.
//
// `use` is read from the thing's own record and the boxes it stands with, and says no more than that; `still_here` from the edits this client sent.

import { offersOf } from '../check/offers.mjs';
import { whoOf } from '../help/activity.mjs';
import { cleanName, nameSaid } from '../soul/clean.mjs';

/** The newest release known to let everybody through a shut gate (soulsimulation/soulsimulation#11541). Of a later one this client promises nothing. */
const GATES_OPEN = [0, 202];
/** What is lower than this is stepped on, mm: the engine's `STEP`. */
const STEP_MM = 220;
/** What is narrower than this no body stands on, mm: the engine's `FOOTPRINT_MM`. */
const FOOT_MM = 360;
/** Things nearer than this to one another are one work, m, from edge to edge: a garden, a street. */
export const APART_M = 20;
/** The most things named; of more it is only said how many there are. */
export const NAMED_MOST = 16;

/** The kinds of place that are water: what a Soul does there, the record does not say. */
const WATER = /(^|[:_])(lake|pond|river|channel|sea|stream)$/;
const plain = (kind) => String(kind).split('@')[0];
const list = (v) => (Array.isArray(v) ? v : []);
const metres = (mm) => +(Number(mm) / 1000).toFixed(1);
/** Whether `release` is known to let everybody through a shut gate; a later one, or one that cannot be read, is not. */
function gatesOpen(release) {
  const m = /^(\d+)\.(\d+)/.exec(String(release ?? ''));
  return !!m && (Number(m[1]) < GATES_OPEN[0] || (Number(m[1]) === GATES_OPEN[0] && Number(m[2]) <= GATES_OPEN[1]));
}

/** Whom it stops, in words: by its boxes as they stand, `[[cx, cz, hx, hz, yaw, y0, y1], ...]` mm; null where nothing is known.
 *  `release`: the world's, or null. */
function stopsWho(e, boxes, release) {
  const g = e.geometry ?? {}, follows = list(g.while).length > 0;
  if (e.building) return 'its walls; Souls go in and out by its doors';
  if (typeof g.doorway === 'string') {
    return `its two posts. ${gatesOpen(release) ? 'A shut gate stops nobody in this world: who comes opens it and walks through' : "Not every world's shut gate keeps out whoever may not open it: a Soul that may not open it, sent through this one while it is shut, shows whether it does"}`;
  }
  if (!Array.isArray(boxes) || e.roams) return null;
  if (!boxes.length) return e.owner === 'place' ? null : 'nobody: it is walked through';
  if (boxes.every((b) => Number(b[6]) <= STEP_MM)) return 'nobody: it is low enough to step on';
  const same = Object.keys(e.state ?? {}).length && !follows ? ', the same in every state it has' : '';
  if (g.solids_mm || boxes.length > 1) return `${boxes.length === 1 ? 'one box' : `${boxes.length} boxes`} of it (\`solids_mm\`)${same}; the rest is walked through`;
  return `everybody, as one box of its whole size, ${metres(2 * boxes[0][2])} by ${metres(2 * boxes[0][3])} m${same}: nobody walks through it`;
}

/**
 * What a Soul can do with the thing `id`, by its kind's record `e`: `{ can, stops?, say?, more? }`. `can`: its acts, as `act`
 * takes them, with who may where that is not anyone. `boxes`: those the thing stands with (`stopsWho`). Null with no record to read.
 */
export function useOf(id, e, { boxes = null, release = null, god = 'god' } = {}) {
  if (!e || typeof e !== 'object') return null;
  const acts = offersOf(id, e).filter((o) => o.name !== 'walk').map((o) => `${cleanName(o.name)}${o.who && o.who !== 'anyone' ? ` (${cleanName(whoOf(o.who, e))})` : ''}`);
  const g = e.geometry ?? {}, place = e.owner === 'place' && !e.building;
  const goes = [...(e.building ? ['go in'] : []), ...(place && WATER.test(plain(e.kind)) ? ['go to it'] : place || list(g.floors).length || list(g.stairs).length || g.deck ? ['walk on it'] : []), ...(typeof g.doorway === 'string' ? ['walk through'] : [])];
  // low enough to step on, by the boxes it stands with (`stopsWho` says so too), and wide enough for a foot: a rug, not a cup
  if (!goes.length && boxes?.length && boxes.every((b) => Number(b[6]) <= STEP_MM) && boxes.some((b) => 2 * Math.min(b[2], b[3]) >= FOOT_MM)) goes.push('step on it');
  const with_others = [...(Object.keys(e.roles ?? {}).length ? ['join it'] : []), ...(e.crew ? ['carry it with others'] : [])];
  const stands = !acts.length && !goes.length && !with_others.length && Object.values(e.slots ?? {}).some((s) => s?.admits === 'body') ? ['stand at one of its places'] : [];
  const can = [...goes, ...stands, ...with_others, ...acts], stops = stopsWho(e, boxes, release);
  return { can: can.length ? can : ['walk up to it'], ...(stops ? { stops } : {}),
    ...(can.length || !boxes ? {} : { say: 'a Soul can walk up to it and no more is said of it: its record has no act of its own, no seat and no floor to go on', more: `if it was to do more: ${god} help acts` }) };
}

/** How far two things are apart, m, from edge to edge, each taken as round. */
const apart = (a, b) => Math.hypot(a.centre[0] - b.centre[0], a.centre[1] - b.centre[1]) - Math.hypot(...a.half) - Math.hypot(...b.half);

/**
 * What this client placed that stands apart from what was looked at: `{ still_here }` or `{}`. `placed`: `[[id, ms], ...]`, the
 * things its edits placed, each with when; `looked`: the id looked at; `nodes`: the copy's, to see what is in and on them. What stands nearer than APART_M to it, or to another
 * thing so near, is not named. A look at what this client did not place says nothing: it has no work to hold the rest against.
 */
export function stillHere(space, placed, looked, { nodes = [], god = 'god' } = {}) {
  const when = new Map(placed), inPlaced = (p) => { for (let up = p?.parent, k = 0; up != null && k < 64; up = space.planOf(up)?.parent, k++) if (when.has(up)) return true; return false; };
  const all = [...when.keys()].map((id) => space.planOf(id)).filter((p) => p && !p.soul && !p.line && !p.outline && p.kind !== 'souls:kind' && !inPlaced(p));
  let top = space.planOf(looked);
  while (top && !all.some((p) => p.id === top.id)) top = top.parent == null ? null : space.planOf(top.parent);
  if (!top) return {};
  const work = [top.id], left = new Map(all.map((p) => [p.id, p])), of = new Map(left);
  left.delete(top.id);
  for (let i = 0; i < work.length; i++) for (const p of [...left.values()]) if (apart(of.get(work[i]), p) < APART_M) { work.push(p.id); left.delete(p.id); }
  if (!left.size) return {};
  // what goes with a thing that is removed: with something in it or on it that this client did not place, it is in no command
  const byId = new Map(nodes.map((m) => [String(m.id), m])), holds = new Set(); for (const m of nodes) if (!when.has(String(m.id))) for (let up = m, k = 0; up?.parent != null && k < 64; up = byId.get(String(up.parent)), k++) if (left.has(String(up.parent))) { holds.add(String(up.parent)); break; }
  const things = [...left.values()], n = things.length, since = new Date(Math.min(...things.map((p) => when.get(p.id)))).toISOString();
  const say = `${n === 1 ? 'one thing' : `${n} things`} this client placed since ${since} ${n === 1 ? 'stands' : 'stand'} ${APART_M} m or more from this and from what it placed next to it`;
  if (n > NAMED_MOST) return { still_here: { say, where: `too many to name here: ${god} undo --list` } };
  return { still_here: { say: `${say}: ${n === 1 ? 'was it' : 'were any'} only tried out?`,
    things: things.map((p) => ({ id: p.id, ...(p.name ? { name: nameSaid(p.name) } : {}), kind: plain(p.kind), at: p.centre.map((v) => +v.toFixed(1)), ...(holds.has(p.id) ? { holds: 'something this client did not place, which would go with it: it is not in the command' } : {}) })),
    ...(holds.size < n ? { remove: `only what you tried out: ${god} select --ids ${things.filter((p) => !holds.has(p.id)).map((p) => p.id).join(',')} --remove` } : {}) } };
}
