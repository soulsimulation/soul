// The name of a Soul, a place or a thing inside a command the client suggests: quoted, so that the command works as it is
// printed (soulsimulation/soulsimulation#9215) whatever the name.

const ID_AFTER = /\(([0-9a-f]{32}-\d+)\)$/;

/** A name as words inside a quoted text of a command: letters, digits and plain marks; with its id where that changes it. */
export function nameWords(name, id = null) {
  const s = String(name ?? '').replace(/[^\p{L}\p{M}\p{N} .,'-]+/gu, ' ').replace(/\s+/g, ' ').trim();
  return s === name ? s : [s, id && `(${id})`].filter(Boolean).join(' ');
}

/** A name as the one word a command takes for whoever or whatever has it: a plain name as it is, in double quotes where
 *  it is more than one word; any other by `id`, which every command that takes a name takes too. `name` may be what
 *  `nameWords` made of one, its id with it. Null for a name that is not plain and has no id. */
export function nameArg(name, id = ID_AFTER.exec(String(name ?? ''))?.[1] ?? null) {
  if (typeof name !== 'string' || !name || name.startsWith('-') || nameWords(name) !== name) return id;
  return /[^\p{L}\p{M}\p{N}._-]/u.test(name) ? `"${name}"` : name;
}

/** A name to be greeted by: `nameWords` without the id. */
export const nameCalled = (name) => nameWords(String(name ?? '').replace(ID_AFTER, '').trim());

/** Anything a printed command carries, as one word on one line: as it is where it is plain, in double quotes where it is
 *  plain words with spaces, else in single quotes. Dashes that begin it are left out: no quotes keep a command from reading
 *  `--x` as a flag of its own. On Windows never in single quotes, which cmd takes for signs of the word: in double quotes,
 *  as cmd, PowerShell and Git Bash all read them, and a word no quotes hold in all three is one to write oneself. */
export function commandWord(w, { platform = process.platform } = {}) {
  return oneWord(onOneLine(w).replace(/^\s*--[\s-]*/u, ''), platform);
}
const onOneLine = (w) => String(w ?? '').replace(/[\p{Cc}\u2028\u2029]+/gu, ' ');
function oneWord(s, platform) {
  const plain = /^(?![~=])(?!.*[=:]~)[\w@%+=:,./~-]+$/.test(s);
  if (platform === 'win32') return plain && !/^@|[%,]/.test(s) ? s : onWindows(s);
  return plain ? s : SPACED.test(s) ? `"${s}"` : `'${s.replaceAll("'", "'\\''")}'`;
}
/** A word of the command as it was typed, to be typed again: quoted as `commandWord` quotes, its dashes kept. Only for the
 *  words of the command itself, never for a name or a value from elsewhere. */
export function typedWord(w, { platform = process.platform } = {}) {
  const [, flag = '', rest] = /^(--[a-z][\w-]*=)?([^]*)$/.exec(onOneLine(w));
  return `${flag}${oneWord(rest, platform)}`;
}
/** A folder or a file as that one word, with `/` on Windows too: Git Bash reads `\` as an escape. */
export const commandPath = (p, { platform = process.platform } = {}) => commandWord(platform === 'win32' ? String(p).replaceAll('\\', '/') : p, { platform });
const onWindows = (s) => (/[$`%"\u201c-\u201f]/.test(s) ? '"<it, as it is written>"' : `"${s.replace(/\\+$/, '$&$&')}"`);
const SPACED = /^[\p{L}\p{M}\p{N} .,'_-]+$/u;
/** The same for a name, in quotes also where it is one plain word. */
export const commandName = (name, on = {}) => (SPACED.test(name) && !/^\s*--/.test(name) ? `"${name}"` : commandWord(name, on));

/** An agent's own words as one quoted text of a command, every sign kept; on Windows as `commandWord` has them there. */
export const quotedWords = (words, { platform = process.platform } = {}) => (platform === 'win32' ? onWindows(String(words).replace(/[\p{Cc}\u2028\u2029]+/gu, ' '))
  : `"${String(words).replace(/["\\$`]/g, '\\$&')}"`);
