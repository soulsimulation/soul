// soulsimulation#9693: whether the world this client cannot reach is archived, and its words for the owner.
//
// A world that is archived stops as at any restart: its gateway closes each socket with 1012. After that its addresses
// answer 410 `world-archived`, which a WebSocket does not show. So a client that is still not back after ASK_AFTER asks
// the world's address over plain HTTP, and at most every ASK_EVERY while it stays away: a usual restart, over in
// seconds, asks nothing. Each wait is spread, so the clients of one world do not all ask in the same second. Archived, it dials no socket; it asks again after `archivedWait`, or at a command of its agent,
// and signs in as soon as the address answers for the world again.
import { fetchFresh } from '../home/fetch.mjs';

export const ARCHIVED = 'world-archived';
const ms = (name, usual) => Number(process.env[name]) || usual;
/** Down this long with no sign-in (and up to as long again, by chance), the address is asked; and again after ASK_EVERY
 *  (and up to a fifth more) while it stays down. */
export const ASK_AFTER = ms('SOULS_ARCHIVED_ASK_MS', 30_000), ASK_EVERY = 300_000;
export const askAfter = (random = Math.random) => Math.round(ASK_AFTER * (1 + random()));
export const askEvery = (random = Math.random) => Math.round(Math.min(ASK_EVERY, ASK_AFTER * 10) * (1 + random() / 5));
/** An archived world is asked for again after this long (spread by a tenth); at an agent's command, at most this often. */
export const ARCHIVED_EVERY = ms('SOULS_ARCHIVED_EVERY_MS', 600_000), ARCHIVED_ASKED = 60_000;
export const archivedWait = (random = Math.random) => Math.round(ARCHIVED_EVERY * (0.9 + 0.2 * random()));

/** The plain address beside a world's gateway (`…/v2/ws` → `…/v1/bootstrap`), or null for a gateway of another shape. */
export function addressOf(gateway) {
  try {
    const u = new URL(gateway);
    if (!/^wss?:$/.test(u.protocol) || !u.pathname.endsWith('/v2/ws')) return null;
    return `${u.protocol === 'wss:' ? 'https' : 'http'}://${u.host}${u.pathname.slice(0, -'/v2/ws'.length)}/v1/bootstrap`;
  } catch { return null; }
}

/** Whether the world is archived, as its address says: true; false when it answers anything else; null when nothing
 *  can be told (no answer, or the server's own trouble, 5xx). It never throws, and sends no token. */
export async function askArchived(gateway, { fetch = fetchFresh } = {}) {
  const url = addressOf(gateway);
  if (!url) return null;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10_000) }, { most: 65_536 });
    if (r.status >= 500) return null;
    if (r.status !== 410) return false;
    return (await r.json().catch(() => null))?.refused === ARCHIVED;
  } catch { return null; }
}

/** What the owner is told, in the words of the page of an owner's Souls, and what this client does then. `name`: the Soul's; `creator`: this client is the world's creator's, with no Soul. */
export function archivedSay({ name = null, creator = false } = {}) {
  const kept = creator ? 'Nothing in it is lost. You can go on there if the world is restored: ask the site\'s operator, who can restore it.'
    : `${name ?? 'Your Soul'} is not retired, and nothing of it is lost. It can go on there if the world is restored: ask the world's creator, or the site's operator, who can restore it.`;
  return `This world is archived: it was taken down on purpose, and nothing is broken. ${kept} This client checks now and then and goes on by itself once the world is back.`;
}
