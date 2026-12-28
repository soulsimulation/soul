// A drive (soulsimulation/soulsimulation#4932): `act drive:<place>` from its first steer to the place. The world answers
// a steer when the thing sets off, not when it is there; an agent, a plan and the owner's message wait for the arrival.
// So the client keeps the one act open: it says it is on its way, gives the next leg before one ends where the world
// takes only so far at once, and ends it by what the thing's own record says once it is put down.
//
// No kind is named here: a thing driven on the ground is one whose entry says so (`drivenOf`). No rule is here either:
// each steer is asked of the world, and what it refuses stays refused.

import { drivenOf } from '../check/offers.mjs';
import { LANES, nearestOn } from './route.mjs';
import { EDGE_M } from './spot.mjs';
import { awayText, dirOf } from '../view/where.mjs';
import { nameSaid } from '../soul/clean.mjs';

/** How long before the end of a leg the next one is given, s: the world goes on without a stand from 10 s before it. */
export const LEAD_S = 8;
/** How near its goal a thing that was put down counts as there, m. */
export const THERE_M = 6;
/** How far from `goal` another place will do for its steer, m: a place by its name is come to where there is room by it, so
 *  several can come to one (the world picks the spot, `carrier:steer`'s parameter 2); a point in metres is that point. */
export const nearFor = (goal) => (goal?.id === undefined ? undefined : THERE_M);
/** A steer the world takes in a moment (somebody getting on, it is just stopping): asked again so often, after so long. */
const AGAIN = new Set(['somebody-getting-on', 'stopping', 'way-search-off']), AGAIN_MOST = 5, AGAIN_MS = 2500;
/** How far from a house's stop the car still is at the house, m, where it is about as near to the house itself: others park there. */
const PARKED_M = 20;
/** How near a house's middle a car counts as at it, m, where no road comes by: its stop is that middle then, and it stands at the front. */
const FRONT_M = 10;
/** How often one drive goes to the nearest place a way was found to instead. */
const NEARER_MOST = 2;
/** A copy may be behind the steer's answer: a thing seen standing counts as put down only after so long, ms. */
const SEEN_MS = 6000;
/** A steer with no answer at all is given up after so long, ms: the world looks for a way for seconds, not minutes. */
const UNANSWERED_MS = 120_000;

/** The thing driven on the ground that body `id` sits in, `{ row, entry, seat, wheel, driver, free }`, or null. `seat` is its
 *  place there by name, `wheel` whether that is where it is driven from, `driver` who sits there, `free` its empty places. */
export function drivenAt(rows, id, { entryOf, slotOf }) {
  const row = rows.get(rows.get(id)?.parent), entry = row && entryOf(row), driven = drivenOf(entry);
  if (!driven) return null;
  const names = Object.keys(entry.slots), nameOf = (b) => names[(slotOf(b) ?? 0) - 1] ?? null;
  const inIt = new Map([...rows.values()].filter((r) => r.parent === row.id && r.soul !== undefined).map((r) => [nameOf(r.id), r]));
  const seat = nameOf(id);
  return seat === null ? null : { row, entry, seat, wheel: seat === driven.drive, driver: inIt.get(driven.drive) ?? null, free: names.filter((n) => !inIt.has(n)) };
}

/** A way that is drawn as a road, by its kind's own name, in whichever world. */
const ROAD_KIND = /(^|:)(road|street)(@|$)/;
/**
 * The ways of `rows` a car keeps to, metres: those the world marks as roads, as it takes them itself. A river, a shore, a
 * mountain range and a place are drawn along a wide line too, so a width says nothing (soulsimulation/soulsimulation#11391). A
 * world that says of no way whether it is a road (an older one) has its road and street kinds, wide enough for two cars that
 * meet; one that says of some that they are none has only those it marks. `marked` says which.
 */
export function roadsOf(rows) {
  const ways = [...rows.values()].filter((r) => r.line?.length > 1), marked = ways.some((r) => r.road);
  const roads = ways.filter((r) => (marked ? r.road?.length > 0 : r.wide >= LANES * 1000 && ROAD_KIND.test(String(r.kind))));
  return Object.assign(roads.map((r) => ({ id: r.id, line: r.line.map((p) => p.map((v) => v / 1000)), wide: (r.wide ?? 0) / 1000 })), { marked });
}

