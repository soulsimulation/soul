// Scenes (soulsimulation/soulsimulation#6465): a whole working place in one god verb. A scene is a file of `scenes/` (it ships
// with the client) or one of the creator's own: things placed relative to the scene's own middle, with the footprint
// they need and the words Souls know them by. It goes down as one edit, all or none, so one `undo` takes it back whole.
//
//   souls-god.mjs scene list                                          the scenes here: name, what, footprint, things
//   souls-god.mjs scene place <name or file> (--at x,z | --in <room or named place>) [--yaw r]
//   souls-god.mjs scene place <name or file> --along <path id | '[[x,z],...]'> --count n [--side left|right|both]
//   souls-god.mjs check scene place ...                               the same, checked on the copy; nothing is sent
//   souls-god.mjs scene save <name> --around <id> [<id> ...] --what '<words>'   the god's own (souls#6580)
//
// `--at x,z` is a point on the open ground (world metres); `--in` a room (the scene stands at its middle, turned with
// it) or a named place (at its middle, on the floor or ground under it). `--yaw` turns the scene (radians about +y, in
// the world's plan). Before anything is sent, the client checks that the world has every kind the scene names (the
// kinds its home keeps: `scene.kind-missing`, naming them) and that the scene's footprint is free there of things and
// buildings, inside the room when it is one (`scene.no-room`, with the nearest free spot of its footprint on the open
// ground, as `free WxD --near` finds it). The world then checks the edit as any other (BUILDSAFE among its rules).
//
// The file (`souls-scene/1`): `{schema, name, what, about, footprint_m: [w, d], ops: [...]}`. `what` is one line for
// `scene list`, `about` the longer words. Each op is a `place` of souls-named-batch/1 (named.mjs) without world names:
//   {op: "place", name, kind, in: "spot" | <an earlier op's name>, at: [x, y, z], yaw?, title?, aliases?, what?,
//    uses?, state?: {<name>: value}, fields?: {"<n>": value}, stocked?: n, repeat?, furnish?: true | "<style>"}
// `furnish` (soulsimulation/soulsimulation#8149) marks a building: once it stands, its rooms are furnished as `furnish`
// does (its own style, or the one named), in the same call. The world makes a building's rooms when it places it, so
// the furnishing is the next edit, one for each building, said in the answer (one undo each).
// `in: "spot"` is the scene's own floor (the ground or the room), `at` metres from the scene's middle; in an earlier
// op's thing, metres in that thing (a top at its height). `state` sets a state field by its kind's name for it. A
// container (a kind whose entry has a stock section) is placed stocked: each count full, or `stocked`.
// `repeat` places one op several times; the count is fixed in the file:
//   {"count": n, "row_m": gap, "along"?: "x" | "z"}   a row centred on `at`
//   {"count": n, "ring_m": r, "start"?: radians}     a ring round `at`, the first `start` from +z (south) toward +x;
//                                                    each faces the ring's middle, turned by the op's `yaw` more
// An op placed in a repeated op is placed in each of them. A scene places at most OPS_MOST things.
//
// Every thing a placing makes is named `scene-<scene>-<suffix>-<n>` (its first alias), the suffix new per placing, so
// a scene can be placed twice in one world. Positions in a scene are never world coordinates.
//
// soulsimulation/soulsimulation#9634: on the open ground each op in `spot` stands on the ground under its own `at`, its
// y the height over it (0 in every shipped scene), as `place --at x,z` stands one thing. A scene stood level on the
// ground at its middle would bury its uphill side; this way none of it is buried on a slope, and what stands in or on
// another thing keeps its place in it. In a room, y is over the room's floor.
//
// A scene that holds a plan (a kind with places for parts: a rack bay's, a timber shade's) needs flat ground: the plan
// keeps its places at its own height, whatever the ground does under them. On the open ground each place's ground is
// held against the plan's (`unevenOf`); more than UNEVEN_MOST_MM apart, nothing is sent and the refusal
// (`scene.uneven`) says how far (`uneven_m`) and names the nearest spot both free and flat, as `scene.no-room` does.
//
// soulsimulation/soulsimulation#8149: `--along` lays a street. `n` copies of the scene stand on each side asked (`left`
// of the line's direction by default, its right when the left is not free; `both`: n each side), evenly along the line
// (a path's or road's own line by its id, a thing's long side, or points in world metres), each its footprint's depth
// off the path's edge and turned so its front (+z) faces the path. Every copy's footprint is checked here as one
// scene's is, and against the others; a refusal names the copy (`copy`: 1 to n, its side and spot). The copies go in as
// few edits as hold them, at most OPS_MOST operations an edit, never one copy split; with more than one edit every one
// is checked on the copy before any is sent, and the answer says how many edits (one undo each).
//
// souls#6580: `scene save` reads the named things, and what is in or on them, from the copy and writes them as a scene
// of the god's home (`<home>/scenes/<name>.json`): each thing on the floor at its pose from the middle of their plan
// box (in the frame of the floor they share), each thing in one at its pose in it, with its kind (namespace:name),
// title, aliases, description, uses, colours, and its size when that is not its kind's own. A thing on the open ground is kept by its height over the ground under it
// when the set stands on a slope, else over the set's lowest thing, so a set on a deck is not saved in the air (soulsimulation/soulsimulation#9634), any other by its height over the lowest. Not what Souls made: no state, no Soul, nothing a Soul holds. `scene place`
// and `scene list` read the home's scenes first, then the shipped ones; a home's scene by a shipped one's name wins.

import { takeOpt } from './flags.mjs';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { OPS_MOST } from './genesis.mjs';
import { standsOfAll } from './many-edits.mjs';
import { noteOf } from './receipt-note.mjs';
import { commandPrefix } from '../cli/help-text.mjs';
import { nameSaid } from '../soul/clean.mjs';
import { leftOut, linesOf, saidFirst, SCENE_MARK, WORDS, wordsOf } from './left-out.mjs';
import { F_SCALE } from './painted.mjs';
import { F_TINT } from './recolor.mjs';
import { asOne } from './as-one.mjs';
import { furnishAfter } from './furnish-after.mjs';
import { byPiece, eldestFirst, isFull } from './revisions.mjs';
import { ALIASES_MOST, usesRefusal, usesWords, WHAT_MOST } from './places.mjs';
import { alongLine, blocking, copySpace, edgeOf, freeOf, freeSpots, GATHER_M, inside, lengthOf, overlap } from './space.mjs';
import { entryFor, fieldTaking, stockFields } from './state.mjs';
import { F_WEATHERED } from './things.mjs';

export const SCENE_SCHEMA = 'souls-scene/1';
/** The scenes that ship with the client. */
export const SCENES_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../scenes');
/** The scenes a god saved, in its home. */
export const homeScenes = (home) => join(home, 'scenes');
/** The largest footprint side a scene may have, m. */
export const FOOTPRINT_MOST_M = 100;
/** The most copies `--along` stands on one side of a path (soulsimulation/soulsimulation#8149). */
export const COPIES_MOST = 32;
/** How far a copy stands off the path's edge, m. */
export const EDGE_M = 0.5;
/**
 * How far the ground under a plan's place may lie over or under the plan's own, mm. The world refuses a hold more than
 * 2.06 m over the feet of a 1.75 m body (`assembly.rs` `out_of_reach`), and a shade's cloth is held at 2.025 m on flat
 * ground: 35 mm are left, and who carries it stands farther out, so lower on a slope, than the places measured here.
 */
export const UNEVEN_MOST_MM = 20;
/** How many free spots are held against the ground at a time in the search for a flat one. */
const FLAT_BATCH = 400;

