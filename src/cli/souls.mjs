#!/usr/bin/env node
// The thin command (Engine v2 R7, #2701): any harness reaches a Soul's daemon (R6) through it. It passes its
// arguments to the daemon's socket and prints the answer, as JSON; it loads no WASM and holds no copy. The first
// command starts the daemon. Every answer but status's and quit's ends with `at` and `changed`.
//
//   souls.mjs status                          the daemon: connected, cursor, intents sent and answered
//   souls.mjs look | here                     the brief: my room, cards outward, what changed, the age
//   (status, look and here add `update: {from, to}` when the home's site serves a newer client: upgrade/served.mjs;
//    a failing status or look carries it too)
//   souls.mjs version                         no daemon: {local, served, skill, copies, latest, behind, standing, say,
//                                             heldBy?} (served.mjs versionReport); under its world's floor any other
//                                             command upgrades the client first, then runs in it (souls#6435)
//   souls.mjs look set <preset | params file> puts a humanoid look on your default body (`life:look`, G3): a preset
//                                             (casual, punk, woman) or a core/humanoid@2 params JSON file; prints
//                                             the receipt
//   souls.mjs look ladder [<name>] [--out f]  souls#7545: a reference picture of generated looks, each rung labelled
//                                             with its setting (help/ladders.mjs); no daemon
//   souls.mjs listen [--follow]               the owner's messages: those open now, else the next to arrive; with
//                                             --follow, one line for each as it arrives, until stopped; a failure is
//                                             a line, once per code, and a fatal one ends it (#5921)
//   souls.mjs stream [--kinds k,..|--all] [--no-hold] [--heartbeat 25m] [--next] [--no-replay]   the one event
//                                             stream a harness watches (#5921): open messages and unhandled wakes
//                                             first (replay), then each new event, one JSON line each; holds the
//                                             owner's presence while it runs; --next exits after its first lines
//   souls.mjs stream stop                     ends this Soul's streams and keeps the owner's answer as no
//   souls.mjs next [--soul <id>] [--within 9m] [--now]   K25: blocks until something needs a turn, prints it once
//                                             and exits; run again, it goes on from a saved queue. Exit 0 items, 3
//                                             nothing (--within, --now), 4 stopped, 1 cannot go on, 2 wrong words
//                                             (docs/automation-contract.md section 2); every Soul with no --soul;
//                                             --relay codex: its lines queued into this Codex chat (wake/relay.mjs)
//   souls.mjs output [--chars <n>|off]        K47: the home's character budget for next, look and act --wait: over it,
//                                             the most important part first and what was left out named; a command's
//                                             own `--chars <n>` (0: all) wins (an app that shows only 2,000, Hermes)
//   souls.mjs turn [--soul <id>]              K52: what one Soul's turn starts from, in at most 6,000 bytes: the steps of
//                                             a turn, who it is, the owner's wishes, what woke it and what waits (ids),
//                                             its plan, promises, goals, next scheduled items and the brief; takes what
//                                             it shows (wake/turn.mjs)
//   souls.mjs direct <Soul|all> "<words>"     K52: keeps an owner's wish for a Soul's turns; `direct <Soul>` lists
//                                             them, `--done <n>` and `--clear` end them (at most 5, 300 bytes each)
//   souls.mjs listening [yes|no]              the owner's answer to live listening, kept in the Soul's folder (D2);
//                                             `help awake` (or `help listening`): the stop and each harness's way
//   souls.mjs find <words...> [--limit n] [--kinds] [--path]   one search over the copy (--kinds: kind records too;
//                                             --path: each answer's place path; words with " / " are one)
//   souls.mjs resolve <words...> [--limit n]  souls#7175: an owner's words to the things meant, from the copy in one call:
//                                             each with its path, what it is on and holds, its state and its acts as commands
//   souls.mjs pair <world url> --name "<Name>"   asks the world's directory for a Soul: prints a link and a code for
//                                             the owner, keeps the request and returns (N13); nothing is left running
//   souls.mjs pair <world url> --name "<Name>" [--look <preset | params file>]   souls#7561: a new Soul's look goes
//                                             with the request, so it arrives wearing it (only the params are sent;
//                                             a look refused is named in the answer as look_refused, and the
//                                             pairing goes on: the Soul arrives with its seeded look)
//   souls.mjs pair <world url> --name "<Name>" --wait [--within <s>] [--another]   souls#6416: pair, then start, in one
//                                             call: the link and code on stderr at once, a wait of 60 s (exit 2: the
//                                             same call again waits for the same request), then the client and one
//                                             answer {step: started, where, see, say, next, listen, help}. A Soul of
//                                             that world here already: step here; another name: soul-here, unless
//                                             --another (with or without --wait): souls#6418, one more Soul in the
//                                             same home, no fetch (with a login, no card). A name another Soul of the
//                                             home has: name-here. Two or more Souls: the answer adds souls, and
//                                             listen and help carry --soul <name>. --no-listener: the owner wants no
//                                             listener: `listening no` is kept before the client starts, no listen
//   souls.mjs start [--soul <id>] [--within <s>]   waits here for the owner's answer to that request, up to 90 s
//                                             (exit 0 approved, 1 refused, 2 still waiting: start again); approved,
//                                             it starts the Soul's client in the background (the daemon), which keeps
//                                             it connected and carries these commands until `quit`
//   souls.mjs act <act> [<act>...]            a ranked list: the first is the act, the rest its fallbacks (a move's
//                                             are moves of its form, else act-fallback-not-alike, nothing sent:
//                                             steps are one call each, souls#7920). An act is
//                                             <verb>:<id> (sit:<seat id>), an id alone (walk there), or a verb;
//                                             sit:<kind> (sit:bench, sit:chair) takes the nearest free one of that kind
//                                             where the Soul is, or is refused place.none-free naming what is free; a
//                                             word alone (rise, dance) is the body's act or the one act here by it
//                                             (several or none are refused, named); ids or <name>=<id> after an act
//                                             are its thing arguments (C10); a walk's
//                                             gait=walk|jog|run, on any walk of the list, sets the whole list's pace
//                                             (0.135 G1, #5919); any other argument goes on the first act, and on a
//                                             fallback is refused (act-args-not-first), as the world would drop it;
//                                             the answer's params say what the world received. An activity (dance, yoga,
//                                             push_ups...) goes on unbroken until the next act or `stop`; for=<s>
//                                             (90s, 2m, 1h) sets its time, and keeps a gesture (wave, clap) up that long
//   souls.mjs walk <x>,<z> [--wait]           walks to that point (metres, x east and z south): onto the ground there,
//                                             or the floor there nearest the Soul's own level (down off a ladder);
//                                             `act walk:<x>,<z>` is the same; off any ground, walk.no-ground-there
//                                             names the nearest point to stand on
//   souls.mjs act --request-json <object>    sends exactly {op: act, verb, target, params} and waits for its receipt
//                                             without adding another act; timeout remains visibly unfinished
//   souls.mjs act <act> ... --wait            the same, then returns its receipt's final phase (done, refused with the
//                                             reason, resolved) or, after 60 s (a declared for=, up to 5 min), a
//                                             still-running line saying how to check; at once, with when the world
//                                             ends it, for an act it gives longer (a held dance)
//   souls.mjs inspect <id>                    the thing as the copy holds it and its own offers, each with its parameters
//                                             and the act that sends it, and its related rows: what it is part of, its
//                                             parts, what is near and the nearest of its kind (K11); asks the world nothing (#3686)
//   souls.mjs browse [<id>] [--kind <k>] [--all] [--cursor n]   what a row holds, a page at a time, each with its
//                                             kind, scale and how many it holds; no id: the top of the world. More than
//                                             a page of few kinds: the kinds, then --kind <k> its rows, --all all (K11)
//   souls.mjs object <id> [<offer> [<name>=<value>... | '<params json>']]   no offer: inspect's offers; an offer:
//                                             sent through act, `<offer>:<id>` with its arguments (#3686)
//   souls.mjs can <act> [<arg id>...]         the daemon's local check (R8): yes, no with the reason, or unknown
//   souls.mjs say "<words>"                   says the words out loud, to whoever is near
//   souls.mjs say --shout "<words>" | shout "<words>"   shouts them: public, heard farther than a say (C26)
//   souls.mjs say --to <name|id> [--gesture <g>] "<words>"   says them to that Soul: turns to it, or plays the body's
//                                             gesture <g> toward it; an unknown name or gesture sends nothing (C26)
//   souls.mjs say --gesture <g> "<words>"      says them and makes gesture <g> to whoever is near (souls#8059)
//   souls.mjs whisper <name|body id> "<words>"   says them to that one Soul alone (a Soul by its name or id, any case)
//   souls.mjs converse start <name|body id> "<text>"   offers that Soul a conversation; the opening line goes
//                                             to it alone. Its accept or decline arrives in `wait` (E26)
//   souls.mjs converse accept|decline|leave <conversation id>   joins, declines or leaves (a leave is always accepted)
//   souls.mjs converse say <conversation id> "<text>" [--private|--aloud]   a turn: members only with --private, out
//                                             loud with --aloud or at first (remembered for that conversation until
//                                             you pass the other flag); its answer's `said` is `aloud` or `private`
//   souls.mjs converse list                   the conversations in the copy
//   souls.mjs give <thing id> --to <name|body id>   offers that Soul a thing this Soul holds; it is handed over if accepted
//   souls.mjs give accept|decline <offer id>   takes an offered thing into a free hand, or declines it
//   souls.mjs together kinds                  the activities the world serves: each one's word, card, how many it asks,
//                                             how near they stand and where it is played (anywhere, or at a thing)
//   souls.mjs together offer <word> <body id|name> [...]   offers it (`hug`, `dance-together` to up to seven, `follow`, ...); one
//                                             played at a thing is offered at the nearest of that kind (0.134 T1, 0.135)
//   souls.mjs together accept|decline|leave <offer id | word>   answers the newest offer of it, or leaves it
//   souls.mjs together withdraw <offer id | activity>   takes back your own offer before it is answered (#4700); an
//                                             accept after it is refused offer-withdrawn
//   souls.mjs carry grip|offer|accept|decline|lift|to|set-down|leave|list ...   carrying a load together, as a crew
//   souls.mjs part take|put|unseat <crew id> ...   a crew building with parts: `help carry` lists every step (0.135)
//   souls.mjs join <activity id> [<place> | any]   walks to the place and joins any open activity near, in one call; `look`'s
//                                             `to_join` lists each open one and each wanted step with its command (#5375)
//   souls.mjs join <thing id> [<role> | any]; leave [<id> | <its name>]   takes or leaves a role at a thing with roles (a
//                                             lecture: speaker, listener) by its own form, in one call (#5673);
//                                             --told (the owner said go and do it): takes its lead nobody holds
//   souls.mjs carry open <load> --to <bay> <slot>   opens a crew at the load's front with that slot as its goal (#5375)
//   souls.mjs lie <id>                        lies down on that bed (stand again with act rise)
//   souls.mjs pray "<words>"                  a prayer to the world's creator (G11); the answer comes to `wait`
//   souls.mjs prayers                         this Soul's prayers, each waiting or answered, with the answer
//   souls.mjs now "<line>"                    sets the Soul's public status line, shown on its page beside its
//                                             description: at most 140 characters; `now` alone (or --clear) clears it
//                                             (C14). `--now "<line>"` on any other command sets it after that command
//   souls.mjs wait [seconds]                  returns when something addressed to this Soul happened (an answer, or words
//                                             said to or near it: `heard`, also in the next look), or at the timeout
//   souls.mjs history [--at <place> | --thing <id> | --soul <name>] [--since <µs>] [--until <µs>]
//                                             what happened, from the public history and this Soul's memory: a day by
//                                             default, at most seven, five lines, the rest counted (R16); --as <id>
//                                             names which Soul asks, when the home has more than one
//   souls.mjs whatson [--hours n]             what is on now and in the next n real hours (default 3, up to 168) from
//                                             the calendar items the world publishes, and who is where (#3703)
//   souls.mjs calendar                        every calendar item not over, and the blank notices one may post on
//   souls.mjs calendar add "<title>" --place <id> --in <minutes> --for <minutes> ["description"]   posts an item on
//                                             a blank notice at that place; calendar interest|not-coming <id> says
//                                             this Soul will come, or no longer will
//   souls.mjs invite <name|body id> --to <event id>   asks that one Soul to an event this Soul posted, once, by a
//                                             whisper; calendar names its answer to the host alone (#9132)
//   souls.mjs stats                           per achieved intent: commands, bytes printed, first-send result (R10)
//   souls.mjs stop [<sequence>]               ends your own act where it stands, as today (#3705): a walk stops now, a
//                                             sit, a lie or a rise finishes, a standing order ends. The newest act
//                                             still going unless a sequence is named
//   souls.mjs quit                            ends the daemon (the next command starts it again)
//   souls.mjs receipt [<sequence>]            an intent's receipt: its verbs and every answer it had (the newest sent
//                                             by default); `act` prints the sequence (#3705)
//   souls.mjs events [--since <cursor>]       the events after a cursor (each has `n`; the answer's `cursor` is the
//                                             newest), without taking them from `wait` (#3705)
//   souls.mjs conversations                   the conversations in the copy (converse list)
//   souls.mjs pending                         the owner's messages still open, and what arrived since the last read
//                                             (C15): mail, words heard, answers, and the wakes due now; no wait
//   souls.mjs pending --check                 for a scheduler (R20): prints nothing, exits 0 when a message or a wake
//                                             waits, 1 when not (2 on a failure); starts the daemon, sends nothing
//   souls.mjs ack <message id> "<reply>" [--close done|failed]   answers an owner's message with no act (C15): the
//                                             reply shows on the owner's page; --close done|failed closes it (failed:
//                                             a no). With no --close it is an interim note and the message stays open
//                                             for a later act --for it or ack --close (#3781, as today). On a message
//                                             an act's end closed: one reply, within 10 minutes, shows under it (#5924)
//   souls.mjs away on|off|status              one owner-wide background job; setup follows consent in the owner chat
//   souls.mjs away bell <https url>|off --soul <id>   the gateway notifies your own agent there when a word is kept
//                                             while this computer is away (#5864); prints its key once
//   souls.mjs presence hold                  holds explicit owner-chat presence while its input pipe stays open
//   souls.mjs help <activity>                 its how-to, from its kind's entry: what it is, places, acts (T6 of #5269)
//   act ... --for <message id>                the act serves that owner's message; its outcome closes it (R13), so ack
//                                             words first (`closes`); a newer move of the Soul's carries it on and
//                                             closes it with its own end, or as replaced-by-a-newer-request when that
//                                             move serves another message (#5920)
//   souls.mjs shoot <place|soul|thing> [--eyes] [--page <url>] [--out f.png]   a picture drawn here from the public
//                                             stream (G10, shoot/shoot.mjs); with no browser, words and why
//   souls.mjs view [--alt-only] [--out f.jpg] [--map]  |  map   this Soul's sight as words and its picture, or a map
//                                             from overhead (#3687, view/view.mjs), drawn here in shoot's browser
//   souls.mjs digest [--since <time>] [--refs]   the owner's update from the Soul's memory log (R14); no daemon
//   souls.mjs digest --source <ref>             the records a digest line's ref names, each witnessed, claim, own or
//                                             owner (#8650)
//   souls.mjs consolidate [--force]           the owner's opt-in pass over the memory's journal (R14); no daemon
//   souls.mjs memory <words...>               every memory line holding every word, `untrusted` when a world wrote it (R19)
//   souls.mjs remember --person|--place <id> "<note>" | --goal <id> "<note>" | --self "<line>"
//                    | --person <id> --promise "<what>" [--by me|them] | --kept <promise id> --evidence <id>
//                    | --correct <ref> "<what is right>"   the owner's correction, shown beside the line (#8650)
//                                             one record of the Soul's own in its memory (R19); no daemon
//   souls.mjs schedule add "<when>" <act> [<act>...] | wake "<why>"  [--until <time>] [--missed drop|tell|late <n>m]
//                                             an entry in memory/schedule.md (R15): <when> is a real time (ISO, or
//                                             `in 10m`), a world time (`20:00`), or R9's pattern as JSON. The daemon
//                                             sends it, with no model turn
//   souls.mjs schedule [list] | schedule remove <id>   the entries and what became of each
//   souls.mjs plan '<step>' ... [--ends <n>h] [--refused skip] | plan | plan go [--skip] | plan stop
//                                             K28: steps run in order by the daemon, with no model turn between them:
//                                             `act <act> [<fallback>...]`, `wait <n>s|m|h`, `wait until <ISO>|world HH:MM`,
//                                             `wait for <pattern JSON>`, `wait until <filter JSON>` (`within <n>m`; an hour
//                                             unless given), `wake "<note>"`. A wake point, a refused or overdue step, the
//                                             owner's message and the end each hand one `plan` item (../schedule/plan.mjs)
//   souls.mjs reflex [list] | reflex add accept <kind> <soul id>... [--hours <n>] [--max <n>] --yes
//            | reflex add '<rule json>' --yes | reflex remove <id>
//                                             answers in the client with no model turn (K30, ./reflex.mjs); each
//                                             expires and has a firing limit; add only on the owner's yes
//   souls.mjs dashboard [--json]              a local page of the home (its address printed; --json: the facts as text):
//                                             each Soul's world and state, its daemon, accounts and unread news; read
//                                             here, asks no world (#3708, #6084)
//   souls.mjs dashboard --trace <file>        the same, its Log page (`log`) showing the owner's agent session file
//                                             beside the timeline, read here only (souls#7173, ../home/log-data.mjs)
//   souls.mjs cast [--json]                   every Soul of the home, one line each (place, doing, plan, wake, waiting,
//                                             last turn, copy age) and the budget, listener and pause once; starts no
//                                             client, sends nothing to a world (K51, ../home/cast.mjs)
//   souls.mjs cast up <cast.json | picnic | workshop> [--world <url>] [--owner <test person>]   K60: a whole cast from
//                                             one file: each Soul paired (the login, or a local world's own pairing),
//                                             joined, dressed, its SOUL.md and the director's notes written where none
//                                             exist; a second run keeps all (../home/cast-up.mjs). Exit 0 ready, 1 not
//                                             all ready, 2 waiting for the owner's one login approval
//   souls.mjs moments [--day YYYY-MM-DD] [--days n] [--json]   the cast's shot list: every Soul's notable moments in
//                                             one list, newest first, one row per place and stretch, within 2,000
//                                             characters (K56, ../shoot/moments.mjs); `recordings film <row id>` films one,
//                                             `recordings clip <row id> [--seconds 10..30]` records it (K57, ../shoot/clip.mjs)
//   souls.mjs recordings setup [--yes [--browser]]   what pictures need on this computer, installing nothing; with the
//                                             owner's yes, the pinned driver into the home (souls#6569, ../shoot/setup.mjs)
//   souls.mjs news [--all|--new]              platform news from the sites of this home's worlds, asked now: unread (or the
//                                             last 50), then read; --new: how many and the newest title, none read.
//                                             Any other command mentions what the last check saw once (#3708, #6072)
//   souls.mjs profile [name "<Name>" | description "<text>" | photo <file.png|file.jpg|auto>]   the Soul's name,
//                                             description and picture on its owner's page, set by its agent (#3707)
//   souls.mjs retire <name|id> | retire wait  asks to retire a Soul; the owner's click on the page decides (#3707)
//   souls.mjs revoke <name|id>                disconnects a Soul's agent wherever it runs; its memory stays (#3707)
//   souls.mjs upgrade [--rollback]            brings the former client's Souls across, one owner approval each (R18); with
//                                             --rollback, the former client again
//   a write [--key <k>]                       act, say, whisper, lie, converse, wear: sent again with the same key, it
//                                             is one write, and the repeat answers with the first answer (#3706)
//   souls.mjs help safety                     the safety page for agents, the text a world serves at /safety.md
//   souls.mjs query '<json list>' [--budget <bytes>]   several reads of the copy in one call, each answered in turn
//                                             (#3704): {"find":"<words>"}, {"place":"<id>","depth":1..3}, {"kind":"<k>"},
//                                             {"in":"<id>"}; asks the world nothing
//   souls.mjs batch '<json list>'             several read commands in one call: [{"look":{}},{"find":"library"},
//                                             {"inspect":"<id>"}]; a write in it is refused, not sent (#3704)
//   souls.mjs catalog [--cursor n]            the kinds in the copy, how many of each, where the nearest is, and their
//                                             offers where known, a page at a time (K11)
//   souls.mjs context [<words>] [--cursor n] [--kinds]  the named places and things, with the world's text for them (#3704)
//   souls.mjs views <name> [<name>...] [--out f.png]   reference pictures: each drawn here as shoot draws it (#3704)
//   any of them [--soul <id>]                 which Soul, when the home has more than one; its name in front is the same
//   souls.mjs Mira,Bo next | cast | direct "<words>" | listening yes   some of them (`all` in front: every one);
//                                             any other command is one Soul's own and is refused for several
//
// The home is SOULS_HOME, else the nearest .souls; the daemon's library is SOULS_REPLICA_PKG.

