// soulsimulation/soulsimulation#11484: a spot that is taken is no reason to stop. The world refuses a thing that would
// stand through another and names a free spot near by; the thing takes that one, and the answer's first line says both.
// One rule for a thing by itself and for a line of a batch; `--exact` keeps the refusal, with the spot in it.
//
// It steps aside only so far that it is still the place that was meant, and never
// - into another parent (out of its room), nor to another height there (another shelf);
// - onto a path, a road or water, before a door, or where a Soul stands to use something.

import { commandPrefix } from '../cli/help-text.mjs';
import { HOLDERS_MOST, NOT_TAKEN_IN, outOf, standsIn, standsWords } from './in-own-thing.mjs';
import { into, on } from './off-top.mjs';
import { large } from './plan-geometry.mjs';
import { THROUGH_FIX } from './through.mjs';
import { blocking, blockingPlan, GATHER_M, inside, lies, overlap, planAt, reachAlong, STAND_KEEP_M, standsOf, WALK_CLEAR_M } from './space.mjs';

/** The refusals that say a spot is taken. A spot in somebody else's claim or off the ground is another matter. */
export const TAKEN = new Set(['edit.overlaps-thing', 'edit.free-place-blocked', 'edit.place-in-passage', 'edit.would-bury', 'edit.would-cut-off', 'edit.door-shut', 'edit.on-way']);
/** This client's own refusal, before anything is sent: a house moved there would have no way in (`shutIn`). */
export const DOOR_SHUT = 'edit.door-shut';
/** And this one: a house would stand on a way people walk through (`crosses`' `cut`). The world makes it, and the way runs on under its walls. */
export const ON_WAY = 'edit.on-way';
/** The refusals of this client's own: no free spot is named with them, and the ones round it are tried. */
export const OWN = new Set([DOOR_SHUT, ON_WAY]);
/** How far a thing steps aside, mm: on the open ground, a house off a way (which is wider than two metres, as the house is), in a room, and by a thing it was put close to; and how much its
 *  height may differ in a room or close by (a rug's), and on the open ground (a slope's). */
export const OUTSIDE_MM = 2000, OFF_WAY_MM = 5000, INSIDE_MM = 500, LEVEL_MM = 50, SLOPE_MM = 1000;
/** What stands so high over the ground or its floor is held by something, mm: a cup on a table. */
export const RAISED_MM = 300;
/** The ground a kind's record takes, `size` times as large as its kind is: its walk boxes, else its bounds (`space.mjs`' `solids`). */
export const solidsOf = (entry, size = 1) => {
  const g = entry?.geometry ?? {}, b = g.bounds_mm;
  if (Array.isArray(g.solids_mm) && g.solids_mm.length) return size === 1 ? g.solids_mm : g.solids_mm.map((r) => large(r, size));
  return Array.isArray(b) ? [large([0, 0, Math.ceil(b[0] / 2), Math.ceil(b[2] / 2), 0, 0, b[1]], size)] : undefined;
};
const WAY = { water: 'in water', road: 'on a way', court: 'on a court or a bed', door: 'before a door', soul: 'where a Soul stands', claim: 'in another helper\'s area', edge: 'over the edge of the ground', steep: 'on a steep bank', room: 'out of its room', thing: 'where a Soul stands to use something', air: 'beside what it would stand on, in the air' };

/** How many spots the world is asked about for one thing, and how far apart two of them are at least, mm. */
export const SPOTS_MOST = 3;
const APART_MM = 300;
/** An id as the world's words have it: the first byte of its scope and its number, `aa:3`. */
const shortOf = (id) => String(id).replace(/^([0-9a-f]{2})[0-9a-f]*-/, '$1:');
/** The free spot a refusal names, `{ parent?, at: [x, y, z] mm }`, or null: the world's fact (`answer.free`: `in`, null here
 *  when it is left out, the open ground; `atUm`), else its words, `free spot: (3.40, 0.00, 4.00) m in aa:5`, which name
 *  every parent but the open ground, short; the client gives the short one its name and its whole id, `m in room 5 (aa..-5)`. */
