// A creator's world export and import (#3728, the former `eden-god export` / `import`): the daemon writes every node of
// its copy to a file (`souls-world/1`), and reads such a file into the world it is paired with as creator edits,
// parents first, at most OPS_MOST operations an edit (a larger edit, the open ground's tiles, goes by the creator bulk
// route). Ids are the source world's; the import maps each to the node it becomes.
//
// The file:  { format: 'souls-world/1', world, at, nodes: [{ id, kind, parent, fields, pose, links? }], names }
//   fields   { <number>: value } as replica's `ops_of` reads them: an integer, a name, bytes as { hex }, an array
//   pose     { frame, slot?, at: [x, y, z] µm, orientation: [w, x, y, z], support: { which, node?, height? } }
//   links    the links a node owns (a doorway, a stair): { id, type, ends, owner }; its row is in a field of its owner
//            end (`[link, ...]`) and a door standing in it names it in field 7
//   names    the public names the copy was told (`sha256 hex` -> words), so the file reads as the world does
//   models   the uploads the kinds it defines are drawn by: [{ hash, base64 }], the bytes as the world serves them. The
//            daemon adds them (soulsimulation/soulsimulation#10891): the copy holds only their hashes
//   words    the words a field names by its words record (`{ map: [[21, { id }]] }`: a title, a calendar entry's
//            words), by that record's id; an import sends them as words, so the world it goes into keeps them
//
// Bodies (a node owning a `souls:body-of` link) and what they hold are left out: a Soul is not content.

import { allFields, byRoots, childrenOf, F_TILES, fieldsButGround, heldRecord, idText, isChunk, plainKind, publicWordsOf } from '../brief/copy.mjs';
import { cleanName } from '../soul/clean.mjs';
import { F_GROUND_COLOURS, F_MOOD } from './mood.mjs';
import { askFor, kindsAsked, looksNamed, looksOf, textOf } from './known-kinds.mjs';

export const FORMAT = 'souls-world/1';
/** The most operations one edit carries (`replica::edit::OPS_MOST`). */
export const OPS_MOST = 256;
/** The most operations one list is split over, several edits (many-edits.mjs): past it, it is refused. */
export const LIST_MOST = 2048;

const hex = (b) => Buffer.from(b).toString('hex');
const isId = (v) => Array.isArray(v) && v.length === 2 && v[0] instanceof Uint8Array && v[0].length === 16 && (typeof v[1] === 'number' || typeof v[1] === 'bigint');

/** A record value as the batch's JSON reads it: bytes as { hex }, an id as its text { id }, integers as they are. */
export function plainValue(v) {
  if (v instanceof Uint8Array) return { hex: hex(v) };
  if (isId(v)) return { id: idText(v) };
  if (Array.isArray(v)) return v.map(plainValue);
  if (v instanceof Map) return { map: [...v].map(([k, x]) => [Number(k), plainValue(x)]) };
  if (typeof v === 'bigint') return { int: String(v) };
  if (v === true || v === false) return v ? 1 : 0;
  return v;
}

function poseOf(p) {
  if (!(p instanceof Map)) return null;
  const frame = p.get(1) ?? [];
  const s = p.get(4) instanceof Map ? p.get(4) : new Map([[1, 0]]);
  const num = (v) => (typeof v === 'bigint' ? String(v) : v);
  return {
    frame: isId(frame[0]) ? idText(frame[0]) : null,
    ...(frame.length > 1 ? { slot: Number(frame[1]) } : {}),
    at: (p.get(2) ?? [0, 0, 0]).map(num),
    orientation: (p.get(3) ?? [1_000_000, 0, 0, 0]).map(num),
    support: { which: Number(s.get(1)), ...(s.has(2) ? { node: idText(s.get(2)) } : {}), ...(s.has(3) ? { height: num(s.get(3)) } : {}) },
  };
}

/** Every node of the copy, parents first, bodies and what they hold left out; and the bodies' count. A record is taken as
 *  the rows were read from it (`heldRecord`), so a command on a large world does not decode all of it again. `tiles: false`,
 *  for an edit made on the copy: the open ground's tiles are `[]`, there and not read out (megabytes, as hex). `made`: what
 *  a walk before made of each record, taken again as it is: a record never changes, the changed one is another. */
export function exportOf(copy, { names = new Map(), world = null, at = null, tiles = true, made = null } = {}) {
  const read = (h) => heldRecord(copy, h);
  const roots = Object.values(JSON.parse(copy.roots()));
  const todo = [...roots].reverse(), seen = new Set(), nodes = [], refs = [];
  let bodies = 0;
  while (todo.length) {
    const hash = todo.pop();
    if (seen.has(hash)) continue;
    seen.add(hash);
    const m = read(hash);
    if (!m) continue;
    const was = made?.get(m);
    if (was) {
      if (was.node) { nodes.push(was.node); refs.push(...was.refs); todo.push(...was.todo); } else bodies++;
      continue;
    }
    const owned = (m.get(9) ?? []).filter(([, l]) => l instanceof Map);
    if (owned.some(([, l]) => plainKind(l.get(1)) === 'souls:body-of')) { bodies++; made?.set(m, {}); continue; }
    const ground = !tiles && (m.get(0) ?? []).some(([n]) => Number(n) === F_TILES);
    const all = m.get(6) instanceof Map ? [...(ground ? fieldsButGround(copy, m).set(F_TILES, []) : allFields(copy, m))] : [];
    const fields = Object.fromEntries(all.map(([k, v]) => [Number(k), plainValue(v)]));
    // #5006 row 33: the words a field names (a title, a calendar entry's), so an import can send them as words
    const its = all.map(([, v]) => wordsRef(v)).filter(Boolean);
    refs.push(...its);
    const pose = poseOf(m.get(7));
    nodes.push({
      id: idText(m.get(1)), kind: String(m.get(2)), parent: m.has(3) ? idText(m.get(3)) : null, fields,
      ...(pose ? { pose } : {}),
      ...(owned.length ? { links: owned.map(([id, l]) => ({ id: idText(id), type: String(l.get(1)), ends: l.get(2).map(idText), owner: Number(l.get(3)) })) } : {}),
    });
    const children = childrenOf(copy, m, read).reverse();
    for (const hash of children) todo.push(hash);
    // kept only when nothing it names is still to come: its fields' own records, its children's lists
    if (made && whole(m, fields, read)) made.set(m, { node: nodes.at(-1), refs: its, todo: children });
  }
  return { format: FORMAT, world, at, nodes, bodies, names: Object.fromEntries(names), words: saidOf(copy, refs), ...(tiles ? {} : { refs }) };
}
/** The words the copy was told for `refs`, by the reference. */
const saidOf = (copy, refs) => { const said = publicWordsOf(copy); return Object.fromEntries(refs.filter((r) => said.has(r)).map((r) => [r, said.get(r)])); };

/** Whether `m` was read whole: each field held in a record of its own is among `fields`, and its children are listed in
 *  `m` itself, not in records of lists (which may still come). */
const whole = (m, fields, read) => (m.get(0) ?? []).every(([n]) => Number(n) in fields) && !(m.get(10)?.length && isChunk(read(hex(m.get(10)[0]))));
const MADE = new WeakMap(); // copy → what the last walks made, by the record (weakly: gone with the copy's own)
const madeOf = (copy) => { if (!MADE.has(copy)) MADE.set(copy, new WeakMap()); return MADE.get(copy); };
const seenOf = byRoots((copy) => exportOf(copy, { tiles: false, made: madeOf(copy) }));
/** The copy's nodes for an edit made on it: `exportOf`'s without the ground's tiles, made again only when the world has
 *  changed (a move read all of Eden twice, 0.4 s of its answer) and shared: a caller never changes them. Words can be told
 *  with no change of the world, so they are read each time. */
export function viewOf(copy) { const { nodes, refs } = seenOf(copy); return { nodes, words: saidOf(copy, refs) }; }

