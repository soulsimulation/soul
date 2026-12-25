// clean.mjs: names and texts as they are printed. A title, another name, a kind's word, a place's name, a Soul's name or a file's name is one plain
// line of a bounded length; longer words stay whole, without the characters nobody sees. Every place that reads such words for an answer uses these
// (`clean.test.mjs` fails for one that does not). What the world holds is never changed: an export, an undo and a creator's own edit read the words
// as they were written, and a thing is still chosen by the name as it was written (`calledOf`).

/** The most characters of a name in a list, and of one inside a sentence. */
export const NAME_SHOWN = 120, NAME_IN_WORDS = 40;

/** What a name never holds: control and format characters, the marks that turn the direction of a line, other line ends, blank letters, and a backtick
 *  (with the two characters that a normal form turns into one). */
const NOT_IN_NAME = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}\u034F\u115F\u1160\u3164\uFFA0\u{E0100}-\u{E01EF}`\u1FEF\uFF40]/u;
const NOT_IN_NAMES = new RegExp(`${NOT_IN_NAME.source}+`, 'gu');
/** What a longer text never holds: the same without line breaks, tabs, backticks and the two joiners that letters and pictures need. */
const NOT_IN_TEXT = /(?:(?![\n\t\u200C\u200D])[\p{Cc}\p{Cf}\p{Cs}\u034F\u115F\u1160\u3164\uFFA0\u{E0100}-\u{E01EF}])+/gu;
const PLAIN = /^[!-_a-~]+(?: [!-_a-~]+)*$/;

/** A name as it is printed: one line, at most `most` characters. */
export function cleanName(v, most = NAME_SHOWN) {
  const said = String(v ?? '');
  if (said.length <= most && PLAIN.test(said)) return said; // nearly every name: a world of 10,000 things reads them all
  const line = said.replace(NOT_IN_NAMES, ' ').replace(/\s+/g, ' ').trim();
  return line.length <= most ? line : [...line].slice(0, most).join('').trim();
}

/** Another name a creator gives a kind (`kind-words`, `adopt --alias`): letters of any script, digits, spaces and ' - & . */
export const OTHER_NAME = /^[\p{L}\p{N}][\p{L}\p{M}\p{N}' .&-]*$/u;
/** Why `said` is no such name, or null: one rule and one length for both commands. */
export const otherNameWrong = (said) => (!OTHER_NAME.test(said) ? "another name is letters, digits, spaces and ' - & . only, a letter or digit first"
  : [...said].length > NAME_IN_WORDS ? `another name is at most ${NAME_IN_WORDS} characters, not ${[...said].length}` : null);
/** A name for a place that cleans the rest itself (`quoted.mjs`): only its backticks are taken. */
export const unticked = (v) => String(v ?? '').replace(/[`\u1FEF\uFF40]/g, ' ');

/** Longer words as they are printed: whole, their line breaks kept as plain ones, without the characters nobody sees. */
export function cleanText(v) {
  const said = String(v ?? '');
  return /^[\n\t -~]*$/.test(said) ? said : said.replace(/\r\n?|[\u0085\u2028\u2029]/g, '\n').replace(NOT_IN_TEXT, '');
}

/** An answer's line (JSON) without the characters nobody sees, whatever part of it they came with: `JSON.stringify` escapes the control characters
 *  alone. The last net, under the cleaning where words come in. */
export const cleanLine = (json) => json.replace(/[\p{Zl}\p{Zp}]/gu, '\\n').replace(NOT_IN_TEXT, '');

/** `v` with `clean` over each string in it, keys left as they are; `v` itself when nothing changed, so what is kept by the object holds. */
export function cleanAll(v, clean) {
  if (typeof v === 'string') return clean(v);
  if (!v || typeof v !== 'object' || ArrayBuffer.isView(v)) return v;
  if (Array.isArray(v)) { const out = v.map((x) => cleanAll(x, clean)); return out.every((x, k) => x === v[k]) ? v : out; }
  let out = v;
  for (const [k, x] of Object.entries(v)) { const c = cleanAll(x, clean); if (c !== x) { if (out === v) out = { ...v }; out[k] = c; } }
  return out;
}
/** A kind's entry with its words as they are printed: a `card` or a `howto` is long, so nothing is cut. */
export const cleanEntry = (e) => cleanAll(e, (s) => (NOT_IN_NAME.test(s) ? cleanName(s, Infinity) : s));
export const cleanEntries = (kinds) => cleanAll(kinds, (s) => (NOT_IN_NAME.test(s) ? cleanName(s, Infinity) : s));

/** Every name a row answers to: as printed, and as written where that is not the same (`called`), so either chooses it. */
export const calledOf = (r) => [r?.name, ...(r?.aliases ?? []), ...(r?.called ?? [])].filter((n) => typeof n === 'string');
/** Whether `asked` is one of its names, in any case. */
export const answersTo = (r, asked) => { const low = String(asked).trim().toLowerCase(); return calledOf(r).some((n) => n.trim().toLowerCase() === low); };
