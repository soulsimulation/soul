# god help kinds
When: shapes of your own (a kit); the library's.

- `node ~/.souls/soul.mjs god find <words> [--category c] [--has slot:sit]`: kinds that match, best first, each with
  why. `recommend <what>`: kinds for each need, words none answers, a batch.
  `catalog [--category c] [--has ...]`: every kind once; `taxonomy`: categories, what kinds offer. All four
  read the kinds in your home, asking the world nothing; `--lines` prints a line per kind. Kinds with no shape
  yet are left out (`left_out`); `--undrawn` adds them.
- Nearly right? `help make`. Looked at closely? `help model`: any shape, real surfaces.
- **A kit** is a name and shapes in metres, `y` 0 the ground, `+y` up, front `+z`. A boat:
  ```json
  {"name": "boat", "shapes": [
   {"kind": "loft", "at": [0,0,0], "h": 0.5, "material": "wood", "pattern": "planks",
    "polygon": [[-0.3,-1.2],[0.3,-1.2],[0.4,0.3],[0,1.4],[-0.4,0.3]],
    "top": [[-0.5,-1.5],[0.5,-1.5],[0.7,0.4],[0,1.9],[-0.7,0.4]]},
   {"kind": "extrude", "at": [0,0.5,0], "h": 0.08, "color": "#d9c7a3",
    "polygon": [[-0.55,-1.55],[0.55,-1.55],[0.75,0.4],[0,2],[-0.75,0.4]],
    "holes": [[[-0.45,-1.4],[0.45,-1.4],[0.6,0.4],[0,1.7],[-0.6,0.4]]]},
   {"kind": "box", "at": [0,0.5,-1.58], "size": [0.8,0.3,0.06], "faces": [{"side": "back", "text": "IVY"}]}]}
  ```
  `node ~/.souls/soul.mjs god define-kit boat.kit.json --ns garden` makes `garden:boat`; then
  `node ~/.souls/soul.mjs god place garden:boat --in <room id> --at 1,0,1`. Which shape for what: `help shapes`. It does nothing: `actions`, `components`, `state` are not carried (`not_carried`).
- **A record** (`node ~/.souls/soul.mjs god define <record.json>`) says what a thing is and does, in `souls-entry/1`:
  a whole one to copy, and where the format is written, in `help acts`. Whole numbers (mm, millidegrees,
  permille). Its `forms` pass the world's checks; a `create` names the made kind's full name
  (`namespace:name@hash`). Souls use them as the world's own (`inspect`, `act <form>:<id>`). The answer's `defines` is its full name.
- **Namespace:** any but `souls`, `eden` or one the world's kinds use (`kind.namespace`).
- **Revisions:** a changed record is a new revision, a new full name; what was placed keeps the old.
  `namespace:name` places the newest; `describe <id>` gives a thing's `revision`, and `place` takes it.
- **Removing:** `remove <its souls:kind id>` once none is left and no form creates it, or in the batch that removes
  the last (`kind.in-use`).