/** What to do about each refusal of a scene (merged into souls-god.mjs FIX). */
export const SCENE_FIX = {
  'scene.unknown': 'scene list names the scenes here; or give the path of a souls-scene/1 file',
  'scene.format': 'a souls-scene/1 file: {"schema", "name", "what", "about", "footprint_m": [w, d], "ops": [place ops]} (god help scenes)',
  'scene.where': 'scene place <name> --at x,z (metres on the open ground), --in <a room or a named place describe lists>, or --along <a path\'s id or \'[[x,z],...]\'> --count n',
  'scene.no-room': 'nothing was sent: place it --at the `nearest` spot (x, z metres in the world), or somewhere larger; along a path, the refusal names the copy: fewer --count, the other --side, or a longer or freer path',
  'scene.uneven': 'nothing was sent: a plan to build on needs flat ground: place it --at the `nearest` spot (x, z metres in the world), or level the ground there first (land flatten: help grow)',
  'scene.kind-missing': 'this world lacks the kinds named: choose another scene, or define them first (a world keeps the kinds it was made with)',
  'daemon.older': `run \`${commandPrefix()} god quit\` with the same --world, then the same command again: the next one starts the daemon anew, from this client`,
  'scene.around': 'scene save <name> --around <id> [<id> ...] --what \'<words>\': things (not Souls, rooms or places) on one floor, within 100 m',
};

const refused = (code, detail, more = {}) => Object.assign(new Error(detail), { code, ...more });
const line = (t) => typeof t === 'string' && !!t.trim() && !/[\r\n]/.test(t);
const num3 = (a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);
const r2 = (n) => Math.round(n * 100) / 100;
const plainKind = (k) => String(k ?? '').split('@')[0];

/** The scenes in `dir`: `[{name, what, footprint_m, things, kinds}]`, by name; a file that is not a scene is left out. */
export function sceneList(dir = SCENES_DIR) {
  const names = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : [];
  const out = [];
  for (const f of names) {
    try {
      const s = checkScene(JSON.parse(readFileSync(join(dir, f), 'utf8')), f);
      const ops = expandScene(s);
      out.push({ name: s.name, what: s.what, footprint_m: s.footprint_m, things: ops.length, kinds: [...new Set(ops.map((o) => o.kind))].sort() });
    } catch { /* not a scene */ }
  }
  return out;
}

/**
 * souls#6580: the scenes of the home's folder `mine` (marked `saved`) and the shipped ones (`shipped`); a saved one by
 * a shipped one's name wins (`over_shipped`), and the shipped one says so (`hidden_by: "saved"`).
 */
export function scenesHere(mine, dir = SCENES_DIR) {
  const own = mine ? sceneList(mine) : [], shipped = sceneList(dir), ownNames = new Set(own.map((s) => s.name)), shippedNames = new Set(shipped.map((s) => s.name));
  return [
    ...own.map((s) => ({ ...s, from: 'saved', ...(shippedNames.has(s.name) ? { over_shipped: true } : {}) })),
    ...shipped.map((s) => ({ ...s, from: 'shipped', ...(ownNames.has(s.name) ? { hidden_by: 'saved' } : {}) })),
  ];
}

/** A scene by its name (a file of the first of `dirs` that has it) or by a path to a file: checked, never placed yet. */
export function loadScene(asked, dirs = SCENES_DIR) {
  const all = [].concat(dirs);
  // a name as it is said, too: "market stall", Market_Stall
  const named = [String(asked ?? ''), String(asked ?? '').trim().toLowerCase().replace(/[\s_]+/g, '-')].filter((n) => /^[a-z0-9][a-z0-9-]*$/.test(n));
  const byName = named.flatMap((n) => all.map((d) => join(d, `${n}.json`))).find(existsSync) ?? null;
  const file = byName ?? (existsSync(String(asked ?? '')) && String(asked).endsWith('.json') ? resolve(String(asked)) : null);
  if (!file) throw refused('scene.unknown', `no scene ${asked}: ${[...new Set(all.flatMap((d) => sceneList(d).map((s) => s.name)))].join(', ') || 'none here'}`);
  let s;
  try { s = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { throw refused('scene.format', `${basename(file)}: ${e.message}`); }
  return checkScene(s, basename(file));
}

/** The scene as given, or refused `scene.format` naming what is wrong. */
export function checkScene(s, label = 'the scene') {
  const bad = (d) => { throw refused('scene.format', `${label}: ${d}`); };
  if (!s || typeof s !== 'object' || s.schema !== SCENE_SCHEMA) bad(`schema is ${SCENE_SCHEMA}`);
  if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(s.name ?? '')) bad('name is lowercase letters, digits and -');
  if (!line(s.what)) bad('what is one line of words');
  if (typeof s.about !== 'string' || !s.about.trim()) bad('about is words');
  const fp = s.footprint_m;
  if (!(Array.isArray(fp) && fp.length === 2 && fp.every((v) => Number.isFinite(v) && v > 0 && v <= FOOTPRINT_MOST_M))) bad(`footprint_m is [w, d] metres, each up to ${FOOTPRINT_MOST_M}`);
  if (!Array.isArray(s.ops) || !s.ops.length) bad('ops is a list of place ops');
  const names = new Set();
  for (const [i, o] of s.ops.entries()) {
    const at = `op ${i}`;
    if (o?.op !== 'place') bad(`${at}: a scene's ops are place ops`);
    if (!line(o.name) || o.name.includes('/') || names.has(o.name)) bad(`${at}: a name of its own, one line, no /`);
    if (typeof o.kind !== 'string' || !o.kind.includes(':')) bad(`${at}: a kind, namespace:name`);
    if (o.in !== 'spot' && !names.has(o.in)) bad(`${at}: in is "spot" or an earlier op's name`);
    if (!num3(o.at)) bad(`${at}: at is [x, y, z] metres`);
    if (o.yaw !== undefined && !Number.isFinite(o.yaw)) bad(`${at}: yaw is radians`);
    if (o.title !== undefined && !line(o.title)) bad(`${at}: a title is one line`);
    if (o.aliases !== undefined && !(Array.isArray(o.aliases) && o.aliases.length < ALIASES_MOST && o.aliases.every(line))) bad(`${at}: aliases are lines of words`);
    if (o.what !== undefined && !(typeof o.what === 'string' && o.what.trim() && Buffer.byteLength(o.what) <= WHAT_MOST)) bad(`${at}: what is words, up to ${WHAT_MOST} bytes`);
    if (o.uses !== undefined && usesRefusal(o.uses)) bad(`${at}: ${usesRefusal(o.uses)}`);
    if (o.state !== undefined && (!o.state || typeof o.state !== 'object' || Array.isArray(o.state))) bad(`${at}: state is {<name>: value}`);
    if (o.fields !== undefined && (!o.fields || typeof o.fields !== 'object' || Object.keys(o.fields).some((k) => !/^\d+$/.test(k)))) bad(`${at}: fields is {"<n>": value}`);
    if (o.stocked !== undefined && !(Number.isInteger(o.stocked) && o.stocked >= 0)) bad(`${at}: stocked is a whole number`);
    if (o.furnish !== undefined && !(o.furnish === true || (typeof o.furnish === 'string' && /^[a-z0-9_-]{1,40}$/.test(o.furnish)))) bad(`${at}: furnish is true (the building's own style) or a style's name`);
    if (o.furnish !== undefined && (o.in !== 'spot' || o.repeat !== undefined)) bad(`${at}: a building furnished stands on the scene's floor, once`);
    const r = o.repeat;
    if (r !== undefined) {
      const ok = r && Number.isInteger(r.count) && r.count >= 2 && ((Number.isFinite(r.row_m) && r.row_m > 0 && r.ring_m === undefined && [undefined, 'x', 'z'].includes(r.along))
        || (Number.isFinite(r.ring_m) && r.ring_m > 0 && r.row_m === undefined && r.along === undefined && (r.start === undefined || Number.isFinite(r.start))));
      if (!ok) bad(`${at}: repeat is {"count": n (2 or more), "row_m": m, "along"?: "x"|"z"} or {"count": n, "ring_m": m, "start"?: radians}`);
    }
    names.add(o.name);
  }
  const n = expandScene(s).length;
  if (n > OPS_MOST) bad(`it places ${n} things: at most ${OPS_MOST}, one edit`);
  return s;
}

/**
 * The scene's things, one op each: `repeat` expanded (a row or a ring, each named `<name>-<k>`), and an op placed in a
 * repeated op placed in each of them. Positions stay the scene's own: `{name, kind, in, at, yaw, ...words}`.
 */
