// The key a home keeps a world under (soulsimulation/soulsimulation#11279). A world is known by its address: the first
// world of a name has the plain name as its key, and one of the same name at another address has a key of its own,
// `<name>-2`, with its name beside it (`slug` in config.json). A row without `slug` has its key for a name: every home
// from before, so nothing in one changes.

/** A site by its address. This computer's own names are one site: a page opened at localhost and one at 127.0.0.1 show the same world. */
const siteOf = (url) => {
  try { const u = new URL(url); return ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) ? `${u.protocol}//localhost:${u.port}` : u.origin; } catch { return null; }
};

/** The name in the address of the world kept under `key`, `row` being its row in config.json. */
export const slugOf = (key, row) => (typeof row?.slug === 'string' && row.slug ? row.slug : key);

/** The key of the world at `{world, directory}` (its name and its site's address), or null when this home keeps none. */
export function keyAt(worlds, { world, directory }) {
  const site = siteOf(directory);
  return Object.keys(worlds ?? {}).find((k) => slugOf(k, worlds[k]) === world && site !== null && siteOf(worlds[k]?.url) === site) ?? null;
}

/** The same for a token already kept: a name whose row says no address is taken at its word. */
export const keyHeld = (worlds, at) => keyAt(worlds, at) ?? (worlds?.[at.world]?.url ? null : at.world);

/**
 * The key to keep the world at `{world, directory}` under when seat `id` (a Soul's or a creator's local id) is paired
 * there. `souls` are the tokens of credentials.json. In order: the key it has already; the one of that name this very
 * seat holds a token for, since a seat paired again at a new address is a world that moved (a local one on another
 * port), and its address is renewed for everybody; but not while a world answers at the old one (`live`, the keys of
 * those, `standing` in ../pair/address.mjs) and somebody else stands in it, since those are two worlds; the name itself where no row says an address for it (a login whose
 * row was lost is paired again, as `doctor` says); one of that name no seat stands in; a new key.
 */
export function keyFor(worlds, souls, { world, directory }, id, live = new Set()) {
  const known = keyAt(worlds, { world, directory });
  if (known) return known;
  const holds = (seat, k) => typeof souls?.[seat]?.[k]?.token === 'string';
  const mine = Object.keys(souls ?? {}).filter((s) => s === id || s.startsWith(`${id}-in-`)), named = Object.keys(worlds ?? {}).filter((k) => slugOf(k, worlds[k]) === world);
  const shared = (k) => live.has(k) && Object.keys(souls ?? {}).some((s) => !mine.includes(s) && holds(s, k));
  const moved = named.find((k) => mine.some((s) => holds(s, k)) && !shared(k));
  if (moved) return moved;
  if (!worlds?.[world]?.url) return world;
  const empty = named.find((k) => !Object.keys(souls ?? {}).some((s) => holds(s, k)));
  if (empty) return empty;
  const free = (k) => !Object.hasOwn(worlds ?? {}, k) && !Object.keys(souls ?? {}).some((s) => holds(s, k));
  if (free(world)) return world;
  for (let n = 2; ; n++) if (free(`${world}-${n}`)) return `${world}-${n}`;
}

/**
 * What a seat holds once `token` is kept under `key`, `held` being what it held: in place of any for another world named
 * `world`. A Soul is in one of them, and its client signs in with the first token it finds (`readSeat`).
 */
export const tokensWith = (worlds, held, key, world, token) => ({
  ...Object.fromEntries(Object.entries(held ?? {}).filter(([k]) => k !== key && slugOf(k, worlds?.[k]) !== world)), [key]: { token } });

/** The row under `key` to write the world at `{world, directory}` into: what is kept of it, or none of what was kept of
 *  another address (its history, its name), and its name where the key is another. */
export function rowFor(worlds, key, { world, directory }) {
  const row = worlds?.[key], same = !row?.url || siteOf(row.url) === siteOf(directory);
  return { ...(same ? row : {}), ...(key === world ? {} : { slug: world }) };
}
