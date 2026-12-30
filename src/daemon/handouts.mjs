/**
 * soulsimulation/soulsimulation#11913: words that `wait` and `pending` hand to a command that names its hand-out (`hand`). They are
 * let go everywhere at once, so no other reader has them too (soulsimulation#9773); what was let go is kept here until the command
 * says that it printed them and its output was open. An agent's shell cuts a command whenever it likes (many do after two minutes)
 * and closes its output: words only such a command had were told to nobody. They are given back (`back`) and wait again, marked.
 */
const WORD_WITHIN_MS = 10_000, STALE_MS = 2000, LATE_MS = 120_000;

export class Handouts {
  #out = new Map(); #over = new Map();
  /** `back(o)` gives back what the hand-out `o` let go of; `late(o)` lets go of it again: its word came after that. */
  constructor({ back, late = () => {}, within = WORD_WITHIN_MS }) { Object.assign(this, { giveBack: back, late, within }); }
  /** What the command `id` is being handed. Nothing is given back before it is `sent`. One that named no `id` says no word. */
  give(id, o) { if (typeof id === 'string') this.#out.set(id, { ...o, sentAt: null, timer: null }); }
  /** Its answer goes out now: from here on its word is waited for. */
  sent(id, now = Date.now()) {
    const o = this.#out.get(id);
    if (!o) return;
    o.sentAt = now; o.timer = setTimeout(() => this.back(id), this.within); o.timer.unref?.();
  }
  /** Its word: printed, and its output was open. */
  read(id, now = Date.now()) {
    for (const [k, x] of this.#over) if (now - x.at > LATE_MS) this.#over.delete(k);
    const o = this.#out.get(id), over = this.#over.get(id);
    if (o) { clearTimeout(o.timer); this.#out.delete(id); } else if (over) { this.#over.delete(id); this.late(over.o); }
  }
  /** Nobody read it, or no word came. */
  back(id, now = Date.now()) {
    const o = this.#out.get(id);
    if (!o) return;
    clearTimeout(o.timer); this.#out.delete(id); this.#over.set(id, { o, at: now });
    this.giveBack(o);
  }
  /** Another command reads now: one whose word did not follow its answer at once is gone. */
  stale(now = Date.now()) { for (const [id, o] of [...this.#out].reverse()) if (o.sentAt !== null && now - o.sentAt >= STALE_MS) this.back(id, now); }
}

/** Whether an offer or invitation this Soul was asked (`e`, with the `open_s` it was made with) waits for its answer still: `log`, all
 *  events kept with their number `n`; `came`, when each was heard of (n → ms). `look` shows no invitation to a talk, so it comes back. */
export function stillAsked(e, log, came, now = Date.now()) {
  const id = e.offer ?? e.conversation, own = (x) => (x.offer ?? x.conversation) === id;
  if (!Number.isFinite(e.open_s) || id === undefined) return false;
  const asked = log.findLast((x) => own(x) && x.open_s !== undefined);
  return asked !== undefined && came.get(asked.n) + e.open_s * 1000 > now && !log.some((x) => own(x) && x.n > asked.n && x.what === 'lapsed');
}
