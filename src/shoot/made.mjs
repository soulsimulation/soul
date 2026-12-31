// What a creator has just made, seen whole and near (soulsimulation/soulsimulation#11473): `god look` with no name. An agent that only
// reads an answer does not know what it built; one that looks can mend it. The page says how large each thing is as it is
// drawn, and the camera stands as far off as the whole takes; a second picture stands before one thing of it.
// Everything here runs on the page `./shoot.mjs` opened, and reads only what any visitor sees.

import { extname } from 'node:path';
import { cleanName, nameSaid } from '../soul/clean.mjs';
import { lookInside } from './inside.mjs';
import { CAMERAS, lookFrom, picture, settle, takeShot } from './shoot.mjs';

const fail = (code, detail, more = {}) => Object.assign(new Error(detail), { code, ...more });

/** How long the page is given to hold the creator's last edit, and to draw what is to be seen, ms. */
export const COMES_MS = 6_000, DRAWN_MS = 8_000;
/** An edit the page does not show by what stands where (a colour, words, weather) is on a visitor's page within this, ms. */
export const SHOWS_MS = 1_600;
/** A thing the page holds is built a moment later; one still with nothing drawn after this has nothing to draw (an area), ms. */
export const BUILT_MS = 1_500;
/** What a look says of a picture drawn without a graphics card. */
const NO_CARD = 'this computer has no graphics card: the page is drawn as on a phone, with simpler shadows, and small, so that it comes sooner';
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
 * is given (`from`, degrees round from east to south). `person` (`{ at: [x, z] | null }`): instead of those the view of somebody who
 * stands there, or where nobody says a few metres off (`person` below). `{ waits }` while some of them are not drawn or still coming to rest; `{ unseen }` those that have nothing drawn of their own; null: a page that cannot say.
 */
