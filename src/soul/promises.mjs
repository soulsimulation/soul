// promises.mjs: how a promise stands, folded from the log's own records (soulsimulation/soulsimulation#8730). Pure. A promise is open until the first of:
// it is kept; the owner closes it, by a `correction` record that says so and names it; a later promise with the same person, by the
// same side, names it as the one it replaces. Nothing is matched by its words, and no record is rewritten: the old one stays, with its end.
// The owner's corrections of a replaced promise stand under the one that replaced it (`from`), until the owner corrects or closes that one.

export const isOpen = (p) => !p.kept && !p.closed && !p.replaced;
/** The promise `next` replaces, or null: the one it names, if that is open, with the same person (`key`) and by the same side. */
export const replacedBy = (next, old) => (old && old.id === next.replaces && old.id !== next.id && old.key === next.key && old.by === next.by && isOpen(old) ? old : null);

/** Every promise in the log by its id, each `{id, key, by, what, at, record, kept, closed, replaced, from}`, `from` the id of the one it replaced, `place` where it
 *  stands among the others: one that replaces another keeps that one's place (soulsimulation/soulsimulation#8783). `until` (an ISO time) leaves out what
 *  came later, except the owner's word: that stands whenever it was given, as every correction does. */
export function promisesOf(records, { until = null } = {}) {
  const all = new Map();
  for (const { value: e } of records) {
    if (e.type === "correction") { const p = e.closes === true ? all.get(e.corrects[0]) : null; if (p && isOpen(p)) p.closed = { at: e.at, ref: e.id }; continue; }
    if (until !== null && e.at > until) continue;
    if (e.type === "commitment") {
      const p = { id: e.id, key: e.of ?? `${e.world ?? "here"}/${e.personId}`, by: e.by, what: e.what, at: e.at, replaces: e.replaces ?? null, record: e, kept: null, closed: null, replaced: null };
      const old = replacedBy(p, all.get(p.replaces));
      p.from = old?.id ?? null;
      p.place = old?.place ?? all.size;
      if (old) old.replaced = { at: e.at, by: e.id };
      all.set(e.id, p);
    } else if (e.type === "commitment.kept") { const p = all.get(e.commitmentId); if (p && isOpen(p)) p.kept = { at: e.at, evidence: e.evidence }; }
  }
  return all;
}