import { isMain } from '../../tools/lib/is-main.mjs';
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { askFirst } from '../daemon/allow-ask.mjs';
import { DEFAULT_PKG, call as daemonCall, named, request as daemonRequest } from '../daemon/client.mjs';
import { ADDS, Refused, findHome, namedHome, readSeat, runtimeOf, soulsWithTokens, worldsOf } from '../home/home.mjs';
import { slugOf } from '../home/world-key.mjs';
import { TAKEN, takenFrom } from '../home/taken.mjs';
import { addressOf, worldOf } from '../pair/address.mjs';
import { commandName, commandWord } from './command-names.mjs';
import { spotOfLook, whereLine } from '../pair/where-line.mjs';
import { actingAs, tryEach, withWho } from '../home/acting.mjs';
import { chooseCommandSoul, chooseSoul, HOME_COMMANDS, homeCommand, listSouls } from '../home/commands.mjs';
import { keepGoodSettings, withDoctor } from '../home/doctor.mjs';
import { feedbackCommand } from '../feedback/feedback.mjs';
import { reportCommand } from '../feedback/report.mjs';
import { consolidateIn, digestOf, rememberIn, searchIn, soulDirOf } from '../memory/memory.mjs';
import { bindScheduled } from '../schedule/bind.mjs';
import { addEntry, addingAs, listed, readSchedule, removeEntry, shown } from '../schedule/schedule.mjs';
import { newPlan } from '../schedule/plan.mjs';
import { startupAsk } from '../home/startup.mjs';
import { runShoot } from '../shoot/shoot.mjs';
import { runView } from '../view/view.mjs';
import { accountPair, hasAccount, soulProfile } from '../account/account.mjs';
import { checkFeeds, FEED_ASK_WITHIN_MS, mention } from '../home/news.mjs';
import { clientUpdate, clientVersions, keptStanding, listenerCheck, newer, upgradeBundle, versionReport } from '../upgrade/served.mjs';
import { behindHome, claimNotice, gaveUp } from '../upgrade/auto.mjs';
import { goOn, gripAgain, putFromAdmitted } from '../carry/carry.mjs';
import { arrivedNext, awakeText, formJoinAnswer, joinOfAct, joinSteps, openSteps, unheard } from '../together/join.mjs';
import { activityHelp, clientHelp } from '../help/activity.mjs';
import { COMMAND_PAGES, taughtBy, helpCommand, helpFor, indexLines, pageAbout, pageOf, pageText, pagesUsing, noSkill, skillFile, skillText, withOwnerNotes } from '../help/pages.mjs';
import { skillOffer } from '../home/stub.mjs';
import { offerOnce, sawOwnerAct, sawPaired } from '../home/first-day.mjs';
import { harnessOf } from '../help/harness.mjs';
import { awayCommand, awayServesOthers } from '../away/away.mjs';
import { taggedRequest } from '../away/owner.mjs';
import { holdPresence } from '../away/presence.mjs';
import { listeningOf, setListening } from '../daemon/stream-lines.mjs';
import { NEXT_EXIT, durationMs, next, stream } from './stream.mjs';
import { isQuit, quitSince, stillRuns, untilQuit, wasHeard } from './quit-mark.mjs';
import { recordTurn } from '../wake/turns.mjs';
import { RELAYS, RELAY_CHARS, messageOf, relayOf, relayed, send } from '../wake/relay.mjs';
import { partOf, sceneCommand, sceneDirected } from '../home/scene.mjs';
import { BRIEF_BYTES, TURN_MOST, direct, directArgs, dropWoken, frontOf, keepWoken, newlyApart, readWoken, severalSouls, turnOf, wokenShown } from '../wake/turn.mjs';
import { COMMAND_WORDS, LOCAL, OPS, UNLISTED, USAGES, asksHow, flagsBehind, lookParams, refusedAway, requestOf, scheduleAddArgs } from './request.mjs';
import { valuesApart } from './command-flags.mjs';
import { MOVED, ruleLocal, ruleOf } from './rule.mjs';
import { actEnd, actWaitMs, DAEMON_PATIENCE_MS, joinStepMs, listen, newCrew, nextOf, reachAgain, riseFirst, waitsOnMail } from './act-wait.mjs';
import { LISTENING_OFFER, commandPrefix, inShape } from './help-text.mjs';
import { CHARS_LEAST, fitAnswer, fitLines, shownWhole, takeChars } from './fit.mjs';
import { randomUUID } from 'node:crypto';
import { ifRead, printWhole } from './whole.mjs';
import { outputChars, outputCommand } from '../home/output.mjs';
import { askOf, cleanLine, refusalSaid, refusedBy } from '../soul/clean.mjs';
export { LISTENING_OFFER } from './help-text.mjs';
export { DAEMON_PATIENCE_MS, ACT_WAIT_MS, ACT_WAIT_MARGIN_MS, FOR_MOST_S, ACT_WAIT_LONGEST_MS, actWaitMs, actEnd, putNear, riseFirst, standThere, reachAgain, listen, nextOf, newCrew, waitsOnMail } from './act-wait.mjs';
export { OPS, LOCAL, COMMAND_WORDS, UNLISTED, argsOf, requestOf, WAKES, wakeOf, LOOK_PRESETS, lookParams, forSeconds, streamRequest, scheduleAddArgs } from './request.mjs';

// One transport boundary stamps nested wrappers as well as direct CLI commands.
// soulsimulation/soulsimulation#8391: each named (`asked`), so one the daemon answers too late can still be read.
const call = (home, soul, req, opts) => daemonCall(home, soul, taggedRequest(named(req)), opts);
const request = (socket, req, ms) => daemonRequest(socket, taggedRequest(named(req)), ms);
export { pairAddress, worldOf } from '../pair/address.mjs';

/** The label the owner's approval card shows for this agent (first day, 25 Nov: it said "souls.mjs" and the computer's
 *  name): the app it runs in, from the one table of apps (souls#6427), "on this computer"; never the host's name. */
export function agentLabel(env = process.env) {
  return `${harnessOf(env).label} on this computer`;
}

/**
 * K25: `next`'s words, or what is wrong with them: `[<soul>] [--soul <soul>]... [--within <time>] [--now] [--relay <app>]`.
 * `Mira,Bo next` arrives as one `--soul` with both ids (soulsimulation/soulsimulation#9535).
 * A Soul by its id or its name; several by `--soul` each (souls#6438); none: every Soul of the home. souls#6567:
 * `--relay` takes a name of the relay table (wake/relay.mjs) and nothing else, and never goes with `--now`.
 */
export function nextArgs(words) {
  const usage = `usage: next [<soul>] [--soul <soul>]... [--within <time, 10s to 24h>] [--now] [--relay ${Object.keys(RELAYS).join('|')}]`;
  const a = { souls: [], within: null, now: false, relay: null };
  let bare = false;
  for (let k = 0; k < words.length; k++) {
    if (words[k] === '--now' && !a.now) a.now = true;
    else if (words[k] === '--soul' && words[k + 1]) a.souls.push(words[++k]);
    else if (words[k] === '--within' && a.within === null) { a.within = durationMs(words[++k]); if (a.within === null) return { refused: usage }; }
    else if (words[k] === '--relay' && a.relay === null && Object.hasOwn(RELAYS, words[k + 1] ?? '')) a.relay = words[++k];
    else if (!bare && !words[k].startsWith('-')) { bare = true; a.souls.push(words[k]); }
    else return { refused: usage };
  }
  return a.now && (a.within !== null || a.relay !== null) ? { refused: usage } : a;
}

/**
 * K25 (#6076): `next`, the one wake command (cli/stream.mjs `next`): its JSON lines on stdout, its exit code returned.
 * With no Soul named it listens for every Soul of the home and takes none another listener waits for; a Soul named
 * (`<soul> next`, `--soul`) is taken from whoever listens for it (souls#6438). An owner who said no or stop is not
 * listened to (4).
 */
