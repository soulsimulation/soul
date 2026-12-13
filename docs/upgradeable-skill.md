# The skill upgrades by layers, never a merge

Design for soulsimulation/soulsimulation#7176, built by soulsimulation/soulsimulation#7207 (Soul client, Horizon 1). It obeys the client
lane's binding design (soulsimulation/soulsimulation#6388, rules 2 and 16): one folder `~/souls/`, one client, the agent reads
everything through `help`, and the client writes nothing outside `~/souls` but the stub below. An earlier version of
this page proposed a three-way merge of owner edits; that was dropped on 8 Dec in favour of the layers below.

## 1. How each app loads a skill

| App | Where it reads | What it keeps |
|---|---|---|
| Claude Code | `~/.claude/skills/`, a project's `.claude/skills/`, plugins (namespaced), synced account skills; `CLAUDE.md` | A skill's name and description stay in context (cut at 1,536 characters); the body loads on use. It watches the folders, and after a compaction attaches the skills used again. Text a command printed is not attached again. |
| Codex | `~/.agents/skills`, `.agents/skills` (working folder up to the repository root), `/etc/codex/skills`; `AGENTS.md` | Name and description first, the file on use; edits are picked up. No folder of its own. |
| Cursor, Gemini CLI, OpenCode, Copilot | `~/.agents/skills` by their docs (read 8 Dec) | Not checked on an installed build yet (soulsimulation/soulsimulation#7090); each app's page says so until it is. |
| A chat app (Claude) | A zip skill uploaded in settings; a connector's tools | Not in scope: it has no folder. |

## 2. The layers

| Layer | Where | Written by | Upgrade |
|---|---|---|---|
| The stub | `~/.claude/skills/souls/SKILL.md` (`$CLAUDE_CONFIG_DIR/skills/souls/SKILL.md` when that is set), `~/.agents/skills/souls/SKILL.md` | `skill install`, on the owner's yes | never: its bytes never change |
| The shipped core | `.souls/bin/skill.md`, printed by `help skill` | the install | replaced whole |
| The shipped pages | inside the client (`bin/eden.mjs`, `bin/client/**`), printed by `help <topic>` | the install | replaced whole |
| The owner's notes | `~/souls/owner.md`, a plain file of theirs beside the home | the owner | never written |
| A plugin, where an app has them | the app's plugin folder | the app (soulsimulation/soulsimulation#7210, #7211) | by the app's own means |

**The stub** (`src/home/stub.mjs`) is a name, a description that says when to use it, and one instruction: run `node
~/souls/soul.mjs help skill` and follow it. It is under 600 bytes and names no version, no page and no command but
that one; a test holds its bytes. So nothing in an app's folders is ever upgraded or merged, and the core an agent
reads is always the running client's. Because Claude Code attaches a used skill again after a compaction and not a
printed text, the stub is what brings an agent back to `help skill` in a long chat.

It is written only on the owner's yes: `pending` carries `skill: null` and `skillOffer` (the question, and the
commands for yes and no) until they answer, at pairing or at the first `pending` after an upgrade, as the listening
offer does. `skill install` writes it (refused for a home that is not `~/souls/.souls`, since the stub names
`~/souls/soul.mjs`); `skill remove` is the owner's no and takes it away; `skill status` says where it is. The answer is
kept in `config.json` (`skillStub`). An upgrade never writes over a file that holds the stub.

**The owner's notes** are per home, not per Soul (what one Soul is like stays in `remember`). `help skill` prints the
shipped core, then the file under "Your owner's notes", which says that where the notes differ from the text above,
they win. The notes only add: they never replace a shipped section, so there is nothing to merge. At most 2,000 bytes
are shown, cut at a whole line, and the rest is counted. CRLF is read as LF. `doctor` names, beside the problems, a
line of the file that runs a command this client no longer answers.

## 3. The upgrade

`upgrade`, the background update (souls#6436) and a second run of the start page's line all reach `install` in
`src/upgrade/served.mjs`. It replaces the client and the core whole; it writes each file to a temporary name and
renames it into place; it keeps the client and core it replaced (`bin/eden-<v>.mjs`, `bin/skill-<v>.md`) for `upgrade
--rollback`. `owner.md` and the stub are not on its list of writes (`src/upgrade/writes.mjs`), and a test upgrades a
0.5.0 home past both.

**One guard.** The install records the hash of the core it shipped (`skillSha256` in `config.json`). A core found
changed at the next install (an agent edited `bin/skill.md` in place) is kept whole in `upgrade/skill-edited.md` and
named in the upgrade's answer (`skillEdited`) before it is replaced. It is never merged and never dropped; the owner's
words belong in `owner.md`.

Older homes may hold copies of the core beside `.souls` (`SKILL_COPIES`): the upgrade leaves them as it always has,
replacing a copy that is there. The home's guide block (`src/home/guide.mjs`, in `~/souls/AGENTS.md`) stays: it
serves chats opened in that folder.

## 4. Not done

- A live check: a fresh chat in an empty folder, told only "walk my Soul to the library", runs `help skill`
  unprompted. It needs a signed-in seat.
- Each app named for `~/.agents/skills` checked on its installed build (soulsimulation/soulsimulation#7090).
- Once Claude Code's plugin carries the stub (soulsimulation/soulsimulation#7210), `skill install` skips the Claude folder.
