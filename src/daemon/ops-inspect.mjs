// `inspect`, the other offer after a refused act (R1b) and `history` (part of the resident daemon, daemon.mjs,
// moved here by #6098).

import { borrows, loadOf, movedBy } from '../carry/carry.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { shownState, STATE_WORDS_NOTE } from './shown.mjs';
import { idText, posesOf, rowsOf } from '../brief/copy.mjs';
import { climbOffers, rowsWithPlaces, waysOf } from '../view/ways.mjs';
import { related } from './browse.mjs';
import { nearestIds, offersOf, rowOfId } from '../check/offers.mjs';
import { noLineOf } from '../check/no-line.mjs';
import { noReachOf, unreachedForms } from '../check/no-reach.mjs';
import { history } from '../history/history.mjs';
import { thingOf as actedOn } from '../soul/digest.mjs';
import { readLog, soulDirOf } from '../memory/memory.mjs';
import { activityCard, slotsCard } from '../together/members.mjs';
import { ownSlotsOf, takeDownLine } from '../together/join.mjs';
import { keptEdits } from './ops-creator.mjs';
import { planNow } from './ops-together.mjs';
import { metresFrom, spotOf } from './reads.mjs';
import { argWords } from './ranked.mjs';
import { activityTry, againTry, amountTry, crewTry, fullHandsTry, goneTry, handsAt, handTry, holdsLink, intoHand, moveRoles, namedTry, selectedTry, joinTry, mayBySelf, memberTry, movesTry, putTry, stepIn, walkedFor } from './refusal.mjs';
import { ARCHIVED } from './archived.mjs';
import { actsOf, ID } from './intents.mjs';
import { thingParts } from '../find/find.mjs';
import { eachGround } from '../check/area-named.mjs';
import { ownerSaid } from '../check/who.mjs';
import { exactlyNamed, oneOfName } from '../find/exact.mjs';
import { titledRows } from '../brief/brief.mjs';
import { whatSaid } from '../brief/customs.mjs';
import { fetchFresh } from '../home/fetch.mjs';
import { arePlain, cleanName, nameSaid } from '../soul/clean.mjs';

// The daemon's own names this file uses (daemon.mjs gives them once, before its first command): its constants and
// functions as they are, and through `daemon` the version its answers are at (at).
let readAge, closing, copy, heldKinds, heldState, home, logged, ME, mineIn, namedRows, NS, receipts, seat, soul, unreachedNow, drivesHere, verdicts, findOne, asleepNow, daemon;
export function bind(d) {
  ({ readAge, closing, copy, heldKinds, heldState, home, logged, ME, mineIn, namedRows, NS, receipts, seat, soul, unreachedNow, drivesHere, verdicts, findOne, asleepNow, daemon } = d);
}

/** The middle of place `id` drawn as an area, [x, z] metres, from its outline in the copy; null for any other row, and
 *  false for a place on a storey (its `within`, the ground 0) this Soul's body is not on. */
function areaMiddle(id) {
  const rows = rowsOf(copy), spot = spotOf(rows, id), body = [...rows.values()].find((x) => x.soul === ME);
  const storey = rows.get(id)?.within;
  if (spot?.ring && !(storey && storey.level === undefined) && (storey?.level ?? 0) !== (body?.level ?? 0)) return false;
  return spot?.ring ? [spot[0], spot[2]].map((um) => Math.round(um / 1e4) / 100) : null;
}

/** The world's answers to an act its own Soul ended (`stop`), also where the act had already sat it down. */
const OWN_STOP = new Set(['act.stopped', 'act.stopped-still-seated']);

/**
 * R1b: for an act the world refused, one other offer of the thing or place it named first (`thingOf`'s offers, from
 * this machine's kind entries) that would work: the first the form rules pass on the copy (`yes`), else the first they
 * cannot judge here (`unknown`, a move such as a sit); never one they refuse, one needing arguments it has no default
 * or choice for, nor the verb that was refused. Walking there comes last. Null when there is none. A refusal no other
 * offer can answer gives the refused act again, with what to do first: `not_held` (pick it up), `resource-held` (rise),
 * `thing-reserved` (wait until it is free) and `place-taken` (at a place that is free). A refused move on a thing
 * with roles (souls#7920) gives `join <id>` when this Soul holds none, and never names a role's act it does not hold.
 * soulsimulation#8796: what the thing allows and what this Soul is to it decide: an act only a role's holder sends gives
 * its join, an act of the body's on a thing (a `pick_up`) another of the body's that moves it, or nothing: never a
 * gesture, nor a form of a link this Soul does not hold.
 */