export function expandScene(s) {
  const made = new Map(), out = [];
  for (const o of s.ops) {
    const parents = o.in === 'spot' ? ['spot'] : made.get(o.in);
    const spots = spotsOf(o), mine = [];
    for (const [p, parent] of parents.entries()) {
      for (const [k, sp] of spots.entries()) {
        const suffix = [parents.length > 1 ? p + 1 : null, spots.length > 1 ? k + 1 : null].filter((x) => x !== null).join('-');
        const { repeat: _, ...rest } = o;
        const one = { ...rest, name: suffix ? `${o.name}-${suffix}` : o.name, in: parent, at: sp.at, yaw: sp.yaw };
        mine.push(one.name);
        out.push(one);
      }
    }
    made.set(o.name, mine);
  }
  return out;
}

/** Where one op's copies stand: `[{at, yaw}]`, its own spot when it has no repeat. */
export function spotsOf(o) {
  const [x, y, z] = o.at, yaw = o.yaw ?? 0, r = o.repeat;
  if (!r) return [{ at: [x, y, z], yaw }];
  if (r.row_m !== undefined) {
    return Array.from({ length: r.count }, (_, k) => {
      const d = (k - (r.count - 1) / 2) * r.row_m;
      return { at: r.along === 'z' ? [x, y, r2z(z + d)] : [r2z(x + d), y, z], yaw };
    });
  }
  return Array.from({ length: r.count }, (_, k) => {
    const a = (r.start ?? 0) + (2 * Math.PI * k) / r.count;
    return { at: [r2z(x + r.ring_m * Math.sin(a)), y, r2z(z + r.ring_m * Math.cos(a))], yaw: a + Math.PI + yaw };
  });
}
/** Metres to the micrometre: a ring's sines rounded, so the same file gives the same bytes. */
const r2z = (v) => Math.round(v * 1e6) / 1e6;

/** The kinds the scene names that the home's library (`entries`, its kinds files) lacks. */
export function kindsMissing(ops, entries) {
  return [...new Set(ops.map((o) => plainKind(o.kind)))].filter((k) => !entryFor(entries, k)).sort();
}

/** The plan size, m, of a w x d footprint turned by `yaw`: what `blocking` tests (axis-aligned). */
export function turnedSize([w, d], yaw) {
  const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
  return [r2(w * c + d * s), r2(w * s + d * c)];
}

/** A point of the scene ([x, z] m from its middle) turned by `yaw` and moved to `centre`. */
export const turned = ([x, z], yaw, [cx, cz]) => [cx + x * Math.cos(yaw) + z * Math.sin(yaw), cz - x * Math.sin(yaw) + z * Math.cos(yaw)];

/** A plan's places on its floor, `[[x, z]]` mm in its own frame: a kind with a place for a part joined to others; else none. */
export function partPlaces(entry) {
  const slots = Object.values(entry?.slots ?? {});
  if (!slots.some((s) => s?.admits === 'thing' && s.joins?.length)) return [];
  const at = slots.filter((s) => num3(s?.at_mm)).map((s) => [s.at_mm[0], s.at_mm[2]]);
  return [...new Map(at.map((p) => [String(p), p])).values()];
}

/** Each plan of the scene that stands on its floor, as points in mm from the scene's middle: its own, then its places'. */
const plansOf = (ops, entries) => ops.filter((o) => o.in === 'spot').flatMap((o) => {
  const places = partPlaces(entryFor(entries, plainKind(o.kind))), own = [o.at[0] * 1000, o.at[2] * 1000];
  return places.length ? [[own, ...places.map((p) => turned(p, o.yaw ?? 0, own))]] : [];
});

/**
 * How uneven the ground is under the scene's `plans` at each of `spots` (`{centre: mm in the ground, yaw}`): the most a
 * place's ground lies over or under its plan's, mm (Infinity: a place off the ground); null when the client's copy has
 * no ground with heights.
 */
async function unevenOf(ask, plans, spots) {
  const points = spots.flatMap((s) => plans.flat().map((p) => turned(p, s.yaw, s.centre).map(Math.round)));
  const { heights } = await ask({ op: 'space', heights: points });
  if (!Array.isArray(heights)) return null;
  let i = 0;
  return spots.map(() => Math.max(...plans.map((p) => {
    const [own, ...under] = heights.slice(i, i += p.length);
    return own === null || under.includes(null) ? Infinity : Math.max(...under.map((h) => Math.abs(h - own)));
  })));
}
const unevenWords = (mm) => (mm === Infinity ? 'part of the plan is off the world\'s ground' : `the ground under the plan's places is up to ${Math.round(mm) / 10} cm over or under the plan's own: at most ${UNEVEN_MOST_MM / 10} cm`);
const unevenFields = (mm) => ({ ...(mm === Infinity ? {} : { uneven_m: Math.round(mm) / 1000 }), most_m: UNEVEN_MOST_MM / 1000 });

/** Refused `scene.uneven`, with the nearest spot free and flat, when the scene's plans do not stand flat at `spot`. */
async function flatOr(ask, plans, space, spot, footprint) {
  const mm = (await unevenOf(ask, plans, [spot]))?.[0];
  if (mm === undefined || mm <= UNEVEN_MOST_MM) return;
  const size = turnedSize(footprint, spot.worldYaw), around = space.gather(`${spot.world[0]},${spot.world[1]}`, GATHER_M), input = { ...around, fills: [...around.fills, ...space.waters()], point: spot.world };
  let nearest = null, batch = [];
  const look = async () => {
    const uneven = await unevenOf(ask, plans, batch.map((s) => ({ centre: space.toLocal(spot.parent, s.p), yaw: spot.yaw })));
    const s = batch[uneven?.findIndex((v) => v <= UNEVEN_MOST_MM) ?? -1];
    if (s) nearest = { at: s.p, distance: Math.round(s.d * 10) / 10 };
    batch = [];
  };
  for (const s of freeSpots(input, size)) {
    if (batch.push(s) === FLAT_BATCH) await look();
    if (nearest) break;
  }
  if (!nearest && batch.length) await look();
  throw refused('scene.uneven', `at ${spot.world.map(r2).join(',')} ${unevenWords(mm)}${nearest ? '' : '; no flat, free spot within reach'}`, { ...unevenFields(mm), nearest, footprint_m: size });
}

/** Radians as the wire's whole millidegrees, 0 to a turn. */
const mdeg = (r) => ((Math.round((r * 180_000) / Math.PI) % 360_000) + 360_000) % 360_000;

/**
 * The edit's operations: each thing a `place` (`name` its number in the edit), the scene's middle at `centre` ([x, z]
 * mm in `parent`), turned `yaw` (radians in the parent's frame). Names `scene-<scene>-<suffix>-<n>`, the scene's words,
 * state by name and stock from the home's `entries`. Each on the floor is `on_ground`: the daemon stands it on the open
 * ground under it when `parent` is that (`things.mjs` groundedOps).
 */
export function sceneOps(scene, ops, { parent, centre, yaw = 0, suffix, entries }) {
  const number = new Map(ops.map((o, i) => [o.name, i + 1]));
  return ops.map((o, i) => {
    const top = o.in === 'spot';
    const [x, z] = top ? turned([o.at[0] * 1000, o.at[2] * 1000], yaw, centre) : [o.at[0] * 1000, o.at[2] * 1000];
    const fields = {};
    for (const [k, v] of Object.entries(o.fields ?? {})) fields[k] = v;
    for (const [k, v] of Object.entries(o.state ?? {})) fields[fieldTaking(entries, o.kind, k, v)] = v;
    const e = entryFor(entries, o.kind);
    if (o.stocked !== undefined || Object.keys(e?.stock ?? {}).length) {
      for (const f of stockFields(entries, o.kind)) fields[f.n] = o.stocked ?? f.max;
    }
    const alias = `scene-${scene.name}-${suffix}-${i + 1}`;
    fields[WORDS.aliases] = { words: [alias, ...(o.aliases ?? []).map((a) => a.trim())].join('\n') };
    if (o.title !== undefined) fields[WORDS.title] = { words: o.title.trim() };
    if (o.what !== undefined) fields[WORDS.what] = { words: o.what.trim() };
    if (o.uses !== undefined) fields[WORDS.uses] = { words: usesWords(o.uses) };
    return {
      op: 'place', name: i + 1, kind: o.kind, in: top ? parent : number.get(o.in),
      at: [Math.round(x), Math.round(o.at[1] * 1000), Math.round(z)], ...(top ? { on_ground: true } : {}), yaw: mdeg((o.yaw ?? 0) + (top ? yaw : 0)), fields,
    };
  });
}

