// What a creator has just made, seen whole and near (soulsimulation/soulsimulation#11473): `god look` with no name. An agent that only
// reads an answer does not know what it built; one that looks can mend it. The page says how large each thing is as it is
// drawn, and the camera stands as far off as the whole takes; a second picture stands before one thing of it.
// Everything here runs on the page `./shoot.mjs` opened, and reads only what any visitor sees.

import { extname } from 'node:path';
import { CAMERAS, lookFrom, picture, takeShot } from './shoot.mjs';

/** How long the page is given to hold the creator's last edit, and to draw what is to be seen, ms. */
export const COMES_MS = 6_000, DRAWN_MS = 8_000;
/** An edit the page does not show by what stands where (a colour, words, weather) is on a visitor's page within this, ms. */
export const SHOWS_MS = 1_600;
/** A thing the page holds is built a moment later; one still with nothing drawn after this has nothing to draw (an area), ms. */
export const BUILT_MS = 1_500;
/** An id as an edit's answer gives it: one the page doesn't hold yet is waited for, where a word that names nothing is said at once. */
const AN_ID = /^[0-9a-f]{32}[-.]\d+$/;

/**
 * Runs in the page (serialized: it uses nothing from this module). `rows`: what the edit left, `{ id, pos }` as the world
 * has it (µm in its parent) or `{ id, gone: true }`. The ids of those the page does not hold so yet.
 */
export function notYet(rows) {
  const nodes = globalThis.v2?.world?.nodes;
  if (!nodes) return rows.map((r) => r.id);
  return rows.filter((r) => {
    const n = nodes.get(r.id.replace(/-(\d+)$/, '.$1'));
    return r.gone ? !!n : !n || (Array.isArray(r.pos) && Array.isArray(n.pos) && r.pos.some((v, i) => Math.abs(Number(v) - Number(n.pos[i])) > 1_000));
  }).map((r) => r.id);
}

/**
 * Runs in the page (serialized: it uses nothing from this module): where the camera stands to see all of `ids` (`whole`)
 * and the most telling one of them (`near`), metres. Each thing's size is that of what the page draws for it, with what
 * stands in or on it. `around` (`x, z, wide`, m) is a spot of the land, seen as wide as asked. The side from which the
 * fewest of them stand behind something is taken, and the three others are given as `sides`, unless the side to stand on
 * is given (`from`, degrees round from east to south). `{ waits }` while some of them are not drawn or still coming to rest; `{ unseen }` those that have nothing drawn of their own; null: a page that cannot say.
 */