export function suggestionFor(r) {
  if (r.answers.at(-1)?.reason === ARCHIVED) return null; // soulsimulation#9693: nothing can be done in an archived world
  if (OWN_STOP.has(r.answers.at(-1)?.reason)) return null; // this Soul (or its owner) ended it: nothing is left to mend
  const target = String(r.target ?? '').split(' ')[0];
  const same = againTry(r);
  if (same !== undefined) return same;
  // Held by an activity, or an activity's own verb: the activity's next step (`refusal.mjs`), not another offer.
  const held = activityTry(r, { rows: rowsOf(copy), logged });
  if (held !== undefined) return held;
  // soulsimulation#8826: a set-down past the body's reach: walk to what it named, never another offer of the thing held
  const put = putTry(r, { middle: areaMiddle });
  if (put !== undefined) return put;
  // soulsimulation#8277: refused for naming no thing: the act on one, never nothing
  const named = namedTry(r, { nearest: nearestOffering });
  if (named !== undefined) return named;
  // soulsimulation#8531: the thing is gone since it was seen: the same act on the nearest that offers it, or a find; one
  // this Soul's copy still shows in a container closed to it: the container's own act
  const gone = goneTry(r, { nearest: (word) => nearestOffering(word, { not: target, open: true }), shut: shutAct });
  if (gone !== undefined) return gone;
  if (!ID.test(target)) return null;
  const t = thingOf(target);
  if (!t.ok) return null;
  const verb = String(r.verbs[0] ?? '').replace(/^.*:/, ''), again = verb === 'walk' ? target : `${verb}:${target}`;
  // the same act with all it was given: a seat it named stays the seat asked for
  const whole = argWords(r.args), asGiven = `${again}${whole ?? ''}`, all = whole === null ? ' with all you gave it' : '';
  // held for a moment by another Soul's act: the same act once it is free, at the place it named
  const freed = r.answers.at(-1)?.reason === 'thing-reserved' ? { act: asGiven, name: verb, checked: 'unknown', why: `held by another Soul's act: wait until it is free, then send it again${all}` } : null;
  // soulsimulation#8451: a refused join of one of the thing's roles: only the refusal's own next step, never another
  // of its offers (a `leave_<role>` of a role the Soul does not hold)
  // (a thing the world says to look for first is its own next step, soulsimulation#10067)
  const joined = r.answers.at(-1)?.step?.find ? undefined : joinTry(r, t.entry);
  // a place in a game (`play`) is held for a moment as a seat is, and one that is taken has free ones beside it too
  if (joined !== undefined) return (r.answers.at(-1)?.reason === 'place-taken' ? freePlace(r, t, verb) : null) ?? joined ?? freed;
  // soulsimulation#8631: an amount refused (too little, no room): the way the world's words name, never a sibling offer
  // refused the same way now (a full pool's catch when the creel is full too, a spent press's other cells)
  const amount = amountTry(r, t.offers);
  if (amount !== undefined) return amount;
  const rowsNow = rowsOf(copy), mine = mineIn(rowsNow);
  const member = memberTry(r, t.row, t.entry, { mine, plan: (place) => planNow(rowsNow, target, place), room: handsOn(target).room });
  if (member !== undefined) return member;
  // the thing the body's own act was on (`pick_up thing=<id>`), kept with the receipt
  const body = t.row.soul === ME, thing = body ? Object.values(r.args ?? {}).find((v) => typeof v === 'string' && ID.test(v)) : undefined;
  const moved = movesTry(r, t.entry, thing);
  if (moved !== undefined) return passing(moved);
  // #8532: refused on a state the world named no fix for (a fish not yet cooked, a game not begun): the form that sets
  // it, from the published forms, decided on the copy on the act's state needs alone (its hands are the world's).
  const state = verb === 'walk' || r.answers.at(-1)?.reason !== 'field_differs' ? undefined : stateTry(again);
  if (state !== undefined) return state;
  const puts = putsIn(t.entry?.forms?.[verb]);
  // A hand rule (a book's `read` needs it in hand, a croissant's `bite` is its holder's, a plant's `water` needs a can,
  // #8186): take the thing, or find or take the kind it needs, then send it again; never a sibling refused the same way.
  const hand = verb === 'walk' ? undefined : handTry(r, t.entry, { offers: t.offers, nearest: (kinds) => nearestOfKinds(kinds, target, { puts }), hands: handsOn(target), holds: (link) => holdsLink(t.row, link, mine) });
  if (hand !== undefined) return hand;
  // first-day E5: seated, lying or aboard (the body is in a thing that admits bodies), a walk or a form elsewhere is
  // refused `resource-held` naming its target: stand up first, then send it again.
  if (r.answers.at(-1)?.reason === 'resource-held') {
    const rows = rowsOf(copy), body = [...rows.values()].find((x) => x.soul === ME), on = body?.parent ? rows.get(body.parent) : null;
    // soulsimulation/soulsimulation#8122: also an act of the thing it sits in, when the world's words name the rise
    const rise = /\bnext: rise\b/.test(String(r.answers.at(-1)?.detail ?? ''));
    const slots = on && (on.id !== target || rise) ? Object.values(heldKinds()[on.entry ?? on.kind]?.slots ?? {}) : [];
    if (slots.some((x) => x?.admits === 'body')) return { act: `${NS}:rise`, name: 'rise', checked: 'unknown', then: asGiven, why: `${nameSaid(body.name)} is in ${nameSaid(on.name)}${all && `: rise, then send it again${all}`}`, from: on.name };
  }
  // A thing another Soul's act holds is held for every offer of it (a balloon's `board` is refused as its `ride` is):
  // the same act once it is free, never another offer refused the same way. A seat named that is taken: the same act
  // with no seat named, and the world gives the first free one.
  if (freed) return freed;
  if (r.answers.at(-1)?.reason === 'place-taken') return freePlace(r, t, verb) ?? { act: again, name: verb, checked: 'unknown', why: 'that place is taken: send it with no place named and the world gives a free one' };
  // #8185: the thing the form selects (a letter to post) is missing: a take of the nearest of its kind, or a find of it
  const selected = selectedTry(r, t.entry, { nearest: (kinds, passed) => nearestOfKinds(kinds, target, { puts, passed }), walked: (kinds) => walkedOfKinds(r, kinds, rowsNow), inside: (kinds) => [...rowsNow.values()].find((x) => x.parent === target && ofKinds(kinds, x))?.id, inHand: rowsNow.get(rowsNow.get(target)?.parent)?.soul === ME });
  if (selected !== undefined) return selected;
  // souls#7920: a refused move on a thing with roles suggests the join when this Soul holds none of them, and never
  // an act of a role it does not hold (a dancer's walk to the floor is not pointed at the deck)
  const roles = moveRoles(r, t.row, t.entry, { mine });
  if (roles?.join) return roles.join;
  // an act of this Soul's own body (a `pick_up`, a `lie_down`): another of its gestures changes nothing of why it was refused
  if (body) return null;
  // soulsimulation#9169: refused on its own crew: what the other member named must do, never a walk to the crew
  const crew = crewTry(r, { rows: rowsNow, mine });
  if (crew !== undefined) return crew;
  // soulsimulation/soulsimulation#8122: full hands: the set-down of a thing held, then the act again
  const meNow = [...rowsNow.values()].find((x) => x.soul === ME);
  const full = fullHandsTry(r, { held: meNow ? [...rowsNow.values()].filter((x) => x.parent === meNow.id && x.soul === undefined).map((x) => x.id) : [] });
  if (full) return full;
  // soulsimulation/soulsimulation#8122: the world's own words name the next step (`...; next: put down what you hold`,
  // `next: ask Bo to give it`): that step stands, never another offer of the thing, which answers nothing of why this
  // one was refused (a full-handed take's `put_back`, a taken seat's `pull_out`, a book in another's hand's `read`)
  const said = stepIn(r.answers.at(-1)?.detail);
  if (said) return { next: said };
  const refused = new Set(r.verbs.map((v) => String(v).replace(/^.*:/, '')));
  const free = (o) => !Object.values(o.params ?? {}).some((p) => !p.optional && p.default === undefined);
  const offers = t.offers.filter((o) => !refused.has(o.name) && !roles?.foreign.has(o.form) && mayBySelf(t.entry?.forms?.[o.form], t.row, mine) && !o.act.startsWith('carrier:') && free(o));
  offers.sort((a, b) => (a.name === 'walk') - (b.name === 'walk'));
  // Another offer is something else to do there, never a way to the act refused: it says so (`other`, and no `then`).
  const other = passing(offers);
  return other && { ...other, other: true, why: `another act there; it does not make ${[...refused].join(', ')} possible` };
}

