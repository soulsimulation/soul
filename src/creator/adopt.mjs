// soulsimulation/soulsimulation#6466: adopt an asset. One verb takes a god's own model file to a usable kind:
//
//   god adopt <file.glb|gltf|obj|fbx|blend> --name <namespace:name> [--alias '<other name>' ...] [--about '<one line>'] [--like <kind>]
//       [--place (--at x,z | --near <id>) [--facing <n|e|s|w|id>] [--through]]
//       [--height <metres> | --unit <m|cm|mm|in|ft>] [--up <y|z|x>] [--still] [--without-pictures]
//
// - **Checked here first, and made light when it is too heavy.** The file is read in this client and held against the
//   world's limits (the gateway's `assets::check::Limits`): its bytes, triangles, pictures. One within them goes as it is.
//   A larger one, or a file of another kind (glTF with its files, OBJ, and Blender and FBX files through the owner's
//   own Blender), is made to fit here, on the owner's computer (models/, soulsimulation/soulsimulation#10670): `made.told`
//   says in one line what was changed and by how many millimetres the outline is off, and the light file is kept in
//   `<home>/models-made/<namespace>.<name>/`. Nothing is sent then: `next` is the same command for the light file, once the
//   owner has seen what was changed. What only the owner knows stops it (`model.ask`: its size, a movement that
//   can't be kept, a picture that can't be read), and the last five words answer. The owner's file is never changed.
// - **Uploaded**, as `upload` does; a held upload is `adopt.held` (kept, nothing defined: the world's host releases it).
// - **A record of its own.** Its bounds are the model's, base-centred as the world fits a model; what of it is
//   in a walker's way are its walk boxes (`geometry.solids_mm`, models/walk-boxes.mjs), so that one goes in by its door; the world's measured walkable tops as floors (`withTops`,
//   souls#6468). Without `--like` it is solid scenery with a card.
// - **`--like <kind>`** borrows that kind's forms, state, links, how it is driven, its look's tags and what `find` knows it by, from the home's library, and fits its
//   slots and points to the model by what they are, never by the kind's name: each slot a body sits or lies in goes on
//   the model's seat (its largest flat top 350 to 550 mm up, measured here from its triangles: SEATDEF, a seat's height
//   comes from the model, never typed in), spread along the seat's length, its stand point 450 mm out the way the
//   borrowed kind's was (further when the model is deeper); each slot a thing rests in goes on the measured top nearest
//   its scaled height; every other point is scaled from the borrowed kind's bounds to the model's, a stand point set
//   on the ground outside the model. Every point and slot keeps its name, so no borrowed form names one the record
//   lacks. A kind with a seat on a model with no seat-high top is refused `adopt.no-seat`, before the upload.
// - **Kept and defined.** The record is printed and saved as `<home>/kinds-own/<namespace>.<name>.json`, to edit and
//   `define` again (a new revision); then defined as `define` does, then placed when asked (`--at` on the open ground,
//   or `--near`, souls#6463).

import { cleanEntry, otherNameWrong } from '../soul/clean.mjs';
import { commandPath, quotedWords } from '../cli/command-names.mjs';
import { commandPrefix } from '../cli/help-text.mjs';
import { noMore, takeOpt, usage } from './flags.mjs';
import { COMPASS } from './space.mjs';
import { madeForWorld, takeAnswers } from './models/index.mjs';
import { LIKELY, LIMITS as WORLD, READS } from './models/limits.mjs';
import { circleIn, nameOf } from './models/problem.mjs';
import { glowsIn, lightsOf } from './models/lights.mjs';
import { MOST, walked } from './models/walk-boxes.mjs';
import { tell } from './models/words.mjs';
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve as absolute } from 'node:path';

/** The world's limits on a model (models/limits.mjs). */
export const LIMITS = { bytes: WORLD.bytes, triangles: WORLD.triangles, side: WORLD.side };
/** A seat's height band, mm, and how far a stand point is from it. */
export const SEAT_MM = [350, 550], STAND_MM = 450;
/** What a world before soulsimulation/soulsimulation#11169 says of a record with a `vehicle` section. */
const NOT_DRIVEN_YET = /has no vehicle section|nothing a creator makes can be driven/;
/** The smallest flat top this measures, mm² (a stool's seat is about 0.1 m²). */
const TOP_LEAST_MM2 = 20_000;
/** Namespaces that are the world's, never a god's own. */
const NOT_OWN = new Set(['eden', 'souls']);

const refused = (code, detail, more = {}) => Object.assign(new Error(detail), { code, ...more });
const HOW = "adopt <file.glb|gltf|obj|fbx|blend> --name <namespace:name> [--alias '<other name>' ...] [--about '<one line>'] [--like <kind>] [--place (--at x,z | --near <id>) [--facing <n|e|s|w|id>] [--through]] [--height <metres> | --unit <m|cm|mm|in|ft>] [--up <y|z|x>] [--still] [--without-pictures]";

/** `--about`'s line, as every Soul in the world reads it: one plain line. */
const ABOUT_MOST = 200, ABOUT = /^[^\p{C}\p{Zl}\p{Zp}<>]+$/u;