export function viewsOf([ids, wide = 16 / 9, around = null, from = null, anyway = true, last = [], person = null]) {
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
    // many of one shape in one mesh (an orchard's trees): its own place is the land's middle, and each has a place in it
    const M = c.matrixWorld?.constructor, many = d.inst || !M ? [] : (() => { const out = []; d.obj.traverse((o) => { if (o.isInstancedMesh && o.count > 0) out.push(o); }); return out; })();
    for (const o of many) { const m = new M(); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); grow(box, o.geometry, m, o.matrixWorld); } }
    for (const [geometry, ...ms] of shapesOf(d)) if (!many.some((o) => o.geometry === geometry)) grow(box, geometry, ...ms);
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
      // the page's own marks: `fills` until a model has landed; with a lighter version for far away, `lodAsset` once one of the two stands there
      const kids = d.obj.children ?? [], marks = d.obj.userData ?? {}, two = kids.some((o) => /^lod[01]$/.test(o.name)) || (make?.lod1 && kids.some((o) => o.name === 'asset frame hook'));
      if (d.obj.visible !== false && (marks.fills || (make?.kind === 'mesh' && two && !marks.lodAsset))) late = true; // (what the page hides, in a shut cupboard, it asks for no model of)
      if (make?.kind === 'mesh' && ![make.asset, make.lod1].some((f) => f && (stages[f] ?? 'done') === 'done')) late = true;
      const b = boxOf(d); if (!b) continue;
      box = box ? { lo: b.lo.map((v, i) => Math.min(v, box.lo[i])), hi: b.hi.map((v, i) => Math.max(v, box.hi[i])) } : b;
    }
    if (late) waits.push(id);
    if (box) things.push({ id, ...box }); else if (!late) unseen.push(id);
  }
  const within = ([x, z], ring) => { let yes = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, az] = ring[i], [bx, bz] = ring[j]; if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) yes = !yes; } return yes; };
  const laid = (n, m, x, z) => { const [a, , b, , , , , , d, , e, , px, , pz] = m; return [px + (a * x + d * z) / 1000, pz + (b * x + e * z) / 1000]; };
  // what is laid over the land (a pond, a path) has its own place at the land's middle: it is where its outline or its line lies
  const at = (id) => {
    const n = world.nodes.get(keyed(id)), m = world.frame(keyed(id)).elements, ring = (n?.outline?.length > 2 ? n.outline : n?.line?.length ? n.line : []).map(([x, z]) => laid(n, m, x, z));
    if (!ring.length) return [m[12], m[13], m[14]];
    const mid = [0, 1].map((i) => (Math.min(...ring.map((p) => p[i])) + Math.max(...ring.map((p) => p[i]))) / 2), [x, z] = !(n.outline?.length > 2) ? ring[ring.length >> 1] : within(mid, ring) ? mid : ring[0];
    return [x, /:ground(@|$)/.test(world.nodes.get(n.parent)?.kind ?? '') ? layer.groundAt?.(x, z) ?? m[13] : m[13], z];
  };
  // what stands on that land and is higher than half its width (a tower, a mast) is seen up to its top
  const topIn = (x, z, r, y) => { let top = 0, looked = 0; for (const d of built.values()) { const m = d.world ? null : d.obj?.matrixWorld?.elements; if (!m || Math.max(Math.abs(m[12] - x), Math.abs(m[14] - z)) > r * 0.8 || ++looked > 400) continue; const b = boxOf(d); if (b && b.hi[1] - y > r) top = Math.max(top, b.hi[1] - y); } return Math.min(top, 6 * r); };
  if (around) { const [x, z, w] = around, y = layer.groundAt?.(x, z) ?? 0, r = w / 2; things.push({ id: `${x},${z}`, lo: [x - r, y - 0.5, z - r], hi: [x + r, y + Math.max(Math.min(4, r), topIn(x, z, r, y)), z + r],
    // land is seen where its ground is: in the middle, and half way to each side
    of: [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([i, k]) => { const p = [x + (i * r) / 2, 0, z + (k * r) / 2]; p[1] = (layer.groundAt?.(p[0], p[2]) ?? y) + 0.3; return { lo: p, hi: p }; }) }); }
  if ((waits.length && !anyway) || (!things.length && !unseen.length)) return { waits, unseen };
  // what nothing is drawn for on its own (a hill, a pond, an area) is seen by where it is, from 24 m: a box round its spot, no size of its own (`bare`)
  const boxes = things.length ? things : unseen.map((id) => { const p = at(id); return { id, lo: [p[0] - 9, p[1] - 1, p[2] - 9], hi: [p[0] + 9, p[1] + 3, p[2] + 9] }; });
  const bare = things.length ? {} : { bare: true };
  // a room is not drawn itself, only what stands in it: how large it is says its floor's outline, in its own frame, so turned or not
  const asked = ids.length === 1 ? world.nodes.get(keyed(ids[0])) : null, floor = /:room(@|$)/.test(asked?.kind ?? '') && asked.outline?.length > 2 ? asked.outline : null;
  const area = floor ? { area: [0, 1].map((i) => Math.round((Math.max(...floor.map((p) => p[i])) - Math.min(...floor.map((p) => p[i]))) / 100) / 10) } : {};
  const lo = [0, 1, 2].map((i) => Math.min(...boxes.map((b) => b.lo[i]))), hi = [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b.hi[i])));
  const half = ((c.fov ?? 45) * Math.PI) / 360, others = [];
  const crosses = (b, p, q) => { let t0 = 0, t1 = 1; for (let i = 0; i < 3; i++) { const d = q[i] - p[i]; if (Math.abs(d) < 1e-9) { if (p[i] < b.lo[i] || p[i] > b.hi[i]) return false; continue; } const u = (b.lo[i] - p[i]) / d, w = (b.hi[i] - p[i]) / d; t0 = Math.max(t0, Math.min(u, w)); t1 = Math.min(t1, Math.max(u, w)); if (t0 > t1) return false; } return true; };
  if (person) return { waits, unseen, ...bare, ...area, count: boxes.length, size: lo.map((v, i) => Math.round((hi[i] - v) * 10) / 10), ...standing() };
  // what else stands round here (`world`: the ground, and what is laid along or over it, a wall by its line, a hedge, scattered plants: not counted), by the box it is drawn in: a roof hides what stands behind it, a bench does not
  const reach = 2.5 * Math.hypot(...lo.map((v, i) => hi[i] - v)) + 30, center = lo.map((v, i) => (v + hi[i]) / 2);
  for (const [key, d] of built) if (!mine.has(key) && !d.world && d.obj?.matrixWorld && others.length < 1_500) {
    const m = d.obj.matrixWorld.elements; if (Math.hypot(m[12] - center[0], m[14] - center[2]) > reach) continue;
    const b = boxOf(d); if (b) others.push({ ...b, d });
  }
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
  /**
   * Where a person stands to see it, and what they see: `{ eye, target, stands, metres, seen (0 to 1), behind }`, or `{ blocked }`.
   * They stand on the open ground or on a floor the world has people walk on, never on what is only drawn (a table, a roof), where a
   * body fits: nothing drawn and no wall of the world's own reaches into it. `person.at`: there, on the floor nearest the thing's own.
   * Without: as far off as shows all of it, at most 12 m from its edge, on the side with the least in between (`from`: on that one).
   * In a room to be seen they stand where most of it is in the picture.
   */
  function standing() {
    const EYE = 1.6, HIGH = 1.8, KNEE = 0.25, WIDE = 0.25, FEW = 12, mid = lo.map((v, i) => (v + hi[i]) / 2), M = c.matrixWorld?.constructor;
    const nameOf = (n) => [n?.placeName, n?.name].find((w) => w && !/^n:[0-9a-f]+$/.test(w)) ?? String(n?.kind ?? 'thing').replace(/@.*$/, '').replace(/^.*:/, '').replace(/_/g, ' ');
    // the world's walked floors, its rooms, and its walls and posts, as it has them
    const floors = [], rooms = [], walls = [], ground = [...world.nodes.values()].find((n) => /:ground(@|$)/.test(n.kind))?.id;
    const near = (x, z, far) => Math.hypot(x - mid[0], z - mid[2]) < far, span = Math.max(hi[0] - lo[0], hi[2] - lo[2]) + 40, at = person.at ? Math.hypot(person.at[0] - mid[0], person.at[1] - mid[2]) : 0;
    for (const n of world.nodes.values()) {
      const surfaces = n.surfaces?.length ? n.surfaces : null, room = /:room(@|$)/.test(n.kind) && n.outline?.length > 2, solids = n.solids?.length ? n.solids : null;
      if (!surfaces && !room && !solids) continue;
      const m = world.frame(n.id).elements, up = world.nodes.get(n.parent), k = Number(n.scale ?? 1e6) / 1e6;
      if (surfaces) for (const [y, ring] of surfaces) floors.push({ id: n.id, of: n.parent && n.parent !== ground ? n.parent : n.id, y: m[13] + y / 1000, ring: ring.map(([x, z]) => laid(n, m, x, z)), land: up?.parent === ground && !!up?.outline });
      if (room) rooms.push({ id: n.id, y: m[13], ring: n.outline.map(([x, z]) => laid(n, m, x, z)) });
      // what is laid along or over the land has its walls written in the land's own frame, at their true height
      if (solids) for (const [x, z, w, d, turn, y0, y1] of solids) {
        const open = up?.id === ground && !!(n.outline || n.line), [px, pz] = open ? [(x * k) / 1000, (z * k) / 1000] : laid(n, m, x * k, z * k); if (!near(px, pz, span + at)) continue;
        const own = (open ? 0 : Math.atan2(-m[2], m[0])) + (turn * Math.PI) / 180_000, foot = open ? 0 : m[13];
        walls.push({ id: n.id, x: px, z: pz, w: (w * k) / 1000, d: (d * k) / 1000, c: Math.cos(own), s: Math.sin(own), y0: foot + (y0 * k) / 1000, y1: foot + (y1 * k) / 1000 });
      }
    }
    /** The heights somebody can stand at over `x, z`, each with what they stand on. What is laid along the land is as high as the land. */
    const floorsAt = (x, z) => {
      const g = layer.groundAt?.(x, z) ?? null, bed = model?.terrain?.sample?.(x, z), out = floors.filter((f) => within([x, z], f.ring) && !(f.land && g !== null && f.y < g - 0.05)).map((f) => ({ y: f.y, of: f.of, id: f.id, ring: f.ring }));
      // nobody stands under a floor laid close over the land
      if (g !== null && !(Number.isFinite(bed) && g - bed > 0.4) && !out.some((f) => f.y >= g - 0.05 && f.y <= g + 0.5)) out.push({ y: g });
      return out;
    };
    // everything drawn that can stand in the way, its triangles in the world, read once and only where asked about; of what is laid along the land only what stands up
    const drawn = new Map([...world.nodes.values()].map((n) => [drawnAs(n.id), n.id])), solid = [], reach = span + at;
    for (const [key, d] of built) {
      const n = world.nodes.get(drawn.get(key)), m = d.obj?.matrixWorld?.elements; if (!m || (d.world ? !/(^|[:_])(wall|fence|hedge)([_@]|$)/.test(n?.kind ?? '') : !mine.has(key) && !near(m[12], m[14], reach))) continue;
      const b = boxOf(d); if (b) solid.push({ ...b, d, id: drawn.get(key) ?? key, mine: mine.has(key) });
    }
    const facesOf = (o) => o.faces ??= (() => {
      // a form drawn for its shadow alone is nothing to meet; through glass one sees
      const kinds = (x) => [x].flat().filter(Boolean), shade = (x) => x.userData?.shadowProxy || kinds(x.material).some((q) => q.name === 'shadow-proxy');
      const out = [], put = ({ geometry, material }, ms) => {
        const glass = kinds(material).length > 0 && kinds(material).every((q) => q.transparent);
        const pos = geometry?.attributes?.position, ix = geometry?.index; if (!pos?.getX) return;
        const p = Array.from({ length: pos.count }, (_, i) => { const v = new V(pos.getX(i), pos.getY(i), pos.getZ(i)); for (const m of ms) v.applyMatrix4(m); return [v.x, v.y, v.z]; }), n = ix ? ix.count : pos.count;
        for (let i = 0; i + 2 < n; i += 3) { const t = [0, 1, 2].map((j) => p[ix ? ix.getX(i + j) : i + j]); out.push({ t, glass, lo: [0, 1, 2].map((j) => Math.min(t[0][j], t[1][j], t[2][j])), hi: [0, 1, 2].map((j) => Math.max(t[0][j], t[1][j], t[2][j])) }); }
      };
      const parts = o.d.inst ? layer.instancer?.pools?.get?.(o.d.inst)?.parts : null;
      if (parts) { for (const p of parts) if (!shade(p)) put(p, [p.local, o.d.obj.matrixWorld]); }
      else o.d.obj.traverse((x) => { if (!x.isMesh || x.name === 'asset frame hook' || shade(x)) return; if (x.isInstancedMesh && M) for (let i = 0; i < Math.min(x.count, 400); i++) { const m = new M(); x.getMatrixAt(i, m); put(x, [m, x.matrixWorld]); } else put(x, [x.matrixWorld]); });
      return out;
    })();
    const meets = (a, b) => [0, 1, 2].every((i) => a.lo[i] < b.hi[i] && a.hi[i] > b.lo[i]);
    /** Whether a triangle reaches into a box: what is left of it when the box's six sides have cut it. */
    const cuts = (t, box) => { let p = t; for (let i = 0; i < 3 && p.length; i++) for (const [edge, sign] of [[box.lo[i], 1], [box.hi[i], -1]]) { const out = []; for (let j = 0; j < p.length; j++) { const a = p[j], b = p[(j + 1) % p.length], da = (a[i] - edge) * sign, db = (b[i] - edge) * sign; if (da > 0) out.push(a); if (da > 0 !== db > 0) out.push(a.map((v, k) => v + ((b[k] - v) * da) / (da - db))); } p = out; } return p.length > 2; };
    /** What is in the way of a body on the floor `y` at `x, z`: a thing's id, or null. */
    const inWay = (x, y, z) => {
      const box = { lo: [x - WIDE, y + KNEE, z - WIDE], hi: [x + WIDE, y + HIGH, z + WIDE] };
      const wall = walls.find((w) => { if (w.y1 <= box.lo[1] || w.y0 >= box.hi[1]) return false; const dx = x - w.x, dz = z - w.z, a = Math.abs(dx * w.c - dz * w.s) - w.w, b = Math.abs(dx * w.s + dz * w.c) - w.d; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) < WIDE; });
      return wall?.id ?? solid.find((o) => meets(o, box) && facesOf(o).some((f) => meets(f, box) && cuts(f.t, box)))?.id ?? null;
    };
    /** The first thing between `p` and `q`, both a little short of it, or null. */
    const between = (p, q) => {
      let first = null, t1 = 0.995; const d = q.map((v, i) => v - p[i]);
      for (const o of solid) if (!o.mine && crosses(o, p, q)) for (const { t: [a, b, e], glass } of facesOf(o)) {
        if (glass) continue;
        const u = b.map((v, i) => v - a[i]), w = e.map((v, i) => v - a[i]), h = [d[1] * w[2] - d[2] * w[1], d[2] * w[0] - d[0] * w[2], d[0] * w[1] - d[1] * w[0]], det = u[0] * h[0] + u[1] * h[1] + u[2] * h[2]; if (Math.abs(det) < 1e-12) continue;
        const s = p.map((v, i) => v - a[i]), f = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det; if (f < 0 || f > 1) continue;
        const r = [s[1] * u[2] - s[2] * u[1], s[2] * u[0] - s[0] * u[2], s[0] * u[1] - s[1] * u[0]], g = (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / det; if (g < 0 || f + g > 1) continue;
        const t = (w[0] * r[0] + w[1] * r[1] + w[2] * r[2]) / det; if (t > 0.005 && t < t1) { t1 = t; first = o.id; }
      }
      // a rise of the land: it hides what lies behind it
      for (let i = 1, n = Math.min(60, Math.ceil(Math.hypot(...d))); i < n; i++) { const t = i / n; if (t < t1 && (layer.groundAt?.(p[0] + d[0] * t, p[2] + d[2] * t) ?? -Infinity) > p[1] + d[1] * t + 0.05 && p[1] > (layer.groundAt?.(p[0], p[2]) ?? -Infinity) && q[1] > (layer.groundAt?.(q[0], q[2]) ?? -Infinity)) { t1 = t; first = 'the land'; } }
      return first;
    };
    // the floor it stands on itself: the highest that is not over its foot
    const room = asked && rooms.find((r) => r.id === asked.id), low = room ? room.y : lo[1] + (around ? 0.5 : 0), [cx, cz] = around ?? [mid[0], mid[2]], under = floorsAt(cx, cz), land = layer.groundAt?.(cx, cz) ?? null;
    // of a spot: the floor over the ground there (a house's, a deck's), not that of an upper storey
    const base = around ? under.filter((f) => f.of && (land === null || (f.y > land - 0.1 && f.y < land + 1.5))).sort((a, b) => a.y - b.y)[0] ?? under.find((f) => !f.of) : under.filter((f) => f.y <= low + 0.35).sort((a, b) => b.y - a.y)[0], foot = base?.y ?? low;
    // the room it is in, or else that floor's edge: from in there it is seen where walls stand round it
    const inner = room?.ring ?? rooms.find((r) => Math.abs(r.y - foot) < 0.6 && within([cx, cz], r.ring))?.ring ?? base?.ring;
    // what stands right on a spot is what one came to see there, and hides nothing; what the spot is in, a house, hides it as ever
    if (around) {
      const holds = new Set(), box = { lo: [cx - WIDE, foot + KNEE, cz - WIDE], hi: [cx + WIDE, foot + HIGH, cz + WIDE] };
      for (const id of [...under.map((f) => f.of), ...rooms.filter((r) => within([cx, cz], r.ring)).map((r) => r.id)]) for (let n = world.nodes.get(id), k = 0; n && k < 12; n = world.nodes.get(n.parent), k++) holds.add(n.id);
      for (const o of solid) if (!holds.has(o.id) && meets(o, box) && facesOf(o).some((f) => meets(f, box) && cuts(f.t, box))) o.mine = true;
    }
    let points, target;
    const flat = Math.hypot(hi[0] - lo[0], hi[2] - lo[2]) / 2;
    const xs = inner?.map((p) => p[0]) ?? [0], zs = inner?.map((p) => p[1]) ?? [0], away = room ? Infinity : 1.5 * (around ? Math.max(2, 0.7 * around[2]) : flat + 2), [x0, x1, z0, z1] = [Math.max(cx - away, Math.min(...xs)), Math.min(cx + away, Math.max(...xs)), Math.max(cz - away, Math.min(...zs)), Math.min(cz + away, Math.max(...zs))]; // of a wide floor, a square, only what lies near
    const spots = (n) => (inner ? Array.from({ length: n * n }, (_, i) => [x0 + ((x1 - x0) * ((i % n) + 0.5)) / n, z0 + ((z1 - z0) * (Math.floor(i / n) + 0.5)) / n]).filter((p) => within(p, inner)) : []);
    if (room) { points = spots(4).map(([x, z]) => [x, foot + 0.9, z]); target = [(x0 + x1) / 2, foot + 1.1, (z0 + z1) / 2]; } else {
      const inset = (k, i) => mid[i] + k * 0.35 * (hi[i] - lo[i]);
      points = around ? boxes.flatMap((b) => b.of ?? []).map(({ lo: [x, y, z] }) => [x, inner ? foot + 0.3 : y, z]).filter(([x, , z]) => !inner || within([x, z], inner)) : boxes.length > 1 ? boxes.slice(0, 27).map((b) => b.lo.map((v, i) => (v + b.hi[i]) / 2)) : [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => (i && j ? [-1, 1] : [0]).map((k) => [inset(i, 0), inset(j, 1), inset(k, 2)])));
      target = around ? [around[0], foot + 0.6, around[1]] : mid;
    }
    const fit = flat + 1.15 * Math.max((hi[1] - lo[1]) / 2 / Math.tan(half), flat / (Math.tan(half) * wide)), want = around ? Math.max(2, 0.7 * around[2]) : Math.max(2, flat + 0.8, Math.min(fit, flat + FEW));
    /** What somebody at `x, z` on the floor `f` sees. */
    const seenFrom = (x, z, f) => {
      const eye = [x, f.y + EYE, z], far = Math.hypot(target[0] - x, target[2] - z), up = Math.max(-1, Math.min(0.5, Math.atan2(target[1] - eye[1], Math.max(0.3, far)))), to = [target[0], eye[1] + Math.tan(up) * Math.max(0.3, far), target[2]];
      const look = to.map((v, i) => v - eye[i]), k = Math.hypot(...look), ahead = look.map((v) => v / k), r = Math.hypot(ahead[0], ahead[2]) || 1, right = [-ahead[2] / r, 0, ahead[0] / r], top = [-ahead[1] * right[2], right[2] * ahead[0] - right[0] * ahead[2], ahead[1] * right[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const hides = new Map(); let seen = 0, framed = 0;
      for (const p of points) { const v = p.map((q, i) => q - eye[i]), deep = dot(v, ahead); if (deep <= 0.1 || Math.abs(dot(v, right)) > deep * Math.tan(half) * wide || Math.abs(dot(v, top)) > deep * Math.tan(half)) continue; framed++; const b = between(eye, p); if (b) hides.set(b, (hides.get(b) ?? 0) + 1); else seen++; }
      return { eye, target: to, metres: far, x, z, y: f.y, of: f.of, floor: f.id, seen: seen / points.length, framed: framed / points.length, hides };
    };
    /** The floors at `x, z` a body fits on, the nearest to the thing's own first; a floor a storey away is another place. */
    const fits = (x, z) => floorsAt(x, z).sort((a, b) => Math.abs(a.y - foot) - Math.abs(b.y - foot)).filter((f, i, all) => all.findIndex((g) => Math.abs(g.y - f.y) < 0.05) === i && !inWay(x, f.y, z));
    const word = (id) => (id === 'the land' ? { name: id } : { id: String(id).replace(/\.(\d+)$/, '-$1'), name: nameOf(world.nodes.get(id)) });
    let best = null; const score = (v) => 10 * v.seen + v.framed - 0.4 * Math.abs(v.metres - want) - 0.5 * Math.abs(v.y - foot);
    const better = (v) => { if (!best || score(v) > score(best) + 1e-6) best = v; };
    if (person.at) {
      const [x, z] = person.at, f = fits(x, z)[0];
      if (!f) {
        const all = floorsAt(x, z).sort((a, b) => Math.abs(a.y - foot) - Math.abs(b.y - foot)), on = all[0], free = [];
        for (let r = 0.5; r <= 6 && !free.length; r += 0.5) for (let k = 0; k < 16; k++) { const a = (k * Math.PI) / 8, p = [x + r * Math.cos(a), z + r * Math.sin(a)].map((v) => Math.round(v * 10) / 10); if (fits(...p).length) free.push(p); }
        return { blocked: on ? word(inWay(x, on.y, z)) : { none: (layer.groundAt?.(x, z) ?? null) === null ? 'land' : 'water' }, ...(free.length ? { nearest: free.sort((p, q) => Math.hypot(p[0] - mid[0], p[1] - mid[2]) - Math.hypot(q[0] - mid[0], q[1] - mid[2]))[0] } : {}) };
      }
      best = seenFrom(x, z, f);
    } else {
      const side = (x, z) => { if (from === null) return true; const a = Math.atan2(z - target[2], x - target[0]) - (from * Math.PI) / 180; return Math.cos(a) > 0.7; };
      const fromIn = () => { for (const [x, z] of spots(8)) { if (!side(x, z)) continue; const f = fits(x, z).find((g) => Math.abs(g.y - foot) < 0.5); if (f && Math.hypot(x - target[0], z - target[2]) > (room ? 0.3 : 1)) better(seenFrom(x, z, f)); } };
      if (room || around) fromIn();
      if (!room && !(around && best?.seen > 0.5)) for (const k of [1, 0.75, 1.35, 1.8]) {
        const r = Math.max(k * want, around ? 1 : flat * 0.7 + 0.4);
        for (const turn of from === null ? Array.from({ length: 16 }, (_, i) => 45 + i * 22.5) : [0, 12, -12, 24, -24].map((d) => from + d)) {
          const a = (turn * Math.PI) / 180, x = target[0] + r * Math.cos(a), z = target[2] + r * Math.sin(a), f = fits(x, z)[0];
          if (f && Math.abs(f.y - foot) <= Math.max(1.5, 0.6 * r)) better(seenFrom(x, z, f));
          if (best?.seen === 1) break;
        }
        if (best?.seen === 1) break;
      }
      if (!room && !around && !(best?.seen > 0.5)) fromIn(); // a small room, all of whose floor is nearer than one would stand outdoors
      if (!best) return { blocked: null };
    }
    const inRoom = rooms.find((r) => Math.abs(r.y - best.y) < 0.6 && within([best.x, best.z], r.ring)), turned = ((Math.atan2(best.z - target[2], best.x - target[0]) * 180) / Math.PI + 360) % 360;
    return { eye: best.eye, target: best.target, metres: Math.round(best.metres * 10) / 10, seen: best.seen, framed: best.framed, ...(room ? { room: true } : {}), stands: { at: [best.x, best.z].map((v) => Math.round(v * 100) / 100), y: Math.round(best.y * 100) / 100, over: Math.round((best.y - (layer.groundAt?.(best.x, best.z) ?? best.y)) * 100) / 100, ...(inRoom ? { room: word(inRoom.id) } : {}), ...(best.of ? { of: word(best.of) } : {}) },
      ...(best.metres > 0.5 ? { from: ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast'][Math.round(turned / 45) % 8] } : {}), behind: [...best.hides].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id]) => word(id)) };
  }
  const { others: sides, ...whole } = stand(lo, hi, 3, boxes);
  // near: of the last edit's things the one with the most to see, by its size, that is not nearly all of it; one alone is seen from half as far
  const lately = new Set(last.map(keyed)), of = boxes.some((b) => lately.has(b.id)) ? boxes.filter((b) => lately.has(b.id)) : boxes;
  const bulk = (b) => Math.hypot(...b.lo.map((v, i) => b.hi[i] - v)), one = [...of].sort((a, b) => bulk(b) - bulk(a)).find((b) => boxes.length === 1 || bulk(b) < 0.6 * Math.hypot(...lo.map((v, i) => hi[i] - v))) ?? of[0];
  let { others: _none, ...near } = stand(one.lo, one.hi, 1.6, [one]);
  if (boxes.length === 1) { const to = [near.target[0], one.lo[1] + (one.hi[1] - one.lo[1]) * 0.6, near.target[2]]; near = { ...near, target: to, eye: near.eye.map((v, i) => to[i] + (v - near.target[i]) * 0.55), metres: Math.round(near.metres * 5.5) / 10 }; }
  return { waits, unseen, ...bare, ...area, count: boxes.length, size: lo.map((v, i) => Math.round((hi[i] - v) * 10) / 10), whole, sides, near: { of: one.id, ...near } };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** A few frames for the camera's move to draw, and no longer. */
const frames = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 120)))));
/** One frame drawn from what the page holds now: until then a new thing stands where the last frame had it, in the air perhaps. */
const drawnOnce = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
/** Beside `x.jpg` the other pictures of one look: `x-near.jpg`, `x-north.jpg`. */
export const besideOf = (out, word) => `${out.slice(0, -extname(out).length)}-${word}${extname(out)}`;

