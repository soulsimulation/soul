// The directory and the gateway hand a token over once. So before either is asked, the home shows that it can keep one:
// what keeping a login does is tried and undone. `doctor` tries the same (`credentialsRefused`).

import { closeSync, existsSync, mkdirSync, openSync, rmSync, rmdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { isHeld, readHeld, whileHeld } from './held.mjs';
import { CREDENTIALS, Refused } from './home.mjs';
import { unwritable } from './lock.mjs';

const MORE = 8192; // what a pairing adds to a file, and more: a full disk may still take an empty one
/** Makes the file a write of `file` makes first, as large as the next one, and removes it, on every way out. */
function beside(file) {
  const tmp = `${file}.${process.pid}.tmp`, size = existsSync(file) ? statSync(file).size : 0;
  whileHeld(() => closeSync(openSync(tmp, 'wx', 0o600)));
  try { whileHeld(() => writeFileSync(tmp, ' '.repeat(size + MORE))); } finally { whileHeld(() => rmSync(tmp, { force: true })); }
}

/**
 * soulsimulation/soulsimulation#9556: what pairing does to keep a Soul's login, each tried and undone: the login file
 * opened (nothing of it is read; one its owner made read-only is no fault, since the client renames a new file over
 * it), a new file beside it, and one beside `config.json`, of the names pairing writes first and as large, and the
 * lock taken and let go. A file held for a moment is
 * tried again (held.mjs), making and undoing each by itself, so nothing made stays. A lock another process holds, or a
 * file already there, is not tried. Gives each that is refused, one at a time: `{name, verb, folder, error}`.
 */
export function* loginFaults(home) {
  const file = join(home, CREDENTIALS), locks = join(home, 'locks'), lock = join(locks, 'credentials.lock');
  const tries = [
    [CREDENTIALS, 'read', home, () => { if (existsSync(file)) whileHeld(() => closeSync(openSync(file, 'r'))); }],
    [CREDENTIALS, 'written', home, () => beside(file)],
    ['config.json', 'written', home, () => beside(join(home, 'config.json'))],
    ['credentials.lock', 'written', locks, () => { if (!existsSync(locks)) return; whileHeld(() => mkdirSync(lock, { mode: 0o700 })); whileHeld(() => rmdirSync(lock)); }],
  ];
  for (const [name, verb, folder, step] of tries) {
    try { step(); } catch (error) {
      // Windows answers ENOENT for a `locks` that is a file
      const gone = error.code === 'ENOENT' && !(folder === locks && existsSync(locks));
      if (error.code !== 'EEXIST' && !gone) yield { name, verb, folder, error };
    }
  }
}

/** Refuses `home-unreadable`, with what to do first, when `home` could not keep a token given now. `lock: false`: for a
 *  caller that writes it without the lock. A home not there yet is not made (nothing is, before the owner approves): the
 *  nearest folder above it that is there shows that a folder can be made in it. */
export function mustKeep(home, { lock = true } = {}) {
  const refused = (why, cause) => Object.assign(new Refused('home-unreadable', `${why}. No token was asked for`), { cause });
  if (!existsSync(home)) {
    let folder = dirname(home);
    while (!existsSync(folder) && dirname(folder) !== folder) folder = dirname(folder);
    const trial = join(folder, `.keeps.${process.pid}.tmp`);
    try { whileHeld(() => mkdirSync(trial)); whileHeld(() => rmdirSync(trial)); } catch (e) {
      throw refused(`make the folder this home goes in one you can write to, then run the same command again: ${basename(folder)} cannot be written (${e.code})`, e);
    }
    return;
  }
  for (const { name, verb, folder, error } of loginFaults(home)) {
    if (folder === home || lock) throw refused(unwritable(home, folder, name, error, verb), error);
  }
  for (const name of ['config.json', CREDENTIALS]) {
    try { JSON.parse(readHeld(join(home, name))); } catch (e) {
      if (e.code === 'ENOENT') continue;
      throw refused(isHeld(e) ? unwritable(home, home, name, e, 'read') : `run \`doctor\`, then the same command again: ${name} cannot be read`, e);
    }
  }
}
