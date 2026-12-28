// soulsimulation/soulsimulation#8367: the kinds a creator may mean when a kind it named is ambiguous or unknown, among the kinds the world pins
// (the client's copy of its kinds text), so that a refusal names them itself and never points at `describe` (whose answer is 1.6 MB on Eden).
// Several pinned revisions of that name: each by its full name, as only its hash tells them apart. No such name (soulsimulation#10092): what
// `god find` gives for its words, by plain names, and else the nearest spelling. Either works as it is in the next edit.
import { arePlain } from '../soul/clean.mjs';
import { search } from './catalog.mjs';

/** The most revisions of one name a refusal names. */
export const KIND_CHOICES_MOST = 8;
/** The most other names it names, when the world has no kind of the name asked for. */
export const KIND_NAMES_MOST = 3;

/** `namespace:name@pin` → its parts (namespace '' when none). */
const partsOf = (s) => {
  const base = String(s ?? '').split('@')[0], k = base.indexOf(':');
  return { base, ns: k < 0 ? '' : base.slice(0, k), bare: k < 0 ? base : base.slice(k + 1) };
};

/** Edits between `a` and `b` (Levenshtein). */
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** The pinned names `asked` matches as a creator writes it (the full name, `namespace:name`, or the bare name). */
export const matching = (names, asked) => {
  const s = String(asked ?? '');
  return names.filter((n) => n === s || n.split('@')[0] === s || n.split('@')[0].split(':')[1] === s);
};

/**
 * The kind `asked` names among those the same list defines, by its full name, or undefined: whoever defines a lantern and
 * places a lantern in one list means that lantern, also where the world has another of the name. `defines`: `[{ at, full }]`,
 * `at` their places in the list; `at`: the place of the operation that asks. Of several of one name it is the last before it.
 * A name with a hash, or a piece of one, says which revision it means, so it is never read so.
 */
export function definedInList(defines, asked, at) {
  if (typeof asked !== 'string' || asked.includes('@')) return undefined;
  const hit = defines.filter((d) => matching([d.full], asked).length);
  return (hit.filter((d) => d.at < at).at(-1) ?? hit[0])?.full;
}

/** The words of a kind's name, as `find` takes them; '' for none. */
export const wordsOf = (asked) => (partsOf(asked).bare.match(/[\p{L}\p{N}]+/gu) ?? []).join(' ').slice(0, 60).trim();

/**
 * The kinds to choose from for `asked` among the pinned `names`: `{ambiguous, choices, more}`, `more` how many matching revisions were left out.
 * `entries()`: the library's kinds, which `god find` reads; asked for only when no pinned kind has the name.
 */
export function kindChoices(names, asked, entries = () => []) {
  const all = [...names].filter((n) => arePlain(n)).sort(), a = partsOf(asked), hit = matching(all, a.base);
  // one revision alone is a choice only for a name asked with a hash the world does not pin
  if (hit.length > 1 || (hit.length && String(asked).includes('@'))) return { ambiguous: hit.length > 1, choices: hit.slice(0, KIND_CHOICES_MOST), more: Math.max(0, hit.length - KIND_CHOICES_MOST) };
  const plain = [...new Set(all.map((n) => partsOf(n).base))], pinned = new Set(plain), words = wordsOf(asked);
  const found = words ? search(entries(), words, { limit: 25 }).map((h) => h.row.kind).filter((k) => pinned.has(k)) : [];
  // Spelt nearly so (hal, bnech), or a name that holds the one asked or is held by it (hall, dance_hall): the creator's own kinds too, which no library has.
  const near = plain.map((n) => {
    const p = partsOf(n), holds = a.bare.length >= 3 && p.bare.length >= 3 && (p.bare.includes(a.bare) || a.bare.includes(p.bare));
    const d = distance(a.bare, p.bare), slip = d <= Math.min(2, a.bare.length / 2) ? d : Infinity;
    return [Math.min(slip, holds ? 2 : Infinity) + (a.ns && a.ns !== p.ns ? 1 : 0), n];
  }).filter(([d]) => d <= 2).sort((x, y) => x[0] - y[0] || (x[1] < y[1] ? -1 : 1)).map(([, n]) => n);
  const choices = [...new Set([...found, ...near])].slice(0, KIND_NAMES_MOST);
  // `find` answers on one word of two, so its loose matches can fill every place: the last is the nearest spelling's, when it has none
  if (near.length && !choices.includes(near[0])) choices[KIND_NAMES_MOST - 1] = near[0];
  return { ambiguous: false, choices, more: 0 };
}

/** A refusal's fix: the choices when they are revisions of one name, else `find`, the command (`wordsOf`) that found them; null for neither. */
export function choicesFix(choices, find = null) {
  if (find) return `find it by what it is, then name the kind as it is given: ${find}`;
  if (!Array.isArray(choices) || !choices.length) return null;
  return `name one of these kinds in the same command, copied as it is: ${choices.join(', ')}`;
}
