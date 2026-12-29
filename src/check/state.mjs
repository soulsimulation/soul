// The daemon's copy as R2's form-rules input (Engine v2 R8, #2703): `{actor, nodes}` with each node's kind by its
// plain name (its entry's, when it names one), its fields by the names its kind's entry gives their numbers, and its
// links as the world's rules read them (#8259, `linksOf`). The copy's records carry no pose, hands or the actor's moves,
// and slots are not read here yet, so a field's and a held link's `no` are the local ones (`SEEN_HELD`). A kind with no
// entry held gives a node with no fields and no links, and its candidates are `unknown`.
//
// Kind entries (`souls-entry/1`) are read from a folder, `<home>/kinds/`, by their `kind` name, and a creator's own
// kinds (#3697) from the copy: each a `souls:kind` node at the root holding its record (`kindsHeld`).

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { arePlain, byCreator, shownEntries, shownEntry } from '../soul/clean.mjs';
import { childrenOf, decode, entryKind, fieldsButGround, heldRecord, idText, plainKind } from '../brief/copy.mjs';

/** The world's link from a body to its Soul, and its owner link (replica `audience::OWNS`). */
const BODY_OF = 'souls:body-of', OWNS = 'souls:owns';

/**
 * The `souls-entry/1` entries in `dir`, by kind name; none if the folder is missing. Unreadable files are skipped.
 * `body`, a body kind with no entry of its own (a served Soul's `souls:body`), gets the family entry (owner `family`)
 * when the folder holds exactly one: its forms are the body's (E21, #2791; replica's `kinds::entry::family_forms`).
 */
export function kindsIn(dir, body) {
  const kinds = {};
  let names = [];
  try { names = readdirSync(dir).filter((f) => f.endsWith('.json')); } catch { return kinds; }
  for (const f of names) {
    try {
      const e = JSON.parse(readFileSync(join(dir, f), 'utf8'));
      if (e?.format === 'souls-entry/1' && typeof e.kind === 'string' && arePlain(e.kind)) kinds[e.kind] = e;
    } catch { /* not an entry */ }
  }
  return withBody(kinds, body);
}
/**
 * The entries of these kinds alone, each read from the file its name gives; all of `dir` (`kindsIn`) when one is not
 * found so. A home holds some 600, and a command that needs four read them all, 0.1 s of its answer.
 */
export function kindsNamed(dir, kinds) {
  const out = {};
  try {
    for (const kind of kinds) {
      const e = /^[\w-]+:[\w-]+$/.test(kind) ? JSON.parse(readFileSync(join(dir, `${kind.replace(':', '.')}.json`), 'utf8')) : null;
      if (e?.format !== 'souls-entry/1' || e.kind !== kind) throw new Error('not there');
      out[kind] = e;
    }
    return out;
  } catch { return kindsIn(dir); }
}
/** `kindsIn` with each entry as it is printed (`shownEntry`); a creator's own edit reads `kindsIn`. */
export const shownKindsIn = (dir, body) => shownEntries(kindsIn(dir, body));
/** `kinds` with the family entry for `body` where it has none of its own (`kindsIn`); `kinds` itself is not changed. */
export function withBody(kinds, body) {
  const families = body && !kinds[body] ? Object.values(kinds).filter((e) => e.owner === 'family') : [];
  return families.length === 1 ? { ...kinds, [body]: { ...families[0], kind: body } } : kinds;
}

/**
 * The records of a creator's own kinds (#3697) the copy holds, by full name (`namespace:name@hash`, field 1 of each
 * `souls:kind` node at a root; field 2 the record's bytes, `souls-entry/1`), as the world's loader reads them
 * (`replica::kinds::defined`). A thing's row names its creator kind by that full name (`rowsOf`'s `entry`), so two
 * revisions of one kind never lend each other their forms or state. The plain name also finds a record while only one
 * revision of it is defined. Empty release markers borrow a served entry only under the exact pin the world's
 * binding record supplies; they never count as authored records or make another plain-name alias.
 */
