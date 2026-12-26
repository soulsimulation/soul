// Water a creator asks for is dug, not named (soulsimulation/soulsimulation#11054). The world knows water as a place on
// the open ground with a level, over a bed (`land pond`): Souls go round it and the page draws it. A thing of the kind
// `eden:pond` or `eden:river` that `place` puts down is a name on the ground, which Souls walk across. So `place` of one
// of these kinds, at a point, along a line or over an area, is the `land` verb that digs it.

/** The kinds that are water, each with its `land` verb and, at a point with no size, its size in metres: across and
 *  deep for a round one, long and wide for one with a course. */
const WATERS = {
  'eden:pond': { land: 'pond', size: [12, 12] },
  'eden:lake': { land: 'lake', size: [60, 60] },
  'eden:river': { land: 'river', size: [40, 6], course: true },
  'eden:channel': { land: 'channel', size: [30, 4], course: true },
};
const known = (kind) => { const plain = String(kind ?? '').split('@')[0]; const full = plain.includes(':') ? plain : `eden:${plain}`; return Object.hasOwn(WATERS, full) ? WATERS[full] : undefined; };

/** The command that makes the water `kind` names, or null for a kind that is none. */
export function waterCommand(kind) {
  const w = known(kind);
  return w ? `place eden:${w.land} ${w.course ? "--path '[[x,z],[x,z]]' --width m" : `--at x,z --size ${w.size.join('x')}`}` : null;
}

const refused = (code, detail) => Object.assign(new Error(detail), { code });
const TAKES = ['at', 'size', 'path', 'width', 'area', 'rect', 'circle', 'in', 'level', 'depth', 'title'];

/** The words after `place` as the `land` request that digs the water they name, or null when they name none. */
export function waterOf(words) {
  const flags = {}, plain = [], other = [];
  for (let i = 0; i < words.length; i++) {
    const w = String(words[i]);
    if (!w.startsWith('--')) { plain.push(w); continue; }
    const f = w.slice(2), next = words[i + 1], has = next !== undefined && !String(next).startsWith('--');
    if (f === 'flood') flags.flood = true;
    else if (TAKES.includes(f) && has) flags[f] = words[++i];
    else { other.push(w); if (has) i++; }
  }
  const w = known(plain[0]);
  if (!w) return null;
  const how = `water is dug into the ground: ${waterCommand(plain[0])}`;
  if (plain.length > 1 || other.length) throw refused('place.water', `${how}; \`place\` of one takes --at x,z with --size, --path, --area, --rect or --circle, and --level, --depth, --title, --flood, not ${[...plain.slice(1), ...other].join(' ')}`);
  const { at, size, in: into, ...rest } = flags, out = { verb: 'land', land: w.land, kind: `eden:${w.land}`, title: w.land, ...rest, ...(w.course ? {} : { banks: 'even' }), ...(into !== undefined ? { in: into } : {}) };
  const shaped = ['path', 'area', 'rect', 'circle'].filter((f) => flags[f] !== undefined);
  if (shaped.length > 1 || (shaped.length && (at !== undefined || size !== undefined))) throw refused('place.water', `${how}: one shape, or --at x,z with --size`);
  if (w.course ? flags.circle !== undefined : flags.path !== undefined) throw refused('place.water', `${how}: a ${w.land} is laid ${w.course ? 'along a --path or over an area' : 'over an area, not along a path'}`);
  if (shaped.length) return out;
  const p = String(at ?? '').split(',').map(Number), spot = p.length === 3 ? [p[0], p[2]] : p;
  if (at === undefined || spot.length !== 2 || !spot.every(Number.isFinite)) throw refused('place.water', `${how}; or \`place\` it --at x,z in metres`);
  const m = size === undefined ? null : /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(String(size));
  if (size !== undefined && !m) throw refused('place.water', '--size <w>x<d> in metres');
  const [x, z] = spot, [a, b] = m ? [Number(m[1]), Number(m[2])] : w.size;
  // one with a course runs along the longer side of its size
  if (w.course) {
    if (flags.width !== undefined && m) throw refused('place.water', '--size or --width, not both');
    const along = a >= b ? [[x - a / 2, z], [x + a / 2, z]] : [[x, z - b / 2], [x, z + b / 2]];
    return { ...out, path: JSON.stringify(along), width: String(flags.width ?? Math.min(a, b)) };
  }
  const oval = Array.from({ length: 24 }, (_, i) => [x + (a / 2) * Math.cos((2 * Math.PI * i) / 24), z + (b / 2) * Math.sin((2 * Math.PI * i) / 24)].map((v) => Math.round(v * 100) / 100));
  return { ...out, spot: `${x},${z}`, span: `${a}x${b}`, area: JSON.stringify(oval) };
}

/** Refuses a batch's operations that would put a water kind down as a thing. */
export function noPaintedWater(ops) {
  const o = Array.isArray(ops) ? ops.find((op) => op?.op === 'place' && known(op.kind)) : undefined;
  if (o) throw refused('place.water', `${o.kind} in a batch is a name on the ground, which Souls walk across: ${waterCommand(o.kind)} digs the water, as an edit of its own`);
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