const YOURS_SAID = 10;
const titleOf = (file, n, words) => { const v = n.fields?.[4]; return cleanName(typeof v === 'string' ? v : words?.[v?.map?.[0]?.[1]?.id] ?? file.names?.[v?.hex] ?? '', 64); };
const atSaid = (n) => (n.pose ? [0, 2].map((k) => Math.round(Number(n.pose.at[k]) / 1e4) / 100).join() : undefined);
/** A thing of the file for an answer: its kind, its name there and where it would stand. */
export function thingSaid(file, node) { const theirs = titleOf(file, node, file.words); return { kind: plainKind(node.kind), ...(theirs ? { theirs } : {}), at: atSaid(node) }; }
/** What an import leaves as the world has it, for its answer: `kept`, what both have and the file has otherwise; `land_kept`; and
 *  `twins`, what goes in beside a thing with its number and kind that is at another place; `no_room`, what stayed away. `again(flag)`: the command that takes the file's. */
export function keptSaid(plan, file, target, again) {
  const name = (n, words) => titleOf(file, n, words), at = atSaid, more = (key, list) => (list.length > YOURS_SAID ? { [`more_${key}`]: list.length - YOURS_SAID } : {});
  const both = (s, t) => { const [yours, theirs] = [name(t, target.words), name(s, file.words)]; return { ...(yours ? { yours } : {}), ...(theirs && theirs !== yours ? { theirs } : {}) }; };
  const stayed = (node, inside) => ({ ...thingSaid(file, node), ...(inside ? { with_in_it: inside } : {}) });
  const twins = plan.twins.filter(([s]) => plan.ids.has(s.id)); // those that came in
  return {
    ...(plan.kept.length ? { yours_kept: plan.kept.slice(0, YOURS_SAID).map(({ file: s, here: t, stays }) => ({ thing: t.id, kind: plainKind(t.kind), ...both(s, t), differs: stays.map((k) => (k === 4 ? 'name' : Number.isInteger(k) ? `field ${k}` : k)), ...(stays.includes('place') ? { at: at(t), theirs_at: at(s) } : {}) })), ...more('yours_kept', plan.kept), ...(plan.kept.some((k) => k.takes) ? { take_theirs: again('--over-mine') } : {}) } : {}),
    ...(plan.land_kept.length ? { land_kept: plan.land_kept } : {}),
    ...(plan.land_kept.length || plan.said.with_the_land ? { take_land: plan.land_fits ? again('--with-land') : 'only into a world where nothing stands: here the file\'s land would change the ground under what you have' } : {}),
    ...(plan.no_room.length ? { no_room: plan.no_room.slice(0, YOURS_SAID).map(({ node, inside, yours, beside }) => { const t = target.nodes.find((n) => n.id === yours), own = t && name(t, target.words); return { ...stayed(node, inside), ...(beside ? { stands_in_its_own: name(beside, file.words) || plainKind(beside.kind) } : { thing: yours, ...(own ? { yours: own } : {}) }) }; }), ...more('no_room', plan.no_room) } : {}),
    ...(plan.off_land.length ? { off_land: plan.off_land.slice(0, YOURS_SAID).map(({ node, inside }) => stayed(node, inside)), ...more('off_land', plan.off_land) } : {}),
    ...(plan.not_held.length ? { not_held: plan.not_held.slice(0, YOURS_SAID).map(({ node, inside }) => stayed(node, inside)), ...more('not_held', plan.not_held) } : {}),
    ...(twins.length ? { twins: twins.slice(0, YOURS_SAID).map(([s, t, inside]) => ({ thing: t.id, kind: plainKind(t.kind), ...both(s, t), at: at(t), new: plan.ids.get(s.id), new_at: at(s), ...(inside ? { with_in_it: inside } : {}) })), ...more('twins', twins) } : {}),
  };
}
export const things = (n) => `${n} ${n === 1 ? 'thing' : 'things'}`;
/** How many of the file's things stayed away from the world and why, in a sentence, each reason with the answer's list of them; '' for none. */
export function awaySaid({ said, no_room: room, off_land: off, not_held: unheld }, would = 'stayed') {
  const sum = (by) => Object.values(by ?? {}).reduce((n, v) => n + (v.length ?? v), 0), all = (list) => list.reduce((n, x) => n + 1 + x.inside, 0);
  const why = [[all(room.filter((x) => !x.beside)), 'where something of yours stands', 'no_room'], [all(room.filter((x) => x.beside)), 'through another of the file\'s', 'no_room'], [all(off), 'past the edge of the land', 'off_land'], [all(unheld), 'in what does not hold it in this world', 'not_held'],
    [sum(said.with_the_land) + (said.with_the_land_in_them ?? 0), 'of the file\'s land', 'with_the_land'], [sum(said.left_out) + (said.left_out_with_them ?? 0), 'of or in kinds this world does not have', 'left_out'],
    [said.loads_left?.length ?? 0, 'carried, with no place to lie', 'loads_left']].filter(([n]) => n);
  return why.length ? `${things(why.reduce((n, [k]) => n + k, 0))} ${would} away: ${why.map(([n, w, key]) => `${n} ${w} (\`${key}\`)`).join(', ')}.` : '';
}
/** Why the kinds `no_look` stay away though this world's release knows them, in a sentence. */
export const lookSaid = (no_look) => `${no_look.length === 1 ? 'One of these kinds has' : `${no_look.length} of these kinds have`} no look in the file that this world's release knows (\`no_look\`).`;
/** The kinds a world gets for an import's things, and those it has otherwise than the file, in a sentence each. */
function kindsSaid({ new_kinds: fresh, as_released: other, renamed, more_renamed: more = 0 }, dry) {
  const sum = (by) => things(Object.values(by).reduce((n, v) => n + v, 0)), kinds = (by) => { const n = Object.keys(by).length; return n === 1 ? 'one kind' : `${n} kinds`; };
  return [...(fresh ? [`${sum(fresh)} of the file ${dry ? 'would bring' : 'brought'} ${kinds(fresh)} this world did not have (\`new_kinds\`).`] : []),
    ...(other ? [`${fresh ? 'Of these, ' : ''}${sum(other)} of ${kinds(other)} ${dry ? 'would look' : 'look'} as this world's release has them, not as the file does (\`as_released\`).`] : []),
    ...(renamed ? [`${((n) => (n === 1 ? 'One kind of the file has' : `${n} kinds of the file have`))(Object.keys(renamed).length + more)} another name here, for you have your own (\`renamed\`).`] : [])];
}
/** What an import did, or `dry` would do, in its answer's first words: how many of the file's things came, and how many stayed away. */
export function cameSaid(plan, dry = false) {
  const { stood } = plan.stands(), here = plan.here_already;
  return [`${things(plan.counts.placed)} of the file ${dry ? 'would come' : 'came'} in${stood ? `, after ${stood} before it stopped` : ''}${here ? `; ${here} ${here === 1 ? 'was' : 'were'} here already` : ''}.`,
    ...kindsSaid(plan.said, dry), awaySaid(plan, dry ? 'would stay' : undefined) || `Nothing ${dry ? 'would stay' : 'stayed'} away.`, ...(plan.said.no_look ? [lookSaid(plan.said.no_look)] : []), ...(dry ? ['Nothing was sent. That is this client\'s count: the world may still refuse single things, which then stay away too and are named.'] : [])].join(' ');
}
/** The same of an import that stopped before its end, for whatever reason. */
export function stoppedSaid(plan, undo = false) {
  const { now, of, stood } = plan.stands(), came = plan.counts.placed + stood;
  return `The import stopped before its end: ${came ? things(came) : 'nothing'} of the file came in, and ${things(of - now)} did not (\`detail\` says why).${undo ? ' `undo_all` takes back what it changed.' : ''}`;
}

/** The uploads the kinds defined among `nodes` are drawn by (`looks.model`, "upload:<hash>"): each hash, and those kinds. */
export function modelsNamed(nodes) {
  const out = new Map();
  for (const n of nodes) {
    if (!definesKind(n)) continue;
    let e = null;
    try { e = JSON.parse(Buffer.from(n.fields[2].hex, 'hex').toString('utf8')); } catch { continue; } // no record of its own
    const hash = /^upload:(1220[0-9a-f]{64})$/.exec(e?.looks?.model)?.[1];
    if (hash) out.set(hash, [...(out.get(hash) ?? []), String(e.kind)]);
  }
  return out;
}

/** The id of the words record a field value names (`{21: id}`, as `brief/copy.mjs` `wordsAt` reads it), or null. */
const wordsRef = (v) => (v instanceof Map && v.size === 1 && isId(v.get(21)) ? idText(v.get(21)) : null);