// --- souls#6580: a god's own scene, saved from the copy ------------------------------------------------------------

/** What a saved thing keeps of its own look: its colours (field 145), how worn and overgrown it is (175), and its size when it is not its kind's (field 23). A thing of a
 *  kind the creator made (`own`) keeps no size: a size goes in with a thing that says where it came from, and such a thing the page
 *  draws from the library, not from its creator's definition: a plain box in place of theirs. */
const keptFields = (f, own) => ({
  ...(Array.isArray(f?.[F_TINT]) && f[F_TINT].length ? { [F_TINT]: f[F_TINT] } : {}),
  ...(Array.isArray(f?.[F_WEATHERED]) && f[F_WEATHERED].length === 2 ? { [F_WEATHERED]: f[F_WEATHERED] } : {}),
  ...(!own && sized(f) ? { [F_SCALE]: f[F_SCALE] } : {}),
});
function sized(f) { return Number.isSafeInteger(f?.[F_SCALE]) && f[F_SCALE] > 0 && f[F_SCALE] !== 1e6; }
/** Kinds that are not a scene's things: the world, its ground and floors, a room's openings, a part label. */
const NOT_SAVED = new Set(['souls:place', 'eden:world', 'eden:ground', 'eden:floor', 'eden:window', 'eden:doorway', 'eden:calendar_entry', 'eden:room', 'eden:place', 'eden:part']);
/** Whether a node of the copy is a thing a scene keeps: not a Soul, not a Soul's own record, not an activity or a shape. */
const keeps = (n) => {
  const k = plainKind(n.kind);
  return !NOT_SAVED.has(k) && !k.startsWith('souls:') && !/_activity$/.test(k) && !n.soul && !n.line && !n.outline;
};
const UNIT = 2 ** 30;
/** A node's pose in its parent, its slot's point and turn first: `{at: [x, y, z] m, yaw}` (radians about +y). */
function poseIn(n, parent) {
  const q = n.rot ?? [UNIT, 0, 0, 0];
  let at = (n.pos ?? [0, 0, 0]).map((c) => c / 1e6), yaw = 2 * Math.atan2(q[2], q[0]);
  const row = n.slot !== undefined ? parent?.slots?.find((r) => Number(r[0]) === n.slot) : null;
  if (row) {
    const a = ((Number(row[4]) || 0) / 1000) * (Math.PI / 180), [x, z] = turned([at[0], at[2]], a, [row[1] / 1000, row[3] / 1000]);
    at = [x, row[2] / 1000 + at[1], z], yaw += a;
  }
  return { at, yaw };
}
const mm3 = (v) => Math.round(v * 1000) / 1000;
/** Radians in (-pi, pi], to the micro-radian. */
const plainYaw = (r) => { const a = Math.atan2(Math.sin(r), Math.cos(r)); return Math.round(a * 1e6) / 1e6; };

/**
 * The things `scene save` keeps (`space`, a `copySpace` of `nodes`): each named one (by id or name) and what is in or
 * on it at any depth, parents first: `[{node, in: index of its parent's entry | null}]`. Refused `scene.around`: a name
 * that names nothing or no thing, or things on different floors.
 */
export function sceneNodes(space, nodes, asked) {
  const byId = new Map(nodes.map((n) => [String(n.id), n])), kids = new Map();
  for (const n of nodes) if (n.parent != null) kids.set(String(n.parent), [...(kids.get(String(n.parent)) ?? []), n]);
  const named = [];
  for (const a of asked) {
    const n = space.find(a);
    if (!n) throw refused('scene.around', `nothing here is called ${a}`);
    if (!keeps(n)) throw refused('scene.around', `${a} is ${n.soul ? 'a Soul' : plainKind(n.kind)}: a scene is made of things`);
    if (!named.some((m) => String(m.id) === String(n.id))) named.push(n);
  }
  // A named thing in another named thing comes with it
  const under = named.map((n) => space.within(n.id));
  const tops = named.filter((n) => !under.some((w) => w.has(String(n.id))));
  const floors = [...new Set(tops.map((n) => String(n.parent)))];
  if (floors.length > 1) throw refused('scene.around', `the things stand on ${floors.length} floors (${floors.join(', ')}): name things on one`);
  const out = [];
  const add = (n, parent) => {
    const k = out.push({ node: n, in: parent }) - 1;
    for (const c of kids.get(String(n.id)) ?? []) if (keeps(c)) add(c, k);
  };
  for (const n of tops) add(n, null);
  return { floor: byId.get(floors[0]) ?? null, things: out };
}

/**
 * souls#6580: the scene of the named things (`ids`) on the copy (`nodes`, the daemon's `space` answer): a checked
 * souls-scene/1, its things' poses from the middle of their plan box, the footprint that box. `words` gives each
 * node's words by field number (the daemon's `fields` answer): its title, aliases, description and uses; `fields` its
 * fields, of which its colours, its wear and its size are kept (`keptFields`); `own`: the ids of things of a creator's own kinds. `full`: the full name of each thing of a creator's own
 * kind, by its id, kept in place of the plain one (a pack carries that very kind: soulsimulation/soulsimulation#10890).
 */
export function saveScene(nodes, ids, { name, what, words = new Map(), fields = new Map(), own = new Set(), full = new Map() }) {
  const space = copySpace(nodes), { floor, things } = sceneNodes(space, nodes, ids);
  const byId = new Map(nodes.map((n) => [String(n.id), n]));
  // The plan box of every thing kept, in the floor's frame (mm)
  let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (const { node } of things) {
    const p = space.planOf(node.id);
    for (const c of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const [x, z] = floor ? space.toLocal(floor.id, turned([c[0] * p.half[0], c[1] * p.half[1]], p.yaw, p.centre)) : turned([c[0] * p.half[0], c[1] * p.half[1]], p.yaw, p.centre).map((v) => v * 1000);
      lo = [Math.min(lo[0], x), Math.min(lo[1], z)], hi = [Math.max(hi[0], x), Math.max(hi[1], z)];
    }
  }
  const mid = [(lo[0] + hi[0]) / 2000, (lo[1] + hi[1]) / 2000];
  const footprint = [hi[0] - lo[0], hi[1] - lo[1]].map((v) => Math.max(0.1, Math.ceil(v / 100) / 10));
  if (footprint.some((v) => v > FOOTPRINT_MOST_M)) throw refused('scene.around', `the things span ${footprint.join(' by ')} m: a scene is at most ${FOOTPRINT_MOST_M} m a side`);
  if (things.length > OPS_MOST) throw refused('scene.around', `${things.length} things: a scene places at most ${OPS_MOST}`);
  const poses = things.map(({ node }) => poseIn(node, byId.get(String(node.parent))));
  const ground = Math.min(...things.map((t, k) => (t.in === null ? poses[k].at[1] : Infinity)));
  // Things that rest on the ground at more than one height are a set on a slope: each is kept by its height over the
  // ground under it. Any other set stands level, on a lawn or a deck, whatever the ground does under it: each is kept by
  // its height over the lowest, one sunk into the ground as far in it.
  const resting = things.flatMap(({ node, in: up }, k) => (up === null && Math.abs(node.over ?? Infinity) <= 10_000 ? [poses[k].at[1]] : []));
  const slope = resting.length > 1 && Math.max(...resting) - Math.min(...resting) > 0.01;
  const height = (node, y) => mm3(node.over === undefined ? y - ground : slope ? node.over / 1e6 : Math.min(y - ground, node.over / 1e6)) + 0;
  const counts = new Map(), opName = [];
  const ops = things.map(({ node, in: up }, k) => {
    const plain = plainKind(node.kind), kind = full.get(String(node.id)) ?? plain, short = plain.split(':').pop(), n = (counts.get(short) ?? 0) + 1;
    counts.set(short, n);
    opName.push(`${short}-${n}`);
    const { at, yaw } = poses[k];
    const w = words.get(String(node.id)) ?? {};
    const aliases = linesOf(w[WORDS.aliases]).filter((a) => !SCENE_MARK.test(a)).slice(0, ALIASES_MOST - 1), uses = linesOf(w[WORDS.uses]);
    const said = String(w[WORDS.what] ?? '').trim(), looks = keptFields(fields.get(String(node.id)), own.has(String(node.id)));
    return {
      op: 'place', name: opName[k], kind, in: up === null ? 'spot' : opName[up],
      at: up === null ? [mm3(at[0] - mid[0]), height(node, at[1]), mm3(at[2] - mid[1])] : at.map(mm3),
      ...(plainYaw(yaw) ? { yaw: plainYaw(yaw) } : {}),
      ...(line(w[WORDS.title]) ? { title: w[WORDS.title].trim() } : {}),
      ...(aliases.length ? { aliases } : {}),
      ...(said && Buffer.byteLength(said) <= WHAT_MOST ? { what: said } : {}),
      ...(uses.length && !usesRefusal(uses) ? { uses } : {}),
      ...(Object.keys(looks).length ? { fields: looks } : {}),
    };
  });
  const sizes = ops.filter((o) => o.fields?.[F_SCALE] !== undefined).length;
  if (ops.length + sizes > OPS_MOST) throw refused('scene.around', `${ops.length} things, ${sizes} of them with a size of their own, which counts as one more: a scene places at most ${OPS_MOST}`);
  const kinds = [...new Set(ops.map((o) => plainKind(o.kind)))].sort();
  return checkScene({ schema: SCENE_SCHEMA, name, what: what.trim(), about: `${what.trim()} Saved by its god with scene save: ${ops.length} things (${kinds.join(', ')}), as placed, with no Soul's state.`, footprint_m: footprint, ops }, name);
}

