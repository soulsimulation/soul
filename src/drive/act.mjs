// `act drive:<place>` as an act (soulsimulation/soulsimulation#4932): which thing this Soul drives, and where the place named
// is to stop at. Refusals say the next command: who is not aboard is told how to get in, who does not sit at the wheel
// who does.

import { pointOf } from '../carry/carry.mjs';
import { awayWords, callsOf, lineFault } from '../check/aboard.mjs';
import { PASSES } from '../check/no-line.mjs';
import { drivenOf } from '../check/offers.mjs';
import { nameWords } from '../cli/command-names.mjs';
import { drivenAt, roadsOf } from './drive.mjs';
import { indoors, placeMeant, stopIn, within } from './place.mjs';
import { nearestOn, stopBefore } from './route.mjs';
import { gapTo } from './spot.mjs';
import { arePlain, nameSaid } from '../soul/clean.mjs';
import { readableDetail } from '../daemon/refusal.mjs';

const ID = /^[0-9a-f]{32}-\d+$/;
/** `drive:<place>`, `drive <place>`, `drive to <place>`: the words after it, or null for another act. */
export function driveWords(w) {
  const m = /^drive(?:[-_ ]?to)?(?:\s*:\s*|\s+|$)(?:to\s+)?([\s\S]*)$/i.exec(String(w).trim());
  return m ? m[1].trim().replace(/^\(?(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\)?$/, '$1,$2') : null;
}

const refuse = (code, detail, act = null, choices = null) => Object.assign(new Error(detail), { code, ...(act ? { try: act } : {}), ...(choices ? { choices } : {}) });
/** The act that goes to `to`: of the thing the act named to steer (`ctx.car`), by its id too, so that sent again it steers
 *  that one or none, and a place that is itself such a thing is not got into (soulsimulation/soulsimulation#11390). */
const goTo = (to, ctx) => (ctx.car ? `steer:${ctx.car} toward=${to}` : `drive:${to}`);
/** One command for several steps: a plan runs them one after another with no turn between. */
const steps = (...acts) => ({ command: `plan ${acts.map((a) => `'act ${a}'`).join(' ')}` });

/** The driven thing with a free wheel nearest `me`, or null. */
function nearestFree(ctx) {
  const at = ctx.placeAt(ctx.me.id);
  return [...ctx.rows.values()].filter((r) => drivenOf(ctx.entryOf(r)) && ctx.wheelFree(r))
    .map((r) => ({ r, p: ctx.placeAt(r.id) })).filter((x) => x.p && at).sort((a, b) => Math.hypot(a.p[0] - at[0], a.p[1] - at[1]) - Math.hypot(b.p[0] - at[0], b.p[1] - at[1]))[0]?.r ?? null;
}
/** The place a thing of entry `e` that goes from stop to stop is driven from (a bus: `ride.line.driver`), or null: it
 *  goes on its line only while somebody sits there (soulsimulation/soulsimulation#10926), and nowhere else. */
export function lineWheel(e) {
  const place = e?.ride?.line?.driver;
  return place && e.slots?.[place] ? place : null;
}
/** Who sits where `row` is driven from, a thing on a line: the body's row; null for nobody, or a thing with no such place. */
export const lineDriver = (row, ctx) => {
  const e = ctx.entryOf(row), place = lineWheel(e), n = place ? Object.keys(e.slots).indexOf(place) + 1 : null;
  return n === null ? null : [...ctx.rows.values()].find((r) => r.parent === row.id && r.soul !== undefined && ctx.slotOf(r.id) === n) ?? null;
};
/** From another seat of a thing on a line to its wheel: over the ground, a step from seat to seat does not reach it. */
const wheelFromSeat = (e, id) => steps('rise', wheelAct(e, id));
/** Somebody has the wheel of `row`, a thing on a line, and is away (the line says nobody drives it): why it stands; null otherwise. */
function driverAway(row, driver) {
  const said = callsOf(row);
  return said?.alone === undefined ? null : awayWords(nameSaid(driver.name), said.at === null ? 'stays at its next stop' : 'stands at its stop', `the wheel of ${nameSaid(row.name)}`);
}
/** The refusal for `on`, a thing that goes from stop to stop and has no stops to go to (soulsimulation/soulsimulation#11280); null while it
 *  has, or is on its way. The world's own words say why (`lineFault`). Too few stops, or none
 *  said yet, is what a creator mends, and with which command. */
function noLine(on, ctx, seat = false) {
  if (callsOf(on) || on.course) return null;
  const fault = lineFault(on), why = fault?.words, few = !fault || fault.name === 'line-few-stops', stop = ctx.entryOf(on)?.ride?.line?.calls_at?.[0], aboard = ctx.me.parent === on.id;
  const mend = few && stop && arePlain(stop) ? `; a creator gives it stops, two or more beside its road on the side of its door: god place ${stop} --in <ground id> --at x,z` : '';
  // Nobody sits at its wheel yet: a seat in it is still to be had, by the act that only sits down.
  const board = seat && !aboard && ctx.entryOf(on)?.forms?.board ? `board:${on.id}` : null;
  return refuse('drive-no-line', `${nameSaid(on.name)} stands and goes nowhere: ${why ? readableDetail(why, ctx.rows.values()) : 'it has no stops yet'}${mend}${aboard ? '; rise to get off' : board ? `; to only sit in it: act ${board}` : ''}`, aboard ? { act: 'rise' } : board ? { act: board } : { command: 'look' });
}
/** The refusal of a drive of `row`, a bus or a train that the world says runs no line until a creator mends it (soulsimulation/soulsimulation#11250):
 *  whoever took its wheel would stand there with it. Null for one that runs, one that goes on by itself, one the world says nothing of, and any other thing. */
export function noLineToDrive(row, ctx) {
  const fault = ctx.entryOf(row)?.ride?.line ? lineFault(row) : null;
  return fault && fault.name !== PASSES ? noLine(row, ctx, true) : null;
}
/** `drive:<place>` aboard `on`, which goes from stop to stop: it goes to its stops and nowhere else, so what to do for the place at `at`, metres. */
function onLine(on, at, name, ctx) {
  const none = noLine(on, ctx);
  if (none) throw none;
  const driver = lineDriver(on, ctx), bus = nameSaid(on.name);
  const off = (p) => (p && at ? Math.hypot(p[0] - at[0], p[1] - at[1]) : Infinity);
  const stops = (callsOf(on)?.calls ?? []).map((c) => ctx.rows.get(c.stop)).filter(Boolean).sort((a, b) => off(ctx.placeAt(a.id)) - off(ctx.placeAt(b.id)));
  const rise = stops.length && at ? `rise at ${nameSaid(stops[0].name)}, its stop nearest to ${nameSaid(name)}` : `rise at the stop nearest to ${nameSaid(name)}`;
  if (!driver) throw refuse('drive-wheel-free', `nobody drives ${bus}, and its wheel is free: rise, then take it, and it goes to its stops; ${rise}`, wheelFromSeat(ctx.entryOf(on), on.id));
  if (driver.id === ctx.me.id) throw refuse('drive-line', `you sit at the wheel of ${bus}, and it goes from stop to stop by itself while you do: ${rise}`, { command: 'look' });
  // Its driver is away: it comes to no other stop, so the rest of the way is on foot.
  const away = driverAway(on, driver);
  if (away) throw refuse('drive-line', `${away}: rise at that stop and walk from there`, { command: 'look' });
  throw refuse('drive-line', `${nameSaid(driver.name)} drives ${bus}, which goes from stop to stop: ${rise}`, { command: 'look' });
}
/** The act that takes the wheel of a thing with entry `e` (its form that sits where it is driven from). */
export function wheelAct(e, id) {
  const drive = drivenOf(e)?.drive ?? lineWheel(e), puts = (f) => (f.effects ?? []).some((x) => x?.change === 'reparent' && x.what === 'actor' && x.into === drive);
  const f = Object.entries(e?.forms ?? {}).find(([, x]) => puts(x))?.[0] ?? 'sit';
  return `${f}:${id}`;
}

/** Refuses the steer of `ctx.car` to `said` by a Soul that does not sit in it, by both names: nothing else is driven for it. */
function asNamed(at, said, ctx) {
  const car = ctx.rows.get(ctx.car), seat = ctx.rows.get(ctx.me.parent), on = at?.row ?? (seat && lineWheel(ctx.entryOf(seat)) ? seat : null);
  if (!car || on?.id === car.id) return;
  // the place goes into the command as an id, a point or plain words: a mark in a name, an apostrophe, would end its quotes
  const get = [...(on ? ['rise'] : []), wheelAct(ctx.entryOf(car), car.id), ...(said && /^[\p{L}\p{M}\p{N} .,-]+$/u.test(said) ? [goTo(said, ctx)] : [])];
  throw refuse('drive-wrong-vehicle', `you named ${nameSaid(car.name)} (${car.id}), and you sit in ${on ? `${nameSaid(on.name)} (${on.id})` : 'nothing you can drive'}: nothing was driven. Take its wheel first${at ? ', or act drive:<place> in the one you sit in' : ''}`,
    get.length > 1 ? steps(...get) : { act: get[0] });
}

/**
 * `drive:<said>` read on the copy: `{ word }`, another act word that stands for it (the wheel of the car named), or
 * `{ car, goal: { name, id?, at, place?, way? } }`, `at` in metres, `place` where the place itself is, for one it stops before, `way` for a road: `on` it, or its farther `end`. `ctx`: `rows`, `me` (the body's row), `entryOf(row)`, `slotOf(id)`,
 * `placeAt(id)` (`[x, z]` metres, or null), `ringAt(id)` (a region's outline, metres, or null), `spot({ car, ring, middle, from })` (`spotIn`'s answer), `drives` (false where the world drives nothing on the ground), `findOne(words)` (find's answer), `wheelFree(row)`,
 * `beside(words)` (a place said by a side, "5 m N of the inn": `{ of, ... }`, or null) and `pointBeside(it, row)` (its point, as a walk goes to it).
 * A point, and a place beside a thing, is the goal itself: the thing ends there. Any other place is stopped before.
 * `car` (soulsimulation/soulsimulation#11390): the thing the act names to steer, by its id. It is that one or none, and a
 * place that is itself such a thing is driven to where it stands, never got into.
 */
export function driveAct(said, ctx) {
  if (!ctx.me) throw refuse('drive-no-body', 'you are not in the world yet: come in first (act life:join)');
  const at = drivenAt(ctx.rows, ctx.me.id, ctx), point = pointOf(said), beside = said && !point ? ctx.beside?.(said) ?? null : null;
  const thing = beside ? beside.of : said, side = beside ? said.slice(0, Math.max(said.lastIndexOf(thing), 0)) : '';
  let row = null;
  if (ctx.car) asNamed(at, said, ctx);
  if (!said) throw refuse('drive-where', `drive:<place>: name the place to go to, as find names it${at ? '' : '; first take the wheel of a car: act ride:<car>'}`);
  if (!point && !(beside && thing === 'me')) {
    if (ID.test(thing)) row = ctx.rows.get(thing) ?? null;
    else {
      const a = ctx.findOne(thing);
      row = placeMeant(thing, a, ctx);
      if (a?.wrong_id) throw refuse('drive-unknown-place', `nothing was sent: ${a.wrong_id}`);
      if (!row && a?.found?.length) {
        const some = a.found.slice(0, 5).map((r) => ({ act: goTo(`${side}${r.id}`, ctx), name: r.name, ...(r.metres !== undefined ? { metres: r.metres } : {}) }));
        throw refuse('drive-which', `drive:${said} could be ${some.map((s) => nameSaid(s.name)).join(', ')}: send one of the choices`, { act: some[0].act, name: some[0].name }, some);
      }
    }
    if (!row) throw refuse('drive-unknown-place', `nothing here goes by "${thing}": find it by other words, then ${goTo(`${side}<its id>`, ctx)}`, { command: 'context' });
  }
  if (row && ctx.car && (row.id === ctx.car || row.moving)) throw refuse('drive-where', `${nameSaid(row.name)} is ${row.id === ctx.car ? 'the one you steer' : 'under way itself'}: name a place that stays where it is, ${goTo('<place>', ctx)}`);
  // The car itself: get in at its wheel.
  if (row && !beside && !ctx.car && drivenOf(ctx.entryOf(row))) {
    if (at?.row.id === row.id && at.wheel) throw refuse('drive-where', `you sit at the wheel of ${nameSaid(row.name)}: name the place to go to, drive:<place>`);
    return { word: wheelAct(ctx.entryOf(row), row.id) };
  }
  // One that runs no line is not taken anywhere. A train is driven by its own form, by name as by id; to who drives a car it is a place to go to.
  if (row && !beside && !ctx.car && ctx.entryOf(row)?.ride?.line && (lineWheel(ctx.entryOf(row)) || !at)) {
    const none = lineDriver(row, ctx) ? null : noLineToDrive(row, ctx);
    if (none) throw none;
    if (!lineWheel(ctx.entryOf(row)) && ctx.entryOf(row).forms?.drive) return { word: `drive:${row.id}` };
  }
  // A thing that goes from stop to stop, a bus: get in at its wheel, or be told who sits there.
  if (row && !beside && !ctx.car && lineWheel(ctx.entryOf(row))) {
    const driver = lineDriver(row, ctx), none = driver || ctx.me.parent === row.id ? noLine(row, ctx) : null;
    if (none) throw none;
    if (driver?.id === ctx.me.id) throw refuse('drive-where', `you sit at the wheel of ${nameSaid(row.name)}, and it goes from stop to stop by itself while you do: rise at a stop to get off`, { command: 'look' });
    const away = driver ? driverAway(row, driver) : null;
    if (away) throw refuse('drive-passenger', away, { command: 'look' });
    if (driver && ctx.me.parent === row.id) throw refuse('drive-passenger', `${nameSaid(driver.name)} drives ${nameSaid(row.name)}, and you are aboard: it goes from stop to stop, rise at one to get off`, { command: 'look' });
    if (driver) throw refuse('drive-passenger', `${nameSaid(driver.name)} drives ${nameSaid(row.name)}: get on as a passenger where it stops`, { act: `board:${row.id}` });
    if (ctx.me.parent === row.id) throw refuse('drive-wheel-free', `nobody drives ${nameSaid(row.name)}, and you are in another seat: rise at a stop, then take the wheel`, wheelFromSeat(ctx.entryOf(row), row.id));
    return { word: wheelAct(ctx.entryOf(row), row.id) };
  }
  const spot = beside && ctx.pointBeside(beside, row);
  if (spot?.code) throw refuse(spot.code, spot.detail);
  const to = point ? `${said}` : beside && row ? `${side}${row.id}` : beside ? said : row.id, name = point ? said : beside ? spot.place.replace(/ \([0-9a-f]{32}-\d+\)$/, '') : row.name;
  if (ctx.drives === false) throw refuse('drive-not-here', `this world drives nothing on the ground yet: ${at ? 'rise, then walk there' : 'walk there'}`, { act: at ? 'rise' : `walk:${to}` });
  if (!at) {
    const on = ctx.rows.get(ctx.me.parent);
    if (on && lineWheel(ctx.entryOf(on))) onLine(on, (point ?? spot?.point)?.map((v) => v / 1e6) ?? (row && ctx.placeAt(row.id)) ?? null, name, ctx);
    const car = nearestFree(ctx);
    const e = on && ctx.slotOf(ctx.me.id) ? ctx.entryOf(on) : null;
    if (e?.vehicle) {
      // A boat: it goes to a point on the water, and lands at its berth.
      const p = (point ?? spot?.point)?.map((v) => v / 1e6) ?? (row && ctx.placeAt(row.id));
      throw refuse('drive-not-aboard', `you are in ${nameSaid(on.name)}, which goes over water and is steered to a point on it, in metres; to go on over land, land it and rise`, p ? { command: `act carrier:steer:${on.id} x=${Math.round(p[0])} z=${Math.round(p[1])}` } : { act: `carrier:land:${on.id}` });
    }
    if (e && !e.ride) {
      const sat = `you are in ${nameSaid(on.name)}, which is not a thing one drives: rise`;
      throw refuse('drive-not-aboard', car ? `${sat}, take the wheel of ${nameSaid(car.name)}, then drive` : `${sat}, then walk there`, steps('rise', ...(car ? [wheelAct(ctx.entryOf(car), car.id), `drive:${to}`] : [`walk:${to}`])));
    }
    throw refuse('drive-not-aboard', `you are in nothing you can drive${car ? `: take the wheel of ${nameSaid(car.name)} first` : ', and there is no car with a free wheel here'}`, car ? steps(wheelAct(ctx.entryOf(car), car.id), `drive:${to}`) : { command: 'find car' });
  }
  if (!at.wheel) {
    if (at.driver) throw refuse('drive-passenger', `${nameSaid(at.driver.name)} drives ${nameSaid(at.row.name)}; you are a passenger: ask for ${nameSaid(name)}, or rise where it stands`, { command: `whisper ${at.driver.id} "please drive to ${nameWords(name, row?.id)}"` });
    throw refuse('drive-wheel-free', `nobody sits at the wheel of ${nameSaid(at.row.name)}, and you are in another seat: take the wheel, then drive`, steps(wheelAct(at.entry, at.row.id), goTo(to, ctx)));
  }
  const from = ctx.placeAt(at.row.id), roads = roadsOf(ctx.rows);
  let goal, own = null, inIt = false, way = null;
  if (point || beside) goal = (point ?? spot.point).map((v) => v / 1e6);
  else if (row.line?.length > 1) {
    // A road or a path by its name: the nearest place on it, unless it stands there already; then its farther end.
    const line = row.line.map((p) => p.map((v) => v / 1000)), here = nearestOn([{ line }], from);
    const ends = [line[0], line.at(-1)].sort((p, q) => Math.hypot(q[0] - from[0], q[1] - from[1]) - Math.hypot(p[0] - from[0], p[1] - from[1]));
    way = here.off > 10 ? 'on' : 'end';
    goal = stopBefore(roads, way === 'on' ? here.at : ends[0], from, roads).at;
  } else {
    const p = ctx.placeAt(row.id);
    if (!p) throw refuse('drive-no-place', `${nameSaid(name)} has no one place on the map to drive to: name something there`, { command: `inspect ${row.id}` });
    // a region (a town, a beach): on a road through it, else on one along its edge, else in it; a room: before it, as for its house
    const ring = indoors(row) ? null : ctx.ringAt?.(row.id);
    if (!ring) own = p;
    goal = ring ? stopIn(roads, ring, p, from) : stopBefore(roads, p, from, { marked: roads.marked }).at;
    if (!goal) {
      // No road there: a spot the car gets to and fits on, by the copy (`spot.mjs`); the place stays what the drive is judged by.
      own = within(ring, p); inIt = true;
      const spot = ctx.spot?.({ car: at.row, ring, middle: own, from });
      if (spot?.none) throw refuse('drive-no-room', `nothing was sent: there is no spot in or by ${nameSaid(name)} that ${nameSaid(at.row.name)} gets to and has room on${spot.at ? `; the nearest is ${spot.at.join(',')}, ${Math.round(gapTo(ring, spot.at))} m from it: drive there and walk the rest` : ': rise and walk there'}`, spot.at ? { act: goTo(spot.at.join(','), ctx) } : { act: 'rise' });
      goal = spot?.at ?? own;
    }
  }
  if (Math.hypot(goal[0] - from[0], goal[1] - from[1]) < (point || beside ? 0.5 : 4)) throw refuse('drive-there', `${nameSaid(at.row.name)} stands at ${nameSaid(name)} already: rise to get out, or drive:<another place>`, { act: 'rise' });
  return { car: at.row.id, goal: { name, ...(row && !beside ? { id: row.id } : {}), at: goal.map((v) => Math.round(v * 1000) / 1000), ...(own ? { place: own.map((v) => Math.round(v * 1000) / 1000) } : {}), ...(inIt ? { region: true } : {}), ...(way ? { way } : {}) } };
}
