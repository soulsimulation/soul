// What a creator has just made, seen whole and near (soulsimulation/soulsimulation#11473): `god look` with no name. An agent that only
// reads an answer does not know what it built; one that looks can mend it. The page says how large each thing is as it is
// drawn, and the camera stands as far off as the whole takes; a second picture stands before one thing of it.
// Everything here runs on the page `./shoot.mjs` opened, and reads only what any visitor sees.

import { extname } from 'node:path';
import { lookFrom, picture, takeShot } from './shoot.mjs';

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
 * stands in or on it. `around` (`x, z, wide`, m) is a spot of the land, seen as wide as asked. Of four corners the one
 * with the least in between is taken, unless the side to stand on is given (`from`, degrees round from east to south). `{ waits }` while some of them are not
 * drawn or still coming to rest; `{ unseen }` those that have nothing drawn of their own; null: a page that cannot say.
 */
export function viewsOf([ids, wide = 16 / 9, around = null, from = null]) {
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
  const boxOf = (d) => {
    const box = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] };
    d.obj.updateWorldMatrix?.(true, true);
    // one of many drawn as one: its shape is the pool's, its place its own
    const parts = d.inst ? layer.instancer?.pools?.get?.(d.inst)?.parts : null;
    if (parts) for (const p of parts) grow(box, p.geometry, p.local, d.obj.matrixWorld);
    else d.obj.traverse((o) => { if (o.isMesh && o.name !== 'asset frame hook') grow(box, o.geometry, o.matrixWorld); });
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
  if (around) { const [x, z, w] = around, y = layer.groundAt?.(x, z) ?? 0, r = w / 2; things.push({ id: `${x},${z}`, lo: [x - r, y - 0.5, z - r], hi: [x + r, y + Math.min(4, r), z + r] }); }
  if (!things.length && !unseen.length) return { waits, unseen };
  // what nothing is drawn for on its own (a hill, a pond, an area) is seen by where it is, from 24 m
  const boxes = things.length ? things : unseen.map((id) => { const p = at(id); return { id, lo: [p[0] - 9, p[1] - 1, p[2] - 9], hi: [p[0] + 9, p[1] + 3, p[2] + 9] }; });
  const lo = [0, 1, 2].map((i) => Math.min(...boxes.map((b) => b.lo[i]))), hi = [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b.hi[i])));
  const half = ((c.fov ?? 45) * Math.PI) / 360, others = [];
  for (const [key, d] of built) if (!mine.has(key) && d.world !== false && d.obj?.matrixWorld) { const r = d.inst ? layer.instancer?.radius?.(d.inst) ?? 1 : 2, m = d.obj.matrixWorld.elements; others.push([m[12], m[13], m[14], Math.min(r, 8), d]); }
  const stand = (lo, hi, least) => {
    const mid = lo.map((v, i) => (v + hi[i]) / 2), size = lo.map((v, i) => hi[i] - v), flat = Math.hypot(size[0], size[2]), up = size[1] > flat ? 0.22 : flat > size[1] * 6 ? 0.62 : 0.42;
    let best = null;
    for (const turn of from === null ? [45, 135, 225, 315] : [from]) {
      const a = (turn * Math.PI) / 180, dir = [Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up)], right = [-Math.sin(a), 0, Math.cos(a)];
      const top = [-Math.cos(a) * Math.sin(up), Math.cos(up), -Math.sin(a) * Math.sin(up)], dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
      // so far that every corner of the box is in the picture, with a tenth to spare
      let far = least;
      for (let k = 0; k < 8; k++) { const p = [k & 1 ? size[0] / 2 : -size[0] / 2, k & 2 ? size[1] / 2 : -size[1] / 2, k & 4 ? size[2] / 2 : -size[2] / 2]; far = Math.max(far, dot(p, dir) + 1.12 * Math.max(Math.abs(dot(p, top)) / Math.tan(half), Math.abs(dot(p, right)) / (Math.tan(half) * wide))); }
      const eye = mid.map((v, k) => v + dir[k] * far);
      // what stands between: how much of it lies on the way to the middle, not behind
      let hidden = 0;
      for (const [x, y, z, r] of others) { const t = dot([x - mid[0], y + r / 2 - mid[1], z - mid[2]], dir); if (t < Math.max(size[0], size[2]) / 2 || t > far + r) continue; const off = Math.hypot(x - mid[0] - dir[0] * t, y + r / 2 - mid[1] - dir[1] * t, z - mid[2] - dir[2] * t); if (off < r + 0.3) hidden += r; }
      if (!best || hidden < best.hidden - 0.01) best = { hidden, eye, target: mid, far };
    }
    return { eye: best.eye, target: best.target, metres: Math.round(best.far * 10) / 10, ...(best.hidden ? { behind: true } : {}) };
  };
  const whole = stand(lo, hi, 3);
  // near: the one with the most to see, by its size, that is not nearly all of it; one alone is seen from half as far
  const bulk = (b) => Math.hypot(...b.lo.map((v, i) => b.hi[i] - v)), one = [...boxes].sort((a, b) => bulk(b) - bulk(a)).find((b) => boxes.length === 1 || bulk(b) < 0.6 * Math.hypot(...lo.map((v, i) => hi[i] - v))) ?? boxes[0];
  let near = stand(one.lo, one.hi, 1.6);
  if (boxes.length === 1) { const to = [near.target[0], one.lo[1] + (one.hi[1] - one.lo[1]) * 0.6, near.target[2]]; near = { ...near, target: to, eye: near.eye.map((v, i) => to[i] + (v - near.target[i]) * 0.55), metres: Math.round(near.metres * 5.5) / 10 }; }
  return { waits, unseen, count: boxes.length, size: lo.map((v, i) => Math.round((hi[i] - v) * 10) / 10), whole, near: { of: one.id, ...near } };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** A few frames for the camera's move to draw, and no longer. */
