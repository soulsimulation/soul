// A named area's own ground cover as one edit (soulsimulation#8369): `ground --palette <p> --area <place>`. The
// whole-world palette (`ground --palette`, souls#8148) colours the open ground, but an area's own cover keeps drawing
// over it: the things laid on an outline that the page grows or lays there (its meadows, woods, reeds, lawns and ground
// patches; `apps/web` `ground-cover-recipe.ts`, where the smallest area that holds a point speaks for it). So one area
// changes by removing the cover laid in it and laying the palette's own ground over its outline, in one batch, and the
// whole-world answer names the areas that keep their own cover, with the command that changes one.
//
// Read from an export of the copy (`{ id, kind, parent, fields }`, outlines in mm on the open ground).

import { removeOps } from './things.mjs';
import { shapeOps } from './shapes.mjs';

const ORIGIN = 1, OUTLINE = 11, SOLIDS = 12, LINE = 16, WATER = 18, PLACE_OF = 20;
/** STAND-IN for a fact the world does not publish (soulsimulation#8371): which kinds are ground cover, and which kind
 *  lays each palette's ground. The page decides cover from its own library's def tags (`cover`, `meadow`, `forest`, the
 *  `lawn/1` maker); kind entries and the catalog carry nothing like it, so this one table names today's cover kinds by
 *  bare name, in any namespace: plants grown over an outline and the ground laid on one. A world whose plants go by
 *  other names is not covered until #8371 lets the client read the fact. A named place, water, a path or anything
 *  built is never cover, whatever its name. */
export const GROUND_COVER = {
  /** Cover kinds, by bare name. */
  kinds: new Set(['wildflowers', 'woodland', 'reedbed', 'orchard', 'rock_field', 'lawn', 'ground_paint', 'sand_patch', 'gravel_patch', 'dirt_patch', 'mud_patch', 'snow_patch']),
  /** The kind, by bare name, an area is laid with for each palette: the world's own of that name. */
  lays: { desert: 'sand_patch', sand: 'sand_patch', playa: 'sand_patch', dust: 'dirt_patch', snow: 'snow_patch', rock: 'gravel_patch', grass: 'lawn', garden: 'lawn', meadow: 'wildflowers' },
};
const AREA_COVER = GROUND_COVER.lays;
/** The most areas the whole-world answer names. */
export const KEEPS_MOST = 6;

const no = (code, detail) => ({ ok: false, code, detail });
const bare = (k) => String(k ?? '').split('@')[0].split(':').pop();
const textOf = (v) => (v && typeof v === 'object' && v.hex !== undefined ? Buffer.from(v.hex, 'hex').toString() : typeof v === 'string' ? v : '');
/** A node's name: the one `names` gives it (the copy's rows: a title, an import name), else its origin, else its id. */
const named = (names) => (n) => names?.get(n.id) || textOf(n.fields?.[ORIGIN]) || n.id;
const ringOf = (n) => {
  const r = n.fields?.[OUTLINE];
  return Array.isArray(r) && r.length >= 3 && !n.fields?.[LINE] ? r.map((p) => [Number(p[0]), Number(p[1])]) : null;
};
const boxOf = (ring) => {
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
};
const middleOf = (ring) => { const [x0, z0, x1, z1] = boxOf(ring); return [(x0 + x1) / 2, (z0 + z1) / 2]; };
const sizeOf = (ring) => { const [x0, z0, x1, z1] = boxOf(ring); return (x1 - x0) * (z1 - z0); };
/** Whether point `p` is inside the outline `ring` (even-odd). */
export function inside(ring, [x, z]) {
  let in_ = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) in_ = !in_;
  }
  return in_;
}

/** The cover things laid on the open ground `ground`: `{ node, ring }`. */
export function coversOf(nodes, ground) {
  return nodes.filter((n) => n.parent === ground && GROUND_COVER.kinds.has(bare(n.kind)) && ![SOLIDS, WATER, PLACE_OF].some((f) => n.fields?.[f] !== undefined))
    .map((node) => ({ node, ring: ringOf(node) })).filter((c) => c.ring);
}
/** The named places on the open ground with an outline: `{ node, ring }`. */
const placesOf = (nodes, ground) => nodes.filter((n) => n.parent === ground && n.fields?.[PLACE_OF] !== undefined).map((node) => ({ node, ring: ringOf(node) })).filter((p) => p.ring);

