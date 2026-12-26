// `act drive:<place>` as an act (soulsimulation/soulsimulation#4932): which thing this Soul drives, and where the place named
// is to stop at. Refusals say the next command: who is not aboard is told how to get in, who does not sit at the wheel
// who does.

import { pointOf } from '../carry/carry.mjs';
import { drivenOf } from '../check/offers.mjs';
import { nameWords } from '../cli/command-names.mjs';
import { drivenAt, roadsOf } from './drive.mjs';
import { inRing, placeMeant } from './place.mjs';
import { nearestOn, stopBefore } from './route.mjs';
import { nameSaid } from '../soul/clean.mjs';

const ID = /^[0-9a-f]{32}-\d+$/;
/** `drive:<place>`, `drive <place>`, `drive to <place>`: the words after it, or null for another act. */
export function driveWords(w) {
  const m = /^drive(?:[-_ ]?to)?(?:\s*:\s*|\s+|$)(?:to\s+)?([\s\S]*)$/i.exec(String(w).trim());
  return m ? m[1].trim().replace(/^\(?(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\)?$/, '$1,$2') : null;
}

const refuse = (code, detail, act = null, choices = null) => Object.assign(new Error(detail), { code, ...(act ? { try: act } : {}), ...(choices ? { choices } : {}) });
/** One command for several steps: a plan runs them one after another with no turn between. */
const steps = (...acts) => ({ command: `plan ${acts.map((a) => `'act ${a}'`).join(' ')}` });

/** The driven thing with a free wheel nearest `me`, or null. */
function nearestFree(ctx) {
  const at = ctx.placeAt(ctx.me.id);
  return [...ctx.rows.values()].filter((r) => drivenOf(ctx.entryOf(r)) && ctx.wheelFree(r))
    .map((r) => ({ r, p: ctx.placeAt(r.id) })).filter((x) => x.p && at).sort((a, b) => Math.hypot(a.p[0] - at[0], a.p[1] - at[1]) - Math.hypot(b.p[0] - at[0], b.p[1] - at[1]))[0]?.r ?? null;
}
/** The act that takes the wheel of a thing with entry `e` (its form that sits where it is driven from). */
export function wheelAct(e, id) {
  const drive = drivenOf(e)?.drive, puts = (f) => (f.effects ?? []).some((x) => x?.change === 'reparent' && x.what === 'actor' && x.into === drive);
  const f = Object.entries(e?.forms ?? {}).find(([, x]) => puts(x))?.[0] ?? 'sit';
  return `${f}:${id}`;
}

/**
 * `drive:<said>` read on the copy: `{ word }`, another act word that stands for it (the wheel of the car named), or
 * `{ car, goal: { name, id?, at, place? } }`, `at` in metres, `place` where the place itself is, for one it stops before. `ctx`: `rows`, `me` (the body's row), `entryOf(row)`, `slotOf(id)`,
 * `placeAt(id)` (`[x, z]` metres, or null), `ringAt(id)` (a region's outline, metres, or null), `drives` (false where the world drives nothing on the ground), `findOne(words)` (find's answer), `wheelFree(row)`,
 * `beside(words)` (a place said by a side, "5 m N of the inn": `{ of, ... }`, or null) and `pointBeside(it, row)` (its point, as a walk goes to it).
 * A point, and a place beside a thing, is the goal itself: the thing ends there. Any other place is stopped before.
 */
export function driveAct(said, ctx) {
  if (!ctx.me) throw refuse('drive-no-body', 'you are not in the world yet: come in first (act life:join)');
  const at = drivenAt(ctx.rows, ctx.me.id, ctx), point = pointOf(said), beside = said && !point ? ctx.beside?.(said) ?? null : null;
  const thing = beside ? beside.of : said, side = beside ? said.slice(0, Math.max(said.lastIndexOf(thing), 0)) : '';
  let row = null;
  if (!said) throw refuse('drive-where', `drive:<place>: name the place to go to, as find names it${at ? '' : '; first take the wheel of a car: act ride:<car>'}`);
  if (!point && !(beside && thing === 'me')) {
    if (ID.test(thing)) row = ctx.rows.get(thing) ?? null;
    else {
      const a = ctx.findOne(thing);
      row = placeMeant(thing, a, ctx);
      if (!row && a?.found?.length) {
        const some = a.found.slice(0, 5).map((r) => ({ act: `drive:${side}${r.id}`, name: r.name, ...(r.metres !== undefined ? { metres: r.metres } : {}) }));
        throw refuse('drive-which', `drive:${said} could be ${some.map((s) => nameSaid(s.name)).join(', ')}: send one of the choices`, { act: some[0].act, name: some[0].name }, some);
      }
    }
    if (!row) throw refuse('drive-unknown-place', `nothing here goes by "${thing}": find it by other words, then drive:${side}<its id>`, { command: 'context' });
  }
  // The car itself: get in at its wheel.
  if (row && !beside && drivenOf(ctx.entryOf(row))) {
    if (at?.row.id === row.id && at.wheel) throw refuse('drive-where', `you sit at the wheel of ${nameSaid(row.name)}: name the place to go to, drive:<place>`);
    return { word: wheelAct(ctx.entryOf(row), row.id) };
  }
  const spot = beside && ctx.pointBeside(beside, row);
  if (spot?.code) throw refuse(spot.code, spot.detail);
  const to = point ? `${said}` : beside && row ? `${side}${row.id}` : beside ? said : row.id, name = point ? said : beside ? spot.place.replace(/ \([0-9a-f]{32}-\d+\)$/, '') : row.name;
  if (ctx.drives === false) throw refuse('drive-not-here', `this world drives nothing on the ground yet: ${at ? 'rise, then walk there' : 'walk there'}`, { act: at ? 'rise' : `walk:${to}` });
  if (!at) {
    const car = nearestFree(ctx);
    throw refuse('drive-not-aboard', `you are in nothing you can drive${car ? `: take the wheel of ${nameSaid(car.name)} first` : ', and there is no car with a free wheel here'}`, car ? steps(wheelAct(ctx.entryOf(car), car.id), `drive:${to}`) : { command: 'find car' });
  }
  if (!at.wheel) {
    if (at.driver) throw refuse('drive-passenger', `${nameSaid(at.driver.name)} drives ${nameSaid(at.row.name)}; you are a passenger: ask for ${nameSaid(name)}, or rise where it stands`, { command: `whisper ${at.driver.id} "please drive to ${nameWords(name, row?.id)}"` });
    throw refuse('drive-wheel-free', `nobody sits at the wheel of ${nameSaid(at.row.name)}, and you are in another seat: take the wheel, then drive`, steps(wheelAct(at.entry, at.row.id), `drive:${to}`));
  }
  const from = ctx.placeAt(at.row.id), roads = roadsOf(ctx.rows);
  let goal, own = null;
  if (point || beside) goal = (point ?? spot.point).map((v) => v / 1e6);
  else if (row.line?.length > 1) {
    // A road or a path by its name: the nearest place on it, unless it stands there already; then its farther end.
    const line = row.line.map((p) => p.map((v) => v / 1000)), here = nearestOn([{ line }], from);
    const ends = [line[0], line.at(-1)].sort((p, q) => Math.hypot(q[0] - from[0], q[1] - from[1]) - Math.hypot(p[0] - from[0], p[1] - from[1]));
    goal = stopBefore(roads, here.off > 10 ? here.at : ends[0], from, roads).at;
  } else {
    const p = ctx.placeAt(row.id);
    if (!p) throw refuse('drive-no-place', `${nameSaid(name)} has no one place on the map to drive to: name something there`, { command: `inspect ${row.id}` });
    // a region (a town, a beach): the road nearest its middle that runs through it, else the road beside it
    const ring = ctx.ringAt?.(row.id), stop = stopBefore(roads, p, from, { ...roads, marked: roads.marked, most: ring ? Infinity : undefined });
    if (!ring) own = p;
    goal = !ring || inRing(ring, stop.at) || Math.hypot(stop.at[0] - p[0], stop.at[1] - p[1]) <= 300 ? stop.at : p;
  }
  if (Math.hypot(goal[0] - from[0], goal[1] - from[1]) < (point || beside ? 0.5 : 4)) throw refuse('drive-there', `${nameSaid(at.row.name)} stands at ${nameSaid(name)} already: rise to get out, or drive:<another place>`, { act: 'rise' });
  return { car: at.row.id, goal: { name, ...(row && !beside ? { id: row.id } : {}), at: goal.map((v) => Math.round(v * 1000) / 1000), ...(own ? { place: own.map((v) => Math.round(v * 1000) / 1000) } : {}) } };
}