/** What a driven thing's record says of its drive (the world's field 87), metres: `does` is `goes`, `waits`, `stops`, or
 *  `short` once it was put down before its goal; `who` was in its way. Null for one that says nothing. */
export function steerOf(m, idText) {
  if (!(m instanceof Map) || !m.size) return null;
  const to = m.get(5), id = (v) => (Array.isArray(v) && v[0] instanceof Uint8Array ? idText(v) : null);
  if (!Array.isArray(to)) return null;
  return { by: id(m.get(1)), to: to.map((v) => Number(v) / 1e6), does: ['goes', 'waits', 'stops', 'short'][Number(m.get(6))] ?? 'goes', who: id(m.get(9)) };
}

/** The place a refused steer says the thing can come to, `[x, z]` metres, or null. */
export function nearerOf(detail) {
  const m = /it can come to \((-?\d+(?:\.\d+)?), (-?\d+(?:\.\d+)?)\) m/.exec(String(detail ?? ''));
  return m ? [Number(m[1]), Number(m[2])] : null;
}

const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** A point in metres as a drive takes one, or null. */
const pointed = (at) => (at ? at.map((v) => Math.round(v * 10) / 10).join(',') : null);

/**
 * The one drive this Soul has under way. `kept()` and `keep(drive|null)` read and write it with the daemon's state, so a
 * drive goes on over a restart; `steer(car, [x, z], near)` sends a steer and gives its sequence (`near`: how far from there another
 * place will do, m, or undefined); `look(car)` is how the thing is now,
 * `{ moving, at, steer, endsInS, aboard }`, or null while the copy cannot say; `legs(from, to)` the way in legs; `going(sequence, seconds)`
 * says it is on its way, `ended(sequence, { kind, reason, detail })` ends the act; `name(id)` is a thing's name,
 * `standing(car)` where it stands in words. `aboard(car)`: the others in it, `[{ id, name }]`; `gotOut(car, id)`: that one is
 * here and no longer in it. `edge(d, at)`: a spot by the edge of the drive's place for a second try, or null; `gap(d, at)`: how far
 * `at` is from a place with an outline or from a road, 0 in or on it, or null. Nobody is driven away from: a stand between two legs looks like the stop to who rides along.
 */
