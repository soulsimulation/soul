// K25 (#6076): the queue `next` reads (v2/docs/automation-contract.md section 2). Each item that needs a model turn
// (an owner's message, an act's end for an open one, its follow ended by the world, an activity this Soul is in ended, an invitation, a name called) waits here, saved with the Soul's
// automation state, so nothing is lost between two runs of `next` or across a restart of the client's background
// process. An item is waiting, handed (written to a listener) or taken (a command of the turn showed it has it):
//
// - a line with no message to close (an act's end, an invitation, a name called, a member line) is handed once: it
//   counts as taken when handed, and no later read or new listener is given it again (souls#7405: a chat that read
//   a notice and left it was handed it back at once by each `next`, 218 times in eight minutes);
// - a reader that says what it printed (`next`, soulsimulation/soulsimulation#10193): what it was handed is marked `unprinted`
//   until its word comes (`printed`). What it did not print waits again, whatever its kind, and that hand is not
//   counted; when no word came at all (the reader died) it may have been read, so the line says `again: true`. So an
//   item is rarely read twice. Handed three times with no word, a line that is no message counts as printed, and a
//   message is handed again HAND_AGAIN_MS later (`holdBack`);
// - a message is handed until taken: it goes back to waiting after HAND_AGAIN_MS, and a listener that starts while
//   it is handed is given it at once, with `again: true`;
// - taken is not handed again: a message an act serves is not printed again (its `act-end` is the next item); one
//   taken and neither served nor closed is handed once more after HAND_AGAIN_MS;
// - one message, one reader: `stream` claims a message from this queue before it prints it, so a harness that runs
//   `stream` and `next` both is handed it once;
// - not for ever: an item handed HANDS_MOST times and never taken is let go (a message is left to `automation`);
// - coalesced: words said where this Soul is gathered (souls#8006) wait GATHERING_WAKE_MS after the first of them, and
//   go together, or with anything else handed sooner;
// - the line that tells of owner's messages let go (mail-over.mjs) wakes nobody: it goes with anything else handed, or to a
//   reader that takes everything (`all`), and one that may cut it (`keepOver`) has it again until it showed it whole;
// - bounded: at most MOST items; the oldest words of others go first, the owner's messages never.
//
// Wakes are not here: the wake budget (../wake/wake.mjs) keeps its own handed and taken, and `next` asks it beside.

import { pickLines, pieceOf } from '../cli/fit.mjs';
import { DECIDE } from './errand.mjs';

export const HAND_AGAIN_MS = 600_000, HANDS_MOST = 3, MOST = 50;
/** souls#8006: how long a line said in a gathering this Soul is in waits for more before it wakes a listener: at most
 *  one such wake per listener in this time, and the turn it wakes is handed every line said since. */
export const GATHERING_WAKE_MS = 3000;
/** The order a delivery is handed in: the owner first, then people, then events; words said where this Soul is
 *  gathered last. */
const ORDER = ['mail', 'mail-over', 'act-end', 'followed', 'member', 'creator', 'invite', 'called', 'heard'];
/** The kinds that are news without their `try`, and wait here only with it. */
const WITH_TRY = new Set(['followed', 'member', 'creator', 'heard']);
/** souls#8006: a line said in a gathering this Soul is in (`heard` with its `try`); #8306: and the end of one whose time
 *  is up (`over`), which waits as long for the world to let this Soul out. */
export const waitsAWhile = (l) => l.kind === 'heard' || l.over === true;
/** soulsimulation#9110: a line that says this Soul holds nothing yet of the part its crew holds, and where to stand. */
export const outOfReach = (l) => l.kind === 'member' && l.what === 'hold-out-of-reach';

/** soulsimulation#9215: for `drop`, whether a line is a `your turn` that is over (this Soul moved, or left): `held`, the
 *  things whose turn it holds now. */
export const turnOver = (held) => (l) => l.what === 'your-turn' && !held.has(l.activity);
/** soulsimulation#9249: for `drop`, whether a line (or an event kept for `wait`) says `your move` of a move that is open no
 *  more: done, by this Soul or another, or shut. `open`: the moves open to it now (`movesHeld`: id → [form]). */
export const moveOver = (open) => (l) => {
  if (l.what !== 'your-move') return false;
  const id = l.activity ?? l.thing, said = l.try ?? l.command ?? '', form = (l.moves ?? []).find((f) => said.includes(`act ${f}:${id}`));
  return !(form ? open.get(id)?.includes(form) : open.has(id));
};
const gathered = (i) => waitsAWhile(i.line);