/** The scene as its file is written: its words, then one op a line, as the shipped ones are. */
const sceneText = (s) => `{\n${['schema', 'name', 'what', 'about', 'footprint_m'].map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(s[k])}`).join(',\n')},\n  "ops": [\n${s.ops.map((o) => `    ${JSON.stringify(o)}`).join(',\n')}\n  ]\n}\n`;

/**
 * The words of `scene list`, `scene save`, `scene place` and `check scene place`: `{act: 'list'} | {act: 'save', name,
 * around, what} | {act: 'place', scene, at?, in?, yaw?, dry}`.
 */
export function sceneArgs(words, dry = false) {
  const how = 'scene list | scene save <name> --around <id> [<id> ...] --what \'<words>\' | scene place <name or file> (--at x,z | --in <room or named place>) [--yaw r] | scene place <name or file> --along <path id | \'[[x,z],...]\'> --count n [--side left|right|both]';
  const args = [...words], act = args.shift();
  if (act === 'list' && !args.length && !dry) return { act: 'list' };
  const take = (k) => takeOpt(args, k);
  if (act === 'save' && !dry) {
    const what = take('--what'), i = args.indexOf('--around'), around = i < 0 ? [] : args.slice(i + 1), name = i < 0 ? args : args.slice(0, i);
    if (name.length !== 1 || !around.length || around.some((a) => a.startsWith('--'))) throw refused('usage', how);
    if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(name[0])) throw refused('usage', `a scene's name is lowercase letters, digits and -, not ${name[0]}`);
    if (!line(what)) throw refused('usage', `--what '<one line saying what the scene is>': ${how}`);
    return { act: 'save', name: name[0], around, what };
  }
  if (act !== 'place') throw refused('usage', how);
  const at = take('--at'), into = take('--in'), yaw = take('--yaw'), along = take('--along'), count = take('--count'), side = take('--side');
  if (along !== undefined || count !== undefined || side !== undefined) {
    // soulsimulation/soulsimulation#8149: a street of copies along a path
    const street = 'scene place <name or file> --along <path id | \'[[x,z],...]\'> --count n [--side left|right|both]';
    if (args.length !== 1 || along === undefined || count === undefined || at !== undefined || into !== undefined) throw refused('usage', street);
    if (yaw !== undefined) throw refused('usage', `--along turns each copy to face the path: no --yaw. ${street}`);
    if (!(/^\d+$/.test(count) && Number(count) >= 1 && Number(count) <= COPIES_MOST)) throw refused('usage', `--count is 1 to ${COPIES_MOST} copies a side, not ${count}`);
    if (side !== undefined && !['left', 'right', 'both'].includes(side)) throw refused('usage', `--side is left, right or both (of the path, looking along it), not ${side}`);
    let path = along;
    if (String(along).trim().startsWith('[')) {
      try { path = JSON.parse(along); } catch { path = null; }
      if (!(Array.isArray(path) && path.length >= 2 && path.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)))) throw refused('usage', `--along '[[x,z],[x,z],...]': two or more points in metres, not ${along}`);
    }
    return { act: 'place', scene: args[0], dry, along: path, count: Number(count), ...(side ? { side } : {}) };
  }
  if (args.length !== 1 || (at === undefined) === (into === undefined)) throw refused('usage', how);
  const out = { act: 'place', scene: args[0], dry };
  if (at !== undefined) {
    const p = String(at).split(',').map(Number);
    if (p.length !== 2 || !p.every(Number.isFinite)) throw refused('usage', `--at x,z in metres, not ${at}`);
    out.at = p;
  } else out.in = into;
  if (yaw !== undefined) { if (!Number.isFinite(Number(yaw))) throw refused('usage', `--yaw is radians, not ${yaw}`); out.yaw = Number(yaw); }
  return out;
}

/**
 * Where the scene goes on the copy's plan (`space`, a `copySpace`): `{parent, centre: [x, z] mm in it, yaw in it,
 * world: [x, z] m, worldYaw}`, or refused: `scene.where` (nothing there to stand in), `scene.no-room` (its footprint is
 * not free there), with the nearest free footprint on the open ground.
 */