// --- import --------------------------------------------------------------------------------------------------------

const HOLDS = { file: ['format', 'world', 'at', 'nodes', 'bodies', 'names', 'words', 'models'], node: ['id', 'kind', 'parent', 'fields', 'pose', 'links'], link: ['id', 'type', 'ends', 'owner'],
  pose: ['frame', 'slot', 'at', 'orientation', 'support'], support: ['which', 'node', 'height'] };
const ID = /^[0-9a-f]{32}-\d{1,20}$/, KIND = /^[\w.-]+:[\w./-]+(?:@\w+)?$/;
/** Refuses a file that is not as `exportOf` writes one. It may be somebody else's: more than an export holds is refused, not
 *  passed on, and a refusal says where, never what it read there. */
export function checkFile(file) {
  const no = (where) => { throw Object.assign(new Error(`${where} is not as an export writes it`), { code: 'import.format' }); };
  const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v), only = (v, of) => plain(v) && Object.keys(v).every((k) => HOLDS[of].includes(k));
  if (!only(file, 'file') || file.format !== FORMAT || !Array.isArray(file.nodes)) no('the file');
  const whole = (v) => Number.isSafeInteger(v) || (typeof v === 'string' && /^-?\d{1,20}$/.test(v)), some = (v, of) => v === undefined || of(v), id = (v) => ID.test(v);
  const pose = (p) => only(p, 'pose') && (p.frame === null || ID.test(p.frame)) && some(p.slot, whole) && [[p.at, 3], [p.orientation, 4]].every(([v, n]) => Array.isArray(v) && v.length === n && v.every(whole))
    && only(p.support, 'support') && whole(p.support.which) && some(p.support.node, id) && some(p.support.height, whole);
  file.nodes.forEach((n, k) => {
    if (n?.pose !== undefined && !pose(n.pose)) no(`where thing ${k + 1} of the file stands`);
    if (!only(n, 'node') || !ID.test(n.id) || !KIND.test(n.kind) || (n.parent !== null && !ID.test(n.parent)) || !plain(n.fields) || !Object.keys(n.fields).every((f) => /^\d{1,20}$/.test(f))) no(`thing ${k + 1} of the file`);
    if (definesKind(n) && n.fields[1] !== undefined && !KIND.test(n.fields[1])) no(`thing ${k + 1} of the file, a kind's definition,`);
    if (n.links !== undefined && !(Array.isArray(n.links) && n.links.every((l) => only(l, 'link') && ID.test(l.id) && KIND.test(l.type) && Array.isArray(l.ends) && l.ends.every((e) => ID.test(e))))) no(`a link of thing ${k + 1} of the file`);
  });
  return file;
}

/** A file value as a batch's value, ids mapped through `ids`; `null` when it names something not brought over (a
 *  doorway's or a stair's link) or has no batch form. A words record's reference is sent as its words (`words`: the
 *  file's, by the record's id), as `about --title` and `event` send them (#5006 row 33). */
export function batchValue(v, ids, words = {}) {
  if (Array.isArray(v)) {
    const out = [];
    for (const x of v) { const y = batchValue(x, ids, words); if (y === null) return null; out.push(y); }
    return out;
  }
  if (v && typeof v === 'object') {
    if (v.hex !== undefined) return { hex: v.hex };
    if (Array.isArray(v.map)) {
      const [one] = v.map;
      return v.map.length === 1 && one[0] === 21 && typeof words[one[1]?.id] === 'string' ? { words: words[one[1].id] } : null;
    }
    if (v.id !== undefined) {
      const to = ids.get(v.id);
      if (!to) return null;
      const [scope, counter] = to.split('-');
      return [{ hex: scope }, Number(counter)];
    }
    if (v.int !== undefined && Number.isSafeInteger(Number(v.int))) return Number(v.int);
    return null;
  }
  return v;
}

/** Whether a batch value holds words. */
const hasWords = (v) => (Array.isArray(v) ? v.some(hasWords) : v !== null && typeof v === 'object' && v.words !== undefined);

/** How deep arrays nest in a batch value (bytes, `{ hex }`, are not an array). An edit intent nests at most 8 deep
 *  (`replica` `intent_limits.txt`): a place's field value may be 3 deep, a set's 4 (one level less around it). */
export const depthOf = (v) => (Array.isArray(v) ? 1 + Math.max(0, ...v.map(depthOf)) : 0);
export const PLACE_DEPTH = 3, SET_DEPTH = 4;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** The world node's fields an import carries: the sky's palette and the world's own mood. Its clock, calendar and weather are the world's own
 *  (E6 runs them, and its weather is set whole by the weather verb). */
const ROOT_CARRIED = [89, F_MOOD];
/** The rule of its creator's a world's weather comes from, on its root (`replica::addons`): `{1: {1: ["rule:" and its name,
 *  hash]}, 2: since}`, the inner map empty once it has none. */
const F_RULES = 170;
/** That rule for the world whose nodes these are (an export's), its name and its program's hash, or null: none, or no name a
 *  rule can have, as in a file changed by hand. The program is on its host's computer: no copy of the world holds it. */
export function weatherRuleOf(nodes) {
  const at = (v, k) => (Array.isArray(v?.map) ? v.map.find((r) => r[0] === k)?.[1] : undefined);
  const row = at(at(nodes.find((n) => n.parent === null)?.fields?.[F_RULES], 1), 1);
  const name = /^rule:([a-z][a-z0-9_-]{0,39})$/.exec(Array.isArray(row) ? row[0] : '')?.[1];
  return name ? { name, program: row[1]?.hex ?? null } : null;
}
/** Whether a node is the definition of a kind a creator made: `{1: its full name, 2: its record}`. */
export const definesKind = (n) => String(n.kind).split('@')[0] === 'souls:kind';
/** Whether a node is the open ground. */
const isGround = (n) => plainKind(n.kind).endsWith(':ground');
/** The only one of `nodes` that is such, or undefined. */
const theOne = (nodes, such) => { const all = (nodes ?? []).filter(such); return all.length === 1 ? all[0] : undefined; };
/** The world's and its ground's fields that are the land's, in words. */
const LAND_SAID = { 24: 'land', 25: 'land', 89: 'sky', 103: 'ground cover', [F_MOOD]: 'sky', [F_GROUND_COLOURS]: 'ground colours' };
/** The outline and the line a thing is drawn on, in its parent's frame. */
const DRAWN_ON = [11, 16];
/** The boxes a thing is solid over. */
const F_SOLIDS = 12;
/** Whether a thing of this record that stands without boxes has none on purpose: a place outdoors (a hill, whose shape is the land's). A world
 *  writes no boxes for one when it starts, as it does for a thing; and one with ways or a building's plan of its own is none, whose floors the world adds. */
export const standsUnboxed = (entry) => entry?.owner === 'place' && !entry.building && !['solids_mm', 'floors', 'stairs', 'ladders'].some((k) => entry.geometry?.[k] !== undefined);
/** The most the ground under a building may differ from what it stood on, µm: more, and it hangs or sinks. */
const UNEVEN = 500_000;
/** How far two boxes may meet and only touch, µm, as the world has it. */
const TOUCH = 10_000;
/** Whether the engine wrote a definition itself, by the name alone: a kind of the library that a release gave a running
 *  world, or what Souls do together by an entry (`<kind>_activity`), which the entry's own definition brings anew. */
