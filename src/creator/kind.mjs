// soulsimulation/soulsimulation#10091: a kind asked about before one stands anywhere. `god describe eden:desk` (or a
// bare `desk`) answers from the kinds the home keeps, asking the world nothing: its size in metres, its parts and their
// colours, where Souls sit and what may be put in it, how high its level top is, what its state takes, what Souls do
// with it, and the commands that place it and make one of your own from it (make.mjs).
//
// The measures are the record's own shapes (`looks.shape.shapes`, or a kit's `geometry.parts`), each in whole mm and
// millidegrees: a box, a cylinder, a cone, a capsule, a sphere and a ring stand about their `at`; an extrude, a lathe,
// a loft and a sweep go up from it, as the page draws them.

import { commandPrefix } from '../cli/help-text.mjs';
import { cleanName, plainWord } from '../soul/clean.mjs';
import { houseParts, partsOf } from './painted.mjs';

const refused = (code, detail, more = {}) => Object.assign(new Error(detail), { code, ...more });
const plainOf = (kind) => String(kind ?? '').split('@')[0];
const shortOf = (kind) => plainOf(kind).split(':').pop();
const metres = (mm) => Math.round(mm) / 1000;
const span = (list) => [Math.min(...list), Math.max(...list)];
/** A standing body's reach overhead, mm (the world's `place-out-of-reach`): a top above it no Soul can use. */
export const REACH_MM = 2060;

/** A kind's shapes as its record has them, mm and millidegrees; [] for one drawn from a model or not at all. */
export const shapesOf = (e) => (e?.geometry?.parts?.length ? e.geometry.parts : e?.looks?.shape?.shapes ?? []).filter((s) => s && typeof s === 'object');
/** Its parts' colours by name. */
export const paletteOf = (e) => ({ ...(e?.geometry?.palette ?? {}), ...(e?.looks?.shape?.palette ?? {}) });

/** The entry `name` means in `entries` (a list): the full plain name, else the one kind of that short name; or null. */
export function kindNamed(entries, name) {
  const want = plainOf(name).toLowerCase().trim(), snake = want.replace(/[\s-]+/g, '_');
  const whole = entries.find((e) => plainOf(e.kind) === want);
  if (whole) return whole;
  const short = entries.filter((e) => shortOf(e.kind) === snake);
  return short.length === 1 ? short[0] : null;
}

/** Whether `word` asks about a kind and not a thing: a thing's id is a number, or letters of a hash, a dash and one. */
export const namesKind = (word) => typeof word === 'string' && !/^\d+$/.test(word) && !/^[0-9a-f]{8,}-\d+$/.test(word) && /^[a-z][a-z0-9_-]*(:[a-z][a-z0-9_-]*)?(@[0-9a-z]*)?$/i.test(word);

/** How round the page makes the edges of a kind's shapes, mm, where a shape does not say it itself. */
export const roundOf = (e) => (Number.isFinite(e?.looks?.shape?.round) ? e.looks.shape.round : ROUND);
const ROUND = 40;
/**
 * How far an extrude and a wedge are drawn past their own numbers, on every side, mm: the page puts the rounded edge round them, so a stage of
 * one is that much higher than its `h` says. Every other shape keeps its size. The kit's own rule (soulsimulation/soulsimulation,
 * packages/generators/src/kit.ts, `localBounds`); a wedge's slanted edges go up to 12 mm further.
 */
const over = (s, round) => { const r = Number(s.round ?? round); return (s.kind === 'extrude' || s.kind === 'wedge') && r > 5 ? Math.min(r, 30) : 0; };

/** One shape's box by its own numbers, without that edge: how wide a kind's size (`geometry.bounds_mm`) is, so slabs written 2 m wide lie 2 m apart. */
export const writtenBox = (s) => boxOf({ ...s, round: 0 });
/** From this height on a thing is a box that bodies walk round, lower ones they walk over (the world's `FLAT`, v2/crates/replica/src/kinds/place.rs), mm. */
const BLOCKS = 220;
/** How high a kind's size says these shapes are, mm: as they are drawn, since things stand on that. The edge alone never makes a low slab one that blocks the way. */
export function heightOf(shapes, round = ROUND) {
  const most = (box) => Math.max(...shapes.map((s) => box(s).hi[1])), drawn = most((s) => boxOf(s, round));
  return most(writtenBox) < BLOCKS ? Math.min(drawn, BLOCKS - 1) : drawn;
}