/** `adopt`'s words: `{ file, kind, like?, about?, place? }`. */
export function adoptOf(words) {
  const args = [...words];
  const kind = takeOpt(args, '--name'), like = takeOpt(args, '--like'), near = takeOpt(args, '--near'), at = takeOpt(args, '--at'), about = takeOpt(args, '--about')?.trim(), facing = takeOpt(args, '--facing'), aliases = [], answers = takeAnswers(args);
  for (let a; (a = takeOpt(args, '--alias')) !== undefined;) aliases.push(a.trim().toLowerCase());
  for (const a of aliases) if (otherNameWrong(a)) throw usage(`${otherNameWrong(a)}: --alias 'deck chair'`);
  if (about !== undefined && (!ABOUT.test(about) || about.length > ABOUT_MOST)) throw usage(`--about is one plain line of at most ${ABOUT_MOST} characters, without < and >: --about 'a red enamel chair'`);
  const p = args.indexOf('--place');
  if (p >= 0) args.splice(p, 1);
  const t = args.indexOf('--through'), through = t >= 0; // through.mjs
  if (through) args.splice(t, 1);
  if (args.includes('--instead')) throw usage('--instead goes with define: adopt it without --place, then `define kinds-own/<namespace>.<name>.json --instead <id>` (its record, in the home); nothing was sent');
  noMore(args, 1, HOW);
  if (args.length !== 1 || !/\.(glb|gltf|obj|fbx|blend)$/i.test(args[0]) || !kind) throw usage(HOW);
  const m = /^([a-z][a-z0-9_]*):([a-z][a-z0-9_]*)$/.exec(kind);
  if (!m) throw refused('adopt.name', `--name is <namespace:name>, lower case, e.g. mine:${kind.split(':').pop().replace(/[^a-z0-9_]/g, '_').replace(/^[^a-z]+/, '') || 'chair'}`);
  if (NOT_OWN.has(m[1])) throw refused('adopt.name', `${m[1]}: is the world's namespace; name it in your own, e.g. mine:${m[2]}`);
  if (p < 0 && (near !== undefined || at !== undefined || through)) throw usage(`--at, --near and --through go with --place: ${HOW}`);
  if (p >= 0 && (near === undefined) === (at === undefined)) throw usage(`--place takes --at x,z or --near <id>: ${HOW}`);
  if (p < 0 && facing !== undefined) throw usage(`--facing goes with --place, for it turns the thing that is placed: ${HOW}`);
  if (facing !== undefined && !COMPASS[facing] && !/\d/.test(facing)) throw usage(`--facing takes ${Object.keys(COMPASS).join(', ')} or a thing's id, not ${facing}`);
  let place;
  if (at !== undefined) {
    const xz = String(at).split(',').map(Number);
    if (xz.length !== 2 || !xz.every(Number.isFinite)) throw usage('--at x,z: metres on the open ground');
    place = { at: xz };
  } else if (near !== undefined) place = { near };
  if (facing !== undefined) place.facing = facing;
  if (through) place.through = true;
  return { file: absolute(args[0]), kind, ...(like ? { like } : {}), ...(about ? { about } : {}), ...(aliases.length ? { aliases } : {}), ...(place ? { place } : {}), ...(Object.keys(answers).length ? { answers } : {}) };
}

// ---------------------------------------------------------------- the model, read here

const COMPONENT = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
function local(n) {
  if (Array.isArray(n.matrix) && n.matrix.length === 16) return n.matrix;
  const [tx, ty, tz] = n.translation ?? [0, 0, 0], [x, y, z, w] = n.rotation ?? [0, 0, 0, 1], [sx, sy, sz] = n.scale ?? [1, 1, 1];
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + w * z) * sx, 2 * (x * z - w * y) * sx, 0,
    2 * (x * y - w * z) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + w * x) * sy, 0,
    2 * (x * z + w * y) * sz, 2 * (y * z - w * x) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1];
}
const apply = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];

/** A PNG's or a JPEG's width and height, or null. */
export function imageSize(b) {
  if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) { i++; continue; }
      const mk = b[i + 1], len = b.readUInt16BE(i + 2);
      if (mk >= 0xc0 && mk <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mk)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      i += 2 + len;
    }
  }
  return null;
}

/**
 * What the client reads of a GLB: `{ bytes, triangles, textures: [[w, h]], bounds_mm, tops, measured }`. Triangles are
 * counted as the world counts them (each primitive once: a list's count / 3, a strip's or fan's count - 2). Bounds are
 * the model's box in its scene, mm. `tops` are its upward flat faces (`{top_mm, size_mm, at_mm, area_mm2}`, the model
 * base-centred as the world fits it: x and z about the box's middle, y from its base), read from its float positions;
 * `lights` is what of it shines on its surroundings (models/lights.mjs), with `averages` (models/glow-pictures.mjs) also
 * through a picture.
 * `solids` is what of it is in a walker's way (models/walk-boxes.mjs), null where that is not known: then it is one closed box;
 * `levels` what one gets up onto (models/steps.mjs).
 * `measured` is false for a model packed so they cannot be read here (then `tops` is empty). The file may be a stranger's:
 * nodes that hold each other in a circle are refused (`adopt.circle`), and so is a model whose parts, each counted in every
 * place it stands in, are more than READS allows (`adopt.too-many-places`): a small file can name one part a million times.
 */
