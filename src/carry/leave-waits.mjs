// soulsimulation/soulsimulation#9545: a crew's work, or the leave of one of its members, can have to wait. The world says
// why to the crew's members, `souls:member-waiting {1: activity, 2: the reason's name (empty: it waits no more), 3: the
// reason in words, 4: 0 what is at rest, 1 a body, 5: that body, or `souls:somebody` for one a member may not see,
// 6: the thing, 9: [the bodies whose leaves wait]}` (worldd's `say_wait`). This turns that event into what a member is
// told. A build's own waits are said from its node (`../daemon/build-waits.mjs`).
import { idsOf } from '../together/members.mjs';
import { waitKey, waitSaid } from '../daemon/refusal.mjs';
import { textOf } from '../daemon/stuck.mjs';
import { LEAVE_KEPT, loadWaitWords, shown, stillWhy } from './load-waits.mjs';
import { nameSaid } from '../soul/clean.mjs';

export const MEMBER_WAITS = 'souls:member-waiting';
/** soulsimulation/soulsimulation#11485: the name under which the world says that a build which got nothing done with a part goes another way by
 *  itself: what its crew does with that part, and which step had failed. No wait, and nothing for a member to do. */
export const BACKS_OUT = 'member.backs-out';
const ID = /^[0-9a-f]{32}-\d+$/;
const idIn = (v) => (ID.test(String(v ?? '')) ? v : null);
const inCrew = (rows, id, mine) => Boolean(rows.get(id)?.members?.some((m) => mine.includes(m.body) || mine.includes(m.soul)));

/** An event's wait, `{activity, why, words, tested, body, thing, leaving}`, `why` empty once it waits no more; null for any other event. */
export function memberWaitOf(ev) {
  const f = ev?.name === MEMBER_WAITS ? ev.fields ?? {} : null;
  if (!f || !idIn(f[1])) return null;
  return { activity: f[1], why: textOf(f[2]) ?? '', words: textOf(f[3]) ?? '', tested: f[4] === undefined || f[4] === null ? null : Number(f[4]) === 1 ? 'body' : 'at-rest',
    body: idIn(f[5]), thing: idIn(f[6]), leaving: f[9] === undefined || f[9] === null ? [] : idsOf(f[9]) };
}

/** Whether wait `w` holds up a leave of this Soul's (`mine`). */
export const holdsMyLeave = (w, mine) => w.leaving.some((b) => mine.includes(b));

/** What wait `w` is, in words: `why`, naming only what this Soul's copy holds, and what to do (`next`; null: nothing).
 *  Another stands in `next` by its id alone, and the world's words are in `why` only: neither is part of a command.
 *  `asked`: for the leave's own answer, which says itself that the leave stands: `next` is what clears the way. */
export function memberWaitWords(rows, w, mine = [], asked = false) {
  const own = w.body !== null && mine.includes(w.body), known = own ? null : rows.get(w.body), thing = rows.get(w.thing);
  const named = (r, or) => `${nameSaid(r.name, or)} (${r.id})`;
  const says = waitSaid(w.words, rows.values()); // the world's words: whole, in quotes, for they may hold what a kind's author wrote
  const why = own ? 'you stand in the way'
    : known ? `${named(known, 'a body')} stands in the way`
      : w.tested === 'body' ? 'somebody stands in the way'
        : thing ? `${named(thing, 'a thing')} is in the way${w.words.trim().split(/\s+/).length > 4 ? `; the world says: ${says}` : ''}`
          : says || `the world refuses its next step (${shown(w.why, 60)})`;
  const ask = own ? STEP_OUT : known ? `ask them to step aside: \`say --to ${known.id} "<words>"\`` : null;
  if (asked) return { why, next: ask };
  const kept = holdsMyLeave(w, mine) ? LEAVE_KEPT : null;
  return { why, next: ask && kept ? `${ask}; ${kept}` : ask ?? kept };
}

/** What a member who stands in the way itself does. */
export const STEP_OUT = 'step out of the way';
const LEAVE = 'activity:leave';

/** Whether receipt `r` is a leave of activity `id` that the world has said stands (`accepted`) and has not ended: one
 *  sent and never answered may never have reached it. */
export const leaveStands = (r, id) => Boolean(r?.verbs?.includes(LEAVE)) && String(r.target ?? '').split(/\s+/)[0] === id
  && r.answers?.at(-1)?.answer === 'accepted';

/** The wait that holds up a leave of this Soul's of activity `id`: said on it, or on a crew the world formed for its steps
 *  (`parentOf(crew)`: `id`), whose part this Soul holds up (soulsimulation/soulsimulation#11742). Null: none is said. */
const leaveWait = (waits, id, rows, mine, parentOf) => [...waits.now.values()].findLast((w) => (w.activity === id || parentOf(w.activity) === id) && holdsMyLeave(w, mine) && waits.holds(w.activity, rows, mine)) ?? null;

/** soulsimulation/soulsimulation#9559: what receipt `r`, a leave the world keeps (its last answer `accepted`: it stands,
 *  and its receipt comes once this Soul has left), waits for: `{why?, next?}`, empty when the world has not said why.
 *  Null for any other act or answer. `waits`: the `MemberWaits`; `loads`: activity → load wait; `poses` gives the places. */
