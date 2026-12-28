// A house set on sloping land gets level ground under it, in the same edit (soulsimulation/soulsimulation#11568). A thing
// stands at the ground's height under its middle, and its floor is flat: on a slope its door hangs over the ground or is
// buried, and past one step (220 mm) nobody can go in. So the ground under the house and before its doors is brought to
// the height under its middle, with banks a Soul can walk, as people level a site. `packages/ground`'s `pad` is that
// shape; houses near each other in one edit are folded together, so no bank cuts another's floor. No landform is laid for
// it: a place of its own would stay when an undo keeps the ground.
//
// It is read from the thing's record (a building's floors and doors), from no list of kinds. Not here: a thing given a
// height of its own (on a deck, on posts, in a hollow), an edit that writes the ground itself (its land wins), a thing with
// no floor of its own (nothing to go into). Where the ground cannot be levelled the edit is made without it, and
// `way-in.mjs` says so of a house nobody can walk into then, with the nearest place where one can.

import { F, bodiesUnder, changedCells, foldPads, heightAt, movesOf } from './terrain/terrain.mjs';
import { turn, yawQ } from './under-ground.mjs';

/** The most the ground may lie over or under the house's middle, µm, and be left as it is: a floor is 100 mm up, a step 220. */
export const UNEVEN_UM = 100_000;
/** The steepest a bank is made, rise over run: a Soul walks it. */
const GRADE = 0.45;
/** The deepest cut or highest fill, m: so much still looks like a terrace; past it the house wants another place. */
export const MOST_M = 1.5;
/** Room before a door, m. */
const LANDING_M = 1.4;
const Q = 2 ** 30;
/** A thing's scale (`v2/tools/import-eden`), millionths. */
const SCALE = 23;

const boxOf = (pts) => [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
const grown = ([x0, z0, x1, z1], by) => [x0 - by, z0 - by, x1 + by, z1 + by];

/** What of the ground a thing of the record `entry` wants level, m in its own frame: `{ flat, landings }`, boxes `[x0, z0,
 *  x1, z1]`; null for one nobody goes into. */
export function footOf(entry) {
  const b = entry?.building, m = (v) => v / 1000;
  const low = (b?.floors ?? []).filter((f) => (f.level ?? 0) === 0 && f.polygon?.length > 2);
  if (!low.length) return null;
  const flat = boxOf(low.flatMap((f) => f.polygon)).map(m);
  const landings = (b.openings ?? []).filter((o) => o.kind !== 'window' && (o.level ?? 0) === 0 && (o.exterior || o.to === 'outside')).map((o) => {
    const [x, z] = o.at.map(m), half = m(o.width ?? 1000) / 2 + 0.2;
    // out of the side it is nearest to
    const [side] = [[0, x - flat[0]], [1, z - flat[1]], [2, flat[2] - x], [3, flat[3] - z]].sort((p, q) => p[1] - q[1])[0];
    return [[x - LANDING_M, z - half, x, z + half], [x - half, z - LANDING_M, x + half, z], [x, z - half, x + LANDING_M, z + half], [x - half, z, x + half, z + LANDING_M]][side];
  });
  return { flat, landings };
}

/** `box` (m, a thing's own frame) where the thing stands: its corners in the ground's frame, m. */
const setAt = ([x0, z0, x1, z1], { at, q, scale }) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => { const [u, , v] = turn(q, [x * scale, 0, z * scale]); return [at[0] / 1e6 + u, at[2] / 1e6 + v]; });
/** Points along and in a four-cornered ring, at most a metre apart. */
function within([a, b, c, d]) {
  const n = Math.min(40, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])) + 1), k = Math.min(40, Math.ceil(Math.hypot(d[0] - a[0], d[1] - a[1])) + 1), out = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j <= k; j++) { const u = i / n, v = j / k; out.push([0, 1].map((t) => (1 - u) * (1 - v) * a[t] + u * (1 - v) * b[t] + u * v * c[t] + (1 - u) * v * d[t])); }
  return out;
}
const all = (foot) => [foot.flat, ...foot.landings];

/** The houses the operations `ops` (a batch as the library reads it: positions in µm) set on the open ground at its own
 *  height, where it is not level: `[{ i, foot, at, q, scale }]`, `i` the operation's place in the batch. */
export function housesOn(ops, { ground, lift, entryOf, rowOf }) {
  if (!ground || !lift || ops.some((o) => Number(o?.field) === F.TILES)) return [];
  return ops.flatMap((o, i) => {
    if (!['place', 'move'].includes(o?.op) || !Array.isArray(o.at) || (o.slot !== undefined && o.slot !== null)) return [];
    const was = o.op === 'move' ? rowOf(String(o.node)) : { parent: o.in, kind: o.kind, fields: o.fields };
    if (!was || String(was.parent) !== String(ground)) return [];
    const at = o.at.map(Number), h = lift(at[0], at[2]);
    if (h === null || Math.abs(at[1] - h) > 1_000) return []; // it has a height of its own
    const foot = footOf(entryOf(was.kind));
    if (!foot) return [];
    const q = Array.isArray(o.orientation) && (o.yaw === undefined || o.yaw === null) ? o.orientation.map((c) => Number(c) / Q) : yawQ(o.yaw), scale = Number(was.fields?.[SCALE] ?? 1e6) / 1e6;
    const off = all(foot).flatMap((b) => within(setAt(b, { at, q, scale }))).map(([x, z]) => lift(Math.round(x * 1e6), Math.round(z * 1e6)));
    return off.some((v) => v !== null && Math.abs(v - at[1]) > UNEVEN_UM) ? [{ i, foot, at, q, scale }] : [];
  });
}

