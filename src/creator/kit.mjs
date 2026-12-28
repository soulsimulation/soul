// Today's kit JSON (`define-kit`, tools/god-skill: a name and primitive shapes in metres) as a `souls-entry/1` record
// with `geometry.parts`, for `souls-god.mjs define-kit` (#3697). The world keeps the record as a creator's kind; a page
// draws its parts. Whole numbers only, as every entry: lengths in mm, angles in millidegrees, `glow` and `scale` in
// permille (a part's `scale` is [x, y, z] permille). The frame is the kit's: y = 0 the ground, +y up, the front +z.
//
// What does not carry: kit programs (`repeat`, `radial`, `mirror`, `$param` arithmetic, `outline`, `arch.pointed`) are
// refused, by name (`kit.program`), so nothing is drawn other than it was written; behaviour (`actions`, `components`,
// `state`, ...) is reported as not carried, since a creator's kind says what it does as `forms` in a record (`define`).

import { readFileSync } from 'node:fs';
import { boxOf } from './kind.mjs';

/** What a page draws, as its own kit rules say it: `{shapes_most, kinds: {kind: [the geometry it reads]}, fields: {field:
 *  its rule, as JSON Schema}, not_drawn}`. Written in the engine's repository from those rules and carried here byte for
 *  byte (tools/carry.mjs, soulsimulation/soulsimulation#11032), so no list of them is kept by hand. */
const PAGE = JSON.parse(readFileSync(new URL('../../packages/form-rules/shapes.json', import.meta.url), 'utf8'));
const KINDS = new Set(Object.keys(PAGE.kinds));
/** The names of parts every page moves by a looks table; a page of a later release moves a part of any name. */
export const PART_NAMES = new Set(PAGE.fields.role.enum);
/** A shape's keys that are lengths (one number, a point or a list of points) and angles: the record's units, not the page's. */
const LENGTH = ['at', 'size', 'r', 'r2', 'h', 'round', 'profile', 'polygon', 'holes', 'top', 'path', 'from', 'to', 'pivot'];
const ANGLE = ['yaw', 'pitch', 'roll', 'arc'];
/** Carried as written: the page's other fields. A new one that is a number or a list has a unit nobody here knows, and is refused. */
const AS_IS = ['kind', 'pattern', 'faces', ...Object.entries(PAGE.fields).filter(([k, rule]) => ![...LENGTH, ...ANGLE, 'glow', 'scale'].includes(k) && !['number', 'array'].includes(rule.type)).map(([k]) => k)];
const PROGRAM = ['repeat', 'radial', 'mirror', 'outline'];
/** Top-level kit keys this translation reads; the rest are reported back, never dropped silently. */
const READ = ['schema', 'name', 'version', 'description', 'tags', 'box', 'shapes', 'layer', 'v', 'palette'];

/** The most shapes one kind may have: the page draws nothing of a kind with more (its kit's own limit). */
export const SHAPES_MOST = PAGE.shapes_most;
/** What gives each shape its size and form. Every shape takes `at`, the turns and the colours besides. */
const FORM = {
  box: 'size [w,h,d], round', wedge: 'size [w,h,d], round', rbox: 'size [w,h,d], round', cyl: 'r (foot), r2 (top), h, segments', cone: 'r, h, segments',
  capsule: 'r, h (without its round ends), segments', sphere: 'r, segments', ring: 'r, r2 (its thickness), segments, arc', torus: 'r, r2 (its thickness), segments, arc',
  arch: 'size [w,h,d], segments', lathe: 'profile [[radius, height], ...], segments', extrude: 'polygon [[x, z], ...], h (upwards), round', sweep: 'path [[x,y,z], ...], r',
};
/** Words people write for a field that mean only one thing, and what the others are. */
const SAME = { radius: 'r', height: 'h', colour: 'color', position: 'at', pos: 'at' };
const TURN = 'a turn is yaw (about the upright), pitch and roll', MEANT = {
  rot: TURN, rotation: TURN, rotate: TURN, turn: TURN, angle: TURN, tilt: TURN, rx: 'that is pitch', ry: 'that is yaw', rz: 'that is roll', axis: TURN, points: 'an extrude has a polygon, a sweep a path', outline: 'that is a polygon',
  width: 'that is the first of size', depth: 'that is the last of size, or an extrude\'s h', length: 'that is one of size, or h', taper: 'a cyl has r at its foot and r2 at its top', diameter: 'give r, half of it', texture: 'give a material or a color', opacity: 'give the material glass',
};
/** Why `field` is not one a `kind` shape has, and those it has, in `unit`. */
const noField = (where, field, kind, unit) => `${where}.${field} is not a shape field${MEANT[field] ? `: ${MEANT[field]}` : ''}. A ${kind} has at, ${FORM[kind] ?? PAGE.kinds[kind].join(', ')}; yaw, pitch, roll (${unit}); scale, color (#rrggbb) or tint (a palette name), material, glow, role, when`;