export function definedIn(copy, bindings = {}) {
  const kinds = {}, plains = {};
  if (!copy) return kinds;
  for (const h of Object.values(JSON.parse(copy.roots()))) {
    const root = copy.record(h);
    if (!root) continue;
    for (const c of childrenOf(copy, decode(root))) {
      const bytes = copy.record(c);
      if (!bytes) continue;
      const m = decode(bytes);
      if (plainKind(m.get(2)) !== 'souls:kind') continue;
      const f = fieldsButGround(copy, m), b = f.get(2) ?? f.get(2n), full = f.get(1) ?? f.get(1n);
      if (!(b instanceof Uint8Array) || typeof full !== 'string') continue;
      // #7848: only an atomic world binding supplies the entry for an empty release marker. Shared plain-name
      // cache files and independently fetched pin maps cannot establish which entry bytes the runtime uses.
      if (b.length === 0) {
        const e = bindings[full];
        if (e?.format === 'souls-entry/1' && e.kind === plainKind(full)) kinds[full] = shownEntry(e);
        continue;
      }
      try {
        const e = JSON.parse(Buffer.from(b).toString('utf8'));
        if (e?.format !== 'souls-entry/1' || typeof e.kind !== 'string' || plainKind(full) !== e.kind) continue;
        const shown = byCreator(shownEntry(e)); // its creator's words, as they are printed, and known as theirs (`entrySaid`)
        kinds[full] = shown;
        (plains[e.kind] ??= []).push(shown);
      } catch { /* not a record */ }
    }
  }
  for (const [plain, es] of Object.entries(plains)) if (es.length === 1) kinds[plain] = es[0];
  return kinds;
}

/** Every kind entry this Soul holds: the world's, from `dir`, and the creator's own from the copy (`definedIn`). */
export function kindsHeld(dir, copy, body, bindings = {}) {
  const entries = shownKindsIn(dir, body);
  return { ...definedIn(copy, bindings), ...entries };
}

/** One daemon's confirmed world response. A failed, pending or superseded refresh supplies no new aliases. */
export function confirmedBindings() {
  let revision = 0, bindings = {};
  return {
    get revision() { return revision; },
    get value() { return bindings; },
    async refresh(read) {
      const requested = ++revision;
      bindings = {};
      const result = await read();
      if (requested === revision) { bindings = result.bindings ?? {}; ++revision; }
      return result;
    },
  };
}

const plain = (v) => (typeof v === 'bigint' ? Number(v) : v instanceof Uint8Array ? Buffer.from(v).toString('hex') : v);
/** A text field's value as the rules read it: its words' reference (`{21: id}`, K16) as the id's text once written,
 *  null once cleared (`{}`) or never written, so a need on `is: null` tells them apart. */
export const textValue = (v) => (v instanceof Map && v.has(21) ? idText(v.get(21)) : null);

/** A list field's value as the rules read it: each record by its fields' names, in the order the entry's `of` gives
 *  them (the world keys a record's fields 1, 2, … in that order: replica `kinds::Field::check`). Read as plain maps,
 *  a chess table's `pieces` came out as 32 empty objects, and its players could not see the board (souls#6488). */
export function listValue(def, v) {
  if (!Array.isArray(v)) return plain(v);
  const names = Object.keys(def?.of ?? {});
  const at = (m, k) => (m.has(k) ? m.get(k) : m.get(BigInt(k)));
  return v.map((m) => (m instanceof Map && names.length ? Object.fromEntries(names.map((name, i) => [name, plain(at(m, i + 1))])) : plain(m)));
}

/** A record that is a node's, not a chunk's (souls#6675): what a walk's memo already read. */
const NODE = new Map([[1, null]]);

/**
 * The copy (R5's `Copy`) as `{actor, nodes}` for `me`, walked from its roots. `memo` (an object the caller keeps) holds
 * each record's reading by its hash between calls (G-late): the copy is addressed by hash, so a record already read
 * reads the same while the kinds are the same, and only what a sync changed is read and decoded again.
 */
