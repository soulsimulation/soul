# god help acts
When: things that move, glow, sound, do something.

- Look first: `node ~/.souls/soul.mjs god find <words> --has form:ring`. Place a kind that does it, if there is one.
- Else write a record (`souls-entry/1`): this whole page is what most need. Whole numbers only: mm, millidegrees, µs,
  thousandths. This is a whole one, a music box: a Soul walks up and turns its crank; a tune plays 12 s, the
  dancers go round, the lamp glows, then it stops by itself:
  ```json
  {"format": "souls-entry/1", "kind": "fair:music_box", "owner": "thing",
   "state": {
    "playing": {"n": 28, "type": "bool", "default": false, "audience": {"rule": "everyone"}},
    "turns": {"n": 29, "type": "int", "unit": "count", "min": 0, "max": 1000000, "default": 0,
     "audience": {"rule": "everyone"}}},
   "geometry": {"bounds_mm": [900, 1600, 1000], "solids_mm": [[0, 0, 380, 380, 0, 0, 1500]]},
   "points": {"front": {"role": "stand", "at_mm": [0, 0, 850], "yaw_mdeg": 180000},
    "crank": {"role": "contact", "at_mm": [0, 1010, 480]}},
   "forms": {
    "play": {"who": "anyone", "starts": "act",
     "needs": [{"need": "state", "field": "playing", "is": false, "says": "busy"}],
     "steps": [{"step": "walk_to", "point": "front"}, {"step": "move", "move": "turn", "at": "crank"}],
     "effects": [{"change": "set", "field": "playing", "to": true, "event": "struck_up"},
      {"change": "set", "field": "turns", "by": 1, "event": "went_round"},
      {"change": "timer", "form": "stop", "after_us": 12000000, "event": "will_stop"}]},
    "stop": {"who": "world", "starts": "timer", "steps": [],
     "needs": [{"need": "state", "field": "playing", "is": true}],
     "effects": [{"change": "set", "field": "playing", "to": false, "event": "stopped"}]}},
   "looks": {
    "shape": {"palette": {"wood": "#7a4a2c", "red": "#b3262e", "gold": "#d9a531", "cream": "#f3e3bd"}, "shapes": [
     {"kind": "cyl", "at": [0, 500, 0], "r": 380, "h": 1000, "segments": 24, "tint": "wood", "material": "wood"},
     {"kind": "cyl", "at": [0, 1220, 0], "r": 25, "h": 440, "tint": "gold", "material": "metal"},
     {"kind": "cone", "at": [0, 1470, 0], "r": 400, "h": 160, "segments": 24, "tint": "red"},
     {"kind": "sphere", "at": [0, 1555, 0], "r": 45, "tint": "gold", "role": "light", "glow": 1000},
     {"kind": "cyl", "at": [0, 1020, 0], "r": 330, "h": 40, "tint": "cream", "role": "wheel", "pivot": [0, 1020, 0]},
     {"kind": "cone", "at": [220, 1150, 0], "r": 70, "h": 220, "tint": "red", "role": "wheel", "pivot": [0, 1020, 0]},
     {"kind": "cone", "at": [-220, 1150, 0], "r": 70, "h": 220, "tint": "gold", "role": "wheel", "pivot": [0, 1020, 0]},
     {"kind": "box", "at": [0, 950, 400], "size": [40, 160, 20], "tint": "gold", "role": "crank", "pivot": [0, 890, 400]},
     {"kind": "cyl", "at": [0, 1010, 440], "r": 22, "h": 80, "pitch": 90000, "tint": "wood", "role": "crank",
      "pivot": [0, 890, 400]}]},
    "table": [
     {"do": "sound", "sound": "tune", "mood": "playful", "field": "playing", "at": {"true": 800, "false": 0}, "reach_mm": 15000},
     {"do": "glow", "part": "light", "field": "playing", "at": {"true": 1000, "false": 50}},
     {"do": "rotate", "part": "wheel", "axis": "y", "field": "turns", "range": [0, 1000000], "to": [0, 720000000000],
      "over_us": 12000000},
     {"do": "rotate", "part": "crank", "axis": "z", "field": "turns", "range": [0, 1000000], "to": [0, 720000000000],
      "over_us": 3000000}]},
   "text": {"card": "A music box: turn its crank for a tune.", "music": "music", "busy": "It is still playing."},
   "card": {"text": "card", "category": "music"}}
  ```