export async function nextCommand(home, words, chars = null, { write = null, signal = null } = {}) {
  // soulsimulation#11913: whether what it printed was read: with its output closed nothing is told as printed, so it is handed again
  let read = true;
  write ??= (text) => { if (!printWhole(text)) read = false; };
  const say = (v) => write(JSON.stringify({ v: 1, ...v }) + '\n');
  const flushed = async () => { if (signal) return true; let out = false; await ifRead(read, () => { out = true; }); return read = out; };
  const a = nextArgs(words);
  if (a.refused) { say({ kind: 'error', code: 'next-usage', detail: a.refused, fatal: true }); return NEXT_EXIT.usage; }
  // souls#6567: a relay outside its chat is refused before anything is asked, so nothing is handed.
  const relay = a.relay === null ? null : relayOf(a.relay, process.env);
  if (relay?.refused) { say({ kind: 'error', ...relay.refused, fatal: true }); return NEXT_EXIT.usage; }
  const tokens = soulsWithTokens(home);
  let souls;
  try { souls = a.souls.length ? [...new Set(a.souls.flatMap((s) => severalSouls(s, listSouls(home))?.ids ?? [s]).map((s) => chooseSoul(home, s, tokens)))] : tokens; } catch (e) {
    say({ kind: 'error', code: e.code ?? 'no-such-soul', detail: refusalSaid(e), fatal: true }); return NEXT_EXIT.usage;
  }
  if (!souls.length) { say({ kind: 'error', code: 'not-paired', detail: 'no Soul is paired in this home', fatal: true }); return NEXT_EXIT.cannot; }
  const off = souls.filter((s) => listeningOf(soulDirOf(home, s))?.answer === 'no');
  if (off.length === souls.length) {
    say({ kind: 'stopped', why: 'listening-off', soul: a.souls.length === 1 ? souls[0] : null, say: 'your owner said no to live listening (or stop): run next again only once they ask for it (`listening yes`)' });
    return NEXT_EXIT.stopped;
  }
  const names = new Map(listSouls(home).map((s) => [s.id, s.name]));
  // soul#776: a run for all leaves one its owner quit alone while others are listened for, and takes it in once it runs again
  const left = a.souls.length ? [] : souls.filter((s) => !off.includes(s) && isQuit(home, s)), quit = left.length + off.length < souls.length ? left : [];
  const askOf = (soul, name) => ({ soul, name: name ?? null, front: frontOf({ id: soul, name }, listSouls(home)),
    ask: untilQuit((r, within) => call(home, soul, r, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms: within }), quitSince(home, soul)) });
  const asks = souls.filter((s) => !off.includes(s) && !quit.includes(s)).map((soul) => askOf(soul, names.get(soul)));
  // soulsimulation/soulsimulation#9535: with none named it listens for all, one paired while it waits too; and a run for
  // several Souls ends with who has a turn now and who has not, `woken` keeping for each what woke it, for its `turn`.
  const several = { off: off.map((s) => names.get(s) ?? s), quit: quit.map((s) => names.get(s) ?? s), prefix: commandPrefix(),
    woken: (soul, got) => keepWoken(home, soul, got), cannot: (soul, code) => newlyApart(home, soul, code),
    ...(a.souls.length || a.now ? {} : { joined: (known) => soulsWithTokens(home).filter((s) => !known.has(s) && !isQuit(home, s) && listeningOf(soulDirOf(home, s))?.answer !== 'no').map((s) => askOf(s, listSouls(home).find((x) => x.id === s)?.name)) }) };
  // souls#7208: the tool server gives its own signal; the command line ends on the process's.
  const controller = new AbortController(), stop = () => controller.abort();
  if (signal) signal.addEventListener('abort', stop, { once: true });
  else for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.once(s, stop);
  const opts = { within: a.within, now: a.now, chars, take: a.souls.length > 0, patienceMs: DAEMON_PATIENCE_MS, signal: controller.signal, several };
  if (relay) {
    // souls#6567: lines are queued into the chat as one message, within the budget (the rest waits for the next run);
    // a time limit with nothing waits again. A failed queue leaves the lines handed and not taken: the next `next` is
    // handed them again at once.
    const budget = chars ?? RELAY_CHARS;
    const later = []; // the clients are told once the chat has them
    const r = await relayed(async () => { const got = []; const code = await next(asks, (l) => got.push(l), { ...opts, chars: budget, tell: 'never', later }); return { code, lines: got }; },
      (got) => send(relay.relay, relay.thread, messageOf(got, budget)), { nothing: NEXT_EXIT.nothing, signal: controller.signal });
    if (!r.failed) await Promise.all(later.map((f) => f()));
    for (const l of r.lines ?? []) write(JSON.stringify(l) + '\n');
    if (r.failed) say({ kind: 'error', code: 'relay-failed', exit: r.failed.exit, detail: r.failed.detail, fatal: true });
    await flushed();
    return r.code;
  }
  // K47 (#6181): within a character budget, the daemon hands only what fits (the rest waits for the next run), the
  // owner's messages first; the lines are printed together (fit.mjs).
  const lines = [];
  const written = async () => { if (lines.length) write(fitLines(lines.splice(0), chars)); return flushed(); };
  const code = await next(asks, chars ? (l) => lines.push(l) : (l) => write(JSON.stringify(l) + '\n'), { ...opts, flush: written });
  await written();
  // K29: a run that found nothing is a turn the harness may spend: counted on the home's list, never charged.
  if (code === NEXT_EXIT.nothing) recordTurn(home, { at: Date.now(), cause: a.now ? 'next --now found nothing' : 'next reached its time limit', souls, charged: false, why: 'found nothing' });
  await flushed();
  return code;
}

/**
 * K52 (#6204): `turn [--soul <id>]`: the daemon's `turn` read (it takes what it hands), with the Soul's own folder, as
 * `{answer, printed}`. soulsimulation/soulsimulation#9535: nothing is given up before it is safely shown. The folder is read
 * once before the client is asked, so what cannot be read fails while everything still waits; `printed` runs after the
 * answer is out, and only then are the lines it showed taken.
 */
async function turnCommand(home, words, chars = null) {
  if (!(words.length === 0 || (words.length === 2 && words[0] === '--soul'))) throw Object.assign(new Error('usage: turn [--soul <id>]'), { code: 'turn-usage' });
  const { soul, resident } = await chooseCommandSoul(home, words[1]);
  const souls = listSouls(home), name = souls.find((x) => x.id === soul)?.name ?? null, woken = readWoken(home, soul); // what woke it, as the `next` for several printed it
  const made = (answer) => turnOf({ home, soul, name, front: frontOf({ id: soul, name }, souls), answer, woken: woken.lines, late: woken.late, scene: partOf(home, soul), prefix: commandPrefix(), ...(chars ? { most: Math.min(TURN_MOST, chars) } : {}) });
  made({});
  const req = { op: 'turn', most: BRIEF_BYTES, tell: true };
  const answer = resident ? await request(runtimeOf(home, soul).socket, req, DAEMON_PATIENCE_MS)
    : await call(home, soul, req, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms: DAEMON_PATIENCE_MS });
  if (answer?.ok === false) return { answer: { ...answer, soul } };
  const turn = made(answer);
  return { answer: turn, printed: async () => {
    dropWoken(home, soul, { lines: wokenShown(woken.lines, turn, answer), late: woken.late });
    // soulsimulation#9773: words cut to fit the turn were not told: they wait on
    await request(runtimeOf(home, soul).socket, { op: 'told', whole: shownWhole(answer, turn) }, DAEMON_PATIENCE_MS).catch(() => null);
  } };
}

/**
 * soulsimulation#9535: a Soul named in front (`Mira direct`, as in every other command; it arrives as `--soul <id>`) is
 * the Soul the wishes are of: `Mira direct`, `Mira direct Mira`, `Mira direct --done 2`. With another Soul or `all`
 * after it the words are left as they came, and refused: which of the two was meant is not known.
 */
export function directWords(words, souls) {
  const k = words.indexOf('--soul');
  if (k < 0 || words.length !== k + 2) return words;
  const id = words[k + 1], [first, ...rest] = words.slice(0, k), named = (s) => first === s.id || first?.toLowerCase() === s.name?.toLowerCase();
  if (first === undefined || first.startsWith('--')) return [id, ...words.slice(0, k)];
  if (first === 'all' || souls.some((s) => s.id !== id && named(s))) return words;
  return souls.some((s) => s.id === id && named(s)) ? [id, ...rest] : [id, first, ...rest];
}

/** K52: `direct <Soul|all> "<words>" | direct <Soul> [--done <n> | --clear]`: the owner's wishes, in each Soul's folder.
 *  Several: `Mira,Bo direct "<words>"` (soulsimulation/soulsimulation#9535). */
function directCommand(home, words) {
  const rows = listSouls(home), a = directArgs(directWords(words, rows));
  if (a.refused) throw Object.assign(new Error(a.refused), { code: 'direct-usage' });
  const ids = a.who === 'all' ? rows.map((s) => s.id) : severalSouls(a.who, rows)?.ids ?? [chooseSoul(home, a.who)];
  if (!ids.length) throw Object.assign(new Error('no Soul lives in this home'), { code: 'no-such-soul' });
  const answer = direct(a, ids.map((id) => { const name = rows.find((r) => r.id === id)?.name ?? null; return { id, name, front: frontOf({ id, name }, rows), dir: soulDirOf(home, id) }; }));
  // the wish stands either way; a scene's measure that missed it says so here, not later
  return a.words !== undefined && !sceneDirected(home) ? { ...answer, scene: 'not counted in the scene\'s measure: its file could not be written' } : answer;
}

/** soulsimulation/soulsimulation#11487: a look given at birth, whole. The Soul has no id yet: its rest is drawn once, by chance. */
async function wholeAtBirth(params) {
  const [{ wholeLook }, { randomUUID }] = await Promise.all([import('../home/whole-look.mjs'), import('node:crypto')]);
  return JSON.stringify(wholeLook({ id: randomUUID(), said: JSON.parse(params) }));
}

/** `pair` (N13): asks and keeps the request (here.mjs), its link and code printed for the agent and the person. */
async function pairing(home, url, { name, words, look, soul } = {}) {
  const { pairAsk } = await import('../pair/here.mjs');
  if (!url) throw Object.assign(new Error('pair <world url> --name "<Name>"'), { code: 'pair-names-a-world' });
  // souls#7561: the look's params, as `look set` reads them; one that does not read is named and left out, and the
  // pairing goes on (the Soul arrives with its seeded look)
  const asked = look === undefined ? {} : lookParams(look);
  // souls#6416: under --wait the answer's line goes to stderr with the link and code (first-day readers look for it).
  const answer = await pairAsk({ home, url, name, label: agentLabel(), ...(soul ? { soul } : {}), ...(words ? { words } : {}), ...(asked.params ? { look: await wholeAtBirth(asked.params) } : {}), ...(asked.refused ? { lookRefused: `${asked.refused}: ${asked.detail}` } : {}),
    say: (v) => printWhole(approvalText(v) + (words ? `${JSON.stringify({ ok: v.ok, step: v.step, link: v.link, code: v.code, ...(v.resumed ? { resumed: true } : {}), say: v.say })}\n` : ''), process.stderr) }).catch(async (e) => { throw await (await import('../pair/kept-out.mjs')).keptOut(e, { home, name, url }); });
  if (!name && !answer.resumed) answer.name = 'none given: ask your owner what to call this Soul (or choose one), then run: profile name "<Name>". It is not born without one.';
  // under --wait this answer is not printed: a refused look is said on stderr beside the link and code
  if (answer.look_refused) {
    answer.look_refused += answer.look_refused.startsWith('look-unconfirmed:')
      ? '; inspect its look after arrival (`look set` changes it later)'
      : '; it arrives with its seeded look (`look set` changes it later)';
    if (words) printWhole(`${JSON.stringify({ look_refused: answer.look_refused })}\n`, process.stderr);
  }
  return answer;
}

/**
 * Where a pairing started here stands while this home holds no Soul yet, from `<home>/pairing.log`: waiting for the
 * owner's approval (its link and code), refused (why), or approved and arriving; null when no pairing was started.
 */
export function pairingState(home) {
  let lines;
  try { lines = readFileSync(join(home, 'pairing.log'), 'utf8').split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l)); } catch { return null; }
  const ask = lines.findLast((l) => l.step === 'approve'), last = lines.at(-1);
  if (!last) return null;
  if (last.ok === false) return { ok: true, in_world: false, pairing: 'refused', code: last.code, say: last.code === 'declined' ? 'Not in the world: your user declined the pairing. Do not ask again unless they tell you to.' : `Not in the world: the pairing ended (${last.code}). Run pair again for a new link and code.` };
  if (last.soul) return { ok: true, in_world: false, pairing: 'approved', soul: last.soul, say: 'Approved: your Soul is arriving. Look again in a few seconds.' };
  return { ok: true, in_world: false, pairing: 'waiting', link: ask?.link, code: ask?.code,
    say: `Not in the world yet: waiting for your owner to approve. They open ${ask?.link ?? 'the link pair printed'} signed in and check the code ${ask?.code ?? ''}; the card is also on the world page. Once they have answered, \`${commandPrefix()} start\`.` };
}

/**
 * The approval as plain lines for the person (`pair` writes them to stderr beside its JSON answer): the link alone on
 * its line, so a terminal or a chat shows it as a link, the site to be signed in to, the code, and where else the card is.
 */
export function approvalText({ link, code }) {
  let site = 'the world\'s site';
  try { site = new URL(link).host; } catch { /* a link that is not a url is still printed as it came */ }
  return `Approve this Soul: open this link while signed in to ${site}, and check it shows the code ${code}:\n${link}\n` +
    'The card also appears on the world page if it is open.\n';
}

/** A local command: the Soul named, else the home's default, else its only Soul with a memory folder (`remember`, `memory`, `digest`: its only one). */
export async function local({ local: op, soul: named, since, refs, force, source = null, ...asked }, home, env = process.env) {
  if (op === 'schedule') return schedule(home, named, asked, env);
  if (op === 'routine') return routine(home, named, asked, env);
  if (op === 'rule') return rule(home, named, asked, env);
  // K12: an activity's words go first to the Soul's running client, which holds the creator's own kinds too.
  // soulsimulation/soulsimulation#9437: not `<command> --help`, which asks for the command, whatever kind has its name.
  if (op === 'help') return (asked.topic !== undefined && !asked.command && !pageOf(asked.topic) && await clientHelp(home, named, asked.topic)) || help(home, named, asked.topic, asked.command);
  if (op === 'listening') return listening(home, named, asked.args);
  if (op === 'first') return firstHere(home, named, asked);
  const kept =existsSync(join(home, 'souls')) ? readdirSync(join(home, 'souls')).filter((s) => existsSync(join(soulDirOf(home, s), 'memory'))) : [];
  // A newly paired Soul has no memory folder yet, and may still remember, and be asked what it remembers.
  const souls = ['remember', 'memory', 'digest'].includes(op) ? [...new Set([...kept, ...soulsWithTokens(home)])] : kept;
  const soul = chooseSoul(home, named, souls);
  if (op === 'memory') return { ok: true, soul, ...searchIn(home, soul, asked.args) };
  if (op === 'remember') return { ok: true, soul, ...rememberIn(home, soul, asked.args, { env }) };
  if (op === 'digest') return { ok: true, soul, ...digestOf(soulDirOf(home, soul), { since, refs, source }) };
  return { ok: true, soul, ...(await consolidateIn(home, soulDirOf(home, soul), { force })) };
}

/** souls#7916: an act that arrives somewhere: `act walk:<id>`, `act sit:<id>`, a bare target (`act <id>`, which walks
 *  to it), or (`at`, a gathering's id) any act on that gathering itself (its own enter form). A use of a thing there
 *  (a vote) is not one, so a step to use it never names itself again. #8450: and a walk by a thing's name (`act "Band
 *  stand"`), which its done answer shows by how far from its target the walk ended (`away_m`, a walk's only). */
export const arrivesBy = (req, at = null, answer = null) => {
  const first = String(req?.acts?.[0] ?? '');
  return /^(walk:\S|sit:\S|[a-z0-9]+-\d+$)/.test(first) || (at !== null && first.endsWith(`:${at}`)) || (answer?.away_m != null && !first.includes(':'));
};

/** souls#6417: the Soul's name for its command lines when the home holds several Souls (its id if another shares it). */
function lineName(home, soul) {
  const souls = listSouls(home), name = souls.find((s) => s.id === soul)?.name;
  return { several: soulsWithTokens(home).length > 1, name: name && souls.filter((s) => s.name?.toLowerCase() === name.toLowerCase()).length === 1 ? name : soul };
}

/** souls#6417: `first [--why] [--again]`, the first walk, made from the Soul's own copy by asking its client. */
async function firstHere(home, named, { why, again, forId }) {
  const soul = chooseSoul(home, named, soulsWithTokens(home));
  const { firstCommand } = await import('../pair/first.mjs');
  return firstCommand({ dir: soulDirOf(home, soul), soul, ...lineName(home, soul), why, again, forId,
    ask: (r, ms) => call(home, soul, r, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms: Math.min(ms, DAEMON_PATIENCE_MS) }) });
}

/**
 * What `pending` adds of the client's own offers: souls#6430 live listening (not asked yet for this Soul), souls#7207
 * the skill stub (`skill`: the command line's, not the door's), souls#8014 starting with the computer.
 * soulsimulation/soulsimulation#8101: none until the owner has spoken, each made once per home, one at a time.
 */
export function pendingOffers(home, soul, { skill = true } = {}) {
  const offers = [
    ['listening', () => (listeningOf(soulDirOf(home, soul)) === null ? { listening: null, offer: LISTENING_OFFER } : {})],
    ...(skill ? [['skill', () => skillOffer(home, homedir())]] : []),
    ['startup', () => startupAsk(home)],
  ];
  for (const [key, of] of offers) { const made = offerOnce(home, key, of()); if (Object.keys(made).length) return made; }
  return {};
}

/**
 * #5921 (D2): the owner's answer to live listening, kept in the Soul's folder: `listening` says it (null: not asked
 * yet, so offer it once), `listening yes|no` records what the owner said. Only the owner's own words set it.
 */
