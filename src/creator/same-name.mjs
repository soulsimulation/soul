// A kind that comes into a world where another of the same plain name is already (soulsimulation/soulsimulation#11296): a creator who
// adopts a second `mine:chair`, or adds a pack that holds one, is told so. The world keeps both, each under its full name
// (`mine:chair@1220…`, the hash of its record), and nothing that stands changes; but the plain name means the newest from
// then on (revisions.mjs), so the older one is named by its longer name, with which `place` still finds it.

import { cleanName } from '../soul/clean.mjs';
import { inOrder, isFull, madeAt, shortOf } from './revisions.mjs';
import { madeIn } from './scenes.mjs';

const plainOf = (k) => String(k).split('@')[0];
/** The most older ones named in one line. */
const NAMED_MOST = 4;

/** `fulls` from the first made to the last, as `made` (scenes.mjs, madeIn) has them, when two of them have one plain name: a world
 *  counts them in the order it takes them, so in the next world the plain name means the same one. All of them, not only those two:
 *  what a record names was made before it, so none is taken out of its turn. Where the record does not settle it for all, for each
 *  name it settles; else as they are. */
export function eldestFirst(fulls, made) {
  if (new Set(fulls.map(plainOf)).size === fulls.length) return fulls;
  const at = new Map(fulls.map((f) => [f, madeAt(made.get(f)?.id)]));
  return inOrder(fulls, at, null) ?? [...Map.groupBy(fulls, plainOf).values()].flatMap((same) => inOrder(same, at, null) ?? same);
}

/**
 * One line for each plain name of `fresh` (the full names that come, or just came, into the world `d` as `describe` gave it) of
 * which the world has another; none: []. What the plain name means afterwards is said only where the world's record settles it: all
 * the older ones made in one scope, for then the new one is later whichever scope makes it.
 */
export async function sameName(ask, d, fresh) {
  const has = Object.keys(d.kinds ?? {}).filter((n) => isFull(n) && !fresh.includes(n)), names = [...has, ...fresh], out = [];
  let made = null;
  for (const plain of new Set(fresh.map(plainOf))) {
    const older = has.filter((n) => plainOf(n) === plain);
    if (!older.length) continue;
    made ??= await madeIn(ask, d).catch(() => new Map()); // a daemon older than this question: then it is not settled here
    const scopes = new Set(older.map((n) => madeAt(made.get(n)?.id)?.scope)), settled = scopes.size === 1 && !scopes.has(undefined), many = older.length > 1, came = fresh.filter((n) => plainOf(n) === plain);
    const long = (list) => `${list.slice(0, NAMED_MOST).map((n) => cleanName(shortOf(n, names))).join(', ')}${list.length > NAMED_MOST ? ` and ${list.length - NAMED_MOST} more` : ''}`;
    const older_as = `\`place\` takes the older ${many ? 'ones' : 'one'} as ${long(older)}`;
    out.push(`tell the creator: this world has ${many ? `${older.length} other kinds called ${cleanName(plain)}` : `another ${cleanName(plain)}`} already, and what stands of ${many ? 'them' : 'it'} keeps its own look and use; ${settled
      ? `with the new ${came.length > 1 ? 'ones' : 'one'} in, the plain name means ${came.length > 1 ? long(came.slice(-1)) : 'the new one'}, and ${older_as}`
      : `the plain name may not tell them apart: ${older_as} and the new ${came.length > 1 ? 'ones' : 'one'} as ${long(came)}`}`);
  }
  return out;
}
