// A creator's world export and import (#3728, today's `eden-god export` / `import`): the daemon writes every node of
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

export const FORMAT = 'souls-world/1';
/** The most operations one edit carries (`replica::edit::OPS_MOST`). */
export const OPS_MOST = 256;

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

/** How deep arrays nest in a batch value (bytes, `{ hex }`, are not an array). An edit intent nests at most 8 deep
 *  (`replica` `intent_limits.txt`): a place's field value may be 3 deep, a set's 4 (one level less around it). */
export const depthOf = (v) => (Array.isArray(v) ? 1 + Math.max(0, ...v.map(depthOf)) : 0);
export const PLACE_DEPTH = 3, SET_DEPTH = 4;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** The world node's fields an import carries: the sky's palette. Its clock, calendar and weather are the world's own
 *  (E6 runs them, and its weather is set whole by the weather verb). */
const ROOT_CARRIED = [89];
/** Whether a node is the definition of a kind a creator made: `{1: its full name, 2: its record}`. */
const definesKind = (n) => String(n.kind).split('@')[0] === 'souls:kind';
/** Whether the engine wrote a definition itself, by the name alone: a kind of the library that a release gave a running
 *  world, or what Souls do together by an entry (`<kind>_activity`), which the entry's own definition brings anew. */
const byEngine = (n) => n.fields?.[2]?.hex === '';
/** Ids as they are: a target's own values, compared with a file's mapped ones. */
const SELF = { get: (id) => id };

/**
 * The import of `file` (an export) into the world `target` (an export of the copy it goes into), step by step: each
 * `next()` is one edit's operations, and `took(answer)` records the ids its places became. The file's root is the
 * target's root; a node whose id the target holds with the same kind, or the one node of its kind under a node both
 * share (the open ground), is that node, and only its fields that differ are set; a kind the target defines too, by its
 * full name, is that kind; every other node is placed, parents
 * first (a child rests on its parent, which an edit names by id, so a level's places follow the level above's answer).
 * Then each link the target lacks (a doorway, a stair), once its ends and its door are there: one `link` operation
 * makes it with its row in its owner's field and the door naming it, so a world's rows never name a link it does not
 * hold. A field that names a link goes with its link, not with its node's place.
 * `pinned`: the full names of the kinds the target has. A thing of a kind of the library is of the target's revision of
 * it, when that is another than the file's: the two worlds are of different releases.
 */
