// Whether a Soul's copy is the world as the world tells it to that Soul: the client's next compare with the world's
// hashes had nothing to fetch. Not by the world's own hash: a field a kind keeps to some (the test lamp's wiring, its
// owner's) is left out of everybody else's copy, so the two differ.

/** The next compare begun from now on, once it has ended: `{ clean, status }`, clean when nothing was fetched. */
export async function compared(status, waitFor, ms = 30_000) {
  const { apply: was } = await waitFor(async () => { const s = await status(); return s.connected && !s.syncing && s; }, ms);
  const s = await waitFor(async () => { const s = await status(); return s.connected && !s.syncing && s.apply.compares > was.compares && s; }, ms);
  return { clean: s.apply.comparesClean - was.comparesClean === s.apply.compares - was.compares, status: s };
}
