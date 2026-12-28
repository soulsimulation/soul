// clean.mjs: names and texts as they are printed. A title, another name, a kind's word, a place's name, a Soul's name or a file's name is one plain
// line of a bounded length; longer words stay whole, without the characters nobody sees. Every place that reads such words for an answer uses these
// (`clean.test.mjs` fails for one that does not). What the world holds is never changed: an export, an undo and a creator's own edit read the words
// as they were written, and a thing is still chosen by the name as it was written (`calledOf`).

/** The most characters of a name in a list, and of one inside a sentence. */
export const NAME_SHOWN = 120, NAME_IN_WORDS = 40;

/** The two joiners, kept in a name where writing needs one: between two letters of a script that joins or stacks them (Arabic, Devanagari), and
 *  between two pictures (a family). Anywhere else nobody sees them. */
const JOINED = '\\p{Script=Arabic}\\p{Script=Syriac}\\p{Script=Mongolian}\\p{Script=Devanagari}\\p{Script=Bengali}\\p{Script=Gurmukhi}\\p{Script=Gujarati}\\p{Script=Oriya}\\p{Script=Tamil}\\p{Script=Telugu}\\p{Script=Kannada}\\p{Script=Malayalam}\\p{Script=Sinhala}\\p{Script=Khmer}\\p{Script=Myanmar}\\p{Script=Tibetan}';
const JOINER = `(?<=[${JOINED}])[\\u200C\\u200D](?=[${JOINED}])|(?<=[\\p{Extended_Pictographic}\\p{Emoji_Modifier}\\uFE0F])\\u200D(?=\\p{Extended_Pictographic})`;
/** What a name never holds: control and format characters, the marks that turn the direction of a line, other line ends, blank letters, and a backtick
 *  (with those that look like one, or that a normal form turns into one). */
const NOT_IN_NAME = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}\u034F\u115F\u1160\u2800\u3164\uFFA0\u{E0100}-\u{E01EF}`\u02CB\u1FEF\u2035\uFF40]/u;
const NOT_IN_NAMES = new RegExp(`(?:(?!${JOINER})${NOT_IN_NAME.source})+`, 'gu');
/** More marks on one letter than any writing has: they run over the lines above and below. */
const MARKS = /(\p{M}{6})\p{M}+/gu;
/** What a longer text never holds: the same without line breaks, tabs, backticks and the two joiners that letters and pictures need. */
const NOT_IN_TEXT = /(?:(?![\n\t\u200C\u200D])[\p{Cc}\p{Cf}\p{Cs}\u034F\u115F\u1160\u3164\uFFA0\u{E0100}-\u{E01EF}])+/gu;
const PLAIN = /^[!-_a-~]+(?: [!-_a-~]+)*$/;

/** The most characters of a refusal's own words, which end with what to do next, and of an error nobody wrote for a reader. */
const WHY_SHOWN = 1000, ERROR_SHOWN = 200;
/** `text` in at most `most` characters: a longer one ends after a whole word, and the mark says that it was cut. */
export function whyShown(text, most = WHY_SHOWN) {
  const said = String(text ?? '');
  if (said.length <= most) return said;
  const cut = said.slice(0, most - 1), end = cut.lastIndexOf(' ');
  return `${(end > most / 2 ? cut.slice(0, end) : cut).trimEnd()}…`;
}
/** What the thrown `e` says to who asked. The client's refusals bear a code of their own (`drive-no-line`) and are said whole;
 *  what a program or the system threw (no code, or `ENOENT`, `ERR_...`) can be any length and helps nobody past its first words. */
export const refusalSaid = (e) => whyShown(e?.message ?? e, typeof e?.code === 'string' && /[a-z]/.test(e.code) ? WHY_SHOWN : ERROR_SHOWN);
/** The one question for the owner that the thrown or answered `e` carries (daemon/allow-ask.mjs), to go beside its words: they
 *  say "`ask`". Every place that makes an answer of an error keeps it with one of these two. */
export const askOf = (e) => (typeof e?.ask === 'string' ? { ask: e.ask } : {});
/** The refusal that the thrown `e` becomes as an answer. */
export const refusedBy = (e) => ({ ok: false, code: e?.code ?? 'failed', detail: refusalSaid(e), ...askOf(e) });

/** A name as it is printed: one line, at most `most` characters. */
export function cleanName(v, most = NAME_SHOWN) {
  const said = String(v ?? '');
  if (said.length <= most && PLAIN.test(said)) return said; // nearly every name: a world of 10,000 things reads them all
  const line = said.replace(NOT_IN_NAMES, ' ').replace(MARKS, '$1').replace(/\s+/g, ' ').trim();
  return line.length <= most ? line : `${[...line].slice(0, most - 1).join('').trim()}…`; // the mark says that it was cut
}

/** Another name a creator gives a kind (`kind-words`, `adopt --alias`): letters of any script, digits, spaces and ' - & . */
export const OTHER_NAME = /^[\p{L}\p{N}][\p{L}\p{M}\p{N}' .&-]*$/u;
/** Why `said` is no such name, or null: one rule and one length for both commands. */
export const otherNameWrong = (said) => (!OTHER_NAME.test(said) ? "another name is letters, digits, spaces and ' - & . only, a letter or digit first"
  : [...said].length > NAME_IN_WORDS ? `another name is at most ${NAME_IN_WORDS} characters, not ${[...said].length}` : null);

/** What a thing or Soul the copy holds no name of is called: never its bare id (soulsimulation#8796). */
export const UNKNOWN_HERE = 'one your copy does not name';
const ONE_WORD = /^[\p{L}\p{M}\p{N}_'’-]+(?: \d+)?$/u;
/** A name inside a sentence of this client's own, so that it is plain where the name ends: one word (`Bo`, `bench 66`) as it is, any other in
 *  quotes, at most `most` characters; `or` for no name. `NAME_SHOWN` where nothing beside it says which thing it is. */
export function nameSaid(v, or = '', most = NAME_IN_WORDS) {
  const name = cleanName(v, most);
  if (!name) return or;
  return name === UNKNOWN_HERE || ONE_WORD.test(name) ? name : `"${name.replace(/["\u201C-\u201F\u2033\u2036\uFF02]/g, "'")}"`;
}
/** A kind's own text (its `says`) inside a sentence of this client's own: whole, in quotes. */
export const saidWords = (v) => `"${cleanName(v, Infinity).replace(/["\u201C-\u201F\u2033\u2036\uFF02]/g, "'")}"`;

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
/** A form's name, and an argument's: a word a command is written with. */
const COMMAND_WORD = /^[a-z][a-z0-9_]*$/;
/** The names left out of an entry, kept on it: a copy of the entry has them too, and no JSON of it does. */
const LEFT_OUT = Symbol('left out');
/** An entry as it is offered and printed: its words clean, and without a form that no command can name: one whose name, or an argument's, is not a
 *  plain word. Left out, never renamed: a renamed one could not be sent. Its names are kept for `authoredIn`. */
