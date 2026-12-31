// soulsimulation/soulsimulation#12090: a path laid to a thing, and the thing goes away. In the ten wishes of 29 Dec 2026 a cottage was
// put across a pond and the path to its door stayed where it was, leading to nothing, without a word. The path is a thing of its own
// and nothing takes it away by itself: the answer names it, with the command that lays it to the thing's new place and the one that
// takes it out.
//
// A path leads to a thing when one of its ends lies beside it and beside nothing else that stands there. Read from what the copy says
// is walked along on the open ground (`space.ways`), and from no list of kinds.

import { commandPrefix } from '../cli/help-text.mjs';
import { inside, overlap } from './plan-geometry.mjs';

/** How far from a thing the end of a path to it lies at most, m: before a door's step, or a little off a bench. */
export const LEADS_M = 2;
/** The most paths an answer names; past them the rest are counted. */
export const LEFT_NAMED = 4;
/** So far a path runs straight away from the thing's door, as it did before, before it turns, m. */
const STUB_M = 2;
/** How far a bend in the new line may lie beside the straight one, m, nearest first. */
const BENDS_M = [0, 4, -4, 8, -8, 12, -12];
/** What is narrower than this, m, or than half the thing itself is not what the path led to: a lamp at its end, a tree's trunk, a bench by the door. */
const WIDE_M = 0.8;
const LINE = 16, OUTLINE = 11, OF = (r, k) => r?.fields?.get?.(k) ?? r?.fields?.get?.(BigInt(k));

const far = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz); };
/** How far `p` lies from the nearest of `polys`, m; 0 in one. */
const toPolys = (p, polys) => Math.min(...polys.map((q) => (inside(q, p) ? 0 : Math.min(...q.map((a, i) => far(p, a, q[(i + 1) % q.length]))))));
const wide = (q) => Math.max(...[0, 1].map((k) => Math.max(...q.map((p) => p[k])) - Math.min(...q.map((p) => p[k]))));
const round = (p) => p.map((v) => Math.round(v * 100) / 100);
const length = (line) => line.slice(1).reduce((s, b, i) => s + Math.hypot(b[0] - line[i][0], b[1] - line[i][1]), 0);
/** The ground a path from `a` to `b` takes, `half` m to each side. */
const strip = (a, b, half) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / l * half, (b[0] - a[0]) / l * half]; return [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]], [a[0] - n[0], a[1] - n[1]]]; };

/** The line from `kept` (its last point the far end that stays) over `to` to `door`: the shortest whose new legs keep clear of `others` and of the thing
 *  itself where it stands then (`own`), with a bend at most; or null. What is kept of the old way is clear of `own`; the last leg ends at it. */
function lineTo(kept, to, door, half, others, own) {
  let best = null;
  const free = (a, b, polys) => !polys.some((q) => overlap(strip(a, b, half), q)), clear = (a, b) => free(a, b, others) && free(a, b, own);
  if (!free(to, door, others)) return null;
  // the points next to the old end were drawn to it: the more of them go, the less of the old way is kept
  for (let n = kept.length; n >= 1; n--) {
    const head = kept.slice(0, n), a = head.at(-1), l = Math.hypot(to[0] - a[0], to[1] - a[1]);
    if (l < 0.5 || !head.slice(1).every((b, i) => free(head[i], b, own))) continue;
    for (const by of BENDS_M) {
      const mid = by === 0 ? [] : [round([(a[0] + to[0]) / 2 - ((to[1] - a[1]) / l) * by, (a[1] + to[1]) / 2 + ((to[0] - a[0]) / l) * by])], tail = [a, ...mid, to];
      if (!tail.slice(1).every((b, i) => clear(tail[i], b))) continue;
      const line = [...head, ...mid, to, door];
      if (!best || length(line) < length(best) - 0.01) best = line;
      break;
    }
  }
  return best;
}

/** The ids of the paths one of whose ends lies beside what `ops` move, where it stands before the edit: its own ways, wherever it goes. As `pathsLeft`. */
export function pathsTo(ops, { rows, space, ground, plansOf = () => [] }) {
  const own = ops.flatMap((o) => { const row = o?.op === 'move' ? rows.get(String(o.node)) : null; return row?.pos && String(row.parent) === String(ground) ? plansOf(row) : []; });
  return own.length ? [...new Set(space.ways().filter((w) => w.ends.some((end) => toPolys(end, own) <= LEADS_M)).map((w) => w.id))] : [];
}

/**
 * The paths that lead to what `ops` move or take away and to nothing afterwards: `{ paths_left, paths_left_more }`, each
 * `{ id, name, end, led_to: { id, name }, line? }`, m; `{}` for none. `rows`: the copy's, by id; `space`: its plan
 * before the edit; `plansOf(row)`: the ground, polygons in m, that a thing takes, by its kind or by what its node says.
 */
