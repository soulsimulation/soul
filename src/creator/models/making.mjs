// What a script of an agent's own imports to write a model by code (`god model <name>` puts the way to it into the home's `models-own/`):
// the shapes, the skins, and `make`, which writes the file a world takes and a picture of it from four sides, and says what is wrong with it (soulsimulation/soulsimulation#11550).
import { closeSync, existsSync, mkdirSync, openSync, readSync, writeFileSync } from 'node:fs';
import { basename, dirname, join as inFolder, resolve } from 'node:path';
import { commandPath, quotedWords } from '../../cli/command-names.mjs';
import { drawn, shaded } from './draw.mjs';
import { fileOf, finished, Form } from './forms.mjs';
import { LIMITS } from './limits.mjs';
import { writePng } from './png.mjs';

export { around, ball, box, dice, extrude, join, lathe, loft, lump, rod, row, sheet, swell, tube, wall } from './forms.mjs';
export { brick, cloth, glass, glowing, metal, mix, paint, plaster, rust, scales, shade, skin, stone, wood } from './skins.mjs';

const MADE = 'Soul client, drawn';
/** Writes `bytes` to `file`, over an earlier one of this client's making (its mark is among a file's first bytes), never over anything else that is there. */
function put(file, bytes, hint = 'give your model another name') {
  if (existsSync(file)) {
    const first = Buffer.alloc(200), f = openSync(file, 'r');
    try {
      readSync(f, first, 0, 200, 0);
    } finally {
      closeSync(f);
    }
    if (!['soul model workshop', MADE].some((x) => first.includes(x))) throw Object.assign(new Error(`${basename(file)} is there already and this client did not make it, so it stays: ${hint}`), { code: 'look.file-there' });
  }
  writeFileSync(file, bytes);
}
/** A raster as a picture beside its model. */
export const picture = (file, raster, hint) => put(file, writePng(raster, { made: MADE }), hint);
/** A file as one word of a command. */
export const oneWord = (file) => (process.platform === 'win32' ? commandPath(file) : /^[\w@+=:,./~-]+$/.test(file) ? file : quotedWords(file));

const m = (x) => +x.toFixed(2), place = (p) => p.map(m).join(', ');

/** What touches nothing that reaches the ground: `[{ at, size }]`, the largest first. A thing in the air looks like a fault. */
export function loose(form, near = 0.015) {
  const boxes = form.pieces.map((p) => new Form([p]).box), low = Math.min(...boxes.map(([lo]) => lo[1])), group = boxes.map((_, i) => i);
  const head = (i) => {
    while (group[i] !== i) i = group[i] = group[group[i]];
    return i;
  };
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[a][0][0] - boxes[b][0][0]);
  for (const [n, i] of order.entries()) {
    for (let k = n + 1; k < order.length && boxes[order[k]][0][0] <= boxes[i][1][0] + near; k++) {
      const j = order[k];
      if ([1, 2].every((a) => boxes[i][0][a] <= boxes[j][1][a] + near && boxes[j][0][a] <= boxes[i][1][a] + near)) group[head(i)] = head(j);
    }
  }
  const down = new Set(boxes.flatMap(([lo], i) => (lo[1] <= low + 0.02 ? [head(i)] : []))), up = new Map();
  for (const [i, [lo, hi]] of boxes.entries()) {
    const h = head(i);
    if (down.has(h)) continue;
    const was = up.get(h) ?? [[...lo], [...hi]];
    up.set(h, [was[0].map((x, k) => Math.min(x, lo[k])), was[1].map((x, k) => Math.max(x, hi[k]))]);
  }
  return [...up.values()].map(([lo, hi]) => ({ at: lo.map((x, k) => (x + hi[k]) / 2), size: hi.map((x, k) => x - lo[k]) })).sort((a, b) => Math.max(...b.size) - Math.max(...a.size));
}

