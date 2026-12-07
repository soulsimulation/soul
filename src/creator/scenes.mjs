// Scenes (soulsimulation/souls#6465): a whole working place in one god verb. A scene is a file of `scenes/` (it ships
// with the client) or one of the creator's own: things placed relative to the scene's own middle, with the footprint
// they need and the words Souls know them by. It goes down as one edit, all or none, so one `undo` takes it back whole.
//
//   souls-god.mjs scene list                                          the scenes here: name, what, footprint, things
//   souls-god.mjs scene place <name or file> (--at x,z | --in <room or named place>) [--yaw r]
//   souls-god.mjs check scene place ...                               the same, checked on the copy; nothing is sent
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
//    uses?, state?: {<name>: value}, fields?: {"<n>": value}, stocked?: n, repeat?}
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

import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { OPS_MOST } from './genesis.mjs';
import { ALIASES_MOST, usesRefusal, usesWords, WHAT_MOST } from './places.mjs';
import { blocking, copySpace, freeOf, GATHER_M, inside } from './space.mjs';
import { entryFor, fieldNumber, stockFields } from './state.mjs';

export const SCENE_SCHEMA = 'souls-scene/1';
/** The scenes that ship with the client. */
export const SCENES_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../scenes');
/** The largest footprint side a scene may have, m. */
export const FOOTPRINT_MOST_M = 100;
/** The fields a thing's words go in (souls-god.mjs `ABOUT`): title, aliases, description, uses. */
const WORDS = { title: 4, aliases: 101, what: 106, uses: 109 };

/** What to do about each refusal of a scene (merged into souls-god.mjs FIX). */
export const SCENE_FIX = {
  'scene.unknown': 'scene list names the scenes here; or give the path of a souls-scene/1 file',
  'scene.format': 'a souls-scene/1 file: {"schema", "name", "what", "about", "footprint_m": [w, d], "ops": [place ops]} (help creator, Scenes)',
  'scene.where': 'scene place <name> --at x,z (metres on the open ground) or --in <a room or a named place describe lists>',
  'scene.no-room': 'nothing was sent: place it --at the `nearest` spot (x, z metres in the world), or somewhere larger',
  'scene.kind-missing': 'this world lacks the kinds named: choose another scene, or define them first (a world keeps the kinds it was made with)',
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

/** A scene by its name (a file of `dir`) or by a path to a file: checked, never placed yet. */
export function loadScene(asked, dir = SCENES_DIR) {
  const byName = /^[a-z0-9][a-z0-9-]*$/.test(String(asked ?? '')) ? join(dir, `${asked}.json`) : null;
  const file = byName && existsSync(byName) ? byName : existsSync(String(asked ?? '')) && String(asked).endsWith('.json') ? resolve(String(asked)) : null;
  if (!file) throw refused('scene.unknown', `no scene ${asked}: ${sceneList(dir).map((s) => s.name).join(', ') || 'none here'}`);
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

/** Radians as the wire's whole millidegrees, 0 to a turn. */
const mdeg = (r) => ((Math.round((r * 180_000) / Math.PI) % 360_000) + 360_000) % 360_000;

/**
 * The edit's operations: each thing a `place` (`name` its number in the edit), the scene's middle at `centre` ([x, z]
 * mm in `parent`), turned `yaw` (radians in the parent's frame). Names `scene-<scene>-<suffix>-<n>`, the scene's words,
 * state by name and stock from the home's `entries`.
 */
export function sceneOps(scene, ops, { parent, centre, yaw = 0, suffix, entries }) {
  const number = new Map(ops.map((o, i) => [o.name, i + 1]));
  return ops.map((o, i) => {
    const top = o.in === 'spot';
    const [x, z] = top ? turned([o.at[0] * 1000, o.at[2] * 1000], yaw, centre) : [o.at[0] * 1000, o.at[2] * 1000];
    const fields = {};
    for (const [k, v] of Object.entries(o.fields ?? {})) fields[k] = v;
    for (const [k, v] of Object.entries(o.state ?? {})) fields[fieldNumber(entries, o.kind, k)] = v;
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
      at: [Math.round(x), Math.round(o.at[1] * 1000), Math.round(z)], yaw: mdeg((o.yaw ?? 0) + (top ? yaw : 0)), fields,
    };
  });
}

/** The words of `scene place` and `check scene place`: `{act: 'list'} | {act: 'place', scene, at?, in?, yaw?, dry}`. */
export function sceneArgs(words, dry = false) {
  const how = 'scene list | scene place <name or file> (--at x,z | --in <room or named place>) [--yaw r]';
  const args = [...words], act = args.shift();
  if (act === 'list' && !args.length && !dry) return { act: 'list' };
  if (act !== 'place') throw refused('usage', how);
  const take = (k) => { const i = args.indexOf(k); if (i < 0) return undefined; const v = args[i + 1]; if (v === undefined) throw refused('usage', how); args.splice(i, 2); return v; };
  const at = take('--at'), into = take('--in'), yaw = take('--yaw');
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
  if (asked.at) {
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
      const input = space.gather(`${world[0]},${world[1]}`, 1), room = input.rooms.find((r) => inside(r.outline, world));
      if (room) { parent = String(room.id), holder = room.outline, parentYaw = space.planOf(room.id)?.yaw ?? 0; }
      else if (ground) { parent = String(ground.id), parentYaw = space.planOf(parent)?.yaw ?? 0; }
      else throw refused('scene.where', `no floor or ground under ${asked.in}`);
    }
  }
  worldYaw ??= 0;
  const size = turnedSize(footprint, worldYaw), input = space.gather(`${world[0]},${world[1]}`, GATHER_M);
  // In a room, the room itself is the floor: the footprint lies within its outline, clear of what stands in it
  const here = holder ? { ...input, rooms: input.rooms.filter((r) => String(r.id) !== parent) } : input;
  const half = size.map((v) => v / 2), corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [world[0] + a * half[0], world[1] + b * half[1]]);
  const outside = holder && !corners.every((c) => inside(holder, c));
  const blocked = blocking(here, world, size);
  if (outside || blocked.length) {
    const free = freeOf({ ...input, point: world }, size);
    throw refused('scene.no-room', `its ${size.join(' by ')} m footprint is not free at ${world.map(r2).join(',')}${outside ? ': it does not fit inside the room' : ''}${blocked.length ? `: ${blocked.slice(0, 6).map((b) => b.name ?? b.id).join(', ')} stand there` : ''}`,
      { nearest: free.at ? { at: free.at, distance: free.distance } : null, footprint_m: size, blocked_by: blocked.slice(0, 12) });
  }
  return { parent, centre: space.toLocal(parent, world), yaw: worldYaw - parentYaw, world, worldYaw };
}

