// What a Soul is told of the activities it is in (0.135, the audit of #4700): who is in each, read from the copy's
// activity nodes (`../brief/copy.mjs` rows' `members`), and the world's words of them, which the view tier addresses
// to every member wherever it stands (`replica::activity::TO_MEMBERS`): a join, the start, a leave, the end, an expiry,
// a carry's set-down and a crew's readiness (#5412). Each is a plain function of the copy's rows, so it is read and
// tested on its own.
//
// An event as `wait` and `events` show it names the activity by its word (`dance`, `handshake`, `carry`), the Souls
// by name (`you` for this Soul), and keeps the ids beside them: `{"kind":"together","what":"joined","touch":"dance",
// "activity":"<id>","who":"Bo"}`, `{"kind":"carry","what":"set-down","activity":"<crew>","load":"rack beam 3",
// "why":"partner-left"}`.

import { touchOf } from './together.mjs';
import { crewNeeds, isCrew } from '../carry/carry.mjs';
import { decode, idText } from '../brief/copy.mjs';
import { printedAct } from '../check/offers.mjs';
import { valuesHelp } from './join.mjs';
import { nameSaid, UNKNOWN_HERE } from '../soul/clean.mjs';

/** The member events, by name: what each means for a member. */
export const MEMBER_EVENTS = Object.freeze({
  'souls:activity-joined': 'joined', 'souls:activity-started': 'started', 'souls:activity-left': 'left',
  'souls:activity-ended': 'ended', 'souls:activity-expired': 'expired', 'souls:carry-set-down': 'set-down',
  'souls:activity-ready': 'ready',
  // #5378: a member whose client was away two minutes, taken out by the world (field 3 its Soul, or
  // `souls:somebody` for one a member may not see: soulsimulation/soulsimulation#9552).
  'souls:member-gone': 'gone',
  // souls#7911: a member the world could not let out at an entry's end (field 2 why: the exit's refusal, or
  // `souls:still-held`); it keeps its place.
  'souls:not-released': 'not-released',
  // soulsimulation/soulsimulation#9110: a member of a hold crew (field 3 its body) that holds nothing yet, out of reach of
  // the part (2): where on its ground (4) it stands to hold it (5: [x, y, z] µm).
  'souls:hold-out-of-reach': 'hold-out-of-reach',
  // soulsimulation/soulsimulation#9552: a member (field 5 its body) whose hold on the part (2) is kept as it is, why (3)
  'souls:hold-kept': 'hold-kept',
});
/** soulsimulation/soulsimulation#9552: the world's words to one member about its hold (`../carry/hold-words.mjs`), each with the
 *  event's field that names that member's body. */
const SAID_TO = Object.freeze({ 'hold-out-of-reach': 3, 'hold-kept': 5 });
export const isHoldWord = (what) => Object.hasOwn(SAID_TO, what);
const ID = /^[0-9a-f]{32}-\d+$/;
const local = (v) => String(v).replace(/^[^:]*:/, '');
/** An event's list of ids as `wireEntry` gives it (a list it cannot write as JSON comes as its CBOR, in hex). */
export function idsOf(v) {
  if (Array.isArray(v)) return v;
  if (ID.test(String(v))) return [v];
  try { const d = decode(Buffer.from(String(v), 'hex')); return Array.isArray(d) ? d.map(idText) : []; } catch { return []; }
}

/** An event's place `[x, y, z]` µm as `[x, z]` metres (a list as `idsOf` reads one), or null. */
function placeOf(v) {
  let p = v;
  if (!Array.isArray(p)) try { p = decode(Buffer.from(String(v), 'hex')); } catch { return null; }
  return Array.isArray(p) && p.length === 3 && p.every((n) => Number.isFinite(Number(n))) ? [p[0], p[2]].map((n) => Math.round(Number(n) / 10_000) / 100) : null;
}

/** An activity's word from its kind: `conversation`, `give`, `carry`, a touch (`handshake`) or another activity's word
 *  (`group-jumping-jacks`); null for a kind that is no activity. */
export function activityWord(kind) {
  const plain = String(kind ?? '').split('@')[0];
  if (plain === 'souls:conversation') return 'conversation';
  if (plain === 'souls:give') return 'give';
  if (isCrew(plain)) return 'carry';
  return touchOf(plain);
}

/** The event kind an activity's word goes by: its own command's (`converse`, `give`, `carry`), else `together`. */
const kindOfWord = (word) => (['conversation', 'give', 'carry'].includes(word) ? word : 'together');
/** The command that leaves an activity of any word (souls#6477: one `leave` for every activity). */
export const leaveOf = (word, id) => `leave ${id}`;