export class NextQueue {
  /** `saved`: a former `snapshot()`, or nothing. */
  constructor(saved = null) {
    this.items = Array.isArray(saved?.items) ? saved.items.filter((i) => i && typeof i.id === 'string' && i.line) : [];
    this.unhand(this.items.filter((i) => i.unprinted).map((i) => i.id), { again: true }); // this process ended before the reader's word
    this.n = Number.isSafeInteger(saved?.n) ? saved.n : 0;
  }
  snapshot() { return { items: this.items, n: this.n }; }

  /** Queues a line (a `stream` line: mail, act-end, invite, called; a member line only with its `try`, an activity this
   *  Soul is in ended, souls#7209; so a `followed` one, its follow ended by the world, soulsimulation#12136). A message already here (any state) is not added again: the world gives open
   *  messages again at each sign-in. `said`: for words said to this Soul, which line they are ({key, at, sequence},
   *  soulsimulation#9773); kept beside the line, not in it. Returns whether it was added. */
  add(line, now = Date.now(), said = null) {
    if (!ORDER.includes(line?.kind) || (WITH_TRY.has(line.kind) && line.try === undefined)) return false;
    const id = line.kind === 'mail' ? line.id : `${line.kind}-${++this.n}`;
    if (this.items.some((i) => i.id === id)) return false;
    // soulsimulation#8823: one creator line waits at most; a newer one takes its place (a creator's edits cost one turn).
    if (line.kind === 'creator') this.items = this.items.filter((i) => !(i.kind === 'creator' && i.state === 'waiting'));
    // soulsimulation#9110: where to stand to hold what a crew holds is said as it is now: the crew's next one, or its end,
    // takes the place of one that waits.
    if (outOfReach(line) || (line.kind === 'member' && line.what === 'ended')) this.drop((l) => outOfReach(l) && l.activity === line.activity);
    const { n: _n, replay: _r, ...rest } = line;
    this.items.push({ id, kind: line.kind, line: rest, state: 'waiting', at: now, hands: 0, ...(said ? { said } : {}) });
    while (this.items.length > MOST) {
      const k = this.items.findIndex((i) => i.kind !== 'mail' && i.kind !== 'mail-over');
      if (k < 0) break;
      this.items.splice(k, 1);
    }
    return true;
  }

  /** Lets go of each waiting line `gone(line)` says is over; an owner's message never. Returns how many. */
  drop(gone) {
    const before = this.items.length;
    this.items = this.items.filter((i) => i.kind === 'mail' || i.state !== 'waiting' || !gone(i.line));
    return before - this.items.length;
  }

  /** soulsimulation#9773: which lines said to this Soul the items `qids` are, just handed: `[qid, said]`. */
  saidIn(qids) { return this.items.filter((i) => i.said && qids.includes(i.id)).map((i) => [i.id, i.said]); }

  /** Whether a line said to this Soul with this `key` waits here, or was handed and not taken. */
  hasSaid(key) { return this.items.some((i) => i.said?.key === key); }

  /** soulsimulation#9773: of the line `id` a reader was handed only the start: the `rest` waits, as its part `part`. */
  keepRest(id, rest, part) {
    const i = this.items.find((x) => x.id === id);
    if (i?.unprinted) { i.rest = { words: rest, part }; return; } // once its start is printed (`printed`): until then nobody is given the rest
    this.unhand([id]);
    if (i) i.line = { ...i.line, words: rest, part };
  }

  /** soulsimulation#9773: the waiting line `said.sequence`, or the first of `key`, was handed another way: it goes. Returns it. */
  dropSaid(which) { return this.takeSaid(which)?.said ?? null; }
  /** The same, as the queue has it: `putBack` puts it in again (soulsimulation#11913). */
  takeSaid({ sequence = null, key = null }) {
    const k = this.items.findIndex((i) => i.state === 'waiting' && i.said && (sequence !== null ? i.said.sequence === sequence : i.said.key === key));
    return k < 0 ? null : this.items.splice(k, 1)[0];
  }
  /** Taken by a reader nobody read: it waits again, where it was, and says that the agent may know it. */
  putBack(items) { this.items.unshift(...items.filter((x) => !this.items.some((i) => i.id === x.id)).map((i) => ({ ...i, maybe: true }))); }