/** Why `--from` does not go with a Soul's own eyes. */
export const EYES_OWN = (name) => `${name} is a Soul, and --eyes shows what it sees from where it is: leave --from out, or \`god look <x,z> --from <x,z>\` for a person's view of that spot`;

/** Of a thing the page gives no drawn shape of its own for: a pond, a hill, an area, a boat that moves by itself. */
const noShape = (what) => `the page does not tell the shape of ${what}: the picture shows the spot where it is, and may not show it`;

/** One thing of the page's own words for the answer: its id and its name, cleaned. */
const called = ({ id, name }) => ({ ...(id ? { id } : {}), name: cleanName(name, 64) });

/**
 * The picture a person standing there would have (`seen`: what `viewsOf` found with `person`), with where they stand, how far the
 * thing is, and what is in between. Nobody can stand at the asked spot: refused, with the nearest where somebody can.
 */
async function byPerson(o, seen, { page, drawn, out, started, notes, spot, ids, shape }) {
  const what = spot ? nameSaid(spot.name) : o.around ? o.around.slice(0, 2).join(',') : 'what you made';
  if (!seen?.eye) {
    if (seen?.blocked === undefined) throw fail('page-not-drawing', 'this page cannot say where a person could stand; `god look` without --eyes shows it from outside');
    const { blocked, nearest } = seen, why = blocked?.none === 'land' ? 'there is no land there' : blocked?.none ? 'it is in the water' : blocked ? `${nameSaid(called(blocked).name)} is in the way` : 'there is no room for one';
    if (o.stand) throw fail('eyes-no-stand', `nobody can stand at ${o.stand.join(',')}: ${why}.${nearest ? ` The nearest spot where a person can: --from ${nearest.join(',')}` : ' Leave --from out, and a spot is found'}`, { ...(blocked?.name ? { in_the_way: called(blocked) } : {}), ...(nearest ? { nearest: nearest.join(',') } : {}) });
    throw fail('eyes-no-stand', `no spot was found near ${what}${o.from === undefined ? '' : ' on that side'} where a person can stand. ${o.from === undefined ? '`god look` without --eyes shows it from outside; --from x,z stands at a spot you know' : 'Without --from any side is taken'}`);
  }
  if (seen.waits.length) notes.push(`${seen.waits.length} of ${ids.length} not drawn yet: look again in a moment`);
  if (drawn.note) notes.push(drawn.note);
  const stood = await page.evaluate(lookFrom, [seen.eye, seen.target, []]);
  if (!stood) throw fail('page-not-drawing', 'this page has no camera that can be put where a person stands');
  await frames(page);
  for (const end = Date.now() + 2_500; Date.now() < end && (await page.evaluate(viewsOf, shape.with(6, null)))?.waits.length;) await wait(40);
  const at = await picture(page, out), r1 = (p) => p.map((n) => Math.round(n * 10) / 10), { at: spotAt, y, over, room, of } = seen.stands;
  const moved = Math.hypot(...stood.eye.map((v, i) => v - seen.eye[i]));
  if (moved > 0.3) notes.push(`the page moved the camera ${Math.round(moved * 10) / 10} m, to keep it over the ground: not quite what a person there sees`);
  const behind = seen.behind.map(called), names = behind.map((b) => nameSaid(b.name)).join(', '), sees = seen.seen >= 0.95 ? 'all' : seen.seen > 0 ? 'part' : 'nothing';
  const vague = seen.bare && !seen.room; // a room is seen by its floor, whatever is drawn in it
  if (vague && sees !== 'nothing') notes.push(noShape(what));
  if (sees === 'nothing') notes.push(behind.length ? `${what} is not in the picture: ${names} ${behind.length > 1 ? 'stand' : 'stands'} in between${o.stand ? '; without --from a spot with a clear view is looked for' : ''}` : `${what} is not in the picture from here`);
  else if (behind.length) notes.push(`part of ${o.around ? 'the ground there' : vague ? 'that spot' : 'it'} lies behind ${names}`);
  else if (sees === 'part' && !vague) notes.push(o.around ? 'not all of the ground there is in the picture' : 'it is too large to be in the picture whole from there');
  if (drawn.noCard) notes.push(NO_CARD);
  return { ok: true, picture: out, ...(spot ? { spot } : o.around ? { at_m: o.around.slice(0, 2) } : { made: seen.count }), stands: { at: spotAt.join(','), floor_m: y, on: of ? called(of) : 'the open ground', ...(room ? { room: called(room) } : {}), ...(over > 0.3 ? { over_ground_m: over } : {}) }, ...(seen.from ? { from: seen.from } : {}), far_m: seen.metres, ...(vague && sees !== 'nothing' ? {} : { sees }), ...(behind.length ? { in_between: behind } : {}), ...(seen.area ? { room_m: seen.area } : seen.bare ? {} : { size_m: seen.size }),
    camera: { mode: 'person', is: CAMERAS.person, eye: r1(stood.eye), target: r1(stood.target) }, ...(notes.length ? { note: notes.join('; ') } : {}), at, browser: drawn.browser, ms: Date.now() - started };
}

