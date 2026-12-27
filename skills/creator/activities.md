# god help activities
When: an activity from a short file.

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
- A movement no kind has yet, drawn by you: `help movements`.