export const byEngine = (n) => n.fields?.[2]?.hex === '';
/** Where a load first lay, before Souls took it up together (`sim::activity::carry::F_ORIGIN`): `[its pose]`, or `[]`. */
const F_ORIGIN = 161;
const asInt = (v) => v?.int ?? v;
/** The pose such a field holds, as a node's pose is written; null when it holds none. */
function firstPose(v) {
  const m = new Map(v?.[0]?.map ?? []), s = new Map(m.get(4)?.map ?? []), [frame, slot] = m.get(1) ?? [];
  if (typeof frame?.id !== 'string' || m.get(2)?.length !== 3 || m.get(3)?.length !== 4 || s.get(1) === undefined) return null;
  return { frame: frame.id, ...(slot === undefined ? {} : { slot: Number(asInt(slot)) }), at: m.get(2).map(asInt), orientation: m.get(3).map(asInt),
    support: { which: Number(asInt(s.get(1))), ...(s.has(2) ? { node: s.get(2)?.id } : {}), ...(s.has(3) ? { height: asInt(s.get(3)) } : {}) } };
}
/** Nodes with each after the one it is in, as an export writes them; a file changed by hand may not be so. */
function parentsFirst(nodes) {
  const of = new Map(nodes.map((n) => [n.id, n])), seen = new Set(), out = [];
  for (const n of nodes) { const up = []; for (let x = n; x && !seen.has(x.id); x = of.get(x.parent)) { seen.add(x.id); up.push(x); } out.push(...up.reverse()); }
  return out;
}
/** The ids `from` of `nodes`, and of all that stands in or on them. */
function andAllIn(nodes, from) {
  const by = new Map(), out = new Set(from), go = [...out];
  for (const n of nodes) for (const at of new Set([n.parent, n.pose?.support?.node])) if (at) { if (!by.has(at)) by.set(at, []); by.get(at).push(n.id); }
  while (go.length) for (const id of by.get(go.pop()) ?? []) if (!out.has(id)) { out.add(id); go.push(id); }
  return out;
}
const theGround = (nodes) => { const root = nodes.find((n) => n.parent === null); return theOne(nodes.filter((n) => n.parent === root?.id), isGround); };
const F_SLOTS = 13;
/** A file's nodes as a world has room for them whose own list of a kind's slots (`slots(kind)`, null for a kind it has not) lacks one that a
 *  thing of the file is in, as a world has none of a kind that no thing of its beginning was of: the thing stands on the other at the slot's
 *  point, at the very same place. */
function withSlotsOf(nodes, slots) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return nodes.map((n) => {
    const slot = n.pose?.slot, on = slot === undefined ? null : byId.get(n.parent), has = on && slots(plainKind(on.kind));
    const row = has && !has.has(Number(slot)) && !n.links?.length ? on.fields?.[F_SLOTS]?.find?.((r) => Number(r?.[0]) === Number(slot)) : null;
    if (!row) return n;
    const [, ...point] = row.map(Number), { slot: _, ...pose } = n.pose; // from the slot's point, in the holder's own axes: a slot's turn says which way a body in it faces
    return { ...n, pose: { ...pose, at: n.pose.at.map((v, k) => point[k] * 1000 + Number(v)), support: { which: 1, node: on.id, height: 0 } } };
  });
}
/** A file's nodes with nothing under way (soulsimulation/soulsimulation#10986): what Souls were doing together
 *  (`<kind>_activity` of a kind that is `known`, or what a Soul is a member of) does not go over without them, and a load they carried in it lies where it
 *  first lay, as in a copy at home (`run.sh --copy`). One whose place is not in the file, or is taken, is left out. */
function atRest(nodes, known) {
  const doing = new Set(nodes.filter((n) => { const k = plainKind(n.kind); return k.endsWith('_activity') && known.has(k.slice(0, -9)); }).map((n) => n.id));
  const of = new Map(nodes.map((n) => [n.id, n]));
  for (const n of nodes) for (const l of n.links ?? []) if (plainKind(l.type) === 'souls:member' && of.has(l.ends?.[1])) doing.add(l.ends[1]);
  if (!doing.size) return { nodes, doing: 0, laid: 0, left: [] };
  const slot = (at, k) => `${at} ${k}`;
  const taken = new Set(nodes.filter((n) => n.pose?.slot !== undefined && !doing.has(n.parent)).map((n) => slot(n.parent, n.pose.slot)));
  const there = (id) => { let n = of.get(id); for (let k = 0; n && n.parent !== null && !doing.has(n.id) && k < 256; k++) n = of.get(n.parent); return n?.parent === null; };
  let loads = nodes.filter((n) => doing.has(n.parent) && !doing.has(n.id)), laid = [];
  // a load that lay on another waits for that one
  for (let before = -1; before !== laid.length;) {
    before = laid.length;
    loads = loads.filter((n) => {
      const pose = firstPose(n.fields?.[F_ORIGIN]);
      if (!pose || !there(pose.frame) || !there(pose.support.node ?? pose.frame) || (pose.slot !== undefined && taken.has(slot(pose.frame, pose.slot)))) return true;
      const { [F_ORIGIN]: _, ...fields } = n.fields;
      of.set(n.id, { ...n, parent: pose.frame, pose, fields });
      if (pose.slot !== undefined) taken.add(slot(pose.frame, pose.slot));
      laid.push(n.id);
      return false;
    });
  }
  const now = nodes.map((n) => of.get(n.id)), gone = andAllIn(now, doing), moved = andAllIn(nodes, laid);
  // parents first: what was carried comes after all it may lie on
  const late = [...laid.map((id) => of.get(id)), ...now.filter((n) => moved.has(n.id) && !laid.includes(n.id))];
  return { nodes: [...now.filter((n) => !moved.has(n.id)), ...late].filter((n) => !gone.has(n.id)), doing: doing.size, laid: laid.length,
    left: now.filter((n) => gone.has(n.id) && !doing.has(n.id)).map((n) => plainKind(n.kind)) };
}
/** Ids as they are: a target's own values, compared with a file's mapped ones. */
const SELF = { get: (id) => id };
/** The open ground's list of the looks no library has, `[name, look]` each (the engine's import-eden, `F_DEF_BODIES`). */
const F_LOOKS = 102, F_TILE_SIZE = 24, LOOKS_SAID = 20;
/** The most bytes of tiles that one edit brings (an intent holds 8 MB). */
const EDIT_BYTES = 6_000_000;
/** The most runs of what stands here that an edit names (the engine's `STOOD_MOST`). */
const STOOD_MOST = 4096;
/** The edits that make a ground's tiles `given`: one, or for a land too large for one, rows of so many bytes that each is taken, of the tiles
 *  that are other than its `own` and that no earlier run sent (`had`): those may have been shaped since. */
function tilesIn(node, own, given, had) {
  const size = (row) => JSON.stringify(row).length / 2, all = given.reduce((n, row) => n + size(row), 0); // bytes are written as hex
  if (all <= EDIT_BYTES || !Array.isArray(own)) return [{ op: 'set', node, field: F_TILES, value: given }];
  const has = new Map(own.map((row) => [`${row[0]},${row[1]}`, row])), out = [];
  let room = 0;
  for (const row of given) {
    if (had.has(`${node} ${F_TILES} ${row[0]},${row[1]}`) || same(has.get(`${row[0]},${row[1]}`), row)) continue;
    if (size(row) > room) { out.push({ op: 'rows', node, field: F_TILES, rows: [] }); room = EDIT_BYTES; }
    out.at(-1).rows.push(row); room -= size(row);
  }
  return out;
}
/** A world's looks with a file's added: its own stay, for its own things are drawn by them, and none is there twice. `other`:
 *  the names under which the file has another look than the world, whose own is the one that stays. */
function withLooks(own, given, other) {
  if (!Array.isArray(own) || !Array.isArray(given)) return given;
  const name = (row) => JSON.stringify(row?.[0]), has = new Map(own.map((row) => [name(row), row])), more = [];
  for (const row of given) {
    if (!has.has(name(row))) { has.set(name(row), row); more.push(row); }
    else if (!same(has.get(name(row)), row)) other.push(cleanName(Buffer.from(String(row?.[0]?.hex ?? ''), 'hex').toString('utf8'), 64));
  }
  return [...own, ...more];
}