export function driveKeeper({ kept, keep, steer, brake = () => {}, look, legs, going, ended, name, now, standing = () => null, aboard = () => [], gotOut = () => false, edge = () => null, gap = () => null, log = () => {} }) {
  const end = (d, kind, reason, detail) => { const there = standing(d.car) ?? (reason === 'completed' ? place(d) : pointed(look(d.car)?.at)); keep(null); log(`drive ${d.sequence}: ${reason}`); ended(d.sequence, { kind, reason, detail, ...(kind === 4 && there ? { there } : {}) }); };
  const over = (d, by) => { log(`drive ${d.sequence}: replaced by ${by.sequence}`); ended(d.sequence, { kind: 4, reason: 'claim-taken', detail: `you drive to ${nameSaid(by.goal.name)} now`, by: by.sequence }); };
  let stop = null; // the stop this Soul asked for, open until the thing stands: `{ sequence, car, at }`; `brake(car)` sends one of the drive's own
  const own = new Set(); // steers and stops the keeper sent for a drive that is over: their answers are nobody's news
  const halt = (car) => { const s = brake(car); if (s !== undefined) own.add(s); };
  const riders = (d) => { for (const r of aboard(d.car)) if (!(d.with ??= []).some((w) => w.id === r.id)) d.with.push(r); };
  /** The end of a leg is that point. The last stretch ends as near as the goal allows; and once the world has named the
   *  nearest place instead of the goal, whoever else was named it goes there too. */
  const nearAt = (d, { legs = d.legs, near = d.near }) => (legs?.length ? undefined : near ? THERE_M : nearFor(d.goal));
  const ask = (d, to, more = {}) => { riders(d); Object.assign(d, { asked: steer(d.car, to, nearAt(d, more)), askedAt: now(), to, ...more }); log(`drive ${d.sequence}: steer ${d.asked} to ${to.map((v) => Math.round(v))}, ${d.legs?.length ?? 0} legs after it, ${look(d.car)?.moving ? `${look(d.car).endsInS} s before the end of this one` : 'from a stand'}`); keep(d); };
  /** How far `at` is from where the drive is to end, m: from the place itself where it has an outline, wherever in or by it the goal is. */
  const off = (d, at) => (d.goal.region ? gap(d, at) : null) ?? far(at, d.goal.at);
  /** Whether `at` is the drive's end: in the place where it has an outline or right at its edge, else by a spot the drive itself
   *  chose there. The nearest one the world named instead is a way nearer and no more: who gets out there is not there. A road is
   *  come to anywhere on it; and a house where the car stands about as near to it as its stop is, since others park there too. */
  const arrived = (d, at) => {
    if (!at) return false;
    const { at: to, place: house, region, way } = d.goal, m = Math.round(off(d, at));
    if (region) return m <= EDGE_M || (m <= THERE_M && [to, d.edge].some((p) => p && Math.round(far(at, p)) <= THERE_M));
    return m <= THERE_M || (way === 'on' && (gap(d, at) ?? Infinity) <= EDGE_M) || Boolean(house && m <= PARKED_M && far(at, house) <= Math.max(far(to, house) + THERE_M, FRONT_M));
  };
  const short = (d, v) => { const m = v?.at ? Math.round(off(d, v.at)) : null; return m === 0 && d.goal.region ? `in ${place(d)}` : `${m === null ? '' : `${m} m `}short of ${place(d)}`; };
  const place = (d) => nameSaid(d.goal.name);
  /** Where it stands, for whoever reads the end: the point as a drive takes one, and its way from the place itself. */
  const stands = (d, at) => {
    if (!at) return '';
    const off = [0, 1].map((k) => at[k] - (d.goal.place ?? d.goal.at)[k]), m = Math.hypot(...off);
    return ` It stands at ${pointed(at)}${m < 0.5 || (d.goal.way === 'on' && gap(d, at) === 0) ? '' : `, ${awayText(m, dirOf(...off))} of ${place(d)}`}.`;
  };
  // By its id: a second place may go by the name. A road by the point on it: its id, said on the road, is its farther end.
  const again = (d) => `act drive:${(d.goal.way ? null : d.goal.id) ?? d.goal.at.join(',')}`;
  /** Whether this Soul's own stop for `d`'s thing is open: nothing is asked for it then. */
  const held = (d) => stop?.car === d.car;
  /** The next leg, or the goal itself; false when there is none left. */
  const next = (d) => { if (!d.legs?.length) return false; const [to, ...rest] = d.legs; ask(d, to, { legs: rest, seen: d.seen && look(d.car)?.moving === true }); return true; };

  /** Told to stop before it set off: it never does. The drive it was to take the place of is the one that is stopped; one that
   *  had not set off either never does. */
  function unsaid(d, who = 'you') {
    const was = d.was ?? null, why = `${who} stopped it before it set off`;
    end(d, 2, 'stopped', why);
    if (was?.off) keep(was);
    else if (was) { if (was.asked) own.add(was.asked); end(was, 2, 'stopped', why); }
  }

  function refused(d, reason, detail) {
    const v = look(d.car), at = v?.at ?? null;
    if (d.halt && !d.off) { unsaid(d); return; }
    // Overtaken, and by no later steer of this Soul's: a stop somebody else in it said, before anything set off.
    if (reason === 'steer-overtaken' && !d.off && d.was && !d.was.off) { unsaid(d, 'somebody in it'); return; }
    if (AGAIN.has(reason) && (d.again ?? 0) < AGAIN_MOST) { d.again = (d.again ?? 0) + 1; d.asked = null; d.againAt = now() + AGAIN_MS; keep(d); return; }
    // Farther than one steer reaches: by legs, from where it is.
    if (reason === 'out-of-bounds' && !d.legs && at && !held(d)) {
      d.legs = legs(at, d.goal.at);
      if (d.legs.length > 1 && next(d)) return;
    }
    const near = nearerOf(detail), noWay = /^no-way/.test(reason);
    // A place with an outline is not driven to at a spot that is not at it: that one is only named.
    const wide = Boolean(near) && d.goal.region && !d.legs?.length && (gap(d, near) ?? 0) > THERE_M;
    if (wide && at && gap(d, near) + 1 < off(d, at)) d.nearest = near; // one no nearer than where it stands is no way on
    if (near && !wide && at && !held(d) && (d.nearer ?? 0) < NEARER_MOST && off(d, near) + THERE_M < off(d, at)) {
      // Not the goal's own spot, but the nearest one it has room for; from there the rest of the way is looked for anew.
      const last = !d.legs?.length;
      ask(d, near, { nearer: (d.nearer ?? 0) + 1, near: last, full: last && reason !== 'no-way-in-time', legs: d.legs?.length ? d.legs : null });
      return;
    }
    // No way there, or none while the act had time: once more, to the edge of the place on the side the thing comes from.
    if ((reason === 'no-way-in-time' || wide) && at && !d.legs?.length && !d.edge && !held(d)) {
      const to = edge(d, at);
      if (to) { ask(d, to, { edge: to }); return; }
    }
    if (reason === 'no-way-in-time' || (noWay && d.nearest)) {
      const to = d.nearest?.map((v) => Math.round(v * 10) / 10).join(',');
      detail = `no way to ${place(d)}${d.edge ? ', nor to its edge on this side,' : ''} was found${reason === 'no-way-in-time' ? ' in time' : ''}. ${to ? `The nearest it can come to is ${to}, ${Math.round(gap(d, d.nearest))} m from it: act drive:${to} and walk the rest` : 'Ask for a place nearer to where you are, act drive:<place>'}, or act rise and walk there`;
    }
    // It has no room there, or no way wide or level enough, and stands about as near as it can come: said so, not with the world's own next command, which this drive has sent.
    else if (noWay && near && at && !d.off && !d.was && !held(d) && off(d, near) + THERE_M >= off(d, at)) {
      const m = Math.round(off(d, at));
      detail = m ? `it can come no nearer to ${place(d)} than about where it stands, ${m} m from it: act rise and walk the rest, or act drive:<another place>`
        : `it stands at ${place(d)} already and can come no nearer to the spot it was sent to: act rise to get out, or act drive:<another place>`;
    }
    // It never set off: the act is refused as the world refused it. On its way it goes on to the end of the leg it is on.
    // The drive it was to take the place of goes on: the thing still goes there.
    // For a way it looked for and did not find it has braked, and is put down.
    if (!d.off) {
      const was = d.was ?? null, braked = was?.off && /^no-way/.test(reason);
      end(d, 2, reason, was ? `${detail || reason}. ${braked ? `It braked for that: once it stands, ${again(was)} goes on to ${place(was)}` : `You still drive to ${place(was)}`}` : detail);
      if (was) keep(Object.assign(was, braked ? { none: place(d) } : {}));
      return;
    }
    Object.assign(d, { asked: null, legs: null, short: { reason, detail } }); keep(d);
  }

  return {
    /** The first steer of act `sequence` (sent already, to the goal itself). A drive under way before it is over once the world
     *  takes this one, and goes on if it does not. */
    begin({ sequence, car, goal }) {
      const had = kept(), old = had && had.sequence !== sequence ? had : null, was = old && !old.off && old.was ? old.was : old;
      if (old && was !== old) over(old, { sequence, goal });
      if (stop?.car === car) { ended(stop.sequence, { kind: 4, reason: 'claim-taken', detail: `you drive on, to ${nameSaid(goal.name)}`, by: sequence }); stop = null; }
      const d = { sequence, car, goal, asked: sequence, askedAt: now(), to: goal.at, ...(was ? { was } : {}) };
      riders(d); keep(d);
    },
    current: () => kept(),
    /** `carrier:stop` sent as `sequence`: the world answers it as the thing begins to brake; it ends once it stands. */
    stops({ sequence, car }) {
      stop = { sequence, car, at: null };
      // The world still looks for this drive's way, so there is nothing to stop yet: it is stopped as it sets off.
      const d = kept(); if (d?.car === car && d.asked && !d.off) { d.halt = true; keep(d); }
      else if (d?.car === car && d.againAt && !d.off) unsaid(d); // it waits to be asked again: it is not
    },
    /** The world's answer to steer `sequence`; true when it was this drive's, which then says itself what comes of it. */
    answered(sequence, kind, reason, detail) {
      if (own.has(sequence)) { if (kind !== 3) own.delete(sequence); return true; }
      if (stop?.sequence === sequence) {
        const on = kept();
        // It stood between two legs, so the world had nothing to stop: the drive is over all the same.
        if (kind === 2 && reason === 'not-moving' && on?.off && on.car === stop.car) {
          stop = null; if (on.asked) own.add(on.asked);
          end(on, 4, 'stopped-short', `it stands ${short(on, look(on.car))}: you stopped it.${stands(on, look(on.car)?.at)} Next: ${again(on)} to go on, or act rise to get out here`);
          ended(sequence, { kind: 4, reason: 'completed', detail: 'it stands: act rise gets out' });
          return true;
        }
        if (kind !== 1) { if (kind !== 3) stop = null; return false; }
        stop.at = now(); going(sequence, null); return true;
      }
      const d = kept();
      // the steer of the drive this one is to take the place of, answered late
      if (d?.was?.asked === sequence) { if (kind !== 3) { Object.assign(d.was, { asked: null, ...(kind === 1 ? { off: true, offAt: now() } : {}) }); keep(d); } return true; }
      if (!d || d.asked !== sequence) return false;
      if (kind === 3) return true;
      if (kind === 2) { refused(d, reason, detail); return true; }
      const first = !d.off;
      log(`drive ${d.sequence}: steer ${sequence} taken after ${now() - d.askedAt} ms`);
      const was = d.was; delete d.was;
      Object.assign(d, { asked: null, off: true, offAt: now(), again: 0 }); keep(d);
      if (was) over(was, d);
      if (first) going(d.sequence, d);
      if (d.halt) { delete d.halt; d.legs = null; keep(d); halt(d.car); }
      return true;
    },
    /** Looks at the thing: at each beat. */
    look() {
      if (stop?.at) {
        const v = look(stop.car), s = stop;
        if (v && !v.moving) { stop = null; const d = kept(); if (d?.car === s.car) { if (d.off) keep(Object.assign(d, { legs: null, againAt: null })); this.drive(); } ended(s.sequence, { kind: 4, reason: 'completed', detail: `it stands${standing(s.car) ? ` ${standing(s.car)}` : ''}: act rise gets out` }); return; }
      }
      this.drive();
    },
    drive() {
      const d = kept();
      if (!d) return;
      // Somebody got out since the last leg was given: it does not go on without them, and the driver says when.
      const goesOn = d.legs?.length || d.asked || look(d.car)?.moving; // else it stands at the end of its way
      const out = d.off && !d.out && goesOn ? (d.with ?? []).filter((w) => gotOut(d.car, w.id)) : [];
      if (out.length) {
        log(`drive ${d.sequence}: ${out.length} got out, it goes no farther`);
        if (d.asked) own.add(d.asked);
        const v = look(d.car);
        if (d.asked || v?.moving || !d.seen) halt(d.car); // not seen yet: the copy may be behind a car that has set off
        Object.assign(d, { out: out.map((w) => w.name), asked: null, againAt: null, legs: null }); keep(d);
      }
      // At the place itself getting out is what one does there: that drive is over as any.
      if (d.out && look(d.car)?.moving === false && !arrived(d, look(d.car).at)) {
        const names = d.out.map((n) => nameSaid(n)), who = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
        end(d, 4, 'stopped-short', `it stands ${short(d, look(d.car))}: ${who} got out on the way, so it did not go on.${stands(d, look(d.car)?.at)} Next: ask ${who} by name to get in again, then ${again(d)}; or, if ${who} ${d.out.length > 1 ? 'stay' : 'stays'} here, ${again(d)} now`);
        return;
      }
      const was = d.off ? null : d.was ?? null; // the drive this one is to take the place of: the thing still goes there
      if (was?.off && !was.seen && look(d.car)?.moving) { was.seen = true; keep(d); }
      if (d.asked) { if (now() - d.askedAt > UNANSWERED_MS) { end(d, 5, 'steer-unanswered', 'the world did not answer the steer: look where it stands, then drive again'); if (was) keep(was); } return; }
      const v = look(d.car);
      // Under way nothing is asked again before it stands, and not where somebody stopped it: that is the drive's end.
      if (d.againAt && was?.off && was.seen && v?.steer && !v.steer.who) { // the same for another place that is not on its way yet
        if (v.moving && v.steer.does === 'stops') return;
        if (!v.moving && v.steer.does === 'short') { unsaid(d, 'somebody in it'); return; }
      }
      if (d.againAt && d.off) { if (!v || v.moving || held(d)) return; if (v.steer?.does === 'short') { d.againAt = null; keep(d); } }
      if (d.againAt) { if (now() >= d.againAt) ask(d, d.to, { againAt: null, seen: d.seen && v?.moving === true }); return; }
      if (!v) return;
      if (v.moving) {
        if (!d.seen) { d.seen = true; keep(d); }
        // Only once the copy shows the leg just taken: read on the one before, its end is seconds away, and the world brakes
        // for a steer given farther than 10 s from the end of its way.
        const shown = !v.steer?.to || !d.to || far(v.steer.to, d.to) < 1;
        if (d.legs?.length && shown && !held(d) && v.steer?.does === 'goes' && v.endsInS !== null && v.endsInS <= LEAD_S) next(d);
        return;
      }
      if (!d.seen && now() - d.offAt < SEEN_MS) return;
      const left = v.at ? Math.round(off(d, v.at)) : null, m = left === null ? '' : short(d, v);
      // In a place with an outline it is there, whatever ended its way, and whoever got out did so there.
      const inIt = d.goal.region && left === 0 && !d.legs?.length;
      if (v.steer?.does === 'short' && !inIt) {
        const who = v.steer.who ? nameSaid(name(v.steer.who), 'somebody') : null;
        // Where a leg was cut short beside its own end it goes on; else it was stopped, and that is the agent's to decide on.
        end(d, 4, 'stopped-short', `it stands ${m || `short of ${place(d)}`}: ${who ? `${who} was in its way` : d.none ? `it braked for the way to ${d.none}, and there is none` : 'a rider told it to stop, or its way stayed blocked'}.${stands(d, v.at)} Next: ${again(d)} to go on, or act rise to get out here`);
        return;
      }
      if (d.short && !inIt) { end(d, 4, 'stopped-short', `it stands ${m}: ${d.short.detail || d.short.reason}`); return; }
      if (d.legs?.length && held(d)) return;
      if (d.legs?.length) { log(`drive ${d.sequence}: it stands between two legs`); next(d); return; }
      if (!v.at) { end(d, 4, 'stopped-short', `it stands, and where is not known yet: look says where, before you get out for ${place(d)}`); return; }
      if (!arrived(d, v.at)) {
        end(d, 4, 'stopped-short', `it stands ${m}${d.near ? ', the nearest a way was found to from where it set off' : ''}.${stands(d, v.at)} Next: ${d.full ? 'act rise and walk the rest, or act drive:<another place>' : `${again(d)} ${d.near ? 'once more from here, or act rise and walk the rest' : 'to go on, or act rise to get out here'}`}`);
        return;
      }
      const by = d.goal.region ? Math.round(gap(d, v.at) ?? 0) : 0;
      end(d, 4, 'completed', `${by ? `beside ${place(d)}, ${by} m from its edge` : `at ${place(d)}`}${left > 1 ? ', as near as it has room for' : ''}.${stands(d, v.at)} Next: act rise to get out, or act drive:<the next place>`);
    },
  };
}

