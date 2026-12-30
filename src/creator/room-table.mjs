// soulsimulation/soulsimulation#11650: what a room gets by its name, and where in it. Every name a creator may give a room leads to one
// row (`rowOf`); a row lists kinds the library has, and says of each how it stands: with its back to a wall, side by side in a row
// along one, at a table, before a sofa. `poses` gives the places for one piece, the best first; `furnish.mjs` takes the first that is
// free, that keeps the ways of the room and that leaves each piece a spot a body can use it from.

/**
 * A piece: `[name, kinds, how, more]`; the first of `kinds` the world has. `how`:
 *   wall     back to a wall: `corner` (the default), `middle` of it, or before a `window`
 *   row      with the others of its row side by side along one wall
 *   middle   in the middle of the floor that is free
 *   at       at the side of the piece `to`, facing it; `front`: only at its front; `gap` mm between them
 *   before   in front of the piece `to`, `gap` mm away
 *   under    a rug, below the piece `to`
 *   on       in a place of the piece `to`
 *   foot     a rug, half below the end of the bed `to`
 * `spare`: left out when it takes the room of one that `must` be there. `must`: also where only what a
 * body needs at a door and at the stairs is left free. `off`: so far from the wall, with room to stand behind it.
 * `apart`: mm of free floor between it and what stands there. `as`: turned as the piece `as` stands, the nearest rows to it first. `pair`: with no room for it the piece `to` goes too.
 */
