// soulsimulation/soulsimulation#8823: a Soul is told when a creator changes things near it. The world sends a notice
// (view item kind 11, soulsimulation#8824) to the Soul whose body is near things a creator moved, added or removed:
// `{1: 11, 2: the edit's first sequence, 3: creator, 4: [moved], 5: [added], 6: [removed], 7: how many more near it}`.
// A hidden thing (in a closed container, private to another) is in no notice: the world leaves it out. Field 7 counts
// things near the body, through walls too, so it is never said or kept: what is told is only what the Soul can see.
//
// - **One edit, one line.** Notices are joined while they come: a line is said once SETTLE_MS pass with no new one,
//   or SETTLE_MOST_MS after the first, whichever is sooner. A creator who drags a table for a minute, or places forty
//   things, gives one line. A thing changed twice is said once, as it ended: added then moved is added, added then
//   removed is nothing, removed and brought back (an undo) is put back.
// - **Near** is what the Soul can see where it stands (its room, as `look` shows it), before or after the change, and
//   the things it is doing something with: the thing it sits or rests on, what it holds, what its acts under way name
//   (a walk's goal), and what it put down itself since this client started, as each was when its notice came (a seat
//   removed is no longer sat on when the burst settles). One rule for every kind of thing. A thing it can neither see
//   nor is using is not said, not even as a count, and an answer's `changed` lists it as before.
// - **A turn** only when the line names a thing the Soul is doing something with: the line carries `try`. The rest is
//   news, in `events` and in the next answer's `changed`, which then no longer lists those things as unexplained.
// - **The Soul's own body** is no thing near it: a body the creator moves or takes out of the world is addressed that
//   entry (soulsimulation#11585, `ownChanged`), and the Soul is told so in a line of its own, always a turn.
// - **Words:** "the creator", never an account, an id of the creator or a name; each thing by its name and id, where it
//   is (moved, added, put back) or that it is gone (removed), and what the Soul can do.
//
// A world that sends no notice changes nothing here; an older client passes over kind 11.

import { idText } from '../brief/copy.mjs';
import { nameSaid } from '../soul/clean.mjs';

/** What a thing is told as when its name is not known. */
const NAMELESS = 'a thing';
export const CREATOR_ITEM = 11;
export const SETTLE_MS = 2000, SETTLE_MOST_MS = 60_000;
/** The most things a line names; the rest it has are counted (things the Soul can see or uses, never the world's count). */
export const NAMED_MOST = 6;
/** The most things and edits a logged event keeps: a 600-thing edit is one small event. */
export const EVENT_THINGS_MOST = 24, EVENT_EDITS_MOST = 8;
const HOW = { 4: 'moved', 5: 'added', 6: 'removed' };
const VERB = { moved: 'moved', added: 'added', removed: 'removed', back: 'put back' };

/** A decoded view item (a Map by field number) as a notice, or null when it is not one. */
export function readNotice(item) {
  if (!(item instanceof Map) || Number(item.get(1)) !== CREATOR_ITEM) return null;
  const ids = (v) => (Array.isArray(v) ? v.filter(Array.isArray).map((id) => idText(id)) : []);
  const out = { first: Number(item.get(2) ?? 0), moved: ids(item.get(4)), added: ids(item.get(5)), removed: ids(item.get(6)) };
  return out.moved.length + out.added.length + out.removed.length > 0 ? out : null;
}

/** What a creator's entry `e`, addressed to this Soul (a Map by field number), did to its own body, whose ids are `mine`:
 *  'moved', 'removed', or null. */
export function ownChanged(e, mine) {
  if (Number(e?.get(4)?.get(1)) !== 2) return null; // not a creator's
  let did = null;
  for (const c of e.get(7) ?? []) {
    const kind = Number(c.get(1)); // 2 removes a node, 3 puts it elsewhere
    if ((kind === 2 || kind === 3) && Array.isArray(c.get(2)) && mine.includes(idText(c.get(2)))) did = kind === 2 ? 'removed' : 'moved';
  }
  return did;
}

/** What is known of this Soul's own body when burst `b` settles: `now()`, as the copy has it, whatever came before in the same moment
 *  (taken out and put back); while the copy does not hold the entry yet (`holds(version)`), only what the entry said. */
export const ownNow = (b, holds, now) => (holds(b.need) ? now() : { body: b.did !== 'removed' });

/** The event of this Soul's own body, moved or taken out: with a body, where it stands now (`place`, a name; `by`, what it
 *  stands by; `at_m`). */