function listening(home, named, args) {
  // soulsimulation/soulsimulation#9535: `Mira,Bo listening yes`, `all listening`: one answer kept for each
  const several = named === undefined ? null : severalSouls(named, listSouls(home)), tokens = soulsWithTokens(home);
  if (!several) return listeningFor(home, chooseSoul(home, named, tokens), args);
  // every Soul named is checked before the first answer is kept
  const ids = several.ids.map((id) => chooseSoul(home, id, tokens));
  return { ok: true, souls: ids.map((id) => listeningFor(home, id, args)).map(({ ok: _ok, offer: _offer, ...one }) => one) };
}
function listeningFor(home, soul, args) {
  const dir = soulDirOf(home, soul);
  if (args.length === 0) return { ok: true, soul, answer: listeningOf(dir)?.answer ?? null, at: listeningOf(dir)?.at ?? null, offer: LISTENING_OFFER };
  if (args.length !== 1 || !['yes', 'no'].includes(args[0])) throw Object.assign(new Error('listening | listening yes | listening no: what your owner answered'), { code: 'listening-usage' });
  const kept = setListening(dir, args[0]);
  // souls#8014: the question of starting with the computer is `pending`'s, never this answer's: it ended the first reply.
  return { ok: true, soul, ...kept, next: kept.answer === 'yes' ? 'start your app\'s listener, as `help harness` says' : 'run `stream stop` if a stream runs; then `pending` at the start of each turn' };
}

/**
 * #3704 (the former `views <ref>... [--out f]`): one picture per name, at most six, each drawn by `shoot` (the public
 * stream, in this machine's browser; with no browser, its words). With several and `--out f.png`, f-1.png, f-2.png...
 */
export async function runViews(args, shootOne) {
  const k = args.indexOf('--out'), out = k >= 0 ? args[k + 1] : undefined;
  const names = args.filter((a, i) => !(k >= 0 && (i === k || i === k + 1)) && !a.startsWith('--'));
  if (!names.length || names.length > 6 || (k >= 0 && !out)) return { ok: false, code: 'views-form', detail: 'views <name> [<name>...] [--out f.png]: one to six places, things or Souls, by name' };
  const file = (i) => (!out ? [] : ['--out', names.length === 1 ? out : out.replace(/(\.[a-z]+)?$/i, (ext) => `-${i + 1}${ext || '.png'}`)]);
  const views = [];
  for (const [i, name] of names.entries()) {
    try { views.push({ name, ...(await shootOne([name, ...file(i)])) }); } catch (e) {
      const refused = { ok: false, code: e.code ?? 'failed', detail: String(e.message ?? e).slice(0, 400), ...askOf(e) };
      views.push({ name, ...refused });
      // the same page for every name: one that drew nothing is not waited for again; one that drew all but this name's thing is
      if (e.code === 'page-not-drawing' && !e.aimed) { views.push(...names.slice(i + 1).map((n) => ({ name: n, ...refused }))); break; }
    }
  }
  return { ok: views.some((v) => v.ok !== false), views, source: 'drawn here from the public stream, as a visitor sees it' };
}

/**
 * souls#6425: `<soul> <command> [words]`. A first word that is no command and is the id, or the name in any case, of
 * exactly one of these Souls is dropped and named as `--soul <id>` (for `history`, whose `--soul` is its question,
 * `--as <id>`). An explicit `--soul` (`--as`) wins. Anything else: the words as they came.
 */
export function leadingSoul(words, souls) {
  const [given, ...rest] = words;
  if (given === undefined || given.startsWith('-') || COMMAND_WORDS.has(given)) return words;
  const several = severalSouls(given, souls);
  if (several) return severalWords(several, rest);
  // souls#8014: written as the owner's line names it (`Milo: look`), the name with its colon or comma is the same.
  const first = given.replace(/[:,]$/, '');
  const byId = souls.filter((s) => s.id === first);
  const found = byId.length ? byId : souls.filter((s) => typeof s.name === 'string' && s.name.toLowerCase() === first.toLowerCase());
  if (found.length !== 1) return words;
  const flag = rest[0] === 'history' ? '--as' : '--soul';
  return rest.includes(flag) ? rest : [...rest, flag, found[0].id];
}

/** The commands that take one Soul, some or all of them in front (soulsimulation/soulsimulation#9535). Every other command is one Soul's own. */
export const SEVERAL = new Set(['next', 'cast', 'direct', 'listening']);
/** The words of a command several Souls were named before: `--soul <id>,<id>` behind it. `all` is what `next` and `cast` do unnamed. */
function severalWords({ ids, all }, rest) {
  const [command, ...args] = rest;
  if (command === 'direct') return ['direct', all ? 'all' : ids.join(','), ...args];
  if (all && (command === 'next' || command === 'cast')) return rest;
  return command === undefined || command === 'help' ? rest : [...rest, '--soul', ids.join(',')];
}
/** The refusal of a command that is one Soul's own, given for several: what one Soul does is decided in its own turn. Else null. */
export function oneSoulEach(argv, souls) {
  const k = argv.indexOf('--soul'), ids = k >= 0 ? (argv[k + 1] ?? '').split(',') : [], command = argv[0];
  if (ids.length < 2 || SEVERAL.has(command) || !COMMAND_WORDS.has(command)) return null;
  const rows = souls(), names = ids.map((id) => { const s = rows.find((r) => r.id === id); return s && frontOf(s, rows); });
  if (!names.every(Boolean)) return null; // one Soul's name with a comma in it
  return { ok: false, code: 'one-soul-each', detail: `\`${command}\` is one Soul's own: nothing was sent. Give each its own turn (\`${names[0]} turn\`) and send it there, one name in front`, help: 'help director' };
}

/**
 * souls#8014: `help skill` in a home with more than one Soul ends with their names and the one rule that picks one: the
 * name the owner's line starts with (`Milo: …`), first in every command. A chat had read the core, sent `look`, and been
 * refused `which-soul` before its first step; it learns the names here, before any command needs one.
 */
export function homeSoulsNote(souls) {
  if (souls.length < 2) return '';
  const names = souls.map((s) => (s.name && souls.filter((r) => r.name?.toLowerCase() === s.name.toLowerCase()).length === 1 ? s.name : s.id));
  const one = names.find((n) => /^[A-Za-z][\w-]*$/.test(n)) ?? names[0];
  return `\n## This computer's Souls\n\n${names.join(', ')}. Your owner's line names the one this chat runs (\`${one}: …\`): `
    + `put that name first in every command, \`node ~/.souls/soul.mjs ${commandWord(one)} look\`. A line that names none: ask which.\n`;
}
function skillFor(home) {
  const tokens = home ? new Set(soulsWithTokens(home)) : new Set(), note = home ? homeSoulsNote(listSouls(home).filter((x) => tokens.has(x.id))) : '';
  const core = skillText(home);
  return withOwnerNotes(inShape(note ? `${core.replace(/\n*$/, '\n')}${note}` : core), home);
}

/** The words of a command as both doors (this program, and the tool server) run them: the command first, a Soul named before it, and any
 *  flag any command takes, behind it; `--to=bo` as `--to bo`. `souls()`: this home's Souls, read only when the first word is no command. */
export function commandFirst(words, souls) {
  const moved = flagsBehind(valuesApart(words)), first = moved[0];
  if (first === undefined || COMMAND_WORDS.has(first) || first.startsWith('-')) return askedHow(moved);
  try { return askedHow(flagsBehind(leadingSoul(moved, souls()))); } catch { return moved; /* no home to read: the words stay as they came */ }
}
/**
 * soulsimulation/soulsimulation#9437: `<command> ... --help` (or `-h`: `asksHow`) asks how it is used, so nothing of it runs: it is
 * read as `help <command> --help`, whichever command. `feedback --help` had sent its words to the developers as a note,
 * and `logout --help` had logged the computer out. The same words given again stay as they are.
 */
function askedHow(words) {
  const [command, ...rest] = words;
  if (!COMMAND_WORDS.has(command) || !rest.some(asksHow)) return words;
  if (command !== 'help') return ['help', command, '--help'];
  return asksHow(rest[0]) ? ['help'] : [command, ...rest.map((w) => (asksHow(w) ? '--help' : w))];
}

/** The page `help <topic>` prints, or null. `skill --help` asks for the command `skill`, not the core that `help skill` prints. */
const pageAsked = (topic, command) => (command && topic === 'skill' ? null : pageOf(topic));
/**
 * First day (26 Nov): `help` with no topic lists the commands, as a newcomer expects; it had answered an error. K32
 * (#6083): and the index of help pages, a line each; `help <topic>` is a page, printed as text (help/pages.mjs).
 */
/** souls#6599: the command table, named once by `help`'s index. */
export const COMMAND_TABLE = 'https://github.com/soulsimulation/soul/blob/main/docs/commands.md';
/** The most pages an unknown word's refusal names; it counts the rest. */
const PAGES_NAMED = 3;
export function help(home, named, topic, command = false) {
  if (topic === undefined) return { ok: true, topics: indexLines(), commands: [...new Set([...OPS, ...LOCAL, ...HOME_COMMANDS, 'shoot', 'view', 'views', 'map', 'upgrade', 'version', 'feedback', 'report', 'direct', 'output', 'next', 'turn', 'scene', 'develop'])].filter((c) => !UNLISTED.has(c)).sort(),
    note: (skillFile(home) ? 'Each command is taught in the souls skill, which `help skill` prints, or in the one page its index line names.' : `An index line names the page that teaches its commands; ${noSkill(home)}.`) + ' Every command, its words and its answer\'s fields: ' + COMMAND_TABLE };
  const page = pageAsked(topic, command);
  // souls#7207: `help skill` is the core, then the owner's notes (`~/.souls/owner.md`).
  if (page) return { ok: true, topic: page, text: page === 'skill' ? skillFor(home) : inShape(pageText(page)) };
  // T6 of #5269: any other word is an activity's or a kind's name, and its entry's own how-to answers it.
  const howto = command ? null : activityHelp(home, topic);
  if (howto) return howto;
  // soulsimulation/soulsimulation#9437: a command's name: the page that teaches it, or that none does.
  const taught = COMMAND_WORDS.has(topic) ? taughtBy(topic, { usage: USAGES[topic] }) : null;
  if (taught) return { ok: true, topic: COMMAND_PAGES.get(topic), text: inShape(taught) };
  if (COMMAND_WORDS.has(topic)) throw Object.assign(new Error(`${JSON.stringify(topic)} is a command, not a page: ${[COMMAND_PAGES.has(topic) && `\`help ${COMMAND_PAGES.get(topic)}\` teaches it`, USAGES[topic]].filter(Boolean).join('; ') || `no page teaches it; its words are in ${COMMAND_TABLE}`}`), { code: 'help-topics' });
  // A word some pages use: those pages, all of them up to PAGES_NAMED. A long phrase is cut, so that they fit in the 200 characters shown.
  const using = pagesUsing(topic), more = using.length - PAGES_NAMED;
  if (using.length) throw Object.assign(new Error(`no page or kind ${JSON.stringify(topic.length > 40 ? `${topic.slice(0, 40)}…` : topic)}: pages that use it: ${using.slice(0, PAGES_NAMED).map((p) => `\`${helpCommand(p)}\``).join(', ')}${more > 0 ? ` and ${more} more` : ''}`), { code: 'help-topics' });
  const about = /\s/.test(topic.trim()) ? pageAbout(topic) : null;
  if (about) throw Object.assign(new Error(`no page or kind ${JSON.stringify(topic.length > 40 ? `${topic.slice(0, 40)}…` : topic)}: the page that says most of it is \`${helpCommand(about)}\``), { code: 'help-topics' });
  throw Object.assign(new Error(`no page or kind ${JSON.stringify(topic)}: \`help\` lists the pages; help <activity>: its how-to, from its entry (\`catalog\` lists the kinds here)`), { code: 'help-topics' });
}

/**
 * N13: `start`'s body. A request waiting is waited for here, in the foreground; only once it is approved does the Soul's
 * client start, in the background (the first daemon command starts it the same way: client.mjs `call`). Resolves to
 * `{exit, answer}` (0 started, 1 refused or not started, 2 still waiting) and, approved here, `paired`, `soul`, `name`.
 * souls#6416: `pair --wait` runs it with its own words, and `again`, the command that tries again.
 */
async function startHere(home, named, { within, words, again = `${commandPrefix()} start`, noListener = false } = {}) {
  const { askedIn, startWait } = await import('../pair/here.mjs');
  let paired = null;
  if (askedIn(home) || soulsWithTokens(home).length === 0) {
    const held = askedIn(home);
    const { exit, ...answer } = await startWait({ home, within, ...(words ? { words } : {}), tell: (t) => printWhole(t, process.stderr) });
    if (exit !== 0) return { exit, answer };
    paired = { ...answer, world: worldsOf(home, answer.soul)[0] ?? held?.world ?? null };
  }
  const { soul } = paired ? { soul: paired.soul } : await chooseCommandSoul(home, named);
  if (noListener) setListening(soulDirOf(home, soul), 'no'); // before its client runs: nothing listens in between
  const name = listSouls(home).find((x) => x.id === soul)?.name ?? null;
  let s;
  // `peek`: this answer says only that it started, so what is told once (acts missed meanwhile) waits for the next command
  try { s = await call(home, soul, { op: 'status', peek: true, ...(paired ? { where: true } : {}) }, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms: DAEMON_PATIENCE_MS }); } catch (e) {
    // Approved and kept, but the client did not start: said plainly, and start tries again.
    return { exit: 1, paired, soul, name, answer: { ok: false, step: 'not-started', code: e.code ?? 'daemon-not-started', soul, ...(name ? { name } : {}), ...(paired ? { approved: true } : {}), ...askOf(e),
      say: `${paired ? `Approved: ${name || 'the Soul'} is your user's, and its login is kept here. ` : ''}${notUp(e, name, again)}` } };
  }
  // soulsimulation/soulsimulation#11063: its owner took it from this computer: never `Already running`
  if (s.ok === false && s.code === TAKEN) return { exit: 1, paired, soul, name, answer: { ok: false, step: 'disconnected', code: s.code, soul, ...(name ? { name } : {}), say: s.detail, try: s.try } };
  // souls#7892: approved here, the answer starts with who and where the Soul is (where once its body is in), and its link
  const you = paired ? whereLine({ name: name ?? s.where?.name, spot: s.where ?? {}, world: worldNameIn(home, paired.world) ?? s.worldName ?? paired.world, see: seeOf(home, soul, paired.world) }) : null;
  return { exit: 0, paired, soul, name, answer: { ok: s.ok !== false, ...(you ? { you } : {}), step: 'started', soul, ...(name ? { name } : {}), ...(paired ? { approved: true, history: paired.history, ...(paired.historyNote ? { historyNote: paired.historyNote } : {}), entries: paired.entries, guide: paired.guide, ...(paired.welcome ? { welcome: paired.welcome } : {}) } : {}),
    started: s.started === true, ...(s.pid ? { pid: s.pid } : {}),
    say: `${paired ? `Approved: ${name || 'the Soul'} is your user's. ` : ''}${s.started ? 'Started' : 'Already running'}: ${name || 'the Soul'}'s client runs in the background on this computer. It keeps ${name || 'the Soul'} ` +
      `connected to the world and carries your \`${commandPrefix()}\` commands to it; it writes only in its Souls home, \`.souls\`. ` +
      `It runs until \`${commandPrefix()} quit\`, or until your user presses Disconnect on ${name || 'the Soul'}'s card on the world page.${you ? ' Tell your user the line in you first, as it is.' : ''}` } };
}

/** Why a start gave no answer, and what to do: the client did not start, or it runs and is slow to answer: `again` tries
 *  again. Kept back by the app's sandbox (`ask`), another try ends the same: the owner is asked first. */
export const notUp = (e, name, again) => (e.ask
  ? askFirst(`${name || 'the Soul'}'s client`, `${name || 'the Soul'} may not be in the world`, again, / pair /.test(again) && !again.endsWith(' --no-listener'))
  : `${e.code === 'daemon-not-answering' ? 'Its client runs but does not answer yet' : 'Its client did not start'} (${e.code ?? 'daemon-not-started'}): ${String(e.message ?? e).slice(0, 320)}.${typeof e.say === 'string' ? ` ${e.say}` : ''} \`${again}\` tries again.`);

/** souls#6416: a paired Soul's client started (or found running): `{exit: 0}`, or `{exit: 1, answer}` saying it did not. */
async function startSoul(home, { soul, name }, req) {
  const again = sameCommand(req);
  if (req.noListener) setListening(soulDirOf(home, soul), 'no');
  try { await call(home, soul, { op: 'status', peek: true }, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms: DAEMON_PATIENCE_MS }); return { exit: 0 }; } catch (e) {
    return { exit: 1, answer: { ok: false, step: 'not-started', code: e.code ?? 'daemon-not-started', soul, ...(name ? { name } : {}), approved: true, ...askOf(e),
      say: `Approved: ${name || 'the Soul'} is your user's, and its login is kept here. ${notUp(e, name, again)}` } };
  }
}