const piece = ([name, kinds, how, more = {}]) => ({ name, def: [].concat(kinds).map((k) => `core/${k}@1`), how, ...(how === 'on' ? { on: more.to } : {}), ...more });
const SHELVES = ['shop-shelving', 'provision-rack', 'bookshelf'];
const ROWS = Object.fromEntries(Object.entries({
  bath: [['tub', 'bathtub', 'wall', { spare: true }], ['basin', 'washbasin', 'wall', { like: 'middle', must: true }], ['toilet', 'toilet', 'wall', { must: true }]],
  toilet: [['toilet', 'toilet', 'wall', { must: true }], ['basin', 'washbasin', 'wall', { like: 'middle' }]],
  kitchen: [['fridge', 'fridge', 'row'], ['counter', 'counter', 'row'], ['sink', 'sink', 'row', { must: true }], ['counter-2', 'counter', 'row', { spare: true }], ['stove', 'stove', 'row', { must: true }], ['pot', 'pot', 'on', { to: 'stove' }],
    ['table', 'table', 'middle'], ['chair-1', 'chair', 'at', { to: 'table' }], ['chair-2', 'chair', 'at', { to: 'table' }], ['chair-3', 'chair', 'at', { to: 'table' }]],
  dining: [['table', ['long-table', 'table'], 'middle'], ...[1, 2, 3, 4, 5, 6].map((n) => [`chair-${n}`, 'chair', 'at', { to: 'table' }]), ['dresser', 'dresser', 'wall', { like: 'middle' }], ['plant', 'potted-plant', 'wall'], ['lamp', 'floor-lamp', 'wall']],
  living: [['sofa', ['sofa', 'bench-seat'], 'wall', { like: 'middle', must: true }], ['table', 'round-table', 'before', { to: 'sofa', gap: 680 }], ['rug', 'rug', 'under', { to: 'table' }], ['armchair', 'armchair', 'at', { to: 'table', gap: 750 }],
    ['shelf', 'bookshelf', 'wall'], ['book-1', 'book', 'on', { to: 'shelf' }], ['book-2', 'book', 'on', { to: 'shelf' }], ['lamp', 'floor-lamp', 'wall'], ['plant', 'potted-plant', 'wall']],
  studio: [['desk', 'desk', 'wall', { like: 'window' }], ['chair', ['office-chair', 'chair'], 'at', { to: 'desk', front: true }], ['bench', 'workbench', 'wall', { like: 'middle' }], ['shelf', 'bookshelf', 'wall'], ['book-1', 'book', 'on', { to: 'shelf' }],
    ['armchair', 'armchair', 'wall'], ['lamp', 'floor-lamp', 'wall'], ['plant', 'potted-plant', 'wall']],
  workshop: [['bench', 'workbench', 'wall', { like: 'middle' }], ['shelves', ['shop-shelving', 'bookshelf'], 'wall'], ['stool', 'stool', 'wall'], ['toolbox', 'toolbox', 'wall'], ['crate', 'crate', 'wall'], ['barrel', 'barrel', 'wall'], ['lamp', 'floor-lamp', 'wall']],
  office: [['desk', 'desk', 'wall', { like: 'window' }], ['chair', ['office-chair', 'chair'], 'at', { to: 'desk', front: true }], ['shelf', ['bookcase', 'bookshelf'], 'wall'], ['book-1', 'book', 'on', { to: 'shelf' }], ['armchair', 'armchair', 'wall'], ['lamp', 'floor-lamp', 'wall'], ['plant', 'potted-plant', 'wall']],
  library: [...[1, 2].map((n) => [`shelf-${n}`, ['bookcase', 'bookshelf'], 'wall']), ...[1, 2].map((n) => [`book-${n}`, 'book', 'on', { to: 'shelf-1' }]), ['table', 'table', 'middle'], ['chair-1', 'chair', 'at', { to: 'table', pair: true }], ['chair-2', 'chair', 'at', { to: 'table' }], ['armchair', 'armchair', 'wall'], ...[3, 4].map((n) => [`shelf-${n}`, ['bookcase', 'bookshelf'], 'wall']), ['lamp', 'floor-lamp', 'wall']],
  consulting: [['bed', ['hospital-bed', 'bunk', 'bed'], 'wall', { must: true }], ['desk', 'desk', 'wall', { like: 'window' }], ['chair', ['office-chair', 'chair'], 'at', { to: 'desk', front: true }], ['basin', 'washbasin', 'wall'], ['chair-2', 'chair', 'wall'], ['lamp', 'floor-lamp', 'wall']],
  store: [['shelves', ['shop-shelving', 'provision-rack'], 'wall'], ['rack', 'provision-rack', 'wall'], ['barrel-1', 'barrel', 'wall'], ['barrel-2', 'barrel', 'wall'], ['crate-1', 'crate', 'wall'], ['sack', 'sack', 'wall'], ['basket', 'basket', 'wall'], ['crate-2', 'crate', 'wall']],
  pantry: [['shelf', ['pantry', 'provision-rack'], 'wall'], ['rack', 'provision-rack', 'wall'], ['barrel', 'barrel', 'wall'], ['sack', 'sack', 'wall'], ['basket', 'basket', 'wall']],
  attic: [['chest', 'chest', 'wall', { like: 'middle' }], ['wardrobe', 'wardrobe', 'wall'], ['armchair', 'armchair', 'wall'], ['crate-1', 'crate', 'wall'], ['crate-2', 'crate', 'wall'], ['barrel', 'barrel', 'wall'], ['basket', 'basket', 'wall'], ['lamp', 'floor-lamp', 'wall']],
  nursery: [['bed', ['bunk', 'bed'], 'wall', { must: true }], ['dresser', 'dresser', 'wall'], ['chest', 'chest', 'wall'], ['blocks', 'toy-blocks', 'middle'], ['rug', 'rug', 'under', { to: 'blocks' }], ['armchair', 'armchair', 'wall'], ['lamp', 'floor-lamp', 'wall']],
  playroom: [['table', 'table', 'middle'], ['chair-1', 'chair', 'at', { to: 'table' }], ['chair-2', 'chair', 'at', { to: 'table' }], ['blocks', 'toy-blocks', 'middle'], ['rug', 'rug', 'under', { to: 'blocks' }], ['chest', 'chest', 'wall'], ['shelf', 'bookshelf', 'wall'], ['book-1', 'book', 'on', { to: 'shelf' }], ['sofa', 'sofa', 'wall', { like: 'middle' }]],
  waiting: [['sofa', ['sofa', 'bench-seat'], 'wall', { like: 'middle', must: true }], ...[1, 2, 3].map((n) => [`chair-${n}`, 'chair', 'wall', { like: 'middle' }]), ['plant', 'potted-plant', 'wall'], ['lamp', 'floor-lamp', 'wall']],
  bedroom: [['bed', ['bed', 'bunk'], 'wall', { like: 'middle', must: true }], ['rug', 'rug', 'foot', { to: 'bed' }], ['wardrobe', 'wardrobe', 'wall'], ['dresser', 'dresser', 'wall'], ['lamp', 'floor-lamp', 'wall']],
  parlour: [['sofa', ['sofa', 'bench-seat'], 'wall', { like: 'middle', must: true }], ['table', 'round-table', 'before', { to: 'sofa', gap: 680 }], ['rug', 'rug', 'under', { to: 'table' }], ['armchair', 'armchair', 'at', { to: 'table', gap: 750 }], ['piano', 'piano', 'wall', { like: 'middle' }], ['lamp', 'floor-lamp', 'wall'], ['plant', 'potted-plant', 'wall']],
  hall: [['bench', 'bench-seat', 'wall', { like: 'middle' }], ['lamp', 'floor-lamp', 'wall'], ['plant', 'potted-plant', 'wall']],
  landing: [['lamp', 'floor-lamp', 'wall', { must: true }], ['plant', 'potted-plant', 'wall']],
  terrace: [['bench', 'bench', 'wall', { like: 'middle', must: true }], ['table', ['parasol-table', 'round-table'], 'middle', { spare: true }], ['planter-1', 'planter', 'wall'], ['planter-2', 'planter', 'wall'], ['plant', 'potted-plant', 'wall']],
  dressing: [['wardrobe-1', 'wardrobe', 'wall', { must: true }], ['wardrobe-2', 'wardrobe', 'wall', { spare: true }], ['dresser', 'dresser', 'wall'], ['stool', 'stool', 'wall'], ['lamp', 'floor-lamp', 'wall']],
  gym: [['rack', 'dumbbell-rack', 'wall', { like: 'middle' }], ['weights', 'weight-bench', 'middle'], ['mat-1', 'practice-mat', 'wall'], ['mat-2', 'practice-mat', 'wall'], ['bench', 'bench-seat', 'wall'], ['lamp', 'floor-lamp', 'wall']],
  shop: [['shelves-1', SHELVES, 'wall', { must: true }], ['counter', ['shop-counter', 'table'], 'wall', { like: 'middle', off: 900 }], ...[2, 3, 4].map((n) => [`shelves-${n}`, SHELVES, 'wall']), ['crate', 'crate', 'wall'], ['plant', 'potted-plant', 'wall']],
  cafe: [['counter', ['shop-counter', 'table'], 'wall', { like: 'middle', off: 900, must: true }], ...[1, 2, 3, 4].flatMap((n) => [[`table-${n}`, 'round-table', 'middle', { apart: 1_100 }], [`chair-${n}a`, 'chair', 'at', { to: `table-${n}`, pair: true }], [`chair-${n}b`, 'chair', 'at', { to: `table-${n}` }]]), ['sofa', ['sofa', 'bench-seat'], 'wall'], ['plant', 'potted-plant', 'wall'], ['lamp', 'floor-lamp', 'wall']],
  bar: [['counter', ['shop-counter', 'table'], 'wall', { like: 'middle', off: 900, must: true }], ...[1, 2, 3].map((n) => [`stool-${n}`, 'stool', 'at', { to: 'counter', along: true }]), ...[1, 2].flatMap((n) => [[`table-${n}`, 'round-table', 'middle', { apart: 1_100 }], [`chair-${n}a`, 'chair', 'at', { to: `table-${n}`, pair: true }], [`chair-${n}b`, 'chair', 'at', { to: `table-${n}` }]]), ['dartboard', 'dartboard', 'wall', { spare: true }], ['lamp', 'floor-lamp', 'wall']],
  classroom: [['board', 'wall-board', 'wall', { like: 'middle', must: true }], ...[1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((n) => [[`desk-${n}`, 'school-desk', 'middle', { as: 'board', apart: 700 }], [`chair-${n}`, 'chair', 'at', { to: `desk-${n}`, front: true, pair: true }]]), ['shelf', ['bookcase', 'bookshelf'], 'wall'], ['lockers', 'lockers', 'wall']],
  music: [['piano', 'piano', 'wall', { like: 'middle' }], ['armchair', 'armchair', 'wall'], ['shelf', 'bookshelf', 'wall'], ['plant', 'potted-plant', 'wall'], ['lamp', 'floor-lamp', 'wall']],
  laundry: [['sink', 'sink', 'wall', { like: 'middle', must: true }], ['shelves', ['provision-rack', 'bookshelf'], 'wall'], ['basket-1', 'basket', 'wall'], ['basket-2', 'basket', 'wall'], ['stool', 'stool', 'wall']],
}).map(([k, row]) => [k, row.map(piece)]));
/** The pieces that stand with a long side to the wall, and which side a body gets in at: 1 for +x. */
const SIDE = { 'eden:bathtub': -1, 'eden:bunk': 1 };
const LAMP = [piece(['lamp', 'floor-lamp', 'wall'])];

/** The names people give a room, and the row or recipe room each leads to. */
const ALSO = {
  bath: 'bathroom shower ensuite en-suite washroom wash', toilet: 'wc loo lavatory restroom powder cloakroom', kitchen: 'kitchenette galley cookhouse scullery', dining: 'dinner breakfast mess tea', living: 'lounge sitting family drawing salon den parlor day tv common snug main great upstairs downstairs',
  bedroom: 'bed guest guestroom master sleeping chamber dormitory dorm bunk', studio: 'atelier art artist craft crafts sewing painting', workshop: 'garage tool tools shed work smithy forge lab laboratory', office: 'study workroom desk writing', library: 'reading book books', store: 'storage storeroom stores cellar basement box',
  pantry: 'larder food', attic: 'loft garret', nursery: 'child childs children childrens kid kids baby', playroom: 'play games game toy toys rec', music: 'piano', meeting: 'conference boardroom', consulting: 'exam examination treatment doctor doctors surgery', laundry: 'utility', hall: 'entrance entry foyer lobby vestibule corridor hallway porch', landing: 'gallery stairs', terrace: 'balcony deck rooftop patio veranda', dressing: 'closet wardrobe', gym: 'fitness exercise', cafe: 'restaurant coffee', bar: 'pub tavern taproom', classroom: 'class school', shop: 'boutique',
};
const LEADS = new Map(Object.entries(ALSO).flatMap(([to, from]) => from.split(' ').map((w) => [w, to])));

/** What is furnished in a room called `kind` (its id's words, `living`, `annas-bedroom`): `{ row, items, known }`; `recipes` are the
 *  library's (`own` first), for a name only one of its houses has. A name nobody knows gets a lamp. */
export function rowOf(kind, recipes, own) {
  const words = kind.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w && w !== 'room' && !/^\d+$/.test(w)), tries = [...new Set([words.join('-'), ...words.toReversed()])].filter(Boolean);
  if (words.at(-1) === 's') return { row: 'bedroom', items: ROWS.bedroom, known: true }; // Anna's room
  for (const w of tries) {
    const name = ROWS[w] || own.rooms?.[w]?.length ? w : LEADS.get(w) ?? w;
    if (Object.hasOwn(ROWS, name)) return { row: name, items: ROWS[name], known: true };
    if (Object.hasOwn(own.rooms ?? {}, name) && own.rooms[name].length) return { row: name, items: own.rooms[name], known: true };
  }
  for (const t of tries) for (const w of [t, LEADS.get(t)]) for (const r of Object.values(recipes)) if (w && Object.hasOwn(r.rooms ?? {}, w) && r.rooms[w].length) return { row: w, items: r.rooms[w], known: true };
  // a storey named by where it is, or not at all, is lived in
  return !words.length || /^(floor|level|storey|story)$/.test(words.at(-1)) ? { row: 'living', items: ROWS.living, known: true } : { row: null, items: LAMP, known: false };
}
/** The names a room can have, as an answer lists them. */
export const ROOM_NAMES = Object.keys(ROWS);

