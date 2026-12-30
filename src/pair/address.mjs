// Shared public world-address contract for pairing and migration.

import { fetchFresh } from '../home/fetch.mjs';
import { keyAt, slugOf } from '../home/world-key.mjs';

/**
 * A world's public URL selects its own gateway path. Explicit gateway queries are local development only.
 */
export function worldOf(text) {
  let u;
  try { u = new URL(text); } catch { throw Object.assign(new Error('pair <world url>, as https://host/<world>'), { code: 'pair-names-a-world' }); }
  if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password) throw Object.assign(new Error('name an HTTP world URL'), { code: 'pair-names-a-world' });
  const installed = /^\/(preview\/)?w\/([a-z0-9][a-z0-9-]{0,62})(?:\/|$)/.exec(u.pathname);
  const world = installed?.[2] ?? u.pathname.split('/').filter(Boolean)[0] ?? 'world';
  const base = installed ? `/${installed[1] ?? ''}w/${world}` : '';
  const socket = new URL(`${base}/v2/ws`, u.href.replace(/^http/, 'ws'));
  const local = (at) => at.protocol === 'http:' && (at.hostname === 'localhost' || at.hostname === '[::1]' || /^127\.(?:\d{1,3}\.){2}\d{1,3}$/.test(at.hostname));
  const explicit = !installed && local(u) && u.searchParams.get('gateway');
  if (explicit) {
    const target = new URL(explicit);
    if (target.protocol !== 'ws:' || !local(new URL(target.href.replace(/^ws:/, 'http:'))) || target.username || target.password || target.search || target.hash) throw Object.assign(new Error('local gateway must be WS loopback'), { code: 'pair-names-a-world' });
    socket.href = target.href;
  }
  const gateway = socket.href;
  return { directory: u.origin, world, gateway };
}

/** That address as a command names it again: the site and the world it chose (a local world with its gateway), nothing else. */
export function addressOf(text) {
  const { directory, world, gateway } = worldOf(text), at = new URL(text);
  const path = /^\/(?:preview\/)?w\/[a-z0-9][a-z0-9-]{0,62}(?=\/|$)/.exec(at.pathname)?.[0] ?? (at.pathname === '/' ? '' : `/${world}`);
  const named = at.searchParams.get('gateway'); // one that `worldOf` did not take is none
  return `${directory}${path}${named && URL.canParse(named) && new URL(named).href === gateway ? `?gateway=${gateway}` : ''}`;
}

/** A page's mark (soulsimulation/soulsimulation#11909): New Soul's text names the instructions as `…/instructions.md?for=<mark>`, and the agent
 *  puts that after the world's address. The request brings it to the directory, which shows the card to that page's
 *  person. → `{url, mark}`: the address without it, and the mark, or undefined for none. */
export function markIn(text) {
  let u; try { u = new URL(text); } catch { return { url: text }; }
  if (!u.searchParams.has('for')) return { url: text };
  const mark = u.searchParams.get('for');
  u.searchParams.delete('for');
  return { url: u.href, ...(/^[0-9a-f]{16}$/.test(mark) ? { mark } : {}) };
}

/** Canonical/preview addresses must confirm the same-origin installed bootstrap before any pairing request. */
export async function pairAddress(text, get = fetchFresh) {
  const address = worldOf(text), at = new URL(text);
  const match = /^\/(preview\/)?w\/([a-z0-9][a-z0-9-]{0,62})(?:\/|$)/.exec(at.pathname);
  if (!match) return address;
  const base = `/${match[1] ?? ''}w/${match[2]}`;
  const bootstrap = `${at.origin}${base}/v1/bootstrap`;
  let res, data;
  try {
    res = await get(bootstrap, { redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(30_000) });
    if (res.redirected || (res.url && res.url !== bootstrap)) throw new Error('redirected bootstrap');
    if (res.ok) data = await res.json();
  } catch (e) { throw Object.assign(new Error(e?.notConnected ? e.message : 'world bootstrap is unavailable or invalid; the home is unchanged'), { code: 'pair-world-routing', cause: e }); }
  if (!res.ok) throw Object.assign(new Error(`world bootstrap refused: ${res.status}`), { code: 'pair-world-routing' });
  if (data?.world !== address.world || data.directory !== '/' || data.gateway !== `${base}/v2/ws`) throw Object.assign(new Error('world bootstrap is invalid'), { code: 'pair-world-routing' });
  return address;
}