export function spotOf(space, nodes, asked, footprint) {
  const ground = nodes.find((n) => /:ground$/.test(plainKind(n.kind)));
  let parent, world, holder = null, parentYaw = 0, worldYaw = asked.yaw;
  // a building's rooms lie over each other on the plan: the one on its ground storey
  const floorOf = (id) => space.aboveOf(id, 'eden:floor'), risen = (id) => Number(nodes.find((n) => String(n.id) === String(id))?.pos?.[1] ?? 0);
  const up = ({ id }) => Math.abs(risen(id) + risen(floorOf(id))); // a storey's height is in its floor's place or in its rooms'
  const near = ([x, z], reach) => space.gather(`${x.toFixed(6)},${z.toFixed(6)}`, reach); // 1e-16 is no number to it
  const roomAt = ([x, z]) => near([x, z], 1).rooms.filter((r) => inside(r.outline, [x, z])).sort((a, b) => up(a) - up(b))[0];
  const roomy = asked.at && roomAt(asked.at);
  if (roomy) { // soulsimulation/soulsimulation#11656: in the room there, as `--in` it, and not on the ground under its floor
    world = asked.at, parent = String(roomy.id), holder = roomy.outline, parentYaw = space.planOf(roomy.id)?.yaw ?? 0;
  } else if (asked.at) {
    if (!ground) throw refused('scene.where', 'this world has no open ground: place the scene --in a room');
    parent = String(ground.id), world = asked.at, parentYaw = space.planOf(parent)?.yaw ?? 0;
  } else {
    const n = space.find(asked.in);
    if (!n) throw refused('scene.where', `nothing here is called ${asked.in}`);
    const p = space.planOf(n.id);
    if (!p.outline) throw refused('scene.where', `${asked.in} (${p.kind}) is not a room or a named place`);
    world = p.centre;
    if (/:room$/.test(p.kind)) { parent = p.id, holder = p.outline, parentYaw = p.yaw; worldYaw ??= p.yaw; }
    else {
      // A named place is not a parent: the floor under its middle, the room holding it, else the open ground
      const room = roomAt(world);
      if (room) { parent = String(room.id), holder = room.outline, parentYaw = space.planOf(room.id)?.yaw ?? 0; }
      else if (ground) { parent = String(ground.id), parentYaw = space.planOf(parent)?.yaw ?? 0; }
      else throw refused('scene.where', `no floor or ground under ${asked.in}`);
    }
  }
  worldYaw ??= 0;
  const size = turnedSize(footprint, worldYaw), input = near(world, GATHER_M);
  // In a room, the room itself is the floor: the footprint lies within its outline, clear of what stands in it; what is
  // on another storey is not in its way
  const floor = holder && floorOf(parent);
  const dry = { ...input, fills: [...input.fills, ...space.waters()] }, here = holder ? { ...input, rooms: input.rooms.filter((r) => String(r.id) !== parent && floorOf(r.id) === floor), fills: input.fills.filter((f) => [null, floor].includes(floorOf(f.id))) } : dry;
  const half = size.map((v) => v / 2), corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [world[0] + a * half[0], world[1] + b * half[1]]);
  const outside = holder && !corners.every((c) => inside(holder, c));
  const blocked = blocking(here, world, size);
  if (outside || blocked.length) {
    const free = freeOf({ ...dry, point: world }, size), wet = new Set(holder ? [] : space.waters().map((w) => w.id.replace(/\.(\d+)$/, '-$1'))), on = blocked.filter((b) => !wet.has(b.id)), into = blocked.filter((b) => wet.has(b.id));
    throw refused('scene.no-room', `its ${size.join(' by ')} m footprint is not free at ${world.map(r2).join(',')}${outside ? ': it does not fit inside the room' : ''}${on.length ? `: ${on.slice(0, 6).map((b) => nameSaid(b.name, b.id)).join(', ')} stand there` : ''}${into.length ? `: it would stand in the water of ${into.map((b) => nameSaid(b.name, b.id)).join(', ')}` : ''}`,
      { nearest: free.at ? { at: free.at, distance: free.distance } : null, footprint_m: size, blocked_by: blocked.slice(0, 12) });
  }
  return { parent, open: parent === String(ground?.id), centre: space.toLocal(parent, world), yaw: worldYaw - parentYaw, world, worldYaw };
}

// --- soulsimulation/soulsimulation#8149: a street of copies along a path -------------------------------------------

/**
 * The line `--along` names on the copy's plan (`space`): `{line: [[x, z], ...] m, width: m from the line to the path's
 * edge, of}`. Points as given; a path or road by its id or name, its own line and half width; a thing, its long side
 * through its middle and half its short side.
 */
export function lineOf(space, along) {
  if (Array.isArray(along)) return { line: along, width: 0, of: null };
  const n = space.find(along);
  if (!n) throw refused('scene.where', `--along ${along}: nothing here is called that`);
  const o = space.planOf(n.id);
  if (o.line) return { line: o.line, width: edgeOf(o), of: o.id };
  const long = o.half[0] >= o.half[1], t = long ? [Math.cos(o.yaw), -Math.sin(o.yaw)] : [Math.sin(o.yaw), Math.cos(o.yaw)], len = long ? o.half[0] : o.half[1];
  return { line: [[o.centre[0] - t[0] * len, o.centre[1] - t[1] * len], [o.centre[0] + t[0] * len, o.centre[1] + t[1] * len]], width: long ? o.half[1] : o.half[0], of: o.id };
}

/** The plan corners ([x, z] m) of a `[w, d]` footprint turned by `yaw` about `centre`. */
const cornersOf = ([w, d], yaw, centre) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => turned([(a * w) / 2, (b * d) / 2], yaw, centre));

/**
 * Where each copy stands along `line` (`width` m to the path's edge) on `side` (1 its left, -1 its right, looking along
 * it from above, +y up: walking toward +x, the left is -z, north): `count` copies spread evenly, each its footprint's
 * depth off the edge and turned so its +z faces the path: `[{at: [x, z] m, yaw}]`. Copies that would overlap each
 * other are refused `scene.no-room`.
 */
export function alongSpots(line, width, count, side, [w, d]) {
  const total = lengthOf(line);
  if (!(total > 0)) throw refused('scene.where', '--along: the line has no length');
  const gap = total / count, out = [];
  for (let i = 0; i < count; i++) {
    const { p, n } = alongLine(line, gap * (i + 0.5)), o = [-n[0] * side, -n[1] * side], off = width + EDGE_M + d / 2;
    out.push({ at: [r2z(p[0] + o[0] * off), r2z(p[1] + o[1] * off)], yaw: Math.atan2(-o[0], -o[1]) + 0 });
  }
  for (let i = 0; i < out.length; i++) {
    for (let j = i + 1; j < out.length; j++) {
      if (overlap(cornersOf([w, d], out[i].yaw, out[i].at), cornersOf([w, d], out[j].yaw, out[j].at))) {
        throw refused('scene.no-room', `${count} copies ${r2(w)} m wide do not fit along a line ${r2(total)} m long: copies ${i + 1} and ${j + 1} would overlap`, { copy: j + 1, footprint_m: [w, d] });
      }
    }
  }
  return out;
}

/** The copies' spots, each checked on the copy as one scene's is: `[{copy, side, spot}]`, or the refusal naming the copy. */
function streetOf(a, scene, space, nodes) {
  const { line, width, of } = lineOf(space, a.along);
  const sides = a.side === 'both' ? [['left', 1], ['right', -1]] : a.side === 'right' ? [['right', -1]] : [['left', 1]];
  const one = (which) => {
    const copies = [];
    for (const [name, s] of which) {
      for (const sp of alongSpots(line, width, a.count, s, scene.footprint_m)) {
        const k = copies.length + 1;
        try { copies.push({ copy: k, side: name, spot: spotOf(space, nodes, { at: sp.at, yaw: sp.yaw }, scene.footprint_m) }); } catch (e) {
          e.message = `copy ${k} of ${a.count * which.length} (${name} side, at ${sp.at.map(r2).join(',')}): ${e.message}`;
          throw Object.assign(e, { copy: k });
        }
      }
    }
    return copies;
  };
  // No side asked: the left, else the right when the left is not free
  if (a.side !== undefined) return { copies: one(sides), of };
  try { return { copies: one(sides), of }; } catch (e) {
    if (e.code !== 'scene.no-room') throw e;
    try { return { copies: one([['right', -1]]), of }; } catch { throw e; }
  }
}

/** The copies' operations packed into edits of at most OPS_MOST, a copy never split: `[{ops, copies: [{copy, from, to}]}]`. */
export function streetEdits(each) {
  const edits = [];
  for (const { copy, ops } of each) {
    let e = edits.at(-1);
    if (!e || e.ops.length + ops.length > OPS_MOST) edits.push(e = { ops: [], copies: [] });
    const base = e.ops.length;
    e.copies.push({ copy, from: base, to: base + ops.length - 1 });
    for (const o of ops) e.ops.push(o.op === 'set' ? { ...o, node: o.node + base } : { ...o, name: o.name + base, in: typeof o.in === 'number' ? o.in + base : o.in });
  }
  return edits;
}

/** The copy an edit's refused operation (its index `op`) belongs to. */
const copyAt = (edit, op) => (Number.isInteger(op) ? edit.copies.find((c) => op >= c.from && op <= c.to)?.copy : undefined);

