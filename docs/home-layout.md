# The layout of a Souls home

Every file and folder the Soul client keeps in a home, the `.souls/` folder on its owner's machine: what each holds,
which code writes it, whose it is, and whether an `upgrade` may change it (soulsimulation/soulsimulation#6074). The
test `src/home/layout.test.mjs` reads the tables below: it fails when the client writes a file they do not list, and
when a module that writes files is missing from [Writers](#writers). A change that adds a file adds its row here in
the same pull request. Paths of code on this page are under `src/` of this repository, the loader under `served/`.

This page moved here with the client (soulsimulation/soulsimulation#8625), as `docs/commands.md` did: it holds this
repository's code, which its test reads. The copy in soulsimulation (`v2/docs/home-layout.md`) described the client
that repository pinned when the client moved.

How a home is found (`--home`, `SOULS_HOME`, the nearest `.souls/` upward) is in `src/home/home.mjs` `findHome`. The
design this grew from is soulsimulation's `docs/design/soul-context.md` section 1; where the two differ, this page is
the client's.

## Reading the tables

- **Path** is relative to `.souls/`. `<name>` stands for one part of a file name (no `/`); `**` for anything below
  that folder.
- **Whose:** *owner* is the owner's data: what a Soul knows, said, chose or keeps, and every token. The client
  never deletes it (two exceptions, in [Changing a format](#changing-a-format)). *client* is the client's own
  working state: rebuilt from the world or the owner's data, or meaningful only while a process runs. It may be
  replaced or removed.
- **Upgrade:** what `upgrade` may do to it, as `main` does it today (`src/upgrade/served.mjs`, the install
  step, and `src/upgrade/upgrade.mjs`, which brings a Soul of the earlier client line across). *no* means
  no upgrade step writes it.
- **Format:** the version the file names, or *none*. A data file without a version is version 1 by implication: the
  next change to its shape adds a version field, and a reader treats a missing one as 1.

Since #6045 the agent runs `upgrade` at the start of every session, and since #6048 a client of the earlier 2.36 line
always counts as older than the served one; its bundle is kept as `bin/eden-<version>.mjs` like any other.

## In the home

| Path | Holds | Written by | Whose | Upgrade | Format |
|---|---|---|---|---|---|
| `.gitignore` | `*`: a home inside a repository is never committed | `home/home.mjs` `makeHome`, `served/loader.mjs` | client | no (written once, with the home) | text |
| `soul.mjs` | the client, in a person's one home `~/.souls` (soulsimulation/soulsimulation#8099), which holds its own client file; any other home's client file is beside it (see [Outside the home](#outside-the-home)) | `home/doctor.mjs` (`doctor --fix`), `served/loader.mjs` | client | no (an upgrade writes `bin/eden.mjs`; `doctor --fix` copies the newer over the other) | the client's `VERSION` line |
| `chats.json` | mode 0600, which Soul each recent chat acted as last (`acting`, soulsimulation/soulsimulation#8283), the last 50; written whole, then renamed | `home/acting.mjs` | client | no | none |
| `agent-session.json` | mode 0600, the agent app's session the last hook named (its transcript file, the app, when) | `wake/hooks.mjs` | client | no | none |
| `other-homes.json` | the folders of older homes a command ran in, so `doctor` names them and `import` finds them (folder names only, each written once) | `home/elsewhere.mjs` | client | no | none |
| `this-home-only` | nothing that is read. While it is there, `daemons`, `reap` and `doctor` reach the clients of this home alone and say how many of other homes they left out; without it they reach every client of the computer's user. For a test's home, or a second person's (soulsimulation/soulsimulation#10300) | `home/home.mjs` `makeTestHome`, for `develop/folder.mjs` and the client's own test tools; else whoever keeps the home. No command removes it | owner | no | empty |
| `startup/answer.json` | mode 0600, the owner's answer to starting with the computer (`automation startup yes` or `no`), and when | `home/startup.mjs` | owner | no | none |
| `startup/launch.mjs` | what the start entry runs: finds the current client, runs `automation startup run` | `away/install.mjs` | client | no | script |
| `startup/launch.sh` | the start entry's launcher (macOS, Linux) | `away/install.mjs` | client | no | script |
| `startup/launch.cmd` | the start entry's launcher (Windows) | `away/install.mjs` | client | no | script |
| `startup/launch-error.json` | why the start launcher could not start the client | `away/install.mjs` | client | no | none |
| `startup/<job>.service` | the Linux systemd user service of the start entry | `away/install.mjs` | client | no | systemd |
| `startup/<job>.xml` | the Windows scheduled task of the start entry | `away/install.mjs` | client | no | Task Scheduler |
| `kinds-own/<namespace>.<name>.json` | a world creator's kind record made by `adopt` from their own model, by `make` from a kind there is, or read back from the world by `describe <kind> --record`, to edit and define again | `creator/adopt.mjs`, `creator/make.mjs`, `creator/record-back.mjs` | owner | no | the world's |
| `models-own/<name>.mjs` | a model a world creator's agent writes by code (`model <name>`); its script writes `<name>.glb`, `<name>-look.png` beside it | `creator/models/workshop.mjs` | owner | no | none |
| `models-own/shapes.mjs` | what those scripts import: the way to this client's shapes; written again by each `model` | `creator/models/workshop.mjs` | client | no | none |
| `models-made/<namespace>.<name>/` | the light file `adopt` made from a model of the owner's that was too heavy, `rich.glb`, and `report.json`; or `mended.glb` (`mended-again.glb` beside the owner's own file of that name), a file that goes as it is but for a material a page would show wrong; made again by the next `adopt` | `creator/models/index.mjs`, `creator/adopt.mjs` | owner | no | the world's |
| `scenes/<name>.json` | a scene a world creator saved (`scene save`) | `creator/scenes.mjs` | owner | no | `souls-scene/1` |
| `imports/<file and world>.jsonl` | how far a `god import` came, a line at a time: which thing of the file became which here (ids alone), so the same command goes on where it stopped; removed when the import is whole | `creator/import-record.mjs` | client | no | `souls-import/1` |
| `packs/<name>.pack.json` | kinds of a world creator's own with their models, and a place of them, for another world (`pack save`) | `creator/pack.mjs` | owner | no | `souls-pack/1` |
| `packs/.mark-word` | mode 0600, a random word of this home that the mark of a pack file is made with, so that whoever wrote the file can't name it (`pack add`); made again when it is gone | `creator/pack.mjs` | client | no | none |
| `uploads/<hash>.json` | an upload's answer that carries a model's tops, kept for `define --tops` | `creator/souls-god.mjs` | client | no | the world's |
| `config.json` | worlds by key (`url`, `gateway`, `history`, `name`), a world's key being the name in its address, and for a further world of that name at another address `<name>-2` with the name as `slug`; Souls (`id`, `world`, `name`, `account`); `default`; `accounts`, `activeAccount`, `device`; news `feeds`; `consolidation` settings; `output.chars`, the character budget of `next`, `look` and `act --wait` (`output --chars`); the client record (`client`, `previousClient`, `previousSkill`, `clientSite`, `clientLib`). No token. | `pair/pair.mjs`, `account/account.mjs`, `home/commands.mjs`, `home/news.mjs`, `home/output.mjs`, `upgrade/*` | owner | yes: the client record; bringing a Soul across, its world's `gateway` (the file as it was is kept first in `upgrade/config-before.json`) | none (a home from the earlier line carries `version: 1`, which is kept and not read) |
| `credentials.json` | mode 0600, every token in the home: `souls.<id>.<world>.token` (a world creator's helpers too, as `souls.c_<helper id>`, removed when the helper lapses or its claim is released), `accounts.<alias>.token`, `pendingLogins`, `formerly`, `upgraded`. `doctor` opens it without reading it, and makes and removes `credentials.json.<pid>.tmp` beside it, to say whether this computer lets a login be kept (soulsimulation/soulsimulation#9556) | `pair/pair.mjs`, `account/account.mjs`, `home/commands.mjs` (move), `upgrade/upgrade.mjs`, `creator/souls-god.mjs` (a helper's seat) | owner | yes, bringing a Soul across: adds its new token and moves the old entry, untouched, under `formerly`; `--rollback` parks the new one under `upgraded`. No token is dropped. | none |
| `helpers.json` | a world creator's helpers' seats in this home, by seat (`c_<helper id>`): the claim each builds under, the creator that made it, its world and when it lapses; `status` and `build claims` remove a lapsed or released one with its token | `creator/souls-god.mjs` | client | no | none |
| `.lock` | mode 0600, held while `config.json` or `credentials.json` is changed: the process holding it, which keeps it as long as it runs. `.lock.<token>` beside it, for a moment, is who passes over one whose holder ended, and `.lock.<pid>.tmp` the one being made | `home/lock.mjs`, `soul/home.mjs` | client | no | a process id, a token and when that process started |
| `locks/<name>.lock/holder.json` | mode 0600, the process holding a lock of the home, and when it started (`credentials`, `turns`, `builds`, `schedule`, `scene`); taken over only when its holder ended (the folder is renamed aside first), however long one that runs has it; `<name>.lock.<token>` beside it, for that moment, is who takes it over. A start slot (`start-<k>`) is given on after 90 s. `doctor` makes `locks/credentials.lock` and removes it at once, when it is not there, to say whether this computer lets it be taken | `home/lock.mjs`, `home/doctor.mjs` | client | no | none |
| `aliases.json` | each Soul's former id and the id it has now | `upgrade/upgrade.mjs` | owner | yes (only an upgrade writes it) | `souls-aliases/1` |
| `upgrade.json` | which Soul became which when brought across | `upgrade/upgrade.mjs` | client | yes | `souls-upgrade/1` |
| `upgrade.log` | the output of the background crossing (`upgrade --finish`) | `upgrade/upgrade.mjs` | client | yes | text |
| `upgrade/config-before.json` | `config.json` as it was before the first crossing changed it; written once, `--rollback` restores it | `upgrade/upgrade.mjs` | owner | yes (once) | as `config.json` |
| `upgrade/config-last.json` | `config.json` as it was before the last client install changed anything; a failed install puts the home back from what it saved | `upgrade/served.mjs` | owner | yes | as `config.json` |
| `upgrade/auto.json` | the last automatic install's record: from, to, whether it went and why not | `upgrade/auto.mjs`, `upgrade/served.mjs` | client | yes | none |
| `upgrade/auto.lock` | the home's one install lock, made with `wx`, holding the installer's process id; `auto.lock.take` is the marker that removes a stale one | `upgrade/served.mjs`, `upgrade/auto.mjs` | client | yes | a process id |
| `upgrade/auto.told` | made once the agent has been told of the last automatic install | `upgrade/auto.mjs` | client | yes | when |
| `upgrade/skill-edited.md` | the owner's edited skill, kept before an install writes the new one over it | `upgrade/served.mjs` | owner | yes | as `bin/skill.md` |
| `config.last-good.json` | a copy of `config.json` as it last read whole, never one that lost a world a Soul holds a login for; `doctor --fix` puts it back over a damaged `config.json` | `home/doctor.mjs` | owner | no | as `config.json` |
| `doctor/<when>/<file>` | everything a `doctor --fix` replaced or removed, kept first: `config.json`, `config.damaged.json`, `<id>.daemon.lock`, `home.move.lock`, `folder.move.lock`, `eden.mjs` | `home/doctor.mjs` | owner | no | as the file kept |
| `automation.json` | the owner's turn budget (`budget.hour`, `budget.day`), each Soul's share the owner set (`shares`), and whether automation is paused; one that is there and cannot be read counts as paused and is never written over | `wake/turns.mjs` | owner | no | none |
| `turns.jsonl` | one row per turn the client caused: when, cause, Souls, live or away, charged or not | `wake/turns.mjs` | owner | no | none |
| `turns.1.jsonl` | the turn list before its last rotation (512 KB) | `wake/turns.mjs` | owner | no | as `turns.jsonl` |
| `upgrade/refused.json` | each Soul whose crossing was refused for good (`world-unplaced`, `not-yours`, `declined`...), with the code and when; a bare `upgrade` asks for it again at most once a day, and a crossing that succeeds takes it out | `upgrade/upgrade.mjs` | client | yes | none |
| `upgrade/finishing.json` | the process of the background crossing still waiting on its owners, and when it started, so a second `upgrade` starts no other; removed when it ends, and not trusted after a day | `upgrade/upgrade.mjs` | client | yes | none |
| `.client-check.json` | the last time the home's site was asked for a newer client, and its answer | `upgrade/served.mjs` | client | yes | none |
| `.feed-check` | empty; left by a client before #6072, whose background news check it timed. Nothing writes or reads it now. | no module now (formerly `cli/souls.mjs`) | client | no | empty |
| `pairing.json` | mode 0600, the pairing request waiting for the owner; its secret fetches the token once; removed when answered | `pair/here.mjs` | client | no | none |
| `pairing-god-<world>.json` | mode 0600, a creator's pairing request for one world, waiting for the owner; one per world; removed when answered | `pair/here.mjs` | client | no | none |
| `pairing.log` | one JSON line per poll of that request | `pair/here.mjs` | client | no | none |
| `.move.lock` | held while a Soul moves to or from this home, and in the folder it is imported from: the process, which move, which Soul and that folder. One a cut move left is removed by `doctor --fix` alone (soulsimulation/soulsimulation#9910) | `home/commands.mjs` | client | no | none |
| `builds.json` | a world creator's build sessions: brief, steps, edits sent | `creator/session.mjs` | owner | no | none |
| `reports/<draft>.json` | a feedback report the owner drafted, then its sent mark | `feedback/report.mjs` | owner | no | none |
| `cases/` | mode 0700, the owner's private cases (`report case`); kept on this computer only, never sent | `feedback/case.mjs` | owner | no | none |
| `cases/<draft>.draft.json` | mode 0600, a case's draft: the exact text shown, its items and keep code; removed when kept or by `report case delete <draft>`, else by the next `report case` command once it is 15 minutes old (no process sweeps it) | `feedback/case.mjs` | owner | no | none |
| `cases/<case>.json` | mode 0600, a kept case: the lines the agent marked as the player's (the client does not check the marking; masked; Soul and world ids stay as written), what timing and receipts suggest, the steps, this Soul's id, and the hash of the text the owner was shown; removed only by `report case delete` | `feedback/case.mjs` | owner | no | none |
| `cases/<file>` | what was said in a session, a speaker per line (`player: <words>`), written by the owner's agent for `report case draft --said`, each thing said on one line; the labels are the agent's and the client checks none. The client reads it once and removes it however the draft ends, keeping only the masked `player:` lines in the draft; a case's or a draft's file is refused as a words file and left untouched | the owner's agent; removed by `feedback/case.mjs` | owner | no | text |
| `director/NOTES.md` | the director's notes on several Souls of this home: the cast, the owner's standing directions, the story so far, moments worth a picture (its template is `help director-notes`) | the owner's agent, as director; the client only when `cast up` starts a cast and none is there (`home/cast-up.mjs`) | owner | no (no upgrade step writes it) | markdown |
| `director/scene.json` | mode 0600, the scene that is on (`scene start <page>`): the page's parts, which began when, what the director changed; each Soul's `turn` shows that Soul's own part while it is on; written under the home's lock `scene`; removed by `scene end` | `home/scene.mjs` | owner | no | `v` |
| `director/scenes.jsonl` | mode 0600, one line per scene that ended: when, who, its measure, what came out differently; one nobody ended (`left`) has its line when the next begins | `home/scene.mjs` | owner | no | `v` |
| `bin/eden.mjs` | the client in use | `upgrade/served.mjs`, `upgrade/replace.mjs` (the rename, retried on Windows), `served/loader.mjs` | client | yes | the client's `VERSION` line |
| `bin/skill.md` | the skill in use | `upgrade/served.mjs` | client | yes | the skill's version stamp |
| `bin/.eden.mjs.next` | the new client while an install writes it; renamed over `bin/eden.mjs` | `upgrade/served.mjs` | client | yes | as `bin/eden.mjs` |
| `bin/.skill.md.next` | the new skill while an install writes it; renamed over `bin/skill.md` | `upgrade/served.mjs` | client | yes | as `bin/skill.md` |
| `bin/eden-<version>.mjs` | the client replaced; one is kept for `--rollback` | `upgrade/served.mjs` | client | yes | as `bin/eden.mjs` |
| `bin/skill-<version>.md` | the skill replaced, kept with it | `upgrade/served.mjs` | client | yes | as `bin/skill.md` |
| `bin/lib/<hash>/replica.js` | the daemon's library for a kept version (`<hash>`: its wasm's sha256, 16 hex) | `upgrade/served.mjs` | client | yes (versions no longer kept are removed) | build |
| `bin/lib/<hash>/replica_bg.wasm` | the same library's wasm | `upgrade/served.mjs` | client | yes | build |
| `bin/client/<version>-<digest>/**` | the client's modules, unpacked once per version; `.whole` marks a complete folder, `.compiled` holds what Node made of them (it checks each against the text it was made from). A command runs the modules its own file carries: one changed here by hand is not what it runs ([change the client](developing.md)) | `served/loader.mjs` | client | yes (versions no longer kept are removed) | build |
| `bin/lib/node_modules/playwright-core/**` | the browser driver pictures are drawn with, where an earlier client put it or where the folder all worlds share cannot be written ([Outside the home](#outside-the-home)); used as long as it is there (`.part-<process>-<time>` beside it while it is unpacked, `.old` while it replaces one) | `shoot/setup.mjs` | client | no | the package's |
| `bin/lib/browsers/**` | the driver's own browser, there for the same two reasons | `shoot/setup.mjs` | client | no | the browser's |
| `kinds/<world>/<kind>.json` | one of that world's entries, kept so the client's own checks know them; two worlds of a home can stand on different releases, so each has a folder of its own | `pair/pair.mjs` | client | no (fetched again from the world) | the world's |
| `kinds/<world>/.entries.json` | the tag and files of the entries kept there, so an unchanged world sends nothing; which kinds this world walks along their line. Written last: a folder that has it is whole | `pair/pair.mjs` | client | no | none |
| `kinds/<kind>.json` | the entries of a client that kept one folder for all worlds; read for a world until its own folder is whole, and written no more | a client before `home/kinds-dir.mjs` | client | no | the world's |
| `kinds/.entries-<world>.json` | their tag and files, for each world | the same | client | no | none |
| `kinds/.activities-<world>.json` | the activities a world serves; removed when it serves none | `pair/pair.mjs` | client | no | the world's |
| `kinds/<world>.kinds` | a world's kinds, as text | `pair/pair.mjs` | client | no | the world's |
| `kinds/.kinds-<world>.json` | the tag of the kinds kept | `pair/pair.mjs` | client | no | none |
| `operator/<world>/**` | a world this computer edits as an operator of its site (`god <verb> --world <world> --as-operator`): a small home of its own, laid out as this one, with that world's address, copy, build sessions and process; its `credentials.json`, mode 0600, holds a token of some minutes for that world alone, and is emptied by the operator's `logout` | `account/operator.mjs`, and as in this table | client | no | as this home's |
| `helpers/<claim>/config.json` | a world creator's short-lived helper: its own small home, made by a client before soulsimulation/soul#122 (souls#6581), which keeps a helper's seat in `credentials.json` and `helpers.json` instead; an older one is left alone and still works when `SOULS_HOME` names it | `creator/souls-god.mjs` | client | no | as `config.json` |
| `helpers/<claim>/credentials.json` | the helper's token, mode 0600 | `creator/souls-god.mjs` | client | no | as `credentials.json` |
| `helpers/<claim>/helper.json` | the helper's claim, creator and expiry | `creator/souls-god.mjs` | client | no | none |
| `helpers/<claim>/kinds/<world>.kinds` | the creator's kinds, copied for the helper | `creator/souls-god.mjs` | client | no | the world's |
| `tmp/photo-<pid>.jpg` | a profile photo while it is resized; removed after | `account/photo.mjs` | client | no | JPEG |
| `cache/shoot-browser/**` | the headless browser profile `shoot` draws with | `shoot/shoot.mjs` | client | no | the browser's |
| `cache/shoot-browser.sock` | the page `god look` keeps open answers here; it stays for 2.5 minutes after the last look (ten without a graphics card), with 3 GB at most, or a quarter of the computer's memory if that is less | `shoot/keeper.mjs` | client | no | none |
| `cache/shoot-browser.soon` | that page was opened behind an edit, for a look to come, and nobody has looked since: it is not opened so again | `shoot/keeper.mjs` | client | no | empty |
| `cache/shoot-browser.log` | what that page's process did, since it began | `shoot/keeper.mjs` | client | no | text |
| `cache/shoot-browser-looks/**` | its pictures, until the command that asked takes them | `shoot/keeper.mjs` | client | no | PNG or JPEG |
| `away/state.json` | away's settings (the owner's) and its state | `away/state.mjs` | owner | no | none |
| `away/log.jsonl` | one row per wake and turn, the last 1000 | `away/log.mjs` | owner | no | rows carry `version: 1` |
| `away/log.jsonl.tmp` | the log while old rows are dropped, renamed over it | `away/log.mjs` | client | no | as `away/log.jsonl` |
| `away/log-unread.jsonl` | rows that could not be read (cut off by a power cut or a full disk), moved here when the log drops its old rows | `away/log.mjs` | owner | no | text as it was found |
| `away/log-dropped` | how many rows rotation has dropped | `away/log.mjs` | client | no | a number |
| `away/<lock>.lock/owner.json` | the holder of an away lock (`turn`, `control`) | `away/state.mjs` | client | no | none |
| `away/<lock>.reap` | an empty folder held while a dead holder's lock is cleared | `away/state.mjs` | client | no | folder |
| `away/child.json` | the running turn's harness process | `away/runner.mjs` | client | no | none |
| `away/launch.mjs` | what the scheduled job runs: finds the current client, runs one dispatch | `away/install.mjs` | client | no | script |
| `away/launch.sh` | the job's launcher (macOS, Linux) | `away/install.mjs` | client | no | script |
| `away/launch.cmd` | the job's launcher (Windows) | `away/install.mjs` | client | no | script |
| `away/launch-error.json` | why the launcher could not start the dispatcher | `away/install.mjs` | client | no | none |
| `away/jobs/<job>.timer` | the Linux systemd user timer | `away/install.mjs` | client | no | systemd |
| `away/jobs/<job>.service` | the Linux systemd user service | `away/install.mjs` | client | no | systemd |
| `away/jobs/<job>.xml` | the Windows scheduled task | `away/install.mjs` | client | no | Task Scheduler |
| `souls-models-<six letters>/` in the computer's temporary folder | the models of an import or a pack while they are sent; removed after | `creator/uploads.mjs` | client | no | GLB |
| `**/<file>.tmp` | a file being written (`config.json.tmp`, `config.json.<pid>.tmp`, ...): written whole, then renamed over the real one; left only by a crash, and never read | every writer | client | yes | none |
| `**/<folder>.tmp/**` | a folder being written (an unpacked client, a library), renamed into place when whole | `served/loader.mjs`, `upgrade/served.mjs` | client | yes | none |

## In a Soul's folder

`souls/<id>/`, one folder per Soul, named by its local id (`s_…`, a world creator's `c_…`), never by its name. A creator's grant
is the same in every world it made: its first world here has the plain id, each further one `c_…-in-<world>` (`src/home/seats.mjs`).
Everything here is the Soul's own context except `runtime/`, which is the running client's.

| Path | Holds | Written by | Whose | Upgrade | Format |
|---|---|---|---|---|---|
| `souls/<id>/SOUL.md` | identity and voice, the owner's to edit; the client reads it, and writes it only when `cast up` makes the Soul and none is there | the owner, `home/cast-up.mjs` | owner | no | markdown |
| `souls/<id>/MEMORY.md` | above the marker line the owner's; below it, what consolidation summarized, and under each summary the owner's corrections of those days, word for word from the log | `soul/consolidate.mjs` | owner | no | markdown, the marker line |
| `souls/<id>/builds.json` | the build sessions of a creator's second and further worlds, as the home's `builds.json` is its first's; `souls/<id>/locks/` holds its lock | `creator/session.mjs` | owner | no | none |
| `souls/<id>/locks/<name>.lock/holder.json` | mode 0600, as the home's `locks/`, for that `builds.json` | `home/lock.mjs` | client | no | none |
| `souls/<id>/first-walk.json` | the first-walk mark: when the first walk was given and its acts (`{at, acts}`); `first` answers that the walk is done while it is there, `first --again` passes over it | `pair/first.mjs` | client | no | none |
| `souls/<id>/listening.json` | the owner's answer to live listening, and when | `daemon/stream-lines.mjs` | owner | no | none |
| `souls/<id>/hook-stops.json` | mode 0600, what the chat's stop hook last showed this Soul's owner, so it is not shown twice | `wake/hooks.mjs` | client | no | none |
| `souls/<id>/plan.json` | the Soul's one plan (K28): its steps, the step it is on, its state and end time; written whole before each step and when it ends | `schedule/plan.mjs` | owner | no | none |
| `souls/<id>/wishes.json` | the owner's wishes for this Soul's turns (K52, `direct`): at most five, 300 bytes each, numbered; shown apart at the top of each `turn` until ended; written whole (a temporary file, then a rename) | `wake/turns.mjs` | owner | no | `v: 1` |
| `souls/<id>/worlds/<world>.json` | presence in a world: home or visiting, last place, last seen | `soul/memory.mjs` | owner | no | none |
| `souls/<id>/memory/log/memory-events.jsonl` | the append-only record everything else in `memory/` is made from | `soul/memory-folder.mjs` | owner | no | each line names `eden-memory-folder/1` |
| `souls/<id>/memory/log/memory-events.cut-<byte>-<hash>.txt` | what was left of a last line cut off by a power cut or a full disk, set aside so the memory goes on; a `.tmp` beside it while it is written | `soul/memory-folder.mjs` | owner | no | text as it was found |
| `souls/<id>/memory/by-hand.md` | lines somebody wrote by hand in a file under `memory/` that the client writes anew, moved here with the file's name and the time; `memory <words>` finds them, and nothing else reads them. The first line of each such file says so (soulsimulation/soulsimulation#9900) | `soul/memory-folder.mjs` | owner | no | none |
| `souls/<id>/memory/self.md` | projection: who the Soul says it is | `soul/memory-folder.mjs` | owner | no | made from the log |
| `souls/<id>/memory/goals.md` | projection: goals | `soul/memory-folder.mjs` | owner | no | made from the log |
| `souls/<id>/memory/promises.md` | projection: promises, plans and invitations | `soul/memory-folder.mjs` | owner | no | made from the log |
| `souls/<id>/memory/places.md` | projection: places | `soul/memory-folder.mjs` | owner | no | made from the log |
| `souls/<id>/memory/references.md` | projection: public identities known of | `soul/memory-folder.mjs` | owner | no | made from the log |
| `souls/<id>/memory/scorecards.md` | projection: interval scorecards | `soul/memory-folder.mjs` | owner | no | made from the log |
| `souls/<id>/memory/knowledge.md` | projection: facts learned, with their sources | `soul/memory-folder.mjs` | owner | no | made from the log |
| `souls/<id>/memory/lessons.md` | projection: working fixes | `soul/memory-folder.mjs` | owner | no | made from the log |
| `souls/<id>/memory/ledger.md` | projection: objects held and given | `soul/memory-folder.mjs` | owner | no | made from the log |
| `souls/<id>/memory/queue.md` | projection: the supplied queue | `soul/memory-folder.mjs` | owner | no | made from the log |
| `souls/<id>/memory/people/<person>.md` | projection: one page per person met; a promise shows the owner's latest correction of it (`remember --correct`) on a line of its own under it, as the brief does; the digest and `memory` show every correction, those of the promises it replaced among them. A promise is open until it is kept, the owner closes it (`--correct <id> --closed`), or a newer one to the same person names it (`--replaces`); its words stay, and the owner's corrections of it stand under the newer one too, until the owner corrects or closes that one (soulsimulation/soulsimulation#8730). A line this Soul said goes on the page of each Soul it names; where two share the first name it says, only the one whose whole name it says (soulsimulation/soulsimulation#8651, `src/memory/month.test.mjs`) | `soul/memory.mjs` | owner | no | made from the log |
| `souls/<id>/memory/journal/<day>.md` | projection: one page per day; removed once consolidation has summarized it into `MEMORY.md` | `soul/memory-folder.mjs`, `soul/consolidate.mjs` | owner | no | made from the log |
| `souls/<id>/memory/schedule.md` | the Soul's schedule, the owner's to edit; written first empty, then by `rule`. Each entry ends with who made it, `by owner` or `by me` (the Soul, in an away turn); one with neither is shown as the Soul's, and an away turn removes only `by me` (soulsimulation/soulsimulation#8730) | `schedule/schedule.mjs`, `soul/memory-folder.mjs` | owner | no | its header line and `# Next intention number:` |
| `souls/<id>/memory/consolidation.json` | consolidation's ledger: the last day summarized | `soul/consolidate.mjs` | owner | no | none |
| `souls/<id>/memory/soul-proposal.diff` | lines consolidation proposes for `SOUL.md`, never inside its `## Pinned` section, which is the owner's; the owner applies them or not | `soul/consolidate.mjs` | owner | no | a unified diff |
| `souls/<id>/recordings/index.json` | recordings in retrospect: the owner's yes (`on`, off when absent) and size limit (`limitBytes`), one row per picture (the memory record it shows, when, where, bytes, when made), the last request that made nothing | `shoot/recordings.mjs`, `shoot/recall.mjs` | owner | no | `souls-recordings/1` |
| `souls/<id>/recordings/<hash>.jpg` | a picture of one remembered moment, made on request from the world's public history; over the limit the oldest made are removed | `shoot/recall.mjs` | client | no | JPEG |
| `souls/<id>/recordings/<hash>.part.jpg` | a picture while it is checked against its moment; renamed into place, or removed | `shoot/recall.mjs` | client | no | JPEG |
| `souls/<id>/recordings/<hash>.webm` | a clip of one remembered moment (`recordings clip`), `<hash>.<camera>.webm` for a camera asked by name; over the limit the oldest made are removed | `shoot/clip.mjs` | client | no | WebM |
| `souls/<id>/recordings/<hash>.part.webm` | a clip while it is written; renamed into place | `shoot/clip.mjs` | client | no | WebM |
| `souls/<id>/memory/.consolidate.lock` | held during a consolidation pass | `soul/consolidate.mjs` | client | no | a process id |
| `souls/<id>/runtime/daemon.lock` | the running daemon's process, and when it started | `daemon/take-lock.mjs`, `home/commands.mjs` | client | stopped, not edited | none |
| `souls/<id>/runtime/daemon.log` | the daemon's log, with no token, capped; a line that repeats is counted. Appended by the thread beside the daemon's loop, in the order logged, so a slow disk never holds the beat; a stop writes every line before the lock is released, and an exit (a start that fails included) writes every line before the process ends, the start's failure after its lock is released; either way unless one append is held past 10 s: that one is left to the thread, and may land after later lines or not at all. A kill loses at most the lines not yet written (those logged since the append under way began). Nothing bounds the lines waiting while a disk stalls (estimated well under 50 KB a minute), nor the answers held meanwhile until their lines are written, which take memory too | `daemon/log.mjs` (through `daemon/appender.mjs`), `daemon/daemon.mjs`, `daemon/client.mjs` (the daemon's output when it starts) | client | no | text |
| `souls/<id>/runtime/daemon.1.log` | the log's older part, copied there at the cap | `daemon/log.mjs` (through `daemon/appender.mjs`) | client | no | text |
| `souls/<id>/runtime/daemon.json` | the daemon's cursor and intent sequences, on disk before each intent is sent; written beside, flushed and renamed by the thread beside the daemon's loop, which appends its log too | `daemon/daemon.mjs`, `daemon/state-saver.mjs`, `daemon/state-saver-thread.mjs` | client | no (a handed-over daemon keeps it) | none |
| `souls/<id>/runtime/daemon.damaged-<when>.json` | a `daemon.json` that did not read, set aside; the daemon starts from an empty state | `daemon/daemon.mjs` | client | no | as `daemon.json` |
| `souls/<id>/runtime/copy.records` | the saved copy of the world (K07): every record it held, appended by hash | `daemon/saved-copy.mjs` | client | no | `souls-copy/2` (in `copy.json`) |
| `souls/<id>/runtime/copy.json` | the saved copy's head: its identity, length and last record | `daemon/saved-copy.mjs` | client | no | `souls-copy/2` |
| `souls/<id>/runtime/<file>.set-aside` | a saved copy that did not match its world, set aside (`copy.json.set-aside`, `copy.records.set-aside`) | `daemon/saved-copy.mjs` | client | no | as the file |
| `souls/<id>/runtime/cast.json` | what `cast` last saw of this Soul while its client ran, shown when it does not | `home/cast.mjs` | client | no | none |
| `souls/<id>/runtime/wanting.json` | a Soul whose delivery waits: when, and until when (`{at, until}`); its next look renews it | `wake/turns.mjs` | client | no | none |
| `souls/<id>/runtime/taken.json` | the world refused this computer's token for the Soul (its owner disconnected it, or moved the Soul): the token's hash, the gateway that refused it and when; void once a new token is kept or its world has another address, removed at the next sign-in | `home/taken.mjs` | client | no | none |
| `souls/<id>/runtime/quit.json` | the owner quit the daemon; its next start removes it | `daemon/daemon.mjs` | client | no | none |
| `souls/<id>/runtime/daemon.sock` | the daemon's socket (Windows uses a named pipe instead) | `daemon/daemon.mjs` | client | no | socket |
| `souls/<id>/runtime/woken.json` | what a `next` for several Souls printed for this one and its `turn` has not shown: at most 20 lines, shown for an hour at most, and how many were let go unseen; and why it is not listened for, once its owner was told (soulsimulation/soulsimulation#9535) | `wake/turn.mjs` | client | no | `v` |
| `souls/<id>/runtime/trace.jsonl` | one line per act and its end, for `stats` and reports. Appended by the daemon's log thread, as `daemon.log` is, with the same limits on a stop, a kill and a stalled disk | `stats/trace.mjs` (through `daemon/appender.mjs`) | client | no | `souls-v2-trace/1` (lines unversioned) |
| `souls/<id>/runtime/trace.old.jsonl` | the trace before its last rotation | `stats/trace.mjs` (through `daemon/appender.mjs`) | client | no | as `trace.jsonl` |
| `souls/<id>/runtime/map.json` | the last overhead map the dashboard read from the Soul's client (its body, the Souls near it, the named places), shown when the client is not running | `home/map-read.mjs` | client | no | none |
| `souls/<id>/runtime/creator-trace.json` | a world creator's last commands | `creator/trace.mjs` | client | no | none |
| `souls/<id>/runtime/.memory.lock` | held while memory is written | `soul/memory.mjs` | client | no | none |

When an upgrade brings a Soul of the earlier client line across, `upgrade/upgrade.mjs` renames its folder from
`souls/<former id>/` to `souls/<new id>/`, every file in it as it was, and never over a folder that exists;
`--rollback` renames it back. No upgrade writes a file inside a Soul's folder.

## Outside the home

The client also writes these, never anything else outside `.souls/`:

| Path | Holds | Written by | Upgrade |
|---|---|---|---|
| `soul.mjs` beside `.souls/` (inside it for `~/.souls`) | the client the guide names; `doctor --fix` copies the newer of it and `bin/eden.mjs` over the other, keeping the one replaced under `doctor/<when>/`; the loader writes it once beside a client left only under an earlier name (`eden.mjs`, `souls.mjs`), and puts the home's checked client back over a newer copy whose upgrade failed | `home/doctor.mjs`, `served/loader.mjs` | no |
| `AGENTS.md`, `CLAUDE.md` beside `.souls/` | the guide: one marked block; every byte outside it is kept, and a file whose text would not change is not written | `home/guide.mjs` | yes, the block |
| `SKILL.md`, `.claude/skills/souls/SKILL.md`, `.agents/skills/souls/SKILL.md` beside `.souls/` | copies of the skill; replaced only where one is there | `upgrade/served.mjs`, `upgrade/upgrade.mjs` | yes |
| `game.soul.away.<key>.plist` in the user's `Library/LaunchAgents` folder (macOS) | away's scheduled job; `away off` removes it | `away/install.mjs` | no |
| `game.soul.start.<key>.plist` there too (macOS); a link to `startup/` in the user's systemd folder (Linux); a task in Task Scheduler (Windows) | the start entry (`automation startup yes`); `automation startup no` removes it | `away/install.mjs` | no |
| `souls/SKILL.md` in Claude Code's skills folder (`$CLAUDE_CONFIG_DIR/skills/`, else `~/.claude/skills/`) and in `~/.agents/skills/` | the stub skill, on the owner's yes (`skill install`); `skill remove` takes it away | `home/stub.mjs` | no (it never changes) |
| `.souls-moving/` beside `~/.souls` (`.moving/` beside an older home's `.souls`), with `.lock` in it | a Soul on its way from an older home into the person's (`import <folder> --yes`); there only while a move needs it. An older home left empty is renamed `.souls.moved-<date>`, kept | `home/elsewhere.mjs` | no |
| a link to `away/jobs/` in the user's systemd folder (Linux); a task in Task Scheduler (Windows) | away's job, made by `systemctl --user link` and `schtasks`; `away off` removes it | `away/install.mjs` | no |
| the folder a Soul moves through, which the owner names: `souls/<id>/**` (the Soul's folder without `runtime/`), `credentials.json` (its tokens only), `soul.json` (its id, world and name) | a Soul on its way to another home; once the copy is checked byte for byte, the Soul leaves this home | `home/commands.mjs` | no |
| a file the owner names: `shoot --out`, `recordings clip --time` or `--ago` (by default `clip-<world time>.webm` in the folder the command runs in), `look ladder --out`, `names check --out`, a creator's `export <file>` (by default `world.souls.json` in the folder the command runs in) | a picture, a film, a reference picture, a naming report, a world's export | `shoot/shoot.mjs`, `shoot/again.mjs`, `help/ladders.mjs`, `creator/names.mjs`, `daemon/ops-creator.mjs` | no |
| `souls-pictures/<driver version>/` in the user's cache folder (`Library/Caches` on macOS, `$XDG_CACHE_HOME` or `.cache` on Linux, `%LOCALAPPDATA%` on Windows; `SOULS_PICTURES` names another place for `souls-pictures`): `node_modules/playwright-core/**` and `browsers/**`, and for a moment an empty `.try-<letters>/` that tells whether it can be written | the picture helper and, on a computer without Chrome or Edge, its headless browser, once for all of a person's worlds, on the owner's yes (`recordings setup --yes`). No command takes it away: deleting `souls-pictures` frees the space, and the next picture asks again | `shoot/setup.mjs` | no |
| `souls-rehearsal.<six letters>/` in `/tmp`, or in the app's temporary folder, or where `develop folder --in` says: two folders, `tmp`, empty, and `home`, with a Souls home kept to itself (`.souls/this-home-only`) | the place for a rehearsal of a change to Souls; what the owner's agent then puts there is not the client's writing. `rm -rf <the folder>`, the last line the command prints, removes it | `develop/folder.mjs` | no |

## Logins in one file

Every token a home holds, every Soul's in every world and every account's, is in the one file `credentials.json`, mode
0600, by design. One file is one thing to protect and one thing an agent is told never to read. The rest of the
home holds no secret, so it can be read, searched, shown in a report, moved or synced without a token going with it;
a move (`home/commands.mjs`) carries the tokens separately and checks them. A token is read only where a connection
needs it and is never written to an argument, an environment variable, a log line, an error or any other file.

## Changing a format

- **A new version reads the old.** A reader takes every version written before it: a missing field takes its old
  meaning, and a file with no version field is version 1. A reader that meets a version newer than its own refuses
  by name (as the memory log does, "unsupported machine log") and changes nothing.
- **Nothing is rewritten in place without a kept copy.** A change of format that rewrites owner data keeps the file
  as it was first, as `upgrade/config-before.json` keeps `config.json`, and the change can be undone from it. Every
  write of a whole file goes to a temporary file that is renamed over the old one, so a crash leaves the old file
  whole; logs are appended to. Written in place today, to be brought under this rule: `souls/<id>/listening.json`
  (`daemon/stream-lines.mjs`), `reports/<draft>.json` (`feedback/report.mjs`), a helper's files
  (`creator/souls-god.mjs`) and the guide in `AGENTS.md` and `CLAUDE.md` (`home/guide.mjs`).
- **Owner data is never deleted.** The log, `SOUL.md`, `MEMORY.md` above its marker, `schedule.md`,
  `credentials.json` and the rest marked *owner* above are not removed by any client step but two: a projection is
  made again from the log, a line written in it by hand first moved to `by-hand.md` (a person's page may go, and a journal day consolidation has summarized into `MEMORY.md`
  is removed, its events still in the log), and a move removes a Soul from one home only after its copy in the
  other is checked byte for byte.
- **A new file is a new row here**, in the same pull request, with its owner, its writer and its version.

## Writers

Every module of the client that writes to disk, and where. The test checks this list against the code: a module
that writes and is not here fails it.

- `account/account.mjs`, `account/operator.mjs`, `account/photo.mjs`; `away/install.mjs`, `away/log.mjs`,
  `away/runner.mjs`, `away/state.mjs`; `creator/adopt.mjs`, `creator/import-record.mjs`, `creator/make.mjs`, `creator/models/index.mjs`, `creator/models/making.mjs`,
  `creator/models/workshop.mjs`, `creator/pack.mjs`, `creator/record-back.mjs`,
  `creator/scenes.mjs`, `creator/session.mjs`,
  `creator/souls-god.mjs`, `creator/trace.mjs`, `creator/uploads.mjs`; `daemon/client.mjs`, `daemon/daemon.mjs`, `daemon/log.mjs`, `daemon/take-lock.mjs`,
  `daemon/saved-copy.mjs`, `daemon/state-saver.mjs`, `daemon/state-saver-thread.mjs`, `daemon/stream-lines.mjs`; `feedback/case.mjs`, `feedback/report.mjs`;
  `home/acting.mjs`, `home/cast-up.mjs`, `home/cast.mjs`, `home/commands.mjs`, `home/doctor.mjs`,
  `home/elsewhere.mjs`, `home/guide.mjs`, `home/held.mjs`, `home/home.mjs`, `home/keeps.mjs`, `home/lock.mjs`, `home/map-read.mjs`,
  `home/news.mjs`,
  `home/output.mjs`, `home/scene.mjs`, `home/seats.mjs`, `home/startup.mjs`; `pair/first.mjs`, `pair/here.mjs`, `pair/pair.mjs`; `schedule/plan.mjs`,
  `schedule/schedule.mjs`; `shoot/clip.mjs`, `shoot/recall.mjs`, `shoot/recordings.mjs`, `shoot/setup.mjs`,
  `shoot/keeper.mjs`, `shoot/shoot.mjs`; `soul/consolidate.mjs`, `soul/memory-folder.mjs`, `soul/memory.mjs`; `stats/trace.mjs`;
  `upgrade/auto.mjs`, `upgrade/replace.mjs`, `upgrade/served.mjs`, `upgrade/upgrade.mjs`; `wake/hooks.mjs`,
  `wake/turn.mjs`, `wake/turns.mjs`; `served/loader.mjs` (paths under `src/`, the loader under `served/`).

Names in these modules that are files the client only reads, never writes: a harness's own
`node_modules/@openai/codex/bin/codex.js` and `node_modules/@anthropic-ai/claude-code/cli.js` (`away/runner.mjs`
starts the harness from them), and `noop.js`, the name `shoot/shoot.mjs` resolves a browser module from. Also only
read: `soul-client.json`, the description of a release folder `upgrade --from <folder>` installs from
(`upgrade/served.mjs`); the browsers `shoot/setup.mjs` looks for before it installs one (Chrome and Edge at
`Google/Chrome/Application/chrome.exe` and `Microsoft/Edge/Application/msedge.exe`, and a driver's browsers under
`ms-playwright` in the system's `Library/Caches` or `.cache`), and the installed driver's `package.json`. `startup`, and
the client file soul.mjs `home/doctor.mjs` and `home/home.mjs` look for, are names in paths listed above. Not in a home: `souls-move-` is the prefix of a system
temporary folder `creator/souls-god.mjs` moves a helper's seat through, removed after. `souls-make-` is that of
one `creator/make.mjs` reads the world's copy in, removed after.

From soulsimulation/soul#122 (souls#6581) a helper's files are `credentials.json` and `helpers.json`, written whole
and renamed under the `credentials` lock.

Modules that write but not to a home:

- `home/stub.mjs`: the stub skill, `souls/SKILL.md` in the agent apps' skills folders (see
  [Outside the home](#outside-the-home)).
- `creator/models/blender.mjs`: `adopt` of an FBX or Blender file keeps what the owner's Blender hands over in one new
  temporary folder, and takes it away again.
- `help/ladders.mjs`: `look ladder --out <file.jpg>`, the reference picture, to the file the owner named.
- `creator/names.mjs`: `names check --out <file>`, the report, to the file the owner named.
- `shoot/again.mjs`: `recordings clip --time` or `--ago`, the film, to the file the owner named or a new one beside.
- `develop/folder.mjs`: `develop folder` makes one new folder, `souls-rehearsal.<six letters>`, in `/tmp` (else in the
  temporary folder its app gives it, or in the one `--in` names), with two in it: `tmp`, empty, and
  `home`, with the rehearsal's Souls home (`.gitignore` and `this-home-only`, written by `home/home.mjs`). It refuses a
  place under a folder that holds a `.souls`. Nothing of the client removes it: the last line the command prints,
  `rm -rf <that folder>`, takes it away with all that was put in it.

- `mcp/sessions.mjs`: the server's MCP service keeps each session's own small home in its private folder.
- `mcp/oauth.mjs`: the chat sign-in keeps two files in the MCP service's sessions folder (`--root`), never in a Soul's
  home: `oauth.key` (mode 0600, the random key that signs and seals; written once) and `connectors.json` (mode 0600,
  one row per approved connector, its Soul token sealed with that key; written whole, then renamed over the old one).
  Both are secrets; no value is logged or shown.
- `daemon/ops-creator.mjs`: a creator's `export <file>` writes the world's nodes as JSON to the absolute file the owner
  named (the same file as the last row of [Outside the home](#outside-the-home)); it writes nothing else.
- `mcp/tools.mjs`: writes `docs/site/mcp.md` in the repository, a build step.
- `sync/library.mjs`: a probe's own cache folder, named on its command line.
- `daemon/slow-storage-fixture.mjs`: a test fixture, never run by the client. It writes a test home in the test's own
  temporary folder, and its record of beats and held file calls beside that home.
- `soul/home.mjs`: the earlier client's home code, carried over; this client calls only its guide merge
  (`mergeSoulGuide`, `importsAgents`), which writes nothing. Its other writers (`pending/`, `gods/`, a `homes.json`,
  `export` and `import`) are not called by this client.
