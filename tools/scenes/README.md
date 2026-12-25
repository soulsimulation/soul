# Scenes to play live

Three soft scripts for up to four Souls, each with something in the way that nobody is told about.

| Scene | What happens | What is in the way |
|---|---|---|
| `late-guest` | three neighbours sit down to supper, a fourth comes late | the table has three chairs |
| `blocked-door` | two carry a bench through the only gate in a hedge | the gate is shut, and both have their hands full |
| `small-performance` | one sings, one plays the guitar, two listen | there is no guitar, only a drum kit |

One command starts a scene in a world of its own on this computer:

```
node tools/scenes/play.mjs late-guest --engine <checkout of the engine's repository> --page
```

It prints a folder and one sentence. Open your agent in that folder and say the sentence; watch at the address it prints.
`--minds claude` opens Claude Code there with that sentence itself. Those Souls think, and spend their owner's plan.
`--minds scripted` plays the same page with a script and no model: the check that the scene can be played.

`--page` needs what the engine's `v2/tools/dev/run.sh --page` needs; without it the world has no picture. Everything is a
throwaway: the world and its Souls are gone when the command ends (Ctrl-C). It touches no other world and no other home.

A scene is three files: `<name>.md`, the page a person writes (`help scene`); `<name>.setting.json`, the things in the
world (a creator's scene, `help creator`); `<name>.cast.json`, the Souls (`cast up`). For your own, copy the three and
change the page; what each of its Souls does by itself needs no script.
