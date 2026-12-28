# god help ways
When: up on a thing, into it.

A thing Souls can do nothing with is complete when it is only to be looked at. Else its record (`help acts`) says what
is walked on and climbed, in `geometry`: a ship's deck, a stage, a tower's platform. All in whole mm, in the thing's own
frame (`y` 0 the ground, `+z` the front), inside `bounds_mm`:

```json
"geometry": {"bounds_mm": [6000, 4000, 8000], "solids_mm": [[0, 0, 3000, 4000, 0, 0, 3000]],
  "floors": [{"top_mm": 3000, "size_mm": [6000, 8000], "at_mm": [0, 0]}],
  "ladders": [{"face": "front", "at_mm": 1000, "bottom_mm": 0, "top_mm": 3000}]}
```

- `floors`: each a level rectangle `size_mm` about its middle `at_mm`, at the height where it is drawn. Its edge, 0.34 m, is
  not stood on, so give 0.9 m each way at least; and 1.8 m of air above it.
- `ladders`: up the `front` (+z) or `back` (-z) of the bounds, `at_mm` along x, foot 0.6 m out. Its `top_mm` is a floor's, and that
  floor's edge lies at most 0.65 m behind that side of the bounds; further in, only stairs reach it.
- `stairs` instead: `[{"from_mm": [x, z], "to_mm": [x, z], "bottom_mm": 0, "top_mm": 3000, "width_mm": 1200}]`, a flight or
  a gangway from its foot to the floor's edge. No box of `solids_mm` where one walks.
- Neither is drawn by itself: put rungs, steps and the floor in `looks`. A floor up to 0.43 m high needs no way up.
- To be gone into: its boxes are its walls, a gap 0.9 m wide or more is the door. One box over all of it lets nobody in.
- A leaning top is no floor: make a level one over it. An uploaded model's own level tops: `god define <file> --tops`.

`god define` and `god make` answer `use` when Souls can do nothing there or cannot get up to its floor, with the rows to add.
Copy them into `geometry` in your record (after `make`: in the file its `saved` names), define that file, place the new one
and remove the old one. A Soul goes up with `act <floor id>`; `god look <id>` says what Souls can do there.
