# The skill upgrades like a library

Design for soulsimulation/souls#7176 (Soul client, Horizon 2 to 3). Not built. It obeys the client lane's binding
design (soulsimulation/souls#6388): one folder `~/souls/`, one client, the agent reads everything through `help`,
the client writes nothing outside `~/souls`, and no new command.

## 1. How each app loads a skill today

| App | Where it reads | Copy or in place | An edit |
|---|---|---|---|
| Claude Code | Skills in `~/.claude/skills/`, a project's `.claude/skills/`, plugins, synced account skills; `CLAUDE.md`. The description stays in context; the body loads on use. | In place. It watches the folders and picks up edits in the same session. Synced skills are downloaded copies. | The agent's file edit, or the person in an editor |
| Codex | Skills in `.agents/skills` (working folder up to the repository root), `~/.agents/skills`, `/etc/codex/skills`; `AGENTS.md`. Name and description first, the file on use. | In place. "Detects skill changes automatically" | The same |
| Cursor | `.cursor/rules`, `AGENTS.md`, user rules in its settings | Not confirmed: its docs address now redirects elsewhere. `SKILL.md` support not confirmed | Files or the settings screen |
| A chat app (Claude) | A zip skill uploaded in settings; a connector's tools | A copy held by the app, with no version history | Download, edit, upload again |
| Gemini CLI, OpenClaw, Hermes, others | Not confirmed ("not tested" in `src/help/harness.mjs`) | Not confirmed | Not confirmed |

Sources: the public skills pages of Claude Code and Codex, and Claude's help article on skills, all read on 8 Dec
2026. Codex's `AGENTS.md` locations and every Cursor fact come from earlier reading and were not checked again.

**What Souls does today.** It uses none of these. A new chat runs `node ~/souls/soul.mjs help skill`, which prints
`.souls/bin/skill.md`. `help <topic>` prints a page from the client's bundle. A home made by an earlier client may
hold copies beside `.souls` (`SKILL_COPIES` in `src/upgrade/writes.mjs`). `install` in `served.mjs` overwrites them
whole. An owner's edit there, or in `bin/skill.md`, is lost at the next upgrade. This design fixes that.

A copy in an app's folder (`~/.claude/skills/souls/`, say) is outside `~/souls`: no upgrade reaches it. `help
harness` says so, and suggests that such a copy be a one-line pointer to `help skill`, not the text itself.

## 2. The layers

| Layer | Where | Upgrade |
|---|---|---|
| Shipped core | `.souls/bin/skill.md` | replaced whole |
| Shipped pages | inside the client (`bin/eden.mjs`, `bin/client/**`) | replaced whole |
| Shipped history | inside the client: the core of each release since 0.5.0, by version (about 3.5 KB each) | comes with it |
| Owner's sections | `.souls/own/skill.md`, `.souls/own/pages/<topic>.md` | merged (section 3) |
| Their bases | `.souls/own/base/<topic>.md`: the shipped section each started from, and its version | moved forward by a clean merge |
| Conflicts | `.souls/own/conflicts/<topic>.json` | kept until settled |

`own/` gets rows in the C2 home table, which `src/home/layout.test.mjs` holds.

**The unit is a section:** a `## ` heading and its text, plus the text before the first heading. An owner section
with a shipped heading replaces that section. One with a new heading is added after the shipped text, under `##
Your owner's own`. An owner page with no shipped page of its name is a new topic. The core's `## Rules` can only gain
lines; it is never replaced or removed (a test holds it).

**`help skill` composes at read time.** It prints the shipped core with the owner's sections in place, and one line
if a conflict is open. `help <topic>` does the same for a page. Nothing composed is written, so nothing goes stale.

**An edit.** The owner says it in their chat ("always greet people in French"). The agent writes it with a flag on
an existing command, the same in every app:

    node ~/souls/soul.mjs help skill --own "<heading>" "<text>"

It keeps the shipped section under that heading as the base. Empty text drops the owner's section, and `--own`
alone prints the owner's layer. No agent opens a file under `~/souls`. What one Soul is like stays in `remember`.

**Edits made in place.** An agent may still edit `bin/skill.md`, or a copy beside the home, with its own file tool.
The install records each shipped file's sha256 (from `soulClient`), so a file whose hash differs is an edit. The
next upgrade lifts it into `own/`, taking the base from the shipped history by the version in its frontmatter. Each
changed section becomes an owner section, a new one becomes an addition, a deleted one becomes an empty owner
section. If there is no base, the whole edit becomes one open conflict, never dropped. Then the shipped file is
replaced.

## 3. The upgrade

**One step is added.** `soul upgrade`, the background update (souls#6436) and a second run of the start page's line
all reach `install` in `served.mjs`. After the files are checked and before anything is renamed into place, it now
merges the owner's layer against the new shipped text. Checking, the floor and the handover are unchanged.

**The three-way merge**, for each owner section, from base B, the owner's section M and the new shipped section N:

- N = B: nothing to do.
- M = N: the change has shipped. The owner's section is retired, and kept in the upgrade's record.
- Otherwise a line merge (diff3), written in the client in about 150 lines. The client's only dependency stays zod,
  and there is no `git`, which Windows may lack.
  - Clean: the merge becomes the owner's section, and its base moves to N.
  - Conflict: the owner's section **stays in force, unchanged**, with base B. `own/conflicts/<topic>.json` holds
    B, M, N and both versions.
- N drops the heading: the owner's section moves under `## Your owner's own`, with a conflict noted.

**Shown to the owner's agent.** Each of these carries `skillConflicts: <n>` and `help: "help skill --conflicts"`:
the upgrade's answer, the listener's `update` line (soul#108) and `pending`. `help skill --conflicts` prints both
texts and the lines where they disagree. The agent asks its owner one plain question, then writes the answer with
`--own`, which closes the conflict and moves the base to N. A background upgrade never waits for this.

**Never dropping either side.** Owner text leaves `own/` only by `--own` with empty text, or when M = N, and the
record keeps it in both cases. The new text is in the shipped layer and in the conflict file.

**Idempotent.** The merge is a pure function of B, M and N. Upgrading to the installed version finds N = B and
writes no byte. A test runs each upgrade twice and compares the trees.

**Cross-platform.** Text is read as UTF-8 with CRLF taken as LF, and written with LF. Paths use `node:path`; there
is no shell and no link. Each write goes to a `.tmp` file and is then renamed into place. On Windows a refused
rename (`EPERM`) is tried three times, then refused with a reason, and the home is left as it was.

**Rollback.** Before its first change, the install copies `own/` to `upgrade/own-before/`. `upgrade --rollback`
puts back the kept client, its skill, and `own/`. `writes.mjs` lists both folders, and its test rolls back an
edited home.

## 4. Open questions for the owner

1. **Edits only through `--own`?** That is the proposal, the same in every app. The alternative, direct edits to
   `own/` files, suits coders but breaks "never open a file under `~/souls`".
2. **Size.** A new chat reads at most 5,500 bytes. The proposal: at most 1,500 bytes of owner text in the core, the
   rest in owner pages.
3. **Per home, not per Soul?** That is the proposal.
4. **The chat app** has no folder: its owner layer would be kept by the world, per account. Not in scope.
5. **`own/` hidden in `.souls/`**, or shown as `~/souls/own/`? The proposal: hidden.

## 5. The first three tasks, in order

1. **The owner's layer, read through `help`** (ceiling 3 h). `own/`, the section rules, the locked `## Rules`,
   `--own`, and the C1 and C2 rows.
   *Done when:* `help skill` and `help <topic>` compose, with add, replace and drop each tested. Replacing `## Rules`
   is refused. Today's upgrade leaves `own/` byte for byte. `npm run check` is green.
2. **The three-way merge and its conflict view** (ceiling 4 h, second read). `src/upgrade/merge.mjs`, the merge
   step in `install`, the conflict files, `--conflicts`, `skillConflicts` on `upgrade`, `update` and `pending`, the
   lift of in-place edits from the shipped history, and the rollback of `own/`.
   *Done when:* every case in section 3 is tested, including a conflict that keeps both texts and a lift with no
   base. A second upgrade changes no byte. A rollback restores `own/` exactly.
3. **The path from 0.5.0 on macOS, Linux and Windows** (ceiling 3 h). One `ci` test on three runners: install the
   0.5.0 release; edit an owner section, `bin/skill.md` and a copy beside the home, one of them with CRLF endings;
   serve two later builds, one that conflicts.
   *Done when:* on all three, the clean edits survive, the conflict is shown with both sides, a second upgrade
   changes nothing, and a rollback gives the earlier tree back.