export function glbFacts(buf, averages = null) {
  if (buf.length < 20 || buf.toString('latin1', 0, 4) !== 'glTF' || buf.toString('latin1', 16, 20) !== 'JSON') throw refused('adopt.not-a-model', 'not a GLB (binary glTF 2.0) file');
  const jl = buf.readUInt32LE(12);
  let json;
  try { json = JSON.parse(buf.subarray(20, 20 + jl).toString('utf8')); } catch { throw refused('adopt.not-a-model', 'the GLB\'s JSON chunk does not read'); }
  const at = 20 + jl, bin = buf.length >= at + 8 && buf.toString('latin1', at + 4, at + 8) === 'BIN\0' ? buf.subarray(at + 8, at + 8 + buf.readUInt32LE(at)) : null;
  const acc = json.accessors ?? [], views = json.bufferViews ?? [];
  let triangles = 0;
  for (const mesh of json.meshes ?? []) for (const p of mesh.primitives ?? []) {
    const n = acc[p.indices ?? p.attributes?.POSITION]?.count ?? 0, mode = p.mode ?? 4;
    triangles += mode === 4 ? Math.floor(n / 3) : mode === 5 || mode === 6 ? Math.max(n - 2, 0) : 0;
  }
  const viewBytes = (i) => { const v = views[i]; return v && bin ? bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength) : null; };
  const textures = (json.images ?? []).map((im) => (im.bufferView !== undefined ? imageSize(viewBytes(im.bufferView) ?? Buffer.alloc(0)) : null)).filter(Boolean);

  const packed = (json.extensionsRequired ?? []).some((e) => /meshopt|draco/i.test(e));
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const grow = (p) => { for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } };
  const ups = new Map();
  let measured = !packed && !!bin;
  const read = (a) => {
    const v = views[a?.bufferView];
    if (!a || !v || a.sparse || !bin) return null;
    const size = COMPONENT[a.componentType], parts = { SCALAR: 1, VEC3: 3 }[a.type];
    if (!size || !parts) return null;
    const stride = v.byteStride ?? size * parts, start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const get = { 5126: (o) => bin.readFloatLE(o), 5125: (o) => bin.readUInt32LE(o), 5123: (o) => bin.readUInt16LE(o), 5121: (o) => bin[o] }[a.componentType];
    if (!get || start + stride * (a.count - 1) + size * parts > bin.length) return null;
    return (i, k = 0) => get(start + i * stride + k * size);
  };
  const circle = circleIn(json.nodes ?? []);
  if (circle >= 0) throw refused('adopt.circle', `node ${circle} of the model holds itself through the nodes below it; nodes may not go round in a circle: export the model again`);
  const looks = (json.meshes ?? []).map((m) => (m.primitives ?? []).reduce((s, p) => s + Math.max(Math.floor((acc[p.indices ?? p.attributes?.POSITION]?.count ?? 0) / 3), 1), 0));
  const placed = (json.nodes ?? []).reduce((s, n) => s + (looks[n.mesh] ?? 0), 0);
  if (placed > READS.triangles) {
    throw refused('adopt.too-many-places', `the model's parts, counted in every place they stand in, come to ${placed.toLocaleString('en')} triangles; at most ${READS.triangles.toLocaleString('en')} are looked at: bring it in as smaller models`, { limit: READS.triangles, yours: placed });
  }
  const glowOf = placed <= LIMITS.triangles ? glowsIn(json, averages?.((image) => viewBytes(json.images[image].bufferView))) : () => null, shining = [];   // every triangle that shines, for the record's lights: only of a model a world takes
  const near = placed <= LIMITS.triangles ? [] : null;   // every corner in its scene, for the walk boxes: only of a model a world takes
  const seen = new Set();   // a node stands once: branches that meet again would be walked without end
  const visit = (i, parent, depth) => {
    const n = json.nodes?.[i];
    if (!n || depth > 64 || seen.has(i)) return;
    seen.add(i);
    const m = mul(parent, local(n));
    for (const p of json.meshes?.[n.mesh]?.primitives ?? []) {
      const pa = acc[p.attributes?.POSITION];
      if (!pa) continue;
      if (Array.isArray(pa.min) && Array.isArray(pa.max)) {
        for (let c = 0; c < 8; c++) grow(apply(m, [c & 1 ? pa.max[0] : pa.min[0], c & 2 ? pa.max[1] : pa.min[1], c & 4 ? pa.max[2] : pa.min[2]]));
      }
      if (!measured) continue;
      const pos = pa.componentType === 5126 && pa.type === 'VEC3' ? read(pa) : null;
      const ix = p.indices !== undefined ? read(acc[p.indices]) : (k) => k;
      if (!pos || !ix) { measured = false; continue; }
      if ((p.mode ?? 4) !== 4) continue;
      const count = p.indices !== undefined ? acc[p.indices].count : pa.count;
      const glow = glowOf(p.material);
      const vert = (k) => apply(m, [pos(ix(k), 0), pos(ix(k), 1), pos(ix(k), 2)]);
      for (let t = 0; t + 2 < count; t += 3) {
        const a = vert(t), b = vert(t + 1), c = vert(t + 2);
        if (glow) shining.push({ at: [...a, ...b, ...c], glow });
        near?.push(...a, ...b, ...c);
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const nx = u[1] * w[2] - u[2] * w[1], ny = u[2] * w[0] - u[0] * w[2], nz = u[0] * w[1] - u[1] * w[0], len = Math.hypot(nx, ny, nz);
        if (!(len > 0) || ny / len < 0.97) continue;
        const y = Math.round(((a[1] + b[1] + c[1]) / 3) * 100), g = ups.get(y) ?? { area: 0, lo: [Infinity, Infinity], hi: [-Infinity, -Infinity] };
        g.area += len / 2;
        for (const q of [a, b, c]) { g.lo = [Math.min(g.lo[0], q[0]), Math.min(g.lo[1], q[2])]; g.hi = [Math.max(g.hi[0], q[0]), Math.max(g.hi[1], q[2])]; }
        ups.set(y, g);
      }
    }
    for (const c of n.children ?? []) visit(c, m, depth + 1);
  };
  const ident = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const children = new Set((json.nodes ?? []).flatMap((n) => n.children ?? []));
  const roots = json.scenes?.[json.scene ?? 0]?.nodes ?? (json.nodes ?? []).map((_, i) => i).filter((i) => !children.has(i));
  for (const r of roots) visit(r, ident, 0);
  if (!Number.isFinite(lo[0])) throw refused('adopt.not-a-model', 'the model has no positions with a box (accessor min and max) to measure');
  const mm = (v) => Math.round(v * 1000), cx = (lo[0] + hi[0]) / 2, cz = (lo[2] + hi[2]) / 2, bounds = [0, 1, 2].map((k) => mm(hi[k] - lo[k]));
  // A file's box and its corners can say two things. A light outside the box, or nowhere, is none: the world would refuse the whole record.
  const lights = lightsOf(shining.map((t) => ({ ...t, at: t.at.map((x, i) => x - [cx, lo[1], cz][i % 3]) }))).filter(({ at: [x, y, z] }) => Math.abs(x) <= bounds[0] / 2 + 1 && y >= -1 && y <= bounds[1] + 1 && Math.abs(z) <= bounds[2] / 2 + 1);
  const { solids = null, levels = [] } = measured && near?.length ? walked(Float32Array.from(near, (x, i) => (x - [cx, lo[1], cz][i % 3]) * 1000), bounds) : {};
  const tops = measured ? [...ups.entries()].map(([y, g]) => ({
    top_mm: mm(y / 100 - lo[1]), area_mm2: Math.round(g.area * 1e6), size_mm: [mm(g.hi[0] - g.lo[0]), mm(g.hi[1] - g.lo[1])],
    at_mm: [mm((g.lo[0] + g.hi[0]) / 2 - cx), mm((g.lo[1] + g.hi[1]) / 2 - cz)],
  })).filter((t) => t.top_mm >= 20 && t.area_mm2 >= TOP_LEAST_MM2).sort((a, b) => a.top_mm - b.top_mm) : [];
  // The page plays one clip of a model, on and on: the one called Idle, else Swim or Fly, else the first (gen-mesh/gltf-assets.ts, `pick`).
  const clips = (json.animations ?? []).map((a) => ({ name: nameOf(a?.name, ''), parts: a?.channels?.length ?? 0 })),
    plays = ['idle', 'swim', 'fly'].map((n) => clips.find((c) => c.name.toLowerCase() === n)).find(Boolean) ?? clips[0];
  return { bytes: buf.length, triangles, textures, moves: plays?.parts ? { clips: clips.length, plays: plays.name } : null, bounds_mm: bounds, tops, solids, levels, lights, measured };
}

