// What `god look` says beside its picture (soulsimulation/soulsimulation#11484): what a Soul can do with the thing looked at, and what else
// this creator placed that stands elsewhere. A picture shows neither: a ship nobody gets aboard looks like any ship, and what
// was placed to try something out stands where no picture is taken.
//
// `use` is read from the thing's own record and says no more than that; `still_here` from the edits this client sent.

import { offersOf } from '../check/offers.mjs';
import { cleanName, nameSaid } from '../soul/clean.mjs';

/** The release from which a shut gate keeps out whoever its record does not let open it (soulsimulation/soulsimulation#11541). */
const GATES_SHUT = [0, 203];
/** What is lower than this is stepped on, mm: the engine's `STEP`. */
const STEP_MM = 220;
/** Things nearer than this to one another are one work, m, from edge to edge: a garden, a street. */
export const APART_M = 20;
/** The most things named; of more it is only said how many there are. */
export const NAMED_MOST = 16;

const plain = (kind) => String(kind).split('@')[0];
const list = (v) => (Array.isArray(v) ? v : []);
const metres = (mm) => +(Number(mm) / 1000).toFixed(1);
/** Whether `release` is one from which a shut gate stops anybody; null for one that cannot be read. */
function gatesShut(release) {
  const m = /^(\d+)\.(\d+)/.exec(String(release ?? ''));
  return m ? Number(m[1]) > GATES_SHUT[0] || (Number(m[1]) === GATES_SHUT[0] && Number(m[2]) >= GATES_SHUT[1]) : null;
}

/** Whom it stops, by the record `e`, in words. `release`: the world's, or null. */
function stopsWho(e, release) {
  const g = e.geometry ?? {}, b = list(g.bounds_mm), boxes = g.solids_mm, follows = list(g.while).length > 0;
  const same = Object.keys(e.state ?? {}).length && !follows ? ', the same in every state it has' : '';
  if (e.building) return 'its walls; Souls go in and out by its doors';
  if (typeof g.doorway === 'string') {
    const shut = gatesShut(release);
    return `its two posts. ${shut === null ? 'Whether it keeps anybody out while it is shut, this client does not know of this world' : shut ? 'Shut, it keeps out whoever none of its forms lets open it' : 'A shut gate stops nobody in this world: who comes opens it and walks through'}`;
  }
  if (Array.isArray(boxes)) return boxes.length ? `${boxes.length === 1 ? 'one box' : `${boxes.length} boxes`} of it (\`solids_mm\`)${same}; the rest is walked through` : 'nobody: it is walked through';
  if (g.border) return 'who comes to it along its whole line, but for its openings';
  if (g.deck || list(g.stairs).length || b.length !== 3) return null;
  return Number(b[1]) <= STEP_MM ? 'nobody: it is low enough to step on' : `everybody, as one box of its whole size, ${metres(b[0])} by ${metres(b[2])} m: nobody gets into it`;
}

/**
 * What a Soul can do with the thing `id`, by its kind's record `e`: `{ can, stops?, say?, more? }`. `can`: its acts, as `act`
 * takes them, with who may where that is not anyone. Null with no record to read.
 */
export function useOf(id, e, { release = null, god = 'god' } = {}) {
  if (!e || typeof e !== 'object') return null;
  const acts = offersOf(id, e).filter((o) => o.name !== 'walk').map((o) => `${cleanName(o.name)}${o.who && o.who !== 'anyone' ? ` (${cleanName(o.who)})` : ''}`);
  const g = e.geometry ?? {}, goes = [...(e.building ? ['go in'] : []), ...(list(g.floors).length || list(g.stairs).length || g.deck ? ['walk on it'] : []), ...(typeof g.doorway === 'string' ? ['walk through'] : [])];
  const can = [...goes, ...acts], stops = stopsWho(e, release);
  return { can: can.length ? can : ['walk up to it'], ...(stops ? { stops } : {}),
    ...(can.length ? {} : { say: 'a Soul can only walk up to it: its record has no act, no seat and no floor to go on', more: `if it was to do more: ${god} help acts` }) };
}

/** How far two things are apart, m, from edge to edge, each taken as round. */
const apart = (a, b) => Math.hypot(a.centre[0] - b.centre[0], a.centre[1] - b.centre[1]) - Math.hypot(...a.half) - Math.hypot(...b.half);

/**
 * What this client placed that is no part of what was looked at: `{ still_here }` or `{}`. `placed`: `[[id, ms], ...]`, the
 * things its edits placed, each with when; `looked`: the id looked at. What stands nearer than APART_M to it, or to another
 * thing of it, is part of it. A look at what this client did not place says nothing: it has no work to hold the rest against.
 */
export function stillHere(space, placed, looked, { god = 'god' } = {}) {
  const when = new Map(placed), inPlaced = (p) => { for (let up = p?.parent, k = 0; up != null && k < 64; up = space.planOf(up)?.parent, k++) if (when.has(up)) return true; return false; };
  const all = [...when.keys()].map((id) => space.planOf(id)).filter((p) => p && !p.soul && !p.line && !p.outline && p.kind !== 'souls:kind' && !inPlaced(p));
  let top = space.planOf(looked);
  while (top && !all.some((p) => p.id === top.id)) top = top.parent == null ? null : space.planOf(top.parent);
  if (!top) return {};
  const work = [top.id], left = new Map(all.map((p) => [p.id, p])), of = new Map(left);
  left.delete(top.id);
  for (let i = 0; i < work.length; i++) for (const p of [...left.values()]) if (apart(of.get(work[i]), p) < APART_M) { work.push(p.id); left.delete(p.id); }
  if (!left.size) return {};
  const things = [...left.values()], n = things.length, since = new Date(Math.min(...things.map((p) => when.get(p.id)))).toISOString();
  const say = `${n === 1 ? 'one thing' : `${n} things`} placed since ${since} and not part of this`;
  if (n > NAMED_MOST) return { still_here: { say, where: `too many to name here: ${god} undo --list` } };
  return { still_here: { say: `${say}: ${n === 1 ? 'is it' : 'are they'} still wanted?`,
    things: things.map((p) => ({ id: p.id, ...(p.name ? { name: nameSaid(p.name) } : {}), kind: plain(p.kind), at: p.centre.map((v) => +v.toFixed(1)) })),
    remove: `if not: ${god} select --ids ${things.map((p) => p.id).join(',')} --remove` } };
}
