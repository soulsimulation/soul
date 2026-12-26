// What becomes of a rule's act from the moment it is due (a walk planned for later, due while the Soul sits). The daemon looked it up and checked it; here it gets up first where the world would refuse it, as a walk
// sent at once does, and an act that does not happen is told, never left as `sent`. The daemon gives what it needs as `deps`:
//
//   marks()                    the schedule's marks, kept on disk: `{at, late, rising | sequence, refused?}` or `{at, failed}` by an entry's key
//   next()                     the number the next intent takes: written in the mark by the same save that takes it
//   send(acts, listed)         sends them as one automatic intent, `{sequence}`; throws by name
//   seated(acts)               the rise these acts wait for on the copy as it is, as acts for `send`, or null
//   rise(acts)                 async: the same after the world has refused them as held (soul#196), whatever the copy says
//   achieved(answer, reason)   whether a final answer is the act done
//   replaced(sequence)         whether a later move of this Soul took its place: its own doing, so nobody is called
//   went(e, sequence, late)    it was sent
//   tell(key, e, reason, detail)   the act did not happen; `e` null for one of before a restart
//   worked(key, e)             it did
//   save(), log(line)

import { HELD } from './plan-run.mjs';

export function dueActs(deps) {
  const under = new Map(); // key → {e, keep, listed, late, at, rose}: the acts under way, in memory only
  let rising = null; // the one rise under way, {sequence, keys}: two acts due at once wait for the same one

  /** `as`: `refused` by the world, or `failed`, never sent. */
  const refuse = (key, reason, detail, as = 'refused') => {
    const marks = deps.marks(), { rising: _, ...mark } = marks[key] ?? {}, e = under.get(key)?.e ?? null;
    marks[key] = as === 'failed' ? { at: mark.at, failed: reason } : { ...mark, refused: reason };
    under.delete(key);
    deps.save();
    deps.log(`schedule: ${e?.id ?? key} ${as === 'failed' ? 'not sent' : 'did not happen'} (${reason})`);
    deps.tell(key, e, reason, detail);
  };
  const sent = (key, acts, listed, as) => {
    const { at, late } = under.get(key);
    deps.marks()[key] = { at, late, [as]: deps.next() };
    try { return deps.send(acts, listed); } catch (err) {
      refuse(key, err.code ?? (/^[a-z][a-z.-]*$/.test(err.message) ? err.message : 'refused'), undefined, 'failed');
      return null;
    }
  };
  const go = (key) => { const u = under.get(key), s = sent(key, u.keep, u.listed, 'sequence'); if (s) { deps.went(u.e, s.sequence, u.late); deps.log(`schedule: ${u.e.id} sent as ${s.sequence} (${u.late} ms after its moment)`); } };
  const riseFirst = (key, acts) => {
    const u = under.get(key);
    u.rose = true;
    if (rising) { rising.keys.push(key); deps.marks()[key] = { at: u.at, late: u.late, rising: rising.sequence }; deps.save(); return; }
    const s = sent(key, acts, undefined, 'rising');
    if (!s) return;
    rising = { sequence: s.sequence, keys: [key] };
    deps.log(`schedule: ${u.e.id} gets up first, as ${s.sequence}`);
  };

  return {
    /** The act of `e` that is due, checked: up first if the Soul sits or lies, else sent now. */
    start(e, { keep, listed, late, at }) {
      under.set(e.key, { e, keep, listed, late, at, rose: false });
      const first = deps.seated(keep);
      if (first) riseFirst(e.key, first); else go(e.key);
    },
    /** An answer to one of this Soul's intents (the daemon's `answer` event). */
    answered({ sequence, answer, reason, detail }) {
      if (sequence === null || answer === 3) return;
      const why = reason ?? String(answer), done = deps.achieved(answer, reason);
      if (rising?.sequence === sequence) {
        const { keys } = rising;
        rising = null;
        for (const key of keys) if (done) go(key); else refuse(key, why, `it could not get up first${detail ? `: ${detail}` : ''}`);
        return;
      }
      const key = Object.keys(deps.marks()).find((k) => deps.marks()[k].sequence === sequence && deps.marks()[k].refused === undefined);
      if (key === undefined) return;
      const u = under.get(key);
      if (done) { under.delete(key); deps.worked(key, u?.e ?? null); return; }
      if (deps.replaced(sequence)) { under.delete(key); return; }
      if (!u || u.rose || !HELD.includes(reason)) { refuse(key, why, detail); return; }
      u.rose = true; // the copy did not say that it sits
      deps.rise(u.keep).then((first) => { if (first) riseFirst(key, first); else refuse(key, why, detail); })
        .catch((err) => refuse(key, why, String(err?.message ?? err).slice(0, 200)));
    },
    /** Started again: an act that had only got up never went. Its mark goes, so that its moment is due again, or told as missed. */
    resume() {
      const marks = deps.marks(), cut = Object.keys(marks).filter((k) => marks[k].rising !== undefined && marks[k].sequence === undefined && marks[k].refused === undefined);
      for (const k of cut) delete marks[k];
      if (cut.length) deps.save();
    },
  };
}
