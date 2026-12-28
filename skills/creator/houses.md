# god help houses
When: a house of your own, with storeys.

- A kit says a `building`, in metres. The world makes its rooms, stairs and a door that opens:
  ```json
  {"name": "round tower", "building": {"round": 6, "storeys": ["hall", "library", "reading room"], "windows": 3}}
  ```
  `node ~/.souls/soul.mjs god define-kit tower.kit.json --ns mine` makes `mine:round_tower`; then
  `node ~/.souls/soul.mjs god place mine:round_tower --at 12,-8`. `check define-kit ...` says what is wrong, sends nothing.
- Its ground plan, one of: `round` (how wide), `size` [width, depth], `polygon` [[x, z], ...], its corners in order (an L, five sides).
- `storeys`: from the ground up, each a name or `{"name": "hall", "high": 4}`; else 3 m.
- Several rooms on a storey: a list of their names, `"storeys": [["kitchen", "hall", "bedroom", "bedroom"], ["studio", "bath"]]` with `"size": [10, 8]`
  (`{"rooms": [...], "high": 3.4}` for its height). Each gets the ground its name asks (a bath little, a living room much), a door, and a window where it
  has an outer wall; the entrance and the stairs are in the hall, else in the room best walked
  through. Straight walls only: `size`, or a `polygon` along x and z.
- `doors`: `[{"side": "front", "wide": 1.2}]`; a side is `front`, `back`, `left` or `right`; a leaf is as high as it is wide allows: 1.45 m wide at most in
  a storey of 3 m. `"leaf": false` is an open way of up to 4 m,
  `"open": true` a door that starts open. One at the front if unsaid.
- `windows`: how many a storey (as fits its walls if you say nothing; a storey of several rooms has one for each at least), or
  `{"each": 3, "wide": 0.8, "high": 1.1, "sill": 1}`. `stairs`: `{"wide": 1}`; they climb along the wall. `wall`: `{"thick": 0.2}`. `roof`: `gable` (with a `size`), `cone`, `flat` or `none`.
- Colours: the kit's `palette` names `wall`, `floor`, `stair`, `rail`, `roof`, `trim`, `glass`. The kit's own `shapes` are drawn beside it; at most 96 together, about six storeys.
- What finds no room (stairs, a door) is refused with what to change. Another size is another kind.
- It comes furnished by its rooms' names (`--bare`: empty; `furnish <id>` later): bath, toilet, kitchen, dining, living, bedroom, nursery, playroom,
  studio, office, library, workshop, store, pantry, laundry, attic, music, hall, or other words for these; `cafe`, `shop`, `classroom` too. An
  unknown name: a lamp (`notes`); `dropped`: what found no place, and why. `describe <id>` lists rooms.