/**
 * The member events of an entry (`wireEntry`'s JSON) as raw notes for `wait`, ids unnamed: `{kind: "activity", what,
 * activity, who?, why?, load?}`. `mine`: the ids that are this Soul (its Soul's, its body's). Its own join is left out
 * (its accept's receipt says it); a leave that removes the activity is its end. `over`: its time is up and the world
 * lets each holder out (#8306): who still holds a place there is told to leave, asked when the note is handed over.
 */
export function memberNotes(entry, mine) {
  const out = [];
  for (const ev of entry.events ?? []) {
    let what = MEMBER_EVENTS[ev.name];
    if (!what) continue;
    const f = ev.fields ?? {}, activity = ID.test(String(f[1] ?? '')) ? f[1] : entry.node;
    const who = what === 'gone' ? (ID.test(String(f[3] ?? '')) ? f[3] : null) : (entry.actor ?? null);
    if (what === 'joined' && mine.includes(who)) continue;
    if (isHoldWord(what) && !mine.includes(f[SAID_TO[what]])) continue; // another member's
    const stand = what === 'hold-out-of-reach' ? placeOf(f[5]) : null;
    if (what === 'left' && entry.removed?.includes(activity)) what = 'ended';
    const why = what === 'set-down' || what === 'hold-kept' ? f[3] : what === 'ended' || what === 'not-released' ? f[2] : undefined;
    out.push({
      kind: 'activity', what, activity,
      ...(who && (what === 'joined' || what === 'left' || what === 'gone') ? { who } : {}),
      ...(what === 'gone' && who === null ? { note: 'a member is gone: their client was away two minutes' } : {}),
      ...(typeof why === 'string' ? { why: local(why) } : {}),
      ...((what === 'set-down' || what === 'ready' || isHoldWord(what)) && ID.test(String(f[2] ?? '')) ? { load: f[2] } : {}),
      // souls#6929: an activity the world says is over names the one command each member sends next (field 3,
      // `souls:leave`): its leave of the thing in field 1.
      ...(what === 'ended' && local(f[3] ?? '') === 'leave' ? { next: `it is over: \`leave ${activity}\`` } : {}),
      // #8306: the end of a timed thing tied to where it is held (field 2 `souls:entry-ended`), told to each holder
      // before the world starts its role's own exit; or the world's word that the exit was refused (`not-released`).
      // #8522: field 5 the timed thing whose end it was (a calendar item), so the notice can name it and its end.
      ...((what === 'ended' && local(f[2] ?? '') === 'entry-ended') || what === 'not-released' ? { over: true, ...(ID.test(String(f[5] ?? '')) ? { event: f[5] } : {}) } : {}),
      ...(what === 'hold-out-of-reach' ? { ...(stand ? { stand_at: stand } : {}),
        next: `you do not hold it yet: stand${stand ? ` at ${stand.join(',')}` : ' at its end'} with your hands free (\`carry grip ${ID.test(String(f[2] ?? '')) ? f[2] : '<load>'} <left|right>\`): your hands go on when you arrive` } : {}),
      // #5412: the step the crew is ready for (`carry:lift`, `part:take`, `part:unseat`)
      ...(what === 'ready' && typeof f[3] === 'string' ? { step: f[3] } : {}),
    });
  }
  return out;
}

/**
 * The things whose turn this Soul holds now (souls#6485): each row whose kind entry names a turn in `roles.now.floor`
 * (a link of most one, passed round its players) and whose links of that kind end at this Soul or its body. `mine`:
 * this Soul's ids; `entryOf(row)`: a row's kind entry.
 */
export function turnsHeld(rows, { mine, entryOf }) {
  const out = new Set();
  for (const r of rows.values()) if (floorHolders(r, entryOf(r))?.some((id) => mine.includes(id))) out.add(r.id);
  return out;
}

/** The ids that hold a thing's turn (its entry's `roles.now.floor` link); null for a thing with none. */
function floorHolders(r, e) {
  const floor = e?.roles?.now?.floor, ns = nsOf(e);
  return r.linked && typeof floor === 'string' && ns ? r.linked[`${ns}:${floor}`] ?? [] : null;
}
const nsOf = (e) => String(e?.kind ?? '').split(':')[0];

/** Whether a form of an entry gives or ends its turn: an effect on the link `roles.now.floor` names. */
export function passesFloor(e, form) {
  const floor = e?.roles?.now?.floor;
  return typeof floor === 'string' && (e.forms?.[form]?.effects ?? []).some((x) => x.link === floor);
}