/** Where two parts have a surface in one plane, facing one way: `[[x, y, z], ...]`. On a page the two fight for every point, and it flickers. */
export function flickers(form, deep = 0.012) {
  const planes = new Map(), found = [], parts = new Set();
  for (const [part, { at, index }] of form.pieces.entries()) {
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => at.slice(index[i + k] * 3, index[i + k] * 3 + 3)), u = b.map((x, k) => x - a[k]), v = c.map((x, k) => x - a[k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
      if (l < 8e-4 || (n[1] / l < -0.9 && Math.max(a[1], b[1], c[1]) < 0.03)) continue; // tiny, or what lies on the ground
      const way = n.map((x) => x / l), off = a.reduce((s, x, k) => s + x * way[k], 0), drop = way.map(Math.abs).indexOf(Math.max(...way.map(Math.abs))), flat = [a, b, c].map((p) => p.filter((_, k) => k !== drop)), key = `${way.map((x) => Math.round(x * 60))} ${Math.round(off / 0.0015)}`;
      if (!planes.has(key)) planes.set(key, []);
      planes.get(key).push({ part, flat, low: Math.min(...flat.map((p) => p[0])), high: Math.max(...flat.map((p) => p[0])), middle: a.map((x, k) => (x + b[k] + c[k]) / 3) });
    }
  }
  // two triangles lie over one another unless a line along a side of either parts them
  const over = (p, q) => [p, q].every((t) => t.every((a, i) => {
    const b = t[(i + 1) % 3], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, side = (r) => ((b[1] - a[1]) * (r[0] - a[0]) - (b[0] - a[0]) * (r[1] - a[1])) / l, [x, y] = [p, q].map((s) => s.map(side));
    return Math.min(Math.max(...x), Math.max(...y)) - Math.max(Math.min(...x), Math.min(...y)) > deep;
  }));
  for (const list of planes.values()) {
    list.sort((a, b) => a.low - b.low);
    for (const [i, p] of list.entries()) {
      for (let k = i + 1; k < list.length && list[k].low < p.high - deep; k++) {
        const q = list[k], pair = `${Math.min(p.part, q.part)} ${Math.max(p.part, q.part)}`;
        if (p.part === q.part || parts.has(pair) || !over(p.flat, q.flat)) continue;
        parts.add(pair);
        found.push(p.middle.map((x, m) => (x + q.middle[m]) / 2));
      }
    }
  }
  return found;
}

/** Wide surfaces that lean one way at two heights or more, with next to none that are level and no level deck: a ship turned whole, its decks with it. In words, or null: a roof
 *  slopes at one height, or over walls that are level. A thing's floors are level, so nobody stands on such a deck (soulsimulation/soulsimulation#11745). */
