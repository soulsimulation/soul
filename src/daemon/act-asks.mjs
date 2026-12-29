// #851: what became of an act nobody answered. The world answers a number once, so it is asked under the act's own: a
// cancel that names itself. An act under way says so and goes on, one that is over gives its answer again, and one that
// never came is closed by the question, so that it is never done later. Nothing is sent a second time on a guess.

/** How long the world may take to say, ms: shorter than a gateway keeps the question (10 s), so its own word for one act
 *  is never taken for the other's. */
export const SAID_WITHIN = 9000;
/** While it is not known, the world is asked again this often, ms, and at every new sign-in. */
export const ASKED_AGAIN = 30_000;
/** How long an answer the gateway replays at a sign-in may take to come before the world is asked for it, ms. */
export const REPLAYED_WITHIN = 1500;
/** Asked at a sign-in without anybody asking: the newest, as many as a gateway keeps answers for. Older ones: `receipt <n>`. */
export const ASKED_AT_ONCE = 16;

/** What a gateway says of an intent by itself when the world has not answered it in time (engine `gatewayd/src/world_link.rs`
 *  `deadlines`). It has no version then; the world's own, by the same names, has one and is the act's end. */
const LATE = new Set(['act.timed-out', 'intent.expired']);
/** Answers to the question that say nothing of the act: the world is away or busy, or the gateway waits for its answer. */
const NOT_NOW = new Set(['world.restarting', 'agent.slow-down', 'agent.replaced', 'intent.under-way']);

export const NOT_DONE = 'act.not-done', NOT_KNOWN = 'act.not-known', UNANSWERED = 'act.unanswered';
export const NOT_DONE_SAID = 'the world never had it: nothing of it was done, and it can\'t come any more. Send it again if you still want it';
const LOOK = 'It may be done, or done in part: look at what it was to change before you do it again';
/** Of the older acts without an answer, how many there are and how one is asked about. */
export const notAskedSaid = (acts) => `${acts.length} older act${acts.length === 1 ? ' of yours has' : 's of yours have'} no answer, and the world was not asked about ${acts.length === 1 ? 'it' : 'them'} (number${acts.length === 1 ? ` ${acts[0]}` : `s ${acts[0]} to ${acts.at(-1)}`}): \`receipt <n>\` asks it about one`;
/** Why nobody can say any more what became of an act, by the answer to the question. */
export const notKnownSaid = (reason) => `${reason === 'intent-key-reused' ? 'the world was started again while it was under way, and it did not go on'
  : reason === 'intent.stale-seq' ? 'the world has answered newer acts of yours since and keeps this one\'s answer no longer' : 'this world can\'t be asked what became of it'}. ${LOOK}`;
export const notYetSaid = (sequence) => `it is not known yet whether it was done: the world has not said. Don't send it again: \`receipt ${sequence}\` asks the world what became of it`;

/** Whether the world has said of the act of this receipt that it is under way, and the time it named for its end is not over. */
export const underWay = (r, now = Date.now()) => r?.answers.at(-1)?.answer === 'accepted' && Date.parse(r.answers.at(-1).ends_by) + SAID_WITHIN > now;

/**
 * `ask(s)` sends the question for the act `s`, and says whether it went; `cancels(s)`: the act is a cancel itself;
 * `never(s)`: it was never done; `lost(s, why)`: nobody can say any more; `open(s)`: not known yet;
 * `going(s)`: known to be under way (`underWay`), so a question that comes to nothing changes nothing.
 */
export function actAsks({ ask, cancels, never, lost, open, going = () => false, later = setTimeout, stop = clearTimeout }) {
  const acts = new Map(), over = new Set(); // act → its question; acts whose end came while a question was out
  const wake = (o) => { for (const ok of o.waiters.splice(0)) ok(); };
  const at = (s, ms, f) => { const o = acts.get(s); stop(o.timer); o.timer = later(f, ms, s); o.timer?.unref?.(); };
  function about(s) {
    const o = acts.get(s) ?? { waiters: [], timer: null, out: false, used: 0 };
    acts.set(s, o);
    if (o.out) return;
    if (!ask(s)) { unsaid(s); wake(o); return; } // no connection: asked at the next sign-in (`back`)
    o.out = true;
    at(s, SAID_WITHIN, lapse);
  }
  const unsaid = (s) => { if (!going(s)) open(s); };
  /** The question came to nothing: not known yet, and asked again. */
  function lapse(s) {
    const o = acts.get(s);
    o.out = false;
    at(s, ASKED_AGAIN, about);
    unsaid(s);
    wake(o);
  }
  /** What was asked is answered; `ends`: with the act's end, which the question may be answered with once more. */
  function settle(s, ends = true) {
    const o = acts.get(s);
    stop(o.timer);
    acts.delete(s);
    if (ends && o.out) { over.add(s); if (over.size > 64) over.delete(over.values().next().value); }
    queueMicrotask(() => wake(o)); // once the daemon has written down what came
  }
  return {
    about,
    /** The world said, with no question of this run's out, that it keeps this act's answer no longer. */
    lost,
    /** An answer under the number of the act `s`: whether it is dealt with here. `kind`: as the wire's (2 refused, 3 accepted). */
    read(s, { kind, reason, version }) {
      const o = acts.get(s), late = kind === 2 && LATE.has(reason) && !version;
      if (!o) {
        if (over.has(s)) return kind !== 3; // the same end again, to the question
        if (late) about(s);
        return late;
      }
      if (late || (kind === 2 && NOT_NOW.has(reason))) { if (o.out) lapse(s); return true; }
      if (kind === 2 && reason === 'order-not-open' && !cancels(s)) { settle(s); never(s); return true; }
      // a gateway from before the question takes it for another intent; the act's own answer may still come
      if (kind === 2 && reason === 'intent.seq-in-use' && (going(s) || o.used++ === 0)) { if (o.out) lapse(s); return true; }
      if (kind === 2 && ['intent.seq-in-use', 'intent.stale-seq', 'intent-key-reused'].includes(reason)) { settle(s, reason !== 'intent.seq-in-use'); lost(s, reason); return true; }
      settle(s, kind !== 3);
      return false;
    },
    /** Signed in again: what was not known is asked, and so is each of `sent`, once an answer kept for it would have come. Answers
     *  the older ones, which are not asked about. */
    back(sent, still) {
      const older = sent.slice(0, -ASKED_AT_ONCE).filter((s) => !acts.has(s));
      for (const [s, o] of acts) { o.out = false; at(s, REPLAYED_WITHIN, about); }
      for (const s of sent.slice(-ASKED_AT_ONCE)) if (!acts.has(s)) later((n) => { if (still(n) && !acts.has(n)) about(n); }, REPLAYED_WITHIN, s)?.unref?.();
      return older;
    },
    /** Asked now, by a person or an agent: once the world has said, or it is not known yet. */
    async now(s) {
      about(s);
      const o = acts.get(s);
      if (o?.out) await new Promise((ok) => o.waiters.push(ok));
    },
    /** Its socket is gone: a question on it is answered by nobody. */
    gone() { for (const [s, o] of acts) { stop(o.timer); if (o.out) { o.out = false; unsaid(s); } wake(o); } },
  };
}
