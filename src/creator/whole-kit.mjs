// What a page of a release after 0.202 draws of a creator's own shapes (soulsimulation/soulsimulation#11577): a hole, a loft, a swept outline, a
// part of a round, a pattern, words on a side, any part name, 512 shapes. A page draws these all or nothing: with one of them wrong, the whole
// thing is one plain box. So they are checked here as the page checks them (its `validateKit`, packages/generators/src/kit.ts), in sentences that
// say what to do, before anything is sent. A world of an older release is sent the same thing in the shapes its page has (`plain`), or, where
// that would be another thing, nothing: the refusal says how to write it there.
//
// Lengths here are the record's: whole mm, millidegrees, thousandths.

import { cleanName } from '../soul/clean.mjs';

/** The newest release whose pages do not draw it, and what they take at most. */
export const PLAIN_TO = '0.202', PLAIN_MOST = 96;
const OLDER = `a page of release ${PLAIN_TO} or before`;
/** The parts every page moves by a looks table, by name; a page of a later release moves a part of any name. */
export const PLAIN_ROLES = new Set('body head neck tail ear.l ear.r eye.l eye.r wing.l wing.r leg.fl leg.fr leg.bl leg.br leg.l leg.r arm.l arm.r fin beak snout blade wheel door lid flame light fill screen boom forks gondola curtain-l curtain-r blind flip canopy drawer bolt thumb key needle knob rope hang stem leaf bloom fruit root shoot.1 shoot.2 shoot.3 shoot.4 shoot.5 shoot.6 furrow.1 furrow.2 furrow.3 furrow.4 fill.2 fill.3 fill.4 fill.5 slide handle crank lever'.split(' '));
const ROUND = 40, TRIANGLES_MOST = 80_000, SIDE_MOST = 20_000;
const some = (v) => Array.isArray(v) && v.length > 0;

/** What `s` has that only the newer pages draw, in a word each. */
function laterOf(s) {
  return [
    ...(s.kind === 'loft' ? ['a loft'] : []), ...(some(s.holes) ? ['holes'] : []), ...(s.kind === 'sweep' && s.profile ? ['a swept outline'] : []),
    ...(s.arc !== undefined && !['ring', 'torus'].includes(s.kind) ? [`a part of ${s.kind === 'arch' ? 'an' : 'a'} ${s.kind}`] : []), ...(s.pattern && s.pattern !== 'none' ? ['patterns'] : []), ...(some(s.faces) ? ['words on a side'] : []),
  ];
}
const shapesIn = (record) => [record?.looks?.shape?.shapes, record?.geometry?.parts].filter(Array.isArray);
/** What `record` has that only the newer pages draw, each once: none, and any world's page draws it. */
export function later(record) {
  const lists = shapesIn(record), named = new Set((Array.isArray(record?.looks?.table) ? record.looks.table : []).flatMap((r) => [r?.part, ...(r?.do === 'pick' ? Object.values(r.at ?? {}) : [])]));
  const moved = lists.flat().filter((s) => typeof s?.role === 'string' && named.has(s.role) && !PLAIN_ROLES.has(s.role));
  return [...new Set([...lists.flat().flatMap((s) => laterOf(s ?? {})), ...(lists.some((l) => l.length > PLAIN_MOST) ? [`more than ${PLAIN_MOST} shapes`] : []), ...(moved.length ? ['parts by any name'] : [])])];
}

// ---- outlines, [x, z] in mm

