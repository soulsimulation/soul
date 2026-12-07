// A creator labels a part of a mesh (K15, #6065; the catalog design, docs/design/soul-catalog.md sections 4 and 5):
// "the screen in the cinema" is baked into the building's model and has no node, so no Soul can find it. `label`
// makes one: a thing of the library kind `eden:part`, which has no model and no solids. Its pose is where a Soul
// stands to use the part, on the floor and facing it, so `walk` goes there; field 108 is the part's own box in the
// node's frame. Its name, aliases, description and uses are fields 4, 101, 106 and 109, the creator's words, as a named place's
// (`places.mjs`), and `about <id>` changes them as it changes any node's. With `--as <kind>` (field 27) it borrows that
// kind's entry and offers its forms, as a Mars chair borrows `eden:chair`; never its walk boxes or slots (empty fields
// 12 and 13), and never a seat or a bed, whose heights come from a model's geometry (SEATDEF). It moves and is removed
// like any thing, and rides with its building.
//
// A part of a thing (#6450: the window end of a long table) cannot be its child: a thing admits a child only in a
// slot or where its kind lists children. It stands on the floor, room or ground its thing stands on, and field 107
// names its thing (as a named place names its building): Souls read it as in that thing, `withRiders` moves and
// removes it with its thing, and `find` passes it over while its thing is held or carried away.
//
//   label '<name>' (--here <soul> | --at x,y,z --in <floor, room or ground> [--yaw r] | --on <thing> [--at x,y,z])
//                  [--box w,h,d [--ahead m]] [--alias '<a>' ...] [--use '<use>' ...] [--what '<words>'] [--as <kind>]
//
// --here: where that Soul stands now, facing the way it faces; --at: metres in that node's frame, facing --yaw
// radians (0 faces +z). --on: where one stands to use the thing (its entry's first `stand` point, else 0.6 m in
// front of its bounds), or --at metres in the thing's own frame, facing the thing. --box is the part's width, height
// and depth in metres, its middle --ahead metres (default 1) in front of where one stands, resting on the floor.

import { ALIASES_MOST, F, inValue, NAME_MOST, usesRefusal, usesWords, WHAT_MOST } from './places.mjs';
import { framesOf, put } from './things.mjs';

export const PART_VERBS = ['label'];
/** A labelled part's fields beyond a place's: the kind whose entry it borrows, its box, and its walk boxes and slots
 *  (none: a borrowed kind's would be given to it by the world when it is placed, `worldd` `stand_as_kinds`). */
export const F_PART = { AS: 27, BOX: 108, SOLIDS: 12, SLOTS: 13 };
/** How far in front of where one stands the part's middle is, by default (m). */
export const AHEAD_M = 1;
/** How far in front of a thing's bounds one stands to use it, when its entry names no `stand` point (mm). */
export const FRONT_MM = 600;
const HOW = "label '<name>' (--here <soul> | --at x,y,z --in <floor, room or ground> [--yaw r] | --on <thing> [--at x,y,z]) [--box w,h,d [--ahead m]] [--alias '<a>' ...] [--use '<use>' ...] [--what '<words>'] [--as <kind>]";

const no = (code, detail) => ({ ok: false, code, detail });
const usage = (detail) => Object.assign(new Error(detail), { code: 'usage' });
const plain = (k) => String(k).split('@')[0];
const line = (t) => (typeof t === 'string' && t.trim() && !/[\r\n]/.test(t) ? t.trim() : null);
const round2 = (v) => Math.round(v * 100) / 100 + 0;
/** A node a part may stand on: a floor, a room or the open ground (a Soul in a seat or a bed is not standing). */
const standsOn = (n) => /:(floor|room|ground)$/.test(plain(n?.kind));

/** The words of `label` as the daemon reads them. */
export function partVerbOf(verb, words) {
  const args = [...words], out = { verb };
  const take = (k) => { const i = args.indexOf(k); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v; };
  for (const f of ['here', 'at', 'in', 'on', 'yaw', 'box', 'ahead', 'what', 'as']) { const v = take(`--${f}`); if (v !== undefined) out[f] = v; }
  const aliases = [];
  for (let a; (a = take('--alias')) !== undefined;) aliases.push(a);
  if (aliases.length) out.aliases = aliases;
  const uses = [];
  for (let u; (u = take('--use')) !== undefined;) uses.push(u);
  if (uses.length) out.uses = uses;
  if (args.length !== 1 || String(args[0]).startsWith('--')) throw usage(HOW);
  out.name = args[0];
  return out;
}