/** The first of the world's limits the model is over, as a refusal with the limit and its own number; else null. */
export function overLimit(f) {
  if (f.bytes > LIMITS.bytes) return refused('adopt.too-large', `the model is ${f.bytes.toLocaleString('en')} bytes; a world takes at most ${LIMITS.bytes.toLocaleString('en')}`, { limit: LIMITS.bytes, yours: f.bytes });
  if (f.triangles > LIMITS.triangles) return refused('adopt.too-many-triangles', `the model has ${f.triangles.toLocaleString('en')} triangles; a world takes at most ${LIMITS.triangles.toLocaleString('en')}`, { limit: LIMITS.triangles, yours: f.triangles });
  const side = Math.max(0, ...f.textures.flat());
  if (side > LIMITS.side) return refused('adopt.texture-too-large', `a texture is ${side} px on a side; a world takes at most ${LIMITS.side}`, { limit: LIMITS.side, yours: side });
  return null;
}

// ---------------------------------------------------------------- the record

const round = (v) => Math.round(v);
/**
 * The record of `kind` for the model `facts` (`glbFacts`), borrowing `like`'s forms when given: `{ record, fitted }`.
 * How it looks is its owner's to say (`about`, soulsimulation/soulsimulation#11101): the borrowed kind's own description
 * is never told of it. Without their line it is told by what is known: its name, its size and what one can do with it.
 * Pure. Refused `adopt.no-seat` when `like` has a slot a body sits or lies in and the model has no top in SEAT_MM.
 */