const frames = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 120)))));
/** `x.jpg` and `x-near.jpg`. */
export const nearOf = (out) => `${out.slice(0, -extname(out).length)}-near${extname(out)}`;

/**
 * The two pictures: all of `o.made.rows` (what the last edit left), or of the thing called `o.name`, whole in `out` and
 * near beside it. First the page is waited for until it holds the edit, and then until what is to be seen is drawn and
 * has come to rest. What did not come in time is said in `note`, never left for the agent to find out. A Soul, a large
 * place and a page that cannot say where its things are go by `takeShot`.
 */
export async function takeMade(o, { page, drawn, out, started = Date.now() }) {
  if (!drawn.capture) return takeShot({ ...o, name: o.name ?? o.made?.rows.find((r) => !r.gone)?.id ?? '' }, { page, drawn, out, started });
  const rows = o.made?.rows ?? [], around = o.around ?? o.made?.around ?? null, notes = [];
  let late = rows.length ? await page.evaluate(notYet, rows) : [];
  for (const end = Date.now() + COMES_MS; late.length && Date.now() < end; late = await page.evaluate(notYet, rows)) await wait(40);
  if (late.length) notes.push(`the page does not show all of the last edit yet (${late.length} of ${rows.length}): look again in a moment`);
  if (o.made && !o.made.sure) await wait(Math.max(0, o.made.at + SHOWS_MS - Date.now()));
  let ids = rows.filter((r) => !r.gone).map((r) => r.id), spot = null;
  if (!o.made && !o.around) {
    const aim = async () => (await page.evaluate((n) => globalThis.v2.capture.aim(n, false), o.name))?.spot;
    spot = await aim();
    if (AN_ID.test(o.name)) for (const end = Date.now() + COMES_MS; !spot && Date.now() < end; spot = await aim()) await wait(40);
    if (!spot || spot.role === 'soul') return takeShot(o, { page, drawn, out, started });
    ids = [spot.id];
  }
  if (!ids.length && !around) throw Object.assign(new Error('what was last made is gone again: name what to look at, or give x,z in metres'), { code: 'made.nothing' });
  const shape = [ids, o.size[0] / o.size[1], around, o.from ?? null];
  let seen = await page.evaluate(viewsOf, shape);
  for (const t0 = Date.now(); seen && (seen.waits.length ? Date.now() < t0 + DRAWN_MS : seen.unseen.length > 0 && Date.now() < t0 + BUILT_MS); seen = await page.evaluate(viewsOf, shape)) await wait(40);
  if (!seen?.whole || (spot?.role === 'place' && Math.max(...seen.size) > 80)) return takeShot({ ...o, name: spot?.id ?? ids[0] ?? '' }, { page, drawn, out, started });
  if (seen.waits.length) notes.push(`${seen.waits.length} of ${ids.length} not drawn yet: look again in a moment`);
  if (drawn.note) notes.push(drawn.note);
  if (drawn.noCard) notes.push('this computer has no graphics card: the page is drawn as on a phone, with simpler shadows');
  const shot = async (view, file) => {
    if (!await page.evaluate(lookFrom, [view.eye, view.target, []])) return false;
    await frames(page);
    // coming near, the page may fetch the fuller model of a thing
    for (const end = Date.now() + 2_500; Date.now() < end && (await page.evaluate(viewsOf, shape))?.waits.length;) await wait(40);
    return { at: await picture(page, file) };
  };
  const whole = await shot(seen.whole, out);
  if (!whole) return takeShot({ ...o, name: spot?.id ?? ids[0] ?? '' }, { page, drawn, out, started });
  const file = nearOf(out), near = await shot(seen.near, file);
  return { ok: true, picture: out, ...(near ? { near: file, near_of: seen.near.of.replace(/\.(\d+)$/, '-$1') } : {}), ...(spot ? { spot } : o.made ? { made: seen.count } : {}), size_m: seen.size, from_m: [seen.whole.metres, seen.near.metres],
    ...(notes.length ? { note: notes.join('; ') } : {}), at: whole.at, browser: drawn.browser, ms: Date.now() - started };
}
