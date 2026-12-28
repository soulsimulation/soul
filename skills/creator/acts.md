# god help acts
When: a whole thing of your own to copy; what moves, glows, does something.

- Look first: `node ~/.souls/soul.mjs god find <words> --has form:ring`. Place a kind that does it, if there is one.
- Else write a record (`souls-entry/1`), this whole page is what most need. Here is a loom: each `//` line says
  what the next part is; put your own thing's there, and `node ~/.souls/soul.mjs god define loom.json --place --at 3,4`
  makes the kind and puts one there. Whole numbers only: mm, millidegrees, µs, thousandths; `y` 0 the ground, `+z` the front.
  ```json
  {"format": "souls-entry/1", "owner": "thing",
  // Your own name for it.
   "kind": "mine:loom",
  // What it remembers: a yes or no, a count. What moves, glows or sounds follows one of these.
   "state": {
    "weaving": {"n": 28, "type": "bool", "default": false, "audience": {"rule": "everyone"}},
    "rows": {"n": 29, "type": "int", "unit": "count", "min": 0, "max": 1000000, "default": 0, "audience": {"rule": "everyone"}}},
  // Its size [wide, high, deep]; what a body walks into: [x, z, half width, half depth, yaw, from y, to y], the rest is walked through.
   "geometry": {"bounds_mm": [1500, 1900, 1700],
    "solids_mm": [[0, -350, 750, 450, 0, 0, 1800], [0, 600, 400, 150, 0, 0, 450]]},
  // Where a Soul stands (350 mm clear of the solids), and what its hand goes to.
   "points": {"side": {"role": "stand", "at_mm": [850, 0, 600], "yaw_mdeg": -90000},
    "beater": {"role": "contact", "at_mm": [0, 950, 150]}},
  // Each place to sit or `lie`: the seat's top, where one looks (0 is the front), the point one gets there from.
   "slots": {"bench": {"admits": "body", "posture": "sit", "most": 1, "at_mm": [0, 450, 600], "yaw_mdeg": 180000, "stand": "side"}},
  // What Souls do: needs, steps of the body, what is different after. Leave `sit` as it is.
   "forms": {
    "sit": {"who": "anyone", "starts": "act",
     "takes": {"seat": {"type": "slot", "select": {"of": "free_slots", "in": "this", "anchor": "me", "order": "nearest", "rank": 1}}},
     "needs": [{"need": "slot_free", "slot": {"arg": "seat"}}],
     "steps": [{"step": "walk_to", "point": {"arg": "seat"}}, {"step": "sit", "slot": {"arg": "seat"}}],
     "effects": [{"change": "reparent", "what": "actor", "into": {"arg": "seat"}, "event": "sat_down"}]},
    "weave": {"who": "anyone", "starts": "act",
     "needs": [{"need": "state", "field": "weaving", "is": false, "says": "busy"}],
     "steps": [{"step": "move", "move": "tug", "at": "beater"}],
     "effects": [{"change": "set", "field": "weaving", "to": true, "event": "began"},
      {"change": "set", "field": "rows", "by": 1, "event": "wove_a_row"},
      {"change": "timer", "form": "rest", "after_us": 6000000, "event": "will_rest"}]},
    "rest": {"who": "world", "starts": "timer", "needs": [], "steps": [],
     "effects": [{"change": "set", "field": "weaving", "to": false, "event": "rested"}]}},
   "looks": {
  // Its colours by name; its shapes. Those of one `role` move or glow together, about its `pivot`.
    "shape": {"palette": {"oak": "#8a5a34", "dark": "#4b2f1d", "yarn": "#efe3c8", "red": "#b5382f", "glass": "#ffd28a"}, "shapes": [
     {"kind": "box", "at": [-690, 450, -350], "size": [80, 900, 800], "tint": "oak", "material": "wood"},
     {"kind": "box", "at": [690, 450, -350], "size": [80, 900, 800], "tint": "oak", "material": "wood"},
     {"kind": "box", "at": [-690, 1350, -400], "size": [80, 900, 90], "tint": "oak", "material": "wood"},
     {"kind": "box", "at": [690, 1350, -400], "size": [80, 900, 90], "tint": "oak", "material": "wood"},
     {"kind": "box", "at": [0, 1840, -400], "size": [1500, 90, 110], "tint": "dark", "material": "wood"},
     {"kind": "cyl", "at": [0, 890, 0], "r": 50, "h": 1380, "roll": 90000, "tint": "dark", "material": "wood"},
     {"kind": "box", "at": [0, 940, -350], "size": [1100, 8, 700], "tint": "yarn", "material": "fabric"},
     {"kind": "box", "at": [0, 947, -150], "size": [1100, 10, 300], "tint": "red", "material": "fabric", "role": "fill", "pivot": [0, 947, 0]},
     {"kind": "box", "at": [0, 1100, -400], "size": [1200, 420, 30], "tint": "dark", "role": "lever", "pivot": [0, 1100, -400]},
     {"kind": "capsule", "at": [-450, 975, -230], "r": 25, "h": 160, "roll": 90000, "tint": "dark", "role": "slide", "pivot": [-450, 975, -230]},
     {"kind": "cyl", "at": [810, 940, -700], "r": 170, "h": 40, "segments": 6, "roll": 90000, "tint": "dark", "role": "wheel", "pivot": [810, 940, -700]},
     {"kind": "sphere", "at": [0, 1730, -400], "r": 70, "tint": "glass", "role": "light", "glow": 1000},
     {"kind": "box", "at": [0, 425, 600], "size": [800, 50, 300], "tint": "oak", "material": "wood"},
     {"kind": "box", "at": [0, 200, 600], "size": [640, 400, 60], "tint": "dark"}]},
  // What each role does, and the field it follows: slides, turns a step a row, grows, glows, sounds.
    "table": [
     {"do": "slide", "part": "slide", "axis": "x", "field": "weaving", "at": {"true": 900, "false": 0}, "over_us": 1500000},
     {"do": "slide", "part": "lever", "axis": "y", "field": "weaving", "at": {"true": 90, "false": 0}, "over_us": 700000},
     {"do": "rotate", "part": "wheel", "axis": "x", "field": "rows", "range": [0, 1000000], "to": [0, 60000000000], "over_us": 2000000},
     {"do": "scale", "part": "fill", "axis": "z", "field": "rows", "range": [0, 12], "to": [100, 1000]},
     {"do": "glow", "part": "light", "field": "weaving", "at": {"true": 1000, "false": 200}},
     {"do": "sound", "sound": "creak", "field": "weaving", "at": {"true": 700, "false": 0}, "reach_mm": 12000}]},
  // What it is, and what a refused Soul reads (`says`).
   "text": {"card": "A loom: sit on its bench and weave, row by row.", "busy": "The shuttle is still running.", "art": "art"},
   "card": {"text": "card", "category": "art"}}
  ```
