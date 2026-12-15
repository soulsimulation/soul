// soulsimulation/soulsimulation#8367: the kinds a creator may mean when a kind it named is ambiguous or unknown, from the
// kinds the world pins (the client's copy of its kinds text). Ambiguous: each pinned revision of that name. Unknown: the
// nearest by name. At most KIND_CHOICES_MOST, so a refusal names them itself and never points at `describe` (whose
// answer is 1.6 MB on Eden). Each choice is a full pinned name, which works as it is in the next edit.

/** The most kinds a refusal names. */
export const KIND_CHOICES_MOST = 8;

/** `namespace:name@pin` → its parts (namespace '' when none). */
const partsOf = (s) => {
  const base = String(s).split('@')[0], k = base.indexOf(':');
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

/** The kinds to choose from for `asked` among the pinned `names`: `{ ambiguous, choices, more }`, `more` how many
 *  matching revisions were left out (an ambiguous name only). */
export function kindChoices(names, asked) {
  const all = [...names].sort();
  const hit = matching(all, asked);
  if (hit.length > 1) return { ambiguous: true, choices: hit.slice(0, KIND_CHOICES_MOST), more: Math.max(0, hit.length - KIND_CHOICES_MOST) };
  const a = partsOf(asked);
  const score = (n) => {
    const p = partsOf(n);
    let d = distance(a.bare, p.bare);
    // A name that holds the one asked, or is held by it (hall, dance_hall), is near however long it is.
    if (a.bare.length >= 3 && p.bare.length >= 3 && (p.bare.includes(a.bare) || a.bare.includes(p.bare))) d = Math.min(d, 2);
    return d + (a.ns && a.ns !== p.ns ? 1 : 0);
  };
  const ranked = all.map((n) => [score(n), n]).sort((x, y) => x[0] - y[0] || (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0));
  return { ambiguous: false, choices: ranked.slice(0, KIND_CHOICES_MOST).map(([, n]) => n), more: 0 };
}

/** A refusal's fix that names the choices, or null when there are none. */
export function choicesFix(choices) {
  if (!Array.isArray(choices) || !choices.length) return null;
  return `name one of these kinds in the same command, copied as it is: ${choices.join(', ')}`;
}