export function viewsOf([ids, wide = 16 / 9, around = null, from = null, anyway = true, last = []]) {
  const e = globalThis.__soulsEntity, world = globalThis.v2?.world, layer = e?.layer, built = layer?.drawn, model = layer?.model, c = e?.camera;
  if (!world?.nodes?.get || typeof built?.get !== 'function' || !c) return null;
  const V = c.position.constructor, keyed = (id) => id.replace(/-(\d+)$/, '.$1');
  // the page's own name for a node: a template's thing by its `origin`, else made from its id (apps/web/src/v2-engine/entity-id.ts)
  const own = (n) => { if (/^[eh]_[a-z0-9]{4,12}$/.test(n)) return n; let h = 2166136261; for (let i = 0; i < n.length; i++) h = Math.imul(h ^ n.charCodeAt(i), 16777619); let g = h ^ 0x9e3779b9; for (let i = n.length - 1; i >= 0; i--) g = Math.imul(g ^ n.charCodeAt(i), 16777619); return `e_v${((h >>> 0).toString(36) + (g >>> 0).toString(36)).slice(0, 11)}`; };
  const drawnAs = (id) => { const n = world.nodes.get(id); return n && built.has(n.origin) ? n.origin : own(id); };
  const grow = (box, geometry, ...ms) => {
    if (!geometry?.attributes?.position) return;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const b = geometry.boundingBox; if (!b || !(b.max.x >= b.min.x)) return;
    for (let k = 0; k < 8; k++) {
      const p = new V(k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : b.min.y, k & 4 ? b.max.z : b.min.z);
      for (const m of ms) p.applyMatrix4(m);
      [p.x, p.y, p.z].forEach((v, i) => { if (Number.isFinite(v)) { box.lo[i] = Math.min(box.lo[i], v); box.hi[i] = Math.max(box.hi[i], v); } });
    }
  };
  // one of many drawn as one: its shape is the pool's, its place its own
  const shapesOf = (d) => {
    const parts = d.inst ? layer.instancer?.pools?.get?.(d.inst)?.parts : null, out = [];
    if (parts) for (const { geometry, local: own } of parts) out.push([geometry, own, d.obj.matrixWorld]);
    else d.obj.traverse((o) => { if (o.isMesh && o.name !== 'asset frame hook') out.push([o.geometry, o.matrixWorld]); });
    return out;
  };
  const boxOf = (d) => {
    const box = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] };
    d.obj.updateWorldMatrix?.(true, true);
    for (const [geometry, ...ms] of shapesOf(d)) grow(box, geometry, ...ms);
    return box.hi[0] >= box.lo[0] ? box : null;
  };
  const under = new Map(); for (const n of world.nodes.values()) if (n.parent) (under.get(n.parent) ?? under.set(n.parent, []).get(n.parent)).push(n.id);
  const waits = [], unseen = [], things = [], mine = new Set(), now = performance.now(), stages = globalThis.__assetStages ?? {};
  for (const id of ids.map(keyed)) {
    if (!world.nodes.has(id)) { waits.push(id); continue; }
    const all = [id]; for (let i = 0; i < all.length && all.length < 4_000; i++) all.push(...(under.get(all[i]) ?? []));
    let box = null, late = false;
    for (const n of all) {
      const key = drawnAs(n), d = built.get(key); mine.add(key);
      const make = model?.entities?.get?.(key) && model.resolvedDef?.(model.entities.get(key).def)?.make;
      if (!d) { if (n === id && make && make.kind !== 'none' && !/^(landform|lake|cliff|terrace|channel|brush)\//.test(make.gen ?? '')) late = true; continue; }
      if (now < d.t0 + d.dur * 1000) late = true;
      if (make?.kind === 'mesh' && ![make.asset, make.lod1].some((f) => f && (stages[f] ?? 'done') === 'done')) late = true;
      const b = boxOf(d); if (!b) continue;
      box = box ? { lo: b.lo.map((v, i) => Math.min(v, box.lo[i])), hi: b.hi.map((v, i) => Math.max(v, box.hi[i])) } : b;
    }
    if (late) waits.push(id);
    if (box) things.push({ id, ...box }); else if (!late) unseen.push(id);
  }
  const at = (id) => { const m = world.frame(keyed(id)).elements; return [m[12], m[13], m[14]]; };
  if (around) { const [x, z, w] = around, y = layer.groundAt?.(x, z) ?? 0, r = w / 2; things.push({ id: `${x},${z}`, lo: [x - r, y - 0.5, z - r], hi: [x + r, y + Math.min(4, r), z + r],
    // land is seen where its ground is: in the middle, and half way to each side
    of: [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([i, k]) => { const p = [x + (i * r) / 2, 0, z + (k * r) / 2]; p[1] = (layer.groundAt?.(p[0], p[2]) ?? y) + 0.3; return { lo: p, hi: p }; }) }); }
  if ((waits.length && !anyway) || (!things.length && !unseen.length)) return { waits, unseen };
  // what nothing is drawn for on its own (a hill, a pond, an area) is seen by where it is, from 24 m
  const boxes = things.length ? things : unseen.map((id) => { const p = at(id); return { id, lo: [p[0] - 9, p[1] - 1, p[2] - 9], hi: [p[0] + 9, p[1] + 3, p[2] + 9] }; });
  const lo = [0, 1, 2].map((i) => Math.min(...boxes.map((b) => b.lo[i]))), hi = [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b.hi[i])));
  const half = ((c.fov ?? 45) * Math.PI) / 360, others = [];
  // what else stands round here (`world`: the ground, and what is laid along or over it, a wall by its line, a hedge, scattered plants: not counted), by the box it is drawn in: a roof hides what stands behind it, a bench does not
  const reach = 2.5 * Math.hypot(...lo.map((v, i) => hi[i] - v)) + 30, center = lo.map((v, i) => (v + hi[i]) / 2);
  for (const [key, d] of built) if (!mine.has(key) && !d.world && d.obj?.matrixWorld && others.length < 1_500) {
    const m = d.obj.matrixWorld.elements; if (Math.hypot(m[12] - center[0], m[14] - center[2]) > reach) continue;
    const b = boxOf(d); if (b) others.push({ ...b, d });
  }
  const crosses = (b, p, q) => { let t0 = 0, t1 = 1; for (let i = 0; i < 3; i++) { const d = q[i] - p[i]; if (Math.abs(d) < 1e-9) { if (p[i] < b.lo[i] || p[i] > b.hi[i]) return false; continue; } const u = (b.lo[i] - p[i]) / d, w = (b.hi[i] - p[i]) / d; t0 = Math.max(t0, Math.min(u, w)); t1 = Math.min(t1, Math.max(u, w)); if (t0 > t1) return false; } return true; };
  /** How far from `p` on the way to `eye` (0 to 1) the first thing drawn stands, or 1 with nothing between. */
  const clear = (p, eye) => {
    let first = 1;
    for (const o of others) {
      if (!crosses(o, p, eye)) continue;
      for (const [geometry, ...ms] of shapesOf(o.d)) {
        const pos = geometry?.attributes?.position, ix = geometry?.index; if (!pos?.getX || !ms[0].clone) continue;
        const back = ms.map((m) => m.clone().invert()).reverse(), into = (v) => { const u = new V(...v); for (const m of back) u.applyMatrix4(m); return u; };
        const a = into(p), e = into(eye), dx = e.x - a.x, dy = e.y - a.y, dz = e.z - a.z, n = ix ? ix.count : pos.count;
        for (let i = 0; i + 2 < n; i += 3) {
          const [j, k, l] = ix ? [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)] : [i, i + 1, i + 2], ax = pos.getX(j), ay = pos.getY(j), az = pos.getZ(j);
          const ux = pos.getX(k) - ax, uy = pos.getY(k) - ay, uz = pos.getZ(k) - az, wx = pos.getX(l) - ax, wy = pos.getY(l) - ay, wz = pos.getZ(l) - az;
          const hx = dy * wz - dz * wy, hy = dz * wx - dx * wz, hz = dx * wy - dy * wx, det = ux * hx + uy * hy + uz * hz; if (Math.abs(det) < 1e-12) continue;
          const sx = a.x - ax, sy = a.y - ay, sz = a.z - az, u = (sx * hx + sy * hy + sz * hz) / det; if (u < 0 || u > 1) continue;
          const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, w = (dx * qx + dy * qy + dz * qz) / det; if (w < 0 || u + w > 1) continue;
          const t = (wx * qx + wy * qy + wz * qz) / det; if (t > 0.01 && t < first) first = t;
        }
      }
    }
    return first;
  };
  const stand = (lo, hi, least, seeing) => {
    const mid = lo.map((v, i) => (v + hi[i]) / 2), size = lo.map((v, i) => hi[i] - v), flat = Math.hypot(size[0], size[2]), low = size[1] > flat ? 0.22 : flat > size[1] * 6 ? 0.62 : 0.42;
    // up to twelve of them, taken from all over
    const all = seeing.flatMap((b) => b.of ?? [b]), some = all.filter((_, i) => i % Math.ceil(all.length / 12) === 0), middle = (b) => [(b.lo[0] + b.hi[0]) / 2, b.lo[1] + (b.hi[1] - b.lo[1]) * 0.7, (b.lo[2] + b.hi[2]) / 2];
    // the corners, then the sides, then all of them from higher up, until nothing hides any
    const turns = from === null ? [45, 135, 225, 315, 0, 90, 180, 270] : [from], tries = [low, Math.max(low, 0.95)].flatMap((u) => turns.map((t) => [t, u]));
    const fromSide = (turn, up) => {
      const a = (turn * Math.PI) / 180, dir = [Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up)], right = [-Math.sin(a), 0, Math.cos(a)];
      const top = [-Math.cos(a) * Math.sin(up), Math.cos(up), -Math.sin(a) * Math.sin(up)], dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
      // so far that every corner of the box is in the picture, with a tenth to spare
      let far = least;
      for (let k = 0; k < 8; k++) { const p = [k & 1 ? size[0] / 2 : -size[0] / 2, k & 2 ? size[1] / 2 : -size[1] / 2, k & 4 ? size[2] / 2 : -size[2] / 2]; far = Math.max(far, dot(p, dir) + 1.12 * Math.max(Math.abs(dot(p, top)) / Math.tan(half), Math.abs(dot(p, right)) / (Math.tan(half) * wide))); }
      const eye = mid.map((v, k) => v + dir[k] * far);
      // what stands between: how many of the things to be seen lie behind something, from this side
      const hidden = some.filter((b) => clear(middle(b), eye) < 1).length;
      return { turn, up, hidden, eye, target: mid, far };
    };
    let best = null;
    for (const [turn, up] of tries) {
      if (best && !best.hidden) break;
      const v = fromSide(turn, up);
      if (!best || v.hidden < best.hidden) best = v;
    }
    // behind something from every side: in a room. The eye comes in front of the wall, on the side with the most room.
    if (best.hidden && best.hidden >= some.length) {
      const up = [mid[0], Math.min(hi[1], lo[1] + 1), mid[2]], sides = Array.from({ length: 12 }, (_, k) => k * 30).map((turn) => { const a = (turn * Math.PI) / 180, eye = [up[0] + Math.cos(a) * best.far, up[1] + 0.35 * best.far, up[2] + Math.sin(a) * best.far], full = Math.hypot(...eye.map((v, i) => v - up[i])); return { eye, turn, room: clear(up, eye) * full, full }; });
      const most = sides.sort((p, q) => q.room - p.room)[0], m = Math.max(0.8, most.room - 0.3);
      // under a roof on a wide spot is not inside of it: there only a corner would be seen
      if (m > Math.max(size[0], size[2]) / 2) best = { hidden: 0, room: true, turn: most.turn, target: up, far: m, eye: up.map((v, i) => v + ((most.eye[i] - v) * m) / most.full), inside: m < most.full - 0.5 };
    }
    const said = (v) => ({ eye: v.eye, target: v.target, metres: Math.round(v.far * 10) / 10, ...(v.inside ? { inside: true } : { from: ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast'][Math.round(v.turn / 45) % 8] }), ...(v.hidden ? { behind: v.hidden, ...(v.hidden >= some.length ? { all: true } : {}) } : {}) });
    // the three other sides, but for one from which nothing of it can be seen
    const others = from !== null || best.room ? [] : [90, 180, 270].map((d) => fromSide((best.turn + d) % 360, best.up)).filter((v) => v.hidden < some.length);
    return { ...said(best), others: others.map(said) };
  };
  const { others: sides, ...whole } = stand(lo, hi, 3, boxes);
  // near: of the last edit's things the one with the most to see, by its size, that is not nearly all of it; one alone is seen from half as far
  const lately = new Set(last.map(keyed)), of = boxes.some((b) => lately.has(b.id)) ? boxes.filter((b) => lately.has(b.id)) : boxes;
  const bulk = (b) => Math.hypot(...b.lo.map((v, i) => b.hi[i] - v)), one = [...of].sort((a, b) => bulk(b) - bulk(a)).find((b) => boxes.length === 1 || bulk(b) < 0.6 * Math.hypot(...lo.map((v, i) => hi[i] - v))) ?? of[0];
  let { others: _none, ...near } = stand(one.lo, one.hi, 1.6, [one]);
  if (boxes.length === 1) { const to = [near.target[0], one.lo[1] + (one.hi[1] - one.lo[1]) * 0.6, near.target[2]]; near = { ...near, target: to, eye: near.eye.map((v, i) => to[i] + (v - near.target[i]) * 0.55), metres: Math.round(near.metres * 5.5) / 10 }; }
  return { waits, unseen, count: boxes.length, size: lo.map((v, i) => Math.round((hi[i] - v) * 10) / 10), whole, sides, near: { of: one.id, ...near } };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** A few frames for the camera's move to draw, and no longer. */
const frames = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 120)))));
/** One frame drawn from what the page holds now: until then a new thing stands where the last frame had it, in the air perhaps. */
const drawnOnce = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
/** Beside `x.jpg` the other pictures of one look: `x-near.jpg`, `x-north.jpg`. */
export const besideOf = (out, word) => `${out.slice(0, -extname(out).length)}-${word}${extname(out)}`;