/** One shape's box in the kind's frame before its own turn, mm, about its `at`: `[[x0, x1], [y0, y1], [z0, z1]]`. */
function bare(s) {
  const r = s.r ?? 500, h = s.h ?? 1000, wide = Math.max(r, s.r2 ?? 0);
  const flat = (pts) => { const [x, z] = [0, 1].map((k) => span(pts.map((p) => p[k]))); return { x, z }; };
  switch (s.kind) {
    case 'cyl': case 'cone': return [[-wide, wide], [-h / 2, h / 2], [-wide, wide]];
    case 'capsule': return [[-r, r], [-h / 2 - r, h / 2 + r], [-r, r]];
    case 'sphere': return [[-r, r], [-r, r], [-r, r]];
    case 'ring': { const t = s.r2 ?? 100, o = r + t; return [[-o, o], [-t, t], [-o, o]]; } // it lies flat; a torus stands
    case 'torus': { const t = s.r2 ?? 100, o = r + t; return [[-o, o], [-o, o], [-t, t]]; }
    case 'lathe': { const p = s.profile ?? [[500, 0], [500, 1000]], o = Math.max(...p.map((q) => q[0])); return [[-o, o], span(p.map((q) => q[1])), [-o, o]]; }
    case 'extrude': case 'loft': { const f = flat([...(s.polygon ?? [[0, 0]]), ...(s.top ?? [])]); return [f.x, [0, s.h ?? 200], f.z]; }
    case 'sweep': { const p = s.path ?? [[0, 0, 0]], t = s.profile ? Math.max(...s.profile.flat().map(Math.abs)) : s.r ?? 50; return [0, 1, 2].map((k) => { const [a, b] = span(p.map((q) => q[k])); return [a - t, b + t]; }); }
    default: { const [w, y, d] = s.size ?? [1000, 1000, 1000]; return [[-w / 2, w / 2], [-y / 2, y / 2], [-d / 2, d / 2]]; }
  }
}
const at0 = (s) => (Array.isArray(s.at) ? s.at : Array.isArray(s.from) && Array.isArray(s.to) ? s.from.map((v, k) => (v + s.to[k]) / 2) : [0, 0, 0]);

/** One shape's box in the kind's frame as it is drawn, turned as it is (yaw, then pitch, then roll, as the page turns it): `{ lo, hi }` mm. `round`: the kind's (`roundOf`). */
export function boxOf(s, round = ROUND) {
  const at = at0(s), [sx, sy, sz] = (Array.isArray(s.scale) ? s.scale : [1000, 1000, 1000]).map((v) => Number(v) / 1000), o = over(s, round);
  let b = bare(s).map(([a, z], k) => { const f = [sx, sy, sz][k]; return span([(a - o) * f, (z + o) * f]); });
  if (Array.isArray(s.from) && Array.isArray(s.to)) { const r = s.r ?? 50; return { lo: [0, 1, 2].map((k) => Math.min(s.from[k], s.to[k]) - r), hi: [0, 1, 2].map((k) => Math.max(s.from[k], s.to[k]) + r) }; }
  const [p, y, r] = [s.pitch, s.yaw, s.roll].map((v) => ((Number(v) || 0) * Math.PI) / 180_000);
  if (p || y || r) {
    const corners = [];
    for (const X of b[0]) for (const Y of b[1]) for (const Z of b[2]) {
      const x1 = X * Math.cos(r) - Y * Math.sin(r), y1 = X * Math.sin(r) + Y * Math.cos(r);
      const y2 = y1 * Math.cos(p) - Z * Math.sin(p), z2 = y1 * Math.sin(p) + Z * Math.cos(p);
      corners.push([x1 * Math.cos(y) + z2 * Math.sin(y), y2, -x1 * Math.sin(y) + z2 * Math.cos(y)]);
    }
    b = [0, 1, 2].map((k) => span(corners.map((c) => c[k])));
  }
  return { lo: b.map((v, k) => at[k] + v[0]), hi: b.map((v, k) => at[k] + v[1]) };
}

