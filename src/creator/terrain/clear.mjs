// Land that keeps clear of the buildings (soulsimulation/soulsimulation#11633): the world never changes the ground under a building
// (`sim::edit::terrain`, a thing with a room on a floor), so a hill or a lake whose edge reaches one was refused whole. Here it is
// made as it was meant: a little smaller about the same middle, or, when that would leave too little of it, as large as asked at
// the nearest middle that is free. The caller says first what differs from what was asked.
//
// Nothing here knows how a landform is made: `judge(words)` makes one and names the buildings on the ground it changes, the
// same cells the world compares, so what is found clear here is clear there.

import { allFields, childrenOf, idText, plainKind } from '../../brief/copy.mjs';

const SURFACES = 14, ONE_UM = 1e6;
/** How much of the radius asked for a smaller one must keep to be made at once, and how much when free ground is only further off than
 *  it is wide: less is another thing than what was asked. */
export const KEEPS = 0.6, LEAST = 0.25;
const num = (v) => (typeof v === 'bigint' ? Number(v) : v);

/** A point of a frame that stands at `pose` (a record's field 7), in the frame that pose is in. */
function out([x, y, z], pose) {
  const [px, py, pz] = (pose?.get(2) ?? [0, 0, 0]).map(num), q = (pose?.get(3) ?? [1, 0, 0, 0]).map(num), l = Math.hypot(...q) || 1;
  const [w, i, j, k] = q.map((c) => c / l), t = [2 * (j * z - k * y), 2 * (k * x - i * z), 2 * (i * y - j * x)];
  return [px + x + w * t[0] + j * t[2] - k * t[1], py + y + w * t[1] + k * t[0] - i * t[2], pz + z + w * t[2] + i * t[1] - j * t[0]];
}

/** The buildings among the records `hashes` (the open ground's children): `[{ id, kind, box: [x0, z0, x1, z1] m }]`, the box round
 *  the tops of the floors that hold a room, however deep they are in it (a courtyard's houses), as the world draws it. */
