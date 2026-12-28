// Why a Soul's client did not start, from the end of its log, and what to do about it. A program that breaks off prints
// its error, then the calls that led there, then Node's version: the last line alone said only "v26.13.1".
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';

const TAIL = 16_384, LINE_MOST = 200;
/** A line the client itself logged: a time, then its words. */
const LOGGED = /^\d{4}-\d\d-\d\dT[\d:.]+Z /;
const ERROR = /^(?:Uncaught )?(?:[A-Z]\w*)?(?:Error|Exception)(?: \[\w+\])?: \S|^FATAL ERROR: /;

function tailOf(log) {
  let fd;
  try {
    fd = openSync(log, 'r');
    const size = fstatSync(fd).size, buf = Buffer.alloc(Math.min(size, TAIL));
    readSync(fd, buf, 0, buf.length, size - buf.length);
    return buf.toString('utf8').trimEnd().split('\n');
  } catch { return null; } finally { if (fd !== undefined) closeSync(fd); }
}

/**
 * The end of the log at `log` in one line (it never holds the token): `{line, broke}`, `broke` true when the program
 * broke off with an error, whose line it is. An error an earlier start left, with logged lines after it, is not this one's.
 */
export function whyEnded(log) {
  const lines = tailOf(log);
  if (!lines) return { line: 'no log', broke: false };
  const after = lines.slice(lines.findLastIndex((l) => LOGGED.test(l)) + 1), error = after.findLast((l) => ERROR.test(l));
  if (error) return { line: error.trim().slice(0, LINE_MOST), broke: true };
  return { line: lines.at(-1).replace(/^\S+ /, '').slice(0, 160), broke: false };
}

/** What the agent does about `why` (`whyEnded`) when `name`'s client does not start, or null when the line says it itself.
 *  `silent`: it had not answered in time, and had not ended either. */
export function sayWhy({ line, broke }, { name, log, silent = false }) {
  if (silent && !broke) return `${name}'s client had not finished starting. Run the same command again.`;
  if (!broke) return null;
  if (/\bENOSPC\b/.test(line)) return `This computer's disk is full, so ${name}'s client cannot start. Tell your owner; once there is room, run the same command again.`;
  if (/\b(?:EACCES|EPERM|EROFS)\b/.test(line)) return `${name}'s client may not read or write a file it needs; the detail names it. Tell your owner, who can give this user the right to it; then run the same command again.`;
  if (/out of memory|\bENOMEM\b/i.test(line)) return `This computer ran out of memory while ${name}'s client started. Tell your owner; once a large program is closed, run the same command again.`;
  return `${name}'s client broke off with an error of its own. Run the same command once more. If it ends the same way, \`upgrade\` gets the newest client, and \`upgrade --rollback\` brings back the one before. The whole error is at the end of ${log}.`;
}
