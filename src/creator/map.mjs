// R8d (0.133): the world at a glance, `souls-god map`, from the creator's copy (the daemon's `describe`, the root's
// `fields`) and the kinds' entries the home keeps: the extent of what stands on the ground, the buildings (a thing with
// rooms in it), the named things, the roads and paths, and the land-use zones, each with its centre and size in metres.
// Read only. A centre is its frames' spots added up, mm in each parent, so a thing inside a turned frame is approximate;
// a building or anything on the open ground is exact. At most `most` (MAP_MOST) of each, the rest counted; `map --full` gives them all. A thing's name is its
// own (describe's `name`: a title, a name given it), never the words its other fields hold (#5006 row 17); a building
// is the thing whose rooms stand in it, directly or on its floors. What is laid along a line or over an area stands at
// its parent's origin: its line or outline (the daemon's `space`) says where it is and how big.
export const MAP_MOST = 30;
const ROAD = /(^|[:_-])(road|footpath|path|street|lane|track|bridge)($|[_-])/;
const ROOM = /:room$/, FLOOR = /:floor$/;
const m = (mm) => Math.round(mm / 100) / 10; // metres, to 10 cm

/** What a node of `space` with a line (`width` wide) or an outline covers, mm in its own frame: `{ middle: [x, z], size: [w, d] m }`,
 *  a line's `along: { length, width }` m too; null for a thing that stands at a point. */
function laidOver(n) {
  const line = n.line?.length > 1 ? n.line : null, ring = n.outline?.length > 2 ? n.outline : line;
  if (!ring) return null;
  const half = ring === line ? Number(n.width ?? 0) / 2 : 0, across = (k) => { const v = ring.map((p) => p[k]); return [Math.min(...v) - half, Math.max(...v) + half]; };
  const [[x0, x1], [z0, z1]] = [across(0), across(1)];
  const length = line?.slice(1).reduce((t, b, i) => t + Math.hypot(b[0] - line[i][0], b[1] - line[i][1]), 0);
  return { middle: [(x0 + x1) / 2, (z0 + z1) / 2], size: [m(x1 - x0), m(z1 - z0)], ...(line ? { along: { length: m(length), ...(n.width ? { width: m(n.width) } : {}) } } : {}) };
}

/** `{ ok, extent, arrives, buildings, named, roads, zones }`, each list `{ shown: [...], more }`; `arrives` is where
 *  the world's host puts new Souls, `[x, z]` metres on the open ground, or null when the world says none. `shapes`: the
 *  nodes of the daemon's `space`, for what is laid. */
