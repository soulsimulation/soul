// Rooms inside the storeys of a building an agent says (soulsimulation/soulsimulation#11620): `"storeys": [["kitchen", "hall",
// "bedroom"], ["studio", "bath"]]`. Each storey is divided by straight walls: many plans are tried, cut by cut, each room
// as large as its name asks, and the best is taken in which the stairs find room and a body walks from the entrance, or
// from the top of the stairs, into every room. Whole mm, boxes [x0, z0, x1, z1] along the axes, +z is the front.

/** mm: an inner wall; an inner door (the library's own size); a doorway from the corner of its room; the clear floor before a door. */
const THIN = 120, DOOR = 1_200, CORNER = 150, CLEAR = 900;
/** mm: a body stands this far, from its middle, from what is beside it (it needs 340: half a square to spare, so that a way found here is one wherever it is asked from); the squares its way is asked on. */
const BODY = 390, STEP = 100;
/** How much of the free floor of each room a body has to reach. */
export const MOST = 0.93;
/** The plans tried for a storey; the best of them that are looked at closer; the flights looked at in all, and the storeys planned over one, before the best so far is taken. */
const TRIED = 6_000, CLOSER = 24, IN_ALL = 600, ABOVE = 40;
/**
 * What a room needs, by its name: the m² it likes and those it can do with, how narrow it may be (m), and how little one
 * wants to walk through it to another (0: it is there for that). The last row is for any other name.
 */
const NEEDS = [
  [/hall|landing|corridor|lobby|entrance|foyer|passage/, { like: 7, least: 2.5, narrow: 1.3, through: 0 }],
  [/studio|workshop|gallery|class|office/, { like: 16, least: 7, narrow: 2.3, through: 4 }],
  [/cafe|café|restaurant|tavern|\bbar\b|\bpub\b|shop|dining|reception/, { like: 22, least: 9, narrow: 2.6, through: 1 }],
  [/living|lounge|parlou?r|sitting|salon/, { like: 20, least: 10, narrow: 2.8, through: 1 }],
  [/bath|wash|shower|toilet|\bwc\b|restroom/, { like: 5, least: 3, narrow: 1.6, through: 30 }],
  [/store|storage|pantry|closet|cupboard|larder/, { like: 4, least: 2.5, narrow: 1.5, through: 20 }],
  [/bed|nursery|guest/, { like: 12, least: 7, narrow: 2.3, through: 8 }],
  [/kitchen/, { like: 11, least: 5.5, narrow: 2, through: 2 }],
  [/./, { like: 12, least: 5, narrow: 2, through: 3 }],
];
const needsOf = (name) => (NEEDS.find(([word]) => word.test(name.toLowerCase())) ?? NEEDS.at(-1))[1];
/** How little one wants to walk through the room `name` to another. */
export const walked = (name) => needsOf(name).through;
/** Which of a storey's rooms its stairs and its entrance are in: the hall, or the one best walked through. */
const mainOf = (names) => names.reduce((a, n, i) => (needsOf(n).through < needsOf(names[a]).through ? i : a), 0);

/** How the m² `all` are best shared: in a large building a bath, a store and a hall grow less than the rooms one lives in. */
function shares(needs, all) {
  const grows = (n) => (n.through >= 20 ? 0.3 : n.through ? 1 : 0.5), sum = (f) => needs.reduce((s, n) => s + n.like * f ** grows(n), 0);
  let lo = 0.01, hi = 100; for (let i = 0; i < 30; i++) { const f = Math.sqrt(lo * hi); if (sum(f) < all) lo = f; else hi = f; }
  return needs.map((n) => n.like * lo ** grows(n));
}

const wide = (r) => r[2] - r[0], deep = (r) => r[3] - r[1], m2 = (r) => (wide(r) * deep(r)) / 1e6, grown = (r, d) => [r[0] - d, r[1] - d, r[2] + d, r[3] + d];
const middleOf = (r) => [Math.round((r[0] + r[2]) / 2), Math.round((r[1] + r[3]) / 2)], round = (rs) => [Math.min(...rs.map((r) => r[0])), Math.min(...rs.map((r) => r[1])), Math.max(...rs.map((r) => r[2])), Math.max(...rs.map((r) => r[3]))];
const cross = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3], holds = (a, b) => a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];
const steps = (values) => [...new Set(values)].sort((a, b) => a - b);

