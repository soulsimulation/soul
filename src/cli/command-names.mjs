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
 *  plain words with spaces, else in single quotes. */
export function commandWord(w) {
  const s = String(w ?? '').replace(/[\p{Cc}\u2028\u2029]+/gu, ' ');
  return /^(?![~=])(?!.*[=:]~)[\w@%+=:,./~-]+$/.test(s) ? s : SPACED.test(s) ? `"${s}"` : `'${s.replaceAll("'", "'\\''")}'`;
}
const SPACED = /^[\p{L}\p{M}\p{N} .,'_-]+$/u;
/** The same for a name, in quotes also where it is one plain word. */
export const commandName = (name) => (SPACED.test(name) ? `"${name}"` : commandWord(name));

/** An agent's own words as one quoted text of a command, every sign kept. */
export const quotedWords = (words) => `"${String(words).replace(/["\\$`]/g, '\\$&')}"`;
