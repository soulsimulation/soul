// When an owner's message that nobody read is over (soulsimulation/soulsimulation#9976). The directory closes one that is
// still open OPEN_MOST_S after it was put and tells no client; the owner's page then says that it was not read and
// offers to send it again. A client that still hands the old one over has its owner heard twice, so it lets go of it too.
//
// The time is the directory's. Its clock is known here only by the `at` it put on each message it sent, so this keeps the
// latest moment that clock has surely reached: the newest `at` heard, and the time that has run here since, by this
// machine's steady clock. It is never ahead of the directory, however wrong this machine's own clock is. It falls behind
// while the machine sleeps: then this machine's clock is believed only together with the gateway, which gives each open
// message again at every sign-in, and has not given this one.

import { HAND_AGAIN_MS } from './next-queue.mjs';

/** How long the directory keeps a message open (directoryd's mailbox `OPEN_MOST_S`), seconds. */
export const OPEN_MOST_S = 15 * 60;
/** After a sign-in, how long the gateway has to give what is open (it reads the mailbox each second, 5 s an answer). */
export const GIVEN_WITHIN_MS = 10_000;
/** A message a reader was handed is its agent's for the turn, until just before the queue would hand it once more. */
export const IN_HAND_MS = HAND_AGAIN_MS - 5000;

/** One given this long after its time is no message on its way as it closed. */
const WRONG_BY_S = 60;

export class MailTime {
  #newest = null; // { at, s }: the directory's latest `at`, and the steady clock then
  #got = new Map(); // id → { at, wall, asked }: put at, first heard at (this machine's clock), the last sign-in that gave it
  #handed = new Map(); // id → the steady clock when a reader was last handed it
  #asked = 0; #askedAt = 0;
  constructor({ steady = () => performance.now(), wall = () => Date.now() } = {}) { this.steady = steady; this.wall = wall; }

  signedIn() { this.#asked++; this.#askedAt = this.steady(); }
  /** The gateway gave message `id`, put at `at` (the directory's clock, seconds): new, or given again. */
  given(id, at) {
    if (!Number.isFinite(at)) return;
    // One given is open at the directory. One that looks long over shows that the reckoning is wrong (the directory's
    // clock was ahead once, and was put right): it starts again from this one.
    if (!(this.reached() >= at) || this.reached() - at >= OPEN_MOST_S + WRONG_BY_S) this.#newest = { at, s: this.steady() };
    this.#got.set(id, { at, wall: this.#got.get(id)?.wall ?? this.wall(), asked: this.#asked });
  }
  /** Whether the gateway has had its time, since the last sign-in, to give every message that is open. */
  allGiven() { return this.#asked > 0 && this.steady() - this.#askedAt >= GIVEN_WITHIN_MS; }
  handed(id) { this.#handed.set(id, this.steady()); }
  forget(id) { this.#got.delete(id); this.#handed.delete(id); }

  /** The moment the directory's clock has surely reached, seconds; null before its first message. */
  reached() { return this.#newest && this.#newest.at + (this.steady() - this.#newest.s) / 1000; }
  /** Whether the 15 minutes of one put `at` are surely over at the directory. One with no time: never. */
  late(at) { return this.#newest !== null && this.reached() - at >= OPEN_MOST_S; }
  /** Whether message `id` is over at the directory and in no agent's hand. One with no time is never. */
  over(id) {
    const m = this.#got.get(id), h = this.#handed.get(id);
    if (!m || (h !== undefined && this.steady() - h < IN_HAND_MS)) return false;
    if (this.late(m.at)) return true;
    return m.asked !== this.#asked && this.steady() - this.#askedAt >= GIVEN_WITHIN_MS && this.wall() - m.wall >= OPEN_MOST_S * 1000;
  }
}
