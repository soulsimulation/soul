// soulsimulation/soulsimulation#11178: where a home keeps the kind entries of each of its worlds. Two worlds of one home can stand on
// different releases, so each has a folder of its own, `<home>/kinds/<world>/`, which `../pair/pair.mjs` (`refreshEntries`)
// writes and every reader asks for here. A home of a client before that has one folder for all its worlds,
// `<home>/kinds/` itself: it serves a world until that world's own is written whole, and is never written again.

import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const MARK = '.entries.json';

/** World `world`'s own folder, there or not. A world's name is one part of a path, whatever it holds. */
export const ownKindsDir = (home, world) => join(home, 'kinds', encodeURIComponent(world).replace(/^\.+/, (dots) => '%2E'.repeat(dots.length)));
/** The tag and files of the entries in it. Written last, so a folder that has it is whole. */
export const ownMark = (home, world) => join(ownKindsDir(home, world), MARK);

/** Where the entries of `world` are read: its own folder once that is whole, else the one folder of before. */
export const kindsDir = (home, world) => (world && existsSync(ownMark(home, world)) ? ownKindsDir(home, world) : join(home, 'kinds'));
/** The tag and files of the entries read there. */
export const entriesMark = (home, world) => (existsSync(ownMark(home, world)) ? ownMark(home, world) : join(home, 'kinds', `.entries-${encodeURIComponent(world)}.json`));

/** Every folder with entries, for a reader that knows no world: the one of before, then each world's own. */
export function kindsDirs(home) {
  const all = join(home, 'kinds');
  let within = [];
  try { within = readdirSync(all, { withFileTypes: true }); } catch { /* none yet */ }
  return [all, ...within.filter((d) => d.isDirectory() && existsSync(join(all, d.name, MARK))).map((d) => join(all, d.name)).sort()];
}
