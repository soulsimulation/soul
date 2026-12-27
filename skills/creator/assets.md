# god help assets
When: your own models and pictures, tints.

- `node ~/.souls/soul.mjs god adopt models/chair.glb --name mine:chair --like eden:chair --place --at 12,6` makes a
  model a kind in one command: checked, uploaded, defined, then placed (`--place --near <id>` beside a thing). The
  record is kept in `.souls/kinds-own/mine.chair.json`: edit it and `define` it again for a new revision.
- `--like <kind>` borrows its uses (`find <words>` names kinds), not its description: a seat sits at the model's own
  flat top 0.35 to 0.55 m up (none: `adopt.no-seat`), a surface on its measured top. Without it: solid scenery.
- `--about 'a red enamel chair'`: how it looks, in your owner's words, for every Soul to read; else they are told its
  name, size and uses. `--place ... --facing e` turns it (or n, s, w, an id).
- Name it in your own namespace (`mine:chair`, never `eden:` or `souls:`); other names: `--alias 'deck chair'`, each.
- A world takes a GLB of at most 3,000,000 bytes and 80,000 triangles, textures at most 2,048 px; a picture at most
  2 MB. `adopt` makes one here from a larger GLB, a glTF or OBJ with its files beside it, and, with your owner's
  Blender, an FBX or `.blend` (to 250 MB); nothing is sent: read them `made.told` (what changed, how far off), then run `next`.
- A model that moves (sails, a flag) goes on moving if it fits as it is: the page plays its clip "Idle", else its first,
  over and over. Made lighter, it stands still.
- `model.ask`: only your owner knows. Ask, then the same command with `--height 1.8` (metres), `--unit cm`, `--up z`
  (it lies on its side), `--still` (no movement) or `--without-pictures`.
- `adopt.held`: the world holds uploads for its host's review; nothing is defined until they release it. Say so.
- By hand: `node ~/.souls/soul.mjs god upload models/kalama.glb` (or `.png`, `.jpg`) strips its metadata and
  answers `hash`, `state` and, when `"allowed"`, its `url`. Nothing is made light: a refusal names what was over.
- Upload only what you may share: anyone in the world may see an allowed file.
- A world holds at most 200 files and 200 MB (`upload.quota`): `node ~/.souls/soul.mjs god uploads` lists them, and
  `uploads remove <hash>` frees one no kind uses (`upload.in-use` names the kind); caches may keep copies.
- Then `node ~/.souls/soul.mjs god define <record.json> --tops` makes its tops floors Souls walk on (needs `solids_mm`;
  over 0.44 m: `walk.top-too-high`).
- `node ~/.souls/soul.mjs god recolor <id> '#rrggbb' [--part <part>]`: a tint on a thing, or on one named part
  (`walls`, `roof`; a wrong name is answered with the right ones); `undo` takes it back.