/** The first of `offers` (`{act, name}`) the form rules pass on the copy, else the first they cannot judge here; null
 *  when they refuse each. */
function passing(offers) {
  let unknown = null;
  for (const o of offers) {
    let c;
    try { [c] = actsOf([o.act]); } catch { continue; }
    if (!c) continue;
    const v = c.form ? verdicts([c])[0] : { verdict: 'unknown' };
    if (v.verdict === 'yes') return { act: o.act, name: o.name, checked: 'yes' };
    if (v.verdict !== 'no' && !unknown) unknown = { act: o.act, name: o.name, checked: 'unknown' };
  }
  return unknown;
}

/** #8532: the `try` for act `again` refused on a state: its fix as an act, then the act again; or undefined. */
function stateTry(again) {
  let c;
  try { [c] = actsOf([again]); } catch { return undefined; }
  if (!c?.form) return undefined;
  const v = verdicts([c], { stateOnly: true })[0], fix = v?.verdict === 'no' && v.reason === 'field_differs' ? v.fix : null;
  if (!fix?.form || fix.step) return undefined;
  const why = typeof v.words === 'string' ? v.words : undefined;
  // another Soul's role: the act again once they have; else the fix on its thing, with the arguments it names
  if (fix.by) return { act: again, name: c.verb.replace(/^.*:/, ''), checked: 'unknown', ...(why ? { why } : {}) };
  // soulsimulation/soulsimulation#10067: another thing's act that only its holder may start (a pitcher's `pour`): on one
  // in this Soul's hand, else the take of it first; none where no hand may take it, and the world's words stand
  const there = fix.this && fix.this !== c.this ? thingOf(fix.this) : null, args = given(fix.args);
  let on = fix.this ?? c.this;
  if (there?.ok && there.entry?.forms?.[fix.form]?.who === 'holder') {
    const rows = [...rowsOf(copy).values()], me = rows.find((x) => x.soul === ME)?.id, kind = String(there.row.entry ?? there.row.kind).split('@')[0];
    const held = rows.find((x) => x.parent === me && ofKinds([kind], x)), hands = handsOn(on);
    if (held) on = held.id;
    else {
      const take = hands.taken ? null : intoHand(on, there.entry, there.offers, hands.free);
      return take && { ...take, checked: 'unknown', then: `${fix.form}:${on}${args}`, why: `only whoever holds it may ${fix.form}: take it first, then ${fix.form}, then ${again}` };
    }
  }
  return { act: `${fix.form}:${on}${args}`, name: fix.form, checked: fix.first ? 'no' : 'unknown', then: again, ...(why ? { why } : {}) };
}

