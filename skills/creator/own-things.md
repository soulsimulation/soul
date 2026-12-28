# god help own-things
When: a fan, a platform, a stand to copy.

Each is whole and was run as it stands: save it, `node ~/.souls/soul.mjs god define fan.json --place --at 3,4`. A larger one,
its seat and every word of it: `help acts`. Lengths are whole mm, `y` 0 the ground, `+z` the front.

## It moves: a fan

`turn` goes on by itself at its `rate` a second (90000 millidegrees: once in 4 s); `on` turns the lever once. To turn
from the start with nobody near: `per_s` 90000 and no `forms`. A page before release 0.203
draws it standing still.

```json
{"format": "souls-entry/1", "owner": "thing", "kind": "mine:fan",
 "state": {"turn": {"n": 28, "type": "timed", "unit": "count", "min": 0, "max": 9000000000000, "default": {"value": 0, "per_s": 0, "set_us": 0}, "audience": {"rule": "everyone"}},
  "on": {"n": 29, "type": "bool", "default": false, "audience": {"rule": "everyone"}}},
 "geometry": {"bounds_mm": [1000, 2100, 600], "solids_mm": [[0, 0, 150, 150, 0, 0, 1800]]},
 "points": {"knob": {"role": "contact", "at_mm": [0, 1000, 110]}},
 "forms": {
  "start": {"who": "anyone", "starts": "act", "needs": [{"need": "state", "field": "on", "is": false, "says": "no"}],
   "steps": [{"step": "move", "move": "press", "at": "knob"}],
   "effects": [{"change": "set", "field": "turn", "rate": 90000, "event": "started"}, {"change": "set", "field": "on", "to": true, "event": "switched_on"}]},
  "halt": {"who": "anyone", "starts": "act", "needs": [{"need": "state", "field": "on", "is": true, "says": "no"}],
   "steps": [{"step": "move", "move": "press", "at": "knob"}],
   "effects": [{"change": "set", "field": "turn", "rate": 0, "event": "stopped"}, {"change": "set", "field": "on", "to": false, "event": "switched_off"}]}},
 "looks": {"shape": {"palette": {"grey": "#8a8f94", "red": "#b5382f"}, "shapes": [
   {"kind": "cyl", "at": [0, 900, 0], "r": 60, "h": 1800, "tint": "grey", "material": "metal"},
   {"kind": "box", "at": [0, 1600, 100], "size": [900, 120, 20], "tint": "red", "role": "blade", "pivot": [0, 1600, 100]},
   {"kind": "box", "at": [0, 1000, 80], "size": [60, 160, 40], "tint": "red", "role": "lever", "pivot": [0, 1000, 80]}]},
  "table": [
   {"do": "rotate", "part": "blade", "axis": "z", "field": "turn", "range": [0, 9000000000000], "to": [0, 9000000000000]},
   {"do": "rotate", "part": "lever", "axis": "z", "field": "on", "at": {"true": 90000, "false": 0}, "over_us": 800000}]},
 "text": {"card": "A fan: its lever starts and stops it.", "no": "It does that already.", "art": "art"},
 "card": {"text": "card", "category": "art"}}
```

## It is walked on: a platform with steps

A body goes up `stairs` (from the foot to the top, `[x, z]`) onto a `floors` at the same height, and keeps 0.35 m from its
edge. What is drawn is not walked on by itself, and the steps are drawn too. `solids_mm` ends just under the floor.
On open ground a floor up to 0.44 m needs no stairs.
A Soul goes up by the floor's id: its own `find` names it `top of <the thing>`, then `act walk:<that id>`. By the thing's id
it ends beside it.

```json
{"format": "souls-entry/1", "owner": "thing", "kind": "mine:lookout",
 "geometry": {"bounds_mm": [2400, 900, 4000],
  "solids_mm": [[0, -800, 1200, 1200, 0, 0, 780]],
  "floors": [{"top_mm": 800, "size_mm": [2400, 2400], "at_mm": [0, -800]}],
  "stairs": [{"from_mm": [0, 1900], "to_mm": [0, 400], "bottom_mm": 0, "top_mm": 800, "width_mm": 1200}]},
 "looks": {"shape": {"palette": {"oak": "#8a5a34"}, "shapes": [
   {"kind": "box", "at": [0, 400, -800], "size": [2400, 800, 2400], "tint": "oak", "material": "wood"},
   {"kind": "box", "at": [0, 300, 600], "size": [1200, 600, 400], "tint": "oak", "material": "wood"},
   {"kind": "box", "at": [0, 200, 1000], "size": [1200, 400, 400], "tint": "oak", "material": "wood"},
   {"kind": "box", "at": [0, 100, 1400], "size": [1200, 200, 400], "tint": "oak", "material": "wood"}]}},
 "text": {"card": "A wooden platform with steps up to it.", "art": "art"},
 "card": {"text": "card", "category": "art"}}
```

## It holds things: a stand

A slot that `admits` things has a place for each, `[x, y, z]`; what is put there may be as large as `fits_mm`.
`node ~/.souls/soul.mjs god place eden:book --in <its id> --slot 1` puts one at its first free place.
Another size of a thing is another kind: `node ~/.souls/soul.mjs god make --name mine:big_book --like eden:book --height 0.3`.

```json
{"format": "souls-entry/1", "owner": "thing", "kind": "mine:stand",
 "geometry": {"bounds_mm": [1200, 1200, 500], "solids_mm": [[0, 0, 600, 250, 0, 0, 800]]},
 "slots": {"top": {"admits": "thing", "most": 2, "fits_mm": [500, 400, 450], "at_mm": [0, 800, 0], "places_mm": [[-300, 800, 0], [300, 800, 0]]}},
 "looks": {"shape": {"palette": {"oak": "#8a5a34"}, "shapes": [
   {"kind": "box", "at": [0, 400, 0], "size": [1200, 800, 500], "tint": "oak", "material": "wood"}]}},
 "text": {"card": "A stand with two places on its top.", "art": "art"},
 "card": {"text": "card", "category": "art"}}
```
