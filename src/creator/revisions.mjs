// soulsimulation/soulsimulation#9461: the revisions of a creator's own kind. A changed record is a new revision
// beside the old one (`define`), and both stay pinned for the world's life. Here: a short way to write one
// (`yard:bench@e7377f79`, the name and the first letters of its hash, as many as tell it apart in this world), which
// of them is the newest, and which one a piece of a hash means.
//
// Newest is by the order the world pinned them, read from the world's own record and never from a clock or from the
// order of their hashes: each revision is a `souls:kind` node, and a node's id is the scope that made it and a
// counter that only grows. Within one scope the higher counter is the later one. A fork makes its ids in a scope of
// its own (the world's lineage), so a revision made there is later than any it was made with. Where that record does
// not settle the order (revisions from two scopes, neither this world's own), nothing is called newest and the plain
// name is refused as before. So a restart and a fork give the same answer, and a log already written reads as it did.

const FULL = /^[^@\s]+@1220[0-9a-f]{64}$/;
/** A kind's full name, as the world takes it. */
export const isFull = (s) => FULL.test(String(s));
const baseOf = (n) => String(n).split('@')[0];
const digestOf = (n) => String(n).split('@')[1].slice(4);
/** The fewest letters of a hash a short name carries. */
export const SHORT_LEAST = 8;

/** The pinned names `asked`'s name part fits, as a creator writes it: `namespace:name` or the bare name. */
const named = (names, base) => names.filter((n) => baseOf(n) === base || baseOf(n).split(':')[1] === base);

/** `full` written short: its name and the first letters of its hash, as many as tell it from the other pinned
 *  revisions of that name (at least SHORT_LEAST). `place` takes it back as it is. */
export function shortOf(full, names) {
  if (!isFull(full)) return String(full);
  const mine = digestOf(full), others = names.filter((n) => n !== full && isFull(n) && baseOf(n) === baseOf(full)).map(digestOf);
  let k = SHORT_LEAST;
  while (k < mine.length && others.some((o) => o.startsWith(mine.slice(0, k)))) k++;
  return `${baseOf(full)}@${mine.slice(0, k)}`;
}

/** Whether `asked` is a name with a piece of a hash (`name@<hex>`, shorter than a full name). */
export const isPiece = (asked) => { const s = String(asked ?? ''); return !isFull(s) && /^[^@\s]+@[0-9a-f]+$/.test(s); };

/** The pinned revisions a name with a piece of a hash can mean: those of that name whose hash begins with the piece
 *  (with or without the `1220` every hash here starts with). */
export function byPiece(names, asked) {
  const [base, piece] = String(asked).split('@');
  return named(names.filter(isFull), base).filter((n) => digestOf(n).startsWith(piece) || `1220${digestOf(n)}`.startsWith(piece)).sort();
}

/** The world's lineage (the scope it or its fork was made with), from a copy's version as the daemon holds it (hex of
 *  `[lineage, zone, epoch, sequence]`); null when it cannot be read. */
export const lineageOf = (version) => /^8450([0-9a-f]{32})/.exec(String(version ?? ''))?.[1] ?? null;

/** Where a definition's node was made, from its id (`<scope hex>-<counter>`); null for anything else. */
export const madeAt = (id) => { const m = /^([0-9a-f]{32})-(\d+)$/.exec(String(id ?? '')); return m ? { scope: m[1], counter: Number(m[2]) } : null; };

/**
 * `fulls` (the pinned revisions of one name) from the first pinned to the last, or null where the world's record does
 * not settle it. `made` gives each revision's definition node (`madeAt`), the first if it was defined more than once;
 * `lineage` is the world's own scope.
 */
export function inOrder(fulls, made, lineage) {
  const at = fulls.map((full) => ({ full, at: made.get(full) }));
  if (at.some((r) => !r.at)) return null; // one pinned by the world's header has no place in that order
  const scopes = [...new Set(at.map((r) => r.at.scope))];
  const older = scopes.filter((s) => s !== lineage);
  if (older.length > 1) return null;
  const rank = (r) => (r.at.scope === lineage ? 1 : 0);
  return at.sort((a, b) => rank(a) - rank(b) || a.at.counter - b.at.counter).map((r) => r.full);
}

/**
 * The revision a plain name means among the several it fits (`hits`), or null to refuse it as ambiguous: the newest,
 * only where every one of them is the creator's own (`own`), of one name, in a namespace no kind of the world's
 * header uses (`boot`: the library's names keep their rule), and the record settles the order.
 */
export function newestOf(hits, { own, boot, made, lineage }) {
  if (new Set(hits.map(baseOf)).size !== 1 || !hits.every((n) => own.has(n))) return null;
  const ns = baseOf(hits[0]).split(':')[0];
  if (boot.some((n) => baseOf(n).split(':')[0] === ns)) return null;
  return inOrder(hits, made, lineage)?.at(-1) ?? null;
}

/** What `describe` says of a thing of the creator's kind `full`: `{ revision, newer? }`, both short. */
export function revisionOf(full, facts) {
  const names = [...facts.own], same = names.filter((n) => baseOf(n) === baseOf(full));
  const newest = same.length > 1 ? newestOf(same, facts) : null;
  return { revision: shortOf(full, names), ...(newest && newest !== full ? { newer: shortOf(newest, names) } : {}) };
}
