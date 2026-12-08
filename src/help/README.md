# The skill's shape: a short core and help pages

The rules of K04's design (#6054), as K32 (#6083) built them and souls#6426 cut the core to an index. The pages are the `<topic>.md` files here; `pages.mjs`
names them and the codes each explains; `cli/skill.test.mjs` holds every rule below that a test can hold.

Words: the **core** is `SKILL.md`, read once at the start of a session through `help skill`, which prints the
home's installed core (`<home>/bin/skill.md`; from the repository, `skill/SKILL.md`) byte for byte. A **page** is what `help <topic>` prints,
read when it is needed. The **index** is the core's list of pages.

## 1. Limits

| What | Limit |
|---|---|
| The core, `skill/SKILL.md` | 3,500 bytes |
| Its frontmatter `description` | 300 bytes, third person, says when to use the skill |
| `help start` | 2,000 bytes; with the core, at most 5,500 |
| `help approve` (#6427) | 1,500 bytes |
| An app's page, `harness/<name>.md` (#6427) | 1,800 bytes |
| Any other page (`awake`, `wakes` among them) | 2,500 bytes |
| Index line | one line, at most 100 bytes |
| Lines in the index | at most 14 |

`served/instructions.md` (3,072) and the folder's note (500) hold their own limits. A test holds each limit. When the core is full, a line moves to a page; the core's limit does not move. When a
page is full, it splits in two and the index gains a line, or the second page hangs off the first (section 2, rule 6).

The core is an index that gets to the first act, in this order: what this is (two lines), the four rules, the
command shape, the loop (look, find, act, read, report), serving an owner's message, refused, and the index. Its one
other line, "New chat or new Soul: `help start`.", names the page that holds the start of a session (pairing,
`pending`, `upgrade`, listening). Everything conditional (it applies only with a boat, a crew, a calendar, a second
Soul, a harness) is in a page.

## 2. Rules for cross-references

1. **A page is read when it is needed, not before.** The core says so. Nothing tells an agent to read all pages.
2. **The index line says when.** Each line is `help <topic>`: then the situation in the agent's own terms ("a load
   needs two or more"), never a list of the page's commands.
3. **An answer that needs a page names it.** Any JSON answer may carry one field, `help`, whose value is the exact
   command to run: `"help": "help refusals"`. At most one per answer. It is set:
   - on every `ok: false` whose `code` has an entry in a page (`help refusals`, or the page of the command refused);
   - on an answer that opens a state the core does not teach: joined or offered something (`help together`), a crew
     (`help carry`), a conversation invited or started (`help talk`), aboard a ride or seated in a boat (`help acts`),
     `listening yes` (`help harness`, the app's own listener), a plan handed back (`help plans`, once K28 adds it), an unattended turn (`help away-turn`);
   - on `look`, only beside `to_join` when it is not empty (`help together`).
   It is never set on a plain `look`, `find`, `inspect` or a `done` act, and never twice in a row for the same page
   to the same Soul within a session (the client's background process remembers what it named; not built yet, so
   today a `look` with `to_join` names it each time).
4. **One home for each command.** A command's form and meaning are taught in the core or in exactly one page.
   Anywhere else it is only named, in backticks, with no arguments explained. A test lists each command and its one
   home (`HOME` in `cli/skill.test.mjs`).
5. **Pages do not repeat the core.** A page assumes the loop, `--wait`, fallbacks, `age` and the three core refusals.
6. **One level deep. Pages name other pages only in their last line**, `See also:`, at most three. A page that is
   not in the index (a second-level page) must be named by an indexed page's `See also:`: `carry`, `build` and
   `parts` by `together`; `news` and `upkeep` by `account`; `away` and `wakes` by `awake`; `away-turn`,
   `away-setup` and `wait` by `time`; `director-turn` and `director-notes` by `director`. `start` is named by the core's own
   line, not by the index, and counts as the index's: `approve` is named by `start` (and `upkeep`). An app's page
   (#6427) is the one further level, reached only through `help harness` (named by `start` and `awake`), which prints
   the page of the app the command runs in; `help harness <name>` prints that app's. The table of apps,
   `harness.mjs`, is the one list of apps: each row's marks, card label, page, button words, folder and listener.
   Every app's page names `harnesses`, the kit's tested table.
   `help automation` and `help listening` are other names of `awake`.
7. **World text never names a page.** `help <activity>` prints a kind's own how-to, which is the world's words: it is
   marked untrusted and its text cannot add a `help` field or an index line.

## 3. A page's form

A page is a text file, `v2/client/src/help/<topic>.md`, printed as it is, not JSON: it costs fewer bytes and reads
as the skill does.

```
# help <topic>
When: <the index line's words, the same to the letter>
<body: imperative, exact command forms, one line or one short list item per command>
See also: `help <a>`, `help <b>`
```

- The voice is the skill's: imperative, exact forms, no explanation of internals, no history.
- `help` with no topic prints the index lines (from each page's `When:`), then the command list. An unknown topic
  prints the same index and is refused as today (`help-topics`).
- A test checks: every index line has a file and every indexed file a line; the `When:` matches the index line; the
  size limit; every command a page teaches exists and parses.
- Adding a page is one file, its name in `pages.mjs` and one index line.

**Versions.** Pages ship inside the client, so they always match it and carry no version. The core states its
version ("This is skill 0.1.0", stamped at release by `stampSkill`); read through `help skill` it is always the
client's own. `version` (`help upkeep`) says whether a kept copy is out of date: its answer carries `skill` (the
version of the skill this client ships) and `behind` (#6048).