const GAP = 40, STEP = 150;
/** mm: what is higher stands before no window. */
export const TALL = 1_300;
const add = (p, q, k = 1) => [p[0] + q[0] * k, p[1] + q[1] * k];
const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
/** A point `[x, z]` of a piece that stands at `p` turned by `yaw`. */
export const placed = (p, yaw, [x, z]) => [p[0] + x * Math.cos(yaw) + z * Math.sin(yaw), p[1] - x * Math.sin(yaw) + z * Math.cos(yaw)];

/** The room's walls, each from `a` along `u`, `long`, with `n` into the room, and the windows in it `[from its start, wide]`. */
export function wallsOf(outline, windows, inside) {
  return outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length], long = far(a, b);
    if (long < 250) return null;
    const u = [(b[0] - a[0]) / long, (b[1] - a[1]) / long], m = add(a, u, long / 2), n = inside(outline, add(m, [-u[1], u[0]], 20)) ? [-u[1], u[0]] : [u[1], -u[0]];
    const mine = windows.map((w) => ({ w, t: (w.c[0] - a[0]) * u[0] + (w.c[1] - a[1]) * u[1], off: Math.abs((w.c[0] - a[0]) * n[0] + (w.c[1] - a[1]) * n[1]) })).filter((x) => x.off < 500 && x.t > 0 && x.t < long).map((x) => [x.t, x.w.width]);
    return { a, u, n, long, windows: mine };
  }).filter(Boolean);
}
/** How a piece of `size` stands at a wall with the inward side `n`: its turn, its length along the wall and its depth. */
function stood([w, , d], kind, n) {
  const side = SIDE[kind];
  if (!side) return { yaw: Math.atan2(n[0], n[1]), along: w, deep: d };
  return { yaw: Math.atan2(-side * n[1], side * n[0]), along: d, deep: w };
}
/** The first distance from the wall at which the whole piece is in the room (in a round one its corners are not at once). */
function off(wall, t, { yaw, along, deep }, size, whole, from = 0) {
  for (let k = 0; k <= 12; k++) { const p = add(add(wall.a, wall.u, t), wall.n, deep / 2 + GAP + from + k * 60); if (whole(p, yaw, size)) return p; if (along <= wall.long - 2 * GAP && k > 2) break; }
  return null;
}

