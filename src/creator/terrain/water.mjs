// Water a creator asks for is dug, not named (soulsimulation/soulsimulation#11054). The world knows water as a place on
// the open ground with a level, over a bed (`land pond`): Souls go round it and the page draws it. A thing of the kind
// `eden:pond` or `eden:river` that `place` puts down is a name on the ground, which Souls walk across. So `place` of one
// of these kinds, at a point, along a line or over an area, is the `land` verb that digs it. A bridge is asked for the same
// way (soulsimulation/soulsimulation#11069): `land bridge` makes one that carries Souls (`bridge.mjs`). So is a hill or a
// mountain (soulsimulation/soulsimulation#11240): put down as a thing it is a picture with a solid box of its kind's size, and
// nobody walks on the 200 or 400 m round it; `land hill` raises the ground, and Souls walk up it.

/** The kinds that are water, each with its `land` verb and, at a point with no size, its size in metres: across and
 *  deep for a round one, long and wide for one with a course. */
const WATERS = {
  'eden:pond': { land: 'pond', size: [12, 12] },
  'eden:lake': { land: 'lake', size: [60, 60] },
  'eden:river': { land: 'river', size: [40, 6], course: true },
  'eden:channel': { land: 'channel', size: [30, 4], course: true },
  'eden:bridge': { land: 'bridge', course: true },
};
/** The kinds that are raised ground, each its `land` verb. */
const HILLS = { 'eden:hill': 'hill', 'eden:mountain': 'mountain' };
const fullOf = (kind) => { const plain = String(kind ?? '').split('@')[0]; return plain.includes(':') ? plain : `eden:${plain}`; };
const known = (kind) => { const full = fullOf(kind); return Object.hasOwn(WATERS, full) ? WATERS[full] : undefined; };
const hillOf = (kind) => { const full = fullOf(kind); return Object.hasOwn(HILLS, full) ? HILLS[full] : undefined; };
const hillCommand = (hill) => `place eden:${hill} --at x,z --height m --radius m`;

/** The command that makes the water, the bridge or the hill `kind` names, or null for a kind that is none. */
export function waterCommand(kind) {
  const w = known(kind), hill = hillOf(kind);
  if (hill) return hillCommand(hill);
  return w ? `place eden:${w.land} ${w.course ? `--path '[[x,z],[x,z]]' --width m${w.land === 'bridge' ? ', or --at x,z over a water' : ''}` : `--at x,z --size ${w.size.join('x')}`}` : null;
}

const refused = (code, detail) => Object.assign(new Error(detail), { code });
const TAKES = ['at', 'near', 'beside', 'size', 'path', 'width', 'area', 'rect', 'circle', 'in', 'level', 'depth', 'title', 'height'];

const HILL_TAKES = ['at', 'near', 'beside', 'path', 'rect', 'circle', 'area', 'height', 'radius', 'peak', 'width', 'size', 'title', 'in'];
/** The words after `place eden:hill` as the `land hill` request: `--at x,z`, `--near <id>`, an area or a ridge's `--path`; `--size` is across. */
function raisedOf(hill, words) {
  const flags = {}, other = [], how = `a ${hill} is raised ground, which Souls walk up: ${hillCommand(hill)}, or --path '[[x,z],[x,z]]' for a ridge`;
  for (let i = 0; i < words.length; i++) {
    const w = String(words[i]), f = w.slice(2), next = words[i + 1], has = next !== undefined && !String(next).startsWith('--');
    if (w === '--exact') flags.exact = true;
    else if (w.startsWith('--') && HILL_TAKES.includes(f) && has) flags[f] = words[++i];
    else { other.push(w); if (w.startsWith('--') && has) i++; }
  }
  if (other.length) throw refused('place.hill', `${how}; it takes ${HILL_TAKES.map((f) => `--${f}`).join(', ')}, not ${other.join(' ')}`);
  const { at, size, beside, ...rest } = flags;
  if (beside !== undefined) rest.near ??= beside;
  if ([at, rest.near, rest.path, rest.rect, rest.circle, rest.area].filter((v) => v !== undefined).length !== 1) throw refused('place.hill', `${how}: one way of saying where`);
  const m = size === undefined ? null : /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(String(size));
  if (size !== undefined && (!m || flags.radius !== undefined)) throw refused('place.hill', '--radius m, or --size <w>x<d> in metres');
  const out = { verb: 'land', land: hill, ...rest, ...(m ? { radius: String(Math.max(Number(m[1]), Number(m[2])) / 2) } : {}) };
  if (at === undefined) return out;
  const p = String(at).split(',').map(Number), spot = p.length === 3 ? [p[0], p[2]] : p;
  if (spot.length !== 2 || !spot.every(Number.isFinite)) throw refused('place.hill', `${how}: --at x,z in metres`);
  return { ...out, at: spot.join(',') };
}