/**
 * soulsimulation#9141: the act that passed a turn, only where it is the one act that explains the thing's links as read
 * before and after (`floorsOf`'s, both with `links(name)`); else null. For a pass whose act's end was not heard
 * (`actOfPass`).
 * → `{act}`: the one who had the turn has a link it had not (a card played puts its player on top), which one act alone
 * gives as it ends its actor's turn; or another act gives it too, to the holder of the turn, who keeps the turn, and
 * every other end of the turn takes it from all. `{act, by}`: one act alone gives the turn, to the one who does it (a
 * floor taken). A member that left meanwhile may have passed a link on, so nothing is named; one that left and joined
 * again between the two readings is not seen.
 */
export function actThatPassed(e, before, after) {
  const floor = e?.roles?.now?.floor, forms = Object.entries(e?.forms ?? {}).map(([name, f]) => ({ name, who: f.who?.link, effects: f.effects ?? [] }));
  if (before.holder === null || [...before.members].some((m) => !after.members.has(m))) return null;
  const takes = (f, link, from) => f.effects.some((x) => x.change === 'unlink' && x.link === link && (!from || x.from === from));
  const toActor = (f, link) => f.effects.some((x) => x.change === 'link' && x.link === link && x.from === 'actor');
  const staying = forms.filter((f) => f.who === floor || !takes(f, f.who, 'actor')); // the others leave a role: `members` shows it
  const givers = (link) => staying.filter((f) => f.effects.some((x) => x.link === link && (x.change === 'link' || x.to?.next)));
  const ends = staying.filter((f) => takes(f, floor));
  const proves = (f, link) => f.who === floor && toActor(f, link) && givers(link).every((x) => x === f || (x.who === floor && toActor(x, link) && !ends.includes(x)))
    && (givers(link).length === 1 || ends.every((x) => x === f || takes(x, link, 'all')));
  const f = ends.find((x) => x.effects.some(({ link }) => link && link !== floor && proves(x, link) && !before.links(link).includes(before.holder) && after.links(link).includes(before.holder)));
  if (f) return { act: f.name };
  const to = givers(floor);
  return after.holder !== null && to.length === 1 && toActor(to[0], floor) ? { act: to[0].name, by: after.holder } : null;
}

/**
 * soulsimulation#8122: the ends of acts heard (`endedAct`), for the turns they passed. An end is an entry of its own, written
 * after what its act changed, in the same tick for all but a form that writes before it is over (worldd's `write_forms`);
 * a copy's version is cut at a tick's end. So an end bears on a pass only once the copy is past it, and is then dropped.
 * A copy can still come between the two, past the change and not past its end (seen in a world under load: the floor's
 * yield ended at entry 539, heard, and the copy was at 538). The note of such a pass waits for the copy (`FloorsRead`).
 */
export class ActsTold {
  names = false; // whether this world names acts: one from before the fields never does
  ends = []; // {act, thing, who, seq}, oldest first; act and thing null for an act the world does not name
  heard(end, seq) { this.names ||= end.act !== null; this.ends.push({ ...end, seq }); }
  /** The ends that can bear on `thing`'s pass in a copy at `version` (after entry n a copy is at n + 1): those at it and
   *  the unnamed, no later than the copy; none in a world that names no act. */
  at(thing, version) { return this.names ? this.ends.filter((a) => a.seq < version && (a.act === null || a.thing === thing)) : []; }
  /** The turns were read from a copy at `version`: the ends it is past have borne on them. */
  read(version) { this.ends = this.ends.filter((a) => a.seq >= version); }
  /** The pass of `thing` whose act ended at `seq` is told: no later pass is that act's, nor one before it. */
  spent(thing, seq) { this.ends = this.ends.filter((a) => a.thing !== thing || a.seq > seq); }
  /** The stream did not resume: the world may have started again from an older seal, and its entries count again from there. */
  forget() { this.ends = []; }
}

/** Whether the links fit `h`'s act as what passed the turn: one only the turn's holder does was done by the one who had it;
 *  one that takes the turn left it with the one who did it; one that gives it to nobody left it with nobody. So an end
 *  that comes later than its change is not taken for the next pass. */
function fitsPass(e, h, before, after, is) {
  const floor = e.roles.now.floor, form = e.forms[h.act], gives = form.effects.filter((x) => x.link === floor && x.change === 'link');
  if (form.who?.link === floor && !is(h.who, before.holder)) return false;
  return gives.length ? !gives.every((x) => x.from === 'actor') || (after.holder != null && is(h.who, after.holder)) : after.holder == null;
}

