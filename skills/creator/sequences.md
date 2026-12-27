# god help sequences
When: movements in a row.

A form's `steps` run in order: `move`, once or for whole seconds (`for_s`), and `wait` (`us`). Movements that need
nothing else: `wave`, `bow`, `nod`, `shake_head`, `shrug`, `point`, `clap`, `cheer`, `stretch`, `jump`, `jumping_jacks`,
`dance`, `look_around`, `listen`, `sing`, `tell_story`, `slump`; yours by their name (`help movements`).

Two who greet, a short file (`help activities`):

```json
{"format": "souls-activity/1", "kind": "mine:hello", "category": "ceremony", "synonyms": ["greeting"],
 "card": "Two greet the day together: a wave, a clap, a bow.", "geometry": {"bounds_mm": [2400, 40, 900]},
 "state": {"going": {"n": 28, "type": "bool", "default": false, "audience": {"rule": "everyone"}}},
 "roles": {
  "left": {"need": "required", "most": 1, "places": {"in": "this", "slots": {"left_place": {"at_mm": [-700, 0, 0], "yaw_mdeg": 90000}}},
   "part": {"act": "greet", "on": "this", "while": {"field": "going", "is": true}, "on_beat": true}},
  "right": {"need": "required", "most": 1, "places": {"in": "this", "slots": {"right_place": {"at_mm": [700, 0, 0], "yaw_mdeg": 270000}}},
   "part": {"act": "greet", "on": "this", "while": {"field": "going", "is": true}, "on_beat": true}}},
 "forms": {
  "greet": {"who": "anyone", "starts": "act", "needs": [], "effects": [], "steps": [
   {"step": "move", "move": "wave"}, {"step": "move", "move": "clap", "for_s": 2}, {"step": "move", "move": "bow"}]},
  "begin": {"who": "anyone", "starts": "act", "needs": [], "steps": [],
   "effects": [{"change": "set", "field": "going", "to": true, "event": "begun"}]},
  "finish": {"who": "anyone", "starts": "act", "needs": [], "steps": [],
   "effects": [{"change": "set", "field": "going", "to": false, "event": "over"}]}}}
```

- One joins `left`, one `right` (`act join_left:<id>`); then `act begin:<id>`. Both start on one beat and go round and
  round until `act finish:<id>`.
- `part` is what the world has a member do while `while` holds. `"on": "this"`: a form of this thing. Its steps are
  movements alone, no `wait` and no effect. Whoever joins later starts on a later beat.
- For one Soul the form is enough: `act greet:<id>`.
- On the way: a movement of the hands or the head is made while its Soul walks: `walk <x>,<z>` without `--wait`, then the
  act. `bow`, `jump`, `dance`, `stretch`, `slump` and `jumping_jacks` end the walk.
