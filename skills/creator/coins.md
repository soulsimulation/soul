# god help coins
When: coins, points, tokens: a number that Souls earn and spend.

A Soul has no number of its own; the purse in its hand has. Two whole records, as in `help acts`. The purse:
```json
{"format": "souls-entry/1", "kind": "town:purse", "owner": "thing",
 "state": {"coins": {"n": 28, "type": "int", "unit": "count", "default": 10, "min": 0, "audience": {"rule": "everyone"}}},
 "geometry": {"bounds_mm": [100, 100, 100]}, "motion": {"how": "one_hand"}, "loose": {"ever": true},
 "looks": {"shape": {"palette": {"red": "#a03a3a"}, "shapes": [{"kind": "sphere", "at": [0, 50, 0], "r": 50, "tint": "red"}]}},
 "text": {"card": "A purse of coins."}, "card": {"text": "card"}}
```
The stall: an apple costs 3, sweeping up earns 2:
```json
{"format": "souls-entry/1", "kind": "town:stall", "owner": "thing",
 "state": {"coins": {"n": 28, "type": "int", "unit": "count", "default": 50, "min": 0, "audience": {"rule": "everyone"}}},
 "geometry": {"bounds_mm": [1200, 900, 600]}, "points": {"front": {"role": "stand", "at_mm": [0, 0, 700]}},
 "forms": {
  "buy": {"who": "anyone", "starts": "act", "steps": [{"step": "walk_to", "point": "front"}],
   "takes": {"purse": {"type": "thing", "select": {"of": "things", "kind": "town:purse", "in": "held", "anchor": "me", "order": "nearest", "rank": 1}}},
   "needs": [{"need": "enough", "says": "short"}, {"need": "hand", "free": true}],
   "effects": [{"change": "transfer", "field": "coins", "from": {"arg": "purse"}, "into": "this", "amount": 3, "event": "paid"},
    {"change": "create", "kind": "eden:apple", "into": "actor_hand", "event": "sold"}]},
  "sweep": {"who": "anyone", "starts": "act", "steps": [{"step": "walk_to", "point": "front"}, {"step": "wait", "us": 10000000}],
   "takes": {"purse": {"type": "thing", "select": {"of": "things", "kind": "town:purse", "in": "held", "anchor": "me", "order": "nearest", "rank": 1}}},
   "needs": [{"need": "enough", "says": "short"}],
   "effects": [{"change": "transfer", "field": "coins", "from": "this", "into": {"arg": "purse"}, "amount": 2, "event": "earned"}]}},
 "looks": {"shape": {"palette": {"wood": "#8a6a48"}, "shapes": [{"kind": "box", "at": [0, 450, 0], "size": [1200, 900, 600], "tint": "wood"}]}},
 "text": {"card": "Apples, 3 coins. Sweep up for 2.", "short": "too few coins"}, "card": {"text": "card"}}
```
- `define` both, `place` the stall and a purse for each Soul. A Soul does `act pick_up <purse id>`, then `act buy:<stall id>`.
- Whoever picks up a purse has its coins.
