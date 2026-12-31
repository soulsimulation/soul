// Today's kit JSON (`define-kit`, tools/god-skill: a name and primitive shapes in metres) as a `souls-entry/1` record
// with `geometry.parts`, for `souls-god.mjs define-kit` (#3697). The world keeps the record as a creator's kind; a page
// draws its parts. Whole numbers only, as every entry: lengths in mm, angles in millidegrees, `glow` and `scale` in
// permille (a part's `scale` is [x, y, z] permille). The frame is the kit's: y = 0 the ground, +y up, the front +z.
//
// `repeat` and groups are written out into plain shapes first (repeat.mjs). What does not carry: other kit programs (`radial`,
// `mirror`, `$param` arithmetic, `outline`, `arch.pointed`) are refused, by name (`kit.program`), so nothing is drawn other than it was written; behaviour (`actions`, `components`,
// `state`, ...) is reported as not carried, since a creator's kind says what it does as `forms` in a record (`define`).

import { readFileSync } from 'node:fs';
import { cleanName } from '../soul/clean.mjs';
import { heightOf, writtenBox } from './kind.mjs';
import { KIT, recordOut, saidOf, writtenOut } from './repeat.mjs';
import { colourMeant } from './said.mjs';
import { COLOURS, building } from './storeys.mjs';
import { later, PLAIN_MOST, PLAIN_TO, wholeWrong, wordsElsewhere } from './whole-kit.mjs';

/** What a page draws, as its own kit rules say it: `{shapes_most, kinds: {kind: [the geometry it reads]}, fields: {field:
 *  its rule, as JSON Schema}, not_drawn}`. Written in the engine's repository from those rules and carried here byte for
 *  byte (tools/carry.mjs, soulsimulation/soulsimulation#11032), so no list of them is kept by hand. */
const PAGE = JSON.parse(readFileSync(new URL('../../packages/form-rules/shapes.json', import.meta.url), 'utf8'));
const KINDS = new Set(Object.keys(PAGE.kinds));
/** A shape's keys that are lengths (one number, a point or a list of points) and angles: the record's units, not the page's. */
const LENGTH = ['at', 'size', 'r', 'r2', 'h', 'round', 'profile', 'polygon', 'holes', 'top', 'path', 'from', 'to', 'pivot'];
const ANGLE = ['yaw', 'pitch', 'roll', 'arc'];
/** Carried as written: the page's other fields. A new one that is a number or a list has a unit nobody here knows, and is refused. */
const AS_IS = ['kind', ...Object.entries(PAGE.fields).filter(([k, rule]) => ![...LENGTH, ...ANGLE, 'glow', 'scale', 'faces'].includes(k) && !['number', 'array'].includes(rule.type)).map(([k]) => k)];
const PROGRAM = ['radial', 'mirror', 'outline'];
/** Top-level kit keys this translation reads; the rest are reported back, never dropped silently. */
const READ = ['schema', 'name', 'version', 'description', 'tags', 'box', 'shapes', 'layer', 'v', 'palette', 'building'];

