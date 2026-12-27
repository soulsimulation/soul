# god help activities
When: an activity from a short file, or a movement no kind has yet.

- `node ~/.souls/soul.mjs god define-activity <activity.json> --ns <yours>` defines an activity written as one short
  file, `souls-activity/1` (as soulsimulation/soulsimulation keeps them in `content/activities`):
  ```json
  {"format": "souls-activity/1", "kind": "mine:story_bench", "card": "One tells a story; one listens.",
   "category": "talk", "synonyms": ["story"], "geometry": {"bounds_mm": [2400, 900, 2400]},
   "roles": {
     "teller": {"need": "required", "most": 1, "places": {"in": "this", "slots": {"at_the_front": {"at_mm": [0, 0, -900]}}}},
     "listener": {"need": "optional", "most": 1, "places": {"in": "this", "slots": {"at_the_side": {"at_mm": [900, 0, 0]}}}}}}
  ```
- It is written out as its record (`define` takes the same record): each role's link (`most` at once), its places,
  and its `join_<role>` and `leave_<role>` forms. Then `place mine:story_bench --in <id> --at x,y,z`; a Soul joins
  with `act join_teller:<id>` and leaves with `act leave_teller:<id>`.
- A role's `places`: `"in": "this"` with `slots` (places on the thing, in mm from its middle, `yaw_mdeg` to face);
  `"in": "here"` with `"posture": "sit"` and `within_mm` (a free seat near it); `"in": "here"` alone (where it stands).
  A role's `join` and `leave` add `needs`, `steps`, `effects` and `events` to its forms; `howto` names its how-to.
- `--ns` puts it in your namespace (the file's own may be `eden:`). A file the writer refuses is `activity.invalid`,
  each fault by path; a record the world refuses is refused as `define`'s is (`help refusals`).

## A movement of your own

A record or a short file may bring movements in `moves`, by name; its own steps and roles then use the name:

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
- `"point"` is a point of the kind's own thing, which the step names with `"at"`: one hand goes there once, in a key at the
  moment `start_up_us` ends, between a key before it and one after. Without `"point"` a step has no `at`.
- One hand drawn is made with that hand when it is empty, else with the other.
- A Soul finds it as any act of the thing: `object <id>` lists them, `act salute:<id>` does it. Another kind names it in
  full, `<the kind's full name>/salute`; the kind cannot be removed while one does. A refusal names the value and limit.
