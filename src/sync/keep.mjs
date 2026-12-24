// A copy of the world kept by applying the stream's entries (soulsimulation/soulsimulation#7239, souls#305), with a
// compare of hashes as the check: when an entry is applied or held, what is applied again after a compare, a body that
// comes near fetched alone (`near.mjs`), and what holds the copy back while an own join waits for its copy. The daemon
// keeps its copy with it, and a test that keeps a copy beside the daemon's follows the daemon by using it too
// (soulsimulation/soulsimulation#8347).
//
// It applies nothing itself: entries go through `applyEntry` and fetched bodies through `placeNode` (`apply.mjs`). It
// is told what the stream says and when a compare begins and ends, and it says when the copy must be compared
// (`follow(why)`). What it reads of its keeper is given as functions: the version the copy's last compare is at, and
// whether a compare is under way, an own join waits, and a near fetch may be asked for now.
//
//   const keep = new Keep({ copy, version, comparing, joining, canAsk, follow, near: { ask, askRoots, took } });
//   keep.signedIn();                        // at each sign-in, before anything on the new socket
//   keep.item(kind, item);                  // each view item, decoded (a grant, a gap, the bodies near)
//   keep.entry(raw, { seq, changes });      // each entry: 'applied', 'follow' or 'as-is'
//   keep.addressed(raw);                    // an entry addressed to this Soul, on its own queue
//   keep.begin(why);                        // a compare begins
//   keep.nearAnswer(n, refused, bytes);     // a sync answer: whether it was the near fetch's
//   keep.compared({ hashes, done });        // a compare ended, its version given to the copy
//   keep.at(), keep.holds(v), keep.lacking(), keep.status()

import { decode, idText, rowsOf } from '../brief/copy.mjs';
import { appliedSince, applyEntry, nodesIn, placeNode, recordOf } from './apply.mjs';
import { Heard } from './heard.mjs';
import { Near } from './near.mjs';

/** Entries kept since the last compare to apply again after it; one more drops the oldest, which is never held. */
export const LOG_MOST = 4096;
/** ms after a body comes near before it is fetched: the newest entry heard then is past the tick that brought it. */
export const NEAR_AFTER = 250;
/** Times a near fetch the world answered from before the sequence it needs is asked again before the copy is
 *  compared whole (the daemon's FOLLOW_AGAIN_MOST). */
export const NEAR_TRIES = 8;
/** soulsimulation/soulsimulation#7611: a say, or a move's start or end, changes no record, so the copy holds it as it is. */
export const CHANGES_NOTHING = new Set(['souls:said', 'souls:move-started', 'souls:move-ended']);

const byKey = (a, b) => Number(a.get(1)) - Number(b.get(1));
const plainOf = (v) => (v instanceof Uint8Array ? Buffer.from(v).toString('hex') : Array.isArray(v) ? v.map(plainOf) : v instanceof Map ? [...v].map(([k, x]) => [String(k), plainOf(x)]) : typeof v === 'bigint' ? String(v) : v);
const none = () => {};