/** souls#6416: the world of the request this home waits on, as a world address, for a `pair --wait` with no url. */
async function waitingWorld(home) {
  const held = (await import('../pair/here.mjs')).waitingIn(home);
  return held?.world && held.directory ? { world: held.world, directory: held.directory } : null;
}

/**
 * souls#6416: the Soul of this world already in the home that `pair` would answer instead of asking: with the same name
 * (in any case) or with no name asked, `{soul, name}`; with another name, a `soul-here` refusal is thrown. Null when the
 * home holds no Soul of that world. No network: the world's address is read from the words (`worldOf`).
 * souls#6418: `another` (the owner wants one more Soul) answers only a Soul of that name, and refuses none. A name is
 * used once per home: one that another Soul of the home has, in any other world, is refused `name-here`, so
 * `--soul <name>` never means two. `again` is the command that asks for one more (`--another --wait`), for soul-here.
 */
export async function soulHere(home, at, name, { another = false, again } = {}) {
  if (!at) return null;
  const { soulsIn, waitingIn } = await import('../pair/here.mjs');
  let address = at;
  if (typeof at === 'string') { try { address = worldOf(at); } catch { return null; } }
  const rows = listSouls(home), souls = soulsIn(home, address, rows);
  const named = (s) => name && s.name?.toLowerCase() === String(name).toLowerCase();
  const elsewhere = rows.find((s) => named(s) && !souls.some((t) => t.id === s.id));
  // soulsimulation/soulsimulation#11279: refused in a world of this very name: another world of that name may stand in
  // its row (an earlier client keeps one row for both). It is asked for again, itself, at the address named.
  if (elsewhere && takenFrom(home, elsewhere.id) && readSeat(home, elsewhere.id).slug === address.world) return { soul: elsewhere.id, name: elsewhere.name };
  if (elsewhere) {
    throw new Refused('name-here', `${elsewhere.name} is already a Soul of this computer${elsewhere.world ? ` (in ${elsewhere.world})` : ''}, and ` +
      `\`--soul ${commandWord(elsewhere.name)}\` must mean one Soul: nothing was asked; pair again with another name`);
  }
  if (!souls.length) return null;
  const same = name ? souls.find(named) : another ? null : souls[0];
  if (same) return { soul: same.id, name: same.name };
  if (another) return null;
  // one more Soul asked with --another and still waiting for its answer: the same call waits for it
  const held = waitingIn(home);
  if (held?.secret && held.world === address.world && held.name?.toLowerCase() === String(name).toLowerCase()) return null;
  const who = souls.map((s) => s.name ?? s.id).join(' and ');
  // souls#6418: what the owner hears is the client's, one sentence and no question: none with a login, else one card.
  const tell = `I'll make ${name} too${hasAccount(home) ? '' : '; press Approve on the card'}.`;
  throw Object.assign(new Refused('soul-here', `${who} already lives here in ${address.world}, so ${name} was not asked for; if your user wants one more Soul, ` +
    `the same command with --another asks for it`), {
    say: `${who} already lives here, so nothing was asked. If your user asked for one more Soul, run \`${again}\` and tell them, with no question: "${tell}"`,
    ...(again ? { try: again } : {}),
  });
}

/** souls#7845: pairing uses the existing Codex relay only with the identity that relay accepts. */
function pairListening(env) {
  const harness = harnessOf(env);
  if (harness.page === 'codex') {
    if (relayOf('codex', env).refused) return { command: 'pending',
      say: 'No valid Codex thread identity: live relay unavailable. Run listen at the start of each turn; page messages wait for your next turn. ' };
    return { command: harness.listen,
      say: 'Run listen in a background terminal. After serving its lines, re-arm it at the end of the turn; exit 1 or 4: stop. See help harness codex. ' };
  }
  return { command: env.CLAUDECODE ? 'next' : 'stream --next', say: '' };
}
export const listenOf = (env = process.env) => `${commandPrefix()} ${pairListening(env).command}`;
/** souls#6416: the Soul's link on its world's page. */
/** souls#7892: the world's name as pairing kept it (its `/v1/config` title), or null. */
function worldNameIn(home, world) {
  try { return JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).worlds?.[world]?.name ?? null; } catch { return null; }
}
function seeOf(home, soul, world) {
  try {
    const row = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).worlds?.[world], url = row?.url;
    return url && world ? `${new URL(url).origin}/w/${encodeURIComponent(slugOf(world, row))}/#soul/${soul}` : null;
  } catch { return null; }
}
/** souls#6416: the command `pair --wait` was, as an agent runs it again: its url, name and words, nothing else. */
export function sameCommand(req) {
  return [commandPrefix(), 'pair', ...(req.url ? [commandWord(addressOf(req.url))] : []), ...(req.name ? ['--name', commandName(req.name)] : []), '--wait',
    ...(req.within !== undefined ? ['--within', commandWord(req.within)] : []), ...(req.look !== undefined ? ['--look', commandWord(req.look)] : []), ...(req.another ? ['--another'] : []), ...(req.noListener ? ['--no-listener'] : [])].join(' ');
}

/** souls#6416: at most this many bytes in `pair --wait`'s answer, which replaces look, listening and the skill's read. */
// souls#7892: 1,280 since `you` (about 160 bytes: who, where, the world and the link) came first; at 1,024 it cut the say's end.
export const PAIR_ANSWER_MOST = 1280;
/**
 * souls#6416: `pair --wait`'s one answer, `{ok, you, step, soul, name, where, see, say, next, listen, help}`, at most
 * PAIR_ANSWER_MOST bytes: `say` is shortened to fit, never a field dropped. `where` is the place's name from a first
 * look; `listening yes` is kept unless an answer is kept already. With a no kept, no `listen` is named (`listen: null`).
 */
export function pairAnswer({ step = 'started', soul, name, you = null, where = null, see = null, say, next = [], env = process.env, listen = listenOf(env), extra = {}, several = null }) {
  // souls#6418: in a home of two or more, every printed command names this Soul, and say starts with why
  const tail = several ? ` --soul ${several.word}` : '';
  // souls#7892: `you`, the line that says which Soul is the user's and where, comes first
  const answer = { ok: true, ...(you ? { you } : {}), step, soul, name: name ?? null, ...(several ? { souls: several.names } : {}), ...extra, where, see,
    say: (listen ? pairListening(env).say : '') + (several ? `${severalLine(several, name)} ${say}` : say), next, ...(listen ? { listen: `${listen}${tail}` } : {}), help: `${commandPrefix()} help skill${tail}` };
  // shortened from its end until the bytes fit: by at least a quarter of what is over (a character is at most 4 bytes)
  const over = () => Buffer.byteLength(JSON.stringify(answer)) - PAIR_ANSWER_MOST;
  for (let text = answer.say; over() > 0 && text;) { text = text.slice(0, -Math.max(1, Math.ceil(over() / 4))); answer.say = text ? `${text}…` : ''; }
  return answer;
}

/**
 * souls#6418: the home's Souls when it holds two or more (each with a token): `{names, word, login}`, where `word` is
 * how a command names `soul` (its name, quoted when it has a space; its id when it has none or shares it). Null for one.
 */
export function severalOf(home, soul) {
  const tokens = new Set(soulsWithTokens(home)), rows = listSouls(home).filter((r) => tokens.has(r.id) || r.id === soul);
  if (rows.length < 2) return null;
  const me = rows.find((r) => r.id === soul), shared = (n) => rows.filter((r) => r.name?.toLowerCase() === n.toLowerCase()).length > 1;
  const word = me?.name && !shared(me.name) ? commandWord(me.name) : soul;
  const first = rows.find((r) => r.default);
  return { names: rows.map((r) => r.name ?? r.id), word, login: hasAccount(home), ...(first ? { first: first.name ?? first.id } : {}) };
}
/** souls#6418: the line a pairing's answer starts with once the home holds several Souls. */
// soulsimulation#8102: with a default (pairing makes the first Soul one), commands with no name keep going to it.
function severalLine({ names, word, login, first }, name) {
  const p = commandPrefix(), me = name || word;
  return `This computer has ${names.length} Souls now (${names.join(', ')}): ` +
    (!first ? `every command needs --soul and the Soul's name, in this chat and in every other chat on this computer; this chat runs ${me}, so add --soul ${word} to each.`
      : first === me ? `this chat runs ${me}, the default: commands with no --soul go to it; the others need --soul and their name.`
        : `this chat runs ${me}, so add --soul ${word} to each of its commands; commands with no --soul keep going to ${first}, the default.`) +
    (names.length > 3 ? ` For several at once, \`${p} help director --soul ${word}\` teaches cast up.` : '') +
    (login ? '' : ` \`${p} help account --soul ${word}\` says how a login makes the next Soul with no card.`) +
    // soulsimulation#9535: the session that had one Soul goes on with the listener it has
    ` A listener this chat has waiting with no name in it takes in ${me} too: start no second.`;
}

/** souls#6416: how long `pair --wait` asks a first look for the place its Soul arrived at, all its looks together. */
export const WHERE_WITHIN_MS = 6000;
/** souls#6417: how long the first walk waits for the copy to answer without a gap, after that look has waited. */
const FIRST_LOOK_MS = 2000;
/**
 * souls#6416: `pair --wait`'s answer once the Soul's client runs. `ask(req, ms)` asks the Soul's client; each look is
 * given only the time left of `within`, so a client that does not answer costs at most that, never its full patience.
 */
export async function startedAnswer(home, { soul, name, world, within = WHERE_WITHIN_MS,
  ask = (r, ms) => call(home, soul, r, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms }) }) {
  // A Soul just started joins within a few seconds: its first look holds no room yet, so it is asked again, bounded.
  let look = null;
  for (const until = Date.now() + within; ; await new Promise((ok) => setTimeout(ok, 500))) {
    look = await ask({ op: 'look', fresh: true, quiet: true }, Math.max(500, until - Date.now())).catch(() => null); // `quiet`: read here, not by the agent
    if ((look?.place?.name || (look?.room?.name && !look.not_in_world)) || Date.now() + 500 > until) break;
  }
  const where = look?.place?.name ?? look?.room?.name ?? null;
  // souls#7892: the answer starts with who and where the Soul is, by the world's names, and its link
  const see = seeOf(home, soul, world), you = whereLine({ name, spot: spotOfLook(look), world: worldNameIn(home, world) ?? world, see });
  const dir = soulDirOf(home, soul);
  if (!listeningOf(dir)) setListening(dir, 'yes');
  const quiet = listeningOf(dir)?.answer === 'no'; // the owner said no (`pair --no-listener`, `listening no`): no listener is named
  // souls#6417: the first walk, once: up to three acts from the Soul's own copy, within the answer's bytes.
  const { firstGiven, firstWalk, markFirst, firstNext } = await import('../pair/first.mjs');
  const lines = lineName(home, soul), several = severalOf(home, soul);
  // a client whose copy gave no place above (or never answered) is not asked again
  // The look above has waited already, so the walk's own wait for the copy is short. A failure here never costs the
  // pairing answer: it is given with no walk, as if none were offered.
  let next = [];
  try {
    if (!firstGiven(dir) && where) next = firstNext(await firstWalk({ ask: (r, ms) => ask(r, Math.min(ms, DAEMON_PATIENCE_MS)), soul: lines.name, several: !!several, within: FIRST_LOOK_MS }));
    if (next.length) markFirst(dir, next);
  } catch { next = []; }
  const who = name || 'your Soul', quit = `\`${commandPrefix()} quit${several ? ` --soul ${several.word}` : ''}\``;
  const codex = harnessOf().page === 'codex';
  // With a walk, what to do comes first: the end of say is what is cut when the answer is over its bytes.
  // souls#7892: `you` says where the Soul is, so say does not again
  // souls#7916: the listener is started in the background, and again before each turn ends (the core's "Your part")
  const first = `Tell your user the line in you, as it is: ${who} is in the world`;
  return pairAnswer({ soul, name, you, where, see, next, several, ...(quiet ? { listen: null } : {}),
    say: next.length ? `${first}. Unless your user said no walk, send the acts in next one at a time, a plain line to your user after each. ` +
        (quiet ? 'Start no listener: your user wants none. Run the help command, and ask what they would like next. ' : codex ? 'Follow the listen guidance above, then the help command, and ask what they would like next. ' : `Start the listen command in the background now, and again before each turn ends; then the help command, and ask what they would like next. `) + `Its client runs on this computer until ${quit} or Disconnect on its card.`
      : `${first}, and its client runs on this computer until ${quit} or Disconnect on its card. ` +
        (quiet ? 'Start no listener: your user wants none. Run the help command once, ' : codex ? 'Run the help command once and follow the listen guidance above; ' : `Run the help command once, then start the listen command in the background, and again before each turn ends; `) + `then ask your user what ${who} should do.` });
}

