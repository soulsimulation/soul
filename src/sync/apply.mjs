// A copy kept by applying the stream's entries (soulsimulation/soulsimulation#7239), with a
// compare of hashes as the check (#7214's answer: a busy Soul re-fetched 9.7 of its 10 MB a minute after each entry).
//
// An entry a Soul is sent holds its changes whole. The ones applied here are the two a busy world is mostly made of:
// a field set to a value (change 4) and a motion sample (change 7), each of a node the copy holds. Each is applied to
// that node's record as the world's seal writes it (`v2/crates/replica/src/tree/seal.rs`, `Tree::record`): a set puts
// the value in field 6, a motion sample becomes the record's hand-off (key 8, its `from` the sample's `to`, as a node
// in motion is sealed) in place of its still pose (key 7). The record is encoded again in T0's profile and hashed as
// the world hashes it (`Hash::of`: SHA-256 over the label's text item and the bytes, `1220` first), and each record
// above it that named the old hash (its parent, a chunk of its parent's children, a chunk of chunks) names the new
// one, up to the scope's roots. A child's place in a list or chunk is chosen by its id (#6689), never its hash, so a
// set or a sample changes no list's length or cut.
//
// An entry that names a node after a later one did (an addressed notification is sent on its own way) is not applied.
//
// The records go into the copy the way a saved copy is loaded (`saved-copy.mjs`): the new roots as a hashes answer
// (`onHashes`), each records request the copy then makes (`next`) answered from here (`onRecords`), then `finish`,
// which lets go of the records no longer named. The library checks every record against its hash as it takes it.
//
// A reparent to another slot of the same parent (change 3) is applied too: the node stands still at its new pose,
// and its parent's list, by id, keeps its order. Anything else is not applied, and the daemon follows by hash as it
// does without the flag: a create, a remove, a link or an unlink (they change a list of children or links, and where a chunk is cut), a transfer, a
// time effect or a timer (records the copy does not hold), a node the copy does not hold, a field held as a record
// of its own (key 0) or one large enough that it might be (`FIELD_APART`, 1 KB), or a field holding a public
// name or words (those come only beside a record in a sync's answer). The stream covers only bodies near
// the Soul and thins a walk's samples, so a copy kept this way is current for what is near; the compare every 5 s
// (and before a command once nothing confirmed the copy for a second) fetches what the stream did not bring, and a
// read's age dates from it (soulsimulation/soulsimulation#8243).

import { createHash } from 'node:crypto';
import { F_TITLE, decode, idText } from '../brief/copy.mjs';

/** A field this large or larger (bytes, encoded) may be held as a record of its own (`tree::FIELD_APART`). */
export const FIELD_APART = 1024;

/** T0's deterministic CBOR (`v2/docs/encoding.md`): integers (numbers or BigInt), bytes, text, arrays, maps keyed by
 *  unsigned integers in ascending order, each head in its shortest form. What `decode` gives encodes back to its
 *  bytes. */
export function encode(v) {
  const out = [];
  const head = (major, n) => {
    const b = BigInt(n);
    if (b < 24n) out.push((major << 5) | Number(b));
    else if (b < 0x100n) out.push((major << 5) | 24, Number(b));
    else if (b < 0x10000n) out.push((major << 5) | 25, Number(b >> 8n), Number(b & 255n));
    else if (b < 0x100000000n) { out.push((major << 5) | 26); for (let s = 24n; s >= 0n; s -= 8n) out.push(Number((b >> s) & 255n)); }
    else { out.push((major << 5) | 27); for (let s = 56n; s >= 0n; s -= 8n) out.push(Number((b >> s) & 255n)); }
  };
  const item = (x) => {
    if (typeof x === 'number' || typeof x === 'bigint') {
      if (typeof x === 'number' && !Number.isSafeInteger(x)) throw new Error(`encode: not an integer: ${x}`);
      const b = BigInt(x);
      if (b >= 0n) head(0, b); else head(1, -1n - b);
    } else if (x instanceof Uint8Array) { head(2, x.length); for (const y of x) out.push(y); }
    else if (typeof x === 'string') { const b = Buffer.from(x, 'utf8'); head(3, b.length); for (const y of b) out.push(y); }
    else if (Array.isArray(x)) { head(4, x.length); x.forEach(item); }
    else if (x instanceof Map) {
      const ks = [...x.keys()].sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0));
      head(5, ks.length);
      for (const k of ks) { item(k); item(x.get(k)); }
    } else throw new Error(`encode: not in the profile: ${typeof x}`);
  };
  item(v);
  return Uint8Array.from(out);
}