/** The words after `place` as the `land` request that digs the water or raises the hill they name, or null when they name none. */
export function waterOf(words) {
  const first = words.findIndex((w, i) => !String(w).startsWith('--') && (i === 0 || !String(words[i - 1]).startsWith('--'))), hill = first < 0 ? undefined : hillOf(words[first]);
  if (hill) return raisedOf(hill, words.toSpliced(first, 1));
  const flags = {}, plain = [], other = [];
  for (let i = 0; i < words.length; i++) {
    const w = String(words[i]);
    if (!w.startsWith('--')) { plain.push(w); continue; }
    const f = w.slice(2), next = words[i + 1], has = next !== undefined && !String(next).startsWith('--');
    if (f === 'flood' || (f === 'exact' && known(plain[0] ?? words[first])?.land !== 'bridge')) flags[f] = true;
    else if (TAKES.includes(f) && has) flags[f] = words[++i];
    else { other.push(w); if (has) i++; }
  }
  const w = known(plain[0]);
  if (!w) return null;
  const bridge = w.land === 'bridge', how = `${bridge ? 'a bridge that carries Souls is laid from bank to bank' : 'water is dug into the ground'}: ${waterCommand(plain[0])}`;
  for (const f of bridge ? ['area', 'circle', 'level', 'depth', 'flood'] : ['height']) if (flags[f] !== undefined) other.push(`--${f}`);
  if (plain.length > 1 || other.length) throw refused('place.water', `${how}; \`place\` of one takes ${bridge ? '--at x,z with --size, --path or --rect, and --width, --height, --title' : '--at x,z with --size, --path, --area, --rect or --circle, and --level, --depth, --title, --flood'}, not ${[...plain.slice(1), ...other].join(' ')}`);
  const { at, size, near, beside, in: into, ...rest } = flags, by = near ?? beside, out = { verb: 'land', land: w.land, kind: `eden:${w.land}`, title: w.land, ...rest, ...(w.course ? {} : { banks: 'even' }), ...(into !== undefined ? { in: into } : {}) };
  const shaped = ['path', 'area', 'rect', 'circle'].filter((f) => flags[f] !== undefined);
  if (shaped.length > 1 || (shaped.length && (at !== undefined || by !== undefined || size !== undefined))) throw refused('place.water', `${how}: one shape, or --at x,z with --size`);
  if (w.course ? flags.circle !== undefined : flags.path !== undefined) throw refused('place.water', `${how}: a ${w.land} is laid ${w.course ? 'along a --path or over an area' : 'over an area, not along a path'}`);
  if (bridge && flags.rect !== undefined) {
    const [cx, cz, a, b] = String(flags.rect).split(',').map(Number), { rect: _r, ...plainOut } = out;
    if (![cx, cz, a, b].every(Number.isFinite) || !(a > 0 && b > 0)) throw refused('place.water', '--rect cx,cz,w,d in metres');
    return { ...plainOut, path: JSON.stringify(a >= b ? [[cx - a / 2, cz], [cx + a / 2, cz]] : [[cx, cz - b / 2], [cx, cz + b / 2]]), width: String(flags.width ?? Math.min(a, b)) };
  }
  if (shaped.length) return out;
  const p = String(at ?? '').split(',').map(Number), spot = p.length === 3 ? [p[0], p[2]] : p;
  if (at !== undefined && by !== undefined) throw refused('place.water', `${how}: --at x,z or --near, not both`);
  if (by === undefined && (at === undefined || spot.length !== 2 || !spot.every(Number.isFinite))) throw refused('place.water', `${how}; or \`place\` it --at x,z in metres`);
  const m = size === undefined ? null : /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(String(size));
  if (size !== undefined && !m) throw refused('place.water', '--size <w>x<d> in metres');
  if (bridge) return { ...out, ...(by === undefined ? { at: spot.join(',') } : { near: by }), ...(m ? { metres: String(Math.max(Number(m[1]), Number(m[2]))), width: String(flags.width ?? Math.min(Number(m[1]), Number(m[2]))) } : {}) };
  const [x, z] = spot, [a, b] = m ? [Number(m[1]), Number(m[2])] : w.size;
  // one with a course runs along the longer side of its size
  if (w.course) {
    if (flags.width !== undefined && m) throw refused('place.water', '--size or --width, not both');
    if (by !== undefined) return { ...out, near: by, size: m ? `${a}x${b}` : `${a}x${flags.width ?? b}`, width: undefined };
    const along = a >= b ? [[x - a / 2, z], [x + a / 2, z]] : [[x, z - b / 2], [x, z + b / 2]];
    return { ...out, path: JSON.stringify(along), width: String(flags.width ?? Math.min(a, b)) };
  }
  if (by !== undefined) return { ...out, near: by, size: `${a}x${b}` };
  const oval = Array.from({ length: 24 }, (_, i) => [x + (a / 2) * Math.cos((2 * Math.PI * i) / 24), z + (b / 2) * Math.sin((2 * Math.PI * i) / 24)].map((v) => Math.round(v * 100) / 100));
  return { ...out, spot: `${x},${z}`, span: `${a}x${b}`, area: JSON.stringify(oval) };
}

