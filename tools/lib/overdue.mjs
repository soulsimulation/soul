/**
 * The process numbers of the test files that started longer than `ms` ago and go on, by the list test/guard.mjs keeps: a line
 * `<number> <when>` as a file starts and `<number> ended` as it ends. One that ended is not named: its number may be another program's by now.
 */
export function overdue(list, ms, now = Date.now()) {
  const since = new Map();
  for (const [pid, when] of list.trim().split('\n').map((l) => l.split(' '))) when === 'ended' ? since.delete(pid) : since.set(pid, Number(when));
  return [...since].filter(([, when]) => now - when > ms).map(([pid]) => Number(pid));
}
