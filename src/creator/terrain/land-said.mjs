// Every way of saying where a landform goes, and what it is called, for every shape (soulsimulation/soulsimulation#11609).
// `land` made each shape from the one form its record holds: a hill from a middle and a radius, a terrace from an area, a
// ditch from a path; said another way it was refused with the form it wanted. Here the words given become that form, so
// each shape takes `--at` with `--radius` or `--size`, `--rect`, `--circle`, `--area` and `--path`; a height, a depth and an
// amount are one thing, by what the shape does; and a word that means a shape is that shape. What was read otherwise than
// it was written is said in the answer. No heights are made here: `landformOf` (land.mjs) makes the shape and its limits.

const refused = (code, detail) => Object.assign(new Error(detail), { code });
const r2 = (x) => Math.round(x * 100) / 100;

/** Another word for a shape. */
const SAME = {
  hole: 'lower', pit: 'lower', crater: 'lower', dig: 'lower', hollow: 'lower', dip: 'lower', sink: 'lower', basin: 'lower', excavate: 'lower', lift: 'raise', elevate: 'raise',
  trench: 'ditch', gully: 'ditch', furrow: 'ditch', stream: 'river', creek: 'river', brook: 'river', canal: 'channel', moat: 'channel', pool: 'pond', puddle: 'pond', lagoon: 'lake',
  mound: 'knoll', bump: 'knoll', hump: 'knoll', hillock: 'knoll', dune: 'knoll', berm: 'knoll', embankment: 'knoll', bank: 'knoll', ridge: 'hill', peak: 'mountain',
  level: 'flatten', even: 'flatten', flat: 'flatten', soften: 'smooth', mesa: 'plateau', platform: 'plateau', terraces: 'terrace',
  canyon: 'valley', gorge: 'valley', ravine: 'valley', escarpment: 'cliff', ledge: 'cliff', bluff: 'cliff', slope: 'ramp', incline: 'ramp', grow: 'extend', widen: 'extend',
};
/** What is no shape of the land, with the command that makes it. */
const ELSEWHERE = {
  island: 'an island is a knoll in a lake: `land lake --at x,z --radius m`, then `land knoll --at x,z --height m` in its middle, higher than the lake is deep', beach: '`ground <palette> --area <place>` lays sand or another cover over a named place',
  waterfall: 'a river and a lake have one level each, so no water falls; `land cliff` makes the step in the ground',
  path: "a path is laid on the ground: `place eden:path --path '[[x,z],[x,z]]' --width m`", road: "a road is laid on the ground: `place eden:road --path '[[x,z],[x,z]]' --width m`",
  wall: '`find wall` names the walls there are, `place <kind> --at x,z` puts one there', fence: '`find fence` names the fences there are, `place <kind> --at x,z` puts one there',
  move: 'a landform is not moved: `undo` takes the last one back, `land flatten` levels one, and it is shaped again where it belongs',
};
/** The shapes there are, by the form their record holds: round a middle, over an area, along a path. */
const ROUND = ['raise', 'lower', 'flatten', 'fill', 'smooth', 'knoll', 'hill', 'mountain'], AREA = ['plateau', 'terrace', 'pond', 'lake'], LINE = ['valley', 'ditch', 'cliff', 'ramp', 'river', 'channel'];
export const LANDFORMS = [...ROUND, ...AREA, ...LINE, 'bridge', 'water', 'extend'];
/** Which words say how high or how deep, the first one given: a height under a digging word is its depth. */
const MUCH = { raise: ['amount', 'height', 'by'], lower: ['amount', 'depth', 'by', 'height'], knoll: ['height', 'amount', 'by'], plateau: ['height', 'amount', 'by'], valley: ['depth', 'height', 'amount', 'by'], cliff: ['height', 'amount', 'by', 'depth'], ramp: ['height', 'by', 'amount'], pond: ['depth'] };
Object.assign(MUCH, { hill: MUCH.knoll, mountain: MUCH.knoll, ditch: MUCH.valley, lake: MUCH.pond, river: MUCH.pond, channel: MUCH.pond });
/** The word each shape's own number has. */
const ITS = { raise: 'amount', lower: 'amount', valley: 'depth', ditch: 'depth', pond: 'depth', lake: 'depth', river: 'depth', channel: 'depth' };
/** How long a shape along a path is, and how far one over an area reaches from its middle, when nobody says: metres. */
const LONG = { valley: 60, ditch: 12, cliff: 30, ramp: 10, river: 40, channel: 30 }, REACH = { plateau: 15, terrace: 10, pond: 6, lake: 25 }, WIDE = { plateau: 10, terrace: 6, pond: 6, lake: 20 };
/** An area this much longer than wide is long: a hill over it is a ridge. */
const RIDGE = 1.8;

