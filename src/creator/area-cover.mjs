// A named area's own ground cover as one edit (soulsimulation#8369): `ground --palette <p> --area <place>`. The
// whole-world palette (`ground --palette`, souls#8148) colours the open ground, but an area's own cover keeps drawing
// over it: the things laid on an outline that the page grows or lays there (its meadows, woods, reeds, lawns and ground
// patches; `apps/web` `ground-cover-recipe.ts`, where the smallest area that holds a point speaks for it). So one area
// changes by removing the cover laid in it and laying the palette's own ground over its outline, in one batch, and the
// whole-world answer names the areas that keep their own cover, with the command that changes one.
//
// Read from an export of the copy (`{ id, kind, parent, fields }`, outlines in mm on the open ground).

import { plainWords, removeOps } from './things.mjs';
import { shapeOps } from './shapes.mjs';
import { cleanName, nameSaid } from '../soul/clean.mjs';
import { F_GROUND_COLOURS, groundRows } from './mood.mjs';

const ORIGIN = 1, OUTLINE = 11, SOLIDS = 12, LINE = 16, WATER = 18, PLACE_OF = 20;
/** What each kind is as ground cover, from the world's own fact (soulsimulation#8371): a kind's entry says it (section
 *  25, `ground`), and the world publishes it with the kind (`editKinds`' `ground`: `{cover, palettes}`). `kinds` is the
 *  world's kinds by full name (`describe`'s `kinds`); the answer is the cover kinds by full name. Never a kind's name:
 *  a world's own plants count once their entry says so. A named place, water, a path or anything built is never cover,
 *  whatever its kind says. */
export function groundCover(kinds) {
  const out = new Map();
  for (const [name, k] of Object.entries(kinds ?? {})) {
    const g = k?.ground;
    if (g && (g.cover === 'plants' || g.cover === 'ground')) out.set(name, { cover: g.cover, palettes: Array.isArray(g.palettes) ? g.palettes.map(String) : [] });
  }
  return out;
}
const plain = (k) => String(k ?? '').split('@')[0];
/** Whether a node of kind `k` is cover: its kind says so, or another revision of it does (a thing placed before). */
const isCover = (covers, k) => covers.has(k) || [...covers.keys()].some((c) => plain(c) === plain(k));
/** The kinds that lay palette `p`'s ground, by full name, sorted; those in namespace `prefer` first. */
export function laying(covers, p, prefer) {
  const all = [...covers].filter(([, c]) => c.palettes.includes(p)).map(([k]) => k).sort();
  return [...all.filter((k) => k.startsWith(`${prefer}:`)), ...all.filter((k) => !k.startsWith(`${prefer}:`))];
}
/** The palettes some kind of the world lays, in the order the kinds name them. */
const palettesLaid = (covers) => [...new Set([...covers.values()].flatMap((c) => c.palettes))];
/** The most areas the whole-world answer names. */
export const KEEPS_MOST = 6;

const no = (code, detail) => ({ ok: false, code, detail });
const bare = (k) => String(k ?? '').split('@')[0].split(':').pop();
const textOf = (v) => (v && typeof v === 'object' && v.hex !== undefined ? Buffer.from(v.hex, 'hex').toString() : typeof v === 'string' ? v : '');
/** A node's name: the one `names` gives it (the copy's rows: a title, an import name; of a list, the first: the others
 *  are what it is called besides), else its origin, else its id. */
const named = (names) => (n) => [names?.get(n.id)].flat()[0] || cleanName(textOf(n.fields?.[ORIGIN])) || n.id;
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
export function coversOf(nodes, ground, kinds) {
  const covers = groundCover(kinds);
  return nodes.filter((n) => n.parent === ground && isCover(covers, String(n.kind)) && ![SOLIDS, WATER, PLACE_OF].some((f) => n.fields?.[f] !== undefined))
    .map((node) => ({ node, ring: ringOf(node) })).filter((c) => c.ring);
}
/** The named places on the open ground with an outline: `{ node, ring }`. */
const placesOf = (nodes, ground) => nodes.filter((n) => n.parent === ground && n.fields?.[PLACE_OF] !== undefined).map((node) => ({ node, ring: ringOf(node) })).filter((p) => p.ring);
/** The other outlines on the open ground that are no cover, nothing built and no water: an old Eden's zones. */
const zonesOf = (nodes, ground, covers) => {
  const cover = new Set(covers.map((c) => c.node.id));
  return nodes.filter((n) => n.parent === ground && !cover.has(n.id) && ![SOLIDS, WATER, PLACE_OF].some((f) => n.fields?.[f] !== undefined)).map((node) => ({ node, ring: ringOf(node) })).filter((p) => p.ring);
};

/** The area `want` names: an id, a name as it is, else the one named place called so (its title or another of its names, any
 *  case, as `select --in` reads one), else the one whose name ends with it as a word. */
