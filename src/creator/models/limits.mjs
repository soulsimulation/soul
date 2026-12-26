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
 * numbers read out of it; `corners` and `triangles`: as they stand, every place a shape stands in counted; `description`: bytes.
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
};

/** A model's largest side outside this is asked about: nobody means a chair of 3 mm or of 3 km. Metres. */
export const LIKELY = [0.02, 200];