export const pairOf = (v, what) => {
  const p = String(v).split(',').map(Number);
  if (p.length === 3) p.splice(1, 1); // x,y,z: the ground's own height counts
  if (p.length !== 2 || !p.every(Number.isFinite)) throw refused('land.flag', `--${what} x,z in metres, not ${v}`);
  return p;
};
const numbers = (v, k, how) => { const p = String(v).split(',').map(Number); if (p.length !== k || !p.every(Number.isFinite) || p.slice(2).some((x) => x <= 0)) throw refused('land.flag', how); return p; };
const sizeOf = (v) => {
  const m = /^(\d+(?:\.\d+)?)(?:x(\d+(?:\.\d+)?))?$/.exec(String(v)), p = m && [Number(m[1]), Number(m[2] ?? m[1])];
  if (!p || p.some((x) => x <= 0)) throw refused('land.flag', `--size <w>x<d> in metres, not ${v}`);
  return p;
};
/** The points of `--<what>`, as JSON, `least` at least. */
export const list = (v, what, least) => {
  let p;
  try { p = JSON.parse(String(v)); } catch { p = null; }
  if (!Array.isArray(p) || p.length < least || p.some((q) => !Array.isArray(q) || q.length !== 2 || q.some((n) => !Number.isFinite(n)))) {
    throw refused('land.flag', `--${what} takes JSON like '[[x,z],[x,z]]', at least ${least} points`);
  }
  return p;
};
const rectOf = (x, z, w, d) => [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]];
const roundRing = ([x, z], a, b) => Array.from({ length: 24 }, (_, i) => [r2(x + a * Math.cos((2 * Math.PI * i) / 24)), r2(z + b * Math.sin((2 * Math.PI * i) / 24))]);
/** The box round `ring`: its middle and its two sides. */
const boxed = (ring) => { const [xs, zs] = [0, 1].map((i) => ring.map((p) => p[i])), [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]; return { c: [r2((x0 + x1) / 2), r2((z0 + z1) / 2)], w: x1 - x0, d: z1 - z0 }; };
/** `ring` moved outward by `by` metres all round, a sharp corner of it rounded. */
const wider = (ring, by) => {
  const side = Math.sign(ring.reduce((sum, [x, z], i) => { const [u, w] = ring[(i + 1) % ring.length]; return sum + x * w - u * z; }, 0)) || 1;
  const out = ([x, z], [u, w]) => { const l = Math.hypot(u - x, w - z) || 1; return [(side * (w - z)) / l, (side * (x - u)) / l]; };
  return ring.flatMap(([x, z], i) => {
    const a = out(ring.at(i - 1), [x, z]), b = out([x, z], ring[(i + 1) % ring.length]), sum = [a[0] + b[0], a[1] + b[1]], like = a[0] * b[0] + a[1] * b[1], to = ([u, w], far) => [r2(x + u * far), r2(z + w * far)];
    if (like > -0.01 || side * (a[0] * b[1] - a[1] * b[0]) < 0) return [to(sum, by / Math.max(0.5, 1 + like))];
    return [to(a, by), to(sum, by / (Math.hypot(...sum) || 1)), to(b, by)];
  });
};
/** A line of `long` metres through `c`: west to east, or north to south. */
const lineAt = ([x, z], long, across = true) => (across ? [[r2(x - long / 2), z], [r2(x + long / 2), z]] : [[x, r2(z - long / 2)], [x, r2(z + long / 2)]]);