const refuse = (code, detail) => Object.assign(new Error(detail), { code });
const mm = (v, what) => {
  if (Array.isArray(v)) return v.map((x) => mm(x, what));
  if (typeof v !== 'number' || !Number.isFinite(v)) throw refuse('kit.invalid', `${what}: ${JSON.stringify(v)} is not a number of metres`);
  return Math.round(v * 1000);
};
const mdeg = (v, what) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw refuse('kit.invalid', `${what}: ${JSON.stringify(v)} is not an angle in radians`);
  return Math.round((v * 180_000) / Math.PI);
};

/** One kit shape as a part. */
export function part(s, i) {
  const where = `shapes[${i}]`;
  if (!s || typeof s !== 'object') throw refuse('kit.invalid', `${where} is not a shape`);
  if (!KINDS.has(s.kind)) throw refuse('kit.invalid', `${where}.kind ${JSON.stringify(s.kind)} is not one of ${[...KINDS].join(', ')}`);
  for (const [k, field] of Object.entries(SAME)) if (s[k] !== undefined && s[field] === undefined) { const { [k]: v, ...rest } = s; s = { ...rest, [field]: v }; }
  const program = PROGRAM.filter((k) => s[k] !== undefined);
  if (program.length || s.kind === 'arch.pointed' || JSON.stringify(s).includes('"$')) {
    throw refuse('kit.program', `${where}: ${program.join(', ') || 'a $param'}: write each shape out (a program is not carried)`);
  }
  if (s.kind === 'sweep' && s.at === undefined && Array.isArray(s.path)) s = { ...s, at: [0, 0, 0] }; // its path says where it is
  if (!Array.isArray(s.at) && !(Array.isArray(s.from) && Array.isArray(s.to))) throw refuse('kit.invalid', `${where} needs at:[x,y,z] (or from and to)`);
  const out = {};
  for (const [k, v] of Object.entries(s)) {
    if (LENGTH.includes(k)) out[k] = mm(v, `${where}.${k}`);
    else if (ANGLE.includes(k)) out[k] = mdeg(v, `${where}.${k}`);
    else if (k === 'glow') out.glow = Math.round(Math.min(1, Math.max(0, Number(v))) * 1000);
    else if (k === 'scale') out.scale = (Array.isArray(v) ? v : [v, v, v]).map((x) => Math.round(Number(x) * 1000));
    else if (AS_IS.includes(k)) out[k] = v;
    else throw refuse('kit.invalid', noField(where, k, s.kind, 'radians'));
  }
  const why = notDrawn(out);
  if (why) throw refuse('kit.invalid', `${where}.${why}`);
  return out;
}