const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const next = (p, i) => p[(i + 1) % p.length];
export const areaOf = (p) => p.reduce((sum, a, i) => sum + a[0] * next(p, i)[1] - a[1] * next(p, i)[0], 0) / 2;
const on = (p, a, b) => cross(a, b, p) === 0 && [0, 1].every((k) => p[k] >= Math.min(a[k], b[k]) && p[k] <= Math.max(a[k], b[k]));
const meet = (a, b, c, d) => on(a, c, d) || on(b, c, d) || on(c, a, b) || on(d, a, b) || (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0);
/** Whether `p` lies wholly inside the outline. */
function within(p, outline) {
  let hit = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[i], b = outline[j];
    if (on(p, a, b)) return false;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
}
const touch = (a, b) => a.some((p, i) => b.some((q, j) => meet(p, next(a, i), q, next(b, j))));
/** Why an outline is none, or null. */
function outlineWrong(p) {
  if (Math.abs(areaOf(p)) < 0.01) return 'has no area';
  for (let i = 0; i < p.length; i++) {
    const n = (i + 1) % p.length, before = p[(i + p.length - 1) % p.length];
    if (p[i][0] === p[n][0] && p[i][1] === p[n][1]) return 'names one corner twice in a row (it closes by itself: leave the first out at the end)';
    if (on(p[n], before, p[i]) || on(before, p[i], p[n])) return 'runs back over itself';
    for (let j = i + 1; j < p.length; j++) if (j !== n && (j + 1) % p.length !== i && meet(p[i], p[n], p[j], next(p, j))) return 'crosses itself: name its corners in order round the edge';
  }
  return null;
}
const between = (a, b, t) => a.map((p, i) => [0, 1].map((k) => p[k] * (1 - t) + b[i][k] * t));

// ---- words and patterns on a side

