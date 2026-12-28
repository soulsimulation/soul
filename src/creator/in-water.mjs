// soulsimulation/soulsimulation#11652: what an edit stood on the bed of a water. A height that is not given (`--at x,z`) is
// the ground's, and in a canal that is the bed: a bridge put there lies a metre too low, a statue looks out of the pond by its
// head. The edit is made all the same (a post, a rock, a wreck are right there), and its answer says how deep it stands,
// how high the bank is, and the command for the bank's height and for the water's.
//
// What belongs there says so in its own record, and is not named: what floats (as the world reads it: a vehicle on deep
// water, or a look tagged `boat`), a deck over water, or anything of the category `water`. No kind is named here.

import { commandPrefix } from '../cli/help-text.mjs';
import { boxesOf, inside, onFloor, rows } from './under-ground.mjs';

/** Fields of a node (`v2/tools/import-eden`): outline, solids, line, a line's width, a water's level, scale; the ground's tiles. */
const F = { OUTLINE: 11, SOLIDS: 12, LINE: 16, WIDTH: 17, LEVEL: 18, SCALE: 23, TILES: 25 };
/** Water at least this deep counts, µm: what floats a hull in the world (`FLOAT_DEPTH`). */
const DEEP_UM = 120_000;
/** As near the ground's height as counts as on it, µm. */
const ON_UM = 10_000;
/** The most things an answer names. */
const NAMED_MOST = 16;
/** The way out from the shore to where the bank is level: steps and the furthest, µm; level: at most this much a step. */
const STEP_UM = 250_000, FAR_UM = 8_000_000, LEVEL_UM = 15_000;

/** Whether a kind's record says that its things belong on or in water. */
export function ofWater(entry) {
  const tags = entry?.looks?.shape?.tags, word = entry?.card?.category;
  return entry?.vehicle?.ground === 'deep_water' || (Array.isArray(tags) && tags.includes('boat')) || entry?.geometry?.deck !== undefined || (word !== undefined && (entry?.text?.[word] ?? word) === 'water');
}

const nearest = ([x, z], [a, b]) => {
  const d = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((x - a[0]) * d[0] + (z - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1)));
  return [a[0] + t * d[0], a[1] + t * d[1]];
};
const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const closest = (p, all) => all.reduce((s, q) => (far(p, q) < far(p, s) ? q : s));

/** Where the way from `p` (µm, in the water `fields`) is soonest on its shore, and which way that is; null when `p` is not in it. */
function shoreOf(p, fields) {
  const points = (f) => rows(fields[f]).map((q) => [Number(q[0]) * 1000, Number(q[1]) * 1000]), ring = points(F.OUTLINE), line = points(F.LINE), half = Number(fields[F.WIDTH] ?? 0) * 500;
  if (ring.length > 2) {
    if (!inside(p, ring)) return null;
    const at = closest(p, ring.map((a, i) => nearest(p, [a, ring[(i + 1) % ring.length]]))), l = far(p, at) || 1;
    return { at, way: [(at[0] - p[0]) / l, (at[1] - p[1]) / l] };
  }
  if (line.length < 2 || !half) return null;
  const legs = line.slice(1).map((b, i) => [line[i], b]), mids = legs.map((leg) => nearest(p, leg)), mid = closest(p, mids), l = far(p, mid);
  if (l >= half) return null;
  const [a, b] = legs[mids.indexOf(mid)], way = l > 1 ? [(p[0] - mid[0]) / l, (p[1] - mid[1]) / l] : [(b[1] - a[1]) / far(a, b), (a[0] - b[0]) / far(a, b)];
  return { at: [mid[0] + way[0] * half, mid[1] + way[1] * half], way };
}

/** The height of the bank by the shore `at`, µm: where the ground, on the way out, is level again; null off the ground. */
function bankOf({ at, way }, level, lift) {
  const high = (t) => lift(Math.round(at[0] + way[0] * t), Math.round(at[1] + way[1] * t));
  let best = null;
  for (let t = 0; t <= FAR_UM; t += STEP_UM) {
    const h = high(t);
    if (h === null) break;
    if (best !== null && h > level && h - best <= LEVEL_UM) return Math.max(h, best);
    best = h;
  }
  return best;
}