const numbers = (v, n) => { const p = String(v ?? '').split(',').map(Number); return p.length === n && p.every(Number.isFinite) ? p : null; };

/** Where `w` stands the part, on `nodes` (an export of the copy), `rows` (its rows, for Souls' bodies and what they
 *  hold) and `entries` (the world's kinds, for a thing's stand point): `{ in, at: [x, y, z] mm, yaw: mdeg, on? }`, or a
 *  refusal by name. */
export function standOf(w, { nodes, rows = [], entries = {} }) {
  if (w.on !== undefined) return onThing(w, { nodes, rows, entries });
  if ((w.here === undefined) === (w.at === undefined)) return no('label.point', 'point one way: --here <your Soul>, or --at x,y,z --in <floor, room or ground>');
  const byId = new Map(nodes.map((n) => [n.id, n]));
  if (w.here !== undefined) {
    if (w.in !== undefined || w.yaw !== undefined) return no('label.point', '--in and --yaw go with --at; --here takes where the Soul stands and the way it faces');
    const want = String(w.here), lower = want.toLowerCase(), bare = want.replace(/^s_/, '');
    const body = rows.find((r) => r.soul && (r.soul === want || r.soul === bare || r.id === want)) ?? rows.find((r) => r.soul && String(r.name ?? '').toLowerCase() === lower);
    const parent = body && byId.get(body.parent);
    if (!body || !Array.isArray(body.pos) || !parent) return no('label.no-soul', `no Soul ${want} stands in this world now: give its id or name as status or look shows it`);
    if (!standsOn(parent)) return no('label.not-standing', `${want} is not standing on a floor or the ground: stand it up where one would use the part`);
    const rot = Array.isArray(body.rot) ? body.rot.map(Number) : [1, 0, 0, 0];
    const yaw = 2 * Math.atan2(rot[2], rot[0]);
    return { in: parent.id, at: body.pos.map((v) => Math.round(Number(v) / 1000)), yaw: mdeg(yaw) };
  }
  const at = numbers(w.at, 3);
  if (!at) return no('label.point', `--at x,y,z in metres, not ${w.at}`);
  if (w.in === undefined) return no('label.point', '--at goes with --in <the floor, room or ground it is on>');
  const parent = byId.get(String(w.in));
  if (!parent) return no('label.where', `--in names a floor, room or ground describe lists: no ${w.in} here`);
  if (!standsOn(parent)) return no('label.where', `${w.in} is a ${plain(parent.kind)}: a part stands on a floor, in a room or on the ground`);
  const yaw = w.yaw === undefined ? 0 : Number(w.yaw);
  if (!Number.isFinite(yaw)) return no('label.point', `--yaw is radians, not ${w.yaw}`);
  return { in: parent.id, at: at.map((v) => Math.round(v * 1000)), yaw: mdeg(yaw) };
}
/** Where one stands to use a part of the thing `w.on`, on the floor, room or ground it stands on (`standOf`). */
function onThing(w, { nodes, rows, entries }) {
  if (w.here !== undefined || w.in !== undefined || w.yaw !== undefined) return no('label.point', '--on takes no --here, --in or --yaw: --at is metres in the thing\'s own frame, and the part faces the thing');
  const id = String(w.on), byId = new Map(nodes.map((n) => [n.id, n])), rowById = new Map(rows.map((r) => [r.id, r]));
  const n = byId.get(id), row = rowById.get(id), holder = row && rowById.get(row.parent);
  // A body and what it holds are not in an export; a thing in another thing's slot stands on no floor of its own.
  if ((!n && row && (holder?.soul || /:body$/.test(plain(holder?.kind)))) || n?.pose?.slot !== undefined || row?.slot !== undefined) {
    return no('label.held', `${id} is in a hand or in a slot of another thing now: label a part of it where it stands`);
  }
  if (!n) return no('label.on', `--on names a thing describe lists: no ${id} here`);
  if (n.parent === null || standsOn(n) || /:(part|place|extent)$/.test(plain(n.kind))) return no('label.on', `${id} is a ${plain(n.kind)}: --on names a thing; a floor, room or ground takes --at x,y,z --in`);
  let on = byId.get(n.parent), lift = Number(n.pose?.at?.[1] ?? 0) / 1000;
  for (; on && !standsOn(on); on = byId.get(on.parent)) lift += Number(on.pose?.at?.[1] ?? 0) / 1000;
  if (!on) return no('label.on', `${id} stands on no floor, room or ground`);
  let local, face;
  if (w.at !== undefined) {
    const at = numbers(w.at, 3);
    if (!at) return no('label.point', `--at x,y,z in metres in the thing's frame, not ${w.at}`);
    local = at.map((v) => v * 1000);
    face = local[0] || local[2] ? Math.atan2(-local[0], -local[2]) : 0;
  } else {
    const entry = entries[plain(n.kind)] ?? {}, stand = Object.values(entry.points ?? {}).find((p) => p?.role === 'stand' && Array.isArray(p.at_mm));
    if (stand) {
      local = stand.at_mm.map(Number);
      face = stand.yaw_mdeg !== undefined ? (Number(stand.yaw_mdeg) / 1000) * (Math.PI / 180) : Math.atan2(-local[0], -local[2]);
    } else {
      local = [0, 0, Number(entry.geometry?.bounds_mm?.[2] ?? 0) / 2 + FRONT_MM];
      face = Math.PI;
    }
  }
  // The thing's frame on the open ground, the spot there, and that spot in the floor's frame.
  const frame = framesOf(nodes), tf = frame(n), of = frame(on), p = put(tf, local[0] / 1000, local[2] / 1000);
  const dx = p.x - of.x, dz = p.z - of.z, c = Math.cos(of.yaw), s = Math.sin(of.yaw);
  return { in: on.id, at: [Math.round((dx * c - dz * s) * 1000), Math.round(lift + local[1]), Math.round((dx * s + dz * c) * 1000)], yaw: mdeg(tf.yaw + face - of.yaw), on: id };
}

