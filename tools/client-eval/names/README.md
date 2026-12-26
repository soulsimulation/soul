# What a Soul cannot find

Forty everyday requests per world, asked as typed of a Soul on Eden and on Mars as they are, with the creator's words
they already carry (souls#6445). The point is the gap: which requests fail because the world has no word for what
was asked, and which layer should have carried it. The naming tasks are held to this yardstick.

[`queries.json`](queries.json) holds the requests. **Its queries are not shown to an agent that writes names**
(tracker souls#6389, binding design 7): an agent that names a world from these requests would score its own answers.
[`run.mjs`](run.mjs) runs them.

## The set

Forty queries per world, ten in each group, written once and kept:

- `name`: a place by its name ("the café", "the cinema").
- `use`: what one wants to do ("somewhere to wash my hands", "something to boil water in").
- `place`: a thing by where it is ("the counter in the café", "a table on the first floor of the library").
- `incidental`: a thing by a detail around it ("the fairy lights by the pond", "the kettle on top of the white fridge").

Each was written by reading the world's map and a Soul's copy of it, for something that is really in the world.
`accept` lists the right rows, id and name, at most five. Where any of one kind will do and the world has more than
five of them ("somewhere to wash my hands": Eden has 37 sinks and washbasins), `acceptKinds` names the kinds instead.
A query is right when `find`'s first row is one of them. `accept: "none"` (right only when find gives nothing) is
allowed; no query uses it.

The worlds are each built from its template and its creator's words as they are on souls main:

| World | Template | Then, in order |
| --- | --- | --- |
| `eden` | `worlds/templates/eden-2026.json` | `worlds/patches/eden-2026-about-20261205/batch.json` (apply-batch) |
| `mars` | `worlds/templates/mars-two.json` | `worlds/patches/mars-labels-20261205/labels.mjs`, then `worlds/patches/mars-about-20261205/batch.json` |

| `bombay` | `worlds/templates/mars-bombay-beach.json` | the template's own words (`about.ts` writes them as a batch) |
| `big` | Eden's, with Bombay Beach's town beside it ([`big.mjs`](big.mjs), 7,852 things) | Eden's; it is asked Eden's forty |

A template that changed since the set was written is followed, not refused: each accepted row is found again by its import
origin ([`../origins.json`](../origins.json), written by `../search/run.mjs --origins` at the commit the set is pinned
to; Bombay's answers carry their origins themselves). A question whose every answer is gone is left out and named.

**The number that must not fall** is `node tools/client-eval/words.mjs` ([`../words.mjs`](../words.mjs), held in
[`../words.json`](../words.json)): the requests of all four worlds right at the first row, and the tokens of an answer.
[`travel.mjs`](travel.mjs) measures how a creator's new word reaches a Soul that is there, and one that was away.

Mars's labels go first: they find rows by their template names, which the about batch's titles replace (run the other
way round, every label is unresolved). The batch keeps a field the labels gave other words.

## Running it

```
SOULS_CHECKOUT=<a souls checkout> node tools/client-eval/names/run.mjs [--world eden|mars|bombay|big] [--misses] [--rows <folder>] [--write <results.json>] [--keep]
SOULS_CHECKOUT=<a souls checkout> node tools/client-eval/names/run.mjs --serve eden
```

The world is started by the search runner's `served()` (`../search/run.mjs`): exported, seeded with a creator seat,
served with a gateway and a directory, the creator's steps applied with this tree's `souls-god`, and one Soul paired
through the directory's test sign-in. Each query is `{op: 'find', words}` on that Soul's daemon socket, as
`souls.mjs find <words>` sends it: no model, fake minds, the words as typed. Time is the round trip of that request,
the median of five asks after the scored one. The counts come from the Soul's copy as its daemon saves it on a clean
stop, read back through the client's own `rowsOf` (the rows `find` reads, with their own `scale`).

`--serve <world>` starts that world the same way, prints the creator's home and the Soul's home, and stays up until
Ctrl-C: `souls-god.mjs describe` with `SOULS_HOME` the creator's home and `souls.mjs find <words>` with the Soul's both
answer. A naming task's local runs start their world with it.

The engine's programs come from `V2_BIN` and `V2_REPLICA_PKG`, else the checkout's shared build
(`v2/tools/dev/engine-build.mjs --env`).

## Where names stand

**Eden re-pinned, 10 December 2026 (souls#7596).** Eden's template changed after 8 December and its rows were
renumbered: today's Soul's copy has 10,375 rows. The set's accepted Eden rows were moved to today's rows by each
row's import origin (field 1: every row of the world the set was written for is in today's, under a new id where it
moved), and its facts hash and row count re-pinned. Today's run, the set's own steps (souls main `d50e328`, client main `0360ed1`, local
Eden, fake minds): **35 of 40** (name 10, use 8, place 8, incidental 9), with no accepted row's name differing.
Re-pinned again on 11 December at souls main `cb8e8b3`: its export of Eden is a new facts hash (`369da2cd…`; the
arcade shops' titles of souls#7619, the showcase and library kinds of souls#6217, and the exporter's own changes) with
the same 10,375 rows, every accepted row under the same id. One accepted name moved: the amphitheatre's area
(`…-11243`, import origin `e_fdaae2c1.area`) now reads as its zone's title, "Village Amphitheatre", since place paths
use the live title (#234). Same score, **35 of 40** (name 10, use 8, place 8, incidental 9), client at this change.

Measured 7 December 2026: client main `a209954`; world side souls `37a68ea` (its engine build; main's next commit adds
world fields 109 and 110, which neither world uses yet). Two runs per world, both alike in every query. Times are from
a busy laptop (load 9 to 18 on 16 cores): read them as an upper bound.

| | Eden | Mars |
| --- | --- | --- |
| **Right at the first row, of 40** | **30** | **30** |
| name, of 10 | 10 | 10 |
| use, of 10 | 5 | 8 |
| place, of 10 | 8 | 9 |
| incidental, of 10 | 7 | 3 |
| find, median / 95th percentile (runs 1, 2) | 4.9 / 16.2 ms, 3.6 / 14.0 ms | 0.9 / 4.9 ms, 1.1 / 3.3 ms |
| Rows in the Soul's copy | 10,126 | 218 |
| Regions: rows (title, template slug, kind and counter) | 444 (8, 434, 2) | 10 (4, 4, 2) |
| Buildings | 366 (254, 112, 0) | 8 (8, 0, 0) |
| Places (rooms, named places) | 867 (867, 0, 0) | 10 (10, 0, 0) |
| Things | 5,249 (86, 5,163, 0) | 168 (166, 0, 2) |
| Parts | 0 | 1 (1, 0, 0) |
| Buildings with no name (slug only) | 112 | 0 |
| Rooms with no name | 0 | 0 |
| Things sharing a name in one place (groups) | 1,748 (460) | 99 (26) |
| The copy on disk (records and head) | 11,365,009 bytes | 8,682,275 bytes |
| Rows with any words of their own | 1,349 | 189 |
| Bytes of words: titles, other names, descriptions, uses | 56,323: 12,704, 10,438, 33,181, 0 | 17,853: 3,106, 4,448, 10,299, 0 |

A title is words a person would say ("Eden Café"); a template slug is the importer's name and nothing more
("kitchen-fridge", "lamp-street-34"); kind and counter is the name the copy gives a row the world named not at all
("far_land 30"). Eden's 867 places all have titles, but they are a room's kind said once more ("Kitchen", "Bath",
"Reading"), the same in every house. Two things share a name in one place when, under the same nearest named row, their
names differ by a counter at most ("shelf-1", "shelf-2"; "Ceramic Mug", "Ceramic Mug 2"). Words are 0.5 % of Eden's
copy on disk and 0.2 % of Mars's.

**The number #6458 must beat on Eden: 30 of 40 at the first row today; its bar is 34 of 40.**

Re-pinned 7 December 2026 (souls#6869): souls#6862 changed Eden's template, so Eden's facts hash is today's; every
accepted row keeps its id and name. On it, client main `65b322e` scores Eden 32 and Mars 30 of 40 (the about batch
only, as the set says; Eden's names batches of souls#6458 are patches, not the template).

### The misses

Every miss, which is the ten worst in each world (a miss at rank 2 is less bad than one with no right row at all). The
word is the one the world lacks for that request; the layer is where it belongs: the kind's card (its entry, for
every world), the god's label (a title or a place a creator gives this one row), or the naming pass's "also called"
(aliases) or "used for" (field 109).

Eden (none of the ten has the right row anywhere in find's answer):

| Query | find's first row | Missing word | Layer |
| --- | --- | --- | --- |
| e12 something to write on | a hotel room's desk | write (on a chalkboard) | the kind's card |
| e17 somewhere to have a bath | a room named "Bath" | bath (a bathtub's word) | the kind's card |
| e18 somewhere for a child to swing | nothing | swing (the kind is "swings") | the kind's card |
| e19 somewhere to lock up my bike | nothing | lock (a bike rack's use) | the kind's card |
| e20 something to read | a forest path's "reading" | read (books on a bookcase or bookshelf) | the kind's card |
| e24 a table on the first floor of the library | nothing | first floor (the annex's "Reading upstairs 1") | the god's label |
| e27 the teacher's desk in the Eden classroom | the Eden Classroom building | teacher's desk (the desk is "classroom-teacher") | the pass's also called |
| e33 the fairy lights by the pond | nothing | fairy lights (the kind is "twinkle_lights"; "lights-pond-1" is in no named place) | the kind's card |
| e36 the speaker by the performance stage | nothing | stage (the speaker stands in no named place; only its slug says so) | the god's label |
| e39 the tall bookcase on the east side of the library | nothing | tall (the shelf is "library-east-shelf") | the pass's also called |

Mars:

| Query | find's first row (rank of the right one) | Missing word | Layer |
| --- | --- | --- | --- |
| m15 somewhere to keep food cold | nothing | cold (a fridge's or freezer's use) | the kind's card |
| m31 the red sofa by the window in Mimos | nothing | window (its room says "glazing") | the pass's also called |
| m33 the front row of seats in the cinema | nothing | front row (the "First Audience Tier") | the pass's also called |
| m40 the low table with the floor cushions | the library bookshelf | cushions (the table's own words name only "reading corner") | the pass's also called |
| m19 something to water the plants with | the first garden bed | plants (on the watering can) | the pass's used for |
| m32 the kettle on top of the white fridge | the white fridge | white fridge (the kettle stands in no named place, not on the fridge) | the god's label |
| m26 the sofa in the tea room | the tea room itself (2) | tea room (the room's title lists its sofa, so it outranks the sofa) | the god's label |
| m37 the projector on the classroom table | the classroom table (2) | table (the projector part is not on it in the tree) | the god's label |
| m34 the chest freezer next to the white fridge | the white fridge (2) | next to (the freezer's description says "by") | the pass's also called |
| m39 the vise in tool camp | Tool Camp and Library (2) | vise (the bench's kind does not say it) | the kind's card |

By layer: Eden's misses are mostly the kinds' cards (six of ten), where one entry fixes every world; Mars's are mostly
the god's labels and the pass's other names (eight of ten), because the labels script already named its places.