export class Keep {
  /**
   * `copy` the replica's `Copy`. `on`: entries are applied (false: the copy is followed by hash, and only the newest
   * entry seen is kept). `version()` the sequence the copy's last compare (or a saved copy) is at; `comparing()`
   * whether a compare is under way; `joining()` whether an own join waits for its copy; `canAsk()` whether a near fetch
   * may be sent now (signed in). `follow(why)` asks for a compare. `took(r)` is told each apply or fetch that put
   * records in the copy (`r` as `applyEntry` gives it); `changed()` each replay after a near fetch; `heard(e)` each
   * entry with changes, of the stream or addressed, before anything else is done with it (#8184: the timers it sets). `near` the fetch's
   * requests (`near.mjs`). `audit` (SOULS_APPLY_AUDIT=1, measuring only) checks each applied node at the next compare;
   * `me()` names this Soul's body in its log lines. `nearAfter`, `nearTries`: `NEAR_AFTER` and the daemon's FOLLOW_AGAIN_MOST.
   */
  constructor({ copy, on = true, version, comparing = () => false, joining = () => false, canAsk = () => true,
    follow = none, took = none, changed = none, heard = none, log = none, near, audit = false, me = () => null, nearAfter = NEAR_AFTER, nearTries = NEAR_TRIES }) {
    Object.assign(this, { copy, on, version, comparing, joining, canAsk, hooks: { follow, took, changed, heard, log }, audit, me, nearAfter, nearTries });
    // What was applied, why the rest was not, and what each compare had to fetch (the daemon's `apply` counts).
    this.counts = { on, addressed: 0, gaps: 0, lowered: 0, came: 0, near: 0, nearNodes: 0, nearCovered: 0, nearWhole: {}, away: 0, applied: 0, same: 0, differ: 0, records: 0, replayed: 0, notApplied: {}, asked: 0, why: {}, late: 0, unsent: 0, dropped: 0, compares: 0, comparesClean: 0, repaired: 0 };
    // The newest entry sequence seen since sign-in (-1: none).
    this.entrySeq = -1;
    // The world's last hashes answer the copy took (its scope's ids and version), and when a compare last ended (the
    // keeper's clock; null: none on this socket yet, so nothing is applied).
    this.lastHashes = null;
    this.comparedAt = null;
    this.streamFull = true; // the view stream's grant is `sampled` or `full`
    this.awayOf = new Set(); // bodies that left this Soul's interest set (their entries no longer come)
    // The version after the last entry applied since the last compare (0: none, or one was not applied). A break (an
    // entry not applied or dropped, a gap, a body come near) holds until a compare's version passes the sequence it
    // happened at (`brokenUntil`); one whose sequence is not known yet holds until the next entry heard names it
    // (`brokenNext`).
    this.appliedTo = 0;
    this.broken = false;
    this.brokenUntil = 0;
    this.brokenNext = false;
    this.entries = []; // the entries heard since the last compare's version: applied again after it
    this.appliedSeqs = new Set(); // the sequences of the entries applied since the last compare
    this.asIs = new Set(); // the entries heard since the last compare's version that change no record
    this.dues = new Set(); // the versions named since the last compare's (`owe`)
    // soulsimulation/soulsimulation#7611: the bodies come near and not fetched yet, each by the count of its coming;
    // what the fetch under way was for; the version each node a fetch put was at (an entry older than it would undo
    // the newer record, so it is not applied); and the sequence the world must answer from (null before it is known).
    this.nearWanted = new Map();
    this.nearAsked = new Map();
    this.placedAt = new Map();
    this.nearNeed = null;
    this.nearTried = 0;
    this.nearTimer = null;
    this.nearCame = 0;
    this.near = new Near({ copy, ...near });
    // SOULS_APPLY_AUDIT=1 (measuring only).
    this.appliedNodes = new Map(); // node id → its record as last applied, and the entry's sequence
    this.leftAt = new Map(); // the copy's version when each body last left the set
    this.heardOf = new Heard(); // node → the entries heard that name it, back to the oldest it waits on (souls#7278)
    this.asideOf = []; // [{ id, from, to, ... }] differences waiting for the stream to catch up
    this.gapSince = false; // the stream said it dropped something, and no compare has passed it yet
  }

