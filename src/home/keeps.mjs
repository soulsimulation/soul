// The directory and the gateway hand a token over once. So before either is asked, the home shows that it can keep one:
// a new file can be made in its folder, its two files read, and the lock they are written under can be taken.

import { existsSync, mkdirSync, rmdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { removeHeld } from './held.mjs';
import { CREDENTIALS, Refused, readJson } from './home.mjs';
import { takeHomeLock } from './lock.mjs';

/** Refuses `home-unreadable`, naming the folder or the file, when `home` could not keep a token given now. The lock held
 *  by another command is no refusal: it frees. A home not there yet is not made (nothing is, before the owner approves):
 *  the nearest folder above it that is there shows that a folder can be made in it. */
export function mustKeep(home) {
  const refused = (why) => new Refused('home-unreadable', `this home could not keep the token, so it was not asked for: ${why}`);
  const there = existsSync(home);
  let folder = home;
  while (!existsSync(folder) && dirname(folder) !== folder) folder = dirname(folder);
  const trial = join(folder, `.keeps.${process.pid}.tmp`);
  try {
    if (there) { writeFileSync(trial, '', { mode: 0o600 }); removeHeld(trial); } else { mkdirSync(trial); rmdirSync(trial); }
  } catch (e) { throw refused(`the folder ${folder} cannot be written (${e.code}): make it a folder you can write to, then run the same command again`); }
  if (!there) return;
  try {
    for (const name of ['config.json', CREDENTIALS]) readJson(join(home, name));
    takeHomeLock(home, 'credentials')?.();
  } catch (e) { throw e instanceof Refused ? refused(e.message.replace(/^home-unreadable: /, '')) : e; }
}