export function areaOf(nodes, ground, want, names, kinds) {
  const nameOf = named(names);
  const w = String(want ?? '').trim();
  if (!w) return no('ground.area', 'ground --palette <name> --area <place>: a place\'s id or name, as search <words> gives it');
  const covers = coversOf(nodes, ground, kinds), places = placesOf(nodes, ground), zones = zonesOf(nodes, ground, covers), all = [...places, ...zones, ...covers];
  const exact = all.find((a) => a.node.id === w) ?? all.find((a) => nameOf(a.node) === w);
  if (exact) return exact;
  // a zone counts where no place answers: a world of an old Eden has its areas as zones, beside a place or without one
  const answers = (is) => [places, zones].map((of) => of.filter(is)).find((of) => of.length) ?? [];
  const called = answers((a) => [names?.get(a.node.id) ?? []].flat().some((n) => plainWords(n) === plainWords(w)));
  if (called.length === 1) return called[0];
  const word = w.toLowerCase(), at = new RegExp(`(^|[-_ ])${word.replace(/[^a-z0-9]/g, '\\$&')}$`);
  const ends = called.length ? called : answers((a) => at.test(nameOf(a.node).toLowerCase()));
  if (ends.length === 1) return ends[0];
  const some = (ends.length ? ends : answers((a) => nameOf(a.node).toLowerCase().includes(word))).slice(0, 8).map((a) => `${nameSaid(nameOf(a.node))} (${a.node.id})`);
  return ends.length
    ? { ...no('ground.area-ambiguous', `${w} names ${ends.length} places: ${some.join(', ')}`), choices: some }
    : { ...no('ground.area-unknown', `${w} is not a place of this world with an outline${some.length ? `; places with it in their names: ${some.join(', ')}` : ''}`), choices: some };
}

/**
 * `ground --palette <p> --area <place>`: the batch that removes the cover laid in the area (each cover thing whose
 * outline's middle is inside it, the area itself if it is one) and lays the palette's ground over its outline, as one
 * edit; or a refusal by name. `kinds`: the world's kinds by full name, with what each is as cover (`describe`'s
 * `kinds`); `names`: each node's name by id, or a list of all it is called.
 */
export function areaCoverOps(nodes, ground, a, kinds, names) {
  const nameOf = named(names);
  if (!ground) return no('ground.no-ground', 'this world has no open ground (no tiles) to colour');
  const p = String(a.palette ?? '').replace(/^souls:/, '');
  if (!p) return no('ground.palette-unknown', 'ground --palette <name> --area <place>: the palette whose ground the area is laid with');
  const covers = groundCover(kinds), can = palettesLaid(covers);
  const area = areaOf(nodes, ground, a.area, names, kinds);
  if (area.ok === false) return area;
  const kind = laying(covers, p, String(area.node.kind).split(':')[0])[0];
  if (!kind) return no('ground.area-kind', `no kind of this world lays ${p}'s ground${can.length ? `: an area here can be ${can.join(', ')}` : ' (no kind here says it is ground cover with a palette)'}`);
  const gone = coversOf(nodes, ground, kinds).filter((c) => c.node.id === area.node.id || inside(area.ring, middleOf(c.ring)));
  const laid = shapeOps(kind, { area: JSON.stringify(area.ring.map(([x, z]) => [x / 1000, z / 1000])) }, ground);
  if (laid.ok === false) return laid;
  const ops = [...removeOps(nodes, gone.map((c) => c.node.id)), ...laid.ops];
  if (ops.length > 256) return no('edit.too-many-operations', `${gone.length} cover things in ${nameSaid(nameOf(area.node))}: at most 255 an edit`);
  const was = [...new Set(gone.map((c) => bare(c.node.kind)))];
  return { ops, says: `${nameSaid(nameOf(area.node))} is ${p}: ${bare(kind)} over its outline${gone.length ? `, its ${gone.length} cover things removed (${was.join(', ')})` : ''}` };
}

/** `ground --area <place>` with colours of its own (soulsimulation#11569), and with a palette's ground laid there when it
 *  names one, as one edit: the colours are the place's, so they lie on whatever ground it has, now and later. */
export function areaColourOps(nodes, ground, a, kinds, names) {
  if (!ground) return no('ground.no-ground', 'this world has no open ground (no tiles) to colour');
  const area = areaOf(nodes, ground, a.area, names, kinds);
  if (area.ok === false) return area;
  const own = groundRows(area.node.fields?.[F_GROUND_COLOURS], a), of = nameSaid(named(names)(area.node));
  if (own.ok === false) return own;
  const set = { op: 'set', node: area.node.id, field: F_GROUND_COLOURS, value: own.rows };
  if (a.palette === undefined) return { ops: [set], says: `${of} has ${own.says}` };
  const laid = areaCoverOps(nodes, ground, a, kinds, names);
  if (laid.ok === false) return laid;
  // the area itself may be a cover that the palette's ground takes the place of: then the new one has the colours
  const gone = laid.ops.some((o) => o.op === 'remove' && o.node === area.node.id);
  const ops = gone ? laid.ops.map((o) => (o.op === 'place' ? { ...o, fields: { ...o.fields, [F_GROUND_COLOURS]: own.rows } } : o)) : [...laid.ops, set];
  return ops.length > 256 ? no('edit.too-many-operations', `${ops.length} operations: at most 256 an edit`) : { ops, says: `${laid.says}, with ${own.says}` };
}

/** What the whole-world answer adds: the areas that keep their own cover over palette `p`, each named by the smallest
 *  named place holding its middle (else its own name), and the command that changes one; '' if none. `kinds` as
 *  `areaCoverOps` reads them. */
export function keptCovers(nodes, ground, p, names, kinds) {
  const nameOf = named(names);
  const covers = coversOf(nodes, ground, kinds);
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
