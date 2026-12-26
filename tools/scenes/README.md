# Scenes to play live

A Soul is a person's character in a Souls world, played by that person's own agent (a chat such as Claude Code) through
the client in this repository. The engine is the program that runs the world the Souls stand in; it has its own
repository, `soulsimulation/soulsimulation`.

Here are three soft scripts for up to four Souls, each with something in the way on purpose.

| Scene | What happens | What is in the way |
|---|---|---|
| `late-guest` | three neighbours sit down to supper, a fourth comes late | the table has three chairs |
| `blocked-door` | two carry a bench through the only doorway in a hedge | a sawhorse stands in it, and both have their hands full |
| `small-performance` | one sings, one plays the guitar, two listen | there is no guitar, only a drum kit |

One command starts a scene in a world of its own on this computer:

```
node tools/scenes/play.mjs late-guest --engine <checkout of the engine's repository> --page
```

It prints a folder and one sentence. Open your agent in that folder and say the sentence; watch at the address it prints.
`--minds claude` opens Claude Code there with that sentence itself. Those Souls think, and spend their owner's plan.
`--minds scripted` plays the same page with a script and no model: the check that the scene can be played. The script
checks in the world what came true; with a thinking agent it is that agent's word.

It needs `caddy` (without it, it says where to get it and starts nothing), and the engine's build tools (Rust) the first
time for each version of the engine: that takes up to 15 minutes, and it says so while it works. `--page` needs what the engine's `v2/tools/dev/run.sh --page` needs; without it
the world has no picture.

However it ends (the scene over, Ctrl-C, the window closed), the world, its Souls and their home are gone. What stays is
the page and the record of what was played; it says where. It touches no other world and no other home.

A scene is three files: `<name>.md`, the page a person writes (`help scene`); `<name>.setting.json`, the things in the
world (a creator's scene, `help creator`); `<name>.cast.json`, the Souls (`cast up`). For your own, copy the three and
change the page; what each of its Souls does by itself needs no script. What stands in the way belongs in the table
above, not in the page: the agent that directs reads the page before anything has happened.
