// soulsimulation/soulsimulation#8101: a first day asks the person nothing they did not ask about. The client's own
// offers (live listening, the skill stub, starting with the computer, how a joined member stays awake) wait until
// the owner has spoken, and each is made at most once per home.
//
// The owner has spoken once the client has accepted, after pairing finished, an act or a say sent with
// `--for <message id>` (an answer to the owner's own message), or any act or say at least two minutes after pairing.
// Both times are kept in the home's config.json:
//
//   firstDay.paired    when the client first saw this home's pairing finished (a command reached a paired Soul)
//   firstDay.spoke     when the owner first spoke, as above; until then no offer is made
//   firstDay.offered   when each offer was made (`listening`, `skill`, `startup`, `awake`): never made again

import { readConfig, updateConfig } from '../upgrade/served.mjs';

/** An act or a say this long after pairing is the owner's, sent with `--for` or not. */
export const SPOKE_AFTER_MS = 2 * 60_000;

const kept = (home) => { try { return readConfig(home).firstDay ?? {}; } catch { return {}; } };
const keep = (home, f) => { try { updateConfig(home, (c) => { c.firstDay = f({ ...(c.firstDay ?? {}) }); }); } catch { /* a home that cannot be written is said elsewhere */ } };

/** The home's first-day record: `{paired, spoke, offered}` (times in ms, null while not yet). */
export const firstDayOf = (home) => { const r = kept(home); return { paired: r.paired ?? null, spoke: r.spoke ?? null, offered: r.offered ?? {} }; };

/** Pairing finished: kept the first time only. */
export function sawPaired(home, { now = Date.now() } = {}) {
  if (firstDayOf(home).paired === null) keep(home, (r) => ({ ...r, paired: r.paired ?? now }));
}

/**
 * The client accepted an act or a say: the owner has spoken if it answers their message (`forId`) or comes at least
 * SPOKE_AFTER_MS after pairing finished. True once the owner has spoken.
 */
export function sawOwnerAct(home, { forId = null, now = Date.now() } = {}) {
  const { paired, spoke } = firstDayOf(home);
  if (spoke !== null) return true;
  if (paired === null) return false;
  if (!(typeof forId === 'string' && forId.length) && now - paired < SPOKE_AFTER_MS) return false;
  keep(home, (r) => ({ ...r, spoke: r.spoke ?? now }));
  return true;
}

/**
 * `extra` (an offer's fields), once: given only after the owner has spoken and while the offer named `key` has not
 * been made in this home; then marked made. `{}` otherwise, and for an empty `extra` (nothing to offer).
 */
export function offerOnce(home, key, extra, { now = Date.now() } = {}) {
  if (!extra || !Object.keys(extra).length) return {};
  const { spoke, offered } = firstDayOf(home);
  if (spoke === null || offered[key] != null) return {};
  keep(home, (r) => ({ ...r, offered: { ...(r.offered ?? {}), [key]: now } }));
  return extra;
}