  /** Whether anything would be handed now (`start`: a new listener, which is given what was handed and not taken). */
  ready(now = Date.now(), opts = {}) { this.#expire(now); return this.#dueNow(now, opts).length > 0; }

  /** souls#8006: when the lines said in a gathering that wait now wake a listener by themselves (GATHERING_WAKE_MS
   *  after the first of them), or null when none waits. */
  wakeAt(now = Date.now()) {
    this.#expire(now);
    const first = this.items.find((i) => gathered(i) && i.state === 'waiting');
    return first ? first.at + GATHERING_WAKE_MS : null;
  }

  /**
   * Hands what is due, in delivery order, and marks it handed. Options: `start` (a new listener of reader `via`: what
   * was handed to the same reader and not taken is due again at once), `via` ('next' or 'stream': the two readers of
   * this queue, so a message one handed is not handed by the other until it is due again), `open(id)` (a message is
   * still open here; one the world has not given this process yet is kept back, not dropped) and `serving(id)` (an act
   * serves the message). `beside`: only what wakes nobody by itself, for a reader handed something that is not in this
   * queue. Each line carries the queue's id for it in `qid` (#8472: its own `item`, a calendar line's, is left as it was) and, when handed before, `again: true`.
   */
  hand(now = Date.now(), opts = {}) {
    this.#expire(now);
    const due = this.#dueNow(now, opts);
    for (const i of due) if (!(opts.keepOver && i.kind === 'mail-over')) { this.#handed(i, now, opts.via); if (opts.unprinted) i.unprinted = true; }
    return due.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))
      .map((i) => ({ ...i.line, qid: i.id, ...(i.hands > 1 || i.maybe ? { again: true } : {}) }));
  }

  /** Whether reader `via` may print the owner's message `id` now (and it is marked handed if so): a message is
   *  printed once, by one reader, until it is due again. One the queue does not hold is printed while it is open (a
   *  closed one left the queue, and is never printed again). */
  claim(id, now = Date.now(), opts = {}) {
    this.#expire(now);
    const i = this.items.find((x) => x.id === id);
    if (!i) return opts.open ? opts.open(id) : true;
    if (!this.#due(i, now, opts)) return false;
    this.#handed(i, now, opts.via);
    return true;
  }

  /** The waiting messages `ids` are not due before `until`: their readers never said that they printed them. */
  holdBack(ids, until) { for (const i of this.items) if (ids.includes(i.id) && i.state === 'waiting') i.notBefore = until; }
  /** When the next message held back is due again, or null. One whose time is past is due, or not open here: no wait ends by it. */
  heldUntil(now = Date.now()) { const t = this.items.filter((i) => i.state === 'waiting' && i.notBefore > now).map((i) => i.notBefore); return t.length ? Math.min(...t) : null; }

  #handed(i, now, via = 'next') { Object.assign(i, { state: 'handed', handedAt: now, via }); delete i.notBefore; i.hands++; }

  /** Handed its last time and never taken, after ten minutes: words of others go; a message stays out of `next` (left
   *  to `automation`), not dropped, so a sign-in that gives it again does not queue it anew. */
  #expire(now) {
    for (const i of this.items) if (i.state === 'handed' && !i.unprinted && i.hands >= HANDS_MOST && now - i.handedAt >= HAND_AGAIN_MS) Object.assign(i, { state: 'taken', left: true });
    // souls#7405: a line with no message to close was taken when a read handed it (a read that cut it to fit put it
    // back to waiting before this runs again).
    this.items = this.items.filter((i) => i.kind === 'mail' || i.state === 'waiting' || i.unprinted);
  }

  /** The reader printed the lines `ids`: they are handed now, and those of `had`, which a turn acted on already, taken. */
  printed(ids, had = [], now = Date.now()) {
    for (const i of this.items) if (ids.includes(i.id)) {
      const { rest } = i;
      delete i.unprinted;
      if (had.includes(i.id)) Object.assign(i, { state: 'taken', takenAt: now });
      else if (rest) { this.unhand([i.id]); i.line = { ...i.line, ...rest }; } // its start was printed: the rest waits
    }
  }

  /** What is due now. souls#8006: lines said in a gathering are coalesced: they wait until GATHERING_WAKE_MS after the
   *  first of them (`wakeAt`), or until anything else is handed (`all`: a turn's read takes everything), and then go
   *  all together, so a listener is woken by them at most once in that time and its turn sees every line since. */
  #dueNow(now, opts = {}) {
    const due = this.items.filter((i) => this.#due(i, now, opts));
    const at = this.wakeAt(now);
    if (opts.beside) return due.filter((i) => i.kind === 'mail-over');
    return opts.all || (at !== null && now >= at) || due.some((i) => !gathered(i) && i.kind !== 'mail-over') ? due : [];
  }