/** The most shapes one kind may have: the page draws nothing of a kind with more (its kit's own limit). */
export const SHAPES_MOST = PAGE.shapes_most;
/** Of these a house (`building`) takes so many at most: with more its record and its walk boxes outgrow what a world takes of one kind. */
const HOUSE_MOST = 96;
/** What gives each shape its size and form. Every shape takes `at`, the turns and the colours besides. */
const FORM = {
  box: 'size [w,h,d], round', wedge: 'size [w,h,d], round', rbox: 'size [w,h,d], round', cyl: 'r (foot), r2 (top), h, segments, arc', cone: 'r, h, segments, arc',
  capsule: 'r, h (without its round ends), segments', sphere: 'r, segments, arc', ring: 'r, r2 (its thickness), segments, arc', torus: 'r, r2 (its thickness), segments, arc',
  arch: 'size [w,h,d], segments, arc', lathe: 'profile [[radius, height], ...], segments, arc', extrude: 'polygon [[x, z], ...], holes [polygon, ...], h (upwards), round',
  sweep: 'path [[x,y,z], ...], r and segments, profile (an outline, [across, up], in place of r)', loft: 'polygon [[x, z], ...] (the foot), top (the upper outline, as many corners), h',
};
/** Words people write for a field that mean only one thing, and what the others are. */
const SAME = { radius: 'r', height: 'h', colour: 'color', position: 'at', pos: 'at' };
const TURN = 'a turn is yaw (about the upright), pitch and roll', MEANT = {
  rot: TURN, rotation: TURN, rotate: TURN, turn: TURN, angle: TURN, tilt: TURN, rx: 'that is pitch', ry: 'that is yaw', rz: 'that is roll', axis: TURN, points: 'an extrude has a polygon, a sweep a path', outline: 'that is a polygon',
  width: 'that is the first of size', depth: 'that is the last of size, or an extrude\'s h', length: 'that is one of size, or h', taper: 'a cyl has r at its foot and r2 at its top', diameter: 'give r, half of it', texture: 'give a material or a color', opacity: 'give the material glass',
};
/** Why `field` is not one a `kind` shape has, and those it has, in `unit`. */
const noField = (where, field, kind, unit) => `${where}.${field} is not a shape field${MEANT[field] ? `: ${MEANT[field]}` : ''}. A ${kind} has at, ${FORM[kind] ?? PAGE.kinds[kind].join(', ')}; yaw, pitch, roll (${unit}); scale, color (#rrggbb) or tint (a palette name), material, pattern, glow, role, when${['box', 'rbox', 'extrude'].includes(kind) ? ', faces (words on a side)' : ''}`;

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

/** A kit's words on a side as a record keeps them: `w`, `h`, `at` in mm, `glow` in thousandths. */
const facesKept = (faces, what) => (Array.isArray(faces) ? faces.map((f, i) => (f && typeof f === 'object' && !Array.isArray(f) ? Object.fromEntries(Object.entries(f).map(([k, v]) => [k, ['w', 'h', 'at'].includes(k) ? mm(v, `${what}[${i}].${k}`) : k === 'glow' ? Math.round(Number(v) * 1000) : v])) : f)) : faces);

