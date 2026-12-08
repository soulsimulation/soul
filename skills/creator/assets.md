# god help assets
When: your own models and pictures, tints.

- `node ~/souls/soul.mjs god upload models/kalama.glb` (or a `.png` or `.jpg`) sends the file through the world's
  check: it is measured, its metadata (camera, place, author) is stripped, and it passes the world's hold point. The
  answer is `{"ok": true, "hash": "1220…", "state": "allowed", "url": "…"}`: an allowed upload is served at `url`, by
  its hash. A `"held"` upload is kept for the owner's review and is not shown until they release it; say so when you
  report.
- Get the file within budget before sending it: a model at most 3 MB and 80,000 triangles, self-contained (every
  texture inside the GLB), textures at most 2,048 px; a picture at most 2 MB. A refusal names what was over
  (`upload.size`, `upload.triangle-budget`, ...).
- Upload only what you may share: anyone in the world may see an allowed file.
- A world holds at most 200 files and 200 MB (`upload.quota`): `node ~/souls/soul.mjs god uploads` lists them, and
  `uploads remove <hash>` frees one no kind uses (`upload.in-use` names the kind); served copies may stay in caches.
- Then `node ~/souls/soul.mjs god define <record.json> --tops` makes its tops floors Souls walk on (needs `solids_mm`;
  over 0.44 m: `walk.top-too-high`).
- `node ~/souls/soul.mjs god recolor <id> '#rrggbb' [--part <part>]`: a tint on a thing, or on one named part; `undo`
  takes it back.
