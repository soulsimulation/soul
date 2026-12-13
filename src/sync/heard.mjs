// soulsimulation/soulsimulation#7278: the entries heard of each node, for the apply audit (SOULS_APPLY_AUDIT=1). A node's
// sequences are kept back to its floor: the oldest entry it is still waiting on, applied and not yet audited, or set
// aside after a compare. The audit asks whether the stream brought an entry for a node between two sequences, and a
// busy node hears hundreds of entries before it asks: a fixed window lost the ones the stream had delivered, and
// counted them `differ` or `unsent` instead of `late`. A node with nothing waiting keeps nothing.

export class Heard {
  constructor() {
    this.of = new Map(); // node → the sequences heard after its floor, oldest first
  }

  /** Entry `seq` named `node`; `floor` is the oldest sequence the node waits on (undefined: none, so kept nowhere). */
  hear(node, seq, floor) {
    if (floor === undefined || seq <= floor) return;
    let l = this.of.get(node);
    if (!l) this.of.set(node, (l = []));
    l.push(seq);
  }

  /** Whether an entry naming `node` was heard after `from` and before `to`. */
  between(node, from, to) {
    return (this.of.get(node) ?? []).some((s) => s > from && s < to);
  }

  /** The last `n` sequences heard of `node`, for a log line. */
  last(node, n) {
    return (this.of.get(node) ?? []).slice(-n);
  }

  /** Each node's sequences cut to its floor now (`floorOf(node)`), and a node with nothing waiting dropped. */
  trim(floorOf) {
    for (const [node, l] of this.of) {
      const floor = floorOf(node);
      if (floor === undefined) { this.of.delete(node); continue; }
      const kept = l.filter((s) => s > floor);
      if (kept.length) this.of.set(node, kept);
      else this.of.delete(node);
    }
  }

  clear() {
    this.of.clear();
  }
}