/** The names a kind's card gives its parts (`card.parts`, #6449: text keys, each with its `aka`), as words. */
const cardParts = (entry) => (Array.isArray(entry?.card?.parts) ? entry.card.parts : []).flatMap((p) => [p?.name, ...(p?.aka ?? [])]).map((k) => String(entry.text?.[k] ?? k ?? '').toLowerCase());

/** Radians as millidegrees from 0 to 360,000, as a place op's yaw. */
const mdeg = (r) => ((Math.round((r * 180_000) / Math.PI) % 360_000) + 360_000) % 360_000;

/** Field 108 from `--box w,h,d` and `--ahead m`: `[cx, cy, cz, hx, hy, hz]` mm in the node's frame, or a refusal. */
export function boxOf(w) {
  if (w.box === undefined) return w.ahead === undefined ? undefined : no('label.box', '--ahead goes with --box w,h,d');
  const b = numbers(w.box, 3);
  if (!b || !b.every((v) => v > 0 && v <= 500)) return no('label.box', `--box w,h,d in metres, each more than 0 and at most 500, not ${w.box}`);
  const ahead = w.ahead === undefined ? AHEAD_M : Number(w.ahead);
  if (!(ahead >= 0 && ahead <= 500)) return no('label.box', `--ahead is 0 to 500 m, not ${w.ahead}`);
  const mm = (v) => Math.round(v * 1000);
  return [0, mm(b[1] / 2), mm(ahead), mm(b[0] / 2), mm(b[1] / 2), mm(b[2] / 2)];
}

/** The kind `--as` borrows, checked on `entries` (the world's kinds in the home): its plain name, or a refusal. A
 *  kind with a seat or a bed is refused: a part has no model, and seat heights come from one. */
