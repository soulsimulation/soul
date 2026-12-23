// The directory and the gateway hand a token over once. So before either is asked, the home shows that it can keep one:
// it has the folder, its two files read, a new file can be made beside them, and the lock they are written under can be taken.

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { removeHeld } from './held.mjs';
import { CREDENTIALS, Refused, makeHome, readJson } from './home.mjs';
import { takeHomeLock } from './lock.mjs';

/** Refuses `home-unreadable`, naming the folder or the file, when `home` could not keep a token given now; makes a home
 *  that is not there. The lock held by another command is no refusal: it frees. */
export function mustKeep(home) {
  const refused = (why) => new Refused('home-unreadable', `this home could not keep the token, so it was not asked for: ${why}`);
  const file = join(home, `.keeps.${process.pid}.tmp`);
  try {
    makeHome(home);
    writeFileSync(file, '', { mode: 0o600 });
    removeHeld(file);
  } catch (e) { throw refused(`its folder ${home} cannot be written (${e.code}); make it a folder you can write to, then run the same command again`); }
  try {
    for (const name of ['config.json', CREDENTIALS]) readJson(join(home, name));
    takeHomeLock(home, 'credentials')?.();
  } catch (e) { throw e instanceof Refused ? refused(e.message.replace(/^home-unreadable: /, '')) : e; }
}