/** How far off a named place still says where a thing stands, m. */
const BY_M = 60;
/** Where `at` (metres) is, in words: on which road and by which house or named place, or null where nothing named is near.
 *  `placeAt(id)`: a thing's place in metres. */
export function standsBy(rows, at, placeAt) {
  if (!at) return null;
  let by = null, on = null;
  for (const r of rows.values()) {
    if (r.titled !== true || r.soul !== undefined) continue;
    if (r.line?.length > 1) {
      const n = nearestOn([{ line: r.line.map((p) => p.map((v) => v / 1000)) }], at);
      if (n.off <= (r.wide ?? 0) / 2000 && (!on || (r.wide ?? 0) > on.wide)) on = { name: r.name, wide: r.wide ?? 0 };
    } else if (r.scale === 'building' || /:place$/.test(r.kind)) {
      const p = placeAt(r.id), d = p ? far(p, at) : Infinity;
      if (d <= BY_M && (!by || d < by.d)) by = { name: r.name, d };
    }
  }
  return [on && `on ${nameSaid(on.name)}`, by && `by ${nameSaid(by.name)}`].filter(Boolean).join(', ') || null;
}

/** How long a thing stands before who rides in it is told, ms: stopped for good (the world says `short`, or nobody drives it),
 *  and longer than it stands between two legs, since who gets out there is left behind. */