/** The poses `{ p, yaw }` for the piece `it` of the plain `kind` and `size`, the best first. With `it.dark` it may stand before a window. `room`: its `walls`, `doors`, `whole(p, yaw, size)` (all of it in
 *  the room), the middle `mid`, and `stands`, the pieces placed so far by name. */
export function poses(it, kind, size, room) {
  const { walls, doors, whole, mid, stands } = room, out = [], host = stands[it.to];
  const put = (p, yaw, cost) => { if (p) out.push({ p, yaw, cost }); };
  const atWalls = (like) => {
    for (const w of walls) {
      const s = stood(size, kind, w.n), lo = s.along / 2 + GAP, hi = w.long - lo, ts = hi <= lo ? [w.long / 2] : [...Array.from({ length: Math.floor((hi - lo) / STEP) + 1 }, (_, k) => lo + k * STEP), hi, w.long / 2];
      for (const t of ts) {
        if (size[1] > TALL && !it.dark && w.windows.some(([c, wide]) => Math.abs(c - t) < (wide + s.along) / 2)) continue;
        const p = off(w, t, s, size, whole, it.off);
        if (!p) continue;
        const corner = Math.min(t - lo, hi - t), centre = Math.abs(t - w.long / 2), before = Math.min(...w.windows.map(([c]) => Math.abs(c - t)), Infinity);
        const cost = like === 'window' ? (before < Infinity ? before : 6_000 + centre) : like === 'middle' ? centre - w.long / 2 : Math.max(0, corner);
        put(p, s.yaw, cost + doors.reduce((c, d) => c + Math.max(0, 1_600 - far(d.c, p)), 0));
      }
    }
  };
  if (it.how === 'row' && room.row?.[it.name]) put(room.row[it.name].p, room.row[it.name].yaw, 0);
  else if (it.how === 'wall' || (it.how === 'row' && it.must)) {
    atWalls(it.like);
  } else if (it.how === 'middle' && it.as) {
    const to = stands[it.as], n = to && [Math.sin(to.yaw), Math.cos(to.yaw)];
    if (to) for (let far_ = 1_500; far_ < 20_000; far_ += 150) for (let k = -60; k <= 60; k++) { const p = add(add(to.p, n, far_), [n[1], -n[0]], k * 150); if (whole(p, to.yaw, size)) put(p, to.yaw, far_ + Math.abs(k) * 30); }
  } else if (it.how === 'middle' || (it.how === 'before' && !host)) {
    const turns = walls.length ? [...new Set(walls.slice(0, 2).map((w) => Math.atan2(w.n[0], w.n[1])))] : [0];
    for (const yaw of turns) for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) { const p = add(add(mid, [i * 250, 0]), [0, j * 250]); if (whole(p, yaw, size)) put(p, yaw, far(p, mid) + (yaw === turns[0] ? 0 : 50)); }
  } else if (host) {
    const [hx, hz] = [host.size[0] / 2, host.size[2] / 2], gap = it.gap ?? 60;
    if (it.how === 'under') put(host.p, host.yaw, 0), put(host.p, host.yaw + Math.PI / 2, 1);
    if (it.how === 'foot') for (const k of [300, 100, -100]) put(placed(host.p, host.yaw, [0, hz + k]), host.yaw, -k);
    if (it.how === 'before') for (const k of [0, 200, -200, 400, -400]) for (const g of [0, 200]) put(placed(host.p, host.yaw, [k, hz + gap + g + size[2] / 2]), host.yaw, Math.abs(k) + g);
    if (it.how === 'at') {
      const z = hz + gap + size[2] / 2, x = hx + gap + size[2] / 2, long = host.size[0] >= 2 * size[0] + 700 ? [-host.size[0] / 3, host.size[0] / 3, 0] : [0];
      // at a desk a little to the right: the spot a body writes from is at its left
      const spots = it.along ? [-1, 0, 1].map((k) => [(k * host.size[0]) / 3, z, Math.PI]) : it.front ? [[200, z, Math.PI], [0, z, Math.PI]] : [...long.flatMap((k) => [[k, z, Math.PI], [k, -z, 0]]), [x, 0, -Math.PI / 2], [-x, 0, Math.PI / 2]];
      spots.forEach(([dx, dz, turn], k) => put(placed(host.p, host.yaw, [dx, dz]), host.yaw + turn, k));
    }
  }
  if (it.how === 'at' && it.gap) atWalls('corner'); // an armchair with no room at the table, or no table, still has a wall
  return out.sort((a, b) => a.cost - b.cost);
}

