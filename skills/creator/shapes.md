# god help shapes
When: every shape and its fields.

First: is there one nearly like it? `help make` changes its size, colour and parts, and it keeps what Souls do with it.

A shape is `{"kind": "box", "at": [x, y, z], ...}`. In a kit (`define-kit`): metres and radians. In a record
(`looks.shape.shapes`, `help acts`): whole mm and millidegrees, `scale` and `glow` in thousandths.
`y` 0 is the ground, `+z` the front. `at` is the middle, but for the last three; a kit's `sweep` needs none.

| Shape | Its fields |
|---|---|
| `box`, `wedge`, `rbox` | `size` [width, height, depth], `round` |
| `cyl` | `r` at the foot, `r2` at the top, `h`, `segments` |
| `cone` | `r`, `h`, `segments` |
| `capsule` | `r`, `h` without its round ends, `segments` |
| `sphere` | `r`, `segments` |
| `ring`, `torus` | `r`, `r2` its thickness, `segments`, `arc` |
| `arch` | `size`, `segments` |
| `lathe` | `profile` [[radius, height], ...], `segments` |
| `extrude` | `polygon` [[x, z], ...], `h` upwards, `round` |
| `sweep` | `path` [[x, y, z], ...], `r`: a pipe, a branch, a rail |

- Each also takes `yaw` (about the upright), `pitch`, `roll`; there is no `rot`. `scale` [x, y, z].
- Colour: `color` "#rrggbb", or `tint`, a name in the kit's `palette`, so that `recolor --part` finds it.
- `material`: wood, stone, plaster, brick, glass, metal, fabric, thatch, tile, ceramic, grass, water, sand, gravel,
  asphalt, cobble, dirt, rock, moss, mud, snow, leaf, bark, fur, feather, paint, plastic, paper, rubber, emissive;
  never a colour's name. `glow` 0 to 1.
- `segments` 3 to 32; 2 to 64 points; at most 96 shapes. No holes, no loft, no `pattern`,
  no `repeat`, `mirror` or `$params`.
- `check define-kit <file> --ns mine` says what a page would not draw, and sends nothing. Then look: `look <id>`.
- **A house one can go into** is walls with a gap, from the ground up: 0.95 m wide lets every Soul through (0.7 m most),
  1.9 m high, with as much height inside. A floor is at most 0.11 m high: a higher one is a wall. The answer's `walk`
  says what came of it: "one can walk in from its front, 0.9 m wide", or "closed all round". Then place a chair in it.
  One storey only: floors above and stairs are said in a record. Your own `geometry.solids_mm` in a record wins.