/** The kind's name: the namespace and the kit's name, as a kind name is written (`a-z0-9-` : `a-z0-9_`). */
export function kindName(ns, name) {
  const n = String(name ?? '').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
  if (!/^[a-z][a-z0-9-]*$/.test(ns)) throw refuse('kind.namespace', `${ns}: a namespace is a-z, 0-9 and -, starting with a letter`);
  if (!/^[a-z]/.test(n)) throw refuse('kit.invalid', `name ${JSON.stringify(name)} must start with a letter`);
  return `${ns}:${n}`;
}

const tooMany = (n) => `${n} shapes: a page draws a kind of at most ${SHAPES_MOST}, and nothing at all of one with more. Use fewer, larger shapes`;

/** What a shape may be made of, as a page knows it. A colour's name in the palette goes in `tint`. */
const { enum: MATERIALS } = PAGE.fields.material, { minimum: SEGMENTS_LEAST, maximum: SEGMENTS_MOST } = PAGE.fields.segments;
const HEX = /^#[0-9a-f]{6}$/i, whole = (v) => Number.isInteger(v);
const numbers = (n) => (v) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);
/** A list of points: as many as the page takes of `field`, `what` they are. */
const points = (field, n, what) => { const { minItems: least, maxItems: most } = PAGE.fields[field], one = numbers(n); return [(v) => Array.isArray(v) && v.length >= least && v.length <= most && v.every(one), `is ${least} to ${most} ${what}`]; };
const over0 = [(v) => Number.isFinite(v) && v > 0, 'is more than 0'], from0 = [(v) => Number.isFinite(v) && v >= 0, 'is 0 or more'], word = [(v) => typeof v === 'string', 'is a word'], turn = [Number.isFinite, 'is a number'];
/** A page's own rule for `when` (its kit's), and in a creator's kind each condition reads the thing's state: `@lit`. */
const WHEN = /^!?\s*@[A-Za-z][\w-]*(?:\s*(?:!=|=|>=|<=|>|<)\s*[^&\s].*)?$/;
/** What each field of a kept shape (mm, millidegrees, thousandths) has to be for a page to draw it. One that is not
 *  leaves the kind a plain box, or, worse, stops the page drawing whatever comes after it, for everybody who watches. */
const FIELD = {
  at: [numbers(3), 'is [x, y, z]'], from: [numbers(3), 'is [x, y, z]'], to: [numbers(3), 'is [x, y, z]'], pivot: [numbers(3), 'is [x, y, z]'], size: [numbers(3), 'is [w, h, d]'], scale: [numbers(3), 'is [x, y, z]'],
  yaw: turn, pitch: turn, roll: turn, r: over0, h: over0, arc: over0, r2: from0, round: from0, segments: [(v) => whole(v) && v >= SEGMENTS_LEAST && v <= SEGMENTS_MOST, `is a whole number, ${SEGMENTS_LEAST} to ${SEGMENTS_MOST}`], glow: [(v) => Number.isFinite(v) && v >= 0 && v <= 1000, 'is from none to full: 0 to 1 in a kit, 0 to 1000 in a record'],
  color: [(v) => HEX.test(v), "is '#rrggbb'"], tint: [(v) => typeof v === 'string' && v.length <= PAGE.fields.tint.maxLength, 'is the name of a colour of the palette'], role: word,
  when: [(v) => typeof v === 'string' && v.length <= PAGE.fields.when.maxLength && v.split('&').every((t) => WHEN.test(t.trim())), `is what its state says, ${PAGE.fields.when.maxLength} letters at most: @lit, !@lit, @n>=2, @side=front, joined by &`],
  material: [(v) => MATERIALS.includes(v), `is one of ${MATERIALS.join(', ')} (a colour of the palette is named by tint)`],
  profile: points('profile', 2, 'points [radius, height]'), polygon: points('polygon', 2, 'corners [x, z]'), path: points('path', 3, 'points [x, y, z]'),
};
/** Fields the page has no drawing for in a creator's kind, and what to do instead. */
const UNDRAWN = { holes: 'a page draws no holes: put the pieces round the gap', top: 'a page draws no loft: use a cyl with r2, or an extrude for each step', pattern: 'a page draws no pattern on it: use the material, or thin shapes of another colour', faces: 'a page draws none on a single shape: words are a text field that `looks.shape.faces` shows' };
/** Why a page does not draw the kept shape `s`, in words; null when it does. `ends`: it may stand from one point to
 *  another, as a kit's shapes and `geometry.parts` may; a look's (`looks.shape`) stand at a point. */
