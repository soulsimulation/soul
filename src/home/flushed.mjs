// soulsimulation/soulsimulation#11081: a file already written, flushed to the disk. A write answered and never flushed
// outlives a client that is killed, but not a power cut in the seconds after. `flushed` runs beside the loop (Node's
// own file threads), so a slow disk holds only who awaits it; `flushedNow` is for a command's own short process.

import { closeSync, fsyncSync, openSync } from 'node:fs';
import fsp from 'node:fs/promises';

/** → null once `file` is on disk, or why it is not. Opened for writing: Windows flushes no file opened to read. */
export async function flushed(file) {
  try {
    const f = await fsp.open(file, 'r+');
    try { await f.sync(); } finally { await f.close(); }
    return null;
  } catch (e) { return e.code ?? String(e.message ?? e); }
}
export function flushedNow(file) {
  const fd = openSync(file, 'r+');
  try { fsyncSync(fd); } finally { closeSync(fd); }
}