export function asOf(as, entries = {}) {
  if (as === undefined) return undefined;
  const name = plain(as);
  if (!/^[a-z0-9_]+:[a-z0-9_]+$/.test(name)) return no('label.as', `--as names a kind as namespace:name (eden:television), not ${as}`);
  if (name === 'eden:part') return no('label.as', '--as names another kind: a part is one already');
  // Without the world's kinds here, a seat or a bed could not be told apart: refused, never left to the world.
  if (!Object.keys(entries).length) return no('label.as', `this home holds none of the world's kinds, so ${name} cannot be checked: sync the world's kinds (status), then label again`);
  const entry = entries[name];
  if (!entry) return no('label.as', `${name} is not a kind of this world: find <words> lists them`);
  const seats = Object.values(entry.slots ?? {}).filter((s) => s?.admits === 'body' || s?.posture);
  if (seats.length) return no('label.seat', `${name} has a seat or a bed, and a part has none: seat heights come from a model (SEATDEF). Place a thing of kind ${name} there instead`);
  return name;
}

/**
 * The batch `label` (`partVerbOf`) makes on the copy: `kind` the world's `eden:part`, `nodes` an export of the copy,
 * `rows` its rows, `entries` the world's kinds in the home. Gives { ops, says, part } or a refusal by name.
 */
export function partOps(kind, w, { nodes, rows = [], entries = {} }) {
  const name = line(w.name);
  if (!name || name.length > NAME_MOST) return no('label.words', `a part's name is one line of 1 to ${NAME_MOST} characters`);
  const aliases = (w.aliases ?? []).map(line);
  if (aliases.some((a) => !a) || aliases.length > ALIASES_MOST) return no('label.words', `aliases are 1 to ${ALIASES_MOST} lines of words`);
  const what = w.what === undefined ? undefined : String(w.what).trim();
  if (what !== undefined && (!what || Buffer.byteLength(what) > WHAT_MOST)) return no('label.words', `--what is 1 to ${WHAT_MOST} bytes of words`);
  const uses = w.uses ?? [], badUses = usesRefusal(uses);
  if (badUses) return no('label.words', badUses);
  const stand = standOf(w, { nodes, rows, entries });
  if (stand.ok === false) return stand;
  const box = boxOf(w);
  if (box?.ok === false) return box;
  const as = asOf(w.as, entries);
  if (as?.ok === false) return as;
  // The world judges a place by the bounds of the kind it borrows, so it would refuse this one over the Soul that
  // stands on its spot (`edit.would-bury`), though a part has no walk box.
  if (as && w.here !== undefined) return no('label.here-as', `--as ${as} with --here: the world will not place a ${as}'s bounds over the Soul standing there. Note the spot, walk the Soul aside, and label it --at that spot --in its floor`);
  const fields = {
    [F.NAME]: { words: name },
    ...(aliases.length ? { [F.ALIASES]: { words: [...new Set(aliases)].join('\n') } } : {}),
    ...(what ? { [F.WHAT]: { words: what } } : {}),
    ...(uses.length ? { [F.USES]: { words: usesWords(uses) } } : {}),
    ...(box ? { [F_PART.BOX]: box } : {}),
    // #6450: the thing it is a part of, as a named place names its building (`places.mjs` `inValue`)
    ...(stand.on ? { [F.IN]: inValue({ in: stand.on }) } : {}),
    // A borrowed kind's bounds and slots would give the part a walk box where Souls stand to use it, and a seat or a
    // shelf in the air with nothing under it: it has neither of its own.
    ...(as ? { [F_PART.AS]: as, [F_PART.SOLIDS]: [], [F_PART.SLOTS]: [] } : {}),
  };
  const thing = stand.on && nodes.find((n) => n.id === stand.on), named = thing && cardParts(entries[plain(thing.kind)]).includes(name.toLowerCase());
  const part = { ...(stand.on ? { on: stand.on } : {}), in: stand.in, at: stand.at.map((v) => round2(v / 1000)), yaw: round2((stand.yaw / 1000) * (Math.PI / 180)), ...(box ? { box: box.map((v) => v / 1000) } : {}), ...(as ? { as } : {}) };
  return {
    ops: [{ op: 'place', name: 1, kind, in: stand.in, at: stand.at, yaw: stand.yaw, fields }],
    says: `labelled ${name}${stand.on ? ` of ${stand.on}` : ''}: where one stands to use it, ${part.at.join(', ')} m in ${stand.in}${as ? `, acting as ${as}` : ''}${named ? `; its kind's card names a ${name} already` : ''}`,
    part,
  };
}
