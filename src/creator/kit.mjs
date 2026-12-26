// Today's kit JSON (`define-kit`, tools/god-skill: a name and primitive shapes in metres) as a `souls-entry/1` record
// with `geometry.parts`, for `souls-god.mjs define-kit` (#3697). The world keeps the record as a creator's kind; a page
// draws its parts. Whole numbers only, as every entry: lengths in mm, angles in millidegrees, `glow` and `scale` in
// permille (a part's `scale` is [x, y, z] permille). The frame is the kit's: y = 0 the ground, +y up, the front +z.
//
// What does not carry: kit programs (`repeat`, `radial`, `mirror`, `$param` arithmetic, `outline`, `arch.pointed`) are
// refused, by name (`kit.program`), so nothing is drawn other than it was written; behaviour (`actions`, `components`,
// `state`, ...) is reported as not carried, since a creator's kind says what it does as `forms` in a record (`define`).

import { boxOf } from './kind.mjs';

const KINDS = new Set(['box', 'wedge', 'rbox', 'cyl', 'cone', 'capsule', 'sphere', 'ring', 'torus', 'arch', 'lathe', 'extrude', 'loft', 'sweep']);
/** A shape's keys that are lengths (one number, a point or a list of points), angles, or carried as written. */
const LENGTH = ['at', 'size', 'r', 'r2', 'h', 'round', 'profile', 'polygon', 'holes', 'top', 'path', 'from', 'to', 'pivot'];
const ANGLE = ['yaw', 'pitch', 'roll', 'arc'];
const AS_IS = ['kind', 'segments', 'color', 'material', 'tint', 'collide', 'role', 'pattern', 'faces', 'when'];
const PROGRAM = ['repeat', 'radial', 'mirror', 'outline'];
/** Top-level kit keys this translation reads; the rest are reported back, never dropped silently. */
const READ = ['schema', 'name', 'version', 'description', 'tags', 'box', 'shapes', 'layer', 'v', 'palette'];

/** The most shapes one kind may have: the page draws nothing of a kind with more (its kit's own limit). */
export const SHAPES_MOST = 96;
/** What gives each shape its size and form. Every shape takes `at`, the turns and the colours besides. */
const FORM = {
  box: 'size [w,h,d], round', wedge: 'size [w,h,d], round', rbox: 'size [w,h,d], round', cyl: 'r (foot), r2 (top), h, segments', cone: 'r, h, segments',
  capsule: 'r, h (without its round ends), segments 6 to 10', sphere: 'r, segments', ring: 'r, r2 (its thickness), segments, arc', torus: 'r, r2 (its thickness), segments, arc',
  arch: 'size [w,h,d], segments, arc', lathe: 'profile [[radius, height], ...], segments', extrude: 'polygon [[x, z], ...], holes, h (upwards), round',
  loft: 'polygon and top [[x, z], ...] with as many corners, h', sweep: 'path [[x,y,z], ...], r or a profile',
};
/** Words people write for a field that mean only one thing, and what the others are. */
const SAME = { radius: 'r', height: 'h', colour: 'color', position: 'at', pos: 'at' };
const TURN = 'a turn is yaw (about the upright), pitch and roll', MEANT = {
  rot: TURN, rotation: TURN, rotate: TURN, turn: TURN, angle: TURN, tilt: TURN, rx: 'that is pitch', ry: 'that is yaw', rz: 'that is roll', axis: TURN, points: 'an extrude has a polygon, a sweep a path', outline: 'that is a polygon',
  width: 'that is the first of size', depth: 'that is the last of size, or an extrude\'s h', length: 'that is one of size, or h', taper: 'a cyl has r at its foot and r2 at its top', diameter: 'give r, half of it', texture: 'give a material or a color', opacity: 'give the material glass',
};
/** Why `field` is not one a `kind` shape has, and those it has, in `unit`. */
const noField = (where, field, kind, unit) => `${where}.${field} is not a shape field${MEANT[field] ? `: ${MEANT[field]}` : ''}. A ${kind} has at, ${FORM[kind]}; yaw, pitch, roll (${unit}); scale, color (#rrggbb) or tint (a palette name), material, glow, role, when`;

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
    }
  }
  return record;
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
  return { entry, not_carried: Object.keys(kit).filter((k) => !READ.includes(k)) };
}

/** A box round the parts, mm, when the kit gives none, each part turned as it is drawn. */
function boundsOf(parts) {
  const boxes = parts.map(boxOf), lo = [0, 1, 2].map((k) => Math.min(...boxes.map((b) => b.lo[k]))), hi = [0, 1, 2].map((k) => Math.max(...boxes.map((b) => b.hi[k])));
  return [hi[0] - lo[0], hi[1], hi[2] - lo[2]].map((n) => Math.max(50, Math.round(n)));
}