export function fitRecord({ kind, facts, like = null, about, model = 'upload:pending' }) {
  const [w, h, d] = facts.bounds_mm, hw = round(w / 2), hd = round(d / 2);
  const name = kind.split(':')[1].replaceAll('_', ' ');
  const cm = (v) => (v < 95 ? `${round(v) / 10}` : `${round(v / 10)}`), can = Object.keys(like?.forms ?? {}).map((f) => f.replaceAll('_', ' '));
  const card = about ?? `${/^[aeiou]/.test(name) ? 'An' : 'A'} ${name}, ${cm(w)} cm wide, ${cm(h)} cm high and ${cm(d)} cm deep${like ? '' : facts.solids?.length > 1 ? ': to look at and walk round, between its parts too' : ': solid, to look at'}.${can.length ? ` What one can do with it: ${can.join(', ')}.` : ''}`;
  const record = { format: 'souls-entry/1', kind, owner: 'thing',
    geometry: { bounds_mm: [w, h, d], solids_mm: facts.solids ?? [[0, 0, hw, hd, 0, 0, h]] }, looks: { model, ...(facts.lights?.length ? { lights: facts.lights } : {}) } };
  if (!like) {
    return { record: { ...record, text: { card, scenery: 'scenery' }, card: { text: 'card', category: 'scenery' } }, fitted: { like: null } };
  }
  const lb = like.geometry?.bounds_mm ?? [w, h, d];
  const s = [w / (lb[0] || w), h / (lb[1] || h), d / (lb[2] || d)];
  const scaled = (p) => [round(p[0] * s[0]), round(p[1] * s[1]), round(p[2] * s[2])];
  const points = Object.fromEntries(Object.entries(like.points ?? {}).map(([k, p]) => [k, { ...p, ...(Array.isArray(p.at_mm) ? { at_mm: scaled(p.at_mm) } : {}) }]));
  const slots = Object.fromEntries(Object.entries(like.slots ?? {}).map(([k, v]) => [k, { ...v }]));
  const fitted = { like: like.kind, seat: null, surfaces: {} };
  const moved = new Set();

  // Seats: every slot a body is in, spread along the model's seat, each stand point out the borrowed way.
  const bodies = Object.entries(like.slots ?? {}).filter(([, v]) => v.admits === 'body');
  if (bodies.length) {
    const seat = facts.tops.filter((t) => t.top_mm >= SEAT_MM[0] && t.top_mm <= SEAT_MM[1]).sort((a, b) => b.area_mm2 - a.area_mm2)[0];
    if (!seat) {
      throw refused('adopt.no-seat', `${like.kind} has a seat, and this model has no flat top ${SEAT_MM[0]} to ${SEAT_MM[1]} mm up${facts.measured ? `: its tops are ${facts.tops.map((t) => `${t.top_mm} mm`).join(', ') || 'none'}` : ' that this client can read (a packed model)'}; nothing was defined`,
        { tops: facts.tops.map((t) => t.top_mm) });
    }
    const axis = seat.size_mm[0] >= seat.size_mm[1] ? 0 : 1, along = axis === 0 ? 0 : 2;
    const order = [...bodies].sort((a, b) => (a[1].at_mm?.[along] ?? 0) - (b[1].at_mm?.[along] ?? 0));
    order.forEach(([k, v], i) => {
      const spot = [...seat.at_mm];
      spot[axis] = round(seat.at_mm[axis] - seat.size_mm[axis] / 2 + (seat.size_mm[axis] * (i + 0.5)) / order.length);
      slots[k] = { ...v, at_mm: [spot[0], seat.top_mm, spot[1]] };
      const was = like.points?.[v.stand];
      if (!was) return;
      let dir = [(was.at_mm?.[0] ?? 0) - (v.at_mm?.[0] ?? 0), (was.at_mm?.[2] ?? 0) - (v.at_mm?.[2] ?? 0)];
      const len = Math.hypot(...dir);
      dir = len > 0 ? [dir[0] / len, dir[1] / len] : [0, 1];
      // Out of the model's box along dir, then a body's room beyond it.
      const out = Math.min(...[[0, hw], [1, hd]].filter(([k2]) => Math.abs(dir[k2]) > 1e-6).map(([k2, half]) => (Math.sign(dir[k2]) * half - spot[k2]) / dir[k2]));
      const far = Math.max(STAND_MM, out + 250);
      points[v.stand] = { ...was, at_mm: [round(spot[0] + dir[0] * far), 0, round(spot[1] + dir[1] * far)] };
      moved.add(v.stand);
    });
    fitted.seat = { top_mm: seat.top_mm, at_mm: seat.at_mm, size_mm: seat.size_mm, seats: order.length };
  }
  // Surfaces: every slot a thing rests in, on the measured top nearest its scaled height.
  for (const [k, v] of Object.entries(like.slots ?? {}).filter(([, v]) => v.admits !== 'body')) {
    const p = scaled(v.at_mm ?? [0, 0, 0]), top = [...facts.tops].sort((a, b) => Math.abs(a.top_mm - p[1]) - Math.abs(b.top_mm - p[1]))[0];
    if (!top) { slots[k] = { ...v, at_mm: p }; continue; }
    const inside = (c, k2) => Math.min(Math.max(c, top.at_mm[k2] - top.size_mm[k2] / 2 + 50), top.at_mm[k2] + top.size_mm[k2] / 2 - 50);
    slots[k] = { ...v, at_mm: [round(inside(p[0], 0)), top.top_mm, round(inside(p[2], 1))] };
    fitted.surfaces[k] = top.top_mm;
  }
  // Stand points not moved with a seat: on the ground, outside the model.
  for (const [k, p] of Object.entries(points)) {
    if (moved.has(k) || p.role !== 'stand' || !Array.isArray(p.at_mm)) continue;
    let [x, , z] = p.at_mm;
    if (Math.abs(x) < hw + 200 && Math.abs(z) < hd + 200) {
      if (Math.abs(x) / (hw || 1) > Math.abs(z) / (hd || 1)) x = Math.sign(x || 1) * (hw + 300); else z = Math.sign(z || 1) * (hd + 300);
    }
    points[k] = { ...p, at_mm: [x, 0, z] };
  }
  const borrowed = Object.fromEntries(['state', 'links', 'forms', 'card'].filter((k) => like[k] !== undefined).map((k) => [k, like[k]]));
  // soulsimulation/soulsimulation#11169: how the borrowed kind is driven goes along, a longer one turning wider, so that one like a boat is rowed and one like a car is driven
  if (like.vehicle) borrowed.vehicle = { ...like.vehicle, ...(like.vehicle.turn_mm ? { turn_mm: Math.min(Math.max(round(like.vehicle.turn_mm * s[2]), 1), 1_000_000) } : {}) };
  // souls#11074: what the borrowed kind's look says it is goes along, so that one like a boat lies in the water as a boat does
  const tags = like.looks?.shape?.tags;
  return {
    record: { ...record, ...(tags?.length ? { looks: { ...record.looks, shape: { tags: [...tags] } } } : {}), ...borrowed, ...(Object.keys(points).length ? { points } : {}), ...(Object.keys(slots).length ? { slots } : {}),
      text: { ...like.text, [borrowed.card?.text ?? 'card']: card }, ...(borrowed.card ? {} : { card: { text: 'card', category: 'scenery' } }) },
    fitted,
  };
}

