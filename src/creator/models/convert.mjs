// The workshop's own work: a model as read, made into a rich and a light GLB that a world takes, with what it cost in numbers.
import { totalmem } from 'node:os';
import { openGlb } from './glb.mjs';
import { LIGHT, LIMITS, needsOf, READS, RICH } from './limits.mjs';
import { apart, Shape } from './measure.mjs';
import { boxOf, moved } from './model.mjs';
import { finding, problem, reading, tooMuch } from './problem.mjs';
import { average, filed, hasHoles, rasterOf, smaller } from './raster.mjs';
import { answersOf, inspected } from './inspect.mjs';
import { modelOf } from './read-gltf.mjs';
import { readModel } from './read.mjs';
import { fitted, joined, reduced, shared } from './reduce.mjs';
import { sheeted } from './sheet.mjs';
import { fewer, suited } from './surfaces.mjs';
import { glbOf } from './write-glb.mjs';

const mm = (x) => Math.round(x * 1e5) / 100;
/** One line of a 1,080-line picture at 45 degrees is this share of the distance: a shift smaller than that is not seen. */
const LINE = 2 * Math.tan(Math.PI / 8) / 1080;

/** Metres, y up, standing on 0 with its middle at 0, as tall as the owner says. */
export function stood(model, given) {
  const turn = { z: [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1], x: [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }[given.up],
    s = given.unit ? given.scale : model.unitScale ?? 1;
  let pieces = model.pieces;
  if (turn) pieces = pieces.map((p) => moved(p, turn));
  let [lo, hi] = boxOf(pieces);
  const k = given.height ? given.height / (hi[1] - lo[1]) : s;
  if (!(k > 0 && Number.isFinite(k))) throw problem('size.flat', 'it has no height to set');
  const m = [k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, -k * (lo[0] + hi[0]) / 2, -k * lo[1], -k * (lo[2] + hi[2]) / 2, 1];
  pieces = pieces.map((p) => moved(p, m));
  [lo, hi] = boxOf(pieces);
  return { ...model, pieces, size: Math.max(...hi.map((x, i) => x - lo[i])) };
}

/** Every picture once, however often the file holds it. */
function once(model) {
  const seen = new Map(),
    to = model.pictures.map((p, i) => {
      const k = `${p.bytes.length}/${p.bytes.subarray(0, 64).toString('hex')}/${p.bytes.subarray(-64).toString('hex')}`;
      const had = seen.get(k);
      if (had !== undefined && model.pictures[had].bytes.equals(p.bytes)) return had;
      seen.set(k, i);
      return i;
    });
  return {
    ...model,
    materials: model.materials.map((m) => ({
      ...m,
      pictures: Object.fromEntries(Object.entries(m.pictures).map(([k, i]) => [k, i === null ? null : to[i]])),
    })),
  };
}

/** So many large pictures (2,048 points a side) stand in memory at once; of more, each is read smaller. */
const LARGE_AT_ONCE = 64;
/** The rasters of a model's pictures, each read once at the size that is needed; one that does not read is left out and told. */
class Pictures {
  constructor(list, notes) {
    this.list = list;
    this.notes = notes;
    this.kept = new Map();
    this.most = Math.floor(RICH.colour * Math.min(Math.sqrt(LARGE_AT_ONCE / list.length), 1));
  }
  at(i, side) {
    const had = this.kept.get(i);
    if (had !== undefined) return had;
    if (this.list[i].raster) return this.list[i].raster;
    let r = null;
    try {
      side = Math.min(side ?? RICH.colour, this.most);
      r = reading(() => rasterOf(this.list[i], side));
      const k = side / Math.max(r.width, r.height), { damaged } = r;
      if (k < 1) r = { ...smaller(r, Math.max(Math.round(r.width * k), 1), Math.max(Math.round(r.height * k), 1)), ...(damaged ? { damaged } : {}) };
      if (r.damaged) this.notes.push(finding('picture.damaged', 1, { where: this.list[i].name, fixed_by_convert: false }));
    } catch (e) {
      if (!e.model) throw e;
      this.notes.push(
        finding({ 'picture.kind': 'picture.left-out', 'file.unreadable': 'picture.unreadable' }[e.code] ?? e.code, this.list[i].kind, {
          where: this.list[i].name,
          fixed_by_convert: false,
        }),
      );
    }
    this.kept.set(i, r);
    return r;
  }
}

/** The files of the pictures the materials wear, as large and as good as `room` bytes allow: `{ pictures, materials }`. */
function dressed(materials, used, source, target, room) {
  const wanted = new Map(), light = target.name === 'light';
  const own = materials.map((m, i) => {
    const files = { colour: null, relief: null, surface: null, glow: null }, o = { ...m, files };
    if (!used.has(i)) return o;
    const p = m.pictures,
      want = (key, name, make) => {
        if (!wanted.has(key)) wanted.set(key, { name, ...make });
        return key;
      };
    if (p.colour !== null && source.at(p.colour, RICH.colour)) {
      files.colour = want(`c${p.colour}`, 'colour', {
        cap: source.list[p.colour].sheet ? target.sheet : source.list.some((x) => x.sheet) ? target.colour / (light ? 2 : 4) : target.colour,
        of: () => source.at(p.colour),
        as: 'colour',
        holes: m.see !== 'solid',
      });
    }
    if (p.glow !== null && source.at(p.glow, RICH.other)) {
      files.glow = want(`g${p.glow}`, 'glow', {
        cap: target.other,
        of: () => source.at(p.glow),
        as: 'colour',
      });
    }
    if (p.surface !== null && source.at(p.surface, RICH.other)) {
      if (light) {
        const [, r, b] = average(source.at(p.surface));
        o.rough = Math.max(m.rough * r, 0.08);
        o.metal = m.metal * b >= 0.5 ? 1 : 0;
      } else {
        const shade = p.shade !== null && source.at(p.shade, RICH.other) ? p.shade : null;
        o.shaded = shade !== null;
        files.surface = want(`s${p.surface}/${shade}`, 'surface', {
          cap: target.other,
          of: () => merged(source.at(p.surface), shade === null ? null : source.at(shade)),
          as: 'values',
          full: true,
        });
      }
    }
    if (p.relief !== null && !light && source.at(p.relief, RICH.other)) {
      files.relief = want(`r${p.relief}`, 'relief', {
        cap: target.other,
        of: () => source.at(p.relief),
        as: 'relief',
        full: true,
      });
    }
    return o;
  });
  const list = [...wanted];
  if (!list.length) return { share: 1, materials: own, pictures: [] };
  const rasters = list.map(([, w]) => w.of()),
    points = (k) =>
      list.reduce((s, [, w], i) => {
        const [a, b] = sized(rasters[i], w.cap * k);
        return s + a * b;
      }, 0);
  let best = null, share = 0;
  for (const [k, quality] of [[1, 88], [1, 80], [0.75, 84], [0.5, 86], [0.5, 76], [0.375, 80], [0.25, 82], [0.25, 70], [0.125, 75], [0.0625, 70]]) {
    if (points(k) > LIMITS.points) continue;
    let sum = 0;
    const files = [];
    for (let i = 0; i < list.length && sum <= room; i++) {
      const [, w] = list[i],
        [a, b] = sized(rasters[i], w.cap * k),
        r = smaller(rasters[i], a, b, w.as),
        f = filed(r, quality, { holes: w.holes && hasHoles(r), full: w.full });
      sum += f.bytes.length;
      if (f.bytes.length > LIMITS.pictureBytes) sum = Infinity;
      files.push({ ...f, name: `${w.name} ${i + 1}`, width: a, height: b });
    }
    if (sum <= room) {
      best = files;
      share = k;
      break;
    }
  }
  if (!best) return null;
  const at = new Map(list.map(([key], i) => [key, i]));
  return {
    share,
    pictures: best,
    materials: own.map((m) => ({
      ...m,
      files: Object.fromEntries(Object.entries(m.files).map(([k, key]) => [k, key === null ? null : at.get(key)])),
    })),
  };
}
/** Width and height with the longer side at most `cap`, in fours (a graphics card packs pictures in blocks of four). */
const sized = ({ width, height }, cap) => {
  const k = Math.min(cap / Math.max(width, height), 1), four = (x) => (k === 1 ? x : Math.max(Math.round(x * k / 4) * 4, 4));
  return [Math.min(four(width), width), Math.min(four(height), height)];
};
/** Shade, roughness and metal in one picture (red, green, blue), as the format wants them. */
function merged(surface, shade) {
  if (!shade) {
    const data = new Uint8ClampedArray(surface.data);
    for (let i = 0; i < data.length; i += 4) data[i] = 255;
    return { ...surface, data };
  }
  const w = Math.min(surface.width, shade.width),
    h = Math.min(surface.height, shade.height),
    a = smaller(surface, w, h, 'values'),
    b = smaller(shade, w, h, 'values'),
    data = new Uint8ClampedArray(a.data);
  for (let i = 0; i < data.length; i += 4) data[i] = b.data[i];
  return { width: w, height: h, data };
}

/** What a finished file holds, read back from its bytes: what is measured is what is sent. */
function written(bytes) {
  const { json, bin } = openGlb(bytes), { pieces } = modelOf(json, bin);
  return joined(pieces.map((p) => ({ ...p, across: null, tint: null, material: 0 })), 1);
}

async function made(whole, wasShape, model, source, target, name) {
  let { mesh, by } = await fitted(whole, target, model.size, { wasShape });
  for (let round = 0;; round++) {
    const used = new Set(mesh.skin),
      bare = glbOf({
        mesh,
        materials: model.materials.map((m) => ({ ...m, files: { colour: null, relief: null, surface: null, glow: null } })),
        pictures: [],
        name,
      }).length + (mesh.across ? mesh.at.length / 3 * 4 : 0) + 4000,
      wears = [...used].some((s) => Object.values(model.materials[s].pictures).some((x) => x !== null));
    const dress = bare < target.bytes * (wears ? 0.85 : 1) || round > 12 ? dressed(model.materials, used, source, target, target.bytes - bare) : null;
    // Shapes give way until the pictures keep at least three quarters of their side, or the shapes are down to 65 in 100 of the file.
    if (dress && (dress.share >= 0.75 || bare < target.bytes * 0.65 || round > 12)) {
      const bytes = glbOf({ mesh, materials: dress.materials, pictures: dress.pictures, name });
      if (bytes.length <= target.bytes) {
        const off = apart(whole, written(bytes), { wasShape });
        if (off.most > model.size * 0.9) throw problem('file.failed', 'the finished file does not look like the original');
        return {
          bytes,
          report: {
            bytes: bytes.length,
            triangles: mesh.index.length / 3,
            draws: used.size,
            pictures: dress.pictures.map((p) => [p.width, p.height]),
            picture_memory: Math.round(dress.pictures.reduce((s, p) => s + p.width * p.height * 4 * 4 / 3, 0)),
            outline: {
              most_mm: mm(off.most),
              nearly_all_mm: mm(off.nearly),
              usual_mm: mm(off.usual),
              directions_deg: Math.round(off.turned * 100) / 100,
              places: off.asked,
            },
            unseen_from_m: Math.ceil(off.nearly / LINE * 10) / 10,
            ...(mesh.rough ? { coarse: true } : {}),
          },
        };
      }
    }
    if (round > 20) throw problem('needs.parts', 'no single file of the allowed size holds this model');
    const want = mesh.index.length / 3 * 0.82;
    if (by === null || round % 4 === 3) ({ mesh, by } = await shared(whole, want, model.size, target));
    else mesh = await reduced(whole, want, model.size, { by });
  }
}

/**
 * `{ rich, light, report }` of the model at `path`: two GLB files as bytes (`light` is null when the rich one is as light
 * already, or `options.light` is false), nothing written anywhere. With a question only the owner can answer it stops:
 * `ask.owner`, with `asks`.
 */
export async function convert(path, options = {}) {
  const from = await readModel(path, options);
  try {
    return await converted(from, options);
  } catch (e) {
    if (e.model) throw e;
    throw problem('file.failed', `it could not be made light: ${String(e.message).slice(0, 200)}`, { cause: e });
  }
}
async function converted(from, options) {
  const given = answersOf(options),
    { facts, findings, asks } = inspected(from, given);
  // Before a picture is opened: small files can hold very large ones. One that hides its size counts as the largest there is.
  const points = from.pictures.reduce((s, p) => s + (p.width * p.height || (['png', 'jpeg'].includes(p.kind) ? 2 ** 28 : 0)), 0);
  if (points > READS.points) throw tooMuch('the points of all its pictures together', points, READS.points);
  const need = needsOf(facts.triangles, from.pictures), there = options.memory ?? totalmem();
  if (need.memory > there) throw problem('file.memory', 'more memory than this computer has', { measured: Math.round(need.memory), limit: there });
  if (asks.length) throw problem('ask.owner', asks.map((a) => a.code).join(', '), { asks, facts, findings });
  options.ahead?.(need);
  const notes = [],
    source = new Pictures(from.pictures, notes),
    clear = (i) => {
      const r = source.at(i, RICH.colour);
      return !!r && hasHoles(r);
    };
  const right = suited(once({ ...from, notes: [] }), clear), model = fewer(sheeted(stood(right, given), source));
  source.list = model.pictures;
  // A picture's places on a shape that wears none only cut it into pieces.
  const pieces = model.pieces.map((p) => (Object.values(model.materials[p.material].pictures).some((x) => x !== null) ? p : { ...p, across: null }));
  const whole = Object.assign(joined(pieces, model.size), { clear: new Set(model.materials.flatMap((m, i) => (m.see === 'through' ? [i] : []))) }),
    wasShape = new Shape(whole),
    name = options.name ?? 'model',
    rich = await made(whole, wasShape, model, source, RICH, name);
  const slight = rich.report.triangles <= LIGHT.triangles && rich.report.pictures.every(([w, h]) => Math.max(w, h) <= LIGHT.colour) &&
      rich.bytes.length <= LIGHT.bytes,
    light = slight || options.light === false ? null : await made(whole, wasShape, model, source, LIGHT, name);
  return {
    rich: rich.bytes,
    light: light?.bytes ?? null,
    report: { source: facts, findings, changed: [...right.notes, ...notes], rich: rich.report, light: light?.report ?? null },
  };
}
