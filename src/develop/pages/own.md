# develop guide own
When: your owner wants a thing, an activity or a pace of their own in a world that runs here (`develop guide bench`).

All of it is data. Nothing is built; Souls use it at once. `<f>` is the world's folder, `<g>` the id of its ground.

- **A model they made** (GLB, at most 3 MB and 80,000 triangles):
  `<f>/god adopt <file.glb> --name mine:chair --like eden:chair --place --at 5,3`. `--like` is the thing whose use it takes
  over: `<f>/god find <words>` names some. The answer's `placed.names` holds its id; `<f>/soul act sit:<id> --wait` sits on it.
- **A thing from shapes,** or one that does something (rings, opens, lights): `<f>/god help kinds`, `<f>/god help acts`.
- **Something Souls do together:** one short file, a role for each part:
  ```json
  {"format": "souls-activity/1", "kind": "mine:story_mat", "card": "One tells a story; one listens.",
   "category": "talk", "synonyms": ["story"], "geometry": {"bounds_mm": [2400, 40, 2400]},
   "roles": {
    "teller": {"need": "required", "most": 1, "places": {"in": "this", "slots": {"front": {"at_mm": [0, 40, 0]}}}},
    "listener": {"need": "optional", "most": 3, "places": {"in": "here", "posture": "sit", "within_mm": 4000}}}}
  ```
  `<f>/god define-activity <file> --ns mine`, `<f>/god place mine:story_mat --in <g> --at -10,12`; then
  `<f>/soul Noor join <its id> teller`, and `leave <its id>`. A synonym of two words is written `story_time`.
  A listener needs a seat near it: `<f>/god place eden:chair --in <g> --at -8,13 --facing <its id>`.
  Without a model it is drawn as a plain block of its `bounds_mm`; a place in it lies at most 10 cm outside them.
  Turns, a count, moves of its own: `docs/soul-actions/new-activity.md` and `entry-format.md` in the sources; examples: `content/activities/`.
- **How fast Souls walk** (this world only, metres a second; 1.4, 2.5 and 4 are usual, 4 the most):
  `<bin>/worldd pace --dir <f>/world --walk 2.8 --jog 3.2 --run 4`, then `kill -USR1 <pid of run.sh>`: it counts from then on.
  `<bin>` is what `node v2/tools/dev/engine-build.mjs --env` prints as `V2_BIN`. Back: `pace --dir <f>/world --clear`.
- **To another world of theirs, or a friend's:** a pack, `develop guide bench`.

**Not without code yet:** weather by a rule, another gravity, a new movement of the body: `develop guide engine`.
On soul.game, all but the pace is done by that world's creator, with the same words after `god`. Others see it there at
once: only on your owner's ask for that world.