export function mapOf(d, rootFields = {}, entries = {}, { zonesField = 142, pointField = 93, shapes = [], most = MAP_MOST } = {}) {
  const nodes = new Map(d.nodes.map((n) => [String(n.id), n]));
  const laid = new Map(shapes.map((n) => [String(n.id), laidOver(n)]).filter(([, l]) => l));
  const world = new Map();
  const centre = (id, k = 0) => {
    if (world.has(id)) return world.get(id);
    const n = nodes.get(id);
    if (!n || k > 64) return [0, 0, 0];
    const up = n.parent == null ? [0, 0, 0] : centre(String(n.parent), k + 1), at = n.at ?? [0, 0, 0];
    const p = [up[0] + at[0], up[1] + at[1], up[2] + at[2]];
    world.set(id, p);
    return p;
  };
  const size = (n) => { const l = laid.get(String(n.id)); if (l) return l.size; const b = entries[String(n.kind).split('@')[0]]?.geometry?.bounds_mm; return Array.isArray(b) ? [m(b[0]), m(b[2])] : null; };
  const row = (n) => {
    const [x, , z] = centre(String(n.id)), s = size(n), l = laid.get(String(n.id)), [mx, mz] = l?.middle ?? [0, 0];
    return { id: n.id, kind: n.kind, ...(typeof n.name === 'string' ? { name: n.name } : {}), at: [m(x + mx), m(z + mz)], ...(s ? { size: s } : {}), ...(l?.along ?? {}) };
  };
  const list = (rows) => ({ shown: rows.slice(0, most), ...(rows.length > most ? { more: rows.length - most } : {}) });
  const byX = (a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1];
  // the ground: a root's child that holds the world's things (the one most of them stand in)
  const roots = d.nodes.filter((n) => n.parent == null).map((n) => String(n.id));
  const under = new Map();
  for (const n of d.nodes) if (n.parent != null) under.set(String(n.parent), (under.get(String(n.parent)) ?? 0) + 1);
  // the ground: the root, or a child of it, that holds the most (Eden's ground; a small world's place itself)
  const ground = [...nodes.values()].filter((n) => roots.includes(String(n.id)) || roots.includes(String(n.parent))).sort((a, b) => (under.get(String(b.id)) ?? 0) - (under.get(String(a.id)) ?? 0))[0];
  const standing = d.nodes.filter((n) => String(n.parent) === String(ground?.id));
  // a building: what holds rooms, or floors that hold them (a hall's rooms stand on its floor)
  const roomsOf = new Map();
  for (const r of d.nodes.filter((c) => ROOM.test(String(c.kind)))) {
    let b = nodes.get(String(r.parent));
    if (b && FLOOR.test(String(b.kind)) && b.parent != null && nodes.get(String(b.parent))) b = nodes.get(String(b.parent));
    if (b && b !== ground && !roots.includes(String(b.id))) roomsOf.set(b, (roomsOf.get(b) ?? 0) + 1);
  }
  const buildings = [...roomsOf.keys()];
  const roads = d.nodes.filter((n) => ROAD.test(String(n.kind).split('@')[0].split(':').pop()));
  const named = d.nodes.filter((n) => typeof n.name === 'string' && !buildings.includes(n) && !roads.includes(n));
  // the extent: what stands on the ground, each with half its size around its centre
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const n of standing) { const r = row(n), [w, dd] = r.size ?? [0, 0]; x0 = Math.min(x0, r.at[0] - w / 2); x1 = Math.max(x1, r.at[0] + w / 2); z0 = Math.min(z0, r.at[1] - dd / 2); z1 = Math.max(z1, r.at[1] + dd / 2); }
  const extent = Number.isFinite(x0) ? { west: m(x0 * 1000), east: m(x1 * 1000), north: m(z0 * 1000), south: m(z1 * 1000), width: m((x1 - x0) * 1000), depth: m((z1 - z0) * 1000), things: standing.length } : null;
  // zones (root field 142): `[zone:<name>, use:<use>, [[x, z] mm, ...]]`
  const zones = (Array.isArray(rootFields[zonesField]) ? rootFields[zonesField] : []).map((z) => {
    const pts = Array.isArray(z[2]) ? z[2] : [], xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    return { name: String(z[0]).replace(/^zone:/, ''), use: String(z[1]).replace(/^use:/, ''), ...(pts.length ? { at: [m((Math.min(...xs) + Math.max(...xs)) / 2), m((Math.min(...zs) + Math.max(...zs)) / 2)], size: [m(Math.max(...xs) - Math.min(...xs)), m(Math.max(...zs) - Math.min(...zs))] } : {}) };
  });
  // souls#6723: where the world's host puts new Souls on the open ground (the world writes it on its root, field 93)
  const p = rootFields[pointField];
  const arrives = Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) ? [m(p[0]), m(p[1])] : null;
  return {
    ok: true, frame: 'metres; x east, z south; centres of each thing', extent, arrives,
    buildings: list(buildings.map((n) => ({ ...row(n), rooms: roomsOf.get(n) })).sort(byX)),
    named: list(named.map(row).sort(byX)),
    roads: list(roads.map(row).sort(byX)),
    zones: list(zones),
  };
}