const HEX = { test: (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) }, SIDES = { front: [0, 0, 1], back: [0, 0, -1], right: [1, 0, 0], left: [-1, 0, 0], top: [0, 1, 0], bottom: [0, -1, 0] };
const FACE = {
  side: [(v) => typeof v === 'string' && Object.hasOwn(SIDES, v), `is one of ${Object.keys(SIDES).join(', ')}`], w: [(v) => Number.isFinite(v) && v > 0 && v <= SIDE_MOST, 'is its width'], h: [(v) => Number.isFinite(v) && v > 0 && v <= SIDE_MOST, 'is its height'],
  at: [(v) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite), 'is [right, up] from the middle of the side'],
  text: [(v) => typeof v === 'string' || (some(v) && v.every((t) => typeof t === 'string')), 'is words: a string, or a list of lines'], font: [(v) => ['serif', 'sans', 'mono', 'hand'].includes(v), 'is serif, sans, mono or hand'],
  ink: [(v) => HEX.test(v), "is '#rrggbb'"], bg: [(v) => v === 'none' || HEX.test(v), "is '#rrggbb' or none"], align: [(v) => ['center', 'left'].includes(v), 'is center or left'],
  pattern: [(v) => ['stained-glass', 'mosaic'].includes(v), 'is stained-glass or mosaic'], seed: [(v) => Number.isInteger(v) && v >= 0 && v < 2 ** 31, 'is a whole number'],
  palette: [(v) => Array.isArray(v) && v.length >= 2 && v.length <= 8 && v.every((c) => HEX.test(c)), "is 2 to 8 colours '#rrggbb'"], cells: [(v) => Number.isInteger(v) && v >= 3 && v <= 48, 'is a whole number, 3 to 48'],
  glow: [(v) => Number.isFinite(v) && v >= 0 && v <= 1000, 'is from none to full: 0 to 1 in a kit, 0 to 1000 in a record'],
};
const turned = ([x, y, z], s) => {
  const [r, p, w] = [s.roll, s.pitch, s.yaw].map((v) => ((v ?? 0) * Math.PI) / 180_000);
  [x, y] = [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)];
  [y, z] = [y * Math.cos(p) - z * Math.sin(p), y * Math.sin(p) + z * Math.cos(p)];
  return [x * Math.cos(w) + z * Math.sin(w), y, -x * Math.sin(w) + z * Math.cos(w)];
};
/** Which of the shape's own sides looks most the way `side` of the thing does, and how much (1: straight that way). An extrude has two. */
export function sideOf(s, side = 'front') {
  const want = SIDES[side], own = s.kind === 'extrude' ? ['top', 'bottom'] : Object.keys(SIDES);
  return own.map((k) => [k, turned(SIDES[k], s).reduce((sum, v, j) => sum + v * want[j], 0)]).reduce((a, b) => (b[1] > a[1] + 1e-9 ? b : a));
}
/** Why a page draws none of the faces of `s`, or null. */
function facesWrong(s, round) {
  if (!['box', 'rbox', 'extrude'].includes(s.kind)) return `faces: only a box, an rbox and an extrude have sides for words; put a thin box before the ${s.kind}`;
  if (!Array.isArray(s.faces) || s.faces.length < 1 || s.faces.length > 6) return 'faces is a list of 1 to 6';
  for (const [i, f] of s.faces.entries()) {
    const at = `faces[${i}]`;
    if (!f || typeof f !== 'object' || Array.isArray(f)) return `${at} is {"side": "front", "text": "words"}`;
    if (f.image !== undefined) return `${at}.image: no picture can be put on a side from here; a model can carry one (\`help model\`)`;
    for (const [k, v] of Object.entries(f)) { if (!Object.hasOwn(FACE, k)) return `${at}.${cleanName(k)} is no field of a face: it has ${Object.keys(FACE).join(', ')}`; if (!FACE[k][0](v)) return `${at}.${k} ${FACE[k][1]}`; }
    if ((f.text === undefined) === (f.pattern === undefined)) return `${at} shows one thing: text, or a pattern`;
    const lines = f.text === undefined ? [] : Array.isArray(f.text) ? f.text : f.text.split('\n');
    if (lines.length > 12 || lines.some((l) => l.length > 64)) return `${at}.text: 12 lines of 64 letters at most`;
    if (lines.some((l) => /[\u0000-\u0008\u000b-\u001f\u007f]/.test(l))) return `${at}.text has letters nobody can print`;
    if (lines.some((l) => l.split('\t').some((c) => /^\s*\$[A-Za-z_]/.test(c)))) return `${at}.text is drawn as written: no $params`;
    const idle = Object.keys(f).find((k) => (['font', 'ink', 'bg', 'align'].includes(k) && f.text === undefined) || (['seed', 'palette', 'cells'].includes(k) && f.pattern === undefined));
    if (idle) return `${at}.${idle} is for ${f.text === undefined ? 'text' : 'a pattern'}: leave it out`;
    const [side, how] = sideOf(s, f.side);
    if (s.kind === 'extrude') {
      if (how < 0.5) return `${at}.side ${f.side ?? 'front'}: an extrude lies flat, and has words on its top and bottom; pitch -90 degrees stands it up, with a front and a back`;
      continue;
    }
    const [w, h, d] = s.size ?? [1000, 1000, 1000], [W, H] = across(s, side), [x, y] = f.at ?? [0, 0];
    const edge = Math.max(0, Math.min(s.round ?? (s.kind === 'rbox' ? Math.max(round, 60) : round), Math.min(w, h, d) / 2 - 0.1));
    if (f.w === undefined && f.h === undefined && f.at === undefined && Math.min(W, H) <= 2 * edge + 10) return `${at}: that side is ${W} x ${H} mm and all rounded edge: give the shape "round": 0`;
    if (Math.abs(x) + (f.w ?? 0) / 2 > W / 2 + 10 || Math.abs(y) + (f.h ?? 0) / 2 > H / 2 + 10) return `${at} does not fit on its side, ${W} x ${H} mm: make w and h smaller, or move at`;
  }
  return null;
}

const across = (s, side) => { const [w, h, d] = s.size ?? [1000, 1000, 1000]; return side === 'left' || side === 'right' ? [d, h] : side === 'top' || side === 'bottom' ? [w, d] : [w, h]; };
/** Words that a page draws, and not where their maker means: on the thin edge of a turned box, though its broad side looks that way too (a box turned
 *  more than 45 degrees has its end nearest to `front`), or with a size on an extrude, where they take the whole outline. `{ i, why }`, or null. */