const hex = (b) => Buffer.from(b).toString('hex');
const LABELS = { public: encode('souls/state-public/1'), private: encode('souls/state-private/1') };

/** A record's hash, 34 bytes: public when its audience (key 5) is everyone's, as the library checks it (`sync::check`). */
export function hashOf(m, bytes) {
  const a = m.get(5), pub = a instanceof Map && a.get(1) === 1;
  const d = createHash('sha256').update(pub ? LABELS.public : LABELS.private).update(bytes).digest();
  return Uint8Array.from([0x12, 0x20, ...d]);
}

/** The hashes a record names below it: its big fields' (key 0) and its children's or chunks' (field 10). */
export function belowOf(m) {
  const out = [];
  if (Array.isArray(m.get(0))) for (const p of m.get(0)) if (Array.isArray(p) && p[1] instanceof Uint8Array) out.push({ h: hex(p[1]), field: true });
  if (Array.isArray(m.get(10))) for (const c of m.get(10)) if (c instanceof Uint8Array) out.push({ h: hex(c), field: false });
  return out;
}

/** A node's record in `copy`, by its id text, if held (for an audit of what was applied against what a sync took). */
export function recordOf(copy, id) {
  const ix = indexOf(copy);
  ix.fresh();
  const h = ix.byId.get(id);
  return h ? copy.record(h) ?? null : null;
}

const sameId = (a, b) => Array.isArray(a) && Array.isArray(b) && idText(a) === idText(b);

/**
 * A copy's index for applying: each node's record hash by id, and each hash's namers (the records that name it
 * below). Walked from the roots again when they change, each record read once by its hash (a hash names the same
 * record for ever); a big field's record is a leaf, never decoded.
 */
class Index {
  constructor(copy) {
    this.copy = copy;
    this.roots = null;
    this.info = new Map(); // hash → { id, below } (id null for a chunk or a withheld record)
    this.byId = new Map();
    this.up = new Map();
    this.order = new Map(); // node id → the sequence of the last entry applied to it
  }

  fresh() {
    const roots = this.copy.roots();
    if (roots === this.roots) return;
    let missed = false;
    const info = new Map(), byId = new Map(), up = new Map(), todo = Object.values(JSON.parse(roots)).map((h) => ({ h, field: false }));
    while (todo.length) {
      const { h, field } = todo.pop();
      if (info.has(h)) continue;
      let d = this.info.get(h);
      if (!d) {
        if (field) d = { id: null, below: [] };
        else {
          const bytes = this.copy.record(h), m = bytes ? decode(bytes) : null;
          if (!(m instanceof Map)) { missed = true; continue; } // not held (yet): looked for again, never cached
          d = m instanceof Map ? { id: m.has(1) && m.has(2) ? idText(m.get(1)) : null, below: belowOf(m) } : { id: null, below: [] };
        }
      }
      info.set(h, d);
      if (d.id) byId.set(d.id, h);
      for (const c of d.below) {
        if (!up.has(c.h)) up.set(c.h, []);
        up.get(c.h).push(h);
        todo.push(c);
      }
    }
    Object.assign(this, { roots: missed ? null : roots, info, byId, up });
  }