  #breakAt(seq) {
    this.broken = true;
    if (seq === null) this.brokenNext = true; else this.brokenUntil = Math.max(this.brokenUntil, seq + 1);
  }

  /** Version `v` is named (an entry's or a receipt's): the copy lacks it until it holds it. */
  owe(v) { if (this.on) this.dues.add(v); }

  /** Whether the copy holds the change at version `v` (the entry of sequence v − 1). */
  holds(v) { return this.version() >= v || (this.on && (this.appliedSeqs.has(v - 1) || this.asIs.has(v - 1))); }

  /** The least version named that the copy does not hold (none: Infinity). Entries held after it do not make up for
   *  it: a thing's change the stream did not send is a compare's to bring. */
  lacking() {
    let least = Infinity;
    for (const v of this.dues) if (this.version() >= v) this.dues.delete(v); else if (v < least && !this.holds(v)) least = v;
    return least;
  }

  /** The version the copy holds: the last compare's, or past it the last entry applied since, every one before it
   *  applied (for what the stream covers: bodies near this Soul). */
  at() { return Math.max(this.version(), this.on && !this.broken ? Math.min(this.appliedTo, this.lacking() - 1) : 0); }

  /** What `status` shows of it. */
  status() {
    return { on: this.on, at: this.at(), compared: this.comparedAt !== null, broken: this.broken, brokenUntil: this.brokenUntil,
      streamFull: this.streamFull, held: this.entries.length, near: this.nearWanted.size, entrySeq: this.entrySeq, counts: this.counts };
  }

  /** At each sign-in: versions named on an earlier socket, and the newest entry seen, may be another epoch's (#8243:
   *  a world restarted from an older seal counts again). Nothing is applied until a compare on the new socket has
   *  compared the copy (one loaded from disk, or from before a world's restart, is not the world's), and nothing heard
   *  on an earlier socket is replayed. */
  signedIn() {
    this.dues.clear();
    this.entrySeq = -1;
    if (!this.on) return;
    this.comparedAt = null;
    this.appliedTo = 0;
    this.broken = false;
    this.brokenUntil = 0;
    this.brokenNext = false;
    this.entries.length = 0;
    this.appliedNodes.clear();
    this.appliedSeqs.clear();
    this.asIs.clear();
    this.heardOf.clear();
    this.asideOf.length = 0;
    this.awayOf.clear();
    this.nearWanted.clear();
    this.nearAsked.clear();
    this.placedAt.clear();
    this.nearNeed = null;
    this.near.stop();
    this.leftAt.clear();
    this.streamFull = true;
    appliedSince(this.copy);
  }

  /** A copy loaded from disk, under the hashes answer it was saved with. */
  loaded(hashes) { this.lastHashes = hashes; }

  /** The saved copy holds what the copy now names (`r`, an apply's or a fetch's). */
  #took(r) {
    if (!r.records) return;
    this.lastHashes = r.hashes;
    this.hooks.took(r);
  }

  /** One entry's changes applied to the copy; false (counted by why) when they are not, and the copy must follow. */
  #apply(e) {
    let r;
    try { r = applyEntry(this.copy, e, this.lastHashes); } catch (err) { r = { ok: false, why: 'threw' }; this.hooks.log(`apply: ${String(err?.message ?? err).slice(0, 120)}`); }
    const seq = Number(e.get(1));
    if (!r.ok) { this.counts.notApplied[r.why] = (this.counts.notApplied[r.why] ?? 0) + 1; this.#breakAt(seq); return false; }
    this.counts.records += r.records;
    if (this.audit) for (const [id, bytes] of r.nodes ?? []) this.appliedNodes.set(id, { bytes, seq });
    this.#took(r);
    this.appliedTo = Math.max(this.appliedTo, seq + 1);
    this.appliedSeqs.add(seq);
    return true;
  }

  /** An entry with changes applied now, or after the compare under way; false when the copy must follow by hash. */
  #applyOrHold(e, stream = true) {
    if (!(e instanceof Map)) return false;
    this.hooks.heard(e);
    // The last compare's version holds every entry before it (a notification can come after the stream's own).
    if (this.brokenNext && stream) { this.brokenNext = false; this.brokenUntil = Math.max(this.brokenUntil, Number(e.get(1)) + 1); }
    if (Number(e.get(1)) < this.version()) return true;
    this.entries.push(e);
    if (this.entries.length > LOG_MOST) this.#breakAt(Number(this.entries.shift().get(1))); // one dropped: never taken as held
    if (this.comparing()) return true;
    if (this.copy.empty() || !this.lastHashes || this.comparedAt === null || this.joining() || !this.streamFull) return false;
    if (this.placedAt.size && [...nodesIn(e)].some((t) => this.placedAt.get(t) > Number(e.get(1)))) { this.counts.notApplied.older = (this.counts.notApplied.older ?? 0) + 1; this.#breakAt(Number(e.get(1))); return false; }
    if (!this.#apply(e)) return false;
    this.counts.applied++;
    return true;
  }

  /** An entry without changes. A say, or a move's start or end, is held as it is (`holds`): this Soul's own asks for
   *  no compare. Any other may end an act that changed a thing the stream does not send (it covers bodies alone), so it
   *  is not held. Held at any level of the stream. → whether it was held. */
  #heldAsIs(e, stream = true) {
    const events = e.get(8);
    if (!(Array.isArray(e.get(7)) && Array.isArray(events) && events.length && events.every((ev) => ev instanceof Map && CHANGES_NOTHING.has(ev.get(1))))) return false;
    const seq = Number(e.get(1));
    if (this.brokenNext && stream) { this.brokenNext = false; this.brokenUntil = Math.max(this.brokenUntil, seq + 1); }
    if (seq < this.version()) return true;
    this.asIs.add(seq);
    this.appliedTo = Math.max(this.appliedTo, seq + 1);
    return true;
  }

  /**
   * An entry of the stream: `raw` decoded (null when the copy is followed by hash), `seq` its sequence and `changes`
   * how many it has. → 'applied' (or held, to be applied after the compare under way), 'follow' (the copy must be
   * compared: the keeper asks), 'as-is' (it changes no record and the copy holds it), or null.
   */
  entry(raw, { seq, changes }) {
    this.entrySeq = Math.max(this.entrySeq, Number(seq));
    if (this.audit && raw) this.#heard(raw);
    if (changes > 0) {
      this.owe(Number(seq) + 1);
      return this.on && this.#applyOrHold(raw) ? 'applied' : 'follow';
    }
    return this.on && raw && this.#heldAsIs(raw) ? 'as-is' : null;
  }

  /** An entry addressed to this Soul (an activity's news to its members, an utterance): it comes on its own queue, and
   *  not as an entry when its body is outside the interest set. → as `entry`, null for one that is not an entry. */
  addressed(e) {
    if (!this.on || !(e instanceof Map) || !Array.isArray(e.get(7)) || e.get(1) === undefined) return null;
    if (!e.get(7).length) return this.#heldAsIs(e, false) ? 'as-is' : null;
    if (this.audit) this.#heard(e);
    this.counts.addressed++;
    this.owe(Number(e.get(1)) + 1);
    return this.#applyOrHold(e, false) ? 'applied' : 'follow';
  }

  /**
   * What the view stream says of itself (item `kind`, decoded `item`). Entries are applied only while it sends every
   * entry of the bodies near (`sampled` or `full`). Detail it did not send for its budget (a gap), a grant below
   * `sampled`, or a body that comes near (whose changes while away were not sent) leave the copy to a compare or a
   * fetch; a body that goes away is the compare's.
   */
  item(kind, item) {
    if (!this.on) return;
    if (kind === 5) {
      const level = Number(item.get(2)?.get?.(1) ?? 0);
      this.streamFull = level === 1 || level === 2;
      if (level !== 2) this.counts.lowered++;
      if (!this.streamFull) { this.#breakAt(null); this.hooks.follow('lowered'); }
    } else if (kind === 8) {
      this.counts.gaps++; this.gapSince = true;
      this.#breakAt(null); this.hooks.follow('gap');
    } else if (kind === 2) {
      const ids = (v) => (Array.isArray(v) ? v.filter(Array.isArray).map((id) => idText(id)) : []);
      for (const t of ids(item.get(3))) { this.awayOf.add(t); this.nearWanted.delete(t); this.leftAt.set(t, this.at()); }
      const came = ids(item.get(2));
      for (const t of came) this.awayOf.delete(t);
      // soulsimulation/soulsimulation#7611: what changed of a body while it was away was not sent: it is fetched, alone.
      for (const t of came) this.nearWanted.set(t, ++this.nearCame);
      if (came.length) { this.counts.came++; this.nearNeed = null; this.nearSoon(); }
    }
  }

  /** The bodies come near fetched `nearAfter` ms from now, once for a burst of them. */
  nearSoon() {
    if (this.nearTimer || !this.nearWanted.size) return;
    this.nearTimer = setTimeout(() => { this.nearTimer = null; this.fetchNear(); }, this.nearAfter);
    this.nearTimer.unref?.();
  }

  /** Fetches the bodies come near. Not beside a compare: one past `nearNeed` has brought them (`compared`), and after
   *  an earlier one they are fetched still. */
  fetchNear() {
    if (!this.on || !this.nearWanted.size || this.comparing() || !this.canAsk() || this.comparedAt === null || !this.lastHashes) return;
    if (this.nearNeed === null) { this.nearNeed = Math.max(this.entrySeq + 1, this.version()); this.nearTried = 0; }
    this.nearAsked = new Map(this.nearWanted);
    if (this.joining()) this.#nearWhole('join');
    else if (!this.near.begin([...this.nearWanted.keys()], this.nearNeed)) this.#nearWhole('not-held');
  }

  #nearWhole(why) {
    this.counts.nearWhole[why] = (this.counts.nearWhole[why] ?? 0) + 1;
    this.#breakAt(null);
    this.hooks.follow('came');
  }

  /** A sync's answer that may be the near fetch's; whether it was. The bodies are put in the copy, and the entries
   *  heard since the version they are at are applied again. */
  nearAnswer(n, refused, bytes) {
    if (!this.on) return false;
    const r = this.near.answer(n, refused, bytes);
    if (!r) return false;
    if (r.going) return true;
    if (r.early) {
      if (this.nearTried++ < this.nearTries) this.nearSoon(); else this.#nearWhole('early');
      return true;
    }
    if (r.whole) { this.#nearWhole(r.whole); return true; }
    this.counts.near++;
    const at = Number(r.at[3]);
    for (const { id, bytes: record, below } of r.nodes) {
      const put = placeNode(this.copy, id, record, below, this.lastHashes);
      if (!put.ok) { this.#nearWhole(put.why); return true; }
      this.#took(put);
      this.placedAt.set(id, at);
      this.counts.nearNodes++;
    }
    // One that came again meanwhile (or came first meanwhile) is fetched on its own.
    for (const id of r.ids) if (this.nearWanted.get(id) === this.nearAsked.get(id)) this.nearWanted.delete(id);
    this.nearSoon();
    if (r.nodes.length) {
      appliedSince(this.copy);
      for (const e of this.entries.filter((x) => Number(x.get(1)) >= at).sort(byKey)) if (!this.#apply(e)) { this.hooks.follow('replay'); break; }
      this.hooks.changed();
    }
    return true;
  }

  /** A compare begins (`why` it was asked for, counted; null for a sync that is not a follow's or a command's). The
   *  near fetch under way stops: this compare covers it, or it begins again after. */
  begin(why = null) {
    if (this.on && why !== null) { this.counts.asked++; this.counts.why[why] = (this.counts.why[why] ?? 0) + 1; }
    this.near.stop();
  }

  /**
   * A compare ended: the copy took the world's hashes answer `hashes` (its version now `version()`), at `now` on the
   * keeper's clock; `done` the copy's finish (`kind` the sync's, `fetched` the records it fetched). The entries heard at
   * or after its version are applied again. A replay that throws leaves the copy the compare's, and asks one more.
   */
  compared({ hashes, now = performance.now(), done = {} }) {
    if (!this.on) return;
    this.lastHashes = hashes;
    this.comparedAt = now;
    try { this.#replayAfter(done); } catch (err) { this.#breakAt(this.at()); this.hooks.follow('replay'); this.hooks.log(`apply: replay: ${String(err?.message ?? err).slice(0, 120)}`); }
    this.nearSoon();
  }

  #replayAfter(done) {
    const at = this.version();
    this.appliedTo = 0;
    this.broken = this.brokenNext || at < this.brokenUntil || !this.streamFull;
    this.appliedSeqs.clear();
    this.placedAt.clear(); // the compare's records, at its version, replaced any a near fetch put (entries after it are applied again)
    for (const q of this.asIs) if (q < at) this.asIs.delete(q); else this.appliedTo = Math.max(this.appliedTo, q + 1);
    appliedSince(this.copy);
    if (this.audit) try { this.#audit(at); } catch (err) { this.hooks.log(`apply audit: ${String(err?.message ?? err).slice(0, 120)}`); }
    // This compare brought them current, before the fetch asked for them could (`nearCovered`, as `near` counts fetches).
    if (this.nearNeed !== null && at >= this.nearNeed && this.nearWanted.size) { this.counts.nearCovered++; this.nearWanted.clear(); }
    if (done.kind === 'follow' || done.kind === 'refresh') { this.counts.compares++; if (done.fetched === 0) this.counts.comparesClean++; else this.counts.repaired += done.fetched; }
    const later = this.entries.filter((e) => Number(e.get(1)) >= at).sort(byKey);
    this.entries.splice(0, this.entries.length, ...later);
    // As an entry: while an own join waits for its copy, entries are not applied; the next follow brings them.
    if (this.joining()) { if (later.length) this.#breakAt(Number(later.at(-1).get(1))); return; }
    for (const e of later) if (this.#apply(e)) this.counts.replayed++;
  }

  // --- The audit (SOULS_APPLY_AUDIT=1, measuring only) ---------------------------------------------------------------
  // At each compare, each node applied from an entry before its version is checked against the world's record at that
  // version. One that differs is put aside until the next compare, then counted by why: the stream brought a later
  // entry for it after the compare (`late`: the copy was a stream's delay behind), the world holds a later motion
  // sample the stream never brought (`unsent`: the `sampled` level thins steady motion), the stream had said it dropped
  // something (`dropped`: this compare is the follow that asks for), or none of these (`differ`: the same entries
  // applied gave other bytes, a defect).

  /** The oldest entry node `id` waits on: applied and not yet audited, or set aside; undefined for none. */
  #floorOf(id) {
    let f = this.appliedNodes.get(id)?.seq;
    for (const w of this.asideOf) if (w.id === id && (f === undefined || w.from < f)) f = w.from;
    return f;
  }

  #heard(e) {
    const seq = Number(e.get(1));
    for (const t of nodesIn(e)) {
      this.heardOf.hear(t, seq, this.#floorOf(t));
      for (const w of this.asideOf) if (w.id === t && seq > w.from && seq < w.to) w.late = true;
    }
  }

  #audit(at) {
    const { counts: applied, heardOf, asideOf, copy } = this;
    const text = (v) => String(JSON.stringify(plainOf(v))).slice(0, 160);
    const rows = asideOf.length ? rowsOf(copy) : null;
    const where = (r) => (r ? `${r.parent}${r.pos ? ` ${r.pos.map((x) => (x / 1e6).toFixed(1)).join(',')}` : ''}` : '?');
    const mine = rows && [...rows.values()].find((r) => r.soul === this.me());
    for (const w of asideOf.splice(0)) {
      if (w.late || heardOf.between(w.id, w.from, w.to)) { applied.late++; continue; }
      // A stream can be slower than one compare: wait up to three before counting it.
      if (w.tries < 3) { w.tries++; asideOf.push(w); continue; }
      if (w.came || this.awayOf.has(w.id) || (this.leftAt.get(w.id) ?? -1) >= w.from) applied.away++;
      else if (w.gap) applied.dropped++;
      else if (w.sample) applied.unsent++;
      else { applied.differ++; this.hooks.log(`apply audit: ${w.id} from entry ${w.from} differs at ${w.to} (now ${at}; heard ${heardOf.last(w.id, 4).join(',')}; it at ${where(rows.get(w.id))}, me ${mine?.id ?? '?'} at ${where(mine)}): ${w.why}`); }
    }
    for (const [id, { bytes: mine, seq }] of this.appliedNodes) {
      if (seq >= at) continue;
      this.appliedNodes.delete(id);
      const world = recordOf(copy, id);
      if (world && Buffer.compare(Buffer.from(world), Buffer.from(mine)) === 0) { applied.same++; continue; }
      const a = decode(mine), b = world ? decode(world) : new Map();
      const keys = [...new Set([...a.keys(), ...b.keys()])].filter((k) => text(a.get(k)) !== text(b.get(k)));
      const when = (m) => (m.get(8) instanceof Map ? BigInt(m.get(8).get(2)) : -1n);
      asideOf.push({ id, from: seq, to: at, tries: 0, came: this.nearWanted.has(id), gap: this.gapSince, sample: when(b) > when(a), why: `${keys.join(',')}${world ? '' : ' (not held)'}: ${keys.filter((k) => k !== 10).map((k) => `${k} ${text(a.get(k))} / ${text(b.get(k))}`).join('; ')}` });
    }
    heardOf.trim((id) => this.#floorOf(id));
    if (!this.brokenNext && at >= this.brokenUntil) this.gapSince = false;
  }
}
