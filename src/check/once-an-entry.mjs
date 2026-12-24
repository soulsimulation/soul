// soulsimulation/soulsimulation#6444: what follows from a kind's entry alone (its roles, how it is carried) was worked out
// again for each thing of that kind, in each answer: a large world holds thousands of things of a few hundred kinds.

/**
 * `read(entry)` kept for as long as the entry itself is. An entry is never changed once read: a world that sends another
 * gives another object (`keptKinds`, `reachableEntry`), and that one is read anew. Every caller gets the same answer, so
 * none may change it. No entry is read each time.
 */
export function onceAnEntry(read) {
  const kept = new WeakMap();
  return (entry) => {
    if (entry === null || typeof entry !== 'object') return read(entry);
    if (!kept.has(entry)) kept.set(entry, read(entry));
    return kept.get(entry);
  };
}