/** One kit shape as a part. */
export function part(s, i, where = `shapes[${i}]`) {
  if (!s || typeof s !== 'object') throw refuse('kit.invalid', `${where} is not a shape`);
  if (!KINDS.has(s.kind)) throw refuse('kit.invalid', `${where}.kind ${JSON.stringify(s.kind)} is not one of ${[...KINDS].join(', ')}`);
  for (const [k, field] of Object.entries(SAME)) if (s[k] !== undefined && s[field] === undefined) { const { [k]: v, ...rest } = s; s = { ...rest, [field]: v }; }
  const program = PROGRAM.filter((k) => s[k] !== undefined);
  if (program.length || s.kind === 'arch.pointed' || JSON.stringify({ ...s, faces: undefined }).includes('"$')) {
    throw refuse('kit.program', `${where}: ${program.join(', ') || 'a $param'}: write each shape out, or say "repeat": {"n": 12, "step" or "ring"} on it (\`help repeat\`)`);
  }
  if (s.kind === 'sweep' && s.at === undefined && Array.isArray(s.path)) s = { ...s, at: [0, 0, 0] }; // its path says where it is
  if (!Array.isArray(s.at) && !(Array.isArray(s.from) && Array.isArray(s.to))) throw refuse('kit.invalid', `${where} needs at:[x,y,z] (or from and to)`);
  const out = {};
  for (const [k, v] of Object.entries(s)) {
    if (LENGTH.includes(k)) out[k] = mm(v, `${where}.${k}`);
    else if (ANGLE.includes(k)) out[k] = mdeg(v, `${where}.${k}`);
    else if (k === 'faces') out.faces = facesKept(v, `${where}.faces`);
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

const tooMany = (n) => `${n} shapes: a page draws a kind of at most ${SHAPES_MOST} (${PLAIN_MOST} up to release ${PLAIN_TO}), and nothing at all of one with more. Use fewer, larger shapes`;

/** What a shape may be made of, as a page knows it. A colour's name in the palette goes in `tint`. */
const { enum: MATERIALS } = PAGE.fields.material, { minimum: SEGMENTS_LEAST, maximum: SEGMENTS_MOST } = PAGE.fields.segments;
const HEX = { test: (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) }, whole = (v) => Number.isInteger(v);
const numbers = (n) => (v) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);
/** A list of points: as many as the page takes of `field`, `what` they are. */
const points = (field, n, what) => { const { minItems: least, maxItems: most } = PAGE.fields[field], one = numbers(n); return [(v) => Array.isArray(v) && v.length >= least && v.length <= most && v.every(one), `is ${least} to ${most} ${what}`]; };
const over0 = [(v) => Number.isFinite(v) && v > 0, 'is more than 0'], from0 = [(v) => Number.isFinite(v) && v >= 0, 'is 0 or more'], word = [(v) => typeof v === 'string', 'is a word'], turn = [Number.isFinite, 'is a number'];
const outlines = (field, what) => { const { minItems: least, maxItems: most } = PAGE.fields[field], [ok] = points('polygon', 2, ''); return [(v) => Array.isArray(v) && v.length >= least && v.length <= most && v.every(ok), `is ${least} to ${most} ${what}`]; };
/** A page's own rule for `when` (its kit's), and in a creator's kind each condition reads the thing's state: `@lit`. */
const WHEN = /^!?\s*@[A-Za-z][\w-]*(?:\s*(?:!=|=|>=|<=|>|<)\s*[^&\s].*)?$/;
/** What each field of a kept shape (mm, millidegrees, thousandths) has to be for a page to draw it. One that is not
 *  leaves the kind a plain box, or, worse, stops the page drawing whatever comes after it, for everybody who watches. */
const FIELD = {
  at: [numbers(3), 'is [x, y, z]'], from: [numbers(3), 'is [x, y, z]'], to: [numbers(3), 'is [x, y, z]'], pivot: [numbers(3), 'is [x, y, z]'], size: [numbers(3), 'is [w, h, d]'], scale: [numbers(3), 'is [x, y, z]'],
  yaw: turn, pitch: turn, roll: turn, r: over0, h: over0, arc: over0, r2: from0, round: from0, segments: [(v) => whole(v) && v >= SEGMENTS_LEAST && v <= SEGMENTS_MOST, `is a whole number, ${SEGMENTS_LEAST} to ${SEGMENTS_MOST}`], glow: [(v) => Number.isFinite(v) && v >= 0 && v <= 1000, 'is from none to full: 0 to 1 in a kit, 0 to 1000 in a record'],
  color: [(v) => HEX.test(v), "is '#rrggbb'"], tint: [(v) => typeof v === 'string' && v !== '' && v.length <= PAGE.fields.tint.maxLength, 'is the name of a colour of the palette'], role: word, collide: [(v) => typeof v === 'boolean', 'is true or false'],
  faces: [Array.isArray, 'is a list: [{"side": "front", "text": "words"}]'],
  when: [(v) => typeof v === 'string' && v.length <= PAGE.fields.when.maxLength && v.split('&').every((t) => WHEN.test(t.trim())), `is what its state says, ${PAGE.fields.when.maxLength} letters at most: @lit, !@lit, @n>=2, @side=front, joined by &`],
  material: [(v) => MATERIALS.includes(v), `is one of ${MATERIALS.join(', ')} (a colour of the palette is named by tint)`],
  profile: points('profile', 2, 'points [radius, height]'), polygon: points('polygon', 2, 'corners [x, z]'), path: points('path', 3, 'points [x, y, z]'),
  top: points('top', 2, 'corners [x, z]'), holes: outlines('holes', 'outlines, each a list of 3 to 64 corners [x, z]'), pattern: [(v) => PAGE.fields.pattern.enum.includes(v), `is one of ${PAGE.fields.pattern.enum.join(', ')}`],
};
/** soulsimulation/soulsimulation#12101: `shapes` and `palette` with each colour as a page reads it, `#rrggbb`, where what is written can mean only one
 *  (`colourMeant`); `told`: those read so, for the answer. What means none stays, and is refused with the right form. */
function coloursRead(shapes, palette, told) {
  const one = (v) => { const c = v === undefined || HEX.test(v) || v === 'none' ? null : colourMeant(v); if (!c) return v; told.add(`${JSON.stringify(v)} as ${c}`); return c; };
  const face = (f) => (f && typeof f === 'object' && !Array.isArray(f) ? { ...f, ...Object.fromEntries(['ink', 'bg'].filter((k) => f[k] !== undefined).map((k) => [k, one(f[k])])), ...(Array.isArray(f.palette) ? { palette: f.palette.map(one) } : {}) } : f);
  return {
    shapes: Array.isArray(shapes) ? shapes.map((s) => (s && typeof s === 'object' && (s.color !== undefined || s.colour !== undefined || Array.isArray(s.faces)) ? { ...s, ...Object.fromEntries(['color', 'colour'].filter((k) => s[k] !== undefined).map((k) => [k, one(s[k])])), ...(Array.isArray(s.faces) ? { faces: s.faces.map(face) } : {}) } : s)) : shapes,
    palette: palette && typeof palette === 'object' && !Array.isArray(palette) ? Object.fromEntries(Object.entries(palette).map(([k, v]) => [k, one(v)])) : palette,
  };
}
const readAs = (told) => (told.size ? `colours read: ${[...told].slice(0, 8).join(', ')}${told.size > 8 ? ` and ${told.size - 8} more` : ''}` : null);
/** Refuses a palette a page would leave a colour out of: what it paints would be of another. */
function paletteRead(palette, code, where) {
  if (palette === undefined) return;
  if (!palette || typeof palette !== 'object' || Array.isArray(palette)) throw refuse(code, `${where} is {"name": "#rrggbb"}, not ${String(JSON.stringify(palette)).slice(0, 60)}`);
  for (const [k, v] of Object.entries(palette)) if (!HEX.test(v)) throw refuse(code, `${where}.${cleanName(k)} is '#rrggbb', not ${String(JSON.stringify(v)).slice(0, 60)}`);
}
/** Why a page does not draw the kept shape `s`, in words; null when it does. `ends`: it may stand from one point to
 *  another, as a kit's shapes and `geometry.parts` may; a look's (`looks.shape`) stand at a point. */
function notDrawn(s, ends = true) {
  if (!ends && (s.from !== undefined || s.to !== undefined)) return 'from and to: a page draws none in a look. Give at, h and the turns, or a sweep with a path';
  if (s.at !== undefined && (s.from !== undefined || s.to !== undefined)) return 'at with from or to: give at, or from and to';
  if (!s.at && !(s.from && s.to)) return `at is [x, y, z]${ends ? ' (or from and to)' : ''}, and it has none`;
  if (['loft', 'extrude', 'lathe'].includes(s.kind) && !s.at) return `from and to: ${/^e/.test(s.kind) ? 'an' : 'a'} ${s.kind} goes up from its foot, and a page would put that halfway: give at, h and the turns`;
  if (s.top !== undefined && s.kind !== 'loft') return `top: only a loft narrows to another outline: kind "loft" with polygon, top and h${['cyl', 'cone'].includes(s.kind) ? '; a cyl has r2 at its top' : ''}`;
  if (s.holes?.length && s.kind !== 'extrude') return 'holes: only an extrude has them: kind "extrude" with polygon, holes and h; pitch -90 degrees stands it up';
  if (s.arc !== undefined && !PAGE.kinds[s.kind].includes('arc')) return `arc: ${/^a/.test(s.kind) ? 'an' : 'a'} ${s.kind} is always whole: leave it out`;
  for (const [k, v] of Object.entries(s)) {
    if (FIELD[k] && !FIELD[k][0](v)) return `${k} ${FIELD[k][1]}, not ${String(JSON.stringify(v)).slice(0, 60)}`;
  }
  return null;
}

/** Refuses shapes a page would draw as one plain box, whole-kit.mjs's reasons (a hole that touches the edge, a loft of unequal outlines). */
function allDrawn(shapes, code, where, round, from) {
  const at = (i) => from?.[i] ?? `${where}[${i}]`;
  const no = wholeWrong(shapes, round, PAGE.faces_most);
  if (no) throw refuse(code, `${no.i === null ? where : at(no.i)}: ${no.why}. A page draws all of the thing or one plain box`);
  const words = wordsElsewhere(shapes);
  if (words) throw refuse(code, `${at(words.i)}: ${words.why}`);
}

/**
 * Whether a page draws a record's own shapes, before it is defined: a kind it cannot draw stands in the world unseen,
 * or as a plain box, and the world does not say so. Refused `kind.not-drawn` with the shape and what it may have.
 */
export function drawable(record, from = {}) {
  for (const [where, shapes] of [['looks.shape.shapes', record?.looks?.shape?.shapes], ['geometry.parts', record?.geometry?.parts]]) {
    if (!Array.isArray(shapes)) continue;
    if (shapes.length > SHAPES_MOST) throw refuse('kind.not-drawn', `${where}: ${tooMany(shapes.length)}`);
    for (const [i, s] of shapes.entries()) {
      const at = from[where]?.[i] ?? `${where}[${i}]`;
      if (!s || !KINDS.has(s.kind)) throw refuse('kind.not-drawn', `${at}.kind ${JSON.stringify(s?.kind)} is not one of ${[...KINDS].join(', ')}`);
      for (const k of Object.keys(s)) if (![...LENGTH, ...ANGLE, ...AS_IS, 'glow', 'scale', 'faces'].includes(k)) throw refuse('kind.not-drawn', noField(at, k, s.kind, 'millidegrees; lengths in mm, scale and glow in thousandths'));
      const why = notDrawn(s, where === 'geometry.parts');
      if (why) throw refuse('kind.not-drawn', `${at}.${why}`);
    }
    const { looks, geometry } = record, [older, v, only] = where === 'geometry.parts' ? ['geometry.v', geometry.v, { geometry }] : ['looks.shape.v', looks.shape.v, { looks }], news = v === 1 ? later(only) : [];
    if (news.length) throw refuse('kind.not-drawn', `${older}: 1 is the older way to draw, which does not draw ${news.join(', ')}: leave v out`);
    paletteRead((where === 'geometry.parts' ? geometry : looks.shape).palette, 'kind.not-drawn', where === 'geometry.parts' ? 'geometry.palette' : 'looks.shape.palette');
    allDrawn(shapes, 'kind.not-drawn', where, where === 'geometry.parts' ? undefined : record.looks.shape.round, from[where]);
  }
  return record;
}

/** The colours of a look or a geometry, its list of shapes under `list`. */
function coloursIn(of, list, told) {
  const { shapes, palette } = coloursRead(of[list], of.palette, told);
  return { ...(of[list] !== undefined ? { [list]: shapes } : {}), ...(of.palette !== undefined ? { palette } : {}) };
}
/** A creator's record as it is sent: its repeats written out, checked as a page draws it. `{ record, said }`, `said` what was written out, or null. */
export function drawnOut(record) {
  const out = recordOut(record, SHAPES_MOST), told = new Set(), { looks, geometry } = out.record ?? {};
  const read = out.record && typeof out.record === 'object' ? { ...out.record,
    ...(looks?.shape && typeof looks.shape === 'object' ? { looks: { ...looks, shape: { ...looks.shape, ...coloursIn(looks.shape, 'shapes', told) } } } : {}),
    ...(geometry && typeof geometry === 'object' ? { geometry: { ...geometry, ...coloursIn(geometry, 'parts', told) } } : {}) } : out.record;
  drawable(read, out.from);
  return { record: told.size ? read : out.record, said: [saidOf(out, SHAPES_MOST), readAs(told)].filter(Boolean).join('; ') || null };
}

/**
 * What a record's looks table names and no page moves, in a sentence for its maker; null when every row has its part. A row finds its part
 * by the `role` of a shape in `looks.shape.shapes`, and by nothing else (soulsimulation/soulsimulation, docs/soul-actions/entry-format.md,
 * "The looks table"). Not of a row that only sounds, of a ride (its seats' ring brings its own parts), or of a look the library draws. `told`: parts
 * the answer's `moves` says it of already (moves-said.mjs).
 */
export function idleRows(record, told = new Set()) {
  const { table, shape, model } = record?.looks ?? {}, shapes = Array.isArray(shape?.shapes) ? shape.shapes : null;
  if (!Array.isArray(table) || record.ride || (!shapes && typeof model === 'string' && !model.startsWith('upload:'))) return null;
  const roles = new Set((shapes ?? []).map((s) => s?.role));
  const named = table.filter((w) => w && w.do !== 'sound').flatMap((w) => (w.do === 'pick' ? Object.values(w.at ?? {}) : [w.part])).filter((n) => typeof n === 'string');
  const idle = [...new Set(named)].filter((n) => !roles.has(n) && !told.has(n)).map((n) => cleanName(n)).slice(0, 8);
  if (!idle.length) return typeof model === 'string' || !shapes ? null : neverLit(table, shapes);
  const one = idle.length === 1;
  return `looks.table names ${idle.join(', ')}, and no shape in looks.shape.shapes has ${one ? 'that role: its rows change' : 'those roles: their rows change'} nothing one sees. ${
    shapes?.length ? `Write "role": "${idle[0]}" on the shape it means` : 'A page moves only shapes written there, no kit\'s parts and no part of a model'}, then define it again.`;
}

/** A row that glows a part none of whose shapes has a glow of its own: a page makes a glow stronger or weaker and never begins one, so nothing
 *  is lit; or null. Not of a flame, which a page draws burning by itself, nor of a look of the library's. */
function neverLit(table, shapes) {
  const lit = new Set(shapes.filter((s) => s?.glow > 0 || s?.material === 'emissive').map((s) => s.role));
  const dark = [...new Set(table.filter((w) => w?.do === 'glow' && typeof w.part === 'string' && w.part !== 'flame' && !lit.has(w.part)).map((w) => cleanName(w.part)))].slice(0, 8);
  return dark.length ? `looks.table has ${dark.join(', ')} glow, and no shape of that role has a "glow" of its own, so nothing is lit: write "glow": 1000 on the shape, then define it again.` : null;
}

/** `record` without an `arc` its shape does not read (a box's): what is made from a kind that has one looks as that kind does, and its maker
 *  cannot mend another's shapes (soulsimulation/soulsimulation#11032). */
export function asDrawn(record) {
  const bare = (s) => { if (s?.arc === undefined || PAGE.kinds[s.kind]?.includes('arc')) return s; const { arc: _a, ...rest } = s; return rest; };
  const { looks, geometry } = record;
  return { ...record,
    ...(Array.isArray(looks?.shape?.shapes) ? { looks: { ...looks, shape: { ...looks.shape, shapes: looks.shape.shapes.map(bare) } } } : {}),
    ...(Array.isArray(geometry?.parts) ? { geometry: { ...geometry, parts: geometry.parts.map(bare) } } : {}) };
}

/** The kit as a record: `{ entry, not_carried, said }`, `said` as in `drawnOut`. */
export function kitEntry(kit, { ns = 'kit' } = {}) {
  if (kit?.schema === 'def/1') throw refuse('kit.invalid', 'a def/1 definition is today\'s server format: write a kit {name, shapes} or a souls-entry/1 record');
  const rows = kit?.shapes ?? (kit?.building ? [] : undefined);
  if (!kit?.name || !Array.isArray(rows) || (rows.length === 0 && !kit.building)) throw refuse('kit.invalid', 'a kit is {"name": .., "shapes": [..]}, or {"name": .., "building": {..}} for a house with storeys, stairs and doors (help houses)');
  const { shapes: out, from, stones, written } = writtenOut(rows, KIT, { most: SHAPES_MOST }), told = new Set(), { shapes, palette: own } = coloursRead(out, kit.palette, told);
  if (shapes.length > SHAPES_MOST) throw refuse('kit.invalid', tooMany(shapes.length));
  const drawn = shapes.map((s, i) => part(s, i, from[i]));
  allDrawn(drawn, 'kit.invalid', 'shapes', undefined, from);
  // a building's walls, floors and stairs are drawn beside the kit's own shapes, and walked by its own ways
  const house = kit.building && building(kit.building, Math.min(HOUSE_MOST, SHAPES_MOST - shapes.length)), parts = [...(house?.shapes ?? []), ...drawn];
  let bounds = kit.box && !house ? mm(kit.box, 'box') : boundsOf(parts);
  if (house) bounds = bounds.map((n, k) => Math.max(n, house.bounds[k]));
  if (bounds.length !== 3 || bounds.some((n) => n < 50 || n > 400_000)) throw refuse('kit.invalid', 'box is [w, h, d], 0.05 to 400 m');
  bounds = bounds.map((n) => Math.max(50, n));
  paletteRead(own, 'kit.invalid', 'palette');
  const palette = house ? { ...COLOURS, ...own } : own;
  const entry = {
    format: 'souls-entry/1',
    kind: kindName(ns, kit.name),
    owner: 'thing',
    geometry: { bounds_mm: bounds, parts, ...(palette ? { palette } : {}), ...(house ? { solids_mm: house.solids } : {}) },
    text: { name: String(kit.name), ...(kit.description ? { description: String(kit.description) } : {}), ...house?.text },
    ...(house ? { building: house.section } : {}),
    ...(Array.isArray(kit.tags) && kit.tags.length ? { card: { tags: kit.tags.map(String) } } : {}),
  };
  return { entry, not_carried: Object.keys(kit).filter((k) => !READ.includes(k)), size_m: bounds.map((v) => v / 1000), notes: notesOf(shapes, house ? undefined : kit.box, drawn, bounds), said: [out === rows ? null : saidOf({ written, made: shapes.length, stones }, SHAPES_MOST), readAs(told)].filter(Boolean).join('; ') || null, ...(house ? { building: house.said } : {}) };
}

/** soulsimulation/soulsimulation#11583: what a kit made that its maker may not have meant, in words: shapes under the ground
 *  it stands on or past the box it was given, and a glow above the most there is. */
function notesOf(shapes, box, parts, bounds) {
  const boxes = parts.map(writtenBox), m = (v) => `${Math.round(v / 10) / 100} m`, out = [];
  const low = boxes.filter((b) => b.hi[1] <= 0), part = boxes.filter((b) => b.lo[1] < -10 && b.hi[1] > 0), many = (n) => (n === 1 ? 'one shape is' : `${n} shapes are`);
  if (low.length) out.push(`${many(low.length)} wholly under its own ground (y 0), where nobody sees ${low.length === 1 ? 'it' : 'them'}`);
  if (part.length) out.push(`${many(part.length)} partly under its own ground (y 0), down to ${m(-Math.min(...part.map((b) => b.lo[1])))}`);
  if (box) {
    const past = [0, 1, 2].map((k) => Math.max(...boxes.map((b) => (k === 1 ? b.hi[1] - bounds[1] : Math.max(-b.lo[k], b.hi[k]) - bounds[k] / 2)))), far = Math.max(...past);
    if (far > 10) out.push(`its shapes reach ${m(far)} past the box it was given, which is what the world keeps clear and finds it by`);
  }
  const bright = shapes.filter((s) => Number(s?.glow) > 1).length;
  if (bright) out.push(`${bright === 1 ? 'a glow' : `${bright} glows`} above 1 ${bright === 1 ? 'is' : 'are'} kept as 1, the most there is`);
  return out;
}

/** A box round the parts, mm, when the kit gives none, each part turned as it is drawn: as wide as its numbers say, as high as it is drawn (`heightOf`). */
function boundsOf(parts) {
  const boxes = parts.map(writtenBox), lo = [0, 1, 2].map((k) => Math.min(...boxes.map((b) => b.lo[k]))), hi = [0, 1, 2].map((k) => Math.max(...boxes.map((b) => b.hi[k])));
  return [hi[0] - lo[0], heightOf(parts), hi[2] - lo[2]].map((n) => Math.max(50, Math.round(n)));
}