- Leave out what nobody asked for: a bench has only `sit`, and no `state`, `table`, lamp or sound; a statue has no `points`,
  `slots` or `forms` either.
- Rough first: a few shapes, placed, then `look <id>`. Then finer: `define ... --place` again, and `remove` the old one.
- A Soul finds `sit` and `weave` with `inspect` and does `act sit:<id>`, then `act weave:<id>`: from the seat, as it is in reach; one who stands walks up to the point.

## How it looks

- `shapes`: `help shapes`, here in mm. `pivot`: the same for all shapes of a role (each `wheel`, `gondola`, `lever`, `hang` its own).
- Roles: `wheel`, `crank`, `handle`, `lever`, `knob`, `needle`, `slide`, `drawer`, `lid`, `door`, `blade`, `boom`,
  `gondola`, `hang`, `rope`, `flip`, `key`, `blind`, `canopy`, `screen`, `light`, `flame`, `fill`, `fill.2` to `fill.5`.
- A row follows one `field`: `at` names an amount per value, `range` and `to` run along a number. `over_us`: how long
  it takes. `do`: `rotate` (an `axis`, millidegrees), `slide` (an `axis`, mm), `scale` (1000 as built), `show` (1 or 0),
  `glow`, `steam`, `flame` (0 to 1000), `tint` ("#rrggbb"), `sound`.
- Round and round: turn by a count (`rows`), as here; 360000 is a whole turn. By true and false it turns back again.
- Always moving, untouched (a mill): a field of type `timed` with
  `"unit": "count", "default": {"value": 0, "per_s": 30000, "set_us": 0}, "min": 0, "max": 9000000000000`, and a `rotate` row with `range` and `to` both `[0, 9000000000000]`: 30 degrees a second.
- Sounds: `tune` (its `mood`: happy, calm, eerie, festive, grand, sad, sleepy, tense, dance), `bell`, `chime`, `music`, `creak`,
  `hum`, `engine`, `water`, `stream`, `waves`, `fire`, `wind`, `leaves`, `birds`, `bees`, `frogs`, `crickets`, `chatter`,
  `kettle`. `"mode": "once"`: one stroke. `reach_mm`: how far it carries.

## What it does

- `state`: `bool`, `int` (`min`, `max`), `enum` (`values`), `timed`; `n` from 28. A thing starts otherwise by
  `place <kind> --state weaving=true`: so you can look at each state. No timer runs then: remove it after.
- `needs`, all of them: `state` (`is`, `not`, `at_least`, `at_most`), `within_reach` (a `point`), `slot_free` (a `slot`),
  `hand` (`free` true). `says`: a key of `text`, what a refused Soul reads.
- `steps`: `walk_to` (a `point`), `wait` (`us`), `sit`, `move` (`press`, `turn`, `tug`, `touch`, `knock`, `swing` or `pump`
  `at` a point the hand reaches, 600 mm; a first `move` walks up to it). With no step at the thing an act is done from anywhere, however far.
- `effects`: `set` (`to`, or `by`), `timer` (starts a form of `who` "world" after `after_us`). Each names its `event`.
- There are no dice: nothing is drawn by chance. In an order: an `int` counts the steps, each form needs its number.
- An effect moves only the Soul or what it holds: a bar that lifts is a `slide` row.
- A gate: `"doorway": "open"` in `geometry` names a `bool`: whoever walks through opens it, and nobody can be kept out.

The rest (pouring, taking, vehicles, stairs, doors), 200 KB, only if this page does not have it:
https://github.com/soulsimulation/soulsimulation/blob/main/docs/soul-actions/entry-format.md