/** A state field's value as its `when` compares it. */
const compared = (v) => (v && typeof v === 'object' ? v.value ?? 0 : v);
/** Whether a shape's `when` holds for a thing as it is made (each state field at its default); one with none always does. */
export function shownAtFirst(e, s) {
  if (typeof s.when !== 'string') return true;
  return s.when.split('&').every((t) => {
    const m = /^(!?)@([a-z0-9_]+)\s*(?:(!=|>=|<=|=|>|<)\s*(.+))?$/i.exec(t.trim());
    if (!m) return true;
    const v = compared(e.state?.[m[2]]?.default), [, no, , op, want] = m;
    if (!op) return no ? !v : !!v;
    if (op === '=' || op === '!=') return want.split('|').some((w) => String(v ?? '') === w || (Number.isFinite(Number(w)) && Number(v ?? 0) === Number(w))) === (op === '=');
    const a = Number(v ?? 0), b = Number(want);
    return op === '>=' ? a >= b : op === '<=' ? a <= b : op === '>' ? a > b : a < b;
  });
}

const LEVEL = 1000, CLEAR_MM = 20, STEP = 40, TOP_LEAST_MM2 = 120_000;
/**
 * The level top a thing is put on: `{ y, x: [x0, x1], z: [z0, z1], round? }` in mm, the largest flat face that nothing
 * roofs, or null. A face is a box's, an extrude's or an upright cylinder's; one tilted over a degree is not level.
 * `others`: the further ones as high and large enough, a terrace's second table.
 */
export function topOf(e) {
  const shapes = shapesOf(e).filter((s) => shownAtFirst(e, s)), found = [], round = roundOf(e);
  for (const s of shapes) {
    if (!['box', 'rbox', 'extrude', 'cyl', 'loft'].includes(s.kind) || Math.abs(s.pitch ?? 0) > LEVEL || Math.abs(s.roll ?? 0) > LEVEL || s.arc || s.holes) continue;
    const { lo, hi } = writtenBox(s.kind === 'loft' && s.top ? { ...s, polygon: s.top } : s), t = { y: Math.round(boxOf(s, round).hi[1]), x: [lo[0], hi[0]], z: [lo[2], hi[2]], ...(s.kind === 'cyl' ? { round: true } : {}) };
    if ((t.x[1] - t.x[0]) < 80 || (t.z[1] - t.z[0]) < 80) continue;
    // boards of one height side by side are one face
    const same = found.find((f) => Math.abs(f.y - t.y) <= 5 && f.x[0] - 60 <= t.x[1] && t.x[0] <= f.x[1] + 60 && f.z[0] - 60 <= t.z[1] && t.z[0] <= f.z[1] + 60);
    if (same) { same.x = span([...same.x, ...t.x]); same.z = span([...same.z, ...t.z]); delete same.round; same.y = Math.max(same.y, t.y); } else found.push(t);
  }
  const area = (f) => (f.x[1] - f.x[0]) * (f.z[1] - f.z[0]), most = Math.max(0, ...found.map(area));
  const rises = shapes.map((s) => boxOf(s, round));
  const open = (f) => spotOn({ ...f, rises }, [0, 0], []) !== null;
  const [top, ...rest] = found.filter((f) => area(f) >= Math.max(TOP_LEAST_MM2, most * 0.4) && open(f)).sort((a, b) => b.y - a.y || area(b) - area(a)).map((f) => ({ ...f, rises }));
  const others = rest.filter((f) => top.y - f.y <= CLEAR_MM);
  return top ? { ...top, ...(others.length ? { others } : {}) } : null;
}

/** Whether the point `[x, z]` lies on the top `t`. */
const onIt = (t, [x, z]) => x >= t.x[0] && x <= t.x[1] && z >= t.z[0] && z <= t.z[1]
  && (!t.round || Math.hypot(x - (t.x[0] + t.x[1]) / 2, z - (t.z[0] + t.z[1]) / 2) <= (t.x[1] - t.x[0]) / 2);

/** The free spot nearest a top's middle, or nearest `to` (`[x, z]`) where that is given, for a thing `half` [x, z] mm each way, clear of what rises from the top and of
 *  `taken` (`{ x, z, hx, hz }` rows), with `tall` mm of room over it: `[x, z]`, or null when there is none. */