/** The ground the boxes `on` cover less what `off` do, as squares between all their edges: `{ xs, zs, has(i, j) }`. */
function squares(on, off = []) {
  const all = [...on, ...off], xs = steps(all.flatMap((r) => [r[0], r[2]])), zs = steps(all.flatMap((r) => [r[1], r[3]])), w = xs.length - 1, d = zs.length - 1, own = new Uint8Array(Math.max(0, w * d));
  const fill = (r, v) => { for (let i = xs.indexOf(r[0]); xs[i] < r[2]; i++) for (let j = zs.indexOf(r[1]); zs[j] < r[3]; j++) own[j * w + i] = v; };
  for (const r of on) fill(r, 1);
  for (const r of off) fill(r, 0);
  return { xs, zs, w, d, own, has: (i, j) => i >= 0 && j >= 0 && i < w && j < d && own[j * w + i] === 1 };
}
/** The squares as few boxes: each as wide as it goes, then as deep. */
function boxes({ xs, zs, w, d, has }) {
  const done = new Set(), out = [];
  for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
    const free = (a, b) => has(a, b) && !done.has(b * w + a);
    if (!free(i, j)) continue;
    let p = i, q = j; while (free(p + 1, j)) p++;
    for (let more = true; more; ) { for (let a = i; a <= p && more; a++) more = free(a, q + 1); if (more) q++; }
    for (let b = j; b <= q; b++) for (let a = i; a <= p; a++) done.add(b * w + a);
    out.push([xs[i], zs[j], xs[p + 1], zs[q + 1]]);
  }
  return out;
}
/** The most openings one outline may have on a page (`holes` in packages/form-rules/shapes.json). */
const HOLES_MOST = 16;
/** The squares as outlines, one for each piece that hangs together, `most` points at most; what they go round is reached by a cut with no width.
 *  With `apart` each is `[outline, ...what it goes round]`: a page that draws holes takes no outline that touches itself, not at a corner either. */
function outlines(on, off = [], most = 64, apart = false) {
  const g = squares(on, off), { xs, zs, w, d, has } = g, seen = new Set(), out = [];
  for (let s = 0; s < w * d; s++) {
    if (!g.own[s] || seen.has(s)) continue;
    const piece = new Set([s]); for (const c of piece) { const i = c % w, j = (c - i) / w; for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) if (has(a, b)) piece.add(b * w + a); }
    for (const c of piece) seen.add(c);
    const own = (i, j) => i >= 0 && j >= 0 && i < w && j < d && piece.has(j * w + i), next = new Map(), key = (i, j) => j * (w + 1) + i;
    const edge = (a, b, c, e) => { const k = key(a, b); if (!next.has(k)) next.set(k, []); next.get(k).push([c, e]); };
    for (const c of piece) { const i = c % w, j = (c - i) / w; if (!own(i, j - 1)) edge(i, j, i + 1, j); if (!own(i + 1, j)) edge(i + 1, j, i + 1, j + 1); if (!own(i, j + 1)) edge(i + 1, j + 1, i, j + 1); if (!own(i - 1, j)) edge(i, j + 1, i, j); }
    const loops = [];
    for (const [k, to] of next) while (to.length) {
      const loop = []; let at = [k % (w + 1), Math.floor(k / (w + 1))], way = null;
      do { // where two corners touch, the turn that stays with its own piece
        const ways = next.get(key(...at)), pick = ways.length < 2 || !way ? 0 : Math.max(0, ways.findIndex((n) => (n[0] - at[0]) * way[1] - (n[1] - at[1]) * way[0] < 0)), [n] = ways.splice(pick, 1);
        loop.push(at); way = [n[0] - at[0], n[1] - at[1]]; at = n;
      } while (key(...at) !== k);
      const p = loop.map(([i, j]) => [xs[i], zs[j]]);
      loops.push(p.filter((q, i) => { const a = p.at(i - 1), b = p[(i + 1) % p.length]; return !((a[0] === q[0] && q[0] === b[0]) || (a[1] === q[1] && q[1] === b[1])); }));
    }
    const low = (l) => Math.min(...l.map((p) => p[0])); loops.sort((a, b) => low(a) - low(b));
    const corners = apart ? loops.flat().map(String) : [], touch = new Set(corners).size < corners.length;
    if (apart && !touch && loops.length <= HOLES_MOST + 1 && loops.every((l) => l.length <= most)) { out.push(loops); continue; }
    let ring = loops[0];
    for (const hole of loops.slice(1)) {
      const h = hole.reduce((a, p, i) => (p[0] < hole[a][0] ? i : a), 0), [x, z] = hole[h]; let best = -1, near = -Infinity;
      ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; if (a[0] === b[0] && a[0] < x && a[0] > near && Math.min(a[1], b[1]) <= z && z <= Math.max(a[1], b[1])) { best = i; near = a[0]; } });
      ring = [...ring.slice(0, best + 1), [near, z], ...hole.slice(h), ...hole.slice(0, h + 1), [near, z], ...ring.slice(best + 1)];
      ring = ring.filter((p, i) => { const a = ring.at(i - 1); return a[0] !== p[0] || a[1] !== p[1]; });
    }
    if (ring.length <= most && !apart) { out.push(ring); continue; }
    const part = [...piece].map((c) => { const i = c % w, j = (c - i) / w; return [xs[i], zs[j], xs[i + 1], zs[j + 1]]; }), all = round(part), across = wide(all) >= deep(all), k = across ? 0 : 1, cuts = steps(part.map((r) => r[k])), cut = cuts[Math.floor(cuts.length / 2)];
    out.push(...outlines(part.filter((r) => r[k] < cut), [], most, apart), ...outlines(part.filter((r) => r[k] >= cut), [], most, apart));
  }
  return out;
}