export function wordsElsewhere(shapes) {
  for (const [i, s] of shapes.entries()) {
    const sized = s?.kind === 'extrude' ? (s.faces ?? []).findIndex((f) => ['w', 'h', 'at'].some((k) => f[k] !== undefined)) : -1;
    if (sized >= 0) return { i, why: `faces[${sized}]: on an extrude the words take the whole outline: leave w, h and at out, or put a thin box there` };
    if (!['box', 'rbox'].includes(s?.kind)) continue;
    for (const [n, f] of (s.faces ?? []).entries()) {
      const [side] = sideOf(s, f.side), has = across(s, side), want = SIDES[f.side ?? 'front'];
      if (Math.min(...has) > 30) continue;
      const broad = Object.keys(SIDES).find((k) => turned(SIDES[k], s).reduce((sum, v, j) => sum + v * want[j], 0) > 0.25 && Math.min(...across(s, k)) >= 3 * Math.min(...has)), name = broad && Object.keys(SIDES).find((k) => sideOf(s, k)[0] === broad);
      if (name) return { i, why: `faces[${n}]: as this box is turned, its ${has.join(' x ')} mm edge is what looks to the ${f.side ?? 'front'} most, and the words would stand there: "side": "${name}" is its broad side` };
    }
  }
  return null;
}

// ---- the check

/** The triangles a page draws `s` with, at most. */
function trianglesOf(s, round) {
  const n = s.segments ?? 10, r = s.round ?? (s.kind === 'rbox' ? Math.max(round, 60) : round), corners = (s.polygon?.length ?? 3), more = (s.holes ?? []).reduce((sum, h) => sum + h.length, 0);
  const faces = (s.faces?.length ?? 0) * (s.kind === 'extrude' ? corners + more + 2 * (s.holes?.length ?? 0) : 2);
  return faces + {
    box: () => (r > 5 ? 44 : 12), rbox: () => (r <= 5 ? 12 : s.segments ? 12 * (2 * n + 1) ** 2 : 44), wedge: () => 30, sphere: () => 2 * n * (Math.max(4, Math.round(n * 0.6)) - 1), capsule: () => 16 * Math.max(6, Math.min(n, 10)),
    cyl: () => n * 4, cone: () => n * 2, arch: () => n * 16 + 32, ring: () => n * 12, torus: () => n * 12, lathe: () => 2 * n * ((s.profile?.length ?? 2) - 1), extrude: () => (r > 5 ? 8 : 4) * (corners + more) + 4 * (s.holes?.length ?? 0), loft: () => corners * 4,
    sweep: () => { const steps = Math.max(4, (s.path?.length ?? 2) * 4); return s.profile ? 2 * steps * s.profile.length + 2 * (s.profile.length - 2) : 2 * steps * Math.max(5, Math.min(n, 8)); },
  }[s.kind]();
}

/** Why a page that draws all of it draws `s` as none, or null. */
function wrong(s, round) {
  if (s.size?.some((v) => v <= 0)) return 'size is more than 0 each way';
  if (s.scale?.some((v) => v === 0)) return 'scale is not 0 any way (less than 0 mirrors it)';
  if ((s.kind === 'ring' || s.kind === 'torus') && s.r2 === 0) return 'r2 is how thick it is: more than 0';
  if (s.arc > (s.kind === 'arch' ? 180_000 : 360_000)) return `arc is at most ${s.kind === 'arch' ? 'half a turn' : 'one turn'}`;
  if (s.kind === 'lathe' && s.profile?.some(([r]) => r < 0)) return 'profile: a radius is 0 or more';
  if (s.kind === 'sweep') {
    if (s.path?.some((p, i, all) => i && p.every((v, k) => v === all[i - 1][k]))) return 'path names one point twice in a row';
    if (s.profile && s.profile.length < 3) return 'profile: the outline that is swept along the path has 3 corners or more, [across, up]';
  }
  for (const k of ['polygon', 'top', ...(s.kind === 'sweep' ? ['profile'] : [])]) { const no = s[k] && outlineWrong(s[k]); if (no) return `${k} ${no}`; }
  if (s.kind === 'loft') {
    if (!s.polygon || !s.top) return 'a loft goes from polygon, its foot, to top, its upper end at h: it needs both';
    if (s.polygon.length !== s.top.length) return `top has ${s.top.length} corners and polygon ${s.polygon.length}: as many in both, each above its own`;
    if (Math.sign(areaOf(s.polygon)) !== Math.sign(areaOf(s.top))) return 'top goes round the other way than polygon: name its corners in the same order';
    if ([0.25, 0.5, 0.75].some((t) => outlineWrong(between(s.polygon, s.top, t)))) return 'top is twisted against polygon: its first corner belongs above the first of polygon';
  }
  for (const [i, hole] of (s.holes ?? []).entries()) {
    const no = outlineWrong(hole);
    if (no) return `holes[${i}] ${no}`;
    if (!s.polygon || !hole.every((p) => within(p, s.polygon)) || touch(hole, s.polygon)) return `holes[${i}] lies wholly inside polygon and does not touch it: a gap at the edge is part of the outline`;
    if (s.holes.slice(0, i).some((o) => touch(hole, o) || within(hole[0], o) || within(o[0], hole))) return `holes[${i}] meets another hole: make them one`;
  }
  return s.faces === undefined ? null : facesWrong(s, round);
}