/**
 * `scene list` and `scene place` through `ask` (the daemon): the scene loaded and checked, its kinds held against the
 * home's library (`entries`), its footprint against the copy's plan, then one edit (`check` when dry). The answer:
 * `{ok, scene, at, yaw, in, things: {<scene name>: id}, suffix}`, or the refusal.
 */
export async function runScene(a, ask, opts = {}) {
  try { return await sceneOnce(a, ask, opts); } catch (e) {
    const { code = 'failed', message, ...more } = e;
    return { ok: false, code, detail: String(message ?? e).slice(0, 400), ...Object.fromEntries(Object.entries(more).filter(([k]) => ['kinds', 'nearest', 'footprint_m', 'blocked_by', 'choices'].includes(k))) };
  }
}
async function sceneOnce(a, ask, { entries = {}, dir = SCENES_DIR, suffix = randomBytes(2).toString('hex') } = {}) {
  if (a.act === 'list') return { ok: true, scenes: sceneList(dir), note: 'scene place <name> --at x,z | --in <room or named place> [--yaw r]: the whole place, one edit' };
  const scene = loadScene(a.scene, dir), ops = expandScene(scene);
  if (!Object.keys(entries).length) throw refused('no-library', 'no kind entries in this home, so the scene\'s kinds cannot be checked');
  const missing = kindsMissing(ops, entries);
  if (missing.length) throw refused('scene.kind-missing', `this world has no ${missing.join(', ')}`, { kinds: missing });
  const s = await ask({ op: 'space' });
  if (s.ok === false) return s;
  const nodes = s.nodes ?? [], spot = spotOf(copySpace(nodes), nodes, a, scene.footprint_m);
  const edit = sceneOps(scene, ops, { parent: spot.parent, centre: spot.centre, yaw: spot.yaw, suffix, entries });
  const req = { op: a.dry ? 'check' : 'edit', ops: edit };
  const answer = await ask(req);
  const said = { scene: scene.name, at: spot.world.map(r2), yaw: r2(spot.worldYaw), in: spot.parent, footprint_m: turnedSize(scene.footprint_m, spot.worldYaw), suffix };
  if (answer.ok === false) return { ...answer, ...said, req };
  const things = Object.fromEntries(ops.map((o, i) => [o.name, answer.names?.[i + 1] ?? null]));
  return { ...answer, ...said, placed: ops.length, ...(a.dry ? {} : { things, undo: 'one undo takes the whole scene back' }), req };
}
