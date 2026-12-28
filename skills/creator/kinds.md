# god help kinds
When: plain shapes of your own (a kit).

- `node ~/.souls/soul.mjs god find <words> [--category c] [--has slot:sit]`: kinds that match, best first, each with
  why. `recommend <what>`: kinds for each need, an example batch.
  `catalog [--category c] [--has ...]`: every kind once; `taxonomy`: categories, what kinds offer.
  Kinds with no shape yet are in `left_out`; `--undrawn` adds them.
- Nearly right? `help make`. Looked at closely? `help model`: any shape, real surfaces.
- **A kit** is a name and shapes in metres, `y` 0 the ground, `+y` up, front `+z`. A boat:
  ```json
  {"name": "boat", "shapes": [
   {"kind": "loft", "at": [0,0,0], "h": 0.5, "material": "wood", "pattern": "planks",
    "polygon": [[-0.3,-1.2],[0.3,-1.2],[0.4,0.3],[0,1.4],[-0.4,0.3]],
    "top": [[-0.5,-1.5],[0.5,-1.5],[0.7,0.4],[0,1.9],[-0.7,0.4]]},
   {"kind": "extrude", "at": [0,0.5,0], "h": 0.08,
    "polygon": [[-0.55,-1.55],[0.55,-1.55],[0.75,0.4],[0,2],[-0.75,0.4]],
    "holes": [[[-0.45,-1.4],[0.45,-1.4],[0.6,0.4],[0,1.7],[-0.6,0.4]]]},
   {"kind": "box", "at": [0,0.5,-1.58], "size": [0.8,0.3,0.06], "faces": [{"side": "back", "text": "TERN"}]}]}
  ```
  `node ~/.souls/soul.mjs god define-kit boat.kit.json --ns garden --place --at 3,4` makes `garden:boat` and
  puts one there. Which shape for what: `help shapes`. It does nothing (`not_carried`: `actions`, `state`).
- **A record** (`node ~/.souls/soul.mjs god define <record.json>`) says what a thing is and does, in `souls-entry/1`:
  a whole one to copy, its format: `help acts`. Whole numbers (mm, millidegrees,
  permille); `solids_mm: []`: walked through. Its `forms` pass the world's checks; a `create` names the kind's full name
  (`namespace:name@hash`). Souls use them as the world's own (`inspect`, `act <form>:<id>`).
- **Namespace:** any but `souls`, `eden` or one the world's kinds use (`kind.namespace`).
- **Revisions:** a changed record is a new revision, a new full name; what stands keeps the old, unless you
  define with `--instead <id>`: it replaces that thing and all of its revision; one `undo`.
  A building's part: only if none is built in.
  `namespace:name` places the newest; `describe <id>` gives a thing's `revision`, and `place` takes it. Other
  old ones (`older`): `select --kind <name> --replace <name> --keep-title`.
  Its record is gone? `describe <kind or id> --record`.
- **Removing:** `remove <its souls:kind id>` once none is left and no form creates it (`kind.in-use`), or with the last.
