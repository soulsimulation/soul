// soulsimulation/soulsimulation#11063: a Soul this computer may play no longer. Its owner pressed Disconnect on its card,
// approved another computer for it, or retired it: the world refuses the token kept here, for good, and does not say which. Seen
// twice in a row, the Soul's background process notes it here and ends its run. While the note stands every command for
// that Soul says so in one sentence, with the command that asks its owner again, instead of answering from an old copy.
//
// The note names the token it is about by its hash, so a new approval (a new token) makes it void by itself. After
// ASK_AGAIN_MS the next command lets the world decide once more: a refusal that was a mistake never strands a Soul.
// Nothing else of the Soul's folder is touched: its notes, plans and settings stay.

import { createHash } from 'node:crypto';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { commandPrefix } from '../cli/help-text.mjs';
import { putPrivate } from './held.mjs';
import { readJson, readSeat, runtimeOf, worldsOf } from './home.mjs';
import { slugOf } from './world-key.mjs';

export const TAKEN = 'token-refused';
/** The wait before a first refusal is asked again: a gateway that has just started may not have read its tokens yet. */
export const SURE_MS = 2000;
export const ASK_AGAIN_MS = 10 * 60_000;

const fileOf = (home, soul) => join(runtimeOf(home, soul).dir, 'taken.json');
const hashOf = (home, soul) => createHash('sha256').update(readSeat(home, soul).token).digest('hex');

export function noteTaken(home, soul, now = Date.now()) {
  putPrivate(fileOf(home, soul), { token_sha256: hashOf(home, soul), at: now });
}
/** When the world refused the token kept now, `{ at }`, or null: never noted, or approved again since. */
export function takenFrom(home, soul) {
  try {
    const { token_sha256: hash, at } = readJson(fileOf(home, soul));
    return hash && Number.isFinite(at) && hash === hashOf(home, soul) ? { at } : null;
  } catch { return null; }
}
export const clearTaken = (home, soul) => rmSync(fileOf(home, soul), { force: true });

/** What every command for that Soul answers, in words its agent can pass on. */
export function takenAnswer(home, soul) {
  let config = {};
  try { config = readJson(join(home, 'config.json')); } catch { /* its name and address are left out */ }
  const name = config.souls?.[soul]?.name ?? null, who = name ?? 'this Soul';
  let world = config.souls?.[soul]?.world ?? null;
  try { world ??= worldsOf(home, soul)[0] ?? null; } catch { /* as above */ }
  const url = config.worlds?.[world]?.url, at = url ? `${String(url).replace(/\/$/, '')}/${slugOf(world, config.worlds[world])}` : '<world url>';
  const again = `${commandPrefix()} pair ${at}${name ? ` --name ${JSON.stringify(name)}` : ''} --wait`;
  return { ok: false, code: TAKEN, soul, ...(name ? { name } : {}), try: again,
    detail: `Your owner has disconnected this computer from ${who}, moved ${who} to another one, or retired ${who}. To play again they approve it anew (a retired Soul stays retired): \`${again}\`. ` +
      `Until then nothing here acts for ${who}. Its notes are kept.` };
}