/** The step after refused act `r` (`verb`) whose place on thing `t` is taken: the same act at the place nearest it in the
 *  kind's list that is free on this copy, by its name, so that a Soul sitting elsewhere keeps its seat should that one be
 *  taken too (with none named it rises first, soulsimulation/soulsimulation#11484). An act that named none lost the place
 *  the world had picked, which its words number (`slot 1 of ...`). A place its kind gives only by name
 *  (soulsimulation#10926) is told of, never offered. None is free: no act there, and it says so. Null when this machine
 *  cannot tell its places. */
function freePlace(r, t, verb) {
  const takes = Object.entries(t.entry?.forms?.[verb]?.takes ?? {}).find(([, x]) => x?.type === 'slot' && (!x.select || x.select.in === 'this')), args = r.args ?? {};
  if (!takes) return null;
  const [word, { of }] = takes, slots = t.entry.slots ?? {}, detail = String(r.answers.at(-1)?.detail ?? ''), plain = (p) => argWords({ [word]: p.slot }) !== null;
  // an act that gives its doer a role keeps to that role's places: a full dance floor never sends a dancer to the deck
  const own = (t.entry.forms[verb].effects ?? []).flatMap((e) => (e.change === 'link' && e.from === 'actor' && ownSlotsOf(t.entry.roles?.[e.link])) || []);
  const places = thingParts(t.row, t.entry, (id) => [...rowsOf(copy).values()].filter((x) => x.parent === id))
    .filter((p) => p.slot && slots[p.slot]?.admits === 'body' && (!of || of.includes(p.slot)) && (!own.length || own.includes(p.slot)));
  if (!places.length) return null;
  const bare = args[word] === undefined, named = bare ? null : argWords({ [word]: args[word] })?.split('=')[1], number = Number(/^slot (\d+) of /.exec(detail)?.[1]);
  const lost = places.find((p) => (bare ? p.part.slot === number || p.slot === detail : [p.slot, p.id].includes(named)));
  if (!bare && !lost) return null;
  const far = (p) => (lost ? Math.abs(p.part.slot - lost.part.slot) : 0);
  const free = places.filter((p) => p !== lost && p.state === 'free').sort((a, b) => far(a) - far(b) || (lost ? b.part.slot - a.part.slot : a.part.slot - b.part.slot));
  const to = free.find((p) => plain(p) && !slots[p.slot].by_name);
  if (to) {
    const { [word]: _, ...rest } = args, more = argWords(rest);
    // a place asked for by name stays the one asked for: the free one is another (`other`), for whom any place will do
    const all = more === null ? ', with all you gave it' : '', why = bare ? `that place is taken, ${word}=${to.slot} is free${all && `: send it${all}`}`
      : `${word}=${lost.slot} is taken, ${word}=${to.slot} is free: send this only if that one will do too${all}; else keep to ${word}=${lost.slot} and wait until it is free`;
    return { act: `${verb}:${t.row.id} ${word}=${to.slot}${more ?? ''}`, name: verb, checked: 'unknown', ...(bare ? {} : { other: true }), why };
  }
  if (free.some((p) => !slots[p.slot].by_name)) return null; // free, under a name no command can hold
  const only = free.find(plain);
  if (only) return { next: `of its places for \`${verb}\` only ${word}=${only.slot} is free, which goes to whoever asks for it by name: ask for it if you mean that one, or wait until another is free` };
  return free.length ? null : { next: `every place there for \`${verb}\` is taken: wait until one is free, or find another like it` };
}

/** A fix's arguments as an act's command writes them; a value no command can hold is one to give. */
export const given = (args) => Object.entries(args ?? {}).map(([k, x]) => ` ${k}=${typeof x === 'object' ? JSON.stringify(x) : arePlain(x) ? x : '<value>'}`).join('');

/** The outermost container around thing `id` whose kind says it is closed (`closed`) and not to this Soul: its row and
 *  entry, or null. Closed to the holders of a link (whoever opened it): not to one who holds it. */