/** What else `ops` sets on the open ground at its own height, `[[i, x, z]]` µm: it follows where the ground is levelled. */
export const othersOn = (ops, { ground, lift, houses }) => ops.flatMap((o, i) => (['place', 'move'].includes(o?.op) && Array.isArray(o.at) && String(o.in ?? ground) === String(ground) && (o.slot === undefined || o.slot === null) && !houses.some((h) => h.i === i) && Math.abs(Number(o.at[1]) - (lift(Number(o.at[0]), Number(o.at[2])) ?? NaN)) <= 1_000 ? [[i, Number(o.at[0]), Number(o.at[2])]] : []));

/**
 * The operations that level the ground under `houses` (`housesOn`), to go into the edit that places them. `g`: the open
 * ground and what is on it (`land.mjs` groundOf); `gone`: ids the edit moves or takes away; `standing`: the houses there
 * already, `[{ foot, at, q, scale }]`, whose ground is kept as it is; `taken(p, size)` (m): what lies or stands there that
 * no ground is cut or raised under, in words, or null (a road, water, a thing); `others` (`othersOn`): what the same edit
 * sets near. `{ ops, heights: [[i, µm]], says }`: `heights`, what each house's height is to be, and theirs; or `{ no }`,
 * why the ground is left alone.
 */
export function levelOps(houses, { g, gone = new Set(), standing = [], taken = () => null, others = [] }) {
  const step = g.tileMm / 1000 / Math.round(Math.sqrt(g.tiles[0].classes.length));
  // a sample's height counts a step round it, so what is to be level is a step wider
  const flats = houses.map((h) => { const wide = (b) => setAt(grown(b, step / h.scale), h); return { ...h, area: wide(h.foot.flat), aprons: h.foot.landings.map(wide), level: Math.round(h.at[1] / 1000) }; });
  // those that touch stand on one level: the mean of theirs
  const boxes = flats.map((f) => boxOf([...f.area, ...f.aprons.flat()])), meets = (p, q) => p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3];
  const of = flats.map((_, k) => k), top = (k) => (of[k] === k ? k : top(of[k]));
  for (let a = 0; a < flats.length; a++) for (let b = 0; b < a; b++) if (meets(boxes[a], boxes[b])) of[top(a)] = top(b);
  for (const k of new Set(of.map((_, i) => top(i)))) { const one = flats.filter((_, i) => top(i) === k), mean = Math.round(one.reduce((s, f) => s + f.level, 0) / one.length); for (const f of one) f.level = mean; }
  const on = (tiles) => (x, z) => Number(heightAt(tiles, g.tileMm, BigInt(Math.round(x * 1e6)), BigInt(Math.round(z * 1e6))) ?? 0n) / 1e6, high = on(g.tiles);
  const off = flats.map((f) => Math.max(...[f.area, ...f.aprons].flatMap(within).map(([x, z]) => Math.abs(high(x, z) - f.level / 1000)))), worst = Math.max(...off);
  if (worst > MOST_M) return { no: `it is too steep there: the ground lies up to ${worst.toFixed(1)} m higher or lower than under its middle, and ${MOST_M} m is the most that is levelled for a house` };
  const pads = flats.map((f, k) => ({ id: `level-${k}`, kind: 'pad', area: f.area, aprons: f.aprons, level: f.level / 1000, edge: Math.ceil(off[k] / GRADE) + 3, grade: GRADE, fold: 'flats' }));
  const kept = standing.map((h) => boxOf(all(h.foot).flatMap((b) => setAt(grown(b, step / h.scale), h))));
  const patched = foldPads(g.tiles, g.tileMm, pads, (x, z) => kept.some((b) => x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3]));
  if (!patched.length) return { ops: [], heights: [] };
  const by = new Map(patched.map((t) => [`${t.tx},${t.tz}`, t])), tiles = g.tiles.map((t) => by.get(`${t.tx},${t.tz}`) ?? t), now = on(tiles);
  if (flats.some((f) => all(f.foot).flatMap((b) => within(setAt(b, f))).some(([x, z]) => Math.abs(now(x, z) - f.level / 1000) > 0.02))) return { no: 'another house stands so near that both cannot have level ground' };
  const changed = changedCells(g.tiles, tiles, g.tileMm), size = changed.cellUm / 1e6;
  for (const c of changed.cells) { const what = taken(c.split(',').map((v) => (Number(v) + 0.5) * size), [size, size]); if (what) return { no: `${what} is where the ground would change` }; }
  const under = bodiesUnder(changed, g.bodies.filter((b) => !gone.has(b.id)), 350_000);
  if (under.length) return { no: `a Soul (${under[0].id}) is where the ground would change` };
  let up = 0, down = 0, earth = 0;
  for (const t of g.tiles) { const p = by.get(`${t.tx},${t.tz}`); if (p) p.heights.forEach((h, k) => { const v = (h - t.heights[k]) / 1000; earth += Math.abs(v) * step * step; up = Math.max(up, v); down = Math.max(down, -v); }); }
  const many = houses.length > 1;
  return {
    ops: movesOf(g, tiles, patched, g.things.filter((th) => !gone.has(th.id))),
    heights: [...flats.map((f) => [f.i, f.level * 1000]), ...others.flatMap(([i, x, z]) => { const [was, is] = [g.tiles, tiles].map((t) => Number(heightAt(t, g.tileMm, BigInt(x), BigInt(z)) ?? 0n)); return is === was ? [] : [[i, is]]; })],
    says: `the ground under ${many ? `${houses.length} houses` : 'it'} was levelled, so that Souls walk in: cut by up to ${down.toFixed(1)} m and raised by up to ${up.toFixed(1)} m, about ${Math.max(1, Math.round(earth))} m³ of earth`,
  };
}
