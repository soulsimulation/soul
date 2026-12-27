// What a script of an agent's own imports to write a model by code (`god model <name>` puts the way to it into the home's `models-own/`):
// the shapes, the skins, and `make`, which writes the file a world takes and a picture of it from four sides, and says what is wrong with it.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join as inFolder, resolve } from 'node:path';
import { drawn, shaded } from './draw.mjs';
import { fileOf, finished, Form } from './forms.mjs';
import { LIMITS } from './limits.mjs';
import { writePng } from './png.mjs';

export { around, ball, box, dice, extrude, join, lathe, loft, lump, rod, row, sheet, swell, tube, wall } from './forms.mjs';
export { brick, cloth, glass, glowing, metal, mix, paint, plaster, rust, scales, shade, skin, stone, wood } from './skins.mjs';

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

/** What an agent would want to mend, in words. */
export function wrongWith(form, { bytes, materials }) {
  const said = [], [lo, hi] = form.box, floats = loose(form), by = new Map();
  if (lo[1] > 0.02) said.push(`it begins ${m(lo[1])} m above the ground: .at(0, ${-m(lo[1])}, 0)`);
  if (lo[1] < -0.05) said.push(`it reaches ${m(-lo[1])} m under the ground, where nobody sees it`);
  if (Math.hypot(lo[0] + hi[0], lo[2] + hi[2]) > 0.4 * Math.max(hi[0] - lo[0], hi[2] - lo[2])) said.push(`its middle is at x ${m((lo[0] + hi[0]) / 2)}, z ${m((lo[2] + hi[2]) / 2)}: a world stands it on x 0, z 0`);
  if (floats.length) said.push(`${floats.length === 1 ? 'one part touches' : `${floats.length} parts touch`} nothing and would hang in the air: ${floats.slice(0, 3).map((f) => `at ${place(f.at)}, ${m(Math.max(...f.size))} m`).join('; ')}`);
  for (const p of form.pieces) by.set(p.skin?.name ?? 'plain', (by.get(p.skin?.name ?? 'plain') ?? 0) + p.index.length / 3);
  if (form.triangles > LIMITS.triangles || bytes > LIMITS.bytes) said.push(`too heavy: ${form.triangles} triangles (at most ${LIMITS.triangles}), ${bytes} bytes (at most ${LIMITS.bytes}). Most triangles are in ${[...by].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n, t]) => `${n} (${t})`).join(', ')}; fewer sides, smooth or detail there, or smaller points in a skin`);
  if (materials > 24) said.push(`${materials} skins: each is drawn on its own; plain colours cost nothing (paint, or .tint over one skin)`);
  return said;
}

/**
 * Writes `<name>.glb` and `<name>.png` beside the script and prints one line of JSON. `about`: how it looks, in the owner's words; `soft`: the
 * shade in corners, 0 to 1; `near`: also `<name>-near.png`, only this box of it, [[x, y, z], [x, y, z]].
 */
export function make(name, form, { about, soft = 0.65, near, folder = dirname(resolve(process.argv[1] ?? '.')), command = 'node ~/.souls/soul.mjs' } = {}) {
  const from = performance.now();
  if (!/^[a-z0-9][a-z0-9_]{0,40}$/.test(name)) throw new Error('make: a name of small letters, digits and _');
  const made = finished(form);
  made.mesh = soft ? shaded(made.mesh, soft) : made.mesh;
  const bytes = fileOf(made, name), file = inFolder(folder, `${name}.glb`), picture = inFolder(folder, `${name}.png`), wrong = wrongWith(form, { bytes: bytes.length, materials: made.materials.length });
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, bytes);
  writeFileSync(picture, writePng(drawn(made, { side: 560 })));
  if (near) writeFileSync(inFolder(folder, `${name}-near.png`), writePng(drawn(made, { near, sides: ['front', 'left'], side: 760 })));
  const [wide, high, deep] = form.size.map(m), said = {
    ok: true, file, size_m: { wide, high, deep }, triangles: form.triangles, bytes: bytes.length, skins: made.materials.length, seconds: m((performance.now() - from) / 1000), ...(wrong.length ? { mend: wrong } : {}),
    look: picture, then: `Open the picture: front, left side, behind, above; the grey person is 1.7 m. Mend what does not look like it, run this again, then place it.`,
    next: `${command} god adopt ${file} --name mine:${name} --about '${String(about ?? '<how it looks>').replace(/'/g, '’')}' --place --at <x,z>`,
  };
  console.log(JSON.stringify(said));
  return said;
}
