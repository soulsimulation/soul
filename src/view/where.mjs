// soulsimulation/soulsimulation#9535: which way a thing is, one compass word beside its distance ("2.3 m NE"), and a place said
// in such words ("2 m left of the bench"). Printed is always the compass (x east, z south, north up, as the page's map
// has it): the same word for two Souls who face each other, and still true when one turns. Left and right are only
// read, of a thing, as the asking Soul sees it from where it stands. Never of the Soul itself: the world's record keeps no
// turn of a body that walked to a bare point, so which way it is seen to face is not known here. Pure: metres on the plan.

const WINDS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], R = Math.SQRT1_2;
const TOWARD = { N: [0, -1], NE: [R, -R], E: [1, 0], SE: [R, R], S: [0, 1], SW: [-R, R], W: [-1, 0], NW: [-R, -R] };
/** Nearer than this on the plan there is no way to it to speak of (what one holds, sits on or stands over), metres. */
const HERE_M = 0.25;
/** What a place said without a distance keeps from the thing's edge, and the least any keeps, metres. */
const BESIDE_M = 0.6, CLEAR_M = 0.4;

/** The compass word for a step of `dx`, `dz` metres; undefined for one too short to have a direction. */
export const dirOf = (dx, dz) => (Math.hypot(dx, dz) < HERE_M ? undefined : WINDS[(Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) + 8) % 8]);

/** A distance as every line prints it: `2.3 m NE`, `45 m W`; without `dir` the metres alone. */
export const metresText = (m, dir) => `${m < 10 ? Math.round(m * 10) / 10 : Math.round(m)} m${dir ? ` ${dir}` : ''}`;
/** The same in a sentence: `4 m NE`, or `4 m away` where there is no way to name. */
export const awayText = (m, dir) => `${metresText(m, dir)}${dir ? '' : ' away'}`;

/** `metres` (a row's distance, with `dir`, its way: `reads.mjs` `metresFrom`) asked by id. */
export const byId = (rows, metres) => Object.assign((id) => (metres && rows.get(id) ? metres(rows.get(id)) : undefined), { dir: (id) => (rows.get(id) ? metres?.dir?.(rows.get(id)) : undefined) });

/** The nearest of `ids` by `metres` (`byId`'s, or any with a `dir`): `{ m, dir }`, m Infinity when none is placed. */
export function nearestOf(metres, ids) {
  let m = Infinity, of;
  for (const id of ids) { const d = metres(id) ?? Infinity; if (d < m) [m, of] = [d, id]; }
  return { m, dir: of === undefined ? undefined : metres.dir?.(of) };
}

const SIDE = new Map([...Object.entries({ north: 'N', east: 'E', south: 'S', west: 'W' }).flatMap(([w, k]) => [[w, k], [k.toLowerCase(), k]]),
  ...['north', 'south'].flatMap((a) => ['east', 'west'].flatMap((b) => { const k = (a[0] + b[0]).toUpperCase(); return [`${a}-${b}`, `${a}${b}`, `${a} ${b}`, k.toLowerCase()].map((w) => [w, k]); })),
  ['left', 'left'], ['right', 'right'], ['ahead', 'front'], ['forward', 'front'], ['forwards', 'front'], ['back', 'behind'], ['backward', 'behind'], ['backwards', 'behind']]);
const WORD = [...SIDE.keys()].sort((a, b) => b.length - a.length).join('|');
const FAR = /^(\d+(?:\.\d+)?) ?m(?:et(?:er|re)s?)? /i, OF = new RegExp(`^(?:(?:to|on) )?(?:the )?(${WORD})(?: side)? (?:of|from) (\\S.*)$`, 'i'), BY = /^(in front of|behind) (\S.*)$/i, ALONE = new RegExp(`^(?:to the )?(${WORD})$`, 'i');

/** A place said by a side: `{ by, side, of }` (`by` metres or null; `side` a compass word, left, right, front or
 *  behind; `of` the thing's words, or `me`); null for words that are no such place. */
export function placeWords(said) {
  const s = String(said ?? '').trim().replace(/\s+/g, ' '), far = FAR.exec(s), rest = far ? s.slice(far[0].length) : s, by = far ? Number(far[1]) : null;
  const of = OF.exec(rest), near = of ? null : BY.exec(rest), alone = of || near || by === null ? null : ALONE.exec(rest);
  if (alone) return { by, side: SIDE.get(alone[1].toLowerCase()), of: 'me' };
  if (!of && !near) return null;
  const thing = (of ?? near)[2], shown = /\(([^\s()]+)\)$/.exec(thing)?.[1]; // as an answer writes it: `Bench (<id>)`
  return { by, side: of ? SIDE.get(of[1].toLowerCase()) : near[1].toLowerCase() === 'behind' ? 'behind' : 'front', of: /^(me|myself)$/i.test(thing) ? 'me' : shown && /\d/.test(shown) ? shown : thing };
}

/**
 * The point such a place is, on the plan in metres: `{ point, by, dir }`, `by` counted from the thing's middle as the
 * printed distances are, `dir` the compass word of that side; null for left, right, front or behind of the Soul itself
 * or of what it stands on. `at` the thing's middle, `edge` its corners there, `front` the way its own front looks
 * ([x, z]) or null; `me` where the Soul stands. A thing's front and back are its own where it has a front, as the
 * world's `in_front_of` and `behind` are, else the side toward the Soul and the one beyond. A distance that would end
 * on the thing itself, or none, counts from its edge.
 */
export function pointOfPlace({ by, side, of }, { at, edge = [], front = null, me = null }) {
  const own = of === 'me', look = !own && me && Math.hypot(at[0] - me[0], at[1] - me[1]) >= HERE_M ? [at[0] - me[0], at[1] - me[1]] : null;
  const back = own ? null : front ? [-front[0], -front[1]] : look; // `look`: from the Soul to it, and its left is that look's left
  const u = TOWARD[side] ?? (side === 'behind' ? back : side === 'front' ? back && [-back[0], -back[1]] : look && (side === 'left' ? [look[1], -look[0]] : [-look[1], look[0]]));
  const l = u ? Math.hypot(u[0], u[1]) : 0;
  if (!l) return null;
  const v = [u[0] / l, u[1] / l], reach = own ? 0 : Math.max(0, ...edge.map((p) => (p[0] - at[0]) * v[0] + (p[1] - at[1]) * v[1]));
  const d = by !== null && (own || by >= reach + CLEAR_M) ? by : reach + Math.max(by ?? BESIDE_M, CLEAR_M);
  return { point: [at[0] + v[0] * d, at[1] + v[1] * d], by: d, dir: dirOf(v[0], v[1]) };
}