  /** After an apply (souls#7611): each record encoded again, old hash → `{ h, m }`, takes its old hash's place, and
   *  `roots` are the copy's now, without walking the whole tree again (an apply a busy minute walked it each time). */
  moved(fresh, roots) {
    const to = (h) => fresh.get(h)?.h ?? h;
    for (const [h, f] of fresh) {
      if (f.h === h) continue;
      const id = f.m.has(1) && f.m.has(2) ? idText(f.m.get(1)) : null;
      this.info.delete(h);
      this.info.set(f.h, { id, below: belowOf(f.m) });
      if (id) this.byId.set(id, f.h);
      const namers = this.up.get(h);
      this.up.delete(h);
      if (namers) this.up.set(f.h, namers.map(to));
    }
    // What a moved record names below it: its namers name the new hash (one moved itself took them mapped above).
    for (const [h, f] of fresh) {
      if (f.h === h) continue;
      for (const c of this.info.get(f.h).below) {
        const l = this.up.get(c.h);
        if (l) for (let k = 0; k < l.length; k++) if (l[k] === h) l[k] = f.h;
      }
    }
    this.roots = roots;
  }
}

const INDEX = new WeakMap();
const indexOf = (copy) => { if (!INDEX.has(copy)) INDEX.set(copy, new Index(copy)); return INDEX.get(copy); };

/** Whether `copy`'s index, as applies left it, is the one a walk from its roots gives (a check for tests). */
export function indexAgrees(copy) {
  const a = indexOf(copy), b = new Index(copy);
  b.fresh();
  const ups = (ix) => JSON.stringify([...ix.up].map(([h, l]) => [h, [...l].sort()]).sort());
  const ids = (ix) => JSON.stringify([...ix.byId].sort());
  return a.roots === b.roots && ids(a) === ids(b) && ups(a) === ups(b);
}

/** Why an entry is not applied, or null when every change in it can be. */
function plan(ix, e, read) {
  for (const k of [9, 10, 11]) if (e.has(k)) return ['transfer', 'transfer', 'time', 'timers'][k - 8];
  const seq = Number(e.get(1));
  const nodes = new Map(); // node id → { h, m }
  let late = false;
  const node = (id) => {
    const t = Array.isArray(id) ? idText(id) : null, h = t && ix.byId.get(t);
    if (!h) return null;
    // An entry that comes after a later one for the same node (an addressed notification is sent on its own way).
    if ((ix.order.get(t) ?? -1) > seq) late = true;
    if (!nodes.has(t)) nodes.set(t, { h, m: read(h) });
    return nodes.get(t).m;
  };
  for (const c of e.get(7) ?? []) {
    const kind = c instanceof Map ? Number(c.get(1)) : 0;
    if (kind === 4) {
      const m = node(c.get(2)), field = c.get(3), to = c.get(4);
      if (!m) return 'node-not-held';
      if (Array.isArray(m.get(0)) && m.get(0).some((p) => Array.isArray(p) && BigInt(p[0]) === BigInt(field))) return 'field-apart';
      if (encode(to).length >= FIELD_APART) return 'field-large';
      // A public name (field 4) or words (`{21: id}`) come beside the record that names them, only in a sync's answer.
      if (Number(field) === F_TITLE || (to instanceof Map && to.has(21))) return 'field-words';
      if (!(m.get(6) instanceof Map)) m.set(6, new Map());
      m.get(6).set(field, to);
    } else if (kind === 7) {
      const o = c.get(2), pose = o instanceof Map ? o.get(5) : null, frame = pose instanceof Map ? pose.get(1) : null;
      const m = o instanceof Map ? node(o.get(1)) : null;
      if (!m) return 'node-not-held';
      // A sample's frame is its parent and slot; another frame is a transfer, which the world refuses as a sample.
      if (!Array.isArray(frame) || !sameId(frame[0], m.get(3)) || (frame.length > 1 ? Number(frame[1]) !== Number(m.get(4)) : m.has(4))) return 'frame-mismatch';
      const h = new Map(o);
      h.set(3, o.get(4)); // a node in motion is sealed with its owner as both ends of its hand-off
      m.delete(7);
      m.set(8, h);
    } else if (kind === 3) {
      // A move to another slot of the same parent (a new parent is a transfer): the parent lists its children by id,
      // so only the node's record changes. It stands still in its new slot.
      const m = node(c.get(2)), from = c.get(3), pose = c.get(4), frame = pose instanceof Map ? pose.get(1) : null;
      if (!m) return 'node-not-held';
      if (!Array.isArray(from) || !sameId(from[0], m.get(3)) || (from.length > 1 ? Number(from[1]) !== Number(m.get(4)) : m.has(4))) return 'frame-mismatch';
      if (!Array.isArray(frame) || !sameId(frame[0], from[0])) return 'crosses-nodes';
      if (frame.length > 1) m.set(4, frame[1]); else m.delete(4);
      m.delete(8);
      m.set(7, pose);
    } else return `change-${kind}`;
    if (late) return 'out-of-order';
  }
  return { nodes, seq };
}

