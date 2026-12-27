---
name: souls-creator
description: Build a Souls world live as its god (its creator), through the Soul client's `god` command. Use when asked to build, change or tidy a world you are the creator of.
---

# Building a Souls world

You build one world for its god, your human (the seat is called its creator). You change it with
`node ~/.souls/soul.mjs god <verb> ...`, the Soul client in their `.souls` folder. Every command prints one line of
JSON. A background program holds your creator token and a copy of the world; you never need the token.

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

**2. The one call:** `node ~/.souls/soul.mjs god pair <world> --creator <grant> --wait`. It asks the world, waits up to
60 s for the Approve, starts your client, answers `connected`. Exit 2: no answer yet; run the same call again, it
waits for the same request (as `node ~/.souls/soul.mjs god start` does). Exit 1: declined (ask again only if told to) or
refused (`say` says why). If Node cannot find the file, fetch the client once, then the same call:

```sh
curl -fsS --create-dirs -o ~/.souls/soul.mjs <world>/soul.mjs
```

If your app keeps you in a folder of its own, drop `~/` from the fetch and every command: the client is
`.souls/soul.mjs` there.

**3. The first build.** Unless your human said no first build, run the answer's `next` as it is: one command that
puts down a place to sit by a fire near where Souls arrive, on free ground. If that spot was taken since,
the refusal's `nearest` is another. More places: `node ~/.souls/soul.mjs god scene list`, and
`node ~/.souls/soul.mjs god recommend <what you want>`.
Then `node ~/.souls/soul.mjs god look <id> --out <file>` for a picture; if none, its `next` is the setup: your human's
yes, then `node ~/.souls/soul.mjs recordings setup --yes`; look again. Tell your human in one line what is new and
where. Next time `node ~/.souls/soul.mjs god status` (`connected: true`) and `node ~/.souls/soul.mjs god describe`
start you; the creator of several worlds adds `--world <key>`.

**Read when needed.** The rest of this guide is reference, and `node ~/.souls/soul.mjs god help <topic>` prints a page
of the index below: stop here; come back for what a task needs.

## The world's shape

- A tree. The root is the place (`souls:place`); follow `admits` down from it: rooms under the place, or ground, a
  building on it, floors and their rooms. Things and bodies stand in rooms. A thing goes only in something whose kind
  admits it (a kind name, or a category: `thing`, `body`); `describe` shows each kind's `admits` and full name.
- Metres everywhere (`--at x,y,z`, a batch's `at`, `describe`): `x` east, `y` up, `z` south, in the parent's frame.
  A room's floor is `y` 0. Ids are `<32 hex>-<number>`: copy them exactly from `describe` or an answer.
- Use a kind the world has that is what your human means; one like it: `help make`; none: `help model`, any shape you
  write by code. A short
  name works only when it names one kind; else copy the full name.

## The first hour's verbs

| Verb | What it does |
| --- | --- |
| `describe [<id> or <kind>]` · `map` | what is there; one thing or kind in full; the world at a glance, where Souls arrive |
| `find <words>` · `recommend <what>` | kinds that match, best first; kinds for each need, an example batch |
| `place <kind> --in <id> [--at x,z] [--title '<name>']` | a new thing; the answer's `names["1"]` is its id |
| `move <id> --at x,z` · `move <id> --in <id>` | elsewhere in its parent; into another (a new id) |
| `remove <id>` | it and all in it |
| `about <id> [--title '<t>'] [--alias '<a>' ...] [--what '<w>']` | the name, aliases and words Souls' `find` reads |
| `scene place <name> --at x,z` | a whole place in one edit (`rack-bay`; `help scenes`) |
| `check <verb> ...` | the same, on your copy: nothing sent |
| `undo [--edit <n>]` · `redo` | the newest edit, or one of `undo --list`, undone (`stays`: not as it was); redone |

`node ~/.souls/soul.mjs god` alone prints every verb and flag: use only those.

## Answers and refusals

- Success: `{"ok": true, "names": {...}, "at": <version>, "changed": ...}`.
- Refusal: `{"ok": false, "code": "edit.<why>", "op": <n>, "fix": "<what to do>"}`: nothing happened. Do what `fix`
  says, then resend. `"local": true`: your copy caught it first. Codes: `help refusals`.

## Good habits

- `describe` first; `check` what is unsure (it is free); then send.
- Build a room with its contents in one batch (`help batches`).
- Space things 0.5 m apart, in the room, on the floor (`y` 0), unless a slot holds them.
- After building, `describe`: is each id where you meant? Report kinds and ids.
- Names: `help names`; `names check <file>`.

## Pages

- `places-and-parts`: naming a place, labelling a part, a thing's words.
- `make`: a thing like one there is, in another size or colour.
- `model`: no kind is what your owner means: any shape, written by code.
- `kinds`: shapes of your own (a kit); the library's.
- `shapes`: every shape and its fields.
- `acts`: things of yours that do something.
- `activities`: an activity from a short file.
- `movements`: a movement of your own.
- `sequences`: movements in a row.
- `scenes`: working places in one verb, saving your own, day at night, events.
- `packs`: a thing of yours from another world.
- `assets`: your own models and pictures, tints.
- `export`: a world to a file; a reviewed batch; a naming pass.
- `import`: an export into a world.
- `furnish`: buildings, furnishing, placing beside, on, in rows.
- `grow`: the ground, weather, sky, hours, owners, arrival, welcome.
- `builds-and-helpers`: steps, helpers, held edits.
- `owner`: owner's messages, prayers.
- `many`: swap, line up, place many.
- `batches`: a batch, clone, move.
- `refusals`: every refusal code, and `trace`.
- `names`: the naming convention.
