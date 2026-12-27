// The world's limits on one uploaded model, in one place (soulsimulation/soulsimulation, v2/crates/assets/src/check.rs
// `Limits::default`; held against a real world by limits.world.test.mjs), and what the workshop aims for within them.

/** What a world takes: the file's bytes, its triangles (each mesh once), a picture's side and bytes, how many pictures, all their points together, and the values in its JSON. */
export const LIMITS = {
  bytes: 3_000_000,
  triangles: 80_000,
  side: 2_048,
  pictureBytes: 2_000_000,
  pictures: 64,
  points: 4 * 2_048 * 2_048,
  values: 200_000,
};

/** The two results. `shift`: how far the outline may move, as a share of the model's largest side, before triangles are kept for it. */
export const RICH = { name: 'rich', bytes: 2_900_000, triangles: 80_000, shift: 0.0005, colour: 2_048, sheet: 2_048, other: 1_024 };
export const LIGHT = { name: 'light', bytes: 900_000, triangles: 16_000, shift: 0.002, colour: 512, sheet: 1_024, other: 256 };

/**
 * What the workshop opens at all: a file comes from anybody, and a small one can ask for any amount of memory. `values`: all
 * numbers read out of it; `points`: of all its pictures together; `corners` and `triangles`: as they stand, every place a shape stands in counted; `description`: bytes.
 */
export const READS = {
  file: 250_000_000,
  description: 64_000_000,
  values: 200_000_000,
  corners: 10_000_000,
  triangles: 10_000_000,
  nodes: 1_000_000,
  pieces: 200_000,
  materials: 20_000,
  pictures: 1_000,
  points: 2 ** 32,
};

/**
 * What the work takes: `{ seconds, memory }`, memory in bytes, from what is known before it starts. Measured: 4,000,000
 * triangles 32 s and 2.1 GB, 9,610,000 94 s and 4.6 GB; a picture of 16,384 points a side 5 s and 2.3 GB, with 16 bits
 * a colour 10 s and 4.3 GB. One picture is open at a time, all triangles are.
 */
export function needsOf(triangles, pictures) {
  const points = (p) => p.width * p.height, deep = (p) => p.kind !== 'png' || p.bytes[24] === 16;
  return {
    seconds: triangles * 1e-5 + pictures.reduce((s, p) => s + points(p) * (deep(p) ? 4e-8 : 3e-8), 0),
    memory: 2e8 + triangles * 530 + Math.max(0, ...pictures.map((p) => points(p) * (deep(p) ? 16 : 9))),
  };
}

/** A model's largest side outside this is asked about: nobody means a chair of 3 mm or of 3 km. Metres. */
export const LIKELY = [0.02, 200];
