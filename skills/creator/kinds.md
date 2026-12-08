# god help kinds
When: kinds of your own (a kit, a record); finding the library's.

- `node ~/souls/soul.mjs god find <words> [--category c] [--has slot:sit]`: kinds that match, best first, each with
  why. `recommend <what>`: kinds for each need, words no kind answers, an example batch.
  `catalog [--category c] [--has ...]`: every kind once; `taxonomy`: categories, what kinds offer. All four
  read the kinds in your home, asking the world nothing; `--lines` prints a line per kind. Kinds with no shape
  yet are left out (`left_out`); `--undrawn` adds them.
- No kind for what you need: define one. It is kept in the world as data (a `souls:kind` node at the root, in
  `describe`); then you place it like any other.
- **A kit** is quickest: a name and shapes in metres, `y` 0 the ground, `+y` up, front `+z`.
  ```json
  {"name": "birdbath", "box": [1, 1.2, 1],
   "shapes": [{"kind": "cyl", "at": [0, 0.4, 0], "r": 0.18, "h": 0.8, "material": "stone"},
              {"kind": "sphere", "at": [0, 0.9, 0], "r": 0.5, "material": "stone"}]}
  ```
  `node ~/souls/soul.mjs god define-kit birdbath.kit.json --ns garden` makes `garden:birdbath`; then
  `node ~/souls/soul.mjs god place garden:birdbath --in <room id> --at 1,0,1`. Shapes: `box`, `wedge`, `rbox`, `cyl`,
  `cone`, `capsule`, `sphere`, `ring`, `torus`, `arch`, `lathe`, `extrude`, `loft`, `sweep`; each needs `at`. Angles:
  radians. Write each out: `repeat`, `radial`, `mirror`, `$params` are refused (`kit.program`). Its
  `actions`, `components`, `state` are not carried (`not_carried`).
- **A record** (`node ~/souls/soul.mjs god define <record.json>`) says what a thing is and does, in `souls-entry/1`
  as the world's kinds (`kind`, `owner`, `state`, `points`, `slots`, `geometry` with `bounds_mm` and `parts`,
  `forms`, `text`). Whole numbers (mm, millidegrees, permille). Its `forms` pass the world's checks; a `create`
  names the made kind's full name (`namespace:name@hash`). Souls use them as the world's own (`inspect`, `act <form>:<id>`). The answer's `defines` is its full name.
- **Namespace:** any but `souls`, `eden` or one the world's kinds use (`kind.namespace`).
- **Revisions:** a changed record is a new revision, a new full name; what was placed keeps the old.
  `namespace:name` works while one revision exists; with several, copy the full name from `describe`.
- **Removing:** `remove <its souls:kind id>` once none is left and no form creates it, or in the batch that removes
  the last (`kind.in-use`).