/**
 * The act that passed a turn, read from `heard`, the ends that can bear on it (`ActsTold.at`): the one act the world
 * named whose form gives or ends the turn, where the links read fit it (`fitsPass`). None when it named two, or when a
 * member's act ended unnamed, as that may have passed it. With no such end heard (a member too far from the one who
 * acted, a world that names none) the links tell (`actThatPassed`). `is(a, b)`: whether two ids are one Soul's, as an end names a body and a link may name its Soul.
 * → `{act}`, or `{act, by}` when another than the one who had the turn did it; null.
 */
export function actOfPass(e, before, after, heard, is = (a, b) => a === b) {
  if (before.holder === null || heard.some((h) => h.act === null && [...before.members].some((m) => is(m, h.who)))) return null;
  const passed = heard.filter((h) => h.act !== null && passesFloor(e, h.act));
  if (!passed.length || (passed.length === 1 && !fitsPass(e, passed[0], before, after, is))) return actThatPassed(e, before, after);
  return passed.length > 1 ? null : { act: passed[0].act, ...(is(passed[0].who, before.holder) ? {} : { by: passed[0].who }) };
}

/** The roles of an entry whose holders can hold its turn, by its forms: the role a form is for when it links its actor
 *  to the turn (a speaker takes the floor), and the role a turn goes to the next of (a player, after a card: `from` or
 *  `to` `{next}`). */
export function canHoldFloor(e) {
  const floor = e?.roles?.now?.floor, out = new Set();
  for (const f of Object.values(e?.forms ?? {})) for (const x of f.effects ?? []) {
    if (x.link !== floor) continue;
    if (x.change === 'link' && x.from === 'actor') out.add(f.who?.link);
    out.add(x.to?.next).add(x.from?.next);
  }
  return new Set([...out].filter((k) => k !== undefined && k !== 'now' && e.roles?.[k]));
}

/**
 * soulsimulation#9141: whose turn it is at each thing with a turn (`roles.now.floor`) where this Soul holds a role:
 * id → `{holder, members, can, entry, links}`, the holder's id (null: nobody's), the ids that hold a role there, whether
 * this Soul's role can hold the turn (`canHoldFloor`), the kind's entry and the ids at each link of the thing. A turn that is itself a role (a talk's speaker, a band's leader) passes by a
 * join or a leave of that role, which `leadNotes` tells: left out.
 */
export function floorsOf(rows, { mine, entryOf }) {
  const out = new Map();
  for (const r of rows.values()) {
    const e = entryOf(r), held = floorHolders(r, e);
    if (!held || e.roles[e.roles.now.floor]) continue;
    const of = (k) => r.linked[`${nsOf(e)}:${k}`] ?? [], members = new Set(Object.keys(e.roles).filter((k) => k !== 'now').flatMap(of));
    if (mine.some((id) => members.has(id))) out.set(r.id, { holder: held[0] ?? null, members, can: [...canHoldFloor(e)].some((k) => of(k).some((id) => mine.includes(id))), entry: e, links: of });
  }
  return out;
}

/**
 * soulsimulation#9141: one note for each thing whose turn passed between two readings (`floorsOf`) while this Soul was a
 * member and still is: who had it (`had`), who has it (`has`) and `why`, only as far as the links show it: `left` (the
 * one who had it holds no role there now), `act` (a card played, a floor taken: which act, by its own name, and `by` whom
 * when another did it) or `ended` (its turn is over, and nothing says how). The act is the world's word where this
 * Soul heard it (`told(id)`, asked once for each pass: `actOfPass`), else what the links prove. Another's turn may
 * have come and gone between; a turn that begins has no `had`. Its new holder is told by `turnNotes` instead.
 * One that would be told with no act is left out when `wait(id, was, at)` takes it, to be told later (`FloorsRead`).
 * `wakes`: whether it ends a `wait` (a wake costs an owner tokens): for a member who can hold this turn, unless its own
 * act passed it (`own(id)`, asked once for each pass, this Soul's new turn included). It wakes no listener: no `try`.
 * → [{note, wakes}]
 */
