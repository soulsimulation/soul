# god help shapes
When: every shape and its fields.

One nearly like it? `help make` first. Round and grown, or looked at closely? `help model`.

A shape is `{"kind": "box", "at": [x, y, z], ...}`. In a kit (`define-kit`): metres and radians. In a record
(`looks.shape.shapes`, `help acts`): whole mm and millidegrees, `scale` and `glow` in thousandths.
`y` 0 is the ground, `+z` the front. `at` is the middle, but for the last four; a kit's `sweep` needs none.

| Shape | Its fields |
|---|---|
| `box`, `wedge`, `rbox` | `size` [width, height, depth], `round` |
| `cyl` | `r` at the foot, `r2` at the top, `h`, `segments`, `arc` |
| `cone` | `r`, `h`, `segments`, `arc` |
| `capsule` | `r`, `h` without its round ends, `segments` |
| `sphere` | `r`, `segments`, `arc` |
| `ring`, `torus` | `r`, `r2` its thickness, `segments`, `arc` |
| `arch` | `size`, `segments`, `arc` |
| `lathe` | `profile` [[radius, height], ...], `segments`, `arc` |
| `extrude` | `polygon` [[x, z], ...], `holes` [polygon, ...], `h` upwards, `round` |
| `loft` | `polygon` the foot, `top` as many corners, `h` |
| `sweep` | `path` [[x, y, z], ...], `r`, or `profile` [[across, up], ...] |

- Each also takes `yaw` (about the upright), `pitch`, `roll`; there is no `rot`. `scale` [x, y, z].
- Colour: `color` "#rrggbb", or `tint`, a name in the kit's `palette`, so that `recolor --part` finds it.
- `material`: wood, stone, plaster, brick, glass, metal, fabric, thatch, tile, ceramic, grass, water, sand, gravel,
  asphalt, cobble, dirt, rock, moss, mud, snow, leaf, bark, fur, feather, paint, plastic, paper, rubber, emissive;
  never a colour's name. `glow` 0 to 1.
- `segments` 3 to 32; 2 to 64 points; at most 512 shapes. No `repeat`, `mirror` or `$params`.
- A gap (a window, a ring, a grate): `holes`; `pitch` -1.5708 stands an extrude up.
- One outline growing into another (a hull, a hopper): `loft`.
- Boards, blocks, tiles (a deck, a wall, a roof): one shape with `pattern` planks, ashlar, shingles, marble or stripes.
- A name, a sign: `faces` [{"side": "front", "text": "OPEN"}] on a box.
- Half a dome, a bay: `arc`. A gutter, a moulding: `profile`.
- A gate, a porch: Souls walk through 0.6 x 1.8 m; `walk` in the answer tells.
- Over water (a bridge): `place` with the bank's height, `--at x,y,z`; `--at x,z` stands it on the bed.
- `check define-kit <file> --ns mine` says what a page would not draw, and sends nothing. `look <file>` draws it from
  four sides: open the picture before you define it.
