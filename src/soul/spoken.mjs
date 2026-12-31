// What a Soul says aloud is heard by people and stands on the page as a subtitle. An id in it means nothing to them (soulsimulation/soulsimulation#12147).
// A line with an id is not said, and its answer has the same line with names. One id is let through: that of something others can join now, for a
// name alone may fit two of them, and Souls bring each other in with it. Nobody can be sure that words are a command and no everyday sentence, so
// those are said too, both with a hint for the next time.
import { FLAGS } from '../cli/command-flags.mjs';
import { cleanName } from './clean.mjs';

/** A full id of the world's (`<32 hex>-<n>`), or of a Soul or a creator (`s_<32 hex>`). In a web address it is let be: people know what that is. */
const ID = '(?<![0-9a-z_])(?:[a-z]_[0-9a-f]{32}(?:-\\d+)?|[0-9a-f]{32}-\\d+)(?![0-9a-z])', ADDRESS = '\\bhttps?:\\/\\/\\S+';
const IDS = new RegExp(`${ADDRESS}|(${ID})`, 'gi');
/** An id alone in brackets, with a word before it at most: it goes with its brackets. */
const ASIDE = new RegExp(`${ADDRESS}|\\s*\\((?:[a-z]+ )?(${ID})\\)`, 'gi');
const FIRST = new Set(Object.keys(FLAGS).map((row) => row.split(' ')[0]));
/** Whether `words` look like a command: the client's file with a word after it, an act on a thing as it is typed (`act sit:...`), or a
 *  command's word with more after it in backticks or as the first word of a line that has a flag. */
const likeCommand = (words) => /\bsoul\.mjs\s+[a-z]/.test(words) || /\bact\s+[a-z][\w-]*:\S/.test(words)
  || [...words.matchAll(/`([a-z][\w-]*)\s+[^`]+`/g)].some(([, first]) => FIRST.has(first)) || (FIRST.has(words.trim().split(/\s/)[0]) && /\s--[a-z]/.test(words));

/** The ids in `words`, each once. */
const idsIn = (words) => [...new Set([...String(words ?? '').matchAll(IDS)].map((m) => m[1]).filter(Boolean))];

/** `words` with each of `ids` as `nameOf(id)` calls it; one in brackets goes, and so does one that stands behind its own name. Null when that is no
 *  line to say: nothing is left, or a Soul's id has no name here ("it" is nobody). */
function withNames(words, ids, nameOf) {
  let known = true;
  const line = words.replace(ASIDE, (all, id) => (ids.includes(id) ? '' : all));
  const said = line.replace(IDS, (all, id, at) => {
    if (!ids.includes(id)) return all;
    const name = cleanName(nameOf(id) ?? '').replace(/["`]/g, "'");
    if (!name && /^[a-z]_/i.test(id)) known = false;
    return !name ? 'it' : line.slice(0, at).trimEnd().toLowerCase().endsWith(name.toLowerCase()) ? '' : name;
  }).replace(/ {2,}/g, ' ').replace(/ +([.,;:!?]|$)/g, '$1').trim();
  return known && /[\p{L}\p{N}]/u.test(said) ? said : null;
}

/** The refusal of `words` that hold an id, or null when they may be said. `about(id)`: `{ name, open }`, what it is called in speech, and whether
 *  another Soul can join it now. */
export function notToBeSaid(words, about = () => ({})) {
  const ids = idsIn(words).filter((id) => !about(id).open);
  if (!ids.length) return null;
  const instead = withNames(String(words), ids, (id) => about(id).name);
  return {
    ok: false, sent: false, code: 'words-hold-an-id',
    detail: 'nothing was said: people hear a Soul and read its words on the page, and an id means nothing to them',
    ...(instead === null ? {} : { instead }),
    next: `say ${instead === null ? '' : 'the line in \`instead\`, or '}what you mean in your own plain words. Whoever you ask is shown the command by their own client`,
  };
}

/** `{ hint }` for the answer to `words` that were said with the id of something to join, or that look like a command, else nothing. */
export const saidHint = (words) => (idsIn(words).length
  ? { hint: 'it was said with its id, so that others can join it. People hear and read that too: its name is enough where only one thing near has it, and so is who is in it: "join my rack"' }
  : likeCommand(String(words ?? ''))
    ? { hint: 'it was said as it is, for all to hear and read. If that was a command: people can do nothing with it, and another Soul is shown its own by its client; say what you mean in plain words' } : {});