export function stateOf(copy, kinds, me, memo = null) {
  const nodes = { [me]: {} }, parents = new Map(), read = [];
  if (memo && memo.kinds !== kinds) Object.assign(memo, { kinds, byHash: new Map() });
  const seen = memo ? new Map() : null;
  // A record decoded once per walk: a node's first child is read to tell its chunks (souls#6675), then walked; one
  // the memo holds was a node's.
  const decoded = new Map(), readM = (h) => { if (!decoded.has(h)) decoded.set(h, heldRecord(copy, h)); return decoded.get(h); };
  const todo = Object.values(JSON.parse(copy.roots()));
  while (todo.length) {
    const h = todo.pop();
    let r = memo?.byHash.get(h);
    if (!r) {
      const m = readM(h);
      if (!m) continue;
      const kind = entryKind(m);
      // A creator's kind by its full name first (#3697): its own revision's state numbering.
      const state = (kinds[String(m.get(2))] ?? kinds[kind])?.state ?? {};
      const byN = Object.fromEntries(Object.entries(state).map(([name, def]) => [def.n, name]));
      const fields = {};
      // An enum's value is held as a name (`souls:stand`); the entry lists its values by their local part (`stand`).
      const valueOf = (def, v) => (def?.type === 'enum' && typeof v === 'string' && def.values?.includes(v.replace(/^[^:]*:/, '')) ? v.replace(/^[^:]*:/, '') : v);
      if (m.get(6) instanceof Map) for (const [n, v] of fieldsButGround(copy, m)) if (byN[n]) fields[byN[n]] = state[byN[n]].type === 'text' ? textValue(v) : state[byN[n]].type === 'list' ? listValue(state[byN[n]], v) : valueOf(state[byN[n]], plain(v));
      r = { id: idText(m.get(1)), kind, fields: Object.keys(fields).length ? fields : null, parent: m.has(3) ? idText(m.get(3)) : null,
        children: childrenOf(copy, m, (c) => (memo?.byHash.has(c) ? NODE : readM(c))), owned: ownedOf(m), entry: String(m.get(2)) };
    }
    seen?.set(h, r);
    read.push(r);
    nodes[r.id] = { ...nodes[r.id], kind: r.kind, ...(r.fields ? { fields: r.fields } : {}) };
    if (r.parent !== null) parents.set(r.id, r.parent);
    todo.push(...r.children);
  }
  if (memo) memo.byHash = seen; // only the records of this walk are kept
  // D8: a body taken into a seat or a bed by the thing's own form (a reparent into its slot) holds no posture field;
  // its posture is the slot's, when the thing's body slots all give one (an armchair's `sit`, a bed's `lie`).
  // D10: nor does that form write over a `stand` a rise wrote before, so a seat's posture wins over a written `stand`.
  for (const [id, parent] of parents) {
    const n = nodes[id], def = kinds[n.kind]?.state?.posture;
    if (!def || (n.fields?.posture !== undefined && n.fields.posture !== 'stand')) continue;
    const slots = Object.values(kinds[nodes[parent]?.kind]?.slots ?? {}).filter((t) => t?.admits === 'body' && typeof t.posture === 'string');
    const postures = [...new Set(slots.map((t) => t.posture))];
    if (postures.length === 1 && (def.values ?? []).includes(postures[0])) n.fields = { ...n.fields, posture: postures[0] };
  }
  linksOf(read, kinds, me, nodes);
  return { actor: me, nodes };
}

/** The links a node's record owns (key 9, `[[id, {1: type, 2: [end, end]}], ...]`): `[[type, [end ids]]]`. */
function ownedOf(m) {
  const out = [];
  for (const pair of Array.isArray(m.get(9)) ? m.get(9) : []) {
    const l = Array.isArray(pair) ? pair[1] : null;
    if (l instanceof Map && Array.isArray(l.get(2))) out.push([plainKind(l.get(1)), l.get(2).map(idText)]);
  }
  return out;
}

/**
 * #8259: each node's links as the world's rules read them (worldd `needs.rs`): for each link its kind's entry declares,
 * the other ends of the links of that type at the node (`<namespace>:<name>`, `souls:owns` for `owner`), stated empty
 * when there are none. A link is held by the record of the node that owns it, and a link a form makes is owned by its
 * thing (sim `forms::links`), so every held record's links are read, at both ends. The world names the acting Soul's
 * end by its body; here the actor is the Soul (`me`), so its body's end is `me`. A node whose entry is not held gets
 * no links: they are not stated, and the rules never read an empty copy as no links. Nor does one whose entry declares
 * an `owner` while the copy holds no declared link of it at all: no form makes an owner's link, so it may be one the
 * copy was not told of. One link held (a door another Soul holds open) is stated.
 */
function linksOf(read, kinds, me, nodes) {
  const at = new Map(), add = (id, ty, other) => (at.get(id) ?? at.set(id, []).get(id)).push([ty, other]);
  let body = null;
  for (const r of read) for (const [ty, ends] of r.owned ?? []) {
    if (ends.length !== 2) continue;
    if (ty === BODY_OF && ends.includes(r.id) && ends.includes(me)) body = r.id;
    add(ends[0], ty, ends[1]);
    add(ends[1], ty, ends[0]);
  }
  const entryOf = new Map(read.map((r) => [r.id, kinds[r.entry] ?? kinds[r.kind]]));
  for (const [id, n] of Object.entries(nodes)) {
    const declared = entryOf.get(id)?.links;
    if (!n.kind || !declared || typeof declared !== 'object') continue;
    const ns = n.kind.split(':')[0], here = at.get(id) ?? [];
    const links = Object.fromEntries(Object.keys(declared).map((name) => {
      const ty = name === 'owner' ? OWNS : `${ns}:${name}`;
      return [name, here.filter(([t]) => t === ty).map(([, other]) => (other === body ? me : other))];
    }));
    if (!Object.hasOwn(declared, 'owner') || Object.values(links).some((ends) => ends.length)) n.links = links;
  }
}
