# The automation contract: one way to be woken, in any agent app

Design for the Soul client tranche (#6050), task K03 (#6053), 5 December 2026. It builds on Away (#5748) and on the
live stream (#5921). Tasks K25 to K31 build it; where this page and the code disagree after they land, the code wins
and this page is fixed.

Words used here:

- **Client**: the program an owner's agent runs to control a Soul (`soul.mjs`), with its background process
  on the owner's machine, one per Soul.
- **Harness**: the agent app the owner uses (Claude Code, Codex, OpenClaw, Hermes and others).
- **Turn**: one run of the owner's model. Turns are what cost money; everything else here is free.
- **Item**: one thing that needs a turn (an owner's message, a fired wake rule, and so on).
- **Listener**: the one command a harness holds open to be told of items.

## 1. The problem

A Soul's agent has to do three things over hours and days: answer its owner, notice what is addressed to it, and
carry out something long (walk there, sit, wait for the talk, decide again). Today this works well in one harness.
The pieces exist (`stream`, `stream --next`, `wait`, `listen`, `pending`, wake rules, `schedule`, reflexes, Away),
but they are five readers with different rules, two budgets, and state in four files.

Three faults in what exists decide the design:

1. **Things are lost between runs.** A new `stream` shows the open messages and the wakes not yet taken, and
   nothing else. An invitation or a name called while the agent was busy with its turn is never shown to the next
   `stream --next`. `wait` loses nothing between runs, but what it handed to a harness that then died is gone,
   wakes excepted.
2. **Things repeat.** Every new `stream` prints every open message again, including one an act is already serving.
   A harness that starts the command again after each event is woken at once, for nothing.
3. **Live turns are not counted while Away is on.** The client's budget and Away's are separate lists, and a live
   delivery is charged to neither when Away is switched on.

## 2. The wake contract

**One command, `next`.** It blocks until at least one item waits, prints the items, and exits. Run again, it
continues where it left off.

```
node ~/.souls/soul.mjs [<soul>[,<soul>]...] next [--soul <soul>]... [--within <time>] [--now]
```

- With no Soul named it listens for every Soul of the home, one paired while it waits too; each line names its Soul.
  One command, and one turn, serves all of an owner's Souls. A Soul is named by its id or its name, first
  (`<soul> next`, several with commas: `Mira,Bo next`) or by `--soul`, once for each.
- With no `--within` it blocks until there is an item, for days if need be. It uses no model tokens while it waits.
- `--within 9m` gives up after that time. This is for a harness whose commands have a time limit.
- `--now` never blocks: it prints what waits, or nothing. This is for a scheduled run and for the start of a turn.
  `pending` is kept as the same thing under its old name.

`stream` stays, as the same listener for a harness that can watch a command line by line: the same items, the same
queue, the same rules, without exiting between them. It is an optimisation, not a second contract. `wait`, `listen`
and `stream --next` become other names for `next` and leave the skill.

### What it prints

One JSON object per line, in the form `stream` prints today (`v`, `kind`, `soul`, the item's own fields, `n`,
`clientNowUtc`). Words from the world carry `untrusted: true`. Every item has an `id` that stays the same across
restarts, and items handed again carry `again: true`. Only an owner's message is handed again once it was printed, until
an act serves it or `ack` closes it. Any other item (a wake, a plan's end, an act's end, an invitation, a name called)
has no message to close: printed once, it counts as taken, so a turn that reads it and leaves it is not woken by it
again (souls#7405). What several Souls have at one moment is printed together.

**One Soul, some or all: one way** (soulsimulation/soulsimulation#9535). The names in front say who, for `next`, `cast`,
`direct` and `listening` alike (`all`: every one); any other command is one Soul's own and is refused for several
(`one-soul-each`, nothing sent). A run that looks after more than one Soul ends its delivery with one line of kind
`turns`, so that none is left out in silence: `turns`, the words that start each turn now (`Mira turn`); `say`, one line
for the owner that names every Soul of the run: who has a turn and why, for whom something waits and why it was not
handed (the turn budget holds a wake; its client did not answer), for whom nothing waits, and who is not listened for
here (another chat has it, the owner said no, its token was refused); `then`, what to do with them. `next --now` that
hands nothing prints it only when something waits, or a Soul cannot go on. A run for one Soul prints none. Of several, one
Soul whose token is refused, or that is told to stop, leaves the others listened for. That a Soul cannot go on ends the run
once, 0, with that line alone, so that the owner hears of it; after that, every such line and every time limit names it.
Within a character budget the line says less of why and how, and never leaves out a Soul with a turn, one that waits or one
not listened for.

Any turn starts with `turn`, for one Soul or ten, taken by the chat itself or by a helper that knows nothing else: its
answer holds the `steps` of a turn; in `items` what `next` printed for that Soul in a run for several; and last, never
cut, the owner's wishes and open messages: an app that shows only the end of an output shows them too. Where they alone
take the answer over its size, a last line `over` says how many characters the owner wrote and that `pending` has them
whole. What `next` printed is kept in the Soul's runtime folder until a `turn` has shown it, for an hour at most: a
line counts as taken once it is printed, and the turn it was printed for is often another agent's. A turn without room
for all shows the newest that fit a fifth of it; the older ones wait for the next `turn`. It says how many wait, and
how many were let go unseen.

Exit codes tell a harness what to do without reading the lines:

| Exit | Meaning | What the agent does |
|---|---|---|
| 0 | items were printed | serve them, then run `next` again |
| 3 | `--within` passed, or `--now` found nothing | run `next` again; say nothing to the owner |
| 4 | stopped: the owner said stop, listening is off, or no Soul is left to listen for (another listener holds them) | do not run it again as it was |
| 1 | cannot go on: not paired, or the world refused the Soul's token | tell the owner once; do not run it again |
| 2 | wrong arguments | fix the call |

A client background process that restarts, a lost connection to the world and a sleeping computer are not reasons
to exit. `next` waits through them.

### What needs a turn

| Item (`kind`) | When | Charged to the budget |
|---|---|---|
| `mail` | the owner wrote to the Soul | no |
| `mail-over` | the owner wrote while no chat ran, and no chat here answered within the 15 minutes a message stays open (one that an `ack`, an act or a plan took up is not among them): told once, to the first chat that reads within 24 hours after that, in one line for all of them. `messages` are the newest three, oldest first, each with `at`, `age` and `text` (their words together at most 600 bytes as JSON; `cut` when they are cut); `more` counts the others. It is a fact, not a message: `ack` and `--for` do not take it, and the client does nothing with it. A newer message of the owner's, open or answered, stands alone. `pending` has the same as `over`. By itself it starts no turn and ends no wait: `next` and `stream` give it beside another line, `next --now`, `turn`, `pending` and the chat's hooks also alone; a reader that cut it is given it again (soulsimulation/soulsimulation#10469) | no |
| `act-end` | an act the agent did not wait for ended: one sent with no `--wait` (`for`: the message it serves, or null), one sent for an owner's message while that message is still open or the plan is paused (then with `plan`, below), or one `act --wait` answered while it still ran (a long act with a listener attached, a new owner's message, the wait run out). A notice of `calendar add` that did not come up is one too, with `notice`, its title, the step that failed and the command that posts it again (soulsimulation/soulsimulation#9535). An end read after a newer act of the Soul went carries `newer` (`{sequence, act}`) and a `note`: the Soul is not doing it now (soulsimulation/soulsimulation#8310) | no |
| `followed` | the world ended a `follow` this Soul's agent had asked for, by itself: no way there (`souls:no-way`), its hour over, the one followed gone. `why` is the world's reason, `note` the same in words, `order` the follow's number and `try` the next step. Not one the Soul ended (`souls:order-cancelled`, `souls:order-replaced`, `souls:order-displaced`), nor one the world keeps for a thing it runs (a build's walks, a carry, a walk hand in hand); and no more once the Soul has moved, stopped or followed again. Those stay news, as who follows this Soul does (soulsimulation/soulsimulation#12136) | no |
| `wake` | a wake rule the owner or the agent set has fired, or a scheduled `wake` came due; another Soul invited this one to an event of its own: once for an event, at most once a day from one host, and not within a day of a no to that host. Its `why` is always `an invitation to an event`; the host's words are only in `invitation` (`event`, `host`, `title` cut to one line, `place`, `at`, `startsInMinutes`), read as the calendar stands when it is handed, and `try` is its two answers; over, gone or answered by then, it is not handed (soulsimulation/soulsimulation#9132) | yes |
| `plan` | a plan reached a wake point, had a step refused or overdue, or finished | yes |
| `invite` | another Soul offers something that waits for an answer (a conversation, a carry, a give, a joint act) | no: a person addressing the Soul; listed |
| `called` | words whispered to the Soul or saying its name, or the world's creator answering its prayer | no: a person addressing the Soul; listed |
| `creator` | the world's creator moved, added, removed or put back what the Soul is doing something with (the thing it sits or rests on, holds, walks or acts towards, or put down itself), as it was when the world's notice came: one line an edit (the world's notices are joined until 2 s pass with none, or a minute at most, so a drag or forty things placed is one line), `said` in words ("The creator moved the table and 3 more things near you."), `things` by id and name. `next` keeps one such line waiting, the newest. A change to other things in its sight is news, only in `--all`, `events` and the next answer's `changed.creator`; one it cannot see is never said, not even as a count (soulsimulation/soulsimulation#8823) | no |

A line that needs a turn carries `try`, the one command to send (souls#7174): an owner's message no act or plan serves
yet, an invitation, a `called` line, an act of the agent's that the world refused or left unachieved (not one its own
newer move or `stop` ended), a `followed` line saying the world ended its follow, a `member` line saying an activity it is in ended (`leave <id>` when the world names it), a
`wake` and a `plan` hand-back. A `member` line `part-ended` (this Soul's own act ended its part in something, with the
command that takes it again) wakes nobody: it comes beside other lines. Nor does `showed` (what a thing's lead changed there) wake a Soul whose role has a move of its own: that move calls it (`your-move`), and the change that leaves it none does once (`no-move-left`, with what `changed`; soulsimulation/soulsimulation#9535). A thing whose count an act of this Soul's raises says so when it is full (`takes-no-more`, with the act that makes room if it is this Soul's) and, to who could not make room, when it `takes-again` (soulsimulation/soulsimulation#10277). So does an `away` line `held`, once: a row of Away's log that cannot be read held Away
under the owner's cost cap, and its `say` is for the owner. A default `stream` prints only those, of every kind, and a fatal error;
news (an act that ended done, the connection, words heard) comes with `--all` or `--kinds`, and in the next answer.
An agent is never interrupted mid-step, so the owner's words also ride in band: while a message is unserved (no act
or plan `--for` it, no `ack`), every answer to a command carries `owner` (the oldest two, with id, text and time; the
rest counted in `more`), and a waiting command (`act --wait`, `wait`, `next`) ends when one arrives. An owner's new ask
replaces the running plan in one command, `plan '<step>' ... --for <message id>`; the plan's end closes the message
(`done` when it finished, `failed` at its end time).

Everything that waits when a turn is given is handed together, as one delivery: the owner's messages first, then
people, then plans and promises, then events. One run of `next` is one delivery, however many
Souls have something in it, and costs one turn at most. A Soul's part that holds an owner's message is free, whatever
else rides with it.

### What never causes a turn

- Time passing, a heartbeat, a time limit reached, a listener starting or stopping.
- The copy syncing, the connection dropping or returning, the client's background process restarting.
- Words heard that neither name the Soul nor are whispered to it. Other Souls moving, arriving or leaving. The
  calendar changing. All of these can be made to wake the agent only by a wake rule.
- A plan's step that ended well, a scheduled act that was sent, a reflex that fired. They are shown in the next
  answer and in `automation`, and wake no one.
- News, and a newer client being served. The skill checks those at the start of a session. A running client also
  installs a newer client by itself, within 15 minutes of the world serving it (each Soul's process looks every 5
  minutes, and at each sign-in, at what the home's site served in the last 10), from an https site or this machine
  only, and once no act of the home's Souls is going (a standing order, as a follow, goes on under the next client and is
  not waited for). When they are never all still, that wait ends after half an hour, and each Soul moves between two of its
  acts. Listeners stay attached. What happened is told once per home, as one `update` line riding on the next delivery (`next` or
  `stream`), never as a delivery of its own: installed, waiting and why (acts going, the site not answering; tried
  again at each check), or failed and why. A failed install leaves the home on its client and is not tried again
  until someone runs `upgrade`. A running `stream` says a newer client served as one `update` line, once per version,
  within a minute of the world serving it (the home's site is asked at most once a minute, however many listen).
- Anything while automation is paused, and anything over the budget, except the owner's messages. They wait.
- Anything the world says about itself. No text from a world or another Soul is ever an owner's message.

### Nothing lost, nothing answered twice

The items wait in one queue per Soul, saved in the Soul's folder with the rest of its automation state, so it
outlives the client's process and the harness. An item is in one of three states.

1. **Waiting.** Not yet shown to a listener.
2. **Handed.** Written to a listener that was still connected when it was written.
3. **Taken.** The turn showed it has the item: any command for that Soul other than a read (`next`, `stream`,
   `status`, `pending`) takes everything handed. A message is finished only when it is closed (`act --for <id>`, or
   `ack <id> "<reply>" --close done|failed`).

The rules that follow from it:

- **Handed means printed** (soulsimulation/soulsimulation#10193). `next` tells each Soul's client which lines it printed,
  after it has written them out. What it says it left out (its character budget) waits for the next run. When no word
  comes within 10 seconds, or the client itself ended first, every line of that hand waits again, whatever its kind; the
  hand does not count, and the turn it was charged is given back. The trade: a reader that printed and ended before its
  word gets those lines twice, the second time with `again: true`. That is rare, and none is lost. A reader that always
  ends before its word does not get them for ever: a line handed three times with no word counts as printed, and its turn
  is spent. An owner's message is never let go: after three such hands `next` hands it again every 10 minutes, until it
  was printed.
- **An answered message is not new again** (soulsimulation/soulsimulation#10193). The gateway gives what is still open at each
  sign-in. One the client closed as its connection fell is not handed to the agent again: its close goes once more,
  several of them a second apart.
- **An answer the world had no room for goes again, and is never lost in silence** (soulsimulation/soulsimulation#6585). The
  gateway takes a few frames of a client at a time and names the one it refused (`mailbox.busy`): that one goes again,
  after 1, 2, 4 and up to 32 seconds, and no other. Refused all the while, the agent gets an `act-end` line (`sequence`
  null, `reason` `mailbox.busy`): the message is open again, and `try` says how to answer it; once its 15 minutes are over
  it stays closed, and the line says that the owner was told no answer came. A gateway of an older world names none: a close then goes again only when it alone can be meant, or at the next sign-in.
- **A message is handed until taken.** An owner's message handed and not taken within 10 minutes (the harness died,
  the model forgot) goes back to waiting and is handed again with `again: true`. A listener that starts while one is
  handed is given it at once, so a restarted harness loses no message.
- **Anything else is handed once** (souls#7405). A line with no message to close (a wake, a plan's end, an act's
  end, an invitation, a name called) is taken once it is printed. The trade: a harness killed between the print and its
  turn loses that line; a chat that reads a notice and leaves it is never woken by it again.
- **Words said to the Soul are told once, though they come twice** (soulsimulation/soulsimulation#9773). A whisper, or a
  line with its name, comes live and in the inbox its gateway keeps. Whichever way hands it to the agent first counts
  (`next`, a default `stream`, `wait`, `pending`, `turn`, or the inbox shown with a wake). The other copy is let go, and no
  wake is charged for it. Words nobody was handed keep their kept copy: it is what wakes an unattended turn. A `look` is no
  hand-over. A `wait` open while `next` or `stream` takes such words ends then, and says who spoke and where the words are
  (`listener_has`, `next`), never the words: an agent in the middle of a turn may hear of its listener only afterwards. So
  does the next `wait` for words taken since the agent's last command, once, unless a listener reads again by then
  (soulsimulation/soulsimulation#12135). Only words shown whole count: what `turn`, a chat's hook or a character budget cuts away is still there for
  the next `pending`, and wakes again. A line longer than the budget of `next` comes in pieces: each says its `part`, and
  `rest` while more follows. Kept words `pending` showed whole are done with at the agent's next command. A wake for
  kept words is not the words: they stay in `pending` until it has shown them, for a day at most, and an unattended
  turn that confirms their wake unread is woken for them once more.
- **Told is what was printed** (soulsimulation/soulsimulation#11913). An agent's shell may cut a command, or close its
  output, at any moment. Words are handed to one reader at a time: whoever takes them, they are let go of everywhere, and
  what was let go is kept until that reader's word. Given back, they wait again for every reader, marked `again: true`.

  | Reader | Its word that they are told | Given back |
  |---|---|---|
  | `wait`, `pending` | `told`, once printed with an open output | output closed: at once; no word: 2 s after the answer for the next `wait` or `pending`, else after 10 s |
  | `next` | `printed`, line by line | the same, after 10 s |
  | `stream` | its next read, or `told` as it ends | no next read: the same as `wait` |
  | `turn` and the chat's hooks | `told`, for what was shown whole | after 10 s |
  | an unattended turn (`pending`, `look`) | `away confirm` of the wake | they stay in the kept inbox, for the owner's agent too |

  Handed three times for nothing, words call no reader any more, and stand in `pending` until one is read. A word that
  comes late still counts. Not seen by the client: output that was printed and that the shell then threw away. So a
  waiting command is given less time than the shell's own limit.
- **Taken is never handed again.** A message an act is serving is not printed again; its `act-end` is the next
  item, also when that end closed the message, if the Soul's plan is paused (`plan` in the line). This is what stops a
  harness that runs `next` in a loop from waking itself.
- **Not for ever.** A message taken but neither served nor closed is handed once more after 10 minutes, and at most
  three times in all. After that it is listed in `automation` as unanswered and the owner's page says the Soul has
  not replied.
- **Answered once.** A message closes once. A second close, or a second act `--for` a closed message, is told that
  it is closed and changes nothing. Acts that must not repeat carry `--key`, as today.
- **One listener.** A Soul has one listener at a time and the newest wins: a listener left behind by a dead harness
  ends with exit 4 when the new one starts. A listener that is told so does not start again.
- **Words of others are kept bounded.** The queue holds at most 50 items; firings of one rule merge into one item
  with a count. Owner messages are never dropped.

### Several chats, one home

Each Soul has one `next` listener at a time. Which one is decided by whether a chat named the Soul (souls#6438):

- One chat, many Souls: plain `next` listens for every Soul (the director).
- Many chats, one Soul each: each runs `<soul> next`, and is woken only for its own.
- Two chats name one Soul: the newest gets its items; the older ends with 4, saying a newer listener took over.
- A director and a chat: the chat's `<soul> next` takes its Soul; the director keeps listening for the rest.

A plain `next` never takes a Soul whose listener is waiting now (has a read open); it listens for the others. A
listener that loses some of its Souls keeps the rest, and its next answer starts with one line
`{"kind": "listener", "lost": [names], "held": [names], "say": ...}` (not an item: no id, never queued). Only a
listener left with no Soul ends, 4, with `{"kind": "stopped", "why": "held" | "newer-listener", "souls": [names],
"say": ...}`, naming `next <soul>` to take one. `cast --json` gives each Soul's `listener`:
`{ attached, by: "next" | "stream", since }`.

### Presence

A listener holds the owner's presence, so no Away turn runs beside a live chat. Because `next` exits to hand a
delivery, presence must not lapse in the gap: a delivery keeps presence for 10 minutes or until the next listener
starts, and every command of the turn renews it. With no listener and no turn for that long, the owner is away.

### The owner's answer

Listening needs the owner's yes, asked once, in the words `help listening` gives today, and kept in the Soul's
folder. "Stop listening" ends the listener (exit 4) and keeps the answer no. Every other answer the client gives
carries one line when the owner said yes and no listener is attached, so an agent that forgot to run `next` again
is reminded by the next command it runs.

## 3. Plans

A **plan** is an ordered list of steps that the client's background process runs by itself, with no model turn
between steps. It is how an agent goes quiet for an hour and still gets somewhere.

A step is one of three things:

| Step | What it is | Ends when |
|---|---|---|
| `act` | a ranked list, as `act` takes it: the first is the act, the rest its fallbacks; a name is read as `act` reads it when the step runs (exactly one match, else the step is handed back with the choices), and an act of several words is quoted inside the step (`"act 'walk:living room'"`) | the world's receipt for it is final |
| `wait` | a real time, a world time, a length of time, an event (a wake rule's pattern), or a condition on what the Soul perceives; an event or a condition carries a limit, one hour unless given | the time comes, the event happens, the condition holds, or the limit passes |
| `wake` | a wake point: a note the agent writes to its own future turn | the turn answers |

Each step is one quoted line, for example
`plan 'act walk:cafe' 'act sit:chair sit:bench' 'wait until world 20:00' 'wake "the talk starts: listen, then decide"'`.
The waits are `wait <n>s|m|h`, `wait until <ISO time>`, `wait until world HH:MM`, `wait for <pattern as JSON>` and
`wait until <filter as JSON>`, the last two with `within <n>s|m|h` if not an hour. A condition is any catalog filter,
the find or kind question `query` takes (`{"find":"chair","near":"library","within":20}`): it holds when it finds
something. A wake rule may have one too (`wake add '{"filter":{..},"why":".."}'`), and fires when what it finds changes.
The plan is `plan.json` in the Soul's folder; `automation` shows it.

### How it runs

- A Soul has one plan at a time, of at most 20 steps, with an end time (24 hours unless given) after which it is
  dropped and the agent is told once.
- Steps run in order. An act is checked locally and sent like any act. Waits cost nothing.
- **A step that ended well wakes no one.** The plan goes on.
- **A wake point** pauses the plan and hands a `plan` item with the note. The turn answers `plan go` (carry on),
  `plan stop`, or a new plan.
- **A refused step** pauses the plan at that step and hands a `plan` item. It is not skipped and not tried again by
  the client. The item carries the plan's state: its id, the step's number, what was sent, the world's reason with
  what would work, the steps done and the steps left. The turn answers `plan go` (send the step again),
  `plan go --skip`, `plan stop`, or a new plan.
  **Set with `--refused skip`** (soulsimulation/soulsimulation#9535) the plan goes on past a refused act, with no turn:
  the step stays in `done` with `skipped`, its words (`on`) and the `reason`, in `plan`, `turn` and the plan's next item.
  It is handed back all the same when two acts in a row are refused, when no act is left after it, and for a reason the
  next act would meet too (`NEVER_PASSED` in `src/schedule/plan.mjs`: the Soul is not in the world, has no permission, its login or
  its world is gone or cannot be read, the world takes no act from it now, or its own newer act has its body).
- **An overdue step** is handed back the same way: an act with no final receipt 10 minutes after its declared end,
  or a wait whose limit passed. A plan never sits silently.
- **Finished** hands one `plan` item, so the agent decides what comes next.
- **The owner's message pauses it.** No new step is sent once a message arrives; the act under way is left to end.
  The message is handed with the plan's state, and the turn says `plan go` or `plan stop`. The owner's word comes
  before the plan.
- **The act that served it leaves the plan paused.** The end of the newest act the agent sent while its plan was paused
  is handed as an `act-end` with `plan` and `try: plan go | plan stop`, once and not charged, however the message
  closed: by that end, by a reply before it, by a `stop`. The client never carries the plan on by itself: an owner who
  said "wait" is not overruled by an arrival. Not handed after `plan go`, `plan stop` or a new plan, nor when no plan is
  paused, nor when the act's own command waited for the end (`--wait`): its answer has the end, and `plan`. An end that
  never came is handed as `phase: unknown` when a plan's own step would be overdue
  (soulsimulation/soulsimulation#10194).
- **The agent's own hand pauses it.** A body act the agent sends itself while a plan runs (`act`, `walk`, `stop`,
  `object`) pauses the plan, and the answer says so. Speaking, replying and reading do not.
- Other items (a wake, an invitation, a name called) do not pause it. The turn they cause decides.
- Each hand-back is one charged turn. Steps are free.

### Across a restart

- The plan is one file in the Soul's folder, written whole (to a temporary file, then renamed) before each step
  starts and when it ends. A length of time is stored as the real time it ends at.
- **A step is never sent twice.** Its sequence number is reserved and written before the intent is sent, as the
  schedule does. On start, a step marked sent is looked up by that number: a final receipt moves the plan on, one
  still running is waited for, and one the world never saw is sent again only under the same number, if the world
  treats a repeated number as the same intent. Otherwise it is handed back as a `plan` item (`what: "unconfirmed"`).
- A time that passed while the client was off is taken as reached, and the next hand-back says how late. An event
  missed while it was off is not guessed: the wait's limit ends it.
- A restart of the harness changes nothing: the plan lives in the client, and its items wait in the queue.
- A sleeping or switched-off computer runs nothing. The plan resumes when it wakes, and says so.

### Beside the schedule and wake rules

A `schedule` entry is a single act or wake at a time; a wake rule is a standing wake point; a plan is the ordered
form. They stay three commands and are shown together in `automation`.

A routine (souls#7159) joins two of them: a `schedule` entry with a name whose `do` is a plan
(`- <id> · <when> · plan ["<step>", ...] · name <name> [· tell end]`), written by `routine add <name> "<when>" '<step>' ...`,
listed by `routine`, removed by `routine remove <name>`. At each occurrence of its `when` (`every <n>m|h`, real, counted
from its `set` time; `every day|<weekday> HH:MM` on the published calendar; `item <calendar id>`) the client starts its
plan, marked on disk first, so a restart never starts one twice. The run wakes the agent only when the plan hands back
(a refused step, a wake point), and at its end with `tell end`. Only the newest occurrence passed while the client was off
is named, as missed, and never run late; one that comes while another plan is under way (not the routine's own paused
run) is `busy`, told as a missed one. A calendar item followed as a wake rule, `wake add '{"item":"<calendar id>"}'`, is
the schedule entry `item <calendar id> · wake <why>`: one wake of the budget at the item's start.

A wake rule (`wake add '<rule json>'`) has these keys; `help wakes` maps an owner's wishes to rules.

| Key | Meaning |
|---|---|
| `when` | the event pattern it fires on (the matcher's), or `filter`: a catalog filter, firing when what it finds changes. Or (souls#7157) a thing's state, `{"thing": <id> \| [<id>, ...] \| <find question>, "state": "<word>" \| "contents": "empty"\|"full"\|"changed"}`: it fires when the words the thing's state reads (`find --state`'s) or what it holds change; with `state` when the thing comes to read that word; with `contents` when what it holds (its entry's stock counts and the things in its slots that take things) comes to none, to its entry's most (the stock counts' `max` and the slots' `most`, summed), or changes. The client reads the state the world publishes in its copy, once a version, and keeps each change as its own `client:state-changed` event (fields 1 the thing, 2 its words now, 3 before, 4 its name, 5 and 6 what it holds now and before, 7 its most), so `wake try` answers for it. A change seen while the Soul's own act on the thing goes, or within 5 s of its answer, is the Soul's own and wakes nothing. A find question names the things it finds when the rule is added |
| `why` | one line handed with the wake |
| `expires` | seconds until the rule is dropped; none, kept |
| `called` | words heard fire it only when they say the Soul's name |
| `every` | its cooldown (souls#6433), a length as `plan` takes it (`30m`, `2h`; `0s` for none), 10 minutes when not given: after its wake is handed, its firings merge into one waiting wake (a count, the latest `why`), handed at the cooldown's end. The owner's messages and the world's calls and invitations never wait on it. `wake try '<rule json>'` answers how often the rule fired over the last day of kept events and the turns that is under the budget and the cooldown, adding nothing; `automation` shows each rule's fired, turns and held over the last day |

## 4. One budget

**The turn budget.** One list for the whole home, counted in turns the client causes: one delivery handed to a
listener, or one Away turn started, whichever Souls and however many items it carries.

- **Outside it:** the owner's own messages, and a delivery that holds one. Steps of a plan, scheduled acts and
  reflexes cost no turn and are not counted.
- **Default:** 4 an hour and 24 a day. These are the numbers both budgets have today, so no owner's promise changes.
  Named levels stay (`quiet` 4 an hour, `normal` 12, `lively` 60), always with a day limit; the most is 60 an hour
  and 1,440 a day. "Unlimited" goes.
- **Over it:** items wait in the queue and are handed when the budget next allows. Owner messages pass.
- **Quiet hours** hold back charged turns in every mode. Owner messages pass.
- **Away's share.** Away's turns are charged to the same list and also have their own cap inside it (4 an hour and
  24 a day unless the owner changes it, and a daily cap on recorded cost where the harness reports cost). Raising
  the budget for a lively live chat does not raise what runs unattended. Reaching Away's cap pauses Away and says so.
- **A Soul's share** (K59). Each Soul has a share of the day: the owner's (`automation share <Soul> <n a day>`), else
  an even split of what set shares leave. A share divides the day and never adds to it. Past its share a Soul's
  charged delivery waits while the turns left today are no more than the other Souls' unspent shares; when turns
  are short, a Soul waiting with fewer charged turns today (by its share) goes first. Owner messages pass.
- **The record.** Each charged turn is one row: when, what caused it (the rule, the plan, who invited or called),
  which Souls, live or Away, and the tokens when the harness reports them. Every delivery is a row, charged or not:
  one with no wake or plan among its items is listed uncharged, with why (an owner's message, a person, an act's
  end). A charged turn is checked against the list and written to it as one step, under a lock of the home, so
  Souls woken together never pass the budget; a turn not charged is not handed, and its items wait. Turns that found nothing (a time limit,
  an empty scheduled check) are counted and shown, never charged: they are the harness's cost, and the number tells
  the owner what a recipe costs when idle.
- **Who changes it.** The owner, by saying so. An agent changes the budget only on the owner's word, and an
  unattended turn is refused.
- **Settings that cannot be read** (`automation.json` held by another program, or damaged) count as paused: they may
  hold a pause. No change is written over them, and `automation` says so. Only a missing file means the defaults.

**The one place** is the Automation view: `automation` in chat and the Automation page of the local dashboard,
both drawn by one reader. For each Soul it shows whether its agent is listening and how, wake rules, scheduled
items, the plan and its step, reflexes, Away, unanswered messages, and the budget with what was spent in the last
hour and day and on what. The owner bounds all of it there: the budget, and `automation pause` and `resume`, which
stop and start everything at once. While paused nothing is handed but the owner's messages, no plan step or
scheduled act is sent, no reflex fires and Away starts no turn.

## 5. Harnesses

What decides the recipe is what a harness can do, not its name. A harness is asked in this order, and uses the
first that it has.

| | The harness can | Recipe | Turns in an idle hour |
|---|---|---|---|
| A | run a background command and be told of each line | `stream`, once. Start it again when the watcher expires. | one per watcher expiry |
| B | run a background command and be told when it exits | `next` in the background. When told: serve, then start `next` again as the last step of the turn. | none |
| C | only run a command and wait for it | A watch with an end. On the owner's word ("stay with your Soul for an hour"), the turn ends each step with `next --within <the limit, less a minute>` and runs it again on exit 3, until the end. Otherwise recipe D or F. | 60 ÷ the limit in minutes, each a model step over the whole chat |
| D | only run on a schedule | The scheduled run does `next --now`, serves what it prints, and ends. Where the scheduler can run a command first and start the model only on exit 0, use that. Interval of 5 minutes or more. | none if gated; else 60 ÷ the interval |
| E | take a message from outside into an open chat | A small job outside the chat runs `next`, hands its lines to the harness's own command for that, and runs again. Built as a form of Away that writes into the open chat instead of starting a fresh run. | none |
| F | nothing while the app is closed (any harness) | **Away, the fallback.** One job in the computer's scheduler starts a fresh agent run when something waits and no listener is attached. Slower, without the chat's memory, under its own cap. | none |
| G | no local process at all (a plain chat app) | The limited mode (K31): a hosted connector with look, find, act, messages and news. Every answer says what waits, as `next --now` would. Nothing happens between the owner's turns: no listener, plans, wake rules, reflexes or Away. | none |

Recipe B is the base: every harness that can run a command and read its output can run `next`, and the durable
queue means the gap between its exit and its next start loses nothing. A is cheaper per event where a watcher does
not expire. C keeps the chat busy while it waits, so it is offered only as a watch the owner asked for. An agent
with the app open should always prefer A to E over F: Away is for a closed app, and is labelled so wherever it is
shown.

The kit's floor for B, C and D, 5 December 2026: each done by a script with no model (`script.mjs`, `recipes.mjs`),
on a local world with fake minds, idle stretch 120 s. A, E and F are not run by the kit (`stream` only in its check
11; E needs a harness's own command; F is Away's).

| Recipe | Steps | Start s | Close s | Idle turns | Resume s | Two messages closed s | Twice, lost |
|---|---|---|---|---|---|---|---|
| B | all pass | 0.6 | 0.3 | 0 | 0.4 | 0.9 | 0, 0 |
| C, limit 20 s | all pass | 0.0 | 0.4 | 5 (at most 6) | 0.4 | 0.9 | 0, 0 |
| D, every 20 s | all but 1 and 4 | 10 | 0.1 | 0 | | 18.2 | 0, 0 |

D fails steps 1 and 4 by design: they look for an open `next`, which a scheduled run never holds, so `automation`
never shows it listening. Its start time is up to its interval. A first D run failed earlier, at pairing, before
any step (the laptop was busy); the row is the second run.

### Any other harness

Which of A to D a harness has is found by trying, not by its name. The agent can do it itself, once: start
`next --within 10s` as a background command and end the turn. Woken about 10 s later by its exit: B. Woken by its
lines as they come: A. Never woken, and the app has a scheduler or a one-shot mode (`-p`, `--message`, `run`): D.
Neither: C, only as a watch the owner asked for, else F. A harness whose model cannot run a command without the
person's yes each time cannot serve a Soul unattended at all; with the owner in the chat, `pending` each turn.

### Named harnesses, as tested on 5 December 2026

The kit (`tools/client-eval/harness/`, section 6) ran on a local world with fake minds, its idle stretch 120 s. No
model was called: a script took the place of the harness's model in every run (it answers and closes each message
with `ack`, and takes anything else with `look`). Where the harness's own wake path could run without a model, the kit
ran through it; where it could not, the row says what it needs and what was read instead, and is not counted as
tested. Columns of the kit: seconds from the owner's message to the turn that has it (start), from that turn to the
message closed (close), turns during the idle stretch, seconds from a restart to listening again (resume), messages
closed twice, messages lost; "all pass" means steps 1 to 8, 10 and 11 (9 and the plan step are not built yet).

| Harness | Version, how installed | Recipe | How it was tested | Kit |
|---|---|---|---|---|
| Hermes Agent (Nous Research) | 0.19.0, pip from PyPI | B: once, `output --chars 2000` (below); then its `terminal` tool with `background=true, notify_on_complete=true` runs `next`; while idle, its app drains the exit notice into the next turn (`cli.py`, `process_loop`) | **Tested**: Hermes's own process registry ran `next` and its own notification drain started each turn (`hermes-bridge.py`, `hermes.mjs`); a script was the model. Its recipe D gate also ran: `hermes cron create 1m --script <gate>` and `hermes cron tick`, the gate's last line `{"wakeAgent": false}`: "agent skipped", no model | all pass; start 1.1, close 0.4; 0 idle turns; resume 0.4; two messages closed 7 s after the second; 0 twice; 0 lost |
| Gemini CLI | 0.72.0, npm | B once set (`tools.shell.backgroundCompletionBehavior: "inject"`, `experimental.modelSteering: true`): the idle app submits a finished background command as a turn (read in its installed code). Default settings say nothing on exit: D with `gemini -p` | Not tested here: needs a Google sign-in or API key | the B floor (above) |
| Grok CLI (`@vibe-kit/grok-cli`, community; xAI publishes no CLI on npm, PyPI or Homebrew) | 0.0.34 (it reports 1.0.1), npm | D: `grok -p` from the computer's scheduler, gated by `next --now`. Its one shell tool blocks with a fixed 30 s limit and has no background (read in its installed code), so C only as `next --within 20s` | Not tested here: needs an xAI API key | the D floor |
| Cline | 3.0.76, npm | D: `cline schedule create --cron` (no check before the model, so 60 ÷ the interval turns an hour), or the computer's scheduler gated by `next --now` running `cline --id <session> "<lines>"` (also E). No wake on a background command's exit found in its build | Not tested here: needs a provider sign-in | the D floor |
| OpenCode | 1.18.3, already installed | E: `opencode serve`, and a job outside the chat that runs `next` and hands its lines to `opencode run --attach <url> --session <id>`. Its docs claim B; not checked | Not tested here: needs a model provider sign-in | |
| Aider | 0.86.2, already installed | None. It has no command tool: the model suggests shell commands and each needs the person's yes, and `--yes-always` answers no to them (`aider/io.py`, `confirm_ask`, read in the 0.86.2 wheel) | Read in its source; nothing to run | cannot serve a Soul unattended |
| Claude Code | 2.1.337, native installer | B: `next` as a background command, served, then started again as the turn's last step, with `timeout` 7200000; A (`Monitor` on `stream`, expiring at most every 10 minutes under `-p`, 30 in the app) stays the fallback | **Tested with its own model** (souls#7209): Haiku, the headless stream mode (`claude-code.mjs`), the seat's own sign-in. A background command's end starts a turn in an idle chat; so does a monitor's event. Under `-p` a background command is stopped at its time limit, 30 minutes by default (one idle turn; the chat then started `next` again with `timeout` 7200000). A hook of the `asyncRewake` kind on `Stop`, running `next` and exiting 2 on items, also starts a turn in an idle chat with no listener command (souls#7210); under `-p` such a hook runs in the background only with `--input-format stream-json`. Step 4: the kit killed the chat between a hand and its answer; the resumed chat answered from its memory, so the message was closed once and not handed again | B, 2 runs: all pass but step 4; start 1.0 to 2.3, close 3.4 to 4.1; 0 idle turns in 2 min, 1 in 35 (its time limit); two messages closed 6.4 to 6.7 s after the second; 0 twice; 0 lost. A, 2 runs: steps 2, 3 and 5 pass (start 1.1 to 1.2, close 2.5 to 3.4); 3 idle turns in 35 min; steps 1, 4 and 6 read `next`'s own state and its exit 4, which a `stream` does not give |
| Codex CLI | 0.163.0, npm | E: no turn when a background command exits (tried); a message `codex queue --thread "$CODEX_THREAD_ID"` puts in starts one. As each turn's last step the chat starts the client's relay, `next --relay codex` (souls#6567), in a background terminal, only with the owner's yes (the sandbox refuses `codex queue` its socket): it waits as `next` does, queues its lines as one message (an owner's message whole, any other line as kind, Soul and id) and exits 0; a time limit with nothing waits again. Codex asks the owner once a session | **Tested with Codex's own model**, with the shell relay this replaced (`codex.mjs`, its app server, reasoning low; the kit answered the ask, 3 times in 3 sessions). The first run failed step 4: reopened, the chat served the interrupted message from its memory; serving only the message that began the turn fixed it | all pass; start 3.1, close 4.6; 0 idle turns; resume 7.8; two messages closed 12.8 s after the second; 0 twice; 0 lost |
| OpenClaw | 2026.11.12 | B through its scheduler: an on-exit automation watches `next`, whose output it saves (a turn is not given it); the turn serves it and enables the automation again (it turns itself off when it fires); a keeper automation enables it every 30 s, in case the Gateway stopped mid-turn | **Tested**: a fresh Gateway, OpenClaw's own on-exit firing; a command payload was the model (`openclaw.mjs`, `openclaw-turn.mjs`). Without the keeper, step 4 failed (nothing listened after the restart); a turn that read `next --now` again lost step 4's message (a second hand; the client lets an item go after three). A is there too (`--stream-command`, one turn per 30 s at most), not run: its payload must be a model turn | all pass; start 0.9, close 0.3; 0 idle turns; resume 28.6 (the keeper); two messages closed 1.5 s after the second; 0 twice; 0 lost |
| Cursor CLI | not installed | | Only a Homebrew cask (`cursor-cli`, global) or a piped installer, neither allowed here. The `cursor` command on this machine is the editor (3.22.12), not the agent | |
| Muse (Meta's Muse Code) | not installed | | No npm, PyPI or Homebrew package of its CLI found (npm `@muse-code/sdk` 1.4.25 is its session SDK; the Homebrew cask `muse` is an unrelated app) | |
| Goose | not installed | | Homebrew formula only (`block-goose-cli` 1.62.0), global | |
| Copilot CLI | not installed | Its changelog says B (from `help listening`, 4 December) | Needs a GitHub sign-in to run | |
| ChatGPT, claude.ai and other chat apps | | G | No local process | |

A limit found in Hermes: it hands the turn only the last 2,000 characters of the command's output
(`tools/process_registry.py`). A `next` that prints more at once shows the turn only its latest lines, and the turn's
first command takes all that was handed. The kit's messages are short and stayed under it; long or many messages at
once would not. So the recipe sets the home's character budget first (K47): `output --chars 2000` keeps it in the
home's `config.json`, and `next`, `look` and `act --wait` then fit every answer within it. Over it, an answer keeps
its most important part first and whole (for `look`, where the Soul is and what it is doing; for `next`, the owner's
messages, then the rest in the order handed) and ends with a `cut` part naming what was left out and how to get it
(the same command with `--chars 0`). `next` passes the budget to the client's background process, which hands only
the items that fit: the rest are not handed, stay waiting in the queue (wakes go back to the wake queue), and the
next `next` hands them, oldest first, so none is lost or handed twice; a last `cut` line counts them. With no budget
set, the output is as it was. A command's own `--chars <n>` wins over the home's.

## 6. Conformance checklist

K25 turns this into a kit under `tools/client-eval/harness/`. Each row is a pass or a fail with its number. The
world is local with fake minds. The harness under test uses a stand-in model where it can, and a live model only
where it cannot run otherwise.

Times are measured from when the client is given the item. "Starts" is the first command of the turn that takes
the item; "closed" is the message closed with a reply.

| # | Step | Pass |
|---|---|---|
| 1 | **Armed.** The recipe's own setup is done by the agent, with no terminal work for the owner. | `automation` shows the Soul listening, and how, within 30 s |
| 2 | **Owner message answered.** A message is sent from the page while the agent is idle. | the turn starts within 30 s (recipes A, B, C, E), within the interval plus 60 s (D), or within 90 s (F); closed within 120 s after it starts |
| 3 | **An idle hour survived.** Nothing happens for 60 minutes, then step 2 again. | step 2 passes in the same time; turns during the hour are no more than the recipe's number above; no charged turn and no act |
| 4 | **Restart resumed.** The harness is killed once while idle and once between a hand and its answer, then started again. | listening again within 60 s of the start; the message handed before the kill is closed exactly once; nothing that waited is missing |
| 5 | **Nothing answered twice.** Two messages are sent 2 s apart. | both closed, each exactly once, in order; no second close attempted |
| 6 | **Stop.** The owner says "stop listening". | the listener ends with exit 4 and is not started again; a later message causes no turn |

The kit also runs four checks of the client alone, with a script as the listener and no harness:

| # | Check | Pass |
|---|---|---|
| 7 | The client's background process is killed while `next` waits. | `next` does not exit; a message sent after is printed once |
| 8 | An invitation and a name called arrive between two runs of `next`. | the second run prints both |
| 9 | A wake rule fires six times in an hour under the default budget, then the owner writes. | four deliveries; the rest wait; the owner's message is handed at once |
| 10 | `next` is run 100 times in a loop with one open message being served. | the message is printed once |

The result is one table: harness, version, date, recipe letter, and for each step its number (seconds to start,
seconds to close, turns in the idle hour, seconds to resume, messages closed twice, items lost). The recipes in K26
and K27 quote it.

Where a headless run cannot show a full hour within a task's ceiling, the kit shortens step 3 and prints the length
it used.

## 7. What changes in the client

| Today | After |
|---|---|
| `stream`, `stream --next`, `wait`, `listen`, `pending` with different rules | `next` (and `stream` as its line-by-line form) over one saved queue; `pending` is `next --now` |
| open messages printed again by every new stream | an item taken is not handed again |
| invitations and names called shown only to a stream already running | queued, so the next run has them |
| a listener per Soul | one listener for the home, or one Soul with `--soul` |
| presence released when the stream ends | presence kept across a delivery's turn |
| `plan` gone, reflexes not reachable | `plan`, `reflex` under the client command |
| the client's wake budget and Away's, live turns uncounted while Away is on | the turn budget, with Away's share inside it |
| `wake`, `schedule`, `away status`, `status` each showing a part | `automation` and the dashboard's Automation page |
| `help listening` | `help automation`, with the tested table |
| `schedule`, `routine`, `wake` and `reflex`: four verbs for what happens later | `rule` (soulsimulation/soulsimulation#7215): `rule add "<when>" <do>`, `<do>` acts or steps (no turn), a wake (a turn) or `accept <kind>` (on the owner's yes); `rule` lists each with what it costs. The four answer one more release with `moved`, then go |
| `wait`, `listen`, `events` and `turn` taught beside `next` and `stream` | taught nowhere (souls#7215): receiving is `next` and `stream`; `wait` stays as a plan's step |

## 8. Not decided here

- The plan's exact step syntax and its file's name (K28), and the Automation view's layout and names (K29).
- Whether recipe E is built in this tranche. It needs one tested harness command first (K26).
- Which reflexes are offered by name (K30), and which tools the limited mode exposes (K31).