/**
 * What the operations `ops` (a batch as the library reads it) stood on the bed of a water of the open ground `ground`, a
 * height not being given: `{ things, more }`, `things`: `[{ name | id, at, deep_m, water_m, bank_m, shows_m }]`, metres:
 * the spot, how deep the water is there, the water's height, the bank's, and how much of the thing is over the water. The
 * rest as in `underGround`; `waters()` is the fields of each water on the ground, asked for once.
 */
export function inWater(ops, { ground, lift, entryOf, rowOf, waters, floors }) {
  const out = { things: [], more: 0 }, m = (um) => Math.round(um / 10_000) / 100 + 0;
  if (!ground || !lift || ops.some((o) => [F.TILES, F.LEVEL].includes(Number(o?.field)))) return out;
  let all;
  for (const o of ops) {
    // `support` on the ground itself is what a place or a move without a height is sent with (`things.mjs` groundedOps)
    if (!['place', 'move'].includes(o?.op) || !Array.isArray(o.at) || String(o.support?.node ?? '') !== String(ground)) continue;
    const was = o.op === 'move' ? rowOf(String(o.node)) : { parent: o.in, kind: o.kind, fields: o.fields };
    if (!was || String(was.parent) !== String(ground)) continue;
    const fields = was.fields ?? {}, [x, y, z] = o.at.map(Number), h = lift(x, z);
    if (h === null || Math.abs(y - h) > ON_UM || rows(fields[F.OUTLINE]).length || rows(fields[F.LINE]).length) continue;
    let level = null, shore = null;
    for (const w of all ??= waters()) {
      const l = Number(w[F.LEVEL]) * 1000;
      if (l - h >= DEEP_UM && (level === null || l > level)) { const s = shoreOf([x, z], w); if (s) [level, shore] = [l, s]; }
    }
    if (level === null) continue;
    const entry = entryOf(was.kind);
    if (!entry || ofWater(entry) || (floors && onFloor(floors(), [x, y, z], o.op === 'move' ? String(o.node) : null))) continue;
    if (out.things.length >= NAMED_MOST) { out.more++; continue; }
    const bank = bankOf(shore, level, lift), top = Math.max(0, ...boxesOf(entry, fields[F.SOLIDS]).map((b) => b[6])) * (Number(fields[F.SCALE] ?? 1e6) / 1000);
    out.things.push({ ...(o.op === 'move' ? { id: String(o.node) } : { name: o.name ?? 1 }), at: [x, z].map((v) => Math.round(v / 1000) / 1000), deep_m: m(level - h), water_m: m(level), ...(bank === null ? {} : { bank_m: m(bank) }), shows_m: Math.max(0, m(y + top - level)) });
  }
  return out;
}

/** An answer whose edit stood things on a water's bed (`in_water`, `inWater`'s things, each placed one by its new id now;
 *  `in_water_more`), with the words: each one's `fix`, the command that stands it at the bank's height, and one `warning`. */
export function withInWater(answer, creator) {
  const all = answer?.in_water;
  if (!Array.isArray(all) || !all.length) return answer;
  const seat = creator ? ` --creator ${creator}` : '', more = answer.in_water_more ?? 0;
  const to = (r, h) => (r.id === undefined ? `--at ${r.at[0]},${h},${r.at[1]}` : `${commandPrefix()} god move ${r.id} --at ${r.at[0]},${h},${r.at[1]}${seat}`);
  const said = all.map(({ name: _, ...r }) => ({ ...r, fix: to(r, r.bank_m ?? r.water_m) }));
  const [first] = said, deep = `stands on the bed of a water at ${first.at.join(',')}, ${first.deep_m} m deep, and ${first.shows_m ? `${first.shows_m} m of it shows` : 'nothing of it shows'}`;
  const heights = `${first.bank_m === undefined ? '' : `the bank is at ${first.bank_m} m: \`${first.fix}\`; `}the water at ${first.water_m} m: \`--at ${first.at[0]},${first.water_m},${first.at[1]}\``;
  const warning = `${all.length + more === 1 ? 'it' : `${all.length + more} things stand on the bed of a water; the first`} ${deep}; ${heights}${all.length > 1 ? '; each has its own fix' : ''}`;
  return { ...answer, in_water: said, warning: [answer.warning, warning].filter(Boolean).join('. ') };
}