/** The nodes an entry's changes name (each as `<hex>-<n>`), whether or not it can be applied. */
export function nodesIn(e) {
  const out = new Set();
  for (const c of e.get(7) ?? []) {
    if (!(c instanceof Map)) continue;
    const v = c.get(2), id = v instanceof Map ? v.get(1) : v;
    if (Array.isArray(id)) out.add(idText(id));
  }
  return out;
}

/** Lets go of the order of entries applied (after a sync, whose version holds every entry before it). */
export function appliedSince(copy) {
  indexOf(copy).order.clear();
}

/**
 * Applies one entry (its decoded map: 1 sequence, 7 changes) to `copy`, whose last hashes answer from the world was
 * `hashes` (its bytes: the scope's ids and the version, in the order the copy took them). Gives `{ ok: true, records,
 * frames, hashes }` (the records put in, each `[request, answer]` given to the copy, and the hashes answer it took:
 * the copy's own now, at the world's last version, for the saved copy and the next apply), `{ ok: true,
 * records: 0 }` when the entry changes nothing held as it stands, or `{ ok: false, why }` when it is not applied (the
 * copy is then as it was, or mid-sync when the library refused a record: the next sync's `onHashes` lets that go).
 */
export function applyEntry(copy, e, hashes) {
  if (!(e instanceof Map) || !hashes || copy.empty()) return { ok: false, why: 'no-copy' };
  const ix = indexOf(copy);
  ix.fresh();
  const read = (h) => decode(copy.record(h));
  const p = plan(ix, e, read);
  if (typeof p === 'string') return { ok: false, why: p };
  const put = putIn(copy, ix, p.nodes, hashes);
  if (put.ok && put.records) for (const t of p.nodes.keys()) ix.order.set(t, p.seq);
  return put;
}

/** Puts `nodes` (node id → `{ h, m }`: the hash it is held by now, and its record as it is to be) into `copy` under
 *  roots computed here, with `extra` (hash → bytes), records those name below that the copy may not hold. */