async function streetOnce(a, ask, scene, ops, nodes, { entries, suffix }) {
  const space = copySpace(nodes), { copies, of } = streetOf(a, scene, space, nodes);
  const plans = plansOf(ops, entries), uneven = plans.length ? await unevenOf(ask, plans, copies.map((c) => c.spot)) : null;
  const k = uneven?.findIndex((v) => v > UNEVEN_MOST_MM) ?? -1;
  if (k >= 0) throw refused('scene.uneven', `copy ${k + 1} of ${copies.length} (${copies[k].side} side, at ${copies[k].spot.world.map(r2).join(',')}): ${unevenWords(uneven[k])}`, { ...unevenFields(uneven[k]), copy: k + 1, footprint_m: scene.footprint_m });
  const each = copies.map(({ copy, spot }) => ({ copy, ops: withSizes(sceneOps(scene, ops, { parent: spot.parent, centre: spot.centre, yaw: spot.yaw, suffix: `${suffix}-${copy}`, entries }), `${scene.name}-${suffix}-${copy}`) }));
  const edits = streetEdits(each);
  const said = { scene: scene.name, along: of ?? 'line', count: copies.length, sides: [...new Set(copies.map((c) => c.side))], footprint_m: scene.footprint_m, suffix, edits: edits.length };
  const refusal = (answer, e, k, sent) => {
    const copy = copyAt(e, answer.op), c = copies.find((x) => x.copy === copy);
    return { ...answer, ...said, ...(copy ? { copy, detail: `copy ${copy} of ${copies.length} (${c.side} side, at ${c.spot.world.map(r2).join(',')}): ${answer.detail ?? answer.code}` } : { copies_in_edit: e.copies.map((x) => x.copy) }), edit: k + 1, sent, req: { op: a.dry ? 'check' : 'edit', ops: e.ops } };
  };
  // More than one edit: every one is checked on the copy first, so a refusal sends nothing
  if (a.dry || edits.length > 1) {
    for (const [k, e] of edits.entries()) {
      const v = await ask({ op: 'check', ops: e.ops });
      if (v.ok === false) return refusal(v, e, k, 0);
    }
    if (a.dry) return { ok: true, local: true, ...said, placed: copies.length * ops.length, req: { op: 'check', ops: edits.at(-1).ops } };
  }
  const placedCopies = [], sequences = [], made = [];
  let last = null;
  for (const [k, e] of edits.entries()) {
    const req = { op: 'edit', ops: e.ops };
    const answer = await ask(req);
    if (answer.ok === false) return { ...refusal(answer, e, k, k), ...(k ? { undo: `${k} edit${k > 1 ? 's' : ''} went in before this one: ${answer.code === 'edit.unanswered' ? 'nobody knows whether this one did too, `undo --list` shows which stand, each to be taken back by its number' : await asOne(ask, sequences, `part of a street of ${scene.name}`) ? 'one undo takes back all of them' : 'one undo takes back each'}` } : {}) };
    made.push(answer);
    if (answer.sequence !== undefined) sequences.push(answer.sequence);
    for (const c of e.copies) {
      const spot = copies.find((x) => x.copy === c.copy);
      placedCopies.push({ copy: c.copy, side: spot.side, at: spot.spot.world.map(r2), yaw: r2(spot.spot.worldYaw),
        things: Object.fromEntries(ops.map((o, i) => [o.name, answer.names?.[c.from + i + 1] ?? null])) });
    }
    last = { answer, req };
  }
  const lands = [...new Set(made.map((m) => m.land).filter(Boolean))];
  const furnished = await furnishAfter(placedCopies.flatMap((c) => markedOf(ops, c.things, c.copy)), ask), more = furnished.filter((f) => f.ok).length, all = edits.length + more;
  const one = await asOne(ask, sequencesOf(made, furnished), `a street of ${copies.length} times ${scene.name}`);
  return {
    ok: true, ...said, edits: all, placed: copies.length * ops.length, copies: placedCopies, ...(sequences.length ? { sequences } : {}), ...noteOf(made), ...standsOfAll(made), ...(lands.length ? { land: lands.join('; ') } : {}), ...(furnished.length ? { furnished } : {}),
    undo: all === 1 || one ? 'one undo takes the whole street back' : `${edits.length} edit${edits.length > 1 ? 's' : ''} of at most ${OPS_MOST} operations${more ? ` and ${more} furnishing${more > 1 ? 's' : ''}` : ''}: one undo takes back one edit, ${all} undos the whole street`,
    req: last.req,
  };
}

/** The sequences of all the edits of a placing: its own, and those that furnished it. */
const sequencesOf = (made, furnished) => [...made, ...furnished.filter((f) => f.ok)].map((x) => x.sequence);

/** The things of a placing to furnish: its ops marked `furnish`, by the ids the edit gave them. */
const markedOf = (ops, things, copy) => ops.filter((o) => o.furnish !== undefined && things[o.name]).map((o) => ({ ...(copy ? { copy } : {}), name: o.name, thing: things[o.name], style: o.furnish }));

/**
 * `scene list` and `scene place` through `ask` (the daemon): the scene loaded and checked, its kinds held against the
 * home's library (`entries`, or a function that reads those of the kinds it is given), its footprint against the copy's plan, then one edit (`check` when dry). The answer:
 * `{ok, scene, at, yaw, in, things: {<scene name>: id}, suffix}`, or the refusal.
 */
export async function runScene(a, ask, opts = {}) {
  try { return await sceneOnce(a, ask, opts); } catch (e) {
    const { code = 'failed', message, ...more } = e;
    return { ok: false, code, detail: String(message ?? e).slice(0, 400), ...Object.fromEntries(Object.entries(more).filter(([k]) => ['kinds', 'nearest', 'footprint_m', 'blocked_by', 'choices', 'copy', 'uneven_m', 'most_m'].includes(k))) };
  }
}
/** `scene`'s one edit on the copy as it is, checked there for its footprint and flat ground: `{ops: the edit's, said: where and
 *  how it stands, things: its things' names in order, nodes}`, or a daemon's refusal; refused by name as `scene place` is. */
export async function sceneEdit(a, ask, scene, { entries, suffix }) {
  const ops = expandScene(scene), s = await ask({ op: 'space' });
  if (s.ok === false) return s;
  const nodes = s.nodes ?? [], space = copySpace(nodes), spot = spotOf(space, nodes, a, scene.footprint_m), plans = plansOf(ops, entries);
  if (plans.length && spot.open) await flatOr(ask, plans, space, spot, scene.footprint_m);
  return {
    ops: withSizes(sceneOps(scene, ops, { parent: spot.parent, centre: spot.centre, yaw: spot.yaw, suffix, entries }), `${scene.name}-${suffix}`), things: ops, nodes,
    said: { scene: scene.name, at: spot.world.map(r2), yaw: r2(spot.worldYaw), in: spot.parent, footprint_m: turnedSize(scene.footprint_m, spot.worldYaw), suffix },
  };
}
/** Each thing of a size of its own as the world takes one: a `set` in the edit that places it, the thing saying where it came
 *  from (field 1), by which the page draws it at that size (`painted.mjs` `bringsSize`). `mark` tells this placing from any other. */