export const ownEvent = ({ body, place, by, at_m }) => ({ kind: 'creator', things: [], ...(!body ? { own: 'removed' } : { own: 'moved', ...(place ? { place } : by ? { by } : {}), ...(at_m ? { at_m } : {}) }) });

/** How a thing ends up after `was` then `now` in one burst; null: nothing to say (added, then removed). A thing there
 *  before the burst, removed and then added (an undo), is put back. */
function joined(was, now) {
  if (!was) return now;
  if (was === 'added') return now === 'removed' ? null : 'added';
  if (was === 'removed') return now === 'removed' ? 'removed' : 'back';
  if (was === 'back') return now === 'removed' ? 'removed' : 'back';
  return now; // moved, then moved again or removed
}

export class CreatorTold {
  constructor() {
    /** The burst open now: when its first notice came, its last, each thing's change, name, and whether the Soul saw
     *  it or used it when a notice named it (sticky: true once). */
    this.open = null;
  }

  /** The creator changed this Soul's own body (`did`, as `ownChanged` says; `need`, the version after that entry): into the open burst
   *  too, which waits no longer than SETTLE_MS for more. */
  own(now, did = 'moved', need = 0) {
    const b = this.open ?? (this.open = { since: now, last: now, things: new Map(), edits: [] });
    b.last = now;
    Object.assign(b, { own: now, did, need });
  }

  /** Joins notice `n` into the open burst; `names(id)`: a thing's name as the copy has it now (a removed one's last);
   *  `seen(id)`, `used(id)`: whether the Soul sees it, or is doing something with it, now. */
  add(n, now, names = () => null, seen = () => false, used = () => false) {
    const b = this.open ?? (this.open = { since: now, last: now, things: new Map(), edits: [] });
    b.last = now;
    if (!b.edits.includes(n.first)) b.edits.push(n.first);
    for (const how of Object.values(HOW)) {
      for (const id of n[how]) {
        const t = b.things.get(id), was = t?.how;
        const next = joined(was, how);
        const name = names(id) ?? t?.name ?? null;
        if (next === null) b.things.delete(id);
        else b.things.set(id, { how: next, name, seen: Boolean(t?.seen) || seen(id), used: Boolean(t?.used) || used(id) });
      }
    }
  }

  /** Whether a thing is in the open burst and its line will say it (the Soul saw or used it): an answer's `changed`
   *  leaves it to that line. One the Soul could not see stays the compare's. */
  has(id) { const t = this.open?.things.get(id); return Boolean(t && (t.seen || t.used)); }

  /** When the open burst settles (ms), or Infinity. */
  due() { return this.open ? Math.min(this.open.last + SETTLE_MS, this.open.since + SETTLE_MOST_MS, (this.open.own ?? Infinity) + SETTLE_MS) : Infinity; }

  /** The burst, once it has settled at `now`, and none open after; else null. */
  settle(now) {
    if (!this.open || now < this.due()) return null;
    const b = this.open;
    this.open = null;
    return b;
  }
}

/**
 * What a settled burst tells this Soul, or null when nothing in it is its to hear of: the event, and the ids it tells
 * (all of them, for the compare; the event keeps EVENT_THINGS_MOST, what the Soul uses first, and counts the rest it
 * tells in `left`). `ctx`: `name(id)` and `seen(id)` read from the copy now (after the change), `using(id)` whether the
 * Soul is doing something with it now; it is using it too if it was when a notice named it (a seat since removed).
 */
export function creatorEvent(b, { name = () => null, seen = () => false, using = () => false } = {}) {
  const told = [];
  for (const [id, t] of b.things) {
    const use = Boolean(t.used) || using(id);
    if (!(use || t.seen || seen(id))) continue;
    told.push({ id, how: t.how, name: (t.how === 'removed' ? t.name : name(id) ?? t.name) ?? NAMELESS, using: use });
  }
  if (!told.length) return null;
  const kept = [...told.filter((t) => t.using), ...told.filter((t) => !t.using)].slice(0, EVENT_THINGS_MOST);
  const event = { kind: 'creator', edits: b.edits.slice(-EVENT_EDITS_MOST), things: kept, ...(told.length > kept.length ? { left: told.length - kept.length } : {}) };
  return { event, told: told.map((t) => t.id) };
}

/** What the line says: "The creator moved the table and 3 more things near you." Only things the Soul sees or uses
 *  are in it, and a count only of those (`left`: told, past the event's own list). */