/** Why the newer pages would draw the thing as one plain box: `{ i, why }` (`i` null: all of it together), or null. Of shapes with nothing
 *  newer among them nothing is said: those are drawn as ever. `round`: the kind's, mm; `facesMost`: on one thing (shapes.json). */
export function wholeWrong(shapes, round = ROUND, facesMost = 32) {
  if (shapes.length <= PLAIN_MOST && !shapes.some((s) => laterOf(s).length)) return null;
  for (const [i, s] of shapes.entries()) { const why = wrong(s, round); if (why) return { i, why }; }
  const n = shapes.reduce((sum, s) => sum + trianglesOf(s, round), 0), faces = shapes.reduce((sum, s) => sum + (s.faces?.length ?? 0), 0);
  if (n > TRIANGLES_MOST) return { i: null, why: `about ${n} triangles, and a page draws ${TRIANGLES_MOST} of one thing at most: fewer segments (an rbox takes most: leave its segments out) or fewer corners` };
  if (faces > facesMost) return { i: null, why: `${faces} faces, and a page draws ${facesMost} on one thing at most` };
  return null;
}

// ---- for a world whose page draws less

/** Whether `q` lies within the corner of `out` (area above 0) at `i`. A corner a slit already leaves from stands there twice, and only one of the two looks at `q`. */
function looksAt(out, i, q) {
  const p = out[i], before = out[(i + out.length - 1) % out.length], after = next(out, i), left = [cross(before, p, q) > 0, cross(p, after, q) > 0];
  return cross(before, p, after) > 0 ? left[0] && left[1] : left[0] || left[1];
}
/** An outline with holes as one outline: from each hole a slit of no width to the edge. Null when a slit finds no way. */
export function slit(polygon, holes) {
  let out = areaOf(polygon) < 0 ? polygon.toReversed() : [...polygon];
  const left = holes.map((h) => (areaOf(h) > 0 ? h.toReversed() : [...h])).sort((a, b) => Math.max(...b.map((p) => p[0])) - Math.max(...a.map((p) => p[0])));
  for (const [n, hole] of left.entries()) {
    const edges = [out, ...left.slice(n)].flatMap((p) => p.map((a, i) => [a, next(p, i)]));
    let best = null;
    for (const [i, p] of out.entries()) for (const [j, q] of hole.entries()) {
      const far = Math.hypot(p[0] - q[0], p[1] - q[1]), same = (a, b) => a[0] === b[0] && a[1] === b[1];
      if ((best && far >= best.far) || !looksAt(out, i, q)) continue;
      if (edges.some(([a, b]) => !same(a, p) && !same(b, p) && !same(a, q) && !same(b, q) && meet(p, q, a, b))) continue;
      best = { i, j, far };
    }
    if (!best) return null;
    const { i, j } = best;
    out = [...out.slice(0, i + 1), ...hole.slice(j), ...hole.slice(0, j + 1), ...out.slice(i)];
  }
  return out;
}
const STEPS = 6, noted = (code, detail) => Object.assign(new Error(detail), { code });
/** `s` in shapes any page draws: a list, with what it lost said to `lost`. */
function plainShape(s, lost, where) {
  const { pattern, faces, holes, top, ...rest } = s, no = (how) => noted('kind.not-drawn', `${where}: ${OLDER} draws no ${how}`);
  if (pattern && pattern !== 'none') lost.add('no pattern');
  if (some(faces)) lost.add('no words on its sides');
  if (s.arc !== undefined && !['ring', 'torus'].includes(s.kind)) throw no(`part of ${s.kind === 'arch' ? 'an' : 'a'} ${s.kind}, only whole ones; a part of a round is a torus with arc, or an extrude with a round outline`);
  if (s.kind === 'sweep' && s.profile) {
    const wide = [0, 1].map((k) => Math.max(...s.profile.map((p) => p[k])) - Math.min(...s.profile.map((p) => p[k]))), { profile: _p, ...pipe } = rest;
    lost.add('a round pipe where an outline was swept');
    return [{ ...pipe, r: Math.max(1, Math.round((wide[0] + wide[1]) / 4)) }];
  }
  if (some(holes)) {
    const one = slit(s.polygon, holes);
    if (!one || one.length > 64) throw no('holes, and this outline has too many corners to go round them: put pieces round each gap');
    return [{ ...rest, polygon: one, round: 0 }];
  }
  if (s.kind === 'loft') {
    lost.add(`a loft in ${STEPS} steps`);
    const high = s.h ?? 1000, scale = s.scale ?? [1000, 1000, 1000], { role, pivot, ...body } = rest;
    return Array.from({ length: STEPS }, (_, i) => {
      const up = turned([0, (high * i / STEPS) * scale[1] / 1000, 0], s);
      return { ...body, kind: 'extrude', at: s.at.map((v, k) => Math.round(v + up[k])), h: Math.max(1, Math.round(high / STEPS)), round: 0, polygon: between(s.polygon, s.top, (i + 0.5) / STEPS).map((p) => p.map(Math.round)), ...(role ? { role } : {}), ...(pivot ? { pivot } : {}) };
    });
  }
  return [rest];
}
/**
 * `record` for a world whose page draws less: the same thing in the shapes that page has, and what it lost, in words. Refused
 * `kind.not-drawn` where it would be another thing, with how to write it there.
 */
