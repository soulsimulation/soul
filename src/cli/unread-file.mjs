// A file a command names and that is not there, or does not read. A command run by a world's own program at home
// (`<folder>/god`) looks from that world's home and not from where it was typed, so a short name is not found and
// the refusal has to say where it looked.
import { isAbsolute } from 'node:path';

/** What the refusal of `file` says, `e` being what reading it threw. */
export function unreadWords(file, e, cwd = process.cwd()) {
  if (e?.code !== 'ENOENT') return `${file}: ${e?.code ?? e?.message ?? 'not read'}`;
  return isAbsolute(String(file)) ? `there is no file ${file}` : `there is no file ${file} in ${cwd}, where this command looks: give its full path`;
}