/** Lays a bridge in two edits, its kind and then the bridge (`land.mjs`, `bridgeOps`), and gives the answer to the last one
 *  sent. `send` sends the land request with more words. */
export async function layBridge(send, { wait = (ms) => new Promise((r) => setTimeout(r, ms)), tries = 10 } = {}) {
  const kind = await send({ only: 'kind' });
  if (kind.ok === false && kind.code !== 'bridge.kind-here') return kind;
  for (let i = 1; ; i++) {
    const said = await send({ only: 'bridge' });
    if (said.ok !== false || said.code !== 'bridge.kind-late' || i >= tries) return said;
    await wait(200);
  }
}

/** Refuses a batch's operations that would put a water kind, a bridge that carries nobody or a hill nobody walks up down as a
 *  thing. A hill that says itself what it is solid over (field 12) is its creator's own picture of one. */
export function noPaintedWater(ops) {
  const h = Array.isArray(ops) ? ops.find((op) => op?.op === 'place' && hillOf(op.kind) && op.fields?.[12] === undefined) : undefined;
  if (h) throw refused('place.hill', `${h.kind} in a batch is a solid box as large as its kind, where nobody walks: ${hillCommand(hillOf(h.kind))} raises the ground, as an edit of its own; a picture of one that stands in nobody's way says "fields":{"12":[]}`);
  const o = Array.isArray(ops) ? ops.find((op) => op?.op === 'place' && known(op.kind)) : undefined;
  if (o) throw refused('place.water', `${o.kind} in a batch ${known(o.kind).land === 'bridge' ? `carries nobody: ${waterCommand(o.kind)} lays one that does` : `is a name on the ground, which Souls walk across: ${waterCommand(o.kind)} digs the water`}, as an edit of its own`);
  return ops;
}

const r2 = (v) => Math.round(v * 100) / 100;
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const crosses = (a, b, c, d) => cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;

/** The outline of a water `width` m wide along `path` (metres), its bends rounded when `bends`; null where the course
 *  turns too sharply for its width, or meets itself. */
export function courseOutline(path, width, { bends = true } = {}) {
  let line = path.filter((p, i) => i === 0 || Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]) > 0.01);
  if (line.length < 2) return null;
  // each corner cut at a quarter, twice (Chaikin): the ends stay
  for (let k = 0; bends && k < 2 && line.length > 2 && line.length < 100; k++) {
    const out = [line[0]];
    for (let i = 0; i + 1 < line.length; i++) {
      const [a, b] = [line[i], line[i + 1]], at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (i > 0) out.push(at(0.25));
      if (i + 2 < line.length) out.push(at(0.75));
    }
    line = [...out, line.at(-1)];
  }
  const dirs = line.slice(1).map((p, i) => { const d = [p[0] - line[i][0], p[1] - line[i][1]], l = Math.hypot(...d); return [d[0] / l, d[1] / l]; });
  const side = (s) => line.map((p, i) => {
    const a = dirs[Math.max(0, i - 1)], b = dirs[Math.min(dirs.length - 1, i)], n = [-(a[1] + b[1]), a[0] + b[0]], l2 = n[0] ** 2 + n[1] ** 2;
    if (l2 < 0.5) return null; // a turn of more than about 140 degrees
    return [r2(p[0] + (s * width * n[0]) / l2), r2(p[1] + (s * width * n[1]) / l2)];
  });
  const ring = [...side(1), ...side(-1).reverse()];
  if (ring.includes(null)) return null;
  for (let i = 0; i < ring.length; i++) for (let j = i + 2; j < ring.length; j++) {
    if (i === 0 && j === ring.length - 1) continue;
    if (crosses(ring[i], ring[i + 1], ring[j], ring[(j + 1) % ring.length])) return null;
  }
  return ring;
}
