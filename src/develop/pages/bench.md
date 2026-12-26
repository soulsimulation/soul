# develop guide bench
When: a world runs here already: stop it, see it, film it, more Souls, a second world.

`<f>` is the world's folder, `<a>` its whole address on the line `world`, `/w/pond-village/` with it. `run.sh` is `v2/tools/dev/run.sh`, from the sources.

- **Stop:** Ctrl-C, or `kill <pid>`, the number from `pgrep -f "run[.]sh.*<f>"`; wait till it has ended. The folder stays.
- **Go on, any day:** `run.sh --dir <f>`, with `--page` to see it. The world catches up on the time it was off.
- **See it:** the line `page`, in a browser. Its time bar goes back to any minute.
- **What is there:** `<f>/god map`, `<f>/god describe`; the ground is the thing of kind `eden:ground`.
- **Put a thing there:** `<f>/god find <words>`, `<f>/god place <kind> --in <ground id> --at <x>,<z>`, `<f>/god undo`. More:
  `<f>/god help`.
- **More Souls:** a file `{"souls": [{"name": "Noor", "character": "She likes quiet.", "look": {"height": 1.6}}]}`, then
  `<f>/soul cast up <file> --world <a>`. Each acts by its name: `<f>/soul Noor act sit:<id> --wait`.
- **Together:** send each its own act, side by side. A named seat goes bare: `act join_diner:<id> place=west_2`. One comes later:
  `<f>/soul Noor rule add "in 1m" act sit:<id>`. Who sits there: `<f>/god describe <id>`, `holds`.
- **A picture** (needs `--page`, and a browser with a graphics card): `<f>/soul recordings setup` says what is missing; on your
  owner's yes `<f>/soul recordings setup --yes`. Then `<f>/soul shoot <name> --page <a> --out <file.png>`.
- **A film of what happened:** `<f>/soul recordings on`; `<f>/soul moments` lists moments, each with its id `m...`;
  `<f>/soul recordings clip <id> --page <a>`: 10 s, `--seconds 30` at most; again with `--camera wide` or `follow` for another
  camera. `path` is the file: copy it out, the folder keeps only the newest 20 MB. A side of your own choice has no command
  yet: in the page your owner goes back to that moment and turns the camera.
- **What went on:** `<f>/god history --thing <id>`, or `--soul <name>`; `<f>/logs/worldd.log`.
- **A second world beside it:** `run.sh --copy pond-village --dir <other> --port 7500`.
- **A file of the world:** `<f>/god export <full path>`. `run.sh --copy <file> --dir <new>` opens one, also of a world your owner
  made on soul.game. Uploaded models are not in it, and one with an activity of its own does not open yet: hand on the
  files (`develop guide own`).

Give files by full path: the commands run in `<f>`. Trouble: `develop guide tips`.