export function creatorWords(e) {
  if (e.own === 'removed') return 'The creator took you out of the world; to come back in: `act life:join`.';
  if (e.own) return `The creator moved you${e.place ? ` to ${nameSaid(e.place)}` : e.by ? `: you stand ${e.by} now` : e.at_m ? ` to ${e.at_m.join(',')}` : ''}.`;
  const by = { moved: [], added: [], back: [], removed: [] };
  for (const t of e.things) by[t.how].push(t);
  const parts = Object.entries(by).filter(([, ts]) => ts.length).map(([how, ts]) => `${VERB[how]} ${ts[0].name === NAMELESS ? NAMELESS : nameSaid(ts[0].name)}${ts.length > 1 ? ` and ${ts.length - 1} more ${ts.length > 2 ? 'things' : 'thing'}` : ''}`);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
  return `The creator ${list} near you.${e.left ? ` It changed ${e.left} more you can see.` : ''}`;
}

/** The stream line of an event `creatorEvent` made: a turn only when it names a thing the Soul is doing something with. */
export function creatorLine(e) {
  if (e.own) return { kind: 'creator', own: e.own, said: creatorWords(e), ...(e.at_m ? { at_m: e.at_m } : {}), untrusted: true, try: e.own === 'removed' ? '`act life:join` comes back in; or stay out and end the turn' : '`look` for where you are, then go on from there' };
  const using = e.things.filter((t) => t.using);
  const shown = (t) => ({ id: t.id, name: t.name, how: t.how, ...(t.using ? { using: true } : {}) });
  const named = [...using, ...e.things.filter((t) => !t.using)].slice(0, NAMED_MOST);
  const gone = using.some((t) => t.how === 'removed');
  const left = e.things.length - named.length + (e.left ?? 0);
  return { kind: 'creator', said: creatorWords(e), things: named.map(shown), ...(left > 0 ? { left } : {}), untrusted: true,
    ...(using.length
      ? { try: gone ? '`look`, then choose another: the creator removed what you were using' : '`look` for where it is now, then go on with it or choose another' }
      : { note: '`look` shows where things are now' }) };
}

/** How long a thing a creator changed is the creator's in a compare of the copy: one that comes after the line (the
 *  copy follows the change) does not list it again as unexplained. */
export const EXPLAINS_MS = 120_000;

/**
 * An answer's `changed` (`../brief/brief.mjs` `changedBlock` of the copy's compare), with what a creator changed said as
 * the creator's: those things left out of the compare's list, and the lines said since the last answer under `creator`.
 * `explained`: id → when its line was said ([`Explained`]); `open`: whether a thing is in a burst not yet said.
 */
export function changedWith(changes, block, { said = [], explained, open = () => false, now = Date.now() } = {}) {
  const unexplained = changes.filter((c) => !(explained?.has(c.id, now) || open(c.id)));
  return { unexplained, changed: { ...block(unexplained), ...(said.length ? { creator: said.map(creatorWords) } : {}) } };
}

/** The things a creator's lines named, each for EXPLAINS_MS. */
export class Explained {
  constructor() { this.at = new Map(); }
  add(ids, now) {
    for (const [id, at] of this.at) if (now - at > EXPLAINS_MS) this.at.delete(id);
    for (const id of ids) this.at.set(id, now);
  }
  has(id, now) { const at = this.at.get(id); return at !== undefined && now - at <= EXPLAINS_MS; }
}

/**
 * What a Soul is doing something with, from the copy's rows: what it sits or rests on (`seat`), what it holds (its
 * body's children), what its acts under way name (`targets`), and what it put down itself since this client started:
 * held once, no longer. One rule for every kind of thing.
 */
export class Using {
  constructor() { this.held = new Set(); }
  /** Notes what the body holds now (each copy change), and returns it. */
  seen(rows, body) {
    if (!body) return new Set();
    const now = new Set([...rows.values()].filter((r) => r.parent === body.id).map((r) => r.id));
    for (const id of now) { this.held.delete(id); this.held.add(id); }
    while (this.held.size > 200) this.held.delete(this.held.values().next().value);
    return now;
  }
  /** The ids it is doing something with now. */
  now(rows, body, { seat = null, targets = [] } = {}) {
    const out = new Set([...this.seen(rows, body), ...this.held]);
    if (seat) out.add(seat);
    for (const t of targets) for (const id of String(t ?? '').split(/\s+/)) if (id) out.add(id);
    return out;
  }
}