function putIn(copy, ix, nodes, hashes, extra = new Map()) {
  const read = (h) => decode(copy.record(h));
  // Each touched record encoded again, then each record above it, children before the records that name them.
  const fresh = new Map(); // old hash → { h: new hash, m, bytes }
  const pending = new Map(); // old hash → its decoded record, to be encoded once each record below it is done
  for (const { h, m } of nodes.values()) pending.set(h, m);
  // Every record above a touched one, up to the roots.
  for (const todo = [...pending.keys()]; todo.length;) {
    for (const a of ix.up.get(todo.pop()) ?? []) if (!pending.has(a)) { pending.set(a, read(a)); todo.push(a); }
  }
  // A record waits for each record below it that is encoded again.
  const waiting = new Map();
  for (const h of pending.keys()) for (const a of new Set(ix.up.get(h) ?? [])) waiting.set(a, (waiting.get(a) ?? 0) + 1);
  let ready = [...pending.keys()].filter((h) => !waiting.get(h));
  while (ready.length) {
    const next = [];
    for (const h of ready) {
      const m = pending.get(h);
      pending.delete(h);
      // Names the new hashes of what is below it, in place: a list's order and its chunks' cuts are by id.
      if (Array.isArray(m.get(10))) m.set(10, m.get(10).map((c) => (c instanceof Uint8Array && fresh.has(hex(c)) ? fresh.get(hex(c)).hb : c)));
      if (Array.isArray(m.get(0))) m.set(0, m.get(0).map((q) => (Array.isArray(q) && q[1] instanceof Uint8Array && fresh.has(hex(q[1])) ? [q[0], fresh.get(hex(q[1])).hb] : q)));
      const bytes = encode(m), hb = hashOf(m, bytes);
      fresh.set(h, { hb, h: hex(hb), m, bytes });
      for (const a of new Set(ix.up.get(h) ?? [])) {
        const n = waiting.get(a) - 1;
        waiting.set(a, n);
        if (n === 0) next.push(a);
      }
    }
    ready = next;
  }
  if (pending.size) return { ok: false, why: 'not-a-tree' };
  const roots = JSON.parse(copy.roots());
  let changed = 0;
  for (const [id, h] of Object.entries(roots)) if (fresh.has(h) && fresh.get(h).h !== h) { roots[id] = fresh.get(h).h; changed++; }
  if (!changed) return { ok: true, records: 0, frames: [] };
  // The new roots as a hashes answer, in the order and at the version of the world's last.
  const last = decode(hashes), ids = last.get(25), was = last.get(21);
  const now = ids.map((id, k) => { const r = roots[hex(encode(id))]; return r ? Uint8Array.from(Buffer.from(r, 'hex')) : was[k]; });
  const records = new Map([...extra, ...[...fresh.values()].map((f) => [f.h, f.bytes])]);
  const answer0 = encode(new Map([[1, last.get(1)], [21, now], [25, ids]]));
  copy.onHashes(answer0);
  const frames = [];
  for (let n = 1; ; n++) {
    const ask = copy.next(BigInt(n));
    if (ask.length === 0) break;
    const got = decode(ask).get(22).map((h) => records.get(hex(h)));
    if (got.some((r) => !r)) return { ok: false, why: 'record-missing' };
    const answer = encode(new Map([[20, n], [22, got]]));
    copy.onRecords(answer);
    frames.push([ask, answer]);
  }
  const done = JSON.parse(copy.finish());
  // The index follows: the new records' ids and namers, without reading them again or walking the tree.
  ix.moved(fresh, copy.roots());
  if (extra.size) { ix.roots = null; ix.fresh(); } // what came below a node has names of its own: walked again
  return { ok: true, records: records.size, frames, hashes: answer0, held: done.held, heldBytes: done.heldBytes, nodes: [...nodes].map(([id, { h }]) => [id, fresh.get(h).bytes]) };
}

/** The way from a root down to node `id`: `[{ h, id, at, of }]`, each record's hash now, its node's id (null for a
 *  chunk of children), its place in the list of the record above it and how long that list is (a root
 *  has neither). Null when the copy does not hold it. */
export function pathTo(copy, id) {
  const ix = indexOf(copy);
  ix.fresh();
  const out = [], roots = JSON.parse(copy.roots());
  for (let h = ix.byId.get(id); h;) {
    if (Object.values(roots).includes(h)) { out.unshift({ h, id: ix.info.get(h).id }); return out; }
    const a = ix.up.get(h)?.[0];
    if (!a) return null;
    const list = ix.info.get(a).below.filter((c) => !c.field);
    out.unshift({ h, id: ix.info.get(h).id, at: list.findIndex((c) => c.h === h), of: list.length });
    h = a;
  }
  return null;
}

/** The ids of node `id` and every node below it, as `copy` holds them. */
export function idsUnder(copy, id) {
  const ix = indexOf(copy), out = new Set(), todo = [ix.byId.get(id)];
  while (todo.length) {
    const d = ix.info.get(todo.pop());
    if (!d) continue;
    if (d.id) out.add(d.id);
    for (const c of d.below) if (!c.field) todo.push(c.h);
  }
  return out;
}

/** Puts node `id`'s record as the world gave it (`bytes`), with the records below it (`below`, hash → bytes), in place
 *  of the one `copy` holds; → as `applyEntry`. */
export function placeNode(copy, id, bytes, below, hashes) {
  const ix = indexOf(copy);
  ix.fresh();
  const h = ix.byId.get(id);
  if (!h || !hashes) return { ok: false, why: 'node-not-held' };
  return putIn(copy, ix, new Map([[id, { h, m: decode(bytes) }]]), hashes, below);
}