export function leans(form, command = 'node ~/.souls/soul.mjs') {
  const ways = new Map(), flat = 'level';
  let level = 0;
  for (const { at, index } of form.pieces) {
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => at.slice(index[i + k] * 3, index[i + k] * 3 + 3)), u = b.map((x, k) => x - a[k]), v = c.map((x, k) => x - a[k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n), up = n[1] / l;
      if (!(l > 0) || up < Math.cos(LEANS[1])) continue;
      if (up > Math.cos(LEANS[0])) level += l / 2;
      const way = n.map((x) => x / l), key = up > Math.cos(LEANS[0]) ? flat : `${Math.round(way[0] * 50)} ${Math.round(way[2] * 50)}`, high = Math.round(a.reduce((s, x, k) => s + x * way[k], 0) * 10) / 10;
      if (!ways.has(key)) ways.set(key, { up, decks: new Map() });
      const { decks } = ways.get(key), d = decks.get(high) ?? { high, area: 0, lo: [Infinity, Infinity], hi: [-Infinity, -Infinity] };
      for (const p of [a, b, c]) for (const [k, x] of [p[0], p[2]].entries()) d.lo[k] = Math.min(d.lo[k], x), d.hi[k] = Math.max(d.hi[k], x);
      decks.set(high, { ...d, area: d.area + l / 2 });
    }
  }
  const size = (d) => d.hi.map((x, k) => x - d.lo[k]), sum = (l) => l.reduce((s, d) => s + d.area, 0);
  const wide = ({ decks }) => [...decks.values()].filter((d) => d.area >= 4 && Math.min(...size(d)) >= 2);
  if (ways.has(flat) && wide(ways.get(flat)).length) return null; // a deck is level already
  const [most] = [...ways.values()].map((w) => ({ up: w.up, decks: wide(w) })).sort((a, b) => sum(b.decks) - sum(a.decks));
  if (!most?.decks.length || sum(most.decks) < 15 || level > sum(most.decks) / 10) return null;
  const highs = most.decks.map((d) => d.high);
  if (Math.max(...highs) - Math.min(...highs) < 1) return null;
  const degrees = Math.round((Math.acos(most.up) * 180) / Math.PI), [w, d] = size(most.decks.sort((a, b) => b.area - a.area)[0]).map(Math.round);
  return `its wide surfaces lean ${degrees} degrees, the largest ${w} by ${d} m, and a thing's floors are level: no Soul can stand on these. If someone is meant to stand there, keep that deck level and tilt only the hull around it: join(hull.turn(...), deck). How it becomes a floor, with a stair up to it: \`${command} god help assets\`, \`--tops\``;
}
/** From how far to how far off level a surface leans as a deck does, radians: less is as good as level, more is a slope or a roof. */
const LEANS = [2, 20].map((d) => (d * Math.PI) / 180);

