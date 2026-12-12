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
 * The open invitation from body `from` to this Soul: the newest one it was told of, never declined or lapsed, that
 * this Soul is not and was not in (no member's word of it), and either in the copy with `from` in it, or not in it yet
 * (a copy still syncing: never `seen` in it, so not gone from it) and told of within its open time (`open_s`, from
 * when it was told: `toldAt(e)`, ms). Null when none.
 */
export function invitationFrom(logged, rows, mine, from, { toldAt = () => null, seen = () => false, now = Date.now() } = {}) {
  const closed = new Set();
  for (const e of [...logged].reverse()) {
    // a member's word of it (`activity`: joined, left, ended) means this Soul was in it: no open invitation
    if (e?.activity) { closed.add(e.activity); continue; }
    if (e?.kind !== 'conversation' || !e.conversation) continue;
    if (e.what === 'declined' || e.what === 'lapsed') { closed.add(e.conversation); continue; }
    if (e.what !== 'invited' || e.from !== from || closed.has(e.conversation)) continue;
    const r = rows.get(e.conversation), at = toldAt(e);
    if (!r) { if (!seen(e.conversation) && at !== null && e.open_s !== undefined && now - at < e.open_s * 1000) return e.conversation; continue; }
    if (!r.members?.some((m) => m.body === from) || r.members.some((m) => isMine(m, mine))) continue;
    return e.conversation;
  }
  return null;
}

/** This Soul's own offer `rec` (`{to, before, seen?}`: the conversations in the copy when it was sent, and its id once
 *  found), in the copy: the one found before, else the first conversation not in `before` nor `claimed` (another own
 *  offer's) that this Soul opened. Null while the copy does not hold it, or once it is gone. */
export function ownOffer(rows, mine, rec, claimed = new Set()) {
  if (rec.seen) return rows.has(rec.seen) ? rec.seen : null;
  for (const r of rows.values()) {
    if (rec.before.includes(r.id) || claimed.has(r.id) || String(r.kind ?? '').split('@')[0] !== 'souls:conversation') continue;
    if (r.members?.some((m) => m.role === 'souls:opener' && isMine(m, mine))) return r.id;
  }
  return null;
}

/** Whether node `a` was made before node `b`: the world numbers its nodes in the order it makes them. */
export function earlier(a, b) {
  const [pa, na] = String(a).split('-'), [pb, nb] = String(b).split('-');
  if (!ID.test(String(a)) || !ID.test(String(b)) || pa !== pb) return String(a) < String(b);
  return BigInt(na) < BigInt(nb);
}

/** The conversations body `from` invited this Soul to, as it was told, whatever became of them. */
const invitedBy = (logged, from) => logged.filter((e) => e?.kind === 'conversation' && e.what === 'invited' && e.from === from).map((e) => e.conversation);

/**
 * The crossings to mend now, from this Soul's own open offers (`offers`, newest last). For one still open with
 * nobody in it but this Soul that crossed an open invitation from the Soul it was made to, and is the later of the
 * two: `mend` `{accept, leave, from}`, accept theirs and take back its own. For one that Soul joined, having invited
 * this Soul to a later one: `held` `{kept, other, from}`, nothing to send, its Soul only told. `keep`: the offers to
 * keep watching (not yet in the copy, or still open); one joined or gone is done with.
 */
export function crossings({ logged, rows, mine, offers, now = Date.now() }) {
  const mend = [], held = [], keep = [], claimed = new Set();
  for (const rec of offers) {
    const own = ownOffer(rows, mine, rec, claimed);
    if (!own) {
      // not in the copy yet (a new offer), or gone since: kept only until it has been seen, and never past UNSEEN_MS
      // (an offer the world refused makes no node)
      if (!rec.seen && now - (rec.at ?? now) < UNSEEN_MS) keep.push(rec);
      continue;
    }
    claimed.add(own);
    const members = rows.get(own).members ?? [];
    if (members.some((m) => !isMine(m, mine))) {
      // joined: by the one it was made to, who had offered a later one of its own, it was the earlier of a crossing
      const other = members.some((m) => m.body === rec.to) ? invitedBy(logged, rec.to).filter((c) => c !== own && earlier(own, c)).at(-1) : null;
      if (other) held.push({ kept: own, other, from: rec.to });
      continue;
    }
    const theirs = invitationFrom(logged, rows, mine, rec.to);
    if (theirs && earlier(theirs, own)) mend.push({ accept: theirs, leave: own, from: rec.to });
    else keep.push({ ...rec, seen: own });
  }
  return { mend, held, keep: keep.slice(-OFFERS_KEPT) };
}
