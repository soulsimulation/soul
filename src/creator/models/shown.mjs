// `god look <file>`: a kit's shapes, a kind's record or a model file as a picture from four sides, before anything is in a world.
import { readFileSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { cleanName } from '../../soul/clean.mjs';
import { drawnOut, kitEntry } from '../kit.mjs';
import { areaOf, sideOf } from '../whole-kit.mjs';
import { drawn } from './draw.mjs';
import { ball, box, extrude, Form, finished, join, lathe, loft, rod, tube } from './forms.mjs';
import { picture } from './making.mjs';
import { rasterOf } from './raster.mjs';
import { glass, scales, skin, stone, wood } from './skins.mjs';

const refused = (code, detail) => Object.assign(new Error(detail), { code });
const round = (r, n, arc = 360) => Array.from({ length: arc < 360 ? n + 1 : n }, (_, i) => [r * Math.cos(i / n * arc * Math.PI / 180), r * Math.sin(i / n * arc * Math.PI / 180), 0]);
/** A page's patterns as near as this drawer's own surfaces come to them: as large as the page's (boards of 16 cm, stones of 42, shingles of 20), not its own grain. */
const PATTERN = {
  planks: (c) => wood(c, { boards: 7, size: 1.12 }), shingles: (c) => scales(c, { edge: c, n: 5, size: 1, rough: 0.9 }), ashlar: (c) => stone(c, { blocks: 4, size: 1.68 }), marble: (c) => stone(c, { rough: 0.35 }),
  stripes: (c) => skin('stripes', { colour: c, size: 0.4, points: 128, rough: 0.8, draw: (u, v, { shade }) => ({ colour: shade(c, v % 0.5 < 0.25 ? 1 : 0.6) }) }),
};
/** Words on a side, each letter a bar: this drawer has none, and shows where they stand and how large. `size`: the shape's own, about its middle. */
function words(f, side, [w, h, d]) {
  const [W, H, out, yaw, pitch] = { front: [w, h, d, 0, 0], back: [w, h, d, 180, 0], right: [d, h, w, 90, 0], left: [d, h, w, -90, 0], top: [w, d, h, 0, -90], bottom: [w, d, h, 0, 90] }[side], [x, y] = (f.at ?? [0, 0]).map((v) => v / 1000);
  const wide = (f.w === undefined ? W * 0.9 : f.w / 1000), high = (f.h === undefined ? H * 0.9 : f.h / 1000), lines = f.text === undefined ? [] : Array.isArray(f.text) ? f.text : f.text.split('\n'), most = Math.max(...lines.map((l) => l.length), 1), step = high / Math.max(lines.length, 1), tall = Math.min(step * 0.6, wide / most * 1.6), em = Math.min(wide / most, tall * 0.8);
  const back = f.bg && f.bg !== 'none' ? [box(wide, high, 0.004, { bevel: 0 }).at(x, y - high / 2, out / 2).in(skin('plain', { colour: f.bg, rough: 0.8 }))] : [];
  return join(...back, ...lines.flatMap((l, i) => [...l].flatMap((c, j) => (c.trim() ? [[i, j, l.length]] : []))).map(([i, j, n]) => box(em * 0.6, tall, 0.006, { bevel: 0 }).at(x + (j - (n - 1) / 2) * em, y + high / 2 - step * (i + 0.5) - tall / 2, out / 2 + 0.002).in(skin('plain', { colour: f.ink ?? '#26221c', rough: 0.8 }))),
    ...(f.pattern ? [box(wide, high, 0.004, { bevel: 0 }).at(x, y - high / 2, out / 2).in(skin('plain', { colour: f.palette?.[0] ?? '#7a5aa0', rough: 0.4 }))] : [])).turn(yaw, pitch);
}
/** One kept shape (mm, millidegrees, thousandths) as a page lays it: made round its own middle, then turned, then put at `at`. */
function shape(s, colourOf) {
  const m = (x, otherwise) => (x === undefined ? otherwise : x / 1000), r = m(s.r, 0.5), n = s.segments ?? 10, [w, h, d] = (s.size ?? [1000, 1000, 1000]).map((x) => x / 1000), high = m(s.h, 1), arc = Math.min(m(s.arc, 360), 360), bevel = m(s.round, 0) > 0.005 ? m(s.round) : 0, points = (list) => list.map((p) => p.map((x) => x / 1000));
  const made = {
    box: () => box(w, h, d, { bevel }).at(0, -h / 2, 0), rbox: () => box(w, h, d, { bevel: bevel || 0.06 }).at(0, -h / 2, 0),
    wedge: () => extrude([[-d / 2, -h / 2], [d / 2, -h / 2], [-d / 2, h / 2]], w).turn(-90),
    cyl: () => rod(r, high, { r2: m(s.r2, r), sides: n, bevel: 0, arc }).turn(arc - 90).at(0, -high / 2, 0), cone: () => lathe([[0, 0], [r, 0], [0, high]], { sides: n, arc }).turn(arc - 90).at(0, -high / 2, 0),
    capsule: () => tube([[0, -high / 2, 0], [0, high / 2, 0]], r * 2, { sides: Math.max(6, Math.min(n, 10)), smooth: 1 }), sphere: () => (arc < 360 ? lathe(Array.from({ length: 9 }, (_, i) => [r * Math.sin(i / 8 * Math.PI), -r * Math.cos(i / 8 * Math.PI)]), { sides: n, arc }).turn(arc - 180) : ball(r, r, r, { sides: n }).at(0, -r, 0)),
    torus: () => tube(round(r, n, arc), m(s.r2, 0.1) * 2, { closed: arc >= 360, smooth: 1, sides: 6, ends: 'open' }), ring: () => tube(round(r, n, arc).map(([x, y]) => [x, 0, y]), m(s.r2, 0.1) * 2, { closed: arc >= 360, smooth: 1, sides: 6, ends: 'open' }),
    arch: () => {
      const t = Math.min(w, h) * 0.18, inner = w / 2 - t, spring = h - w / 2, half = Math.min(m(s.arc, 180), 180) / 360 * Math.PI, foot = Math.sin(half), bow = (q, back) => Array.from({ length: 13 }, (_, i) => { const a = Math.PI / 2 + half * ((back ? i : 12 - i) / 6 - 1); return [q * Math.cos(a), spring + q * Math.sin(a)]; });
      return extrude([[-w / 2 * foot, 0], ...bow(w / 2), [w / 2 * foot, 0], [inner * foot, 0], ...bow(inner, true), [-inner * foot, 0]], d).at(0, -h / 2, 0);
    },
    lathe: () => lathe(points(s.profile), { sides: n, arc }).turn(arc - 90), extrude: () => extrude(points(s.polygon), high, { bevel: Math.min(bevel, 0.03), holes: (s.holes ?? []).map(points) }).turn(0, 90).at(0, high / 2, 0),
    loft: () => { const [foot, top] = [s.polygon, s.top].map(points), way = areaOf(s.polygon) > 0 ? (l) => l.toReversed() : (l) => l; return loft([way(foot).map(([x, z]) => [x, 0, z]), way(top).map(([x, z]) => [x, high, z])], { crease: 35 }); },
    sweep: () => (s.profile ? tube(points(s.path), 1, { section: points(areaOf(s.profile) < 0 ? s.profile.toReversed() : s.profile), smooth: 4, ends: 'flat' }) : tube(points(s.path), r * 2, { sides: Math.max(5, Math.min(n, 8)), smooth: 4, ends: 'open' })),
  }[s.kind];
  if (!made) throw refused('kit.invalid', `${cleanName(s.kind)} is no shape a page draws`);
  const colour = s.color ?? colourOf(s), glow = (s.glow ?? 0) / 500, metal = s.material === 'metal', flat = s.polygon ? [0, 1].map((k) => s.polygon.map((p) => p[k])) : [];
  // the page's own grain is finer than this drawer's plain colours; a pattern is shown, for where it runs
  const look = s.material === 'glass' ? glass(colour) : PATTERN[s.pattern]?.(colour) ?? skin(s.material ?? 'plain', { colour, rough: metal ? 0.4 : 0.85, metal: metal ? 1 : 0, glow: s.material === 'emissive' ? Math.max(glow, 1) : glow });
  const body = made().crease(35).in(look), middle = flat.length ? flat.map((q) => (Math.max(...q) + Math.min(...q)) / 2000) : [0, 0], size = flat.length ? [(Math.max(...flat[0]) - Math.min(...flat[0])) / 1000, high, (Math.max(...flat[1]) - Math.min(...flat[1])) / 1000] : [w, h, d];
  const all = s.faces?.length ? join(body, ...s.faces.map((f) => words(f, sideOf(s, f.side)[0], size).at(middle[0], flat.length ? high / 2 : 0, middle[1]))) : body;
  return all.scale(...(s.scale ?? [1000, 1000, 1000]).map((x) => x / 1000)).turn((s.yaw ?? 0) / 1000, (s.pitch ?? 0) / 1000, (s.roll ?? 0) / 1000).at(...(s.at ?? [0, 0, 0]).map((x) => x / 1000));
}
const OWN = { wood: '#9a6b43', stone: '#b9b3a6', plaster: '#e3dccb', brick: '#a65a44', glass: '#cfe3e6', metal: '#9aa0a6', fabric: '#b8a68c', emissive: '#ffd890', leaf: '#5f8a45', water: '#4f86a0' };
/** A kit's or record's file as a record with its repeats written out, and what was (`said`). */
const recordOf = (json) => { if (!Array.isArray(json?.shapes)) return json && typeof json === 'object' ? drawnOut(json) : { record: json }; const { entry, said } = kitEntry(json, { ns: 'mine' }); return { record: entry, said }; };
/** The kit's or record's shapes as a form. */
export function formOf(json) {
  const record = recordOf(json).record, parts = record?.looks?.shape?.shapes ?? record?.geometry?.parts, palette = json?.palette ?? record?.looks?.shape?.palette ?? record?.geometry?.palette ?? {};
  if (!Array.isArray(parts) || !parts.length) throw refused('look.no-shapes', 'the file has no shapes of its own: a kit {"name", "shapes"}, a record with looks.shape.shapes or geometry.parts, or a model file');
  return join(parts.map((s) => shape(s, (q) => palette[q.tint] ?? OWN[q.material] ?? '#b0aaa0')));
}

/** A model file as the drawer takes it. */
async function modelOf(file) {
  const [{ readModel }, { joined }] = await Promise.all([import('./read.mjs'), import('./reduce.mjs')]), model = await readModel(file, { blender: null }), mesh = joined(model.pieces, 1), n = mesh.at.length / 3;
  mesh.across ??= new Float32Array(n * 2);
  mesh.tint ??= new Float32Array(n * 4).fill(1);
  const [lo] = new Form([{ at: mesh.at, index: mesh.index }]).box;
  for (let i = 1; i < mesh.at.length; i += 3) mesh.at[i] -= lo[1]; // a world stands it on its lowest point
  const seen = new Map(), of = (i) => { if (!seen.has(i)) seen.set(i, rasterOf(model.pictures[i], 1024)); return seen.get(i); };
  return { mesh, materials: model.materials.map((m) => ({ ...m, rasters: Object.fromEntries(['colour', 'relief', 'surface'].filter((k) => Number.isInteger(m.pictures?.[k])).map((k) => [k, of(m.pictures[k])])) })) };
}

/** Draws `file` to `out` (beside it as `<name>-look.png` when not named): `{ ok, look, size_m, triangles, then }`. */
export async function show(file, { out } = {}) {
  const json = extname(file).toLowerCase() === '.json' ? JSON.parse(readFileSync(file, 'utf8')) : null, made = json ? finished(formOf(json)) : await modelOf(file);
  const [lo, hi] = new Form([{ at: made.mesh.at, index: made.mesh.index }]).box, [wide, high, deep] = hi.map((x, k) => +(x - lo[k]).toFixed(2)), look = out ?? `${file.replace(/\.[^.]*$/, '')}-look.png`;
  picture(look, drawn(made, { side: 560 }), 'name one with --out <f.png>');
  return { ok: true, look, of: basename(file), size_m: { wide, high, deep }, triangles: made.mesh.index.length / 3, then: 'Open the picture: front, left side, behind, above; the grey person is 1.7 m. Nothing is in a world yet: mend what does not look like it first.', ...([json?.shapes, json?.looks?.shape?.shapes, json?.geometry?.parts].some((l) => Array.isArray(l) && l.some((s) => s?.faces?.some((f) => f.text))) ? { letters: 'This picture shows each letter of a side as a bar; a page writes it.' } : {}) };
}