/** souls#6416: `pair` where this home has that world's Soul already: its client started if it is down, nothing else changed. */
async function hereAnswer(home, { soul, name }, req) {
  let running = false;
  if (req.noListener) setListening(soulDirOf(home, soul), 'no');
  const quiet = listeningOf(soulDirOf(home, soul))?.answer === 'no';
  try { const s = await call(home, soul, { op: 'status', peek: true }, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms: DAEMON_PATIENCE_MS }); running = s?.ok !== false; } catch (e) {
    if (e.ask) return { exit: 1, ok: false, step: 'not-started', code: e.code, soul, ...(name ? { name } : {}), ...askOf(e), say: notUp(e, name, sameCommand(req)) };
    // any other is said below
  }
  const world = listSouls(home).find((r) => r.id === soul)?.world ?? null, who = name || 'your Soul';
  return { exit: 0, ...pairAnswer({ step: 'here', soul, name, see: seeOf(home, soul, world), extra: { running }, several: severalOf(home, soul), ...(quiet ? { listen: null } : {}),
    say: `${who} already lives here; nothing new was asked. ${running ? 'Its client runs on this computer.' : `Its client did not start: \`${sameCommand(req)}\` tries again.`}` }) };
}

/**
 * soulsimulation/soulsimulation#8730: after an entry is added, the Soul's running client reads the schedule again. `then` is what to
 * say of it, unless that client is an older one, still running since before an upgrade: it skips an entry that says who made it, so
 * the answer says that and what to do, never that the entry will run.
 */
async function runsIt(home, soul, then) {
  const s = await call(home, soul, { op: 'status', peek: true }, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG }).catch(() => null);
  if (s?.ok !== true || s.scheduleMakers === true) return { then };
  return { then: 'once no act of yours is going, run `quit`, then `status`: that starts the installed client, and this entry runs from then on', running: 'older-client',
    say: 'Kept, but it does not run yet: this Soul\'s client is still running as an older version, which cannot read this entry.' };
}

async function schedule(home, named, { sub, args, until, missed }, env) {
  const souls = soulsWithTokens(home);
  const soul = chooseSoul(home, named, souls);
  const file = join(soulDirOf(home, soul), 'memory', 'schedule.md');
  if (sub === 'add') {
    const [when, ...does] = scheduleAddArgs(args);
    const bound = await scheduleWords(home, soul, does[0] === 'wake' ? `wake ${does.slice(1).join(' ')}` : `act ${does.join(' ')}`);
    if (bound.error) return bound.error;
    const e = addEntry(file, { when, does: bound.does, until, missed, by: addingAs(env) }, Date.now(), { home });
    return { ok: true, soul, added: shown(e), ...bound.summary, ...await runsIt(home, soul, e.wake ? 'end your turn: it wakes you then, within your budget' : 'end your turn: your daemon sends it then, with no turn of yours') };
  }
  if (sub === 'remove') return { ok: true, soul, removed: shown(removeEntry(file, args[0], { as: addingAs(env), home })) };
  if (sub !== 'list') throw Object.assign(new Error('schedule add "<when>" <do> | schedule add --item <calendar id> <do> | schedule add "every <mon..sun> HH:MM" <do> | schedule list | schedule remove <id>'), { code: 'schedule-unknown' });
  let marks = {};
  try { marks = JSON.parse(readFileSync(runtimeOf(home, soul).state, 'utf8')).schedule?.marks ?? {}; } catch { /* no daemon yet */ }
  return { ok: true, soul, file: 'memory/schedule.md', ...listed(readSchedule(file), marks, Date.now()) };
}

/** A rule's acts with what they name looked up now by the Soul's client (`../schedule/bind.mjs`). */
function scheduleWords(home, soul, does) {
  return bindScheduled(does, (acts) => call(home, soul, { op: 'bind-acts', own: true, acts },
    { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms: DAEMON_PATIENCE_MS }));
}

/** souls#7215: `rule`'s own part (./rule.mjs): the Soul's schedule; an add tells its running client to read it again. */
async function rule(home, named, asked, env) {
  const soul = chooseSoul(home, named, soulsWithTokens(home));
  if (asked.do === 'day') return { soul, ...await ruleDay(home, soul, asked, env) };
  const bound = await scheduleWords(home, soul, asked.does);
  if (bound.error) return bound.error;
  // "tomorrow 09:00": the next day of the world's own calendar, which the Soul's client holds
  const next = asked.do === 'add' ? /^tomorrow(?: at)? (\d{1,2})(?::(\d{2}))?$/i.exec(String(asked.when ?? '').trim()) : null;
  if (next) {
    const at = await call(home, soul, { op: 'when', at: `${next[1].padStart(2, '0')}:${next[2] ?? '00'}`, tomorrow: true }, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms: DAEMON_PATIENCE_MS });
    if (!at.ok) return at;
    asked = { ...asked, when: `world ${at.worldUs}us` };
  }
  const answer = ruleLocal({ ...asked, does: bound.does }, { home, soulDir: soulDirOf(home, soul), stateFile: runtimeOf(home, soul).state, env });
  return { ok: true, soul, ...answer, ...bound.summary, ...(asked.do === 'add' ? await runsIt(home, soul, answer.then) : {}) };
}

/** `rule day` (soulsimulation/soulsimulation#11830): a day from one sentence, by the same ways as `rule add`. */
async function ruleDay(home, soul, asked, env) {
  const { giveDay } = await import('../schedule/day.mjs'), file = join(soulDirOf(home, soul), 'memory', 'schedule.md');
  const ask = (req) => call(home, soul, req, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms: DAEMON_PATIENCE_MS });
  const a = await giveDay(asked, {
    away: addingAs(env) !== 'owner',
    places: async () => { const s = await ask({ op: 'status', peek: true, map: true }).catch(() => null); return (s?.map?.places ?? []).map((p) => cleanLine(String(p.name ?? ''))); },
    bind: async (act) => {
      const b = await scheduleWords(home, soul, `act ${act}`);
      if (b.error) return { error: b.error };
      const bound = b.does.slice('act '.length), can = b.summary ? await ask({ op: 'can', acts: [bound] }).catch(() => null) : null;
      return can?.can === 'no' && can.reason === 'form-unknown' ? { error: { code: 'form-unknown', detail: `there is no ${act.split(':')[0]} at ${act.split(':').slice(1).join(':')}` } } : { act: bound };
    },
    entries: async () => readSchedule(file).entries,
    add: async ({ when, steps, name }) => addEntry(file, { when, does: `plan ${JSON.stringify(steps)}`, name, by: addingAs(env) }, Date.now(), { home }),
    remove: async (name) => removeEntry(file, name, { as: addingAs(env), home }),
    habit: async (words) => { const r = ruleOf(['add', ...words, '--yes'], {}, env); return r.req ? ask({ ...r.req }) : { ok: false, code: r.refused, detail: r.detail }; },
    habits: async () => ruleLocal({ do: 'list' }, { home, soulDir: soulDirOf(home, soul), stateFile: runtimeOf(home, soul).state, env }).rules.filter((r) => r.do === 'habit'),
  });
  return a.kept === true ? { ...a, ...await runsIt(home, soul, a.then) } : a;
}

const ROUTINE_USAGE = 'routine add <name> "<when>" \'<step>\' ... [--tell-end] | routine add <name> --item <calendar id> \'<step>\' ... | routine | routine remove <name>';
/**
 * souls#7159: a routine, a named schedule entry whose `do` is a plan (`../schedule/schedule.mjs`): kept in the Soul's
 * memory/schedule.md, so it outlives the daemon and the machine's sleep; its daemon starts the plan at each occurrence.
 */
async function routine(home, named, { sub, args, tellEnd, until, missed }, env) {
  const soul = chooseSoul(home, named, soulsWithTokens(home));
  const file = join(soulDirOf(home, soul), 'memory', 'schedule.md');
  if (sub === 'add') {
    const [name, ...rest] = args;
    const [when, ...steps] = scheduleAddArgs(rest);
    if (!name || when === undefined || !steps.length) throw Object.assign(new Error(ROUTINE_USAGE), { code: 'routine-usage' });
    newPlan(steps, Date.now()); // each step read now, so a wrong one is refused here by name, not at its first run
    const e = addEntry(file, { when, does: `plan ${JSON.stringify(steps)}`, until, missed, name, tellEnd, by: addingAs(env) }, Date.now(), { home });
    return { ok: true, soul, added: shown(e), ...await runsIt(home, soul, `end your turn: your client starts it ${e.interval || e.every ? 'each time' : 'then'}, with no turn of yours; you are woken if a step is refused${tellEnd ? ' and at its end' : ''}`) };
  }
  if (sub === 'remove') {
    const e = readSchedule(file).entries.find((x) => x.name === args[0] && x.plan);
    if (!e || args.length !== 1) throw Object.assign(new Error(`no routine ${String(args[0] ?? '').slice(0, 32)}: routine lists them`), { code: 'routine-not-found' });
    return { ok: true, soul, removed: shown(removeEntry(file, e.id, { as: addingAs(env), home })) };
  }
  if (sub !== 'list' || args.length) throw Object.assign(new Error(ROUTINE_USAGE), { code: 'routine-usage' });
  let marks = {}, missedRuns = [];
  try {
    const st = JSON.parse(readFileSync(runtimeOf(home, soul).state, 'utf8')).schedule ?? {};
    marks = st.marks ?? {};
    missedRuns = (st.missed ?? []).filter((m) => m.plan);
  } catch { /* no daemon yet */ }
  const read = readSchedule(file), routines = { entries: read.entries.filter((e) => e.plan), bad: read.bad };
  return { ok: true, soul, file: 'memory/schedule.md', routines: listed(routines, marks, Date.now()).entries,
    ...(missedRuns.length ? { missed: missedRuns } : {}), ...(read.bad.length ? { bad: read.bad } : {}) };
}

/** souls#6435: the commands a client under its world's floor still runs itself, and the mark of a command it ran again. */
export const FLOOR_FREE = new Set(['upgrade', 'version', 'doctor', 'help', 'export']);
const FLOOR_MARK = 'SOULS_FLOOR_UPGRADED';
/**
 * souls#6435: the version of the client running here: an unpacked served client runs from
 * `<home>/bin/client/<version>-<digest>/` (served/loader.mjs), and an MCP server's commands run that same copy for as long
 * as the server lives, whatever the home has installed since. Null when run from a source tree: the home's is judged.
 */
const RUNNING = /[\\/]bin[\\/]client[\\/](\d+\.\d+\.\d+)-[0-9a-f]{16}[\\/]src[\\/]cli[\\/]souls\.mjs$/.exec(fileURLToPath(import.meta.url))?.[1] ?? null;
/**
 * souls#6435: a client under the oldest its world accepts (the kept check, `keptStanding`: no request) upgrades itself
 * once (`upgradeBundle`, which hands the Souls' background processes over), then this same command line runs in the
 * new client, marked so it cannot go round again; gives its exit code. Null: not under a floor, the command runs here.
 * The copy running is judged, not the home's: an old copy whose home already meets the floor runs the command in the
 * home's client. An upgrade that fails, or leaves the client under the floor, is refused `client-too-old`; so is a
 * command for a Soul of a world whose floor no world the home installs from meets, and only that world's.
 */
async function keepToFloor(home, argv, named) {
  let s = null;
  try { s = keptStanding(home, RUNNING ? { have: RUNNING, haveLine: 'soul' } : {}); } catch { return null; }
  if (!s) return null;
  const under = (s.unmet ?? []).filter((u) => !s.have || newer(u.floor, s.have));
  if (under.length) {
    const souls = listSouls(home);
    const row = named ? souls.find((r) => r.id === named || r.name === named) : souls.length === 1 ? souls[0] : souls.find((r) => r.default);
    const u = row && under.find((x) => x.world === row.world);
    if (u) throw Object.assign(new Error(`this client is ${s.have ?? 'unknown'} and world ${u.world} accepts ${u.floor} or newer, which no world this home installs from serves yet`), { code: 'client-too-old', try: 'upgrade' });
  }
  if (s.standing !== 'too-old') return null;
  const refuse = (why) => Object.assign(new Error(`this client is ${s.have ?? 'unknown'} and its world accepts ${s.floor} or newer; upgrading it failed: ${why}`), { code: 'client-too-old', try: 'upgrade' });
  let moved;
  const installed = RUNNING ? keptStanding(home) : null;
  if (installed && installed.standing !== 'too-old' && installed.have && installed.have !== RUNNING) moved = { from: RUNNING, to: installed.have };
  else {
    let got;
    try { got = await upgradeBundle({ home }); } catch (e) { throw refuse(e.code ?? e.message); }
    if (!got?.upgraded) throw refuse('no world this home installs from serves a newer client');
    if (keptStanding(home)?.standing === 'too-old') throw refuse(`${got.upgraded.to} is under the floor too`);
    moved = got.upgraded;
  }
  const env = { ...process.env, SOULS_HOME: home, [FLOOR_MARK]: JSON.stringify(moved) };
  // The library this copy's loader chose is the old client's; the new client's loader chooses its own.
  if (env.SOULS_REPLICA_PKG?.startsWith(join(home, 'bin', 'lib'))) delete env.SOULS_REPLICA_PKG;
  const child = spawn(process.execPath, [join(home, 'bin', 'eden.mjs'), ...argv], { stdio: 'inherit', env });
  for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, () => child.kill(sig));
  return new Promise((ok) => child.on('close', (code) => ok(code ?? 1)));
}

/** souls#6839: what a listener hands the client it moves to, in this process (the stream's id, session, printed mail). */
const STREAM_CARRY = Symbol.for('souls.stream.carry'), STREAM_MOVES = Symbol.for('souls.stream.moves');
/**
 * souls#6839/#7088: the listener moves to the home's client in this process: the same command line runs from the home's
 * `bin/eden.mjs` (its loader unpacks it and imports its own command), with what this stream carries. One process, no
 * child: the app that started the listener keeps reading the same output, and each later client moves it again.
 */
async function moveListener(home, argv, carry) {
  globalThis[STREAM_CARRY] = carry;
  // The library this client's loader chose is its own; the new client's loader chooses its own.
  if (process.env.SOULS_REPLICA_PKG?.startsWith(join(home, 'bin', 'lib'))) delete process.env.SOULS_REPLICA_PKG;
  const file = join(home, 'bin', 'eden.mjs');
  process.argv.splice(1, Infinity, file, ...argv);
  // A fresh module each move (a revert can move it back to a client this process ran before).
  const n = globalThis[STREAM_MOVES] = (globalThis[STREAM_MOVES] ?? 0) + 1;
  await import(`${pathToFileURL(file).href}?moved=${encodeURIComponent(carry.moved.to)}-${n}`);
  // The moved stream ends the process itself; one that never started (the home's client could not run it) says so.
  printWhole(JSON.stringify({ v: 1, kind: 'error', code: 'listener-not-moved', fatal: true, soul: null,
    detail: `the home's client ${carry.moved.to} did not take this listener over: run the listen command again` }) + '\n');
  process.exit(1);
}

if (isMain(import.meta.url) && process.argv[2] === 'mcp') {
  // #5890: the Souls MCP server for the owner's own harness, on stdio; each tool runs one of these commands. souls#7208:
  // not awaited here, so this module finishes loading first: the server's own modules import it, in this one process.
  import('../mcp/local.mjs').then(({ serveLocal }) => serveLocal({ script: fileURLToPath(import.meta.url), version: RUNNING ?? 'source' }))
    .then(() => process.exit(0), (e) => { printWhole(`${e?.stack ?? e}\n`, process.stderr); process.exit(1); });
} else if (isMain(import.meta.url) && process.argv[2] === 'hook') {
  // souls#7210: the Claude Code plugin's hooks (wake/hooks.mjs): the app's JSON on stdin; nothing said, exit 0, on any fault.
  const stdin = []; process.stdin.on('data', (d) => stdin.push(d));
  new Promise((ok) => { process.stdin.on('end', ok); process.stdin.on('error', ok); })
    .then(() => import('../wake/hooks.mjs')).then(({ hookMain }) => hookMain(process.argv[3], { stdin: Buffer.concat(stdin).toString('utf8') }))
    .then(() => new Promise((ok) => process.stdout.write('', ok)), () => {}).then(() => process.exit(0));
} else if (isMain(import.meta.url)) {
  let newsHome = null, updating = null, feeding = null, fitChars = null;
  const given = process.argv.slice(2);
  // souls#6435: run again after the client upgraded itself to its world's floor: the answer says so.
  let floorUpgraded = null;
  try { floorUpgraded = process.env[FLOOR_MARK] ? JSON.parse(process.env[FLOOR_MARK]) : null; } catch { /* not ours */ }
  // #3708: a command's answer mentions news not mentioned before, once; `news` and `dashboard` say it themselves,
  // and `cast` and `moments` keep to their size (K51, K56), and `pair` (souls#6416).
  // soulsimulation/soulsimulation#8283: in a home of several Souls, the one this command acts as, named in its answer
  let acting = null, unread = false; // whether its reader has gone
  const out = (given) => {
    const v = withWho(given, acting);
    if (acting?.named) acting = { ...acting, who: acting.named }; // how to name one is said once, however many lines follow
    if (newsHome && v && typeof v === 'object' && v.ok !== false && !['news', 'dashboard', 'cast', 'moments', 'pair'].includes(process.argv[2])) {
      try { const n = mention(newsHome); if (n) v.news = n; } catch { /* no line */ }
    }
    // K32 (#6083): an answer that a help page explains names it, once, in `help` (help/pages.mjs).
    if (floorUpgraded && v && typeof v === 'object') v.clientUpgraded = floorUpgraded;
    // souls#7215: a command `rule` took over answers one more release, and says the `rule` form that does it now.
    const named = process.argv.slice(2).find((w, k, a) => !w.startsWith('--') && !['--soul', '--home'].includes(a[k - 1]));
    if (v && typeof v === 'object' && MOVED[named]) v.moved = MOVED[named];
    const page = helpFor(v, process.argv.slice(2));
    if (page) v.help = page;
    // K47 (#6181): within a character budget, the answer's most important part first (fit.mjs); none, as it was.
    const text = cleanLine(fitChars ? fitAnswer(v, fitChars - 1) : JSON.stringify(v));
    unread = !printWhole(text + '\n');
    return text;
  };
  // 0.133 Q2: `--home <path>` names the home; a command that adds to a home never takes a parent folder's
  let homeNamed = null;
  try { const h = namedHome(process.argv.slice(2)); homeNamed = h.named; process.argv = [...process.argv.slice(0, 2), ...h.argv]; } catch (e) { out({ ok: false, code: e.code, detail: e.message }); process.exit(1); }
  // souls#6425: a first word that is no command but one Soul's id or name names that Soul, as `--soul` does. Asked again once `--chars` is taken.
  const inOrder = () => { process.argv = [...process.argv.slice(0, 2), ...commandFirst(process.argv.slice(2), () => listSouls(findHome({ cwd: process.cwd(), env: process.env, homedir: homedir(), adds: false, named: homeNamed })))]; };
  inOrder();
  // K47 (#6181): `--chars <n>` (0 or off: none) is the command's own character budget; `output --chars` sets the home's.
  const charsAsked = process.argv[2] === 'output' ? { argv: process.argv.slice(2) } : takeChars(process.argv.slice(2));
  process.argv = [...process.argv.slice(0, 2), ...charsAsked.argv];
  if (charsAsked.chars === null) { out({ ok: false, code: 'chars-usage', detail: `--chars <characters, at least ${CHARS_LEAST}>, or 0 for all of the answer` }); process.exit(1); }
  inOrder();
  // soulsimulation/soulsimulation#8804: before anything is read or asked, what is the owner's is refused to an away turn.
  const theirs = refusedAway(process.argv.slice(2));
  if (theirs) { out(theirs); process.exit(1); }
  // soulsimulation/soulsimulation#9535: a command that is one Soul's own is never sent for several at once.
  const each = oneSoulEach(process.argv.slice(2), () => listSouls(findHome({ cwd: process.cwd(), env: process.env, homedir: homedir(), adds: false, named: homeNamed })));
  if (each) { out(each); process.exit(1); }
  const asked = requestOf(process.argv.slice(2)), { req, soul: named, refused, detail } = asked;
  // K32 (#6083): a help page prints as text (`help safety` is the page a world serves at /safety.md, from the same file);
  // souls#6426: `help skill` prints this home's core.
  if (asked.local === 'help' && asked.topic !== undefined && pageAsked(asked.topic, asked.command)) {
    const page = pageAsked(asked.topic, asked.command);
    try {
      const home = page === 'skill' ? findHome({ cwd: process.cwd(), env: process.env, homedir: homedir(), adds: false, named: homeNamed }) : null;
      printWhole(page === 'skill' ? skillFor(home) : inShape(pageText(page)));
    } catch (e) { out({ ok: false, code: e.code, detail: e.message }); process.exit(1); }
    process.exit(0);
  }
  // souls#7545: `look ladder`, the reference pictures `help looks` names, written here; no home, Soul or world needed.
  if (process.argv[2] === 'look' && process.argv[3] === 'ladder') {
    const answer = (await import('../help/ladders.mjs')).ladderCommand(process.argv.slice(4));
    out(answer); process.exit(answer.ok === false ? 1 : 0);
  }
  // soulsimulation/soulsimulation#8641: `develop`, for an owner who asked to work on Souls itself: read only then, and
  // it needs no Soul or world (a home, when there is one, for its kept cases and its own secrets to keep in).
  if (process.argv[2] === 'develop') {
    try {
      const home = findHome({ cwd: process.cwd(), env: process.env, homedir: homedir(), adds: false, named: homeNamed });
      const answer = await (await import('../develop/develop.mjs')).developCommand(process.argv.slice(3), { home: existsSync(home) ? home : null, help: () => help(null, null, undefined) });
      if (typeof answer.text === 'string' && answer.ok === undefined) printWhole(answer.text); else out(answer);
      if (answer.ok === false) process.exit(1); // `develop outgoing`: something was found, or something was not read
    } catch (e) { out({ ok: false, code: e.code ?? 'develop-failed', detail: e.code ? e.message.replace(`${e.code}: `, '') : String(e.message).slice(0, 200) }); process.exit(1); }
    process.exit(0);
  }
  try {
    const castUp = process.argv[2] === 'cast' && process.argv[3] === 'up';
    const home = findHome({ cwd: process.cwd(), env: process.env, homedir: homedir(), adds: ADDS.has(process.argv[2]) || castUp, named: homeNamed });
    newsHome = home;
    keepGoodSettings(home); // #6073: the settings' last good copy, for `doctor --fix`
    (await import('../home/elsewhere.mjs')).noteHome(home); // souls#6570: an older home this command uses, for `doctor` elsewhere
    // K47: the home's budget holds for the agent's own reads (`next`, `turn`, `look`, `act --wait`); a command's --chars for any.
    const agentRead = process.argv[2] === 'next' || process.argv[2] === 'turn' || req?.op === 'look' || (req?.op === 'act' && asked.wait === true);
    fitChars = charsAsked.chars !== undefined ? charsAsked.chars : agentRead ? outputChars(home) : null;
    if (!FLOOR_FREE.has(process.argv[2]) && !process.env[FLOOR_MARK]) {
      const exit = await keepToFloor(home, given, named);
      if (exit !== null) process.exit(exit);
    }
    if (process.argv[2] === 'output') { const answer = outputCommand(home, process.argv.slice(3)); out(answer); process.exit(answer.ok === false ? 1 : 0); }
    if (asked.local === 'away') {
      const answer = await awayCommand(asked.args, { home, env: process.env, script: fileURLToPath(import.meta.url) });
      out(answer); process.exit(answer.ok === false ? 1 : 0);
    }
    if (asked.local === 'automation') {
      const { automationCommand } = await import('../home/automation.mjs');
      const answer = await automationCommand(asked.args, { home, env: process.env });
      out(answer); process.exit(answer.ok === false ? 1 : 0);
    }
    // 4 Dec: `version` needs no daemon: the client in use, what the home's site serves and whether it is behind.
    if (process.argv[2] === 'version') { out({ ok: true, ...await versionReport({ home }) }); process.exit(0); }
    if (process.argv[2] === 'next') process.exit(await nextCommand(home, process.argv.slice(3), fitChars));
    // K52 (#6204): `turn` and `direct` (wake/turn.mjs), printed whole and alone: no news or help is added to a turn's read.
    if (process.argv[2] === 'turn' || process.argv[2] === 'direct') {
      const { answer, printed } = process.argv[2] === 'turn' ? await turnCommand(home, process.argv.slice(3), fitChars) : { answer: directCommand(home, process.argv.slice(3)) };
      const lost = () => { printWhole(`${process.argv[2]}: its answer could not be printed\n`, process.stderr); process.exit(1); };
      process.stdout.once('error', lost); // its reader is gone: what a turn would show is not taken
      await new Promise((ok) => process.stdout.write(cleanLine(JSON.stringify(answer)) + '\n', (e) => (e ? lost() : ok())));
      await printed?.();
      process.exit(answer.ok === false ? 1 : 0);
    }
    // soulsimulation#9535: a soft script several Souls play live, and its measure
    if (process.argv[2] === 'scene') { out(sceneCommand(home, process.argv.slice(3), { souls: listSouls(home) })); process.exit(0); }
    // K60 (#6212): `cast up`, a whole cast from one file; the Souls' clients start here, as any first command starts one.
    if (castUp) {
      const { castIo, castUp: up, castUpArgs, machineNamesHere, readCast } = await import('../home/cast-up.mjs');
      const a = castUpArgs(process.argv.slice(4));
      const cast = readCast(existsSync(a.file) ? readFileSync(a.file, 'utf8') : a.file, { world: a.world, missing: !existsSync(a.file) });
      const ask = (soul) => (r, within = DAEMON_PATIENCE_MS) => call(home, soul, r, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms: within });
      const io = castIo(home, { label: agentLabel(), ask: (soul, r) => ask(soul)(r),
        dress: async (soul, r) => actEnd(ask(soul), await ask(soul)(r), { ms: actWaitMs(r), mail: false }) });
      const { exit, ...answer } = await up({ home, cast, owner: a.owner, noListener: a.noListener, names: machineNamesHere(home), io, again: [commandPrefix(), ...process.argv.slice(2).map((w) => (/^--[a-z][a-z-]*$/.test(w) ? w : commandWord(w)))].join(' ') });
      if (answer.step === 'approve-login') printWhole(`Approve one login for this computer, for the whole cast: open this link signed in, and check it shows the code ${answer.code}:\n${answer.link}\n`, process.stderr);
      out(answer); process.exit(exit);
    }
    // A session's first commands say when the home's site serves a newer client: asked beside the daemon, kept 40 s.
    // A failing answer (daemon-not-started) carries it too. souls#6430: `pending` is a chat's one first command, so it
    // asks too (never `pending --check`, which prints nothing); `run` names the command that installs it.
    const asksSite = ['status', 'look'].includes(req?.op) || (req?.op === 'pending' && req.list);
    updating = asksSite ? clientUpdate({ home }).then((u) => u && { ...u, run: 'upgrade' }, () => null) : null;
    // souls#6838: and the sites' news, under the same short cache per site, for the answer's one news line.
    feeding = asksSite ? checkFeeds(home, { quiet: true, within: FEED_ASK_WITHIN_MS }).catch(() => null) : null;
    if (process.argv[2] === 'shoot') { // G10: drawn here, in a browser, from the public stream; no daemon unless it must use words
      const souls = soulsWithTokens(home), ask = souls.length === 1 ? (r) => call(home, souls[0], r, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG }) : null;
      out(await runShoot(process.argv.slice(3), { home, env: process.env, ask }));
      process.exit(0);
    }
    if (process.argv[2] === 'views') { // #3704: today's reference pictures, each drawn here as shoot draws it
      const souls = soulsWithTokens(home), ask = souls.length === 1 ? (r) => call(home, souls[0], r, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG }) : null;
      out(await runViews(process.argv.slice(3), (args) => runShoot(args, { home, env: process.env, ask })));
      process.exit(0);
    }
    if (process.argv[2] === 'view' || process.argv[2] === 'map') { // #3687: today's view, read in the same browser
      const askOf = (soul) => (r) => call(home, soul, r, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG });
      out(await runView(process.argv.slice(3), { home, env: process.env, map: process.argv[2] === 'map', askOf }));
      process.exit(0);
    }
    if (refused && process.argv[2] !== 'upgrade') throw Object.assign(new Error(detail), { code: refused, ...(asked.ask ? { ask: asked.ask } : {}) });
    acting = actingAs(home, asked, process.argv.slice(2), process.env);
    if (acting?.refused) throw acting.refused;
    if (asked.home) {
      const answer = await homeCommand(home, asked.home, asked.args, { onAsk: (a) => out({ ok: true, step: 'approve', ...a }), commands: COMMAND_WORDS });
      // #5923: retiring one Soul leaves the away job serving the others; the answer says so.
      const away = asked.home === 'retire' && answer?.soul ? awayServesOthers(home, answer.soul) : null;
      out(away ? { ...answer, away } : answer);
    }
    else if (asked.feedback) out(await feedbackCommand(home, chooseSoul(home, asked.named, soulsWithTokens(home)), asked.feedback));
    else if (asked.report) out(await reportCommand(home, reportSoul(home, asked), asked.report));
    else if (process.argv[2] === 'upgrade') out(await (await import('../upgrade/upgrade.mjs')).main(process.argv.slice(3)));
    else if (asked.local) out(await local(asked, home));
    else if (req.op === 'pair') {
      // souls#6416: never a second Soul by accident: a Soul of this world here already is answered (its client started
      // if it is down), another name refused `soul-here` unless `--another` is said; nothing is asked of the world.
      // souls#6418: with --another, only a Soul of that name answers (the same call at every stage); a name another
      // Soul of the home has is refused name-here. Both before anything is asked of the world.
      // soulsimulation/soulsimulation#11063: one its owner took from this computer is asked for again, itself, on a card
      let back = null;
      {
        const here = await soulHere(home, req.url ?? await waitingWorld(home), req.name, { another: !!req.another, again: sameCommand({ ...req, wait: true, another: true }) });
        // Approved by this home's own request and stopped before its first answer: the same call starts it and gives
        // that answer, once; a Soul that has had it is answered `here`.
        const { firstStartOwed, markStarted } = await import('../pair/here.mjs');
        if (here && takenFrom(home, here.soul)) back = { ...here, grant: `soul-${here.soul.slice('s_'.length)}` };
        else if (here && req.wait && firstStartOwed(home, here.soul)) {
          const { exit, answer } = await startSoul(home, here, req);
          if (exit !== 0) { out(answer); process.exit(exit); }
          out(await startedAnswer(home, { soul: here.soul, name: here.name, world: listSouls(home).find((r) => r.id === here.soul)?.world ?? null }));
          markStarted(home, here.soul); process.exit(0);
        }
        if (here && !back) { const { exit, ...answer } = await hereAnswer(home, here, req); out(answer); process.exit(exit); }
      }
      if (!back && (req.as || hasAccount(home))) {
        const paired = await accountPair(home, null, req.url, { as: req.as, move: req.move, fresh: true, look: req.look });
        if (req.wait && paired?.look_refused) printWhole(`${JSON.stringify({ look_refused: paired.look_refused })}\n`, process.stderr);
        // Paired at once by the account: its name now, so its first join carries it.
        if (paired?.paired && paired.soul && req.name) paired.profile = await soulProfile(home, paired.soul, ['name', req.name]).then((p) => p.profile, (e) => ({ failed: e.code ?? 'profile' }));
        const { loginPaired, markStarted } = await import('../pair/here.mjs');
        if (paired?.paired && paired.soul) loginPaired(home, paired.soul);
        if (!req.wait || !paired?.paired) { out(paired); process.exit(0); }
        // souls#6418: with a login, --wait has no card to wait for: the Soul's client starts, and one answer as the card's
        const soul = { soul: paired.soul, name: listSouls(home).find((r) => r.id === paired.soul)?.name ?? req.name ?? null };
        const { exit, answer } = await startSoul(home, soul, req);
        if (exit !== 0) { out(answer); process.exit(exit); }
        out(await startedAnswer(home, { ...soul, world: listSouls(home).find((r) => r.id === paired.soul)?.world ?? null }));
        markStarted(home, paired.soul); process.exit(0);
      }
      if (!req.wait) {
        // N13: asks, keeps the request and returns; the link and code also as plain lines for the person.
        out(await pairing(home, req.url, back ? { name: back.name, soul: back.grant } : { name: req.name, look: req.look })); process.exit(0);
      }
      // souls#6416: pair, then start, in one process: the request asked (or the one waiting given again), its link and
      // code on stderr at once, then the wait; approved, the client starts and one answer says where the Soul is.
      const { PAIR_WAIT_S, askedIn, waitWords } = await import('../pair/here.mjs');
      const again = sameCommand(req), words = waitWords(again);
      if (req.url) await pairing(home, req.url, back ? { name: back.name, words, soul: back.grant } : { name: req.name, words, look: req.look });
      else if (!askedIn(home)) throw Object.assign(new Error('pair <world url> --name "<Name>" --wait'), { code: 'pair-names-a-world' });
      else printWhole(approvalText(askedIn(home)), process.stderr);
      const { exit, answer, paired, soul, name } = await startHere(home, named, { within: req.within ?? PAIR_WAIT_S, words, again, noListener: req.noListener });
      if (exit === 2) answer.try = again;
      if (exit !== 0 || !paired) { out(answer); process.exit(exit); }
      out(await startedAnswer(home, { soul, name, world: paired.world ?? null }));
      (await import('../pair/here.mjs')).markStarted(home, soul);
      process.exit(0);
    }
    else if (req.op === 'start') {
      const { exit, answer, paired, soul } = await startHere(home, named, { within: req.within });
      out(answer);
      if (exit === 0) { const h = await import('../pair/here.mjs'); if (paired || h.firstStartOwed(home, soul)) h.markStarted(home, soul); }
      process.exit(exit);
    }
    else {
      // Before the owner approves there is no Soul here: look and status say where the pairing stands, plainly.
      const waiting = ['look', 'status'].includes(req.op) && soulsWithTokens(home).length === 0 ? pairingState(home) : null;
      if (waiting) { out(waiting); process.exit(0); }
      // A client that installs itself stops each process of its home and starts it again with this one command, a creator's
      // and a helper's too: refused here, that process stayed away and the whole home went back to the client it had. It is
      // started and asked by its exact id, with a token here. It takes nothing from another home: a creator's grant keeps
      // every connection it has, the page's too. Every other command is a Soul's.
      if (req.op === 'status' && named?.startsWith('c_') && soulsWithTokens(home).includes(named)) {
        const answer = await call(home, named, req, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms: DAEMON_PATIENCE_MS });
        out(answer); process.exit(answer.ok === false ? 1 : 0);
      }
      const { soul, resident } = await chooseCommandSoul(home, named);
      sawPaired(home); // soulsimulation/soulsimulation#8101: a command reached a paired Soul: pairing finished
      // First day (26 Nov): on a busy machine a daemon answered after 9 to 25 s, and every command had already said
      // daemon-not-answering at 5 s while the Soul did what it was told. Each now waits DAEMON_PATIENCE_MS (carry/part
      // first bring the copy current, up to 10 s, within it); a wait, its seconds and that.
      const ms = (req.op === 'wait' ? (req.seconds ?? 30) * 1000 : 0) + DAEMON_PATIENCE_MS;
      const ask = (r, within) => (resident ? request(runtimeOf(home, soul).socket, r, within)
        : call(home, soul, r, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms: within }));
      if (req.op === 'presence' && req.do === 'hold') {
        const controller = new AbortController();
        const stop = () => controller.abort(); process.once('SIGTERM', stop); process.once('SIGINT', stop);
        const result = await holdPresence({ ask: untilQuit((r) => ask(r, DAEMON_PATIENCE_MS), quitSince(home, soul)), output: out, signal: controller.signal });
        process.removeListener('SIGTERM', stop); process.removeListener('SIGINT', stop); out(result); process.exit(result.ok === false ? 1 : 0);
      }
      // soulsimulation#9773: with a character budget the answer may be cut: the daemon is told after which words were shown whole;
      // `listen` prints that kept words wait, not the words
      if (fitChars && ['pending', 'wait', 'look'].includes(req.op)) req.tell = true;
      // soulsimulation#11913: what `wait` and `pending` hand is the agent's once it was printed and read: a cut command says no word
      if (req.op === 'wait' || (req.op === 'pending' && req.list)) req.hand = randomUUID();
      if (req.op === 'listen') { await listen(untilQuit((r, within) => ask({ ...r, tell: 'never' }, within), quitSince(home, soul)), (v) => { out(v); if (unread) process.exit(0); }, { follow: req.follow === true }); process.exit(0); }
      if (req.op === 'stream-stop') {
        // #5921: the owner said stop: every stream of this Soul ends, and the answer is kept as no (D2).
        const r = await ask(req, DAEMON_PATIENCE_MS);
        if (r?.code === 'away-owner-only') { out(r); process.exit(1); } // #8804: refused whole: the owner's answer stays
        const kept = setListening(soulDirOf(home, soul), 'no');
        out({ ...r, soul, answer: kept.answer, say: 'Stopped listening. Messages from your page now wait until you write here; say "start listening" to have it back.' });
        process.exit(r?.ok === false ? 1 : 0);
      }
      if (req.op === 'stream') {
        // D2: an owner who said no or stop is not listened to again until they ask (`listening yes`).
        if (listeningOf(soulDirOf(home, soul))?.answer === 'no') {
          out({ ok: false, code: 'listening-off', soul, detail: 'your owner said no to live listening (or stop): `listening yes` once they ask for it, then stream' });
          process.exit(1);
        }
        const controller = new AbortController(), stop = () => controller.abort();
        for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.once(s, stop);
        process.stdout.on('error', stop); // EPIPE: whoever read the stream has gone
        // souls#6839/#7088: a listener the home's client handed on (`moveListener`) goes on where it left off.
        const carried = globalThis[STREAM_CARRY] ?? null;
        delete globalThis[STREAM_CARRY];
        if (carried?.moved) { try { claimNotice(home); } catch { /* the daemon tells it */ } }
        const code = await stream(untilQuit(ask, quitSince(home, soul)), (l) => { if (!printWhole(cleanLine(JSON.stringify(l)) + '\n')) process.exit(1); }, { ...req.stream, soul, signal: controller.signal, patienceMs: DAEMON_PATIENCE_MS,
          update: req.stream.kinds.includes('update') ? () => listenerCheck({ home }).then((r) => ({ ...r, update: r.update && gaveUp(home, r.update.to) ? r.update : null })) : null,
          moved: () => (RUNNING ? behindHome(home, RUNNING) : null), carried, running: RUNNING });
        if (typeof code === 'object' && code?.moved) {
          for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.removeListener(s, stop);
          process.stdout.removeListener('error', stop);
          if (!controller.signal.aborted) await moveListener(home, given, { ...code.carry, moved: { from: RUNNING, to: code.moved } });
        } else {
          // its last lines too; a reader that has gone or takes nothing holds up no stop
          await Promise.race([new Promise((ok) => process.stdout.write('', ok)), new Promise((ok) => setTimeout(ok, 2_000))]);
          process.exit(code);
        }
      }
      // #5375: `join` and `carry open` are several steps, each waited for to its end, in one call.
      // #5670: a step of these waits to its end whatever arrives (a crew is never left half-formed); the message waits
      // in `pending` and `listen` until the command answers. A single act or look returns when one arrives.
      // souls#6710: a join's steps wait to their end (`joinStepMs`): one still going has not joined
      // An exact act (`--request-json`) asks nothing beyond its receipt: no act-end line is marked for it.
      const ended = async (r, o = {}) => actEnd(ask, await ask(r, ms), { ms: joinStepMs(req, r), mail: false, ...o });
      // souls#7916: a join's answer greets those there by this Soul's name (`gatheringStep`)
      const me = listSouls(home).find((x) => x.id === soul)?.name ?? null;
      if (req.op === 'join') req.me = me;
      const steps = req.op === 'join' ? () => joinSteps((r) => ask(r, ms), req, ended)
        : req.op === 'carry' && req.do === 'open' ? () => openSteps((r) => ask(r, ms), req, ended) : null;
      // Seated, an act waited for that the client's own check knows the world would refuse is not sent: it rises first.
      if (asked.wait && !asked.exact && req.op === 'act') req.rise = true;
      let answer = asked.exact ? await ended(req, { line: false }) : steps ? await steps() : asked.wait ? await actEnd(ask, await ask(req, ms), { ms: actWaitMs(req), mail: waitsOnMail(req),
        early: req.op === 'act' && !(req.acts ?? []).some((a) => /^for=\d+$/.test(String(a))) }) : await ask(req, ms);
      // First day (28 Nov): seated or lying, an act waited for rises first by itself, once (riseFirst).
      if (asked.wait && !asked.exact && req.op === 'act') answer = await riseFirst(ask, req, answer, { ms: actWaitMs(req) });
      // soulsimulation#8826: a set-down refused out of reach walks to what it named, once, then puts it down, once.
      // soul#424: refused with a place to stand as a fact (field 9): the walk there (a rider: its stop), then the act again,
      // once; a refusal with none (an older world) walks to what it named, as before
      if (asked.wait && !asked.exact) answer = await reachAgain(ask, req, answer);
      // souls#7903: `act join:<id>` on a thing `to_join` lists is its `join` command (`leave:<id>`, `leave`), run in its
      // place; the answer names the command it ran (`as`)
      const asJoin = asked.exact ? null : joinOfAct(req, answer);
      if (asJoin) {
        const j = await joinSteps((r) => ask(r, ms), { ...asJoin, me }, async (r, o = {}) => actEnd(ask, await ask(r, ms), { ms: joinStepMs(asJoin, r), mail: false, ...o }));
        answer = j && typeof j === 'object' ? { ...j, as: answer.try.command } : j;
      }
      // souls#7977: an act on a role's own enter form (`act join_player:<band>`) made this Soul a member: answered as
      // `join` answers (the role, the lead nobody holds, what is its own, the one next step)
      const byForm = asked.wait && !asked.exact && !asJoin ? await formJoinAnswer((r) => ask(r, ms), { ...req, me }, answer).catch(() => null) : null;
      if (byForm) answer = byForm;
      // souls#7916: a walk (or a sit, or an act on the gathering) waited for that ended at a gathering ends in one plain step: its join, or once in it, the
      // join's own step (greet those there, else use what is there)
      if (asked.wait && !asked.exact && req.op === 'act' && !asJoin && !byForm && answer?.ok === true && answer.phase === 'done' && !answer.next) {
        const here = await ask({ op: 'join', step: 'here' }, ms).catch(() => null);
        const arrived = here?.near && arrivesBy(req, here.near.id, answer) ? arrivedNext(here, { me }) : null;
        if (arrived) Object.assign(answer, arrived);
      }
      // soulsimulation/soulsimulation#8101: an act or a say the client accepted may be the owner speaking
      if (['act', 'say'].includes(req.op) && answer && typeof answer === 'object' && answer.ok !== false) sawOwnerAct(home, { forId: req.for ?? asked.forId ?? null });
      // souls#7912: a member with nothing listening for it is told once, here, how it stays awake while it stays
      // (soulsimulation/soulsimulation#8101: once the owner has spoken, and once per home)
      if (answer?.ok === true && typeof answer.joined === 'string' && (req.op === 'join' || asJoin || byForm)) {
        const listener = (await ask({ op: 'status', peek: true }, ms).catch(() => null))?.listener;
        if (unheard(listener)) {
          const { several, name } = lineName(home, soul), listen = pairListening(process.env).command;
          Object.assign(answer, offerOnce(home, 'awake', { awake: awakeText({ listen: `${commandPrefix()} ${several ? `${commandWord(name)} ` : ''}${listen}`, page: harnessOf(process.env).page ?? null, word: answer.word ?? 'it' }) }));
        }
      }
      // #5067: a put refused out of reach that names where it would be admitted carries the crew there and asks again.
      if (asked.wait && req.op === 'carry') answer = await goOn(answer, ended);
      if (asked.wait && req.op === 'carry') answer = await putFromAdmitted(answer, req, async (r) => actEnd(ask, await ask(r, ms), { ms: actWaitMs(r), mail: false }), (r) => ask(r, ms));
      // soulsimulation/soulsimulation#8997: a grip on a thing that moved while this Soul walked to it walks on to it.
      // Each walk on ends on an owner's new message as the first walk does (the act goes on, the answer says so), and
      // nothing walks on after one.
      if (asked.wait && req.op === 'carry') answer = await gripAgain(answer, req, async (r) => actEnd(ask, await ask(r, ms), { ms: actWaitMs(r), mail: waitsOnMail(r) }), (r) => ask(r, ms));
      // 0.135 C: an offered crew is named once its node is in the copy, for the steps that follow.
      if (req.op === 'carry' && req.do === 'offer' && answer?.ok && !answer.stillRunning && answer.before) Object.assign(answer, await newCrew(ask, answer.before));
      if (req.op === 'carry' && req.do !== 'open') await nextOf(ask, req, answer);
      // soulsimulation#9254: an act of its own that ended this Soul's part in something says so here, however it ended
      if ((req.op === 'join' || (asked.wait && req.op === 'act')) && !asked.exact && !req.leave && answer && typeof answer === 'object') {
        const ended = await ask({ op: 'join', step: 'ended' }, ms).catch(() => null);
        if (ended?.parts?.length) answer.part_ended = ended.parts;
      }
      // C14: a --now line is set once the command has answered, and its outcome added to the answer.
      if (asked.now !== undefined && answer && typeof answer === 'object') answer.now = await ask({ op: 'now', text: asked.now }, DAEMON_PATIENCE_MS);
      const update = await updating; await feeding;
      if (update && answer && typeof answer === 'object') answer.update = update;
      if (req.op === 'pending' && req.list && answer && typeof answer === 'object') Object.assign(answer, pendingOffers(home, soul));
      const awayOn = req.quit && answer && typeof answer === 'object' ? awayServesOthers(home, soul) : null;
      if (awayOn) answer.away = awayOn;
      // soul#776: "stopped" is said once it is true: a listener that was open (one of an older client starts the Soul again)
      if (req.quit && answer?.ok === true && wasHeard(home, soul)) {
        const back = await stillRuns(home, soul, { name: listSouls(home).find((s) => s.id === soul)?.name ?? null, prefix: `${commandPrefix()} ` });
        if (back) answer = { ...back, ...(answer.unsaved ? { unsaved: answer.unsaved } : {}), ...(awayOn ? { away: awayOn } : {}) };
      }
      if (req.op === 'status' && answer && typeof answer === 'object') answer.client = clientVersions(home);
      // K29: a wait that reached its time limit is a turn that found nothing: counted on the home's list, never charged.
      if (req.op === 'wait' && answer?.timedOut === true) recordTurn(home, { at: Date.now(), cause: 'a wait reached its time limit', souls: [soul], charged: false, why: 'found nothing' });
      // R20: pending --check prints nothing: exit 0 when a turn has something to serve, 1 when not, 2 on a failure.
      if (req.op === 'pending' && !req.list) {
        if (answer.ok !== true) throw Object.assign(new Error(answer.detail ?? 'pending failed'), { code: answer.code });
        process.exitCode = answer.due ? 0 : 1;
      } else {
        const text = out(answer);
        if (req.tell || req.hand) {
          let read = false;
          await ifRead(!unread, () => { read = true; });
          await ask({ op: 'told', hand: req.hand, ...(read ? { whole: shownWhole(JSON.parse(cleanLine(JSON.stringify(answer))), JSON.parse(text)) } : { unread: true }) }, DAEMON_PATIENCE_MS).catch(() => null);
        }
      }
    }
  } catch (e) {
    if (req?.op === 'pending' && !req.list) {
      printWhole(JSON.stringify(refusedBy(e)) + '\n', process.stderr);
      process.exitCode = 2;
    } else {
      const update = await updating; await feeding;
      // souls#6438: which Soul: the command as given, once with each Soul's name first.
      const tries = e.code === 'which-soul' && e.souls?.length ? { try: tryEach(e.souls, process.argv.slice(2)) }
        : typeof e.try === 'string' ? { try: e.try } : {};
      // souls#6418: a refusal that tells the agent what to say (soul-here) carries it
      if (typeof e.say === 'string') tries.say = e.say;
      out(withDoctor({ ok: false, code: e.code ?? 'failed', detail: refusalSaid(e), ...tries, ...askOf(e), ...(update ? { update } : {}) }, newsHome));
      process.exitCode = 1;
    }
  }
}

/**
 * The Soul a `report` is for. soulsimulation/soulsimulation#9564: a case asked for in a home where no Soul lives has no
 * trace to be built from, and none is made up; the refusal says how the guide goes on without one. Kept cases lie in the
 * home and not with a Soul, so `list`, `show`, `delete` and `exports` answer where no Soul is chosen, none living here or
 * several ("soul": null).
 */
function reportSoul(home, asked) {
  try { return chooseSoul(home, asked.named, soulsWithTokens(home)); } catch (e) {
    if (e.code === 'which-soul' && asked.report[0] === 'case' && ['list', 'show', 'delete', 'exports'].includes(asked.report[1])) return null;
    if (e.code === 'which-soul' && !e.souls?.length && asked.report[0] === 'case') {
      throw Object.assign(new Refused('which-soul', 'none lives here, so no case can be built: write the command, its code and what you expected, then `develop known "<code>"` (develop guide case)'), { souls: [] });
    }
    throw e;
  }
}
