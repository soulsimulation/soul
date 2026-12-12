// souls#7903 follow-up: one conversation between two Souls who offer each other one. Offers live in the world (E8's
// `activity:offer`); what the client knows of them is the invitations it was told (`logged`, `offerNote`'s
// `{kind: 'conversation', what: 'invited', conversation, from}`) and the conversation rows in its copy. Read here with
// no daemon and no world, so each rule is tested on its own.
//
// - `converse start X` while X's offer to this Soul is open: that offer is accepted instead of a second one made
//   (`invitationFrom`), and the answer says so (`as`).
// - Two offers that crossed (each sent before its Soul was told of the other's): the earlier offer wins
//   (`earlier`: the world numbers its nodes in order). The Soul whose offer is the later one accepts the earlier and
//   takes its own back; the other does nothing. Both clients read the same two ids, so both reach the same one
//   conversation (`crossings`).

const ID = /^[0-9a-f]{32}-\d+$/;
/** The most own offers a client keeps for crossing (the newest). */
export const OFFERS_KEPT = 8;
/** How long an own offer not yet seen in the copy is watched, ms. */
export const UNSEEN_MS = 120_000;

const isMine = (m, mine) => mine.includes(m.body) || mine.includes(m.soul);

/**
 * The open invitation from body `from` to this Soul: the newest one it was told of, never declined or lapsed, whose
 * conversation is in the copy (one gone from it is over) with `from` in it and this Soul not. Null when none.
 */
export function invitationFrom(logged, rows, mine, from) {
  const closed = new Set();
  for (const e of [...logged].reverse()) {
    if (e?.kind !== 'conversation' || !e.conversation) continue;
    if (e.what === 'declined' || e.what === 'lapsed') { closed.add(e.conversation); continue; }
    if (e.what !== 'invited' || e.from !== from || closed.has(e.conversation)) continue;
    const r = rows.get(e.conversation);
    if (!r?.members?.some((m) => m.body === from) || r.members.some((m) => isMine(m, mine))) continue;
    return e.conversation;
  }
  return null;
}

/** This Soul's own offer `rec` (`{to, before, seen?}`: the conversations in the copy when it was sent, and its id once
 *  found), in the copy: the one found before, else the first conversation not in `before` nor `claimed` (another own
 *  offer's) whose members are this Soul alone. Null while the copy does not hold it, or once another has joined it. */
export function ownOffer(rows, mine, rec, claimed = new Set()) {
  const alone = (r) => r?.members?.length > 0 && r.members.every((m) => isMine(m, mine));
  if (rec.seen) return alone(rows.get(rec.seen)) ? rec.seen : null;
  for (const r of rows.values()) {
    if (rec.before.includes(r.id) || claimed.has(r.id) || String(r.kind ?? '').split('@')[0] !== 'souls:conversation') continue;
    if (alone(r)) return r.id;
  }
  return null;
}

/** Whether node `a` was made before node `b`: the world numbers its nodes in the order it makes them. */
export function earlier(a, b) {
  const [pa, na] = String(a).split('-'), [pb, nb] = String(b).split('-');
  if (!ID.test(String(a)) || !ID.test(String(b)) || pa !== pb) return String(a) < String(b);
  return BigInt(na) < BigInt(nb);
}

/**
 * The crossings to mend now, from this Soul's own open offers (`offers`, newest last): for each that crossed an
 * invitation from the Soul it was made to, and is the later of the two, `{accept, leave, from}`: accept theirs, take
 * back its own. `keep`: the offers to keep watching (not yet in the copy, or still open with no invitation back);
 * one another has joined, or the earlier of a crossing, is done with.
 */
export function crossings({ logged, rows, mine, offers, now = Date.now() }) {
  const mend = [], keep = [], claimed = new Set();
  for (const rec of offers) {
    const own = ownOffer(rows, mine, rec, claimed);
    if (!own) {
      // not in the copy yet (a new offer), or gone or joined since it was: kept only until it has been seen, and
      // never past UNSEEN_MS (an offer the world refused makes no node)
      if (!rec.seen && now - (rec.at ?? now) < UNSEEN_MS) keep.push(rec);
      continue;
    }
    claimed.add(own);
    const theirs = invitationFrom(logged, rows, mine, rec.to);
    if (!theirs) { keep.push({ ...rec, seen: own }); continue; }
    if (earlier(theirs, own)) mend.push({ accept: theirs, leave: own, from: rec.to });
  }
  return { mend, keep: keep.slice(-OFFERS_KEPT) };
}