const STOPPED_MS = 2500, STOOD_MS = 12_000;

/**
 * Tells a Soul that rides in a thing somebody else drives once that it stands, and may be got out of. The world puts it down
 * at the end of a leg as at the end of the way, and only a stop leaves a word on it. `ride()` is what this Soul is in, `{ car,
 * wheel, moving, short, driver }`, or null; `current()` brings the copy level with the world, false when it cannot; `stands(on)`
 * tells. The copy is up to a second behind: before it tells, it asks how the thing is now, since one that has just set off
 * lets nobody out.
 */
export function rideWatch({ ride, current, stands }) {
  let ridden = null; // `{ car, went, since, asks }`: it went, since when it stands, and whether the world is being asked
  /** Whether it has stood long enough at `now`; what it is in then. */
  const stood = (now) => {
    const on = ride();
    if (!on || on.wheel) { ridden = null; return null; }
    if (on.moving) { ridden = { car: on.car, went: true, since: null }; return null; }
    if (!ridden?.went || ridden.car !== on.car) return null;
    ridden.since ??= now;
    return now - ridden.since < (on.short || !on.driver ? STOPPED_MS : STOOD_MS) ? null : on;
  };
  return {
    now: () => ridden,
    async look(now) {
      if (!stood(now) || ridden.asks) return;
      const asked = ridden;
      asked.asks = true;
      const sure = await Promise.resolve(current()).catch(() => false);
      asked.asks = false;
      const on = sure && ridden === asked ? stood(now) : null;
      if (!on) return; // it goes on, or this Soul got out; or the world was not heard: asked again at the next look
      ridden = { car: on.car, went: false };
      stands(on);
    },
  };
}

