// soulsimulation/soulsimulation#9114: how much farther than a standard body this Soul's reaches, for where it stands to
// hold a standing part. The world counts a reach from a body's edge (replica's `Size::reach_more_mm`), so a larger one
// stands farther out by its class's radius less a standard body's.
//
// Two facts a client already has give the class. A body that wears one of the world's catalogue bodies holds that body's
// hash on its own node (skills' `wear::BODY`), in the copy; one without wears the default, which is standard. The world's
// page serves the catalogue (`souls/bodies/1`, each row a `hash` and a `size`) beside the gateway, to anyone.
//
// The catalogue is read only for a hash not met yet, and what a hash says is kept: a released body is never changed
// under its hash (soulsimulation/soulsimulation, v2/docs/bodies.md, "Released body choices"). With no catalogue (a gateway alone, a 404, no
// network), a slow one, or a hash or class it does not know, the body is taken as standard, as before.

import { fetchFresh } from '../home/fetch.mjs';

/** skills' `wear::BODY`: the body node's field holding the hash of the body it wears. */
const F_BODY = 32;
/** replica's `Size::radius_mm`, by class name. hold.world.test.mjs holds it against the pinned kit's own world. */
export const RADIUS = { small: 200, standard: 280, medium: 390, large: 500, giant: 1300 };
/** `Size::reach_more_mm`, in µm; undefined for a word that is no class. */
export const reachMore = (size) => (Object.hasOwn(RADIUS, size) ? Math.max(0, RADIUS[size] - RADIUS.standard) * 1000 : undefined);

/** What an answer says (`body_size`) of a grip sent with the size of a worn body not known. */
export const SIZE_UNREAD = 'your body\'s size is not known here: this is a standard body\'s place';

/** The longest a step waits for the catalogue, ms; the read goes on for the next one. */
export const WAIT_MS = 1_000;
const WITHIN_MS = 5_000, AGAIN_MS = 60_000;

/** The catalogue's address beside the gateway: `wss://host/w/<world>/v2/ws` -> `https://host/w/<world>/v2/bodies/bodies.json`. */
export function bodiesOf(gateway) {
  const u = new URL(gateway);
  u.protocol = u.protocol === 'wss:' ? 'https:' : u.protocol === 'ws:' ? 'http:' : u.protocol;
  u.pathname = u.pathname.replace(/\/v2\/ws$/, '') + '/v2/bodies/bodies.json';
  u.search = ''; u.hash = '';
  return u.href;
}

/** The hash (hex) of the catalogue body the row's node wears; null for none. */
export function wornBy(row) {
  const v = row?.fields?.get(F_BODY) ?? row?.fields?.get(BigInt(F_BODY));
  return v instanceof Uint8Array && v.length === 32 ? Buffer.from(v).toString('hex') : null;
}

/** One world's body sizes: `more(row)`, how much farther the body of that row reaches, µm (0 for a standard or unknown one). */
export function bodySizes(gateway, { get = fetchFresh, now = () => Date.now(), wait = WAIT_MS } = {}) {
  const known = new Map();
  let at = -Infinity, running = null;
  const read = async () => {
    const r = await get(bodiesOf(gateway), { redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(WITHIN_MS) });
    const c = r.ok ? await r.json() : null;
    if (c?.format !== 'souls/bodies/1' || !Array.isArray(c.bodies)) return;
    for (const b of c.bodies) { const more = reachMore(b?.size); if (more !== undefined && /^[0-9a-f]{64}$/.test(b.hash)) known.set(b.hash, more); }
  };
  return {
    /** Whether the row's size is known now: it wears no catalogue body, or one the catalogue has said. */
    knows: (row) => { const hash = wornBy(row); return hash === null || known.has(hash); },
    async more(row) {
      const hash = wornBy(row);
      if (hash === null) return 0;
      if (!known.has(hash)) {
        if (!running && now() - at >= AGAIN_MS) { at = now(); running = read().catch(() => {}).finally(() => { running = null; }); }
        let timer;
        if (running) await Promise.race([running, new Promise((ok) => { timer = setTimeout(ok, wait); })]).finally(() => clearTimeout(timer));
      }
      return known.get(hash) ?? 0;
    },
  };
}