/** `record` with other names for its kind, which every Soul's `find` reads: each a word of the card, its text beside it. */
export function withAliases(record, aliases = []) {
  if (!aliases.length) return record;
  const named = {}, taken = record.text ?? {};
  for (const a of new Set(aliases)) {
    const plain = a.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '_'), key = `also_${plain}`;
    let k = key;
    for (let n = 2; (named[k] ?? taken[k] ?? a) !== a; n++) k = `${key}_${n}`; // "deck chair" and "deck-chair" are two names
    named[k] = a;
  }
  return { ...record, text: { ...record.text, ...named }, card: { ...record.card, synonyms: [...new Set([...(record.card?.synonyms ?? []), ...Object.keys(named)])] } };
}

/** Where `adopt` keeps a record in the god's home, to edit and define again. */
export const ownRecord = (home, kind) => join(home, 'kinds-own', `${kind.replace(':', '.')}.json`);

// ---------------------------------------------------------------- the verb

/** Does a world take this file as it is? Only a GLB with nothing packed, every picture a PNG or JPEG inside it, and no more of them, or points in them, than allowed, and of a size a thing has. */
function fits(buf) {
  let facts;
  // A file this short look can't measure may still be one that can be made light; if not, that says what is wrong with it.
  try { facts = glbFacts(buf); } catch (e) { if (e.code === 'adopt.not-a-model' && buf.toString('latin1', 0, 4) !== 'glTF') throw e; return false; }
  const json = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8')), images = json.images ?? [];
  return !overLimit(facts) && !(json.extensionsRequired ?? []).some((e) => /meshopt|draco|texture/i.test(e)) && images.every((i) => /^image\/(png|jpeg)$/.test(i.mimeType ?? ''))
    && facts.bounds_mm.some((v) => v >= LIKELY[0] * 1000) && facts.bounds_mm.every((v) => v <= LIKELY[1] * 1000) && images.length <= WORLD.pictures && facts.textures.reduce((s, [w, h]) => s + w * h, 0) <= WORLD.points;
}

/** The same command for the light file that was made and shown: the owner's answers are already in it. */
function withLight(a, file) {
  const word = (w) => (/^[\w@+=:,./-]+$/.test(w) ? w : quotedWords(w)), at = a.place?.at, near = a.place?.near, facing = a.place?.facing;
  return [`${commandPrefix()} god adopt`, commandPath(file), '--name', a.kind, ...(a.aliases ?? []).flatMap((n) => ['--alias', word(n)]), ...(a.about ? ['--about', word(a.about)] : []), ...(a.like ? ['--like', word(a.like)] : []),
    ...(at ? ['--place', '--at', at.join(',')] : near !== undefined ? ['--place', '--near', word(String(near))] : []), ...(facing !== undefined ? ['--facing', word(facing)] : []), ...(a.place?.through ? ['--through'] : [])].join(' ');
}

/**
 * What the owner wrote in this kind's earlier record that a new model does not change: the steam, smoke and sparks it gives
 * off (`looks.gives_off`). Not a row that follows a state (`field`): the new record has none of the earlier one's. And its
 * lights (`looks.lights`): that it has none (`[]`, only an owner writes that), or for the same `model` the ones that stand there.
 */
function wroteIn(file, model) {
  try {
    const { gives_off: rows, lights, model: was } = cleanEntry(JSON.parse(readFileSync(file, 'utf8')))?.looks ?? {};
    return { off: Array.isArray(rows) ? rows.filter((r) => r && typeof r === 'object' && r.field === undefined) : [], lights: Array.isArray(lights) && (!lights.length || was === model) ? lights : null };
  } catch { return { off: [], lights: null }; }
}
/** That it lights what is near, in a line: nobody asked for it, the model's glowing surfaces did. Not every page draws it yet (soulsimulation/soulsimulation#11565). */
const lightsSaid = (lights, kept) => (lights?.length ? { lights: `${lights.length === 1 ? 'one place in it glows: the record names it as a light' : `${lights.length} places in it glow: the record names them as lights`} on what is near (\`looks.lights\`${kept ? ', kept from the record before' : ''}), seen where the page draws such lights. Tell your owner; for none write [] there and \`define\` it` }
  : kept ? { lights: 'none, as the record before says (`looks.lights`: [])' } : {});

/**
 * `record` with the model's `levels` written in, and the measured `tops` (the world's answer) that are left for `withTops`, pure. A level the world measured too is one floor with
 * its stairs, in place of the world's rows for it: the world joins no two floors of a thing, and a round deck comes in dozens. A
 * level it did not measure (nobody has headroom there) is boxes.
 */
