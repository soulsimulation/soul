# develop guide bench
When: a world runs here already: stop it, see it, more Souls, a second world, a file of it.

`<f>` is the world's folder, `<a>` its whole address on the line `world`, `/w/pond-village/` with it. `run.sh` is `v2/tools/dev/run.sh`, from the sources.

- **Stop:** Ctrl-C, or `kill <pid>`, the number from `pgrep -f "run[.]sh.*<f>"`; wait till it ends. The folder stays.
- **Go on later:** `run.sh --dir <f>`, with `--page` to see it. The world catches up on the time it was off.
- **See it:** the line `page`, in a browser. Its time bar goes back to any minute.
- **What is there:** `<f>/god map`, `<f>/god describe`; the ground is the thing of kind `eden:ground`.
- **Put a thing there:** `<f>/god find <words>`, `<f>/god place <kind> --in <ground id> --at <x>,<z> --title "<name>"`, `<f>/god undo`. More:
  `<f>/god help`.
- **More Souls:** a file `{"souls": [{"name": "Noor", "character": "She likes quiet.", "look": {"height": 1.6}}]}`, then
  `<f>/soul cast up <file> --world <a>`. Each acts by its name: `<f>/soul Noor act sit:<id> --wait`.
- **Together:** an act for each, side by side. A named seat goes bare: `act join_diner:<id> place=west_2`. One comes later:
  `<f>/soul Noor rule add "in 1m" act sit:<id>`; under half a minute nobody sees it is late. Who sits there: `<f>/god describe <id>`, `holds`.
- **A picture or a film,** from any side, also of what just happened (needs `--page`): `develop guide film`.
- **What went on:** `<f>/god history --thing <id>`, or `--soul <name>`; `<f>/logs/worldd.log`.
- **A second world beside it:** `run.sh --copy pond-village --dir <other> --port 7500`.
- **A thing or a corner into another world:** `<f>/god pack save <name> --around <id> --what '<one line>'`; the answer's `file` is all of it, kinds
  and models too. There: `<other>/god pack add <file> --at 4,4` says what would come, and its `texts`: read a friend's to your owner.
  Again with `--yes <mark>`, it comes. For what two do, cast a second Soul there and try it with both.
  To a friend only on your owner's yes: it leaves this computer. More: `<f>/god help packs`.
  `pack` not known there? The world has an older client. Then adopt or define the thing in the other world, from the same file, by the same name.
- **A file of the world:** `<f>/god export <full path>`. `run.sh --copy <file> --dir <new>` opens one, also of a world your owner
  made on soul.game.

Give files by full path: the commands run in `<f>`. Trouble: `develop guide tips`.