export function spotOn(top, half, taken, tall = 300, to = undefined) {
  const [hx, hz] = half, mid = [(top.x[0] + top.x[1]) / 2, (top.z[0] + top.z[1]) / 2], spots = [];
  const walls = (top.rises ?? []).filter((b) => b.hi[1] > top.y + CLEAR_MM && b.lo[1] < top.y + tall);
  const free = (x, z) => !walls.some((b) => x + hx > b.lo[0] && x - hx < b.hi[0] && z + hz > b.lo[2] && z - hz < b.hi[2])
    && !taken.some((t) => Math.abs(t.x - x) < t.hx + hx && Math.abs(t.z - z) < t.hz + hz)
    && (!top.round || Math.hypot(Math.abs(x - mid[0]) + hx, Math.abs(z - mid[1]) + hz) <= (top.x[1] - top.x[0]) / 2 + 1);
  const rx = (top.x[1] - top.x[0]) / 2 - hx, rz = (top.z[1] - top.z[0]) / 2 - hz;
  if (rx < 0 || rz < 0) return null;
  // a table's in steps of a hand; a lake's or a field's in as many
  const line = (r) => { const step = Math.max(STEP, r / 40), l = [0]; for (let i = 1; i * step <= r; i++) l.push(i * step, -i * step); return l; };
  for (const x of line(rx)) for (const z of line(rz)) spots.push([x, z]);
  const from = to ? [to[0] - mid[0], to[1] - mid[1]] : [0, 0], away = ([x, z]) => Math.hypot(x - from[0], z - from[1]);
  spots.sort((a, b) => away(a) - away(b));
  for (const [x, z] of spots) if (free(mid[0] + x, mid[1] + z)) return [Math.round(mid[0] + x), Math.round(mid[1] + z)];
  return null;
}

/** Whether the record of `kind` has no place for a thing: none at all, or only a body's (a seat, a bed). False when unknown. */
export function onlyBodies(entries, kind) {
  const e = entries?.[plainOf(kind)];
  return !!e && Object.values(e.slots ?? {}).every((s) => s.posture !== undefined || s.admits === 'body');
}

/** A kind's top (`topOf`) on a thing `size` times as large. */
const atSize = (top, size) => (!top || size === 1 ? top : { ...top, y: Math.round(top.y * size), ...(top.x ? { x: top.x.map((v) => v * size), z: top.z.map((v) => v * size) } : {}),
  ...(top.rises ? { rises: top.rises.map((b) => ({ lo: b.lo.map((v) => v * size), hi: b.hi.map((v) => v * size) })) } : {}),
  ...(top.others ? { others: top.others.map((f) => atSize(f, size)) } : {}) });

/**
 * Where `place <kind> --on <thing>` puts a thing whose other has no places for things: on its level top, mm in the
 * other's frame: `{ at, y, over? }`. Refused `on.no-top` for one with no level top, `on.out-of-reach` for one above a
 * standing Soul's reach, `on.no-room` when what stands there leaves no spot. `held`: the things in it, `{ kind, at, size }`.
 * `size`: how large the other is, times its kind's own (`select --size`), as each of `held` says too. `spot`: `[x, z]` mm in the
 * other's frame, where one was asked for: it is taken as it is; one beside the top is refused `on.beside-top`, for a thing
 * there would hang in the air, with the nearest spot on it (`nearest`, metres).
 */