/**
 * The import of `file` (an export) into the world `target` (an export of the copy it goes into), step by step: each
 * `next()` is one edit's operations, and `took(answer)` records the ids its places became. The file's root is the
 * target's root and its open ground the target's. Any other node is one the target holds only when it is of the same kind at the
 * same place in the same thing, each of the target's once: two copies of one template number new things alike, and two strangers
 * have one campfire each, so neither a number nor being the only one says it. What the world has stays as it is: its things'
 * names and other fields unless `over`, its land, sky and ground cover unless `land` (or nothing stands on it yet); `kept`
 * says what of it the file has otherwise. A copy made in this world (`copy`) names what stays by its number alone.
 * A kind the target defines too, by its full name, is that kind; every other node is placed, parents
 * first (a child rests on its parent, which an edit names by id, so a level's places follow the level above's answer).
 * Then each link the target lacks (a doorway, a stair), once its ends and its door are there: one `link` operation
 * makes it with its row in its owner's field and the door naming it, so a world's rows never name a link it does not
 * hold. A field that names a link goes with its link, not with its node's place.
 * `pinned`: the full names of the kinds the target has. A thing of a kind of the library is of the target's revision of
 * it, when that is another than the file's: the two worlds are of different releases. The kinds the target lacks, and the
 * file does not define, are `missing`, each with how many things are of it; `without` leaves those things out, with all that
 * stands in or on them (`left_out`).
 * `heights`: `{ here, there }`, the ground's height under a point in the world and in the file (`named.mjs` liftOf), so that
 * a thing that stood on the file's ground stands on this one, with all that is in and on it; what cannot is in `nowhere`.
 * `half`: half the width and depth of a kind (µm), or null. `unboxed`: whether a kind is one that stands without boxes on purpose (`standsUnboxed`).
 * `had`: what an import of this file into this world that stopped had come to (`import-record.mjs`): `placed` and `matched`,
 * the file's id to the world's, `land`, whether the file's came with it, and `set`, the world's fields it had set. What was placed and still stands is that node, and
 * is not touched again; nor is a field that was set. What the world held was found by the first run: what has come since is
 * somebody's own, though it be the only one of its kind there.
 */
export function importOf(file, target, { pinned = [], without = false, had = {}, slots, known: knows, definition, ...how } = {}) {
  if (file?.format !== FORMAT || !Array.isArray(file.nodes)) throw Object.assign(new Error(`not a ${FORMAT} file`), { code: 'import.format' });
  const known = new Set([...pinned, ...file.nodes.flatMap((n) => [n.kind, ...(definesKind(n) && n.fields?.[1] ? [n.fields[1]] : [])])].map(plainKind));
  const rest = atRest(parentsFirst(file.nodes), known), said = { ...(rest.doing ? { under_way: rest.doing } : {}), ...(rest.laid ? { loads_laid: rest.laid } : {}), ...(rest.left.length ? { loads_left: rest.left } : {}) };
  if (slots) rest.nodes = withSlotsOf(rest.nodes, slots);
  // The kinds the world lacks and its release knows are asked for with the first things of them: for each plan anew, by what comes in it.
  const root = rest.nodes.find((n) => n.parent === null), its = new Set(file.nodes.filter((n) => definesKind(n) && !byEngine(n)).map((n) => n.fields?.[1])), has = new Set(pinned.map(plainKind));
  const theirs = looksOf(theGround(file.nodes)?.fields?.[F_LOOKS]), ours = looksOf(theGround(target.nodes)?.fields?.[F_LOOKS]), before = pinned;
  const byName = new Set(target.nodes.filter((n) => definesKind(n) && byEngine(n)).map((n) => plainKind(n.fields[1])));
  const withKinds = (nodes) => {
    if (!knows?.size || !root || !before.length) return nodes;
    const { asked, other, no_look, not } = kindsAsked(nodes, knows, (kind) => !its.has(kind) && !has.has(plainKind(kind)), theirs, ours, (kind) => !its.has(kind) && byName.has(plainKind(kind))), by = (m) => Object.fromEntries([...m].map(([full, n]) => [plainKind(full), n]));
    pinned = [...before, ...asked.keys()];
    how.notLooks = not;
    for (const [k, m] of [['new_kinds', asked], ['as_released', other]]) if (m.size) said[k] = by(m); else delete said[k];
    if (no_look.size) said.no_look = [...no_look].map(plainKind);
    return [...nodes, ...[...asked.keys()].map((full) => askFor(full, definition, root.id))];
  };
  let plan = planOf({ ...file, nodes: withKinds(rest.nodes) }, target, pinned, had, how);
  if (plan.landOnly.length) { // what is of the file's land stays away with it, and what is in or on that
    const of = andAllIn(rest.nodes, plan.landOnly.map((n) => n.id));
    Object.assign(said, { with_the_land: Object.groupBy(plan.landOnly, (n) => plainKind(n.kind)), ...(of.size > plan.landOnly.length ? { with_the_land_in_them: of.size - plan.landOnly.length } : {}) });
    rest.nodes = rest.nodes.filter((n) => !of.has(n.id));
    plan = planOf({ ...file, nodes: withKinds(rest.nodes) }, target, pinned, had, how);
  }
  const looks = plan.looks_kept;
  if (plan.looks_broken.length) said.looks_broken = plan.looks_broken.slice(0, LOOKS_SAID);
  if (looks.length) Object.assign(said, { looks_kept: looks.slice(0, LOOKS_SAID), ...(looks.length > LOOKS_SAID ? { more_looks_kept: looks.length - LOOKS_SAID } : {}) });
  if (!without || !(plan.missing.length || plan.loose.length)) return Object.assign(plan, { said });
  const lacks = new Set([...plan.lacks, ...plan.loose.map((n) => n.id)]), gone = andAllIn(rest.nodes, [...lacks]), left_out = countBy(rest.nodes.filter((n) => lacks.has(n.id)));
  const come = withKinds(rest.nodes.filter((n) => !gone.has(n.id)));
  return Object.assign(planOf({ ...file, nodes: come }, target, pinned, had, how),
    { said: { ...said, left_out, ...(gone.size > lacks.size ? { left_out_with_them: gone.size - lacks.size } : {}) } });
}

/** How many of `nodes` are of each kind, the most first. */
const countBy = (nodes) => Object.fromEntries([...Map.groupBy(nodes, (n) => plainKind(n.kind))].map(([kind, of]) => [kind, of.length]).sort((a, b) => b[1] - a[1]));