function withSizes(ops, mark) {
  const sets = [];
  const placed = ops.map((o) => {
    const { [F_SCALE]: size, ...fields } = o.fields;
    if (size === undefined) return o;
    sets.push({ op: 'set', node: o.name, field: F_SCALE, value: size });
    return { ...o, fields: { ...fields, 1: { hex: Buffer.from(`e_${createHash('sha256').update(`${mark}\n${o.name}`).digest('hex').slice(0, 8)}`).toString('hex') } } };
  });
  return [...placed, ...sets];
}
async function sceneOnce(a, ask, { entries = {}, dir = SCENES_DIR, mine = null, suffix = randomBytes(2).toString('hex') } = {}) {
  if (a.act === 'list') return { ok: true, scenes: scenesHere(mine, dir), note: 'scene place <name> --at x,z | --in <room or named place> [--yaw r]: the whole place, one edit; --along <path> --count n [--side left|right|both]: n copies facing the path; a saved scene by a shipped one\'s name wins' };
  if (a.act === 'save') return saveOnce(a, ask, { mine, dir });
  const scene = loadScene(a.scene, mine ? [mine, dir] : dir), ops = expandScene(scene);
  if (typeof entries === 'function') entries = entries([...new Set(ops.map((o) => plainKind(o.kind)))]);
  if (!Object.keys(entries).length) throw refused('no-library', 'no kind entries in this home, so the scene\'s kinds cannot be checked');
  let missing = kindsMissing(ops, entries);
  if (missing.length) { // soulsimulation/soulsimulation#10091: a creator's own kinds are in the world, not in the home's library
    const d = await ask({ op: 'describe' });
    const own = d?.ok === false ? [] : newestFirst(await madeIn(ask, d ?? {}), d).reverse(); // the newest of a name stays
    entries = { ...Object.fromEntries(own.map(([, e]) => [e.kind, e])), ...entries };
    missing = kindsMissing(ops, entries);
  }
  if (missing.length) throw refused('scene.kind-missing', `this world has no ${missing.join(', ')}`, { kinds: missing });
  if (a.along !== undefined) {
    const s = await ask({ op: 'space' });
    return s.ok === false ? s : streetOnce(a, ask, scene, ops, s.nodes ?? [], { entries, suffix });
  }
  const made = await sceneEdit(a, ask, scene, { entries, suffix });
  if (made.ok === false) return made;
  const { said } = made, req = { op: a.dry ? 'check' : 'edit', ops: made.ops }, answer = await ask(req);
  if (answer.ok === false) return { ...answer, ...said, req };
  const things = Object.fromEntries(ops.map((o, i) => [o.name, answer.names?.[i + 1] ?? null]));
  const furnished = a.dry ? [] : await furnishAfter(markedOf(ops, things), ask);
  if (answer.furnish && furnished.some((f) => f.ok)) { // the world's answer to the scene itself: all its rooms were empty then
    const { bareHouses, bareSaid } = await import('./furnish.mjs'), own = () => entries; // (its recipes: only for such a one)
    delete answer.furnish;
    Object.assign(answer, bareSaid(bareHouses(made.ops, answer.names, own, own).filter((h) => !furnished.some((f) => f.ok && f.thing === h.thing))));
  }
  const one = !a.dry && await asOne(ask, sequencesOf([answer], furnished), `the scene ${scene.name} and its furniture`);
  const undo = furnished.some((f) => f.ok) && !one ? `one undo takes back each furnishing (${furnished.filter((f) => f.ok).length}), then one the scene` : 'one undo takes the whole scene back';
  return { ...answer, ...said, placed: ops.length, ...(a.dry ? {} : { things, undo }), ...(furnished.length ? { furnished } : {}), req };
}

/** The kinds a creator made in the world `d` (the daemon's `describe`): full name → the id and kind of its definition's node and
 *  the bytes of its record, the first when it was defined more than once. A kind a release gave a running world has a definition
 *  with an empty record: it is the library's, and is left out. Read from the copy, with nothing asked of the world, in the
 *  copy's order, which is not that of time (`eldestFirst`). Throws
 *  `daemon.older` when a record is not in the answer at all: a daemon from before `apart` leaves a large one out. */
export async function madeIn(ask, d) {
  const out = new Map();
  for (const n of d.nodes ?? []) {
    if (plainKind(n.kind) !== 'souls:kind') continue;
    const a = await ask({ op: 'fields', node: String(n.id), apart: true });
    if (a.ok === false) throw refused(a.code, a.detail ?? a.code);
    const f = a.fields ?? {}, record = Buffer.from(typeof f[2] === 'string' ? f[2] : '', 'hex'); // bytes come as hex
    if (f[1] === undefined || f[2] === undefined) throw refused('daemon.older', 'the daemon that reads this world for you is older than this command: it leaves out kinds of your own');
    if (isFull(f[1]) && record.length && !out.has(f[1])) out.set(f[1], { id: String(n.id), kind: n.kind, record });
  }
  return out;
}

/** Those of `madeIn` as `[full name, record]`, the newest first, in the order the daemon goes by in the world `d`. */
const newestFirst = (made, d) => eldestFirst([...made.keys()], made, d?.lineage).reverse().map((full) => [full, JSON.parse(made.get(full).record)]);
/** The records of the kinds a creator made in this world, `[full name, record]`, the newest first; none when the copy cannot be read. */
export async function ownEntries(ask) {
  const d = await ask({ op: 'describe' }, 15_000);
  return d.ok === false ? [] : newestFirst(await madeIn(ask, d), d);
}

/** The things of the world `d` that are of one of those kinds (`made`): a thing's id → its kind's full name, by the revision `describe` says it is. */
export function ownThings(d, made) {
  const out = new Map(), names = [...made.keys()];
  for (const n of d.nodes ?? []) { const full = n.revision ? byPiece(names, n.revision)[0] : null; if (full) out.set(String(n.id), full); }
  return out;
}

/** What the copy says of the named things, for `saveScene`: `{ words, fields, own }`, or a daemon's refusal. `known`: the things of the
 *  creator's own kinds, when they were read before; else they are read only if one of the named has a size of its own. */
export async function toldOf(ask, nodes, around, known = null) {
  const words = new Map(), fields = new Map();
  for (const { node } of sceneNodes(copySpace(nodes), nodes, around).things) {
    const f = await ask({ op: 'fields', node: node.id });
    if (f.ok === false) return f;
    words.set(String(node.id), wordsOf(node, f));
    fields.set(String(node.id), f.fields ?? {});
  }
  let own = known ?? new Map();
  if (!known && [...fields.values()].some(sized)) {
    const d = await ask({ op: 'describe' });
    if (d.ok === false) return d;
    own = ownThings(d, await madeIn(ask, d));
  }
  return { words, fields, own };
}
/** What a save says of the things whose size it did not keep, or `{}`. */
export function sizesLeft({ fields, own }, nodes) {
  const names = new Map(nodes.map((n) => [String(n.id), n.name])), left = [...fields].filter(([id, f]) => own.has(id) && sized(f)).map(([id]) => nameSaid(names.get(id) ?? id));
  return left.length ? { without_size: left, about_sizes: 'things of kinds you made are saved at their kind\'s own size: the page would draw them wrong at another. For another size define another kind' } : {};
}
/** What a save (`scene`) of the things `around` leaves behind of them, `{ say, left_out }`, or `{}`: `told` as `toldOf` gives it. */
export function leftOf(told, nodes, around, scene) {
  const { things } = sceneNodes(copySpace(nodes), nodes, around), kept = new Set(things.map(({ node }) => String(node.id))), byId = new Map(nodes.map((n) => [String(n.id), n])), inside = new Map();
  for (const n of nodes) {
    if (kept.has(String(n.id)) || !keeps(n) || plainKind(n.kind) === 'eden:door') continue; // a building brings its doors
    let up = byId.get(String(n.parent));
    while (up && !kept.has(String(up.id))) up = byId.get(String(up.parent));
    if (up) inside.set(String(up.id), (inside.get(String(up.id)) ?? 0) + 1);
  }
  const left = leftOut(things.map(({ node }, k) => ({ node, op: scene.ops[k] })), { ...told, inside });
  const say = saidFirst(things.length, left, { sizes: sizesLeft(told, nodes).without_size?.length, inside: [...inside.values()].reduce((a, b) => a + b, 0) });
  return { ...(say ? { say } : {}), ...(left.length ? { left_out: left } : {}) };
}
/** `scene save`: the named things read from the copy, with their words, written to the home's folder `mine`. */
async function saveOnce(a, ask, { mine, dir }) {
  if (!mine) throw refused('no-home', 'no home to save the scene in');
  const s = await ask({ op: 'space', over: true, written: true });
  if (s.ok === false) return s;
  const nodes = s.nodes ?? [], told = await toldOf(ask, nodes, a.around);
  if (told.ok === false) return told;
  const scene = saveScene(nodes, a.around, { name: a.name, what: a.what, ...told });
  const file = join(mine, `${scene.name}.json`), replaced = existsSync(file);
  mkdirSync(mine, { recursive: true });
  writeFileSync(file, sceneText(scene));
  const over = sceneList(dir).some((x) => x.name === scene.name), { say, ...left } = leftOf(told, nodes, a.around, scene);
  return {
    ok: true, ...(say ? { say } : {}), scene: scene.name, file, saved: scene.ops.length, footprint_m: scene.footprint_m, kinds: [...new Set(scene.ops.map((o) => o.kind))].sort(),
    ...(replaced ? { replaced: true } : {}), ...(over ? { over_shipped: true } : {}), ...sizesLeft(told, nodes), ...left,
    place: `${commandPrefix()} god scene place ${scene.name} --at <x,z>`,
  };
}
