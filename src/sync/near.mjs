// One body's record, and what is below it, fetched alone (soulsimulation/soulsimulation#7611). The stream sends a Soul the
// entries of the bodies near it, so a body that comes near was not followed while it was away. Comparing the whole
// copy for each one was 60 % of all compares with ten busy Souls; this asks only for the records on the way to it.
//
// The world answers a record by its hash, and a record names its children by hash alone, in the order of their ids. So
// the way down is the copy's own (`pathTo`): the world's root hashes, then at each record the hash at the place the
// next one has in the copy's list. The record reached must be the node looked for, and the nodes under it the ones the
// copy has under it. Anything else (a list of another length, another node, a thing it picked up or set down while
// away, which changes what is held elsewhere too) is `whole`: the caller compares the copy from its roots as always.

import { decode, idText } from '../brief/copy.mjs';
import { belowOf, idsUnder, pathTo } from './apply.mjs';

const hex = (b) => Buffer.from(b).toString('hex');
const MOST = 64; // hashes in one request (replica `sync::wire::RECORDS_MOST`)

export class Near {
  /** `ask(hashes)` sends a records request, `askRoots()` a hashes request; each gives its number. `took(asked, bytes)`
   *  is told each records answer (its hashes in order), for the names and words beside the records. */
  constructor({ copy, ask, askRoots, took }) {
    Object.assign(this, { copy, ask, askRoots, took, job: null });
  }

  /** Begins to fetch `ids` (node ids as text) as the world holds them at sequence `need` or later; false when the copy
   *  does not hold one of them. */
  begin(ids, need = 0) {
    this.job = null;
    const walks = ids.map((id) => ({ id, path: pathTo(this.copy, id), k: 0 }));
    if (walks.some((w) => !w.path)) return false;
    this.job = { n: this.askRoots(), walks, got: new Map(), out: null, at: null, need };
    return true;
  }

  stop() { this.job = null; }

  /** An answer: null when it is not this fetch's; `{ going: true }`; `{ whole: why }`; `{ early: true }`
   *  when the world answered from before `need` (its seal lags the stream); or `{ at, ids, nodes: [{ id, bytes,
   *  below }] }`, the ids asked for and each node that differs from the copy's with the records below it the copy does not hold, at the
   *  version `at` (the world's, as it gave it). Over, the fetch is gone. */
  answer(n, refused, bytes) {
    const j = this.job;
    if (!j || j.n !== n) return null;
    const end = (v) => { this.job = null; return v; };
    if (refused) return end({ whole: 'refused' });
    const m = decode(bytes);
    if (!j.at) {
      j.at = m.get(1);
      if (Number(j.at[3]) < j.need) return end({ early: true });
      const roots = new Map(m.get(25).map((id, k) => [idText(id), m.get(21)[k]]));
      for (const w of j.walks) {
        const h = roots.get(w.path[0].id);
        if (!h?.length) return end({ whole: 'no-root' });
        w.h = hex(h);
      }
    } else {
      const got = m.get(22);
      if (!Array.isArray(got) || got.length !== j.out.length || got.some((r) => !r.length)) return end({ whole: 'withheld' });
      this.took(j.out, bytes);
      j.out.forEach((h, k) => j.got.set(h, got[k]));
    }
    // Every walk as far down as what is held or fetched goes; the first hash each stops at is asked for.
    const read = (h) => j.got.get(h) ?? this.copy.record(h), want = new Set();
    for (const w of j.walks) {
      while (w.k < w.path.length - 1) {
        if ((w.same ||= w.h === w.path[w.k].h)) break; // the copy's is the world's, with all below it
        const b = read(w.h);
        if (!b) { want.add(w.h); break; }
        const r = decode(b), here = w.path[w.k], next = w.path[w.k + 1], list = r.get(10);
        if ((r.has(1) && r.has(2) ? idText(r.get(1)) : null) !== here.id || !Array.isArray(list) || list.length !== next.of) return end({ whole: 'moved' });
        w.h = hex(list[next.at]);
        w.k++;
      }
      if (w.same || w.k < w.path.length - 1) continue;
      if ((w.same = w.h === w.path[w.k].h)) continue;
      // Reached: its record, and each below it the copy does not hold.
      w.below = new Map();
      w.ids = new Set();
      for (const todo = [w.h], seen = new Set(); todo.length;) {
        const h = todo.pop();
        if (seen.has(h)) continue;
        seen.add(h);
        const b = read(h);
        if (!b) { want.add(h); continue; }
        const r = decode(b);
        if (r.has(1) && r.has(2)) w.ids.add(idText(r.get(1)));
        w.below.set(h, b);
        for (const c of belowOf(r)) {
          if (!c.field) todo.push(c.h);
          else if (read(c.h)) w.below.set(c.h, read(c.h));
          else want.add(c.h);
        }
      }
    }
    if (want.size) { j.out = [...want].slice(0, MOST); j.n = this.ask(j.out); return { going: true }; }
    const nodes = [];
    for (const w of j.walks) {
      if (w.same) continue;
      const { ids } = w, had = idsUnder(this.copy, w.id), top = decode(w.below.get(w.h));
      if (!top.has(1) || idText(top.get(1)) !== w.id) return end({ whole: 'moved' });
      if (ids.size !== had.size || [...ids].some((id) => !had.has(id))) return end({ whole: 'holds' });
      nodes.push({ id: w.id, bytes: w.below.get(w.h), below: new Map([...w.below].filter(([h]) => h !== w.h && !this.copy.record(h))) });
    }
    return end({ at: j.at, ids: j.walks.map((w) => w.id), nodes });
  }
}
