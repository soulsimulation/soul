# The command table

Every command the client answers, the Soul's (`soul.mjs`, `src/cli/souls.mjs`) and the creator's (`souls-god.mjs`,
`src/creator/souls-god.mjs`): its words and flags, the top-level fields of its answer, the help page that teaches it,
and the client version that added it. This is contract C1, Soul commands, and the creator rows are the verbs of C8,
creator edits (soulsimulation/soulsimulation#6385, #6599).

**The rule.** Add commands and fields. Never remove a command or change what a field means within a major version of
the client, from the first release that has ten users; before that, a command may be removed or renamed, and one
that is answers for one more release with `moved`, the form that does it now. The skill's core teaches at most 12
commands, and a new command names the one it replaces or the one page that teaches it (soulsimulation/soulsimulation#7215).
A change that adds a command or a field adds or edits its row in the same pull request.
`src/cli/commands.test.mjs` holds this page to the code: it fails when the client answers a command with no row, when
a row names a command the client no longer answers, and, for each answer it can make with no world and no daemon,
when the answer has a top-level field its row does not list.

How to read a row:

- **Words** are the forms, terse; the help page explains each flag. `a \| b` is a choice of forms.
- **Fields** are the top-level keys of a success answer, in backticks. A field one form alone carries is listed with
  the others. "Text", "lines" or "nothing" says the command prints no single JSON object.
- **Help** is the one page that teaches the command: `core` is the skill's core (`help skill`), `help <page>` a help
  page, `skills/creator.md` the creator's skill, `none` a command no page teaches, which `help` does not list.
  `COMMAND_PAGES` in `src/help/pages.mjs` holds the same for the Soul's commands: `help <command>` answers from it.
- **Added** is the first release that answers it. The repository's first release, 0.1.0, carried every command the
  client had then.

**Fields any answer may carry**, listed here once and on no row: `ok`, `at`, `age`, `stale`, `gap`, `unchangedMs`,
`old_copy` (first of all, on a read, until the world has confirmed the copy the client kept from before it started: in
words, how old what follows is, why, and what helps),
`changed`, `clientNowUtc`, `news`, `help`, `now`, `update`, `cut`, `started`, `plan`, `missed`, `away`, `owner`; a refusal's
`code`, `detail`, `op`, `try`, `ask`, `doctor`, `fix`, `sent`, `local`, `sequence`; a creator's edit whose answer
came only when it was asked about again: `late`. In a home of several Souls a command of one Soul's also carries `who` (its name); one that named none also carries `soul` (its id), and its `who` says it went
to the home's default and how to name another.

**In an away turn** (one the Soul takes while its owner is not there) what is the owner's is refused and changes nothing:
Away and automation settings, the owner's rules, reflexes and wishes, Souls and logins, `quit`, `upgrade`, what is sent
to the developers, and the creator's client. The code ends in `owner-only`; `src/away/owner.mjs` and the commands
themselves say which forms, and `src/away/owner.test.mjs` lists every one. A wake handed after others were dropped, as at
most 50 wait, says so in `dropped`: the owner's are kept before the Soul's own.

**The wait fields**, on a row that says so (an act waited for to its end, `cli/act-wait.mjs`): `phase`, `reason`,
`receipt`, `holding`, `held`, `away_m`, `held_off_by`, `from_afar`, `sat_in`, `aboard`, `off`, `in_place`, `why`,
`stillRunning`, `arrived`, `message`, `ends_by`.

## The Soul's commands

`node ~/.souls/soul.mjs <command> [words]`; with several Souls, `<soul> <command> [words]`, and `<soul>,<soul>` or `all`
in front of `next`, `cast`, `direct` and `listening` (any other: `one-soul-each`, nothing sent); any command takes
`--soul <id>`, `--home <path>` and `--chars <n>`. A flag the command has no use for is refused (`unknown-flag`, with the
command's own flags) and nothing is sent; `src/cli/command-flags.mjs` is the table.

| Command | Words and flags | Fields | Help | Added |
|---|---|---|---|---|
| `accounts` | `accounts [--use <alias>]` | `accounts` | help account | 0.1.0 |
| `ack` | `ack <message id> "<reply>" [--close done\|failed]` | `acked`, `reply`, `closed`, `open`, `after`, `next` | core | 0.1.0 |
| `act` | `act <act> [<act>...] [<name>=<id>] [for=<s>] [--for <message id>] [--wait] [--key <k>]` \| `act --request-json '<object>'` | `basis`, `params`, `lasts_s`, `checked`, `dropped`, `unlinked`, `closes`, `arriving`, `end`; a drive (`drive:<place>`), `drive` (car, place, metres, about how long); with `--wait` the wait fields; a walk that ends at a gathering, `next` and `step`; an act that ended this Soul's part in something, `part_ended` | core | 0.1.0 |
| `adopt` | `adopt <id\|grant> [<world url>] [--force] [--move] [--as <alias>]` | `step`, `paired`, `soul`, `grant`, `history`, `historyNote`, `worldName`, `entries`, `kinds`, `name`, `named`, `guide`, `welcome`, `alias`, `memoryTransferred`, `say` | help account | 0.1.0 |
| `automation` | `automation [pause\|resume\|budget <quiet\|normal\|lively\|n> [--day <n>]\|share <Soul> <n>\|even\|startup yes\|no]` | `paused`, `pausedAt`, `budget`, `spent`, `startup`, `souls`, `lines`, `say`, `held` (pause: each Soul's rules that wait), `runs` and `missed` (resume: what goes on, and the timed acts whose moment passed, not sent late), `entry`, `removed` | help awake | 0.1.0 |
| `away` | `away on\|off\|status` \| `away bell <https url>\|off --soul <id>` \| `away budget\|cost\|quiet\|limit\|model\|skip ...` \| `away snapshot\|confirm\|release\|cancel ...` | `enabled`, `harness`, `job`, `budget`, `fallback`, `approval`, `running`, `cost`, `settings`, `runs`, `tokens`, `souls`, `summary`, `recent`, `lines`, `removed`, `soul`, `bell`, `key`, `how`, `say`, `note` | help away | 0.1.0 |
| `batch` | `batch '<json list of reads>' [--fresh]` | `results` | help find | 0.1.0 |
| `browse` | `browse [<id>] [--kind <k>] [--all] [--cursor <n>] [--fresh]` | `world`, `in`, `up`, `total`, `from`, `kinds`, `rows`, `kind`, `next`, `then`, `note` | none | 0.1.0 |
| `calendar` | `calendar` \| `calendar add "<title>" --place <id> --in <minutes> --for <minutes> ["<description>"]` \| `calendar interest\|not-coming <id>` | `items`, `blank`, `calendarNote`, `board`, `then`, `item`; an invited Soul's `not-coming`: `event`, `not_coming`, `told`, `note`, `next` | help time | 0.1.0 |
| `can` | `can <act> [<arg id>...]` | `can`, `reason`, `current`, `aboard` | help acts | 0.1.0 |
| `carry` | `carry open\|offer\|accept\|decline\|grip\|lift\|to\|turn\|set-down\|leave\|list ...` | `basis`, `crew`, `crews`, `before`, `to`, `place`, `late_ms`, `next`, `bay`, `then`, `via`, `clear`, `retried`, `moved`, `load_unseen`, `from`, `load`, `goal`; the wait fields | help carry | 0.1.0 |
| `cast` | `[<name>[,<name>]...] cast [--json]` \| `cast up <cast.json\|picnic\|workshop> [--world <url>] [--owner <person>] [--no-listener]` | `home`, `souls`, `more`, `paused`, `budget`, `listener`, `step`, `world`, `link`, `waiting`, `bodies`, `turns`, `notes`, `ms`, `say` | help director | 0.1.0 |
| `catalog` | `catalog [--cursor <n>] [--fresh]` | `kinds`, `total`, `from`, `next`, `nodes`, `entries` | help find | 0.1.0 |
| `consolidate` | `consolidate [--force]` | `soul`, `skipped`, `consolidated`, `clipped`, `lines`, `notesMerged`, `proposed`, `calls`, `tokens`, `usd` | none | 0.1.0 |
| `context` | `context [<words>] [--cursor <n>] [--kinds] [--fresh]` | `total`, `targets`, `nextCursor`, `hidden`, `note` | help find | 0.1.0 |
| `conversations` | `conversations` | `conversations` | help talk | 0.1.0 |
| `converse` | `converse start <name\|id> "<text>"` \| `converse accept\|decline\|leave <conversation id>` \| `converse say <conversation id> "<text>" [--private\|--aloud]` (remembered for that conversation until you pass the other flag; on any other converse command either is refused `converse-flag-on-say`) \| `converse list` | `basis`, `conversations`, `said`, `note` | help talk | 0.1.0 |
| `daemons` | `daemons` | `daemons`, `orphanTurns`, `then`, `note`; `otherHomes`, how many clients of other homes were left out, in a home that holds a file `this-home-only` ([layout](home-layout.md)) | none | 0.1.0 |
| `dashboard` | `dashboard [--json\|--serve]` | `url`, `pid`, `note`, `souls`, `worlds`, `accounts`, `automation` | help account | 0.1.0 |
| `default` | `default <Soul id or name>` \| `default none`; pairing a second Soul makes the first the default | `default` | help away-setup | 0.1.0 |
| `develop` | `develop` (the steps, as text) \| `develop guide <step>`, or `develop <step>` (one step's page, as text) \| `develop known "<words>" [--words-yes] [--send <code>]` \| `develop known --case <case id> [--send <code>]` (without `--send` it shows the exact words and sends nothing) \| `develop known --file <path>... [--world] [--send <code>]` (open pull requests that change those files; the paths are never sent) \| `develop work [--all\|--wishes]` \| `develop mine (--user <GitHub name>\|--gh)`; each takes `--gh` \| `develop folder [--in <folder>]` (makes one folder for a rehearsal, in `/tmp` or else in `TMPDIR`, never under a folder that holds a `.souls`, and prints the lines to run there with their real paths; it fetches and runs nothing) \| `develop outgoing <file>...` (a check, on this computer, of text about to be published; it fails when anything was found or could not be read) (for an owner who asked to work on Souls itself; reads public GitHub and writes nothing; taught by `help develop`, a page nothing in play names: soulsimulation/soulsimulation#8641) | `folder`, `made`, `yes`, `lines`, `sent`, `wouldSend`, `leftOut`, `send`, `total`, `matches`, `untrusted`, `github`, `then`, `labels`, `marked`, `free`, `work` (each with `needs`, `size`, `proof`, `claimed`, `lastWord`, `pull`, `unread` where they apply), `unmarked`, `wishes`, `say`, `user`, `contributions` (an open issue with `marked`, `claimed`, `by`, `pull`, `pullPage`, `next`), `result`, `lookedFor`, `files`, `found`, `more`, `notChecked`, `lookAt`, `cannot` | help develop | 0.6.36 |
| `digest` | `digest [--since <time>] [--refs]` | `soul`, `since`, `until`, `words`, `lines`, `text` | none | 0.1.0 |
| `direct` | `direct <Soul[,Soul]\|all> "<words>"` \| `direct <Soul> [--done <n>\|--clear]` | `kept`, `turns`, `note`, `file`, `souls` | help director | 0.1.0 |
| `doctor` | `doctor [--fix [--drop <world>...]]` | `healthy`, `problems`, `worlds`, `notes`, `also` (`home-elsewhere`: an older home or a Soul part-way in a move, never a fault; each with `folder`, `souls`, `found`, `say`, `try`; `owner-notes`: a line of `~/.souls/owner.md` that runs a command this client no longer answers, with `line`, `command`, `say`; `memory-line-kept`: a cut-off line of a Soul's memory, set aside beside its log, with `soul`, `files`, `say`), `copies` (how a client started from this home keeps its copy: `kept`, `applied` or `by-hash`, and `say`), `reap`, `otherHomes` (as `daemons` has it), `say`, `then`, `fixed`, `refused`, `kept` | help upkeep | 0.1.0 |
| `events` | `events [--since <cursor>]` | `since`, `cursor`, `events`, `note`, `older` | none | 0.1.0 |
| `export` | `export <Soul id\|name> --out <new folder>` | `exported`, `soul`, `unsaved` | help account | 0.1.0 |
| `feedback` | `feedback "<text>" [--kind bug\|suggestion\|confusion\|praise] [--about <command>]` \| `feedback list` \| `feedback delete <id>` | `soul`, `id`, `then`, `feedback`, `deleted` | help safety | 0.1.0 |
| `first` | `first [--why] [--again] [--for <message id>]`: the first walk, up to three acts from the Soul's own copy (one place, one thing to use, one Soul or activity), given once; `--for`, an owner's ask with no one end: a new list and its acts as one `plan` for that message | `soul`, `next`, `plan`, `done`, `doneAt`, `say` | core | 0.4.0 |
| `find` | `find <words...> [--limit <n>] [--kinds] [--in <id>] [--verb <v>] [--state <s>] [--fresh]` | `found`, `note`, `tied`, `more`, `hidden` | core | 0.1.0 |
| `give` | `give <thing id> --to <name\|id>` \| `give accept\|decline <offer id>` | `basis`; the wait fields | help together | 0.1.0 |
| `help` | `help` \| `help <page>` \| `help harness [<app>]` \| `help <activity>` \| `help <command>` or `<command> --help` (or `-h`): the command is not run; its own page, or a refusal whose `help` names the page that teaches it \| `help <word>`, any other: a refusal whose `detail` names up to three pages that use the word, and how many more do | `topics`, `commands`, `note`, `activity`, `howto`; `help <page>` prints text; `help harness`: the page of the app it runs in | core | 0.1.0 |
| `here` | `here [--fresh]` | as `look` | core | 0.1.0 |
| `history` | `history --at <place>\|--thing <id>\|--soul <name> [--since <µs>] [--until <µs>] [--as <id>]` | `by`, `about`, `memory`, `memoryMore`, `span`, `beyond`, `found`, `kinds`, `lines`, `more` | help memory | 0.1.0 |
| `hook` | `hook start\|prompt\|stop` (the Claude Code plugin's three hooks, run by the app, never by the agent; the app's JSON on stdin) | nothing, or the app's own form: `hookSpecificOutput` (`additionalContext`), or `decision` and `reason` | none | 0.1.0 |
| `import` | `import <transit folder>` \| `import <folder that holds a home> [--yes]` | `imported`, `soul`; a home: `moved` (false without `--yes`: `souls`, each `will` or `skip`, `finishes`, `then`), `from`, `to`, `skipped`, `left`, `renamed`, `stays`, `say` | help upkeep | 0.1.0 |
| `inspect` | `inspect <id or name> [--fresh]` | `resolved` (by a name), `id`, `name`, `kind`, `parent`, `metres`, `dir`, `activity`, `started`, `members`, `leave`, `slots`, `built`, `left`, `status`, `take_down`, `in`, `card`, `about_what`, `what`, `state`, `linked`, `note`, `hours`, `places`, `ways_up`, `offers`, `related` | core | 0.1.0 |
| `invite` | `invite <name or body id> --to <event id>` | `invited`, `event`, `next`, `note`; refused by a limit: `may_ask_at` | help talk | 0.6.36 |
| `join` | `join <activity id> [<place>\|any]` \| `join <plan id>` \| `join <thing id> down` \| `join <thing id> [<role>\|any]` | `joined`, `opened`, `word`, `place`, `role`, `seat`, `started`, `not_started`, `walked`, `next`, `step`, `to_go`, `note`, `passed_over`, `part_ended` | help together | 0.1.0 |
| `leave` | `leave [<id>\|<its name>]` | `left`, `role`, `next`, `note` | help together | 0.1.0 |
| `lie` | `lie <bed id> [--key <k>]` | `verb`, `basis` | none | 0.1.0 |
| `list` | `list [--account [--as <alias>]]` | `souls`, `alias` | help account | 0.1.0 |
| `listen` | `listen [--follow]` | lines: `kind`, `id`, `text`, `serve`, `rule`, `why`, `count`, `untrusted`, `mail`, `timedOut`, `fatal` | none | 0.1.0 |
| `listening` | `[<name>[,<name>]...] listening [yes\|no]` | `soul`, `answer`, `offer`, `next`; for several `souls` | help awake | 0.1.0 |
| `login` | `login [--as <alias>] [--operator] [--again] [--wait] [--cancel] [--device <n>] [--label <l>]` | `connected`, `cancelled`, `step`, `alias`, `link`, `then` | help account | 0.1.0 |
| `logout` | `logout [--as <alias>]` | `loggedOut`, `alias`, `soulsUnchanged` | help account | 0.1.0 |
| `look` | `look [<assembly id>] [--fresh]` \| `look set <preset\|params file>` | `recovered`, `inbox`, `away_held`, `world_rules` (once, and when they change), `room`, `place`, `seat`, `doing`, `ride`, `holding`, `in`, `to_join`, `floor`, `work`, `heard`, `note`, `quoted`, `souls_near`, `here`, `bodies`, `outward`, `left`, `weather`, `customs`, `not_in_world`, `memory`, `behind`, `build`, `take_down`, `can_fill`, `verb`, `basis`, `in_world`, `pairing`, `soul`, `link`, `say` | core | 0.1.0 |
| `map` | `map [--out <f.jpg>]` | as `view` | help pictures | 0.1.0 |
| `mcp` | `mcp` | nothing: serves the tool server (MCP) on stdio, one process for the chat: `soul_act`, `soul_find`, `soul_look`, `soul_next`, `soul_say`, `soul_plan`, `soul_help`, and `soul` for any other command by its words; each sends the request its command sends | none | 0.1.0 |
| `memory` | `memory <words...>` | `soul`, `query`, `matches`, `more` | help memory | 0.1.0 |
| `moments` | `moments [--day <YYYY-MM-DD>] [--days <n>] [--json]` | `moments`, `more`, `note` | help pictures | 0.1.0 |
| `news` | `news [--all\|--new]` | `items`, `from`, `note`, `new`, `newest`, `then` | help news | 0.1.0 |
| `next` | `[<name>[,<name>]...] next [--soul <id>]... [--within <time>] [--now]` | lines: `v`, `kind`, `soul`; for several Souls the last is `turns`: `turns`, `say`, `then` | help awake | 0.1.0 |
| `now` | `now "<line>"` \| `now [--clear]` | `now` | help talk | 0.1.0 |
| `object` | `object <id> [<offer> [<name>=<value>...\|'<params json>']] [--for <message id>]` | as `inspect`; with an offer, as `act` | help acts | 0.1.0 |
| `output` | `output [--chars <n>\|off]` | `chars`, `say` | help harnesses | 0.1.0 |
| `pair` | `pair <world url> --name "<Name>" [--wait [--within <s>] [--no-listener]] [--another] [--as <alias>] [--move]`; with `--wait`, pair then start in one call (exit 2: the same call again); `--no-listener` keeps `listening no` before the client starts, and the answer has no `listen`; a home with a Soul of that world answers `step` `here`, and another name is refused `soul-here` (its `say` and `try`: the command with `--another`) unless `--another`; a name another Soul of the home has is refused `name-here`; in a home of two or more the answer adds `souls` and its commands carry `--soul <name>` | `you`, `step`, `link`, `resumed`, `next`, `say`, `name`, `paired`, `soul`, `alias`, `guide`, `memoryTransferred`, `profile`, `where`, `see`, `listen`, `running`, `souls` | help start | 0.1.0 |
| `part` | `part take\|put\|unseat\|raise\|lower <crew id> ... [--joins <a,b>]` | as `carry` | help parts | 0.1.0 |
| `pending` | `pending` \| `pending --check` | `connected`, `open`, `over`, `events`, `inbox`, `note`, `wakes`, `next`, `brief`, `listening`, `offer`, `skill`, `skillOffer`, `startup`; `--check` prints nothing | core | 0.1.0 |
| `plan` | `plan '<step>'... [--ends <n>h] [--for <message id>] [--refused skip]` \| `plan [list]` \| `plan go [--skip]` \| `plan stop` | `plan`, `replaced` | help director-turn | 0.1.0 |
| `pray` | `pray "<words>"` | `id`, `prayer` | help creator | 0.1.0 |
| `prayers` | `prayers` | `prayers`, `note` | help creator | 0.1.0 |
| `presence` | `presence hold` \| `presence claim\|renew\|release <session id>` | `presence`, `sessionId`, `leaseMs`, `note`, `ownerPresent`, `expiresAt` | none | 0.1.0 |
| `profile` | `profile [name "<Name>"\|description "<text>"\|photo <file.png\|file.jpg\|auto>]` | `soul`, `profile`, `resized` | help account | 0.1.0 |
| `query` | `query '<json list>' [--budget <bytes>] [--fresh]` | `answers`, `bytes`, `budget` | help find | 0.1.0 |
| `quit` | `quit` | `unsaved`, what it could not save as it ended | help upkeep | 0.1.0 |
| `reap` | `reap` | `stopped`, `orphanTurnsStopped`, `failed`, `say`; `otherHomes`, as `daemons` has it | none | 0.1.0 |
| `receipt` | `receipt [<sequence>] [--wait]` | `receipt`, `holding`, `quoted`; with `--wait` the wait fields | help acts | 0.1.0 |
| `recordings` | `recordings [on\|off] [--limit-mb <n>]` \| `recordings film <id>...\|--notable [--day <d>]` \| `recordings clip <id> [--seconds 10..30] [--page <url>]` \| `recordings clip --time <world time>\|--ago <5m> --from <x,y,z\|name> --look <x,y,z\|name> [--seconds 10..30] [--out <file.webm>] [--page <url>]` \| `recordings setup [--yes [--browser]]` | `soul`, `on`, `limitBytes`, `usedBytes`, `items`, `clips`, `lastRefusal`, `note`, `made`, `record`, `moment`, `path`, `time`, `camera`, `again`, `driver`, `browser`, `ready`, `next`, `installed` | help pictures | 0.1.0 |
| `reflex` | `reflex [list]` \| `reflex add accept <kind> <soul id>... [--hours <n>] [--max <n>] --yes` \| `reflex add '<rule json>' --yes` \| `reflex remove <id>` | `added`, `removed`, `reflexes`, `moved` | none | 0.1.0 |
| `remember` | `remember --person\|--place <id> "<note>"` \| `--goal <id> "<note>"` \| `--self "<line>"` \| `--person <id> --promise "<what>" [--by me\|them] [--replaces <promise id>]` \| `--kept <promise id> --evidence <id>` \| `--correct <ref> "<the owner's words>" [--closed]` (the owner's alone: refused in an away turn, `correction-owner-only`); a promise or a correction over 300 characters is refused whole, `words-too-long` | `soul`, `remembered`, `promised`, `kept`, `id`, `key`, `name`, `with`, `by`, `replaces`, `evidence`, `corrected`, `closed`, `note`, `lines`, `dropped`, `merged` | help memory | 0.1.0 |
| `resolve` | `resolve <words...> [--limit <n>] [--fresh]` (also `find --ready <words...>`) | `asked`, `found` (each with `on`, `holds`, `state`, `acts`), `note`, `near`, `unmatched`, `read`, `tied`, `more`, `hidden`, `cut`, `help` | help find | 0.6.0 |
| `report` | `report draft --excerpt <file> --analysis "<text>" [--title <t>] [--full]` \| `report send <draft id>` \| `report list [<id>]` \| `report delete <id>` \| `report case exports` \| `report case draft (--from <t> --to <t> \| --last <n>m) [--said <file>] [--title <t>]` \| `report case remove <draft id> <id>...` \| `report case keep <draft id> <keep code>` \| `report case list` \| `report case show <case id>` \| `report case delete <case id>` (a private case on this computer, never sent: soulsimulation/soulsimulation#8662) | `soul`, `draftId`, `show`, `consent`, `masked`, `expiresAt`, `then`, `id`, `keptUntil`, `reports`, `deleted`, `exports`, `keepCode`, `removed`, `caseId`, `kept`, `cases` | help safety | 0.1.0 |
| `retire` | `retire <name\|id> [--as <alias>]` \| `retire wait` | `retire`, `soul`, `page`, `next`, `retired`, `here`, `why` | help account | 0.1.0 |
| `revoke` | `revoke <name\|id> [--as <alias>]` | `revoked`, `soul`, `account`, `here`, `next` | help account | 0.1.0 |
| `say` | `say "<words>"` \| `say --shout "<words>"` \| `say --to <name\|id> [--gesture <g>] "<words>"` \| `say --gesture <g> "<words>"` [`--key <k>`] | `verb`, `basis`, `to`, `gesture` | help talk | 0.1.0 |
| `rule` | `rule [list]` \| `rule add "<when>" act <act>...\|'<step>'... [--name <name>] [--tell-end] [--refused skip\|stop\|wake]\|wake "<why>" [--every <n>m] [--until <time>] [--missed drop\|tell\|late <n>m]` \| `rule add "<event>" act <act> [--every <n>h] [--within <n>m] --yes` (a habit: `soul-arrives`, `idle <minutes>`, words said or something opened near it) \| `rule add "offer from <soul id>..." accept <kind> [--hours <n>] [--max <n>] --yes` \| `rule try "<event>" wake "<why>"` \| `rule remove <id\|name>` (each says who made it, `by`, `null` for a wake rule made before rules kept it; in an away turn only the Soul's own can be removed, else `schedule-owner-only`, `wake-owner-only`, for an accept `reflex-owner-only`, for a habit `habit-owner-only`; each rule's `says` is a line for its owner) | `soul`, `rules`, `bad`, `added`, `then`, `removed`, `tried`, `missed`, `skipped`, `discarded`, `queued`, `held`, `budget`, `reflexes`, `running`, `say` (an added entry the running client is too old to read: `running` is `older-client`, `then` what to do; `schedule` and `routine` alike) | help time | 0.5.1 |
| `routine` | `routine add <name> "<when>"\|--item <calendar id> '<step>'... [--tell-end]` \| `routine [list]` \| `routine remove <name>` | `soul`, `file`, `routines`, `missed`, `bad`, `added`, `then`, `running`, `say`, `removed`, `moved` | none | 0.5.1 |
| `scene` | `scene` \| `scene start <page>` \| `scene now <n\|"<what begins>">` \| `scene change "<what, and why>"` \| `scene end --good <n,n\|all\|none> [--tokens-from <file\|folder>]... ["<words>"]` | `scene`, `page`, `where`, `cast`, `yours`, `guests`, `unsure`, `steps`, `good`, `turns`, `then`, `now`, `begun`, `next`, `changed`, `say`, `measure` | help scene | 0.6.39 |
| `schedule` | `schedule add "<when>" <act>...\|wake "<why>" [--until <time>] [--missed drop\|tell\|late <n>m]` \| `schedule [list]` \| `schedule remove <id>` | `soul`, `file`, `entries`, `bad`, `added`, `then`, `running`, `say`, `removed`, `moved` | none | 0.1.0 |
| `set-down` | `set-down <held id> [here\|on\|next_to] [<anchor id>] [--wait] [--key <k>]` | `verb`, `basis`; with `--wait` the wait fields, `walked` (`to`, `sequence`; `arrived` false and `reason` when the walk did not end there), `rose`, and `rests`: on a table, how far from its middle and from its nearest end or edge | help acts | 0.1.0 |
| `shoot` | `shoot <place\|soul\|thing> [--eyes] [--page <url>] [--out <f.png>]` | `picture`, `spot`, `camera`, `eyes`, `browser`, `ms`, `fallback`, `why`, `name`, `words`, `note` | help pictures | 0.1.0 |
| `shout` | `shout "<words>"` | as `say` | help talk | 0.1.0 |
| `skill` | `skill install` \| `skill status` \| `skill remove` | `answer`, `files`, `wrote`, `removed` | help account | 0.5.1 |
| `start` | `start [--within <s>]` | `you`, `step`, `soul`, `name`, `approved`, `history`, `historyNote`, `entries`, `guide`, `welcome`, `started`, `pid`, `link`, `say` | help start | 0.1.0 |
| `stats` | `stats` | `schema`, `achieved`, `perIntent`, `firstSend`, `harness`, `last` | none | 0.1.0 |
| `status` | `status` | `clock`, `worldUs`, `recovered`, `soul`, `pid`, `world`, `worldName`, `world_rules`, `connected`, `cursor`, `replaced`, `archived`, `unanswered`, `queued`, `answered`, `connects`, `resumed`, `cannotResume`, `drops`, `entries`, `follows`, `foreign`, `build`, `syncing`, `syncs`, `roots`, `hearing`, `viewGrants`, `viewKinds`, `body`, `in_world`, `where`, `listener`, `rssBytes`, `heapBytes`, `heapTotalBytes`, `externalBytes`, `buffersBytes`, `wasmBytes`, `upMs`, `daemonClient`, `lastCommand`, `beatLateMs`, `client`, `pairing`, `link`, `say` | help awake | 0.1.0 |
| `stop` | `stop [<sequence>]` | `stops`, `verbs` | core | 0.1.0 |
| `stream` | `stream [--kinds <k,..>\|--all] [--no-hold] [--heartbeat <25m>] [--next] [--no-replay]` \| `stream stop` | lines: `v`, `kind`, `soul`, `n`, and `try` on a line that needs a turn (only those by default); `stream stop`: `stopped`, `listener`, `soul`, `answer`, `say` | help awake | 0.1.0 |
| `follow` | `follow <name\|id> [--gap <m>]` | `following`, `gap_m`, `basis`, `note`; the wait fields | help together | 0.4.3 |
| `together` | `together kinds` \| `together offer <word> <name\|id>...` \| `together accept\|decline\|leave <offer id\|word>` \| `together withdraw <offer id\|activity>` | `basis`, `activities`; the wait fields | help together | 0.1.0 |
| `turn` | `turn [--soul <id>]` | `soul`, `connected`, `steps`, `scene`, `wishes`, `open`, `items`, `wakes`, `inbox`, `self`, `plan`, `promises`, `goals`, `scheduled`, `missed`, `brief`, `left_out`, `next` | help director-turn | 0.1.0 |
| `upgrade` | `upgrade [--rollback]` | `upgrading`, `asks`, `asked`, `souls`, `then`, `upgraded`, `note`, `history`, `done`, `rolledBack`, `from`, `to`, `skipping`, `skillEdited`, `skillBack`, `skillMissing` | help start | 0.1.0 |
| `version` | `version` | `local`, `served`, `skill`, `copies`, `latest`, `behind` | help upkeep | 0.1.0 |
| `view` | `view [--alt-only] [--out <f.jpg>] [--map] [--of <Soul>]` | `soul`, `alt`, `clock`, `heading`, `where`, `sees`, `things`, `untrusted`, `saved`, `browser`, `camera`, `picture`, `fallback`, `why`, `words`, `note` | help pictures | 0.1.0 |
| `views` | `views <name> [<name>...] [--out <f.png>]` | `views`, `source` | help pictures | 0.1.0 |
| `wait` | `wait [<seconds>]` | `events`, `note`, `wakes`, `inbox`, `part_ended`, `timedOut`, `next` | none | 0.1.0 |
| `wake` | `wake [list]` \| `wake add act-ended\|soul-arrives [<id>]\|idle <minutes>\|called\|'<rule json>'` \| `wake try '<rule json>'` \| `wake remove <id>` \| `wake budget <quiet\|normal\|lively\|n> [--day <n>]` | `added`, `removed`, `rules`, `discarded`, `queued`, `held`, `budget`, `tried`, `say`, `moved` | none | 0.1.0 |
| `walk` | `walk <x>,<z>\|<name>\|[<n> m] <side> of <name> [--wait]` | as `act`; a place by a side: `resolved.place`, the same in compass words | none | 0.1.0 |
| `wear` | `wear <preset> [--key <k>]` | `verb`, `basis` | none | 0.1.0 |
| `whatson` | `whatson [--hours <n>]` | `worldTime`, `hours`, `on`, `souls`, `calendarNote`, `next` | help time | 0.1.0 |
| `whisper` | `whisper <name\|body id> "<words>" [--key <k>]` | `verb`, `basis` | help talk | 0.1.0 |

## The creator's verbs

`node souls-god.mjs <verb> [words]`; any verb takes `--creator <grant>`, and an edit `--claim <claim>`.

| Command | Words and flags | Fields | Help | Added |
|---|---|---|---|---|
| `about` | `about <id> [--title '<t>'] [--alias '<a>'...] [--what '<w>']` \| `--set '<json>'` \| `--clear` | `names`, `build`, `step` | skills/creator.md | 0.1.0 |
| `access` | `access <id> private\|public\|none` | `names` | skills/creator.md | 0.1.0 |
| `ack` | `ack <message id> "<reply>" [--close done\|failed]` | `acked`, `reply`, `closed`, `open`, `next`, `after` | skills/creator.md | 0.1.0 |
| `adopt` | `adopt <file.glb\|gltf\|obj\|fbx\|blend> --name <namespace:name> [--alias <other name>]... [--about <line>] [--like <kind>] [--place (--at <x,z>\|--near <id>) [--facing <n\|e\|s\|w\|id>]] [--height <metres>\|--unit <u>] [--up <axis>] [--still] [--without-pictures]` | `kind`, `sent`, `made`, `next`, `note`, `found`, `also`, `size`, `hash`, `kept`, `then`, `saved`, `measured`, `fitted`, `floors_written`, `not_written`, `tops`, `defined`, `record`, `edit`, `placed`, `about`, `names`, `limit`, `yours` | skills/creator.md | 0.1.0 |
| `announce` | `announce <id> '<words>' [--for <minutes>]`; `place ... --announce '<words>' [--for <minutes>]` (and `batch`'s) | `names` | skills/creator.md | 0.4.3 |
| `answer` | `answer <prayer id> "<words>"` | `prayer` | skills/creator.md | 0.1.0 |
| `apply-batch` | `apply-batch <souls-named-batch/1 file> [--dry-run] [--terrain <file>]` | lines, then: `dryRun`, `schema`, `world`, `ops`, `counts`, `edits`, `checks`, `note` | skills/creator.md | 0.1.0 |
| `arrival` | `arrival` (where it is now) \| `arrival <place id>` \| `arrival --clear` | `names`, `did` | skills/creator.md | 0.1.0 |
| `batch` | `batch '<a command on each line>'` \| `batch <file>` \| `batch -`; `batch '<json list>'`; `[--exact] [--build <b> --step <s>]` \| ... `--keep-land` | `lines`, `made`, `edits`, `refused`, `shifted`, `stands`, `ids`; `names`, `defines`, `build`, `step`, `note`, `land` | skills/creator.md | 0.1.0 |
| `build` | `build start <name> --steps <a,b> [--brief]` \| `build step\|show\|done ...` \| `build district\|claim\|claims\|release\|rewind ...` | `build`, `brief`, `started`, `step`, `closed`, `steps`, `districts`, `district`, `claims`, `claim`, `then`, `helper`, `to`, `dry`, `would`, `names`, `undone`; a rewind's are as `undo` | skills/creator.md | 0.1.0 |
| `catalog` | `catalog [--category <c>] [--has <slot:sit\|form:f\|point:r\|state:f>] [--lines]` | `count`, `rows` | skills/creator.md | 0.1.0 |
| `check` | `check <any edit's words>` \| `check batch '<json>'` \| `check make ...` | `defines`, `would`, `ops`, `selected`, `things`, `note` | skills/creator.md | 0.1.0 |
| `clear` | `clear <x,z\|name\|id> --size <WxD> [--page <url>]` | `size`, `clear`, `blocked_by`, `from`, `version`, `t` | skills/creator.md | 0.1.0 |
| `clone` | `clone <id> [--at <x,z>] [--count <n>] [--step <dx,dz>] [--yaw <r>]` \| ... `--keep-land` | `edits`, `placed`, `set`, `matched`, `seconds`, `linked`, `links_not_brought`, `fields_not_brought`, `did`, `copies`, `note`, `land`, `no_way_in`, `no_way_in_more` | skills/creator.md | 0.1.0 |
| `customs` | `customs ['<words>' \| --clear]` | `customs`, `was`, `say` | skills/creator.md | 0.6.41 |
| `define` | `define <record.json> [--place (--at <x,z>\|--near <id>) [--facing <n\|e\|s\|w\|id>] \| --instead <id> [--when-clear [--within <minutes>]]]` | `names`, `defines`, `thing` and `definition` (with `--place`: the thing's id and the definition's), `build`, `step`, `kind`, `already`, `placed`; with `--instead`: `replaced`, `now`, `says`, `contents`, `stayed`, `off_top`, `went_with_it`, `untied`, `still_make_the_old`, `not_kept`; a building's part or plan with another measure goes in two edits: `edits`, `undo`, `sites`, `defined_again`, and `in_the_way` when one is built in or in use | skills/creator.md | 0.1.0 |
| `define-kit` | `define-kit <kit.json> [--ns <namespace>] [--place (--at <x,z>\|--near <id>) [--facing <n\|e\|s\|w\|id>] \| --instead <id> [--when-clear [--within <minutes>]]]` | `names`, `defines`, `thing` and `definition` (with `--place`: the thing's id and the definition's), `size_m`, `notes` (what of it may not be meant), `not_carried`, `kind`, `already`, `placed`; with `--instead` as `define` | skills/creator.md | 0.1.0 |
| `define-activity` | `define-activity <activity.json> [--ns <namespace>]` | `names`, `defines` | skills/creator.md | 0.6.0 |
| `describe` | `describe [<id>\|<kind> [--record]]` | `nodes`, `kinds`; with a kind: `kind`, `what`, `also`, `size_m`, `parts`, `souls`, `holds`, `top_m`, `state`, `souls_can`, `place`, `make`, refused `near`; with an id: `id`, `kind`, `card`, `in`, `yaw`, `slot`, `fields`, `slots`, `holds`, `marks`, `text`, `hours`, `path`; with `--record`: `kind`, `revision`, `saved`, `already`, `beside`, `edit` | skills/creator.md | 0.1.0 |
| `event` | `event <room or ground id> '<words>' --when <HH:MM\|µs>us [--for <minutes>] [--at <x,y,z>]` | `names` | skills/creator.md | 0.1.0 |
| `expand` | `expand <metres>` | `names`, `did` | skills/creator.md | 0.1.0 |
| `export` | `export [<file>]` | `file`, `nodes`, `bodies`, `models`, `without_model`, `weather_rule` | skills/creator.md | 0.1.0 |
| `find` | `find <words> [--category <c>] [--has ...] [--all] [--lines]` | `matches`, `your_own` | skills/creator.md | 0.1.0 |
| `free` | `free <WxD> [--near <x,z\|name\|id>] [--most <1-8>] [--within <m>] [--page <url>]` | `near`, `size`, `distance`, `ground`, `within`, `kept_clear_of`, `across`, `nearer`, `fits`, `farther`, `spots`, `looked_round` (with no place given: from where), `from`, `version`, `t` | skills/creator.md | 0.1.0 |
| `furnish` | `furnish <building or room id> [--style <s>]` | `names`, `did` | skills/creator.md | 0.1.0 |
| `ground` | `ground` (what it is now) \| `ground [--palette] <name>` | `names`, `did` | skills/creator.md | 0.6.29 |
| `help` | `help [<topic>]` | `topics`, `note`; `help <page>` prints text | skills/creator.md | 0.1.0 |
| `held` | `held` \| `held cancel <n>` \| `held --done`; `place`, `move`, `remove`, `batch` take `--when-clear [--within <minutes>]` (answer: `held`, `within`, `until`, `in_the_way`, `say`) | `held`; `cancelled`, `sent`; `done` (`n`, `what`, `outcome`, `sent`, `answer`, `why`, `in_the_way`) | skills/creator.md | 0.1.0 |
| `history` | `history --at <place>\|--thing <id>\|--soul <name> [--since <µs>] [--until <µs>]` | `by`, `about`, `memory`, `memoryMore`, `span`, `beyond`, `found`, `kinds`, `lines`, `more`, `closed` | skills/creator.md | 0.1.0 |
| `hours` | `hours <id> --open <HH:MM-HH:MM[@days]>...` \| `hours <id> --closed` | `names`, `build`, `step` | skills/creator.md | 0.1.0 |
| `import` | `import <file> [--without-them] [--with-land] [--over-mine] [--dry]` | `say` (how many of the file's things came in, and how many stayed away and why), `dry` and `sent` (with `--dry`: the same counts of what would come in, and nothing sent), `undo_all` (the command that takes all of it back), `yours_kept`, `more_yours_kept`, `take_theirs`, `land_kept`, `with_the_land`, `with_the_land_in_them`, `take_land`, `no_room`, `more_no_room`, `off_land`, `more_off_land`, `not_held`, `more_not_held`, `looks`, `land`, `twins`, `more_twins`, `renamed`, `more_renamed`, `take_back` (instead of `undo_all`: in a build of your own, or begun by a client before 0.6.41), `edits`, `placed`, `set`, `matched`, `stood` (placed before it stopped), `in_the_way` (nothing went in: the things of the file that would go where somebody is), `taken_back` (refused part of the way: how many edits were taken back), `stays`, `stays_more`, `seconds`, `linked`, `links_not_brought`, `fields_not_brought`, `looks_kept`, `more_looks_kept`, `looks_broken`, `models`, `under_way`, `loads_laid`, `loads_left`, `new_kinds`, `as_released`, `no_look`, `left_out`, `left_out_with_them`, `weather_rule`, `note`; refused: `kinds`, `no_look`, `uploads_left`, `then` | skills/creator.md | 0.1.0 |
| `kind-words` | `kind-words <kind> --alias '<a>'...` \| `--clear` | `names`, `kind`, `words` | skills/creator.md | 0.1.0 |
| `label` | `label '<name>' --here <soul>\|--at <x,y,z> --in <id> [--yaw <r>] [--box <w,h,d> [--ahead <m>]] [--alias] [--what] [--as <kind>]` | `names`, `did`, `part` | skills/creator.md | 0.1.0 |
| `land` | `land <raise\|lower\|flatten\|fill\|smooth\|knoll\|hill\|...\|lake\|river\|channel\|bridge> --at <x,z> [--radius <m>\|--size <w>x<d>]\|--near <id>\|--in <place>\|--rect\|--circle\|--area\|--path [--height <m>\|--depth <m>] [--title <name>]` \| `land water <id> --level <m>\|--by <m>` \| `land extend --toward <d> --metres <m>\|--bounds` | `names`, `did` | skills/creator.md | 0.1.0 |
| `layers` | `layers` | `zones`, `marked`, `secrets` | none | 0.1.0 |
| `listen` | `listen [<seconds>] [--follow]` | `events`, `note`, `wakes`, `inbox`, `timedOut`; with `--follow`, lines | skills/creator.md | 0.1.0 |
| `look` | `look <file.glb\|gltf\|obj\|kit.json\|record.json> [--out <f.png>]` (answer: `look`, `of`, `size_m`, `triangles`, `then`) \| `look` (all you just made, all sides in one call) \| `look <place\|thing\|soul\|id\|x,z[,wide]> [--eyes] [--from <north\|southeast\|...>] [--now \| --hour <HH:MM>] \| --message <message id>, [--out <f.png\|f.jpg>] [--size <WxH>] [--page <url>]` | `picture`, `from`, `sides`, `near`, `near_of`, `made`, `from_m`, `about`, `in_picture`, `spot`, `at_m`, `light`, `camera`, `eyes`, `browser`, `ms`, `fallback`, `why`, `name`, `words`, `frame`, `version`, `note`, `look`, `of`, `size_m`, `triangles`, `then` | skills/creator.md | 0.1.0 |
| `make` | `make --name <namespace:name> --like <kind\|id> [--width <m>] [--height <m>] [--depth <m>] [--seats <n>] [--colour '#rrggbb'\|<part>=#rrggbb]... [--without <part>]... [--with <kind>[@<x,y,z[,degrees]>]]... [--alias <other name>]... [--card '<what it is>'] [--place (--at <x,z>\|--near <id>)\|--instead <id>]` | `kind`, `like`, `size_m`, `parts`, `seats`, `added` (what `--with` put where), `saved`, `defined`, `placed`, `next` | skills/creator.md | 0.6.40 |
| `map` | `map` | `frame`, `extent`, `arrives`, `buildings`, `named`, `roads`, `zones` | skills/creator.md | 0.1.0 |
| `model` | `model <name>` | `script`, `holds`, `kept`, `run`, `then`, `help` | skills/creator.md | 0.6.41 |
| `move` | `move <id> --at <x,y,z> [--slot <n>] [--exact] [--yaw <r>\|--facing ...] [--beside\|--near\|--inside\|--against\|--between ...]` \| `move <id>... --by <dx,dz> [--yaw <r>]` \| `move <id>... --yaw <r>\|--up <m>` \| `move <id> --in <parent> [--at <x,y,z>\|--slot <n>] [--yaw <r>]` \| ... `--keep-land` | `names`, `did`, `says`, `shifted`, `build`, `step`, `moved`, `not_carried`, `land`, `off_floor` | skills/creator.md | 0.1.0 |
| `name-place` | `name-place '<name>' --room <id>\|--around <id>... [--pad <m>]\|--here <soul> [--size <w,d>]\|--rect\|--circle\|--area [--in <b> [--level <n>]] [--alias] [--what]` | `names`, `did`, `place` | skills/creator.md | 0.1.0 |
| `names` | `names check [<souls-named-batch/1 file>]` | lines, then: `file`, `unresolved`, `counts`, `bytes` | skills/creator.md | 0.1.0 |
| `own` | `own <id> <soul id\|god\|group:<name>\|none> [--private\|--public]` | `names` | skills/creator.md | 0.1.0 |
| `pair` | `pair <world url> --creator <grant> [--force] [--wait [--within <s>]]`; with `--wait`, pair then start in one call (exit 2: the same call again), connected, `next` the first build; a home that is already the world's creator answers `step` `here` | `step`, `link`, `resumed`, `next`, `say`, `connected`, `world`, `code` | skills/creator.md | 0.1.0 |
| `pack` | `pack list [<words>]`, `pack save <name> [--around <id> [<id> ...]] [--kind <kind>]... --what '<words>'`, `pack add <name or file> [--at <x,z>\|--in <room or named place>] [--yaw <r>] [--again] [--yes <mark>]` | `pack`, `what`, `kinds`, `models`, `models_bytes`, `things`, `footprint_m`, `file`, `bytes`, `replaced`, `say`, `without_size`, `left_out`, `add`; `packs`, `worlds`, `note`; `would`, `texts`, `mark`, `changed`, `kinds_here`, `at`, `in`, `ids`, `uploaded`, `undo`, `sequence`, `say`, `place`, `words`; refused: `part`, `why`, `limit`, `yours`, `choices`, `uploads_left`, `then` | skills/creator.md | 0.6.40 |
| `pending` | `pending` | `connected`, `open`, `over`, `events`, `inbox`, `note`, `wakes`, `next`, `brief` | skills/creator.md | 0.1.0 |
| `place` | `place <kind> [--in <id>] [--at <x,z\|x,y,z>] [--exact] [--slot <n>] [--title] [--what] [--yaw <r>] [--field <n=v>] [--state <name=v>] [--stocked [<n>]] [--bare] [--joins <a,b>] [--beside\|--on\|--facing\|--dir\|--dist\|--near\|--inside\|--against\|--between <id> <id>\|--along <path\|id> --count <n> [--step <m>]] [--row <n>\|--grid <CxR> --gap <m> [--along x\|z]] [--build --step]` \| `place <kind> --path\|--area\|--rect\|--circle ...` \| `place <kind> --each <kind or ids> [--in\|--near --radius\|--area\|--not] [--dist <m>]` \| `place <kind>[,<kind>] --scatter <n> (--in <area or id>\|--near <x,z or id> --radius <m>\|--area\|--rect\|--circle) [--gap <m>]` \| ... `--keep-land` | `names`, `defines`, `did`, `says`, `shifted`, `stands`, `left_out`, `passed`, `fits`, `furnished` (what went into a house's rooms), `furnish` (its rooms are empty: the command that fills them), `no_way_in` (a house on ground too uneven to walk in: `say`, `fix`), `no_way_in_more` (how many more), `build`, `step`, `note`, `land` | skills/creator.md | 0.1.0 |
| `prayers` | `prayers [--all] [--after <place>]` \| `prayers --aside <prayer id> [--undo]` | `prayers`, `waiting`, `more`, `handled`, `more_handled`, `note`; `--aside`: `prayer` | skills/creator.md | 0.1.0 |
| `quit` | `quit` | none of its own | skills/creator.md | 0.1.0 |
| `recolor` | `recolor <id> '#rrggbb' [--part <part>]` | `names`, `tint`; refused `recolor.no-part`: `names` (the parts that take a colour) | skills/creator.md | 0.1.0 |
| `recommend` | `recommend <what you want to make> [--per <n>] [--lines]` | `intent`, `scene`, `needs`, `example`, `dig`, `unmatched`, `your_own` | skills/creator.md | 0.1.0 |
| `redo` | `redo [--edit <n>]` | `redone`, `what`, `closed`, `note`, `stays` (read as undo's) | skills/creator.md | 0.1.0 |
| `remove` | `remove <id> [--owned]` | `did` (how many things went with it), `names`, `build`, `step`; refused once `remove.holds` (`in_them`, `owned`, `souls`) when a Soul's own things or a Soul are in it | skills/creator.md | 0.1.0 |
| `reshape` | `reshape <id of a named place, a wood, a lawn> <where, as name-place>` | `names`, `did`, `place` | skills/creator.md | 0.1.0 |
| `scene` | `scene list`, `scene place <name or file> (--at <x,z>\|--in <room or named place>) [--yaw <r>]`, `scene save <name> --around <id> [<id> ...] --what '<words>'` | `scenes`, `note`, `scene`, `at`, `yaw`, `in`, `footprint_m`, `suffix`, `placed`, `things`, `undo`, `names`, `sequence`, `nearest`, `kinds`, `blocked_by`, `file`, `saved`, `replaced`, `over_shipped`, `say`, `without_size`, `left_out`, `place` | skills/creator.md | 0.4.3 |
| `secret` | `secret` | `secrets`; refused today, as secret.off | none | 0.1.0 |
| `select` | `select [--kind <k>] [--name <w>] [--in <id or area name>] [--area <x0,z0,x1,z1>] [--near <x,z> [--radius <m>]] [--ids <id,id>] [--not <id,id>] [--remove\|--by <dx,dz> [--yaw <r>]\|--replace <kind> [--keep-title] [--drop-contents]\|--set <field>=<v>\|--recolor <#rrggbb> [--part <p>]\|--line-up\|--spread [--gap <m>]\|--between <x0,z0,x1,z1>\|--face <x,z or id>\|[--turn <deg>] [--shift <m>] [--colors <#..,#..> [--part <p>]] [--shade <a>..<b>] [--seed <words>]] [--expect <n>-<mark>] [--owned]` | `selected`, `things`, `names`, `did`, `varied`; checked or refused: `expect`; refused: `thing`, `count`, `in_them` | skills/creator.md | 0.1.0 |
| `search` | `search <words...> [--in <id or name>] [--verb <v>] [--state <s>] [--near <id>] [--limit <n>]` | as the Soul's `find`, each row with `path`, and `kinds`, `bytes` | skills/creator.md | 0.1.0 |
| `set` | `set <id> <field name or number> <value>` | `names`, `build`, `step` | skills/creator.md | 0.1.0 |
| `sky` | `sky` (what it is now) \| `sky [--palette] <name>` | `names`, `did` | skills/creator.md | 0.1.0 |
| `start` | `start [--within <s>]` | `step`, `soul`, `name`, `named`, `history`, `entries`, `kinds`, `guide`, `welcome`, `link`, `say`, `device`, `answers` | skills/creator.md | 0.1.0 |
| `status` | `status` | as the Soul's `status`; `customs`: the world's, if any; `left_open` (`id`, `name`, `say`; `left_open_more`): what was laid along a line and stays open at the world's start, since somebody was in it, a gate stands in it or it would shut in a house, a bed or a seat | skills/creator.md | 0.1.0 |
| `stock` | `stock <id> [<n>]` | `names`, `build`, `step` | skills/creator.md | 0.4.3 |
| `stop` | `stop` | none of its own | none | 0.1.0 |
| `strike` | `strike <x,z\|id>` | `names`, `did` | skills/creator.md | 0.1.0 |
| `taxonomy` | `taxonomy [--lines]` | `kinds`, `categories`, `has` | skills/creator.md | 0.1.0 |
| `time` | `time` (what it is now) \| `time <HH:MM\|noon\|live>` | `names`, `did` | skills/creator.md | 0.1.0 |
| `trace` | `trace [<n>]` \| `trace --edit <n>` (what became of the edit of that `sequence`, when its answer never came) | `kept`, `most`, `refused`, `rows`; `done`, `names` | skills/creator.md | 0.1.0 |
| `undo` | `undo [--edit <n>\|--build <name>]` \| `undo --list [<how many>]` | `edits` and `undone` (the list: each with `edit`, its number, `yours`, `did`, `when`, `things`, `build`, `step`), `older`; `undone`, `what`, `closed`, `note` (the world's words of what is not as it was before the edit), `stays` (the same as facts, in the world's own names: `thing`, `fact`, `why`, `field`, `other`. The fact was left as it is now, but for `there`, why `gone-on`: the thing is back, by itself, for `other` has gone on without it), `stays_more` (how many more a build's undo left, at least: of one undo the world says 32 as facts and counts the rest in `note`), `build`, `steps`, `edits_before` (of an import that went on after the world had started anew: how many edits before those the world can no longer undo: taken back before, or made before its last start), `steps_left` (how many of its steps stand whole, for all of each is in use or changed since: asked again once it isn't, they go), `to`, `on_top`, `took`, `stopped_at` and `goes_on` (a build's undo that stopped: the step it stopped at, which are undone, and that the same command goes on from there) | skills/creator.md | 0.1.0 |
| `upload` | `upload <file.glb\|png\|jpg>` | `hash`, `state`, `url`, `tops` | skills/creator.md | 0.1.0 |
| `uploads` | `uploads`, `uploads remove <hash>` | `uploads`, `files`, `bytes`, `most_files`, `most_bytes`, `removed`, `state`, `cached` | skills/creator.md | 0.4.3 |
| `visitors` | `visitors` | `world`, `welcome`, `visitors` | skills/creator.md | 0.1.0 |
| `weather` | `weather` (what it is now) \| `weather [[--kind] clear\|cloudy\|rain\|wind\|fog\|storm] [--clouds 0..1] [--rain 0..1] [--wind 0..1] [--minutes 5..360]` | `names`, `did`, `weather`, `set` | skills/creator.md | 0.1.0 |
| `welcome` | `welcome '<words>'` | `world`, `say` | skills/creator.md | 0.1.0 |
| `where` | `where <x,z\|name\|id> [--page <url>]` | `of`, `room`, `areas`, `nearest`, `from`, `version`, `t` | skills/creator.md | 0.1.0 |
| `who` | `who [--near <id>] [--within <m>]` | `souls` | skills/creator.md | 0.1.0 |
| `zone` | `zone <name> <residential\|commercial\|park\|farm\|civic\|industrial\|wild> --rect\|--circle\|--area ...` | `names`, `zone`, `suits` | skills/creator.md | 0.1.0 |
| `zone-suggest` | `zone-suggest <use>` | `use`, `categories` | none | 0.1.0 |