export function plain(record) {
  const lost = new Set(), list = (shapes, where) => {
    const out = shapes.flatMap((s, i) => plainShape(s, lost, `${where}[${i}]`));
    if (out.length > PLAIN_MOST) throw noted('kind.not-drawn', `${where}: ${out.length} shapes, and ${OLDER} draws a kind of at most ${PLAIN_MOST}: use fewer, larger ones there`);
    return out;
  };
  const { looks, geometry } = record;
  const out = { ...record,
    ...(Array.isArray(looks?.shape?.shapes) ? { looks: { ...looks, shape: { ...looks.shape, shapes: list(looks.shape.shapes, 'looks.shape.shapes') } } } : {}),
    ...(Array.isArray(geometry?.parts) ? { geometry: { ...geometry, parts: list(geometry.parts, 'geometry.parts') } } : {}) };
  if (later(out).length) lost.add('parts with names of your own stand still');
  return { record: out, lost: [...lost] };
}
/** Whether a world whose `/v1/config` said `world` (null: it did not answer) has a page that draws all of it. One that names no release
 *  (a world made from a checkout) may have any page, so it is not taken for the newest: what is sent there is what every page draws. */
export function drawsWhole(world) {
  const [a, b] = [world?.release, PLAIN_TO].map((v) => /^(\d+)\.(\d+)/.exec(v ?? '')?.slice(1).map(Number));
  return Boolean(a) && (a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]));
}

/** The release from which on soul.game draws a thing larger or smaller than its kind (soulsimulation/soulsimulation#11544). */
const SIZES_FROM = [0, 205];
/** A `select --size` on its way to a world whose page is from before `SIZES_FROM` is refused in one sentence: seats and tops would
 *  change where nobody sees it. A world that names no release may have any page: it is sent, and that is said (`say`). */
