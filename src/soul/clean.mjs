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

/** The mark on the entry of a kind that a creator defined (`check/state.mjs` `definedIn`): on each copy of the entry too, and in no JSON of it. */
const BY_CREATOR = Symbol('by a creator');
export const byCreator = (e) => ({ ...e, [BY_CREATOR]: true });
export const isByCreator = (e) => e?.[BY_CREATOR] === true;
/** The most characters of a creator's text inside a line of this client's own, and in `help`, the one place that tells a how-to. */
export const CREATOR_SAID = 200, CREATOR_TOLD = 600;
/** A text of entry `e` (its card, a how-to) wherever a line or an answer of this client's own holds it: a creator's stands as theirs, in quotes it
 *  cannot close, on one line, at most `most` characters; the library's stays as it is. */
export const entrySaid = (e, text, most = CREATOR_SAID) => (isByCreator(e) ? `its creator's words: ${saidWords(cleanName(text, most))}` : text);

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
/** A word a command is written with: a form's name, an argument's. */
const COMMAND_WORD = /^[a-z][a-z0-9_]*$/;
/** A place's, a role's or a link's name, and a choice, which stands behind `<name>=`: the letters the world takes in one. */
const PLACE_WORD = /^[\w.:@/][\w.:@/-]*$/, CHOICE = /^[\w.:@/-]+$/;
/** What no word that a command is written with needs, and a command line reads as its own: any sign but these, and a dash that begins a word. */
const SIGN = /[^\p{L}\p{M}\p{N} _.,:@/%+=-]|(?<![^ ])-/u, SIGNS = new RegExp(SIGN.source, 'gu');
/** `v`, such a word (a kind's name, a role, a field), with `_` for each of those; `v` itself where it has none. */
export const plainWord = (v) => (SIGN.test(v) ? v.replace(SIGNS, '_') : v);
/** Whether each of `words` (those that are texts) stands in a command as it is: an id, a kind, a role, a word of the world's lists. */
export const arePlain = (...words) => words.every((w) => typeof w !== 'string' || (CHOICE.test(w) && !w.startsWith('-')));
/** Whether member `k` of an entry is what it says to a reader, which is prose. */
const saysIt = (k, x) => typeof x === 'string' && (k === 'says' || k === 'text');
/** Whether `v` has a sign in a member's name, or in a text of it where `texts`. */
const signed = (v, texts = true) => {
  if (typeof v === 'string') return texts && SIGN.test(v);
  if (!v || typeof v !== 'object') return false;
  if (Array.isArray(v)) return v.some((x) => signed(x, texts));
  for (const k in v) if (SIGN.test(k) || (!saysIt(k, v[k]) && signed(v[k], texts))) return true;
  return false;
};
/** `v` with each member's name, and each text where `texts`, as `plainWord` gives it; two names that come to one stay two. */
function unsigned(v, texts) {
  if (typeof v === 'string') return texts ? plainWord(v) : v;
  if (!v || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map((x) => unsigned(x, texts));
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    let to = plainWord(k);
    while (to !== k && (Object.hasOwn(out, to) || Object.hasOwn(v, to))) to += '_';
    out[to] = saysIt(k, x) ? x : unsigned(x, texts);
  }
  return out;
}
/** An entry's prose, and its look, whose texts are colours and times: there the names alone are read. */
const PROSE = new Set(['text', 'card', 'kind', 'forms']), LOOK = new Set(['looks', 'geometry', 'building', 'ground']);
/** `e` with those signs out of every section but its prose; its forms are left out whole instead (`shownEntry`), so no word of one is ever sent changed. */
function unsignedEntry(e) {
  let out = e;
  for (const [k, v] of Object.entries(e ?? {})) if (!PROSE.has(k) && signed(v, !LOOK.has(k))) (out === e ? out = { ...e } : out)[k] = unsigned(v, !LOOK.has(k));
  return out;
}
/** The names left out of an entry, kept on it: a copy of the entry has them too, and no JSON of it does. */
const LEFT_OUT = Symbol('left out');
/** The places of an entry that go by their number, `{slot_3: 3}`, kept on it the same way. */
const NUMBERED = Symbol('numbered');
/** The number of place `name` of entry `e` when it goes by it (`shownEntry`), else undefined: the world knows it by no such name. */
export const placeNumber = (e, name) => e?.[NUMBERED]?.[name];