/** Whether `word` is a shape of the land, by its own name or another. */
export const isLandform = (word) => LANDFORMS.includes(word) || Object.hasOwn(SAME, word);
/** The shape `word` means, or a refusal that names the command for it. */
export function landName(word) {
  const w = String(word ?? '').toLowerCase().replace(/^eden:/, ''), name = Object.hasOwn(SAME, w) ? SAME[w] : w;
  if (LANDFORMS.includes(name)) return name;
  throw refused('land.verb', Object.hasOwn(ELSEWHERE, w) ? `no shape of the land is called ${w}: ${ELSEWHERE[w]}` : `land ${LANDFORMS.join(', ')}, not ${word}`);
}

/** Where `a` says the shape goes, as it says it: `{ path }`, `{ ring }`, `{ round: [c, r] }` or `{ at }`. */
function whereOf(a) {
  if (a.area !== undefined) return { ring: list(a.area, 'area', 3), as: 'area' };
  if (a.path !== undefined) return { path: a.path };
  if (a.rect !== undefined) return { ring: rectOf(...numbers(a.rect, 4, '--rect cx,cz,w,d')), as: 'rect' };
  if (a.circle !== undefined) { const [x, z, r] = numbers(a.circle, 3, '--circle cx,cz,r'); return { round: [[x, z], r], as: 'circle' }; }
  const said = a.at ?? a.near;
  if (said === undefined) throw refused('land.flag', "where? --at x,z with --radius m or --size <w>x<d>, --rect cx,cz,w,d, --circle cx,cz,r, --area '[[x,z],...]' or --path '[[x,z],[x,z]]', in metres");
  const at = pairOf(said, a.at === undefined ? 'near' : 'at');
  if (a.radius !== undefined) { if (!(Number(a.radius) > 0)) throw refused('land.flag', `--radius m in metres, not ${a.radius}`); return { round: [at, Number(a.radius)], as: 'radius' }; }
  if (a.size !== undefined) { const [w, d] = sizeOf(a.size); return { ring: rectOf(...at, w, d), as: 'size', size: [w, d] }; }
  return { at };
}

/**
 * `a`, the words of a `land` command, as the shape `land.mjs` makes: `{ land, words, read }`. `words` holds the form its record
 * has over what was given, and hands every other word on as it is (so that one nobody asks for is still found); `read` says what
 * was read otherwise, or ''. `rim(ring)`: the ground's mean height along it, metres.
 */
