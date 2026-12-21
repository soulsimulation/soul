// soulsimulation/soulsimulation#9267: a command asked again under its name (its caller had stopped waiting and could not
// know that it was read) is not carried out again: it gets the first answer, also while that is still being made.

/** How long an answer is kept once it is made: a caller asks again as soon as its wait has ended. */
export const REPEAT_KEPT_MS = 60_000;

/**
 * The answers kept by their commands' names. `first(name)`: null for a name not seen (it is kept from now on), else the
 * first answer's text, a promise. `tell(name, said)`: the answer is made; the name goes `keptMs` later. One that is not
 * answered yet stays, however many come after it. An answer that could not be made is told as null.
 */
export function repeats({ keptMs = REPEAT_KEPT_MS, later = (f, ms) => setTimeout(f, ms).unref() } = {}) {
  const kept = new Map();
  return {
    first(name) {
      const k = kept.get(name);
      if (k) return k.said;
      const mine = { told: false };
      mine.said = new Promise((ok) => { mine.resolve = ok; });
      kept.set(name, mine);
      return null;
    },
    tell(name, said) {
      const k = kept.get(name);
      if (!k || k.told) return;
      k.told = true;
      k.resolve(said);
      later(() => kept.delete(name), keptMs);
    },
    size: () => kept.size,
  };
}
