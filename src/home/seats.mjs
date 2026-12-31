// A world creator's seats in this home. A creator's grant is its account's, the same in every world it made, so two of
// its worlds would share one local id and with it one background process, one saved copy and one state. The first world
// paired keeps the plain id, `c_<scope>-<n>`; each further one has an id of its own, `c_<scope>-<n>-in-<world>`.
// The id names this home's folders and is said here only: the world and its directory are told the grant, which is read
// from the token (`readSeat`).
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { worldLabel } from './guide.mjs';
import { putPrivate } from './held.mjs';
import { CREDENTIALS, Refused, readJson, soulsWithTokens, worldsOf } from './home.mjs';
import { byItself, withHomeLock } from './lock.mjs';

const tokensOf = (worlds) => Object.keys(worlds ?? {}).filter((k) => typeof worlds[k]?.token === 'string');
// A world's key as part of a folder's name. One with other characters, or upper case (a Mac's folders do not tell it
// from lower), has its hash after `_`, which no plain key holds: two worlds never share a name.
const part = (world) => (/^[a-z0-9-]{1,48}$/.test(world) ? world
  : `${world.toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 40)}_${createHash('sha256').update(world).digest('hex').slice(0, 12)}`);
const furtherId = (id, world) => `${id}-in-${part(world)}`;
const isCreator = (id) => id.startsWith('c_');

/** The local id a token for `world` is kept under, `id` being its grant's: a Soul's is `id`; a creator's is the one it
 *  has in that world already, else `id` in its first world and one of its own in each further world. */
export function seatId(home, id, world) {
  if (!isCreator(id)) return id;
  const souls = readJson(join(home, CREDENTIALS)).souls ?? {}, own = furtherId(id, world), held = tokensOf(souls[id]);
  return tokensOf(souls[own]).length || (held.length && !held.includes(world)) ? own : id;
}

/** A home from before this holds two worlds' tokens under one creator's id. The first, whose process and copy the
 *  folder holds (`readSeat` takes the first), keeps the id; each other's token moves to an id of its own, in one write. */
export function splitSeats(home) {
  const file = join(home, CREDENTIALS);
  const shared = (creds) => Object.entries(creds.souls ?? {}).filter(([id, worlds]) => isCreator(id) && tokensOf(worlds).length > 1);
  if (!shared(readJson(file)).length) return;
  const done = byItself(home, () => withHomeLock(home, 'credentials', () => {
    const creds = readJson(file), souls = { ...creds.souls };
    for (const [id, worlds] of shared(creds)) {
      const first = { ...worlds };
      for (const world of tokensOf(worlds).slice(1)) { souls[furtherId(id, world)] = { [world]: worlds[world] }; delete first[world]; }
      souls[id] = first;
    }
    putPrivate(file, { ...creds, souls });
    return true;
  }));
  if (!done) throw new Refused('home-busy', 'another command is changing this home\'s seats: try again');
}

/** The folder that keeps creator `id`'s build sessions: the home for the plain id, the seat's own for a further world's,
 *  so an edit in one world is never put in a build open in another. `id` is the god's seat, never a helper's. */
export function sessionsOf(home, id) {
  if (!id?.includes('-in-')) return home;
  const dir = join(home, 'souls', id);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

/** The worlds this home is the creator in, by key. With more than one an answer names its world and a command says which. */
export const worldsHere = (home) => [...new Set(soulsWithTokens(home).filter(isCreator).flatMap((id) => worldsOf(home, id)))];
export const severalWorlds = (home) => worldsHere(home).length > 1;
/** What a pairing's answer adds in a home that now holds several worlds, `id` being the seat just paired; '' in any other. */
export const nowHolds = (home, id) => (severalWorlds(home) ? ` This home is now the creator of ${worldsHere(home).length} worlds (${worldsHere(home).join(', ')}): add \`${inWorldOf(home, id).trim()}\` to a command for this one.` : '');

/** The words that choose seat `id`'s world, `--world <key>`, in a home with several; none in any other. */
export const inWorldOf = (home, id) => (severalWorlds(home) ? ` ${wordsFor(rowsOf(home, [id])[0], rowsOf(home, soulsWithTokens(home).filter(isCreator)))}` : '');
const wordsFor = (row, rows) => (rows.filter((r) => r.world === row.world).length === 1 && /^\w[\w.-]*$/.test(row.world) ? `--world ${row.world}` : `--creator ${row.id}`);

/** The page of world `key`, to draw it: the one kept for it, else its address; null when none is kept. */
export function pageOfWorld(home, key) {
  const kept = readJson(join(home, 'config.json')).worlds?.[key];
  return kept?.page ?? (typeof kept?.url === 'string' ? worldLabel(key, { url: kept.url, slug: kept.slug }) : null);
}

function rowsOf(home, ids) {
  const worlds = readJson(join(home, 'config.json')).worlds ?? {};
  return ids.map((id) => { const world = worldsOf(home, id)[0] ?? '', name = worlds[world]?.name; return { id, world, name: typeof name === 'string' && name ? name : null }; });
}
/** A refusal that lists each seat with the exact words that choose it (`choices`: `{add, name}`). */
function refused(code, said, rows, all = rows) {
  const choices = rows.map((r) => ({ add: wordsFor(r, all), ...(r.name ? { name: r.name } : {}) }));
  return Object.assign(new Refused(code, `${said}: ${choices.map((c) => c.add + (c.name ? ` (${c.name})` : '')).join(', ')}`), { choices });
}

/**
 * The seat a creator's command uses, of the god's seats `ids`: the one `creator` names, the one in `world` (its key, or
 * its name when no key is that), or the only one; undefined when there is none. One that could be two is refused.
 */
export function chooseSeat(home, ids, { creator, world } = {}) {
  const all = rowsOf(home, ids);
  if (world !== undefined) {
    const from = creator === undefined ? all : rowsOf(home, [creator]), byKey = from.filter((r) => r.world === world);
    const found = byKey.length ? byKey : from.filter((r) => r.name?.toLowerCase() === world.toLowerCase());
    if (found.length === 1) return found[0].id;
    if (found.length) throw refused('which-creator', `${world} could be ${found.length} seats here, so say which`, found, all);
    if (ids.length) throw refused('world-not-here', creator === undefined ? `no creator of ${world} is paired in this home; here` : `${creator} is not ${world}'s; here`, all);
    return undefined;
  }
  if (creator !== undefined) return creator;
  if (ids.length > 1) throw refused('which-creator', `this home is the creator in ${ids.length} worlds, so say which`, all);
  return ids[0];
}