/**
 * The pictures of one look: all of `o.made.rows` (what the last edit left), or of the thing called `o.name`, whole in
 * `out`, and beside it one near and one from each other side. `o.fresh`: an edit of a moment ago, which a look at a
 * thing or a spot by its name waits for as well. First the page is waited for until it holds the edit, and then until
 * what is to be seen is drawn and has come to rest. What did not come in time is said in `note`, never left for the agent to find out. A Soul, a large
 * place and a page that cannot say where its things are go by `takeShot`.
 */
export async function takeMade(o, { page, drawn, out, started = Date.now(), kept = false }) {
  if (!drawn.capture) return takeShot({ ...o, name: o.name ?? o.made?.rows.find((r) => !r.gone)?.id ?? '' }, { page, drawn, out, started });
  const fresh = o.made ?? o.fresh, rows = fresh?.rows ?? [], around = o.around ?? o.made?.around ?? null, notes = [];
  let late = rows.length ? await page.evaluate(notYet, rows) : [];
  for (const end = Date.now() + COMES_MS; late.length && Date.now() < end; late = await page.evaluate(notYet, rows)) await wait(40);
  if (late.length && kept) throw Object.assign(new Error('the page kept open is behind the world'), { code: 'page-not-drawing' }); // its keeper loads it afresh, once
  if (late.length) notes.push(`the page does not show all of the last edit yet (${late.length} of ${rows.length}): look again in a moment`);
  if (fresh && !fresh.sure) await wait(Math.max(0, fresh.at + SHOWS_MS - Date.now()));
  let ids = (o.made?.rows ?? []).filter((r) => !r.gone).map((r) => r.id), spot = null;
  if (!o.made && !o.around) {
    const aim = async () => (await page.evaluate((n) => globalThis.v2.capture.aim(n, false), o.name))?.spot;
    spot = await aim();
    if (AN_ID.test(o.name)) for (const end = Date.now() + COMES_MS; !spot && Date.now() < end; spot = await aim()) await wait(40);
    if (!spot || spot.role === 'soul') return takeShot(o, { page, drawn, out, started });
    ids = [spot.id];
  }
  if (!ids.length && !around) throw Object.assign(new Error('what was last made is gone again: name what to look at, or give x,z in metres'), { code: 'made.nothing' });
  const shape = [ids, o.size[0] / o.size[1], around, o.from ?? null, false, rows.filter((r) => r.last && !r.gone).map((r) => r.id)];
  await drawnOnce(page);
  let seen = await page.evaluate(viewsOf, shape), waited = false;
  for (const t0 = Date.now(); seen && (seen.waits.length ? Date.now() < t0 + DRAWN_MS : seen.unseen.length > 0 && Date.now() < t0 + BUILT_MS); seen = await page.evaluate(viewsOf, shape)) { waited = true; await wait(40); }
  if (waited) { await drawnOnce(page); seen = await page.evaluate(viewsOf, shape); }
  if (seen?.waits.length) seen = await page.evaluate(viewsOf, shape.with(4, true));
  if (!seen?.whole || (spot?.role === 'place' && Math.max(...seen.size) > 80)) return takeShot({ ...o, name: spot?.id ?? ids[0] ?? '' }, { page, drawn, out, started });
  if (seen.waits.length) notes.push(`${seen.waits.length} of ${ids.length} not drawn yet: look again in a moment`);
  if (drawn.note) notes.push(drawn.note);
  if (seen.whole.behind) notes.push(around && !ids.length ? `${seen.whole.all ? 'all' : 'part'} of it lies behind something from the ${seen.whole.from}` : `${seen.whole.behind} of ${seen.count} stand behind something from the ${seen.whole.from}`);
  if (seen.whole.inside) notes.push('walls stand round it: seen from inside, so not all of it may be in the picture');
  if (drawn.noCard) notes.push('this computer has no graphics card: the page is drawn as on a phone, with simpler shadows, and small, so that it comes sooner');
  const shot = async (view, file) => {
    const stood = await page.evaluate(lookFrom, [view.eye, view.target, []]);
    if (!stood) return false;
    await frames(page);
    // coming near, the page may fetch the fuller model of a thing
    for (const end = Date.now() + 2_500; Date.now() < end && (await page.evaluate(viewsOf, shape))?.waits.length;) await wait(40);
    const { at: _none, eye, target, ...moved } = stood, r1 = (p) => p.map((n) => Math.round(n * 10) / 10);
    return { at: await picture(page, file), camera: { eye: r1(eye), target: r1(target), ...moved } };
  };
  const whole = await shot(seen.whole, out);
  if (!whole) return takeShot({ ...o, name: spot?.id ?? ids[0] ?? '' }, { page, drawn, out, started });
  // one browser opened for one look: what costs is the opening, so all sides are taken while it is open
  const near = await shot(seen.near, besideOf(out, 'near')), sides = [];
  for (const v of seen.sides) if (await shot(v, besideOf(out, v.from))) sides.push({ from: v.from, picture: besideOf(out, v.from), ...(v.behind ? { behind: v.behind } : {}) });
  return { ok: true, picture: out, ...(seen.whole.from ? { from: seen.whole.from } : {}), ...(sides.length ? { sides } : {}), ...(near ? { near: besideOf(out, 'near'), near_of: seen.near.of.replace(/\.(\d+)$/, '-$1') } : {}), ...(spot ? { spot } : o.around ? { at_m: o.around.slice(0, 2) } : o.made ? { made: seen.count } : {}), size_m: seen.size, from_m: [seen.whole.metres, seen.near.metres], camera: { mode: o.around ? 'spot' : 'aimed', is: CAMERAS[o.around ? 'spot' : 'aimed'], ...whole.camera },
    ...(notes.length ? { note: notes.join('; ') } : {}), at: whole.at, browser: drawn.browser, ms: Date.now() - started };
}
