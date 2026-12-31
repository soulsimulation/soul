// The resident daemon (Engine v2 R6, #2700): one process per Soul on the owner's machine. It holds the Soul's token
// and its copy's cursor, and keeps the gateway's socket (I1) open between model turns, so a harness may close
// between turns and the Soul stays current.
//
// - **Started by the first command** (`client.mjs`), detached in its own session, so it outlives the chat that
//   started it. Its token comes from credentials.json, never from an argument or an environment variable.
// - **One per Soul.** `runtime/daemon.lock` is created exclusively; a second start while the first lives is refused
//   as `daemon-already-running`, naming the Soul and the pid.
// - **Commands on a Unix socket** (`runtime/daemon.sock`), one JSON line each way. No TCP port.
//     {"op":"status"}            where it is: connected, cursor, intents sent and answered, memory, and the world's
//                                clock from its copy (E7b, #3516, `../clock/clock.mjs`): `clock` and `worldUs`, now;
//                                with `"cast":true`, `cast: {place, doing, ageMs}` for `cast` (K51), and no arrival sent
//     {"op":"act","verb":"...","target":"<scope hex>-<counter>"}  builds the next intent (the target optional) and
//                                sends it once (now, or at the next sign-in)
//     {"op":"read"}              gives and clears what happened since the last read (it never wakes the model)
//     {"op":"stop"}              ends the process (the thin command's `quit`); answered once nothing more is written
//     {"op":"query","questions":[..],"budget":n}   #3704: several reads of the copy, each answered in turn (reads.mjs)
//     {"op":"catalog"} | {"op":"context","words":"..","cursor":n}   #3704: the kinds in the copy; its named targets
//     {"op":"batch","reads":[{"op":..},..]}       #3704: several read ops in one call, each answered as alone
//     {"op":"halt","sequence":n}  #3705, the thin command's `stop`: a `souls:cancel` ending this Soul's own act (the
//                                 newest still going, or `sequence`) where it stands
//     {"op":"receipt","sequence":n}   #3705: that intent's receipt, as its answers came (the newest sent by default)
//     {"op":"events","since":n}  #3705: the events numbered after `since`, kept or not yet taken; takes nothing
//   and R7's (#2701), each answer ending with `at` (the copy's version) and `changed` (what changed since the answer
//   before, by name, capped, the rest counted), the copy brought current first (#4700: a Soul's copy a compare confirmed
//   within 1 s, holding its own writes, is current already; a copy nothing confirmed for 3 to 5 s is compared unasked):
//     {"op":"look"}                       the brief (`../brief/brief.mjs`)
//     {"op":"find","words":"..."}         one search over the copy (`../find/find.mjs`)
//     {"op":"resolve","words":"..."}      souls#7175: the find, each answer ready to act on: its place, contents, state and
//                                         acts as commands (`../find/resolve.mjs`), in one call
//     {"op":"act","verbs":["a","b"]}      a ranked list: the first is the act, the rest its fallbacks, each on `target`
//     {"op":"wait","seconds":30}          returns when something addressed to this Soul happened, or at the timeout
//   and C4's (#3368), each sent once as `act` is, its answer arriving as an event (`answer` 1 is a receipt):
//     {"op":"say","words":".."}           words out loud, T8's `{23: words}` in parameter 1 (V1b, #3361); with
//                                         "loud":true a shout, heard farther (C26, #3689); with "to":"<name|id">
//                                         [and "gesture":"<g>"] then the body turns to that Soul, or plays its kind's
//                                         gesture form <g> toward it; an unknown name or gesture sends nothing; the
//                                         answer's `to.heard` says whether that Soul heard it, when the world says
//     {"op":"whisper","to":"<id>","words":".."}  words to one listener's body alone
//     {"op":"lie","this":"<id>"}          lie down on a bed (worldd's bodies, as a sit)
//   and #3604's, sent once as `act` is: E4's set-down of a held thing, `word` one of the placements words (`here`
//   when absent), `anchor` the thing it names, `facing` a node's id or `to_wall`:
//     {"op":"set-down","this":"<id>","word":"here|next_to|on|..","anchor":"<id>","facing":"<id>|to_wall"}
//   and C6's (#3390): once current on each socket it subscribes, over the gateway's view subscription (#3292), to its
//   own body followed, and the world addresses to it each utterance that body hears, with the words it may read. Each
//   is an event `{"kind":"heard","from":"<body id>","name":..,"words":..,"whisper":bool}`: it wakes a `wait`, is in
//   the next `look`'s brief (`heard`, quoted as data), and reaches the reflexes as `souls:said` (`toMe` for a
//   whisper), whose intents are sent once, as `act`'s are. Its own words are not heard back.
//   and R9b's (#3201): the same subscription, at `sampled`, brings the entries of the bodies near it (R4 rule 2). An
//   entry that changes the world brings the copy current by hash (R5's compare and descend, `follow` in `status`'s
//   `follows`), so the copy follows the world between commands; each named event goes to the reflexes (`toMe` when a
//   field names this Soul's body) and to R14's memory feeder (`../memory/feeder.mjs`), as each heard utterance does.
//   An event reaches the reflexes once by its entry's sequence and name, however it arrived and across drops; after a
//   drop the copy is brought current by hash, since the items missed while away are not replayed.
//   and R10's (#2702): every answer carries `age`, and `gap` and `stale` while its copy is not known current, or
//   `unchangedMs` when its world has written nothing for a while (`age.mjs`); each command, send and answer goes into the
//   local trace (`../stats/trace.mjs`), which nothing sends anywhere:
//     {"op":"stats"}                      per achieved intent: commands, bytes printed, first-send result by cause
//   and R13's (#2753), wake rules on R9's events within the owner's budget (`../wake/wake.mjs`), and the owner's
//   messages from the mailbox, which reach `wait` as `mail` events whatever the budget:
//     {"op":"wake","do":"add|remove|budget|list",...}   the wake rules; `wait` hands the queued wakes as `wakes`
//     {"op":"act",...,"for":"<message id>"}           this act serves that message: its outcome closes it
//     {"op":"event","event":{...}}                    an event as R9's matcher takes it, until frames carry them
//     {"op":"pending"}                                R20's (#3328) check for a scheduler: `due` when a message is
//                                                     open or wakes can be handed now; it sends and takes nothing
//     {"op":"pending","list":true}                    C15's (#3685): the open messages, and what arrived since the
//                                                     last read (taken, as `wait 0` takes it), with no wait; then, as `brief`,
//                                                     the brief `look` gives (#3782), so a turn needs no `look` first
//     {"op":"ack","id":"<message id>","reply":"..","close":"done|failed"}   C15's: a reply that answers the message
//                                                     with no act, closing it `done` or `failed`; with no `close`, an
//                                                     interim note to the owner's page, the message left open (#3781)
//   and G11's (#3335), prayers, the mailbox's other direction: a request goes to the gateway as a text frame and the
//   directory's reply comes back on the socket (`n` matches them); an answer to this Soul's prayer arrives as a
//   `prayer-answered` event, which wakes a `wait`, its words quoted as data. A creator's daemon lists and answers:
//     {"op":"pray","words":".."}          a prayer to the world's creator, at most 2,000 characters
//     {"op":"prayers","all":bool}         a Soul's own, waiting or answered; a creator's, waiting first (all: answered too);
//                                         "after":a place an earlier page gave as `more`, to read on
//     {"op":"aside","id":"p_..","aside":bool}  a creator puts a prayer aside without an answer, or back
//     {"op":"answer","id":"p_..","words":".."}   a creator's answer, at most 4,000 characters
//   and C14's (#3684), the Soul's public status line (the former `now`), kept by the directory and shown on the Soul's
//   page and its owner's, set the same way through the gateway:
//     {"op":"now","text":".."}            sets it: one line, at most 140 characters; empty or null clears it. A line
//                                         holding an open owner's message is refused (`now.owner-words`)
//   and E26's (#3329), conversations (`../converse/converse.mjs`): an invitation to this Soul, a decline or lapse of
//   its own offer, or the lapse of one it was asked (with `from` and a `note`), is an event `{"kind":"conversation","what":"invited|declined|lapsed","conversation":"<id>",..}`
//   (0.135: an answer to an offer of another activity goes by that activity's kind and word, `together` and `touch`;
//   each word of an activity this Soul is in, which the world addresses to its members, is `joined`, `started`,
//   `left`, `ended`, `expired` or a carry's `set-down` with its `why`, every Soul by name: `../together/members.mjs`):
//     {"op":"converse","do":"start","with":"<body id>","words":".."}   the offer and the opening line
//     {"op":"converse","do":"accept|decline|leave","conversation":"<id>"} | {"do":"say",...,"words":"..","private"|"aloud":true}
//                                         a turn; either flag is kept for that conversation until the other (#8720),
//                                         and the answer's `said` is `aloud` or `private`
//     {"op":"converse","do":"list"}       the conversations in the copy
//   and #3703's, today's calendar read from the calendar items the world publishes as things (`../schedule/world.mjs`):
//     {"op":"whatson","hours":3}          what is on now or within that many real hours, and who is where
//     {"op":"calendar","do":"list|interest|not-coming|add",...}   the items; interest/not-coming/add send the item's
//                                         show_interest, drop_interest or post form through `act`
//   and R16's (#2817), from the world's public history (`history` in its config) and the Soul's memory, the copy as
//   it is (naming only), so it ends with `at` and not `changed`:
//     {"op":"history","at":"<place>"} | {"thing":"<id>"} | {"soul":"<id or name>"}, "since"/"until": world µs
//   and R8's (#2703), checking with R2's form rules on the copy (`../check/`), kind entries from `<home>/kinds/<world>/`:
//     {"op":"can","intent":{"verb":"..","this":"<id>","form":".."}}   yes, no with the reason, or unknown, and `current`
//       (a move, `<ns>:walk|sit|lie|rise` with `this` and a walk's `point`, is checked with the world's own move
//       check instead, C14 #3442: `moves.mjs`)
//     {"op":"can","acts":["sit:<id>"]}  and  {"op":"act","acts":["sit:<id>","sit:<id>"]}   C10's (#3414): the thin
//       command's words, each candidate on its own target, thing arguments after their act (`actsOf`)
//   and #3686's, today's inspect and object, from the copy as it is and the kind entries in `<home>/kinds/<world>/`
//   (`../check/offers.mjs`), asking the world nothing; an unknown id or offer is refused with `did_you_mean`:
//     {"op":"inspect","this":"<id>"}      what the thing is, its state, and its own offers with their parameters; an
//                                         activity's members and leave, a bay's slots (0.135: the copy brought current)
//     {"op":"object","this":"<id>"}       the same; with "action":"<offer>","args":["<name>=<value>",..] that offer
//                                         goes through `act` (`acts: ["<offer>:<id>", ...args]`)
//   and G7's (#2796), for a world's creator (a `creator-` token), the world's kinds text from `<home>/kinds/<world>.kinds`:
//     {"op":"describe"}                   the copy's nodes (id, kind, parent) and what each kind admits
//     {"op":"space"}                      every node's name, kind, parent, pose and shape (outline, solids, slots,
//                                         scale): what `where`, `clear`, `free` and a words-`look` read (#5006)
//     {"op":"check","ops":[...]}          G1's checks of a batch on the copy as it is: asks the world nothing
//     {"op":"fields","node":"<id>"}       a node's fields as the copy holds them, the zone's root when no node
//                                         (#3701: district plans and build claims are root fields 140 and 141)
//     {"op":"edit","ops":[...]}           the copy brought current, checked, sent as T10's edit intent (G1b) planned at
//                                         its version, and its answer awaited: the ids of the names placed, or the
//                                         refusal and the operation that failed. An op is {op: place, name, kind,
//                                         in, at: [x, y, z] mm, slot, fields}, {op: move, node, at}, {op: set, node,
//                                         field, value} or {op: remove, node}; a kind by its plain name. With "claim":"<claim
//                                         id>" (check too), the batch is sent under that build claim (#3701)
//     {"op":"act","verbs":[{"verb":"..","this":"<id>","form":".."}, "..."]}   each candidate with a form is checked
//       again at send time on a copy brought current; a current `no` drops it; none left is `stopped-locally`, with
//       what changed, and nothing is sent. Unknown, a bare verb or a copy not current never stops a send. The
//       intent's basis is the version the model was last shown, not the send-time version.
//   and R15's (#2757), the Soul's own schedule (`../schedule/schedule.mjs`): the owner's `memory/schedule.md`, read
//   again when it changes and real times checked each second. World times use one deadline from the copy's published
//   mapping/calendar, re-armed after sync or a rate change (R15b); very long timers stay within Node's limit. An entry's
//   acts are checked (R8) and sent with no model turn; a wake goes through R13's budget. A change entry fires on R9's
//   events (the `event` op, and what this Soul hears). Each occurrence is marked on disk with its sequence before
//   it is sent. What was missed while the daemon was off is listed once, in the next answer, as `missed`.
// - **Another client of this Soul** signing in takes the Soul (the last device wins): the gateway closes this socket
//   as `agent.replaced` (4001), and this daemon does not take it back by itself, so two clients do not take the Soul
//   from each other several times a second. Its answers say so (`gap.why` `replaced`, `status`'s `replaced`), a `wait`
//   is woken by a `replaced` event, and its agent's next command (not a wait, a read, a status or a stop) signs it in
//   again. Meanwhile it asks every REPLACED_RETRY_MS (5 min) whether the Soul is free (`?free=1`): the gateway closes
//   that sign-in as `agent.held` while a live socket holds the Soul, and signs it in once none does, so a client left
//   off when the other one went comes back by itself and never takes the Soul from a live one. The two share the
//   world's one numbering of the Soul's intents (#4978): each sign-in's outcome names the newest sequence sent for the
//   Soul, and one that took it from the other numbers after it (`numberAfter`); the other's answers, replayed on a
//   resume, are not taken for its own. An act it held for a sign-in the other then took, or sent after the gateway
//   last read its socket, is refused here as `agent.replaced`; one the gateway reads after is refused there.
// - **Reconnects** with growing, randomised waits (from 100 ms to 5 s) and **resumes** from its cursor (R5 rule 1; the
//   gateway replays what it kept after it, and after the frames it counted as applied at it: `seen`, #3346). A
//   socket not signed in within 5 s is given up and another started; one it gives up after (a sync unanswered and
//   nothing received for 10 s, 60 s on a link found slow) is let go at once, and acts wait for the next sign-in
//   (#4980). One whose frames still arrive while a sync's answer is late is behind, not gone: it stays, says
//   `gap.why` `behind`, and its acts go on it (#4979: on a link slower than the world's speech, reconnecting only fell
//   behind again). Frames heard only in the first second of the sync were already on their way and are no such
//   sign: a network that stalls then is let go 10 s after the last of them, not found slow. One the gateway let go for a full queue is closed as `agent.behind` (1013): it signs in again at
//   once, and answers say `gap.why` `behind` until its copy is current again (#4979). A `wait` under way is told when
//   a signed-in socket is lost (`{"kind":"disconnected","say":..}`, with `"why":"behind"` then) and when the next is
//   current (`{"kind":"reconnected", "gap_ms":..}`), once each a gap (#4977). Every frame is built and read by
//   replica's WASM build (`wire*`).
// - **Holds a copy of its scope** (R5's `sync::Copy`, in WASM memory). On a fresh stream, when the gateway answers
//   `stream.cannot-resume`, or when it holds nothing yet, it compares and descends through the gateway (R5b, #3164),
//   up to SYNC_WINDOW requests in flight (N12), then takes the hashes' version as its cursor and carries on with the stream. It counts as
//   connected, and sends intents, only once its copy is current. K07: the copy is saved in the runtime folder and
//   loaded at start (`saved-copy.mjs`), so a restart compares from what it knew and fetches only what changed.
// - **Each intent is sent at most once**: its sequence is written to disk before it goes out, and nothing resends
//   it. An intent sent and not answered by the next sign-in stays `unanswered` in `status`.
//
//   node src/daemon/daemon.mjs --home <.souls> --soul <id> --pkg <replica wasm-bindgen pkg> [--ready-fd <n>]
//   (--ready-fd: a pipe it writes `ready` to once it listens, then closes: how the command that started it knows)

import { closeSync, existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { createServer } from 'node:net';
import { AsyncLocalStorage } from 'node:async_hooks';
import { lostTo, takeLock } from './take-lock.mjs';
import { Away } from './away.mjs';
import { entriesFrom } from '../brief/laid.mjs';
import { roamsBy } from '../brief/roams.mjs';
import { KeptInbox, lineKey } from './inbox.mjs';
import { createHash, randomBytes } from 'node:crypto';
import { bellOf, bellView } from '../away/bell.mjs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { EXIT_KEPT_FROM, KEPT_FROM, atSocket, clientOf, readSeat, runtimeOf, soulRowsOf } from '../home/home.mjs';
import { IDLE_MS, LEFT_MS, operatorToken, operatorWorldOf } from '../account/operator.mjs';
import { BRIEF_MOST, QUOTED_NOTE, brief, withRoomFor, changedBlock, heldBy, holdingOf as heldIn, inSight, namedAt, titledRows, whereOf } from '../brief/brief.mjs';
import { CREATOR_ITEM, CreatorTold, Explained, Using, changedWith, creatorEvent, readNotice } from './creator-told.mjs';
import { changedBetween, decode, definedKey, forgetTaken, idText, posesOf, rememberRooms, rowsOf, sequenceOf, speedOf, takeRecords } from '../brief/copy.mjs';
import { find, findLimit, fitsBy, keptWorldWords, verbsOf, whenIndexGoes } from '../find/find.mjs';
import { asleepAt, asleepSaid, hourOf, movedAsleepNote, movedAsleepOf, wordsWait } from '../find/asleep.mjs';
import { exactlyNamed } from '../find/exact.mjs';
import { boundReq, idsIn } from '../find/said-id.mjs';
import { aboutOf, splitAbout } from './mail-about.mjs';
import { MEANT_MOST, RESOLVE_LIMIT, RESOLVE_MOST, meantOf, resolved } from '../find/resolve.mjs';
import { meantRows, thereOf, withThere } from '../find/there.mjs';
import { publicNameHydration } from '../find/public-names.mjs';
import { aroundOf, postureSaid, stateDefsOf, stateOf as looksOf, thingContents, thingStateWords } from '../find/state.mjs';
import { achievedOf, causeOf, openTrace } from '../stats/trace.mjs';
import { lineDriver } from '../drive/act.mjs';
import { drivenAt, driveKeeper, drivenWords, rideWatch, roadsOf, standsBy, steerOf } from '../drive/drive.mjs';
import { gapTo, gapToWay, spotIn } from '../drive/spot.mjs';
import { routeOf } from '../drive/route.mjs';
import { letGo, overItem, overLine, stillTold } from './mail-over.mjs';
import { MailTime, OPEN_MOST_S } from './mail-time.mjs';
import { REPLY_AFTER_CLOSE_MS, closesOf, keepEnd, noteReplaced, replyAfterClose, servedEnd } from './served.mjs';
import { STREAM_KINDS, closeRefusedSay, lineOf, listeningOf, mailLine, markNewer, needsTurn, newerActOf, overNote, serveOf, setListening, wakeLine } from './stream-lines.mjs';
import { GATHERING_WAKE_MS, HAND_AGAIN_MS, NextQueue, cutToFit, moveOver, turnOver } from './next-queue.mjs';
import { engineLacks } from './engine-lacks.mjs';
import { Errand } from './errand.mjs';
import { recordTurn, unchargedWhy, readAutomation } from '../wake/turns.mjs';
import { dropUnnamed, receivedParams, unlikeFallbacks } from './ranked.mjs';
import { stats, transcriptOf } from '../stats/stats.mjs';
import { BEHIND_BYTES, FOLLOW_AGAIN_MOST, FOLLOW_AGAIN_MS, FRESH_MS, NO_USE_WAITING, ageOf, behindOf, followsAgain, noCopyWords, oldCopyWords, sealedBy, wallOf } from './age.mjs';
import { moveForm, moveVerdict, onGround, seatedAfter, waitsForRise } from './moves.mjs';
import { getsUp, needsLegs, untilStanding } from './while-rising.mjs';
import { repeats } from './repeats.mjs';
import { restsOn } from './on-top.mjs';
import { BATCH_MOST, BATCH_READS, catalog, context, groundOf, metresFrom, placeOf, query, spotOf } from './reads.mjs';
import { byId } from '../view/where.mjs';
import { browse } from './browse.mjs';
import { climbNamed, nothingToStandOn, placesIn, rowsWithPlaces } from '../view/ways.mjs';
import { mapOf } from '../home/map.mjs';
import { kindsDir } from '../home/kinds-dir.mjs';
import { pageNamesOf, withPageNames } from '../find/page-names.mjs';
import { endMetres, pointCheck, walkEnd } from '../view/at-point.mjs';
import { onOrBeside, placeCheck, standsAt } from '../view/in-place.mjs';
import { BESIDE_M, ShutPlaces } from '../check/shut.mjs';
import { CURRENT_MS, SEEN_HELD, candidateOf, canOf, isCurrent, judge, notLookedUp, sift } from '../check/check.mjs';
import { stoppedWords } from '../check/words.mjs';
import { aboardOf, aboardWords, awayNext, awayToBoard, courseRowOf, courseSpot, nextReturn, offWords, onCourse, stopWalk } from '../check/aboard.mjs';
import { noLineOf, pulledBy, standing } from '../check/no-line.mjs';
import { ORDER_ENDED, STUCK, stuckOf, whyOf } from './stuck.mjs';
import { isMemberWait, keptLeave, leaveStands, MemberWaits, STEP_OUT } from '../carry/leave-waits.mjs';
import { lateFor, loadWaitNote, loadWaitOf, standsOf, stillWaits, stillWhy } from '../carry/load-waits.mjs';
import { makeWayKeeper, makeWayOf, wayWaitsOf } from '../together/make-way.mjs';
import { askOver, askedAsideKeeper, askedAsideOf, asideEndOf } from '../together/asked-aside.mjs';
import { TowardMe } from './toward-me.mjs';
import { GETTING_OFF, GettingUp } from '../check/landing.mjs';
import { ACT_ENDED_ENTRY, afarFor, afarOf, endedAct, satInOf } from './afar.mjs';
import { outSaid, rejoinBusy, rejoinNext } from './rejoin.mjs';
import { lookOf, wornOf, wornRefused } from './worn.mjs';
import { lookOfRow, pageId, wholeLook } from '../home/whole-look.mjs';
import { RESTARTED, boxedFact, restartedOf, restartNote } from './restarted.mjs';
import { confirmedBindings, definedIn, kindsHeld, stateOf } from '../check/state.mjs';
import { definitionsMade, lineageOf, newestOnly } from '../creator/revisions.mjs';
import { activityHelp } from '../help/activity.mjs';
import { folderStamp, keptKinds, keptOne, sameKinds } from '../check/kept.mjs';
import { actWords, drivenOf, nearestOffers, offerNamed } from '../check/offers.mjs';
import { answerOf, CODES as WRONG_FORMS } from '../check/wrong-form.mjs';
import { Habits, habitAct, habitAgain, shownHabit, whoOf } from '../reflex/habit.mjs';
import { Table } from '../reflex/reflex.mjs';
import { STATE_CHANGED, Wakes, addressedWords, ruleMaker, saysName } from '../wake/wake.mjs';
import { soulDirOf } from '../memory/memory.mjs';
import { clockOf, worldNow } from '../clock/clock.mjs';
import { weatherOf, weatherText } from '../clock/weather.mjs';
import { customsOf, customsTeller, customsToCreator } from '../brief/customs.mjs';
import { F_SEAT_COURSES, keepTimers, waitTry, withChanges } from '../check/changes.mjs';
import { stateNeedsOnly } from '../check/state-fix.mjs';
import { anothers, canStart, mayStart, ownerSaid, ownsIt, reachLeftOut } from '../check/who.mjs';
import { isTheMine, ownAnswer, ownAsked } from '../find/whose.mjs';
import { cutShort } from './cut-short.mjs';
import { openCreatorTrace, rowOf } from '../creator/trace.mjs';
import { feederFor } from '../memory/feeder.mjs';
import { ownActEnded } from '../memory/own-act.mjs';
import { NEAR_METRES } from '../soul/memory.mjs';
import { notToBeSaid, saidHint } from '../soul/spoken.mjs';
import { OFFER_EVENTS, offerNote } from '../converse/converse.mjs';
import { holdPast, holdSaid } from '../carry/hold-words.mjs';
import { blockedNext, borrows, crewNeeds, crewWork, crewWorkText, endLeft, isCrew, crewsIn, loadOf, openCrewOffers, placer, workLines } from '../carry/carry.mjs';
import { leadNotes, leadsWatched, ledBy } from '../together/lead-wakes.mjs';
import { topNotes, topOver, topsHeld } from '../together/tops.mjs';
import { gatheringOf, gatheringsOf } from '../together/gathering-wakes.mjs';
import { ActsTold, FloorsRead, MEMBER_EVENTS, UNKNOWN_HERE, activitiesOf, doingLines, floorsOf, idsOf, isHoldWord, memberNotes, moveNotes, nameIn, passesFloor, shownEvent, slotsCard, turnNotes, turnsHeld, withWhom } from '../together/members.mjs';
import { onElsewhere, toldApart } from '../together/gathering.mjs';
import { ANYONE, SAME_TURN, WORLD_RUN_NEXT, allFilled, JOIN_NEAR_M, actsText, movesHeld, roleTurnsHeld, turnPeers, partEndedBy, workWord, worldRunNext, NOBODY_BUILDS, opensBuild, buildAt, busyIn, crewLoad, floorLines, freeText, holdsPlaceAt, leaveStatus, memberNext, openNear, takeDownLine, takesApart, toJoinLines, wantedNear, worldRunIn, worldRunLine, worldRunOf } from '../together/join.mjs';
import { BY_ITSELF, BuildWaits, ownWay, waitLine } from './build-waits.mjs';
import { BuildParts } from './build-parts.mjs';
import { assemblyLook, holderLines, placeLine } from '../together/assembly.mjs';
import { wrongPlace } from '../schedule/bind.mjs';
import { missedInPause, pausedDue } from '../schedule/paused.mjs';
import { doWords, due, makerOf, onEvent as dueOnEvent, overLines, pruneOccurrences, readSchedule, removeEntry, rung, rungBefore, runOver, runsOver, shown as shownEntry } from '../schedule/schedule.mjs';
import { calendarItems, calendarOf, calendarRow, comingWakes, endedAt, eventFacts, eventsEnded, markEnded, eventsSoon, itemStarts, markKey, nextWorldTime, realDeadline, SOON_SHOWN, startsLater, worldDue, worldTimeOf } from '../schedule/world.mjs';
import { rulesIn, rulesLine, rulesNews } from '../soul/world-rules.mjs';
import { occurrenceBlock, planFile } from '../schedule/plan.mjs';
import { planRunner } from '../schedule/plan-run.mjs';
import { flushed } from '../home/flushed.mjs';
import { dueActs, tellAgain } from '../schedule/due-act.mjs';
import { filterAnswer, filterChanged } from '../schedule/filter.mjs';
import { doesAsked, movesOfRole } from '../together/together.mjs';
import { activitiesServed, noReachServed, slidesServed, refreshEntries, refreshKindsText } from '../pair/pair.mjs';
import { reachableEntry, unreachedForms, unreachedOf } from '../check/no-reach.mjs';
import { CHANGED_MEANWHILE, answerParts, holderOf, progressTimes, namedAgain, readableDetail, sentDetail, standTry } from './refusal.mjs';
import { answerStand, receiptStand } from './stand-at.mjs';
import { answerFree, answerMeant, answerNext, answerParted, stepTry } from './next-step.mjs';
import { makeLog } from './log.mjs';
import { makeAppender } from './appender.mjs';
import { encode, recordOf } from '../sync/apply.mjs';
import { Keep } from '../sync/keep.mjs';
import { longDial, reconnectWait } from './reconnect.mjs';
import { fetchFresh, patient } from '../home/fetch.mjs';
import { ARCHIVED, ARCHIVED_ASKED, archivedSay, archivedWait, askAfter, askArchived, askEvery } from './archived.mjs';
import { SURE_MS, clearTaken, noteTaken, takenAnswer, takenFrom } from '../home/taken.mjs';
import { actAsks, NOT_DONE, NOT_DONE_SAID, NOT_KNOWN, notAskedSaid, notKnownSaid, notYetSaid, SAID_WITHIN, underWay } from './act-asks.mjs';
import { ARRIVES_MS, joinStands, sendJoin } from './arrival.mjs';
import { actsOf, carrierParams, intentArgs, notACommand, formHelp, formOf, ID, keyAnswered, keyed, KEYED, keyOk, placesFor, readOnTheCopy, repeatsFor, sendIntent, standsFromSeat, towardOf, bind as bindIntents } from './intents.mjs';
import { creatorOp, EDIT_WITHIN, heldStatus, lastTouched, preloadLand, unreadEdits, worldNowOrReal, bind as bindCreator } from './ops-creator.mjs';
import { onPrayerText, prayerOp, prayerRefused, bind as bindPrayers } from './ops-prayers.mjs';
import { historyAnswer, inspect, oneNamed as nameHeldHere, noneNamed, privateToOther, stateAfter, suggestionFor, thingOf, bind as bindInspect } from './ops-inspect.mjs';
import { calendar, bind as bindCalendar, comingSaid, freshWake, heldInvitation, inviteAnswered, invitesSeen, startsSeen } from './ops-calendar.mjs';
import { converse, followSoul, give, joinActivity, joinsNow, mendCrossings, nearbyGathering, partEndedNow, partsNow, placesNow, rolesNow, spokenOf, bind as bindTogether } from './ops-together.mjs';
import { FOLLOW, followNext, followNotes, followSaid, followsOver } from '../together/follow.mjs';
import { TAKE_WITHIN_MS, holdsBack, MISSED_MS, keptLines, lagging, lineNotes, linesOf, PLACE as LINE_PLACE, TAKE as LINE_TAKE } from '../together/line.mjs';
import { joinSteps } from '../together/join.mjs';
import { actEnd, joinStepMs } from '../cli/act-wait.mjs';
import { requestOf } from '../cli/request.mjs';
import { carry, bind as bindCarry } from './ops-carry.mjs';
import { amountsNow, amountsSaid, movedOf, movesAmount } from '../check/amounts.mjs';
import { ORDER_LASTS_MS, openOrders, ordersKept } from './open-orders.mjs';
import { noneToStop, unsentActs, worldNumbers } from './numbers.mjs';
import { bodyIn, heardTo, intentBehind, intentOf, saidTo, refusedSay, toldOf } from './said-to.mjs';
import { CopySaver, identityOf, loadInto, readSaved, setAside } from './saved-copy.mjs';
import { makeBusy } from './busy.mjs';
import { Handouts, stillAsked } from './handouts.mjs';
import { givesBack, limitHeapGrowth } from './heap.mjs';
import { makeSaver, writeFlushed } from './state-saver.mjs';
import { CHECK_TICK_MS, clientUpdate, clientVersions } from '../upgrade/served.mjs';
import { afterCheck, claimNotice, unclaimNotice } from '../upgrade/auto.mjs';
import { arePlain, cleanLine, cleanText, nameSaid, refusalSaid } from '../soul/clean.mjs';
export { nowLine } from './ops-prayers.mjs';

// gatewayd's `REPLACED`: another client of this Soul signed in, and this socket was let go; or, asked only if free, a
// live socket holds the Soul. While replaced, the daemon asks whether the Soul is free this often.
const REPLACED = 4001;
// The gateway let this socket go for a full queue (#4979): 1013 with the reason `agent.behind`. It signs in again at once.
const BEHIND = 1013, AGENT_BEHIND = 'agent.behind';
const REPLACED_RETRY_MS = Number(process.env.SOULS_REPLACED_RETRY_MS) || 5 * 60_000;
// A socket not signed in by then is given up and another started: one whose upgrade answer was lost can otherwise
// stay connecting for good, firing neither open nor close (seen with Node 22's WebSocket).
const SIGN_IN_WITHIN = 5000;
const EVENTS_KEPT = 1000;

limitHeapGrowth(); // before the copy is read
const arg = (name) => { const k = process.argv.indexOf(name); return k > 0 ? process.argv[k + 1] : undefined; };
const home = arg('--home'), soul = arg('--soul'), pkg = arg('--pkg');
if (!home || !soul || !pkg) {
  process.stderr.write('usage: daemon.mjs --home <.souls> --soul <id> --pkg <replica pkg>\n');
  process.exit(2);
}

const rt = runtimeOf(home, soul);
// Set by `stop` once its last write is done: nothing writes into the Soul's home after it, so `stop`'s answer means
// the home can be removed at once (`souls retire`, a test's teardown). Every writer below checks it.
let ended = false;
// soulsimulation/soulsimulation#8723: the log's and the trace's lines are appended by a thread of their own, so a slow
// disk never holds the beat; an answer goes out once the lines logged before it are written (the server, below).
const appender = makeAppender();
/** Answers waiting for their lines to be written, then sent: a stop sends them before the process ends. */
const sending = new Set();
const logLine = makeLog(rt.log, { appender }); // capped, one older file, a repeated line counted (souls#6351)
const log = (line) => ended || logLine(line);
// soulsimulation/soulsimulation#8391: where the loop is held, by section (`status`'s `busy`).
const busy = makeBusy({ log });

// --- One per Soul ---------------------------------------------------------------------------------------------
const runsAlready = (pid) => {
  process.stderr.write(pid === null ? `daemon-already-running: ${soul}'s lock could not be taken\n` : `daemon-already-running: ${soul} has a daemon, pid ${pid}\n`);
  process.exit(3);
};
{
  const got = takeLock(rt.lock, soul);
  if (got.held !== undefined) runsAlready(got.held);
  if (got.left) log(got.left);
}
// The owner's quit marker ends with this start: Away never starts a quit daemon, so whoever started it is the owner.
rmSync(rt.quit, { force: true });
const releaseLock = () => {
  // What it found is logged where it is not its own lock, removed: a lock was once left after a hand-over on Windows, and nothing said why.
  try {
    const { pid } = JSON.parse(readFileSync(rt.lock, 'utf8'));
    if (pid === process.pid) rmSync(rt.lock); else log(`the lock is process ${pid}'s, not this one's (${process.pid}): left as it is`);
  } catch (e) { log(e.code === 'ENOENT' ? 'the lock was gone before this process ended' : `the lock was not removed: ${e.code ?? e.message}`); }
  rmSync(rt.socket, { force: true });
};

// --- The seat and the library -----------------------------------------------------------------------------------
let seat;
try {
  seat = readSeat(home, soul);
} catch (e) {
  log(`not started: ${e.code ?? e.message}`);
  releaseLock();
  process.exit(4);
}
const wire = await import(pathToFileURL(join(pkg, 'replica.js')).href);
// soul#321: its exports, the WASM memory's size among them (`status`'s `wasmBytes`)
const wasmOf = wire.initSync({ module: readFileSync(join(pkg, 'replica_bg.wasm')) });
// soulsimulation/soulsimulation#10179, #11169: where a thing the world itself moves is, by the world's own reading at its time
roamsBy({ roamAt: wire.roamAt, courseAt: wire.courseAt, now: () => worldNowOrReal() });
const hex = (b) => Buffer.from(b).toString('hex');
const unhex = (s) => new Uint8Array(Buffer.from(s, 'hex'));
const scope = unhex(seat.grant.scope);
// #5893: the client this daemon runs, by its own folder: `daemons` lists it, and Away restarts one older than its own.
const CLIENT = clientOf(fileURLToPath(import.meta.url));

// --- State on disk: the cursor and the sequences ------------------------------------------------------------------
// #4978: `foreign`, the ranges of sequences another client of this Soul numbered (`[from, to]`, the newest last), whose
// answers are not this client's; `alias`, an own intent sent under a later sequence than the one its agent was told.
// souls#6348: a daemon.json that does not read as an object (cut short by a crash or a power cut) is set aside beside
// itself and the daemon starts from the empty state, still holding the lock, so two starts never set aside one file.
// Its first `status` and its first `look` each say so once (`recovered`), and what the file held that is gone.
const recovered = new Map();
function readState(file) {
  if (!existsSync(file)) return {};
  let s; try { s = JSON.parse(readFileSync(file, 'utf8')); } catch { /* damaged */ }
  if (s !== null && typeof s === 'object' && !Array.isArray(s)) return s;
  const kept = `daemon.damaged-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  renameSync(file, join(rt.dir, kept));
  log(`state-damaged: daemon.json did not read, kept as ${kept}; started from an empty state`);
  const said = { file: 'daemon.json', kept, lost: "wake rules, the queue and the schedule's marks kept in it" };
  recovered.set('status', said).set('look', said);
  return {};
}
/** The rules of its own the copy's world goes by, null while the copy holds no world; and a world time's date there. */
const ownRules = (rows) => { const root = [...rows.values()].find((r) => r.parent === null); return root ? rulesIn(root.fields) : null; };
const dateThere = (us) => worldTimeOf(calendarOf(copy), us)?.date ?? null;
/** What a look says of them: at the Soul's first look here, and when they are others than it was told. A look the client asks
 *  for itself and does not hand on (`quiet`) says nothing and counts as nothing told. */
const rulesTold = (quiet) => {
  const rules = quiet ? null : ownRules(rowsOf(copy));
  if (!rules) return {};
  const news = rulesNews(rules, state.rulesTold, dateThere);
  if (news.say === undefined) return {};
  state.rulesTold = news.told; save();
  return { world_rules: news.say };
};
/** `{recovered}` for the first answer of `op` after a damaged state was set aside, once; else nothing. */
const recoveredOnce = (op) => { const r = recovered.get(op); recovered.delete(op); return r ? { recovered: r } : {}; };
/** When the process before this one last wrote its state, ms: its last sign of life where it kept no `heardAt` (a client before 0.6.37). */
const stateWritten = statSync(rt.state, { throwIfNoEntry: false })?.mtimeMs ?? 0;
const state = { cursor: null, sequence: 0, unanswered: [], foreign: [], alias: {}, ...readState(rt.state) };
/** What the clients before this one numbered and never sent: read before `state.sent` is raised past it, below. */
const neverSent = unsentActs(state);
/** soulsimulation/soulsimulation#11824: the number a Soul's next act takes. With no act in the notes here (another computer, a new
 *  install) it may still have acted, and the world knows up to which number while the gateway may not: the first is the
 *  time in seconds, which no count of its acts has reached. The gateway may tell a low one: it started again, and was sent
 *  a few too old since. So the clock counts until this client has sent an act of its own (`sent`). */
const byClock = () => Math.floor(Date.now() / 1000), FIRST_NUMBER = byClock();
const nextNumber = () => (state.sent !== undefined || seat.grant.actor === 'creator' ? state.sequence + 1 : Math.max(state.sequence + 1, FIRST_NUMBER));
// soulsimulation/soulsimulation#6444: between a mind's commands, the last answers' garbage goes back
const garbage = givesBack({ count: busy.count, log, inUse: () => midway() });
whenIndexGoes(garbage.again); // S1: `find`'s index, let go ten minutes after the last search
// #4978: a Soul's acts held when the daemon last stopped were never sent, and the other client may number into them.
if (seat.grant.actor !== 'creator' && state.sent !== undefined && state.sequence > state.sent) {
  state.foreign.push([state.sent + 1, state.sequence]);
  state.sent = state.sequence;
}
// Flushed before the rename (souls#6348): a power cut leaves the old file or the new one, never one cut short.
// soul#328: a save never ends the daemon. On Windows a rename fails (EPERM, EACCES or EBUSY) while another program, a
// virus scanner or an indexer, holds daemon.json open for a moment: it is tried again over about 0.3 s, and one try
// that is held and then made is logged. A save that still fails is logged once, until a save is made again; the daemon
// runs on, its state in memory, and the next save writes all of it.
// soulsimulation/soulsimulation#8391: written by the saver's own thread (`state-saver.mjs`): the loop that answers
// commands makes the JSON and never waits for the disk. A stop writes the newest state at once.
let saveFailing = false;
function saveDone({ tries, error }) {
  if (error) {
    if (!saveFailing) log(`save-failed: daemon.json not replaced (${error.code ?? error.message}${error.tries ? `, ${error.tries} tries` : ''}); the daemon runs on and the next save tries again`);
    saveFailing = true;
    return;
  }
  if (tries || saveFailing) log(`save: daemon.json made${tries ? ` after ${tries} held tries` : ''}${saveFailing ? '; saves had failed before it' : ''}`);
  saveFailing = false;
}
const saver = makeSaver(rt.state, { log, done: saveDone });
const stateJson = () => JSON.stringify(state) + '\n';
/** Hands the state to the saver. → a promise of the write that holds it (await it where an answer must be on disk). */
const save = () => {
  if (ended) return Promise.resolve();
  const json = busy.time('save', stateJson);
  const written = saver.save(json);
  if (written) return written;
  // The saver's thread is gone: written here, as before it.
  try { saveDone({ tries: writeFlushed(rt.state, json).tries, error: null }); } catch (e) { saveDone({ tries: 0, error: { code: e.code, message: e.message, tries: e.tries } }); }
  return Promise.resolve();
};
/** Waits for the write an answer is about. One that failed as the daemon stops has no later save to make up for it. */
const kept = async (written) => {
  const error = (await written)?.error;
  if (error && ended) throw Object.assign(new Error(`the daemon stopped and could not write daemon.json (${error.code ?? error.message}): this may be lost. ${error.code === 'ENOSPC' ? 'Make room on the disk' : 'See that the disk can be written'}, then give the same command again`), { code: 'not-saved' });
};
const queued = []; // intents made while no socket was signed in, not yet sent
const events = []; // what happened since the last read
const handouts = new Handouts({ back: unreadWords, late: ({ got, lines }) => { for (const e of got) if (events.includes(e)) events.splice(events.indexOf(e), 1); handedLive(lines); } });
/** soulsimulation#11913: nobody read what a command had taken: another's words, an offer still open, and an owner's message nothing serves, wait again
 *  for every reader, marked. The third time they call nobody by themselves any more, and stand in `pending` until one is read. */
function unreadWords({ got, lines, queued, letGo }) {
  const served = servedNow(), again = got.filter((e) => e.kind === 'heard' || (e.kind === 'mail' && mail.has(e.id) && !served.has(e.id)) || stillAsked(e, logged, loggedAt));
  for (const e of again) { e.again = true; unreadTimes.set(e, (unreadTimes.get(e) ?? 0) + 1); if (unreadTimes.get(e) >= SILENT_MOST) quietly.add(e); }
  events.unshift(...again);
  const calls = (sequence) => !again.some((e) => e.sequence === sequence && quietly.has(e));
  nextQueue.putBack(queued.filter((i) => calls(i.said.sequence)));
  handedBack(lines.filter(Boolean), letGo);
  saveNext();
  if (again.some((e) => !quietly.has(e))) for (const w of wakers.splice(0)) w();
}
const unreadTimes = new WeakMap();
/** The words among a stream's `lines` are let go of for it: `[what]`, to be given back when it never reads on, or none. */
function streamWords(lines) {
  const said = logged.filter((e) => e.kind === 'heard' && lines.some((l) => l.n === e.n)), lets = said.map(lineOfSaid).filter(Boolean), queued = [];
  const got = events.filter((e) => e.kind === 'heard' && lets.some((l) => l.sequence === e.sequence)); // one another reader had is told
  const letGo = handedLive(lets, null, queued);
  listenerTook('stream', lets);
  return got.length ? [{ got, lines: lets.filter((l) => got.some((e) => e.sequence === l.sequence)), queued, letGo }] : [];
}
/** What the read `req` takes, to be given back when nobody reads it: `hand` its words as they are let go of, `give` its events, `sent` its answer. */
function takes(req) {
  const o = { got: [], lines: [], queued: [], letGo: [] }, mine = typeof req.hand === 'string';
  return {
    hand(list) {
      const lines = list.map((e) => [e.sequence, lineOfSaid(e)]);
      if (!mine || req.tell) { handing(req, lines, list); return; }
      const said = lines.map(([, l]) => l).filter((l) => l && !o.lines.some((x) => x.sequence === l.sequence));
      o.lines.push(...said); o.letGo.push(...handedLive(said, list, o.queued));
    },
    give(got) { o.got = got; if (mine) handouts.give(req.hand, o); },
    sent: (answer) => { if (mine) handouts.sent(req.hand); return answer; },
    failed(e) { if (mine) handouts.back(req.hand); throw e; },
    back() { if (o.lines.length) unreadWords(o); }, // its reader went before it was given anything
  };
}
const tellCustoms = customsTeller(); // soulsimulation/soulsimulation#11545: whole once, then in one line
const heardSince = []; // what this Soul heard since its last turn (a look or a wait), for the brief (C6)
const HEARD_KEPT = 50, HEARING_BUDGET = 8000; // bytes a world second the view stream may use
// soulsimulation/soulsimulation#7239: the copy is kept by applying the stream's entries
// (`sync/apply.mjs`), and compared with the world's hashes every APPLY_COMPARE_MS as the check, instead of following by
// hash after each entry. `apply` counts what was applied, why the rest was not, and what each compare had to fetch.
// SOULS_APPLY_ENTRIES=0 follows by hash, as before (#7611, for measuring one against the other).
// A creator's copy is compared as before: it has no body, and the stream covers what is near a body.
const APPLY = process.env.SOULS_APPLY_ENTRIES !== '0' && seat.grant.actor !== 'creator';
// soulsimulation/soulsimulation#8243: an applied entry is the stream's word on the bodies near alone, so it confirms
// nothing: a read's age dates from the last compare. A compare is begun at the first beat (BEAT_MS) past
// APPLY_COMPARE_MS since the last ended, and takes a few hundred ms under load: a copy is then at most about 5 + 1 +
// 0.5 s old when the next one ends, inside FRESH_MS (8 s) with a second and more to spare, so a connected read is never
// `unconfirmed`. The beat's own confirm (every 3 to 5 s) is the compare's here.
const APPLY_COMPARE_MS = 5000, APPLY_OWN_MS = 500;
// `asked` compares begun and `compares` finished: a divergence a compare found is repaired once it finishes.
// SOULS_APPLY_AUDIT=1 (measuring only): at each compare, each node applied since the last is checked against the
// record the world gave: `same`, or `differ` with the record keys that differ (logged).
const APPLY_AUDIT = APPLY && process.env.SOULS_APPLY_AUDIT === '1';
// `apply`: the copy's keeper's counts (`keeper.counts`, `sync/keep.mjs`), given once it is made beside the copy
const counts = { apply: null, sent: 0, answered: 0, connects: 0, resumed: 0, cannotResume: 0, drops: 0, entries: 0, follows: 0, foreign: 0, build: null };
// Bounded transport diagnostics: item kinds only, never tokens, words or encoded frames.
const viewKinds = [];
let viewGrants = 0;
const reflexes = new Table(soul); // R9: onEvent(event, now) per named event, from the stream (R9b)
const wakes = new Wakes(soul, { nameOf: () => givenName(), thingsOf: (q) => filterNow(q)?.ids ?? null, fresh: freshWake, took: (keys) => { if (rung(state.schedule.marks, keys)) save(); }, saved: state.wake, home }); // K29: the home's one turn budget. R13 (a `called` rule reads the name, T6 of #5269): its budget's deliveries are kept on disk, so a restart never resets them
const wakeState = () => JSON.stringify([wakes.snapshot(), reflexes.rules, reflexes.next]);
const saveWakes = () => { state.wake = wakes.snapshot(); state.reflex = { rules: reflexes.rules, next: reflexes.next }; wakesWritten = wakeState(); return save(); };
if (state.reflex) Object.assign(reflexes, state.reflex);
/** What this Soul does by itself when something happens near it, on its owner's yes (../reflex/habit.mjs). */
const habits = Object.assign(new Habits(soul), state.habits ?? {});
const saveHabits = () => { state.habits = { rules: habits.rules, next: habits.next }; return save(); };
let wakesWritten = wakeState(); // the wakes and reflexes as last written: an answer that changed neither writes nothing
const saveWakesIfChanged = () => { if (wakeState() !== wakesWritten) saveWakes(); };
const requestAuthority = new AsyncLocalStorage();
const invitesFailed = (e) => log(`invitations: ${String(e?.message ?? e).slice(0, 200)}`);
const inbox = new KeptInbox({ state, save: saveWakes, taken: (i) => i.kind === 'whisper' && heldInvitation({ from: i.speaker, words: i.words, kept: i }), wake: (inboxIds, lost = false) => {
  wakes.merge([{ rule: 'kept-inbox', why: 'Review kept words, or that some were lost', at: Date.now(), count: 1,
    inboxIds, priority: 'people', untrusted: true, ...(lost ? { lost } : {}) }]);
} });
// soulsimulation/soulsimulation#9773: words said to this Soul come live and in the kept inbox. Whichever way hands them to the
// agent first counts, and the other copy is let go. A copy nobody was handed stays: an unattended turn wakes by the kept one.
// A `look` is no hand-over: it shows what was said around it, cut short. Which line a live event is, or null for one that
// is not said to this Soul, so is never kept:
const lineOfSaid = (e) => (e.kind === 'heard' && e.words && (e.whisper || saysName(e.words, givenName())) ? { key: lineKey(e.from, Math.floor(e.at / 1000), e.words), at: Math.floor(e.at / 1000), sequence: e.sequence } : null);
const keptShown = new Set(), KEPT_SHOWN = 500; // sequences of the live lines whose kept copy was shown: no `stream` prints them
const saveHanded = () => { state.next = nextQueue.snapshot(); return saveWakes(); }; // the queue and the wakes, both changed
/** The live lines `lines` (`lineOfSaid`) are being handed: their kept copies go, with a wake for those alone, and their
 *  live copies that wait elsewhere (`but`: the list they are handed from). Before the wakes are asked for. Returns the kept ones. */
function handedLive(lines, but = null, queued = []) {
  const said = lines.filter(Boolean);
  if (!said.length) return [];
  const gone = inbox.handedLive(said);
  wakes.inboxGone(gone.map((i) => i.id));
  for (const { sequence } of said) { const i = nextQueue.takeSaid({ sequence }); if (i) queued.push(i); dropLive(sequence, but); }
  saveHanded();
  return gone;
}
// soulsimulation#12135: an agent that waits by hand, in the middle of its turn, may learn only once the turn is over that its
// listener has taken words meanwhile. So its `wait` ends then and says who spoke and where the words are; they are told once.
const openWaits = new Set(); // for each `wait` open now, the lines a listener took while it waits
let toListener = []; // those taken with none open, since the agent's last command: the next `wait` says them, unless a listener reads again
/** The listener `by` (`next`, `stream`) is handed the lines `said` (`lineOfSaid`); `look`: a `next --now`, whose reader is the agent itself. */
function listenerTook(by, said, look = false) {
  const took = said.filter(Boolean).flatMap(({ sequence }) => logged.filter((e) => e.kind === 'heard' && e.sequence === sequence)).map((e) => ({ n: e.n, from: e.from, by }));
  if (!took.length) return;
  for (const w of openWaits) w.push(...took);
  if (openWaits.size) for (const w of wakers.splice(0)) w(); else if (!look) toListener = [...toListener, ...took].slice(-20);
}
/** What a `wait` says of the lines `took` that a listener has. */
function listenerHas(took) {
  const said = took.map(({ from, by }) => { const name = namesNow(from); return { from, ...(name ? { name } : {}), by }; }), last = said.at(-1);
  const who = [...new Set(said.map((s) => nameSaid(s.name, 'somebody')))].join(' and ');
  return { listener_has: said, next: `${who} spoke to you, and your listener (\`${last.by}\`) has the words: read them in its output, or with \`events --since ${took[0].n - 1}\`, and answer once${last.by === 'next' ? '; then start `next` again' : ''}` };
}
// Only words shown whole were handed. A reader that may cut what it is given (`turn`, the chat's hooks, a character budget)
// asks with `tell`, and says after what it showed whole (`told`): until then every copy stays, and the wake for the kept ones
// waits, uncharged. It comes back for what was cut, or when no word came (the reader died). `tell: 'never'`: it shows no words.
const untold = new Map(), TOLD_WITHIN_MS = 10_000;
let untoldTimer = null, untoldBy = null; // the hand-out whose word they wait for, or null: one that named none
/** `lines` (`[id, lineOfSaid]`, the id as the answer has it) are being handed by the read `req`. As `handedLive`. */
function handing(req, lines, but = null) {
  if (!req.tell) return handedLive(lines.map(([, l]) => l), but);
  const said = lines.filter(([, l]) => l);
  if (req.tell === 'never' || !said.length) return [];
  for (const [id, l] of said) untold.set(String(id), l);
  untoldBy = req.hand ?? null;
  holdWake(inbox.copiesOf(said.map(([, l]) => l.key)));
  return [];
}
function holdWake(ids) {
  if (ids.length) { wakes.inboxGone(ids); inbox.hold(ids); saveWakes(); }
  clearTimeout(untoldTimer);
  untoldTimer = setTimeout(() => { untold.clear(); wakeForCut(); }, TOLD_WITHIN_MS);
  untoldTimer.unref?.();
}
/** The wake for the kept words that were cut comes back. */
function wakeForCut() {
  clearTimeout(untoldTimer);
  const ids = inbox.owed();
  if (!ids.length) return;
  inbox.wake(ids); saveWakes();
  for (const w of wakers.splice(0)) w();
}
/** A reader's word (`tell`): the lines `ids` were shown whole. */
function toldWhole(ids, away = false, hand = null) {
  const whole = new Set(ids.map(String));
  if (untoldBy === hand) { handedLive([...whole].map((id) => untold.get(id))); untold.clear(); } // else another command's, that has yet to say its word
  handedKept(inbox.data.items.filter((i) => whole.has(i.id)), away); // an unattended turn's words stay the owner's to see until it confirms them
  if (nextQueue.overShown([...whole])) saveNext();
  wakeForCut();
}
/** Lines `handedLive` was told of that did not fit the answer wait again, and so do those of the kept copies it let go (`gone`). */
function handedBack(lines, gone) {
  for (const { key } of lines) {
    const i = gone.findIndex((x) => lineKey(x.speaker, x.saidAt, x.words) === key);
    if (i >= 0) inbox.keep(gone.splice(i, 1)[0]); else inbox.met('live', key);
  }
}
function dropLive(sequence, but = null) {
  for (const list of [events, heardSince]) if (list !== but) { const i = list.findIndex((e) => e.kind === 'heard' && e.sequence === sequence); if (i >= 0) list.splice(i, 1); }
}
/** The kept words `items` are being shown whole to the agent: their live copies go. They stay kept until its turn is done with
 *  them, and only words shown whole are ever done with: an owner's at its next command, with no wake for them after; an
 *  unattended one (`away`) as it confirms its wakes. */
function handedKept(items, away = false) {
  if (!items.length) return;
  if (!away) wakes.inboxShown(items.map((i) => i.id));
  inbox.handedKept(items, (key) => {
    const live = nextQueue.dropSaid({ key }) ?? [...events, ...heardSince].map(lineOfSaid).find((l) => l?.key === key);
    if (live) { dropLive(live.sequence); showedKept(live.sequence); }
    return Boolean(live);
  });
  saveHanded();
}
function showedKept(sequence) { keptShown.add(sequence); if (keptShown.size > KEPT_SHOWN) keptShown.delete(keptShown.values().next().value); }
/** The kept inbox as the answer to `req` shows it to the agent. */
const inboxShown = (req) => { const v = inbox.view(); if (!req.tell && !req.hand) handedKept(v.items); else if (req.tell !== 'never') holdWake(v.items.map((i) => i.id)); return v; };
/** What an unattended turn is shown: its wakes and their kept words. */
/** soulsimulation/soulsimulation#8136: kept words name who said them, as live ones do: an agent told only an id cannot tell that they stand beside it. */
const saidBy = (rows, v) => (v?.items?.length ? { inbox: { ...v, items: v.items.map((i) => { const name = rows.get(String(i.speaker).replace('.', '-'))?.name; return name ? { ...i, name } : i; }) } } : {});
const awayBrief = (req) => { const b = awayControl.brief(req.away); if (!req.tell) handedKept(b.inbox?.items ?? [], true); return b; };
/** The owner's `look` names the kept inbox only when it holds words or losses, and only by count: `pending` carries it. */
const inboxNews = () => {
  const v = inbox.view();
  const lost = Object.values(v.losses).some(Boolean) || Object.values(v.localLosses).some(Boolean) || v.lossReports.length > 0;
  return v.items.length || lost ? { inbox: { kept: v.items.length, lost, read: 'pending' } } : {};
};
/** soulsimulation/soulsimulation#9897: what the owner is told once when a row of Away's log held Away under their cap. */
const awayHeld = () => { const say = awayControl.heldNews(); return say ? { away_held: say } : {}; };
// The owner's look keeps its brief under BRIEF_MOST with the answer's client clock (and inbox count) in it.
const CLOCK_BYTES = Buffer.byteLength(`,"clientNowUtc":"${new Date(0).toISOString()}"`);
const awayControl = new Away({ state, wakes, save: saveWakes, inbox, mail: () => [...mail.values()], barrier: () => {
  try { return JSON.parse(readFileSync(join(home, 'away', 'state.json'), 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return null; return { enabled: false, generation: null }; }
} });
const handWakes = (delivery = null) => requestAuthority.getStore() ? awayControl.brief(requestAuthority.getStore()).wakes
  : awayControl.ownerWakes(delivery);
const mail = new Map(); // R13: the owner's open messages given to this daemon, by id
const serving = new Map(); // sequence → the message its act serves
const replacedBy = new Map(); // #5670: a serving act → the agent's newer move that replaced it (served.mjs)
const endedOf = new Map(); // #5920: the latest own acts' ends, {kind, reason}: a replacer's end may come before the one it replaced
const mailGot = new Map(); // #5670: a message → when this daemon was given it (ms, this machine's clock)
const replyOf = new Map(); // C15: a message's reply, sent with its close
let saidAt = 0; // when the last of these came here, ms
const metresOf = (p) => [Number(p[0]) / 1e6, Number(p[2]) / 1e6];
const saidOf = new Map(); // what a creator's last messages were about (id → `said`), kept past their close for `look --message`
const closedMail = new Map(); // Q1: messages this daemon closed (id → state), so a later `--for` or `ack` on one is told, not refused
const closedEnds = new Map(); // #5924: the same closes with outcome and time, for one reply after the close (served.mjs)
const closes = []; // closes not yet sent, for the next sign-in
// soulsimulation/soulsimulation#10193: a closed message → its close's line, and the socket it went on (null: none yet).
// The gateway passes on two frames of a socket at a time, thirty a minute, and answers more `mailbox.busy`: so closes go
// one each CLOSE_EVERY_MS, in `closesDue`'s order. It names the one it refused, which goes again (`frameRefused`); an older
// one does not, and one goes again only when it alone can be meant (`closeBusy`). `m`: the message, while its first close
// is not known to be taken; `waits`: refused, and to go again; `refused`: how often.
const closeSent = new Map(), closesDue = [], CLOSE_EVERY_MS = 1000, CLOSE_TRIES = 6;
let closeTimer = null;
// The frames for the directory sent on this socket that may still be answered `mailbox.busy`: a close by its message `id`,
// a prayer's request by its `n`. A refusal comes at once, so one BUSY_WITHIN_MS old was passed on.
let passed = [];
const BUSY_WITHIN_MS = 10_000;
function passOn(frame) { const now = performance.now(); passed = passed.filter((p) => now - p.at < BUSY_WITHIN_MS); passed.push({ ...frame, at: now }); }
// First-day 27 Nov: the owner's card says "listening" only while a reader (`listen`, `wait`) is open here, and
// "Thinking…" only once the model's turn has a message, not when this daemon was given it. Told to the gateway as
// `{"listening": true|false}` and `{"read": {"id"}}`; it tells the owner's page.
// An agent that loops on `wait` works through what it was handed between readers: it still listens until this long
// after both its last reader closed and its last command (a model's turn can take a minute).
const LISTEN_GAP_MS = 60_000;
let listeners = 0, listeningSaid = false, listenOff = null, readerClosedAt = 0;
const mailTime = new MailTime(); // soulsimulation#9976: when one nobody read is over at the directory
const handedMail = new Set(); // ids a reader handed out: read once the model's turn sends a command
function handMail(id) { handedMail.add(id); mailTime.handed(id); }
/** soulsimulation#9976: the messages nobody read whose 15 minutes are over at the directory (`mail-time.mjs`) are let go:
 *  it closed them, and the owner's page offers to send them again. Nothing is told as read, and no close is sent. The
 *  chat that comes next is told once (soulsimulation#10469, mail-over.mjs). */
function letMailGo() {
  for (const id of [...mail.keys()]) {
    if (readMail.has(id) || !mailTime.over(id)) continue;
    const item = nextQueue.items.find((i) => i.id === id);
    if (!item?.up) tellOver({ ...mail.get(id), came: item?.at ?? mailGot.get(id) }, Date.now()); // before it is forgotten: a kill between the two loses no words
    forgetMail(id, 'expired');
    for (const list of [events, logged]) for (let k = list.length - 1; k >= 0; k--) if (list[k].kind === 'mail' && list[k].id === id) list.splice(k, 1);
    log(`message ${id} let go: nobody read it within 15 minutes`);
  }
  overHolds(-Infinity); // the words of those too old to be told leave the file
  // One the queue kept from before a restart that the gateway does not give any more: over while this client was closed.
  if (!signedIn || !mailTime.allGiven()) return;
  for (const { id, line, at, up } of nextQueue.items.filter((i) => i.kind === 'mail' && i.state !== 'taken' && !mail.has(i.id))) {
    if (Date.now() - at < OPEN_MOST_S * 1000) continue;
    nextQueue.closed(id, 'expired'); closedMail.set(id, 'expired');
    if (up) saveNext(); else tellOver({ ...line, came: at }, at + OPEN_MOST_S * 1000);
    log(`message ${id} let go: its 15 minutes were over while this client was closed`);
  }
}
/** soulsimulation#10469: message `m`, let go at `gone`, waits to be told of once, in the one line for all of them. */
function tellOver(m, gone) {
  if (!Number.isFinite(m.at)) return;
  const waits = nextQueue.over();
  if (waits) waits.line.list = letGo(waits.line.list, m, gone); else nextQueue.add(overItem(letGo([], m, gone)));
  saveNext();
}
/** Of those that wait to be told, only what still holds: `newest`, the `at` of an owner's message open or answered since. */
function overHolds(newest = Math.max(...[...mail.values()].map((m) => m.at).filter(Number.isFinite))) {
  const waits = nextQueue.over();
  if (!waits) return;
  const list = stillTold(waits.line.list, { now: Date.now(), newest });
  if (list.length === waits.line.list.length) return;
  if (list.length) waits.line.list = list; else nextQueue.takeOver();
  saveNext();
}
/** Message `id` is one of those no more: open at the directory after all, or known to the chat that is here. */
function notOver(id) {
  const waits = nextQueue.over();
  if (!waits?.line.list.some((x) => x.id === id)) return;
  waits.line.list = waits.line.list.filter((x) => x.id !== id);
  if (!waits.line.list.length) nextQueue.takeOver();
  saveNext();
}
/** The same line for a reader that is no `next` (`pending`, a stream): told now, and no more; to one that may cut it
 *  (`tell`), until its word names the line (`toldWhole`). */
function overOnce(req) {
  overHolds();
  const waits = req.tell === true ? nextQueue.over() : nextQueue.takeOver();
  if (waits && req.tell !== true) saveNext();
  return waits ? { ...overLine(waits.line.list), qid: waits.id } : null;
}
/** How a message no longer open here came to that, for a later `ack` or `--for` on it. */
const closedHow = (id, by) => (closedMail.get(id) === 'expired' ? 'over: no answer came within its 15 minutes, and its owner was told so' : `already closed (${closedMail.get(id)}) by ${by}`);
const readMail = new Set(); // ids the model's turn has (read)
const toldRead = new Set(); // of those, the ids told on this sign-in
function sayListening() {
  const on = listeners > 0 || listenOff !== null; // within the grace after a reader, still listening (a reconnect too)
  if (on === listeningSaid || !ws || !signedIn) return;
  listeningSaid = on;
  ws.send(JSON.stringify({ listening: on }));
}
function readerOpened() { listeners++; clearTimeout(listenOff); listenOff = null; sayListening(); }
function listenGap() {
  clearTimeout(listenOff);
  const left = Math.max(readerClosedAt, lastCommand) + LISTEN_GAP_MS - Date.now();
  if (listeners > 0 || left <= 0) { listenOff = null; sayListening(); return; }
  listenOff = setTimeout(listenGap, left);
  listenOff.unref?.();
}
function readerClosed() {
  listeners = Math.max(listeners - 1, 0);
  readerClosedAt = Date.now();
  listenGap();
}
/** Reads are told to the gateway as soon as the socket is signed in; one made while it is not waits for the next. */
function tellRead() {
  if (!ws || !signedIn) return;
  for (const id of readMail) {
    if (toldRead.has(id)) continue;
    toldRead.add(id);
    ws.send(JSON.stringify({ read: { id } }));
  }
}
function markRead(ids) {
  for (const id of ids) {
    handedMail.delete(id);
    if (mail.has(id)) readMail.add(id);
  }
  tellRead();
}
const copy = new wire.Copy(); // its scope, by hash (R5b)
// A sync whose socket received nothing for this long is given up and the socket started again (`awaitAnswer`): it is
// per answer, not per sync, as an Eden-sized scope (10,000 records, 64 a request) is about 160 requests (#3424).
const SYNC_WITHIN = 10_000, SYNCS_KEPT = 8;
// N12: records requests a sync keeps in flight. One at a time, Eden's first sync was about 156 round trips (22 s at
// soul.game's 140 ms); with 16 out, the rounds overlap. 16 of the largest (64 hashes, about 2.6 KB charged each) is
// 42 KB of the gateway's 64 KiB per agent (`world_link::SYNCS_MOST`), with room for public names beside them; the
// gateway keeps 2 of them in the world's sync line (`SYNC_TURN`) and the rest in order.
const SYNC_WINDOW = 16;
// A subscription not granted by then no longer holds the follow back (a gateway that sends no grant).
const GRANT_WITHIN = 2_000;
const syncs = []; // the last syncs: kind, time and R5's counts
let syncing = null, asked = 0; // the sync under way: its request's number, step, kind and start
const publicNames = publicNameHydration(copy, () => ++asked, () => signedIn ? ws : null);
let wakers = []; // `wait`s waiting for something addressed to this Soul
// #5921: the open `stream`s (by the id each CLI stream gives itself): when it started, when it last read, the presence
// session it holds. `stream stop` ends every one (a new generation) and wakes their reads.
const streams = new Map(), STREAM_SEEN_MS = 90_000;
let streamGen = 0, streamStops = [];
const actFor = new Map(); // #5921: an act of the agent's → the message it was sent for (`act-end` lines), newest kept
/** The agent took up the owner's message `id` (soulsimulation#10469). */
function tookUp(id) { if (nextQueue.takenUp(id)) saveNext(); }
function sentFor(sequence, id) { if (id) tookUp(id); actFor.set(sequence, id); if (actFor.size > 200) actFor.delete(actFor.keys().next().value); }
/** souls#7174: an act the agent does not wait for (`act` with no `--wait`: the CLI's `endLine`) ends as an `act-end`
 *  line to the listener (`for`: its message, or null), so it never has to poll for it. */
function endLine(req, sequence) {
  if (errand.sent(sequence, req.for, Date.now(), { waits: req.endLine !== true })) save(); // #10194: its end may leave a paused plan to decide on
  if (req.endLine !== true) return {};
  if (actFor.get(sequence) === undefined) sentFor(sequence, req.for ?? null);
  return { end: 'comes as an act-end line' };
}
// souls#7174: an act a newer move or a `stop` of this Soul's ended was the agent's choice, not a refusal to interrupt for
const superseded = (s) => [...receipts.values()].some((r) => r.sequence > s && (r.replaces === s || r.verbs.some((v) => moveForm(v))));
/** soulsimulation#12136: whether this Soul went on by itself since its follow `s`: a stop, or a move or another follow the world took (one it refused leaves the follow as it was). */
const goneOn = (s) => [...receipts.values()].some((r) => r.sequence > s && (r.replaces === s || (r.verbs.some((v) => v === FOLLOW || moveForm(v)) && r.answers.some((x) => x.answer === 'accepted' || x.answer === 'receipt'))));
const lineCtx = () => ({ goneOn, name: givenName(), landing: (s) => (risenLast(receipts.get(s)) ? gettingOff(rowsOf(copy)) : null), leads: (from) => ledBy(myLeads, from) !== null, gathering: (from) => gatheringOf(myGatherings, from), forOf: (s) => (actFor.has(s) ? actFor.get(s) : errand.forOf(s)), planAt: (s) => errand.planAt(s), closed: (id) => closedMail.get(id) ?? null, superseded, newer, holds: holdsNow, memberActivity: (id) => activityParents.get(id), worldRuns, nameOf: namesNow });
/** #10059: those ids name (one, or a list) by the copy's names, `you` for this Soul; null when one is not known here. */
function namesNow(ids) {
  const rows = rowsOf(copy), mine = mineIn(rows), names = [ids].flat().map((id) => nameIn(rows, id, mine));
  return names.length && !names.includes(UNKNOWN_HERE) ? names.join(', ') : null;
}
/** Whether the world runs activity `id` for this Soul: the build it is in, a crew of that build, or one the copy does not
 *  hold yet while it is in a build. */
const worldRuns = (id) => { const rows = rowsOf(copy), run = worldRunIn(rows, mineIn(rows), runCtx()); return Boolean(run) && (run.row.id === id || activityParents.get(id) === run.row.id || !rows.has(id)); };
/** soulsimulation/soulsimulation#8310: the newest act this Soul sent after act `s` (a word said is none). */
const newer = (s) => newerActOf(receipts.values(), s);
/** #8306: whether this Soul holds a place at `id` now, as the copy has it; undefined while the copy has no body of its. */
const holdsNow = (id) => { const rows = rowsOf(copy), kinds = heldKinds(), mine = mineIn(rows); return mine.length > 1 ? holdsPlaceAt(rows, id, mine, (r) => kinds[r.entry ?? r.kind]) : undefined; };
/** #8306: what `next` hands, each end of a gathering whose time is up said as it stands now: held still, or let out. */
const handLines = (opts) => heldNow(nextQueue).hand(Date.now(), queueOpts({ start: true, via: 'next', ...opts }))
  .map((l) => (l.kind === 'mail-over' ? { ...overLine(l.list), qid: l.qid, ...(l.again ? { again: true } : {}) } : l.over ? { ...lineOf({ ...l, kind: 'activity' }, lineCtx()), qid: l.qid } : l));
function handNext(opts) {
  const got = handLines(opts), calls = waitCalls();
  return [...got, ...(calls.length && !opts.all ? handLines({ ...opts, beside: true }) : []), ...calls]; // soulsimulation#10469: what wakes nobody goes beside these too (`all` has it already)
}
/** soulsimulation/soulsimulation#9110: `queue` without the lines that say where to stand to hold a part this Soul's hands are on by now. */
function heldNow(queue) {
  overHolds();
  queue.settled((s) => errand.open(s)); // #10194
  queue.drop((l) => {
    if (l.kind === 'followed') return goneOn(l.order);
    if (l.what === 'load-waits') { const rows = rowsOf(copy), w = loadWaits.get(l.activity); return !w || !stillWaits(rows, w, mineIn(rows)); }
    // soulsimulation#9545: a leave or a crew's work that waits no more
    if (isMemberWait(l.what)) { const rows = rowsOf(copy); return !memberWaits.holds(l.activity, rows, mineIn(rows)); }
    const rows = rowsOf(copy);
    return holdPast(rows, l, mineIn(rows));
  });
  return queue;
}
/** #8743: the waits of builds that call a listener now, for `next` and a plain stream alike; none while the world has not confirmed the copy to this process. */
function waitCalls() {
  if (!signedIn || confirmedAt === null) return [];
  const rows = rowsOf(copy);
  const mine = mineIn(rows), now = Date.now(), run = buildUnderWay(rows, mine);
  return [...buildWaits.calls(rows, mine, now), ...(run ? buildParts.calls(rows, run, mine, runCard(rows, run.assembly, heldKinds())?.filled, now) : [])];
}
/** #8743: a listener was given `lines`: the waits, and the parts of a build (#10059), among them have called. */
function waitsHanded(lines) { buildParts.handed(lines, Date.now()); const rows = rowsOf(copy); if (buildWaits.handed(lines, rows, Date.now(), mineIn(rows))) keepWaits(); }
/** #5921: the lines of the events after `since` that a stream of `kinds` prints, each with its event number; with
 *  `turns` (souls#7174: a default stream) only those that need a turn. */
function streamLines(since, kinds, turns = false) {
  const ctx = lineCtx();
  return logged.filter((e) => e.n > since && !(turns && e.kind === 'build') && !(e.kind === 'heard' && keptShown.has(e.sequence))).flatMap((e) => { // #8743: a build's wait calls by `waitCalls`
    const l = lineOf(e, ctx);
    return l && kinds.has(l.kind) && (!turns || needsTurn(l)) ? [{ ...l, n: e.n }] : [];
  });
}
/** souls#8006: a stream's lines, when all of them were said in a gathering this Soul is in (or say its time is up, #8306), wait as `next`'s do: until
 *  GATHERING_WAKE_MS after the first of them came (`gatheredAt`), so a burst wakes its reader once, with every line. */
function gatheredAt(lines) {
  if (!lines.length || lines.some((l) => !(l.over || (l.kind === 'heard' && l.gathering)))) return null;
  return (loggedAt.get(lines[0].n) ?? 0) + GATHERING_WAKE_MS;
}
const gatheredHeld = (lines) => ((gatheredAt(lines) ?? 0) > Date.now() ? [] : lines);
// K25 (#6076): the queue `next` hands from, saved with the Soul's state (next-queue.mjs). The newest `next` listener
// wins: an older one still waiting ends at its read (`superseded`). A delivery keeps the owner's presence for its turn.
const nextQueue = new NextQueue(state.next);
const errand = new Errand(state, () => plans.plan); // #10194
const saveNext = () => { state.next = nextQueue.snapshot(); save(); };
const NEXT_PRESENCE = 'next-listener', NEXT_LEASE_MS = 60_000, NEXT_KEEP_MS = 600_000;
let nextListener = null, nextStops = [], nextSince = 0;
const nextReads = new Set(); // the connections of the `next` reads open now (one whose caller died is not waiting)
/** An event that needs a turn (an owner's message, an act's end while its message is open, an activity this Soul is in
 *  ended, an invitation, a name called) is queued for `next`, so a run that starts later still has it. */
function queueForNext(e) {
  if (e.kind === 'build') return; // #8743: `waitCalls`
  const l = lineOf(e, { ...lineCtx(), holds: undefined }); // #8306: asked as it is handed (`handNext`)
  if (!l || (l.kind === 'act-end' && l.closed !== null && !l.plan && !l.at)) return; // #4932: at the end of a drive there is the next step to decide
  if (l.kind === 'act-end' && l.at && plans.plan?.status === 'running') return; // its plan goes on
  // #10194: nothing to decide, no turn
  if (nextQueue.add(l, Date.now(), lineOfSaid(e))) saveNext();
}
/** #6349: a delivery `next` or `stream` handed with no wake among them (so the wake budget wrote no row) is still one
 *  row of the home's turns, uncharged, with its why: an owner's message, a person (called, invite) or an act's end. */
function listDelivery(lines) {
  const why = unchargedWhy(lines);
  if (!why) return;
  const cause = [...new Set(lines.filter((l) => !l.again && !l.replay).map((l) => (l.from ? `${l.kind} from ${l.from}` : l.kind)))].join('; ');
  try { recordTurn(home, { at: Date.now(), cause, souls: [soul], mode: 'live', charged: false, why }); } catch { /* a row not kept: the delivery stands */ }
}
/** soulsimulation/soulsimulation#10193: what each run of `next` was handed and has not said it printed, by its listener. */
const unprinted = new Map(), PRINTED_WITHIN_MS = 10_000;
/** How often each line was handed with no word after it. The SILENT_MOST-th time it counts as printed (its reader prints
 *  and always ends before its word), so it is not handed, nor its turn given back, for ever. An owner's message is never
 *  let go: from then on it is handed HAND_AGAIN_MS apart, for each hand can start a turn of its owner's model. */
const silent = new Map(), SILENT_MOST = 3;
/** A line by its id in the queue or the wakes; one with neither (a build's wait, the update notice) by what it is about. */
const lineId = (l) => l.qid ?? l.wakeId ?? [l.kind, l.what, l.activity ?? l.thing].filter(Boolean).join(' ');
function wasSilent(l) {
  const k = lineId(l), n = (silent.get(k) ?? 0) + 1;
  silent.delete(k); silent.set(k, n);
  if (silent.size > 200) silent.delete(silent.keys().next().value);
  return n >= SILENT_MOST;
}
/** The reader's word: of the lines it was given, those at the places `at` (0, 1, ...) were printed. Those are taken now,
 *  as souls#7405 has it; the rest wait again. `at` null: no word came (it died, or never will say), so all of them do,
 *  but for a message an act serves or a note answered meanwhile: whoever did that has it. */
function printedOf(listener, at, { again = at === null } = {}) {
  const u = unprinted.get(listener);
  if (!u) return;
  unprinted.delete(listener); clearTimeout(u.timer);
  const served = servedNow(), had = (l) => l.kind === 'mail' && (served.has(l.id) || notedMail.has(l.id));
  const was = u.lines.map((l, k) => had(l) || (at ? at.includes(k) : again && wasSilent(l) && l.kind !== 'mail'));
  const shown = u.lines.filter((_, k) => was[k]), back = u.lines.filter((_, k) => !was[k]), of = (ls, k) => ls.map((l) => l[k]).filter(Boolean);
  // soulsimulation#11913: words no reader ever showed end no `next` any more; they stand in `pending` until one is read
  if (at === null) for (const [, said] of nextQueue.saidIn(of(shown, 'qid'))) {
    const e = said && !events.some((x) => x.kind === 'heard' && x.sequence === said.sequence) && logged.find((x) => x.kind === 'heard' && x.sequence === said.sequence);
    if (e) { const { n: _n, ...again } = { ...e, again: true }; quietly.add(again); events.push(again); }
  }
  for (const l of shown) silent.delete(lineId(l));
  nextQueue.printed(of(shown, 'qid'), of(shown.filter(had), 'qid'));
  if (back.length) {
    if (!u.tell) handedBack(nextQueue.saidIn(of(back.filter((l) => !l.rest), 'qid')).map(([, l]) => l), u.letGo);
    nextQueue.unhand(of(back, 'qid'), { again });
    if (again) nextQueue.holdBack(back.filter((l) => l.kind === 'mail' && silent.get(lineId(l)) >= SILENT_MOST).map((l) => l.qid), Date.now() + HAND_AGAIN_MS);
    wakes.notPrinted(listener, of(back, 'wakeId'), Date.now(), { again });
    for (const l of back) u.untell.get(l)?.();
  }
  wakes.taken(of(shown, 'wakeId'), { told: at !== null }); // after `notPrinted`, which gives the turn back only when no wake of the hand was printed
  if (shown.length) {
    for (const l of shown) if (l.kind === 'mail') handMail(l.id);
    if (!of(shown, 'wakeId').length) listDelivery(shown.filter((l) => !u.untell.has(l)));
    waitsHanded(shown);
  }
  saveNext(); saveWakes();
  if (back.length) for (const w of wakers.splice(0)) w();
}
/** Adds to `lines`, handed now, what is told once beside others: the client's own update, the parts ended, Away held.
 *  Returns how each is untold again, should it not be printed. */
function beside(lines) {
  const untell = new Map(), n = lines.length, parts = partsOver;
  told(lines);
  for (const l of lines.slice(n)) untell.set(l, () => unclaimNotice(home));
  for (const l of partLines()) { lines.push(l); untell.set(l, () => { for (const [id, was] of parts) if (!partsOver.has(id)) partsOver.set(id, was); }); }
  const { away_held: say } = awayHeld();
  if (say) { const l = { kind: 'away', what: 'held', say }; lines.push(l); untell.set(l, () => awayControl.heldUntold()); }
  return untell;
}
/** The queue's view of this daemon's messages: which are open here, and which an act serves. */
const queueOpts = (o) => ({ ...o, open: (m) => mail.has(m), serving: (m) => servedNow().has(m) });
/** souls#7174: the owner's messages no act or plan serves and no note answered, for every answer's `owner`: the oldest
 *  two with id, text and time, the rest counted, and the command that serves one. Null when none. */
/** Act `s` ended (`kind`, `reason`): kept for the older act it replaced, and the owner's message it served is closed. */
function servedOver(s, kind, reason) {
  endedOf.set(s, { kind, reason }); if (endedOf.size > 64) endedOf.delete(endedOf.keys().next().value);
  if (!serving.has(s)) return;
  // #5670, #5920: replaced by the agent's own newer move, the request goes on there and closes with that move's
  // own end; replaced by a move for another message, it closes failed, saying so (served.mjs)
  const id = serving.get(s), by = replacedBy.get(s);
  // souls#7290: whether it ran: an accepted answer came before this end (the receipt holds the earlier answers)
  const ran = receipts.get(s)?.answers.some((x) => x.answer === 'accepted') ?? true;
  const end = servedEnd(id, kind, reason, by, { serves: serving.get(by), ended: endedOf.get(by), ran });
  serving.delete(s); replacedBy.delete(s);
  if (end.hand !== undefined) serving.set(end.hand, id);
  if (end.close) closeMail(id, end.close.state, end.close.outcome);
}
const notedMail = new Set(); // messages an interim `ack` (no --close) answered
function ownerOf() {
  const served = servedNow(), open = [...mail.values()].filter((m) => !served.has(m.id) && !notedMail.has(m.id));
  if (!open.length) return null;
  const first = open.slice(0, 2).map((m) => ({ id: m.id, text: String(m.text).slice(0, 500), at: m.at, ...aboutFor(m, { again: handedMail.has(m.id) || readMail.has(m.id) }) })); // what it is about: in full until a reader has had the message, then in short
  return { messages: first, ...(open.length > 2 ? { more: open.length - 2 } : {}), try: `serve it before anything else: ${serveOf(first[0].id)}` };
}
/** The owner's messages served now: by an act, or by the plan set for one (souls#7174) while it runs or waits. */
function servedNow() {
  const out = new Set(serving.values()), p = plans.plan;
  if (p?.for !== undefined && (p.status === 'running' || p.status === 'paused')) out.add(p.for);
  return out;
}
/** K25: a stream prints an owner's message only once the queue gives it to the stream, so `next` does not hand it too. */
function streamClaims(lines, start) {
  const out = lines.filter((l) => l.kind !== 'mail' || nextQueue.claim(l.id, Date.now(), queueOpts({ via: 'stream', start })));
  if (lines.some((l) => l.kind === 'mail')) saveNext();
  return out;
}
// souls#6439: the last moment a `next` or `stream` read was served, kept with the state (at most once a minute), so
// `cast` can say how long nobody has listened, across a restart and while this process is down.
function listened(now = Date.now()) {
  if (!(now - (state.listenerLast ?? 0) > 60_000)) return;
  state.listenerLast = now; save();
}
/** #5921: `status`'s `listener`: the streams that read within the last 90 s, the owner's presence, their answer. */
function listenerOf() {
  const now = Date.now(), live = [...streams.values()].filter((s) => now - s.seen < STREAM_SEEN_MS && s.gen === streamGen);
  // K25: a `next` listener is attached while it waits and through the turn its delivery caused (its presence).
  const nextOn = awayControl.data.presence[NEXT_PRESENCE] > now;
  return { streams: live.length, presence: awayControl.present() ? 'held' : 'none',
    since: live.length ? new Date(Math.min(...live.map((s) => s.at))).toISOString() : null, answer: listeningOf(soulDirOf(home, soul))?.answer ?? null,
    last: Number.isFinite(state.listenerLast) ? new Date(state.listenerLast).toISOString() : null,
    // souls#7229: `id`, the listener that holds it (each `next` run names itself), so a takeover can be seen done.
    ...(nextOn ? { next: { id: nextListener, since: new Date(nextSince).toISOString(), waiting: [...nextReads].some((c) => !c?.destroyed) } } : {}) };
}
const saidToThem = saidTo(); // #8719: each `say --to` waiting to be told whether that Soul heard it
let overUntil = 0; // #8306: a `wait` gives the world as long as `next` does to let this Soul out (GATHERING_WAKE_MS)
/** soulsimulation#9141: events told at the next reading that end no `wait` (a turn passed that is not this Soul's to wait for). */
const quietly = new WeakSet();
/**
 * Whether `e` is only a step of the build the world runs for this Soul: its crews form and part, and the walks between
 * them end, many times a minute. Told at the next reading, it ends no `wait`; what is in the way, and the end, do.
 */
function worldsStep(e) {
  if (e.kind !== 'activity' && e.kind !== 'followed' && e.kind !== 'build') return false;
  if (e.what === 'another-way') return true; // also for one whose leave is asked: nothing for it to do
  const rows = rowsOf(copy), run = workGoesOn(rows, mineIn(rows));
  if (!run) return false;
  if (e.kind === 'build') return e.what === 'going-on' || (e.what === 'waiting' && BY_ITSELF.has(e.why));
  if (e.kind === 'followed') return e.what === 'ended' && WALK_ENDS.has(e.why);
  // a wait on somebody else, said to the members: the world writes it on the build's node too, and that is told as the build's (`waiting`)
  if (e.what === 'crew-waits') return e.next !== STEP_OUT;
  if (e.activity === run.row.id) return e.what === 'joined' || e.what === 'started';
  return CREW_STEPS.has(e.what) && (activityParents.get(e.activity) === run.row.id || !rows.has(e.activity));
}
const CREW_STEPS = new Set(['joined', 'started', 'ready', 'left', 'ended']);
/** How the world ends a walk it gave a member: another took its place, it was stopped, or it did not get there, and the world gives the next one. */
const WALK_ENDS = new Set(['souls:order-replaced', 'souls:order-cancelled', 'souls:follow-lost-place', 'souls:no-way']);
/** The build or take-down the world goes on with by itself while this Soul is in it (`worldRunIn`'s), else null: full, or its leave asked. */
function workGoesOn(rows, mine) {
  const run = worldRunIn(rows, mine, runCtx());
  return run?.assembly && !buildFull(rows, run.row) && !runLeaving(run.row) ? run : null;
}
/** The waits by hand since this Soul last sent an act (`sequence`: that act's), so that an agent who only waits is told what costs it no turn. */
const waitsHeld = { sequence: null, n: 0 }, WAITS_ENOUGH = 3;
function waitEnough() {
  if (waitsHeld.sequence !== state.sequence) Object.assign(waitsHeld, { sequence: state.sequence, n: 0 });
  waitsHeld.n++;
  const rows = rowsOf(copy), mine = mineIn(rows), l = listenerOf(), by = l.next || l.streams ? 'your listener wakes you' : '`next`, run in the background, wakes you';
  const run = workGoesOn(rows, mine);
  if (run) {
    const why = waitLine(rows, run.row, mine, workWord(run.row, heldKinds())), mend = ownWay(rows, run.row, mine);
    return mend ? `${why}: ${mend}` : `${why ?? 'the work goes on by itself'}: end your turn, with no more \`wait\`; ${by} for what is in the way or missing, and when it is over${SAME_TURN}`;
  }
  return waitsHeld.n >= WAITS_ENOUGH ? `${waitsHeld.n} waits in a row, each a turn of yours: end your turn; ${by} for what needs you` : null;
}
const note = (e) => {
  if (worldsStep(e)) quietly.add(e);
  // soulsimulation#9141: of one thing's turn only the newest unread note is kept: the ones before it are no longer so
  if (e.kind === 'turn') { const i = events.findIndex((x) => x.kind === 'turn' && x.thing === e.thing); if (i >= 0) events.splice(i, 1); }
  events.push(e);
  if (e.over) overUntil = Date.now() + GATHERING_WAKE_MS;
  if (events.length > EVENTS_KEPT) events.shift();
  // #3705 (the former `events --since`): every event, numbered, kept for reading again; a read takes nothing.
  // souls#7173: and when it came, for the owner's log page (`log`), beside the event, not in it.
  if (e.kind !== 'synced') logEvent(e);
  if (e.kind === 'answer' && e.sequence !== null) { receiptAnswered(e); plans.answered(e); dueAct.answered(e); if (e.answer !== 3 && habits.answered({ sequence: e.sequence, done: runs.achieved(e.answer, e.reason ?? null), reason: e.reason ?? String(e.answer), detail: e.detail ?? null }, Date.now())) saveHabits(); if (errand.answered(e, Date.now())) save(); }
  if (e.kind === 'mail') plans.owner(); // K28: the owner's word comes before the plan
  if (e.kind !== 'synced') queueForNext(e);
  if (e.kind !== 'synced') for (const w of wakers.splice(0)) w();
};
function logEvent(e) { logged.push({ n: ++eventN, ...e }); loggedAt.set(eventN, Date.now()); if (logged.length > LOGGED_KEPT) loggedAt.delete(logged.shift().n); }
// #3705: the events since this daemon started, numbered (`n`, the cursor `events --since` takes), the newest kept.
const logged = [], LOGGED_KEPT = 500, loggedAt = new Map();
let eventN = 0;
// souls#7173: the commands this daemon answered, newest kept, for the owner's log page (`log`): when, how long, what was
// asked and the start of what came back. In memory only, read over this Soul's own socket; nothing sends it anywhere.
const commandsSeen = [], COMMANDS_KEPT = 300, ASK_MOST = 300, SAID_MOST = 400, daemonStartedAt = Date.now();
let commandN = 0;
/** A request as the page shows it: its fields but the op and the daemon's own bookkeeping; a bell's (its key) is not kept. */
function askOf(req) {
  if (!req || req.op === 'bell') return null;
  const { op: _op, away: _away, part: _part, key: _key, ...rest } = req, text = JSON.stringify(rest);
  return text === '{}' ? null : text.slice(0, ASK_MOST);
}
function seenCommand(op, req, said, ms, code) {
  commandsSeen.push({ n: ++commandN, at: Date.now(), op, ms, bytes: Buffer.byteLength(said), ...(code ? { code } : {}), ...(req?.part === true ? { part: true } : {}), ask: askOf(req), said: said.slice(0, SAID_MOST) });
  if (commandsSeen.length > COMMANDS_KEPT) commandsSeen.shift();
}
/**
 * souls#7173: `log`, the owner's log page's read (`../home/log-data.mjs`): the events after `since` with when each came
 * and the stream line it makes, the commands after `commands`, and where the Soul's client stands. It takes nothing,
 * syncs nothing and is not traced: the page is not the agent.
 */
function logOf(req) {
  const after = Math.max(Number(req.since ?? 0) || 0, 0), afterCommand = Math.max(Number(req.commands ?? 0) || 0, 0), ctx = lineCtx(), now = Date.now(), rows = rowsOf(copy);
  // A speaker by the name its body has in the copy, as the brief names those heard (`named`).
  const nameOf = (e) => (typeof e.name === 'string' ? e.name : typeof e.from === 'string' ? rows.get(e.from)?.name ?? null : null);
  const detail = (e) => { const { kind: _k, n: _n, ...rest } = e, text = JSON.stringify(rest); return text === '{}' ? null : text.slice(0, SAID_MOST); };
  return {
    ok: true, soul, startedAt: new Date(daemonStartedAt).toISOString(), connected: signedIn, cursor: eventN, commandCursor: commandN,
    events: logged.filter((e) => e.n > after).map((e) => ({ n: e.n, at: loggedAt.get(e.n) ?? null, kind: e.kind, ...(nameOf(e) ? { name: String(nameOf(e)).slice(0, 80) } : {}), line: lineOf(e, ctx), detail: detail(e) })),
    commands: commandsSeen.filter((c) => c.n > afterCommand),
    copy: { nodes: rows.size, cursor: state.cursor, syncs: syncs.length },
    wakes: { rules: wakes.rules.length, budget: wakes.budget, queued: wakes.queue.length, held: wakes.held.length,
      deliveredLastHour: wakes.delivered.filter((t) => now - t < 3_600_000).length, deliveredLastDay: wakes.delivered.filter((t) => now - t < 86_400_000).length },
    sequence: state.sequence, unanswered: state.unanswered.length, going: going.length, listener: listenerOf(), ...ageNow(),
  };
}
// #3705 (the former `receipt`): each intent this daemon sent, by sequence, with every answer it had, the newest kept;
// and the acts still going, newest last, that `stop` ends (an order stays until cancelled).
const receipts = new Map(), RECEIPTS_KEPT = 200, going = [], entriesAt = new Map();
const ANSWER_NAMES = ['', 'receipt', 'refused', 'accepted', 'resolved', 'unread'];
/** How an answer is named. #851: of an act nobody can say any more whether it was done, it is said so: neither done nor refused. */
const endName = (e) => (e.reason === NOT_KNOWN ? 'not-known' : ANSWER_NAMES[e.answer] ?? String(e.answer));
const ORDERS = new Set(['souls:hold', 'souls:follow', 'souls:queue']);
/** The world's words for where a thing is set down (`replica` `kinds/place.rs`, `Word`). */
const PLACE_WORDS = ['here', 'on', 'in', 'next_to', 'in_front_of', 'behind', 'against', 'facing', 'middle'];
/** A thing's or place's name in the copy, or null. */
const nameInCopy = (id) => { const r = namedRows(rowsOf(copy)).get(id); return r ? r.page ?? r.name ?? null : null; };
/** souls#7157: the things this Soul's own acts named, by id: `{sent, answered, name}` (ms; answered null while it goes). A
 *  change of a thing's state seen while its act goes, or within OWN_MS of its last answer, is this Soul's own. */
const ownActs = new Map(), OWN_MS = 5000, OWN_GOING_MS = 600_000;
const ownAct = (id, now) => { const o = ownActs.get(id); return !!o && (o.answered === null ? now - o.sent <= OWN_GOING_MS : now - o.answered <= OWN_MS); };
/** A walk to a point is marked on its receipt, whose `in_place` is then of the point (`pointCheck`); no field of the answer. */
/** soulsimulation#8796: what an act was given (a seat by its name), for a refusal's next step (`suggestionFor`, `awayNext`); no field of the
 *  answer. Of every act alike: one a plan, a rule or a habit sent is refused with the same words. */
const givenTo = (sequence, keep) => { if (keep[0].args) Object.defineProperty(receipts.get(sequence), 'args', { value: keep[0].args }); };
const pointWalk = (sequence, keep) => { if (keep.length === 1 && keep[0].point) Object.defineProperty(receipts.get(sequence), 'toPoint', { value: true }); };
function receiptSent(sequence, ranked, { target, replaces, words }) {
  if (target && words === undefined) for (const id of String(target).split(/\s+/)) if (ID.test(id)) {
    const name = nameInCopy(id) ?? ownActs.get(id)?.name; // memory's, for a thing its act uses up: when the act ends, the copy may have it no more
    ownActs.delete(id); ownActs.set(id, { seq: sequence, sent: Date.now(), answered: null, ...(name ? { name } : {}) });
    if (ownActs.size > RECEIPTS_KEPT) ownActs.delete(ownActs.keys().next().value);
  }
  receipts.set(sequence, { sequence, verbs: ranked, ...(target ? { target: String(target) } : {}), ...(replaces !== undefined ? { replaces } : {}), sentAt: new Date().toISOString(), answers: [] });
  if (words !== undefined) Object.defineProperty(receipts.get(sequence), 'words', { value: true }); // #8310: a word said, no act
  // soulsimulation/soulsimulation#10182: what a rise gets this Soul off when it moves on a course (a bus), for its answer
  if (ranked.some((v) => moveForm(v) === 'rise')) {
    const on = rideNow(rowsOf(copy));
    if (on) Object.defineProperty(receipts.get(sequence), 'rodeIn', { value: on.id });
  }
  // souls#6498: a leave of an activity the world runs, known when sent (the activity may be gone by its receipt): its
  // answers say it pending until the world lets this Soul go
  if (ranked.includes('activity:leave') && target) {
    const rows = rowsOf(copy), row = rows.get(String(target));
    if (row && worldRunOf(rows, row, runCtx())) {
      // A later join of this same activity has its own intent. A leave only answers the earlier membership.
      const join = row.members.find((m) => m.soul === ME)?.intent;
      Object.defineProperties(receipts.get(sequence), { runLeave: { value: true }, runJoin: { value: join } });
    }
  }
  entriesAt.set(sequence, keeper.entrySeq); // 0.133: the newest entry seen when it went; its own entries come after it
  if (receipts.size > RECEIPTS_KEPT) { const old = receipts.keys().next().value; receipts.delete(old); entriesAt.delete(old); }
  if (words === undefined && ranked[0] !== 'souls:cancel') going.push(sequence);
}
/** soul#424: a refusal's place as a receipt read gives it: a rider's says whether this Soul's body is still on the ride
 *  and when its seat next stands there (`receiptStand`). */
function stopOf(stand) {
  const rows = rowsOf(copy), body = rows.get(ME) ?? [...rows.values()].find((b) => b.soul === ME);
  return receiptStand(stand, { body, coursesOf: seatCoursesOf, courseAt: wire.courseAt, now: worldNowOrReal() });
}
/**
 * soulsimulation/soulsimulation#8122: a refusal's words as the world sent them (`sentDetail`: full ids, no names), kept
 * beside the answer that shows them with names, never in it: this daemon's readers of those words (the next step, a
 * wait, a place) are given these. `asSent`: a receipt as those readers take it; an answer with none kept has no words.
 */
const sentWords = new WeakMap();
const sentOf = (a) => (a ? sentWords.get(a) : undefined);
// The receipt itself stands behind the one it is read through: what it keeps out of its printed form (the command as
// it was sent, its arguments) is read as before.
const asSent = (r) => Object.create(r, { answers: { value: r.answers.map((a) => ({ ...a, detail: sentOf(a) })), enumerable: true } });
/** A next step's own words (`next`, `why`), with the names of what they speak of put back, for the person reading. */
const tryNamed = (t, rows) => (t ? Object.fromEntries(Object.entries(t).map(([k, v]) => [k, (k === 'next' || k === 'why') && typeof v === 'string' ? namedAgain(v, rows.values()) : v])) : t);
/** This Soul's standing orders (a follow): one the world ended is no act still going (`open-orders.mjs`). Those open when the
 *  process before this one ended still go on in the world: known here by their number, so `stop` ends them. */
const ordersLeft = ordersKept(state.orders);
for (const o of ordersLeft) {
  const at = new Date(o.until - ORDER_LASTS_MS).toISOString();
  receipts.set(o.sequence, { sequence: o.sequence, verbs: [o.verb], ...(o.target ? { target: o.target } : {}), sentAt: at, answers: [{ answer: 'receipt', at }] });
  going.push(o.sequence);
}
const ordersOpen = openOrders((sequence) => {
  const k = going.indexOf(sequence);
  if (k < 0) return;
  going.splice(k, 1);
  setImmediate(() => { if (!going.length) makeWay.idle(makeWayCtx()); });
}, { kept: ordersLeft, keep(orders) { if (orders.length) state.orders = orders; else delete state.orders; save(); } });
/** soulsimulation#12149: the places the world refused this Soul for a reason that stays. */
const shut = new ShutPlaces();
/** An act on one thing was answered: a place refused for what is wrong with the place is kept, one taken is forgotten. */
function shutAnswered(e, r) {
  if (!r?.target || r.verbs.length !== 1 || !ID.test(r.target)) return;
  if (e.answer === 1 || e.answer === 3) { if (['sit', 'lie'].includes(moveForm(r.verbs[0]))) shut.taken(r.target, r.args); return; }
  const reason = String(e.reason ?? '').replace(/^souls:/, ''), form = moveForm(r.verbs[0]); // an act that ends so has the engine's name before it
  if (e.answer !== 2 || !form || !reason.startsWith('place-')) return;
  const rows = rowsOf(copy), row = rows.get(r.target);
  if (!row) return;
  const m = metresFrom(rows, row.id, { placed: true, areas: false });
  shut.refused({ thing: row.id, form, args: r.args, reason, detail: e.detail }, { rows, entry: heldKinds()[row.entry ?? row.kind], beside: m ? [...rows.values()].filter((x) => x.id !== row.id && !x.soul && x.parent !== row.id && m(x) <= BESIDE_M).map((x) => x.id) : [] });
}
/** Whether an act goes on that this process's end would lose: any but a standing order, which the next process takes over. */
const midAct = () => going.some((s) => !ordersOpen.has(s));
function receiptAnswered(e) {
  inviteAnswered(e.sequence, e.answer);
  const r = receipts.get(e.sequence);
  // An accepted act the world gave a deadline (a form's run, a walk): when it ends at the latest, by this machine's clock.
  const at = new Date();
  // souls#6621: a walk's also says when it is expected to end (its route at its gait): `left_s` reads that, `ends_by`
  // stays the deadline. A world that does not say (an older one, or an act that is not a walk): the deadline's.
  const ends = e.left_ms !== undefined ? { ends_by: new Date(at.getTime() + e.left_ms).toISOString(),
    ...(e.expected_ms !== undefined ? { expected_by: new Date(at.getTime() + e.expected_ms).toISOString() } : {}),
    left_s: Math.round((e.expected_ms ?? e.left_ms) / 1000) } : {};
  if (r) {
    delete r.not_known;
    const got = { answer: endName(e), ...(e.reason ? { reason: e.reason } : {}), ...(e.detail ? { detail: e.detail } : {}), ...(e.stand ? { stand: e.stand } : {}), ...(e.step ? { step: e.step } : {}), ...(e.version ? { version: e.version } : {}), ...ends, at: at.toISOString() };
    if (sentWords.has(e)) sentWords.set(got, sentWords.get(e));
    r.answers.push(got);
  }
  shutAnswered(e, r);
  // #5377: a carry stopped by what its load met: the first clear point the world named, for the take's next (`nextStep`)
  const blocked = r && e.reason === 'souls:carry-blocked' ? blockedNext(sentWords.get(e)) : null;
  if (blocked?.via.length) { state.vias = Object.fromEntries([...Object.entries(state.vias ?? {}), [blocked.crew, blocked.via[0]]].slice(-8)); save(); }
  const order = r && ORDERS.has(r.verbs[0]) && e.answer === 1;
  // R5: an act of this Soul's that ends (not words, not a progress answer) is the client's `client:act-ended`, which a
  // wake rule (`wake add act-ended`) or a reflex can match: field 1 its sequence, 2 how it ended, 3 the reason.
  if (e.answer !== 3 && !order && going.includes(e.sequence)) {
    // The client's own word, so no actor: a rule never matches what its own Soul caused (`match.mjs`).
    fire({ name: ACT_ENDED, fields: { 1: e.sequence, 2: endName(e), ...(e.reason ? { 3: e.reason } : {}) }, actor: null, toMe: true, sequence: `act-${e.sequence}` });
  }
  if (e.answer !== 3 && !order) { const k = going.indexOf(e.sequence); if (k >= 0) going.splice(k, 1); }
  // souls#7157: its things' changes from now on are its own for OWN_MS
  if (e.answer !== 3 && r?.target) for (const id of r.target.split(/\s+/)) { const o = ownActs.get(id); if (o?.seq === e.sequence) o.answered = Date.now(); }
  // A cancel's receipt: what it named has ended. So has an order when the world refuses its cancel because none such is open
  // (another act's own answer may still be on its way: that one ends it).
  if (r?.replaces !== undefined && (e.answer === 1 || (e.answer === 2 && e.reason === 'order-not-open' && ORDERS.has(receipts.get(r.replaces)?.verbs[0])))) ordersOpen.closed(r.replaces);
  // soulsimulation#8941: a step aside refused tries the other side once (not while another act of mine is going); an act
  // of mine ended, a step aside kept while it went is taken now if I still stand in that way
  if (e.answer !== 3) setImmediate(() => { makeWay.answered(e.sequence, e.answer, e.reason ?? null, { busy: going.length > 0 }); if (!going.length) makeWay.idle(makeWayCtx()); });
}
let copyVersion = null, shown = new Map(); // the copy's version, and the rows the last answer saw
let shownVersion = null; // the version the last answer showed the model: an intent's basis (R8)
let stopped = 0; // acts stopped locally, for the trace
// R10: on the steady clock, when the copy was last confirmed current, when its version last changed, and since when
// (and why) it has not been known current; null while it is.
const startedAt = performance.now();
let confirmedAt = null, asOf = null, changedAt = null, cutAt = startedAt, cutWhy = 'not-connected';
// K08: a copy loaded from disk (K07) is as old as its last confirmation before the stop (`heldSince`, steady clock), and
// its gap says `loaded` until the world first confirms it (`gapWhy`), or `token-refused` once the world has refused the
// token (soulsimulation#10112): no waiting mends that, pairing again does.
let heldSince = startedAt, loadedCopy = false;
// soulsimulation#10109: the first read of this start is still to come (`readAge`); its wait, while it goes on.
let firstRead = true, firstWait = null;
const gapWhy = () => (loadedCopy && confirmedAt === null && !['replaced', 'token-refused', ARCHIVED].includes(cutWhy) ? 'loaded' : cutWhy);
/** soulsimulation#9693: an answer's age while the world is archived says so in its gap. */
const sayArchived = (age) => (archived && age.gap ? { ...age, gap: { ...age.gap, say: archivedWords() } } : age);
/** When a copy found not current at `t` stopped being known current: no later than FRESH_MS past its last confirmation,
 *  where a read's answer already counted its gap from (`unconfirmed`), so the gap a later answer gives only grows. */
const cutSince = (t) => (confirmedAt === null ? t : Math.min(t, confirmedAt + FRESH_MS));
let laggingAt = null; // when the socket, frames still arriving, was found behind on a sync's answer (#4979)
// A link found behind: until a whole sync is answered within SYNC_WITHIN again, a socket on it is given up only after
// SLOW_QUIET with nothing received (#4979), not SYNC_WITHIN (#4980's bound on a link that kept up).
let slowLink = false;
const SLOW_QUIET = 60_000;
// A frame heard within this of a sync's start was on its way before an answer could be late, as on any link: it shows
// the socket was alive when it asked, not that frames still arrive ahead of a late answer (`awaitAnswer`).
const IN_FLIGHT = 1_000;
const traceFile = openTrace(rt.dir, { appender });
const trace = { ...traceFile, write: (record) => ended || traceFile.write(record) };
// A creator's recent commands, refused or not (`souls-god trace`): kept on disk beside the state, so a restart keeps them.
const creatorTrace = seat.grant.actor === 'creator' ? openCreatorTrace(rt.dir) : null;
const UNTRACED = new Set(['trace', 'made', 'stats', 'pending', 'status', 'stop']);
const rankedOf = new Map(); // sequence → how many verbs it ranked, until answered
const editsWaiting = new Map(); // G7: an edit's sequence → what its answer is handed to
/** soul#196: the most a plan step refused as held waits for this Soul's own sit or lie still under way to end. */
const SIT_END_MS = 60_000;
const movesOf = new Map(); // sequence → its move's form (C14), until answered: a receipt says whether the body sits
const joinsOf = new Set(); // own join sequences: only a successful receipt requests a post-birth copy

// --- The socket to the gateway ------------------------------------------------------------------------------------
// soulsimulation/soulsimulation#11063: a Soul's token the world refuses for good (`../home/taken.mjs`). A creator's seat, an
// operator's and a hosted chat's have their own words. `wasTaken`: noted by a run before this one, so one refusal is enough.
const endsTaken = () => seat.grant.actor !== 'creator' && !operating && process.env.SOULS_HOSTED !== '1';
let wasTaken = takenFrom(home, soul) !== null, takenGone = false; // the note, also one about an older token, goes at the first sign-in
const isTaken = () => endsTaken() && refusals >= (wasTaken ? 1 : 2);
const TAKEN_TOLD_MS = 500, TAKEN_ASKED_MS = 8000;
/** Waits for the world's word on a Soul noted as taken: whether it still is (false too when the world does not answer). */
async function askedTaken() {
  for (const end = performance.now() + TAKEN_ASKED_MS; wasTaken && !isTaken() && performance.now() < end;) await new Promise((ok) => setTimeout(ok, 20));
  return isTaken();
}
let ws = null, signedIn = false, attempt = 0, refusals = 0, stopping = false, since = Date.now(), signedInAt = 0;
let replacedAt = null; // when another client of this Soul took it, while this daemon waits for its next command
let unopened = 0; // dials since the last that opened a socket
let retryTimer = null, gaveUpAt = -Infinity; // the next sign-in (or ask whether the Soul is free); a sign-in given up
let lostAt = null; // #4977: when a signed-in socket was lost, until the next is current
// souls#6351: since the first drop after the last sign-in (null while signed in), and whether the retry waiting is a
// plain drop's, which a command from the agent cuts short (never a refused token's or a replaced client's).
let downSince = null, dropRetry = false;
// soulsimulation#9693: since when this client knows that its world is archived (`archived.mjs`), else null; and when its
// address was last asked, and is asked next while this client is down (null: up). Archived, no socket is dialled, and an
// act is refused by name instead of held.
let archived = null, archivedAsked = -Infinity, archivedAsking = false, archivedDue = null, wasArchived = false; // `wasArchived`: told so, and not yet told that it is back
const archivedWords = () => archivedSay({ name: shown.get(ME)?.name ?? null, creator: seat.grant.actor === 'creator' });
const refuseHeld = () => { if (archived) for (const q of queued.splice(0)) refusedHere(q.sequence, ARCHIVED, q.world ?? q.sequence, archivedWords()); };
function askIfArchived() {
  if (archivedAsking || stopping) return;
  archivedAsking = true;
  archivedAsked = Date.now();
  askArchived(seat.gateway).then((is) => {
    archivedAsking = false;
    if (stopping || signedIn) return;
    if (is === true && !archived) {
      archived = { at: Date.now() };
      wasArchived = true;
      lostAt ??= Date.now(); // a client started in an archived world lost no socket: its owner is told all the same when the world is back
      cutWhy = ARCHIVED;
      dropRetry = false;
      log('the world is archived; its address is asked again now and then');
      note({ kind: 'disconnected', why: ARCHIVED, say: archivedWords() });
      refuseHeld();
    }
    if (!archived) return; // the usual retry goes on
    clearTimeout(retryTimer);
    if (is === false) { // it answers for the world again
      archived = archivedDue = downSince = null;
      attempt = 0;
      cutWhy = 'not-connected';
      log('the world is no longer archived: signing in');
      if (!ws) connect();
    } else retryTimer = setTimeout(askIfArchived, archivedWait());
  });
}
// souls#6544: the gateway refused this client as under its world's floor (`client.too-old`, in its first frame). Until a
// newer client takes over, status and every act answer `client-too-old`, and the daemon dials again only after
// TOO_OLD_RETRY_MS: the upgrade, not a retry, is what lets it in.
let tooOld = null;
const TOO_OLD = 'client.too-old', TOO_OLD_RETRY_MS = 15 * 60_000;
/** souls#6544: the version this client says on its socket: the copy running, else the home's (what `status` reports). */
const saidVersion = () => { try { return CLIENT.version ?? clientVersions(home).local; } catch { return CLIENT.version; } };

let sentAt = -Infinity; // when an intent last went, on the steady clock
function send(bytes, sequence, ranked, world = sequence) {
  sentAt = performance.now();
  // #4978: what went on this socket and is unanswered, for a replaced one's refusals; the newest handed to a socket.
  ws.sent = (ws.sent ?? []).filter((x) => state.unanswered.includes(x.sequence));
  ws.sent.push({ world, sequence });
  state.sent = Math.max(state.sent ?? 0, world);
  // Written down before it goes, so neither a drop nor a restart sends it again.
  state.unanswered.push(sequence);
  save();
  counts.sent++;
  rankedOf.set(sequence, ranked);
  trace.write({ k: 'send', seq: sequence, ranked, verbs: receipts.get(sequence)?.verbs?.slice(0, 5).map((v) => String(v).slice(0, 60)) }); // #6201: the dashboard's acts
  ws.send(bytes);
}

// --- #4978: one numbering for every client of this Soul -----------------------------------------------------------
// Two clients of one Soul (its token in two homes) take turns holding it, and the world numbers its intents once: a
// second intent under a sequence it has seen is a repeat of the first, answered with the first's answer. The gateway
// tells each sign-in the newest sequence sent for the Soul; a client that took it from another numbers after that.

/** Whether `sequence` is one another client of this Soul numbered. */
const foreign = (sequence) => state.foreign.some(([from, to]) => sequence >= from && sequence <= to);
/** A sequence this client numbered and the world never took (refused before it, by name): the other client may take
 *  it, so an answer under it is not this client's. */
function lent(sequence) {
  state.foreign.push([sequence, sequence]);
  if (state.foreign.length > 64) state.foreign.shift();
}

/** The world's numbers of this client's own intents (`numbers.mjs`). */
const numbers = worldNumbers(ordersLeft.filter((o) => o.number !== undefined).map((o) => [o.sequence, o.number]));
/**
 * Signed in, told the newest sequence sent for this Soul (by whichever client): if another client numbered past this
 * one's, the range between is its, and the acts held for this sign-in go under sequences after it. Their agents keep
 * the sequences they were told: the answers come under those.
 */
function numberAfter(newest, why = 'another client of this Soul numbered') {
  const own = state.sent ?? state.sequence - queued.length; // the newest this client handed to a socket
  if (!Number.isSafeInteger(newest) || newest <= own) return;
  state.foreign.push([own + 1, newest]);
  if (state.foreign.length > 64) state.foreign.shift();
  state.sequence = numbers.after(newest, queued, state.alias);
  log(`${why} up to ${newest}: this one's acts go on from ${newest + 1}`);
  save();
}
/** soulsimulation/soulsimulation#11824: an act of this client's, new to the world, that the world calls an old one: another client numbered
 *  past it, and the gateway did not say so (it had started again since). The next goes under the time in seconds, as the
 *  first of a client without notes. A number of the clock's own size that is too low goes a long step up instead: the
 *  other computer's clock is ahead, or it has taken such a step. */
const OLD_NUMBER = 'intent.stale-seq', STEP_UP = 1e9;
let agreed = 0, answeredTop = 0; // up to here this client's numbers were too low, and are dealt with; the highest of its numbers with an answer
function numberedTooLow(world) {
  if (world <= agreed) return;
  agreed = state.sent ?? state.sequence;
  numberAfter(agreed < STEP_UP ? Math.max(byClock(), STEP_UP) : agreed + STEP_UP, 'the world has answered this Soul');
}
const TOO_LOW_SAID = 'it was not done: another computer has played this Soul since, and this one numbered its acts too low. That is put right now. Send it again.';

/** An own intent that never reached the world (sent or to go under `world`), refused here by name, as the gateway's
 *  refusal of it would be. */
function refusedHere(sequence, reason, world, detail) {
  lent(world);
  neverSent.add(sequence);
  if (state.alias[world] !== undefined) delete state.alias[world];
  const k = state.unanswered.indexOf(sequence);
  if (k >= 0) { state.unanswered.splice(k, 1); counts.answered++; }
  trace.write({ k: 'answer', seq: sequence, cause: causeOf(2, reason, rankedOf.get(sequence)), achieved: false, code: String(reason).slice(0, 60) });
  rankedOf.delete(sequence); movesOf.delete(sequence); joinsOf.delete(sequence);
  // souls#7290: it never reached the world, so it never ran: its message stays open for the agent's next act or ack
  if (serving.has(sequence)) { serving.delete(sequence); replacedBy.delete(sequence); }
  save();
  const answered = { kind: 'answer', sequence, version: null, answer: 2, reason, ...(detail ? { detail } : {}) };
  note(answered);
  keyAnswered(answered);
  editsWaiting.get(sequence)?.(answered);
}

// --- #851: what became of an act without an answer ----------------------------------------------------------------
/** The number the world has an own intent under (`numberAfter`). */
const worldOf = (s) => Number(Object.keys(state.alias).find((w) => state.alias[w] === s) ?? s);
const asks = actAsks({
  // A cancel that names itself: it changes nothing. A reflex (no act of the agent's), and none of this socket's own
  // intents: one it is asked about stays unanswered until its own end comes.
  ask(s) {
    if (!signedIn || !ws) return false;
    const n = BigInt(worldOf(s));
    ws.send(wire.wireIntent(scope, seat.grant.counter, 'souls:cancel', n, unhex(state.cursor ?? ''), BigInt(Number.MAX_SAFE_INTEGER), '', undefined, undefined, undefined, true, n));
    return true;
  },
  cancels: (s) => receipts.get(s)?.verbs[0] === 'souls:cancel',
  going: (s) => underWay(receipts.get(s)),
  never(s) { refusedHere(s, NOT_DONE, worldOf(s), NOT_DONE_SAID); awayControl.received(s, { phase: 'refused', code: NOT_DONE }); },
  lost(s, why) {
    const k = state.unanswered.indexOf(s);
    if (k >= 0) { state.unanswered.splice(k, 1); counts.answered++; }
    trace.write({ k: 'answer', seq: s, cause: causeOf(5, NOT_KNOWN, rankedOf.get(s)), achieved: false, code: NOT_KNOWN });
    rankedOf.delete(s); movesOf.delete(s); joinsOf.delete(s);
    serving.delete(s); replacedBy.delete(s); // its message stays open: its agent looks, and answers it
    save();
    const answered = { kind: 'answer', sequence: s, version: null, answer: 5, reason: NOT_KNOWN, detail: notKnownSaid(why) };
    awayControl.received(s, { phase: 'unread', code: NOT_KNOWN });
    note(answered);
    keyAnswered(answered);
  },
  open(s) { const r = receipts.get(s); if (r && !(r.answers.length && r.answers.at(-1).answer !== 'accepted')) { r.not_known = notYetSaid(s); log(`act ${s}: not known yet whether it was done; the world is asked again`); } },
});
/** The older acts without an answer that a sign-in did not ask about. */
let notAsked = [];
/** Which acts are asked about: a Soul's own, and not its join, which has its own way back (`joinStands`). */
const askable = (s) => seat.grant.actor !== 'creator' && !joinsOf.has(s) && receipts.get(s)?.verbs[0] !== 'life:join';
/** `receipt <s>` of an act with no end here: the world is asked, when it has had the time to answer it itself. */
async function askedNow(s, r) {
  if (!askable(s) || !signedIn || !Number.isSafeInteger(s) || s < 1 || s > state.sequence || foreign(worldOf(s)) || queued.some((q) => q.sequence === s)) return;
  const last = r?.answers.at(-1), gone = Date.now() - SAID_WITHIN;
  if (r && !r.not_known && (last ? last.answer !== 'accepted' || !(Date.parse(last.ends_by) < gone) : Date.parse(r.sentAt) > gone)) return;
  // One this process has no receipt of: sent before it started, or too long ago.
  if (!r) receipts.set(s, { sequence: s, verbs: [], sentAt: null, answers: [] });
  await asks.now(s);
}

/** The agents' socket's frame limit (`replica` `intent_limits.txt`); a creator's larger edit goes by `sendBulk`. */
const INTENT_MOST = 4096;

/** A creator's bulk edit (#3695) by the gateway's `POST /v2/creator-edit`: null when it was taken (its answer comes on
 *  the socket), else the refusal's name. Its bytes are never logged. */
/** #3697: a creator's upload, by the gateway's `POST /v2/creator-upload`: G6's check in a child process, metadata
 *  stripped, the hold point. The answer `{hash, state: allowed|held}` or the refusal; the token never leaves here. */
async function upload(req) {
  if (seat.grant.actor !== 'creator') return { ok: false, code: 'upload.not-the-creator', detail: 'this home holds a Soul\'s token, not a creator\'s' };
  let body;
  try { body = readFileSync(String(req.path ?? '')); } catch (e) { return { ok: false, code: 'file-unreadable', detail: `${req.path}: ${e.code ?? e.message}` }; }
  const u = new URL(seat.gateway);
  u.protocol = u.protocol === 'wss:' ? 'https:' : u.protocol === 'ws:' ? 'http:' : u.protocol;
  const base = u.pathname.replace(/\/v2\/ws$/, '');
  u.pathname = `${base}/v2/creator-upload`;
  u.search = ''; u.hash = '';
  try {
    const r = await fetchFresh(u, { method: 'POST', headers: { authorization: `Bearer ${seat.token}`, 'content-type': 'application/octet-stream' }, body, signal: AbortSignal.timeout(30_000) });
    let a = {};
    try { a = await r.json(); } catch { /* not JSON */ }
    if (r.status !== 200) return { ok: false, code: a.refused ?? `upload.http-${r.status}`, ...(a.detail ? { detail: a.detail } : {}) };
    u.pathname = `${base}/v2/uploads/${a.hash}`;
    return { ok: true, ...a, ...(a.state === 'allowed' ? { url: u.href } : {}) };
  } catch {
    return { ok: false, code: 'upload.unreachable', detail: 'the gateway did not answer' };
  }
}

/** souls#6471: the world's uploads and its quota (`GET /v2/uploads`), or one removed by hash (`DELETE
 *  /v2/uploads/<hash>`), the creator's; the gateway's answer, or its refusal with what it names (`kind`, the quota's
 *  figures). The token never leaves here. */
async function uploads(req) {
  if (seat.grant.actor !== 'creator') return { ok: false, code: 'upload.not-the-creator', detail: 'this home holds a Soul\'s token, not a creator\'s' };
  const remove = req.remove === undefined ? null : String(req.remove);
  if (remove !== null && !/^1220[0-9a-f]{64}$/.test(remove)) return { ok: false, code: 'upload.unknown', detail: 'a hash is 1220 and 64 hex digits' };
  const u = new URL(seat.gateway);
  u.protocol = u.protocol === 'wss:' ? 'https:' : u.protocol === 'ws:' ? 'http:' : u.protocol;
  u.pathname = `${u.pathname.replace(/\/v2\/ws$/, '')}/v2/uploads${remove ? `/${remove}` : ''}`;
  u.search = ''; u.hash = '';
  try {
    const r = await fetchFresh(u, { method: remove ? 'DELETE' : 'GET', headers: { authorization: `Bearer ${seat.token}` }, signal: AbortSignal.timeout(15_000) });
    let a = {};
    try { a = await r.json(); } catch { /* not JSON */ }
    if (r.status !== 200) { const { refused, ...rest } = a; return { ok: false, code: refused ?? `upload.http-${r.status}`, ...rest }; }
    return { ok: true, ...a };
  } catch {
    return { ok: false, code: 'upload.unreachable', detail: 'the gateway did not answer' };
  }
}

async function sendBulk(bytes, sequence) {
  state.unanswered.push(sequence);
  save();
  counts.sent++;
  trace.write({ k: 'send', seq: sequence, ranked: 1, bulk: bytes.length });
  const u = new URL(seat.gateway);
  u.protocol = u.protocol === 'wss:' ? 'https:' : u.protocol === 'ws:' ? 'http:' : u.protocol;
  u.pathname = u.pathname.replace(/\/v2\/ws$/, '') + '/v2/creator-edit';
  u.search = ''; u.hash = '';
  try {
    const r = await fetchFresh(u, { method: 'POST', headers: { authorization: `Bearer ${seat.token}`, 'content-type': 'application/cbor' }, body: bytes, signal: AbortSignal.timeout(EDIT_WITHIN) });
    if (r.status === 202) return null;
    let code = `edit.bulk-${r.status}`;
    try { code = (await r.json()).refused ?? code; } catch { /* not JSON */ }
    return code;
  } catch {
    return 'edit.bulk-unreachable';
  }
}

/** Signed in and current: intents go now, and (once a socket) the subscription to what this Soul hears (C6). */
function current() {
  const away = signedIn ? 0 : Date.now() - (state.heardAt ?? 0); // since the world's last word, this process's or the one before
  if (!signedIn) { signedInAt = Date.now(); listeningSaid = false; toldRead.clear(); passed = []; updateCheck(signedInAt); } // a new sign-in knows nothing yet
  if (!signedIn) backAt = (state.heardAt === undefined ? Date.now() - stateWritten : away) <= GAP_MOST_MS ? performance.now() : null;
  signedIn = true;
  sayListening();
  tellRead();
  // #4977: a `wait` under way is told the connection is back, and how long it was gone.
  if (lostAt !== null) {
    const gap = Date.now() - lostAt;
    lostAt = null;
    note({ kind: 'reconnected', gap_ms: gap, say: wasArchived ? 'The world is back: it is no longer archived, and the client is connected to it again. Acts sent while it was archived were refused: send again what is still wanted.'
      : `The client is connected to the world again after ${Math.round(gap / 100) / 10} s; acts held meanwhile go now.` });
    wasArchived = false;
  }
  refusals = 0; // not `attempt`: a resumed stream is current before its first sync, which may still be refused (`syncAnswer`)
  while (closes.length > 0 && signedIn) { const line = closes.shift(); if (line.startsWith('{"close"')) passOn({}); ws.send(line); }
  nextClose();
  hearing();
  // #9143: a client started again says its lines; so does any that was away long enough to have missed an offer whole
  if (linesAgain || away >= MISSED_MS) for (const [thing, place] of lines.places) note({ kind: 'line', what: 'place', thing, place, role: lines.roles.get(thing), again: true, ...(away >= MISSED_MS ? { off_s: Math.round(away / 1000) } : {}) });
  linesAgain = false;
  // #851: what went on a socket before this one and has no answer. An own one still kept for it comes first.
  notAsked = asks.back(state.unanswered.filter((s) => askable(s) && !ws.sent?.some((x) => x.sequence === s)), (s) => signedIn && state.unanswered.includes(s));
  if (notAsked.length) log(notAskedSaid(notAsked));
  rejoinGo();
  while (queued.length > 0 && signedIn) {
    const q = queued.shift();
    try { awayControl.authorize(q.authority, q.automatic); send(q.bytes, q.sequence, q.ranked, q.world); awayControl.sent(q.authority, q.sequence, q.verbs); }
    catch (e) { refusedHere(q.sequence, e.code, q.world ?? q.sequence); }
  }
  follow();
  scheduleWorld();
}

/** Follow this principal's current body; the world alone resolves private audience authority. */
function hearing() {
  if (!ws || !signedIn) return;
  const body = [...rowsOf(copy).values()].find((r) => r.soul === ME)?.id ?? ME;
  if (ws.hearing === body) return;
  const [s, n] = body.split('-');
  // At the `sampled` level: a steady walk is thinned to a sample a world second, so a walking body's applied record is up
  // to a second behind the world's and the next compare brings it. `full` sends every sample, at more bytes than
  // following by hash takes and over twice its CPU (soulsimulation/soulsimulation#7611).
  ws.send(wire.wireSubscribe(unhex(s), BigInt(n), BigInt(HEARING_BUDGET)));
  ws.hearing = body;
  // A socket's first subscription: items reach it only once the world's view tier has it, which its grant says, and a
  // change before that comes in no item. So the copy's follow waits for the grant, and the grant brings one. (A later
  // subscription replaces one already granted, whose items flow meanwhile.)
  if (ws.granted) return;
  const sock = ws;
  clearTimeout(sock.granting);
  sock.granting = setTimeout(() => { if (ws === sock) granted(); }, GRANT_WITHIN);
}

/** The socket's first hearing is granted (or refused, or its grant is overdue): the copy follows, from after it. */
function granted() {
  if (!ws || ws.granted) return;
  ws.granted = true;
  clearTimeout(ws.granting);
  ws.granting = null;
  followWanted = true;
  follow();
}

/**
 * R9b: the copy brought current by hash once an entry changed the world near it, or after a drop (the items missed
 * while away are not replayed). One at a time: entries that arrive during a sync ask for one more after it.
 * #1960: `owed` is the newest version a receipt of this Soul's or an entry named since sign-in; a follow that ends
 * behind it (the world answered from a seal before that tick) follows again FOLLOW_AGAIN_MS later (`followsAgain`).
 */
let followWanted = false;
let followWhy = 'other'; // APPLY: why the next follow was asked for (`apply.why`)
let owed = 0, again = 0, againTimer = null;
// The newest version this Soul's own receipts named since sign-in: an answer after its own write waits for it.
let ownOwed = 0;
// #8243 (APPLY): the newest version an own act that ran over time (a walk, a form's run: accepted before it ended) ended
// at. The stream thins a moving body's samples, and the body may settle just after the end, so where the act left it is
// a compare's to confirm: a read after it waits for a compare at or past it, as without APPLY (a follow then).
let ownEnded = 0;
// A refresh's waiters (an answer bringing the copy current) when it ended behind `owed`: handed to the follow again,
// so an answer after this Soul's own write or edit shows it, not the seal before it.
let carried = [];
const owe = (sequence) => { keeper.owe(sequence); if (sequence > owed) { owed = sequence; again = 0; } };
/** What the copy is at, for what is read once per change of it: its version, and how many applies changed it since the
 *  daemon began (an entry applied changes what the copy holds, not the version its last compare was at). */
let applies = 0;
const copyAt = () => (applies ? `${copyVersion}+${applies}` : copyVersion);
const askFor = (why) => { followWanted = true; followWhy = why; follow(); };
/**
 * souls#7239 (APPLY): the copy kept by applying the stream's entries (`sync/keep.mjs`): when an entry is applied or
 * held, what is applied again after a compare (a seal lags the stream), a body that comes near fetched alone, and
 * nothing applied while an own join waits for its copy. Without APPLY it keeps only the newest entry seen.
 */
const keeper = new Keep({ copy, on: APPLY, audit: APPLY_AUDIT, me: () => ME, nearTries: FOLLOW_AGAIN_MOST, log,
  version: () => sequenceOf(copyVersion), comparing: () => !!syncing, joining: () => joinsOf.size > 0, canAsk: () => !!ws && signedIn,
  follow: askFor, changed: () => turnsSoon(),
  // #8184: a thing's pending timers, which no record holds, for when it next changes
  heard: (e) => keepTimers(timersHeld, e),
  // K07: the saved copy holds what the copy now names, under the hashes answer the copy took for it.
  took: (r) => {
    applies++;
    for (const [ask, answer] of r.frames) copySaver.took(ask, answer);
    copySaver.synced({ hashes: r.hashes, version: copyVersion, cursor: state.cursor, changed: true, held: r.held, heldBytes: r.heldBytes, asOf: wallOf(asOf) });
  },
  near: {
    askRoots: () => { const n = ++asked; ws.send(wire.wireSyncScope(BigInt(n))); return n; },
    ask: (hashes) => { const n = ++asked; ws.send(encode(new Map([[20, n], [22, hashes.map(unhex)]]))); return n; },
    took: (hashes, bytes) => { const ask = encode(new Map([[22, hashes.map(unhex)]])); takeRecords(copy, bytes, ask); copySaver.took(ask, bytes); },
  } });
counts.apply = keeper.counts;
/** The version the copy holds: the last sync's, or past it (APPLY) the last entry applied since, every one before it
 *  applied (for what the stream covers: bodies near this Soul). */
const atNow = () => keeper.at();
/** Whether the copy holds the change at version `v` (the entry of sequence v − 1). */
const holds = (v) => keeper.holds(v);
/** APPLY: the least version named since the last sync's that the copy does not hold (none: Infinity). */
const lacking = () => keeper.lacking();
/** This Soul's own acts' changes are in the copy: the newest version its receipts named, and (APPLY) no version named at
 *  or before it lacking, and a compare past the end of its last act that ran over time (`ownEnded`).
 *  soulsimulation/soulsimulation#8243: a walk whose last change was not applied ends with an entry held as it is
 *  (`souls:move-ended`); the walk's end alone held, a read showed the body before that change. */
const ownHeld = () => holds(ownOwed) && (!APPLY || (lacking() > ownOwed && sequenceOf(copyVersion) >= ownEnded));
function follow() {
  if (!followWanted || syncing || !ws || !signedIn || ws.granting) return;
  followWanted = false;
  counts.follows++;
  startSync(ws, 'follow');
}

/** R13: a text frame, the mailbox's: a message for this Soul, noted once. */
function onText(text, sock) {
  let f;
  try { f = JSON.parse(text); } catch { return; }
  if (f.inbox) {
    // #5864: the gateway's word on this Soul's bell rides in the inbox frame; kept with the next durable save.
    if ('bell' in f.inbox) state.bell = bellOf(f.inbox.bell);
    try {
      const had = new Set(inbox.data.items.map((i) => i.id));
      if (inbox.receive(f.inbox, ack => sock.send(JSON.stringify(ack)))) { standIn(inbox.data.items.filter((i) => !had.has(i.id))); for (const w of wakers.splice(0)) w(); }
      invitesSeen().catch(invitesFailed);
    } catch { log('inbox durable save or acknowledgment failed; frame remains replayable'); }
    return;
  }
  // #5864: the gateway's answer to this client's own bell change, on this socket alone.
  if (f.bellAnswer) { for (const w of [...bellWaiters]) w(f.bellAnswer); return; }
  if (f.mailbox?.refused === 'mailbox.busy') { frameRefused(f.mailbox, sock); return; }
  if (onPrayerText(f)) return;
  // #4978: another client took the Soul; the gateway read this socket's intents up to `read`. One sent after never
  // reached the world: refused here by name, as the gateway refuses one it reads then.
  if (Number.isSafeInteger(f.replaced?.read)) {
    for (const x of sock.sent ?? []) if (x.world > f.replaced.read && state.unanswered.includes(x.sequence)) refusedHere(x.sequence, 'agent.replaced', x.world);
    return;
  }
  const m = f.mail;
  if (!m || typeof m.id !== 'string' || !arePlain(m.id)) return; // its id stands in the commands that answer it
  if (closeAgain(m.id, sock)) return;
  mailTime.given(m.id, m.at);
  letMailGo(); // its `at` tells how late it is at the directory
  if (mail.has(m.id)) {
    // given again (a new sign-in): the gateway forgot it was read, so it is told again
    if (readMail.has(m.id)) { toldRead.delete(m.id); tellRead(); }
    return;
  }
  if (seat.grant.actor === 'creator') Object.assign(m, splitAbout(m.text)); // what the page had selected, beside the words
  if (m.said) { saidAt = Date.now(); saidOf.set(m.id, m.said); if (saidOf.size > 50) saidOf.delete(saidOf.keys().next().value); }
  mail.set(m.id, m);
  if (closedMail.get(m.id) === 'expired') { // open there after all: an act's end does not call it closed, and no chat is told that it is over
    closedMail.delete(m.id);
    notOver(m.id);
  }
  mailGot.set(m.id, Date.now());
  log(`message ${m.id}`); // never its words
  note({ kind: 'mail', id: m.id, text: String(m.text), at: m.at, ...meantFor(m) });
}

/**
 * R13: the message `id` closed with its act's outcome, now or at the next sign-in. A reply (C15) rides on the close:
 * the directory reads only id, state and outcome, and the gateway passes the close to the owner's page as it is.
 */
function closeMail(id, state, outcome) {
  const reply = replyOf.get(id);
  const line = JSON.stringify({ close: { id, state, outcome, ...(reply ? { reply } : {}) } }), m = mail.get(id);
  forgetMail(id, state);
  if (Number.isFinite(m?.at)) overHolds(m.at); // answered: what came before it is told no more
  keepEnd(closedEnds, id, state, outcome, Boolean(reply), Date.now()); // #5924: for one reply after the close
  log(`message ${id} closed ${state} (${outcome})`);
  sendClose(id, line, m);
}
/** The close of message `id` goes to the gateway now, after those that wait their turn, or at the next sign-in. One with
 *  the reply that came after it takes the place of a close that has not gone, or waits to go again, and is then that
 *  message's first. */
function sendClose(id, line, m) {
  const before = closeSent.get(id);
  closeSent.set(id, { line, on: null, m: m ?? (before?.waits || before?.on === null ? before.m : undefined) });
  if (!closesDue.includes(id)) closesDue.push(id);
  nextClose();
}
function nextClose() {
  if (closeTimer || !ws || !signedIn || !closesDue.length) return;
  const id = closesDue.shift(), c = closeSent.get(id);
  if (!c) return nextClose();
  c.on = ws; c.waits = false; passOn({ id });
  ws.send(c.line);
  closeTimer = setTimeout(() => { closeTimer = null; nextClose(); }, CLOSE_EVERY_MS);
}
/**
 * soulsimulation/soulsimulation#6585: the gateway had no room for a frame and says which: `of`, its first key, and the `id` of
 * a close or the `n` of a request. Nothing came of it, so that one goes again and no other: a close after 1, 2, 4 ... 32
 * seconds, longer than the minute the gateway counts, or at the next sign-in when there is none then. Refused still, the
 * agent, whose `ack` said `ok`, is told that it was not taken.
 */
function frameRefused({ id, n }, sock) {
  if (Number.isInteger(n)) { passed = passed.filter((p) => p.n !== n); prayerRefused(n); return; }
  if (typeof id !== 'string') { closeBusy(); return; } // an older gateway names nothing
  passed = passed.filter((p) => p.id !== id);
  const c = closeSent.get(id);
  if (c?.on !== sock || c.waits) return; // a prayer's answer noted (it is given again), or one sent anew since
  c.refused = (c.refused ?? 0) + 1;
  if (c.refused > CLOSE_TRIES) { closeLost(id, c); return; }
  c.waits = true;
  setTimeout(() => {
    if (closeSent.get(id) !== c || closesDue.includes(id)) return; // sent anew since, as at a new sign-in (`closeAgain`)
    closesDue.push(id); nextClose();
  }, CLOSE_EVERY_MS * 2 ** (c.refused - 1)).unref();
}
/**
 * The close `c` of message `id` was refused every time, and the agent is told (`closeRefusedSay`). `what` came of it: the
 * message is `open` again; `over`, its 15 minutes ran out meanwhile and the directory closed it, so it is not opened, or
 * this would go round once a minute for as long as the gateway is full; or the message was closed before and its `reply`
 * was lost, which may go once more while its time lasts (`reply-over`: no more).
 */
function closeLost(id, c) {
  closeSent.delete(id);
  const end = closedEnds.get(id);
  let what;
  if (!c.m) {
    what = end && Date.now() - end.at < REPLY_AFTER_CLOSE_MS ? 'reply' : 'reply-over';
    if (end) end.replied = false;
  } else {
    closedEnds.delete(id);
    if (mailTime.late(c.m.at)) { what = 'over'; closedMail.set(id, 'expired'); }
    else { what = 'open'; closedMail.delete(id); mail.set(id, c.m); readMail.add(id); toldRead.add(id); mailTime.given(id, c.m.at); }
  }
  log(`message ${id}: the gateway had no room for its ${c.m ? 'close' : 'reply'} (${what})`);
  note({ kind: 'close-refused', id, what, say: closeRefusedSay(id, what) });
}
/**
 * The gateway had no room for a frame. Its close goes once more only when no other frame can be meant: a close repeated
 * that was taken would count as the one reply after it, and a later real reply would be lost. Otherwise the message is
 * still open at the directory, given again at the next sign-in, and closed then (`closeAgain`).
 */
function closeBusy() {
  const now = performance.now(), may = passed.filter((p) => now - p.at < BUSY_WITHIN_MS);
  if (may.length !== 1 || !may[0].id) return;
  passed = [];
  if (!closesDue.includes(may[0].id)) closesDue.unshift(may[0].id);
  nextClose();
}
/**
 * soulsimulation/soulsimulation#10193: whether message `id`, given on `sock`, is one this daemon closed. The gateway gives
 * what is open again at each sign-in, so its close was lost with the connection, or is on its way: it is no new message,
 * and the agent is not handed it again. A close that went on an earlier socket goes once more; the directory takes one.
 */
function closeAgain(id, sock) {
  if (mail.has(id) || !closedMail.has(id) || closedMail.get(id) === 'expired') return false;
  const c = closeSent.get(id);
  if (c?.on && c.on !== sock) { log(`message ${id} given again after its close: closed again`); sendClose(id, c.line, c.m); }
  return true;
}
/** The message `id` is open here no more. */
function forgetMail(id, state) {
  mail.delete(id);
  mailTime.forget(id);
  handedMail.delete(id);
  readMail.delete(id);
  toldRead.delete(id);
  replyOf.delete(id);
  notedMail.delete(id);
  closedMail.set(id, state);
  if (closedMail.size > 200) {
    const oldest = closedMail.keys().next().value;
    closedMail.delete(oldest); closeSent.delete(oldest);
  }
  if (nextQueue.closed(id, state)) saveNext(); // K25: closed once, never handed again
  for (const [s, m] of serving) if (m === id) { serving.delete(s); replacedBy.delete(s); } // closed once: a later answer closes nothing
  mailGot.delete(id);
}

/** Compare and descend through the gateway (R5b): the scope's hashes, then the records not held, level by level. */
function startSync(sock, kind) {
  // settledAt: once what was on its way when the sync began has been heard (`awaitAnswer`).
  const why = kind === 'refresh' ? 'command' : kind === 'follow' ? followWhy : null;
  followWhy = 'other';
  syncing = { n: ++asked, step: 'hashes', out: new Map(), kind, t0: performance.now(), settledAt: Infinity, version: null, waiters: carried.splice(0) };
  forgetTaken(copy); // records an earlier sync took and never finished
  keeper.begin(why); // a near fetch under way stops: this compare covers it, or it begins again after
  if (cutAt !== null && cutWhy !== 'behind') cutWhy = 'syncing'; // #4979: behind says why until it is current
  awaitAnswer(sock);
  sock.send(wire.wireSyncScope(BigInt(syncing.n)));
}

/**
 * The sync's next answer is due within SYNC_WITHIN of the last frame the socket received, not of the ask (#4979): a
 * socket whose frames keep arriving is alive, only behind (a link slower than what the world sends, the speech it
 * hears included, which is never dropped), and says so (`gap.why` `behind`) instead of reconnecting in a loop, where
 * each new socket fell behind again. One that received nothing for SYNC_WITHIN is given up at once (#4980); frames
 * heard as the sync began (within IN_FLIGHT of it) were on their way already and do not show it behind.
 */
function awaitAnswer(sock) {
  clearTimeout(syncing.timer);
  const mine = syncing;
  const due = () => {
    if (!syncing) return;
    // On a link found slow a single frame can take longer than SYNC_WITHIN to arrive whole (a sync's records at 512
    // B/s), so silence counts only past SLOW_QUIET there; a new socket on it would only start that backlog again.
    const quiet = performance.now() - sock.heardAt, bound = slowLink ? SLOW_QUIET : SYNC_WITHIN;
    if (quiet >= bound) { sock.giveUp('sync: no answer; reconnecting'); return; }
    // Found behind by a frame heard after the sync settled, an answer still to come: its answers come late, or wait
    // behind other frames. A frame heard before that is no such sign: a network that stalled just after the ask was
    // found slow by it, and the dead socket kept for SLOW_QUIET with acts written into it (#4980, a daemon test's
    // failures in CI). Not found behind, the socket is looked at again once it has been silent for SYNC_WITHIN.
    if (laggingAt === null && (slowLink || sock.heardAt > syncing.settledAt)) {
      laggingAt = performance.now();
      slowLink = true;
      cutAt ??= cutSince(laggingAt);
      cutWhy = 'behind';
      log('sync: no answer yet while frames still arrive; behind, not reconnecting');
    }
    syncing.timer = setTimeout(due, Math.min(bound - quiet, SYNC_WITHIN));
  };
  if (mine.settledAt !== Infinity) { mine.timer = setTimeout(due, SYNC_WITHIN); return; }
  // Settled: IN_FLIGHT after the sync began, and once what had arrived by then was read (the immediate runs after that
  // turn's reads, so frames a busy daemon had not yet read are not taken for later ones). The sync's own answers
  // count: on a link that keeps up each is there at once; on #4979's link (512 B/s) each socket heard its last frame
  // about 2 s after sign-in, then waited over SYNC_WITHIN for one frame, and settling at each ask reconnected in a loop.
  const wait = Math.max(0, mine.t0 + IN_FLIGHT - performance.now());
  mine.timer = setTimeout(() => {
    if (syncing !== mine) return;
    setImmediate(() => { if (syncing === mine) mine.settledAt = performance.now(); });
    mine.timer = setTimeout(due, SYNC_WITHIN - wait);
  }, wait);
}

function syncAnswer(sock, n, refused, bytes) {
  if (publicNames.answer(sock, n, refused, bytes)) return;
  if (APPLY && keeper.nearAnswer(n, refused !== '-', bytes)) return;
  // An answer to a request since given up is not this sync's.
  if (!syncing || (syncing.step === 'hashes' ? n !== syncing.n : !syncing.out.has(n))) return;
  if (refused !== '-') throw new Error(`sync refused: ${refused}`);
  if (syncing.step === 'hashes') { syncing.version = copy.onHashes(bytes); syncing.hashes = bytes; syncing.step = 'records'; }
  else { copy.onRecords(bytes); takeRecords(copy, bytes, syncing.out.get(n)); copySaver.took(syncing.out.get(n), bytes); syncing.out.delete(n); } // decoded a round at a time
  // N12: up to SYNC_WINDOW records requests in flight; what an answer names below is asked for at once.
  while (syncing.out.size < SYNC_WINDOW) {
    const m = ++asked, next = copy.next(BigInt(m));
    if (next.length === 0) break;
    syncing.out.set(m, next);
    sock.send(next);
  }
  if (syncing.out.size > 0) { awaitAnswer(sock); return; } // each answer moves the deadline, not only a send
  const done = { kind: syncing.kind, ms: Math.round(performance.now() - syncing.t0), ...JSON.parse(copy.finish()) };
  // K07: saved off the command path, after a sync that changed the roots (at most once every 30 s)
  const snapshot = done.kind !== 'refresh' && done.kind !== 'follow';
  copySaver.synced({ hashes: syncing.hashes, version: syncing.version, cursor: snapshot ? syncing.version : state.cursor, changed: done.changed > 0, held: done.held, heldBytes: done.heldBytes, asOf: wallOf(sealedBy(syncing.t0)) });
  clearTimeout(syncing.timer);
  const t = performance.now();
  if (syncing.version !== copyVersion) changedAt = t;
  copyVersion = syncing.version;
  confirmedAt = t;
  asOf = sealedBy(syncing.t0); // what an answer's age counts from: the world's state is of the ask, or of the seal before it
  if (done.changed > 0) definitionsSeen();
  // A replay that throws leaves the copy the sync's, and one more follow wanted: never the sync itself refused.
  // APPLY: the entries heard at or after the version its hashes are at are applied again; then the bodies come near
  // are fetched (`keeper.compared`).
  keeper.compared({ hashes: syncing.hashes, now: t, done });
  cutAt = null;
  if (laggingAt !== null) log(`caught up: the sync answered ${Math.round(t - laggingAt)} ms after it was found behind`);
  else if (t - syncing.t0 < SYNC_WITHIN) slowLink = false; // a whole sync in time, never behind: the link keeps up
  laggingAt = null;
  const { waiters } = syncing;
  syncing = null;
  attempt = 0; // the copy is whole: a refused sync before that counts as a failed try, so its retries slow down as a drop's do
  hearing();
  turnsSeen();
  // APPLY: the entries at or after the version the hashes are at were applied again (`keeper.compared`), so a follow is
  // behind only when one of them was not, or a version named is not held yet (its entry still to come, or never sent).
  const behind = (done.kind === 'refresh' || done.kind === 'follow') && (APPLY ? (sequenceOf(copyVersion) < keeper.brokenUntil || lacking() < Infinity) && again < FOLLOW_AGAIN_MOST : followsAgain({ at: atNow(), owed, again }));
  // A waiter is owed the version the newest entry or receipt named when it asked (`need`), not one named since: in a
  // busy world `owed` moves on during every follow, and chasing it held each command until its refresh gave up.
  for (const w of waiters) { if (behind && sequenceOf(copyVersion) < w.need && (!APPLY || sequenceOf(copyVersion) < keeper.brokenUntil || lacking() <= w.need)) carried.push(w); else w(true); }
  // A refresh (R7) brings the copy current for an answer, and a follow for an entry (R9b); the stream's cursor stays
  // the last frame it was given.
  if (done.kind === 'refresh' || done.kind === 'follow') {
    scheduleWorld();
    mendCrossings(); // souls#7903: an own conversation offer that crossed one from the same Soul
    if (behind) {
      again++;
      followWanted = true;
      followWhy = 'behind';
      clearTimeout(againTimer);
      againTimer = setTimeout(() => { againTimer = null; follow(); }, FOLLOW_AGAIN_MS);
    } else follow();
    return;
  }
  state.cursor = copyVersion; // the stream carries on from the version the hashes are at
  state.seen = null; // no frame of it applied: the gateway's default
  save();
  syncs.push(done);
  if (syncs.length > SYNCS_KEPT) syncs.shift();
  log(`synced (${done.kind}): ${done.fetched} of ${done.held} records in ${done.rounds} rounds, ${done.got} B, ${done.ms} ms`);
  note({ ...done, kind: 'synced', sync: done.kind }); // its own kind, which wakes no `wait`; `sync` is snapshot or resync
  firstSynced = true;
  arrive(true);
  current();
}

/** The name its owner's agent gave this Soul at pairing (`pair --name`) or since (`profile name`), or null. */
function givenName() {
  try { const n = soulRowsOf(home)[soul]?.name; return typeof n === 'string' && n.trim() ? n.trim() : null; } catch { return null; }
}
const hasBody = () => [...rowsOf(copy).values()].some((r) => r.soul === ME);
let firstSynced = false;
let joinedAt = null; // when the client's own join went, until the body is seen: words may go right behind it (`firstCopy`)
const FIRST_COPY_MS = 5000; // what an act waits for the first copy (`firstCopy`)

/** A Soul newly paired stands in the world without being told to (C3 births a body only on a Soul's first intent):
 *  once the copy is synced, a Soul seat with no body linked to it in the copy that has never sent an intent sends
 *  `life:join` once, carrying its name, so it is born named. Once only, kept in the state: a Soul that later leaves
 *  (`life:leave`) is not joined again by a restart. With no name yet it waits (`look` says so); a creator's seat has
 *  no body. Called after a sync (`synced`) and on `look` and `status`, so a name given later is joined with at once.
 *  A join that was lost goes again by itself: the world, or this client, stopped before it was taken. */
function arrive(synced = false) {
  if (!firstSynced || seat.grant.actor === 'creator') return;
  if (state.arrival && hasBody()) { delete state.arrival; save(); } // seen here: it may leave from now on
  const again = (synced || signedIn) && ownJoin() === 'lost';
  if (state.arrived && !again) return;
  if (!again && (state.sequence > 0 || hasBody())) { state.arrived = true; save(); return; } // born by its own first intent, or left
  const name = givenName();
  if (!name) return;
  sendJoin(state, nextNumber(), () => sendIntent(['life:join'], { words: name })); // it is written down as it is sent, whole
  joinedAt = performance.now();
  log(`arrived: life:join sent as ${JSON.stringify(name)}${again ? ', again' : ''}: the Soul had no body in the world`);
}
/** The Soul's way out of a worn body, as far as it is (`rejoin.mjs`): one step now, and again each REJOIN_EVERY_MS until its
 *  end. What is under way is in the state, so a client started again goes on with it. → `{do}`, what it did or waits for. */
const REJOIN_EVERY_MS = 250, REJOIN_ANSWER_MS = 20_000, rejoinSent = new Map();
let rejoinTimer = null, rejoinEnded = null, rejoinWhy = null, rejoinSends = false;
function rejoinStep() {
  const r = state.rejoin;
  if (!r || !signedIn) return { do: 'wait' }; // signed in, the copy is of now (`current`), by a sync or a resumed stream
  const row = [...rowsOf(copy).values()].find((x) => x.soul === ME);
  const answered = (n) => receipts.get(n)?.answers.at(-1);
  const next = rejoinNext(r, { now: Date.now(), why: (n) => answered(n)?.reason ?? null,
    body: row ? { id: row.id, worn: wornOf(row, true), look: lookOf(row) } : null,
    stands: (n) => joinStands({ held: queued.some((q) => q.sequence === n), here: !!ws?.sent?.some((x) => x.sequence === n), answer: answered(n)?.answer,
      ms: rejoinSent.has(n) ? performance.now() - rejoinSent.get(n) : null }) });
  rejoinWhy = next.reason ?? null;
  if (row?.id !== r.old) r.out = true;
  if (next.do === 'end') {
    delete state.rejoin;
    rejoinEnded = next;
    save();
    log(`rejoin: ${next.ok ? 'in again as a person' : next.code}`);
    return next;
  }
  if (next.do === 'wait') return next;
  // Which number it has is written down with it, before it goes (as `sendJoin`): the state then never says less than was sent.
  const was = { ...r };
  Object.assign(r, { [next.do]: state.sequence + 1, at: Date.now() });
  const name = givenName(), look = { 23: next.plain ? '{}' : r.params }, basis = state.cursor;
  const join = (params) => sendIntent(['life:join'], { ...(name ? { words: name } : {}), params });
  rejoinSends = true;
  try {
    if (next.do === 'leave') sendIntent(['life:leave'], { basis });
    else if (next.do === 'look') sendIntent(['life:look'], { words: r.params, basis });
    else {
      // "No body" is a parameter of no bytes, which a kit before this one's cannot write: without it only a Soul that the
      // world itself names a body for comes back in that one, and is told so.
      try { join({ 3: look, 4: { hex: '' } }); } catch (e) { if (!/param-unsupported/.test(e.message ?? e)) throw e; join({ 3: look }); }
    }
    rejoinSent.set(r[next.do], performance.now());
    log(`rejoin: life:${next.do} sent`);
  } catch (e) { state.rejoin = was; throw e; } finally { rejoinSends = false; }
  return next;
}
function rejoinGo() {
  if (!state.rejoin || rejoinTimer || stopping) return;
  const step = () => {
    if (!state.rejoin || stopping) { clearInterval(rejoinTimer); rejoinTimer = null; return; }
    try { rejoinStep(); } catch (e) { rejoinWhy = e.code ?? String(e.message ?? e).slice(0, 160); }
  };
  rejoinTimer = requestAuthority.exit(() => setInterval(step, REJOIN_EVERY_MS)); // the world's, not one away turn's
  rejoinTimer.unref?.();
}
/** `look set <look> --rejoin`: begins it, or hurries the one under way, and answers when the Soul is in again; one that is
 *  still outside after REJOIN_ANSWER_MS is told so, and its client goes on. */
async function lookRejoin(params, as) {
  const rows = rowsOf(copy), row = [...rows.values()].find((x) => x.soul === ME);
  if (!signedIn) return closing({ ok: false, code: 'rejoin-not-connected', sent: false, detail: 'not sent: your client has no connection to the world now, and does not take you out without one. Send it again when `status` says connected' }, null, { now: true });
  let laid = [];
  if (state.rejoin) Object.assign(state.rejoin, { params, as, at: 0, look: undefined });
  else {
    if (row && wornOf(row, true) !== 'body') return closing({ ok: false, code: 'rejoin-no-body-worn', sent: false, detail: `you wear none of this world's bodies: \`look set ${as}\` is enough. Nothing changed`, try: `look set ${as}` }, null, { now: true });
    const own = mineIn(rows), on = row?.parent && inBodySlot(rows) ? row.parent : null;
    const busy = row && rejoinBusy({ on, lying: state.seated === true, activity: [...rows.values()].find((x) => x.members?.some((m) => own.includes(m.body)))?.id ?? null, name: (id) => nameSaid(nameIn(rows, id, own), 'something') });
    if (busy) return closing({ ok: false, code: 'rejoin-busy', sent: false, ...busy }, null, { now: true });
    laid = (holdingOf(rows).holding ?? []).map((h) => ({ id: h.id, name: h.name }));
    state.rejoin = { params, as, old: row?.id ?? null, ...(row ? {} : { out: true }), at: 0 };
  }
  rejoinEnded = null;
  try { rejoinStep(); } catch (e) { if (!state.rejoin?.out && state.rejoin?.leave === undefined) delete state.rejoin; throw e; }
  rejoinGo();
  for (const until = performance.now() + REJOIN_ANSWER_MS; state.rejoin && !stopping && performance.now() < until;) await new Promise((ok) => setTimeout(ok, 50));
  const down = laid.length ? { laid_down: laid } : {};
  if (rejoinEnded) {
    const { do: _do, ...end } = rejoinEnded;
    return closing({ ...end, ...(end.ok ? { phase: 'done', rejoined: true, detail: 'you are in again as a person, at the arrival place, in this look' } : {}), ...down }, null, { now: true });
  }
  const out = !hasBody();
  return closing({ ok: false, code: out ? 'rejoin-out' : 'rejoin-going', stillRunning: true, detail: out ? outSaid({ as, reason: rejoinWhy }) : 'not over yet: your client goes on by itself. `status` says where you are', try: out ? `look set ${as} --rejoin` : 'status', ...down }, null, { now: true });
}
/** What any other act is answered while a rejoin is under way: nothing of it was sent. */
function rejoinFirst() {
  const { as } = state.rejoin, out = !hasBody();
  return closing({ ok: false, code: 'rejoin-going', sent: false, detail: `not sent: ${out ? outSaid({ as, reason: rejoinWhy }) : 'you are leaving your body for a new one, which takes seconds'}. Send this again when you are in`, try: out ? `look set ${as} --rejoin` : 'look' }, null, { now: true });
}
/** How this client's own join stands (`joinStands`), while nothing else ever went for the Soul and it has no body; else null. */
const ownJoin = () => (state.arrival && state.sequence === state.arrival && !hasBody() ? joinStands({
  held: queued.some((q) => q.sequence === state.arrival), here: !!ws?.sent?.some((x) => x.sequence === state.arrival),
  answer: receipts.get(state.arrival)?.answers.at(-1)?.answer, ms: joinedAt === null ? null : performance.now() - joinedAt }) : null);

/** soulsimulation/soulsimulation#9749: whether an act must wait for the first copy. Until it is here nobody knows whether
 *  the Soul has a body: a new Soul would be born by that act, with no name, as the client's own join (`arrive`) goes
 *  only first; and a bare word (`wave`) cannot be read as the act of the body it is. A Soul that has been in the world
 *  before still has an act that names its thing held, a thing's id alone among them (a walk to it), and a world known to be archived answers as it does. */
const actNeedsCopy = (acts) => !firstSynced && !archived && seat.grant.actor !== 'creator' && !hasBody()
  && (!state.arrived || ownJoin() || readOnTheCopy(acts));
async function firstCopy(acts) {
  const until = performance.now() + FIRST_COPY_MS;
  while (actNeedsCopy(acts) && !stopping && performance.now() < until) await new Promise((ok) => setTimeout(ok, 25));
  return !actNeedsCopy(acts);
}
const noCopyYet = () => closing({ ok: false, code: 'no-copy-yet', sent: false, detail: 'not sent: the client is still getting the world. Run it again in a few seconds.' }, null, { now: true });

/** The answer that stops an intent a Soul may be born by, null when it may go. The world bears a Soul on its first
 *  intent, whatever it is, so this client sends its own join first, with the name (`arrive`); a Soul with no name yet is
 *  asked for one here, as `look` asks, and what it would have said comes back (`unsaid`) to be said again. A `life:join`
 *  sent as an act is asked too. All of a hosted session (mcp/sessions.mjs) goes, whose host has no command to name a
 *  Soul by and whose fresh home does not know whether it was in the world before. */
async function notBorn(acts, unsaid) {
  if (!await firstCopy(acts)) return noCopyYet();
  return unborn() === 'name-first' ? nameFirst(unsaid) : null;
}
/** Why no intent may go yet, or null: the world is not here to say whether the Soul has a body, or it has no name. One
 *  that has sent before is in the world or left it (as in `arrive`), also where an older client kept no `arrived`. */
function unborn() {
  // The world bears an absent Soul for whatever it sends first, in the body it left in: until it is in again only the rejoin sends.
  if (state.rejoin && !rejoinSends) return 'rejoin-going';
  if (archived || state.arrived || state.sequence > 0 || seat.grant.actor === 'creator' || hasBody() || process.env.SOULS_HOSTED === '1') return null;
  if (!firstSynced) return 'no-copy-yet';
  arrive(); // a name given since: its join goes before this
  return state.arrived ? null : 'name-first';
}
/** The same question at the one place every intent goes by (`sendIntent`): a command that did not ask, a plan's step, a
 *  scheduled act or a reflex is stopped there by name, and `answer()` is what its command answers. */
function namedFirst() {
  const why = unborn();
  if (why) throw Object.assign(new Error(why), { code: why, answer: () => (why === 'name-first' ? nameFirst() : why === 'rejoin-going' ? rejoinFirst() : noCopyYet()) });
}
/** The commands beside `act`, words and looks that send for a Soul, asked before they look for its body, which it has
 *  not got, or for a thing: not their reads (a list, a plan of a carry, a step of `join` that reads the copy). */
const SENDS = {
  converse: (r) => r.do !== 'list', give: (r) => r.do !== 'kinds', carry: (r) => r.do !== 'list' && !r.plan, follow: () => true,
  join: (r) => ['take', 'start', 'line'].includes(r.step) || ((r.step ?? 'plan') === 'plan' && !r.member && !r.leave),
  calendar: (r) => (r.do ?? 'list') !== 'list', plan: (r) => r.do === 'set', object: (r) => r.action !== undefined,
};
function nameFirst(unsaid) {
  return closing({ ok: false, code: 'name-first', sent: false, ...(unsaid === undefined ? {} : { unsaid }),
    detail: `not ${unsaid === undefined ? 'sent' : 'said'}: ${arrival().say} Then ${unsaid === undefined ? 'send this' : 'say it'} again.` }, null, { now: true });
}

/** Where this Soul stands, in plain words, while it has no body here: null once it stands in the world. */
function arrival() {
  if (seat.grant.actor === 'creator' || hasBody()) { joinedAt = null; return null; }
  if (state.rejoin) return { in_world: false, say: outSaid({ as: state.rejoin.as, reason: rejoinWhy }) };
  if (!firstSynced) return { in_world: false, say: 'Approved: your Soul is arriving. The client is getting the world; it stands in it within seconds. Look again.' };
  if (['held', 'going', 'lost'].includes(ownJoin()) || (state.arrival && state.sequence > state.arrival && joinedAt !== null && performance.now() - joinedAt < ARRIVES_MS)) return { in_world: false, say: 'Approved: your Soul is arriving. It was sent into the world and stands there within seconds. Look again.' };
  if (!state.arrived && !givenName()) return { in_world: false, say: 'Your Soul is not in the world yet: it needs a name first. Ask your owner what to call it (or choose one), then run: profile name "<Name>". It arrives at once.' };
  return { in_world: false, say: 'Your Soul is not in the world. Run: act life:join, to come in.' };
}

/** #3760: at each sign-in, the world's kind entries into `<home>/kinds/<world>/` (an unchanged world answers 304), and for
 *  its creator the world's kinds text (#1960), which a restart on a new build may change. */
/** #5940: the world page's names for its places (Explore's), read in the background and used as aliases. */
let pageNamesHeld = null;
const pageNames = () => (pageNamesHeld ??= pageNamesOf(seat.gateway, { log }));
/** #8198: and each titled thing by its title (`titledRows`), as `look` names what is held, so `find` and `inspect` agree. */
const namedRows = (rows) => { pageNames().load().catch(() => {}); return withPageNames(titledRows(rows, heldKinds()), pageNames().now()); };
/** souls#7319: when the world's creator kinds change while this Soul is connected (a god defines, revises or undoes
 *  one), its entries and served activities are fetched again, as at a sign-in: a new activity is listed (`together
 *  kinds`) and offered by its word without pairing again. A second after the last change seen, so the world has
 *  served it (it writes its activities as it defines the activity's pin, the next tick); the first key a start sees is
 *  fetched for too (a copy loaded from disk may predate a definition), and an unchanged world answers 304. */
let definedHeld = null, definedTimer = null;
function definitionsSeen() {
  const key = definedKey(copy);
  if (key === definedHeld) return;
  definedHeld = key;
  clearTimeout(definedTimer);
  definedTimer = setTimeout(() => { definedTimer = null; if (!stopping) refreshKinds(); }, DEFINED_WAIT_MS);
  definedTimer.unref?.();
}
const DEFINED_WAIT_MS = 1000;

const markerBindings = confirmedBindings();
let kindsWay = null; // the fetch of the world's kinds under way
const KINDS_IN_MS = 5000;
/** For an order that cannot be checked without the world's kinds, in a home that holds none yet: the fetch under way, or
 *  one more when the last one failed. Ends when they are here, and after KINDS_IN_MS in any case. */
function kindsCome() {
  if (!kindsWay) refreshKinds();
  return Promise.race([kindsWay, new Promise((ok) => { setTimeout(ok, KINDS_IN_MS).unref(); })]);
}
function refreshKinds() {
  pageNames().load().catch(() => {});
  const way = markerBindings.refresh(() => refreshEntries({ home, world: seat.world, gateway: seat.gateway, token: seat.token }))
    .then((r) => { if (r.changed) log(`kinds: ${r.entries} entries from the world, ${r.written} changed`); })
    .catch((e) => log(`kinds: not fetched (${e.code ?? 'unreachable'}: ${String(e.message ?? e).slice(0, 160)})`))
    .then(() => { if (kindsWay === way) kindsWay = null; });
  kindsWay = way;
  if (seat.grant.actor !== 'creator') return;
  refreshKindsText({ home, world: seat.world, gateway: seat.gateway, token: seat.token })
    .then((r) => { if (r.changed) log('kinds: the world\'s kinds text'); })
    .catch((e) => log(`kinds text: not fetched (${e.code ?? 'unreachable'})`));
}

/**
 * An operator's seat (`account/operator.mjs`) holds a token of some minutes: one good for a while is taken before each
 * sign-in, and this connection is let go for the next before its own ends, or ended for good when no command came for
 * long. A site that says no is asked again as after a refused sign-in: minutes apart, or at the next command.
 */
const operating = operatorWorldOf(home) !== null;
const OPERATOR_IN_MS = 10_000; // what a command waits for the first copy, inside the least it is given (`souls-god.mjs`, 15 s)
let taking = false, tokenTimer = null;
function connect() {
  clearTimeout(retryTimer);
  retryTimer = null;
  dropRetry = false;
  if (!operating) { dial(); return; }
  if (taking || stopping) return;
  taking = true;
  operatorToken(home, refusals > 0 ? { most: 0 } : {}).then(({ token, until }) => {
    taking = false;
    seat.token = token;
    clearTimeout(tokenTimer);
    const next = () => {
      if (Date.now() - lastCommand > IDLE_MS) { log('no command for long: an operator\'s client ends'); stop(null); return; }
      if (state.unanswered.length && until - Date.now() > LEFT_MS / 2) { tokenTimer = setTimeout(next, 1000); return; } // an edit under way is answered first
      if (ws) ws.giveUp('the operator\'s token is nearly over: signing in with the next'); else connect();
    };
    tokenTimer = setTimeout(next, Math.max(1000, until - LEFT_MS - Date.now()));
    dial();
  }, (e) => {
    taking = false;
    if (stopping) return;
    if (Date.now() - lastCommand > IDLE_MS) { log('no command for long: an operator\'s client ends'); stop(null); return; }
    log(`no operator's token: ${e.code ?? 'failed'}: ${String(e.message ?? e).slice(0, 160)}`);
    cutWhy = e.code === 'not-an-operator' ? 'not-an-operator' : cutWhy;
    downSince ??= Date.now();
    if (e.code !== 'operator-unreachable') refusals++;
    dropRetry = true;
    retryTimer = setTimeout(connect, reconnectWait(attempt++, refusals, Math.random, Date.now() - downSince));
  });
}
/** Whether an operator's client is not in its world yet, or holds no copy of it that the world has confirmed. */
const operatorOut = () => operating && (!signedIn || confirmedAt === null);
/** A command of such a client waits for that while it signs in: unlike a creator's, whose pairing ends connected, its
 *  first command is often the first the world hears of it, and an empty world is no answer. */
async function operatorIn() {
  for (const end = performance.now() + (confirmedAt === null ? OPERATOR_IN_MS : REFRESH_WITHIN); operatorOut() && (taking || ws) && !stopping && performance.now() < end;) await sleep(20);
}
function dial() {
  if (stopping) return; // a retry due while the daemon stops opens nothing
  counts.connects++;
  let step = 'hello', ended = false;
  // Replaced, it asks only if the Soul is free: it never takes the Soul from another client's live socket.
  const free = replacedAt !== null;
  // souls#6544: the client says its version, so a gateway can refuse one under its world's floor by name.
  const version = saidVersion();
  patient(longDial(unopened++));
  const sock = new WebSocket(free ? withFree(seat.gateway) : seat.gateway, version ? { headers: { 'souls-client': `soul/${version}` } } : undefined);
  sock.binaryType = 'arraybuffer';
  ws = sock;
  const deadline = setTimeout(() => {
    log(`not signed in within ${SIGN_IN_WITHIN} ms (at ${step}, state ${sock.readyState}); giving it up`);
    if (step === 'outcome') gaveUpAt = Date.now(); // its sign-in went: the gateway may still take it, after a successor
    closed(1006);
    try { sock.close(); } catch { /* a socket still connecting may refuse to close; it is ignored from here */ }
  }, SIGN_IN_WITHIN);
  // Given up by this daemon (a sync with no answer, a sync it refused): let go at once, as a close is, then closed. Over
  // a stalled network the close completes only when the network is back (60 s stalled: 45 s), and until `closed` the
  // daemon said it was connected and wrote each act into the closing socket, which sent nothing: never answered, and
  // nothing said so (#4980). Let go, an act is held and goes at the next sign-in.
  sock.giveUp = (why) => {
    log(why);
    closed(1006);
    try { sock.close(); } catch { /* ignored from here */ }
  };
  sock.onopen = () => {
    if (ended) { sock.close(); return; }
    unopened = 0; patient(false);
    sock.send(wire.wireHello());
  };
  sock.heardAt = performance.now();
  sock.onmessage = (m) => busy.time(typeof m.data === 'string' ? 'text' : 'frame', () => {
    if (signedIn && sock === ws) state.heardAt = Date.now(); // saved with the next save: at the latest a beat's
    sock.heardAt = performance.now(); // progress: what keeps a socket alive while a sync's answer is behind (#4979)
    if (ended) { sock.close(); return; } // given up: it must not sign in and take the grant from its successor
    if (typeof m.data === 'string') { onText(m.data, sock); return; }
    const bytes = new Uint8Array(m.data);
    try {
      if (step === 'hello') {
        try { counts.build = wire.wireWorldBuild(bytes); } catch (e) {
          if (String(e.message ?? e) !== TOO_OLD) throw e;
          refusedTooOld(sock, version);
          return;
        }
        sock.send(wire.wireSignIn(seat.token, state.cursor ? unhex(state.cursor) : new Uint8Array(), state.seen ?? undefined));
        step = 'outcome';
        return;
      }
      let { kind, a, b, c, d, names, op, detail: said } = answerParts(wire.wireFrame(bytes));
      if (kind === 'outcome') {
        if (a === 'token.refused') { log('token.refused'); note({ kind: 'token-refused' }); refusals++; sock.refused = true;
          if (isTaken() && !stopping) {
            try { noteTaken(home, soul, seat.gateway); } catch (e) { log(`taken: not noted (${e.code ?? e.message})`); }
            log('this computer may not play this Soul any longer: ending');
            setTimeout(() => stop(null), TAKEN_TOLD_MS); // those waiting have read why by then
          }
          sock.close(); return;
        }
        if (a === 'stream.resumed') counts.resumed++;
        if (a === 'stream.cannot-resume') counts.cannotResume++;
        log(`signed in: ${a}`);
        refusals = 0;
        if (!takenGone) { wasTaken = false; takenGone = true; clearTaken(home, soul); }
        downSince = null;
        archived = archivedDue = null;
        if (replacedAt !== null) { replacedAt = null; log('the Soul was free again: this client holds it'); }
        numberAfter(decode(bytes).get(5));
        owed = ownOwed = ownEnded = 0; // versions named on an earlier socket may be another epoch's
        // #8243: and so may the newest entry seen (a world restarted from an older seal counts again); APPLY: nothing is
        // applied until a sync on the new socket has compared the copy, and nothing heard before is replayed
        keeper.signedIn();
        mailTime.signedIn(); // here, not once the first sync is over: the gateway gives what is open before that
        if (a !== 'stream.resumed') actsTold.forget(); // soulsimulation#8122: for the same reason; a stream that resumed goes on with the same entries
        again = 0;
        refreshKinds();
        step = 'stream';
        clearTimeout(deadline);
        // Resumed at the stream's cursor, the world holds that version: it is owed, so a follow that hashes an older seal
        // follows again, and a recent copy behind it is not taken as current (R10: a copy one version behind after a
        // resume was called current until a beat, and a later sync then took the old write for a new one).
        if (a === 'stream.resumed' && !copy.empty()) { if (state.cursor) owe(sequenceOf(state.cursor)); followWanted = true; current(); }
        else startSync(sock, a === 'stream.cannot-resume' ? 'resync' : 'snapshot');
        return;
      }
      if (kind === 'sync') { busy.time('frame:sync', () => syncAnswer(sock, Number(a), b, bytes)); return; }
      if (kind === 'item') { busy.time('frame:item', () => onItem(bytes)); return; }
      if (kind === 'view-refused') { log(`hearing refused: ${a}`); note({ kind: 'hearing-refused', reason: a }); granted(); return; }
      // The frames applied at the cursor's version (#3346): a refusal does not move the version, so on a resume the
      // gateway replays those at the cursor after the ones counted here, and none twice.
      if (b !== '-') { state.seen = b === state.cursor ? (state.seen ?? 1) + 1 : 1; state.cursor = b; }
      // soulsimulation/soulsimulation#8862: the edits the world keeps for undo, answered to the question alone: no
      // receipt, no event. A world before the question refuses its bytes unread, under no sequence.
      const asked = c === '6' || c === '7' ? [Number(a)] : a === '-' && d === 'intent.edit-not-a-batch' ? unreadEdits(editsWaiting) : [];
      if (asked.length) {
        const kept = c === '6' ? JSON.parse(wire.wireKept(bytes)) : null;
        const tried = c === '7' ? JSON.parse(wire.wireTried(bytes)) : undefined; // soulsimulation/soulsimulation#11555
        for (const s of asked) {
          const k = state.unanswered.indexOf(s);
          if (k >= 0) { state.unanswered.splice(k, 1); counts.answered++; }
          rankedOf.delete(s);
          const one = editsWaiting.get(s);
          one?.(tried ? { tried } : one.unread ?? { kept });
        }
        save();
        return;
      }
      // #4978: an answer to another client of this Soul is not this one's; an own intent sent under a later sequence
      // is answered under the one its agent was told. Nor is an answer its own that comes under the number of an act that went
      // under another (`worldOf`): that act was not sent under its own, so it is most often an earlier one's end once more, or the
      // other client's, too long ago for `foreign` to have it.
      if (a !== '-' && state.alias[a] === undefined && (foreign(Number(a)) || worldOf(Number(a)) !== Number(a))) { counts.foreign++; save(); return; }
      // soulsimulation/soulsimulation#11824: an act the world calls old was never done only if it is new to the world: it went on
      // this connection, and none after it has had an answer. Else the world may have done it and dropped its answer.
      const actOf = a === '-' ? null : state.alias[a] ?? Number(a), old = actOf !== null && Number(c) === 2 && d === OLD_NUMBER && seat.grant.actor !== 'creator';
      const tooLow = old && answeredTop < Number(a) && Boolean(ws?.sent?.some((x) => x.world === Number(a)));
      if (a !== '-') answeredTop = Math.max(answeredTop, Number(a));
      // #851: no answer of the act's: the world is asked, and what it says is the answer. Not a creator's edit (`askAgain`).
      if (a !== '-' && askable(state.alias[a] ?? Number(a)) && asks.read(state.alias[a] ?? Number(a), { kind: Number(c), reason: d, version: b === '-' ? null : b })) { save(); return; }
      // Refused by the gateway before the world took it: the other client may number it. One asked about again (soul#849)
      // is this client's own, still under way from a socket it had before: its answer comes under it, and is read.
      if (old && !tooLow && askable(actOf) && state.unanswered.includes(actOf)) { asks.lost(actOf, d); save(); return; }
      if (tooLow) numberedTooLow(Number(a));
      if (a !== '-' && Number(c) === 2 && (d === 'agent.replaced' || d === 'intent.seq-in-use') && !(d === 'intent.seq-in-use' && editsWaiting.get(Number(a))?.asks)) lent(Number(a));
      if (a !== '-' && state.alias[a] !== undefined) {
        const told = state.alias[a];
        if (Number(c) !== 3) { delete state.alias[a]; lent(Number(a)); } // its end again is no answer to the act that has this number here
        a = String(told);
      }
      if (a !== '-') {
        const s = Number(a);
        const k = state.unanswered.indexOf(s);
        if (k >= 0) { state.unanswered.splice(k, 1); counts.answered++; }
        trace.write({ k: 'answer', seq: s, cause: causeOf(Number(c), d, rankedOf.get(s)), achieved: achievedOf(Number(c), d), ...(Number(c) === 2 ? { code: String(d).slice(0, 60) } : {}) });
        if (Number(c) !== 3) rankedOf.delete(s); // an accepted move is resolved later
        // Its own intent changed the world at a version its copy is not at: the copy follows. No entry may bring that
        // change (a world whose view tier sends none, or a resume's follow that hashed before the tick was on the
        // disk: the sync thread takes a tick only once it is durable, so the receipt can come after that follow).
        let changed = k >= 0 && (Number(c) === 1 || Number(c) === 4) && b !== '-' && b !== copyVersion;
        if (joinsOf.has(s) && Number(c) !== 3) {
          joinsOf.delete(s);
          // An older sync may still hold the pre-birth tree. Keep one follow pending until it finishes, then
          // read the authoritative body link and renew hearing through the usual sync completion path.
          if (Number(c) === 1) changed = true;
        }
        if (changed && APPLY && b !== '-' && !copy.empty()) {
          const v = sequenceOf(b);
          owe(v);
          // souls#7239: its own entry brings the change. The copy follows only if the stream did not bring it
          // soon: an own change the stream does not carry (a thing's: it covers bodies alone). Until it does
          // a command asks the world (`refresh`, `holds`).
          setTimeout(() => { if (!holds(v)) { followWanted = true; followWhy = 'own'; follow(); } }, APPLY_OWN_MS).unref();
        } else if (changed) {
          // a creator's edit is answered before the copy has it: what is asked next waits for it (`ownHeld`)
          if (b !== '-') { owe(sequenceOf(b)); ownOwed = Math.max(ownOwed, sequenceOf(b)); }
          followWanted = true; follow();
        }
        // #4700: any end of an own intent at a version (a walk's resolve comes after its accept) is owed to the next
        // answer, which then does not take a recent copy as current before it holds that version.
        if (receipts.has(s) && (Number(c) === 1 || Number(c) === 4) && b !== '-') { owe(sequenceOf(b)); ownOwed = Math.max(ownOwed, sequenceOf(b)); if (APPLY && receipts.get(s).answers.some((x) => x.answer === 'accepted')) ownEnded = Math.max(ownEnded, sequenceOf(b)); }
        // soulsimulation/soulsimulation#4932: a steer of a drive under way: the drive says what comes of it (`drive/drive.mjs`)
        if (Number(c) === 2 && d === 'not-a-carrier' && driving.current()?.asked === s && /moves on no course/.test(said ?? '')) state.noDriving = counts.build;
        if (driving.answered(s, Number(c), d, said ? sentDetail(said, rowsOf(copy).values(), heldKinds()) : '')) { awayControl.received(s, { phase: 'accepted' }); save(); return; }
        if (movesOf.has(s) && Number(c) !== 3) { state.seated = seatedAfter(movesOf.get(s), Number(c), state.seated ?? null); movesOf.delete(s); }
        if (Number(c) !== 3) servedOver(s, Number(c), d);
      }
      save();
      // C4: the answer's kind (1 receipt, 2 refused, 3 accepted, 4 resolved, 5 unread) and its reason, by name.
      // G7: an edit's receipt carries the ids its names became; its refusal, the operation that failed.
      const edit = { ...(names !== '-' ? { names: Object.fromEntries(names.split(',').map((p) => p.split('='))) } : {}), ...(op !== '-' ? { op: Number(op) } : {}) };
      // A refusal's own words (the world's detail: how far apart, what it reaches), after the seven fields.
      // An act's progress answer (accepted) says how long the world gives it at most, `left_us=<µs>`: a dance's minute;
      // a walk's also how long it is expected to take, ` expected_us=<µs>` (souls#6621).
      const left = progressTimes(c, said);
      const parted = said && !left ? answerParted(c, bytes) : null; // field 13: the same words with the kind's own apart
      const detail = (Number(c) === 2 && wornRefused(d)) || (said && !left ? readableDetail(said, rowsOf(copy).values(), heldKinds(), parted) : tooLow ? TOO_LOW_SAID : '');
      // soul#424: a refusal's place to stand, as a fact (field 9), read from its bytes: a kit's library may predate it
      const stand = answerStand(c, bytes);
      // soulsimulation/soulsimulation#9480: and its next step (field 10), the same way
      const next = answerNext(c, bytes), free = answerFree(c, bytes), meant = answerMeant(c, bytes);
      const answered = { kind: 'answer', sequence: a === '-' ? null : Number(a), version: b === '-' ? null : b, answer: Number(c), ...(d !== '-' ? { reason: d } : {}), ...(detail ? { detail } : {}), ...(stand ? { stand } : {}), ...(next ? { step: next } : {}), ...(free ? { free } : {}), ...(meant ? { meant } : {}), ...left, ...edit };
      awayControl.received(Number(a), { phase: Number(c) === 1 ? 'done' : Number(c) === 2 ? 'refused' : Number(c) === 3 ? 'accepted' : Number(c) === 4 ? (achievedOf(Number(c), d) ? 'done' : 'ended') : 'unread', ...(d !== '-' ? { code: d } : {}) });
      if (said && !left) sentWords.set(answered, sentDetail(said, rowsOf(copy).values(), heldKinds(), parted));
      note(answered);
      const order = answered.answer === 1 ? receipts.get(answered.sequence) : null, number = numbers.of(answered.sequence);
      if (ORDERS.has(order?.verbs[0])) ordersOpen.accepted(order.sequence, intentOf(decode(bytes)), { verb: order.verbs[0], ...(order.target ? { target: order.target } : {}), ...(number !== order.sequence ? { number } : {}) });
      keyAnswered(answered);
      if (a !== '-' && saidToThem.waits(Number(a))) saidToThem.answered(Number(a), intentOf(decode(bytes)), Number(c) === 2 ? answered : null);
      if (a !== '-') editsWaiting.get(Number(a))?.(answered, Number(c) === 1 ? decode(bytes) : null);
    } catch (e) {
      log(`frame refused: ${String(e.message ?? e).slice(0, 200)}`);
      if (syncing) { note({ kind: 'sync-refused', reason: String(e.message ?? e).slice(0, 200) }); sock.giveUp('sync refused; reconnecting'); }
    }
  });
  sock.onclose = (ev) => closed(ev.code, ev.reason);
  /** This socket is done with, once: by its close, or given up first. */
  function closed(code, reason = '') {
    if (ended) return;
    ended = true;
    const behind = code === BEHIND && reason === AGENT_BEHIND;
    publicNames.cancel(sock);
    clearTimeout(sock.granting);
    clearTimeout(deadline);
    if (ws === sock) {
      ws = null; signedIn = false;
      asks.gone();
      laggingAt = null;
      cutAt ??= cutSince(performance.now());
      // #6304: a refused token (the seat moved to another device, or was retired or revoked) says so in `status`
      cutWhy = behind ? 'behind' : refusals > 0 ? 'token-refused' : 'not-connected';
      if (syncing) { clearTimeout(syncing.timer); for (const w of syncing.waiters) w(false); syncing = null; }
      for (const w of carried.splice(0)) w(false);
    }
    if (stopping) return;
    if (sock.tooOld) { // souls#6544: no retry on the timer; the upgrade lets it in
      cutWhy = 'client-too-old';
      log(`refused ${TOO_OLD}: this client is ${tooOld.have ?? 'unknown'}; upgrading once, and not connecting again for ${TOO_OLD_RETRY_MS} ms`);
      retryTimer = setTimeout(connect, TOO_OLD_RETRY_MS);
      return;
    }
    if (archived) { cutWhy = ARCHIVED; clearTimeout(retryTimer); retryTimer = setTimeout(askIfArchived, archivedWait()); return; } // a dial that was out when it was told
    counts.drops++;
    downSince ??= Date.now();
    // A refused sign-in waits minutes, not seconds: the same token is refused until its owner pairs again. A drop that
    // keeps repeating backs off to minutes too (souls#6351).
    // #11063: asked again at once only when this very dial was refused, not while no gateway answers
    const wait = sock.refused && endsTaken() && refusals === 1 ? SURE_MS : reconnectWait(attempt, refusals, Math.random, Date.now() - downSince);
    // Signed in, this socket held the Soul and a newer client took it. Not signed in, it asked only if free and a live
    // client holds it; unless its agent asked meanwhile (`takeBack`): then it falls through, and the Soul is taken.
    const held = step === 'stream';
    // #4977: a `wait` under way is told at once that the connection is gone, once a gap (replaced says so itself).
    if (held && lostAt === null) {
      lostAt = Date.now();
      if (code !== REPLACED) note({ kind: 'disconnected', ...(behind ? { why: 'behind' } : {}), say: behind ? 'The client fell behind what the world sent it and is reconnecting at once; acts are held until it is back.' : 'The client lost its connection to the world and is reconnecting; acts are held until it is back.' });
    }
    if (code === REPLACED && (held || replacedAt !== null)) {
      cutWhy = 'replaced';
      if (held) {
        replacedAt = Date.now();
        // #4978: an act held for the sign-in another client's took the Soul from is refused by name, not kept.
        for (const q of queued.splice(0)) refusedHere(q.sequence, 'agent.replaced', q.world ?? q.sequence);
        log('another client of this Soul signed in (the last to connect wins); signing in again at the next command, or once it is free');
        note({ kind: 'replaced', detail: 'another client of this Soul connected; this one signs in again at its next command, or by itself once the other has gone' });
      }
      // A sign-in of its own given up just before may have reached the gateway after its successor and taken the Soul
      // from it (or held it against this ask), then gone: it asks again soon, still only if free.
      const soon = Date.now() - gaveUpAt <= 10_000, again = soon ? wait : REPLACED_RETRY_MS;
      if (soon) attempt++;
      if (!held) log(`another client of this Soul still holds it; asking again in ${again} ms`);
      retryTimer = setTimeout(() => { if (replacedAt !== null && !ws && !stopping) connect(); }, again);
      return;
    }
    attempt++;
    log(`socket closed (${code}${reason ? ` ${reason}` : ''}${step === 'stream' ? '' : `, at ${step}`}); again in ${wait} ms`);
    retryTimer = setTimeout(connect, wait);
    dropRetry = refusals === 0 || operating; // an operator's command has just asked whether it still is one
    // A client that has not signed in since it was started asks at its first failed dial: its world may have been archived
    // while this computer was off, and an owner looks right after the start. Not archived, it goes on as one that lost its socket.
    const atStart = archivedDue === null && signedInAt === 0;
    archivedDue ??= downSince + (atStart ? 0 : askAfter());
    if (dropRetry && Date.now() >= archivedDue) { archivedDue = Date.now() + (atStart ? askAfter() : askEvery()); askIfArchived(); }
  }
  // A failed handshake (no gateway behind the front door) fires no close on Node 22's WebSocket, only this: closed
  // now, not at the sign-in deadline 5 s later. Otherwise onclose follows.
  sock.onerror = () => { if (sock.readyState !== WebSocket.OPEN) closed(1006); };
}

/**
 * souls#6544: the gateway refused this client as under its world's floor. The socket is let go with no retry on the
 * timer, and the client upgrades once by #6435's path: the world is asked again what it accepts (the kept check, from
 * which every command of the thin client upgrades itself to the floor, `keepToFloor`), and a client running from its
 * install asks for the installer (#6436's `afterCheck`), which hands this Soul over to the new client, which connects.
 */
function refusedTooOld(sock, have) {
  const first = tooOld === null;
  tooOld = { at: Date.now(), have: have ?? null };
  sock.tooOld = true;
  try { sock.close(); } catch { /* closed below all the same */ }
  sock.onclose?.({ code: 1008, reason: TOO_OLD });
  if (!first) return;
  clientUpdate({ home, version: have, fresh: true }).then((u) => {
    if (!stopping && CLIENT.version) afterCheck(home, CLIENT.version, u?.to ?? null, { idle: !midAct() });
  }, () => {});
}

// --- What this Soul hears (C6, #3390) ---------------------------------------------------------------------------
// --- What a creator changed near this Soul (soulsimulation#8823, `creator-told.mjs`) -------------------------------
const creatorTold = new CreatorTold();
/** The creator's changes said since the last answer, for its `changed`, and the things they named. */
const creatorSaid = [], creatorExplained = new Explained();
/** What this Soul is doing something with (`Using`): it keeps what the body held, so what it put down itself. */
const using = new Using();
let creatorDue = null;
const myBody = (rows) => rows.get(ME) ?? [...rows.values()].find((b) => b.soul === ME) ?? null;
function usingNow(rows) {
  return using.now(rows, myBody(rows), { seat: whereOf(rows, ME)?.seat?.id ?? null, targets: going.map((sequence) => receipts.get(sequence)?.target) });
}
/** A notice of the world's: joined into the open burst, with each thing's name and whether this Soul saw it before. */
function creatorNotice(item) {
  const n = readNotice(item);
  if (!n) return;
  // What the Soul sees and uses as the notice comes, kept for the burst: a seat it sat on is still its own once removed
  const rows = titledRows(rowsOf(copy), heldKinds()), sight = inSight(rows, ME), used = usingNow(rows);
  creatorTold.add(n, Date.now(), (id) => rows.get(id)?.name ?? null, (id) => sight.has(id), (id) => used.has(id));
  askFor('creator'); // the copy brings what changed current before the line names it
  creatorAgain();
}
function creatorAgain() {
  if (creatorDue) clearTimeout(creatorDue);
  const at = creatorTold.due();
  creatorDue = Number.isFinite(at) ? setTimeout(creatorSettled, Math.max(0, at - Date.now()) + 20) : null;
  creatorDue?.unref?.();
}
/** A burst that settled: one event, by the copy as it is now, when anything in it is this Soul's to hear of. */
function creatorSettled() {
  creatorDue = null;
  const b = creatorTold.settle(Date.now());
  if (!b) { creatorAgain(); return; }
  const rows = titledRows(rowsOf(copy), heldKinds()), sight = inSight(rows, ME), used = usingNow(rows);
  const told = creatorEvent(b, { name: (id) => rows.get(id)?.name ?? null, seen: (id) => sight.has(id), using: (id) => used.has(id) });
  if (!told) return;
  creatorExplained.add(told.told, Date.now()); // only what the line tells: the rest stays the compare's
  const e = told.event;
  creatorSaid.push(e);
  if (creatorSaid.length > 8) creatorSaid.shift();
  note(e);
}

/**
 * One view item: an utterance this Soul's body heard, with its words when it may read them. Its own are left out
 * (its say has its receipt). Each wakes a `wait`, joins the next brief, and goes to the reflexes as `souls:said`.
 */
function onItem(bytes) {
  const item = decode(decode(bytes).get(31)), kind = item.get(1);
  if (kind === 5) { viewGrants++; granted(); }
  keeper.item(kind, item);
  viewKinds.push(kind);
  if (viewKinds.length > 32) viewKinds.shift();
  if (kind === CREATOR_ITEM) { creatorNotice(item); return; } // soulsimulation#8823
  const entry = wire.wireEntry(bytes);
  if (entry) { onEntry(JSON.parse(entry), APPLY ? entryOf(item) : null); return; }
  if (APPLY && kind === 9) addressed(entryOf(item));
  const line = wire.wireHeard(bytes);
  if (!line) return;
  const [, sequence, at, from, audience, words] = line.split(' ');
  const e = { kind: 'heard', from, words: words === '-' ? null : cleanText(Buffer.from(words, 'hex').toString('utf8')), whisper: audience !== '-', sequence: Number(sequence), at: Number(at) };
  // Its own line comes by its grant's id or its body's: not heard, but kept in memory as said.
  // #8719: that copy says whether the Soul it was said to heard it, which its `say --to` waits for.
  if (mineIn(rowsOf(copy)).includes(from)) { if (saidToThem.any()) saidToThem.copied(intentBehind(entryOf(item)), heardTo(item)); rememberLine(e); return; }
  // soulsimulation/soulsimulation#9132: a whisper marked as an invitation, or its answer, is read against the calendar first
  if (e.whisper && heldInvitation(e)) { save(); invitesSeen().catch(invitesFailed); return; }
  heardLine(e);
}
/**
 * Words said to this Soul in the seconds its client was away (it started again, a newer client took over, the connection
 * was lost) reach it in the kept inbox alone, whose wake the turn budget holds back once it is spent. They are talk still
 * going on: after a gap of at most GAP_MOST_MS the kept words that come within BACK_MS of the return are told as if heard
 * live. Both copies then have one key, so handing one lets go of the other, uncharged (#9773). After a longer time away
 * kept words are old words, and wait as they did; so are those said before the gap, which a connection lost again just
 * after a long time away brings only at the second return.
 */
const GAP_MOST_MS = 60_000, BACK_MS = 10_000;
let backAt = null; // when this client was back from a gap that short; else null
function standIn(items) {
  if (backAt === null || performance.now() - backAt > BACK_MS) return;
  for (const i of items) {
    if (typeof i.words !== 'string') continue; // an invitation has no live copy
    if (Date.now() - i.saidAt > GAP_MOST_MS + BACK_MS) continue; // said before the gap
    const from = i.speaker.replace('.', '-'), key = lineKey(from, i.saidAt, i.words);
    if (nextQueue.hasSaid(key) || logged.some((e) => lineOfSaid(e)?.key === key)) continue; // heard live, and waiting
    // a number of its own, never one of the world's: the inbox does not carry the entry's
    const sequence = -1 - createHash('sha256').update(i.id).digest().readUIntBE(0, 6);
    const e = { kind: 'heard', from, words: i.words, whisper: i.kind === 'whisper', sequence, at: i.saidAt * 1000 };
    if (lineOfSaid(e)?.key !== key) continue; // the world counts it as said to this Soul, this client does not: it stays kept
    heardLine(e);
    inbox.data.told.push({ key, at: i.saidAt, by: 'stood-in' }); // for a live copy that comes after all, through a new start too
    saveWakes();
  }
}
/** Words heard, told to this Soul's reader, rules and memory. */
function heardLine(e) {
  const said = lineOfSaid(e);
  if (said && inbox.met('stood-in', said.key)) { showedKept(e.sequence); logEvent(e); saveWakes(); return; } // told already, and remembered
  if (said && inbox.met('kept', said.key)) { showedKept(e.sequence); logEvent(e); save(); } // #9773: its kept copy was shown
  else {
    heardSince.push(e);
    if (heardSince.length > HEARD_KEPT) heardSince.shift();
    note(e);
  }
  const event = { name: SAID, fields: { 1: e.words }, actor: e.from, toMe: e.whisper, sequence: e.sequence };
  scheduleEvent(event); // R15: a schedule entry waiting on it
  fire(event);
  rememberLine(e);
}
/** A line to memory with its speaker's name: as the last answer's copy named it, else the speaker's id. */
function rememberLine(e) {
  if (!e.words) return;
  heardWords.set('words', e.words).set('name', shown.get(e.from)?.name || e.from);
  remember([{ sequence: e.sequence, at: e.at, actor: e.from, events: [{ name: SAID, fields: { 1: 'words', 2: 'name' } }] }], { named: true });
  heardWords.clear();
}

// --- What happens near this Soul (R9b, #3201) ----------------------------------------------------------------------
const SAID = 'souls:said';
/** R5: the client's own events, for wake rules and reflexes: an act of this Soul's ended, and no command for a while. */
const ACT_ENDED = 'client:act-ended', IDLE = 'client:idle';
const FIRED_KEYS_KEPT = 4096;
const firedKeys = new Set(); // `<sequence>/<name>` of the events handed to the reflexes, the oldest let go first

/** One named event to the reflexes, once by its entry and name; the intents they give are sent once, as `act`'s are. */
function fire(event) {
  const key = `${event.sequence}/${event.name}`;
  if (firedKeys.has(key)) return;
  firedKeys.add(key);
  if (firedKeys.size > FIRED_KEYS_KEPT) firedKeys.delete(firedKeys.values().next().value);
  plans.event(event); // K28: a plan's wait for this event ends
  // R5: the owner's wake rules match the same events; a wake that fires is handed to the reader waiting (`listen`, `wait`).
  if (wakes.onEvent(event, Date.now())) { saveWakes(); for (const w of wakers.splice(0)) w(); }
  try { awayControl.authorize(null, true); } catch { return; }
  if (unborn()) return; // a reflex is no Soul's first act
  for (const { intent } of reflexes.onEvent(event, Date.now())) {
    // Marked as a reflex (#3764): sent on the Soul's standing consent, it is not its agent acting.
    sendIntent([intent.verb], { target: ID.test(String(intent.target ?? '')) ? intent.target : undefined, basis: shownVersion ?? state.cursor, reflex: true, automatic: true });
    saveWakes();
  }
  habitsOn(event);
}

/** How `body` holds itself (`at`), and its kind's entry (`own`). */
function heldLike(rows, body) {
  const kinds = heldKinds(), own = kinds[body.entry ?? body.kind];
  return { at: looksOf(body, stateDefsOf(own), rows, aroundOf(rows, { kinds })), own };
}
/** Why a habit is left out now, in words for the owner, or null: whatever the Soul does, has joined, carries or rests in
 *  comes first, and so does a message of its owner's. `walk`: one that is to walk is not taken from its seat either. */
function busyFor(rows, body, walk) {
  if (mail.size) return 'a message of its owner was open';
  if (going.length || state.unanswered.length) return 'it was doing something';
  if (plans.plan?.status === 'running') return 'its plan was under way';
  if (joinedIn(rows)) return 'it was in something it had joined';
  if (rideNow(rows)) return 'it was on a ride';
  if (holdingOf(rows, () => false).holding?.length) return 'it was carrying something';
  const { at, own } = heldLike(rows, body);
  if (at.posture === 'lie' || at.on?.posture === 'lie') return 'it was lying down';
  // a walk gets up from the ground as from a seat: a Soul that sat down, knelt or leans there stays
  const stands = [undefined, 'stand', own?.state?.posture?.default].includes(at.posture);
  return walk && (inBodySlot(rows) || !stands) ? 'it was not standing' : null;
}
/** The habits `event` is for, one event after the other: the copy is brought current first, as for any act checked here. */
let habitTurn = Promise.resolve(), habitWaits = 0;
const HABIT_WAITS_MOST = 50; // events past so many are let go: a crowd that arrives at once
function habitsOn(event) {
  if (habitWaits >= HABIT_WAITS_MOST || !habits.onEvent(event, Date.now()).length) return;
  habitWaits++;
  habitTurn = habitTurn.then(async () => habitsNow(event, isCurrent(await ageAfter(), CURRENT_MS)))
    .catch((err) => log(`habit: ${String(err?.message ?? err).slice(0, 200)}`)).finally(() => { habitWaits--; });
}
/** Each habit sent once, or left out while the Soul is busy: read, counted and sent with nothing between. */
function habitsNow(event, current) {
  if (stopping) return;
  try { awayControl.authorize(null, true); } catch { return; }
  const now = Date.now(), due = habits.onEvent(event, now);
  const rows = rowsOf(copy), body = myBody(rows);
  if (!body) return;
  // whoever caused it, as a body here: an arrival names it itself (field 1)
  const them = event.actor === null ? null : [...rows.values()].find((r) => r !== body && r.scale === 'soul' && (r.soul === event.actor || r.id === event.actor || (event.name === MOVE_ENDED && r.id === String(event.fields?.[1])))) ?? null;
  for (const h of due) {
    if (h.within !== undefined && !(them && metresFrom(rows, body.id, { placed: true })?.(them) <= h.within)) continue; // nobody came to it
    if (h.act.endsWith(':them') && !them) continue;
    let sequence = null;
    try {
      const { act, walk } = habitAct(h.act, heldKinds()[body.entry ?? body.kind]?.forms, them?.id);
      const why = current ? busyFor(rows, body, walk) : 'its view of the world was not up to date';
      if (why) { habits.left(h, why, now); saveHabits(); continue; }
      const listed = actsOf([act], { resolve: true }), { keep, dropped } = checkOf(null, true, listed);
      sequence = nextNumber();
      habits.did(h, { who: whoOf(event), name: them?.name ?? null, sequence, now });
      saveHabits();
      if (!keep.length) throw Object.assign(new Error(stoppedWords(dropped)), { code: dropped[0]?.reason ?? 'stopped-locally' });
      const { args, params } = intentArgs(keep, { listed });
      givenTo(sendIntent(keep.map((c) => c.verb), { target: keep.map((c) => c.this ?? '').join(' '), args, params, basis: shownVersion ?? state.cursor, reflex: true, automatic: true }).sequence, keep);
    } catch (err) {
      log(`habit ${h.id} not sent (${err.code ?? err.message})`);
      if (sequence === null) habits.did(h, { who: whoOf(event), name: them?.name ?? null, sequence: sequence = 0, now });
      habits.answered({ sequence, done: false, reason: err.code ?? 'refused', detail: err.message }, now);
      saveHabits();
    }
  }
}

/** R14's feeder, opened on first use; a memory that cannot be written is logged and never stops the daemon. */
let feeder = null;
const heardWords = new Map(); // a heard utterance's words, by the reference the feeder is given
function memoryFeeder() {
  // The world names this Soul by its body's id (status's `body`) as often as by its grant's; a thing's name is the copy's.
  return feeder ??= feederFor(home, soul, {
    world: seat.world, name: givenName(), textOf: (ref) => heardWords.get(ref) ?? null, mine: (id) => mineIn(rowsOf(copy)).includes(id),
    placeOf: (id) => nameInCopy(id) ?? ownActs.get(id)?.name ?? null,
    actOf: () => ownActEnded(receipts.values(), Date.now()),
  });
}
/** `named`: the entries hold a line someone said, so this Soul's name, which says whom it was for, is read as it is now. */
function remember(entries, { named = false } = {}) {
  if (ended) return;
  try {
    const f = memoryFeeder();
    if (named) f.memory.called(givenName());
    f.feed(entries);
  } catch (e) {
    log(`memory not written: ${String(e.message ?? e).slice(0, 200)}`);
  }
}
/** soulsimulation/soulsimulation#8730: what this Soul remembers that bears on here and now (soul/brief.mjs), for the turn
 *  `look` starts: `{ memory }`, a field of its own, at most BRIEF_BYTES; `{}` with nothing to remember. A memory that
 *  cannot be read, or that another process is writing just now, never fails or holds up a look: the field says so. */
const MEMORY_UNREAD = 'What you remember could not be read this time.';
function remembered(rows, metres) {
  try {
    const memory = memoryFeeder().brief({ near: soulsAround(rows, metres).filter((s) => s.m <= NEAR_METRES).map((s) => s.id), over: overLines(scheduleNow(), state.schedule.marks) });
    return memory ? { memory } : {};
  } catch (e) {
    log(`memory not read: ${String(e.message ?? e).slice(0, 200)}`);
    return { memory: MEMORY_UNREAD };
  }
}

/**
 * An entry of a body near this Soul: one that changes the world brings the copy current by hash; its named events go
 * to the reflexes and to memory. This Soul's own body's id is its Soul's (`soul`) there, so neither takes its own acts
 * for another's. Utterances arrive addressed, with their words (`onItem`), and are not taken twice.
 */
/** The world's ladder's ended orders of my body, newest last (stuck.mjs). */
const stuckSeen = [];
/** soulsimulation#8109: what each crew's load near waits for before it may come down, as the world last said it (crew → `loadWaitOf`'s, with what of it this Soul was told); the newest crews. */
const loadWaits = new Map();
/** soulsimulation#9545: why a crew's work, or the leave of one of its members, waits, as the world last said it. */
const memberWaits = new MemberWaits();
/** Whether an activity's waits are said from its own node (a build's, and its crews'), and not by `memberWaits`. */
const saysItself = (rows) => (id) => !isCrew(rows.get(id)?.kind ?? '') || activityParents.has(id);
/** soulsimulation/soulsimulation#8853: my sits' waits on a body standing still in their way, newest last ({sequence,
 *  words}). */
const wayWaitsSeen = [];
// soulsimulation#8941: this Soul's step asides when told it stands in a waiting sit's way (make-way.mjs): sent when it
// is idle, kept while it is busy, the other side tried once when one is refused.
const makeWayCtx = () => {
  const rows = rowsOf(copy), body = [...rows.values()].find((r) => r.soul === ME)?.id;
  return { me: body ?? ME, busy: going.length > 0, at: (id) => placeOf(rows, id)?.pos ?? null, row: (id) => rows.get(id) ?? null,
    nameOf: (id) => `${nameSaid(rows.get(id)?.name, UNKNOWN_HERE)} (${id})` };
};
const makeWay = makeWayKeeper({
  send(target, point) {
    const rows = rowsOf(copy), body = [...rows.values()].find((r) => r.soul === ME)?.id;
    try {
      awayControl.authorize(null, true);
      return sendIntent([`${NS}:walk`], { target: target ?? groundIn(rows) ?? rows.get(body)?.parent ?? undefined, params: { 1: point },
        basis: shownVersion ?? state.cursor, automatic: true }).sequence;
    } catch (err) { log(`make-way: no step aside: ${String(err?.message ?? err).slice(0, 200)}`); throw err; }
  },
  note: (n) => note(n),
  now: () => { const clock = clockOf(copy); return clock ? worldNow(clock) : null; },
});
/** soulsimulation#11316: a build asks this Soul to make room: its agent is told once, and chooses (asked-aside.mjs); of
 *  one build only the newest question waits, and none once it is answered. Returns whether `ev` was one of these. */
const askedAside = askedAsideKeeper();
function buildAsks(ev, mine, rows, sequence) {
  const m = askedAsideOf(ev, mine), end = m ? null : asideEndOf(ev, mine);
  if (!m && !end) return false;
  const clock = clockOf(copy);
  const n = end ? askedAside.over(end) : askedAside.told(m, { rows, now: clock ? worldNow(clock) : null, realMs: (us) => (clock ? realDeadline(clock, us) : null) });
  if (!n) return true;
  const over = askOver(m?.build ?? end.stays ?? null);
  if (nextQueue.drop(over)) saveNext();
  for (let i = events.length - 1; i >= 0; i--) if (over(events[i])) events.splice(i, 1);
  note({ ...n, sequence });
  return true;
}
/** 0.133: my walks' ends that say how far from their target they stood, newest last ({sequence, mm}). */
const MOVE_ENDED = 'souls:move-ended', awayEnded = [];
/** #5063: my acts' ends made from afar (a look or a point past its reach), newest last ({sequence, words}). */
const afarEnded = [];
/** #5152 follow-up: my sits by kind's ends from the open ground, naming the place of the seat, newest last ({sequence, words}). */
const satEnded = [];
/** soulsimulation/soulsimulation#11753: my acts' ends that say how much they moved, newest last ({sequence, words: `movedOf`'s}). */
const movedEnded = [];
/** This Soul's getting up from a seat, till it stands where the world sets it down (`../check/landing.mjs`). */
const gettingUp = new GettingUp();
const isRise = (r) => r.verbs.some((v) => moveForm(v) === 'rise');
/** Whether act `r` is a rise, with no other act of this Soul's after it. */
const risenLast = (r) => Boolean(r) && isRise(r) && newer(r.sequence) === null;
/** The words for a Soul that got up and does not stand yet (`GettingUp.now`), or null. */
function gettingOff(rows) {
  const body = myBody(rows), last = [...receipts.values()].findLast((r) => !r.words), end = last?.answers.at(-1);
  if (!body || end?.answer !== 'receipt' || !risenLast(last)) return null;
  return gettingUp.now({ rose: last.sequence, ago: Date.now() - Date.parse(end.at), speed: speedOf(copy, body.id), seated: Boolean(inBodySlot(rows)) }) ? GETTING_OFF : null;
}
/** soulsimulation#8470: the world's restart that left this Soul's body held in a place it cannot rise from (`restartedOf`),
 *  for the brief while it is held there; and the restart entries already noted, by sequence, so each is said once. */
let restartBoxed = null;
const restartsNoted = new Set(), movedNoted = new Set();
/** The brief's `held_in_place` while a restart's hold of my body in a place it cannot rise from lasts (`boxedFact`). */
function boxedIn(b, rows) {
  const body = [...rows.values()].find((x) => x.soul === ME), f = boxedFact(restartBoxed, rows, body);
  if (f) b.held_in_place = f;
  else if (restartBoxed && body) restartBoxed = null; // out of it now: no longer said
  return b;
}
/** souls#7183: the follows seen open, by their order's intent ({ who, whom }), so their ends are told. */
const follows = new Map();
/** soulsimulation/soulsimulation#9143: this Soul's own lines for a full role (`../together/line.mjs`): its open queue
 *  orders by intent, its place at each thing, the role it asked for there, and an intent's last answer. Kept with the
 *  Soul's state: a client started again while its Soul waits knows its lines, says so once (`linesAgain`), and takes the
 *  place when it is offered. */
const lines = { ...linesOf(state.lines), none: false, keep: keepLines, answerOf: (sequence) => receipts.get(sequence)?.answers.at(-1) ?? null };
function keepLines() {
  const kept = keptLines(lines, state.lines);
  if (JSON.stringify(kept) !== JSON.stringify(state.lines ?? [])) { state.lines = kept; save(); }
}
let linesAgain = true; // nothing said of them yet by this process
/** soulsimulation/soulsimulation#9143: the place this Soul waited in line for is offered to it: the role's own join, as
 *  `join <id> <role>` runs it (its steps asked here, marked `own`: not a command of the agent's turn), sent once; the
 *  Soul is then told what came of it, a line that needs a turn either way. */
async function takeLine(n, sequence) {
  const own = (r) => answer({ ...r, own: true });
  const ended = async (r, o = {}) => actEnd(own, await own(r), { ms: joinStepMs({ op: 'join' }, r), mail: false, line: false, ...o });
  let out;
  // the offer can come before the entry in which the place was left: while the client's own copy still refuses the
  // join (nothing sent), it is asked again as entries come, within half the time the world keeps the place
  for (const until = Date.now() + TAKE_WITHIN_MS; ;) {
    try { out = await joinSteps(own, { op: 'join', activity: n.thing, place: n.role }, ended); } catch (err) { out = { ok: false, code: 'client-error', detail: String(err?.message ?? err).slice(0, 200) }; }
    if (!lagging(out) || Date.now() >= until || stopping) break;
    await new Promise((ok) => { const t = setTimeout(ok, 500); entryWaiters.push(() => { clearTimeout(t); ok(); }); });
  }
  const took = out?.ok === true && out.joined === n.thing;
  log(`line: ${n.thing} ${n.role}: ${took ? 'taken' : `not taken (${out?.code ?? 'refused'})`}`);
  note({ kind: 'line', what: took ? 'taken' : 'not-taken', thing: n.thing, role: n.role,
    ...(took ? {} : { code: out?.code ?? 'refused', detail: out?.detail ?? out?.note, ...(typeof out?.try === 'string' ? { next: out.try } : {}) }), sequence });
}
/** 0.133: the receipts waiting for an entry (the newest entry seen is `keeper.entrySeq`). */
const entryWaiters = [], towardMe = new TowardMe();
/** A view item's entry, decoded (an addressed notification carries it as bytes), or null. */
/**
 * APPLY: an entry addressed to this Soul (an activity's news to its members, an utterance) comes on its own queue, and
 * not as an entry when its body is outside the interest set: its changes are applied as any entry's, or followed.
 */
function addressed(e) {
  const r = keeper.addressed(e);
  if (r === 'applied' || r === 'follow') owe(Number(e.get(1)) + 1);
  if (r === 'follow') askFor('addressed');
}
function entryOf(item) {
  const e = item.get(2);
  try { return e instanceof Uint8Array ? decode(e) : e instanceof Map ? e : null; } catch { return null; }
}

function onEntry(e, raw = null) {
  counts.entries++;
  // The version after an entry is its sequence and one (`replica::apply`). APPLY: its changes applied instead.
  const kept = keeper.entry(raw, { seq: Number(e.sequence), changes: e.changes });
  if (e.changes > 0) { owe(e.sequence + 1); if (kept === 'follow') askFor('entry'); else if (raw.get(7)?.some((c) => Number(c.get(1)) !== 7)) turnsSoon(); }
  const actor = e.actor === ME ? soul : e.actor;
  const events = e.events.filter((ev) => ev.name !== SAID);
  for (const a of events.map(endedAct)) if (a && myFloors.before.size) actsTold.heard(a, Number(e.sequence));
  // souls#7921: an act of another holder of a thing whose turn this Soul may hold ended: it may have passed the turn
  // with no change this Soul hears (a game begun, a move), so the copy follows now, to at least this entry (a seal that
  // lags the stream is followed again), and its turn is read at once
  if (peers.size && events.some((ev) => ev.name === ACT_ENDED_ENTRY && e.actor !== ME && (peers.has(ANYONE) || peers.has(e.actor) || peers.has(String(ev.fields?.[1]))))) { owe(e.sequence + 1); followWanted = true; followWhy = 'turn'; follow(); }
  for (const ev of events) fire({ name: ev.name, fields: ev.fields, actor, toMe: Object.values(ev.fields).includes(ME), sequence: e.sequence });
  // 0.133: how far from its target a walk of mine ended (its end's field 7, mm), for that walk's receipt (`away_m`)
  for (const ev of events) {
    if (ev.name !== MOVE_ENDED || ev.fields?.[7] == null) continue;
    const mine = [ME, [...rowsOf(copy).values()].find((r) => r.soul === ME)?.id].filter(Boolean);
    // A2-4: one done as near as the crowd allows names the other body nearest its point (field 11)
    if (mine.includes(ev.fields[1])) { awayEnded.push({ sequence: Number(e.sequence), ...walkEnd(ev.fields) }); if (awayEnded.length > 20) awayEnded.shift(); }
  }
  // #5063: an act of mine made from afar (its end's field 8), for that act's receipt (`from_afar`)
  for (const ev of events) {
    const words = ev.fields?.[8] != null ? afarOf(ev, [ME, [...rowsOf(copy).values()].find((r) => r.soul === ME)?.id].filter(Boolean)) : null;
    if (words) { afarEnded.push({ sequence: Number(e.sequence), words }); if (afarEnded.length > 20) afarEnded.shift(); }
    const sat = ev.fields?.[8] != null ? satInOf(ev, [ME, [...rowsOf(copy).values()].find((r) => r.soul === ME)?.id].filter(Boolean)) : null;
    if (sat) { satEnded.push({ sequence: Number(e.sequence), words: sat }); if (satEnded.length > 20) satEnded.shift(); }
    const moved = ev.fields?.[14] != null ? movedOf(ev, [ME, [...rowsOf(copy).values()].find((r) => r.soul === ME)?.id].filter(Boolean)) : null;
    if (moved) { movedEnded.push({ sequence: Number(e.sequence), words: moved }); if (movedEnded.length > 20) movedEnded.shift(); }
  }
  // a gesture made toward this Soul, told in the next answer
  if (e.actor !== ME && events.some((ev) => ev.name === ACT_ENDED_ENTRY)) {
    const rows = rowsOf(copy), me = myBody(rows);
    for (const ev of events) towardMe.heard(ev, { rows, kinds: heldKinds(), me }, Date.now());
  }
  // soulsimulation#12136: this Soul's own follow, if one of these events ends it
  const over = events.map((ev) => (ev.name === ORDER_ENDED ? ordersOpen.own(ev.fields?.[1]) : null)).find((o) => o?.verb === FOLLOW);
  ordersOpen.heard(events);
  for (const w of entryWaiters.splice(0)) w();
  // souls#7183: who began or stopped following this Soul, and the end of its own follow, for the stream.
  if (events.some((ev) => ev.name === 'souls:order' || ev.name === 'souls:order-ended')) {
    const mine = [ME, [...rowsOf(copy).values()].find((r) => r.soul === ME)?.id].filter(Boolean);
    for (const n of followNotes(e.node, events, mine, follows)) {
      const told = { kind: 'followed', ...followSaid(n, namesNow), sequence: e.sequence }, next = over && !worldsStep(told) ? followNext(n) : null;
      note({ ...told, ...(next ? { order: over.sequence, try: next } : {}) });
    }
  }
  // soulsimulation/soulsimulation#9143: this Soul's place in a line for a full role, the role offered to it, its lost turn
  if (events.some((ev) => ev.name === 'souls:order' || ev.name === 'souls:order-ended' || ev.name === LINE_PLACE || ev.name === LINE_TAKE)) {
    const mine = [ME, [...rowsOf(copy).values()].find((r) => r.soul === ME)?.id].filter(Boolean);
    for (const n of lineNotes(e.node, events, mine, lines)) {
      // the order is over, taken or not: its sequence is no act under way any more (`look`'s "doing", `busy`)
      if (n.what === 'done' || n.what === 'ended') {
        const k = going.indexOf(lines.sequences.get(n.thing)); if (k >= 0) going.splice(k, 1);
        lines.sequences.delete(n.thing);
        if (n.what === 'done') continue;
      }
      if (n.what !== 'offered') { note({ kind: 'line', ...n, sequence: e.sequence }); continue; }
      // the place is offered for 20 s, less than an agent's turn: the Soul said yes when it asked to wait, so its join
      // is sent here, once, unless something of its own is under way or it was told to stop; then it is told the offer
      const held = holdsBack({ role: n.role, others: [...going.filter((s) => s !== lines.sequences.get(n.thing)), ...(plans.plan?.status === 'running' ? ['plan'] : [])], stopped: stopping || listeningOf(soulDirOf(home, soul))?.answer === 'no' });
      if (held) note({ kind: 'line', ...n, held, sequence: e.sequence });
      else takeLine(n, e.sequence);
    }
    keepLines();
  }
  // soulsimulation#8470: a restart left my body held in a place it cannot rise from, or let it out of one: said once,
  // in `pending` and `events`; a held one is in the brief while it is held there
  for (const ev of events) {
    const r = ev.name === RESTARTED ? restartedOf(ev, [ME, [...rowsOf(copy).values()].find((x) => x.soul === ME)?.id].filter(Boolean)) : null;
    if (!r || restartsNoted.has(e.sequence)) continue;
    restartsNoted.add(e.sequence);
    restartBoxed = r.how === 'resume-boxed-in' ? r : null;
    note(restartNote(r, rowsOf(copy), e.sequence));
  }
  // A walk of mine the world's ladder ended (N1): what it waited for, for that walk's receipt (stuck.mjs).
  for (const ev of events) {
    // soulsimulation#9020: a queue's head whose order ended waits no more: a step aside kept for it is let go.
    if (ev.name === ORDER_ENDED) makeWay.ended(ev.fields?.[1]);
    const s = ev.name === ORDER_ENDED ? stuckOf(ev, [ME, [...rowsOf(copy).values()].find((r) => r.soul === ME)?.id].filter(Boolean)) : null;
    if (s) { stuckSeen.push({ ...s, seenAt: Date.now() }); if (stuckSeen.length > 8) stuckSeen.shift(); }
  }
  // soulsimulation/soulsimulation#8853: a sit of mine held by a body standing still in its way, for that sit's receipt
  // (`way_waits`, which `join` reads to try another free seat) and this Soul's own log; and a wait that names my body
  // as the one in the way (written on the waiter's node): it steps aside once, when it is idle (make-way.mjs).
  for (const ev of events) {
    if (!['souls:place-way-waits', 'souls:make-way', 'souls:stays', 'souls:step-aside'].includes(ev.name)) continue;
    const rows = rowsOf(copy), body = [...rows.values()].find((r) => r.soul === ME)?.id, mine = [ME, body].filter(Boolean);
    const w = wayWaitsOf(ev, mine);
    if (w) {
      wayWaitsSeen.push({ sequence: Number(e.sequence), words: readableDetail(w.words, rows.values(), heldKinds()) });
      if (wayWaitsSeen.length > 20) wayWaitsSeen.shift();
      note({ kind: 'way-waits', say: readableDetail(w.words, rows.values(), heldKinds()), sequence: e.sequence });
    }
    // soulsimulation/soulsimulation#11528: the world walked this Soul aside in its sleep: told at the next reading, it calls nobody
    const moved = movedAsleepOf(ev, mine);
    if (moved) {
      if (!movedNoted.has(e.sequence)) { movedNoted.add(e.sequence); const n = movedAsleepNote(moved, rows, e.sequence); quietly.add(n); note(n); } // once, however often the entry comes
      continue;
    }
    if (buildAsks(ev, mine, rows, e.sequence)) continue;
    const m = makeWayOf(ev, mine);
    if (m) makeWay.told(m, { ...makeWayCtx(), sequence: e.sequence });
  }
  // E26: an invitation to a conversation, or the answer to this Soul's own, wakes a `wait`; so does (0.135) each word
  // of an activity this Soul is in, which the world addresses to its members: a join, the start, a leave, the end.
  const offers = events.filter((ev) => OFFER_EVENTS[ev.name]);
  if ((offers.length || events.some((ev) => MEMBER_EVENTS[ev.name])) && !notedEntry(e.sequence)) {
    const rows = rowsOf(copy), mine = mineIn(rows), body = mine[1] ?? ME;
    keepKinds(rows);
    for (const ev of offers) {
      const n = offerNote(ev, body, e.at);
      // Who declined, or did not answer (the event's field 3), for the offerer. One asked is told its offer's `from`,
      // and the offer's word from the offer it was told of (its node may never have been in this Soul's copy).
      const was = n?.from ? logged.findLast((x) => (x.what === 'offered' ? x.offer : x.what === 'invited' ? x.conversation : null) === n.conversation) : null;
      // soulsimulation#10932: one asked sees what its members do, in order, before it says yes
      const does = n?.kind === 'together' && n.what === 'offered' ? doesAsked(activitiesServed(home, seat.world), ev.fields?.[2], ev.fields?.[9]) : null;
      // soulsimulation#12147: which end of the load is left to the one asked, so that nobody has to say it
      const yours = n?.kind === 'carry' ? endLeftIn(rows, n.from, idsOf(ev.fields?.[3])) : null;
      if (n) note({ ...n, ...(yours ? { yours: { ...yours, name: nameIn(rows, yours.load, mine) } } : {}), ...(does ? { does } : {}), ...((n.what === 'declined' || n.what === 'lapsed') && !n.from && ev.fields?.[3] !== undefined ? { who: ev.fields[3] } : {}), ...(was ? { word: was.kind === 'together' ? was.touch : was.kind } : {}), sequence: e.sequence });
    }
    // #8522: an end's notice names its event (field 5) by the calendar's facts: its title and when it ended
    // #9552: what the world says to this member of its hold, in words: one such event is in an entry of its own
    for (const n of memberNotes(e, mine)) note({ ...n, ...holdSaid(rows, n, events.find((ev) => MEMBER_EVENTS[ev.name] === n.what)?.fields ?? {}, mine), ...(n.event ? { event: eventOf(n.event) } : {}), sequence: e.sequence });
    if (offers.length) mendCrossings();
  }
  // soulsimulation#8109: why a crew's load may not come down, told once for each body in the way while it waits
  for (const w of events.map(loadWaitOf)) {
    if (!w) continue;
    const rows = rowsOf(copy), own = mineIn(rows), was = loadWaits.get(w.activity);
    loadWaits.delete(w.activity);
    if (!stillWaits(rows, w, own)) continue;
    const poses = posesOf(copy), now = Date.now(), told = new Set(was && stillWhy(rows, poses, was, own, now) ? was.told : []), said = w.bodies.length ? w.bodies : [w.rule];
    if (said.some((x) => !told.has(x))) note({ ...loadWaitNote(rows, w, own, [...receipts.values()].some((r) => leaveStands(r, w.activity))), sequence: e.sequence });
    loadWaits.set(w.activity, { ...w, at: now, stands: standsOf(rows, poses, w, own), told: new Set([...told, ...said]) });
    if (loadWaits.size > 32) loadWaits.delete(loadWaits.keys().next().value);
  }
  // soulsimulation#9545: why this Soul's leave, or its crew's work, waits; a build's work is said from its node
  for (const ev of events) {
    const rows = rowsOf(copy), said = memberWaits.heard(ev, rows, mineIn(rows), saysItself(rows), { sequence: e.sequence });
    if (said) note({ ...said, sequence: e.sequence });
  }
  if (events.length) remember([{ sequence: e.sequence, at: e.at, actor, events }]);
}

/** souls#6485: a `your turn` note when the copy shows this Soul newly holding a thing's turn (its `roles.now.floor` link),
 *  and (souls#7921) newly holding the turn of a role it holds (the role's `turn` field), with that role's own acts. The
 *  note is a member line with its `try`, so it wakes `next` and `stream` as words said to this Soul do. The other members
 *  are told whose turn it is now and why (soulsimulation#9141, `floorNotes`; which of them it wakes is said there). */
let myTurns = new Set(), turnsVersion = null, turnsDue = null, peers = new Set();
/** souls#7976: the things this Soul holds a role at but not the lead (`leadsWatched`), as `turnsSeen` last read them. */
let myLeads = new Map();
/** soulsimulation#10277: the counts with a top that this Soul's own acts raise (`topsHeld`), as `turnsSeen` last read them. */
let myTops = new Map();
/** souls#8006: the others in this Soul's gatherings (`gatheringsOf`), as `turnsSeen` last read them: a line one of them says wakes it. */
let myGatherings = new Map();
/** soulsimulation#8122: the ends of acts heard that may pass a turn (`ActsTold`), the turns as last read with the notes
 *  that wait for a copy past such an end (`FloorsRead`), and the timer that tells those if no copy comes. */
const actsTold = new ActsTold(), myFloors = new FloorsRead();
let floorsDue = null;
function passesNoted(notes, now = new Set()) {
  for (const { note: n, wakes: ends } of notes) {
    if (now.has(n.thing)) continue; // told `your turn` there: one line for one thing
    if (!ends) quietly.add(n);
    note(n);
  }
}
/** Tells the waiting notes whose time is over: by reading the turns again, or as they are while the copy is compared. */
function floorsTimed() {
  clearTimeout(floorsDue);
  const due = myFloors.due();
  if (due === null) return;
  floorsDue = setTimeout(() => {
    if (!syncing) { turnsSeen(); return; }
    const rows = rowsOf(copy);
    passesNoted(myFloors.late(rows, mineIn(rows), actsTold), myTurns);
    floorsTimed();
  }, Math.max(0, due - Date.now()));
  floorsDue.unref?.();
}
/** soulsimulation#9141: whether this Soul's newest act at a thing is what passed its turn: its form does (`passesFloor`), the
 *  world did not refuse it, and it was counted for no pass before (one act passes a turn once). */
const passedBy = new Map();
function passedIt(id, entry) {
  const o = ownActs.get(id), r = o && ownAct(id, Date.now()) ? receipts.get(o.seq) : null;
  if (!r || passedBy.get(id) === o.seq || r.answers.some((a) => a.answer === 'refused') || !r.verbs.some((v) => passesFloor(entry, String(v).split(':').at(-1)))) return false;
  passedBy.set(id, o.seq);
  return true;
}
/**
 * soulsimulation#9254: the parts this Soul holds (`partsHeld`) as `turnsSeen` last read them, and those an act of its own
 * has ended that it has not been told of: a sit at another thing takes the place its part was tied to, and the world
 * ends the part with no word of its own. Kept apart from `events`: it wakes nothing, and is said in the answer to that
 * act, else in the next answer of `wait`, `next` or `stream` that comes anyway (`partsTold`).
 */
let myParts = new Map(), partsOver = new Map();
/** The act of this Soul's own that ended its part `role` at thing `id` (`partEndedBy`), of those that go now or ended a moment ago. */
function endedBy(rows, id, role, entryOf) {
  const now = Date.now(), recent = [...receipts.values()].filter((r) => !r.words && r.verbs[0] !== 'souls:cancel' && (going.includes(r.sequence) || now - (Date.parse(r.answers.at(-1)?.at) || 0) <= OWN_MS));
  return partEndedBy(recent, { rows, id, role, entryOf, body: entryOf([...rows.values()].find((r) => r.soul === ME)) });
}
/** An end the world said itself (its time is up, too far from it): that event tells it. */
const endSaid = (id) => logged.some((e) => e.kind === 'activity' && e.activity === id && Date.now() - (loggedAt.get(e.n) ?? 0) <= OWN_MS);
function partsSeen(rows, mine, entryOf) {
  const now = partsNow(rows, mine, entryOf);
  for (const [id, was] of myParts) {
    if (now.has(id) || !rows.has(id) || endSaid(id)) continue;
    const by = endedBy(rows, id, was.role, entryOf);
    if (by) partsOver.set(id, { ...was, by: String(by.verbs[0]).split(':').at(-1) });
  }
  for (const id of partsOver.keys()) if (now.has(id) || !rows.has(id)) partsOver.delete(id);
  myParts = now;
}
/** The sentences of the parts ended and not told yet, each said once. */
function partsTold() {
  if (signedIn && !syncing && copyVersion !== null && copyAt() !== turnsVersion) turnsSeen();
  if (!partsOver.size) return [];
  const rows = rowsOf(copy), out = [...partsOver].filter(([id]) => !endSaid(id)).map(([id, was]) => partEndedNow(rows, id, was)).filter(Boolean);
  partsOver = new Map();
  return out;
}
/** As lines of `next` or `stream`, beside others that are handed. */
const partLines = () => partsTold().map((note) => ({ kind: 'member', what: 'part-ended', note }));
function turnsSeen() {
  turnsVersion = copyAt();
  const rows = rowsOf(copy), kinds = heldKinds(), mine = mineIn(rows), entryOf = (r) => kinds[r.entry ?? r.kind] ?? null;
  using.seen(rows, myBody(rows)); // soulsimulation#8823: what this Soul put down itself
  // #8395: a later sync can remove a crew before its addressed end arrives.
  keepKinds(rows);
  const roles = roleTurnsHeld(rows, { mine, entryOf });
  const now = new Set([...turnsHeld(rows, { mine, entryOf }), ...roles.keys()]);
  const info = new Map([...roles].map(([id, t]) => [id, { role: t.role, ...((y) => (y ? { yours: y } : {}))(actsText(t.acts, id, t.asks)) }]));
  if (nextQueue.drop(turnOver(now))) saveNext(); // soulsimulation#9215
  for (const n of turnNotes(rows, myTurns, now, info)) note(n);
  passesNoted(myFloors.read(rows, floorsOf(rows, { mine, entryOf }), mine, actsTold, sequenceOf(copyVersion), (id) => passedIt(id, entryOf(rows.get(id)))), now);
  floorsTimed();
  peers = turnPeers(rows, { mine, entryOf });
  myTurns = now;
  // #8373: a move of its own opened where this Soul holds a role: the other place taken, the state its move needs come,
  // or the calendar item tied to that thing begun (read again at the first start to come)
  // (the calendar is read only where a move is open, so a copy with none costs nothing more)
  const open = movesHeld(rows, { mine, entryOf }), soon = open.size ? calendarSoon(rows, kinds) : new Map();
  const moves = soon.size ? new Map([...open].filter(([id]) => !soon.has(id))) : open;
  // soulsimulation#9249: a move said and not read yet is said no more once it is done; one still open that the same line
  // was about is said again, by itself
  const over = moveOver(moves), gone = [...nextQueue.items.filter((i) => i.state === 'waiting' && over(i.line)).map((i) => i.line.activity), ...events.filter(over).map((e) => e.thing)];
  if (nextQueue.drop(over)) saveNext();
  for (let i = events.length - 1; i >= 0; i--) if (over(events[i])) events.splice(i, 1);
  for (const id of gone) myMoves.delete(id);
  for (const n of moveNotes(rows, myMoves, moves, entryOf)) note(n);
  myMoves = moves;
  movesAtStart(soon);
  // souls#7976: a thing this Soul holds a role at began (its lead role came to be held), showed something, or stopped
  const leads = leadsWatched(rows, { mine, entryOf });
  const shut = new Set(); // told `no-move-left`: not told the same twice
  for (const n of leadNotes(rows, myLeads, leads, entryOf)) { if (n.quiet) quietly.add(n); if (n.what === 'no-move-left') shut.add(n.thing); note(n); }
  myLeads = leads;
  // soulsimulation#10277: what this Soul puts into takes no more, or takes again; of the two only what is so now is said
  const tops = topsHeld(rows, { mine, entryOf }), past = topOver(tops);
  if (nextQueue.drop(past)) saveNext();
  for (let i = events.length - 1; i >= 0; i--) if (past(events[i])) events.splice(i, 1);
  for (const n of topNotes(rows, myTops, tops, entryOf)) if (!shut.has(n.thing)) note(n);
  myTops = tops;
  myGatherings = gatheringsOf(rows, { mine, entryOf });
  partsSeen(rows, mine, entryOf);
  for (const n of memberWaits.caught(rows, mine, saysItself(rows))) note(n);
  for (const n of buildWaits.notes(rows, mine, Date.now())) note(n);
  buildParts.seen(rows, buildUnderWay(rows, mine), mine);
  keepWaits();
  if (waitCalls().length) for (const w of wakers.splice(0)) w(); // also one that time alone lets call: this runs at each compare with the world, every 5 s
}
/** #8743: the waits of the builds this Soul is in; what they called for, and when, is kept over a restart. */
const buildWaits = new BuildWaits(state.waits, (row) => workWord(row, heldKinds()), buildFull);
/** #10034: whether every place of the build `row` the world runs is filled, as `look` says it, and this Soul has not asked to leave it. */
function buildFull(rows, row) {
  const run = worldRunOf(rows, row, runCtx()), kinds = heldKinds();
  return Boolean(run?.assembly) && allFilled(row, { kinds, card: runCard(rows, run.assembly, kinds) }) && !runLeaving(row);
}
/** #10059: the parts this Soul carries for the build it is in. */
const buildParts = new BuildParts();
/** The build the world runs that this Soul is in, `{row, assembly}`; null for a take-down, for one with every place filled, whose end is said by itself (#10034), and for one it asked to leave. */
function buildUnderWay(rows, mine) {
  const run = worldRunIn(rows, mine, runCtx());
  return run?.assembly && workWord(run.row, heldKinds()) === 'build' && !buildFull(rows, run.row) && !runLeaving(run.row) ? run : null;
}
function keepWaits() {
  const kept = buildWaits.kept(Date.now());
  if (JSON.stringify(kept) !== JSON.stringify(state.waits ?? { told: [] })) { state.waits = kept; save(); }
}
/** #8373: the moves open to this Soul, as `turnsSeen` last read them (id → [form]). */
let myMoves = new Map(), movesDue = null;
/** #8373: the places of the calendar items that start later, by id → the item's start, in real ms. */
const calendarSoon = (rows, kinds) => startsLater(copy, kinds, { rows, me: ME, clock: clockOf(copy) });
/** #8373: the copy is read again for moves once the first of those items starts (a start is no change to the copy). */
function movesAtStart(soon) {
  if (movesDue) { clearTimeout(movesDue); movesDue = null; }
  const first = Math.min(...soon.values());
  if (!Number.isFinite(first)) return;
  const fire = () => { if (syncing) { movesDue = setTimeout(fire, MOVES_AFTER_START_MS); movesDue.unref?.(); return; } movesDue = null; turnsSeen(); };
  movesDue = setTimeout(fire, Math.max(0, first - Date.now()) + MOVES_AFTER_START_MS);
  movesDue.unref?.();
}
const MOVES_AFTER_START_MS = 500;
/** souls#7921: a change the stream applied to the copy is read for turns a moment after it, once for a burst of them. */
function turnsSoon() {
  if (turnsDue) return;
  turnsDue = setTimeout(() => { turnsDue = null; if (!syncing && copyAt() !== turnsVersion) turnsSeen(); }, TURNS_SOON_MS);
  turnsDue.unref?.();
}
const TURNS_SOON_MS = 100;

/** Heard utterances for an answer: the speaker's name from the copy beside its id. */
const named = (rows, hs) => hs.map((e) => ({ ...e, ...(rows.get(e.from)?.name ? { name: rows.get(e.from).name } : {}) }));
/** This Soul's ids in the copy: its Soul's, and its body's once born (a joined body is minted, not the Soul's id). */
const mineIn = (rows) => [ME, ...[...rows.values()].filter((r) => r.soul === ME && r.id !== ME).map((r) => r.id)];
/** 0.135: the kinds of the activities seen in the copy, by id, so an event of one gone since is still named. */
const activityKinds = new Map(), activityParents = new Map(), ACTIVITY_KINDS_KEPT = 500;
function keepKinds(rows) {
  for (const r of rows.values()) {
    if (!r.members) continue;
    // #8395: the child's goal can be cleared and its node removed before its end is read.
    if (r.memberActivity) activityParents.set(r.id, r.memberActivity);
    if (activityKinds.has(r.id)) continue;
    activityKinds.set(r.id, r.kind);
    if (activityKinds.size > ACTIVITY_KINDS_KEPT) {
      const oldest = activityKinds.keys().next().value;
      activityKinds.delete(oldest);
      activityParents.delete(oldest);
    }
  }
}
/** An entry's answers are noted once, however it came (addressed, and as a body's entry near this Soul). */
const notedEntries = new Set();
function notedEntry(sequence) {
  if (notedEntries.has(sequence)) return true;
  notedEntries.add(sequence);
  if (notedEntries.size > 1000) notedEntries.delete(notedEntries.values().next().value);
  return false;
}
/** An event as an answer shows it: what was heard with its speaker's name; an offer, an answer or an activity's word
 *  with its activity's word and each Soul's name (`../together/members.mjs`). */
function shownOf(rows, e) {
  if (e.kind === 'heard') return named(rows, [e])[0];
  keepKinds(rows);
  const parent = e.kind === 'activity' ? activityParents.get(e.activity) : undefined;
  const mine = mineIn(rows), run = e.kind === 'activity' && worldRunIn(rows, mine, runCtx());
  const inRun = run && (e.activity === run.row.id || parent === run.row.id);
  const step = inRun && parent === run.row.id; // of a crew the world formed for one part of the build this Soul is in
  const shownE = shownEvent(rows, e, { mine, kinds: activityKinds, worldSteps: parent !== undefined || inRun, build: step ? { id: parent, word: workWord(run.row, heldKinds()) } : null });
  // #5375: a member event's one next command: `wait` for one who does not lead, the take for a crew's opener once
  // every hand is in.
  if (e.kind === 'activity' && shownE.activity) {
    const kinds = heldKinds();
    // souls#6929: the world's own next command (an activity it says is over: `leave <id>`) comes first, with the
    // entry's words of why.
    // #8522: an end the world lets each holder out at says so in words, never `leave`; a refused exit asks for it
    const held = shownE.over ? holdsNow(shownE.activity) : undefined;
    // (in an activity the world runs, the world walks its members: no place of a hold's to go to by their own command)
    // (nor a step of its own out of a crew whose load waits to come down: the world's next word for the activity stands)
    if (inRun && (isHoldWord(e.what) || e.what === 'load-waits' || isMemberWait(e.what))) delete shownE.next;
    if ((e.what === 'crew-waits' || e.what === 'hold-kept') && !shownE.next) return shownE; // nothing for this Soul to do
    const told = shownE.next ?? (shownE.over && shownE.what === 'ended' ? overNote(shownE, held) : shownE.over && held !== false ? `it is over and you still hold your place: \`leave ${shownE.activity}\`` : undefined), because = shownE.why ? kinds[rows.get(shownE.activity)?.entry ?? rows.get(shownE.activity)?.kind]?.text?.[shownE.why] : null;
    if (typeof because === 'string') shownE.because = because;
    // souls#6498: in an activity the world runs, its events and those of the crews it forms for its steps leave one
    // command for the parent. A child ending does not say that every place is filled.
    if (parent !== undefined) shownE.parent_activity = parent;
    if (inRun) {
      const leaving = runLeaving(run.row);
      if (told || leaving?.done) return shownE;
      const next = worldRunNext(run.row, { kinds, card: runCard(rows, run.assembly, kinds), leaving: leaving?.sequence ?? null, why: leaving?.why });
      // #10059: that the world runs it is said with the build's own events, not again with each part's crew
      return step && next === WORLD_RUN_NEXT ? shownE : { ...shownE, next: `you are in ${run.row.id}: ${next}` };
    }
    if (parent !== undefined && !told) return shownE;
    let next = told ?? memberNext(rows, shownE.activity, e.what, { mine: mineIn(rows), opened: (id) => state.opened?.[id] ?? rows.get(id)?.load ?? null, entryOf: (r) => (r ? kinds[r.entry ?? r.kind] : null), kinds });
    // #5377: this Soul now leads a crew that holds nothing and whose goal slot is filled (its opener left, another
    // crew seated the part): nothing is left for it, and the one command is to leave
    const led = rows.get(shownE.activity), g = led?.goal, slotsNow = g && posesOf(copy);
    if (g && isCrew(led.kind) && mineIn(rows).includes(led.members?.[0]?.body) && ![...rows.values()].some((r) => r.parent === led.id && !r.soul)
      && [...rows.values()].some((r) => r.parent === g.bay && slotsNow.get(r.id)?.slot === g.slot)) next = `the slot this crew was for is filled: nothing is left for it: \`leave ${led.id}\``;
    // #5377: and one this Soul is in whose part is seated (its goal cleared, its slot filled), lead or not
    else if (led?.members?.some((m) => mineIn(rows).includes(m.body)) && doneCrew(rows, led, posesOf(copy))) next = `the part this crew carried is seated and it holds nothing now: let go: \`leave ${led.id}\``;
    if (next) shownE.next = next;
  }
  return shownE;
}

// --- Commands on the Unix socket --------------------------------------------------------------------------------
/** The copy brought current through the gateway (a sync under way is waited for); false if it could not be. `newer`: by a
 *  sync that starts after this call, however lately the copy was confirmed. */
function refresh(newer = false) {
  const ended = () => new Promise((ok) => syncing.waiters.push(Object.assign((v) => ok(v), { need: 0 })));
  if (newer && syncing) return ended().then((done) => done && (syncing ? ended() : refresh(true))); // the one under way asked before this call
  // A copy confirmed within RECENT_MS, holding this Soul's own writes and every change an entry named (or being brought
  // to them by a follow under way), answers now. In a busy world a follow is nearly always under way, and waiting on
  // it held each command up to a second, past the command's 5 s under machine load (#4700's audit: a world whose
  // ground record is 8 MB fetches it again whenever a body on the ground moves). A creator's edit is planned at the
  // world's version, so a creator's daemon always asks.
  const at = atNow();
  // soulsimulation/soulsimulation#7611, APPLY: the stream's word is on the bodies near alone, so what a command is answered
  // from was compared within RECENT_MS, as without it; an entry applied since is in it too.
  const sure = APPLY ? keeper.comparedAt : confirmedAt;
  if (!newer && seat.grant.actor !== 'creator' && signedIn && sure !== null && performance.now() - sure < RECENT_MS && ownHeld() && (syncing || (APPLY ? lacking() === Infinity : at >= owed))) return Promise.resolve(true);
  if (!syncing && (!ws || !signedIn)) return Promise.resolve(false);
  if (!syncing) startSync(ws, 'refresh');
  // It waits for the version owed when it asked (`syncAnswer`), not for one an entry names while it waits.
  return new Promise((ok) => syncing.waiters.push(Object.assign((v) => ok(v), { need: owed })));
}

/** Said with an act that no socket took: `ok: true, sent: false` alone reads as done. */
const UNSENT = 'NOT sent: this client does not reach the world now. It keeps the act and sends it once it does, if that is in time.';
/** The versions of the copy a creator's commands were last answered from, by the `at` each answer says, the newest last: an edit
 *  made of such an answer says it (`read`), and goes as an edit of the world as it was then (`ops-creator.mjs`). */
const VERSIONS_MOST = 64, versionsRead = new Map();
/** The copy as it is now, kept as one that was read; its `at`. */
function readNow() {
  const at = atNow();
  if (copyVersion) { versionsRead.delete(at); versionsRead.set(at, copyVersion); }
  if (versionsRead.size > VERSIONS_MOST) versionsRead.delete(versionsRead.keys().next().value);
  return at;
}

/**
 * Ends an answer with the copy's version and what changed since the answer before, the copy brought current first
 * unless `now` (an act answers at once, from the copy as it is).
 */
async function closing(out, f, { now = false, age = null } = {}) {
  age ??= await ageAfter({ now });
  if (seat.grant.actor === 'creator') readNow();
  // #8198: a titled thing by its title in every answer (`look`'s room and changes as its `holding`), as `find` and `inspect` name it
  const rows = titledRows(rowsOf(copy), heldKinds()), changes = changedBetween(shown, rows);
  shown = rows;
  shownVersion = copyVersion;
  // soulsimulation#8823: what a creator changed is said as the creator's, not again as a change nobody explained
  const { unexplained, changed } = changedWith(changes, changedBlock, { said: creatorSaid.splice(0), explained: creatorExplained, open: (id) => creatorTold.has(id) });
  const old = age.old_copy ? { old_copy: age.old_copy } : {}; // soulsimulation#10109: before anything else
  // An act taken while no world is reached: kept here, and said so, or `ok: true` reads as done.
  const unsent = out.ok === true && out.sent === false && !signedIn ? { unsent: UNSENT } : {};
  return { ...old, ...unsent, ...out, ...(f ? f(rows, unexplained) : {}), at: atNow(), ...age, changed };
}

/** Whether this Soul's body is in a thing whose slots admit bodies (a seat, a bed, a balloon's basket), as the copy has it. */
function inBodySlot(rows) {
  const body = [...rows.values()].find((x) => x.soul === ME), on = body?.parent ? rows.get(body.parent) : null;
  return Object.values(heldKinds()[on?.entry ?? on?.kind]?.slots ?? {}).some((x) => x?.admits === 'body');
}

/** `{holding}`: the things in this Soul's body's hands, by id, name and kind (`brief.mjs` `holdingOf`); `{}` for none.
 *  The words the world gave for a held thing's text fields (a book's title and first page, #4837) go under `quoted`
 *  only for the things `quote(id)` names: every one in `look`, an act's own target in its answer (`read:<book>`). */
function holdingOf(rows, quote = () => true) {
  return heldIn(rows, [...rows.values()].find((r) => r.soul === ME)?.id, heldKinds, quote);
}

/**
 * Trial 0.137: the brief's own lines about this Soul's body: what it is doing (its newest act still going, by verb and
 * thing, with the most seconds the world gives it; else its crew's work, its seat, or its posture), what it holds, and how far
 * each row is from it (the brief's things, nearest first).
 */
/** #8452: the copy's calendar items, read once per copy version (a brief, the coming wakes and item entries share it). */
let calendarRead = { version: null, items: null };
function calendarNow() {
  if (calendarRead.version !== copyAt() || !calendarRead.items) calendarRead = { version: copyAt(), items: calendarItems(copy, { ...definedIn(copy), ...folderKinds(kindsDir(home, seat.world)) }) };
  return calendarRead.items;
}

/** soulsimulation/soulsimulation#8452: the posted events on now or starting soon at a place this Soul can join, as the
 *  brief names them (`eventsSoon`): published facts, never what to do. The first SOON_SHOWN, and how many more there are
 *  (soulsimulation#9249: they were cut with no word, so a Soul that only looks could miss one). */
function eventsNear(rows, metres) {
  const clock = clockOf(copy);
  if (!clock) return {};
  const all = eventsSoon(calendarNow(), { rows, me: ME, clock, cal: calendarOf(copy), nowMs: Date.now(), joins: joinsNow(rows), places: placesNow(rows), roles: rolesNow(rows), metres, most: Infinity });
  return { events: all.slice(0, SOON_SHOWN), eventsMore: Math.max(0, all.length - SOON_SHOWN) };
}

/** soulsimulation/soulsimulation#8522: the events that ended lately (`eventsEnded`), as the brief names them: what
 *  was held there is no longer theirs. */
function endedNear(rows) {
  const clock = clockOf(copy);
  return clock ? eventsEnded(calendarNow(), { rows, me: ME, clock, cal: calendarOf(copy), nowMs: Date.now() }) : [];
}
/** #8522: the places of the events that ended lately, by id (`endedAt`), for `to_join`. */
function endedPlaces(rows) {
  const clock = clockOf(copy);
  return clock ? endedAt(calendarNow(), { rows, me: ME, clock, cal: calendarOf(copy), nowMs: Date.now() }) : new Map();
}
/** #8522: the event a notice of an end names (its field 5), as the copy's calendar has it: id, title, end time. */
const eventOf = (id) => (id ? eventFacts(calendarNow(), id, calendarOf(copy)) ?? { id } : null);

/** What this Soul is aboard now, when that moves on a course: a bus, a balloon (`../check/aboard.mjs`); else null. */
function rideNow(rows) {
  const c = driveCtx(), on = c.me ? drivenAt(rows, c.me.id, c) : null;
  if (on) {
    const v = lookAtDriven(on.row.id), d = driving.current(), left = d ? receipts.get(d.sequence)?.answers.findLast((a) => a.expected_by)?.expected_by : null;
    return { id: on.row.id, name: on.row.name, atStop: !v?.moving, mayLeave: !v?.moving, words: drivenWords(on, { moving: Boolean(v?.moving), fresh: riding.now()?.car === on.row.id && riding.now().went && v?.steer?.does !== 'short', by: standsBy(rows, v?.at, c.placeAt),
      waits: v?.moving && v.steer?.does === 'waits' ? nameSaid(rows.get(v.steer.who)?.name, 'something in its way') : null,
      drive: d && d.car === on.row.id ? { name: d.goal.name, left_s: left ? Math.max(0, Math.round((Date.parse(left) - Date.now()) / 1000)) : null } : null }) };
  }
  return aboardOf({ rows, me: ME, courseAt: wire.courseAt, now: worldNowOrReal(), driver: (row) => lineDriver(row, c), noLine: (row) => pulledBy(row, rows, heldKinds()) });
}

// soulsimulation/soulsimulation#4932: the drive this Soul has under way (`act drive:<place>`), one act from its first steer to
// the place: `drive/drive.mjs` decides, here is what it reads and says.
const metresAt = (rows, id) => { const p = spotOf(rows, id); return p ? [p[0] / 1e6, p[2] / 1e6] : null; };
function driveCtx() {
  const rows = rowsOf(copy), kinds = heldKinds(), poses = posesOf(copy), entryOf = (r) => kinds[r.entry ?? r.kind];
  const slotOf = (id) => poses.get(id)?.slot ?? null, me = [...rows.values()].find((r) => r.soul === ME) ?? rows.get(ME) ?? null;
  const wheelFree = (car) => { const e = entryOf(car), n = Object.keys(e.slots).indexOf(drivenOf(e).drive) + 1; return ![...rows.values()].some((r) => r.parent === car.id && r.soul !== undefined && slotOf(r.id) === n); };
  return { rows, me, entryOf, slotOf, placeAt: (id) => groundOf(rows, id)?.at ?? (drivenOf(entryOf(rows.get(id) ?? {})) ? metresAt(rows, id) : null), ringAt: (id) => groundOf(rows, id)?.ring ?? null, findOne: (words) => findOne(words, null), wheelFree, drives: drivesHere(), spot: (o) => spotIn(rows, kinds, o) };
}
/** Whether this world drives things on the ground: until it has refused one (`moves on no course`), and again once it runs another build. */
function drivesHere() { return !state.noDriving || Boolean(counts.build && counts.build !== state.noDriving); }
function lookAtDriven(id) {
  const rows = rowsOf(copy), row = rows.get(id);
  if (!row) return null;
  const now = worldNowOrReal(), on = row.moving ? onCourse(row, { courseAt: wire.courseAt, now }) : null, spot = row.moving ? courseSpot(row, null, { courseAt: wire.courseAt, now }).now : null;
  return { moving: Boolean(row.moving), at: spot ? [spot[0] / 1000, spot[2] / 1000] : metresAt(rows, id), steer: steerOf(row.steer, idText), endsInS: on?.backInS ?? (on?.atStop ? 0 : null) };
}
/** How long `legs` take from `at`, s: at the speed the thing's entry says, less for its bends and its setting off. */
function driveSeconds(car, at, legs) {
  const speed = (heldKinds()[car?.entry ?? car?.kind]?.vehicle?.speed_mm_s ?? 9000) / 1000;
  return Math.ceil(legs.reduce((s, p, k) => s + Math.hypot(p[0] - (legs[k - 1] ?? at)[0], p[1] - (legs[k - 1] ?? at)[1]), 0) / (speed * 0.85)) + 5;
}
const driveLegs = (from, to) => routeOf(roadsOf(rowsOf(copy)), from, to).legs;
const driving = driveKeeper({
  kept: () => state.drive ?? null, keep: (d) => { if (d) state.drive = d; else delete state.drive; save(); },
  // A further steer is the drive's own, not one more act of the Soul's: `now`, `stop` and `pending` go by the drive.
  // `begun`: a pause of the owner's does not leave a drive under way without its steering or its brake.
  steer: (car, to, near) => {
    const { sequence } = sendIntent(['carrier:steer'], { target: car, params: carrierParams({ verb: 'carrier:steer', args: { x: to[0], z: to[1] }, near }).params, basis: state.cursor, automatic: true, begun: true });
    const k = going.indexOf(sequence); if (k >= 0) going.splice(k, 1);
    return sequence;
  },
  brake: (car) => { const { sequence } = sendIntent(['carrier:stop'], { target: car, basis: state.cursor, automatic: true, begun: true }); const k = going.indexOf(sequence); if (k >= 0) going.splice(k, 1); return sequence; },
  aboard: (car) => [...rowsOf(copy).values()].filter((r) => r.parent === car && r.soul !== undefined && r.soul !== ME && r.id !== ME).map((r) => ({ id: r.id, name: r.name ?? 'somebody' })),
  gotOut: (car, id) => { const r = rowsOf(copy).get(id); return Boolean(r) && r.parent !== car; },
  edge: (d, from) => { const c = driveCtx(), g = groundOf(c.rows, d.goal.id), car = c.rows.get(d.car); return g?.ring && car ? c.spot({ car, ring: g.ring, middle: d.goal.place ?? g.at, from, edge: d.goal.at })?.at ?? null : null; },
  gap: (d, at) => { const rows = rowsOf(copy), ring = groundOf(rows, d.goal.id)?.ring; return ring ? gapTo(ring, at) : gapToWay(rows.get(d.goal.id), at); },
  look: lookAtDriven, legs: driveLegs, now: () => Date.now(), log, name: (id) => rowsOf(copy).get(id)?.name ?? null,
  standing: (car) => { const c = driveCtx(); return standsBy(c.rows, metresAt(c.rows, car), c.placeAt); },
  going: (sequence, d) => {
    if (!d) { const e = { kind: 'answer', sequence, version: null, answer: 3, expected_ms: 8000, left_ms: 60_000 }; note(e); return; } // a stop: it brakes
    const at = lookAtDriven(d.car)?.at ?? d.goal.at, s = driveSeconds(rowsOf(copy).get(d.car), at, d.legs ? [d.to, ...d.legs] : driveLegs(at, d.goal.at));
    const e = { kind: 'answer', sequence, version: null, answer: 3, expected_ms: s * 1000, left_ms: s * 3000 + 120_000 };
    note(e); keyAnswered(e);
  },
  ended: (sequence, { kind, reason, detail, by, there }) => {
    if (by !== undefined && serving.has(sequence)) replacedBy.set(sequence, by);
    const e = { kind: 'answer', sequence, version: null, answer: kind, reason, ...(there ? { there } : {}), ...(detail ? { detail: readableDetail(detail, rowsOf(copy).values(), heldKinds()) } : {}) };
    servedOver(sequence, kind, reason);
    note(e); keyAnswered(e); save();
  },
});
/** A steer to a named place just sent as `sequence`: the act is the whole drive. What its answer says of it; null for any other act. */
function beginDrive(sequence, c) {
  // a steer to a bare point is a drive there too: its end, `stop` and `now` are the same
  if (c && !c.drive && c.verb === 'carrier:steer' && typeof c.args?.x === 'number' && drivenOf(driveCtx().entryOf(rowsOf(copy).get(c.this) ?? {}))) c.drive = { name: `${c.args.x},${c.args.z}`, at: [c.args.x, c.args.z] };
  if (!c?.drive) return null;
  driving.begin({ sequence, car: c.this, goal: c.drive });
  return { ...driveSaid(c), note: `this act ends when you are there; to go elsewhere on the way, act drive:<place>; to stop, act carrier:stop:${c.this}` };
}
/** Where this Soul stands, `{ at_m: [x, z] }` in metres: the point `walk:<x>,<z>` and `drive:<x>,<z>` take; nothing with no body here. */
const standAt = () => { const rows = rowsOf(copy), b = driveCtx().me, at = b && metresAt(rows, b.id); return at ? { at_m: at.map((v) => Math.round(v * 10) / 10) } : {}; };
/** The drive `c` asks for, in short: what is driven, where to, how far and about how long. */
function driveSaid(c) {
  const rows = rowsOf(copy), car = rows.get(c.this), at = metresAt(rows, c.this), legs = at ? driveLegs(at, c.drive.at) : [c.drive.at];
  const metres = Math.round(legs.reduce((s, p, k) => s + Math.hypot(p[0] - (legs[k - 1] ?? at ?? p)[0], p[1] - (legs[k - 1] ?? at ?? p)[1]), 0));
  return { drive: { car: car?.name ?? c.this, to: c.drive.name, metres, about_s: driveSeconds(car, at ?? c.drive.at, legs) } };
}
/** A thing driven by another that this Soul rides in came to stand: said once, with where (`rideWatch`). */
let riddenAt = null;
const riding = rideWatch({
  ride: () => { const c = driveCtx(), on = c.me ? drivenAt(c.rows, c.me.id, c) : null; return on && { car: on.row.id, wheel: on.wheel, moving: Boolean(on.row.moving), short: steerOf(on.row.steer, idText)?.does === 'short', driver: on.driver?.name ?? null, name: on.row.name }; },
  current: () => refresh(true),
  stands: (on) => { const c = driveCtx(); note({ kind: 'ride-stands', car: on.name, id: on.car, at: standsBy(c.rows, metresAt(c.rows, on.car), c.placeAt), driver: on.driver }); },
});
function rideSeen(now) {
  // looked at only when the copy changed, or while a thing just put down has not stood long enough
  if (!riding.now()?.since && riddenAt === copyAt()) return;
  riddenAt = copyAt();
  riding.look(now).catch((e) => log(`ride: ${String(e?.message ?? e).slice(0, 200)}`));
}

function meNow(rows) {
  const body = [...rows.values()].find((r) => r.soul === ME);
  if (!body) return {};
  const r = receipts.get(going.at(-1)), on = body.parent ? rows.get(body.parent) : null;
  const work = crewWork(rows, mineIn(rows), (id) => nameIn(rows, id));
  let now = work ? crewWorkText(work) : inBodySlot(rows) && on ? `in ${nameSaid(on.name)} (${on.id})` : postureSaid(body, heldKinds());
  const moved = r || work ? null : activitiesOf(rows, mineIn(rows), roleMoves).find((a) => a.moves);
  if (moved) now = `${moved.moves}, in ${moved.word} with ${withWhom(moved.with)}`; // the world makes them
  now = gettingOff(rows) ?? now; // not `standing` yet
  if (r) {
    const verb = String(r.verbs[0] ?? '').replace(/^.*:/, '').replace(/_/g, ' '), t = rows.get(String(r.target ?? '').split(' ')[0]);
    const timed = r.answers.findLast((a) => a.ends_by), ends = timed?.expected_by ?? timed?.ends_by;
    const left = ends ? Math.max(0, Math.round((Date.parse(ends) - Date.now()) / 1000)) : null, leaves = leaveStands(r, String(r.target ?? '').split(' ')[0]);
    now = driving.current()?.sequence === r.sequence ? `driving to ${nameSaid(driving.current().goal.name)}${left !== null ? `, about ${left} s left` : ''}` : `${verb === 'walk' ? 'walking to' : leaves ? 'waiting to leave' : verb}${t && t.id !== body.id ? ` ${nameSaid(t.name)} (${t.id})` : ''}${left !== null && !leaves ? `, ${timed.expected_by ? 'about' : 'at most'} ${left} s left` : ''}`;
  }
  // soulsimulation/soulsimulation#10182: aboard a bus, where it is, its next stop and when, and how to get off
  const ride = aboardWords(rideNow(rows), { refused: true });
  return { now, ...(ride ? { ride } : {}), holding: [...(holdingOf(rows).holding ?? []), ...(work && !work.up ? [{ ...work.part, with: work.with }] : [])], metres: metresFrom(rows, body.id, { placed: true }) ?? undefined };
}

/**
 * souls#7289: while an act of this Soul's goes, where its body is and how near the nearest of the act's targets, for
 * `act --wait`, which follows an act still getting there past its first 60 s: `at_m` (x, z, metres) and `near_m`
 * (metres; none for a target with no place of its own, a zone drawn as an area, or a walk to a point).
 */
function wayOf(r) {
  const rows = rowsOf(copy), body = rows.get(ME) ?? [...rows.values()].find((b) => b.soul === ME), pos = body ? placeOf(rows, body.id)?.pos : null;
  if (!pos) return {};
  const from = metresFrom(rows, body.id, { placed: true });
  const near = String(r.target ?? '').split(' ').map((id) => rows.get(id)).filter(Boolean).map(from).filter((m) => m !== undefined);
  return { at_m: [Math.round(pos[0] / 1e5) / 10, Math.round(pos[2] / 1e5) / 10], ...(near.length ? { near_m: Math.round(Math.min(...near) * 10) / 10 } : {}) };
}

/** K51 (#6203): `cast`'s facts for this Soul: the named place its body is in, what it is doing, the copy's age (ms). */
/** souls#6439: what waits for a listener: the `next` queue's items not yet taken, and the wakes queued or held. */
function waitingOf() {
  const q = nextQueue.view();
  return { items: q.waiting + q.handed, wakes: wakes.queue.length + wakes.held.reduce((n, g) => n + g.wakes.length, 0) };
}
function castOf() {
  const rows = rowsOf(copy), at = whereOf(rows, ME);
  const call = (r) => r.name ?? r.id, place = at ? (at.seat ? `${call(at.seat)}, ${call(at.room)}` : call(at.room)) : null;
  return { place, doing: meNow(rows).now ?? (at ? 'standing' : null), ageMs: Math.round(performance.now() - (asOf ?? heldSince)) };
}
/** souls#7892: who and where this Soul is by the world's own names, read from the copy with nothing taken (a look would
 *  take what was heard and changed): its body's name, the named place holding it, the nearest other named place and
 *  its room. Null while the copy holds no body of it. */
function spotNow() {
  const rows = rowsOf(copy), at = whereOf(rows, ME);
  if (!at) return null;
  const named = namedAt(rows, at.body.id);
  return { name: at.body.name ?? null, place: named.place?.name ?? null, near: named.around[0]?.name ?? null, room: at.room?.name ?? null };
}

/** soulsimulation/soulsimulation#11676: a world time as the hour on this world's clock (`find/asleep.mjs` `hourOf`), and `asleep since
 *  <hour>` of a body whose Soul sleeps, else null. */
const hourNow = () => { const clock = clockOf(copy); return hourOf(calendarOf(copy), clock ? worldNow(clock) : null); };
const asleepNow = (row) => { const at = asleepAt(row); return at === null ? null : asleepSaid(at, hourNow()); };

/** The other Souls' bodies in the copy with their metres from this Soul (`metres`: meNow's), nearest first. */
function soulsAround(rows, metres) {
  const me = [...rows.values()].find((r) => r.id === ME || r.soul === ME);
  if (!me || !metres) return [];
  return [...rows.values()].filter((r) => r !== me && r.soul !== undefined && r.kind === me.kind)
    .map((r) => ({ id: r.id, name: r.name, m: metres(r), dir: metres.dir?.(r), asleep: asleepNow(r) })).filter((b) => Number.isFinite(b.m)).sort((a, b) => a.m - b.m);
}

/** #5377: each crew's goal as this Soul last saw it (crew id → {bay, slot}): the world clears a goal when its part is
 *  seated or set down, and a seated beam leaves its crew on the ground holding nothing. */
const goalsSeen = new Map();
function seeGoals(rows) {
  for (const r of rows.values()) if (r.goal && isCrew(r.kind)) { goalsSeen.delete(r.id); goalsSeen.set(r.id, r.goal); }
  while (goalsSeen.size > 64) goalsSeen.delete(goalsSeen.keys().next().value);
}
/** A crew on its ground that holds nothing and has no goal now, whose goal slot as seen before is filled: its bay row. */
function doneCrew(rows, crew, poses) {
  const g = !crew.goal && isCrew(crew.kind) && groundIn(rows) === crew.parent && goalsSeen.get(crew.id);
  if (!g || !rows.has(g.bay) || [...rows.values()].some((r) => r.parent === crew.id && !r.soul)) return null;
  return [...rows.values()].some((r) => r.parent === g.bay && poses.get(r.id)?.slot === g.slot) ? rows.get(g.bay) : null;
}
/** souls#6498: the entries `worldRunOf` reads, as this daemon holds them. */
function runCtx() {
  const kinds = heldKinds();
  return { kinds, entryOf: (r) => (r ? kinds[r.entry ?? r.kind] : null) };
}
/** souls#6498: the assemblies under an activity the world runs, or whose `join` opens one (#10042), by id. */
function runAssemblies(rows) {
  const ctx = runCtx();
  return new Set([...rows.values()].map((r) => worldRunOf(rows, r, ctx)?.assembly?.id ?? (opensBuild(rows, r, ctx) ? r.id : null)).filter(Boolean));
}
// A receipt can arrive before the copy drops this membership (events --since and pending read it as held).
function runLeaving(row) {
  const leave = [...receipts.values()].findLast((r) => r.runLeave && r.target === row.id);
  if (!leave) return null;
  if (leave.runJoin && row.members.some((m) => m.soul === ME && m.intent && m.intent !== leave.runJoin)) return null;
  const status = leaveStatus(leave).leave;
  return status === 'refused' ? null : { done: status === 'done', sequence: leave.sequence, why: leaveKept(leave)?.why };
}
/** soulsimulation/soulsimulation#9559, #11742: what the leave of receipt `r` waits for while the world keeps it (`keptLeave`), else null. */
const leaveKept = (r) => { const rows = rowsOf(copy); return keptLeave(r, { waits: memberWaits, loads: loadWaits, rows, mine: mineIn(rows), poses: () => posesOf(copy), parentOf: (id) => rows.get(id)?.memberActivity ?? activityParents.get(id) }); };
/** This Soul's leave of activity `id` that stands, `{sequence, why?}`; null: none, or it is over. */
const leaveOpen = (id) => { const r = [...receipts.values()].findLast((x) => leaveStands(x, id)); return r && going.includes(r.sequence) ? { sequence: r.sequence, why: leaveKept(r)?.why } : null; };
// The same slot numbers used by assemblyLook, already on the current rows. Avoid walking the copy
// again for every member event. A vanished child is never evidence of a completed build.
function runCard(rows, row, kinds) {
  return row ? assemblyLook(rows, row, kinds[row.entry ?? row.kind], { slotOf: (id) => rows.get(id)?.slot ?? null, kinds }) : null;
}
/** The brief's `in` lines (`doingLines`). souls#6498: in an activity the world runs, its one line (`worldRunLine`: its
 *  filled places, members, and `wait`, or its leave pending until the world answers it) in place of its own and of
 *  the crews the world forms for its steps. */
const roleMoves = (kind, role) => movesOfRole(activitiesServed(home, seat.world), kind, role);
function doingOf(rows) {
  const mine = mineIn(rows), run = worldRunIn(rows, mine, runCtx());
  if (!run) return doingLines(rows, mine, roleMoves);
  const kinds = heldKinds(), card = runCard(rows, run.assembly, kinds);
  const leave = runLeaving(run.row);
  const rest = new Map([...rows].filter(([id, r]) => id !== run.row.id && (r.memberActivity ?? activityParents.get(id)) !== run.row.id));
  const lines = doingLines(rest, mine, roleMoves);
  const waiting = leave?.done ? null : waitLine(rows, run.row, mine, workWord(run.row, kinds)); // #8743: why it waits, while it does
  if (!leave?.done) lines.unshift(worldRunLine(rows, run, { mine, card, kinds, leaving: leave?.sequence ?? null, why: leave?.why }), ...(waiting ? [waiting] : []));
  return lines;
}
/** #5375: `look`'s `to_join` (`../together/join.mjs`): each open activity near this Soul and each wanted step, a line
 *  each ending in its command. */
function toJoinOf(rows, metres) {
  if (!metres) return [];
  const mine = mineIn(rows), kinds = heldKinds(), served = activitiesServed(home, seat.world), poses = posesOf(copy);
  seeGoals(rows);
  // In an activity already (its `in` line says which): nothing else to join or open until it is done or left.
  const busy = busyIn(rows, mine, runCtx());
  // souls#6498: one the world runs: its `in` line (`doingOf`) says its filled places and the one command, `wait`
  if (busy && worldRunIn(rows, mine, runCtx())) return [];
  if (busy) {
    // #5377: but a crew this Soul leads that holds nothing and whose goal slot is filled has nothing left to bring
    const g = busy.goal, bay = g && rows.get(g.bay);
    const dead = bay && isCrew(busy.kind) && mine.includes(busy.members?.[0]?.body) && ![...rows.values()].some((r) => r.parent === busy.id && !r.soul)
      && [...rows.values()].some((r) => r.parent === g.bay && poses.get(r.id)?.slot === g.slot);
    if (dead) return [`${nameSaid(bay.name, 'the structure')} (${bay.id}) has the slot your crew (${busy.id}) was for filled: nothing is left for this crew to bring: \`leave ${busy.id}\``];
    // #5377: a crew this Soul leads on the ground that has the hands its load takes and holds nothing yet: its take
    // (again, after a refused one: `part.grip-out-of-reach` walks the carrier to its place first); a load seated in
    // its goal is not to be taken (a frame on its stand sits in the stand's slot and is)
    const loadId = isCrew(busy.kind) && mine.includes(busy.members?.[0]?.body) && busy.parent === groundIn(rows) && ![...rows.values()].some((r) => r.parent === busy.id && !r.soul) ? (busy.load ?? state.opened?.[busy.id] ?? null) : null;
    const load = loadId && rows.get(loadId);
    if (load && !isCrew(rows.get(load.parent)?.kind) && load.parent !== (g?.bay ?? state.goals?.[busy.id]?.bay) && (busy.members?.length ?? 0) >= crewNeeds(kinds[load.entry ?? load.kind])) {
      // where it goes, when known: the world's goal, else the one this Soul named (`state.goals`)
      const to = bay ? `${Object.keys(kinds[bay.entry ?? bay.kind]?.slots ?? {})[g.slot - 1] ?? 'a slot'} of ${nameSaid(bay.name, 'the structure')}` : state.goals?.[busy.id] && rows.get(state.goals[busy.id].bay) ? `${state.goals[busy.id].slot} of ${nameSaid(rows.get(state.goals[busy.id].bay).name, 'the structure')}` : null;
      return [`your crew (${busy.id})${to ? ` for ${to}` : ''} has the ${busy.members.length} hands ${nameSaid(load.name, 'its load')} takes and holds nothing yet: take it: \`part take ${busy.id} ${load.id}\``];
    }
    // #5377: a crew that holds a part seated in a structure whose every slot is filled: it is built, and holds nothing up
    const part = isCrew(busy.kind) ? rows.get(busy.parent) : null, site = part && poses.get(part.id)?.slot != null ? rows.get(part.parent) : null;
    const names = Object.keys(kinds[site?.entry ?? site?.kind]?.slots ?? {});
    const filled = site ? new Set([...rows.values()].filter((r) => r.parent === site.id).map((r) => poses.get(r.id)?.slot).filter((n) => n != null)).size : 0;
    if (names.length && filled >= names.length) return [`${nameSaid(site.name, 'the structure')} (${site.id}) is built, every slot filled: ${nameSaid(part.name, 'the part')} your crew holds stands in it, so let go: \`leave ${busy.id}\``];
    // #5377: a seated part that joins on to others (its entry's links name a kind they come `from`: a beam) rests on
    // them and needs no holder; a part others join to (a frame) stands by itself once seated parts join it on the left
    // and the right of the structure (its slots' x), as the rack bay's how-to says. The world refuses a leave it would
    // not stand by (`support.holders`), naming what it still needs.
    const entry = (r) => kinds[r?.entry ?? r?.kind], bears = (r) => Object.values(entry(r)?.links ?? {}).some((l) => l?.from);
    // #5377: a crew whose goal slot, as this Soul saw it, is filled now that its goal is cleared: its part is seated (a
    // seated beam leaves its crew on the ground), so nothing is left for it
    const done = doneCrew(rows, busy, poses);
    if (done) return [`${nameSaid(done.name, 'the structure')} (${done.id}) has the slot your crew (${busy.id}) was bringing a part to filled; the crew holds nothing now: let go: \`leave ${busy.id}\``];
    // E303: a standing part the world states braced or not (F_BRACED): that fact, not the left-and-right guess below
    const held = holderLines(rows, busy, { slotOf: (id) => poses.get(id)?.slot ?? null, kinds, mine, metres: byId(rows, metres) });
    if (held) return held;
    if (names.length && bears(part)) return [`${nameSaid(site.name, 'the structure')} (${site.id}): ${nameSaid(part.name, 'the part')} your crew holds is seated and rests on what it joins, so nobody needs to hold it: let go: \`leave ${busy.id}\``];
    const sides = new Set([...rows.values()].filter((r) => r.parent === site?.id && poses.get(r.id)?.slot != null && bears(r))
      .map((r) => Math.sign(entry(site).slots[names[poses.get(r.id).slot - 1]]?.at_mm?.[0] ?? 0)).filter(Boolean));
    return names.length && sides.size === 2 ? [`${nameSaid(site.name, 'the structure')} (${site.id}) has parts seated on its left and its right that join its frames, so ${nameSaid(part.name, "the part")} your crew holds stands by itself: let go: \`leave ${busy.id}\``] : [];
  }
  // souls#7462: a thing's entry without the forms the world's no-reach fact lists for it, so no role is opened by one
  const unreached = unreachedNow();
  const entryOf = (r) => (r ? reachableEntry(kinds[r.entry ?? r.kind], unreached, r.id) : null), from = byId(rows, metres);
  const at = placer(rows, (id) => poses.get(id)?.slot ?? null, entryOf);
  const open = openOf(rows, { served, kinds, mine, from, entryOf, at, poses });
  // The structures near that the world states waits for (sim `structure::F_WAITS`, #5374), each read as `inspect` does.
  // souls#6498: an assembly with an activity the world runs is built by the world for those who join it (its line in
  // `open`), so its places are not offered to carry in by hand
  const runs = runAssemblies(rows);
  const cards = [...rows.values()].filter((r) => r.waits instanceof Map && from(r.id) <= 40 && entryOf(r)?.slots && !runs.has(r.id))
    .map((r) => ({ row: r, entry: entryOf(r), card: slotsCard(rows, r, entryOf(r), (id) => poses.get(id)?.slot ?? null, (k) => kinds[k]) }));
  // souls#7944: each thing with roles by its own name and what it is for; then the named gatherings on now too far to list
  // #8522: a thing whose event ended lately says so in its line: what is free there is no longer that event's
  const lines = toJoinLines(markEnded(toldApart(open, { rows, entryOf }), endedPlaces(rows)), wantedNear(rows, cards, { metres: from, entryOf, kinds, claimed: claimedLoads(rows, at, entryOf) }), { nameOf: (id) => nameIn(rows, id, mine) });
  return [...lines, ...onElsewhere(rows, { mine, metres: from, entryOf, on: calendarOnAt(rows, kinds) })];
}

/** soulsimulation#8648: `look`'s `floor`: who holds the thing a floor near goes with, also while this Soul is in an activity. */
function floorsNear(rows, metres) {
  if (!metres) return [];
  const kinds = heldKinds(), mine = mineIn(rows);
  return floorLines(rows, { mine, metres: byId(rows, metres), entryOf: (r) => kinds[r.entry ?? r.kind] ?? null, nameOf: (id) => nameIn(rows, id, mine) });
}

/** souls#7944: the places the calendar items on now name, by id. */
function calendarOnAt(rows, kinds) {
  const clock = clockOf(copy), cal = calendarOf(copy), nowMs = Date.now();
  return new Set(calendarItems(copy, kinds).map((i) => calendarRow(i, { rows, me: ME, clock, cal, nowMs })).filter((r) => r.phase === 'on' && r.placeId).map((r) => r.placeId));
}

/** The open activities `to_join` lists (`openNear`), `within` metres (`find`: anywhere). #5377: a crew whose goal slot
 *  has been filled since (another crew seated its part) wants no hands. */
function openOf(rows, { served, kinds, mine, from, entryOf, at, poses, within = JOIN_NEAR_M }) {
  return openNear(rows, { served, kinds, mine, metres: from, entryOf, at, within, slotOf: (id) => poses.get(id)?.slot ?? null, applies: appliesNow() }).filter((a) => (!a.slot || ![...rows.values()].some((r) => r.parent === a.slot.bay && poses.get(r.id)?.slot === a.slot.n)) && !doneCrew(rows, rows.get(a.id), poses));
}
/** #6457: `find`'s activity rows: `(row) => {free, join}` for an open activity at any distance, its free places and the
 *  command `look`'s `to_join` line ends in (`toJoinLines`), or null; while this Soul is in an activity, `to_join` lists
 *  nothing to join and neither does this. Read once a find. */
function findJoins(rows, metres) {
  let open = null;
  return (row) => {
    if (!open) {
      const mine = mineIn(rows), kinds = heldKinds(), poses = posesOf(copy), entryOf = (r) => (r ? kinds[r.entry ?? r.kind] : null);
      const from = byId(rows, metres), at = placer(rows, (id) => poses.get(id)?.slot ?? null, entryOf);
      const busy = busyIn(rows, mine, runCtx());
      open = new Map(openOf(rows, { served: activitiesServed(home, seat.world), kinds, mine, from, entryOf, at, poses, within: Infinity }).filter((a) => !a.thing).map((a) => {
        const line = busy ? null : toJoinLines([a], [], { nameOf: (id) => nameIn(rows, id, mine), most: 1 })[0];
        return [a.id, { free: freeText(a.places), ...(line && !a.apart ? { join: /`([^`]+)`$/.exec(line)?.[1] } : {}) }];
      }));
    }
    return open.get(row.id) ?? null;
  };
}

/** The loads the open crews holding nothing yet are for: no second crew is asked to bring one. #5377: the load the
 *  world writes on the crew (#5412's field) first; the nearest to its opener only when it has none. */
const claimedLoads = (rows, at, entryOf) => new Set([...rows.values()].filter((r) => isCrew(r.kind) && r.members?.length && groundIn(rows) === r.parent && ![...rows.values()].some((c) => c.parent === r.id && !c.soul)).map((r) => r.load ?? crewLoad(rows, r, { at, entryOf })?.id).filter(Boolean));

/** #5377: `look <assembly id>`'s places that can be filled now, each with the nearest loose part that fits and its
 *  command, as `look` lists them (`placeLine`), with no line budget: `look` keeps the nearest assemblies' lines in its
 *  four, so a Soul nearer another one reads this one's here. */
function fillableLines(rows, row, metres) {
  // in an activity already: nothing else to open until it is done or left, as in `look`
  if (!metres || busyIn(rows, mineIn(rows), runCtx())) return [];
  const kinds = heldKinds(), poses = posesOf(copy), entryOf = (r) => (r ? kinds[r.entry ?? r.kind] : null), from = byId(rows, metres);
  // souls#6498: the world builds an assembly with an activity it runs: none of its places is carried in by hand
  if (!(row?.waits instanceof Map) || !entryOf(row)?.slots || runAssemblies(rows).has(row.id)) return [];
  const at = placer(rows, (id) => poses.get(id)?.slot ?? null, entryOf);
  const card = slotsCard(rows, row, entryOf(row), (id) => poses.get(id)?.slot ?? null, (k) => kinds[k]);
  const [w] = wantedNear(rows, [{ row, entry: entryOf(row), card }], { metres: from, entryOf, kinds, claimed: claimedLoads(rows, at, entryOf), within: Infinity });
  return (w?.places ?? []).map((p) => placeLine(row, p));
}

/** `endLeft` of a crew `opener` offered to the bodies `asked`, by the copy's rows. */
function endLeftIn(rows, opener, asked) {
  const kinds = heldKinds(), poses = posesOf(copy);
  return endLeft({ opener, asked }, { rows, kinds, ground: groundIn(rows), placeOf: placer(rows, (id) => poses.get(id)?.slot ?? null, (r) => kinds[r?.entry ?? r?.kind]) });
}

/** "Who needs help?" (`look`'s `work`): the crew offers to this Soul still open and the crews near it, as lines
 *  (`../carry/carry.mjs` `workLines`); a crew holding nothing is named by the load nearest its first member. */
function groupWork(rows, metres) {
  if (!metres) return [];
  const mine = mineIn(rows), kinds = heldKinds(), entryOf = (id) => kinds[rows.get(id)?.entry ?? rows.get(id)?.kind];
  const loads = [...rows.values()].filter((r) => r.parent && !isCrew(rows.get(r.parent)?.kind) && !borrows(r) && loadOf(kinds[r.entry ?? r.kind]));
  const nearest = (crew) => {
    const first = rows.get(crew)?.members?.[0]?.body, from = first && metresFrom(rows, first, { placed: true });
    const best = from ? loads.map((r) => ({ r, d: from(r) })).filter((x) => x.d <= 6).sort((a, b) => a.d - b.d)[0] : null;
    return best?.r.name ?? null;
  };
  // #10059: a build the world runs is joined by its line in `to_join`, or is done: nobody is told to ask a member for a place
  return workLines({ crews: crewsIn(rows).filter((c) => !worldRunOf(rows, rows.get(c.id), runCtx())?.assembly), rows, mine, offers: openCrewOffers(logged, rows, mine), nameOf: (id) => nameIn(rows, id, mine),
    metres: byId(rows, metres), needs: (id) => crewNeeds(entryOf(id)), nearest });
}

/** The copy brought current unless `now`, and its age fields (R10). */
async function ageAfter({ now = false, newer = false } = {}) {
  // A gateway that does not answer leaves the copy as it is, and the answer says it is stale, since when and why.
  const asking = performance.now();
  if (now && seat.grant.actor === 'creator' && !ownHeld()) now = false; // its own last edit is still on its way into the copy
  // A sync still waiting for its hashes has not touched the copy: it is the copy confirmed at `confirmedAt`, and the
  // age says how old (past FRESH_MS, `unconfirmed`). Before, the beat's own confirm of a still copy, under way, made
  // an act answered meanwhile stale, `syncing` (#4700's daemon test, in CI).
  const untouched = !syncing || (syncing.step === 'hashes' && confirmedAt !== null);
  const current = now ? signedIn && untouched : await Promise.race([refresh(newer), new Promise((ok) => setTimeout(ok, REFRESH_WITHIN, false))]);
  if (!now && !current && cutAt === null) { cutAt = cutSince(asking); cutWhy = signedIn ? 'no-answer' : 'not-connected'; }
  const age = sayArchived(ageOf({ now: performance.now(), startedAt: heldSince, confirmedAt, asOf, changedAt, cutAt, why: gapWhy(), asked: !now }));
  return !current && !age.gap ? { ...age, stale: true, gap: { ms: 0, why: signedIn ? 'syncing' : 'not-connected' } } : age;
}

/**
 * The age of a creator's copy as the world last confirmed it, asked nothing now: what a plain edit is planned on
 * (`ops-creator.mjs` editOnce). Null when the copy is not one to plan on: none confirmed yet or not for a while, no
 * connection, or this creator's own last edit not in it. A sync under way is no reason: it replaces the copy's roots
 * only when it ends.
 */
function heldAge() {
  if (!signedIn || confirmedAt === null || cutAt !== null || archived || !ownHeld()) return null;
  const age = ageOf({ now: performance.now(), startedAt: heldSince, confirmedAt, asOf, changedAt, cutAt, why: gapWhy(), asked: false });
  return age.stale ? null : age;
}

/**
 * K08: a read's age (`look`, `find`, `inspect`, `query`, `catalog`, `context`, `browse`, `batch`). It answers at once
 * from the copy as the last finished sync left it (a sync under way replaces the copy's roots only when it ends), and
 * starts a compare behind the answer when none is running; the beat confirms a still copy every 3 to 5 s besides (a
 * copy kept by applying entries: the compare every APPLY_COMPARE_MS), so a connected read stays inside FRESH_MS.
 * `--fresh` waits for the copy to be brought current first, at most REFRESH_WITHIN, as every read did before. A read
 * whose copy does not yet hold a version this Soul's own act answered or ended at (`ownOwed`), or a change named before
 * it (`ownHeld`), waits the same way, so an agent's look after its own act shows that act's effect; other Souls'
 * changes still come at the copy's age.
 *
 * soulsimulation#10109: the first read of a start whose copy is the one kept from before it waits for the world to
 * confirm that copy, at most REFRESH_WITHIN (one asked meanwhile waits with it); no later read waits for that. Until
 * the world has confirmed it, every read says first, in words, that the copy is old, how old, and why (`old_copy`).
 */
async function readAge(req) {
  if (firstRead) { firstRead = false; if (loadedCopy && confirmedAt === null) firstWait = worldAnswers(); }
  let waited = false;
  if (firstWait) { await firstWait; firstWait = null; waited = confirmedAt === null; }
  let age;
  if (!waited && (req?.fresh === true || !ownHeld())) age = await ageAfter();
  else {
    if (!syncing && ws && signedIn) refresh();
    age = ageNow();
  }
  if (!loadedCopy || confirmedAt !== null) return age;
  return { old_copy: oldCopyWords(heldSince < startedAt ? performance.now() - heldSince : null, archived ? ARCHIVED : cutWhy), ...age };
}

/** Ends when the world has confirmed the copy, will not soon (`NO_USE_WAITING`), or `within` is over. */
async function worldAnswers(within = REFRESH_WITHIN) {
  for (const end = performance.now() + within; confirmedAt === null && !archived && !NO_USE_WAITING.has(cutWhy) && performance.now() < end;) await sleep(20);
}

/** What a creator is told from the copy, an edit planned on it among them. The rest asks the world, or this process alone. */
const FROM_COPY = new Set(['describe', 'space', 'export', 'import', 'import-look', 'check', 'belongs', 'fields', 'names', 'who', 'edit', 'redo', 'undo']);
/**
 * soulsimulation/soulsimulation#11484: a creator's command that comes before the world has confirmed the copy since this client started
 * waits for it, as an act waits for the first copy (`firstCopy`): on none, an edit was refused for a reason of its own ("a node is an id
 * …") and a world with everything in it read as empty. With still none the answer that says so, which stops the command; else null. One
 * kept from before the start serves with its age said, so it is waited for only in the start's first moment (REFRESH_WITHIN).
 */
async function creatorsCopy({ op }) {
  if (confirmedAt !== null || seat.grant.actor !== 'creator' || !FROM_COPY.has(op)) return null;
  await worldAnswers(loadedCopy ? startedAt + REFRESH_WITHIN - performance.now() : FIRST_COPY_MS);
  if (confirmedAt !== null || loadedCopy) return null;
  return closing({ ok: false, code: 'edit.no-copy', sent: false, ...noCopyWords(archived ? ARCHIVED : cutWhy, signedIn) }, null, { age: ageNow() });
}

entriesFrom(heldKinds); // a thing laid on an outline has its places there (`../brief/laid.mjs`), in every answer
/** `kinds` with one revision of a creator's own kind, the newest: a how-to tells each kind once. */
const newestHeld = (kinds) => { const lineage = lineageOf(copyVersion); return newestOnly(kinds, () => ({ made: definitionsMade(rowsOf(copy).values(), new Set(Object.keys(kinds)), lineage), lineage })); };
/** The kind entries held for this world (`home/kinds-dir.mjs`) and the creator's own from the copy (#3697), the Soul's own body kind given
 *  its family's forms (E21, #2791). */
function heldKinds() {
  // Kept while the copy's roots and the folder are the same (G-late): a form act read them all each time. A changed
  // copy reads the folder's entries again only if the folder changed too (`keptKinds`).
  const dir = kindsDir(home, seat.world), stamp = folderStamp(dir);
  return kindsKept.get([copy.roots(), stamp, markerBindings.revision], () => {
    const rows = [...rowsOf(copy).values()], me = rows.find((r) => r.id === ME || r.soul === ME);
    // #6449: the world's own words for its kinds (the root's field 110), read by `find` as each kind's card synonyms
    const said = rows.find((r) => r.parent === null && r.kindWords)?.kindWords ?? null;
    const entries = folderKinds(dir, me?.kind);
    rememberRooms(copy, entries); // a house placed since the world began: its rooms by name
    const kinds = { ...definedIn(copy, markerBindings.value), ...entries };
    // Kinds that say the same are the same object (`sameKinds`), so the state's memo of records holds across a changed
    // copy and a bindings answer that brought nothing new; and so do the same world's words for them, so `find`'s index
    // (kept per kinds object) is not built again.
    return worldWords(kindsSame(stamp, me?.kind, kinds, markerBindings.value), said);
  });
}
const kindsSame = sameKinds(), worldWords = keptWorldWords();
const kindsKept = keptOne(), stateKept = keptOne(), stateMemo = {}, folderKinds = keptKinds();
/** The rules' state of the copy for this Soul (`stateOf`), kept while the copy's roots and the kinds are the same; when
 *  a sync changed the copy, only the records it changed are read again (`stateMemo`). */
const heldState = (kinds) => stateKept.get([copy.roots(), kinds], () => stateOf(copy, kinds, ME, stateMemo));
/** #8184: the timers the stream set and not yet cleared, by timer id (`check/changes.mjs`). */
const timersHeld = new Map();
/** A ride's seats' courses as the copy holds them (field 88), for when its trip ends. */
const seatCoursesOf = (id) => {
  const b = recordOf(copy, id), f = b ? decode(b)?.get?.(6) : null;
  return f instanceof Map ? f.get(F_SEAT_COURSES) ?? f.get(BigInt(F_SEAT_COURSES)) ?? null : null;
};
/** The rules' state for `candidates`, with when the world next changes each thing they name (#8184). */
const stateWithChanges = (state, candidates) => {
  const clock = clockOf(copy);
  return withChanges(state, [...new Set(candidates.map((c) => c.this).filter(Boolean))], { held: timersHeld, coursesOf: seatCoursesOf, courseAt: wire.courseAt, now: clock ? worldNow(clock) : NaN });
};

/** #8259: an act of this Soul's own has no last answer yet, or the copy does not hold what it changed: its own links as
 *  the copy has them may be behind it (`judge`'s `unsettled`). */
const ownUnsettled = () => going.length > 0 || !ownHeld();

let verdictsTook = null; // G-late: the last verdicts' parts, ms, for the act check's log line
/** R2's verdict on each candidate, on the copy as it is now (R8); `stateOnly`: on its state needs alone (#8532: a world
 *  refusal on a state, whose hand needs the copy cannot see); `reach: false`: without its reach (`can`, #11537). */
function verdicts(candidates, { stateOnly = false, reach = true } = {}) {
  const t0 = performance.now(), held = heldKinds(), t1 = performance.now(), state = stateWithChanges(heldState(held), candidates), t2 = performance.now();
  const kinds = stateOnly ? stateNeedsOnly(held, state, candidates) : reach ? held : reachLeftOut(held, state, candidates);
  // #8435: the other body whose hand holds a take fix's thing, from the copy's rows (read once, only when asked)
  let rows = null;
  const holder = (thing) => { rows ??= rowsOf(copy); return holderOf(rows, [...rows.values()].find((r) => r.soul === ME)?.id, thing); };
  const unsettled = ownUnsettled(), out = candidates.map((c) => judge(wire.rules_decide, c, { kinds, state, asker: { sees: [] }, seen: SEEN_HELD, unsettled, holderOf: holder }));
  verdictsTook = { kinds: Math.round(t1 - t0), state: Math.round(t2 - t1), nodes: Object.keys(state.nodes).length, decide: Math.round(performance.now() - t2) };
  return out;
}

/**
 * souls#8005: whether form `form` on thing `id` may apply now, for what a member is offered to use: false only on the
 * rules' definite `no` on a copy that is followed (no gap, not stale): a field (lights on refuse `switch_on`) or a link
 * the copy holds (`SEEN_HELD`: a notice tied to its place refuses `post`); null when the client cannot tell. Each
 * verdict once per call. An act of this Soul's own under way changes nothing here (`ownUnsettled` is for acts and
 * `can`): a follow can last for hours, and a notice posted is not offered again meanwhile (#8259).
 */
function appliesNow() {
  const age = ageNow();
  if (age.gap || age.stale) return () => null;
  const kinds = heldKinds(), state = heldState(kinds), seen = new Map();
  return (id, form) => {
    const k = `${id} ${form}`;
    if (!seen.has(k)) seen.set(k, judge(wire.rules_decide, { verb: form, this: id, form }, { kinds, state, asker: { sees: [] }, seen: SEEN_HELD }).verdict === 'no' ? false : null);
    return seen.get(k);
  };
}

/** soulsimulation/soulsimulation#11537: whether this Soul may start form `form` of thing `id` at all, by whose it is (`check/who.mjs`). */
function mayDo(id, form) {
  const rows = rowsOf(copy), row = rows.get(id), kinds = heldKinds();
  return row ? mayStart({ rows, id, entry: kinds[row.entry] ?? kinds[row.kind], form, me: ME, links: heldState(kinds).nodes[id]?.links }) : { may: null };
}

/** Whose a thing is (`find whose house is this`, `find what is mine`, `walk home`), by its marks and links (`check/who.mjs`). */
function ownership(rows = rowsOf(copy)) {
  const kinds = heldKinds(), nodes = heldState(kinds).nodes, linksOf = (r) => nodes[r.id]?.links;
  return { owns: (r) => ownsIt(r, ME, linksOf(r)), whose: (r) => ownerSaid({ rows, id: r.id, entry: kinds[r.entry] ?? kinds[r.kind], me: ME, links: linksOf(r) }) };
}

/** souls#7462: the world's no-reach fact as kept beside its entries (`check/no-reach.mjs`), by thing and form. */
const unreachedNow = () => {
  const out = unreachedOf(noReachServed(home, seat.world));
  for (const [thing, forms] of shut.whole(rowsOf(copy))) out.set(thing, new Map([...(out.get(thing) ?? []), ...forms])); // soulsimulation#12149
  return out;
};

/** The age fields of an answer that does not ask the gateway first (status, read, stats, stop, a refusal). */
const ageNow = () => sayArchived(ageOf({ now: performance.now(), startedAt: heldSince, confirmedAt, asOf, changedAt, cutAt, why: gapWhy(), asked: false }));

const ME = `${seat.grant.scope}-${seat.grant.counter}`;
const ACT_MOST = 5, BIND_WORDS_MOST = 24, WAIT_MOST_S = 600, REFRESH_WITHIN = 2000;
/** A copy confirmed this recently answers a command at once (`refresh`): R8's bound for a copy current enough to
 *  refuse an act, so a check made on it is still made. */
const RECENT_MS = CURRENT_MS;
/** A still world's copy is confirmed about this often with no command asking (`beat`): one compare of its hashes, so
 *  an act's answer, which does not ask, is not `unconfirmed` after a long turn (#4700's audit: 10 to 60 s). Each wait
 *  is drawn afresh from 3 to 5 s, so daemons that signed in together (a world's restart) do not ask in step. */
const CONFIRM_EVERY_MS = 4000, CONFIRM_SPREAD_MS = 2000;
const confirmWait = () => CONFIRM_EVERY_MS - CONFIRM_SPREAD_MS / 2 + Math.random() * CONFIRM_SPREAD_MS;
let confirmAfter = confirmWait();

/**
 * #6436: a running client keeps itself current. At each sign-in and every CHECK_TICK_MS, the home's site is asked what
 * it serves (the answer kept for the whole home, served.mjs `clientUpdate`; at a sign-in, an answer kept from before it
 * is asked again, souls#6840: a world restarted on a newer client is heard of at once); a newer client is installed by one
 * detached process per home (auto.mjs), never inside this one. A check that fails says nothing. A client run from
 * source (no version) never installs one.
 */
function updateCheck(since = null) {
  if (!CLIENT.version || stopping) return;
  // #6644: an install (or its revert) that left this process on another client, while an act of its Soul was going,
  // has it handed over once none is.
  clientUpdate({ home, version: CLIENT.version, since }).then((u) => { if (!stopping) afterCheck(home, CLIENT.version, u?.to ?? null, { idle: !midAct() }); }, () => {});
}
// souls#6839: the kept check is looked at every CHECK_TICK_MS and asked again once older than CHECK_EVERY_MS (40 s):
// a world's new client is seen within CHECK_EVERY_MS + CHECK_TICK_MS, with one request per home in that time.
setInterval(() => { ordersOpen.lapse(); updateCheck(); }, CHECK_TICK_MS).unref();
/** #6436: what the client's own install did, told once per home on the first delivery after it: never a delivery alone. */
function told(lines) { try { const l = claimNotice(home); if (l) lines.push(l); } catch { /* told by the next */ } }

const OPS = new Set([
  'bind-acts',
  'away', 'presence', 'bell',
  'moment',
  'carry',
  'join',
  'ack',
  'act',
  'answer',
  'aside',
  'as-one',
  'batch',
  'belongs',
  'browse',
  'calendar',
  'can',
  'catalog',
  'check',
  'context',
  'converse',
  'describe',
  'give',
  'edit',
  'event',
  'events',
  'export',
  'fields',
  'find',
  'halt',
  'help',
  'history',
  'import',
  'import-look',
  'inspect',
  'kept',
  'last-place',
  'lie',
  'listen',
  'look',
  'look-set',
  'log',
  'made',
  'names',
  'next', 'printed',
  'now',
  'object',
  'outcome',
  'pending',
  'plan',
  'pray',
  'prayers',
  'query',
  'read',
  'receipt',
  'act-end-line',
  'redo',
  'resolve',
  'reflex',
  'habit',
  'say',
  'space',
  'stats',
  'status',
  'stop',
  'trace',
  'turn',
  'undo',
  'upload',
  'uploads',
  'wait',
  'wake',
  'wear',
  'whatson',
  'when',
  'whisper',
  'who',
]);
const REPLY_MOST = 1000; // characters an owner's reply carries (C15; the former client clips at the same)
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const MAILBOX_FIRST_MS = 1500; // gatewayd reads the open messages every second (mailbox.rs POLL)
const nothingYet = () => !events.some((e) => e.kind !== 'synced' && !quietly.has(e) && !(e.over && Date.now() < overUntil));

// C4 (#3368): say, whisper and lie are form verbs (T10 rule 4: any namespace but the engine's `souls:`), named in
// the world's name when it is a plain name of at most NS_MOST bytes, else `world`: a verb is one text, at most 64 bytes
// (intent_limits.txt), and a placed world's key is its 67-byte instance name (place-world.sh), which no verb fits.
const NS_MOST = 32;
// soulsimulation/soulsimulation#11090: a world called like a prefix of the engine's own acts (`carry:turn`, `activity:join`) lends its name to none.
const ENGINE_NS = new Set(['souls', 'life', 'hands', 'activity', 'carry', 'carrier', 'part']);
const NS = /^[A-Za-z0-9_.\-/@]+$/.test(seat.slug) && seat.slug.length <= NS_MOST && !ENGINE_NS.has(seat.slug) ? seat.slug : 'world';

/** What does not take the Soul back from another client: waiting, reading what came, the daemon's own state, stopping. */
const PASSIVE = new Set(['bind-acts', 'told', 'printed', 'away', 'presence', 'log', 'wait', 'status', 'pending', 'listen', 'stream', 'next', 'read', 'events', 'stats', 'trace', 'receipt', 'act-end-line', 'stop']);
/** Another client of this Soul took it (`REPLACED`): this one's agent asked for something, so it signs in again. */
function takeBack() {
  if (replacedAt === null || stopping) return;
  replacedAt = null;
  attempt = 0;
  cutWhy = 'not-connected';
  log('a command came: signing in again (this client takes the Soul back)');
  if (!ws) connect(); // at once, not at a retry's time; an ask whether it is free, out now, takes it if held (`closed`)
}

/** The gateway's address, asking only if the Soul is free (gatewayd's `FREE`). */
function withFree(gateway) {
  const u = new URL(gateway);
  u.searchParams.set('free', '1');
  return u.href;
}

/** #5864: the owner registers (`url`) or removes (`url: null`) this Soul's bell at its gateway, over its own socket.
 * The key is made here, sent once, and returned once for the owner's agent; the daemon keeps only the URL and result. */
const bellWaiters = new Set();
const BELL_REFUSED = {
  'bell-url-not-https': 'The gateway takes only an https address.',
  'bell-url-private': 'The gateway refused that address: it must be a public one, not this machine or a private network.',
  'bell-url-invalid': 'The gateway refused that address: give a plain https address with no name or password in it.',
  'bell-key-invalid': 'The bell key was malformed; nothing was changed. Try again.',
  'bell-store-failed': 'The gateway could not save the bell; nothing was changed. Try again later.',
  'bell-unavailable': 'The gateway is not keeping words for this Soul right now, so it took no bell. Try again when the Soul is connected.',
};
async function bellOp(req) {
  const off = req.url === null;
  if (!off && (typeof req.url !== 'string' || req.url.length > 512)) return { ok: false, code: 'bell-url-invalid' };
  for (const until = Date.now() + 10_000; !(signedIn && ws) && Date.now() < until;) await new Promise((r) => setTimeout(r, 100));
  if (!signedIn || !ws) return { ok: false, code: 'bell-not-connected', say: 'This Soul is not connected to its world, so its bell was not changed. Try again when it is.' };
  const key = off ? null : randomBytes(32).toString('hex');
  const answered = new Promise((resolve) => {
    const timer = setTimeout(() => { bellWaiters.delete(w); resolve(undefined); }, 5000);
    const w = (a) => { clearTimeout(timer); bellWaiters.delete(w); resolve(a); };
    bellWaiters.add(w);
  });
  ws.send(JSON.stringify({ bell: off ? null : { url: req.url, key } }));
  const a = await answered;
  if (a === undefined) return { ok: false, code: 'bell-unconfirmed', say: 'The world\'s gateway did not answer: it does not keep words for offline Souls, so it has no bell. Nothing was changed.' };
  if (typeof a.refused === 'string') return { ok: false, code: a.refused.slice(0, 64), say: BELL_REFUSED[a.refused] ?? `The gateway refused the bell: ${a.refused.slice(0, 64)}.` };
  state.bell = bellOf(a.bell); save();
  return { ok: true, bell: a.bell ?? null, ...(key ? { key } : {}) };
}

async function answer(req, conn = null) {
  if (req.away) {
    awayControl.authorize(req.away);
    if (['presence', 'bell', 'stop', 'stream-stop', 'stream', 'next'].includes(req.op) || (req.op === 'away' && !['snapshot', 'confirm', 'release'].includes(req.do)))
      throw Object.assign(new Error('Unattended turns cannot take owner authority.'), { code: 'away-owner-only' });
  }
  if (req.op === 'away') {
    if (req.do === 'cancel') {
      const intention = intentions().find(i => i.intentionId === req.intentionId);
      if (!intention) return { ok: false, code: 'away-intention-not-found' };
      if (intention.kind === 'schedule') { removeEntry(SCHEDULE, req.intentionId, { home, beside: true }); stamp = null; void flushed(SCHEDULE); }
      else wakes.remove(req.intentionId);
      return awayControl.cancel(req.intentionId, intention.reason);
    }
    return { ...awayControl.op(req), connected: signedIn, ...(req.do === 'snapshot' ? { intentions: intentions(), bell: bellView(state.bell), daemonClient: CLIENT } : {}) };
  }
  if (req.op === 'bell') return bellOp(req);
  if (req.op === 'presence') return awayControl.presence(req);
  if (req.op === 'log') return logOf(req);
  if (req.op !== 'status' && req.op !== 'told') lastAsked = { op: String(req.op), at: new Date().toISOString() };
  if (req.away && ['pending', 'listen', 'wait'].includes(req.op)) {
    const age = await ageAfter();
    const claimed = awayBrief(req);
    return closing({ ok: true, connected: signedIn, ...claimed },
      (rows, changes) => { const mn = meNow(rows); return { ...saidBy(rows, claimed.inbox), brief: brief(rows, { me: ME, changes, ...mn, ...eventsNear(rows, mn.metres), ended: endedNear(rows), ageMs: performance.now() - (asOf ?? heldSince) }) }; }, { age });
  }
  if (req.key !== undefined && !PASSIVE.has(req.op)) takeBack();
  if (req.key !== undefined) {
    if (!KEYED.has(req.op)) return { ok: false, code: 'key-not-a-write', detail: `--key goes on a write: ${[...KEYED].join(', ')}` };
    if (!keyOk(req.key)) return { ok: false, code: 'key-form', detail: '--key takes 1 to 100 printable characters, no spaces' };
    return keyed(req);
  }
  // R13: a command from the model's turn shows that what a reader was handed was taken. (K52: `turn` takes too, once
  // it has handed what it shows: below.)
  // (soulsimulation/soulsimulation#9143: nor does a step this client asks itself, `own`: it is no command of a turn)
  if (!req.own && !['wait', 'status', 'pending', 'listen', 'stream', 'next', 'turn', 'told', 'printed'].includes(req.op)) {
    if (!req.away) awayControl.ownerConfirm(); lastCommand = Date.now(); toListener = [];
    markRead([...handedMail, ...[req.id, req.for].filter((x) => typeof x === 'string')]);
    for (const x of [req.id, req.for]) if (typeof x === 'string') notOver(x); // soulsimulation#10469: a chat that names it (`ack`, `--for`) knows of it
    // K25: what `next` handed is taken; every command of the turn a delivery caused keeps the owner's presence. The
    // owner's stop takes nothing: a stream started again later is given what is still open.
    if (!req.away && req.op !== 'stream-stop') {
      if (nextQueue.take(Date.now())) saveNext();
      if (awayControl.data.presence[NEXT_PRESENCE] > Date.now()) awayControl.keep(NEXT_PRESENCE, NEXT_KEEP_MS);
    }
  }
  if (!PASSIVE.has(req.op)) takeBack();
  if (Object.hasOwn(SENDS, req.op) && SENDS[req.op](req)) {
    const unnamedYet = await notBorn([], req.op === 'converse' ? req.words : undefined);
    if (unnamedYet) return unnamedYet;
  }
  // K28: a body act the agent sends itself pauses a running plan; the answer says so (`plan`).
  if (req.op === 'act' || req.op === 'halt' || (req.op === 'object' && req.action !== undefined)) { const p = plans.hand() ?? (req.op === 'act' ? errand.paused() : null); if (p) req.planPaused = p; } // #10194: one paused before too
  // soulsimulation/soulsimulation#11396: a name said with its id is that very thing, for every command; before it is none, the copy is brought current
  let bound = boundNow(req);
  if (bound?.wrong) { await ageAfter(); bound = boundNow(req); }
  if (bound?.wrong) return { ok: false, code: 'no-such-id', detail: `nothing was done: ${bound.wrong}`, ...ageNow() };
  if (bound) req = bound.req;
  switch (req.op) {
    // `look --message <id>`: what the owner's message was about, in full, open or closed
    case 'about': {
      const id = String(req.id ?? ''), said = mail.get(id)?.said ?? saidOf.get(id);
      if (said) {
        // the middle of each thing selected, metres over the spot it stands on: where a picture shows it
        const about = aboutFor({ said }).about ?? {}, rows = rowsOf(copy), kinds = heldKinds();
        const up = (s) => { const r = rows.get(s.id), tall = kinds[r?.entry ?? r?.kind]?.geometry?.bounds_mm?.[1]; return r?.soul ? 1 : tall > 0 ? tall / 2000 : 0; };
        return { ok: true, id, about, middle: Object.fromEntries((about.selected ?? []).map((s) => [s.id, up(s)])) };
      }
      if (!mail.has(id) && closedMail.has(id)) return { ok: false, code: 'look.no-view', detail: `message ${id} is answered, and what it was about is no longer kept, or it said nothing of it` };
      if (mail.has(id)) return { ok: false, code: 'look.no-view', detail: `message ${id} says nothing of what its owner had selected or looked at: ask them which thing they mean` };
      return { ok: false, code: 'look.message-unknown', detail: `no message ${id} here: pending lists those still open` };
    }
    // soulsimulation/soulsimulation#11580: the spot this creator was last at, [x, z] m: where its owner's newest message points
    // (what they had selected, the point they clicked, what they looked at), or what its own last edit touched, the later.
    case 'last-place': {
      const said = [...saidOf.values()].at(-1), rows = rowsOf(copy), told = said ? saidAt : 0;
      const spots = { message: () => { const s = said?.selected?.find((x) => x.at ?? spotOf(rows, x.id)); if (s) return s.at?.split(',').map(Number) ?? metresOf(spotOf(rows, s.id)); if (said?.box) return [(said.box[0] + said.box[2]) / 2, (said.box[1] + said.box[3]) / 2]; const p = said?.point ?? said?.view?.to; return p ? [p[0], p[2]] : null; },
        edit: () => { for (const [i, one] of (lastTouched?.ids ?? []).entries()) { const p = spotOf(rows, one) ?? lastTouched.spots[i]; if (p) return metresOf(p); } return null; } };
      for (const by of told > (lastTouched?.ms ?? 0) ? ['message', 'edit'] : ['edit', 'message']) { const at = spots[by](); if (at) return { ok: true, by, at }; }
      return { ok: true };
    }
    case 'pending': {
      // R20 (#3328): whether a turn has anything to serve: an open message, or wakes the budget lets through now. It
      // sends nothing and takes nothing. A daemon just signed in waits for the gateway's first read of the mailbox
      // (about a second, gatewayd's mailbox POLL), so a message written while it was down is seen on this check.
      const until = Date.now() + Math.min(Number(req.within ?? 4000), 10_000);
      while (!signedIn && Date.now() < until) await sleep(50);
      while (signedIn && mail.size === 0 && Date.now() - signedInAt < MAILBOX_FIRST_MS && Date.now() < until) await sleep(50);
      if (!req.list) { // `over`: something to tell a chat that is here (mail-over.mjs), no reason to start a turn
        overHolds();
        return { ok: true, due: mail.size > 0 || wakes.due(Date.now()), mail: mail.size, ...(nextQueue.over() ? { over: true } : {}), connected: signedIn };
      }
      // C15 (#3685): the listing a turn starts from. Every message still open (one an act serves says so), and what
      // arrived since the last read, taken as `wait 0` takes it, with the wakes the budget lets through now.
      handouts.stale();
      const taken = takes(req);
      taken.hand(events);
      const handed = structuredClone(handWakes());
      if (handed.length) saveWakes();
      const got = events.splice(0), served = servedNow(), kept = inboxShown(req);
      taken.give(got);
      heardSince.length = 0;
      const open = [...mail.values()].map((m) => ({ id: m.id, text: String(m.text), at: m.at, ...(served.has(m.id) ? { serving: true } : {}), ...meantFor(m) }));
      markRead(open.map((m) => m.id));
      const said = got.some((e) => e.kind === 'heard' || e.kind === 'prayer-answered') ? { note: QUOTED_NOTE } : {};
      const over = overOnce(req);
      return closing({ ok: true, connected: signedIn, open, ...(over ? { over } : {}), events: got, inbox: kept, ...said, ...(handed.length ? { wakes: handed, inbox: kept } : {}),
        ...(open.length ? { next: 'serve each open message: act <act> --for <its id>, or answer it: ack <its id> "<reply>" --close done|failed' } : {}) },
      (rows, changes) => {
        // #3782: the brief `look` gives, after the messages and arrivals (the former `pending` carries it, N-C18), so the
        // turn needs no `look` first. What was heard is in `events` above, so not again in the brief.
        const mn = meNow(rows), b = brief(rows, { me: ME, changes, doing: doingOf(rows), ...mn, ...eventsNear(rows, mn.metres), ended: endedNear(rows), ageMs: performance.now() - (asOf ?? heldSince) });
        delete b.changed; // the answer's own closes it
        boxedIn(b, rows);
        return { events: got.map((e) => shownOf(rows, e)), ...saidBy(rows, kept), brief: b };
      }, { now: true }).then(taken.sent, taken.failed);
    }
    case 'told': // #9773: what a reader showed whole; `unread` (soulsimulation#11913): its output was closed, so nobody saw any of it
      if (req.unread === true) handouts.back(req.hand); else handouts.read(req.hand);
      toldWhole(req.unread !== true && Array.isArray(req.whole) ? req.whole : [], Boolean(req.away), req.hand ?? null);
      return { ok: true };
    case 'printed': printedOf(String(req.listener ?? ''), req.unread === true ? null : Array.isArray(req.lines) ? req.lines : []); return { ok: true }; // soulsimulation/soulsimulation#10193
    case 'turn': {
      // K52 (#6204): the read one Soul's turn starts from (wake/turn.mjs adds the Soul's folder and caps it): the
      // owner's open messages, what the queue holds for this Soul (waiting, or handed to a listener and not taken), the
      // wakes the budget lets through, and the brief with what was heard since. It takes what it hands, as any command
      // of the turn does, so no listener hands it again; a message still closes only by `act --for` or `ack`. An Away
      // turn is refused: it reads with `pending`.
      if (req.away) return { ok: false, code: 'turn-owner-only', detail: 'an unattended turn reads with pending' };
      const until = Date.now() + 4000;
      while (!signedIn && Date.now() < until) await sleep(50);
      while (signedIn && mail.size === 0 && Date.now() - signedInAt < MAILBOX_FIRST_MS && Date.now() < until) await sleep(50);
      const now = Date.now(), queued = handNext({ all: true, keepOver: req.tell === true });
      handing(req, nextQueue.saidIn(queued.map((l) => l.qid)));
      const woke = handWakes();
      waitsHanded(queued);
      const served = servedNow();
      const open = [...mail.values()].map((m) => ({ id: m.id, text: String(m.text), at: m.at, ...(served.has(m.id) ? { serving: true } : {}), ...meantFor(m) }));
      // Taken, as R13 takes for any other command of the turn.
      awayControl.ownerConfirm(); lastCommand = now;
      markRead([...handedMail, ...open.map((m) => m.id)]);
      nextQueue.take(now); saveNext();
      if (woke.length) saveWakes();
      if (awayControl.data.presence[NEXT_PRESENCE] > now) awayControl.keep(NEXT_PRESENCE, NEXT_KEEP_MS);
      const kept = inbox.view().items.length;
      return closing({ ok: true, connected: signedIn, open, items: queued.filter((l) => l.kind !== 'mail'), wakes: woke,
        ...(kept ? { inbox: { kept, read: 'pending' } } : {}) },
      (rows, changes) => {
        const mn = meNow(rows), b = brief(rows, { me: ME, changes, heard: named(rows, heardSince.splice(0)), doing: doingOf(rows), ...mn, ...eventsNear(rows, mn.metres), ended: endedNear(rows),
          ageMs: performance.now() - (asOf ?? heldSince), most: Math.min(Number(req.most) || BRIEF_MOST, BRIEF_MOST) });
        delete b.changed; // the answer's own closes it
        boxedIn(b, rows);
        return { brief: b };
      }, { now: true });
    }
    case 'ack': {
      // C15 (#3685): an answer to the owner's message with no act: a reply, and the close (`done`, or `failed` for a no).
      const id = String(req.id ?? ''), reply = String(req.reply ?? '').replace(/\s+/g, ' ').trim(), close = req.close ?? null;
      if (close !== null && close !== 'done' && close !== 'failed') return { ok: false, code: 'ack-close', detail: '--close done|failed' };
      if (!reply || [...reply].length > REPLY_MOST) return { ok: false, code: 'ack-reply', detail: `ack <message id> "<reply>": 1 to ${REPLY_MOST} characters` };
      if (!mail.has(id) && closedMail.has(id)) {
        // #5924: closed already by an act's end. One reply within 10 minutes goes to the owner's page under it, as its
        // close again with the reply (the gateway passes that once); `--close` cannot change how it closed.
        const line = replyAfterClose(closedEnds, id, reply, Date.now());
        if (line) {
          sendClose(id, line);
          return { ok: true, acked: id, reply, after: closedMail.get(id), sent: signedIn,
            detail: `message ${id} was already closed (${closedMail.get(id)}) by an act's end: this reply goes under it, once`, ...ageNow() };
        }
        // Q1: a second reply, or one after 10 minutes: nothing is sent, and the agent is told its owner will not see it
        return { ok: false, code: 'mail-closed', closed: closedMail.get(id), shown: false, sent: false,
          detail: `message ${id} was ${closedHow(id, 'an act\'s end')}${closedMail.get(id) === 'expired' ? '' : `, and it takes one reply within ${REPLY_AFTER_CLOSE_MS / 60_000} minutes of its close`}: your owner will not see this one; say it in your report` };
      }
      if (!mail.has(id)) return { ok: false, code: 'mail-not-found', detail: 'ack names an open message this daemon was given: pending lists them' };
      if (close === null) {
        // #3781 (today's N-C12): an interim note. The owner's page shows it under the message, which stays open, so a
        // later `act --for` or `ack --close` closes it. It goes to the owner's view sockets alone, never the directory.
        const line = JSON.stringify({ note: { id, reply } });
        if (ws && signedIn) ws.send(line); else closes.push(line);
        tookUp(id);
        notedMail.add(id); // souls#7174: answered for now: no longer in every answer's `owner`
        return { ok: true, acked: id, reply, open: true, sent: signedIn,
          next: `still open: act <act> --for ${id}, or ack ${id} "<reply>" --close done|failed`, ...ageNow() };
      }
      replyOf.set(id, reply);
      closeMail(id, close, 'replied');
      return { ok: true, acked: id, reply, closed: close, sent: signedIn, ...ageNow() };
    }
    case 'when': {
      // #3699: the next world time at local HH:MM on the world's published calendar (a creator's event start).
      // souls#6483: or, with `in` (a list of real minutes from now), the world time of each on the published clock.
      if (Array.isArray(req.in)) {
        const clock = clockOf(copy), nowMs = Date.now();
        if (!req.in.every((m) => Number.isInteger(m) && m >= 0 && m <= 7 * 24 * 60)) return { ok: false, code: 'when.not-minutes', detail: 'in: whole real minutes from now, 0 to a week' };
        return clock ? { ok: true, worldUs: req.in.map((m) => worldNow(clock, (nowMs + m * 60_000) * 1000)) } : { ok: false, code: 'when.no-clock', detail: 'the copy has no world clock yet' };
      }
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(req.at ?? ''))) return { ok: false, code: 'when.not-a-time', detail: 'HH:MM, 00:00 to 23:59' };
      const clock = clockOf(copy), cal = calendarOf(copy), now = clock ? worldNow(clock) : null, worldUs = nextWorldTime(req.at, cal, req.tomorrow === true ? nextWorldTime('00:00', cal, now) : now);
      return worldUs === null ? { ok: false, code: 'when.no-calendar', detail: 'the copy has no world clock or calendar yet' } : { ok: true, worldUs };
    }
    case 'status': {
      const { rss, heapUsed, heapTotal, external, arrayBuffers } = process.memoryUsage();
      const clock = clockOf(copy), rows = rowsOf(copy);
      const body = [...rows.values()].find((r) => r.soul === ME)?.id ?? null;
      const near = body && req.peek !== true && req.keep !== true ? nearbyGathering(rows) : null;
      const gathering = near && {
        id: near.id, role: near.mine,
        say: near.mine ? `you are the ${near.mine} at the ${near.word}` : `you are near the ${near.word} and are not a member`,
        ...(near.join && !near.mine ? { join: near.join } : {}),
      };
      return {
        clock, worldUs: worldNow(clock),
        ok: true, ...(req.peek === true || req.keep === true ? {} : recoveredOnce('status')), soul, pid: process.pid, world: seat.world, worldName: seat.worldName ?? null, connected: signedIn, cursor: state.cursor,
        ...(replacedAt !== null ? { replaced: { at: new Date(replacedAt).toISOString(), say: `Another client of this Soul connected (the last to connect wins). This one signs in again at its next command, or by itself once the other has gone (it checks every ${Math.round(REPLACED_RETRY_MS / 60_000) || 1} min).` } } : {}),
        ...(archived ? { archived: { at: new Date(archived.at).toISOString(), say: archivedWords() } } : {}), // soulsimulation#9693
        sequence: state.sequence, unanswered: state.unanswered, ...((notAsked = notAsked.filter((s) => state.unanswered.includes(s))).length ? { not_asked: { acts: notAsked.length, say: notAskedSaid(notAsked) } } : {}), queued: queued.length, ...counts,
        syncing: syncing !== null, syncs, roots: JSON.parse(copy.roots()),
        hearing: ws?.hearing ?? null, viewGrants, viewKinds: [...viewKinds],
        // The Soul's own body in the copy, once born (a joined body is minted, not the Soul's id): `act wave:<body>`.
        body, ...(gathering ? { gathering } : {}),
        ...((line) => (line ? { world_rules: line } : {}))(rulesLine(ownRules(rows) ?? [], dateThere)),
        ...((req.cast === true || arrive(), arrival()) ?? { in_world: seat.grant.actor !== 'creator' }), // `cast` sends nothing
        listener: listenerOf(), // #5921: a live `stream` holding the owner's presence, and their answer to it
        rssBytes: rss, heapBytes: heapUsed,
        // soul#321: the rest of what the process holds: the heap V8 reserved, memory outside it (buffers among it), and
        // the library's WASM memory (it only grows), so a step in resident memory can be placed.
        heapTotalBytes: heapTotal, externalBytes: external, buffersBytes: arrayBuffers, wasmBytes: wasmOf?.memory?.buffer?.byteLength ?? null,
        upMs: Date.now() - since, now: state.now ?? null, daemonClient: CLIENT, lastCommand: lastAsked,
        scheduleMakers: true, // soulsimulation/soulsimulation#8730: this process reads an entry that says who made it; an older one's answer lacks this
        going: going.length, // #6436: this Soul's acts still going
        orders: going.filter((s) => ordersOpen.has(s)).length, // the standing orders among them (a follow): the world holds them and the next process takes them over, so no update waits for them
        beatLateMs: Math.max(beatLate.worst, beatLate.last),
        busy: { ...busy.snapshot(), saver: saver.snapshot() },
        ...(req.map === true ? { map: mapOf(rowsOf(copy), ME) } : {}), // #6110: the dashboard's overhead map
        ...(req.cast === true ? { cast: castOf(), waiting: waitingOf() } : {}), // K51 (#6203): `cast`'s one line; souls#6439: what waits for a listener
        ...(req.worn === true ? { worn: wornOf([...rows.values()].find((r) => r.soul === ME), signedIn && confirmedAt !== null && !ageNow().stale) } : {}), // soulsimulation#11007: `cast up`'s second run
        ...(req.where === true ? { where: spotNow() } : {}), // souls#7892: who and where, for the first answer after pairing
        ...(seat.grant.actor === 'creator' && customsOf(rows) ? { customs: customsToCreator(customsOf(rows).words) } : {}), // soulsimulation/soulsimulation#11545: a copied world brings the first creator's along
        ...heldStatus(), // souls#6470: a creator's held edits, and once, those its last stop dropped
      };
    }
    case 'look': if (req.this !== undefined) { // E303: `look <assembly id>`, every place of it
      const age = await readAge(req), rows = rowsOf(copy), row = rows.get(String(req.this)), kinds = heldKinds(), poses = posesOf(copy);
      const card = row && assemblyLook(rows, row, kinds[row.entry ?? row.kind], { slotOf: (id) => poses.get(id)?.slot ?? null, kinds });
      const fill = card ? fillableLines(rows, row, meNow(rows).metres) : [];
      // souls#6498: an activity the world runs on it: its members and its one join
      const mine = mineIn(rows), run = card && (buildAt(rows, row, mine, runCtx()) ?? [...rows.values()].find((r) => worldRunOf(rows, r, runCtx())?.assembly === row)), joined = run?.members.some((m) => mine.includes(m.body) || mine.includes(m.soul));
      const leave = joined && runLeaving(run);
      const waits = run && !leave?.done ? waitLine(rows, run, mine, workWord(run, kinds), true) : null; // who stands by it reads why it waits too
      const build = run ? { activity: run.id, ...(takesApart(run, kinds) ? { work: workWord(run, kinds) } : {}), started: Boolean(run.started), members: run.members.map((m) => ({ name: nameIn(rows, m.body, mine), body: m.body, role: m.role })),
        ...(waits ? { waiting: waits } : {}), ...(!joined ? { join: `join ${run.id}` } : leave?.done ? {} : { next: worldRunNext(run, { kinds, card, leaving: leave?.sequence ?? null, why: leave?.why }) }) }
        // #10042: nobody is building it: the join that opens its build
        : card && opensBuild(rows, row, runCtx()) ? { members: [], join: `join ${row.id}`, note: NOBODY_BUILDS } : null;
      const apart = card && takeDownLine(rows, row, mine, runCtx()); // the one place, with `inspect <id>`, that says how it is taken down
      return closing(card ? { ok: true, ...card, ...(build ? { build } : {}), ...(apart ? { take_down: apart } : {}), ...(fill.length ? { can_fill: fill } : {}) } : { ok: false, code: 'look.not-an-assembly', detail: `${req.this} is no assembly this Soul's copy holds: \`look\` names those near` }, null, { age });
    } const lookAge = await readAge(req), lookOld = lookAge.old_copy ? Buffer.byteLength(JSON.stringify({ old_copy: lookAge.old_copy })) - 1 : 0;
    const lookExtra = req.away ? awayBrief(req) : { ...inboxNews(), ...awayHeld(), ...rulesTold(req.quiet === true) }, lookRecovered = req.quiet === true ? {} : recoveredOnce('look');
    const weather = weatherText(weatherOf(copy), calendarOf(copy), worldNow(clockOf(copy))), lookWeather = { ...(weather ? { weather } : {}), ...tellCustoms(customsOf(rowsOf(copy)), Boolean(req.away), req.quiet === true) }; // soulsimulation/soulsimulation#11526, #11545
    const lookMost = BRIEF_MOST - CLOCK_BYTES - (Object.keys(lookWeather).length ? Buffer.byteLength(JSON.stringify(lookWeather)) - 1 : 0) - (req.away ? 0 : Buffer.byteLength(JSON.stringify(lookExtra)) - 2) - (lookRecovered.recovered ? Buffer.byteLength(JSON.stringify(lookRecovered)) - 1 : 0) - BEHIND_BYTES - lookOld;
    return closing({ ok: true, ...lookRecovered, ...lookExtra, ...lookWeather }, (rows, changes) => {
      const heard = named(rows, heardSince.splice(0)), mn = meNow(rows);
      const b = withRoomFor(brief(rows, { me: ME, noLine: req.away ? [] : standing(rows, heldKinds(), mn.metres), places: placesIn(rows, heldKinds()), changes, heard, doing: doingOf(rows), ...mn, souls: soulsAround(rows, mn.metres), work: groupWork(rows, mn.metres), toJoin: toJoinOf(rows, mn.metres), floor: floorsNear(rows, mn.metres), ...eventsNear(rows, mn.metres), ended: endedNear(rows), ageMs: performance.now() - (asOf ?? heldSince), most: lookMost }), req.away ? {} : standAt(), lookMost); // where it stands, unless that would cost a name
      delete b.changed; // the answer's own closes it
      boxedIn(b, rows);
      // Plainly, while this Soul has no body here: what it sees is the world without it, and what happens next.
      const away = (arrive(), arrival());
      if (away) b.not_in_world = away.say;
      return { ...b, ...remembered(rows, mn.metres), ...behindOf({ applies: APPLY, lacking: lacking(), at: atNow(), owed }) };
    }, { age: lookAge });
    case 'find': {
      const limit = findLimit(req.limit);
      if (typeof limit !== 'number') return limit;
      const age = await readAge(req);
      // Names the copy holds no words for are asked for in the background, never waited on: the answer is what the copy
      // knows now (waiting for them, every find past a world's restart answered stale, `public-names-timeout`, in 2 s+).
      if (!age.stale && ws) publicNames.hydrate(ws, performance.now() + SYNC_WITHIN).catch((e) => log(`public names: ${String(e.message ?? e).slice(0, 160)}`));
      // Nearest first among equal matches, each with its metres from this Soul's body: anywhere in the world, no radius.
      return closing({ ok: true }, (rows) => {
        const metres = metresFrom(rows, req.near ?? [...rows.values()].find((r) => r.soul === ME)?.id, { placed: true }) ?? undefined;
        // #6457: an activity's free places and its join command, as `look`'s `to_join` gives them
        const all = rowsWithPlaces(namedRows(rows), heldKinds()), ask = (words, at) => find(all, words, { limit, kindRows: req.kinds === true, in: at, verb: req.verb, self: ME, hour: hourNow(), state: req.state, path: req.path === true, notMine: (row, act) => anothers(mayDo(row.id, act)),
          metres, kinds: heldKinds(), spot: (id) => spotOf(rows, id), joins: findJoins(rows, metres), parts: true });
        const kept = [req.in, req.verb, req.state].some((x) => x != null) || req.kinds === true; // asked its own way: only that is answered
        const own = kept ? null : ownAsked(req.words); // "whose house is this", "what is mine", "home"
        if (own && !(own.home && exactlyNamed(all, req.words, { self: ME, metres, can: () => true }).length) && !(own.mine && isTheMine(all, req.words))) return ownAnswer(own, { rows: all, me: [...rows.values()].find((r) => r.soul === ME)?.id, ask, metres, holding: holdingOf(rows).holding ?? [], ...ownership(rows) });
        return withLine(withThere(ask(req.words, req.in), kept ? null : thereNow(all, req.words, metres), ask), rows);
      }, { age });
    }
    case 'resolve': {
      // souls#7175: an owner's words to the things meant, ready to act on, from the copy as `find` reads it
      const limit = req.limit == null ? RESOLVE_LIMIT : Number.isInteger(req.limit) && req.limit >= 1 && req.limit <= RESOLVE_MOST ? req.limit : null;
      if (limit === null) return { ok: false, code: 'resolve.limit', detail: `limit is 1 to ${RESOLVE_MOST}` };
      if (!String(req.words ?? '').trim() && req.in == null && req.verb == null && req.state == null) return { ok: false, code: 'resolve.words', detail: 'resolve "<your owner\'s words>"' };
      const age = await readAge(req);
      if (!age.stale && ws) publicNames.hydrate(ws, performance.now() + SYNC_WITHIN).catch((e) => log(`public names: ${String(e.message ?? e).slice(0, 160)}`));
      return closing({ ok: true }, (rows) => ({ asked: String(req.words ?? '').slice(0, 200), ...readyIn(rows, req.words, { limit, there: [req.in, req.verb, req.state].every((x) => x == null), verb: req.verb ?? null, at: req.in ?? null, state: req.state ?? null }) }), { age });
    }
    case 'wait': {
      const ms = Math.min(Math.max(Number(req.seconds ?? 30), 0), WAIT_MOST_S) * 1000, until = Date.now() + ms;
      // R13: the queued wakes are handed as one delivery when the budget allows; over it, they wait for it to.
      // A reader whose socket closed takes nothing: what came stays for the next reader (an owner's message, a wake).
      const gone = () => conn?.destroyed === true;
      handouts.stale();
      const taken = takes(req), theirs = toListener; // #12135
      toListener = []; openWaits.add(theirs);
      // #9773: the words said to it that this answer hands (every event waiting) first, so that no wake comes for their kept copy
      const woken = () => { if (gone()) return []; taken.hand(events); return structuredClone(handWakes()); };
      let handed = woken();
      readerOpened();
      try {
        while (handed.length === 0 && nothingYet() && !theirs.length && !gone() && Date.now() < until) {
          const free = wakes.nextFree(Date.now());
          const left = Math.min(until, free ?? until, overUntil > Date.now() ? overUntil : until) - Date.now();
          await new Promise((ok) => { const t = setTimeout(ok, Math.max(left, 0)); wakers.push(() => { clearTimeout(t); ok(); }); });
          handed = woken();
        }
      } finally { readerClosed(); openWaits.delete(theirs); }
      if (gone()) { taken.back(); toListener.unshift(...theirs); return { ok: false, code: 'reader-gone' }; }
      if (handed.length) saveWakes();
      const got = events.splice(0);
      taken.give(got);
      for (const e of got) if (e.kind === 'mail') handMail(e.id);
      const timedOut = handed.length === 0 && !theirs.length && !got.some((e) => e.kind !== 'synced' && !quietly.has(e));
      heardSince.length = 0; // shown here, so not again in the next brief
      const said = got.some((e) => e.kind === 'heard' || e.kind === 'prayer-answered') ? { note: QUOTED_NOTE } : {};
      const parts = partsTold(); // soulsimulation#9254
      const enough = ms > 0 ? waitEnough() : null; // each is counted; said only by one that ran out with nothing to tell
      return closing({ ok: true, events: got, ...said, ...(parts.length ? { part_ended: parts } : {}), ...(handed.length ? { wakes: handed, inbox: inboxShown(req) } : {}), ...(theirs.length ? listenerHas(theirs) : {}), ...(timedOut ? { timedOut: true, ...(enough ? { next: enough } : {}) } : {}) },
        (rows) => ({ events: got.map((e) => shownOf(rows, e)) })).then(taken.sent, taken.failed);
    }
    case 'listen': {
      // D2: the owner's messages as they arrive, read from the numbered events, so nothing is taken from `wait`. No
      // `since`: the messages open now, else the next to arrive. Returns at the first, or empty at the timeout.
      const ms = Math.min(Math.max(Number(req.seconds ?? 30), 0), WAIT_MOST_S) * 1000, until = Date.now() + ms;
      const fresh = (since) => logged.filter((e) => e.kind === 'mail' && e.n > since).map(({ n, ...m }) => m);
      // A cursor past this daemon's newest is a former daemon's (a restart): read from the open messages again.
      const from = req.since === undefined || Number(req.since) > eventN ? undefined : Math.max(Number(req.since) || 0, 0);
      const since = from ?? eventN;
      let got = from === undefined ? [...mail.values()].map((m) => ({ kind: 'mail', id: m.id, text: String(m.text), at: m.at, ...meantFor(m) })) : fresh(since);
      // R5: the wakes the owner's rules queued are handed here too, as `wait` hands them, within the budget.
      const gone = () => conn?.destroyed === true;
      let handed = gone() ? [] : handWakes();
      readerOpened();
      try {
        while (got.length === 0 && handed.length === 0 && !gone() && Date.now() < until) {
          await new Promise((ok) => { const t = setTimeout(ok, Math.max(until - Date.now(), 0)); wakers.push(() => { clearTimeout(t); ok(); }); });
          got = fresh(since);
          handed = gone() ? [] : handWakes();
        }
      } finally { readerClosed(); }
      for (const m of got) handMail(m.id);
      if (handed.length) saveWakes();
      return { ok: true, cursor: eventN, daemon: process.pid, mail: got, ...(handed.length ? { wakes: handed, inbox: inboxShown(req) } : {}), ...(got.length || handed.length ? {} : { timedOut: true }) };
    }
    case 'stream': {
      // #5921: one read of a `stream`. With no `since` (its start, or this daemon is not the one it read before): the
      // open messages and the wakes handed but not yet taken, marked replay, then what the budget lets through now.
      // Else the lines of the events since, as `listen` reads them; returns at the first or empty at the timeout.
      const id = String(req.stream ?? '');
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return { ok: false, code: 'stream-id', detail: 'a stream names itself: 1 to 64 letters, digits, - or _' };
      const kinds = new Set(Array.isArray(req.kinds) ? req.kinds.map(String) : STREAM_KINDS);
      let s = streams.get(id);
      if (!s) streams.set(id, s = { at: Date.now(), gen: streamGen, session: typeof req.session === 'string' ? req.session : null });
      s.seen = Date.now();
      handouts.read(`stream ${id}`); // soulsimulation#11913: it reads on, so what it was given last is printed
      toListener = [];
      for (const [k, x] of streams) if (Date.now() - x.seen > STREAM_SEEN_MS || x.gen !== streamGen) if (k !== id) streams.delete(k);
      const stopped = () => s.gen !== streamGen;
      if (stopped()) { streams.delete(id); return { ok: true, stopped: true, cursor: eventN, daemon: process.pid, lines: [] }; }
      const ms = Math.min(Math.max(Number(req.seconds ?? 30), 0), WAIT_MOST_S) * 1000, until = Date.now() + ms;
      const replay = req.since === undefined || Number(req.since) > eventN;
      const calls = () => (req.turns === true && kinds.has('member') ? waitCalls().map((l) => ({ ...l, n: null })) : []); // #8743
      const since = replay ? eventN : Math.max(Number(req.since) || 0, 0);
      listened();
      let lines = [];
      if (replay && req.replay !== false) {
        const served = servedNow();
        // K25: the messages the queue gives a new stream: not those taken, nor those `next` handed and not yet taken.
        if (kinds.has('mail')) lines.push(...streamClaims([...mail.values()].map((m) => mailLine({ ...m, ...meantFor(m) }, { serving: served.has(m.id), replay: true })), true));
        if (kinds.has('wake') && awayControl.ownerCanRead()) { wakes.expire(Date.now()); wakes.freshen(); lines.push(...wakes.held.flatMap((g) => g.wakes).map((w) => wakeLine(w, { replay: true }))); }
      } else if (!replay) lines = streamClaims(gatheredHeld(streamLines(since, kinds, req.turns === true)), false);
      lines.push(...calls());
      const gone = () => conn?.destroyed === true, words = [];
      // #9773: a stream of an agent's turns hands the words said to it that it prints, before any wake for their kept copy
      const woken = () => { if (gone()) return []; if (req.turns === true) words.push(...streamWords(lines)); return kinds.has('wake') ? handWakes() : []; };
      let handed = woken();
      readerOpened();
      try {
        while (lines.length === 0 && handed.length === 0 && !gone() && !stopped() && Date.now() < until) {
          let w;
          // souls#8006: or until the lines said in a gathering, held a moment for more, are due
          const left = Math.min(until, gatheredAt(streamLines(since, kinds, req.turns === true)) ?? until) - Date.now();
          await new Promise((ok) => { const t = setTimeout(ok, Math.max(left, 0)); w = () => { clearTimeout(t); ok(); }; wakers.push(w); streamStops.push(w); });
          streamStops = streamStops.filter((x) => x !== w);
          lines = [...streamClaims(gatheredHeld(streamLines(since, kinds, req.turns === true)), false), ...calls()];
          handed = woken();
        }
      } finally { readerClosed(); listened(); }
      for (const l of lines) if (l.kind === 'mail') handMail(l.id);
      if (req.turns === true && !gone()) waitsHanded(lines);
      if (handed.length) saveWakes(); else listDelivery(lines);
      lines.push(...handed.map((w) => wakeLine(w, { replay })));
      if (lines.length && kinds.has('mail') && req.replay !== false && !gone()) { const over = overOnce(req); if (over) lines.push(over); } // soulsimulation#10469: beside others only, as in `next`
      if (lines.length && kinds.has('update')) told(lines);
      if (lines.length && kinds.has('member') && !gone()) lines.push(...partLines()); // soulsimulation#9254
      for (const o of words) { handouts.give(`stream ${id}`, o); handouts.sent(`stream ${id}`); }
      return { ok: true, cursor: eventN, daemon: process.pid, lines, ...(stopped() ? { stopped: true } : {}) };
    }
    case 'next': {
      // K25 (#6076): one read of `next` (docs/automation-contract.md section 2). Hands what the queue has due (a new
      // listener is given at once a message handed and not taken, `again`) and the wakes the budget lets through;
      // returns at the first or empty at the timeout (`now`: at once). souls#7405: a wake, a plan's hand-back included,
      // and any other line with no message to close is handed once and taken as it is handed: a turn that reads it and
      // leaves it is not woken by it again.
      const id = String(req.listener ?? '');
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return { ok: false, code: 'next-listener', detail: 'a listener names itself: 1 to 64 letters, digits, - or _' };
      // The newest listener wins; one this daemon has not seen (it restarted) is taken as the newest. `--now` is a
      // look, not a listener: it ends none. souls#6438: only a listener that named this Soul (`take`) takes it from
      // one waiting now (an open read); any other is told it is `held` and adopts nothing.
      if (!req.now) toListener = []; // #12135: whoever listens again has read what the last one was handed
      if (req.now) { /* no listener */ } else if (nextListener !== id) {
        if (req.start !== true && nextListener !== null) return { ok: true, superseded: true, lines: [], daemon: process.pid };
        if (req.take !== true && [...nextReads].some((c) => !c?.destroyed)) return { ok: true, held: true, since: new Date(nextSince).toISOString(), lines: [], daemon: process.pid };
        if (!(awayControl.data.presence[NEXT_PRESENCE] > Date.now())) nextSince = Date.now(); // attached anew, not a loop's next run
        nextListener = id;
        for (const w of nextStops.splice(0)) w();
      }
      // The owner said stop (kept before the stop wakes the listeners): a read that starts after it ends at once.
      if (!req.now && listeningOf(soulDirOf(home, soul))?.answer === 'no') return { ok: true, stopped: true, lines: [], daemon: process.pid };
      const gen = streamGen, gone = () => conn?.destroyed === true;
      const superseded = () => !req.now && nextListener !== id;
      const over = () => gone() || superseded() || streamGen !== gen;
      const ms = req.now ? 0 : Math.min(Math.max(Number(req.seconds ?? 30), 0), WAIT_MOST_S) * 1000, until = Date.now() + ms;
      if (req.now) {
        // As `pending`: a daemon just signed in waits for the gateway's first read of the mailbox.
        const first = Date.now() + 4000;
        while (!signedIn && Date.now() < first) await sleep(50);
        while (signedIn && Date.now() - signedInAt < MAILBOX_FIRST_MS && Date.now() < first) await sleep(50);
      } else {
        try { awayControl.presence({ do: 'claim', sessionId: NEXT_PRESENCE, leaseMs: NEXT_LEASE_MS }); } catch { /* presence is a courtesy here */ }
        listened();
      }
      const letGo = []; // the kept copies of the words this read hands
      let wokeHanded = 0, charged = false; // charged: the wake budget wrote this delivery's row
      // soulsimulation/soulsimulation#10193: a reader that will say what it printed (`confirm`): until then nothing is taken
      const delivery = req.confirm === true ? id : null;
      if (delivery) printedOf(delivery, null); // its read before this one ended with no word
      const collect = () => {
        if (over()) return [];
        // souls#8006: a look (`--now`) is handed the lines said in a gathering at once; a listener, once they are due
        const got = handNext({ all: req.now === true, unprinted: delivery !== null });
        const said = nextQueue.saidIn(got.map((l) => l.qid));
        letGo.push(...handing(req, said)); // #9773: before a wake for their kept copies
        listenerTook('next', said.map(([, l]) => l), req.now === true);
        const handed = handWakes(delivery);
        wokeHanded += handed.length;
        if (handed.length) { charged = true; got.push(...handLines({ beside: true, unprinted: delivery !== null })); }
        // #8310: an act's end queued before a newer act went says so when it is handed
        return [...got.map((l) => markNewer(l, newer)), ...handed.map((w) => wakeLine(w))];
      };
      let lines = collect();
      readerOpened();
      const read = conn ?? {};
      nextReads.add(read);
      try {
        while (lines.length === 0 && !over() && !req.now && Date.now() < until) {
          const free = wakes.nextFree(Date.now());
          // souls#8006: or until the lines said in a gathering, held a moment for more, are due
          const left = Math.min(until, free ?? until, nextQueue.wakeAt(Date.now()) ?? until, nextQueue.heldUntil() ?? until) - Date.now();
          let w;
          // A caller that died (a killed harness) ends its read at once, so it stops counting as a listener.
          await new Promise((ok) => { const t = setTimeout(ok, Math.max(left, 0)); w = () => { clearTimeout(t); ok(); }; wakers.push(w); nextStops.push(w); conn?.once?.('close', w); });
          nextStops = nextStops.filter((x) => x !== w);
          conn?.off?.('close', w);
          lines = collect();
        }
      } finally { readerClosed(); nextReads.delete(read); if (!req.now) listened(); }
      // K47 (#6181): a reader's character budget: what does not fit is unhanded and waits for its next read.
      let left = null;
      if (lines.length && Number.isSafeInteger(req.chars) && req.chars > 0) {
        const fit = cutToFit(lines, req.chars, soul, { queue: nextQueue, wakes });
        const back = lines.filter((l) => l.qid && !fit.lines.some((x) => x.qid === l.qid && !x.rest)).map((l) => l.qid);
        if (!req.tell) handedBack(nextQueue.saidIn(back).map(([, l]) => l), letGo); // #9773: not handed after all, or not the whole of it
        ({ lines, left } = fit);
        if (delivery && charged && !lines.some((l) => l.wakeId)) { wakes.turns?.giveBack(delivery, Date.now()); charged = false; } // every wake was left out
        if (fit.wakesBack) wokeHanded += fit.wakesBack;
      }
      // souls#7405: the wakes this read hands are taken now; one cut to fit went back to the queue above.
      if (!delivery && wakes.taken(lines.map((l) => l.wakeId).filter(Boolean))) wokeHanded++;
      if (delivery && lines.length) {
        lines = lines.map((l) => (l.qid || l.wakeId || !silent.has(lineId(l)) ? l : { ...l, again: true }));
        const untell = over() ? new Map() : beside(lines);
        unprinted.set(delivery, { lines, untell, letGo, tell: Boolean(req.tell), timer: setTimeout(() => printedOf(delivery, null), PRINTED_WITHIN_MS) });
        saveNext();
        if (wokeHanded) saveWakes();
        awayControl.keep(NEXT_PRESENCE, NEXT_KEEP_MS);
        if (over()) printedOf(delivery, null, { again: false }); // it goes to no reader
      } else if (lines.length) {
        saveNext();
        if (wokeHanded) saveWakes();
        for (const l of lines) if (l.kind === 'mail') handMail(l.id);
        if (!charged) listDelivery(lines);
        // The delivery's turn keeps the owner's presence: no Away turn starts beside it.
        awayControl.keep(NEXT_PRESENCE, NEXT_KEEP_MS);
      }
      if (gone()) return { ok: false, code: 'reader-gone' };
      if (streamGen !== gen) return { ok: true, stopped: true, lines: [], daemon: process.pid };
      if (superseded()) return { ok: true, superseded: true, lines: [], daemon: process.pid };
      if (lines.length && !delivery) { waitsHanded(lines); beside(lines); }
      return { ok: true, lines, ...(delivery && lines.length ? { confirm: true } : {}), ...(left ? { left } : {}), daemon: process.pid, queue: nextQueue.view(), ...(lines.length ? {} : { timedOut: true }) };
    }
    case 'stream-stop': {
      // #5921: the owner said stop: every stream of this Soul ends at its next read, and the presence each held goes.
      const ended = [...streams.values()].filter((s) => s.gen === streamGen);
      // K25: the answer is kept before any listener is woken, so a `next` that starts in between is stopped too.
      setListening(soulDirOf(home, soul), 'no');
      streamGen++;
      for (const s of ended) if (s.session) try { awayControl.presence({ do: 'release', sessionId: s.session }); } catch { /* gone already */ }
      // K25: and so does a `next` listener.
      try { awayControl.presence({ do: 'release', sessionId: NEXT_PRESENCE }); } catch { /* gone already */ }
      for (const w of nextStops.splice(0)) w();
      for (const w of streamStops.splice(0)) w();
      return { ok: true, stopped: ended.length, listener: listenerOf() };
    }
    case 'bind-acts': {
      // A rule's acts with their names as ids (`../schedule/bind.mjs`): it only reads, and says nothing of whether they
      // could be done now. Words, not acts: a name of several is one act of the ACT_MOST the rule may have.
      if (!Array.isArray(req.acts) || !req.acts.length || req.acts.length > BIND_WORDS_MOST) return { ok: false, code: 'act-ranked-list' };
      if (!await firstCopy(req.acts)) return noCopyYet();
      const bound = [];
      const { candidates } = await namedActs(req.acts, bound), rows = rowsOf(copy);
      const wrong = wrongPlace(candidates, bound.length ? bound : req.acts, (id) => driveCtx().entryOf(rows.get(id) ?? {}), (id) => nameIn(rows, id));
      if (wrong) return { ok: false, ...wrong };
      return { ok: true, acts: bound.length ? bound : req.acts,
        resolved: candidates.filter((c) => c.resolved).map((c) => c.resolved) };
    }
    case 'can': {
      // soulsimulation/soulsimulation#4932: a drive asked about: what the copy knows; the way itself is the world's to find
      if (Array.isArray(req.acts) && /^(drive|(carrier:)?steer:)/i.test(String(req.acts[0] ?? ''))) {
        try {
          const { candidates: [c], named } = await namedActs(req.acts);
          if (c?.drive) return closing({ ok: true, can: 'unknown', ...driveSaid(c), detail: 'you sit at its wheel and the place is known; whether there is a way for it the world says when you send it', current: isCurrent(named ?? await ageAfter(), CURRENT_MS) }, null, { now: true });
        } catch (e) {
          if (!/^drive-/.test(e.code ?? '')) throw e;
          return closing({ ok: true, can: 'no', reason: e.code, detail: e.message, ...(e.try ? { try: e.try } : {}), ...(e.choices ? { choices: e.choices } : {}) }, null, { now: true });
        }
      }
      // a name is looked up as `act` does it (soulsimulation/soulsimulation#11396): what can be sent is what is asked about
      const asked = Array.isArray(req.acts) ? (await namedActs(req.acts)).candidates : null, meant = asked?.[0]?.resolved ? { resolved: asked[0].resolved } : {};
      const intent = asked ? onGround(asked[0]) : req.intent;
      if (moveForm(intent?.verb)) {
        // C14: a move is checked as the world checks it, on the copy and the body's last known posture.
        const age = await ageAfter();
        const nodes = heldState(heldKinds()).nodes, rows = rowsOf(copy);
        // First-day round 4: in a thing that admits bodies (a seat, a bed, a balloon's basket) the body is seated, as
        // the copy shows it, whatever its own last move was (a ride's form seats it with no move of its own).
        const seated = inBodySlot(rows) || (state.seated ?? null);
        let v = moveVerdict(wire.move_check, intent, { nodes, seated });
        // Aboard a thing on a course that is away from its stop, a rise is refused until it is back: say when.
        const aboard = rideNow(rows);
        if (aboard && moveForm(intent?.verb) === 'rise' && !(aboard.mayLeave ?? aboard.atStop)) v = { verdict: 'no', reason: 'boarding-frame-away' };
        const known = v.verdict === 'unknown' && intent.this ? shut.of({ thing: intent.this, form: moveForm(intent.verb), args: intent.args }, rows) : null; // soulsimulation#12149
        if (known) v = known.verdict ? { verdict: known.verdict, reason: known.reason, words: known.detail } : { ...v, ...known };
        return closing({ ok: true, ...meant, ...canOf(v, isCurrent(age, CURRENT_MS), intent), ...(aboard && v.verdict !== 'yes' ? { aboard: aboardWords(aboard, { refused: true }) } : {}) }, null, { age });
      }
      const c = asked ? asked[0] ?? candidateOf(null) : candidateOf(req.intent);
      const age = await ageAfter();
      const v = canStart(verdicts([c])[0], c.form ? mayDo(c.this, c.form) : { may: null }, () => verdicts([c], { reach: false })[0]);
      // soulsimulation/soulsimulation#9543: a boat that is out on the water takes nobody aboard, whatever else holds
      const rows = v.verdict !== 'no' && c.form ? rowsOf(copy) : null, row = rows?.get(c.this);
      const away = row?.course ? awayToBoard(row, heldKinds()[row.kind]?.forms?.[c.form], `${String(c.verb).replace(/^.*:/, '')}:${c.this}`, { courseAt: wire.courseAt, now: worldNowOrReal(), rows, me: ME, ground: groundIn(rows), args: c.args }) : null;
      if (away) return closing({ ok: true, ...meant, can: 'no', ...away, current: isCurrent(age, CURRENT_MS) }, null, { age });
      return closing({ ok: true, ...meant, ...canOf(v, isCurrent(age, CURRENT_MS), c) }, null, { age });
    }
    case 'act': {
      // Q1: an errand's later step (`walk`, then `sit --for`) on a message an earlier step's end already closed goes
      // unlinked, and says so: the agent's report is then the owner's answer
      let unlinked = null;
      if (req.for !== undefined && !mail.has(req.for) && closedMail.has(req.for)) { unlinked = { for: req.for, closed: closedMail.get(req.for), note: `message ${req.for} was ${closedHow(req.for, 'an earlier act\'s end')}: this act is not linked to it; put --for on an errand's last act only` }; delete req.for; }
      if (req.for !== undefined && !mail.has(req.for)) return { ok: false, code: 'mail-not-found', detail: 'for names an open message this daemon was given' };
      if (Array.isArray(req.acts) && actNeedsCopy(req.acts)) {
        for (const w of req.acts) notACommand(w);
        if (req.acts.length > ACT_MOST) return { ok: false, code: 'act-ranked-list', detail: `one to ${ACT_MOST} verbs, best first` };
        if (!await firstCopy(req.acts)) return noCopyYet();
      }
      // souls#6429: an act that names its thing (`walk:library`) is looked up on the copy brought current first; a copy
      // still stale is not searched, and the refusal stands
      const { candidates: acts, named } = Array.isArray(req.acts) ? await namedActs(req.acts) : { candidates: null, named: null };
      let candidates = standsFromSeat(acts ?? (Array.isArray(req.verbs) ? req.verbs : [req.verb]).map(candidateOf));
      const resolved = candidates.filter((c) => c.resolved).map((c) => c.resolved);
      if (candidates.length === 0 || candidates.length > ACT_MOST || candidates.some((c) => !c.verb || /\s/.test(c.verb))) {
        return { ok: false, code: 'act-ranked-list', detail: `one to ${ACT_MOST} verbs, best first` };
      }
      // soulsimulation#8277: an alternative that names no thing is left out, said in `dropped`; none named, nothing is sent.
      const listed = candidates, unnamed = Array.isArray(req.acts) ? dropUnnamed(listed, NS) : { keep: listed, dropped: [] };
      candidates = unnamed.keep;
      if (candidates.length === 0) return closing({ ok: false, code: 'act-needs-an-id', sent: false, dropped: unnamed.dropped, ...noneNamed(listed) }, null, { now: true });
      // souls#7920: a move's fallbacks are moves of its form; another act after it is refused here, nothing sent.
      const unlike = unlikeFallbacks(candidates);
      if (unlike) return closing({ ok: false, sent: false, ...unlike }, null, { now: true });
      // The basis is what the model was shown (R8), taken before this act's own check brings the copy current.
      const basis = shownVersion ?? state.cursor;
      const unnamedYet = await notBorn(Array.isArray(req.acts) ? req.acts : []);
      if (unnamedYet) return unnamedYet;
      // soulsimulation/soulsimulation#11857: told to walk on while it is still getting up, it goes once it stands
      if (await untilStanding({ held: () => !stopping && needsLegs(candidates) && risingNow(), newest: newestMove, sleep })) {
        return closing({ ok: false, code: 'newer-act', sent: false, detail: 'not sent: you were still getting up, and a newer act of yours went first. Send it again if you still want it' }, null, { now: true });
      }
      // Seated or lying, an act waited for (`rise`: the CLI's `--wait`) that the world would refuse for it is not sent:
      // the CLI rises first and then sends it (riseFirst), so the world never refuses its first send.
      if (req.rise === true) {
        const age = await ageAfter();
        const first = isCurrent(age, CURRENT_MS) ? riseBefore(candidates, { alone: true }) : null;
        if (first) return closing({ ok: false, code: 'rise-first', sent: false, try: first }, null, { age });
      }
      let age = null, keep = candidates, dropped = [];
      if (candidates.some((c) => c.form)) {
        const t0 = performance.now();
        age = named ?? await ageAfter();
        const t1 = performance.now(), current = isCurrent(age, CURRENT_MS);
        ({ keep, dropped } = sift(candidates, current ? verdicts(candidates) : [], current));
        // G-late (0.132): where a form act's own check spends its time before the act goes, for the release check.
        log(`act check: copy ${Math.round(t1 - t0)} ms (${current ? 'current' : 'stale'}), ${current ? candidates.length : 0} verdicts ${Math.round(performance.now() - t1)} ms ${current ? JSON.stringify(verdictsTook) : ''}`);
      }
      dropped = [...unnamed.dropped, ...dropped];
      if (keep.length === 0) {
        trace.write({ k: 'send', seq: `local-${++stopped}`, ranked: candidates.length, cause: 'stopped-locally' });
        // #8184: a need the world itself meets in time: the act again once it is met.
        const wait = dropped.map((d) => waitTry(d.facts ?? d.detail, `${String(d.form ?? d.verb).replace(/^.*:/, '')}:${d.this}`)).find(Boolean);
        return closing({ ok: false, code: 'stopped-locally', detail: stoppedWords(dropped), sent: false, dropped, ...(wait ? { try: wait } : {}), basis: sequenceOf(basis) }, null, { age });
      }
      // Each candidate on its own target (C10), else all on `target`; the first one's thing arguments in parameter 1.
      const target = Array.isArray(req.acts) ? keep.map((c) => c.this ?? '').join(' ') : req.target;
      let encoded;
      try { encoded = intentArgs(keep, { listed, params: req.params }); }
      catch (e) {
        if (!e.code) throw e;
        return closing({ ok: false, code: e.code, sent: false, detail: e.message }, null, { now: true });
      }
      const { args, params, gait } = encoded;
      if (keep[0].carrier) {
        const { sequence, sent } = sendIntent(keep.map((c) => c.verb), { target: keep.map((c) => c.this ?? '').join(' '), params, basis, expiry: req.expiry });
        if (req.for !== undefined) { serving.set(sequence, req.for); sentFor(sequence, req.for); }
        const drives = beginDrive(sequence, keep[0]);
        if (keep[0].verb === 'carrier:stop' && drivenOf(driveCtx().entryOf(rowsOf(copy).get(keep[0].this) ?? {}))) driving.stops({ sequence, car: keep[0].this });
        return closing({ ok: true, sequence, sent, basis: sequenceOf(basis), ...(drives ?? { params: receivedParams(keep.map((c) => c.this ?? '').join(' '), undefined, keep[0].args) }), ...closesOf(req.for), ...endLine(req, sequence) }, null, { now: true });
      }
      const lasts = repeatsFor(keep[0]);
      // A plain `act life:join`: while the client's own arrival join is on its way it is that join (one birth), and
      // otherwise it carries the Soul's given name, so no join of this client births a nameless body.
      if (state.rejoin && keep.some((c) => c.verb === 'life:leave')) delete state.rejoin; // it wants to be out now
      const plainJoin = keep.length === 1 && keep[0].verb === 'life:join' && !args && !params && !target;
      if (plainJoin && ['held', 'going'].includes(ownJoin())) return closing({ ok: true, sequence: state.arrival, sent: true, arriving: true, basis: sequenceOf(basis) }, null, { now: true });
      const words = plainJoin ? givenName() ?? undefined : undefined;
      const { sequence, sent } = sendIntent(keep.map((c) => c.verb), { target, words, args, params, basis, expiry: req.expiry });
      givenTo(sequence, keep);
      pointWalk(sequence, keep);
      // soulsimulation#4932: an act that is over once this Soul sits: its `--wait` waits for that (`actEnd`); no field of the answer
      if (keep.some(placesFor)) Object.defineProperty(receipts.get(sequence), 'places', { value: true });
      noteReplaced(serving, replacedBy, sequence, keep[0].verb); // #5670: before this act itself serves
      if (req.for !== undefined) { serving.set(sequence, req.for); sentFor(sequence, req.for); }
      const out = { ok: true, sequence, sent, basis: sequenceOf(basis), params: receivedParams(target, gait, keep[0].args), ...(lasts !== undefined ? { lasts_s: lasts } : {}), ...(age ? { checked: isCurrent(age, CURRENT_MS) } : {}), ...(dropped.length ? { dropped } : {}), ...(unlinked ? { unlinked } : {}), ...closesOf(req.for), ...endLine(req, sequence),
        ...(resolved.length ? { resolved: resolved.length === 1 ? resolved[0] : resolved } : {}) };
      return closing(out, null, age ?? named ? { age: age ?? named } : { now: true });
    }
    case 'set-down': {
      // #3604: put the held thing down by E4's legal placement; checked off the world's clock, one receipt.
      // soulsimulation#11826: what it holds by its name, or with nothing said the one thing it holds; and what it goes by, by its name
      const mineHeld = () => (holdingOf(rowsOf(copy), () => false).holding ?? []);
      if (!ID.test(String(req.this ?? '')) && (req.this === undefined || !PLACE_WORDS.includes(String(req.this)))) {
        const held = mineHeld(), named = req.this === undefined ? held : held.filter((h) => String(h.name ?? '').toLowerCase() === String(req.this).toLowerCase());
        const said = named.length ? named : held.filter((h) => String(h.name ?? '').toLowerCase().includes(String(req.this).toLowerCase()));
        if (said.length === 1) req = { ...req, this: said[0].id };
        else return { ok: false, code: 'set-down-names-a-thing', sent: false, detail: `set-down <what you hold> [word] [thing]: ${held.length ? `you hold ${held.map((h) => `${h.name ?? 'a thing'} (${h.id})`).join(', ')}` : 'your copy has nothing in your hands'}` };
      }
      if (req.anchor !== undefined && !ID.test(String(req.anchor))) {
        const by = nameHeldHere(String(req.anchor));
        if (!by) return { ok: false, code: 'set-down-names-a-thing', sent: false, detail: `${String(req.anchor).slice(0, 60)}: no one thing in your copy goes by that; \`find\` gives its id` };
        req = { ...req, anchor: by.id };
      }
      if (!ID.test(String(req.this ?? ''))) return { ok: false, code: 'set-down-names-a-thing', detail: 'set-down <id of the held thing> [word] [anchor id]' };
      // soulsimulation/soulsimulation#8122: an id where the word goes (`set-down <held> <id>`, as the usage reads with its
      // word left out) is the thing to put it by; and a word the world has no placement for is answered here, with the
      // words it has, where the world's refusal names none (`setdown.unknown-word`, no detail).
      if (ID.test(String(req.word ?? '')) && !req.anchor) req = { ...req, word: 'next_to', anchor: req.word };
      if (req.word !== undefined && !ID.test(String(req.word)) && !String(req.word).includes(':') && !PLACE_WORDS.includes(String(req.word))) {
        return { ok: false, code: 'setdown.unknown-word', sent: false, detail: `set-down has no "${req.word}": its words are ${PLACE_WORDS.join(', ')}, as in \`set-down ${req.this} next_to <thing id>\`` };
      }
      const unnamedYet = await notBorn([]); // any first intent makes the body: the client's own join, with its name, goes before
      if (unnamedYet) return unnamedYet;
      // A word or a facing is a namespaced name in the log (`place:here`); an id stays an id.
      const word = (w) => (ID.test(w) || w.includes(':') ? w : `place:${w}`);
      const params = { 1: word(String(req.word ?? 'here')), ...(req.anchor ? { 2: String(req.anchor) } : {}), ...(req.facing ? { 3: word(String(req.facing)) } : {}) };
      const basis = shownVersion ?? state.cursor;
      const { sequence, sent } = sendIntent(['hands:set-down'], { target: req.this, params, basis, expiry: req.expiry });
      // soulsimulation#8796: the command as it was sent, for a refusal that asks for the same again; no field of the answer
      if (!req.facing) Object.defineProperty(receipts.get(sequence), 'command', { value: ['set-down', req.this, req.word, req.anchor].filter(Boolean).join(' ') });
      return closing({ ok: true, sequence, sent, verb: 'hands:set-down', basis: sequenceOf(basis) }, null, { now: true });
    }
    case 'say': case 'whisper': case 'lie': {
      const f = formOf(req);
      if (f.code) return { ok: false, code: f.code, detail: f.detail };
      const unsaid = req.op === 'say' ? notToBeSaid(f.words, spokenOf) : null; // soulsimulation#12147: a whisper is for its one hearer
      if (unsaid) return unsaid;
      const unnamedYet = await notBorn([], req.op === 'lie' ? undefined : f.words);
      if (unnamedYet) return unnamedYet;
      const t = req.op === 'say' && (req.to !== undefined || req.gesture !== undefined) ? towardOf(req) : null;
      if (t?.code) return { ok: false, code: t.code, detail: t.detail, sent: false };
      const basis = shownVersion ?? state.cursor;
      // souls#7976: words said to a Soul by name say its name, so each one wakes its listener, not only the first
      const words = req.to !== undefined ? addressedWords(f.words, t?.to?.name) : f.words;
      // soulsimulation/soulsimulation#8719: the Soul it is said to goes with the words (parameter 2, its body's id), so
      // the world records it and that Soul hears it within the say's reach, in an activity or not. An older world
      // ignores it. An id the copy holds as no body (a thing's) is not named: the world would refuse the line.
      const to = bodyIn(rowsOf(copy).get(t?.to?.id)) ? { params: { 2: t.to.id } } : {};
      const { sequence, sent } = sendIntent([f.verb], { target: f.target, words, basis, ...to });
      const told = to.params && sent ? saidToThem.wait(sequence) : null;
      // C26: the turn or gesture toward them goes after the words, as its own intent; its answer is its own.
      // souls#7943: but the plain turn of `--to` is not sent while an act of this Soul's is still going: as a new act
      // it would replace that one (a vote on its way ended `left`); a gesture asked for is sent as asked
      const keeps = t?.verb && req.gesture === undefined && going.length > 0;
      const toward = t?.to ? { ...t.to, ...(t.verb && !keeps ? { verb: t.verb, sequence: sendIntent([t.verb], { target: t.target, args: t.args, basis }).sequence }
        : { turned: false, ...(keeps ? { why: 'an act of yours is still going: turning to them would replace it' } : t.unmade ? { why: t.unmade } : {}) }) } : null;
      // souls#8059: a gesture with no --to is made to whoever is near, after the words, as its own intent
      const gesture = t && !t.to ? { verb: t.verb, sequence: sendIntent([t.verb], { target: t.target, basis }).sequence } : null;
      // whether they heard it, once the world says (`said-to.mjs`); an older world does not, and the answer is as it was
      const heard = told ? await told : null;
      // soulsimulation#8747: refused inside the wait: the world's refusal and the next step, not only `sent`
      if (heard?.refused) return closing({ sequence, sent, verb: f.verb, basis: sequenceOf(basis), to: toward, ...refusedSay(heard.refused, toward.name) }, null, { now: true });
      if (told) Object.assign(toward, toldOf(heard, toward.id));
      // soulsimulation/soulsimulation#11676: one who sleeps answers nothing now; what becomes of the words is said
      const sleeper = rowsOf(copy).get(toward?.id ?? (req.op === 'whisper' ? f.target : null)), asleep = asleepNow(sleeper);
      const waits = asleep && heard !== false ? { note: wordsWait(asleep, realDeadline(clockOf(copy), asleepAt(sleeper)), Date.now(), (req.op === 'whisper' ? sent : heard) === true) } : {};
      if (asleep && toward) Object.assign(toward, { asleep, ...waits });
      return closing({ ok: true, sequence, sent, verb: f.verb, basis: sequenceOf(basis), ...(toward ? { to: toward } : {}), ...(gesture ? { gesture } : {}), ...(words !== f.words ? { said: words } : {}), ...(asleep && !toward ? { asleep, ...waits } : {}), ...(req.op === 'say' ? saidHint(f.words) : {}) }, null, { now: true });
    }
    case 'inspect': return inspect(req);
    case 'upload': return upload(req);
    case 'uploads': return uploads(req);
    case 'whatson': case 'calendar': return calendar(req);
    // #3704 (the former `query`, `catalog`, `context` and `batch`): reads from the copy, asking the world nothing.
    case 'query': { const age = await readAge(req), rows = rowsWithPlaces(namedRows(rowsOf(copy)), heldKinds()), me = [...rows.values()].find((r) => r.id === ME || r.soul === ME)?.id ?? null; const q = query(rows, req.questions, { budget: req.budget, me, kinds: heldKinds() }); return q.ok ? closing(q, null, { age }) : { ...q, ...age }; }
    // K12: `help <activity>` from every kind this Soul holds, the creator's own (in the copy) with the folder's.
    case 'help': return activityHelp(home, String(req.topic ?? ''), newestHeld(kindsHeld(kindsDir(home, seat.world), copy))) ?? { ok: false, code: 'help.none' };
    case 'catalog': { const age = await readAge(req), rows = rowsOf(copy); return closing(catalog(rows, kindsHeld(kindsDir(home, seat.world), copy), { me: [...rows.values()].find((r) => r.soul === ME)?.id ?? null, cursor: req.cursor }), null, { age }); }
    // K11: the copy as a tree, a page at a time.
    case 'browse': { const age = await readAge(req); return closing(browse(rowsWithPlaces(namedRows(rowsOf(copy)), heldKinds()), req.this ?? null, { cursor: req.cursor, kind: req.kind, all: req.all === true }), null, { age }); }
    case 'context': { const age = await readAge(req); return closing(context(namedRows(rowsOf(copy)), req.words ?? '', { cursor: req.cursor, kinds: req.kinds === true }), null, { age }); }
    case 'batch': {
      // Several reads in one call, each answered as it would be alone, in order; a write in it is refused, not sent.
      const reads = Array.isArray(req.reads) ? req.reads : [];
      if (reads.length < 1 || reads.length > BATCH_MOST) return { ok: false, code: 'batch-form', detail: `batch '<json list>': 1 to ${BATCH_MOST} reads`, ...ageNow() };
      const { old_copy: batchOld } = await readAge(req); // K08: `batch --fresh` waits once, before its reads
      const results = [];
      for (const r of reads) {
        const read = r && BATCH_READS.has(r.op) && (r.op !== 'converse' || r.do === 'list');
        if (!read) { results.push({ op: r?.op ?? null, ok: false, code: 'batch-reads-only', detail: `a batch runs reads only: ${[...BATCH_READS].join(', ')}` }); continue; }
        const { old_copy: _o, at: _a, changed: _c, ...one } = await answer(r); // each said once, for the whole batch
        results.push({ op: r.op, ...one });
      }
      return closing({ ok: true, results }, null, { age: { ...(batchOld ? { old_copy: batchOld } : {}), ...ageNow() } });
    }
    case 'object': {
      // #3686: the former `object <id> [action]`: no action lists the offers (as inspect); an action is that offer sent
      // through `act` below, with its arguments, and nothing else.
      if (req.action === undefined) return inspect(req);
      const seen = thingOf(req.this);
      if (!seen.ok) return closing(seen, null, { now: true });
      // `object <frame> climb to <place id | its name>` (`../view/ways.mjs`): a walk to that standing place.
      const climb = climbNamed(seen.offers, req.action, req.args);
      // N14: a frame with no deck on it has nothing to stand on at its ladders' tops.
      const none = (climb !== undefined || String(req.action) === 'climb') && !climb ? nothingToStandOn(seen.ways, req.this) : null;
      if (none) return closing(none, null, { now: true });
      if (climb !== undefined) req.args = [];
      const offer = climb !== undefined ? climb : offerNamed(seen.offers, req.action);
      if (!offer) {
        return closing({ ok: false, code: 'object.unknown-offer', detail: `${req.this} offers no ${req.action}`, did_you_mean: nearestOffers(seen.offers, req.action), offers: seen.offers.map((o) => o.name) }, null, { now: true });
      }
      return answer({ op: 'act', acts: actWords(offer, req.args ?? []), ...(req.for !== undefined ? { for: req.for } : {}) });
    }
    case 'trace': case 'made': case 'describe': case 'space': case 'export': case 'import': case 'import-look': case 'check': case 'belongs': case 'fields':
    case 'edit': case 'redo': case 'undo': case 'names': case 'who': case 'kept': case 'outcome': case 'try': case 'as-one': return await creatorsCopy(req) ?? creatorOp(req);
    case 'held': return creatorOp(req); // souls#6470
    case 'pray': case 'answer': case 'aside': case 'now': case 'prayers': return prayerOp(req);
    case 'converse': return converse(req);
    case 'give': return give(req);
    case 'carry': return carry(req);
    case 'join': return joinActivity(req);
    case 'follow': return followSoul(req);
    case 'look-set': {
      // G3: the Soul's own look on its default body (`life:look`, G2): its params' bytes as T8's words shape.
      const params = String(req.params ?? '');
      let said = null;
      try { said = params.startsWith('{') ? JSON.parse(params) : null; } catch { /* refused below */ }
      if (!said || Buffer.byteLength(params) > 2048) return { ok: false, code: 'look-params', detail: 'one JSON object of at most 2048 bytes' };
      const unnamedYet = await notBorn([]);
      if (unnamedYet) return unnamedYet;
      const basis = shownVersion ?? state.cursor;
      // soulsimulation/soulsimulation#11487: what was not said comes from the look it wears, else from its own varied one
      const whole = JSON.stringify(wholeLook({ id: pageId(ME), worn: lookOfRow([...rowsOf(copy).values()].find((r) => r.soul === ME)), said }));
      if (req.rejoin === true) return lookRejoin(whole, String(req.as ?? '<look>'));
      const { sequence, sent } = sendIntent(['life:look'], { words: whole, basis });
      return closing({ ok: true, sequence, sent, verb: 'life:look', basis: sequenceOf(basis) }, null, { now: true });
    }
    case 'wear': {
      const body = String(req.body ?? '');
      if (!/^[A-Za-z0-9_.:@-]{1,80}$/.test(body)) return { ok: false, code: 'wear-names-a-body', detail: 'wear <preset>' };
      const unnamedYet = await notBorn([]);
      if (unnamedYet) return unnamedYet;
      const basis = shownVersion ?? state.cursor;
      const { sequence, sent } = sendIntent(['life:wear'], { words: body, basis });
      return closing({ ok: true, sequence, sent, verb: 'life:wear', basis: sequenceOf(basis) }, null, { now: true });
    }
    case 'history': return historyAnswer(req);
    // #6086 (K35): the world time of a remembered moment, from its real time (ms) on the copy's clock: a read, asking the world nothing.
    case 'moment': {
      const clock = clockOf(copy), real = Number(req.real);
      if (!Number.isSafeInteger(real) || real <= 0) return { ok: false, code: 'moment-needs-real', detail: 'moment takes real: a time in ms' };
      if (!clock) return { ok: false, code: 'no-clock', detail: 'the copy holds no world clock yet' };
      // and this Soul's body, the node the world's page draws it as
      return { ok: true, real, worldUs: worldNow(clock, real * 1000), clock, body: [...rowsOf(copy).values()].find((r) => r.soul === ME)?.id ?? null };
    }
    case 'read': return { ok: true, events: events.splice(0) };
    case 'stats': await appender.flushed(); return stats(trace.read(), { transcript: transcriptOf(home) });
    // soulsimulation/soulsimulation#8391: answered once written, as `rule` lists them from daemon.json
    case 'habit': {
      const now = Date.now();
      let ended, back;
      if (req.do === 'add' || req.do === 'remove') {
        if (req.away != null) return { ok: false, code: 'habit-owner-only', detail: 'a habit is your owner\'s yes: an away turn neither adds nor ends one. Ask your owner in a chat' };
        if (req.do === 'remove') { const was = habits.remove(req.id); ended = was.id; back = habitAgain(was); }
        else {
          const body = myBody(rowsOf(copy)), act = String(req.rule?.act ?? '');
          if (!body) return noCopyYet();
          const { walk } = habitAct(act, heldKinds()[body.entry ?? body.kind]?.forms);
          if (walk && act !== 'walk:them') await namedActs([act]); // a place nobody finds is refused now, not when somebody comes
          ended = habits.add(req.rule, now).id;
        }
        await kept(saveHabits());
      }
      return { ok: true, ...(ended ? { [req.do === 'add' ? 'added' : 'removed']: ended } : {}), ...(back ? { back } : {}), habits: habits.rules.map((h) => shownHabit(h, now)),
        ...(req.do === 'add' ? { then: 'end your turn: your client does it by itself. `rule` shows what it did, `rule remove <id>` ends it' } : {}) };
    }
    case 'reflex': { const out = reflexes.op(req, Date.now()), written = saveWakes(); if (req.do !== 'list') await kept(written); return out; }
    case 'wake': { const out = wakes.op(req, Date.now()), written = saveWakes(); if (req.do !== 'list') await kept(written); return out; }
    case 'plan': {
      // souls#7174: a plan set for an owner's message serves it (`--for`), as an act does
      if (req.do === 'set' && req.for !== undefined && !mail.has(req.for)) return { ok: false, code: 'mail-not-found', detail: 'for names an open message this daemon was given' };
      const done = plans.op({ ...req, by: req.away ? 'me' : 'owner' });
      if (req.do === 'set' && req.for !== undefined && done.ok !== false) tookUp(req.for);
      if (req.do !== undefined && req.do !== 'list' && errand.settled()) save(); // #10194: decided
      // soulsimulation/soulsimulation#11081: told once it is on disk, so that a power cut after the answer keeps it
      const lost = ['set', 'go', 'stop'].includes(req.do) && done.ok !== false ? await flushed(planFile(home, soul)) : null;
      return { ...done, ...(lost ? { unsaved: `the plan is not safely on the disk (${lost}): a power cut now may lose it` } : {}), ...ageNow() };
    }
    case 'event': {
      const e = req.event;
      if (!e || typeof e.name !== 'string') return { ok: false, code: 'event-not-an-event', detail: 'an event has a name' };
      const fired = wakes.onEvent(e, Date.now());
      if (fired) for (const w of wakers.splice(0)) w();
      const scheduled = scheduleEvent(e);
      return { ok: true, fired, ...(scheduled.length ? { scheduled } : {}) };
    }
    case 'stop': return { ok: true }; // answered by stop() itself, once its last write is done
    case 'halt': {
      // #3705 (the former `stop`): ends this Soul's own act where it stands: a walk stops now, a sit, a lie or a rise
      // finishes, a standing order ends. A `souls:cancel` naming it; the world answers both.
      const which = req.sequence !== undefined ? Number(req.sequence) : going.at(-1);
      if (which === undefined || !going.includes(which)) {
        return closing({ ok: false, code: 'nothing-to-stop', sent: false, detail: `${noneToStop({ which, ...(which === undefined ? {} : { sent: neverSent.sent(which) }), before: neverSent.before, startedAt: daemonStartedAt, lastAt: stateWritten, now: Date.now() })}. Seated or lying: act rise. To end the daemon: quit` }, null, { now: true });
      }
      // soulsimulation/soulsimulation#4932: a drive's steers are answered already: what ends it is the car told to stop
      const drive = driving.current();
      if (drive?.sequence === which) {
        const { sequence, sent } = sendIntent(['carrier:stop'], { target: drive.car, basis: shownVersion ?? state.cursor });
        driving.stops({ sequence, car: drive.car });
        return closing({ ok: true, sequence, sent, stops: which, verbs: ['drive'] }, null, { now: true });
      }
      const { sequence, sent } = sendIntent(['souls:cancel'], { replaces: which, basis: shownVersion ?? state.cursor });
      return closing({ ok: true, sequence, sent, stops: which, verbs: receipts.get(which)?.verbs ?? null }, null, { now: true });
    }
    case 'act-end-line': {
      // souls#6441: the end of this act is printed to the listener as an `act-end` line (`for: null`, or the message it
      // was sent for), like an act sent with --for. Answered `ended` when it is no longer under way: the caller reads its
      // end itself. In memory only: a restart of this process during the act loses the mark (`receipt` still answers).
      const s = Number(req.sequence), r = receipts.get(s);
      if (!r) return { ok: false, code: 'receipt-not-found', detail: `no intent ${req.sequence} among the last ${RECEIPTS_KEPT} this daemon sent` };
      // souls#7174: one sent and not yet answered is under way too (its end is still to come)
      const last = r.answers.at(-1)?.answer;
      if (last !== undefined && last !== 'accepted') return { ok: true, sequence: s, ended: true };
      if (actFor.get(s) === undefined) sentFor(s, null);
      if (newer(s) === null && errand.sent(s, actFor.get(s), Date.now())) save(); // #10194: the caller waits no more
      return { ok: true, sequence: s };
    }
    case 'receipt': {
      // soulsimulation/soulsimulation#8391: a command named by the CLI (`receipt <asked>`): what became of it, and the
      // receipt of the intent it sent.
      if (typeof req.asked === 'string') {
        const a = askedOf.get(req.asked);
        if (!a) return { ok: false, code: 'receipt-not-found', detail: `command ${String(req.asked).slice(0, 20)} was not read by this daemon: not yet (ask again), or asked before it last started`, ...ageNow() };
        if (a.sequence === undefined) return { ok: true, asked: { ...a }, ...ageNow() };
        const { asked: _a, ...rest } = req;
        return { ...(await answer({ ...rest, sequence: a.sequence })), asked: { ...a } };
      }
      // #3705: an intent's receipt, as this daemon had its answers; the newest sent when none is named.
      const which = req.sequence !== undefined ? Number(req.sequence) : [...receipts.keys()].at(-1);
      if (!req.quiet && !req.part && req.words !== 'sent') await askedNow(which, receipts.get(which));
      const r = receipts.get(which);
      if (!r) return { ok: false, code: 'receipt-not-found', detail: which === undefined ? 'no intent sent since the daemon started' : `no intent ${which} among the last ${RECEIPTS_KEPT} this daemon sent`, ...ageNow() };
      // soulsimulation/soulsimulation#8122: its last answer's words as the world sent them, for a command's own reader
      // of them (a carry's next point): asked for by itself, so the words with no names are in no answer a person reads
      if (req.words === 'sent') return { ok: true, sequence: r.sequence, sent: sentOf(r.answers.at(-1)) ?? '' };
      // D1: `act --wait` asks `quiet` while it waits, so what changed is kept for its last answer, not spent on a poll.
      // soulsimulation/soulsimulation#9559: a leave the world keeps says so, and what it waits for when the world said why.
      // #11742: it goes on until its way is clear: the limit the world repeats with it is none, so no time is told
      const kept = leaveKept(r), answers = kept ? r.answers.map(({ ends_by, left_s, ...a }) => a) : r.answers;
      const got = { ok: true, receipt: { ...r, answers, going: going.includes(r.sequence) }, ...(r.runLeave ? leaveStatus(r, kept?.why) : {}) };
      // "why did you stop?": asked of no act by its number, the newest that ended before its end
      if (req.sequence === undefined && !req.quiet && !req.part) { const cut = cutShort(receipts, (id) => rowsOf(copy).get(id)?.name); if (cut) got.cut_short = cut; }
      // soulsimulation/soulsimulation#8853: a sit the world holds while a body stands still in its way says so, and who
      // (an entry after the newest seen when it went, and before its end)
      {
        const after = entriesAt.get(r.sequence) ?? -1, v = r.answers.at(-1)?.answer !== 'accepted' ? r.answers.at(-1)?.version : null, end = v ? sequenceOf(v) : Infinity;
        const w = wayWaitsSeen.findLast((x) => x.sequence > after && x.sequence < end);
        if (w) got.receipt.way_waits = w.words;
      }
      // a rise that is done, and the world still takes this Soul to where it will stand: `carried` until it stands there
      const rises = r.answers.at(-1)?.answer === 'receipt' && risenLast(r);
      let lands = rises ? gettingOff(rowsOf(copy)) : null;
      if (lands) { await ageAfter(); lands = gettingOff(rowsOf(copy)); }
      if (lands) Object.assign(got.receipt, { landing: lands, carried: true });
      if (kept) got.receipt.leave_waits = kept;
      // soul#424: a rider's place (carried there by its seat) says when the seat stands at that stop and whether this
      // Soul is still on it, from the copy (a quiet read too: a rider's wait reads it)
      const stood = r.answers.at(-1)?.answer === 'refused' ? r.answers.at(-1).stand : null;
      if (stood) got.receipt.stand = stopOf(stood);
      // #5670: and the owner's open messages, as `pending` lists them, so a wait ends when a new one comes. Listed only:
      // nothing is taken from `wait`, `listen` or `pending`, and the listing marks none read.
      if (req.quiet) {
        // `since_act`: given to this daemon after the act was sent, by this machine's clock (the message's own `at` is the
        // directory's), so one that came before the first read still counts as new.
        const served = servedNow(), sentMs = Date.parse(r.sentAt);
        // souls#6441: whether a listener is attached (a `stream` read within 90 s, or a `next` holds its presence), so a
        // long act can answer at once and leave its end to that listener.
        const l = listenerOf();
        return { ...got, ...(got.receipt.going ? wayOf(r) : {}), mail: [...mail.values()].map((m) => ({ id: m.id, text: String(m.text), at: m.at, ...(served.has(m.id) ? { serving: true } : {}),
          ...(mailGot.get(m.id) >= sentMs ? { since_act: true } : {}) })), listener: l.streams > 0 || l.next !== undefined, ...(r.places ? { places: true } : {}), ...ageNow() };
      }
      // D7: an act that ended with its receipt names which of its ranked targets now holds this Soul's body (a seat a
      // fallback took), read from the copy brought current.
      const done = r.answers.at(-1)?.answer === 'receipt';
      // R1b: an act the world refused names one offer of the same thing that would work, from this client's own offers.
      // A walk that could not get there (`walk.blocked`, N1's `goal-unreachable`) names what it waited for, and no other
      // offer of its target: each needs the same way there.
      const stuck = STUCK.has(r.answers.at(-1)?.reason);
      // soulsimulation#8109: a leave or a set-down that ran out of time while its crew's load could not come down says so
      const late = lateFor(r, loadWaits, rowsOf(copy), mineIn(rowsOf(copy)), () => posesOf(copy));
      const why = stuck ? whyOf(r, stuckSeen) : late;
      if (why) got.receipt.why = why;
      // soul#424: a place to stand is the refusal's next step: the walk there (soulsimulation/soulsimulation#9169), and no other beside it
      // soulsimulation/soulsimulation#9480: so is a step the world gives as a fact; the words are read only without one
      const told = r.answers.at(-1)?.answer === 'refused' ? stepTry(r, { me: [...rowsOf(copy).values()].find((x) => x.soul === ME)?.id ?? null }) : undefined;
      const instead = r.answers.at(-1)?.answer !== 'refused' || stuck || late ? null : stood ? standTry(stood, { rows: rowsOf(copy), command: r.command }) : told ?? tryNamed(suggestionFor(asSent(r)), rowsOf(copy));
      if (instead) got.receipt.try = instead;
      // K49: a refusal with a code and no detail (none, or one bare word: `form-unknown` says `eat`): the help the client
      // gives the same act before it is sent
      // (never for a set-down: it is no form of the thing held, and "it offers no set-down" would be a false cause)
      const help = r.answers.at(-1)?.answer === 'refused' && !r.verbs.includes('hands:set-down') && !CHANGED_MEANWHILE.has(r.answers.at(-1)?.reason) && !/\s/.test(String(r.answers.at(-1)?.detail ?? '').trim()) && !stuck && !late ? formHelp(r) : null;
      if (help) Object.assign(got.receipt, { detail: help.detail }, help.try ? { try: help.try } : {});
      // 0.133: a walk that ended says how far from its target it stood, metres (a fact: 0 is on or in it)
      // By sequence: its end is an entry after the newest seen when it went and before the receipt's version (the
      // version after an entry is its sequence and one). That entry can trail the receipt: it is waited for until the
      // entries seen reach the receipt's version, at most a second.
      const walked = done && r.verbs.some((v) => /:walk$/.test(v));
      // #5063: a look or a point made from afar says so, from its end's entry, which can trail the receipt as a walk's
      const aimed = done && r.verbs.some((v) => /:(look_at|point)$/.test(v));
      const after = entriesAt.get(r.sequence) ?? -1, version = r.answers.at(-1)?.version, before = version ? sequenceOf(version) : Infinity;
      const endOf = () => awayEnded.findLast((a) => a.sequence > after && a.sequence < before);
      const afar = () => afarFor(afarEnded, after, before);
      // #5152 follow-up: a sit by kind (its target a selector, `<kind>@<node>`) sent from the open ground names the
      // place of the seat it took and how far it was, from its end's entry, which can trail the receipt too
      const byKind = done && String(r.target ?? '').includes('@') && r.verbs.some((v) => /:sit$/.test(v));
      const satIn = () => afarFor(satEnded, after, before);
      // how much an act moved of an amount stands on its end's entry too; its effect may be the copy's before that entry comes
      const verbSent = String(r.verbs[0] ?? '').replace(/^.*:/, ''), moves = done && r.verbs.length === 1 && movesAmount(verbSent, String(r.target ?? ''), { rows: rowsOf(copy), kinds: heldKinds() });
      const movedBy = () => afarFor(movedEnded, after, before);
      const changes = done && !walked && r.verbs.length === 1 && Boolean(rowsOf(copy).get(String(r.target ?? '')) && heldKinds()[rowsOf(copy).get(String(r.target))?.entry ?? rowsOf(copy).get(String(r.target))?.kind]?.forms?.[verbSent]?.effects?.length);
      // where a thing set down rests on a top: as the copy shows it, which can trail the receipt too
      const [put, by] = done && r.verbs.includes('hands:set-down') ? [String(r.target ?? ''), r.command?.split(' ')[3] ?? null] : [];
      const rests = () => (put ? restsOn(rowsOf(copy), heldKinds(), put, by) : null);
      for (const until = Date.now() + 1000; ((walked && !endOf()) || (aimed && !afar()) || (byKind && !satIn()) || (put && !rests()) || (moves && !movedBy()) || (changes && atNow() < before)) && keeper.entrySeq < before - 1 && Date.now() < until;) {
        await new Promise((ok) => { const t = setTimeout(ok, Math.max(until - Date.now(), 0)); entryWaiters.push(() => { clearTimeout(t); ok(); }); });
      }
      const away = walked ? endOf() : null;
      if (away) got.receipt.away_m = endMetres(away.mm);
      if (away?.by != null) { const by = rowsOf(copy).get(away.by); got.receipt.held_off_by = `${nameSaid(by?.name, UNKNOWN_HERE)} (${away.by})`; }
      const atPoint = r.toPoint ? pointCheck(r.answers.at(-1), away, (id) => rowsOf(copy).get(id)?.name) : null;
      const far = done ? afar() : null;
      if (far) got.receipt.from_afar = readableDetail(far, rowsOf(copy).values(), heldKinds());
      const sat = byKind ? satIn() : null;
      const top = rests();
      if (top) got.receipt.rests = top;
      if (sat) got.receipt.sat_in = readableDetail(sat, rowsOf(copy).values(), heldKinds());
      // What this Soul's body holds once the act is done (a book a shelf's `take` put in its hand): its id for the next act.
      const refused = r.answers.at(-1)?.answer === 'refused';
      return closing(got, done || refused ? (rows) => {
        // What it holds, with a held thing's words only when the act named it (a `read` of the book; not a take's shelf).
        const targets = new Set(String(r.target ?? '').split(' ')), hand = done ? holdingOf(rows, (id) => targets.has(id)) : {};
        const h = done ? heldBy(rows, ME, r) : null;
        // First-day round 4: aboard a thing on a course (a balloon), the answer says when it takes off (on boarding) or
        // when this Soul can get off (on a refusal), worked out from the copy (`check/aboard.mjs`).
        const on = rideNow(rows), aboard = aboardWords(on, { refused });
        // soulsimulation/soulsimulation#10182: off a thing on a course, where this Soul stands and that it goes on
        const off = done && r.rodeIn && !on && !lands ? offWords(onCourse(rows.get(r.rodeIn), { courseAt: wire.courseAt, now: worldNowOrReal(), rows }), rows.get(r.rodeIn) && lineDriver(rows.get(r.rodeIn), driveCtx())) : null;
        // A dance or a workout with something in hand is refused `hand_not_empty`: name it and how to put it down.
        const held = refused && r.answers.at(-1)?.reason === 'hand_not_empty' ? holdingOf(rows, () => false).holding?.[0] : null;
        const why = aboard ?? (held ? `holding ${nameSaid(held.name)} (${held.id}): put it down first (set-down ${held.id} here), then send it again` : null);
        // #5946: a walk to one place, done or refused, says whether this Soul is in it now, and, not in a raised place,
        // its way up (`try`) or why none (`../view/in-place.mjs`); to a point, whether it came there (`at-point.mjs`).
        const one = String(r.target ?? '').split(' ').filter(Boolean);
        const placed = r.verbs.some((v) => /:walk$/.test(v)) && one.length === 1 && !why && !got.receipt.why ? (r.toPoint ? atPoint : placeCheck(rows, heldKinds(), ME, one[0])) : null;
        const stands = walked && one.length === 1 && !r.toPoint ? onOrBeside(rows, ME, one[0]) : null; // on a lawn, or beside it and how far
        // Holding something, another offer of the body (a wave) is no answer; away from its stop, nor is a rise: the
        // `why` is what to do next.
        // souls#6442: getting on or off a thing away from its stop, the act again once it is back (a plan that waits that
        // long), when the copy (else the world's own words, `in n s`) says when; else `stop` and who can change it.
        const last = r.answers.at(-1), verb = String(r.verbs[0] ?? '').replace(/^.*:/, '');
        const away = refused && last?.reason === 'boarding-frame-away' ? (() => {
          const a = on && !on.atStop ? on : nextReturn(on ? rows.get(on.id) : courseRowOf(rows, one[0]), { courseAt: wire.courseAt, now: worldNowOrReal(), rows, me: ME });
          const n = a?.backInS ?? (Number(/\bin (\d+) s\b/.exec(String(sentOf(last) ?? ''))?.[1]) || null);
          return awayNext(n == null ? a : { ...a, backInS: n }, one.length ? `${verb}:${one[0]}` : verb, { walk: on ? null : a?.line ? a.by : stopWalk(courseRowOf(rows, one[0]), { courseAt: wire.courseAt, now: worldNowOrReal(), ground: groundIn(rows) }), args: r.args });
        })() : null;
        // #8184: refused on a state the world itself changes, the world's words say when it is met: the act again then.
        const wait = refused && !away && !told && last?.reason === 'field_differs' && one.length === 1 ? waitTry(sentOf(last), `${verb}:${one[0]}`) : null;
        // an act that moves an amount is done with nothing moved too: how much it moved, where the world says, and what each
        // thing of it holds, once the copy has its end
        const amounts = moves && one.length === 1 && atNow() >= before
          ? amountsSaid(amountsNow(verb, one[0], r.args, { rows, kinds: heldKinds(), now: worldNowOrReal(), hidden: (id) => privateToOther(rows, id) }), movedBy(), (id) => rows.get(id)?.name) : null;
        const here = walked ? standsAt(rows, ME) : null;
        // what it left the thing in: an agent that did a thing looks at it next
        const left = done && !walked && one.length === 1 && r.verbs.length === 1 && atNow() >= before ? stateAfter(rows, one[0], verb) : null;
        const more = { ...(amounts ? { amounts } : {}), ...(left ? { state: left } : {}), ...(wait ? { try: wait } : {}), ...(h ? { held: h } : {}), ...(stands ? { stands } : {}), ...(here ? { here } : {}), ...(aboard && done ? { aboard } : {}), ...(off ? { off } : {}), ...(why && refused ? { why } : {}), ...(held || (refused && on && !on.atStop) ? { try: undefined } : {}), ...(placed ? { ...placed, ...(placed.why ? { try: undefined } : {}) } : {}),
          ...(away ? { try: away.try, ...(away.stop ? { stop: true } : {}), ...(away.why ? { why: away.why } : {}) } : {}) };
        return { ...(Object.keys(more).length ? { receipt: { ...got.receipt, ...more } } : {}), ...hand };
      } : null, { now: !done });
    }
    case 'events': {
      // #3705: the events after cursor `since` (0: every one kept), without taking them: `wait` still hands them.
      const after = Math.max(Number(req.since ?? 0) || 0, 0), got = logged.filter((e) => e.n > after);
      const said = got.some((e) => e.kind === 'heard' || e.kind === 'prayer-answered') ? { note: QUOTED_NOTE } : {};
      return closing({ ok: true, since: after, cursor: eventN, events: got, ...said, ...(logged.length && logged[0].n > after + 1 ? { older: `events before ${logged[0].n} are no longer kept` } : {}) },
        (rows) => ({ events: got.map((e) => ({ ...shownOf(rows, e), n: e.n })) }), { now: true });
    }
    default: return { ok: false, code: 'unknown-op' };
  }
}

/**
 * The rise an act must wait for, as `suggestionFor` gives it after a `resource-held` refusal, or null: this Soul's body
 * is in a thing that admits bodies (a seat, a bed) and every candidate is a walk, or a sit or a lie on another thing,
 * that the world's own move check refuses for it (`resource-held`, `place-already-held`: what `can` says).
 * `refused` (soul#196): the world has just refused these acts as held, so its verdict stands for the local check's, and
 * this Soul's own last move (a sit or a lie done) says it sits as well as the copy's body slot does.
 */
function riseBefore(candidates, { refused = false, alone = false } = {}) {
  const rows = rowsOf(copy), body = [...rows.values()].find((x) => x.soul === ME), on = body?.parent ? rows.get(body.parent) : null;
  if (!inBodySlot(rows) && !(refused && state.seated === true)) return null;
  const nodes = heldState(heldKinds()).nodes;
  const verdict = (c) => moveVerdict(wire.move_check, onGround(c), { nodes, seated: true });
  if (!waitsForRise(candidates, { onId: on?.id ?? null, refused, verdict, alone })) return null;
  const c = candidates[0], verb = moveForm(c.verb) ?? String(c.verb).replace(/^.*:/, '');
  return { act: `${NS}:rise`, name: 'rise', checked: 'unknown', then: verb === 'walk' && c.this ? c.this : `${verb}:${c.this ?? ''}`,
    why: on ? `${nameSaid(body.name)} is in ${nameSaid(on.name)}` : `${nameSaid(body?.name, 'this Soul')} sits or lies`, from: on?.name ?? null };
}

/** Whether an act of this Soul's own that gets it up is on its way: sent and not answered yet, or under way (soulsimulation/soulsimulation#11857). */
function risingNow() {
  const rows = rowsOf(copy), formOf = (id, form) => { const r = rows.get(id); return heldKinds()[r?.entry ?? r?.kind]?.forms?.[form]; };
  return going.some((s) => { const r = receipts.get(s); return getsUp(r, formOf) && (r.answers.length ? underWay(r) : Date.now() - Date.parse(r.sentAt) < SAID_WITHIN); });
}
/** The number of this Soul's newest act that moves it or takes one back. */
const newestMove = () => Math.max(0, ...[...receipts.values()].filter((r) => r.replaces !== undefined || r.verbs.some((v) => moveForm(v))).map((r) => r.sequence));

const groundIn = (rows) => [...rows.values()].find((r) => r.kind?.split('@')[0] === 'eden:ground')?.id ?? null;

// soulsimulation/soulsimulation#8391: what became of each command given a name (`asked`, the CLI's), the newest
// ASKED_KEPT: read, then answered, with its sequence when it sent an intent. A command answered after its caller had
// stopped waiting (`daemon-not-answering`) is read with `receipt <asked>`.
const ASKED_KEPT = 200, askedOf = new Map();
const ASKED = /^a-[0-9a-f]{8}$/;
function askedRead(id, op) {
  askedOf.set(id, { id, op, readAt: new Date().toISOString(), answered: false });
  if (askedOf.size > ASKED_KEPT) askedOf.delete(askedOf.keys().next().value);
}
// soulsimulation/soulsimulation#9267: the first answers a command asked again gets (`repeats`). Reads (`PASSIVE`) are asked
// anew: one that waits lets go when its reader leaves. But `read` and the listing `pending` take what they hand (events,
// wakes) with no look at who still reads, so a repeat gets what the first one took.
const answered = repeats();
/** The name `req` is kept under, or null when it is asked anew. */
const keptAs = (req) => (typeof req?.asked === 'string' && ASKED.test(req.asked) && (!PASSIVE.has(req.op) || req.op === 'read' || (req.op === 'pending' && req.list)) ? req.asked : null);
// soulsimulation/soulsimulation#8523: and a refusal's words and way out as its answer had them, each bounded, so a
// command answered after its caller stopped waiting reads back as useful as one answered in time.
const ASKED_PARTS = ['reason', 'wrong', 'detail', 'try', 'choices', 'did_you_mean', 'help', 'sent'], ASKED_PART_MOST = 2000;
function askedAnswered(id, out) {
  const a = askedOf.get(id);
  if (!a) return;
  const parts = out?.ok !== false ? [] : ASKED_PARTS.filter((k) => out[k] !== undefined && (JSON.stringify(out[k])?.length ?? Infinity) <= ASKED_PART_MOST);
  Object.assign(a, { answered: true, answeredAt: new Date().toISOString(), ok: out?.ok !== false,
    ...(out?.ok === false && typeof out.code === 'string' ? { code: out.code.slice(0, 60) } : {}),
    ...Object.fromEntries(parts.map((k) => [k, structuredClone(out[k])])),
    ...(Number.isInteger(out?.sequence) ? { sequence: out.sequence } : {}) });
}

const server = createServer((c) => {
  let buf = '';
  c.setEncoding('utf8'); // a letter cut in two between pieces stays one: a large edit comes in many
  c.on('data', (d) => {
    buf += d;
    for (let k; (k = buf.indexOf('\n')) >= 0;) {
      const line = buf.slice(0, k);
      buf = buf.slice(k + 1);
      let op = 'unread', asked = null, read;
      const askedAt = performance.now();
      try { read = JSON.parse(line); } catch { /* answered below, as any command that cannot be read */ }
      const name = keptAs(read), first = name === null ? null : answered.first(name);
      if (first) { first.then((said) => { if (said !== null && !c.destroyed) c.write(said); }); continue; }
      Promise.resolve().then(() => {
        const req = read === undefined ? JSON.parse(line) : read;
        asked = req;
        if (typeof req.asked === 'string' && ASKED.test(req.asked) && req.op !== 'receipt') askedRead(req.asked, String(req.op));
        // souls#6351: a command from the agent while a drop's retry waits dials now; the owner never waits out a
        // back-off. Not `status` or `stop`, nor what Away asks for itself (its checks, its leases, its bell).
        if (dropRetry && !ws && !stopping && !['status', 'stop', 'away', 'presence', 'bell', 'log'].includes(req.op) && !req.away) connect();
        // soulsimulation#9693: and of an archived world, whether it is back
        if (archived && !PASSIVE.has(req.op) && !req.away && Date.now() - archivedAsked >= Math.min(ARCHIVED_ASKED, archivedWait())) askIfArchived();
        // souls#6544: under the world's floor, status and every act say so; only Away's own checks and `stop` go on.
        if (tooOld && !['stop', 'away', 'presence', 'bell', 'log'].includes(req.op) && !req.away) {
          throw Object.assign(new Error(`this client is ${tooOld.have ?? 'unknown'} and the world refused it as older than it accepts; run: upgrade`), { code: 'client-too-old', try: 'upgrade' });
        }
        op = !OPS.has(req.op) ? 'unknown' : req.op === 'pending' && req.list ? 'pending-list' : req.op; // a listing is the agent's
        if (isTaken() && req.op !== 'stop') return takenAnswer(home, soul);
        const run = () => requestAuthority.run(req.away ?? null, () => garbage.during(op, () => busy.time(`cmd:${op}`, () => answer(req, c))));
        // started again under a note: the world is asked first, so nothing is answered from the old copy meanwhile
        if (wasTaken && endsTaken() && !['stop', 'log'].includes(req.op)) return askedTaken().then((gone) => (gone ? takenAnswer(home, soul) : run()));
        return operatorOut() && !['status', 'stop', 'log', 'wait'].includes(req.op) ? operatorIn().then(run) : run();
      })
        // K49: a wrong act form keeps the shape the same act was answered in before, its help on top (`answerOf`)
        .catch((e) => e.answer?.() ?? engineLacks(e, asked) ?? (WRONG_FORMS.includes(e.code) ? answerOf(e) : { ok: false, code: e.code ?? 'refused', detail: refusalSaid(e), ...(e.try ? { try: e.try } : {}), ...(e.choices ? { choices: e.choices } : {}), ...(e.did_you_mean ? { did_you_mean: e.did_you_mean } : {}) }))
        .then((out) => {
          // R20: a scheduler's check is not the agent: it takes nothing an answer to the agent would carry.
          // #6110: the owner's dashboard reads `status` with `peek`: a page, not the agent, so it takes nothing either.
          // souls#7173: nor the log page's `log`.
          const check = op === 'bind-acts' || op === 'pending' || op === 'away' || op === 'presence' || op === 'log' || !!asked?.away || (op === 'status' && asked?.peek === true);
          // souls#7257: the turn-end hook's `status` with `keep` (a turn it may let end) takes nothing handed once
          // either, so that is served at the next turn's start or by the listener; the owner's words still ride in it.
          // Nor does a poll of a waiting act's (`quiet`), of which nothing is printed.
          const takes = !check && !(op === 'status' && asked?.keep === true) && !(op === 'receipt' && asked?.quiet === true);
          saveWakesIfChanged();
          if (typeof asked?.asked === 'string' && op !== 'receipt') askedAnswered(asked.asked, out);
          // R9: the reflexes that fired since the answer before, in this one's `changed`.
          const fired = takes ? reflexes.changed() : [];
          if (fired.length) out.changed = { ...(out.changed ?? {}), reflexes: fired };
          const did = takes ? habits.changed() : [];
          if (did.length) out.changed = { ...(out.changed ?? {}), habits: did };
          const made = takes ? towardMe.changed() : [];
          if (made.length) out.changed = { ...(out.changed ?? {}), toward_you: made };
          if (asked?.planPaused) out.plan = asked.planPaused;
          // R15: what the schedule missed while the daemon was off, once, in the next answer; given once it is written
          // (soulsimulation#9975), as `schedule list` reads what became of an entry from daemon.json.
          let missedKept = null;
          if (takes && state.schedule.missed.length) {
            out.missed = { note: MISSED_NOTE, entries: state.schedule.missed.splice(0) };
            missedKept = save();
          }
          // A client wall-clock observation, sampled at response assembly after the read/wait has finished.
          // It is independent of replica sequence `at`, replica age, world `clock`, and the owner's request time.
          // Placed before `changed`, which closes every answer.
          if (asked?.op === 'pending' || asked?.op === 'look') {
            const { changed } = out; delete out.changed;
            out.clientNowUtc = new Date().toISOString();
            if (changed !== undefined) out.changed = changed;
          }
          // souls#7174: the owner's words ride in band: while a message is unserved, every answer to the agent says so
          if (!check && !['stream', 'next', 'stop'].includes(op) && !asked?.quiet && out && typeof out === 'object') {
            const owner = ownerOf();
            if (owner) { const { changed } = out; delete out.changed; out.owner = owner; if (changed !== undefined) out.changed = changed; }
          }

          // Every answer carries its age (R10); each but stats's is traced with the bytes it prints, and a refusal's
          // code (#5950: `feedback` sends the last few ops and codes, never their words). The CLI's own waiting polls
          // (`act --wait`'s quiet receipts) print nothing and are not traced; a request the CLI sends as part of the one
          // command the agent ran (`part`: a wait's last read, a rise first) is traced as part of it: its bytes, no command.
          // The last net under the names cleaned where they come in: nothing unseen leaves here (`cleanLine`), but in what a creator's
          // command reads to write again (`fields`) or to choose a thing by (`written`).
          const line = JSON.stringify('age' in out ? out : { ...out, ...ageNow() }), said = (op === 'fields' || asked?.written === true ? line : cleanLine(line)) + '\n';
          if (name !== null) answered.tell(name, said);
          const polled = op === 'receipt' && asked?.quiet === true;
          // souls#7173: with how long it took (`ms`), and kept for the owner's log page with what was asked.
          const ms = Math.round(performance.now() - askedAt), code = out?.ok === false && typeof out.code === 'string' ? out.code.slice(0, 60) : null;
          if (op !== 'stats' && !check && !polled) { trace.write({ k: 'cmd', op, bytes: Buffer.byteLength(said), ms, ...(asked?.part === true ? { part: true } : {}), ...(code ? { code } : {}) }); seenCommand(op, asked, said, ms, code); }
          if (creatorTrace && asked && !UNTRACED.has(asked.op)) creatorTrace.add(rowOf(asked, out));
          if (op === 'stop' && !asked?.away) stop(c, said, asked?.quit === true); // #8804: an away turn's is refused
          else {
            // soulsimulation/soulsimulation#8723: once the lines logged and traced before it are written, so a reader of
            // daemon.log or trace.jsonl after an answer finds them. The loop is free meanwhile; only this answer waits.
            const lines = appender.flushed(), written = missedKept ? Promise.all([lines, missedKept]) : lines;
            if (!written) { if (!c.destroyed) c.write(said); } else {
              const send = written.then(() => new Promise((ok) => { if (c.destroyed) ok(); else c.write(said, () => ok()); }));
              sending.add(send);
              send.finally(() => sending.delete(send));
            }
          }
        }).finally(() => { if (name !== null) answered.tell(name, null); }); // none was made: a repeat ends at its own time
    }
  });
  c.on('error', () => {});
  // R5: a reader that went away (its `wait` or `listen` stopped) is let go now, so it takes nothing it cannot print.
  c.on('close', () => { for (const w of wakers.splice(0)) w(); });
});

// --- The Soul's own schedule (R15, #2757) ------------------------------------------------------------------------
const SCHEDULE = join(soulDirOf(home, soul), 'memory', 'schedule.md');
const BEAT_MS = 1000, BEAT_SAVED_MS = 10_000, GAP_MS = 15_000;
/** souls#7216: how many skipped runs `rule` lists (the count per rule is kept whole). */
const SKIPPED_KEPT = 20;
const MISSED_NOTE = 'not sent: their moment passed while this daemon was off or asleep. Tell your owner; send what still matters yourself.';
state.schedule = { marks: {}, targets: {}, beat: null, missed: [], dropped: 0, ...(state.schedule ?? {}) };
// A world moment's copy is brought current this long before it, so the check made then (`ready`, by entry key, for
// the copy version it was made on) is recent. It only decides whether the act is checked: the send never waits for it.
const PREPARE_MS = 250;
let entries = [], stamp = null, beatSaved = 0, worldTimer = null, prepareTimer = null, prepared = null;
const ready = new Map();
const inFlight = new Set();

/** The file's entries, read again only when it changed; a line that does not parse is logged once and inert. */
function intentions() {
  return [...scheduleNow().map(e => ({ intentionId: e.id, kind: 'schedule', reason: doWords(e), setAt: e.setAt ?? null, by: makerOf(e),
    status: state.schedule.marks[e.key]?.missed ? 'missed' : state.schedule.marks[e.key] ? 'due-or-sent' : 'waiting' })),
    ...wakes.rules.map(r => ({ intentionId: r.id, kind: 'wake', reason: r.why ?? 'Event wake', setAt: r.setAt ?? null, by: ruleMaker(r), status: 'watching' }))];
}

/** #8452: the schedule's entries with a wake at the start of each event this Soul said it will come to (`comingWakes`),
 *  for the paths that time `item` entries; `schedule list` shows the file's own. */
let comingRead = { version: null, wakes: [] };
function dueNow() {
  if (!signedIn || !clockOf(copy)) return scheduleNow();
  // Read once per copy version, and the rows only when this Soul is coming to something (the beat asks every second).
  if (comingRead.version !== copyAt()) {
    const all = calendarNow(), mine = all.filter((i) => i.links.interested?.includes(ME));
    comingRead = { version: copyAt(), wakes: mine.length ? comingWakes(mine, { rows: rowsOf(copy), me: ME, all }) : [] };
  }
  return comingRead.wakes.length ? [...scheduleNow(), ...comingRead.wakes] : scheduleNow();
}

// A file there that cannot be read (held on Windows, or no longer ours to read): the entries read last stay, and it is asked
// again after 3 s, then twice as long each time, a minute at most, as each ask can hold the loop for a second. A file that
// changed since (`at`: its time and size then) is asked for at once: a rule removed must not run, nor one added be missed.
const UNREAD_MS = [3_000, 60_000], unread = { at: null, until: 0, wait: 0, code: null };
function scheduleNow() {
  let s = null;
  try { const st = statSync(SCHEDULE); s = `${st.mtimeMs} ${st.size}`; } catch { /* no file: no entries */ }
  if (s === stamp || (s === unread.at && Date.now() < unread.until)) return entries;
  let read;
  try { read = readSchedule(SCHEDULE); } catch (e) {
    if (e.code !== unread.code) log(`schedule: not read (${String(e.message ?? e).slice(0, 200)}); the ${entries.length} entries read before stay`);
    const wait = Math.min(UNREAD_MS[1], unread.wait * 2 || UNREAD_MS[0]);
    Object.assign(unread, { at: s, until: Date.now() + wait, wait, code: e.code });
    return entries;
  }
  stamp = s; // only once it was read: a file that could not be is asked for again, also when it does not change
  if (unread.code) log('schedule: read again');
  Object.assign(unread, { at: null, until: 0, wait: 0, code: null });
  for (const b of read.bad) log(`schedule: line ${b.line} inert (${b.code})`);
  entries = read.entries;
  return entries;
}

/** An entry's acts sifted by R8's check on the copy as it is; `current` says whether that copy may refuse. */
function checkOf(e, current, candidates = actsOf(e.acts)) {
  if (!candidates.some((c) => c.form)) return { keep: candidates, dropped: [] };
  return sift(candidates, current ? verdicts(candidates) : [], current);
}

/** A world moment's acts, read and sifted on the copy as it is: a name in them is looked up only on a `current` one. */
function checkNamed(e, current) {
  const listed = actsOf(e.acts, { resolve: current });
  return { ...checkOf(e, current, listed), listed };
}

/**
 * souls#6429, souls#6651: `acts` as the act op reads them: an act that names its thing (`walk:library`) is looked up on
 * the copy brought current first (`named`: its age); a copy still stale is not searched, and the refusal stands.
 */
async function namedActs(acts, bound) {
  try { return { candidates: actsOf(acts), named: null }; } catch (e) {
    if (!e.resolvable) throw e;
    const named = await ageAfter();
    // souls#7441: marked `stale`: refused for the copy's age, not the name; a plan's step waits and checks again
    const stale = notLookedUp(e, named);
    if (stale) throw stale;
    return { candidates: actsOf(acts, { resolve: true, bound }), named };
  }
}

/**
 * One entry's moment: a wake joins R13's queue; acts are checked at send (R8) and sent once, marked first. A world
 * moment (`moment`) never waits on the gateway: it takes the check made when the copy was last brought current
 * (`ready`), or checks the copy as it is, so the act leaves at its moment however long a round trip takes.
 */
async function fireEntry(e, now, late, moment = false) {
  if (!e.wake) { try { awayControl.authorize(null, true); } catch { return; } }
  if (inFlight.has(e.key) || state.schedule.marks[e.key]) return;
  if (!e.wake && ['no-copy-yet', 'rejoin-going'].includes(unborn())) return; // not failed: the next beat asks again, till its time is past
  inFlight.add(e.key);
  try {
    if (e.wake) {
      state.schedule.marks[e.key] = { at: now, wake: true };
      let words = e.wake;
      if (e.coming) try { words = comingSaid(e); } catch (err) { log(`schedule: ${e.id} told as posted (${String(err?.message ?? err).slice(0, 120)})`); }
      wakes.merge([{ rule: e.key, intentionId: e.id, why: words, count: 1, at: now,
        intention: { words, setAt: e.setAt ?? null, by: makerOf(e) }, priority: 'promises' }]);
      saveWakes();
      for (const w of wakers.splice(0)) w();
      return;
    }
    if (e.plan) { startRoutine(e, now, late); return; }
    awayControl.authorize(null, true);
    let keep, dropped, listed;
    if (moment) {
      const r = ready.get(e.key);
      ({ keep, dropped, listed } = r?.version === copyAt() ? r : checkNamed(e, !syncing && isCurrent(ageNow(), CURRENT_MS)));
    } else {
      // A name still in it (a drive's place, a line the owner wrote by hand) is looked up now, as a plan's step is
      const { candidates, named } = await namedActs(e.acts);
      const current = candidates.some((c) => c.form) && isCurrent(named ?? await ageAfter(), CURRENT_MS);
      ({ keep, dropped, listed } = { ...checkOf(e, current, candidates), listed: candidates });
    }
    if (state.schedule.marks[e.key]) return;
    if (keep.length === 0) {
      state.schedule.marks[e.key] = { at: now, stopped: dropped.map((d) => d.reason) };
      save();
      log(`schedule: ${e.id} stopped locally`);
      ruleRefused(e.key, e, dropped[0]?.reason ?? 'stopped-locally', stoppedWords(dropped));
      return;
    }
    if (awayControl.isPaused()) return; // paused while its names were looked up
    dueAct.start(e, { keep, listed, late, at: now });
  } catch (err) {
    if (err.stale) return; // the copy, not the name: the next beat asks again, till its time is past (then it is told as missed)
    // A mark whose reserved sequence never went (its intent did not encode) is this failure's, by name.
    const mark = state.schedule.marks[e.key];
    if (!mark || (mark.sequence !== undefined && mark.sequence > state.sequence)) {
      state.schedule.marks[e.key] = { at: now, failed: err.code ?? (/^[a-z][a-z.-]*$/.test(err.message) ? err.message : 'refused') };
    }
    save();
    log(`schedule: ${e.id} not sent (${err.code ?? err.message})`);
    ruleRefused(e.key, e, state.schedule.marks[e.key].failed ?? 'refused', err.code ? err.message : undefined);
  } finally {
    inFlight.delete(e.key);
  }
}

/** The errand `e` (a rule's act) did not happen: its agent is told once, in one sentence; for a rule that repeats, `tellAgain`
 *  says when. The detail can hold a thing's name or a kind's words, which others wrote: such a wake is marked as the world's. */
function ruleRefused(key, was, reason, detail) {
  const s = state.schedule, e = was ?? scheduleNow().find((x) => key === x.key || key.startsWith(`${x.key}#`));
  if (!e) return;
  if (e.interval || e.every) {
    const now = Date.now(), setAt = e.setAt ?? null, ids = new Set(scheduleNow().map((x) => x.id));
    if (!tellAgain(s.refused?.[e.id], { reason, setAt, now })) return;
    s.refused = { ...Object.fromEntries(Object.entries(s.refused ?? {}).filter(([id]) => ids.has(id))), [e.id]: { reason, at: now, setAt } };
    save();
  }
  const why = String(detail ?? '').slice(0, 300);
  wakes.merge([{ rule: key, intentionId: e.id, why: `what you planned did not happen (${doWords(e)}): ${why ? `${why} (${reason})` : reason}`, count: 1, at: Date.now(),
    refused: { ...shownEntry(e), reason, ...(why ? { detail: why } : {}) }, intention: { words: doWords(e), setAt: e.setAt ?? null, by: makerOf(e) }, priority: 'promises', ...(why ? { untrusted: true } : {}) }]);
  saveWakes();
  for (const w of wakers.splice(0)) w();
}

/**
 * souls#7159: a routine's occurrence starts its plan (the plan's runner runs it, no turn of the agent's), marked on disk
 * first so a restart never starts it twice. A plan under way that is not this routine's own paused run is never
 * replaced: the occurrence is `busy`, told as a missed one is.
 */
function startRoutine(e, now, late) {
  const s = state.schedule, p = plans.plan;
  const block = occurrenceBlock(p, e.id), busy = block?.busy ?? null;
  // souls#7216: a routine that says `refused stop` waits while its own run is paused at a refused step.
  if (block?.held) {
    s.marks[e.key] = { at: now, held: block.held };
    save();
    log(`schedule: routine ${e.name ?? e.id} held: its run ${block.held} waits at a refused step`);
    return;
  }
  if (busy) {
    s.marks[e.key] = { at: now, busy };
    const missed = { ...shownEntry(e), busy, say: `not started: plan ${busy} was under way` };
    s.missed.push(missed);
    wakes.merge([{ rule: e.key, intentionId: e.id, why: `routine ${e.name ?? e.id} not started: a plan was under way`, count: 1, at: now, missed,
      intention: { words: doWords(e), setAt: e.setAt ?? null, by: makerOf(e) }, priority: 'promises' }]);
    state.wake = wakes.snapshot();
    save();
    log(`schedule: routine ${e.name ?? e.id} not started: plan ${busy} under way`);
    return;
  }
  s.marks[e.key] = { at: now, plan: null, late };
  save();
  try {
    const r = plans.op({ do: 'set', steps: e.plan, by: ruleMaker(e), routine: { name: e.name ?? e.id, entry: e.id, ...(e.tellEnd ? { tellEnd: true } : {}), refused: e.refused ?? 'skip' } });
    s.marks[e.key].plan = r.plan.id;
    runOver(s.marks, plans.plan);
    log(`schedule: routine ${e.name ?? e.id} started as plan ${r.plan.id} (${late} ms after its moment)`);
  } catch (err) {
    s.marks[e.key] = { at: now, failed: err.code ?? 'refused' };
    log(`schedule: routine ${e.name ?? e.id} not started (${err.code ?? err.message})`);
  }
  save();
}

/** Each second: the beat (a gap is the daemon off or the machine asleep), then the real times that have come. */
/** R5: when this Soul's agent last sent a command (any but a reader's), and each idle rule's last firing. */
let lastCommand = Date.now();
let lastAsked = null; // #5893: the last command asked of this daemon but `status`, and when, for `daemons`
const idleFired = new Map();
/** R5: an idle rule (`wake add idle <minutes>`: `client:idle` with field 1 the quiet in seconds) fires once per quiet
 *  spell, checked each beat. */
function idleCheck(now) {
  for (const r of [...wakes.rules, ...habits.rules]) {
    if (!r.when?.event.includes(IDLE)) continue; // K28: a rule on a filter has no event
    const seconds = Number(r.when.fields?.[1] ?? r.when.fields?.['1']);
    if (!(seconds > 0) || now - lastCommand < seconds * 1000 || idleFired.get(seconds) === lastCommand) continue;
    idleFired.set(seconds, lastCommand); // one event for all the rules of as many minutes
    fire({ name: IDLE, fields: { 1: seconds }, actor: null, toMe: true, sequence: `idle-${seconds}-${lastCommand}` });
  }
}

/** The entries whose moment passed unsent: marked, told as their rule says, and while paused listed for `automation resume`. */
function missThem(missed, now) {
  const s = state.schedule, since = missed.length && awayControl.isPaused() ? readAutomation(home).pausedAt : undefined;
  for (const m of missed) {
    s.marks[m.e.key] = { at: now, missed: true };
    if (since !== undefined && !m.e.wake) s.inPause = missedInPause(s.inPause, m.e, since, now);
    if (!m.told) { s.dropped++; continue; }
    const missed = { ...shownEntry(m.e), lateMs: m.late, ...(m.off ? { off: m.off.map((t) => new Date(t).toISOString()) } : {}), ...(since !== undefined ? { paused: true } : {}) };
    // a repeating one is told once for the whole pause, with its count (`merge`)
    const rule = since !== undefined && m.e.interval ? `${m.e.id}#paused` : m.e.key;
    if (rule !== m.e.key) s.missed = s.missed.filter((x) => !(x.paused && x.id === m.e.id));
    s.missed.push(missed);
    wakes.merge([{ rule, intentionId: m.e.id, why: m.e.wake ?? 'Review missed scheduled action', count: 1, at: now, missed,
      intention: { words: doWords(m.e), setAt: m.e.setAt ?? null, by: makerOf(m.e) }, priority: 'promises' }]);
    state.wake = wakes.snapshot();
  }
}

/** How late the beat came at worst, this minute and the last (`status`'s `beatLateMs`): how long the daemon's loop was
 *  held by work that did not yield. A beat a second late or more is logged; past GAP_MS it is the machine asleep. */
const beatLate = { worst: 0, last: 0, since: Date.now() };
let beatAt = null;
function beat() {
  const now = Date.now(), s = state.schedule;
  const late = beatAt === null ? 0 : now - beatAt - BEAT_MS;
  beatAt = now;
  if (now - beatLate.since >= 60_000) Object.assign(beatLate, { last: beatLate.worst, worst: 0, since: now });
  beatLate.worst = Math.max(beatLate.worst, late);
  if (late >= 1000 && late <= GAP_MS) log(`busy: the beat came ${late} ms late`);
  idleCheck(now);
  letMailGo();
  // Nothing confirmed the copy or was sent for about CONFIRM_EVERY_MS (a sent intent's receipt brings its own follow).
  if (!APPLY && signedIn && !syncing && confirmedAt !== null && performance.now() - Math.max(confirmedAt, sentAt) > confirmAfter) { confirmAfter = confirmWait(); refresh(); }
  // souls#7239 (APPLY): the check on a copy kept by applying entries, every APPLY_COMPARE_MS.
  if (APPLY && signedIn && !syncing && keeper.comparedAt !== null && performance.now() - keeper.comparedAt > APPLY_COMPARE_MS) askFor('check');
  const off = s.beat !== null && now - s.beat > GAP_MS ? [s.beat, now] : null;
  if (off) log(`schedule: no beat for ${Math.round((now - s.beat) / 1000)} s`);
  s.beat = now;
  const dueThen = due(scheduleNow(), s.marks, now, off), { fire, missed } = awayControl.isPaused() ? pausedDue(dueThen) : dueThen;
  missThem(missed, now);
  if ((missed.length || fire.length) && pruneOccurrences(scheduleNow(), s.marks)) beatSaved = 0;
  if (missed.length || now - beatSaved >= BEAT_SAVED_MS) { beatSaved = now; save(); }
  for (const f of fire) fireEntry(f.e, now, f.late);
  scheduleWorld(now, off);
  plans.tick();
  dueAct.tick();
  const unheard = signedIn ? errand.overdue(now, (id) => closedMail.get(id) ?? null) : null; // #10194
  if (unheard && nextQueue.add(unheard, now)) { saveNext(); for (const w of wakers.splice(0)) w(); }
  filterWakes(now);
  stateWakes();
  if (signedIn && !syncing && copyVersion !== null) { try { driving.look(); rideSeen(now); } catch (e) { log(`drive: ${String(e?.message ?? e).slice(0, 200)}`); } }
  if (signedIn && !syncing && copyVersion !== null && copyAt() !== turnsVersion) turnsSeen();
  // soulsimulation/soulsimulation#11754: one who follows this Soul and went where it can't see them, or whose follow ran out
  if (signedIn && !syncing && copyVersion !== null && follows.size) {
    const rows = rowsOf(copy), mine = mineIn(rows);
    if (mine.length > 1) for (const n of followsOver(follows, mine, (id) => rows.has(id), worldNowOrReal())) note({ kind: 'followed', ...followSaid(n, namesNow) });
  }
  // #8450: an event this Soul said it will come to, or stands at, begun: its join
  if (signedIn && !syncing && copyVersion !== null) invitesSeen().catch(invitesFailed);
  if (signedIn && !syncing && copyVersion !== null) { try { startsSeen(); } catch (e) { log(`calendar starts: ${String(e?.message ?? e).slice(0, 200)}`); } }
}

/** soulsimulation/soulsimulation#6444: whether this Soul is in the middle of what a loop held for part of a second could make late: an act
 *  or a plan of its own, a sync, an owner's message still open, a moment of its schedule about to come, or anything it
 *  is a member of with others (a carry, a crew, a conversation, a game). */
function midway() {
  if (stopping || syncing || state.unanswered.length || going.length || mail.size || plans.plan?.status === 'running') return true;
  const now = Date.now();
  if (Object.values(state.schedule.targets ?? {}).some((t) => t?.realMs >= now - 1000 && t.realMs <= now + 2 * BEAT_MS)) return true;
  if (copyVersion === null) return false;
  return joinedIn(rowsOf(copy));
}
/** Whether this Soul is a member of anything with others: a carry, a crew, a conversation, a game. */
function joinedIn(rows) {
  const mine = new Set(mineIn(rows));
  return [...rows.values()].some((r) => r.members?.some((m) => mine.has(m.body) || mine.has(m.soul)));
}

/** #5892: the calendar items' starts, read from the copy only while an unmarked `item` entry waits, once per version. */
let itemsRead = { version: null, starts: null };
function itemsNow(s) {
  if (!dueNow().some((e) => e.item && !s.marks[e.key])) return null;
  if (itemsRead.version !== copyAt() || !itemsRead.starts) itemsRead = { version: copyAt(), starts: itemStarts(calendarNow()) };
  return itemsRead.starts;
}

/**
 * One deadline on the current copy's mapping, and a refresh PREPARE_MS before it. A sync/rate change and the existing
 * file beat re-arm both; no polling.
 */
function scheduleWorld(now = Date.now(), off = null) {
  // A sync under way keeps the armed deadline: the beat comes every second, and clearing it here would hold the
  // moment until the sync's last answer. The moment fires from its persisted occurrence; the sync's end re-arms.
  if (signedIn && syncing) return;
  clearTimeout(worldTimer);
  clearTimeout(prepareTimer);
  worldTimer = prepareTimer = null;
  if (!signedIn) return;
  const s = state.schedule;
  const dueThen = worldDue(dueNow(), s.marks, s.targets, clockOf(copy), calendarOf(copy), now, off, itemsNow(s));
  const { fire, missed, next, resolved, cancelled } = awayControl.isPaused() ? pausedDue(dueThen) : dueThen;
  // #5892: an entry whose calendar item is gone, or no longer posted, never fires.
  for (const e of cancelled) { s.marks[e.key] = { at: now, cancelled: true }; log(`schedule: ${e.id} dropped: its calendar item is cancelled`); }
  missThem(missed, now);
  if (resolved || missed.length || cancelled.length) save(); // keep the occurrence before a restart, and before any send
  for (const f of fire) fireEntry(f.e, now, f.late, true);
  ready.clear();
  if (next === null) return;
  worldTimer = setTimeout(() => atMoment(next), Math.min(next - now, 2_147_483_647));
  // The next moment's check, made now on a copy confirmed after its refresh, so the moment itself only sends.
  if (prepared === next && isCurrent(ageNow(), CURRENT_MS)) {
    for (const e of scheduleNow()) {
      const k = markKey(e, s.targets[e.key]);
      if (!s.marks[k] && s.targets[e.key]?.realMs === next && e.acts) {
        try { ready.set(k, { version: copyAt(), ...checkNamed(e, true) }); } catch { /* a wrong word: its moment says so (`failed`) */ }
      }
    }
  }
  const prepare = () => { prepared = next; refresh(); };
  if (prepared !== next) {
    if (next - now <= PREPARE_MS) prepare();
    else prepareTimer = setTimeout(prepare, Math.min(next - now - PREPARE_MS, 2_147_483_647));
  }
}

/**
 * A world moment's timer: its entries fire on the deadline the timer was set for, first and from the persisted
 * occurrences, so neither a sync under way nor re-reading the copy's mapping comes between the moment and the send.
 */
function atMoment(at) {
  const now = Date.now();
  if (now < at) { worldTimer = setTimeout(() => atMoment(at), at - now); return; } // a timer may wake a millisecond early
  if (signedIn) {
    const s = state.schedule;
    for (const e of dueNow()) {
      const k = markKey(e, s.targets[e.key]);
      if (!s.marks[k] && s.targets[e.key]?.realMs === at && (e.until === null || now <= e.until)) fireEntry({ ...e, key: k }, now, now - at, true);
    }
  }
  scheduleWorld();
}

/** The change entries an event fires, sent at once. */
function scheduleEvent(event) {
  const now = Date.now(), hit = dueOnEvent(scheduleNow(), state.schedule.marks, event, soul, now);
  for (const e of hit) fireEntry(e, now, 0);
  return hit.map((e) => e.id);
}

// --- K28 (#6079): the plan, and conditions on what the Soul perceives (../schedule/plan-run.mjs, filter.mjs) --------
let filterRows = { version: null };
/** A catalog filter's answer on the copy as it is, read once per copy version; null while the copy is not current. */
function filterNow(q) {
  if (!signedIn || syncing || copyVersion === null) return null;
  if (filterRows.version !== copyAt()) {
    const rows = rowsWithPlaces(namedRows(rowsOf(copy)), heldKinds());
    filterRows = { version: copyAt(), rows, me: [...rows.values()].find((r) => r.id === ME || r.soul === ME)?.id ?? null };
  }
  return filterAnswer(filterRows.rows, q, { me: filterRows.me, kinds: heldKinds() });
}
/** Wake rules on a filter fire when its answer changes, looked at once per copy version. */
let filterSeen = null;
function filterWakes(now) {
  if (copyAt() === filterSeen || !wakes.rules.some((r) => r.filter && (r.expiresAt === null || r.expiresAt > now))) return;
  let fired = false;
  for (const r of wakes.rules) {
    if (!r.filter || (r.expiresAt !== null && r.expiresAt <= now)) continue;
    const a = filterNow(r.filter);
    if (!a) return;
    if (!filterChanged(r, a)) continue;
    fired = true;
    wakes.fire(r, { rule: r.id, why: r.why ?? 'what a filter finds changed', count: 1, at: now, filter: { found: a.names, count: a.ids.length },
      intention: { words: r.why, setAt: r.setAt, ...(ruleMaker(r) ? { by: r.by } : {}) }, priority: 'events' }, now);
  }
  filterSeen = copyAt();
  saveWakesIfChanged();
  if (fired) for (const w of wakers.splice(0)) w();
}
/**
 * souls#7157: a thing's state, as the world publishes it in the copy, read once per copy version: each thing whose
 * record changed (its row is a new object, `rowsOf`) has its state words read again (`thingStateWords`), and a change
 * is the client's `STATE_CHANGED` event, to the wake rules (kept for `wake try`) and the reflexes as any event; so is a
 * change in what it holds (`thingContents`). One this Soul's own act on the thing made (`ownAct`) is its own. A thing
 * first seen (the first read, or come into the copy) only records its words. Bodies and activities are left out:
 * their state is what they do, not a thing's.
 */
const stateSeen = { version: null, rows: new Map() }, stateDefs = new WeakMap();
function stateWakes() {
  if (!signedIn || syncing || copyVersion === null || copyAt() === stateSeen.version) return;
  const rows = rowsOf(copy), seen = stateSeen.rows, first = stateSeen.version === null, changed = [];
  let things = 0;
  for (const [id, row] of rows) {
    if (row.scale === 'soul' || row.members) continue;
    things++;
    if (seen.get(id)?.row !== row) changed.push(row);
  }
  stateSeen.version = copyAt();
  if (!changed.length) return;
  const kinds = heldKinds(), at = sequenceOf(copyVersion);
  const now = Date.now();
  for (const row of changed) {
    const words = thingStateWords(row, kinds, rows, stateDefs), holds = thingContents(row, kinds), was = seen.get(row.id);
    seen.set(row.id, { row, words, holds });
    if (first || !was || (was.words === words && was.holds?.count === holds?.count)) continue;
    const contents = holds && was.holds ? { 5: holds.count, 6: was.holds.count, ...(holds.most !== null ? { 7: holds.most } : {}) } : {};
    fire({ name: STATE_CHANGED, fields: { 1: row.id, 2: words, 3: was.words, 4: row.name, ...contents }, actor: ownAct(row.id, now) ? soul : null, toMe: false, sequence: `state-${at}-${row.id}` });
  }
  // a thing gone from the copy is let go
  if (seen.size > things) for (const id of seen.keys()) if (!rows.has(id)) seen.delete(id);
}
let runs; // what a plan's step is sent, risen for and judged by: a rule's act too (`dueAct`)
const plans = planRunner(planFile(home, soul), soul, runs = {
  now: () => Date.now(),
  // nor while nobody knows whether the Soul is in the world (`unborn`): the step waits for the copy, it is not refused
  paused: () => { try { awayControl.authorize(null, true); return ['no-copy-yet', 'rejoin-going'].includes(unborn()); } catch { return true; } },
  // souls#6651: a step's acts as `act` reads them, names too; `resolved`: what each name meant
  check: async (acts) => {
    const { candidates, named } = await namedActs(acts);
    const current = candidates.some((c) => c.form) && isCurrent(named ?? await ageAfter(), CURRENT_MS);
    return { ...checkOf({ acts }, current, candidates), listed: candidates, resolved: candidates.filter((c) => c.resolved).map((c) => c.resolved) };
  },
  send: (keep, listed, { begun = false } = {}) => {
    const { args, params } = intentArgs(keep, { listed });
    const sent = sendIntent(keep.map((c) => c.verb), { target: keep.map((c) => c.this ?? '').join(' '), args, params, basis: state.cursor, automatic: true, begun });
    givenTo(sent.sequence, keep);
    pointWalk(sent.sequence, keep);
    beginDrive(sent.sequence, keep[0]);
    if (keep[0].verb === 'carrier:stop' && drivenOf(driveCtx().entryOf(rowsOf(copy).get(keep[0].this) ?? {}))) driving.stops({ sequence: sent.sequence, car: keep[0].this });
    return sent;
  },
  // soul#194: the rise `act --wait` waits for (`riseBefore`), on a copy brought current
  // soul#196: after the world refused the step as held, the rise goes on its word, the copy current or not. A sit or a
  // lie of this Soul's own still under way (`act sit:… --wait` can answer before the body is in the seat) holds the
  // body until it ends: the rise waits for that end (at most SIT_END_MS), then this Soul's own move says it sits.
  rise: async (keep, { refused = false } = {}) => {
    for (const until = Date.now() + SIT_END_MS; refused && [...movesOf.values()].some((f) => f === 'sit' || f === 'lie') && Date.now() < until;) await sleep(100);
    const first = isCurrent(await ageAfter(), CURRENT_MS) || refused ? riseBefore(keep, { refused }) : null;
    return first ? [candidateOf(first.act)] : null;
  },
  // soulsimulation#11826: a step that is a command of the client's, read as the command line reads it and answered as a turn's own is
  read: (words) => {
    const r = requestOf(words, {});
    if (r.refused || !r.req) throw Object.assign(new Error(r.detail ?? `${words[0]}: not a step`), { code: r.refused ?? 'plan-step-command' });
    return r.req;
  },
  command: (words) => answer({ ...runs.read(words), own: true }),
  // as a `set-down --wait` does (`putNear`): the walk its refusal offers, then the same again
  near: async (sequence) => {
    if (receipts.get(sequence)?.answers.at(-1)?.reason !== 'out-of-reach') return null;
    const hint = (await answer({ op: 'receipt', sequence, own: true })).receipt?.try;
    return hint?.then && /^walk:/.test(String(hint.act ?? '')) ? hint.act : null;
  },
  ended: (sequence) => {
    const last = receipts.get(sequence)?.answers.at(-1), n = last?.answer === 'accepted' ? 0 : ANSWER_NAMES.indexOf(last?.answer);
    return n > 0 ? { answer: n, ...(last.reason ? { reason: last.reason } : {}), ...(last.detail ? { detail: last.detail } : {}) } : null;
  },
  numbers: () => ({ sequence: state.sequence, next: nextNumber(), sent: state.sent ?? 0, unanswered: state.unanswered }),
  achieved: (a, reason) => a === 1 || (a === 4 && achievedOf(4, reason)),
  worldDeadline: (time) => {
    const clock = clockOf(copy), at = nextWorldTime(time, calendarOf(copy), clock ? worldNow(clock) : null);
    return at === null ? null : realDeadline(clock, at);
  },
  filter: filterNow,
  // A plan's newest hand-back stands for it: one still waiting in the queue is replaced, never stacked.
  handBack: (item) => { wakes.queue = wakes.queue.filter((w) => w.rule !== item.rule); wakes.merge([item]); saveWakes(); for (const w of wakers.splice(0)) w(); },
  // souls#7216: a rule's run skipped at a refused step: counted by its rule (name, else id) and listed (`rule`), no wake.
  skipped: (run) => {
    const s = state.schedule;
    s.skips = { ...(s.skips ?? {}), [run.routine]: (s.skips?.[run.routine] ?? 0) + 1 };
    s.skipped = [...(s.skipped ?? []), run].slice(-SKIPPED_KEPT);
    save();
  },
  served: (id, state, outcome) => { if (mail.has(id)) closeMail(id, state, outcome); },
  over: (plan) => { if (runOver(state.schedule.marks, plan)) save(); }, // a rule's run is over: `rule` and `look` say so
  log,
});
if (runsOver(state.schedule.marks, plans.plan)) save(); // what ended as the client went down, or under an older one
if (rungBefore(state.schedule, wakes, awayControl.data.claims)) save(); // the same for a wake an older client rang
plans.resume();

/** A rule's act that is due: it gets up first, as a plan's step does, and one that does not happen is told (`../schedule/due-act.mjs`). */
const dueAct = dueActs({
  now: () => Date.now(),
  marks: () => state.schedule.marks,
  next: nextNumber,
  send: (acts, listed) => runs.send(acts, listed, { begun: true }), // `fireEntry` asked for the pause; the act after a rise is the same errand
  seated: (acts) => { const first = isCurrent(ageNow(), CURRENT_MS) ? riseBefore(acts) : null; return first ? [candidateOf(first.act)] : null; },
  rise: (acts) => runs.rise(acts, { refused: true }),
  achieved: runs.achieved,
  // its own stop; a later move; and where the body was taken for something else, any later act of its own (a boarding, a dance)
  replaced: (sequence, reason) => reason === 'act.stopped' || [...movesOf.keys()].some((s) => s > sequence) || (['left', 'claim-taken'].includes(reason) && state.sequence > sequence),
  went: (e, seq, late) => trace.write({ k: 'scheduled', id: e.id, seq, late }),
  tell: ruleRefused,
  worked: (key, e) => { const was = e && state.schedule.refused?.[e.id]; if (was && !was.worked) { was.worked = true; save(); } },
  save, log,
});
dueAct.resume();

const unsaved = []; // what a stop could not write, each { file, code, detail }
/**
 * Ends the daemon. Its last writes (the log line, the lock and socket released) come first; then nothing writes into
 * the home again, and only then does a `stop` command (`c`) get its answer `said`; the process ends once it is sent.
 * The owner's `quit` (`quit` true) leaves a marker, so Away does not start it again; TERM, a crash or a handover don't.
 * What it could not write is named in the answer (`unsaved`), and the daemon ends all the same (soulsimulation/soulsimulation#10027).
 */
function stop(c, said, quit = false) {
  if (!ended) {
    stopping = true;
    log(quit ? 'stopping: the owner quit' : 'stopping');
    if (quit) {
      try { writeFileSync(rt.quit, JSON.stringify({ quitAt: new Date().toISOString(), ...(listeners > 0 || listenOff !== null ? { listened: true } : {}) }) + '\n', { mode: 0o600 }); } catch (e) { // soul#776: `quit` then looks once more
        unsaved.push({ file: 'quit.json', code: e.code ?? null, detail: 'that you ended it is not noted: Away, if set up, may start it again' });
      }
    }
    clearInterval(beating);
    clearTimeout(definedTimer);
    if (ws && signedIn) for (const [id, c] of closeSent) if (closesDue.includes(id) || c.waits) ws.send(c.line);
    ws?.close();
    server.close();
    copySaver?.stop(); // K07: what the copy took since its last save
    const last = saver.stopSync(stateJson());
    saveDone(last);
    if (last.error) unsaved.push({ file: 'daemon.json', code: last.error.code, detail: 'what changed since its last save may be lost: rules, times handed over, what waited to be told' });
    // #8723: what the log and trace still hold, written in order while the lock is still held, so a daemon started
    // next never writes or trims the same files beside this one's last lines.
    appender.stopSync();
    releaseLock();
    ended = true;
  }
  // #8723: answers made before the stop and waiting for their lines (`sending`) go out first; a caller gone before its
  // answer is not waited for.
  setTimeout(() => process.exit(0), 1000).unref();
  if (said && unsaved.length) said = JSON.stringify({ ...JSON.parse(said), unsaved }) + '\n';
  const sent = Promise.allSettled([...sending]);
  if (!c || c.destroyed) sent.then(() => process.exit(0));
  else sent.then(() => c.end(said, () => process.exit(0)));
}
// --- The files beside this one: their names given once (bind) -------------------------------------------------------
// The values the files below change or read as they are now (their `bind`).
const daemon = {
  get copyVersion() { return copyVersion; },
  get at() { return atNow(); },
  versionRead: (at) => versionsRead.get(Number(at)), readNow,
  get shownVersion() { return shownVersion; },
  get signedIn() { return signedIn; }, get signedInAt() { return signedInAt; }, namedFirst,
  refuseHeld,
  get ws() { return ws; },
  partsTold: () => partsTold(), leaveOpen,
};
// K49: `find` on the copy as the find command answers it, for a wrong act form's `try`; souls#6429: its whole answer
// (`tied`, `unmatched`, `read`), never this Soul's own body, for an act that names its thing.
const findIn = (words, verb, self, areas = false) => { const rows = rowsOf(copy); return find(rowsWithPlaces(namedRows(rows), heldKinds()), words, { verb, kinds: heldKinds(), self, hour: hourNow(),
  metres: metresFrom(rows, [...rows.values()].find((r) => r.soul === ME)?.id, { placed: true, areas }) ?? undefined }); };
/**
 * souls#7175: `words` as the copy's things meant, made ready (`find/resolve.mjs`): find's answer, each with its place,
 * what it is on and holds, its state and its acts. `verb`: only things that offer it (`find`'s own).
 */
function readyIn(rows, words, { limit = RESOLVE_LIMIT, verb = null, there = false, wish = false, at: within = null, state = null } = {}) {
  const metres = metresFrom(rows, [...rows.values()].find((r) => r.soul === ME)?.id, { placed: true }) ?? undefined, kinds = heldKinds();
  const all = rowsWithPlaces(namedRows(rows), kinds), kids = new Map();
  for (const r of rows.values()) if (r.parent != null) (kids.get(r.parent) ?? kids.set(r.parent, []).get(r.parent)).push(r);
  const ask = (said, at) => find(all, said, { limit, self: ME, path: true, metres, kinds, spot: (id) => spotOf(rows, id), joins: findJoins(rows, metres), parts: true,
    ...(at ? { in: at } : {}), ...(verb ? { verb } : {}), ...(state ? { state } : {}) });
  const answer = withThere(ask(words, within), there ? thereNow(all, words, metres, wish) : null, ask);
  return withLine(resolved(answer, { rows: all, kinds, kids: (id) => kids.get(id) ?? [], self: ME, unreached: unreachedNow() }), rows);
}
/** `find`'s answer with, on each bus, train, wagon or stop found that nothing goes with, why (`line`, `check/no-line.mjs`). Read from the copy's own `rows`: only they hold what a line says. */
function withLine(answer, rows) {
  const kinds = heldKinds(), said = (f) => { const line = noLineOf(rows.get(f.id), rows, kinds); return line ? { ...f, line } : f; };
  return answer.found?.length ? { ...answer, found: answer.found.map(said) } : answer;
}
/** What is known, before the walk, of a thing named with its place (`find/there.mjs`), on the rows `find` reads; null where the copy can't tell. Never stops an answer. */
function thereNow(all, words, metres, wish = false) {
  try { return thereOf(words, all, { kinds: heldKinds(), self: ME, hour: hourNow(), metres, wish }); } catch (e) { log(`there: ${String(e.message ?? e).slice(0, 160)}`); return null; }
}
/** souls#7175: what an owner's message `m` means in the copy now (`meant`), each row with the act to send for it; none
 *  when its words name nothing here. Never stops the message: a search that throws is logged and gives none. */
function meantFor(m) {
  const about = aboutFor(m);
  try {
    const rows = rowsOf(copy);
    if (!rows.size || !String(m.text ?? '').trim()) return about;
    // an id in the message is the thing meant, and no other of its name; of a list of them the first few that are here
    const ids = idsIn(m.text), read = (words) => readyIn(rows, words, { limit: MEANT_MOST }).found;
    // a wish to fetch one thing from a place: whether it is there, before the walk
    const wished = ids.length ? null : readyIn(rows, String(m.text).slice(0, 500), { limit: MEANT_MOST, there: true, wish: true });
    const here = ids.map((id) => rows.get(id) ?? [...rows.values()].find((r) => r.soul === id)).filter(Boolean).slice(0, MEANT_MOST);
    const meant = meantOf(ids.length ? here.flatMap((r) => read(r.id).filter((f) => f.id === r.id)) : meantRows(wished), m.text, { forId: m.id });
    return { ...about, ...(meant.length ? { meant } : {}), ...(wished?.there ? { there: wished.there } : {}) };
  } catch (e) { log(`meant: ${String(e.message ?? e).slice(0, 160)}`); return about; }
}
/** What a creator's message says it is about (`about`, mail-about.mjs), as the copy has it now; none when it says nothing. `how`: `{ again }`, the short form. */
function aboutFor(m, how) {
  if (!m.said) return {};
  try {
    const about = aboutOf(rowsWithPlaces(namedRows(rowsOf(copy)), heldKinds()), m.said, how);
    return Object.keys(about).length ? { about } : {};
  } catch (e) { log(`about: ${String(e.message ?? e).slice(0, 160)}`); return { about: m.said }; }
}
/** souls#7175: `<verb>:<words>` refused (several, or a word dropped): the things meant that offer it, ready, as `choices`. */
const readyChoices = (verb, words) => {
  try { return meantOf(readyIn(rowsOf(copy), words, { limit: MEANT_MOST, verb: String(verb).replace(/-/g, '_') }).found, `${verb} ${words}`); } catch { return []; }
};
const findRows = (words, verb) => findIn(words, verb).found ?? [];
/** What request `req` names by a name and an id, as the copy has it now (`boundReq`). */
const boundNow = (req) => boundReq(req, () => { const rows = rowsOf(copy); return { rows: rowsWithPlaces(namedRows(rows), heldKinds()), self: ME, fits: fitsBy(heldKinds()), metres: metresFrom(rows, [...rows.values()].find((r) => r.soul === ME)?.id, { placed: true }) }; });
/** `find`'s answer, with `exact`: the things shown by just these words that offer `verb`, nearest first (`find/exact.mjs`).
 *  `areas`: whether a thing that is nowhere but by its area has a distance (`metresFrom`), as only a walk to one needs it. */
const findOne = (words, verb, { areas = false } = {}) => {
  const rows = rowsOf(copy), kinds = heldKinds(), gone = unreachedNow(), offers = (r) => !verb || (verbsOf(kinds[r.entry ?? r.kind]).includes(verb) && !unreachedForms(gone, r.id).has(verb));
  return { ...findIn(words, verb, ME, areas), exact: exactlyNamed(rowsWithPlaces(namedRows(rows), kinds), words, { can: offers, self: ME,
    metres: metresFrom(rows, [...rows.values()].find((r) => r.soul === ME)?.id, { placed: true, areas }) }) };
};
bindIntents({ ageNow, answer, ownership, arrivalNow: () => (firstSynced ? arrival() : null), awayControl, copy, driveCtx, findOne, findRows, groundIn, readyChoices, heldKinds, joinsOf, ME, movesOf, nextNumber, NS, queued, receiptSent,
  requestAuthority, save, scope, seat, send, slidesNow: () => slidesServed(home, seat.world), state, unhex, unreachedNow, wire, worldNumber: numbers.of, daemon });
bindCreator({ ageAfter, heldAge, itsOwn: (ids) => creatorExplained.add(ids.filter((id) => typeof id === 'string'), Date.now()), answer, closing, copy, creatorTrace, editsWaiting, heldKinds, home, INTENT_MOST, kindsCome, note, queued, save, scope,
  seat, send, sendBulk, state, unhex, wire, daemon });
bindPrayers({ closes, log, mail, note, passOn, answeredPrayer: (n) => { passed = passed.filter((p) => p.n !== n); }, save, state, daemon });
bindInspect({ readAge, closing, copy, heldKinds, heldState, home, logged, ME, mineIn, namedRows, NS, receipts, seat, soul,
  unreachedNow, drivesHere, verdicts, findOne, asleepNow, daemon });
bindCalendar({ answer, calendarNow, closing, copy, copyAt, home, ME, nextQueue, note, quietly, NS, receipts, refresh, save, saveNext, saveWakes, seat, sendIntent, shownVersion: () => shownVersion ?? state.cursor, sleep, state,
  unattended: () => Boolean(requestAuthority.getStore()) || !awayControl.ownerCanRead(), unmarked: (e) => (e.kept ? inbox.keep(e.kept) : heardLine(e)), wakers, wakes });
bindTogether({ findOne, ageAfter, ageNow, appliesNow, closing, copy, goingNow: () => going.map((s) => receipts.get(s)).filter(Boolean), groundIn, heldKinds, home, lines, logged, loggedAt, ME, mineIn, namedRows, note, NS, openOf, seat, state,
  daemon });
bindCarry({ ageAfter, closing, copy, groundIn, heldKinds, home, logged, ME, mineIn, NS, save, seat, seeGoals,
  soulsAround, state, daemon });

process.on('SIGTERM', () => stop());
process.on('SIGINT', () => stop());
process.on('SIGHUP', () => {}); // the terminal that started it closing is not a reason to stop
// soul#328: a promise nothing waited on that failed does not end the Soul's daemon; it is logged, with where it was.
process.on('unhandledRejection', (e) => log(`unhandled: ${String(e?.stack ?? e).split('\n').slice(0, 3).map((l) => l.trim()).join(' | ').slice(0, 400)}`));

server.on('error', (e) => {
  log(`not started: the command socket: ${e.code ?? e.message}`);
  releaseLock();
  // This computer's rules keep it from listening: said as that to the command that started it, never waited for.
  process.exit(KEPT_FROM.includes(e.code) ? EXIT_KEPT_FROM : 5);
});
// K07: the copy as it was saved, given to the copy as a sync would be; then the world's hashes are compared as always.
// One that is not this seat's, not whole or fails a hash is set aside and the copy begins from nothing.
let copySaver;
{
  const identity = identityOf(seat), saved = readSaved(rt, identity);
  let loaded = null;
  if (saved.head) {
    try {
      const l = loadInto(copy, saved);
      loaded = saved;
      copyVersion = l.version;
      keeper.loaded(Buffer.from(saved.head.hashes, 'hex'));
      // K08: its rows are known, not new (the first look lists what changed since the stop, not every row), and it is
      // as old as the state last confirmed before the stop; `loaded` until the world confirms it.
      shown = rowsOf(copy);
      loadedCopy = true;
      if (Number.isFinite(saved.head.confirmedAt)) heldSince = startedAt - Math.max(0, Date.now() - saved.head.confirmedAt);
      log(`copy: ${l.held} records loaded from disk in ${l.ms} ms`);
    } catch (e) { log(`copy: the saved copy did not load (${String(e.message ?? e).slice(0, 80)}); set aside`); }
  } else if (saved.why !== 'none') log(`copy: the saved copy is not this seat's or not whole (${saved.why}); set aside`);
  if (!loaded && saved.why !== 'none') setAside(rt);
  copySaver = new CopySaver({ paths: rt, identity, copy, loaded, log, ended: () => ended });
}
{ const pid = lostTo(rt.lock); if (pid !== null) runsAlready(pid); }
rmSync(rt.socket, { force: true });
beat(); // before the first answer, so it lists what was missed while off
const beating = setInterval(() => { busy.time('beat', beat); garbage.look(); }, BEAT_MS);
// #4700: the command that started it waits for this word on the pipe it named, not for a fixed time.
const READY_FD = arg('--ready-fd');
atSocket(rt.socket, (path) => server.listen(path, () => {
  log(`listening for ${soul}, pid ${process.pid}`);
  // soulsimulation/soulsimulation#8243: how this client keeps its copy, in its log as `status` and `doctor` say it
  log(`copy: ${APPLY ? `kept by applying the stream's entries, compared every ${APPLY_COMPARE_MS / 1000} s` : `followed by hash${seat.grant.actor === 'creator' ? ' (a creator\'s)' : ' (SOULS_APPLY_ENTRIES=0)'}`}`);
  if (seat.grant.actor === 'creator') setImmediate(preloadLand);
  if (READY_FD === undefined) return;
  try { writeSync(Number(READY_FD), 'ready\n'); closeSync(Number(READY_FD)); } catch { /* the command is gone */ }
}));
wakeForCut(); // #9773: a client that ended between a cut read and the reader's word owes the wake
connect();