export function floorNotes(rows, before, now, mine, own = () => false, told = () => [], wait = () => false) {
  const is = oneSoul(rows), out = [];
  for (const [id, at] of now) {
    const { holder, members, can } = at, was = before.get(id);
    if (!was || was.holder === holder) continue;
    const had = was.holder === null ? null : nameIn(rows, was.holder, mine), has = holder === null ? null : nameIn(rows, holder, mine);
    const why = had === null ? null : was.members.has(was.holder) && !members.has(was.holder) ? 'left' : 'ended';
    const act = why === 'ended' ? actOfPass(at.entry, was, at, told(id), is) : null;
    if (why === 'ended' && !act && !mine.includes(holder) && wait(id, was, at)) continue;
    const mineDidIt = own(id);
    if (mine.includes(holder)) continue;
    const by = act?.by ? nameIn(rows, act.by, mine) : null, tookIt = by !== null && holder !== null && is(act.by, holder);
    const [hadSaid, hasSaid, bySaid] = [had, has, by].map((n) => (n === null ? null : nameSaid(n)));
    const how = why === 'left' ? `${hadSaid} left; ` : why ? `${had === 'you' ? 'your' : `${hadSaid}'s`} turn ended${!act || tookIt ? '' : ` by ${by === null ? '' : `${by === 'you' ? 'your' : `${bySaid}'s`} `}${act.act}`}; ` : '';
    out.push({ wakes: can && !mineDidIt, note: { kind: 'turn', what: 'turn-passed', thing: id, ...(rows.get(id)?.name ? { name: rows.get(id).name } : {}),
      ...(had ? { had } : {}), ...(has ? { has } : {}), ...(why ? { why: act ? 'act' : why } : {}), ...(act ? { act: act.act, ...(by ? { by } : {}) } : {}), note: `turn: ${how}${has ? `${hasSaid}'s turn${tookIt ? `, by ${act.act}` : ''}` : "nobody's turn now"}` } });
  }
  return out;
}

/** Whether two ids are one Soul's: an end names a body, and a link may name its Soul. */
const oneSoul = (rows) => (a, b) => a === b || rows.get(a)?.soul === b || rows.get(b)?.soul === a;

/** The longest a pass's note waits for the copy to be past the end of its act, ms (a world under load: about 260). */
export const PASS_WAIT_MS = 2000;

/**
 * The turns as last read (`before`, `floorsOf`) and the notes of their passes, each told once. soulsimulation#8122: a pass
 * that would be told with no act, while the end of the one act that fits it is heard and only the copy is not past it
 * yet (`ActsTold`), waits: until the copy is past that end, the turn passes again, or PASS_WAIT_MS are over. It is then
 * told from the two readings it was seen between, with the act if the copy is past its end, else without. A pass whose
 * act's end was not heard waits for nothing, and a new turn of this Soul's own is `turnNotes`' and never waits.
 */
export class FloorsRead {
  before = new Map();
  waiting = new Map(); // id → {was, at, end, due, own}
  /** The notes (`floorNotes`) of a copy at `version` whose turns are `now`. `own(id)`: asked once for each pass, when it is seen. */
  read(rows, now, mine, acts, version, own = () => false, ms = Date.now()) {
    const out = [];
    for (const [id, w] of this.waiting) {
      const again = now.get(id)?.holder !== w.at.holder;
      if (!again && version <= w.end && ms < w.due) continue;
      // passed again since: of the ends the copy is past, those that fit this pass
      const heard = acts.at(id, version).filter((h) => !again || h.act === null || (passesFloor(w.at.entry, h.act) && fitsPass(w.at.entry, h, w.was, w.at, oneSoul(rows))));
      out.push(...this.#tell(rows, id, w, mine, acts, heard));
    }
    const wait = (id, was, at) => {
      const ends = acts.at(id, Infinity), end = ends.filter((h) => h.act !== null && passesFloor(at.entry, h.act));
      if (end.length !== 1 || end[0].seq < version || !actOfPass(at.entry, was, at, ends, oneSoul(rows))) return false;
      this.waiting.set(id, { was, at, end: end[0].seq, due: ms + PASS_WAIT_MS, own: own(id) });
      return true;
    };
    out.push(...floorNotes(rows, this.before, now, mine, own, (id) => acts.at(id, version), wait));
    this.before = now;
    acts.read(version);
    return out;
  }
  /** The notes whose time is over, without the act: for when the copy is being compared, and no turn can be read. */
  late(rows, mine, acts, ms = Date.now()) { return [...this.waiting].flatMap(([id, w]) => (ms < w.due ? [] : this.#tell(rows, id, w, mine, acts, []))); }
  /** When the first waiting note is told at the latest, ms; null: none waits. */
  due() { return this.waiting.size ? Math.min(...[...this.waiting.values()].map((w) => w.due)) : null; }
  #tell(rows, id, w, mine, acts, heard) {
    this.waiting.delete(id);
    acts.spent(id, w.end);
    return floorNotes(rows, new Map([[id, w.was]]), new Map([[id, w.at]]), mine, () => w.own, () => heard);
  }
}

/** The `your turn` notes for `wait` (souls#6485): one for each thing whose turn this Soul holds now and did not before.
 *  `info`: id → more of the note (souls#7921: the `role` whose turn it is and `yours`, its own acts there). */
export function turnNotes(rows, before, now, info = new Map()) {
  return [...now].filter((id) => !before.has(id)).map((id) => ({ kind: 'turn', what: 'your-turn', thing: id, ...(rows.get(id)?.name ? { name: rows.get(id).name } : {}), ...info.get(id), note: 'your turn' }));
}

/** #8373: the `your move` notes for `wait`: one for each thing where a move became open to this Soul since `before`
 *  (`movesHeld`: id → [form]), naming the first such move in the entry's order and its command
 *  with what it must be given (soulsimulation#9215). */
export function moveNotes(rows, before, now, entryOf = () => null) {
  const out = [];
  for (const [id, forms] of now) {
    const was = before.get(id) ?? [], opened = forms.filter((f) => !was.includes(f));
    if (!opened.length) continue;
    const entry = entryOf(rows.get(id) ?? {}), help = valuesHelp(entry, opened[0]);
    out.push({ kind: 'move', what: 'your-move', thing: id, ...(rows.get(id)?.name ? { name: rows.get(id).name } : {}), moves: forms, command: printedAct(id, entry, opened[0]), ...(help ? { help } : {}), note: 'your move' });
  }
  return out;
}

export { UNKNOWN_HERE };

/** A Soul's or a thing's name in the copy: `you` for this Soul; a Soul by its body's name; else
 *  that the copy does not name it. */
export function nameIn(rows, id, mine = []) {
  if (mine.includes(id)) return 'you';
  return rows.get(id)?.name ?? [...rows.values()].find((r) => r.soul === id)?.name ?? UNKNOWN_HERE;
}

/**
 * An event as `wait` shows it (`kinds`: activity ids to their kinds, kept from copies before this one, for one that
 * has gone): an offer's `from` by name (`from_id` its body); an answer to this Soul's offer, or a member event, under
 * its activity's own kind and word; who and what by name. Every other event as it is.
 */
export function shownEvent(rows, e, { mine = [], kinds = new Map(), worldSteps = false, build = null } = {}) {
  const kindOf = (id) => rows.get(id)?.kind ?? kinds.get(id);
  const named = (id) => nameIn(rows, id, mine);
  if (e.what === 'offered' || e.what === 'invited') return e.from ? { ...e, from: named(e.from), from_id: e.from } : e;
  // An answer to an offer of this Soul's, or the lapse of one it was asked (`from`, and `word` from that offer's own
  // event): the conversation's id names any offer (`../converse/converse.mjs`).
  const answer = e.kind === 'conversation' && (e.what === 'declined' || e.what === 'lapsed');
  if (e.kind !== 'activity' && !answer) return e;
  const id = answer ? e.conversation : e.activity, word = activityWord(kindOf(id)) ?? e.word ?? null;
  const kind = word ? kindOfWord(word) : e.kind;
  const { kind: _, conversation: __, activity: ___, word: ____, ...rest } = e;
  const from = e.from ? named(e.from) : null, who = e.who !== undefined ? idsOf(e.who).map(named).join(', ') : null;
  return {
    kind, ...rest, ...(kind === 'conversation' ? { conversation: id } : { activity: id }),
    ...(kind === 'together' ? { touch: word } : {}),
    ...(from ? { from, from_id: e.from } : {}),
    ...(who !== null ? { who } : {}),
    ...(e.load ? { load: named(e.load), load_id: e.load } : {}),
    ...noteOf(e, { word: word ?? 'activity', id, from: from && nameSaid(from), who: who && idsOf(e.who).map((w) => nameSaid(named(w))).join(', '), worldSteps, build: build && { ...build, still: inBuild(rows, build.id, e, mine) }, still: inIt(rows, id, mine), others: othersIn(rows, id, [...mine, ...(e.who !== undefined ? idsOf(e.who) : [])]) }),
  };
}

/** The members of activity `id` the copy holds now, by name, but those in `not` (this Soul, and one who just left). */
/** Whether the copy shows this Soul still in activity `id` (an event may be read long after it came). */
const inIt = (rows, id, mine) => Boolean(rows.get(id)?.members?.some((m) => mine.includes(m.body) || mine.includes(m.soul)));
/** Whether those event `e` names (this Soul, for one that names nobody) are all still members of the build `id`. */
const inBuild = (rows, id, e, mine) => (e.who !== undefined ? idsOf(e.who).map((w) => (mine.includes(w) ? mine : [w])) : [mine])
  .every((ids) => rows.get(id)?.members?.some((m) => ids.includes(m.body) || ids.includes(m.soul)));
/** Only a `together` activity's roles claim the body; a conversation's or a give's claim a voice, a crew's its hands. */
const holds = (word) => (kindOfWord(word) === 'together' ? ', and it holds you (other acts are refused) until you leave' : '');
const othersIn = (rows, id, not) => (rows.get(id)?.members ?? []).filter((m) => !not.includes(m.body) && !not.includes(m.soul)).map((m) => nameIn(rows, m.body));

/** What happened and what this Soul can do next, in plain words, for a lapse of an offer it was asked and for another
 *  member's leave; nothing for the rest, whose fields say it. */
function noteOf(e, { word, id, from, who, worldSteps, build, still, others }) {
  // soulsimulation/soulsimulation#10059: the world forms a crew for each part of a build and ends it with the part: nobody has left the build
  if (build?.still && e.what === 'left' && who) return { note: `${who === 'you' ? 'you are' : `${who} ${idsOf(e.who).length > 1 ? 'are' : 'is'}`} done in the crew for this part, and still in the ${build.word}` };
  if (build?.still && e.what === 'ended') return { note: `the crew for this part is over, not the ${build.word}` };
  if (e.what === 'lapsed' && from) {
    return { note: e.pair
      ? `you accepted ${from}'s ${word}, but it never started before it ran out: it is over, nothing to leave`
      : `${from}'s ${word} offer ran out before you answered: it is gone, so accept would be refused; ask ${from} yourself if you still want to` };
  }
  if (e.what === 'gone' && who) return { note: `${who} was taken out of the ${word}: their client was away two minutes` };
  if (e.what === 'left' && who && who !== 'you') {
    if (!still || worldSteps) return { note: `${who} left the ${word}` };
    return { note: `${who} left the ${word}; ${others.length ? `you are still in it with ${others.map((o) => nameSaid(o)).join(', ')}` : 'you are the only one left in it'}${holds(word)}: ${leaveOf(word, id)}` };
  }
  return {};
}

/** The activities the copy shows this Soul in (`mine`: its Soul's id and its body's): `[{id, word, started, role,
 *  with: [{name, role, body}]}]`. */
export function activitiesOf(rows, mine, movesOf = () => null) {
  const out = [];
  for (const r of rows.values()) {
    const me = r.members?.find((m) => mine.includes(m.body) || mine.includes(m.soul));
    if (!me) continue;
    const others = r.members.filter((m) => m !== me).map((m) => ({ name: nameIn(rows, m.body, mine), role: local(m.role), body: m.body }));
    const moves = r.started && others.length ? movesOf(r.kind, local(me.role)) : null;
    out.push({ id: r.id, word: activityWord(r.kind) ?? r.name, started: Boolean(r.started), role: local(me.role), with: others, ...(moves ? { moves } : {}) });
  }
  return out;
}

/** The others in an activity, by name: the first three, and how many more. */
export const withWhom = (others) => {
  const names = others.slice(0, 3).map((m) => nameSaid(m.name)).join(', ');
  return others.length > 3 ? `${names} and ${others.length - 3} more` : names;
};

/** `look`'s lines for them: "you are in dance with Bo (started); to go: leave <id>". Alone in one, the line
 *  says plainly why and what to do: an offer of this Soul's no one has taken yet, or one the others have left.
 *  `movesOf(kind, role)`: what the world has a member in that role do (`movesOfRole`): a Soul that was not told sent the same
 *  act itself, was refused `claim-taken`, and told its owner it could not dance while both danced. */
export function doingLines(rows, mine, movesOf) {
  return activitiesOf(rows, mine, movesOf).map((a) => {
    const leave = leaveOf(a.word, a.id);
    if (!a.with.length) {
      return a.started
        ? `you are alone in ${a.word}: the others left${holds(a.word)}: ${leave}`
        : `you offered ${a.word} and no one has accepted yet: wait for an answer, or take it back: ${leave}`;
    }
    return `you are in ${a.word} with ${withWhom(a.with)} (${a.started ? 'started' : 'not started yet'})${a.moves ? `, and the world makes your moves in it (${a.moves}): you send none for it` : ''}; to go: ${leave}`;
  });
}

/** `inspect` of an activity: its word, state, members with their roles, and the act that leaves it. */
export function activityCard(rows, row, mine) {
  if (!row?.members) return null;
  const word = activityWord(row.kind) ?? row.name;
  return {
    activity: word, started: Boolean(row.started),
    members: row.members.map((m) => ({ name: nameIn(rows, m.body, mine), role: local(m.role), body: m.body })),
    leave: leaveOf(word, row.id),
  };
}

/**
 * `inspect` of a thing whose entry has slots for things (a rack bay): each slot, what fills it (by name and id) or
 * what it takes and how many carry that (`crewNeeds` of the part's entry, as the world reads it), and how many are
 * left to fill; with every slot filled, `status: "built"`. Each empty slot also says, from the world's own check
 * (the bay's `waits`, `../brief/copy.mjs`): `can_seat: "now"`, or the empty slots it `waits_on`, shown only where the
 * copy agrees (each slot it names is empty); `build_waits: "here"` in place of the first where the world says that its build waits at that very
 * slot (`waitOf`'s `place`): it waits on no other slot, but nothing got there; and the crew `bringing` a part to it (a crew whose `goal` names it).
 * `slotOf(id)`: a node's slot number (from 1, as the entry lists them); `entryOf(kind)`: a kind's entry on this machine
 * (none: its hands are not said). Null for a thing with no such slots.
 */
export function slotsCard(rows, row, entry, slotOf, entryOf = () => null) {
  const names = Object.keys(entry?.slots ?? {});
  if (!names.some((n) => entry.slots[n]?.admits === 'thing')) return null;
  const inside = [...rows.values()].filter((r) => r.parent === row.id);
  const filled = new Set(inside.map((r) => slotOf(r.id)).filter((k) => k != null));
  // The world's statement is used only while it agrees with the copy: it names no filled slot (one filled since it
  // was written: a creator's edit, a frame laid down) and each slot it waits on is empty.
  const stated = row.waits && ![...row.waits.keys()].some((k) => filled.has(k)) ? row.waits : null;
  const crews = [...rows.values()].filter((r) => r.goal?.bay === row.id);
  const waitsAt = new Set([...rows.values()].filter((r) => r.wait?.place && (r.parent === row.id || rows.get(r.memberActivity)?.parent === row.id)).map((r) => r.wait.place));
  const slots = names.map((name, k) => {
    const s = entry.slots[name], held = inside.filter((r) => slotOf(r.id) === k + 1);
    if (held.length) return { slot: name, holds: held.map((h) => `${nameSaid(h.name)} (${h.id})`).join(', ') };
    const takes = (s.kinds ?? []).map((kd) => local(kd).replace(/_/g, ' '));
    const hands = [...new Set((s.kinds ?? []).map((kd) => entryOf(kd)).filter(Boolean).map(crewNeeds))];
    const waits = stated?.get(k + 1), first = waits?.every((n) => !filled.has(n)) ? waits : null;
    const bringing = crews.filter((c) => c.goal.slot === k + 1).map((c) => {
      const lead = c.members?.find((m) => /:front$/.test(m.role)) ?? c.members?.[0], load = [...rows.values()].find((r) => r.parent === c.id);
      return `${lead ? `${nameSaid(nameIn(rows, lead.body))}'s crew` : 'a crew'} (${c.id})${load ? ` with ${nameSaid(load.name)}` : ''}`;
    });
    return {
      slot: name, empty: true, ...(takes.length ? { takes: takes.join(' or ') } : {}),
      ...(hands.length ? { hands: hands.length === 1 ? hands[0] : hands.join(' or ') } : {}),
      ...(first ? (first.length ? { waits_on: first.map((n) => names[n - 1] ?? String(n)).join(', ') } : waitsAt.has(k + 1) ? { build_waits: 'here' } : { can_seat: 'now' }) : {}),
      ...(bringing.length ? { bringing: bringing.join(', ') } : {}),
    };
  });
  const left = slots.filter((s) => s.empty);
  const line = (s) => `${s.slot}${s.takes ? `: a ${s.takes}` : ''}${s.hands ? `, ${s.hands} hands` : ''}`
    + `${s.can_seat ? ', can be seated now' : s.build_waits ? ', its build waits here' : s.waits_on ? `, waits on ${s.waits_on}` : ''}${s.bringing ? `; being brought by ${s.bringing}` : ''}`;
  return { slots, built: `${slots.length - left.length} of ${slots.length} slots filled`, ...(left.length ? { left: left.map(line) } : { status: 'built' }) };
}
