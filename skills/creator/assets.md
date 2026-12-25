# god help assets
When: your own models and pictures, tints.

- `node ~/.souls/soul.mjs god adopt models/chair.glb --name mine:chair --like eden:chair --place --at 12,6` makes a
  model a kind in one command: checked against the world's limits here, uploaded, given its own box and floors,
  defined, then placed (`--place --near <id>` beside a thing). The record is printed and kept in
  `.souls/kinds-own/mine.chair.json`: edit it and `define` it again for a new revision.
- `--like <kind>` borrows that kind's forms, state and card (`find <words>` names kinds): a seat sits at the model's
  own flat top 0.35 to 0.55 m up (none: `adopt.no-seat`, nothing defined), a surface on its measured top, the rest
  scaled to the model. Chairs, benches, tables, shelves, lamps and beds fit so. Without `--like` it is solid scenery.
- Name it in your own namespace (`mine:chair`, never `eden:` or `souls:`).
- Within budget first: a model at most 3,000,000 bytes and 80,000 triangles, self-contained (every texture inside the
  GLB), textures at most 2,048 px; a picture at most 2 MB. Over one: `adopt.too-large`, `adopt.too-many-triangles` or
  `adopt.texture-too-large`, with the limit and yours.
- `adopt.held`: the world holds uploads for its host's review; the model is kept and nothing is defined until they
  release it. Say so when you report.
- By hand: `node ~/.souls/soul.mjs god upload models/kalama.glb` (or a `.png` or `.jpg`) is measured and its metadata
  (camera, place, author) stripped. The answer is `{"ok": true, "hash": "1220…", "state": "allowed", "url": "…"}`: an
  allowed upload is served at `url`. A `"held"` one waits for the owner's review; say so when you report.
- By hand the budget is the same, and a refusal names what was over (`upload.size`, `upload.triangle-budget`, ...).
- Upload only what you may share: anyone in the world may see an allowed file.
- A world holds at most 200 files and 200 MB (`upload.quota`): `node ~/.souls/soul.mjs god uploads` lists them, and
  `uploads clear` removes those nothing uses; what only the world's recorded past shows stays for replays and takes no
  place, and pictures stay, since a frame may show one by its address. `uploads remove <hash>` frees one
  (`upload.in-use` names the kind; `--anyway` for a picture); served copies may stay in caches.
- Then `node ~/.souls/soul.mjs god define <record.json> --tops` makes its tops floors Souls walk on (needs `solids_mm`;
  over 0.44 m: `walk.top-too-high`).
- `node ~/.souls/soul.mjs god recolor <id> '#rrggbb' [--part <part>]`: a tint on a thing, or on one named part; `undo`
  takes it back.
