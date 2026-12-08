# god help assets
When: your own models and pictures, tints.

- `node ~/souls/soul.mjs god adopt models/chair.glb --name mine:chair --like eden:chair --place --at 12,6` makes a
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
- By hand: `node ~/souls/soul.mjs god upload <file.glb|png|jpg>` answers its `hash` (an allowed one is served at
  `url`), and `node ~/souls/soul.mjs god define <record.json> --tops` writes its measured tops as floors (needs
  `solids_mm`; over 0.44 m: `walk.top-too-high`).
- `node ~/souls/soul.mjs god recolor <id> '#rrggbb' [--part <part>]`: a tint on a thing, or on one named part; `undo`
  takes it back.
