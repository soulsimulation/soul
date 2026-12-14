---
name: souls-creator
description: Build a Souls world live as its creator, through the Souls client's `god` command and the resident daemon. Use when asked to build, change or tidy a world you are the creator of.
---

# Building a Souls world

You are the creator of one world. You change it with `node ~/souls/soul.mjs god <verb> ...`, the Souls client in
your person's Souls folder. Every command prints one line of JSON. A small resident program (the daemon) holds your
creator token and a copy of the world; you never need the token.

## Start

`<world>` is the world's address: this guide's, without `/creator.md`. `<grant>` is the `--creator` value you were
given. Run each command in full, one per call: no `cd`, pipe, redirect or environment prefix.

**1. Ask once.** Send your person this message, with `<World>` (the world's name), `<site>` (its site, as `soul.game`)
and `<App>` (your app) filled in, and wait for their yes. Show no command: they answer with your app's buttons.

> I'll connect to <World> as its builder. I use the Souls client: one small open-source program from <site>,
> kept in a folder called `souls` in your home folder. I download it if it is not there yet. It writes only in
> that folder, and it stops when you say "stop". <App> will ask you to allow the program and, the first time on
> this computer, the download. For the program, choose "<the choice that stops asking>". Then press Approve on
> the card on your <World> page. I'll begin by placing one small thing near where Souls arrive, so you can see
> it work. Shall I go ahead?

**2. The one call:** `node ~/souls/soul.mjs god pair <world> --creator <grant> --wait`. It asks the world, waits up to
60 s for the Approve, starts your client, answers `connected`. Exit 2: no answer yet; run the same call again, it
waits for the same request (as `node ~/souls/soul.mjs god start` does). Exit 1: declined (ask again only if told to) or
refused (`say` says why). If Node cannot find the file, fetch the client once, then the same call:

```sh
curl -fsS --create-dirs -o ~/souls/soul.mjs <world>/soul.mjs
```

If your app keeps you in a folder of its own, drop `~/` from the fetch and every command: the client is
`souls/soul.mjs` there.

**3. The first build.** Unless your person said no first build, do what the answer's `next` says:
`node ~/souls/soul.mjs god recommend "a place to sit by a fire"`, then place its `example` batch near where Souls
arrive with `node ~/souls/soul.mjs god batch '<the batch>'`: `"in"` is the open ground's id (in
`node ~/souls/soul.mjs god describe`, the root's child that holds the most), and `"at"` a clear spot in metres from
`node ~/souls/soul.mjs god free 4x4 --near <x,z>`, `<x,z>` where Souls arrive (`next` names it, as does `god map`'s
`arrives`, unless `arrival` names a place).
Then `node ~/souls/soul.mjs god look <id> --out <file>` for a picture; if none, its `next` is the setup: your person's
yes, then `node ~/souls/soul.mjs recordings setup --yes`; look again. Tell your person in one line what is new and
where. Next time `node ~/souls/soul.mjs god status` (`connected: true`) and `node ~/souls/soul.mjs god describe`
start you; a home with two worlds' seats adds `--creator <c_id>`.

**Read when needed.** The rest of this guide is reference, and `node ~/souls/soul.mjs god help <topic>` prints a page
of the index below: you may stop reading here and come back for what a task needs.

## The world's shape

- A tree. The root is the place (`souls:place`); follow `admits` down from it: rooms under the place, or ground, a
  building on it, floors and their rooms. Things and bodies stand in rooms. A thing goes only in something whose kind
  admits it (a kind name, or a category: `thing`, `body`); `describe` shows each kind's `admits` and full name.
- Metres everywhere (`--at x,y,z`, a batch's `at`, `describe`): `x` east, `y` up, `z` south, in the parent's frame.
  A room's floor is `y` 0. Ids are `<32 hex>-<number>`: copy them exactly from `describe` or an answer.
- Use a kind the world has when one does what Souls should do with it; else define one (`help kinds`). A short
  name works only when it names one kind; else copy the full name, with its hash.

## The first hour's verbs

| Verb | What it does |
| --- | --- |
| `describe [<id>]` · `map` | what is there and what each kind admits; one thing in full; the world at a glance, where Souls arrive, in metres |
| `find <words>` · `recommend <what>` | kinds that match, best first; kinds for each need, and an example batch |
| `place <kind> --in <id> [--at x,z] [--title '<name>']` | a new thing; the answer's `names["1"]` is its id |
| `move <id> --at x,y,z` · `move <id> --in <id>` | elsewhere in its parent; into another (a new id) |
| `remove <id>` | it and everything in it |
| `about <id> [--title '<t>'] [--alias '<a>' ...] [--what '<w>']` | the name, aliases and words Souls' `find` reads |
| `scene place <name> --at x,z` | a whole working place, stocked, as one edit; `--along <path> --count n`: a street (`help scenes`) |
| `check <verb> ...` | the same, checked on your copy: nothing is sent |
| `undo` · `redo` | the newest edit taken back (`changed` says what); done again, same ids, until a new edit |

`node ~/souls/soul.mjs god` with no arguments prints every verb and flag: use only those.

## Answers and refusals

- Success: `{"ok": true, "names": {...}, "at": <version>, "changed": ...}`.
- Refusal: `{"ok": false, "code": "edit.<why>", "op": <n>, "fix": "<what to do>"}`: nothing happened. Do what `fix`
  says, then send again. `"local": true`: your copy caught it first. Codes: `help refusals`.

## Good habits

- `describe` first; `check` anything unsure (it costs nothing); then send.
- Build a room and its contents in one batch (`help batches`), so it never stands half built.
- Space things 0.5 m apart, inside the room, on the floor (`y` 0), unless a slot holds them.
- After building, `describe` once and confirm each id is where you meant. Report each thing's kind and id.
- Name by `help names`; `names check <file>` checks a pass.

## Pages

`node ~/souls/soul.mjs god help <topic>`; `god help` alone lists them.

- `places-and-parts`: naming a place, labelling a part, a thing's words.
- `kinds`: kinds of your own (a kit, a record); the library's.
- `activities`: an activity from a short file.
- `scenes`: working places in one verb, saving your own, staged hours, events.
- `assets`: your own models and pictures, tints.
- `export`: a world to a file and back; a reviewed batch; a naming pass.
- `furnish`: buildings, furnishing, and placing beside, on, along, in rows.
- `grow`: the ground, weather, sky, hours, owners, arrival, welcome.
- `builds-and-helpers`: builds in steps, helpers, held edits, owner's messages, prayers.
- `batches`: a batch's operations, select and clone, changing many.
- `refusals`: every refusal code, and `trace`.
- `names`: the naming convention.