export function onTop(other, kind, { entries = {}, held = [], id = '', size = 1, spot: asked } = {}) {
  const known = (k) => entries[plainOf(k)] ?? kindNamed(Object.values(entries), k), e = known(other), mine = known(kind);
  const said = `${plainOf(other)}${id ? ` (${id})` : ''}`, point = e?.points?.top;
  if (!e) return null;
  const touched = point?.role === 'contact' && Array.isArray(point.at_mm) ? point.at_mm : null, flat = topOf(e);
  // the record says where its top is: with no level face near it, that top slopes; a kind drawn from a model has only this
  if (touched && shapesOf(e).length && (!flat || flat.y < touched[1] - 150)) throw refused('on.no-top', `${said}'s top is not level; nothing was sent`);
  const top = atSize(flat ?? (touched ? { y: touched[1], point: true } : null), size);
  if (!top) throw refused('on.no-top', `${said} has no level top to put a thing on; nothing was sent`);
  if (top.y > REACH_MM) throw refused('on.out-of-reach', `${said}'s top is ${metres(top.y)} m up, above a standing Soul's reach of ${metres(REACH_MM)} m; nothing was sent`);
  const halves = (x) => { const b = x?.geometry?.bounds_mm; return Array.isArray(b) ? [b[0] / 2, b[2] / 2] : [100, 100]; };
  const half = halves(mine), tall = mine?.geometry?.bounds_mm?.[1] ?? 300, taken = held.filter((h) => Array.isArray(h.at) && Math.abs(h.at[1] - top.y) < 100)
    .map((h) => { const [hx, hz] = halves(known(h.kind)).map((v) => v * (h.size ?? 1)); return { x: h.at[0], z: h.at[2], hx, hz }; });
  if (asked) {
    // of a top known by one point only its thing's own bounds say how far it can reach
    const [w, d] = halves(e).map((v) => v * size), tops = top.point ? [{ ...top, x: [-w, w], z: [-d, d] }] : [top, ...(top.others ?? [])], it = tops.find((t) => onIt(t, asked));
    if (it) return { at: [asked[0], it.y, asked[1]], y: it.y };
    const m = (p) => p.map((v) => Math.round(v / 10) / 100).join(','), far = ([x, z]) => Math.hypot(x - asked[0], z - asked[1]);
    const near = tops.map((t) => spotOn(t, half, taken, tall, asked) ?? [(t.x[0] + t.x[1]) / 2, (t.z[0] + t.z[1]) / 2]).sort((a, b) => far(a) - far(b))[0];
    throw refused('on.beside-top', `${m(asked)} is beside the top of ${said}, where a thing would hang in the air: --at counts from its middle, along its own sides, and the nearest spot on its top is ${m(near)}; nothing was sent`, { nearest: near.map((v) => Math.round(v / 10) / 100) });
  }
  if (top.point) return { at: touched.map((v) => Math.round(v * size)), y: top.y };
  const spot = spotOn(top, half, taken, tall);
  if (spot) return { at: [spot[0], top.y, spot[1]], y: top.y };
  // wider than the top (a cloth, a parasol): its middle on the top's, if nothing stands there
  const wide = half[0] * 2 > top.x[1] - top.x[0] || half[1] * 2 > top.z[1] - top.z[0], mid = wide ? spotOn(top, [0, 0], taken, tall) : null;
  if (mid) return { at: [mid[0], top.y, mid[1]], y: top.y, over: true };
  throw refused('on.no-room', `no room for ${plainOf(kind)} on ${said}: its top is ${metres(top.x[1] - top.x[0])} x ${metres(top.z[1] - top.z[0])} m${taken.length ? `, with ${taken.length} thing${taken.length > 1 ? 's' : ''} on it` : ''}; nothing was sent`);
}