/** What a thing of which many stand usually weighs: a stall, a cart, a tree. */
export const USUAL = { triangles: 12_000, bytes: 500_000 };
/** Where a heavy model's triangles are, in words, the most first: a hint, since one statue in the middle of a place may weigh more. Null when it is as light as usual. */
export function lighter(form, bytes) {
  if (form.triangles <= USUAL.triangles * 1.25 && bytes <= USUAL.bytes * 1.5) return null;
  const like = new Map(), pictures = new Map();
  for (const p of form.pieces) {
    const n = p.index.length / 3, k = `${p.skin?.name ?? 'plain'} ${n}`, [lo, hi] = new Form([p]).box, had = like.get(k) ?? { many: 0, n, skin: p.skin?.name ?? 'plain', size: 0 };
    like.set(k, { ...had, many: had.many + 1, size: Math.max(had.size, ...hi.map((x, i) => x - lo[i])) });
    if (p.skin?.draw) pictures.set(p.skin, p.skin.points);
  }
  const most = [...like.values()].sort((a, b) => b.many * b.n - a.many * a.n).slice(0, 4).map((g) => `${g.many * g.n} in ${g.many === 1 ? 'one part' : `${g.many} parts`} of ${g.skin} (${g.many === 1 ? '' : 'each '}${g.n}, ${m(g.size)} m)`), large = [...pictures].filter(([, n]) => n > 256).length;
  return `usual for a thing of which many stand: about ${USUAL.triangles} triangles and ${USUAL.bytes / 1e6} MB. This has ${form.triangles} and ${m(bytes / 1e6)} MB: fine for one that stands alone; for many, take from where it is not seen: ${most.join('; ')}. Fewer \`sides\`, \`smooth\`, \`across\` and \`along\` in small parts${large ? `, and \`points: 256\` in ${large === 1 ? 'the skin' : `the ${large} skins`} of more` : ''}`;
}

/** What an agent would want to mend, in words. */
export function wrongWith(form, { bytes, materials }) {
  const said = [], [lo, hi] = form.box, floats = loose(form), by = new Map();
  if (Math.max(...form.size) < 0.01) said.push('it has no size: under 1 cm in every direction');
  if (lo[1] > 0.02) said.push(`it begins ${m(lo[1])} m above the ground: .at(0, ${-m(lo[1])}, 0)`);
  if (lo[1] < -0.05) said.push(`it reaches ${m(-lo[1])} m under the ground, where nobody sees it`);
  if (Math.hypot(lo[0] + hi[0], lo[2] + hi[2]) > 0.4 * Math.max(hi[0] - lo[0], hi[2] - lo[2])) said.push(`its middle is at x ${m((lo[0] + hi[0]) / 2)}, z ${m((lo[2] + hi[2]) / 2)}: a world stands it on x 0, z 0`);
  if (floats.length) said.push(`${floats.length === 1 ? 'one part touches' : `${floats.length} parts touch`} nothing and would hang in the air: ${floats.slice(0, 3).map((f) => `at ${place(f.at)}, ${m(Math.max(...f.size))} m`).join('; ')}`);
  const twice = flickers(form);
  if (twice.length) said.push(`${twice.length === 1 ? 'one place where two parts have' : `${twice.length} places where parts have`} a surface in the same plane, which flickers on a page (this picture does not show it): ${twice.slice(0, 3).map((p) => `at ${place(p)}`).join('; ')}. Move one 5 mm, or let them meet edge to edge`);
  for (const p of form.pieces) by.set(p.skin?.name ?? 'plain', (by.get(p.skin?.name ?? 'plain') ?? 0) + p.index.length / 3);
  if (form.triangles > LIMITS.triangles || bytes > LIMITS.bytes) said.push(`too heavy: ${form.triangles} triangles (at most ${LIMITS.triangles}), ${bytes} bytes (at most ${LIMITS.bytes}). Most triangles are in ${[...by].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n, t]) => `${n} (${t})`).join(', ')}; fewer sides, smooth or detail there, or smaller points in a skin`);
  if (materials > 24) said.push(`${materials} skins: each is drawn on its own; plain colours cost nothing (paint, or .tint over one skin)`);
  return said;
}

/**
 * Writes `<name>.glb` and `<name>-look.png` beside the script and prints one line of JSON. `about`: how it looks, in the owner's words; `soft`: the
 * shade in corners, 0 to 1; `near`: also `<name>-near.png`, only this box of it, [[x, y, z], [x, y, z]].
 */
export function make(name, form, { about, soft = 0.65, near, folder = dirname(resolve(process.argv[1] ?? '.')), command = 'node ~/.souls/soul.mjs' } = {}) {
  const from = performance.now();
  if (!/^[a-z0-9][a-z0-9_]{0,40}$/.test(name)) throw new Error('make: a name of small letters, digits and _');
  const made = finished(form);
  made.mesh = soft ? shaded(made.mesh, soft) : made.mesh;
  const bytes = fileOf(made, name), file = inFolder(folder, `${name}.glb`), look = inFolder(folder, `${name}-look.png`), wrong = wrongWith(form, { bytes: bytes.length, materials: made.materials.length }), heavy = lighter(form, bytes.length), leaning = leans(form, command);
  mkdirSync(folder, { recursive: true });
  put(file, bytes);
  picture(look, drawn(made, { side: 560 }));
  if (near) picture(inFolder(folder, `${name}-near.png`), drawn(made, { near, sides: ['front', 'left'], side: 760 }));
  const [wide, high, deep] = form.size.map(m), said = {
    ok: true, file, size_m: { wide, high, deep }, triangles: form.triangles, bytes: bytes.length, skins: made.materials.length, seconds: m((performance.now() - from) / 1000), ...(wrong.length ? { mend: wrong } : {}), ...(heavy ? { lighter: heavy } : {}), ...(leaning ? { leans: leaning } : {}),
    look, then: `Open the picture: front, left side, behind, above; the grey person is 1.7 m. Mend what does not look like it, run this again, then place it.`,
    next: `${command} god adopt ${oneWord(file)} --name mine:${name} --about ${quotedWords(about ?? '<how it looks>')} --place --at <x,z>`,
  };
  console.log(JSON.stringify(said));
  return said;
}
