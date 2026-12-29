// Which of this Soul's acts just ended. The world's `souls:act-ended` says whose body and how it ended, not which act it
// was; the client knows what it sent. Memory then keeps "wave", not "act", and a day reads "Also did, on its own: wave".

/** How long after its last answer an act may still be the one an end is about: both come with the same entry or the next. */
const JUST_MS = 2_000;
const FORM = /^local:([a-z][a-z0-9_]{0,60})$/;
/** Acts whose end is a walk's (`souls:move-ended`), which memory names itself. */
const WALKS = new Set(['walk', 'go', 'follow']);

/** The name of the one act among `receipts` (as the daemon keeps them) that is going or has just ended at `now` (ms), or
 *  null when there is none, or more than one it could be: never a guess. */
export function ownActEnded(receipts, now) {
  const could = new Set();
  for (const r of receipts) {
    const last = r.answers.findLast((a) => a.answer !== 'accepted');
    if (last && !(now - Date.parse(last.at) < JUST_MS)) continue;
    for (const v of r.verbs) { const m = FORM.exec(String(v)); if (m && !WALKS.has(m[1])) could.add(m[1]); }
  }
  return could.size === 1 ? [...could][0] : null;
}