/**
 * The pictures of one look: all of `o.made.rows` (what the last edit left), or of the thing called `o.name`, whole in
 * `out`, and beside it one near and one from each other side. `o.fresh`: an edit of a moment ago, which a look at a
 * thing or a spot by its name waits for as well. First the page is waited for until it holds the edit, and then until
 * what is to be seen is drawn and has come to rest. What did not come in time is said in `note`, never left for the agent to find out. A Soul, a large
 * place and a page that cannot say where its things are go by `takeShot`.
 */
export async function takeMade(o, { page, drawn, out, started = Date.now(), kept = false }) {
  if (!drawn.capture && o.eyes) throw fail('eyes-need-capture', 'this page has no capture hook, so it cannot show what a Soul or a person there sees; `god look` without --eyes draws it with the page\'s own camera');
  if (!drawn.capture && o.inside) throw fail('look-inside.old-page', 'this page has no capture hook, so its camera cannot be put in a room');
  if (!drawn.capture) return takeShot({ ...o, name: o.name ?? o.made?.rows.find((r) => !r.gone)?.id ?? '' }, { page, drawn, out, started });
  const fresh = o.made ?? o.fresh, rows = fresh?.rows ?? [], around = o.around ?? o.made?.around ?? null, notes = [];
  let closed = null;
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
    if (spot?.role === 'soul' && o.eyes && (o.stand || (o.from ?? null) !== null)) throw fail('usage', EYES_OWN(nameSaid(spot.name)));
    if (!spot || spot.role === 'soul') return takeShot(o, { page, drawn, out, started });
    // a room or a house shows its inside too (soulsimulation/soulsimulation#11663)
    const inside = o.rooms ? await lookInside(page, o, { out, settle, noCard: drawn.noCard, outside: (p) => p.evaluate((n) => globalThis.v2.capture.aim(n), o.name) }) : null;
    if (inside?.shows) { // its size as every look says it, and for a house how its sides are seen, which this picture has one of
      const drawnAs = await page.evaluate(viewsOf, [[spot.id], o.size[0] / o.size[1], null, null, false, [], null]).catch(() => null);
      return { ok: true, picture: out, ...inside, ...(drawnAs?.area ? { room_m: drawnAs.area } : !drawnAs?.size || drawnAs.bare ? {} : { size_m: drawnAs.size }), ...(inside.storeys ? { then: `\`god look ${spot.id.replace(/\.(\d+)$/, '-$1')} --from <north|east|south|west>\` shows it from outside, from there` } : {}), ...(notes.length || drawn.note || inside.note ? { note: [...notes, drawn.note, inside.note].filter(Boolean).join('; ') } : {}), camera: { mode: 'inside', is: CAMERAS.inside }, browser: drawn.browser, ms: Date.now() - started };
    }
    closed = inside?.closed ?? null; ids = [spot.id];
  }
  if (!ids.length && !around) throw Object.assign(new Error('what was last made is gone again: name what to look at, or give x,z in metres'), { code: 'made.nothing' });
  const shape = [ids, o.size[0] / o.size[1], around, o.from ?? null, false, rows.filter((r) => r.last && !r.gone).map((r) => r.id), o.eyes ? { at: o.stand ?? null } : null];
  await drawnOnce(page);
  let seen = await page.evaluate(viewsOf, shape), waited = false;
  for (const t0 = Date.now(); seen && (seen.waits.length ? Date.now() < t0 + DRAWN_MS : seen.unseen.length > 0 && Date.now() < t0 + BUILT_MS); seen = await page.evaluate(viewsOf, shape)) { waited = true; await wait(40); }
  if (waited) { await drawnOnce(page); seen = await page.evaluate(viewsOf, shape); }
  if (seen?.waits.length) seen = await page.evaluate(viewsOf, shape.with(4, true));
  if (o.eyes) return byPerson(o, seen, { page, drawn, out, started, notes, spot, ids, shape });
  if (!seen?.whole || (spot?.role === 'place' && Math.max(...seen.size) > 80)) return takeShot({ ...o, name: spot?.id ?? ids[0] ?? '' }, { page, drawn, out, started });
  if (seen.waits.length) notes.push(`${seen.waits.length} of ${ids.length} not drawn yet: look again in a moment`);
  if (drawn.note) notes.push(drawn.note);
  if (seen.bare && !seen.area) notes.push(noShape(spot ? nameSaid(spot.name) : 'what you made'));
  if (seen.whole.behind) notes.push(around && !ids.length ? `${seen.whole.all ? 'all' : 'part'} of it lies behind something from the ${seen.whole.from}` : `${seen.whole.behind} of ${seen.count} stand behind something from the ${seen.whole.from}`);
  if (seen.whole.inside) notes.push('walls stand round it: seen from inside, so not all of it may be in the picture');
  if (drawn.noCard) notes.push(NO_CARD);
  const shot = async (view, file) => {
    const stood = await page.evaluate(lookFrom, [view.eye, view.target, []]);
    if (!stood) return false;
    await frames(page);
    // coming near, the page may fetch the fuller model of a thing; with nothing to wait for, those frames were the picture's own
    let came = false;
    for (const end = Date.now() + 2_500; Date.now() < end && (await page.evaluate(viewsOf, shape))?.waits.length;) { came = true; await wait(40); }
    const { at: _none, eye, target, ...moved } = stood, r1 = (p) => p.map((n) => Math.round(n * 10) / 10);
    return { at: await picture(page, file, null, !came), camera: { eye: r1(eye), target: r1(target), ...moved } };
  };
  const whole = await shot(seen.whole, out);
  if (!whole) return takeShot({ ...o, name: spot?.id ?? ids[0] ?? '' }, { page, drawn, out, started });
  // one browser opened for one look: what costs is the opening, so all sides are taken while it is open
  const near = await shot(seen.near, besideOf(out, 'near')), sides = [];
  for (const v of seen.sides) if (await shot(v, besideOf(out, v.from))) sides.push({ from: v.from, picture: besideOf(out, v.from), ...(v.behind ? { behind: v.behind } : {}) });
  return { ok: true, picture: out, ...(seen.whole.from ? { from: seen.whole.from } : {}), ...(sides.length ? { sides } : {}), ...(near ? { near: besideOf(out, 'near'), near_of: seen.near.of.replace(/\.(\d+)$/, '-$1') } : {}), ...(spot ? { spot } : o.around ? { at_m: o.around.slice(0, 2) } : o.made ? { made: seen.count } : {}), ...(seen.area ? { room_m: seen.area } : seen.bare ? {} : { size_m: seen.size }), from_m: [seen.whole.metres, seen.near.metres], camera: { mode: o.around ? 'spot' : 'aimed', is: CAMERAS[o.around ? 'spot' : 'aimed'], ...whole.camera },
    ...(closed ? { closed } : {}), ...(notes.length ? { note: notes.join('; ') } : {}), at: whole.at, browser: drawn.browser, ms: Date.now() - started };
}