/** Where the pieces of a row stand side by side: `{ name: { p, yaw } }` for the wall and the start at which most of them are `free`
 *  (`(p, yaw, size)`), those that must be there first. `pieces`: `[item, size]`. */
export function inRow(pieces, { walls, whole, doors }, free) {
  let best = null;
  const sets = [pieces, pieces.filter(([it]) => !it.spare), pieces.filter(([it]) => !it.spare && it.name !== 'fridge'), pieces.filter(([it]) => it.must)];
  for (const [k, set] of sets.entries()) {
    const long = set.reduce((s, [, size]) => s + size[0] + 10, 0);
    for (const w of walls) for (const back of [false, true]) for (let t0 = GAP; t0 + long <= w.long - GAP + 1; t0 += 100) {
      const at = {}; let t = t0, ok = true;
      for (const [it, size] of back ? set.toReversed() : set) {
        const c = t + size[0] / 2, s = stood(size, null, w.n); t += size[0] + 10;
        if (size[1] > TALL && w.windows.some(([x, wide]) => Math.abs(x - c) < (wide + size[0]) / 2)) { ok = false; break; }
        const p = off(w, c, s, size, whole);
        if (!p || !free(p, s.yaw, size)) { ok = false; break; }
        at[it.name] = { p, yaw: s.yaw };
      }
      if (!ok) continue;
      const cost = Math.min(t0, w.long - long - t0) + doors.reduce((c, d) => c + Math.max(0, 1_500 - far(d.c, add(w.a, w.u, t0 + long / 2))), 0);
      if (!best || cost < best.cost) best = { cost, at };
    }
    if (best) return best.at;
    if (k && sets[k].length === sets[k - 1].length) continue;
  }
  return {};
}