/** `e` with each place (a slot, a point, an area), role and link whose name is not a plain word named by its number (`slot_3`), here and wherever the entry
 *  names it: it keeps its number, and the places beside it keep theirs. */
function byNumber(e) {
  const as = new Map(), numbers = {}, sections = {};
  for (const [section, word] of [['slots', 'slot'], ['points', 'point'], ['areas', 'area'], ['roles', 'role'], ['links', 'link']]) {
    const names = e?.[section] && typeof e[section] === 'object' ? Object.keys(e[section]) : [];
    if (names.every((n) => PLACE_WORD.test(n))) continue;
    const taken = new Set(names);
    sections[section] = Object.fromEntries(names.map((n, k) => {
      if (PLACE_WORD.test(n)) return [n, e[section][n]];
      let to = `${word}_${k + 1}`;
      while (taken.has(to)) to += '_';
      taken.add(to); numbers[to] = k + 1;
      if (!as.has(n)) as.set(n, to);
      return [to, e[section][n]];
    }));
  }
  if (!as.size) return { e, odd: [] };
  return { e: { ...cleanAll({ ...e, ...sections }, (s) => as.get(s) ?? s), [NUMBERED]: numbers }, odd: [...as.keys()] };
}

/**
 * An entry as it is offered and printed: its words clean, and each name a command is written with a plain word, so that no line that prints one
 * has to ask. A form no command can name (its name, an argument's, or every choice of one) is left out, never renamed: a renamed one could not be
 * sent. So is a choice (`left_out` says how many, and why), a value an argument has of itself (it is then one to give), the roles of a kind that names one
 * so, and a form with a sign (`SIGN`) in any other word of it. A place goes by its number (`byNumber`); any other word but prose loses its signs.
 * The names are kept for `authoredIn`.
 */
export function shownEntry(e) {
  const { e: placed, odd } = byNumber(e), out = unsignedEntry(cleanEntry(placed)), left = [...odd], over = {};
  const plain = (names, word = COMMAND_WORD) => { const wrong = names.filter((n) => !word.test(n)); left.push(...wrong); return !wrong.length; };
  if (out?.roles && typeof out.roles === 'object' && Object.keys(out.roles).some((r) => placeNumber(out, r) !== undefined)) over.roles = undefined; // the world has no such role
  const forms = out?.forms && typeof out.forms === 'object' ? Object.entries(out.forms) : [];
  const kept = forms.flatMap(([name, f]) => {
    const takes = f?.takes && typeof f.takes === 'object' ? f.takes : {};
    if (!plain([name, ...Object.keys(takes)])) return [];
    const less = {};
    for (const [n, t] of Object.entries(takes)) {
      if (t?.type !== undefined && !plain([String(t.type)])) less[n] = (({ type: _, ...rest }) => rest)(t);
      if (t?.default !== undefined && !plain([String(t.default)], CHOICE)) less[n] = (({ default: _, ...rest }) => rest)(less[n] ?? t);
      if (!Array.isArray(t?.of)) continue;
      // of the places that go by their number, the world takes a slot's
      const of = t.of.filter((v) => typeof v === 'number' || (plain([String(v)], CHOICE) && (placeNumber(out, v) === undefined || out.slots?.[v])));
      if (of.length === t.of.length) continue;
      if (!of.length) return [];
      less[n] = { ...(less[n] ?? t), of, left_out: `${t.of.length - of.length} of its choices, by names no command can hold` };
    }
    const now = Object.keys(less).length ? { ...f, takes: { ...takes, ...less } } : f;
    return signed(now) ? (left.push(name), []) : [[name, now]];
  });
  if (kept.length !== forms.length || kept.some(([, f], k) => f !== forms[k][1])) over.forms = Object.fromEntries(kept);
  return left.length ? { ...out, ...over, [LEFT_OUT]: left } : out;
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