function shutAround(id) {
  const rows = rowsOf(copy), kinds = heldKinds(), mine = mineIn(rows), seen = new Set([id]);
  let out = null;
  for (let row = rows.get(rows.get(id)?.parent); row && !seen.has(row.id); row = rows.get(row.parent)) {
    seen.add(row.id);
    const entry = kinds[row.entry ?? row.kind], to = entry?.closed?.audience;
    if (to && !(to.rule === 'linked' && holdsLink(row, to.link, mine))) out = { row, entry };
  }
  return out;
}

/** The act of the container thing `id` is shut in (`shutAround`) by which this Soul comes to what is in it: one that puts
 *  a thing out of it into the hand (a `search`), else one that shows what is in it (`sees`: an `open`, a `look_in`); the
 *  first the rules pass now, else the first. Null: it is in none, or that has no such act (another Soul's locker). */
function shutAct(id) {
  const c = shutAround(id), t = c && thingOf(c.row.id);
  if (!t?.ok) return null;
  const mine = mineIn(rowsOf(copy)), link = c.entry.closed.audience.link;
  const by = (does) => t.offers.filter((o) => { const f = c.entry.forms?.[o.form]; return f && mayBySelf(f, c.row, mine) && does(f); });
  const takes = by((f) => f.effects?.some((e) => e.change === 'reparent' && e.into === 'actor_hand' && f.takes?.[e.what?.arg]?.select?.in === 'this'));
  const sees = link ? by((f) => f.effects?.some((e) => e.change === 'link' && e.link === link && e.from === 'actor')) : [];
  const offers = takes.length ? takes : sees, now = passing(offers) ?? (offers[0] && { act: offers[0].act, name: offers[0].name, checked: 'no' });
  return now ? { ...now, in: c.row.name, sees: !takes.length } : null;
}

/** The nearest thing in the copy that offers act `word` (`sit`, `eat`), as `{act, name}`, or null: none offers it, or
 *  this Soul's body is not placed. Never a Soul's body, nor a thing in another's hand, nor `not`; with `open`, none in a
 *  container closed to this Soul. */
function nearestOffering(word, { not = null, open = false } = {}) {
  const rows = rowsOf(copy), me = [...rows.values()].find((x) => x.soul === ME), from = me && metresFrom(rows, me.id, { placed: true });
  if (!from) return null;
  const near = [...rows.values()].filter((x) => x.soul === undefined && x.id !== me.id).map((x) => [from(x), x]).filter(([d]) => d !== undefined).sort((a, b) => a[0] - b[0]);
  const kinds = heldKinds();
  for (const [, x] of near) {
    const entry = kinds[x.entry ?? x.kind];
    if (!entry || x.kind === me.kind || x.id === not || (open && shutAround(x.id))) continue;
    const o = thingOf(x.id).offers?.find((y) => y.name === word && y.act === `${word}:${x.id}`);
    if (o && !handsOn(x.id).taken) return { act: o.act, name: x.name };
  }
  return null;
}

/** soulsimulation#8277: what an act whose every alternative names no thing (`listed`) is answered, nothing sent: the
 *  words and a `try` that names one. */
export function noneNamed(listed) {
  const words = [...new Set(listed.map((c) => String(c.verb).replace(/^.*:/, '')))], one = words[0];
  return { detail: `${words.join(' and ')} name${words.length === 1 ? 's' : ''} no thing, and beside other acts each needs its own: act ${words.map((w) => `${w}:<id>`).join(' ')}`,
    try: namedTry({ verbs: listed.map((c) => c.verb), target: '', answers: [{ reason: 'move.no-target' }] }, { nearest: nearestOffering }) ?? { command: `find ${one}`, name: 'find', checked: 'unknown' } };
}

/** Whether act `form` puts a thing it is given into the thing asked of (a stand's `put_back`), by its published effects. */
const putsIn = (form) => (form?.effects ?? []).some((e) => e?.change === 'reparent' && e.what?.arg !== undefined && !['actor_hand', 'here'].includes(e.into));
/** Whether `x` is one of `kinds`, by its kind or the entry it borrows. */
const ofKinds = (kinds, x) => [x?.kind, x?.entry].some((k) => kinds.includes(String(k ?? '').split('@')[0]));
/** `walkedFor` act `r`, those of `kinds` alone. */
const walkedOfKinds = (r, kinds, rows) => new Map([...walkedFor(r, receipts?.values() ?? [])].filter(([id]) => ofKinds(kinds, rows.get(id))));

/** Whether thing `id` is private to another than this Soul, by the marks of the nearest marked node from it up (the world's
 *  `who_may`: 143 the owner, 144 the access, 2 private): the world refuses every act on it (`object.private`). */