function notDrawn(s, ends = true) {
  if (!ends && (s.from !== undefined || s.to !== undefined)) return 'from and to: a page draws none in a look. Give at, h and the turns, or a sweep with a path';
  if (s.at !== undefined && (s.from !== undefined || s.to !== undefined)) return 'at with from or to: give at, or from and to';
  if (!s.at && !(s.from && s.to)) return `at is [x, y, z]${ends ? ' (or from and to)' : ''}, and it has none`;
  if (s.arc !== undefined && !PAGE.kinds[s.kind].includes('arc')) return `arc: ${/^a/.test(s.kind) ? 'an' : 'a'} ${s.kind} is always whole; a part of a round is a torus with arc`;
  if (s.kind === 'sweep' && s.profile) return 'profile: a page draws a sweep round: give it r';
  for (const [k, v] of Object.entries(s)) {
    if (UNDRAWN[k] && PAGE.not_drawn.fields.includes(k)) return `${k}: ${UNDRAWN[k]}`;
    if (FIELD[k] && !FIELD[k][0](v)) return `${k} ${FIELD[k][1]}, not ${String(JSON.stringify(v)).slice(0, 60)}`;
  }
  return null;
}

/**
 * Whether a page draws a record's own shapes, before it is defined: a kind it cannot draw stands in the world unseen,
 * or as a plain box, and the world does not say so. Refused `kind.not-drawn` with the shape and what it may have.
 */
export function drawable(record) {
  for (const [where, shapes] of [['looks.shape.shapes', record?.looks?.shape?.shapes], ['geometry.parts', record?.geometry?.parts]]) {
    if (!Array.isArray(shapes)) continue;
    if (shapes.length > SHAPES_MOST) throw refuse('kind.not-drawn', `${where}: ${tooMany(shapes.length)}`);
    for (const [i, s] of shapes.entries()) {
      const at = `${where}[${i}]`;
      if (!s || !KINDS.has(s.kind)) throw refuse('kind.not-drawn', `${at}.kind ${JSON.stringify(s?.kind)} is not one of ${[...KINDS].join(', ')}`);
      for (const k of Object.keys(s)) if (![...LENGTH, ...ANGLE, ...AS_IS, 'glow', 'scale'].includes(k)) throw refuse('kind.not-drawn', noField(at, k, s.kind, 'millidegrees; lengths in mm, scale and glow in thousandths'));
      const why = notDrawn(s, where === 'geometry.parts');
      if (why) throw refuse('kind.not-drawn', `${at}.${why}`);
    }
  }
  return record;
}

/** `record` without what a page takes and draws nothing of (`pattern`, `faces` on a single shape, most `arc`): what is made from
 *  a kind that has them looks as that kind does, and its maker cannot mend another's shapes (soulsimulation/soulsimulation#11032). */
export function asDrawn(record) {
  const bare = (s) => { if (!s || !KINDS.has(s.kind)) return s; const { pattern: _p, faces: _f, arc, ...rest } = s; return arc !== undefined && PAGE.kinds[s.kind].includes('arc') ? { ...rest, arc } : rest; };
  const { looks, geometry } = record;
  return { ...record,
    ...(Array.isArray(looks?.shape?.shapes) ? { looks: { ...looks, shape: { ...looks.shape, shapes: looks.shape.shapes.map(bare) } } } : {}),
    ...(Array.isArray(geometry?.parts) ? { geometry: { ...geometry, parts: geometry.parts.map(bare) } } : {}) };
}

