// A kind a world takes at its own revision (soulsimulation/soulsimulation#7412). A world whose release brought up a kind's
// entry serves its header's pin of that kind under the new rules; its kinds text then says so in one line,
// `# souls-kind-taken <world's pin> <this build's pin>`, and the copy's library keys the kind under both pins (the
// kit's `editKinds`), so a place in a thing placed before is checked as the world checks it. The creator names a
// kind by plain name; of the two pins only the world's is one it serves and its things hold, so that is the one a
// plain name means (one pin per kind, as `describe` lists it).

const TAKEN = /^#\s*souls-kind-taken\s+(\S+)\s+(\S+)\s*$/gm;

/** `kinds` (the copy's library by full name) without each build pin the world took at its own revision; a line whose
 *  world pin the library lacks (a kit before #7412) leaves the build's pin, the only one there is. */
export function worldPins(kinds, text) {
  const out = { ...kinds };
  for (const [, world, built] of String(text ?? '').matchAll(TAKEN)) if (world !== built && world in out) delete out[built];
  return out;
}