  #due(i, now, { start = false, via = 'next', open = () => true, serving = () => false } = {}) {
    if ((i.kind === 'mail' && !open(i.id)) || i.hands >= HANDS_MOST || i.unprinted) return false;
    if (i.state === 'waiting') return !(i.notBefore > now);
    const ten = now - (i.state === 'handed' ? i.handedAt : i.takenAt ?? now) >= HAND_AGAIN_MS;
    if (i.state === 'handed') return i.kind === 'mail' && (ten || (start && (i.via ?? 'next') === via));
    // Taken, neither served nor closed: handed once more after ten minutes, at most HANDS_MOST times in all.
    return i.kind === 'mail' && !i.left && !serving(i.id) && ten;
  }

  /** K47 (#6181): items handed and left out of what the reader prints (its character budget) wait again, as if never
   *  handed: the next read hands them, in delivery order. `again`: the reader may have had them. Returns how many. */
  unhand(ids, { again = false } = {}) {
    let k = 0;
    for (const i of this.items) if (ids.includes(i.id) && i.state === 'handed') { Object.assign(i, { state: 'waiting' }); delete i.handedAt; delete i.via; delete i.unprinted; delete i.rest; i.hands--; if (again) i.maybe = true; k++; }
    return k;
  }

  /** A command of the turn: everything handed is taken. Taken words of others go; a taken message stays until it
   *  closes (handed again only if no act serves it and it is still open ten minutes later). Returns how many. */
  take(now = Date.now()) {
    let k = 0;
    for (const i of this.items) if (i.state === 'handed' && !i.unprinted) { Object.assign(i, { state: 'taken', takenAt: now }); k++; }
    this.items = this.items.filter((i) => i.kind === 'mail' || i.state !== 'taken');
    return k;
  }

  /** soulsimulation#10469: the agent took up the message `id` (a note, an act or a plan for it): saved with it, so that no chat
   *  is told later that nobody answered. Returns whether that is new. */
  takenUp(id) { const i = this.items.find((x) => x.id === id && !x.up); if (i) i.up = true; return Boolean(i); }

  /** The message `id` closed: it leaves the queue, and so does an act's end for it (that needs a turn only while the
   *  message is open), unless it leaves a paused plan to decide on (soulsimulation#10194, errand.mjs) and no reader
   *  said it has it. `state`: how the message closed. */
  closed(id, state = null) {
    const before = this.items.length;
    const kept = (i) => i.line.plan && (i.state === 'waiting' || i.unprinted);
    this.items = this.items.filter((i) => i.id !== id && !(i.kind === 'act-end' && i.line.for === id && !kept(i)));
    const open = this.items.filter((i) => i.kind === 'act-end' && i.line.for === id);
    for (const i of open) i.line = { ...i.line, closed: state };
    return before !== this.items.length || open.length > 0;
  }

  /** soulsimulation#10194: a waiting act's end that says the plan is paused, once that is `open(sequence)` no more (the
   *  agent decided on the plan, or sent a newer act): it goes, or, while its message is open, says it no more. */
  settled(open) {
    const over = (l) => l.kind === 'act-end' && l.plan && !open(l.sequence);
    this.drop((l) => over(l) && l.closed !== null);
    for (const i of this.items) if (i.state === 'waiting' && over(i.line)) { const { plan: _p, try: t, ...rest } = i.line; i.line = t && t !== DECIDE ? { ...rest, try: t } : rest; }
  }

  /** The one item that tells of owner's messages let go (mail-over.mjs), while it waits; or undefined. */
  over() { return this.items.find((i) => i.kind === 'mail-over' && i.state === 'waiting'); }
  /** That item, taken for a reader that is no `next`; or undefined. */
  takeOver() { const i = this.over(); if (i) this.items.splice(this.items.indexOf(i), 1); return i; }

  /** A reader that had it by `keepOver` showed the lines `ids` whole: told, if it is one of them. Returns whether it was. */
  overShown(ids) { return ids.includes(this.over()?.id) && Boolean(this.takeOver()); }

  /** Counts by state, for `status`. */
  view() {
    const c = { waiting: 0, handed: 0, taken: 0 };
    // souls#7405: a line with no message to close was taken when handed; it is not counted as handed.
    for (const i of this.items) if (i.kind === 'mail' || i.state === 'waiting') c[i.state]++;
    return c;
  }
}

/**
 * K47 (#6181): one `next` read within a reader's character budget. `lines` were handed (queue items carry `qid`,
 * wakes `wakeId`); those that do not fit go back, unhanded, to `queue` and `wakes`, so the next read hands them again
 * and none is lost or handed twice. Returns `{ lines, left }` (`left`: counts by kind, or null when nothing was cut).
 */
export function cutToFit(lines, chars, soul, { queue, wakes }) {
  const picked = pickLines(lines, chars, soul);
  // soulsimulation#9773: words too long for the budget alone come in pieces, each read the next one; none is cut away.
  const piece = picked.kept.length === 1 && picked.kept[0].qid ? pieceOf(picked.kept[0], chars, soul) : null;
  if (piece) {
    queue.keepRest(piece.line.qid, piece.left, piece.line.part + 1);
    Object.assign(picked, { kept: [piece.line], left: null });
  }
  if (!picked.cut.length) return { lines: picked.kept, left: null, wakesBack: 0 };
  queue.unhand(picked.cut.map((l) => l.qid).filter(Boolean));
  const wakesBack = wakes?.unhand(picked.cut.map((l) => l.wakeId).filter(Boolean)) ?? 0;
  return { lines: picked.kept, left: picked.left, wakesBack };
}