export function landSaid(a, rim) {
  const name = landName(a.land), words = Object.create(a), notes = name === a.land ? [] : [`${a.land} as ${name}`];
  words.land = name;
  if (['bridge', 'water', 'extend'].includes(name)) return { land: name, words, read: notes.join('; ') };
  // how high or how deep
  const much = MUCH[name]?.find((k) => a[k] !== undefined), its = ITS[name] ?? 'height';
  if (much !== undefined && much !== its) words[its] = a[much];
  const at = whereOf(a), box = at.ring ? boxed(at.ring) : null, long = box && Math.max(box.w, box.d), short = box && Math.min(box.w, box.d);
  const set = (more) => { for (const k of ['path', 'area', 'rect', 'circle', 'at', 'size', 'near']) words[k] = undefined; Object.assign(words, more); };
  const shape = (land) => { words.land = land; return { land, words, read: notes.join('; ') }; };
  const json = JSON.stringify, half = () => (a.width === undefined ? undefined : Number(a.width) / 2);

  if (ROUND.includes(name)) {
    if (['knoll', 'hill', 'mountain'].includes(name)) {
      if (at.path !== undefined) set({ path: at.path, ...(a.radius === undefined && a.width !== undefined ? { radius: half() } : {}) });
      else if (at.round) set({ at: at.round[0].join(','), radius: at.round[1] });
      else if (box && long >= RIDGE * short) { set({ path: json(lineAt(box.c, long - short, box.w >= box.d)), radius: short / 2 }); notes.push('a ridge along it, for the area is long'); }
      else if (box) set({ at: box.c.join(','), radius: r2((box.w + box.d) / 4) });
      else set({ at: at.at.join(','), ...(a.width === undefined ? {} : { radius: half() }) });
      return shape(name);
    }
    if (['flatten', 'fill'].includes(name) && a.level === undefined && a.height !== undefined) words.level = a.height;
    if (at.path !== undefined) { set({ path: at.path }); if (name === 'lower') words.depth = words.amount ?? 3; /* as deep as at a spot */ return shape({ raise: 'raise-along', lower: 'ditch' }[name] ?? 'grade'); }
    // over an area, all of it: not less and less from its middle. A hole is filled whole, level with the ground at its edge
    if (name === 'fill' && !box) { const [c, r] = at.round ?? [at.at, half() ?? 12]; at.ring = roundRing(c, r, r); }
    if (at.ring && name !== 'smooth') {
      // Filled to its own edge, and sloping from there: the sides of a pond lie within its outline. Level with the ground a
      // little further out, for the ground is measured every metre or two and the sample at the edge is on its way down.
      const slope = name !== 'fill' ? 0 : a.edge === undefined ? 2 : Number(a.edge);
      if (name === 'fill') { words.level ??= r2(rim(wider(at.ring, 3))); words.edge = a.edge ?? slope; }
      set({ area: json(slope > 0 ? wider(at.ring, slope) : at.ring) });
      return shape({ raise: 'raise-over', lower: 'lower-over' }[name] ?? 'level-over');
    }
    const [c, r] = at.round ?? (box ? [box.c, r2((box.w + box.d) / 4)] : [at.at, half()]);
    set({ at: c.join(','), ...(r === undefined ? {} : { radius: r }) });
    return shape(name);
  }
  if (AREA.includes(name)) {
    const over = () => { if (name === 'terrace' && a.step === undefined && a.level === undefined && a.height !== undefined) words.over = a.height; return shape(name); };
    if (['area', 'rect', 'circle'].includes(at.as)) return over(); // as its record has it
    if (at.path !== undefined) { set({ path: at.path, width: a.width ?? WIDE[name] }); return over(); }
    if (at.at && a.width !== undefined) at.round = [at.at, half()];
    else if (at.at) notes.push(`${2 * REACH[name]} m across, for no size was given`);
    const [w, d] = at.size ?? [];
    // a pond asked for by its size is round, as `place eden:pond --size` digs it
    if (at.size && ['pond', 'lake'].includes(name)) set({ area: json(roundRing(box.c, w / 2, d / 2)) });
    else if (box) set({ area: json(at.ring) });
    else { const [c, r] = at.round ?? [at.at, REACH[name]]; set({ circle: [...c, r].join(',') }); }
    return over();
  }
  if (at.path !== undefined) { set({ path: at.path }); return shape(name); }
  // a water fills the area it is given
  if (['river', 'channel'].includes(name) && (at.round || !at.size) && !at.at) { if (at.as === 'radius') set({ circle: at.round.flat().join(',') }); return shape(name); }
  if (box) {
    // along the longer side; within the shorter one, its slopes too
    set({ path: json(lineAt(box.c, long, box.w >= box.d)) });
    const digs = ['valley', 'ditch'].includes(name), slope = !digs ? 0 : a.edge === undefined ? Math.max(0.5, r2(short * (name === 'valley' ? 0.3 : 0.2))) : Number(a.edge);
    if (digs && a.edge === undefined) words.edge = slope;
    if (a.width === undefined) words.width = digs ? Math.max(0.5, r2(short - 2 * slope)) : name === 'cliff' ? r2(short / 2) : short;
    return shape(name);
  }
  const [c, r] = at.round ?? [at.at, LONG[name] / 2];
  set({ path: json(lineAt(c, 2 * r)) });
  notes.push(`${2 * r} m from west to east, --path '[[x,z],[x,z]]' lays it another way`);
  return shape(name);
}
