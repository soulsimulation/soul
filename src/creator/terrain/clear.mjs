// Land that keeps clear of the buildings (soulsimulation/soulsimulation#11633): the world never changes the ground under a building
// (`sim::edit::terrain`, a thing with a room on a floor), so a hill or a lake whose edge reaches one was refused whole. Here it is
// made as it was meant: a little smaller about the same middle, or, when that would leave too little of it, as large as asked at
// the nearest middle that is free. The caller says first what differs from what was asked.
//
// Nothing here knows how a landform is made: `judge(words)` makes one and names the buildings on the ground it changes, the
// same cells the world compares, so what is found clear here is clear there.

import { allFields, childrenOf, idText, plainKind } from '../../brief/copy.mjs';

const SURFACES = 14, ONE_UM = 1e6;
/** How much of the radius asked for a smaller one must keep: less is another thing than what was asked. */
export const KEEPS = 0.6;
const num = (v) => (typeof v === 'bigint' ? Number(v) : v);

/** A point of a frame that stands at `pose` (a record's field 7), in the frame that pose is in. */
function out([x, y, z], pose) {
  const [px, py, pz] = (pose?.get(2) ?? [0, 0, 0]).map(num), q = (pose?.get(3) ?? [1, 0, 0, 0]).map(num), l = Math.hypot(...q) || 1;
  const [w, i, j, k] = q.map((c) => c / l), t = [2 * (j * z - k * y), 2 * (k * x - i * z), 2 * (i * y - j * x)];
  return [px + x + w * t[0] + j * t[2] - k * t[1], py + y + w * t[1] + k * t[0] - i * t[2], pz + z + w * t[2] + i * t[1] - j * t[0]];
}

/** The buildings among the records `hashes` (the open ground's children): `[{ id, kind, box: [x0, z0, x1, z1] m }]`, the box round
 *  the tops of the floors that hold a room, as the world draws it. */
export function buildingsAmong(copy, hashes, read) {
  const found = [];
  for (const hash of new Set(hashes)) {
    const m = read(hash);
    if (!m || plainKind(m.get(2)) === 'eden:place') continue;
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const h of childrenOf(copy, m, read)) {
      const f = read(h);
      if (!f || plainKind(f.get(2)) !== 'eden:floor' || !childrenOf(copy, f, read).some((r) => plainKind(read(r)?.get(2) ?? '') === 'eden:room')) continue;
      for (const [y, ring] of allFields(copy, f).get(SURFACES) ?? []) {
        for (const [x, z] of ring) {
          const p = out(out([num(x) * 1000, num(y) * 1000, num(z) * 1000], f.get(7)), m.get(7)), [u, v] = [p[0] / ONE_UM, p[2] / ONE_UM];
          box[0] = Math.min(box[0], u); box[1] = Math.min(box[1], v); box[2] = Math.max(box[2], u); box[3] = Math.max(box[3], v);
        }
      }
    }
    if (box[0] <= box[2]) found.push({ id: idText(m.get(1)), kind: plainKind(m.get(2)), box });
  }
  return found;
}

/** Those of `buildings` that stand on one of the changed `cells` (`terrain.mjs`'s `changedCells`), as the world asks it. */
export function onChanged({ cells, cellUm }, buildings) {
  if (!cells.size || !buildings.length) return [];
  const c = (metres) => Math.floor((metres * ONE_UM) / cellUm), asked = buildings.map((b) => [b, b.box.map(c)]), hit = new Set();
  for (const key of cells) {
    const [i, j] = key.split(',').map(Number);
    for (const [b, [i0, j0, i1, j1]] of asked) if (i0 <= i && i <= i1 && j0 <= j && j <= j1) hit.add(b);
  }
  return buildings.filter((b) => hit.has(b));
}

const cm = (x) => Math.round(x * 100) / 100;
/** How far the point is from the box, metres; 0 inside it. */
export const farFrom = ([x, z], [x0, z0, x1, z1]) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));

/** The middle and the radius of a round landform asked for with `a`, or null for one of another shape. `radius`: what the verb takes
 *  when none was given. */
export function roundOf(a, radius) {
  if (a.path !== undefined || a.area !== undefined || a.rect !== undefined) return null;
  const [x, z, r] = a.circle !== undefined ? String(a.circle).split(',').map(Number) : [...String(a.at ?? '').split(',').map(Number).slice(0, 2), Number(a.radius ?? radius)];
  return [x, z, r].every(Number.isFinite) && r > 0 ? { middle: [x, z], r } : null;
}
/** The same words with the radius `r`. */
export const withRadius = (a, r) => (a.circle !== undefined ? { ...a, circle: [...String(a.circle).split(',').slice(0, 2), r].join(',') } : { ...a, radius: r });

/**
 * What to make instead of the landform `a`, which stands on the ground of the buildings `hit`: `{ smaller, beside }`, each
 * `{ words, said, differs, made }` or null.
 * `judge(words)`: the landform those words make, `{ hit, ... }`, or null when they make none; `further(words, dx, dz)`: `[words, the
 * command]` for the same so many metres further on; `free(words)`: whether nothing but a building could keep it from lying there.
 */
export function clearOf(a, hit, { radius, judge, further, free = () => true, reach = 80 }) {
  const names = `${hit.slice(0, 2).map((b) => `${b.kind} ${b.id}`).join(' and ')}${hit.length > 2 ? ` and ${hit.length - 2} more` : ''}`, stands = hit.length > 1 ? 'stand' : 'stands';
  const round = roundOf(a, radius);
  let smaller = null, beside = null;
  if (round) {
    const { middle, r } = round, near = Math.min(...hit.map((b) => farFrom(middle, b.box)));
    // down from the nearest wall, for the ground changes by whole cells; each tried as the world will judge it
    for (let q = Math.floor(Math.min(near, r - 0.5) * 2) / 2, k = 0; q >= 1 && k < 16; k++, q -= k < 8 ? 0.5 : 2) {
      const words = withRadius(a, q), made = judge(words);
      if (!made) break;
      if (made.hit.length) continue;
      smaller = { words, said: further(words, 0, 0)[1], made, keeps: q / r, differs: `${cm(q)} m from its middle to its edge, not ${cm(r)}: ${names} ${stands} ${cm(near)} m from the middle` };
      break;
    }
    if (smaller && smaller.keeps >= KEEPS) return { smaller, beside };
  }
  search: for (let far = 4; far <= reach; far += 4) {
    for (let k = 0; k < 16; k++) {
      const [dx, dz] = [Math.cos, Math.sin].map((f) => Math.round(far * f((k * Math.PI) / 8))), [words, said] = further(a, dx, dz);
      if (!free(words)) continue;
      const made = judge(words);
      if (!made || made.hit.length) continue;
      beside = { words, said, made, differs: `${cm(Math.hypot(dx, dz))} m further on (${[dx && `${Math.abs(dx)} m ${dx > 0 ? 'east' : 'west'}`, dz && `${Math.abs(dz)} m ${dz > 0 ? 'south' : 'north'}`].filter(Boolean).join(', ')}): ${names} ${stands} where the ground would change` };
      break search;
    }
  }
  return { smaller, beside };
}
/** Of the two that `clearOf` found, the one to make: one that keeps most of its size, else the one beside, else what there is. */
export const chosen = ({ smaller, beside }) => (smaller?.keeps >= KEEPS ? smaller : beside ?? smaller);
/** `clearOf`'s two as finished commands, for whoever asked for it --exact. */
export const waysOut = ({ smaller, beside }) => [smaller && `smaller: ${smaller.said}`, beside && `beside it: ${beside.said}`].filter(Boolean).join('; or ');