// ---------------------------------------------------------------- colours
const HEX = /^#[0-9a-f]{6}$/i;
const toHsl = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), hi = Math.max(r, g, b), lo = Math.min(r, g, b), l = (hi + lo) / 2, d = hi - lo;
  if (!d) return [0, 0, l];
  const h = hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, d / (1 - Math.abs(2 * l - 1)), l];
};
const fromHsl = ([h, s, l]) => {
  const a = s * Math.min(l, 1 - l), f = (n) => { const k = (n + h * 12) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return `#${[f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};
/**
 * A kind's parts when the whole of it is to be `hex`: its largest part is that colour, and each other part the same
 * colour, lighter or darker as it was beside the largest. (The page mixes one colour for the whole thing into those
 * it has, so a blue on brown wood comes out nearly black.) Null when some of it has a colour with no part's name.
 */
export function painted(e, hex) {
  const colours = paletteOf(e), shapes = shapesOf(e);
  const names = Object.keys(colours).filter((k) => HEX.test(colours[k]));
  if (!names.length || !HEX.test(hex) || shapes.some((s) => !names.includes(s.tint) && !s.glow)) return null;
  const big = Object.fromEntries(names.map((k) => [k, 0]));
  for (const s of shapes) { if (!names.includes(s.tint)) continue; const b = boxOf(s, roundOf(e)), [x, y, z] = [0, 1, 2].map((k) => b.hi[k] - b.lo[k]); big[s.tint] += x * y + y * z + x * z; }
  const main = names.reduce((a, b) => (big[b] > big[a] ? b : a)), want = toHsl(hex), base = toHsl(colours[main])[2];
  return Object.fromEntries(names.map((k) => [k, k === main ? hex.toLowerCase() : fromHsl([want[0], want[1], Math.min(0.95, Math.max(0.05, want[2] + (toHsl(colours[k])[2] - base) * 0.6))])]));
}

/** What a state field takes, in words. */
function takesWords(s) {
  if (s.type === 'bool') return 'true or false';
  if (Array.isArray(s.values)) return `one of ${s.values.map((v) => cleanName(v)).join(', ')}`;
  if (s.type === 'int' || s.type === 'duration') return `a whole number${s.min !== undefined || s.max !== undefined ? `, ${s.min ?? 'any'} to ${s.max ?? 'any'}` : ''}`;
  return cleanName(s.type ?? '');
}
const word = (e, key) => cleanName(typeof e.text?.[key] === 'string' ? e.text[key] : key, Infinity);

const seen = (v) => (typeof v === 'string' ? cleanName(v) : v);

/** A kind as its creator reads it before placing one. */
export function kindCard(e) {
  const kind = plainOf(e.kind), slots = Object.entries(e.slots ?? {}), seats = slots.filter(([, s]) => s.admits === 'body'), things = slots.filter(([, s]) => s.admits !== 'body');
  const colours = paletteOf(e), top = topOf(e), b = e.geometry?.bounds_mm, state = Object.entries(e.state ?? {});
  const by = {}, paints = houseParts(e.kind).length ? houseParts(e.kind) : partsOf(e.kind, e) ?? Object.keys(colours).map((k) => k.toLowerCase());
  for (const [, s] of seats) { const p = s.posture ?? 'stand'; by[p] = (by[p] ?? 0) + (s.most ?? 1); }
  const own = shapesOf(e).length > 0, god = `${commandPrefix()} god`;
  return {
    ok: true, kind, what: e.card?.text ? word(e, e.card.text) : '',
    ...(e.card?.synonyms?.length ? { also: e.card.synonyms.map((s) => word(e, s)) } : {}),
    ...(Array.isArray(b) ? { size_m: { width: metres(b[0]), height: metres(b[1]), depth: metres(b[2]) } } : {}),
    ...(e.looks == null && !own ? { drawn: e.roles ? 'nothing: Souls do it together' : e.owner === 'place' ? 'as ground laid over an area; at a point nothing is seen of it' : 'most likely not: its entry has no shape' } : {}),
    ...(paints.length ? { parts: Object.fromEntries(paints.map((p) => [cleanName(plainWord(p)), colours[Object.keys(colours).find((k) => k.toLowerCase() === p)] ?? 'its own'])) } : {}),
    ...(seats.length ? { souls: by } : {}),
    ...(things.length ? { holds: Object.fromEntries(things.map(([n, s]) => [cleanName(n), { ...(s.kinds?.length ? { only: s.kinds.map((k) => cleanName(k)) } : {}), most: s.most ?? 1 }])) } : {}),
    ...(top && top.y <= REACH_MM && !things.length ? { top_m: metres(top.y) } : {}),
    ...(state.length ? { state: Object.fromEntries(state.map(([n, s]) => [cleanName(n), { takes: takesWords(s), ...(s.default !== undefined ? { at_first: seen(compared(s.default)) } : {}) }])) } : {}),
    ...(Object.keys(e.forms ?? {}).length ? { souls_can: Object.keys(e.forms).map((f) => cleanName(f)) } : {}),
    place: `${god} place ${kind} --in <id> --at <x,z>`,
    ...(own ? { make: `${god} make --name mine:${shortOf(kind)} --like ${kind} [--width m] [--height m] [--depth m] [--seats n] [--colour <part>=#rrggbb]` } : {}),
  };
}
