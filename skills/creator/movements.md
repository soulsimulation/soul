# god help movements
When: a movement of your own.

A kind's record (`help acts`) or a short activity file (`help activities`) may bring movements in `moves`, by name; its own
steps and roles then use the name:

```json
"moves": {"salute": {"claims": ["manipulator"], "blocks": ["manipulator"], "cancels_on": ["claim_taken"],
  "effector": "hand", "reach_mm": 700, "phases": {"start_up_us": 600000, "recovery_us": 1400000},
  "draw": {"keys": [{"at_permille": 0, "hands": [null, [60, 20, -600]]},
    {"at_permille": 300, "hands": [null, [200, 130, 170]]}, {"at_permille": 700, "hands": [null, [200, 130, 170]]},
    {"at_permille": 1000, "hands": [null, [60, 20, -600]]}]}}},
"forms": {"salute": {"who": "anyone", "starts": "act", "needs": [], "effects": [],
  "steps": [{"step": "move", "move": "salute"}]}}
```

- Each key is a moment (`at_permille`, thousandths of the whole) and `hands`: `[left, right]`, each
  `[forward, outward, up]` in mm from its shoulder, at most 700, a place on its own body (`"brow"`, `"heart"`,
  `"hip"`, `"mouth"`), `"point"` (below), or null for a hand it leaves alone. A key may add
  `lean_mrad` (forward), `side_mrad` (to the side), `look_mrad` (head down), `hop_mm`, `feet_mm` (feet apart) and
  `curl_permille` (`[left, right]`, 1000 a fist). `"loop": true` goes round while the act goes on.
- `claims` names what it moves: `manipulator` a hand, `gaze` the head, `locomotion` a lean, a hop or the feet. The
  phases add up to its length: half a second to a minute.
- `"uses_held": true` makes it with the thing in the hand; without it the hand it needs must be empty (`hands-full`).
- It moves one body where it stands: no steps, no turn, and no other body.
- From afar a movement is read only when the hands leave the body's outline: to the side or above the head. Hands that go
  only forward hardly show from the front, and a slow, small one is not read at all.
- `"point"` is a point of the kind's own thing, which the step names with `"at"`: one hand goes there once, in a key at the
  moment `start_up_us` ends, between a key before it and one after. Without `"point"` a step has no `at`.
- One hand drawn is made with that hand when it is empty, else with the other.
- A Soul finds it as any act of the thing: `object <id>` lists them, `act salute:<id>` does it. Another kind names it in
  full, `<the kind's full name>/salute`; the kind cannot be removed while one does. A refusal names the value and limit.