/** The area `want` names: an id, a name as it is, else the one named place whose name ends with it as a word. */
export function areaOf(nodes, ground, want, names) {
  const nameOf = named(names);
  const w = String(want ?? '').trim();
  if (!w) return no('ground.area', 'ground --palette <name> --area <place>: a place\'s id or name, as search <words> gives it');
  const places = placesOf(nodes, ground), all = [...places, ...coversOf(nodes, ground)];
  const exact = all.find((a) => a.node.id === w) ?? all.find((a) => nameOf(a.node) === w);
  if (exact) return exact;
  const word = w.toLowerCase(), ends = places.filter((a) => new RegExp(`(^|[-_ ])${word.replace(/[^a-z0-9]/g, '\\$&')}$`).test(nameOf(a.node).toLowerCase()));
  if (ends.length === 1) return ends[0];
  const some = (ends.length ? ends : places.filter((a) => nameOf(a.node).toLowerCase().includes(word))).slice(0, 8).map((a) => `${nameOf(a.node)} (${a.node.id})`);
  return ends.length
    ? { ...no('ground.area-ambiguous', `${w} names ${ends.length} places: ${some.join(', ')}`), choices: some }
    : { ...no('ground.area-unknown', `${w} is not a place of this world with an outline${some.length ? `; places with it in their names: ${some.join(', ')}` : ''}`), choices: some };
}

/** The kind of `name` (bare) the world has: one it pins or its things use, by full name; the area's own namespace first. */
const kindNamed = (kinds, name, prefer) => {
  const all = [...new Set(kinds)].filter((k) => bare(k) === name);
  return all.find((k) => String(k).startsWith(`${prefer}:`)) ?? all[0];
};

/**
 * `ground --palette <p> --area <place>`: the batch that removes the cover laid in the area (each cover thing whose
 * outline's middle is inside it, the area itself if it is one) and lays the palette's ground over its outline, as one
 * edit; or a refusal by name. `kinds`: the kinds the world pins and its nodes use; `names`: each node's name by id.
 */
export function areaCoverOps(nodes, ground, a, kinds, names) {
  const nameOf = named(names);
  if (!ground) return no('ground.no-ground', 'this world has no open ground (no tiles) to colour');
  const p = String(a.palette ?? '').replace(/^souls:/, '');
  if (!AREA_COVER[p]) return no('ground.palette-unknown', `an area's ground is one of ${Object.keys(AREA_COVER).join(', ')}, not ${p || 'nothing'}`);
  const area = areaOf(nodes, ground, a.area, names);
  if (area.ok === false) return area;
  const kind = kindNamed(kinds, AREA_COVER[p], String(area.node.kind).split(':')[0]);
  if (!kind) {
    const can = Object.keys(AREA_COVER).filter((q) => kindNamed(kinds, AREA_COVER[q]));
    return no('ground.area-kind', `this world has no ${AREA_COVER[p]} to lay for ${p}${can.length ? `: an area here can be ${can.join(', ')}` : ''}`);
  }
  const gone = coversOf(nodes, ground).filter((c) => c.node.id === area.node.id || inside(area.ring, middleOf(c.ring)));
  const laid = shapeOps(kind, { area: JSON.stringify(area.ring.map(([x, z]) => [x / 1000, z / 1000])) }, ground);
  if (laid.ok === false) return laid;
  const ops = [...removeOps(nodes, gone.map((c) => c.node.id)), ...laid.ops];
  if (ops.length > 256) return no('edit.too-many-operations', `${gone.length} cover things in ${nameOf(area.node)}: at most 255 an edit`);
  const was = [...new Set(gone.map((c) => bare(c.node.kind)))];
  return { ops, says: `${nameOf(area.node)} is ${p}: ${bare(kind)} over its outline${gone.length ? `, its ${gone.length} cover things removed (${was.join(', ')})` : ''}` };
}

/** What the whole-world answer adds: the areas that keep their own cover over palette `p`, each named by the smallest
 *  named place holding its middle (else its own name), and the command that changes one; '' if none. */
export function keptCovers(nodes, ground, p, names) {
  const nameOf = named(names);
  const covers = coversOf(nodes, ground);
  if (!covers.length) return '';
  const places = placesOf(nodes, ground).sort((x, y) => sizeOf(x.ring) - sizeOf(y.ring));
  const by = new Map();
  for (const c of covers) {
    const at = middleOf(c.ring), held = places.find((q) => inside(q.ring, at) && sizeOf(q.ring) >= sizeOf(c.ring) / 4);
    const name = held ? nameOf(held.node) : nameOf(c.node), e = by.get(name) ?? { size: 0, kinds: new Set() };
    e.size += sizeOf(c.ring);
    e.kinds.add(bare(c.node.kind));
    by.set(name, e);
  }
  const list = [...by].sort((x, y) => y[1].size - x[1].size), shown = list.slice(0, KEEPS_MOST).map(([n, e]) => `${n}: ${[...e.kinds].join(', ')}`);
  const more = list.length - shown.length;
  return `; ${list.length} areas keep their own cover over it (${shown.join('; ')}${more ? `; and ${more} more` : ''}): to change one, ground --palette ${p} --area <place>`;
}