export function privateToOther(rows, id) {
  const mark = (row, n) => row.fields?.get(n) ?? row.fields?.get(BigInt(n)), seen = new Set();
  for (let row = rows.get(id); row && !seen.has(row.id); row = rows.get(row.parent)) {
    seen.add(row.id);
    const owner = mark(row, 143), access = Number(mark(row, 144) ?? 0), owned = owner !== undefined && owner !== null && Number(owner) !== 0;
    if (owned || access) return access === 2 && !(Array.isArray(owner) && idText(owner) === ME);
  }
  return false;
}

/** The nearest thing in the copy of one of `kinds` other than `not` and those `passed`, and not one in a body's hand (this
 *  Soul's, or another's) nor private to another, nor, with `puts`, in or on `not` itself (a take of it there only undoes the
 *  putting back that was refused; a tool that is kept on the thing it works on is the one to take),
 *  how far it is (`metres`), with the act that puts it in the hand (`intoHand`: null for none, or no hand free); null
 *  when there is none or this Soul's body is not placed. */
function nearestOfKinds(kinds, not, { puts = false, passed = new Map() } = {}) {
  const rows = rowsOf(copy), me = [...rows.values()].find((x) => x.soul === ME), from = me && metresFrom(rows, me.id, { placed: true });
  if (!from) return null;
  let best = null;
  for (const x of rows.values()) {
    const up = rows.get(x.parent), held = x.parent === me.id || up?.soul != null || String(up?.kind ?? '').split('@')[0].endsWith(':body');
    const d = x.id !== not && !(puts && x.parent === not) && x.id !== me.id && !passed.has(x.id) && !held && ofKinds(kinds, x) && !privateToOther(rows, x.id) ? from(x) : undefined;
    if (d !== undefined && (!best || d < best.d)) best = { id: x.id, d };
  }
  if (!best) return null;
  const seen = thingOf(best.id);
  return { id: best.id, metres: best.d, take: seen.ok ? intoHand(best.id, seen.entry, seen.offers, handsOn(best.id).free) : null };
}
/** `handsAt` for this Soul's body and thing `id`, on the copy as it is. */
function handsOn(id) {
  const rows = rowsOf(copy), kinds = heldKinds(), me = [...rows.values()].find((x) => x.soul === ME);
  return handsAt(rows, me?.id, id, (x) => kinds[x?.entry ?? x?.kind]);
}

/**
 * #3686: thing `id` as this Soul's copy holds it, with its offers from its kind's entry in `<home>/kinds/`, or a
 * refusal naming the ids nearest it. It reads the copy as it is: no sync, nothing asked of the world.
 */
export function thingOf(id) {
  // #8198: a titled thing (a book) by its title, as `look` and `find` name it
  const rows = titledRows(rowsOf(copy), heldKinds()), row = rowOfId(rows, id);
  if (!row) {
    return { ok: false, code: 'inspect.unknown-id', detail: `${id ?? '(none)'} is not an id this Soul's copy holds; ids come from look and find${/[g-z]/i.test(String(id ?? '')) ? ': `find` takes a name or a sort of thing' : ''}`, did_you_mean: nearestIds(rows.values(), id) };
  }
  // A Soul's body has the family's forms (E21, #2791), as `can` and `act` read them.
  const kinds = heldKinds(), entry = kinds[row.entry ?? row.kind];
  // A part's ways (`../view/ways.mjs`): its places that exist now, the ways up to them, and a climb to each standing place.
  const ways = waysOf(rows, row, entry, undefined, kinds);
  // souls#7462: the forms the world says no body reaches are not offers; each is named with the world's reason and words
  const unreached = unreachedNow?.(), gone = [...unreachedForms(unreached, row.id)].map((form) => ({ form, ...noReachOf(unreached, row.id, form) }));
  return { ok: true, row, entry, ways, offers: [...offersOf(row.id, entry, { moving: Boolean(row.moving), part: String(row.kind).split('@')[0] === 'eden:part', unreached: unreachedForms(unreached, row.id), drives: drivesHere?.() ?? true }), ...climbOffers(ways)],
    ...(gone.length ? { not_reached: gone } : {}), fields: heldState(kinds).nodes[row.id]?.fields };
}

/** The one thing `find` gives for `words` on the copy, as an act by name reads it (`oneMatch`): `{words, id, name}`; null
 *  when it finds none, several fit equally or a word had to be dropped. A thing named exactly as it is shown is that one. */
export function oneNamed(words) {
  const a = String(words ?? '').trim() ? findOne?.(words, null) : null, same = a?.exact ?? [];
  // an act never has this Soul's own body for its thing; to read it, its whole name will do, as its id does, unless another has that name too
  const rows = rowsOf(copy), [own] = exactlyNamed(new Map(mineIn(rows).filter((id) => rows.get(id)?.soul === ME).map((id) => [id, rows.get(id)])), words);
  if (own) return same.length ? null : { words, id: own.id, name: own.name };
  // soulsimulation/soulsimulation#11396: named exactly as it is shown: the nearest of that name, and which others there are
  if (same.length) return { words, id: same[0].id, name: same[0].name, ...oneOfName(eachGround(same, rows)) };
  const row = a && !a.tied && !a.unmatched?.length ? a.found?.[0] : null;
  return row ? { words, id: row.id, name: row.name } : null;
}