export function pathsLeft(ops, { rows, space, ground, plansOf = () => [] }) {
  const goes = new Map(), touched = new Set(ops.map((o) => String(o?.node)));
  for (const o of ops) if (o?.node !== undefined && (o.op === 'remove' || (o.op === 'move' && (Array.isArray(o.at) || Array.isArray(o.atUm))))) goes.set(String(o.node), o);
  if (!goes.size) return {};
  const outdoors = [...goes].filter(([id]) => String(rows.get(id)?.parent) === String(ground)), ways = outdoors.length ? new Map(space.ways().map((w) => [w.id, w])) : new Map();
  const laid = [...ways.values()].filter((w) => !touched.has(w.id) && (rows.get(w.id)?.pos ?? []).every((v) => Number(v) === 0)).map((w) => ({ ...w, line: (OF(rows.get(w.id), LINE) ?? []).map((p) => [Number(p[0]) / 1000, Number(p[1]) / 1000]) })).filter((w) => w.line.length > 1);
  if (!laid.length) return {};
  // what stands on the open ground within `reach` m of `p`: `{ id, poly }`
  const standing = (p, reach) => {
    const fills = space.gather(p.map((v) => v.toFixed(3)).join(','), reach).fills.filter((f) => f.poly).map((f) => ({ id: String(f.id), poly: f.poly })), told = new Set(fills.map((f) => f.id));
    const byKind = [...rows.values()].filter((r) => String(r.parent) === String(ground) && !r.soul && r.pos && !told.has(String(r.id)) && !OF(r, LINE) && !OF(r, OUTLINE) && Math.hypot(Number(r.pos[0]) / 1e6 - p[0], Number(r.pos[2]) / 1e6 - p[1]) <= reach);
    return [...fills, ...byKind.flatMap((r) => plansOf(r).map((poly) => ({ id: String(r.id), poly })))];
  };
  const out = [];
  for (const [id, op] of outdoors) {
    const row = rows.get(id), at = row?.pos?.map((v) => Number(v) / 1e6);
    if (!at) continue;
    // its own ground first, and only beside a path's end what else stands there: many things go at once
    const own = plansOf(row);
    if (!own.length || !laid.some((w) => [w.line[0], w.line.at(-1)].some((end) => toPolys(end, own) <= LEADS_M))) continue;
    const mine = new Set([id, ...space.within(id)]), beside = Map.groupBy(standing([at[0], at[2]], 40).filter((f) => !goes.has(f.id) && !mine.has(f.id)), (f) => f.id);
    const others = [...beside.values()].map((all) => all.map((f) => f.poly)).filter((polys) => wide(polys.flat()) >= Math.max(WIDE_M, wide(own.flat()) / 2)).flat();
    const turnOf = (r) => { const [w, , y] = (r ?? [2 ** 30, 0, 0, 0]).map(Number); return 2 * Math.atan2(y, w); };
    const to = op.op === 'move' && (op.in === undefined || op.in === null || String(op.in) === String(ground)) ? (Array.isArray(op.atUm) ? op.atUm.map((v) => Number(v) / 1e6) : op.at.map((v) => Number(v) / 1000)) : null;
    const was = turnOf(row.rot), now = op.yaw !== undefined && op.yaw !== null ? (op.yaw / 1000) * (Math.PI / 180) : Array.isArray(op.orientation) ? turnOf(op.orientation) : was;
    const spin = ([x, z], a) => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)], along = (p) => { const d = spin([p[0] - at[0], p[1] - at[2]], now - was); return [to[0] + d[0], to[2] + d[1]]; };
    for (const w of laid) {
      for (const from of [0, w.line.length - 1]) {
        const end = w.line[from];
        if (toPolys(end, own) > LEADS_M || (others.length && toPolys(end, others) <= LEADS_M) || (to && toPolys(end, own.map((q) => q.map(along))) <= LEADS_M)) continue;
        const said = { id: w.id, ...(w.name ? { name: w.name } : {}), end: round(end), led_to: { id, ...(row.name ? { name: row.name } : {}) } };
        if (to) {
          const kept = from === 0 ? w.line.slice(1).reverse() : w.line.slice(0, -1), new_end = round(along(end)), leg = kept.at(-1), l = Math.hypot(leg[0] - end[0], leg[1] - end[1]) || 1, t = Math.min(1, STUB_M / l), stub = round(along([end[0] + t * (leg[0] - end[0]), end[1] + t * (leg[1] - end[1])])), half = Math.max(0.3, Number(space.find(w.id)?.width ?? 1400) / 2000);
          const there = standing([0, 1].map((k) => (kept[0][k] + new_end[k]) / 2), 40 + length([kept[0], new_end]));
          const blocks = [...there.filter((f) => !mine.has(f.id)).map((f) => f.poly), ...space.waters().map((x) => x.poly)];
          const line = lineTo(kept, stub, new_end, half, blocks, own.map((q) => q.map(along)));
          if (line) said.line = from === 0 ? [...line].reverse() : line; else said.new_end = new_end;
        }
        out.push(said);
        break;
      }
    }
  }
  return out.length ? { paths_left: out.slice(0, LEFT_NAMED), ...(out.length > LEFT_NAMED ? { paths_left_more: out.length - LEFT_NAMED } : {}) } : {};
}

/** An answer whose edit left paths behind (`paths_left`), in words, each with the commands that lay it anew and take it out. */
export function withPathsLeft(answer, creator) {
  const all = answer?.paths_left;
  if (!Array.isArray(all) || !all.length) return answer;
  const seat = creator ? ` --creator ${creator}` : '', god = `${commandPrefix()} god`;
  return { ...answer, paths_left: all.map(({ line, new_end, ...p }) => ({
    ...p, says: `it led to ${p.led_to.name ? JSON.stringify(p.led_to.name) : p.led_to.id}, ends at ${p.end.join(',')} and leads to nothing now; it was left as it is`,
    ...(line ? { fix: `${god} batch '${JSON.stringify([{ op: 'set', node: p.id, field: LINE, value: line.map((q) => q.map((v) => Math.round(v * 1000))) }])}'${seat}` } : new_end ? { no_line: `no clear line to ${new_end.join(',')} was found: lay one there yourself` } : {}),
    take_out: `${god} remove ${p.id}${seat}`,
  })) };
}
