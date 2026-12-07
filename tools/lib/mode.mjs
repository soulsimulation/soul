// A test's check that a file or folder keeps a POSIX mode (0o600 for a secret, 0o700 for a private folder).
// Windows keeps no POSIX mode: Node reports 0o666 for any writable file there, and the client does not check it there
// either (`seatIsPrivate`, souls#6347). So on Windows the mode is not compared; everywhere else it must match.
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';

/** Whether this system keeps POSIX modes (every system but Windows). */
export const KEEPS_MODES = process.platform !== 'win32';

/** Asserts `path` has `mode` (its low nine bits) where the system keeps modes. */
export function assertMode(path, mode, message) {
  if (KEEPS_MODES) assert.equal(statSync(path).mode & 0o777, mode, message);
}