/**
 * The world's public name, as its own record gives it (`<origin>/w/<world>/v1/config` `worldName`, what the world page's
 * title shows), or null when it does not answer. First day, 27 Nov: the home's guide named the world by its address key
 * (`in eden`) while the page said "Eden 2026", and an agent could not tell whether they were one world. Plain words only.
 */
export async function worldNameOf(directory, world, { get = fetchFresh, within = 3000 } = {}) {
  try {
    const r = await get(new URL(`w/${encodeURIComponent(world)}/v1/config`, `${new URL(directory).origin}/`).href,
      { redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(within) });
    if (!r.ok) return null;
    const n = (await r.json())?.worldName;
    const name = typeof n === 'string' ? n.replace(/[^\p{L}\p{N} '.,!&()-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60) : '';
    return name || null;
  } catch {
    return null;
  }
}

/** Where a world advertises itself by default: its folder under the origin's `w/` (as the page's `?world=`). */
export const advertOf = (directory, world) => new URL(`w/${encodeURIComponent(world)}/views/world.json`, `${new URL(directory).origin}/`).href;

/** `h` as a history base: resolved against `at`, ending in `/`, and only http(s); else null. */
function historyBase(h, at) {
  if (typeof h !== 'string' || !h) return null;
  const u = new URL(h.replace(/\/?$/, '/'), at);
  return ['http:', 'https:'].includes(u.protocol) ? u.href : null;
}

/**
 * The history address a world advertises, as an absolute http(s) url ending in `/`, or null: `history` in its
 * `world.json`, relative to the world's folder (the advert's parent's parent).
 */
export async function advertisedHistory(advert, { get = fetchFresh, within = 5000 } = {}) {
  try {
    const r = await get(advert, { signal: AbortSignal.timeout(within) });
    if (!r.ok) return null;
    return historyBase((await r.json())?.history, new URL('../', advert));
  } catch {
    return null;
  }
}

/** A gateway's bootstrap address from its socket address: `ws(s)://…/v2/ws` is `http(s)://…/v1/bootstrap`. */
export function bootstrapOf(gateway) {
  const u = new URL(gateway);
  u.protocol = u.protocol === 'wss:' ? 'https:' : u.protocol === 'ws:' ? 'http:' : u.protocol;
  u.pathname = u.pathname.replace(/\/v2\/ws$/, '') + '/v1/bootstrap';
  u.search = ''; u.hash = '';
  return u.href;
}

/**
 * Where a world's history is (souls#6346), as an absolute http(s) url ending in `/`, or null; never throws. First the
 * `history` of the world's own routing record, `/v1/bootstrap` beside its gateway (a path from the site's root,
 * resolved against the bootstrap's address); else the `history` its `views/world.json` advertises (a local world run
 * by `worldd serve` has no bootstrap). Pairing writes it, and `doctor --fix` and `upgrade` fill a home paired without it.
 */
export async function historyOf({ gateway, directory, world, advert, get = fetchFresh, within = 5000 } = {}) {
  try {
    const at = bootstrapOf(gateway);
    if (/^https?:/.test(at)) {
      const r = await get(at, { redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(within) });
      const found = r.ok ? historyBase((await r.json())?.history, at) : (await r.body?.cancel?.(), null);
      if (found) return found;
    }
  } catch { /* no bootstrap here: the advert is asked */ }
  try {
    return await advertisedHistory(advert ?? advertOf(directory, world), { get, within });
  } catch {
    return null;
  }
}

/**
 * Of the worlds a home keeps under the name of the one at `{world, directory}`, when that address is new to it: the keys
 * of those a world of that name still answers for at the address kept (soulsimulation/soulsimulation#11279). One that
 * doesn't has moved, and so has one whose address only sends on to another (a site's old domain): no gateway is there.
 * Asked before a token comes, never after. Never throws.
 */
export async function standing(worlds, at, { get = fetchFresh, within = 2000 } = {}) {
  if (keyAt(worlds, at)) return new Set();
  const same = Object.entries(worlds ?? {}).filter(([k, w]) => slugOf(k, w) === at.world && typeof w?.gateway === 'string' && typeof w.url === 'string');
  const itself = (u, o) => get(u, { ...o, redirect: 'error' });
  const found = await Promise.all(same.map(async ([k, w]) => (await historyOf({ gateway: w.gateway, directory: w.url, world: at.world, get: itself, within }) ? k : null)));
  return new Set(found.filter(Boolean));
}