export function withLevels(record, levels, tops) {
  const g = record.geometry, floors = [], stairs = [], solids = [...g.solids_mm];
  let left = tops?.floors || tops?.higher ? { ...tops, floors: tops.floors ?? [], higher: tops.higher ?? [] } : null;
  for (const { row, stairs: flights, lo, hi, boxes } of levels) {
    const its = (r) => Math.abs(r.top_mm - row.top_mm) <= 20 && [0, 1].every((k) => (r.at_mm?.[k] ?? 0) > lo[k] && (r.at_mm?.[k] ?? 0) < hi[k]), seen = left ? [...left.floors, ...left.higher].filter(its).length : 0;
    if (!seen) solids.push(...boxes);
    else if (flights.length || seen > 1) {
      floors.push(row);
      stairs.push(...flights);
      left = { ...left, floors: left.floors.filter((r) => !its(r)), higher: left.higher.filter((r) => !its(r)) };
    }
  }
  return { record: { ...record, geometry: { ...g, solids_mm: solids.slice(0, 64), ...(floors.length ? { floors } : {}) } }, stairs, left: left ?? tops };
}

/** What of it is in a walker's way, in a line; nothing for a thing that fills its box. */
const wayOf = ({ geometry: { solids_mm: boxes, bounds_mm: [w, , d], stairs = [] } }) => {
  const up = stairs.length ? { steps: `Its steps are stairs: one goes up them to its floor at ${[...new Set(stairs.map((s) => s.top_mm / 1000))].join(' and ')} m.` } : {};
  if (boxes.length < 2 && !boxes.some(([cx, cz]) => cx || cz)) return up;
  const side = Math.max(w, d), stand = boxes.length === 1 ? 'one box stands' : `${boxes.length} boxes stand`;
  // Over 60 m a side the cells it is told in are coarser than a body's margin.
  const gaps = side > 60_000 ? `In a model this wide a gap is surely open from ${Math.ceil(side / 160 * 3 / 100) / 10} m.` : 'A gap lets everyone in from 0.95 m, most from 0.7 m.';
  const left = boxes.length >= MOST ? ' It has very many parts: the smallest may be left out, and one walks through them.' : '';
  return { walk: `Its walls are walls and its gaps are open: ${stand} in a walker's way (\`geometry.solids_mm\` of the record), nothing above 1.8 m does. ${gaps}${left}`, ...up };
};
/** What a model that moves does in the world, in one line: only what fits as it is keeps its movement (models/, `movement.dropped`). */
const movementOf = ({ moves }) => {
  if (!moves) return {};
  const name = moves.plays ? ` "${moves.plays}"` : '';
  return { movement: `Its movement stays: the page plays${name} over and over${moves.clips > 1 ? `, one of its ${moves.clips}: the one called "Idle", else "Swim" or "Fly", else the first` : ''}.` };
};

