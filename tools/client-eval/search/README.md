# The search test set

What an owner's agent asks `find` for, with the right answers, so search accuracy is a number (Soul client tranche,
K02). The set is [`queries.json`](queries.json): 418 queries over three worlds. This page says what each field means
and how a run is scored. [`run.mjs`](run.mjs) runs it, and [`baseline.json`](baseline.json) is main's score with every
query the runner can count: the score every later change is held to (see "Running it").

## The worlds

Each world is a committed template, seeded locally with fake minds. Its ids are stable: the importer derives the id
scope from the world's name and numbers things in the template's order, so the same template gives the same ids on
every machine. `worlds` in the file names, per world, the template, its map, the SHA-256 of the facts file the
exporter writes, how many rows a Soul's copy held, and the id scope.

| World | Template | Rows | Queries |
| --- | --- | --- | --- |
| `eden` | `worlds/templates/eden-2026.json` | 10,375 | 159 |
| `mars` | `worlds/templates/mars-two.json` (the Mars campus: Chiba, Mimos, the kitchen, the camps) | 210 | 162 |
| `hamlet` | `worlds/templates/hello-hamlet.json` (the small world: a cottage, three halls, a pond) | 66 | 97 |

To build one, from the repository root (the programs are the engine's own, `v2/tools/dev/engine-build.mjs`):

```
node v2/tools/import-eden/export/export.ts --template <template> --map <map> --out <facts.json>
worldd seed --facts <facts.json> --dir <new folder> --souls 0 --at 0,0 --entries content/kinds
```

Then serve it and pair one test Soul, as `v2/client/served/e2e/world.test.mjs` does. The answers were taken from
such a Soul's copy on 5 December 2026: every named row, through the client's own read. No id is invented. A second
export and seed of the hamlet gave the same hash, ids and names.

Eden's template changed after the set was written (10,126 rows then, 10,375 now) and renumbered its rows. On 10
December 2026 (souls#7596) each of the set's Eden ids was moved to today's row with the same import origin (field 1,
unique to every node but the root), and its facts hash and row count re-pinned. Today's run names every accepted row
as the set does.

**Before scoring, a runner checks the world is the one the set was written for:** the facts file's hash, and that
every accepted id still names the row the file says (`name`). A world that differs is followed:
it is built once apart, each accepted row is found again by its import origin ([`../origins.json`](../origins.json)), and
the run says how many ids moved, were renamed or are gone. A question whose every answer is gone is left out and named.
After the set itself is changed, `run.mjs --origins`, run at the commit the set is pinned to, writes the origins anew.

Each answer's tokens (its printed bytes by four) and whether the right row was anywhere in the first answer ("one call")
are counted beside the hits.

Eden is empty of others. The hamlet and Mars hold a cast (below); every other state query ("a free bench") is judged
as the template leaves it: every seat the cast does not take free, every piano silent, the garden beds bare.

## The cast

Two worlds are staged with other Souls before the test Soul asks (souls#6574): the hamlet and Mars. Each world's entry
in `worlds` has `cast`, one line a Soul: its name, the place it walks to first (`at`, a row's id and name; `in`, the
name the copy then gives where it stands when that is not the place's own) and one scripted act:

| `act` | Does | The hamlet | Mars |
| --- | --- | --- | --- |
| `sit` | sits on `on` | Ada on the cottage's bench | Jo on tea-stool-9 in the Mimos tea room |
| `hold` | picks up `thing` | | Ivy, the ceramic mug |
| `stand` | stands alone where it walked | Gus in the lab reading room | Kai by the water tank |
| `offer` | offers `activity` to the Souls `with` names (`converse start` for a conversation, else `together offer`); `full`: no place is left | Bo a conversation to Cy, in the cottage; Dee a dance to Eli and Fay, at the pond (five places free) | Lu holding hands to Mo, on the race track (full); Ned a dance to Oz and Pia, by the tire ring (five free) |
| `accept` | accepts the offer of `from` | Cy; Eli, Fay | Mo; Oz, Pia |
| `join` | nothing until the scored asks are done (below) | Hal | |

Minds are fake: every act is a command of the runner's, never chosen by a model. The cast is paired into one home
with the director kit's home ([`../director/home.mjs`](../director/home.mjs)), after the world's batches are applied
and before the test Soul is paired. The runner then waits until the test Soul's copy shows every act, read by the
client's own `find` (each Soul by its name: `doing`, `in`; and `what is on`), and fails the run naming each member not
seen (`Ada (sit on bench): in cottage, knoll, doing nothing`): a half-staged world is never scored.

The cast takes nothing another query accepts where the world allows it: the mug and the stool are no query's answer.
The hamlet has no seat that is not one (its every seat answers "somewhere to sit"), so Ada takes one of the bench's
seats, and the rest stay free; the hamlet's other classes are held to `baseline.json` like any change.

A body's id differs from run to run, so an answer in the `soul` and `activity` classes names what does not change:
`{"soul": "<name>"}` is that Soul's body, `{"activity": "<kind>", "with": ["<name>", …]}` the activity of that kind
with exactly those members. The runner resolves each on the copy before scoring; one the copy does not hold fails the run.

After the scored asks, each `join` Soul runs the join command that `find something to join` printed for the test
Soul, and the run checks the test Soul's copy then shows it among that activity's members (souls#6574 A3).

## A query

```json
{"id": "m064", "world": "mars", "q": "fridge in the kitchen", "class": "x-in-y", "scale": "thing", "expect": "one",
 "accept": [{"id": "<scope>-54", "name": "commercial-fridge-18"}, {"id": "<scope>-64", "name": "white-fridge-29"}],
 "set": "tune"}
```

(`<scope>` stands for the world's 32 hex digits. The three worlds share one scope, because none of their templates
names its world; a query's `world` tells them apart.)

- `q`: the words, as an owner talks to their agent. Not as the data is named.
- `accept`: the right answers, at most ten. Each is a row's id with its name, or a label that does not exist yet
  (`{"label": …}`, see "Queries that wait for a creator's label"). A kind's own part (souls#6451: a slot or a point its
  entry names, which is no row) is its thing's id and its slot or point, `<thing id>/<slot>`, with its thing's name
  and the same, `<thing name>/<slot>`.
- `expect`: `one` (any accepted answer is right), `several` (ambiguous on purpose: a list is the right answer, and
  `want` says how many accepted answers the first three must hold), or `none` (nothing matches; the right answer is
  none, and `accept` is empty).
- `scale`: what was asked for.
  - `region`: a part of the world that holds buildings and places (the harbour, the old town, a camp).
  - `building`: something you go into (a hall, a cottage, Chiba, a shelter).
  - `place`: a room, or a named spot outdoors (a pond, a plaza, a pier, a shower bay).
  - `thing`: an object (a sofa, a kettle, a ferris wheel).
  - `part`: a part of a building or a thing (a door, a window, a stair, a fridge that is part of a camp's mesh).
  - `soul`: another Soul, by its body (`souls:body`).
  - `activity`: what Souls are doing together (a `<kind>_activity`, a conversation).
- `class`: why the query is hard.

| Class | Meaning | Example | Queries |
| --- | --- | --- | --- |
| `exact` | the name's own words | "castle keep" | 53 |
| `alias` | another name people use for that one place or thing | "town hall" for the domed hall | 23 |
| `synonym` | another word for what it is | "merry-go-round", "refrigerator" | 26 |
| `plural-typo` | a plural, a slip of the keys, or the other spelling | "lighthuose", "harbor", "forklifts" | 24 |
| `description` | words that describe it | "the room with the bus seats" | 21 |
| `x-in-y` | a thing by where it is | "the piano in the cliff village chapel" | 34 |
| `function` | by what it does | "somewhere to sit" | 27 |
| `state` | by its state | "a free bench", "the tv that is off" | 12 |
| `ambiguous` | several right answers on purpose | "the fridge" on Mars (three) | 15 |
| `none` | nothing matches | "swimming pool" in Eden, which has a pool table | 29 |
| `use` | by what the world says this one thing here is used for (its uses, field 109) | "somewhere to skip stones" | 30 |
| `path` | a place path, names outermost first, as `find` prints it (souls#6452); one fits no chain | "lab-pond-hall / Hall" | 20 |
| `part` | a named part of a thing: a kind's own (its card's parts, its slots) on Eden and the hamlet, a creator's label on Mars (souls#6451) | "the break end of the pool table" | 39 |
| `soul` | another Soul, by what it does, holds, where it is or its name (#6456; the cast) | "who is on the bench", "the one with the mug" | 34 |
| `activity` | what is on, what one could join, an activity by what it is, where or who is in it (#6457; the cast) | "something to join", "the dance at the race track" | 31 |

By scale: 161 things, 77 places, 59 buildings, 9 regions, 47 parts, 34 Souls, 31 activities. Regions are thin because the worlds name few of
them today; lane G's labels add them.

## The held-out third

`set` is `tune` (278 queries) or `held` (140). Search is tuned on `tune` only. `held` is run to report, never to
decide a change, and nobody reads its failures query by query while tuning.

The third was chosen on 5 December 2026 by a rule, not by eye: within each world and class, the queries are ordered
by the first 32 bits of SHA-256 of `<world>\n<q>`, and the lowest third (rounded) is held. It is frozen: a query never
moves between sets, and a held query is never reworded, re-answered or removed because of a result. A held query whose
answer is plainly wrong in the data is fixed in a change that says so and shows the row. A query added later is held
when that same number is divisible by 3. A class added whole is split as the first third was: the `use` class (#6448,
7 December 2026), ten queries a world, holds the lowest three of each world; the `path` class (souls#6452, 7 December 2026),
20 queries, the lowest third of each world (Eden 3 of 8, Mars 2 of 6, the hamlet 2 of 6); the `part` class (souls#6451,
7 December 2026), 39 queries, the lowest third of each world (Eden 9 of 27, Mars 2 of 6, the hamlet 2 of 6); the `soul`
and `activity` classes (souls#6574, 7 December 2026), the lowest third of each world (`soul`: the hamlet 6 of 17, Mars
6 of 17; `activity`: the hamlet 5 of 16, Mars 5 of 15).

## A world's uses

What a thing here is used for is a creator's words on it (`uses`, field 109, soulsimulation/soulsimulation#6447), not a kind's.
Each world's are a committed `souls-named-batch/1` file of `about` operations, [`uses/<world>.json`](uses), named in
its `batches` entry in `worlds`: about forty things over the three worlds, each use verb first, one to four words,
and only what that thing adds to its kind ("feed the ducks" on the park pond's jetty). They were written and
committed before the `use` queries; the queries were written after, as an owner asks, and the uses are never edited to
fit them. The runner seeds a world that has batches with a creator, who applies each (this repository's
`souls-god.mjs apply-batch`) after its labels script, before the test Soul is paired; a batch that does not apply
fails the run.

## A world's naming pass

A naming pass is a god's agent naming a whole world once, through the creator's own commands (souls#6459): `names
todo` (what lacks a name), a `souls-named-batch/1` file of `about` operations (titles, other names, uses, descriptions,
by `help names`), `names check` on it, and `apply-batch`. Mars's and the hamlet's are [`passes/<world>.json`](passes),
each written by a fresh agent given `help names`, `names todo` and a Soul's `find` on the world as `--serve` starts it,
and never shown this set, a baseline or a run's failures. A world's `pass` in `worlds` names its file.

The runner applies a pass after it has checked the world (the facts hash, and every accepted id naming the row the set
says), as the world's creator, then waits until the test Soul's copy shows every title the pass gives, and reads the
copy's rows again. A pass may give a row a title: answers are scored by id. `--no-pass` runs without it (the world
before the pass). A pass is written once and kept, so the run can be repeated; it is never edited to suit a result.

## The score

A run answers every query once with `find <q>` in its world, with the default limit, from a Soul's copy that has
finished syncing. The answer scored is the `found` list, in order. What a client offers beside it under another name
(near misses, a question back) is not a hit.

Per query:

- **Right at 1.** `one`: the first answer is accepted. `several`: the first answer is accepted. `none`: `found` is
  empty.
- **Right in 3.** `one`: an accepted answer is among the first three. `several`: at least `want` different accepted
  answers are among the first three. `none`: `found` is empty.
- **Wrong scale.** The query expects an answer, the first answer is not accepted, and its scale is not the query's.
  A row's scale is its own field once rows carry one (K01, K09); until then it is `region` for the ids in the world's
  `regions` and for the world's root, else what `scaleOfKind` says for its kind without the namespace, else `thing`.
- **False none.** The query expects an answer and `found` is empty.
- **False hit.** The query expects none and `found` is not empty.
- **Time.** The time `find` takes inside the client's background process, in milliseconds, the median of five runs
  of that query once the first has warmed the index. The first run of the first query is reported apart, as cold.

Per run, for each set (`tune`, `held`) and beneath it for each world, class and scale:

| Measure | Is | Over |
| --- | --- | --- |
| top-1 | the share right at 1 | all queries |
| top-3 | the share right in 3 | all queries |
| wrong scale | the share with a wrong-scale first answer | queries that expect an answer |
| false none | the share answered with nothing | queries that expect an answer |
| false hit | the share answered with something | queries that expect none |
| time | the median and the 95th percentile of the per-query times | all queries, and per world |

Counts are printed beside every share (`41 of 46`): a class has as few as 12 queries, so a share alone misleads.
The tranche's bars (#6050): top-1 at least 90% on `tune` and 85% on `held`, false hits under 3%, the 95th percentile
under 30 ms. With 20 `none` queries in `tune` and 12 in `held`, under 3% means no false hit in either.

A query the run could not ask (no world, an id that no longer names its row) fails the run. It is never dropped
from the total.

The test Soul is scored with no body. Then it is named, so it joins the world, and asks every query again, and
"somewhere to sit": an answer that holds its own body, found or nearest, fails the run (#6190). Those asks are not scored.

Each world also gives paths back (souls#6452): 200 of its named rows, chosen by the first 32 bits of SHA-256 of
`<world>\n<id>`, are found by id with `--path`, and the path printed is asked as words. It is right when that row is
first, or tied first with rows of its own name and path. The run prints the count per world and keeps it (`pathsBack`).

Each part answered first (souls#6451, an answer with `of`) is looked for in its thing's `inspect`: a part `inspect` does
not list by the same id and name fails the run.

## Queries that wait for a creator's label

Mars is where a creator's words are missing: the rooms of the main building, the camps, parts of a mesh, and the
descriptions lost at import. 21 Mars queries carry `needs`: the tasks (K14 to K19) and the label they need.

```json
"needs": {"tasks": ["K14", "K19"], "labels": [{"type": "place", "name": "cinema", "in": "chiba"}]}
```

| Label | Means | From |
| --- | --- | --- |
| `place` | a named place, here a room inside a building (`in`) or a camp | K14, K19 |
| `part` | a part of a mesh (`of`) labelled as a thing | K15, K19 |
| `alias` | another name on an existing row (`on`) | K19 |
| `description` | the description the template gives the row (`on`), kept and searched | K17 |

The rooms are the owner's five: classroom, cinema, gallery, kitchen, patio. "kitchen" has an answer today and needs
none. An accepted answer that is a label (`{"label": …}`) is the row that label creates; K19 writes that row's id and
name beside it once Mars is labelled, and changes nothing else in the query.

Until a query's labels exist it is scored apart: a run reports `waiting` (how many, and how many already pass) and
leaves them out of the measures above. Eight of the 21 are held out.

A world's labels come from its `labels` entry in `worlds`: a creator's script (`script`, a path in the souls checkout)
and the tasks whose labels it gives (`gives`). The runner seeds such a world with a creator, runs the script in the
creator's home before the test Soul is paired (from the souls checkout, with `--god` this repository's
`src/creator/souls-god.mjs`), and then counts every query whose `needs.tasks` are all in `gives` like any other; a
query that also needs another task (K17's descriptions, which the runner does not apply) still waits. Mars's is
K19's `worlds/patches/mars-labels-20261205/labels.mjs`, giving K14, K15, K16 and K19: 13 of the 21 count, and the 8
that need K17 wait.

## Running it

```
SOULS_CHECKOUT=<a soulsimulation/soulsimulation checkout> node tools/client-eval/search/run.mjs [--world eden|mars|hamlet[,...]] [--write <results.json>] [--show-held] [--keep] [--no-pass]
SOULS_CHECKOUT=<a soulsimulation/soulsimulation checkout> node tools/client-eval/search/run.mjs --serve <world>
```

`--serve <world>` builds that world as a run does (its labels and batches; no cast, no pass), pairs one Soul, prints the
creator's home and the Soul's home, and stays up until stopped: what a naming pass is written on.

The client asked is this repository's (`src/`, with `npm ci` and `npm run kit` done). The world side (the exporter, the
templates, `content/kinds` and the engine build tool) is the souls checkout `SOULS_CHECKOUT` names, with its
`pnpm install` done; use one at the commit the set's facts hashes were taken from.

For each world (all three unless `--world` names some) the runner builds it as "The worlds" says, refuses it if the
facts hash or an accepted id's name differs, serves it with a gateway and a directory, runs its creator's script if
it has one (`labels`, above; `served()` takes another as `script`) and applies its batches (`batches`, above; or
`batches` given to `served()`), stages its cast (`cast`, above; or `cast` given to `served()`), pairs one test Soul,
waits for its copy to show the cast, checks every accepted id, applies its naming pass (`pass`, above, unless
`--no-pass`), and asks
every query of that Soul's background process with the thin command's own `find` request: the answer
`souls.mjs find <q>` gets. It prints the measures per set, and per world, class and scale beneath, then every tuning
query not right at 1 with what was asked, what came back and what was expected. The held-out third prints its measures
alone; `--show-held` prints its failures too, for a report, never while tuning. `--write` keeps the run as a results
file: the measures, the client's tree and commit, and the tuning set's answers query by query.

Time is the round trip of the request to the background process, which holds `find` and the copy's freshness check
against the local world: at most that much above the time inside it. The engine's programs are the ones `V2_BIN` and
`V2_REPLICA_PKG` name, else the ones `node v2/tools/dev/engine-build.mjs --env` names in that checkout. A run takes about 45 s on a quiet laptop with the engine
built; the worlds live under the OS temp folder and are removed at the end.

[`baseline.json`](baseline.json) is main's score: the client at the commit it names, every query counted that the
runner can count (Mars labelled; Mars and the hamlet named by their passes), recorded as the second of two runs that agreed (its load is in the file). It is the score
every later change is held to: a change that touches search writes a results file beside it and compares, and a change
that moves the score records the baseline again in its own pull request.

## Changing the set

- Never to suit a result. A query is changed when the world changed, or its answer was wrong in the data.
- A template that changes ids or names is followed by a change here alone: the new hash, the new ids, nothing else.
- New queries are welcome (a class a world shows, a miss an owner reports): add them at the end with the next id.