/** What `me` says to a Soul in a driven thing: `on` (`drivenAt`), whether it is under way (`moving`), where it stands
 *  (`by`), and this Soul's own drive (`drive`, with `left_s`); `fresh`: it came to stand just now, and the world does not say
 *  whether that is the end of its way or of a leg. */
export function drivenWords(on, { moving, by = null, drive = null, waits = null, fresh = false } = {}) {
  const car = nameSaid(on.row.name), stop = `act carrier:stop:${on.row.id}`, place = by ? ` ${by}` : '';
  const held = waits ? `; it waits for ${waits} to be out of its way` : '';
  if (on.wheel) {
    if (moving) return `at the wheel of ${car}${drive ? `, driving to ${nameSaid(drive.name)}${drive.left_s == null ? '' : `, about ${drive.left_s} s left`}` : ', under way'}${place && `, now${place}`}${held}; to go elsewhere, act drive:<place>; to stop, ${stop}`;
    // Between two legs, or before the first: it goes by itself in a moment, and who takes that for the stop is left behind.
    if (drive) return `at the wheel of ${car}, driving to ${nameSaid(drive.name)}: it waits a moment for the way${place && `, now${place}`}, and drives on by itself. To let somebody out here, ${stop} first; to go elsewhere, act drive:<place>`;
    return `at the wheel of ${car}, which stands${place}: act drive:<place> drives there; act rise gets out`;
  }
  const who = on.driver ? `${nameSaid(on.driver.name)} drives` : `nobody sits at the wheel${moving ? '' : ` (act ride:${on.row.id} takes it)`}`;
  if (moving) return `in ${car}, under way${place && `, now${place}`}; ${who}${held}; to get out, ask for a stop or ${stop}, then rise once it stands`;
  if (fresh && on.driver) return `in ${car}, which came to stand just now${place}; ${who} and may go on in a moment: stay in it, or say that you get out here, then act rise`;
  return `in ${car}, which stands${place}; ${who}: act rise gets out; to ride on, stay in it`;
}
