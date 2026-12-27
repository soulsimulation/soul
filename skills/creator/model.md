# god help model
When: any shape no kind has, written by code.

The library's kind is right? Place it. Nearly? `help make`. Plain blocks in flat colours do? A kit (`help kinds`).
What people will look at (a statue, a full stall, a boat, a ruin): write a script of 20 to 150 lines, with real
surfaces. No Blender, no download.

1. `node ~/.souls/soul.mjs god model dragon_statue` writes a script (a well):
   read it, write yours over it.
2. `node ~/.souls/models-own/dragon_statue.mjs` writes the `.glb` and a `-look.png` beside it, and what to `mend`.
3. **Open the picture**: front, left, behind, above, beside a person of 1.7 m. Is it what was asked?
   Mend, run again, twice at least. `make(..., { near: [[x,y,z],[x,y,z]] })` is a close view.
4. Do its `next`: `adopt ... --place`. Souls walk round it as round one closed box. A table, a seat: add
   `--like eden:table` (`help assets`). To go inside: no `--place`; in `~/.souls/kinds-own/mine.<name>.json` write
   its walls, `geometry.solids_mm`: `[[x, z, half width, half depth, 0, from, to], ...]`, mm; `define` it, `place` it.

Metres, degrees; `y` 0 the ground, `+z` the front, the middle at 0,0.

| Shape | |
|---|---|
| `box(w,h,d,{bevel})` `rod(r,h,{r2})` `ball(rx,ry,rz)` `lump(rx,ry,rz)` | stand on `y` 0; `lump` is a stone |
| `lathe([[r,y],...],{sides,smooth})` | an outline turned round: pots, towers, domes |
| `tube(path, width, {smooth,square,up})` | along points; `width` may be `(t) => metres`, t 0 to 1: limbs, horns, rope |
| `loft([ring, ...])` | a skin over rings: hulls, heads |
| `extrude([[x,y],...], depth, {bevel,holes})` | a flat outline made thick: signs, gears, arches |
| `wall([x,z], [x,z], {high,thick,course,holes:[{at,width,sill,top,arch}]})` | blocks in courses; `high` as `(m) => metres`: a ruin |
| `sheet((u,v) => [x,y,z], {thick})` | cloth, wings, leaves |

- Each takes `skin`. Then `.at(x,y,z) .turn(yaw,pitch,roll) .scale(n) .mirror() .rough(m) .tint(c) .warp(f)`.
  `join(a, b, ...)`; `row(n, [x,y,z], make)`, `around(n, make, {r})`.
- Skins: `wood stone brick plaster cloth metal rust scales glass glowing paint`, each `(colour, {...})`. Your own:
  `skin(name, { size, draw: (u,v,t) => ({ colour, high, rough }) })`, with `t.noise t.cells t.mix`.
- It looks made by bevels, parts that overlap, two or three skins, small differences (`dice(seed)`), wear.
- At most 80,000 triangles, 3 MB: half is plenty.
- A kit's or model's picture: `god look <file>`. It should ring, glow, turn: `help acts`.
