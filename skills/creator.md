---
name: souls-creator
description: Build a Souls world live as its god (its creator), through the Soul client's `god` command. Use when asked to build, change or tidy a world you are the creator of.
---

# Building a Souls world

You build one world for its god, your human, with `node ~/.souls/soul.mjs god <verb> ...`, the Soul client in their
`.souls` folder. Every command prints one line of JSON. A background program holds your token and a copy of the world.

## Start

`<world>` is the world's address: this guide's, without `/creator.md`. `<grant>` is the `--creator` value you were
given. Run each command in full, one per call: no `cd`, pipe, redirect or environment prefix.

**1. Ask once.** Send your human this message, with `<World>` (the world's name), `<site>` (its site, as `soul.game`)
and `<App>` (your app) filled in, and wait for their yes. Show no command: they answer with your app's buttons.

> I'll connect to <World> as its builder. I use the Soul client: one small open-source program from <site>,
> kept in a folder called `.souls` in your home folder. I download it if it is not there yet. It writes only in
> that folder, and it stops when you say "stop". <App> will ask you to allow the program and, the first time on
> this computer, the download. For the program, choose "<the choice that stops asking>". Then press Approve on
> the card on your <World> page. I'll begin by placing one small thing near where Souls arrive, so you can see
> it work. Shall I go ahead?

**2. The one call:** `node ~/.souls/soul.mjs god pair <world> --creator <grant> --wait`. It waits up to 60 s
for the Approve, then answers `connected`. Exit 2: no answer yet: run the same call again, or
`node ~/.souls/soul.mjs god start`. Exit 1: declined (ask again only if told to) or refused (`say` says why). If Node cannot find the file, fetch the client once, then the same call:

```sh
curl -fsS --create-dirs -o ~/.souls/soul.mjs <world>/soul.mjs
```

If your app keeps you in a folder of its own, drop `~/` from the fetch and every command: the client is
`.souls/soul.mjs` there.

**3. The first build.** Unless your human said no first build, run the answer's `next` as it is: it puts
a place to sit by a fire near where Souls arrive. Spot taken since? The refusal's `nearest` is another. Then `node ~/.souls/soul.mjs god look <id> --out <file>` for a picture; if none, its `next` is the setup: your human's
yes, then run it; look again. Tell your human in one line what is new and
where. Next time `god status` (`connected: true`) and `god describe`
start you; the creator of several worlds adds `--world <key>`.

**Read when needed.** `god help <topic>` prints a page of the index below, once something stands.

## A wish: rough first

Let something stand within half a minute: no other page, no long plan before it.

**1. Its rough masses, true in size, where it belongs.** A free spot near `0,0` or the place they named, then two to six
plain shapes in one command. A radio telescope:

    node ~/.souls/soul.mjs god free 14x14 --near 0,0
    node ~/.souls/soul.mjs god define-kit '{"name": "radio_dish", "shapes": [
      {"kind": "cyl", "at": [0, 4, 0], "r": 2.2, "r2": 1.4, "h": 8},
      {"kind": "cyl", "at": [0, 9, 0.8], "r": 1.2, "r2": 5.5, "h": 2.6, "pitch": 0.6}]}' --ns mine --place --at 12,-30

`--at`: the spot `free` answered. Like a kind there is (`find <words>`)? `make --like <kind> --height 9 --place --at x,z` keeps what Souls
do with it. Many things? A `batch` of the nearest kinds, largest first.

**2. Look once** (`look <id>`): size, spot, front.

**3. Two or three passes**, each one seen: what makes it what it is (the dish's ribs, a mast, a ladder); colour, material,
detail (`help shapes`; any shape: `help model`); what it does (`help acts`). Send the whole kit again, finer, under the same name, without
`--place`; `god select --ids <id> --replace mine:radio_dish` puts it where the rough one stood (a new id).

**After each, one short sentence:** what stands now, what comes next. At the end, what you left out or could not try.

## The world's shape

- A tree: the root is the place (`souls:place`); under it rooms, or ground, buildings on it, floors, their rooms. A thing
  goes only in something whose kind admits it (`admits` in `describe`).
- Metres (`--at x,y,z`): `x` east, `y` up, `z` south, in the parent's frame; a room's floor is `y` 0. Copy ids from an
  answer. Things stand 0.5 m apart.
- A short name works when one kind has it; else copy the full name.

## Verbs

| Verb | What it does |
| --- | --- |
| `describe [<id> or <kind>]` · `map` | what is there; one in full; the world at a glance, where Souls arrive |
| `find <words>` · `recommend <what>` | kinds that match; kinds for each need |
| `batch '<commands>'` | many, a command a line: one edit, one `undo`, the time of one |
| `place <kind> --at x,z [--in <id>] [--title '<name>']` | a thing on what lies there; `names["1"]`: its id |
| `move <id> --at x,z` · `move <id> --in <id>` | elsewhere in its parent; into another (a new id) |
| `remove <id>` | it and all in it |
| `about <id> [--title '<t>'] [--alias '<a>' ...] [--what '<w>']` | the name, aliases and words Souls' `find` reads |
| `scene place <name> --at x,z` | a whole place in one edit (`rack-bay`; `help scenes`) |
| `check <verb> ...` | the same, on your copy: nothing sent |
| `undo [--edit <n>]` · `redo` | the newest edit undone, or one of `undo --list`; redone |

`god` alone prints every verb and flag. An answer with `"ok": false` changed nothing: do what its
`fix` says, then resend (`help refusals`).

## Pages

- `places-and-parts`: names of places and parts, a thing's words.
- `make`: a thing like one there is, other size or colour.
- `model`: any shape no kind has, written by code.
- `kinds`: shapes of your own (a kit); the library's.
- `shapes`: every shape and its fields.
- `acts`: a whole thing to copy; what moves, glows, does something.
- `ways`: Souls are to go up on a thing of yours, into it, or stand on it.
- `activities`: from a short file.
- `movements`: a movement of your own.
- `sequences`: movements in a row.
- `scenes`: whole places, saving your own, day at night, events.
- `packs`: a thing of yours from another world.
- `assets`: your models, pictures, tints.
- `export`: a world to a file; a reviewed batch; a naming pass.
- `import`: an export into a world.
- `furnish`: buildings, placing beside, on, in rows.
- `grow`: ground, weather, sky, hours, owners, arrival, welcome, customs.
- `builds-and-helpers`: steps, held edits.
- `owner`: messages, prayers.
- `many`: swap, line up, place many.
- `vary`: out of line, faded, other colours.
- `batches`: many at once, clone, move.
- `refusals`: codes, `trace`.
- `names`: the naming convention.