export function freeIn(answer) {
  const f = answer?.free;
  if (Array.isArray(f?.atUm) && f.atUm.length === 3) return { parent: f.in === undefined ? null : String(f.in), at: f.atUm.map((v) => Math.round(Number(v) / 1000)) };
  const m = /free spot: \((-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\)(?: m in (?:([0-9a-f]{2}:\d+)|[^;]*?\(([0-9a-f]{32}-\d+)\)))?/.exec(String(answer?.detail ?? ''));
  return m ? { ...((m[4] ?? m[5]) === undefined ? {} : { parent: m[4] ?? m[5] }), at: m.slice(1, 4).map((v) => Math.round(Number(v) * 1000)) } : null;
}

/**
 * Where the thing of operation `op` goes instead of its taken spot: `{ to: [x, y, z] mm, by_mm }`; `{ no, to?, by_mm? }`
 * with the reason in words when it stays refused; null when the refusal is of another kind. `parent` is the thing's own,
 * `indoors` whether that is a room or a floor, `close` whether it was put beside or against something, and
 * `guard(to)` says what keeps it off a spot (`guardOf`'s words, `room` for one outside its room), or null.
 */
export function stepAside(op, answer, { parent, indoors = false, close = false, guard = () => null }) {
  if (answer?.ok !== false || !TAKEN.has(answer.code) || !Array.isArray(op?.at) || op.slot !== undefined || !['place', 'move'].includes(op.op)) return null;
  if (answer.code === DOOR_SHUT) return { to: op.at, by_mm: 0, no: 'its way in would be shut there' };
  if (answer.code === ON_WAY) return { to: op.at, by_mm: 0, no: 'no spot near enough is off it' };
  const free = freeIn(answer);
  // words that name no parent mean the open ground: no spot for a room's thing
  if (!free || (free.parent === undefined && indoors)) return null;
  const by_mm = Math.round(Math.hypot(free.at[0] - op.at[0], free.at[2] - op.at[2])), most = indoors || close ? INSIDE_MM : OUTSIDE_MM, said = { to: free.at, by_mm };
  if (free.parent === null ? indoors : free.parent !== undefined && ![String(parent), shortOf(parent)].includes(free.parent)) return { no: 'the free spot is not in the same place' };
  if (by_mm > most) return { ...said, no: `it is ${(by_mm / 1000).toFixed(1)} m away` };
  if (Math.abs(free.at[1] - op.at[1]) > (indoors || close ? LEVEL_MM : SLOPE_MM)) return { ...said, no: 'it is at another height' };
  const why = guard(free.at);
  return why ? { ...said, no: `it is ${WAY[why] ?? 'not clear'}` } : said;
}

/**
 * What keeps thing `t` (`{ kind, solids, rot, scale }`, as `space` holds one: its solids as large as it is) off a spot of `parent`: `(to mm) => a word of WAY, or
 * null`. `space`: the copy's plan (space.mjs `copySpace`); `guard`: many-places.mjs `guardOf`; `from`: the taken spot, mm.
 */
export function offSpot(space, guard, t, { parent, indoors, from }) {
  const room = indoors ? space.planOf(parent)?.outline : null, floor = indoors ? space.aboveOf(parent, 'eden:floor') : null, keep = floor ? space.waysOf(floor) : [];
  let n = 0;
  return (to) => {
    const id = `aside-${++n}`;
    space.add({ ...t, id, parent, pos: to.map((v) => v * 1000) });
    const { centre: [x, z], half, yaw } = space.planOf(id), [w, d] = [[1, 0], [0, 1]].map((u) => reachAlong(half, yaw, u));
    if (room && !inside(room, [x, z])) return 'room';
    if (keep.some((k) => overlap([[x - w, z - d], [x + w, z - d], [x + w, z + d], [x - w, z + d]], k.poly))) return 'door';
    return guard([x, z], [2 * w, 2 * d], space.pointOf(parent, from), indoors);
  };
}

/**
 * The spots round `from` (mm in `parent`) for thing `t`, nearest first: `{ reachable(to), near(most mm, no(to) => word) }`. The world's own
 * free spot is one where nothing stands through another thing; beside a bench it is right before its seats, and the world then
 * refuses it for that. So a spot here is also clear of where Souls stand to use what is there, and one can walk up to its own seats.
 * In a room its whole plan lies within the room's outline: the world takes a thing that stands half in a wall there (through-wall.mjs).
 * `lift(x, z)`: how much higher the ground is there than at `from`, mm. `entryOf(kind)`: a kind's record; `record`: the thing's own, when its kind comes in the same edit.
 */
export function spotsRound(space, t, { parent, indoors, from, entryOf: read, record, lift = () => 0 }) {
  const kinds = new Map(), entryOf = (kind) => { if (!kinds.has(kind)) kinds.set(kind, read(kind)); return kinds.get(kind); }; // a town has thousands of things, the home hundreds of kinds
  const mid = space.pointOf(parent, from), floors = new Map(), floorOf = (id) => { if (!floors.has(id)) floors.set(id, space.aboveOf(id, 'eden:floor')); return floors.get(id); };
  const floor = indoors ? (/:floor$/.test(String(space.planOf(parent)?.kind).split('@')[0]) ? String(parent) : floorOf(String(parent))) : null, house = floor ? String(space.planOf(floor)?.parent) : null;
  // a building's storeys stand over each other in plan: only this one's things count
  const here = (id) => floor === null || [null, floor].includes(floorOf(String(id))), own = t.id === undefined ? new Set() : new Set([String(t.id), ...space.within(t.id)]);
  const g = space.gather(mid.map((v) => v.toFixed(6)).join(','), GATHER_M), fills = g.fills.filter((f) => !own.has(String(f.id)) && (f.poly || String(f.id) !== house) && here(String(f.id)));
  const near = [...g.things, ...space.outlinedNear(mid, GATHER_M)].filter((x) => !x.soul && !own.has(String(x.id)) && here(String(x.id)));
  const ring = !indoors ? null : space.planOf(parent)?.outline ?? g.rooms.find((r) => floorOf(String(r.id)) === floor && inside(r.outline, mid))?.outline ?? null;
  const stands = near.flatMap((x) => { const e = entryOf(space.planOf(x.id)?.kind); return standsOf(e).map((st) => { const [a, b] = space.standAt(String(x.id), e, st), k = STAND_KEEP_M; return { id: String(x.id), stand: st, poly: [[a - k, b - k], [a + k, b - k], [a + k, b + k], [a - k, b + k]] }; }); });
  const solid = { point: mid, named: null, fills, rooms: indoors ? [] : g.rooms }, all = { ...solid, fills: [...fills, ...stands] }, seats = { ...solid, fills: stands.filter((s) => s.stand.slots.length), rooms: [] }, entry = record ?? entryOf(t.kind);
  let n = 0;
  const at = (to) => { const id = `round-${++n}`; space.add({ ...t, id, parent, pos: to.map((v) => v * 1000) }); const { centre, half, yaw } = space.planOf(id); return { id, plan: planAt(centre, half, yaw) }; };
  const usable = (id) => standsOf(entry).filter((st) => st.slots.length).every((st) => !blocking(solid, space.standAt(id, entry, st), [1.5 * WALK_CLEAR_M, 1.5 * WALK_CLEAR_M]).length);
  return {
    reachable(to) { const { id, plan } = at(to); return !blockingPlan(seats, plan).length && usable(id); },
    near(most, no = () => null, had = [], { from: first = 100, apart = APART_MM } = {}) {
      const out = [];
      for (let r = first; r <= most && out.length < SPOTS_MOST - 1; r += r < 1000 ? 100 : 250) {
        for (let k = 0; k < 16 && out.length < SPOTS_MOST - 1; k++) {
          const a = (k * Math.PI) / 8, x = Math.round((from[0] + r * Math.cos(a)) / 10) * 10, z = Math.round((from[2] + r * Math.sin(a)) / 10) * 10, up = lift(x, z);
          if (up === null || Math.abs(up) > SLOPE_MM || [...had, ...out].some((o) => Math.hypot(o.to[0] - x, o.to[2] - z) < apart)) continue;
          const to = [x, from[1] + Math.round(up), z], { id, plan } = at(to), by_mm = Math.round(Math.hypot(x - from[0], z - from[2]));
          if (by_mm <= most && (!ring || lies(plan, ring)) && !blockingPlan(all, plan).length && usable(id) && !no(to)) out.push({ to, by_mm });
        }
      }
      return out;
    },
  };
}

/** The spots to ask the world about in turn: its own (`step`, `stepAside`'s) first where one can still get to every seat, the nearest others,
 *  and its own last where one can't: it is the judge of that. `{ ...first, next? }`, or `step` with why not. */
export function inTurn(step, round, others) {
  const its = step.no ? [] : [step], [first, ...next] = its.length && round.reachable(step.to) ? [...its, ...others()] : [...others(), ...its];
  return first ? { ...first, ...(next.length ? { next: next.slice(0, SPOTS_MOST - 1) } : {}) } : step;
}

/** Whether one of `things` (`{ at µm, q, boxes }` in one frame, boxes as under-ground.mjs `boxesOf` has them) holds a thing up
 *  at `p`, µm: on its top, or on a board within it. The world names a free spot at the same height, whatever is under it. */
export const heldUp = (things, p) => things.some(({ at, q, boxes }) => on(boxes, into({ at, q }, p), true));

const m = (mm) => Math.round(mm / 10) / 100;
const spot = (at) => `${m(at[0])},${m(at[2])}`;
/** What a refusal says stands in the way, as it names it (`"Red Cottage" (<id>)`), or null. */
export const takerIn = (detail) => /would stand through (.{1,120}? \([0-9a-f]{32}-\d+\))/.exec(String(detail ?? ''))?.[1] ?? null;
/** What this client's own refusal says its spot is on (`the path "mill path" (<id>)`), or null. */
export const wayIn = (detail) => /would stand on (the path .{1,160}? \([0-9a-f]{32}-\d+\))/.exec(String(detail ?? ''))?.[1] ?? null;
/** The first line of an answer whose thing stepped aside: that it stands, where, how far from the spot that was asked for and why, and the
 *  one command that puts it elsewhere. In the ten wishes of 29 Dec 2026 an agent read "it stands at ..., which is taken" as a refusal,
 *  sent the command again and had two ships. `did`: what was done to it (`placed`, `moved`); `id`: its own; `through`: it may be meant to
 *  stand through what is there. */
export function asideSaid(from, { to, by_mm }, { what = 'it', did = 'placed', id, taker = null, would = false, hint = true, through = false, shut = false, way = null, creator } = {}) {
  const why = `${m(by_mm)} m from ${spot(from)}, where ${shut ? 'its way in would be shut' : way ? `${way} runs` : `${taker ?? 'something else'} stands`}`;
  if (would) return `${what} would stand at ${spot(to)}, ${why}${hint ? ` (--exact ${way || shut ? 'puts it there all the same' : 'refuses instead'})` : ''}`;
  const move = id === undefined ? null : `\`${commandPrefix()} god move ${id} --at <x,z>${creator ? ` --creator ${creator}` : ''}\``;
  return `done: ${what} is ${did} and stands at ${spot(to)}, ${why}. Do not send it again${move ? `: to put it elsewhere, ${move}${through ? ` (--at ${spot(from)} --through: there all the same, through that)` : way ? ` (--at ${spot(from)} --exact: there all the same, on that path)` : ''}` : ''}`;
}
/** The same as fields, metres. */
export const shiftedSaid = ({ from, to, by_mm }) => ({ from: [m(from[0]), m(from[2])], at: [m(to[0]), m(to[2])], by_m: m(by_mm) });
/** The refusal's text of one that did not: the free spot is named, and why it was not taken by itself. */
export const heldSaid = (detail, step) => (step?.to ? `${detail}. Not taken by itself: ${step.no}` : detail);

/** What an edit's `ops` tell the daemon, so that a refusal comes with `aside`, where the thing goes instead (`stepAside`'s): the
 *  operations put close to another thing. */
export const asideAsked = (close = []) => ({ aside: { close } });
/** `op` put at `aside`'s spot: on the open ground its height stays the ground's there. */
export const putAside = (op, { to }) => ({ ...op, at: op.on_ground === undefined ? to : [to[0], op.at?.[1] ?? 0, to[2]] });

/** `askAside` for a thing whose parent takes it. */
async function askOnce(ask, req, put, { exact, close, hint, turned, creator }) {
  if (exact || req.ops[put].through) return ask(req);
  const { aside, ...a } = await ask({ ...req, ...asideAsked(close ? [put] : []) });
  if (a.ok !== false || !aside || aside.op !== put) return a;
  if (aside.no) return { ...a, detail: heldSaid(a.detail, aside) };
  let b, _, tried = 0;
  for (const spot of [aside, ...(aside.next ?? [])]) {
    const to = { ...spot, from: aside.from };
    let ops;
    try { ops = req.ops.map((o, k) => (k === put ? turned(putAside(o, to)) : o)); } catch { return a; }
    ({ aside: _, ...b } = await ask({ ...req, ops, ...asideAsked(close ? [put] : []) })); // so that a house's way in is asked about there too
    tried++;
    if (b.ok !== false) return { ok: true, says: asideSaid(to.from, to, { ...calledIn(req.ops[put], b), taker: takerIn(a.detail), would: notYet(req, b), hint, through: a.fix === THROUGH_FIX, shut: a.code === DOOR_SHUT, way: a.code === ON_WAY ? wayIn(a.detail) : null, creator }), ...b, shifted: shiftedSaid(to) };
    if (unsure(b)) return b;
    if (!String(b.code).startsWith('edit.')) break; // the world is away, or asks for quiet: no fault of the spot
  }
  return { ...a, detail: heldSaid(a.detail, { ...aside, no: `the world refused ${tried > 1 ? `the ${tried} free spots nearest to it` : 'that'} too: ${b.detail ?? b.code}` }) };
}
/** What the thing of operation `op` is called in the answer `a`: its kind and its number once it stands. */
const calledIn = (op, a) => { const id = op.op === 'move' ? op.node : a.names?.[op.name ?? 1], kind = typeof op.kind === 'string' ? op.kind.split('@')[0].split(':').pop() : null; return { did: op.op === 'move' ? 'moved' : 'placed', ...(id === undefined ? {} : { id: String(id) }), ...(kind ? { what: `${kind}${id === undefined ? '' : ` ${String(id).split('-').pop()}`}` } : {}) }; };
/** Only looked at, or held until a Soul has moved (--when-clear): nothing stands there yet. */
const notYet = (req, a) => req.op === 'check' || a.held !== undefined;
/** Nobody knows whether that edit was made: its own answer stands. */
const unsure = (a) => a.code === 'edit.unanswered' || a.sent === true;

/**
 * Sends `req`, an edit or a check that puts one thing at one spot; where that is taken, the thing goes to the free spot beside
 * it, one of at most SPOTS_MOST, and where it was put in a thing that takes none, it stands at that spot beside the holder (in-own-thing.mjs).
 * `exact`: it does not step aside. `close`: it was put beside or against something. `turned(op)`: the operation again at
 * its new spot, for one that faces a thing. `hint`: whether its command has `--exact`. `plan()`: the copy's plan (`space`).
 */
export async function askAside(ask, req, { exact = false, close = false, hint = true, creator, turned = (op) => op, plan = async () => (await ask({ op: 'space', now: true })).nodes } = {}) {
  const puts = (req.ops ?? []).flatMap((o, k) => (['place', 'move'].includes(o.op) ? [k] : []));
  if (puts.length !== 1 || !['edit', 'check'].includes(req.op)) return ask(req);
  const [put] = puts, a = await askOnce(ask, req, put, { exact, close, hint, turned, creator }), said = [];
  let ops = req.ops, b = a, nodes;
  while (b.ok === false && b.code === NOT_TAKEN_IN && b.op === put && said.length < HOLDERS_MOST) {
    nodes ??= await plan();
    const holder = nodes?.find((n) => String(n.id) === String(ops[put].in)), op = outOf(ops[put], holder);
    if (!op) break;
    ops = ops.map((o, k) => (k === put ? op : o));
    said.push([op, holder]);
    b = await askOnce(ask, { ...req, ops }, put, { exact, close: true, hint, turned, creator });
  }
  if (!said.length || unsure(b)) return b;
  if (b.ok === false) return { ...a, detail: `${a.detail ?? a.code}; and at that spot in ${ops[put].in}, where that stands: ${b.detail ?? b.code}` };
  const [op] = said.at(-1), holder = said[0][1];
  return { ok: true, says: '', ...b, says: standsWords(op, holder, notYet(req, b), b.shifted), stands: standsIn(op, holder, b.shifted) };
}

/**
 * Sends `req`, whose first operation places a thing that was given no spot of its parent (an event's notice): the world puts it at the parent's
 * own 0,0, and where that is taken the free spot its refusal names is as good, however far. `onGround`: the parent is the open ground.
 */
export async function askNoSpot(ask, req, { onGround = false, ...more } = {}) {
  const a = await askAside(ask, req, more), [put, ...rest] = req.ops, free = a.ok === false && TAKEN.has(a.code) && !unsure(a) ? freeIn(a) : null;
  if (!free || !((free.parent ?? null) === null ? onGround : [String(put.in), shortOf(put.in)].includes(free.parent))) return a;
  const b = await askAside(ask, { ...req, ops: [{ ...put, at: free.at }, ...rest] }, { ...more, hint: false });
  if (b.ok === false) return unsure(b) ? b : a;
  const at = b.shifted?.at ?? [m(free.at[0]), m(free.at[2])];
  return { ok: true, ...b, says: `no spot was given, and 0,0 of ${put.in} is taken: the notice ${notYet(req, b) ? 'would stand' : 'stands'} at ${at.join(',')} there (--at x,y,z chooses another spot)` };
}

/** How many spots chosen here the world is asked about after the first. */
export const NEXT_MOST = 5;
/**
 * Sends `req` (`send(req)`), whose thing stands at a spot chosen here. Where the world refuses it because a Soul stands there to take a
 * seat (`stand(detail)`: that place), the next spot clear of it goes (`choose(stands)`: the batch resolved again, clear of all told so far);
 * with none left the first refusal is the answer. `{ answer, chose? }`.
 */
export async function nextSpots(send, req, { choose, stand, first: op }) {
  const put = (req.ops ?? []).findIndex((o) => ['place', 'move'].includes(o.op)), same = put >= 0 && JSON.stringify([req.ops[put].in, req.ops[put].at]) === JSON.stringify([op.in, op.at]);
  const first = await send(req), clear = [];
  if (!same) return { answer: first }; // it goes by other words than those chosen
  for (let a = first, chose; ; ) {
    if (a.ok !== false) return { answer: clear.length ? { ...a, passed: clear.length } : a, chose };
    if (unsure(a)) return { answer: a, chose };
    const at = a.code === 'edit.free-place-blocked' && clear.length < NEXT_MOST ? stand(a.detail) : null;
    if (!at) return { answer: first };
    clear.push(at);
    let next;
    try { next = choose(clear); } catch (e) { if (!e.code) throw e; return { answer: first }; }
    const { in: parent, at: spot, yaw, on_ground } = next.ops[0];
    if (parent !== op.in && op.op !== 'place') return { answer: first };
    chose = next.chose;
    a = await send({ ...req, ops: req.ops.map((o, k) => (k === put ? { ...o, at: spot, ...(parent === undefined ? {} : { in: parent }), ...(yaw === undefined ? {} : { yaw }), ...(on_ground === undefined ? {} : { on_ground }) } : o)) });
  }
}

/** What a command says it chose (`chose`), with the spot and the parent the thing has now. */
export const choseNow = (chose, { shifted, stands }) => (!chose ? {} : { chose: { ...chose, ...(shifted ? { at: shifted.at } : {}), ...(stands ? { in: stands.in, at: stands.at } : {}) } });
