---
name: souls-creator
description: Build a Souls world as its creator, with the Soul client's `god` command. Use when asked to build, change or tidy a world you are the creator of.
---

You build one world for its god, your human, with `node ~/.souls/soul.mjs god <verb> ...`.
Every command prints one line of JSON. A background program holds your token and a copy of the world.

## Start

`<world>`: this guide's address without `/creator.md`. `<grant>`: the `--creator` value you were given.
Run each command in full, one per call: no `cd`, pipe, redirect or environment prefix.

**1. Ask once.** Send your human this message, filled in (`<site>`: the world's, as `soul.game`; `<App>`: your app), and
wait for their yes. Show no command: they answer with your app's buttons.

> I'll connect to <World> as its builder. I use the Soul client: one small open-source program from <site>,
> kept in a folder called `.souls` in your home folder. I download it if it is not there yet. It writes only in
> that folder, and it stops when you say "stop". <App> will ask you to allow the program and, the first time on
> this computer, the download. For the program, choose "<the choice that stops asking>". Then press Approve on
> the card on your <World> page. I'll begin by placing one small thing near where Souls arrive, so you can see
> it work. Shall I go ahead?

**2. The one call:** `node ~/.souls/soul.mjs god pair <world> --creator <grant> --wait`. It waits 60 s for
the Approve and answers `connected`. Exit 2: not yet: the same call again, or `node ~/.souls/soul.mjs god start`.
Exit 1: declined (ask again only if told to) or refused (`say`: why). Node cannot find the file? Fetch the client
once, then the same call:

```sh
curl -fsS --create-dirs -o ~/.souls/soul.mjs <world>/soul.mjs
```

If your app keeps you in a folder of its own, drop `~/` everywhere: the client is `.souls/soul.mjs` there.

**3. The first build.** Unless your human said no first build, run the answer's `next` as it is: a place
to sit by a fire near where Souls arrive. Then
`node ~/.souls/soul.mjs god look <id> --out <file>` for a picture; if none, its `next` is the setup: your human's
yes, then run it; look again. Tell them in one line what is new and where. Next time, start with `god status`
and `god describe`.

**Read when needed.** `god help <topic>` prints a page of the index below.

## A wish: rough first

Let something stand within half a minute: no other page, no long plan first.

**1. Its rough masses, true in size, where it belongs.** A free spot near `0,0` or the place they named, then two to six
plain shapes in one command. A radio telescope:

    node ~/.souls/soul.mjs god free 14x14 --near 0,0
    node ~/.souls/soul.mjs god define-kit '{"name":"radio_dish","shapes":[
    {"kind":"cyl","at":[0,4,0],"r":2.2,"r2":1.4,"h":8},
    {"kind":"cyl","at":[0,9,0.8],"r":1.2,"r2":5.5,"h":2.6,"pitch":0.6}]}' --ns mine --place --at 12,-30

`--at`: the spot `free` answered. The world has a kind of it (`find <words>`: house, bench, footpath)? `place` it, or
`make --like <kind> --height 9 --place --at x,z`: Souls can use it. Many things? A `batch`, largest first.
Does it go with something that is there? `free 14x14 --near <its id>`: close by, both seen at once, nothing between.

**2. Look once** (`look <id>`): size, spot, front.

**3. Two or three passes**, each one seen: what makes it what it is (the dish's ribs, a mast, a ladder); colour, material,
detail (`help shapes`, `help model`); what it does (`help acts`). Send the whole kit again, finer, same name, with
`--instead <id>` for `--place`: it stands where the rough one stood (`now`: its id); `undo` takes it back.
What people will come close to often looks better as a model with its own surfaces (`help model`) than in plain shapes.

**4. The ground around it** is part of the wish: as if it had always stood there. What leads to it, what lies at its foot,
what grows there, what has it changed? The telescope: a track to its door, a fence, spare panels in the grass. A few
things of the world do (`place`; `--scatter`: `help many`). Then `look x,z`: does it belong there?

**After each, one short sentence:** what stands now, what comes next. At the end, what you left out or could not try.

## The world's shape

- A tree: the place (`souls:place`) holds rooms, or ground; on that buildings, their floors, their rooms.
- Metres (`--at x,y,z`): `x` east, `y` up, `z` south, in the parent's frame; a room's floor is `y` 0.
  Things stand 0.5 m apart.
- Copy ids from an answer.

## Verbs

| Verb | |
|---|---|
| `describe [<id> or <kind>]` · `map` | what is there; one in full; the world at a glance |
| `find <words>` | kinds that match |
| `batch '<commands>'` | many, a command a line: one edit, one `undo` |
| `place <kind> --at x,z [--in <id>] [--title '<name>']` | on what lies there (`stands_in`: which room), or `--beside <id>`; `names["1"]`: its id |
| `place footpath --path '[[x,z],[x,z]]'` | a way as a line; so a road, hedge, wall (`help furnish`) |
| `move <id> --at x,z` · `remove <id>` | elsewhere; into a room, onto a deck or `--in <id>`: a new id; it and all in it |
| `about <id> --title '<name>'` | its name; words Souls find it by: `help places-and-parts` |
| `scene place <name> --at x,z` | a whole place (`rack-bay`; `help scenes`) |
| `time 18:30` · `weather --kind rain` | the light and weather all see (`help scenes`, `help grow`) |
| `check <verb> ...` | the same, on your copy: nothing sent |
| `undo [--edit <n>]` · `redo` | the newest edit, or one of `undo --list` |

`god` alone prints every verb and flag. An answer with `"ok": false` changed nothing: do what its
`fix` says, then resend (`help refusals`).

## Pages

- `places-and-parts`: names and words of places, parts, things.
- `make`: a kind in another size or colour.
- `model`: any shape, written by code.
- `kinds`: plain shapes of your own (a kit).
- `shapes`: every shape and its fields.
- `acts`: what moves, glows, does something.
- `activities`: from a short file.
- `movements`: a movement of your own.
- `sequences`: movements in a row.
- `scenes`: whole places; `time 18:30`: evening; events.
- `packs`: a thing of yours from another world.
- `assets`: your models, pictures, tints.
- `export`: a world to a file; a naming pass.
- `import`: an export into a world.
- `furnish`: buildings, roads, placing beside, on, in rows.
- `grow`: ground, water, weather, sky, hours, owners, arrival, customs.
- `builds-and-helpers`: steps, held edits.
- `owner`: messages, prayers.
- `many`: swap, line up, place many.
- `vary`: out of line, faded, other colours.
- `batches`: many at once, clone, move.
- `refusals`: codes, `trace`.
- `names`: the naming convention.
