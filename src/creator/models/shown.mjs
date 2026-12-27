// `god look <file>`: a kit's shapes, a kind's record or a model file as a picture from four sides, before anything is in a world.
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { cleanName } from '../../soul/clean.mjs';
import { kitEntry } from '../kit.mjs';
import { drawn } from './draw.mjs';
import { ball, box, extrude, Form, finished, join, lathe, rod, tube } from './forms.mjs';
import { writePng } from './png.mjs';
import { rasterOf } from './raster.mjs';
import { glass, skin } from './skins.mjs';

const refused = (code, detail) => Object.assign(new Error(detail), { code });
const round = (r, n, z = 0) => Array.from({ length: n }, (_, i) => [r * Math.cos(i / n * 2 * Math.PI), r * Math.sin(i / n * 2 * Math.PI), z]);
/** One kept shape (mm, millidegrees, thousandths) as a page lays it: made round its own middle, then turned, then put at `at`. */
function shape(s, colourOf) {
  const m = (x, otherwise) => (x === undefined ? otherwise : x / 1000), r = m(s.r, 0.5), n = s.segments ?? 10, [w, h, d] = (s.size ?? [1000, 1000, 1000]).map((x) => x / 1000), high = m(s.h, 1), bevel = m(s.round, 0) > 0.005 ? m(s.round) : 0, points = (list) => list.map((p) => p.map((x) => x / 1000));
  const made = {
    box: () => box(w, h, d, { bevel }).at(0, -h / 2, 0), rbox: () => box(w, h, d, { bevel: bevel || 0.06 }).at(0, -h / 2, 0),
    wedge: () => extrude([[-d / 2, -h / 2], [d / 2, -h / 2], [-d / 2, h / 2]], w).turn(-90),
    cyl: () => rod(r, high, { r2: m(s.r2, r), sides: n, bevel: 0 }).at(0, -high / 2, 0), cone: () => lathe([[0, 0], [r, 0], [0, high]], { sides: n }).at(0, -high / 2, 0),
    capsule: () => tube([[0, -high / 2, 0], [0, high / 2, 0]], r * 2, { sides: Math.max(6, Math.min(n, 10)), smooth: 1 }), sphere: () => ball(r, r, r, { sides: n }).at(0, -r, 0),
    torus: () => tube(round(r, n), m(s.r2, 0.1) * 2, { closed: true, smooth: 1, sides: 6 }), ring: () => tube(round(r, n).map(([x, y]) => [x, 0, y]), m(s.r2, 0.1) * 2, { closed: true, smooth: 1, sides: 6 }),
    arch: () => {
      const t = Math.min(w, h) * 0.18, inner = w / 2 - t, spring = h - w / 2, bow = (q, back) => Array.from({ length: 13 }, (_, i) => { const a = Math.PI * (back ? i : 12 - i) / 12; return [q * Math.cos(a), spring + q * Math.sin(a)]; });
      return extrude([[-w / 2, 0], ...bow(w / 2), [w / 2, 0], [inner, 0], ...bow(inner, true), [-inner, 0]], d).at(0, -h / 2, 0);
    },
    lathe: () => lathe(points(s.profile), { sides: n }), extrude: () => extrude(points(s.polygon), high, { bevel: Math.min(bevel, 0.03) }).turn(0, 90).at(0, high / 2, 0),
    sweep: () => tube(points(s.path), r * 2, { sides: Math.max(5, Math.min(n, 8)), smooth: 4, ends: 'open' }),
  }[s.kind];
  if (!made) throw refused('kit.invalid', `${cleanName(s.kind)} is no shape a page draws`);
  const turned = made().scale(...(s.scale ?? [1000, 1000, 1000]).map((x) => x / 1000)).turn((s.yaw ?? 0) / 1000, (s.pitch ?? 0) / 1000, (s.roll ?? 0) / 1000), colour = s.color ?? colourOf(s), glow = (s.glow ?? 0) / 500;
  // the page draws a kit's shapes in plain colours: so does this
  return turned.at(...(s.at ?? [0, 0, 0]).map((x) => x / 1000)).crease(35).in(s.material === 'glass' ? glass(colour) : skin(s.material ?? 'plain', { colour, rough: s.material === 'metal' ? 0.4 : 0.85, metal: s.material === 'metal' ? 1 : 0, glow: s.material === 'emissive' ? Math.max(glow, 1) : glow }));
}
const OWN = { wood: '#9a6b43', stone: '#b9b3a6', plaster: '#e3dccb', brick: '#a65a44', glass: '#cfe3e6', metal: '#9aa0a6', fabric: '#b8a68c', emissive: '#ffd890', leaf: '#5f8a45', water: '#4f86a0' };
/** The kit's or record's shapes as a form. */
export function formOf(json) {
  const record = Array.isArray(json?.shapes) ? kitEntry(json, { ns: 'mine' }).entry : json, parts = record?.looks?.shape?.shapes ?? record?.geometry?.parts, palette = json?.palette ?? record?.looks?.shape?.palette ?? {};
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

/** Draws `file` to `out` (beside it as `<name>.png` when not named): `{ ok, look, size_m, triangles, then }`. */
export async function show(file, { out } = {}) {
  const kind = extname(file).toLowerCase(), made = kind === '.json' ? finished(formOf(JSON.parse(readFileSync(file, 'utf8')))) : await modelOf(file);
  const [lo, hi] = new Form([{ at: made.mesh.at, index: made.mesh.index }]).box, [wide, high, deep] = hi.map((x, k) => +(x - lo[k]).toFixed(2)), look = out ?? file.replace(/\.[^.]*$/, '') + (kind === '.png' ? '-look.png' : '.png');
  writeFileSync(look, writePng(drawn(made, { side: 560 })));
  return { ok: true, look, of: basename(file), size_m: { wide, high, deep }, triangles: made.mesh.index.length / 3, then: 'Open the picture: front, left side, behind, above; the grey person is 1.7 m. Nothing is in a world yet: mend what does not look like it first.' };
}