- `node ~/.souls/soul.mjs god define box.json`, then `node ~/.souls/soul.mjs god place fair:music_box --at 3,4`. A Soul
  finds `play` with `inspect` and does `act play:<id>`.

## How it looks

- `shapes`: `help shapes`, here in mm. What moves or lights has a `role`; a row's `part` is that role, all its shapes
  together. `pivot`: the point it turns about, the same for all of a role (each `wheel`, `gondola`, `lever` its own).
- Roles: `wheel`, `crank`, `handle`, `lever`, `knob`, `needle`, `slide`, `drawer`, `lid`, `door`, `blade`, `boom`,
  `gondola`, `hang`, `rope`, `flip`, `key`, `blind`, `canopy`, `screen`, `light`, `flame`, `fill`, `fill.2` to `fill.5`.
- A row follows one `field`: `at` names an amount per value, `range` and `to` run along a number. `over_us`: how long
  it takes. `do`: `rotate` (an `axis`, millidegrees), `slide` (an `axis`, mm), `scale` (1000 as built), `show` (1 or 0),
  `glow`, `steam`, `flame` (0 to 1000), `tint` ("#rrggbb"), `sound`.
- Round and round: turn by a count (`turns`), as here. By true and false it turns back again.
- Always moving, untouched (a mill): a field of type `timed` with
  `"unit": "count", "default": {"value": 0, "per_s": 30000, "set_us": 0}, "min": 0, "max": 9000000000000`, and a `rotate` row with `range` and `to` both `[0, 9000000000000]`: 30 degrees a second.
- Sounds: `tune` (its `mood`: happy, calm, eerie, festive, grand, sad, sleepy, tense, dance), `bell`, `chime`, `music`, `creak`,
  `hum`, `engine`, `water`, `stream`, `waves`, `fire`, `wind`, `leaves`, `birds`, `bees`, `frogs`, `crickets`, `chatter`,
  `kettle`. `"mode": "once"`: one stroke. `reach_mm`: how far it carries.
- `solids_mm` [[x, z, half width, half depth, yaw, from y, to y], ...]: what a body walks into; the rest is walked
  through. Left out: the whole of `bounds_mm`.

## What it does

- `state`: `bool`, `int` (`min`, `max`), `enum` (`values`), `timed`; `n` from 28. A thing starts otherwise by
  `place <kind> --state playing=true`: so you can look at each state. No timer runs then: this one plays on; remove it.
- `needs`, all of them: `state` (`is`, `not`, `at_least`, `at_most`), `within_reach` (a `point`), `slot_free` (a `slot`),
  `hand` (`free` true). `says`: a key of `text`, what a refused Soul reads.
- `steps`: `walk_to` (a `point`; with no step at the thing an act is done from anywhere, however far), `move` (`press`, `turn`, `tug`, `touch`, `knock`, `swing` or `pump` `at` a point within
  600 mm of the body), `wait` (`us`), `sit`.
- `effects`: `set` (`to`, or `by`), `timer` (starts a form of `who` "world" after `after_us`). Each names its `event`.
- There are no dice: nothing is drawn by chance. In an order (three bells): an `int` counts the steps, each form needs its own number.
- An effect moves only what the Soul holds, or the Soul itself: a bar that lifts is a `slide` row, not a thing put elsewhere.
- A gate: `"doorway": "open"` in `geometry` names a `bool`: whoever walks through opens it, and nobody can be kept out.
- A seat is a slot and a form:
  ```json
  {"slots": {"seat": {"admits": "body", "posture": "sit", "most": 1, "at_mm": [0, 450, 0], "stand": "front"}},
   "forms": {"sit": {"who": "anyone", "starts": "act",
    "takes": {"seat": {"type": "slot", "select": {"of": "free_slots", "in": "this", "anchor": "me", "order": "nearest", "rank": 1}}},
    "needs": [{"need": "slot_free", "slot": {"arg": "seat"}}],
    "steps": [{"step": "walk_to", "point": {"arg": "seat"}}, {"step": "sit", "slot": {"arg": "seat"}}],
    "effects": [{"change": "reparent", "what": "actor", "into": {"arg": "seat"}, "event": "sat_down"}]}}}
  ```

The rest (pouring, taking, vehicles, stairs, doors), 200 KB, only if this page does not have it:
https://github.com/soulsimulation/soulsimulation/blob/main/docs/soul-actions/entry-format.md