/** The boxes that `ring`, all its corners right ones, encloses. */
export function boxesIn(ring) {
  const xs = steps(ring.map((p) => p[0])), out = [];
  for (let i = 0; i < xs.length - 1; i++) {
    const x = (xs[i] + xs[i + 1]) / 2, at = []; ring.forEach((a, j) => { const b = ring[(j + 1) % ring.length]; if ((a[0] > x) !== (b[0] > x)) at.push(a[1]); });
    at.sort((a, b) => a - b); for (let j = 0; j < at.length; j += 2) out.push([xs[i], at[j], xs[i + 1], at[j + 1]]);
  }
  return out;
}

/** The same numbers every time: a building said twice is built twice alike. */
const chance = (seed) => () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;

/**
 * Plans of a storey, the best first: `ground` (boxes, half an inner wall into the outer ones) divided among `names`. `main`
 * is the room of the stairs; `over`, what a flight from below comes up through and the floor one steps off on, lies in it;
 * `door`, how wide a way in it takes in its front wall; `climbs`, whether a flight goes up in it;
 * `takes(rooms)`, whether the openings somebody said find their place. `small` counts the rooms that came out too small.
 */
function plans(ground, names, main, { over, door, climbs, stair, takes }, some, small) {
  const needs = names.map(needsOf), all = round(ground), found = [], kept = new Set(), area = (rs) => rs.reduce((s, r) => s + m2(r), 0);
  const cutAt = (rs, k, at) => [rs.filter((r) => r[k] < at).map((r) => (k ? [r[0], r[1], r[2], Math.min(r[3], at)] : [r[0], r[1], Math.min(r[2], at), r[3]])), rs.filter((r) => r[k + 2] > at).map((r) => (k ? [r[0], Math.max(r[1], at), r[2], r[3]] : [Math.max(r[0], at), r[1], r[2], r[3]]))];
  const best = shares(needs.map((n, i) => (climbs && i === main ? { ...n, like: n.like + 6 } : n)), area(ground));
  const tried = names.length === 1 ? 1 : names.length === 2 ? 600 : TRIED;
  for (let t = 0; t < tried; t++) {
    const order = names.map((_, i) => i); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(some() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const like = best.map((v) => v * (0.7 + 0.7 * some())), rooms = Array(names.length);
    const divide = (rs, who) => {
      const b = round(rs), whole = area(rs) > m2(b) - 0.01;
      if (who.length === 1) {
        const [i] = who;
        if (!whole && names.length > 1 && needs[i].through >= 20) return false;
        const net = whole ? [grown(b, -THIN / 2)] : boxesIn(moved(outlines(rs)[0], THIN / 2));
        if (net.some((r) => Math.min(wide(r), deep(r)) < (whole ? needs[i].narrow * 1000 : 1_300)) || area(net) < needs[i].least) { small.set(i, (small.get(i) ?? 0) + 1); return false; }
        rooms[i] = net; return true;
      }
      // a small room in a corner of the rest
      if (whole && needs[who[0]].through >= 20 && some() < 0.6) {
        const side = Math.sqrt(like[who[0]]) * (0.8 + 0.4 * some()) * 1000, w = Math.round(side / 10) * 10 + THIN, d = Math.round((like[who[0]] * 1e6) / side / 10) * 10 + THIN, x = some() < 0.5 ? b[0] : b[2] - w, z = some() < 0.5 ? b[1] : b[3] - d;
        if (w < wide(b) - 1_500 && d < deep(b) - 1_500) { const own = [x, z, x + w, z + d]; return divide([own], [who[0]]) && divide(boxes(squares(rs, [own])), who.slice(1)); }
      }
      // the hall as a strip, the others in a row along one side of it or both: each has its door to it
      if (whole && who.length > 2 && who.includes(main) && !needs[main].through && some() < 0.4) {
        const o = some() * (wide(b) + deep(b)) < wide(b) ? 0 : 1, k = 1 - o, rest = who.filter((i) => i !== main), n = Math.floor(some() * (rest.length + 1)), rows = [rest.slice(0, n), rest.slice(n)], long = b[o + 2] - b[o], broad = b[k + 2] - b[k];
        const strip = Math.round(Math.max((climbs ? stair + BODY * 2 + 60 : needs[main].narrow * 1000) + 400 * some(), (like[main] * 1e6) / long) / 10) * 10 + THIN, sum = (l) => l.reduce((v, i) => v + like[i], 0), room = (from, to, c, e) => (o ? [c, from, e, to] : [from, c, to, e]);
        const at = !rows[0].length ? b[k] : !rows[1].length ? b[k + 2] - strip : Math.round((b[k] + ((broad - strip) * sum(rows[0])) / sum(rest)) / 10) * 10;
        if (strip > broad * 0.6) return false;
        return divide([room(b[o], b[o + 2], at, at + strip)], [main]) && rows.every((row, side) => { let v = b[o]; return row.every((i, j) => { const e = j === row.length - 1 ? b[o + 2] : Math.round((v + (long * like[i]) / sum(row)) / 10) * 10, box = side ? room(v, e, at + strip, b[k + 2]) : room(v, e, b[k], at); v = e; return divide([box], [i]); }); });
      }
      const many = 1 + Math.floor(some() * (who.length - 1)), [a, c] = [who.slice(0, many), who.slice(many)], sum = (l) => l.reduce((s, i) => s + like[i], 0), k = whole ? (some() * (wide(b) + deep(b)) < wide(b) ? 0 : 1) : Math.floor(some() * 2);
      const inner = whole ? [] : steps(rs.flatMap((r) => [r[k], r[k + 2]])).slice(1, -1); // an outline with corners inside is cut there first
      const at = whole ? Math.round((b[k] + ((b[k + 2] - b[k]) * sum(a)) / sum(who)) / 10) * 10 : inner[Math.floor(some() * inner.length)];
      if (at === undefined || at <= b[k] || at >= b[k + 2]) return false;
      const [p, q] = cutAt(rs, k, at);
      return divide(p, a) && divide(q, c);
    };
    if (!divide(ground, order)) continue;
    const r = round(rooms[main]);
    if (over && !(holds(r, over) && rooms.every((l, i) => i === main || !cross(over, round(l))))) continue;
    if (climbs && Math.min(wide(r), deep(r)) < stair + BODY * 2 + 60) { small.set(main, (small.get(main) ?? 0) + 1); continue; }
    if (door && !rooms[main].some((x) => all[3] - x[3] <= THIN && wide(x) >= door + 2 * CORNER)) continue;
    // who is reached from where: from the main room on, through what one likes to walk through
    const meet = (a, b) => { for (const k of [0, 1]) { const o = 1 - k, lo = Math.max(a[o], b[o]) + CORNER, hi = Math.min(a[o + 2], b[o + 2]) - CORNER; if (hi - lo >= DOOR) for (const [p, q, up] of [[a, b, 1], [b, a, -1]]) if (Math.abs(q[k] - p[k + 2] - THIN) < 2) return { k, line: p[k + 2] + THIN / 2, lo, hi, up }; } return null; };
    // the longest wall two rooms share
    const span = (a, b) => a.flatMap((p) => b.map((q) => meet(p, q))).reduce((m, n) => (n && (!m || n.hi - n.lo > m.hi - m.lo) ? n : m), null);
    const cost = names.map((_, i) => (i === main ? 0 : Infinity)), by = Array(names.length), open = new Set(names.keys()); let score = 0;
    while (open.size) {
      const a = [...open].reduce((x, y) => (cost[y] < cost[x] ? y : x)); if (cost[a] === Infinity) break;
      open.delete(a);
      for (const c of open) { const s = span(rooms[a], rooms[c]), far = cost[a] + needs[a].through + 0.1; if (s && far < cost[c]) { cost[c] = far; by[c] = { from: a, to: c, ...s }; } }
    }
    if (open.size || (takes && !takes(rooms))) continue;
    rooms.forEach((l, i) => {
      const x = round(l);
      const long = Math.max(wide(x), deep(x)) / Math.min(wide(x), deep(x)), out = [0, 1].some((k) => x[k] - all[k] < THIN || all[k + 2] - x[k + 2] < THIN) || ground.length > 1;
      score += 2 * cost[i] + Math.max(0, long - (needs[i].through ? 1.5 : 3)) * 3 + Math.abs(Math.log(area(l) / best[i])) * 2 + (l.length > 1 ? 1 : 0) + (out || needs[i].like < 9 ? 0 : 12);
    });
    const id = rooms.flat(2).map((v) => Math.round(v / 300)).join(); if (kept.has(id)) continue;
    kept.add(id); found.push({ rooms, ways: by.filter(Boolean), score });
  }
  return found.sort((a, b) => a.score - b.score).slice(0, CLOSER);
}

/** Whether a body on `path` keeps clear of the rails. */
const clear = (path, rails) => rails.every(([x, z, hx, hz, yaw]) => { const a = (yaw * Math.PI) / 180_000, c = Math.cos(a), s = Math.sin(a); return path.every((p) => Math.hypot(Math.max(0, Math.abs((p[0] - x) * c - (p[1] - z) * s) - hx), Math.max(0, Math.abs((p[0] - x) * s + (p[1] - z) * c) - hz)) >= BODY - 50); });

/**
 * What a body reaches on the floor `on` (boxes) from `from`, clear of `solid` (boxes `[x, z, hx, hz, turn]`):
 * `there(point)`, whether it is there, within 0.25 m, and `share(boxes)`, how much of the floor free for it in `boxes` it reaches.
 */
function reached(on, solid, from) {
  const all = round(on), w = Math.ceil(wide(all) / STEP) + 1, d = Math.ceil(deep(all) / STEP) + 1, free = new Uint8Array(w * d), next = [];
  const col = (x) => (x - all[0]) / STEP, row = (z) => (z - all[1]) / STEP;
  for (const r of on) for (let j = Math.ceil(row(r[1])); j <= row(r[3]); j++) for (let i = Math.ceil(col(r[0])); i <= col(r[2]); i++) free[j * w + i] = 1;
  for (const [x, z, hx, hz, yaw = 0] of solid) {
    const a = (yaw * Math.PI) / 180_000, c = Math.cos(a), s = Math.sin(a), ex = Math.abs(hx * c) + Math.abs(hz * s) + BODY, ez = Math.abs(hx * s) + Math.abs(hz * c) + BODY;
    for (let j = Math.max(0, Math.ceil(row(z - ez))); j <= Math.min(d - 1, row(z + ez)); j++) for (let i = Math.max(0, Math.ceil(col(x - ex))); i <= Math.min(w - 1, col(x + ex)); i++) {
      const dx = all[0] + i * STEP - x, dz = all[1] + j * STEP - z; if (Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - hx), Math.max(0, Math.abs(dx * s + dz * c) - hz)) < BODY) free[j * w + i] = 0;
    }
  }
  const near = ([x, z], f) => { for (let j = Math.max(0, Math.round(row(z)) - 2); j <= Math.min(d - 1, Math.round(row(z)) + 2); j++) for (let i = Math.max(0, Math.round(col(x)) - 2); i <= Math.min(w - 1, Math.round(col(x)) + 2); i++) if (f(j * w + i)) return true; return false; };
  near(from, (c) => { if (free[c] === 1) { free[c] = 2; next.push(c); } return false; });
  while (next.length) { const c = next.pop(), i = c % w; for (const [n, ok] of [[c - 1, i > 0], [c + 1, i < w - 1], [c - w, c >= w], [c + w, c + w < w * d]]) if (ok && free[n] === 1) { free[n] = 2; next.push(n); } }
  const share = (rs) => { let got = 0, all = 0; for (const r of rs) for (let j = Math.ceil(row(r[1])); j <= row(r[3]); j++) for (let i = Math.ceil(col(r[0])); i <= col(r[2]); i++) { const v = free[j * w + i]; if (v) all++; if (v === 2) got++; } return all ? got / all : 0; };
  return { there: (p) => near(p, (c) => free[c] === 2), share };
}