/** The kit as a record: `{ entry, not_carried }`. */
export function kitEntry(kit, { ns = 'kit' } = {}) {
  if (kit?.schema === 'def/1') throw refuse('kit.invalid', 'a def/1 definition is today\'s server format: write a kit {name, shapes} or a souls-entry/1 record');
  if (!kit?.name || !Array.isArray(kit.shapes) || kit.shapes.length === 0) throw refuse('kit.invalid', 'a kit is {"name": .., "shapes": [..]}');
  if (kit.shapes.length > SHAPES_MOST) throw refuse('kit.invalid', tooMany(kit.shapes.length));
  const parts = kit.shapes.map(part);
  let bounds = kit.box ? mm(kit.box, 'box') : boundsOf(parts);
  if (bounds.length !== 3 || bounds.some((n) => n < 50 || n > 400_000)) throw refuse('kit.invalid', 'box is [w, h, d], 0.05 to 400 m');
  bounds = bounds.map((n) => Math.max(50, n));
  const palette = kit.palette && typeof kit.palette === 'object' ? kit.palette : undefined;
  const entry = {
    format: 'souls-entry/1',
    kind: kindName(ns, kit.name),
    owner: 'thing',
    geometry: { bounds_mm: bounds, parts, ...(palette ? { palette } : {}) },
    text: { name: String(kit.name), ...(kit.description ? { description: String(kit.description) } : {}) },
    ...(Array.isArray(kit.tags) && kit.tags.length ? { card: { tags: kit.tags.map(String) } } : {}),
  };
  return { entry, not_carried: Object.keys(kit).filter((k) => !READ.includes(k)), size_m: bounds.map((v) => v / 1000), notes: notesOf(kit, parts, bounds) };
}

/** soulsimulation/soulsimulation#11583: what a kit made that its maker may not have meant, in words: shapes under the ground
 *  it stands on or past the box it was given, and a glow above the most there is. */
function notesOf(kit, parts, bounds) {
  const boxes = parts.map(boxOf), m = (v) => `${Math.round(v / 10) / 100} m`, out = [];
  const low = boxes.filter((b) => b.hi[1] <= 0), part = boxes.filter((b) => b.lo[1] < -10 && b.hi[1] > 0), many = (n) => (n === 1 ? 'one shape is' : `${n} shapes are`);
  if (low.length) out.push(`${many(low.length)} wholly under its own ground (y 0), where nobody sees ${low.length === 1 ? 'it' : 'them'}`);
  if (part.length) out.push(`${many(part.length)} partly under its own ground (y 0), down to ${m(-Math.min(...part.map((b) => b.lo[1])))}`);
  if (kit.box) {
    const past = [0, 1, 2].map((k) => Math.max(...boxes.map((b) => (k === 1 ? b.hi[1] - bounds[1] : Math.max(-b.lo[k], b.hi[k]) - bounds[k] / 2)))), far = Math.max(...past);
    if (far > 10) out.push(`its shapes reach ${m(far)} past the box it was given, which is what the world keeps clear and finds it by`);
  }
  const bright = kit.shapes.filter((s) => Number(s?.glow) > 1).length;
  if (bright) out.push(`${bright === 1 ? 'a glow' : `${bright} glows`} above 1 ${bright === 1 ? 'is' : 'are'} kept as 1, the most there is`);
  return out;
}

/** A box round the parts, mm, when the kit gives none, each part turned as it is drawn. */
function boundsOf(parts) {
  const boxes = parts.map(boxOf), lo = [0, 1, 2].map((k) => Math.min(...boxes.map((b) => b.lo[k]))), hi = [0, 1, 2].map((k) => Math.max(...boxes.map((b) => b.hi[k])));
  return [hi[0] - lo[0], hi[1], hi[2] - lo[2]].map((n) => Math.max(50, Math.round(n)));
}