/** What to ask the owner for, when the command didn't say it. What stands keeps its words, and the same command places another: so `stands`, the thing just placed, goes first. */
const advice = (a, record, stands) => {
  const again = `${stands ? `\`remove ${stands}\` (what stands keeps its words), then ` : ''}the same command`;
  return {
    ...(a.about ? {} : { about: `Souls read of it: "${record.text[record.card.text]}" Ask your owner how it looks, then ${again} with --about '<one line>'` }),
    ...(a.aliases ? {} : { names: `Souls find it only as "${a.kind.split(':')[1].replaceAll('_', ' ')}": say what else people call it, ${again} with --alias '<other name>'` }),
  };
};

/**
 * `adopt`, in order: the file read and held to the limits; `--like`'s kind found and fitted (adopt.no-seat stops here,
 * nothing sent); uploaded; the record's tops and model written; saved; defined; placed when asked. `io`: `ask` (the
 * creator's daemon), `library` (the home's kinds), `keepUpload` and `withTops` (souls-god.mjs, souls#6468) and `place`
 * (`(kind, record, where) => answer`). Gives the answer to print.
 */
export async function runAdopt(a, { home, ask, library, keepUpload, withTops, place }) {
  if (!existsSync(a.file) || !statSync(a.file).isFile()) throw refused('adopt.no-file', `${a.file} is not a file here`);
  let like = null;
  if (a.like) {
    like = library.find((e) => e.kind === a.like || e.kind.split('@')[0] === a.like || e.kind.split(':').pop() === a.like) ?? null;
    if (!like) throw refused('adopt.unknown-kind', `no kind ${a.like} in this home's library: \`find <words>\` names one`);
  }
  // A GLB the world takes goes as it is, and so does the light file made and shown before; anything else, or one with the
  // owner's answers, is made light here first, and then nothing is sent: they see what was changed before the world has it.
  const folder = join(home, 'models-made', a.kind.replace(':', '.')), light = join(folder, 'rich.glb');
  const shown = !a.answers && existsSync(light) && realpathSync(light) === realpathSync(a.file);
  let file = a.file, made = null;
  if (!shown && (a.answers || !/\.glb$/i.test(a.file) || statSync(a.file).size > READS.file || !fits(readFileSync(a.file)))) {
    const done = await madeForWorld(a.file, folder, a.answers ?? {}, a.kind.split(':')[1]);
    if (done.stop) return done.stop;
    ({ file, made } = done);
  }
  // A file that goes as it is keeps its shapes and pictures to the byte; only a material the page would show wrong is set right.
  let surfaces = {};
  if (!made && !shown) {
    const { mended } = await import('./models/mend.mjs'), { bytes, findings } = mended(readFileSync(file));
    if (findings.length) {
      mkdirSync(folder, { recursive: true });
      const to = join(folder, 'mended.glb');
      // Never over the owner's own file, should they have taken it out of that very folder.
      file = existsSync(to) && realpathSync(to) === realpathSync(file) ? join(folder, 'mended-again.glb') : to;
      writeFileSync(file, bytes);
      surfaces = { mended: tell(findings) };
    }
  }
  const bytes = readFileSync(file), lit = bytes.includes('"emissiveTexture"') ? await import('./models/glow-pictures.mjs') : null;
  const facts = glbFacts(bytes, lit?.averages);
  const over = overLimit(facts);
  if (over) throw over;
  const { record: fit, fitted } = fitRecord({ kind: a.kind, facts, like, about: a.about }), record = withAliases(fit, a.aliases);
  if (made) {
    return { ok: true, sent: false, kind: a.kind, made, measured: { bounds_mm: facts.bounds_mm, triangles: facts.triangles }, next: withLight(a, file),
      note: 'Nothing was sent. Tell your owner `made.told`, and look at the file if you can; `next` brings it into the world.' };
  }

  if (a.dry) {
    // `check adopt`: the record as it is defined, but for the model, whose name in the world only its upload gives
    const { model: _, ...looks } = record.looks, tried = await ask({ op: 'check', ops: [{ op: 'define', name: 1, entry: JSON.stringify({ ...record, looks }) }] });
    return { ok: tried.ok !== false, sent: false, kind: a.kind, measured: { bounds_mm: facts.bounds_mm, triangles: facts.triangles, tops_mm: facts.tops.map((t) => t.top_mm) }, ...movementOf(facts), fitted, record,
      ...(tried.ok === false ? { code: tried.code ?? 'adopt.define', detail: tried.detail ?? 'the world refused the record' } : { note: `Nothing was sent. The model is within the limits, and its record is good as this client reads it; not tried: the upload itself${a.place ? ', and the place, which is looked for once the kind is there' : ''}.` }) };
  }

  const up = await ask({ op: 'upload', path: file }, 120_000);
  if (up?.ok === false) return up;
  const kept = keepUpload(home, up);
  if (up.state === 'held') {
    return { ok: false, code: 'adopt.held', hash: up.hash, detail: 'the world holds every upload for its host to review: the model is kept, and nothing is defined until the world\'s host releases it; adopt it again then' };
  }
  record.looks.model = `upload:${up.hash}`;
  let floors = { floors_written: 0 };
  try {
    const own = withLevels(record, facts.levels, up.tops);
    record.geometry = own.record.geometry;
    // The stairs come last: they lead to these floors, not to every other top of the model.
    const t = withTops(record, { ...up, tops: own.left });
    Object.assign(record, t.record, own.stairs.length ? { geometry: { ...t.record.geometry, stairs: own.stairs } } : {});
    floors = { floors_written: t.record.geometry.floors?.length ?? 0, ...(t.too_high.length ? { not_written: t.too_high } : {}) };
  } catch (e) { floors = { floors_written: 0, tops: e.code ?? 'not measured' }; }

  const recordFile = ownRecord(home, a.kind), { off, lights } = wroteIn(recordFile, record.looks.model);
  if (off.length) record.looks.gives_off = off;
  if (lights) record.looks.lights = lights;
  mkdirSync(join(home, 'kinds-own'), { recursive: true });
  const define = () => {
    writeFileSync(recordFile, JSON.stringify(record, null, 2) + '\n');
    return ask({ op: 'edit', ops: [{ op: 'define', name: 1, entry: JSON.stringify(record) }] });
  };
  let defined = await define(), still;
  if (NOT_DRIVEN_YET.test(defined.detail ?? '') && record.vehicle) {
    delete record.vehicle;
    still = `this world runs an older release, where nothing a creator makes can be driven: Souls get in and out of it, and it stays where it is put. When the world is newer, the same command under another --name makes one that goes`;
    defined = await define();
  }
  const said = { ok: defined.ok !== false, kind: a.kind, hash: up.hash, ...(kept ?? {}), saved: `kinds-own/${a.kind.replace(':', '.')}.json`,
    measured: { bounds_mm: facts.bounds_mm, triangles: facts.triangles, tops_mm: facts.tops.map((t) => t.top_mm) }, ...movementOf(facts), ...wayOf(record), ...surfaces, fitted, ...floors,
    ...(off.length ? { gives_off: `kept from the record before (${off.length}): see that it still comes from the right spot` } : {}), ...lightsSaid(record.looks.lights, lights),
    ...(still ? { still } : {}), defined, record, edit: `edit ${ownRecord(home, a.kind)}, then \`define\` it: a new revision`,
    ...advice(a, record) };
  if (defined.ok === false) return { ...said, code: defined.code ?? 'adopt.define', detail: defined.detail ?? 'the world refused the record' };
  if (a.place) {
    const placed = await place(a.kind, record, a.place);
    return { ...said, ...advice(a, record, placed?.ok === false ? undefined : placed?.names?.[1]), ok: placed?.ok !== false, placed, ...(placed?.ok === false ? { code: placed.code, detail: placed.detail } : {}) };
  }
  return said;
}