export async function sizeDrawn(req, { world, say }) {
  if (req?.world?.verb !== 'select' || req.world.size === undefined) return;
  const release = (await world().catch(() => null))?.release, at = /^(\d+)\.(\d+)/.exec(release ?? '')?.slice(1).map(Number), from = SIZES_FROM.join('.');
  if (!at) return void say(`This world did not say its release: a page from before ${from} draws each thing at its kind's own size.`);
  if (at[0] < SIZES_FROM[0] || (at[0] === SIZES_FROM[0] && at[1] < SIZES_FROM[1])) throw noted('select.size-not-drawn', `this world runs release ${cleanName(String(release))}, whose page draws each thing at its kind's own size: nothing was changed; from ${from} on it is drawn as large as you say`);
}

/** What a world says of itself, asked once and only when somebody wants it. `config` asks its `/v1/config`. */
export function worldSays(config) {
  let says;
  return () => (says ??= Promise.resolve().then(config).then((c) => c.world ?? {}));
}
const runs = (said) => (said?.release ? `This world runs release ${cleanName(String(said.release))}` : 'This world did not say its release, so nobody knows here what its page draws');
/** How many shapes a thing has at most in the world that said `world`, in a sentence (soulsimulation/soulsimulation#12143). `most`: a page's of today. */
export const mostHere = (world, most) => (drawsWhole(world) ? `This world runs release ${cleanName(String(world.release))}: a thing has ${most} shapes at most`
  : `${runs(world)}: count on ${PLAIN_MOST} shapes in a thing at most${world?.release ? '' : `; a page from after ${PLAIN_TO} draws ${most}`}`);
/** An answer's words with this world's number in them for a page's of today. */
export const mostSaid = (text, world) => (drawsWhole(world) ? text : text.replace(/\(a thing has (\d+) at most\)/, (_, most) => `(${mostHere(world, most)})`).replace(/ \(a thing has \d+ at most\)/g, ''));
const recordOf = (entry) => { if (typeof entry !== 'string') return entry; try { return JSON.parse(entry); } catch { return null; } };
/** For records that go into a world as they are (a pack's): what its page does not draw of them yet, in a sentence; null when it draws all.
 *  `world`: as in `forPage`, asked only when a record has something newer. */
export async function notYetDrawn(records, world) {
  const news = [...new Set(records.flatMap((r) => later(recordOf(r))))], said = news.length ? await world().catch(() => null) : null;
  return !news.length || drawsWhole(said) ? null : `${runs(said)}; ${OLDER} does not draw these: ${news.join(', ')}. Until the world runs a later release, what has them is drawn as a plain box, or without them. Its record is whole, so nothing needs to be sent again then`;
}
/**
 * A request on its way to a world, its definitions written for the page that world has: `req` itself when they have nothing newer (then nothing
 * is asked), or its world's page draws all of it. `world` asks what the world says of itself (`/v1/config`), once for a command; `say` is told
 * what an older page leaves out.
 */
export async function forPage(req, { world, say }) {
  if (!Array.isArray(req?.ops)) return req;
  const news = req.ops.map((o) => (o?.op === 'define' ? later(recordOf(o.entry)) : []));
  if (!news.some((n) => n.length)) return req;
  const said = await world().catch(() => null);
  if (drawsWhole(said)) return req;
  const lost = new Set(), ops = req.ops.map((o, i) => {
    if (!news[i].length) return o;
    let p;
    try { p = plain(recordOf(o.entry)); } catch (e) { throw said?.release || e.code !== 'kind.not-drawn' ? e : noted(e.code, `${runs(said)}, and it is sent only what every page does: ${e.message}`); }
    for (const l of p.lost) lost.add(l);
    return { ...o, entry: typeof o.entry === 'string' ? JSON.stringify(p.record) : p.record };
  });
  if (lost.size) say(`${runs(said)}; ${OLDER} does not draw these: ${[...new Set(news.flat())].join(', ')}. So it was sent in plain shapes: ${[...lost].join('; ')}. Send it again when the world says that it runs a later release.`);
  return { ...req, ops };
}