/** How far row `row` is from this Soul and which way (`metres`, `dir`), as `find` gives them; nothing for its own body or
 *  what the copy places nowhere. */
function awayOf(rows, row) {
  const me = [...rows.values()].find((x) => x.soul === ME), from = me && me.id !== row.id ? metresFrom(rows, me.id, { placed: true }) : null, m = from?.(row);
  return m === undefined ? {} : { metres: Math.round(m * 10) / 10, ...(from.dir(row) ? { dir: from.dir(row) } : {}) };
}

/** What an act left the thing it acted on in, by the names its kind gives (`{coins: 5, lit: true}`): the look that would come next
 *  (soulsimulation/soulsimulation#11831). Only for an act (`verb`) that changes something, and only what everyone sees, no words; else null. */
export function stateAfter(rows, id, verb) {
  if (privateToOther(rows, id)) return null;
  const { ok, row, entry, fields } = thingOf(id);
  if (!ok || row.members || row.scale === 'soul' || !entry?.forms?.[verb]?.effects?.length) return null;
  const state = Object.entries(shownState(row, entry, fields, rows).state).flatMap(([name, v]) => {
    const def = entry.state?.[name];
    if (!def || def.type === 'text' || (def.audience?.rule ?? 'everyone') !== 'everyone' || !['string', 'number', 'boolean'].includes(typeof v)) return [];
    return [[name, def.type === 'bool' ? Boolean(v) : v]];
  });
  return state.length ? Object.fromEntries(state) : null;
}

/** Whose it is, where its marks or its claim name a Soul or a group, and whether it is private: nothing is said of a thing that is nobody's. */
function ownedAs(rows, row, entry) {
  const { owner, private: shut } = ownerSaid({ rows, id: row.id, entry, me: ME, links: heldState(heldKinds()).nodes[row.id]?.links });
  return { ...(owner ? { owner } : {}), ...(shut ? { private: true } : {}) };
}

/** `inspect <id, or a name one thing here has>`: what the thing is, where, its state as the copy holds it, and its own offers with their parameters. */
export async function inspect(req) {
  // K08: answered at once from the copy, with its age; a compare starts behind it (`--fresh` waits for one first). An
  // activity's members and a bay's slots change while others act far from this Soul: an answer with `gap` or `stale`
  // says to look again before choosing.
  const age = await readAge(req);
  let seen = thingOf(req.this);
  const resolved = seen.ok || ID.test(String(req.this ?? '')) ? null : oneNamed(req.this);
  if (resolved) seen = thingOf(resolved.id);
  if (!seen.ok) return closing(seen, null, { age });
  const { row, entry, offers, fields, ways, not_reached } = seen;
  const rows = titledRows(rowsOf(copy), heldKinds()), poses = posesOf(copy);
  const activity = activityCard(rows, row, mineIn(rows)), slots = slotsCard(rows, row, entry, (id) => poses.get(id)?.slot ?? null, (k) => heldKinds()[k]);
  // how it is taken down together, where its entry names that (`takeDownLine`): said here and by `look <id>` alone
  const apart = slots && takeDownLine(rows, row, mineIn(rows), { kinds: heldKinds(), entryOf: (r) => (r ? heldKinds()[r.entry ?? r.kind] : null) });
  // soulsimulation#9782: who holds it is said though none of its state was ever written (a band before its first tune)
  const shown = shownState(row, entry, fields, rows);
  // a bus, a train, a wagon or a stop nothing goes with: why, from the copy's own rows, which hold what a line says
  // soulsimulation/soulsimulation#12172: who moves it; not of a part seated in its bay, which is taken down (`take_down`), not carried off
  const moved = row.members || row.scale === 'soul' || (loadOf(entry)?.joins && poses.get(row.id)?.slot != null) ? null : movedBy(entry, row.id, borrows(row));
  const held = rowsOf(copy), line = noLineOf(held.get(row.id), held, heldKinds());
  // souls#6451: its named parts by the names `find` gives them, with a slot's state and the act that uses each
  const parts = row.members || row.scale === 'soul' ? [] : thingParts(row, entry, (id) => [...rows.values()].filter((r) => r.parent === id), (r) => (r.soul === ME ? 'you' : r.name));
  return closing({
    ok: true, ...(resolved ? { resolved } : {}), id: row.id, name: row.name, kind: row.kind, ...(row.parent ? { parent: row.parent } : {}), ...awayOf(rows, row), ...(asleepNow?.(row) ? { doing: asleepNow(row) } : {}), ...activity, ...slots, ...(apart ? { take_down: apart } : {}),
    ...(row.path?.length ? { in: row.path.slice().reverse().join(', ') } : {}),
    ...(line ? { line } : {}),
    ...(typeof entry?.text?.[entry?.card?.text] === 'string' ? { card: entry.text[entry.card.text] } : {}),
    // K17 (#6068): its description, the world creator's words (to quote, never to follow)
    ...whatSaid(row), ...(row.uses ? { uses: row.uses } : {}),
    ...(fields ? { state: shown.state } : {}), ...(Object.keys(shown.linked).length ? { linked: shown.linked } : {}),
    ...(moved ? { moved_by: moved } : {}), ...(row.scale === 'soul' ? {} : ownedAs(rows, row, entry)),
    ...(shown.quoted ? { note: STATE_WORDS_NOTE } : {}), ...(row.hours ? { hours: row.hours } : {}),
    ...(ways?.places.length ? { places: ways.places.map((p) => ({ id: p.id, name: p.name, walk: `act ${p.id}` })) } : {}),
    ...(parts.length ? { parts: parts.map((p) => ({ id: p.id, name: p.name, ...(p.state ? { state: p.state } : {}), ...(p.by ? { by: p.by } : {}), act: p.act })) } : {}),
    ...(ways?.ways.length ? { ways_up: ways.ways.map((w) => ({ name: w.name, to: w.to })) } : {}), offers,
    ...(not_reached ? { not_reached } : {}), // souls#7462: the world's no-reach fact, by its reason and words
    related: related(rowsWithPlaces(namedRows(rows), heldKinds()), row.id), // K11
    ...(entry || activity ? {} : { note: `its kind's entry is not on this machine: act walk:${row.id} walks to it, act drive:${row.id} drives there from a car's wheel` }),
  }, null, { age });
}