function planOf(file, target, pinned, { placed: hadPlaced = new Map(), matched: hadMatched = new Map(), set: hadSet = new Set(), land: hadLand = false }, { copy = false, land = false, over = false, heights = {}, half = () => null, unboxed = () => false, notLooks }) {
  const ids = new Map(), there = new Map(target.nodes.map((n) => [n.id, n])), kinds = new Map(target.nodes.filter((n) => definesKind(n) && n.fields?.[1]).map((n) => [n.fields[1], n]));
  const kids = (nodes) => { const m = new Map(); for (const n of nodes) { if (!m.has(n.parent)) m.set(n.parent, []); m.get(n.parent).push(n); } return m; };
  const srcKids = kids(file.nodes), dstKids = kids(target.nodes);
  const root = file.nodes.find((n) => n.parent === null), troot = target.nodes.find((n) => n.parent === null);
  if (!root || !troot) throw Object.assign(new Error('a world has one root'), { code: 'import.format' });
  const has = new Set(pinned), revisions = Map.groupBy(has, plainKind);
  const own = new Set(file.nodes.filter((n) => definesKind(n) && !byEngine(n)).map((n) => n.fields?.[1]));
  /** A kind of the file as the target has it. */
  const here = (kind) => { const some = has.has(kind) || own.has(kind) ? [] : revisions.get(plainKind(kind)) ?? []; return some.length === 1 ? some[0] : kind; };
  const linkIds = new Set(file.nodes.flatMap((n) => (n.links ?? []).map((l) => l.id)));
  const namesLink = (v) => JSON.stringify(v ?? null).match(/"id":"[^"]+"/g)?.some((m) => linkIds.has(m.slice(6, -1))) ?? false;
  const matched = [], before = new Set(hadPlaced.values()), goesOn = hadMatched.size > 0;
  let stood = 0;
  const inFile = new Map(file.nodes.map((n) => [n.id, n])), taken = new Set(), twins = [], anew = new Set(), landOnly = [];
  // of two drawn at the ground's origin under other numbers, only the same to the letter are one
  const fieldHere = (n, k) => batchValue(n.fields?.[k] ?? null, { get: (id) => ids.get(id) ?? id }, file.words ?? {}), fieldThere = (t, k) => batchValue(t.fields?.[k] ?? null, SELF, target.words ?? {});
  const alike = (n, t) => Object.keys({ ...n.fields, ...t.fields }).every((k) => same(fieldHere(n, k), fieldThere(t, k)));
  const match = (s, t) => { ids.set(s.id, t.id); taken.add(t.id); matched.push([s, t]); };
  // The land: the file's comes with its things into a world where nothing stands, else when the creator says so.
  const lies = theOne(srcKids.get(root.id), isGround), ground = there.get(hadMatched.get(lies?.id)) ?? theOne(dstKids.get(troot.id), isGround);
  const bare = !!ground && !dstKids.get(ground.id)?.length, withLand = land || bare || hadLand, { here: high, there: wasHigh } = heights;
  // What is drawn on the ground by an outline or a line of its own, from the ground's own origin: a lake, a street, a named area
  const drawn = (n) => DRAWN_ON.some((f) => n.fields?.[f] !== undefined) && !n.pose?.at.some(Number), isLand = (n) => !!lies && n.parent === lies.id && drawn(n);
  // The file's land goes under what stands here only where every such thing keeps the height it has: the world refuses it else.
  const fits = () => !!high && !!wasHigh && (dstKids.get(ground?.id) ?? []).every((t) => !t.pose || drawn(t) || [[0, 0], ...corners(t)].every(([a, b]) => { const [x, , z] = t.pose.at.map(Number); return high(x + a, z + b) === wasHigh(x + a, z + b); }));
  // the corners and the middles of the sides of what a thing covers, from its own point as it is turned
  const turned = (n, points) => { const [w, , y] = n.pose.orientation.map((v) => Number(v) / 2 ** 30), [c, s] = [1 - 2 * y * y, 2 * w * y]; return points.map(([a, b]) => [a * c + b * s, b * c - a * s]); };
  const corners = (n) => { const [hx, hz] = half(n.kind) ?? [0, 0]; return turned(n, [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]].map(([a, b]) => [a * hx, b * hz])); };
  // Whether a thing of the file, where it would stand, is partly where that thing of the world stands, by the boxes around both (a room's: its outline)
  const boxOf = (n, at) => {
    const outline = n.fields?.[11], round = Array.isArray(outline) && outline.length ? turned(n, outline.map((p) => [Number(p[0]) * 1000, Number(p[1]) * 1000])) : half(n.kind) ? corners(n) : null;
    return round && [0, 2].map((k, i) => { const v = round.map((p) => Number(at[k]) + p[i]); return [Math.min(...v), Math.max(...v)]; });
  };
  const meets = (n, t) => {
    const [a, b] = [boxOf(n, atOf(n)), boxOf(t, t.pose.at)];
    return !!a && !!b && a.every(([from, to], k) => Math.min(to, b[k][1]) - Math.max(from, b[k][0]) > TOUCH) && Math.abs(atOf(n)[1] - Number(t.pose.at[1])) < (half(n.kind)?.[2] ?? 1e6);
  };
  // How much a thing on the ground is raised or lowered, with all in and on it: 0 where the land is the file's; null where it cannot stand
  const rises = new Map();
  const riseOf = (n) => {
    if (withLand || !high || !wasHigh || n.parent !== lies?.id || !n.pose || isLand(n)) return 0;
    if (rises.has(n.id)) return rises.get(n.id);
    rises.set(n.id, 0); // two that rest on each other end here
    const on = inFile.get(n.pose.support.node), [x, , z] = n.pose.at.map(Number), was = wasHigh(x, z), now = high(x, z);
    const rise = on && on !== lies && on.parent === lies.id ? riseOf(on) : was === null ? 0 : now === null ? null : now - was;
    rises.set(n.id, rise);
    if (rise !== null && on === lies && (srcKids.get(n.id) ?? []).some((c) => plainKind(c.kind).endsWith(':floor'))) { // a building: level ground, as it had
      for (const [a, b] of corners(n)) {
        const p = high(x + a, z + b), q = wasHigh(x + a, z + b);
        if (p === null || (q !== null && Math.abs(p - q - rise) > UNEVEN)) { rises.set(n.id, null); break; }
      }
    }
    return rises.get(n.id);
  };
  const atOf = (n) => n.pose?.at.map((v, k) => Number(v) + (k === 1 ? riseOf(n) ?? 0 : 0));
  // where a thing stands: a lawn, a street or a named place all have their origin at one point, and are where their outline or line is
  const spotOf = (parent, kind, at, n) => JSON.stringify([parent, kind, at, n.pose?.slot, ...DRAWN_ON.map((f) => n.fields?.[f])]), atSpot = Map.groupBy(target.nodes, (t) => spotOf(t.parent, t.kind, t.pose?.at.map(Number), t));
  // The file's things by the spot they would stand at, under a parent both worlds have
  const spots = new Map(), spotsIn = (parent) => { if (!spots.has(parent)) spots.set(parent, Map.groupBy((srcKids.get(parent) ?? []).filter((m) => !definesKind(m)), (m) => spotOf(ids.get(parent), here(m.kind), atOf(m), m))); return spots.get(parent); };
  // Which of the world's each of the file's at one spot is: the two that say most alike first, then by number
  const pairs = new Map(), paired = new Set();
  const pairAt = (parent, spot) => {
    if (paired.has(spot)) return;
    paired.add(spot);
    const from = (spotsIn(parent).get(spot) ?? []).filter((m) => !ids.has(m.id)), to = (atSpot.get(spot) ?? []).filter((t) => !taken.has(t.id) && !before.has(t.id));
    const inIt = (kids, kindOf, id, way = '', out = new Set()) => { for (const m of kids.get(id) ?? []) { const at = `${way}/${JSON.stringify([kindOf(m.kind), m.pose?.at.map(Number), m.pose?.slot, m.fields?.[11]])}`; if (!out.has(at)) { out.add(at); inIt(kids, kindOf, m.id, at, out); } } return out; };
    const saysAlike = (n, t) => { // first by what is in them, then by what they say
      if (from.length * to.length === 1) return 1;
      const [a, b] = [inIt(srcKids, here, n.id), inIt(dstKids, (k) => k, t.id)];
      return 1000 * a.intersection(b).size + Object.keys(n.fields ?? {}).filter((k) => same(fieldHere(n, k), fieldThere(t, k))).length;
    };
    const all = from.flatMap((n) => to.map((t) => ({ n, t, alike: saysAlike(n, t), number: n.id === t.id }))).sort((a, b) => b.alike - a.alike || b.number - a.number), gone = new Set();
    for (const { n, t } of all) if (!pairs.has(n.id) && !gone.has(t.id)) { pairs.set(n.id, t); gone.add(t.id); }
  };
  match(root, troot);
  const depth = new Map([[root.id, 0]]);
  const placed = [];
  for (const n of file.nodes) {
    if (n === root) continue;
    depth.set(n.id, (depth.get(n.parent) ?? 0) + 1);
    if (there.has(hadPlaced.get(n.id))) { ids.set(n.id, hadPlaced.get(n.id)); stood++; continue; }
    if (there.has(hadMatched.get(n.id))) { match(n, there.get(hadMatched.get(n.id))); continue; }
    if (definesKind(n)) { // the same record under the same full name is that kind, whatever else either world defines
      const made = kinds.get(n.fields?.[1]);
      if (made) match(n, made); else if (!byEngine(n)) placed.push(n);
      continue;
    }
    const same_ = there.get(n.id), kind = here(n.kind);
    if (copy) { if (same_?.kind === kind) match(n, same_); else placed.push(n); continue; }
    if (n === lies && ground?.kind === kind) { match(n, ground); continue; }
    // never one that this import placed for another
    const spot = anew.has(n.parent) || goesOn ? null : spotOf(ids.get(n.parent), kind, atOf(n), n);
    if (spot) pairAt(n.parent, spot);
    const like = pairs.get(n.id);
    if (like && (like === same_ || !isLand(n) || alike(n, like))) { match(n, like); continue; }
    // the same number too, and still partly where the world's stands, which no other of the file is: that one, pushed a little
    if (spot && same_?.kind === kind && same_.parent === ids.get(n.parent) && same_.pose && n.pose && same_.pose.slot === n.pose.slot && !isLand(n) && !taken.has(same_.id) && !before.has(same_.id)
      && !spotsIn(n.parent).has(spotOf(same_.parent, kind, same_.pose.at.map(Number), same_)) && meets(n, same_)) { match(n, same_); continue; }
    if (!withLand && isLand(n)) landOnly.push(n);
    if (same_?.kind === kind && !before.has(same_.id) && !anew.has(n.parent)) twins.push([n, same_]);
    anew.add(n.id);
    placed.push(n);
  }
  // Nobody can tell what a world has whose kinds were not read.
  const lacks = has.size ? placed.filter((n) => !definesKind(n) && !has.has(here(n.kind)) && !own.has(n.kind)) : [];
  const missing = [...Map.groupBy(lacks, (n) => plainKind(n.kind))].map(([kind, of]) => ({ kind, things: of.length })).sort((a, b) => b.things - a.things);
  // What is in or on something that neither the file nor this world has can never stand.
  const comes = new Set(ids.keys());
  let loose = placed;
  for (let some = -1; some !== loose.length;) {
    some = loose.length;
    loose = loose.filter((n) => { const on = n.pose?.support?.node, can = comes.has(n.parent) && (!on || comes.has(on)); if (can) comes.add(n.id); return !can; });
  }
  // The links: each with its row (in a field of its owner end: `[{ id: link }, ...]`) and the door naming it.
  const byId = inFile;
  // A link is one the world holds when it is of the same type between the same ends, each of the world's once: its own number first.
  const theirs = target.nodes.flatMap((n) => n.links ?? []), theirLinks = new Set(theirs.map((l) => l.id)), held = new Set(), ours = new Set();
  const between = (type, ends) => `${type} ${ends.join(' ')}`, byEnds = Map.groupBy(theirs, (l) => between(l.type, l.ends));
  const known = file.nodes.flatMap((n) => n.links ?? []).filter((l) => Array.isArray(l.ends) && l.ends.every((e) => ids.has(e)));
  for (const byNumber of [true, false]) for (const l of known) {
    const t = ours.has(l.id) ? null : byEnds.get(between(l.type, l.ends.map((e) => ids.get(e))))?.find((x) => !held.has(x.id) && !before.has(x.id) && (!byNumber || x.id === l.id));
    if (t) { held.add(t.id); ours.add(l.id); }
  }
  const doors = new Map();
  for (const n of file.nodes) { const v = n.fields?.[7]; if (v?.id && linkIds.has(v.id)) doors.set(v.id, n.id); }
  const pending = [];
  let unlinked = 0;
  for (const n of file.nodes) {
    for (const l of n.links ?? []) {
      if (ours.has(l.id) || theirLinks.has(hadPlaced.get(l.id))) continue;
      const at = byId.get(l.ends[l.owner]);
      let found = null;
      for (const [k, v] of Object.entries(at?.fields ?? {})) {
        const row = Array.isArray(v) ? v.find((r) => Array.isArray(r) && r[0]?.id === l.id) : null;
        if (row) { found = { field: Number(k), row: row.slice(1) }; break; }
      }
      if (!found || !Array.isArray(l.ends) || l.ends.some((e) => !byId.has(e))) { unlinked++; continue; }
      pending.push({ ...l, ...found, door: doors.get(l.id) });
    }
  }
  // A world makes a box of its kind's bounds for what is placed without boxes. A hill of the file that had none where it stood says so, or
  // nobody could walk on the 200 m round it (soulsimulation/soulsimulation#11065). Anything else goes as it always did.
  const asSolid = (n, fields) => (n.fields?.[F_SOLIDS] === undefined && !DRAWN_ON.some((f) => n.fields?.[f] !== undefined) && unboxed(n.kind) ? { ...fields, [F_SOLIDS]: [] } : fields);
  const counts = { placed: 0, kinds: 0, set: 0, matched: matched.length, linked: 0, links: unlinked, dropped: 0, droppedFields: new Map() };
  const drop = (n, k) => { counts.dropped++; const key = `${n.kind.replace(/@.*/, '')} ${k}`; counts.droppedFields.set(key, (counts.droppedFields.get(key) ?? 0) + 1); };
  const fieldsOf = (n) => {
    const out = {};
    for (const [k, v] of Object.entries(n.fields ?? {})) {
      if (n.parent === null && !ROOT_CARRIED.includes(Number(k))) continue;
      if (Number(k) === 1 && definesKind(n)) continue; // the world writes the full name from the record, and takes no text that long
      if (namesLink(v)) continue; // its link's operation writes it
      const b = batchValue(v, ids, file.words ?? {});
      if (b === null || depthOf(b) > SET_DEPTH) drop(n, k); else out[k] = b;
    }
    return out;
  };
  // The fields that differ of what both have: one set each where the file's is to be taken (the open ground's tiles are one
  // large set), else what stays, `kept`. A look is added to the world's, and one of the same name stays.
  const looksHere = copy ? null : looksOf(lies?.fields?.[F_LOOKS]), named = looksHere && looksNamed(file.nodes, looksHere, notLooks);
  const sets = [], looks_kept = [], looks_broken = [], kept = [], landKept = new Set();
  let looksNew = 0, looksBytes = 0; // written as hex
  for (const [s, t] of matched) {
    const land_ = s === root || s === lies, drawn_ = isLand(s), stays = [];
    // what is drawn on the land goes by the land; of it, `over` takes the name alone
    const takes = copy || (land_ || drawn_ ? withLand : over && !definesKind(s));
    for (const [k, given] of Object.entries(fieldsOf(s))) {
      const own = batchValue(t.fields?.[k] ?? null, SELF, target.words ?? {}), v = Number(k) === F_LOOKS ? withLooks(own, named ? given.filter((row) => named.has(textOf(row?.[0])) && looksHere.has(textOf(row[0]))) : given, looks_kept) : given;
      if (Number(k) === F_LOOKS && named) looks_broken.push(...given.map((row) => textOf(row?.[0])).filter((ref) => named.has(ref) && !looksHere.has(ref)).map((ref) => cleanName(ref, 64)));
      if (hadSet.has(`${t.id} ${k}`) || same(own, v) || (named && Number(k) === F_LOOKS && !own && !v.length)) continue;
      if (Number(k) === F_LOOKS) { const more = v.slice(Array.isArray(own) ? own.length : 0); looksNew += more.length; looksBytes += JSON.stringify(more).length / 2; }
      if (takes && s === lies && Number(k) === F_TILES && same(s.fields[F_TILE_SIZE], t.fields?.[F_TILE_SIZE])) sets.push(...tilesIn(t.id, own, v, hadSet));
      else if (takes || (land_ && Number(k) === F_LOOKS) || (drawn_ && over && Number(k) === 4)) sets.push({ op: 'set', node: t.id, field: Number(k), value: v });
      else if (land_) landKept.add(LAND_SAID[k] ?? `field ${k}`); else if (!definesKind(s)) stays.push(Number(k));
    }
    if (!takes && !land_ && s.pose && !same(s.pose.orientation.map(Number), t.pose?.orientation.map(Number))) stays.push('turn');
    if (!copy && !land_ && s.pose && !same(atOf(s), t.pose?.at.map(Number))) stays.push('place');
    if (stays.length) kept.push({ file: s, here: t, stays, takes: stays.some((k) => Number.isInteger(k) && (!drawn_ || k === 4)) });
  }
  // Places by level: a level goes once every node above it is answered.
  const levels = [];
  for (const n of placed) { const d = depth.get(n.id); (levels[d] ??= []).push(n); }
  // and the kinds the file defines before every thing of them
  const todo = levels.filter(Boolean).flat().sort((a, b) => definesKind(b) - definesKind(a));
  const both = new Set(matched.map(([s]) => s.id)), stayedAway = new Set(), comesWith = (of) => [...of].filter((id) => !both.has(id) && !stayedAway.has(id)).length - 1; // but the thing itself, what the world has already and what stayed away before it
  const noRoom = [], byThis = new Set(before); // `byThis`: what this import placed, now and in earlier runs
  const offLand = [], notHeld = [], offer = (without = new Set()) => { // the batch not answered yet, but what is `without`
    const back = [...waiting.values()].map((id) => byId.get(id)).filter(Boolean);
    todo.splice(0, todo.length, ...[...back, ...todo].filter((n) => !without.has(n.id)));
    pending.splice(0, pending.length, ...pending.filter((l) => !l.ends.some((e) => without.has(e)) && !without.has(l.door)));
    waiting = null;
  };
  const away = (src, list, why) => { const of = andAllIn(file.nodes, [src.id]); list.push({ node: src, inside: comesWith(of), ...why }); for (const id of of) stayedAway.add(id); offer(of); return true; };
  let cap = OPS_MOST; // the most things of the next edit
  let waiting = null, sent = {}; // the batch sent and not yet answered: name -> source id, and what it counts
  const defines = new Map(todo.filter(definesKind).map((n) => [n.fields?.[1], n]));
  const spot = (n) => {
    const p = n.pose;
    if (!p) return {};
    const sup = p.support.which === 2 ? null : { which: p.support.which, ...(p.support.node ? { node: ids.get(p.support.node) } : {}), ...(p.support.height !== undefined ? { height: Number(p.support.height) } : {}) };
    return { atUm: atOf(n), orientation: p.orientation.map(Number), ...(p.slot !== undefined ? { slot: p.slot } : {}), ...(sup ? { support: sup } : {}) };
  };
  /** The operations that place `n` as `name`. A field too deep for a place (a floor's outlines) is set on the new node in the same edit. */
  const placing = (n, name) => {
    const fields = asSolid(n, fieldsOf(n)), deep = Object.keys(fields).filter((f) => depthOf(fields[f]) > PLACE_DEPTH);
    const later = deep.map((f) => { const value = fields[f]; delete fields[f]; return { op: 'set', node: name, field: Number(f), value }; });
    return [{ op: 'place', name, kind: here(n.kind), in: ids.get(n.parent), ...spot(n), fields }, ...later];
  };
  const placeable = (n) => ids.has(n.parent) && (!n.pose?.support?.node || ids.has(n.pose.support.node));
  return {
    counts, missing, looks_kept, looks_broken, looks_new: looksNew, looks_bytes: looksBytes, here_already: matched.filter(([s]) => s !== root && s !== lies).length, kept, land_kept: [...landKept], land_fits: bare || fits(), withLand, landOnly, twins: twins.map((x) => [...x, comesWith(andAllIn(file.nodes, [x[0].id]))]), nowhere: placed.filter((n) => riseOf(n) === null), lacks: lacks.map((n) => n.id), loose, matched: () => matched.map(([s, t]) => [s.id, t.id]),
    /** How many of the file's things stand in the world now, of how many. */
    stands: () => ({ now: matched.length + stood + counts.placed, of: file.nodes.filter((n) => !n.asked).length, stood }),
    /** The batch `next` gave, not answered yet: name -> the file's id. */
    names: () => waiting ?? new Map(),
    /** The next edit's operations, or null when nothing is left (or the rest waits for an answer). */
    next() {
      if (sets.length) {
        // A large set (the ground's tiles) goes alone; small ones together.
        const big = sets.findIndex((o) => JSON.stringify(o.value ?? o.rows).length > 64 << 10);
        const batch = big >= 0 ? sets.splice(big, 1) : sets.splice(0, OPS_MOST);
        [waiting, sent] = [new Map(), { set: batch.length }];
        return batch;
      }
      const ops = [], names = new Map();
      for (let k = 0; k < todo.length;) {
        const n = todo[k];
        if (!placeable(n)) { k++; continue; }
        const name = names.size + 1, its = placing(n, name);
        if (ops.length + its.length > OPS_MOST || names.size >= cap) break;
        todo.splice(k, 1);
        names.set(name, n.id);
        ops.push(...its);
      }
      if (!ops.length && !todo.length) {
        // The links, once every place is answered: their ends and doors are there.
        for (let k = 0; k < pending.length && ops.length < OPS_MOST;) {
          const l = pending[k], ends = l.ends.map((e) => ids.get(e)), door = l.door ? ids.get(l.door) : null;
          const row = batchValue(l.row, ids, file.words ?? {});
          if (ends.some((e) => !e) || (l.door && !door) || row === null) { k++; continue; }
          pending.splice(k, 1);
          const name = names.size + 1;
          names.set(name, l.id);
          ops.push({ op: 'link', name, type: l.type, ends, owner: l.owner, field: l.field, row, ...(door ? { door } : {}) });
        }
      }
      if (!ops.length) return null;
      const many = (op) => ops.filter((o) => o.op === op).length;
      const kinds = [...names.values()].filter((id) => byId.get(id)?.asked).length;
      [waiting, sent] = [names, { placed: many('place') - kinds, kinds, linked: many('link') }];
      return ops;
    },
    /** The answer's `names` (name -> id) for the batch `next` gave. */
    took(answerNames = {}) {
      if (!waiting) return;
      for (const [name, src] of waiting) { const id = answerNames[name] ?? answerNames[String(name)]; if (id) { ids.set(src, id); byThis.add(id); } }
      cap = Math.min(OPS_MOST, cap * 2);
      for (const [k, n] of Object.entries(sent)) counts[k] += n; // a refused one counts nothing
      waiting = null;
    },
    no_room: noRoom, off_land: offLand, not_held: notHeld,
    /** One of the batch `next` gave is of a kind that what it is in does not hold here: it stays away (`not_held`). */
    unheld(name) { const src = byId.get(waiting?.get(name)); return !!src && away(src, notHeld, {}); },
    /** One of the batch `next` gave has no room, as `other` stands there (a thing by its id, or another of the batch by its name): it stays
     *  away with all in and on it (`no_room`), and the rest is offered again. False when it is no such thing. */
    leave(name, other) {
      const src = byId.get(waiting?.get(name)), own = typeof other === 'number' ? byId.get(waiting?.get(other)) : byThis.has(other) ? byId.get([...ids].find(([, t]) => t === other)?.[0]) : null;
      return !!src && (!!own || there.has(other)) && away(src, noRoom, own ? { beside: own } : { yours: other });
    },
    /** One of the batch `next` gave reaches past the land's edge, and the world does not say which: half of them are offered alone, until it
     *  is one, which stays away (`off_land`). False when the batch places nothing. */
    narrow() {
      const of = [...waiting?.values() ?? []].map((id) => byId.get(id)).filter(Boolean);
      if (!of.length) return false;
      if (of.length === 1) return away(of[0], offLand, {});
      cap = Math.floor(of.length / 2);
      offer();
      return true;
    },
    /** The batch `next` gave, of places, is offered again as it was. */
    offer: () => offer(),
    /** The batch `next` gave makes more in the world than one edit may: half as many next. False when it places a single thing. */
    fewer() {
      const n = [...waiting?.values() ?? []].filter((id) => byId.has(id)).length;
      if (n < 2) return false;
      cap = Math.floor(n / 2);
      offer();
      return true;
    },
    /** What the world can be asked about before the first edit: the things that go in and on what stands here already. */
    ahead: () => todo.filter((n) => !definesKind(n) && placeable(n)),
    /** An edit that places the first of `some` of those, as many as go in one, with the kinds they need and without words, which an edit
     *  that is only checked must not carry: its operations, which thing each is `of`, and how many of `some` it places. */
    trial(some) {
      const was = [counts.dropped, new Map(counts.droppedFields)], ops = [], of = [], had = new Set();
      let went = 0, name = 0;
      for (const n of some) {
        const kind = defines.get(here(n.kind)), its = (kind && !had.has(kind) ? [kind, n] : [n]).map((x, k) => placing(x, name + k + 1));
        if (ops.length + its.flat().length > OPS_MOST) break;
        for (const o of its.flat()) {
          if (o.op === 'set' && hasWords(o.value)) continue;
          for (const [f, v] of Object.entries(o.fields ?? {})) if (hasWords(v)) delete o.fields[f];
          ops.push(o);
          of.push(n);
        }
        [name, went] = [name + its.length, went + 1];
        had.add(kind);
      }
      [counts.dropped, counts.droppedFields] = was; // counted when they go in
      return { ops, of, went };
    },
    /** What stands here of the file, as runs `[id, how many]`: the next of it may stand through these, as it did there. */
    stoodHere() {
      const moved = new Set(kept.filter((k) => k.stays.includes('place')).map((k) => k.here.id)), runs = [];
      const all = [...matched.filter(([s, t]) => s !== root && s !== lies && !definesKind(s) && !moved.has(t.id)).map(([, t]) => t.id), ...byThis];
      for (const [scope, of] of Map.groupBy(new Set(all), (id) => id.slice(0, id.lastIndexOf('-')))) {
        let last = null;
        for (const n of of.map((id) => Number(id.slice(scope.length + 1))).sort((x, y) => x - y)) if (last && last.from + last.n === n) last.n++; else runs.push(last = { scope, from: n, n: 1 });
      }
      return runs.slice(-STOOD_MOST).map((r) => [`${r.scope}-${r.from}`, r.n]);
    },
    /** The file's nodes still to be placed. */
    placing: () => todo,
    left: () => todo.length + sets.length + pending.length,
    ids,
  };
}