export function buildingsAmong(copy, hashes, read) {
  const found = [];
  for (const hash of new Set(hashes)) {
    const m = read(hash);
    if (!m || plainKind(m.get(2)) === 'eden:place') continue;
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    // each with its poses, its own first; what is in a room is not looked through
    for (const todo = [[m, [m.get(7)]]]; todo.length;) {
      const [f, poses] = todo.pop(), kids = childrenOf(copy, f, read).map(read).filter(Boolean), rooms = kids.filter((c) => plainKind(c.get(2)) === 'eden:room');
      for (const c of kids) if (!rooms.includes(c)) todo.push([c, [c.get(7), ...poses]]);
      if (!rooms.length || plainKind(f.get(2)) !== 'eden:floor') continue;
      for (const [y, ring] of allFields(copy, f).get(SURFACES) ?? []) {
        for (const [x, z] of ring) {
          const p = poses.reduce(out, [x, y, z].map((v) => num(v) * 1000)), [u, v] = [p[0] / ONE_UM, p[2] / ONE_UM];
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

const pair = (v) => String(v).split(',').map(Number), boxRound = (ring) => [0, 1].map((i) => { const c = ring.map((p) => p[i]); return [Math.min(...c), Math.max(...c)]; });
const sized = (size, q) => String(size).split('x').map((v) => cm(Number(v) * q)).join('x');

/**
 * How large the landform is that the words `a` ask for: `{ middle, reach, round, at(q), size(q) }`: metres from its middle to its edge,
 * whether that is one number all round, the same words at `q` times that size, and that size said. Null for one along a path, whose
 * size is its course. `outline`: the landform's own, for a size that nobody gave.
 */
export function sizeIn(a, outline) {
  if (a.path !== undefined) return null;
  const like = (more) => ({ ...a, ...more });
  const across = (middle, w, d, at) => ({ middle, reach: Math.max(w, d) / 2, round: false, at, size: (q) => `${cm(w * q)} by ${cm(d * q)} m` });
  const about = (middle, r, at) => ({ middle, reach: r, round: true, at, size: (q) => `${cm(r * q)} m from its middle to its edge` });
  if (a.area !== undefined) {
    let ring; try { ring = JSON.parse(String(a.area)); } catch { return null; }
    const [[x0, x1], [z0, z1]] = boxRound(ring), c = [(x0 + x1) / 2, (z0 + z1) / 2];
    return across(c, x1 - x0, z1 - z0, (q) => like({ area: JSON.stringify(ring.map(([x, z]) => [cm(c[0] + (x - c[0]) * q), cm(c[1] + (z - c[1]) * q)])), ...(a.span === undefined ? {} : { span: sized(a.span, q) }) }));
  }
  if (a.rect !== undefined) { const [x, z, w, d] = pair(a.rect); return across([x, z], w, d, (q) => like({ rect: [x, z, cm(w * q), cm(d * q)].join(',') })); }
  if (a.circle !== undefined) { const [x, z, r] = pair(a.circle); return about([x, z], r, (q) => like({ circle: [x, z, cm(r * q)].join(',') })); }
  const at = pair(a.at ?? a.near), middle = [at[0], at.at(-1)];
  if (a.radius === undefined && a.size !== undefined) { const [w, d = w] = String(a.size).split('x').map(Number); return across(middle, w, d, (q) => like({ size: sized(a.size, q) })); }
  if (a.radius === undefined && a.width !== undefined) return about(middle, Number(a.width) / 2, (q) => like({ width: cm(a.width * q) }));
  const r = a.radius === undefined ? cm(Math.max(...boxRound(outline).map(([lo, hi]) => (hi - lo) / 2))) : Number(a.radius);
  return about(middle, r, (q) => like({ radius: cm(r * q) }));
}

/**
 * What to make instead of the landform `a`, which stands on the ground of the buildings `hit`: `{ smaller, beside }`, each
 * `{ words, said, differs, made }` or null, `said()` the command for it.
 * `judge(words)`: the landform those words make, `{ hit, souls, ... }` (`souls`: how many stand where it changes the ground), or null when they make none; `further(words, dx, dz)`: `[words, () =>
 * the command]` for the same so many metres further on; `free(words)`: whether nothing but a building could keep it from lying there.
 */
export function clearOf(a, hit, { outline, judge, further, free = () => true, least = 4, most = 80 }) {
  const names = `${hit.slice(0, 2).map((b) => `${b.kind} ${b.id}`).join(' and ')}${hit.length > 2 ? ` and ${hit.length - 2} more` : ''}`, stands = hit.length > 1 ? 'stand' : 'stands';
  const size = sizeIn(a, outline);
  let smaller = null, beside = null;
  if (size) {
    const { middle, reach, round } = size, near = Math.min(...hit.map((b) => farFrom(middle, b.box))), step = Math.max(0.5, Math.round(reach / 25) / 2);
    // down from the nearest wall, for the ground changes by whole cells; each tried as the world will judge it
    for (let r = Math.floor(Math.min(round ? near : Infinity, reach - 0.5) * 2) / 2, k = 0; near > 0 && r >= 1 && k < 24; k++, r -= step) {
      const words = size.at(r / reach), made = judge(words);
      if (!made || made.hit.length) continue;
      smaller = { words, said: further(words, 0, 0)[1], made, keeps: r / reach, differs: `${size.size(r / reach)}, not ${size.size(1).replace(/ m from.*/, '')}: ${names} ${stands} ${cm(near)} m from its middle` };
      break;
    }
    if (smaller && smaller.keeps >= KEEPS) return { smaller, beside };
  }
  search: for (let far = least; far <= most; far += Math.max(4, Math.round(most / 20))) {
    for (let k = 0; k < 16; k++) {
      const [dx, dz] = [Math.cos, Math.sin].map((f) => Math.round(far * f((k * Math.PI) / 8))), [words, said] = further(a, dx, dz);
      if (!free(words)) continue;
      const made = judge(words);
      if (!made || made.hit.length || made.souls) continue;
      beside = { words, said, made, near: !size || Math.hypot(dx, dz) <= 2 * size.reach, differs: `${cm(Math.hypot(dx, dz))} m further on (${[dx && `${Math.abs(dx)} m ${dx > 0 ? 'east' : 'west'}`, dz && `${Math.abs(dz)} m ${dz > 0 ? 'south' : 'north'}`].filter(Boolean).join(', ')}): ${names} ${stands} where the ground would change` };
      break search;
    }
  }
  return { smaller, beside };
}
/** Of the two that `clearOf` found, the one to make: one that keeps most of its size, else the one beside when that is no further off than
 *  the landform is wide, else a smaller one that is still what was asked for, else the one beside. */
export const chosen = ({ smaller, beside }) => (smaller?.keeps >= KEEPS ? smaller : beside?.near ? beside : smaller?.keeps >= LEAST ? smaller : beside);
/** `clearOf`'s two as finished commands, for whoever asked for it --exact; a lake of 28 m made 3 m wide is none beside a whole one. */
export const waysOut = ({ smaller, beside }) => [smaller && (smaller.keeps >= LEAST || !beside) && `smaller: \`${smaller.said()}\``, beside && `beside it: \`${beside.said()}\``].filter(Boolean).join('; or ');