export function importOf(file, target, { pinned = [] } = {}) {
  if (file?.format !== FORMAT || !Array.isArray(file.nodes)) throw Object.assign(new Error(`not a ${FORMAT} file`), { code: 'import.format' });
  const ids = new Map(), there = new Map(target.nodes.map((n) => [n.id, n])), kinds = new Map(target.nodes.filter((n) => definesKind(n) && n.fields?.[1]).map((n) => [n.fields[1], n]));
  const kids = (nodes) => { const m = new Map(); for (const n of nodes) { if (!m.has(n.parent)) m.set(n.parent, []); m.get(n.parent).push(n); } return m; };
  const srcKids = kids(file.nodes), dstKids = kids(target.nodes);
  const root = file.nodes.find((n) => n.parent === null), troot = target.nodes.find((n) => n.parent === null);
  if (!root || !troot) throw Object.assign(new Error('a world has one root'), { code: 'import.format' });
  const plain = (kind) => String(kind).split('@')[0], has = new Set(pinned), revisions = Map.groupBy(has, plain);
  const own = new Set(file.nodes.filter((n) => definesKind(n) && !byEngine(n)).map((n) => n.fields?.[1]));
  /** A kind of the file as the target has it. */
  const here = (kind) => { const some = has.has(kind) || own.has(kind) ? [] : revisions.get(plain(kind)) ?? []; return some.length === 1 ? some[0] : kind; };
  const matched = [];
  const match = (s, t) => { ids.set(s.id, t.id); matched.push([s, t]); };
  match(root, troot);
  const depth = new Map([[root.id, 0]]);
  const placed = [];
  for (const n of file.nodes) {
    if (n === root) continue;
    depth.set(n.id, (depth.get(n.parent) ?? 0) + 1);
    if (definesKind(n)) { // the same record under the same full name is that kind, whatever else either world defines
      const made = kinds.get(n.fields?.[1]);
      if (made) match(n, made); else if (!byEngine(n)) placed.push(n);
      continue;
    }
    const same_ = there.get(n.id), kind = here(n.kind);
    if (same_ && same_.kind === kind) { match(n, same_); continue; }
    const tp = ids.get(n.parent);
    const sibs = (srcKids.get(n.parent) ?? []).filter((x) => x.kind === n.kind);
    const theirs = tp ? (dstKids.get(tp) ?? []).filter((x) => x.kind === kind) : [];
    if (sibs.length === 1 && theirs.length === 1 && !ids.has(n.id)) { match(n, theirs[0]); continue; }
    placed.push(n);
  }
  // The links: each with its row (in a field of its owner end: `[{ id: link }, ...]`) and the door naming it.
  const byId = new Map(file.nodes.map((n) => [n.id, n]));
  const theirLinks = new Set(target.nodes.flatMap((n) => (n.links ?? []).map((l) => l.id)));
  const linkIds = new Set(file.nodes.flatMap((n) => (n.links ?? []).map((l) => l.id)));
  const doors = new Map();
  for (const n of file.nodes) { const v = n.fields?.[7]; if (v?.id && linkIds.has(v.id)) doors.set(v.id, n.id); }
  const pending = [];
  let unlinked = 0;
  for (const n of file.nodes) {
    for (const l of n.links ?? []) {
      if (theirLinks.has(l.id)) continue;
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
  const namesLink = (v) => JSON.stringify(v ?? null).match(/"id":"[^"]+"/g)?.some((m) => linkIds.has(m.slice(6, -1))) ?? false;
  const counts = { placed: 0, set: 0, matched: matched.length, linked: 0, links: unlinked, dropped: 0, droppedFields: new Map() };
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
  // The matched nodes' fields that differ, one set each (the open ground's tiles are one large set).
  const sets = [];
  for (const [s, t] of matched) {
    for (const [k, v] of Object.entries(fieldsOf(s))) if (!same(batchValue(t.fields?.[k] ?? null, SELF, target.words ?? {}), v)) sets.push({ op: 'set', node: t.id, field: Number(k), value: v });
  }
  // Places by level: a level goes once every node above it is answered.
  const levels = [];
  for (const n of placed) { const d = depth.get(n.id); (levels[d] ??= []).push(n); }
  // and the kinds the file defines before every thing of them
  const todo = levels.filter(Boolean).flat().sort((a, b) => definesKind(b) - definesKind(a));
  let waiting = null; // the batch sent and not yet answered: name -> source id
  const spot = (n) => {
    const p = n.pose;
    if (!p) return {};
    const sup = p.support.which === 2 ? null : { which: p.support.which, ...(p.support.node ? { node: ids.get(p.support.node) } : {}), ...(p.support.height !== undefined ? { height: Number(p.support.height) } : {}) };
    return { atUm: p.at.map(Number), orientation: p.orientation.map(Number), ...(p.slot !== undefined ? { slot: p.slot } : {}), ...(sup ? { support: sup } : {}) };
  };
  return {
    counts,
    /** The next edit's operations, or null when nothing is left (or the rest waits for an answer). */
    next() {
      if (sets.length) {
        // A large set (the ground's tiles) goes alone; small ones together.
        const big = sets.findIndex((o) => JSON.stringify(o.value).length > 64 << 10);
        const batch = big >= 0 ? sets.splice(big, 1) : sets.splice(0, OPS_MOST);
        counts.set += batch.length;
        return batch;
      }
      const ops = [], names = new Map();
      for (let k = 0; k < todo.length;) {
        const n = todo[k];
        const parent = ids.get(n.parent), sup = n.pose?.support?.node;
        if (!parent || (sup && !ids.has(sup))) { k++; continue; }
        // A field too deep for a place (a floor's outlines) is set on the new node in the same edit.
        const fields = fieldsOf(n), deep = Object.keys(fields).filter((f) => depthOf(fields[f]) > PLACE_DEPTH);
        if (ops.length + 1 + deep.length > OPS_MOST) break;
        todo.splice(k, 1);
        const name = names.size + 1;
        names.set(name, n.id);
        const later = deep.map((f) => { const value = fields[f]; delete fields[f]; return { op: 'set', node: name, field: Number(f), value }; });
        ops.push({ op: 'place', name, kind: here(n.kind), in: parent, ...spot(n), fields }, ...later);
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
          counts.linked++;
        }
      }
      if (!ops.length) return null;
      waiting = names;
      counts.placed += ops.filter((o) => o.op === 'place').length;
      return ops;
    },
    /** The answer's `names` (name -> id) for the batch `next` gave. */
    took(answerNames = {}) {
      if (!waiting) return;
      for (const [name, src] of waiting) { const id = answerNames[name] ?? answerNames[String(name)]; if (id) ids.set(src, id); }
      waiting = null;
    },
    /** The file's nodes still to be placed. */
    placing: () => todo,
    left: () => todo.length + sets.length + pending.length,
    ids,
  };
}