export function keptLeave(r, { waits, loads, rows, mine, poses, parentOf = () => undefined, now = Date.now() }) {
  const id = String(r?.target ?? '').split(/\s+/)[0];
  if (!leaveStands(r, id)) return null;
  const w = leaveWait(waits, id, rows, mine, parentOf), l = loads.get(id);
  const said = w ? memberWaitWords(rows, w, mine, true) : l && stillWhy(rows, poses(), l, mine, now) ? loadWaitWords(rows, l, mine, true) : {};
  return { ...(said.why ? { why: said.why } : {}), ...(said.next ? { next: said.next } : {}) };
}

/** What a member is told of wait `w`, as a note for `next`, `stream` and `events`. */
export function memberWaitNote(rows, w, mine = []) {
  const { why, next } = memberWaitWords(rows, w, mine), leave = holdsMyLeave(w, mine);
  return { kind: 'activity', what: leave ? 'leave-waits' : 'crew-waits', activity: w.activity, note: `${leave ? 'your leave waits' : 'your crew\'s work waits'}: ${why}`, ...(next ? { next } : {}) };
}

/** What a member of a build is told when it goes another way by itself (`BACKS_OUT`), or finds none yet and keeps the part in hand: news for `events`,
 *  which calls nobody. The world's words are not cut again once the names are in: the step that failed stands last. */
export const backsOutNote = (rows, w) => ({ kind: 'build', what: 'another-way', activity: w.activity,
  note: `your crew gets no further with a part, and you need not do anything: ${waitSaid(w.words, rows.values(), Infinity)}` });

/** The lines `memberWaitNote` makes. */
export const isMemberWait = (what) => what === 'leave-waits' || what === 'crew-waits';

/** How long a wait of a crew this Soul's copy does not show it in yet is kept for that copy, ms. */
export const EARLY_MS = 10_000;

/** The waits of the crews near, as the world last said each (activity → wait), the newest crews. */
export class MemberWaits {
  now = new Map();
  /** soulsimulation#8122: those heard before the copy shows this Soul in the crew (its join began the work, and the copy
   *  follows the join): the world says a wait once, so each is kept for the copies to come (`caught`). */
  early = new Map();
  /** Hears event `ev`: the note it makes for this Soul, or null. `build(id)`: whether activity `id` is a build or a crew
   *  a build formed, whose waits its node says; a leave of this Soul's there is said all the same. */
  heard(ev, rows, mine, build = () => false, { sequence = null, at = Date.now() } = {}) {
    const w = memberWaitOf(ev);
    if (!w) return null;
    if (w.why === BACKS_OUT) return inCrew(rows, w.activity, mine) ? backsOutNote(rows, w) : null;
    const was = this.now.get(w.activity);
    this.now.delete(w.activity);
    this.early.delete(w.activity);
    if (!w.why) return null;
    if (!inCrew(rows, w.activity, mine)) {
      this.early.set(w.activity, { w, sequence, until: at + EARLY_MS });
      if (this.early.size > 32) this.early.delete(this.early.keys().next().value);
      return null;
    }
    return this.#told(w, was, rows, mine, build);
  }
  /** The notes of the waits heard early whose crew the copy (`rows`) shows this Soul in now, each once. */
  caught(rows, mine, build = () => false, at = Date.now()) {
    const out = [];
    for (const [id, { w, sequence, until }] of this.early) {
      const here = inCrew(rows, id, mine);
      if (!here && at < until) continue;
      this.early.delete(id);
      const said = here ? this.#told(w, undefined, rows, mine, build) : null;
      if (said) out.push({ ...said, ...(sequence === null ? {} : { sequence }) });
    }
    return out;
  }
  #told(w, was, rows, mine, build) {
    const leave = holdsMyLeave(w, mine), left = was !== undefined && holdsMyLeave(was, mine);
    // the same to this Soul: the same reason and what is in the way, or another reason in the same words (soulsimulation/soulsimulation#9915:
    // a part that stops for good under who stands there has a name of its own)
    // the same reason in other words is news where a member reads them (no body stands in the way): each once, whatever numbers are in them
    const alike = was !== undefined && was.why === w.why && was.body === w.body && was.thing === w.thing, key = w.tested === 'body' ? '' : waitKey(w.words);
    w.heard = new Set([...(alike ? was.heard : []), key]);
    const same = was !== undefined && ((alike && was.heard.has(key)) || memberWaitWords(rows, was, mine).why === memberWaitWords(rows, w, mine).why);
    // a word on others' leaves alone ends no wait of this Soul's own, which stands as it was said
    const own = same && left && !leave;
    this.now.set(w.activity, own ? was : w);
    if (this.now.size > 32) this.now.delete(this.now.keys().next().value);
    if (!leave && build(w.activity)) return null;
    // said again as another asks to leave: once is enough for one it was said to
    if (own || (same && left === leave)) return null;
    return memberWaitNote(rows, w, mine);
  }
  /** Whether the line of activity `id` still holds: it waits, and this Soul is in it. */
  holds(id, rows, mine) { return this.now.has(id) && inCrew(rows, id, mine); }
}
