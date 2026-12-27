// What a creator is told whose own kind says that it can be driven (soulsimulation/soulsimulation#11169). The world
// takes no such record yet and says so; this names the thing of the library they can place to drive instead.

/** The ground over which a library's thing is driven also when it is placed into a running world. One for deep water
 *  gets no course there yet, so none is named for it. */
const DRIVEN_WHEN_PLACED = 'level';
const sizeOf = (e) => { const b = e?.geometry?.bounds_mm; return Array.isArray(b) && b.length === 3 && b.every(Number.isFinite) ? b : null; };

/** The plain name of the kind in `library` (entries) that is driven over the same ground as `own` and differs least from
 *  it in its three measures together, of two alike the first by name; null when there is none, or `own` says too little. */
export function nearestVehicle(own, library) {
  const size = sizeOf(own);
  if (!size || own.vehicle?.ground !== DRIVEN_WHEN_PLACED) return null;
  return library.filter((e) => e?.vehicle?.ground === DRIVEN_WHEN_PLACED && sizeOf(e))
    .map((e) => ({ kind: String(e.kind).split('@')[0], off: sizeOf(e).reduce((sum, v, i) => sum + Math.abs(v - size[i]), 0) }))
    .sort((a, b) => a.off - b.off || (a.kind < b.kind ? -1 : 1))[0]?.kind ?? null;
}