export function shownEntry(e) {
  const out = cleanEntry(e), forms = out?.forms;
  if (!forms || typeof forms !== 'object') return out;
  const wrong = Object.keys(forms).flatMap((f) => { const names = [f, ...Object.keys(forms[f]?.takes ?? {})].filter((n) => !COMMAND_WORD.test(n)); return names.length ? [[f, names]] : []; });
  if (!wrong.length) return out;
  const without = new Set(wrong.map(([f]) => f));
  return { ...out, forms: Object.fromEntries(Object.entries(forms).filter(([f]) => !without.has(f))), [LEFT_OUT]: wrong.flatMap(([, names]) => names) };
}
export const shownEntries = (kinds) => { let out = kinds; for (const [k, e] of Object.entries(kinds)) { const c = shownEntry(e); if (c !== e) { if (out === kinds) out = { ...kinds }; out[k] = c; } } return out; };

const authored = new WeakMap();
/**
 * What the authors of `kinds` wrote that the world's words may hold: `said`, their words for a refusal (longest first), as `cleanName` prints them, and `odd`, every
 * other string of a form, a state or a slot that is more than one plain word (no kind of the library has one). `refusal.mjs` tells them from the
 * world's own words with this. Kept by the object `kinds`.
 */
export function authoredIn(kinds) {
  if (!kinds) return { said: [], odd: [] };
  let got = authored.get(kinds);
  if (got) return got;
  const said = new Set(), odd = new Set(), put = (s, any = false) => { if (typeof s === 'string' && (any || !/^[\w.:@/-]*$/.test(s))) { const c = cleanName(s, Infinity); if (c) odd.add(c).add(c.replaceAll('_', ' ')); } };
  let text = {};
  const all = (v) => { if (typeof v === 'string') put(v); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (!Array.isArray(v)) put(k); if (k === 'says' && typeof x === 'string') said.add(cleanName(typeof text[x] === 'string' ? text[x] : x, Infinity)); else all(x); } };
  for (const e of new Set(Object.values(kinds))) {
    text = e?.text ?? {};
    for (const part of [e?.forms, e?.state, e?.slots, e?.links, e?.points]) all(part);
    for (const name of e?.[LEFT_OUT] ?? []) put(name, true);
  }
  const longest = (s) => [...s].filter(Boolean).sort((a, b) => b.length - a.length);
  authored.set(kinds, got = { said: longest(said), odd: longest(odd) });
  return got;
}

/** Every name a row answers to: as printed, and as written where that is not the same (`called`), so either chooses it. */
export const calledOf = (r) => [r?.name, ...(r?.aliases ?? []), ...(r?.called ?? [])].filter((n) => typeof n === 'string');
/** Whether `asked` is one of its names, in any case. */
export const answersTo = (r, asked) => { const low = String(asked).trim().toLowerCase(); return calledOf(r).some((n) => n.trim().toLowerCase() === low); };