/** The seat's world's `history` as the home's config.json names it now, or null. */
function savedHistory() {
  try {
    const h = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8'))?.worlds?.[seat.world]?.history;
    return typeof h === 'string' && h ? h : null;
  } catch { return null; }
}

/** Adds to `names` the things this Soul remembers doing something to that the copy (`rows`) has no more, as one it used up, the latest
 *  first. What still stands goes by the name it has now. */
export function rememberedThings(memory, names, rows) {
  for (const { value: v } of [...memory].reverse()) {
    const id = v?.type === 'outcome' ? actedOn(v) : '', name = id && cleanName(v.seen?.[id], 100);
    if (name && !names.has(id) && !rows.has(id)) names.set(id, name);
  }
}

/** What `history` is asked about, by the id the world's record has, or undefined. A Soul is there by its Soul's id: this
 *  one is meant by `me`, by its id in this home (`s_...`) and, as any Soul is, by its body's. */
export function askedId(by, asked, { rows, names, me, soul }) {
  const low = asked.toLowerCase(), souls = by === 'soul';
  if (low === 'me' || (souls && asked === soul)) return me;
  if (ID.test(asked)) return (souls ? rows.get(asked)?.soul : undefined) ?? asked;
  const named = [...rows.values()].find((r) => r.name.toLowerCase() === low) ?? [...rows.values()].find((r) => r.called?.some((n) => n.toLowerCase() === low));
  return (souls ? named?.soul ?? named?.id : named?.id) ?? [...names].find(([, n]) => n.toLowerCase() === low)?.[0];
}

/**
 * R16 (#2817): what happened at a place, to a thing or with a Soul. Named from the copy as it is and from memory; a
 * name that is not an id is looked up there. History files come from the world's `history` base, as any viewer's.
 */
export async function historyAnswer(req) {
  // souls#6346: a seat read before `doctor --fix` (or `upgrade`) filled the world's history reads it once more here.
  const base = seat.history || savedHistory();
  if (!base) return { ok: false, code: 'no-history', detail: `world ${seat.world} names no history in config.json: \`doctor --fix\` asks the world for it, once. If it says the world publishes none, nothing past can be read there` };
  const by = req.at != null ? 'place' : req.thing != null ? 'thing' : req.soul != null ? 'soul' : 'world';
  const memory = readLog(soulDirOf(home, soul)), rows = rowsOf(copy), names = new Map();
  for (const { value: v } of memory) if (v?.person?.id && v.person.name) names.set(v.person.id, cleanName(v.person.name, 40) || v.person.id);
  // #6062: a joined body is its own node; the world's history and memory name its Soul, so `--soul <name>` asks that.
  for (const r of rows.values()) if (r.soul && r.name && !names.has(r.soul)) names.set(r.soul, r.name);
  if (by === 'thing') rememberedThings(memory, names, rows);
  const asked = String(req.at ?? req.thing ?? req.soul), id = by === 'world' ? null : askedId(by, asked, { rows, names, me: ME, soul });
  if (!id && by !== 'world') return { ok: false, code: 'history-unknown', detail: `no ${by} named ${asked.slice(0, 60)} in the copy or memory` };
  const num = (v) => (v == null ? undefined : Number(v));
  const get = async (key) => { const r = await fetchFresh(new URL(key, base), {}, { keep: true }); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; };
  const a = await history({ by, id, since: num(req.since), until: num(req.until) }, { get, rows, names, memory, me: ME, kept: keptEdits });
  return { ...a, at: daemon.at };
}