/**
 * Divides a building's storeys. `inner`, what its outer walls enclose, all right corners; `storeys`, each `{ rooms: [names],
 * high }`; `doors`, its ways in `{ side, wide }`; `climb(room, k, s)`, a flight up from storey `k` in the box `room`, `s` mm
 * on along its walls: `{ all, over, path, foot, head, low, rails(home) }` (how long the walls are, the boxes it is open over, its
 * way, the parts of that on which a body meets the rails of the storey it leaves and of the one it comes to, its steps a
 * body on the floor meets, the rails round the opening in the box `home` upstairs), or null where it does not fit there;
 * `stair` its width; `fit(k, rooms, main)`, where the openings somebody said stand in that plan of storey `k`, `{ ins, panes, said }`, or null (openings.mjs):
 * `doors` with an `item` are set by it.
 * Gives each storey's `{ rooms: [[box]], ways: [{ from, to, at, k, up }], ins: [{ door, room, at, k, up }], over, flight, said }`;
 * or, where nothing fits, `{ no, storey, room }`: the storey it failed at, and the room that most often came out too small.
 */
export function divided(inner, storeys, doors, climb, stair, fit = null, seed = 11_620) {
  const some = chance(seed), net = boxesIn(inner), ground = net.length === 1 ? [grown(net[0], THIN / 2)] : boxesIn(moved(inner, THIN / 2)), all = round(ground), up = storeys.length - 1;
  const small = storeys.map(() => new Map()); let looked = 0, planned = 0, deepest = 0;
  const wall = (rooms, gaps) => boxes(squares(ground, [...rooms, ...gaps])).map((r) => [...[(r[0] + r[2]) / 2, (r[1] + r[3]) / 2], wide(r) / 2, deep(r) / 2]);
  /** The gap a doorway is, and the floor before it on both sides, as boxes. */
  const gapOf = ({ k, line, at }, half = DOOR / 2, d = THIN / 2) => (k ? [at - half, line - d, at + half, line + d] : [line - d, at - half, line + d, at + half]);
  const place = (k, below) => {
    deepest = Math.max(deepest, k); planned++; let best = null;
    const { rooms: names } = storeys[k], main = mainOf(names), off = below?.path.at(-1), over = below ? round([...below.over, grown([...off, ...off], BODY)]) : null; // and where one steps off
    for (const plan of plans(ground, names, main, { over, door: k ? 0 : Math.max(...doors.filter((d) => !d.item && d.side === 'front').map((d) => d.wide), 0), climbs: k < up, stair, takes: fit && ((rooms) => fit(k, rooms, main)) }, some, small[k])) {
      const { rooms } = plan, home = round(rooms[main]), floor = rooms.flat();
      // the ways in: the main room's where it has that wall, else the room's best walked through
      const ins = [];
      for (const d of k ? [] : doors.filter((d) => !d.item)) {
        const [axis, far] = { front: [1, 1], back: [1, 0], right: [0, 1], left: [0, 0] }[d.side], o = 1 - axis, side = axis + 2 * far;
        const long = (r) => r[o + 2] - r[o], fits = rooms.flatMap((l, i) => l.map((r) => ({ r, i, last: i === main ? -1 : needsOf(names[i]).through }))).filter(({ r }) => Math.abs(r[side] - all[side]) < THIN && long(r) >= d.wide + 2 * CORNER);
        const best = fits.sort((a, b) => a.last - b.last || long(b.r) - long(a.r))[0];
        if (!best) break;
        ins.push({ door: d, room: best.i, k: axis, up: far ? 1 : -1, line: best.r[side], at: Math.round((best.r[o] + best.r[o + 2]) / 2) });
      }
      const said = fit?.(k, rooms, main);
      for (const { item, room, k: axis, up: u, line, at } of said?.ins ?? []) ins.push({ door: item.door, room, k: axis, up: u, line, at });
      if (!k && ins.length < doors.length) continue;
      const inside = (w, d = 600) => (w.k ? [w.at, w.line - w.up * d] : [w.line - w.up * d, w.at]), start = below ? below.path.at(-1) : inside(ins[0]);
      const shut = [...(below?.over ?? []), ...ins.map((w) => { const p = inside(w), h = w.door.wide / 2; return w.k ? [w.at - h, Math.min(w.line, p[1]), w.at + h, Math.max(w.line, p[1])] : [Math.min(w.line, p[0]), w.at - h, Math.max(w.line, p[0]), w.at + h]; })];
      const rails = below?.rails(home) ?? []; if (below && !clear(below.head, rails)) continue;
      const others = rooms.flatMap((l) => (l === rooms[main] ? [] : l.map((r) => grown(r, THIN))));
      const landed = boxes(squares(floor, below?.over ?? []));
      let taken = 0;
      const flights = k < up ? function* () { const long = climb(home, k, 0)?.all ?? 0; for (let s = 0; s < long; s += 250) { const f = climb(home, k, s); if (f && !f.low.some((b) => shut.some((r) => cross(b, r))) && !(rooms[main].length > 1 && [...f.low, ...f.over, grown([...f.path.at(-1), ...f.path.at(-1)], 200)].some((b) => others.some((r) => cross(b, r)))) && clear(f.foot, rails)) yield f; } } : function* () { yield null; };
      for (const flight of flights()) {
        if (++looked > IN_ALL) return best;
        const busy = [...(below?.over ?? []), ...(flight?.low ?? [])];
        // each inner door as near the middle of its wall as the stairs leave it
        const ways = plan.ways.map((w) => {
          for (let off = 0; off <= (w.hi - w.lo - DOOR) / 2; off += 100) for (const at of [(w.lo + w.hi) / 2 + off, (w.lo + w.hi) / 2 - off]) { const way = { ...w, at: Math.round(at) }; if (!busy.some((r) => cross(r, gapOf(way, DOOR / 2, CLEAR)))) return way; }
          return null;
        });
        if (ways.includes(null)) continue;
        const gaps = ways.map((w) => gapOf(w)), solid = [...wall(floor, gaps), ...rails, ...(flight?.low ?? []).map((r) => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2, wide(r) / 2, deep(r) / 2])];
        const { there, share } = reached([...landed, ...gaps], solid, start), goals = [...ins.map((w) => inside(w)), ...ways.flatMap((w) => [1, -1].map((s) => inside({ ...w, up: s }, 700))), ...(flight ? [flight.path[0]] : [])];
        if (!goals.every(there) || !rooms.every((l) => share(l) >= MOST)) continue;
        const mine = { rooms, home, ways, ins, over: below?.over ?? [], flight, said }, rest = k < up ? place(k + 1, flight) : { score: 0, made: [] };
        if (rest && (!best || plan.score + rest.score < best.score)) best = { score: plan.score + rest.score, made: [mine, ...rest.made] };
        if (best && (k === up || planned > ABOVE)) return best;
        if (++taken === 4) break; // another plan may do better
      }
    }
    return best;
  };
  const made = place(0, null);
  if (made) return made.made;
  const worst = [...small[deepest]].sort((a, b) => b[1] - a[1])[0];
  return { no: true, storey: deepest, room: worst ? storeys[deepest].rooms[worst[0]] : null };
}
/** `ring` with every side moved by `d` to its left: out of an outline as `building` has it, into one of `outlines`. */
function moved(ring, d) {
  const n = ring.length, left = (u, v) => { const l = Math.hypot(v[0] - u[0], v[1] - u[1]); return [-(v[1] - u[1]) / l, (v[0] - u[0]) / l]; };
  return ring.map((p, i) => { const q = left(ring[(i + n - 1) % n], p), r = left(p, ring[(i + 1) % n]); return [Math.round(p[0] + (q[0] + r[0]) * d), Math.round(p[1] + (q[1] + r[1]) * d)]; });
}

export { boxes, middleOf, outlines, round, squares, THIN, DOOR, CORNER };
