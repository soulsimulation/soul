// The copy as rows (Engine v2 R7, #2701): the daemon's copy of its scope (R5's `Copy`, in WASM memory) read record by
// record from its roots down, each record decoded once by its hash. A row is a node: its id, its name, its kind, its
// parent and the path of names above it, its text quoted, and `own`, its record without its children's hashes, so
// that two versions of a node compare equal when only something below it changed. A row carries its pose as the
// record holds it (#3851: body motion reaches the copy, #3799): `pos`, µm in its parent's frame, and `rot`, a quaternion
// [w, x, y, z]; a moving node's is where its last sample put it.
//
// The records are CBOR in T0's profile (`v2/docs/encoding.md`): unsigned and negative integers, bytes, text, arrays,
// maps and the simple values; this reader takes those and nothing else.

import { createHash } from 'node:crypto';
import { F_HOURS, hoursText } from '../schedule/hours.mjs';
import { cleanAll, cleanName, cleanText, plainWord } from '../soul/clean.mjs';
import { roamOf } from './roams.mjs';

const SIMPLE = { 20: false, 21: true, 22: null };
/** Names in the order a person reads them (`brief.mjs` `byName`, which imports this module). */
const byName = new Intl.Collator('en', { numeric: true }).compare;

// soulsimulation/soulsimulation#8107: every id in a record is `[scope, counter]`, and a world has some tens of scopes: Eden's
// copy held 46,800 byte strings of 49 scopes, about 200 bytes each. A record that is kept (`decodedOf`) names each
// scope by one shared array, which nothing writes to. Bounded: begun again when full.
const SCOPE_BYTES = 16, SCOPES_MOST = 1024, SCOPES = new Map();
function sharedScope(b) {
  const key = Buffer.from(b.buffer, b.byteOffset, b.length).toString('latin1');
  let one = SCOPES.get(key);
  if (!one) { if (SCOPES.size >= SCOPES_MOST) SCOPES.clear(); SCOPES.set(key, (one = Uint8Array.from(b))); } // a copy: a view would keep the frame it came in
  return one;
}

// soulsimulation/soulsimulation#6444: a kept record is mostly short lists and maps that others hold too (a frame, a
// turn, a colour, a link's kind): in Eden's copy they are a third of what it holds. Equal bytes are an equal value, so each
// is kept as one object, which nothing writes to. Longer ones are seldom equal. Bounded: begun again when full, and what
// was given out stays.
const PART_BYTES = 32, PARTS_MOST = 8192;
let parts = new Map();
function sharedPart(bytes, from, to, value) {
  const key = Buffer.from(bytes.buffer, bytes.byteOffset + from, to - from).toString('latin1'), one = parts.get(key);
  if (one !== undefined) return one;
  if (parts.size >= PARTS_MOST) parts = new Map();
  parts.set(key, value);
  return value;
}

/** A reader of the CBOR item in `bytes`, from `at`: `item()` reads one as plain values, `skip()` passes one by.
 *  `kept`: the values are kept, so their scopes and short parts are shared (`sharedScope`, `sharedPart`). */
function reader(bytes, kept = false, views = false) {
  const r = { at: 0 };
  const arg = (info) => {
    if (info < 24) return info;
    const n = 1 << (info - 24);
    if (info > 27) throw new Error('cbor: not in the profile');
    // #8466: up to 4 bytes is exact as a number; only 8 bytes can pass 2^53
    if (n <= 4) { let v = 0; for (let k = 0; k < n; k++) v = v * 256 + bytes[r.at++]; return v; }
    let v = 0n;
    for (let k = 0; k < n; k++) v = (v << 8n) | BigInt(bytes[r.at++]);
    return v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : v;
  };
  const text = (at, n) => (bytes.buffer ? Buffer.from(bytes.buffer, bytes.byteOffset + at, n) : Buffer.from(bytes.slice(at, at + n))).toString('utf8');
  const part = (from, value) => (kept && bytes.buffer && r.at - from <= PART_BYTES ? sharedPart(bytes, from, r.at, value) : value);
  r.item = () => {
    const from = r.at, b = bytes[r.at++], major = b >> 5, info = b & 31;
    if (major === 7) { if (!(info in SIMPLE)) throw new Error('cbor: not in the profile'); return SIMPLE[info]; }
    const n = arg(info);
    switch (major) {
      case 0: return n;
      case 1: return typeof n === 'bigint' ? -1n - n : -1 - n;
      case 2: { const out = views && bytes.subarray ? bytes.subarray(r.at, r.at + n) : bytes.slice(r.at, r.at + n); r.at += n; return kept && n === SCOPE_BYTES && out.buffer ? sharedScope(out) : out; }
      case 3: { const out = text(r.at, n); r.at += n; return part(from, out); }
      case 4: return part(from, Array.from({ length: n }, r.item));
      case 5: { const m = new Map(); for (let k = 0; k < n; k++) { const key = r.item(); m.set(key, r.item()); } return part(from, m); }
      default: throw new Error('cbor: not in the profile');
    }
  };
  /** An item's head: its count (an array's or a map's length, a string's bytes) or value. */
  r.head = () => arg(bytes[r.at++] & 31);
  r.skip = () => {
    const b = bytes[r.at++], major = b >> 5, info = b & 31;
    if (major === 7) { if (!(info in SIMPLE)) throw new Error('cbor: not in the profile'); return; }
    const n = arg(info);
    if (major === 2 || major === 3) r.at += Number(n);
    else if (major === 4) for (let k = 0; k < n; k++) r.skip();
    else if (major === 5) for (let k = 0; k < 2 * n; k++) r.skip();
    else if (major > 5) throw new Error('cbor: not in the profile');
  };
  return r;
}

/** One CBOR item in T0's profile, as plain values: integers as numbers (BigInt past 2^53), bytes as Uint8Array.
 *  `kept`: the caller keeps it and never writes to it, so its scopes and short parts are shared. `views`: the caller
 *  keeps none of it, so its bytes are views of `bytes`, not copies (a records answer holds up to 64 records, each decoded
 *  on its own after). */
export function decode(bytes, { kept = false, views = false } = {}) {
  const r = reader(bytes, kept, views);
  const v = r.item();
  if (r.at !== bytes.length) throw new Error('cbor: bytes after the item');
  return v;
}

/** #8466: a record (a CBOR map) with only the keys in `keys`, each as `decode` gives it; the rest are passed by. */
export function decodeKeys(bytes, keys) {
  if (bytes[0] >> 5 !== 5) return decode(bytes);
  const r = reader(bytes), n = r.head();
  const m = new Map();
  for (let k = 0; k < n; k++) {
    const key = r.item();
    if (keys.has(key)) m.set(key, r.item());
    else r.skip();
  }
  if (r.at !== bytes.length) throw new Error('cbor: bytes after the item');
  return m;
}

const hex = (b) => Buffer.from(b).toString('hex');

/** What `read` makes of a copy, made again only when the copy's roots changed (equal roots are an equal copy) and shared:
 *  a caller never changes it. For what is read of the records alone, not of names or words told beside them. An idle
 *  Soul on Eden read each thing's place and the world's clock from the records again at every beat and compare, 200 MB
 *  of garbage a minute (soulsimulation/soulsimulation#8107). */
export function byRoots(read) {
  const kept = new WeakMap();
  return (copy) => {
    const roots = copy.roots(), was = kept.get(copy);
    if (was?.roots === roots) return was.value;
    const value = read(copy);
    if (value != null) kept.set(copy, { roots, value }); // nothing found: a record may still come
    return value;
  };
}
const NAMES = new WeakMap();
const namesOf = (copy) => { if (!NAMES.has(copy)) NAMES.set(copy, new Map()); return NAMES.get(copy); };
/** The public names the copy was told, `sha256 hex` -> words (#3728: a world's export carries them). */
export const publicNames = (copy) => new Map(namesOf(copy));
const publicRef = (record) => {
  const audience = record.get(5), fields = record.get(6);
  const ref = fields instanceof Map && fields.get(4);
  return audience instanceof Map && audience.get(1) === 1 && ref instanceof Uint8Array && ref.length === 32 ? hex(ref) : null;
};

// A row's name and words come from what the copy was told beside its records as well as from the record itself, so a
// name or words learned bump the copy's generation, and `rowsOf` reads its rows again.
const LEARNED = new WeakMap();
const learned = (copy) => LEARNED.set(copy, (LEARNED.get(copy) ?? 0) + 1);
/** A records answer's records decoded once, for its names, its words and the next rows (`takeRecords`). */
const recordsIn = (frame) => (Array.isArray(frame.get(22)) ? frame.get(22).map((raw) => (raw instanceof Uint8Array && raw.length ? { raw, m: decode(raw, { kept: true }) } : null)) : null);

/** After canonical validation, validate the complete optional same-record sidecar before installing any name. */
export function rememberPublicNames(copy, bytes, allowed = null) {
  const frame = decode(bytes);
  namesFrom(copy, frame, frame.has(26) ? recordsIn(frame) : null, allowed);
}
function namesFrom(copy, frame, read, allowed) {
  if (!frame.has(26)) return;
  const records = frame.get(22), pairs = frame.get(26);
  if (frame.has(23) || frame.has(24) || !Array.isArray(records) || !Array.isArray(pairs)) throw new Error('public-name-frame');
  // A record that left the world, or was hidden from this Soul, since its hash was told comes back empty, as the copy
  // itself takes it: it names nothing. Refusing the whole answer for it lost the connection.
  const refs = new Set(read.map((r, k) => {
    if (r) return publicRef(r.m);
    if (!(records[k] instanceof Uint8Array)) throw new Error('public-name-record');
    return null;
  }).filter(Boolean));
  const pending = new Map();
  for (const pair of pairs) {
    if (!Array.isArray(pair) || pair.length !== 2 || !(pair[0] instanceof Uint8Array) || pair[0].length !== 32 || !(pair[1] instanceof Uint8Array)) throw new Error('public-name-pair');
    const key = hex(pair[0]);
    if (!refs.has(key) || (allowed && !allowed.has(key)) || pending.has(key)) throw new Error('public-name-reference');
    if (createHash('sha256').update(pair[1]).digest('hex') !== key) throw new Error('public-name-hash');
    pending.set(key, new TextDecoder('utf-8', { fatal: true }).decode(pair[1]));
  }
  const names = namesOf(copy);
  let fresh = false;
  for (const [key, text] of pending) if (names.get(key) !== text) { names.set(key, text); fresh = true; }
  if (fresh) learned(copy);
}

const WORDS = new WeakMap();
/** #3703: the public words the world sent beside a records answer (key 27), by reference (`<scope hex>-<counter>`). */
export const publicWordsOf = (copy) => { if (!WORDS.has(copy)) WORDS.set(copy, new Map()); return WORDS.get(copy); };
/**
 * Keeps the `[[reference, words], ...]` sidecar (key 27) of a records answer: only a reference some public record of
 * the same answer holds in its fields, so words reach the copy only beside the record that names them. Anything else
 * in it is ignored, never trusted.
 */
export function rememberPublicWords(copy, bytes) {
  const frame = decode(bytes);
  wordsFrom(copy, frame, Array.isArray(frame.get(27)) ? recordsIn(frame) : null);
}
function wordsFrom(copy, frame, read) {
  const pairs = frame.get(27);
  if (!Array.isArray(pairs) || !read) return;
  const held = new Set();
  for (const r of read) {
    if (!r) continue;
    const audience = r.m.get(5), fields = r.m.get(6);
    if (!(audience instanceof Map && audience.get(1) === 1 && fields instanceof Map)) continue;
    for (const v of fields.values()) { const ref = wordsRef(v); if (ref) held.add(ref); }
  }
  const kept = publicWordsOf(copy);
  let fresh = false;
  for (const pair of pairs) {
    if (!Array.isArray(pair) || pair.length !== 2 || !Array.isArray(pair[0]) || !(pair[1] instanceof Uint8Array)) continue;
    const ref = idText(pair[0]);
    if (!held.has(ref)) continue;
    try {
      const words = new TextDecoder('utf-8', { fatal: true }).decode(pair[1]);
      if (kept.get(ref) !== words) { kept.set(ref, words); fresh = true; }
    } catch { /* not text */ }
  }
  if (fresh) learned(copy);
}

// Records a sync took, decoded as they came, by hash, for the rows read once it ends (`rowsOf`).
const TAKEN = new WeakMap();
/**
 * A sync's records answer, after the copy took it (`copy.onRecords`): its public names and words kept, as
 * `rememberPublicNames` and `rememberPublicWords` keep them, and each record decoded now, a round at a time, so the
 * rows read when the sync ends are not decoded all at once (Eden: 9,588 records held the daemon's loop for seconds).
 * `asked` is the request it answers (`copy.next`), whose hashes name its records in order; a withheld one is empty.
 */
export function takeRecords(copy, bytes, asked = null) {
  const frame = decode(bytes, { views: true }), read = recordsIn(frame);
  namesFrom(copy, frame, read, null);
  wordsFrom(copy, frame, read);
  const hashes = asked ? decode(asked).get(22) : null;
  if (!read || !Array.isArray(hashes) || hashes.length !== read.length) return;
  if (!TAKEN.has(copy)) TAKEN.set(copy, new Map());
  const taken = TAKEN.get(copy);
  read.forEach((r, k) => { if (r) taken.set(hex(hashes[k]), decodedOf(r.m)); });
}
/** The records a sync took and no rows read: let go when a sync starts again (the last one was cut off). */
export const forgetTaken = (copy) => TAKEN.delete(copy);

/** Every field's public words given beside its record, by field number, or null when there are none. */
function saidAt(copy, fields) {
  const out = {};
  for (const [n, v] of fields) {
    const ref = wordsRef(v);
    const words = ref && publicWordsOf(copy).get(ref)?.trim();
    if (words) out[Number(n)] = words;
  }
  return Object.keys(out).length ? out : null;
}

/**
 * #4837: a row's words by its entry's names for them (`{title, first_page}` of a book a shelf's take made): each text
 * field the entry declares whose words the world gave beside its record. The world's words, to be quoted, never
 * followed. `{}` for none.
 */
export function wordsOf(row, entry) {
  const out = {};
  for (const [name, f] of Object.entries(entry?.state ?? {})) {
    const words = f?.type === 'text' ? row?.words?.[f.n] : undefined;
    if (words) out[name] = words;
  }
  return out;
}

/** The longest words that still read as a thing's name (a screen's title, a calendar entry's words); longer, or more
 *  than one line (a book's first page, #4837), they are its text, not its name. */
export const NAME_MOST = 120;
/** `words` when they read as a name ([`NAME_MOST`]), else null. */
export const asName = (words) => (typeof words === 'string' && words.length <= NAME_MOST && !words.includes('\n') ? words : null);

/** A field's public words given beside its record (`{21: id}`, key 27), or null when there are none. */
function wordsAt(copy, fields, n) {
  const v = fields.get(n) ?? fields.get(BigInt(n));
  const ref = wordsRef(v);
  return (ref && publicWordsOf(copy).get(ref)?.trim()) || null;
}

/** The copy's nodes' records decoded, as its rows were read from them (`rowsOf`), in the walk's order; never changed. */
export function* recordsOf(copy) {
  rowsOf(copy);
  for (const { d } of ROWS.get(copy).nodes.values()) yield d.m;
}

/** Current reachable public records, never a dictionary or records retained outside the Copy's roots: the nodes the
 *  rows were read from (`rowsOf`), so a `find` does not decode the whole copy again. */
export function publicNameRecords(copy, missingOnly = true) {
  rowsOf(copy);
  const found = [], names = namesOf(copy);
  for (const [hash, { ref: reference }] of ROWS.get(copy).nodes) {
    if (!reference || (missingOnly && names.has(reference))) continue;
    const bytes = copy.record(hash);
    if (bytes) found.push({ hash, bytes, reference });
  }
  return found;
}
/**
 * A node record's fields (key 6) with its big fields read in from their own records: a field of 64 KiB or more (the
 * open ground's terrain tiles) is a record of its own, named by key 0 `[[field, hash], ...]` (replica
 * `tree::BIG_FIELD`, #4713), and so is any field of 1 KiB or more (`tree::FIELD_APART`, souls#6687:
 * a change below a node re-sends its record, never these). One whose record the copy does not hold is left out.
 * `was`: the node's row as last read, whose field under the same hash is the same field, taken without decoding it again
 * (soulsimulation/soulsimulation#8109: with 50 Souls about, 17 % of a client's time). `ground: false` leaves the open
 * ground's tiles out unread (`fieldsButGround`).
 */
export function allFields(copy, m, was = null, { ground = true } = {}) {
  if (!m.has(0)) return m.get(6) instanceof Map ? m.get(6) : new Map();
  const f = new Map(m.get(6) instanceof Map ? m.get(6) : []);
  for (const [n, h] of m.get(0) ?? []) {
    if (!ground && Number(n) === F_TILES) continue;
    const hash = hex(h);
    if (was?.apart?.get(n) === hash && was.fields.has(n)) { f.set(n, was.fields.get(n)); continue; }
    const bytes = copy.record(hash);
    const own = bytes ? decode(bytes).get(6) : null;
    if (own instanceof Map && own.has(n)) f.set(n, own.get(n));
  }
  return f;
}

/** The open ground's terrain tiles (`v2/tools/import-eden`): the one field as large as the world. */
export const F_TILES = 25;
/** `allFields` but the open ground's tiles, for every reader but a creator's commands on the land: at 4 km a side they
 *  are 86 MB, which each Soul's client held only to pass them over (soulsimulation/soulsimulation#10197). */
export const fieldsButGround = (copy, m, was = null) => allFields(copy, m, was, { ground: false });
/** Whether a row (`rowsOf`) is the open ground: the node holding the tiles, which its `fields` leave out. */
export const isGround = (row) => Boolean(row && (row.fields?.has(F_TILES) || row.apart?.has(F_TILES)));

/** souls#6675 (replica `tree::CHUNK`): a node with more than 64 children lists in field 10 the hashes of chunk records
 *  `{5: audience, 10: [hash, ...]}`, each the next run of its children's hashes (and chunks of chunks past 64 chunks).
 *  A chunk is the record with no id (key 1). */
export const isChunk = (m) => m instanceof Map && !m.has(1);
/** A node's record's (`m`) children's hashes (hex), in id order, read through its chunks' records. A list is all
 *  chunks or none, so its first record tells which. `read(hash)` is a record decoded, or null (a walk passes its own,
 *  which keeps what it decoded: the first child is one it reads next anyway). */
export function childrenOf(copy, m, read = (h) => { const b = copy.record(h); return b ? decode(b) : null; }) {
  const out = [];
  const walk = (list) => {
    if (!Array.isArray(list) || list.length === 0) return;
    if (!isChunk(read(hex(list[0])))) { for (const c of list) out.push(hex(c)); return; }
    for (const c of list) { const r = read(hex(c)); if (r) walk(r.get(10)); }
  };
  walk(m.get(10));
  return out;
}

/** An id `[scope, counter]` as text: `<scope hex>-<counter>`. */
export const idText = (v) => `${hex(v[0])}-${['number', 'bigint'].includes(typeof v[1]) ? v[1] : 0}`;
/** A field's words reference (`{21: [scope, counter]}`) as id text, else null: a map whose 21 holds other numbers is not one. */
const wordsRef = (v) => (v instanceof Map && Array.isArray(v.get(21)) && v.get(21)[0] instanceof Uint8Array ? idText(v.get(21)) : null);
/** What a thing that goes from stop to stop says of itself (replica `schedule::calls::F_CALLS`): its stops, which is next, whom it waits for. */
const F_CALLS = 114;
/** A node's course field (replica `schedule::F_COURSE`): a thing that moves on its own track. */
export const F_COURSE = 80;
/** A driven thing's steer (replica `schedule::F_STEER`), a way's line, its width and whether it is a road (soulsimulation/soulsimulation#4932). */
const F_STEER = 87, F_LINE = 16, F_LINE_WIDTH = 17, F_ROAD = 120;
/** A place's title (#3699): field 4, a public name's hash (named at import) or a creator's words (`{21: id}`). */
export const F_TITLE = 4;
/** A Soul's body's public name (worldd `words::NAME`, field 30): its owner's words for it, set by a describe (`{21: id}`). */
export const F_BODY_NAME = 30;
/** A room's, a place's or an area's outline (replica `select::F_OUTLINE`): `[[x, z] mm, ...]`, a room's in its own frame. */
export const F_OUTLINE = 11;
/** A place's aliases (#3699): a creator's words (`{21: id}`), one alias a line; `find` scores them. */
export const F_ALIASES = 101;
/** K17 (#6068): a description of any node, one paragraph, a creator's words (`{21: id}`); a row carries at most
 *  [`WHAT_MOST`] bytes of it. */
export const F_WHAT = 106;
/** #6447: a node's uses, what a Soul goes to it to do (verb first), a creator's words (`{21: id}`), one a line. */
export const F_USES = 109;
/** #6449: a world's own words for its library's kinds, on its root node, a creator's words (`{21: id}`): one line a
 *  kind, `eden:bench = pew, settle`. `find` reads them as the kind's own card synonyms (`daemon.mjs` `heldKinds`). */
export const F_KIND_WORDS = 110;
/** Field 110's words as a Map of kind to its words, in the order written; a line with no `=` or no words is left out. */
export function kindWordsIn(text) {
  const out = new Map();
  for (const line of String(text ?? '').split('\n')) {
    const at = line.indexOf('='), kind = line.slice(0, at).trim(), words = line.slice(at + 1).split(',').map((w) => w.trim()).filter(Boolean);
    if (at > 0 && kind && words.length) out.set(kind, words);
  }
  return out;
}
/** Those words as they are printed and found by (`kindWordsIn` gives them as written, for the edit that writes them again). */
const shownKindWords = (text) => new Map([...kindWordsIn(text)].map(([kind, words]) => [kind, words.map((w) => cleanName(w)).filter(Boolean)]).filter(([, words]) => words.length));
/** A Soul's body's own public line (worldd `words::DESCRIPTION`, field 31): its owner's words, set by a describe. */
export const F_BODY_LINE = 31;
/** The most of a description a row carries, in bytes (the catalog design, section 2). */
export const WHAT_MOST = 2000;
/** #5940: an imported thing's old id (import-eden `F_ORIGIN`), bytes. */
export const F_ORIGIN = 1;
/** A kind `namespace:name@hash` as its plain name. */
export const plainKind = (k) => plainWord(String(k).replace(/@.*$/, ''));
/** souls#7240: the world's reservation link (sim `forms::RESERVES`), from a body to the thing its form is done at. */
export const RESERVES = 'souls:reserves';
/** A bay's field (sim `structure::F_WAITS`, #5374): what each of its empty slots waits on. */
export const F_WAITS = 147;
/** A crew activity's field (#5373, T3 of #5269): its goal, `[bay id, slot number]`. */
export const F_GOAL = 148;
// worldd::steps::F_MEMBER_ACTIVITY, set on each crew the world creates for a build.
const F_MEMBER_ACTIVITY = 158;
/** A crew activity's field (#5412, T3b of #5269): the load its goal names before the crew holds one, `[load id]`. */
export const F_LOAD = 149;
/** A joined build's field (sim `activity::F_MEMBER_WAIT`, soulsimulation/soulsimulation#8717): why its work waits now; an empty map once it goes on. */
export const F_MEMBER_WAIT = 162;
const placeNo = (v) => (Number(v) > 0 && Number.isSafeInteger(Number(v)) ? Number(v) : null);
/** That field as `{name, words?: the world's own sentence, place?: the number of the place it is about, tested?: 'body' | 'at-rest', body?, thing?, loose?}`, or null: none, emptied, or not read. */
export function waitOf(v) {
  const get = (n) => v.get(n) ?? v.get(BigInt(n)), name = v instanceof Map ? get(2) : null;
  const text = (v) => (v instanceof Uint8Array ? Buffer.from(v).toString('utf8') : v), word = text(name);
  if (typeof word !== 'string' || !word) return null;
  const said = text(get(3)), words = typeof said === 'string' && said ? { words: said } : {};
  // the place: in a field of its own (8) for a part set down on its way, else as the first words, before any name
  const place = placeNo(get(8)) ?? placeNo(/^place (\d+) (?:is passed over|waits)\b/.exec(words.words)?.[1]);
  if (place) words.place = place;
  const is = (n) => get(n) !== undefined && Number(get(n)), id = (n) => (activityId(get(n)) ? idText(get(n)) : null);
  if (is(4) === 1) return { name: word, ...words, tested: 'body', ...(id(5) ? { body: id(5) } : {}) };
  if (is(4) === 0) return { name: word, ...words, tested: 'at-rest', ...(id(6) ? { thing: id(6) } : {}), ...(is(7) === 1 ? { loose: true } : {}) };
  return { name: word, ...words, ...(is(10) > 0 ? { more: is(10) } : {}) }; // soulsimulation/soulsimulation#10180: how many more members its next step takes
}
/** An assembly's field (sim `structure::F_BRACED`, E209): its filled places whose standing parts are braced now. */
export const F_BRACED = 150;
/** A node's Soul Actions entry field (import-eden `F_ENTRY`): the entry its world's map names for its kind. */
export const F_ENTRY = 27;
/** The kind name a node's entry goes by: the entry its fields name (`F_ENTRY`: a Mars chair borrows `eden:chair`), else its own kind's. */
export const entryKind = (m) => {
  const f = m.get(6) instanceof Map ? m.get(6) : new Map(), e = f.get(F_ENTRY) ?? f.get(BigInt(F_ENTRY));
  return typeof e === 'string' ? plainKind(e) : plainKind(m.get(2));
};
/** A version `[lineage, zone, epoch, sequence]`'s bytes in hex, as its sequence. */
export const sequenceOf = (versionHex) => (versionHex ? Number(decode(Buffer.from(versionHex, 'hex'))[3]) : 0);

/** Plain JSON for comparing records: bytes as hex, maps as sorted pairs. */
const plain = (v) => v instanceof Uint8Array ? hex(v) : Array.isArray(v) ? v.map(plain) : v instanceof Map ? [...v].map(([k, x]) => [k, plain(x)]) : typeof v === 'bigint' ? String(v) : v;

// A copy's records decoded, by hash (a hash names the same record for ever): only those its last walk from the roots
// reached. A moving body re-hashes itself and every node above it at each follow; keeping every version decoded grew
// the daemon by megabytes a second while a Soul walked (a room's record holds each child's hash), until Node's heap ran out.
const DECODED = new WeakMap();
/** A record decoded, with `own`: a digest of itself without its children's hashes, so a node compares equal across
 *  versions (soulsimulation/soulsimulation#8107: the text itself was 19 MB of Eden's copy, kept only to be compared). */
function decodedOf(m) {
  const rest = new Map(m);
  rest.delete(10);
  return { m, own: createHash('sha256').update(JSON.stringify(plain(rest))).digest().toString('base64', 0, 18) };
}
/** A row's fields as its own record holds them, `[[number, value], ...]` as plain JSON (bytes as hex, maps as pairs):
 *  the ones held as records of their own (`allFields`) are left out. */
export const ownFields = (row) => plain(new Map([...row.fields].filter(([n]) => !row.apart?.has(n))));
/** A record the copy holds, decoded, to be read and never changed: as the rows were read from it when they were
 *  (`rowsOf`), else decoded now; null when it is not held. */
export function heldRecord(copy, hash) {
  const d = DECODED.get(copy)?.get(hash);
  if (d) return d.m;
  const bytes = copy.record(hash);
  return bytes ? decode(bytes) : null;
}
/** A walk from the copy's roots: `read` decodes a record once, `done` keeps only what the walk reached. */
function walkOf(copy) {
  const was = DECODED.get(copy), kept = new Map();
  return {
    read(hash) {
      let d = kept.get(hash) ?? was?.get(hash);
      if (!d) {
        const bytes = copy.record(hash);
        if (!bytes) return null;
        d = decodedOf(decode(bytes, { kept: true }));
      }
      kept.set(hash, d);
      return d;
    },
    done() { DECODED.set(copy, kept); },
  };
}

/** The full names of the creator's own kinds (#3697) the copy holds: field 1 of each `souls:kind` node at a root. */
export function definedNames(copy, read = (h) => { const bytes = copy.record(h); return bytes ? decode(bytes) : null; }) {
  return new Set([...definedKinds(copy, read)].map(([full]) => full));
}
/** Those kinds as they come: `[full name, its node's fields]`. */
function* definedKinds(copy, read) {
  for (const h of Object.values(JSON.parse(copy.roots()))) {
    const root = read(h);
    if (!root) continue;
    for (const c of childrenOf(copy, root, read)) {
      const m = read(c);
      if (!m || plainKind(m.get(2)) !== 'souls:kind') continue; // its kind first: a place's large fields are not read for this
      const f = fieldsButGround(copy, m), full = f.get(1) ?? f.get(1n);
      if (typeof full === 'string' && plainWord(full) === full) yield [full, f];
    }
  }
}
// The kinds of a creator whose rooms' names were read, by copy: a full name is one record for good.
const ROOMS_READ = new WeakMap();
/** soulsimulation/soulsimulation#11540: a house of a creator's own kind has rooms, whose records hold their names by hash alone.
 *  The world tells only the names it was seeded with, so these are read where the creator said them, in the kind's record. */
function namesOfRooms(copy, full, fields) {
  const read = ROOMS_READ.get(copy) ?? new Set(), record = fields.get(2) ?? fields.get(2n);
  if (read.has(full) || !(record instanceof Uint8Array)) return;
  ROOMS_READ.set(copy, read.add(full));
  try {
    nameRooms(copy, JSON.parse(new TextDecoder().decode(record)));
  } catch { /* a record this client cannot read names nothing */ }
}

/** Tells the copy the names of the rooms of a house of the kind that `record` describes, by their hashes, which is all a room's own
 *  record holds; whether one was new. The world tells only the names it was seeded with, so those of a house placed since are
 *  read where its kind says them (soulsimulation/soulsimulation#11591). */
function nameRooms(copy, record) {
  const names = namesOf(copy), rooms = record?.building?.rooms;
  let fresh = false;
  for (const r of Array.isArray(rooms) ? rooms : []) {
    const said = typeof record.text?.[r?.name] === 'string' ? record.text[r.name] : r?.name;
    if (typeof said !== 'string') continue;
    const key = createHash('sha256').update(said).digest('hex');
    if (!names.has(key)) { names.set(key, said); fresh = true; }
  }
  return fresh;
}
const ROOMS_OF = new WeakMap();
/** The same of every kind of `entries` (the records a client holds of the world's library), read once for each such object. */
export function rememberRooms(copy, entries) {
  if (ROOMS_OF.get(copy) === entries) return;
  ROOMS_OF.set(copy, entries);
  if (Object.values(entries).map((e) => nameRooms(copy, e)).includes(true)) learned(copy); // the rows are read again
}

// #8395: the two optional ids used for world-run membership guidance are never printed as row data.
const activityId = (v) => Array.isArray(v) && v.length === 2 && v[0] instanceof Uint8Array
  && v[0].length === 16 && (typeof v[1] === 'number' || typeof v[1] === 'bigint');

/** An activity node's (`replica::activity`, a `<kind>_activity`, a conversation, a give) members and whether it has
 *  started, as its fields hold them (2: 1 proposed, 2 started; 4: [[role, body, soul, link, intent], ...]):
 *  `{members: [{role, body, soul}], started}`, or nothing for any other node. */
function membersAt(kind, fields) {
  if (!/_activity$|^souls:(conversation|give)$/.test(kind)) return {};
  const ms = fields.get(4) ?? fields.get(4n), state = Number(fields.get(2) ?? fields.get(2n));
  if (!Array.isArray(ms) || !ms.every((m) => Array.isArray(m) && m.length === 5 && typeof m[0] === 'string')) return {};
  const members = ms.map(([role, body, soul, , intent]) => {
    const member = { role: plainWord(role), body: idText(body), soul: idText(soul) };
    if (activityId(intent)) Object.defineProperty(member, 'intent', { value: idText(intent) });
    return member;
  });
  return { members, started: state === 2 };
}

/**
 * The copy's rows by id, walked from its roots (`copy.roots()`): `{ id, name, kind, entry, parent, path, children, text, soul,
 * members, started, own }`, `soul` on a body that names its Soul, `members` and `started` on an activity ([`membersAt`]), `entry` on a thing that borrows another kind's entry ([`entryKind`]).
 * A node is named by its kind's plain name and its counter ("cup 7") unless a text field gives it one; text in its
 * fields is the world's or a Soul's words and is carried as `text`, to be quoted, never followed.
 */
export function rowsOf(copy) {
  // Read again only when the copy's roots or what it was told (names, words) changed, and then only the nodes whose
  // record or path changed: a follow re-hashes a moving body and the nodes above it, not the world. Every command, the
  // copy's follow and its hearing read the rows, and reading Eden's 9,588 afresh each time held the daemon's loop for
  // seconds (26 Nov 2026). The rows given are shared: a caller never changes them.
  const roots = copy.roots(), gen = LEARNED.get(copy) ?? 0, was = ROWS.get(copy);
  if (was && was.roots === roots && was.gen === gen) return was.rows;
  // Each record decoded once: kept from the last read, taken by the sync as it came, or read now.
  const taken = TAKEN.get(copy), kept = DECODED.get(copy), fresh = new Map();
  const read = (hash) => {
    let d = was?.nodes.get(hash)?.d ?? taken?.get(hash) ?? kept?.get(hash) ?? fresh.get(hash);
    if (!d) { const bytes = copy.record(hash); if (!bytes) return null; fresh.set(hash, (d = decodedOf(decode(bytes, { kept: true })))); }
    return d;
  };
  const own = new Set();
  for (const [full, fields] of definedKinds(copy, (h) => read(h)?.m ?? null)) { own.add(full); namesOfRooms(copy, full, fields); }
  const ownKey = [...own].sort().join(' ');
  // a kind defined or undone changes only the rows of its own things (`nodeOf`'s entry): a scene that brings one kept Eden's daemon reading for 0.2 s
  const same = !was || was.ownKey === ownKey, owned = (n) => { const full = String(n.d.m.get(2)); return own.has(full) === was.own.has(full); };
  const walk = (renames, prev) => {
    const rows = new Map(), nodes = new Map(), decoded = new Map();
    const todo = Object.values(JSON.parse(roots)).map((h) => [h, TOP]);
    while (todo.length) {
      const [hash, at] = todo.pop();
      let n = prev?.get(hash);
      if (!n || !sameAt(n.at, at) || !(same || owned(n))) {
        const d = read(hash);
        if (!d) continue;
        n = nodeOf(copy, d, at, own, (h) => read(h)?.m.get(2), (h) => { const c = read(h)?.m; return c ? isBodyRecord(c) : false; }, (h) => read(h)?.m ?? null, renames, was?.rows);
      }
      nodes.set(hash, n);
      decoded.set(hash, n.d);
      rows.set(n.row.id, n.row);
      for (const c of n.children) todo.push([c, n.under]);
    }
    return { rows, nodes, decoded };
  };
  // souls#7822: walked with the import names' titles the last read found; when they changed, walked once more with them
  // (a title applied or undone), so every row and every path below a renamed node reads the title.
  let renames = was?.renames ?? NO_RENAMES;
  let out = walk(renames, was && was.gen === gen ? was.nodes : null);
  const found = renamesOf(out.rows);
  if (!sameRenames(found, renames)) out = walk((renames = found), null);
  for (const hash of out.nodes.keys()) taken?.delete(hash);
  DECODED.set(copy, out.decoded);
  ROWS.set(copy, { roots, gen, own, ownKey, renames, nodes: out.nodes, rows: out.rows });
  return out.rows;
}
const NO_RENAMES = new Map();
/** An import name: lower-case words joined by hyphens (`place-region-canal-quarter`), as an importer gives them. */
export const IMPORT_NAME = /^[a-z0-9_]+(-[a-z0-9_]+)+$/;
/**
 * souls#7822: the live titles of import names. A names batch titles one node and keeps its import name among its other
 * names (field 101), but an importer may have given the same import name to more than one node (a region's zone and
 * its area): each of those that has only the import name goes by the title. An import name kept by two nodes of
 * different titles names neither.
 */
function renamesOf(rows) {
  const out = new Map(), torn = new Set();
  for (const r of rows.values()) {
    if (!r.ownTitle || !r.aliases) continue;
    for (const a of r.aliases) {
      if (!IMPORT_NAME.test(a) || torn.has(a)) continue;
      if (out.has(a) && out.get(a) !== r.name) { out.delete(a); torn.add(a); } else out.set(a, r.name);
    }
  }
  return out.size ? out : NO_RENAMES;
}
const sameRenames = (a, b) => a === b || (a.size === b.size && [...a].every(([k, v]) => b.get(k) === v));
const ROWS = new WeakMap();
/** souls#7319: the creator's kinds the copy holds (`definedNames`), as one key that changes when one is defined, revised
 *  or undone; read with the rows (`rowsOf`), so only what changed is read again. */
export function definedKey(copy) {
  rowsOf(copy);
  return ROWS.get(copy)?.ownKey ?? '';
}
/** A description's words as they are printed: its lines kept, each clean. */
const cleanAbout = (words) => (words == null ? null : cleanText(words).split('\n').map((l) => cleanName(l, Infinity)).join('\n').trim());
/** A description as a row carries it: at most [`WHAT_MOST`] bytes, cut on a whole character, or null. */
function whatOf(words) {
  if (!words) return null;
  const b = Buffer.from(words);
  return b.length <= WHAT_MOST ? words : new TextDecoder().decode(b.subarray(0, WHAT_MOST)).replace(/\uFFFD$/, '').trimEnd();
}
const samePath = (a, b) => a === b || (a.length === b.length && a.every((x, k) => x === b[k]));
/** What is above a node, as its children are walked: the names (`path`), the named rows (`up`) and the storey. */
const TOP = Object.freeze({ path: [], up: [], level: undefined });
const sameUp = (a, b) => a === b || (a.length === b.length && a.every((u, k) => u.id === b[k].id && u.name === b[k].name && u.scale === b[k].scale && samePath(u.aliases ?? [], b[k].aliases ?? [])));
const sameAt = (a, b) => a === b || (Object.is(a.level, b.level) && samePath(a.path, b.path) && sameUp(a.up, b.up));

/** Kinds that hold no Soul's place or thing: never offered as either (`docs/design/soul-catalog.md` §2, scale). */
const NO_SCALE = new Set(['eden:floor', 'eden:window', 'eden:doorway', 'souls:kind']);
/** K09a: a row's scale (catalog §2), the first rule that fits, from its kind, its fields and its children's kinds;
 *  undefined for a floor, a window, a doorway, a kind's record or an activity. */
function scaleOf(kind, fields, { body, root, floorUnder }) {
  if (body) return 'soul';
  if (kind === 'eden:part') return 'part';
  if (kind === 'eden:room' || (kind === 'eden:place' && (fields.has(F_PLACE_BUILDING) || fields.has(BigInt(F_PLACE_BUILDING))))) return 'place';
  if (NO_SCALE.has(kind) || /_activity$|^souls:(conversation|give)$/.test(kind)) return undefined;
  if (floorUnder) return 'building';
  if (root || /^(eden|souls):(place|area|path|ground|world)$/.test(kind)) return 'region';
  return 'thing';
}
/** Field 107 of an `eden:place`: the building a named place is inside (catalog §3). */
export const F_PLACE_BUILDING = 107;

/** A Soul's body's record: a `souls:body`, or a node that owns its `souls:body-of` link (C30). */
const isBodyRecord = (m) => plainKind(m.get(2)) === 'souls:body' || (m.get(9) ?? []).some(([, l]) => l instanceof Map && plainKind(l.get(1)) === 'souls:body-of');

/** A list's integers as numbers: the list itself when they are (a row shares it with its record: Eden's solids, slots and
 *  surfaces were held twice, 11 MB, soulsimulation/soulsimulation#8107), else a new one (an integer past 2^53 is a BigInt). */
function nums(v) {
  if (!Array.isArray(v)) return Number(v);
  const out = v.map(nums);
  return out.every((x, k) => x === v[k]) ? v : out;
}

/** A record's pose: its own (7), else where its motion (8) last put it (5); null for neither. */
const poseOf = (m) => (m.get(7) instanceof Map ? m.get(7) : m.get(8) instanceof Map && m.get(8).get(5) instanceof Map ? m.get(8).get(5) : null);

/** One node's row from its decoded record (`d`) and what is above it (`at`: names, named rows, storey), with its
 *  children's hashes and what is above them. `kindOf(hash)` is a child's kind, for a building's floor; `bodyAt(hash)`
 *  whether a child is a Soul's body, for the bodies sitting or lying in it (K09b). `rowsWas`: the rows last read. */
function nodeOf(copy, d, at, own, kindOf, bodyAt = () => false, readM = undefined, renames = NO_RENAMES, rowsWas = undefined) {
  const path = at.path;
  const { m } = d, id = idText(m.get(1)), kind = plainKind(m.get(2));
  // souls#6687: a node's larger fields (a room's outline, the root's calendar) may be records of their own (key 0).
  const fields = fieldsButGround(copy, m, rowsWas?.get(id));
  const text = [];
  for (const [n, v] of fields) if (typeof v === 'string' && Number(n) !== F_ENTRY) text.push(cleanText(v));
  // A thing of a creator's kind (#3697) goes by that kind's full name, so its own revision's record is read.
  const full = String(m.get(2)), entry = own.has(full) ? full : entryKind(m);
  // C30 (#3556): a body born by a join (C3) owns its `souls:body-of` link to its Soul: the row names that Soul.
  const of = (m.get(9) ?? []).map(([, l]) => l).find((l) => l instanceof Map && plainKind(l.get(1)) === 'souls:body-of');
  // 0.133 Q1: a Soul's body goes by its owner's name for it (field 30), so another Soul finds it by that name; a
  // thing by its field 30 words (a screen's title, a calendar entry's words) when they read as a name, never by a
  // page of text there (a book's first page, #4837: a held book is named by its title, `brief.mjs` `holdingOf`).
  const body = of || kind === 'souls:body', at30 = wordsAt(copy, fields, F_BODY_NAME), ref = publicRef(m);
  // souls#7822: a node named only by its import name goes by the live title of the titled node that keeps that import
  // name among its other names (`renamesOf`), and keeps the import name as one of its own.
  const imported = namesOf(copy).get(ref), title = imported == null ? wordsAt(copy, fields, F_TITLE) : null;
  const renamed = imported != null ? renames.get(imported) : undefined;
  const written = renamed ?? imported ?? title ?? (body ? at30 : asName(at30));
  // Names are printed clean (`../soul/clean.mjs`); as written, they are kept beside (`called`) where that differs
  const given = written == null ? null : cleanName(written) || null;
  const name = given ?? `${kind.replace(/^.*:/, '')} ${m.get(1)[1]}`;
  const others = wordsAt(copy, fields, F_ALIASES)?.split('\n').map((a) => a.trim()).filter(Boolean) ?? [];
  if (renamed !== undefined && !others.includes(imported)) others.push(imported);
  const aliases = others.map((a) => cleanName(a)).filter(Boolean);
  const called = [...(written == null || written === given ? [] : [written]), ...others.filter((a) => !aliases.includes(a))];
  // K17 (#6068): its description, a creator's words on any node (field 106), else a body's own line (field 31)
  const what = whatOf(cleanAbout(wordsAt(copy, fields, F_WHAT) ?? (body ? wordsAt(copy, fields, F_BODY_LINE) : null)));
  const uses = wordsAt(copy, fields, F_USES)?.split('\n').map((u) => cleanName(u)).filter(Boolean) ?? [];
  const children = childrenOf(copy, m, readM);
  // #3603: a thing on a course (replica's F_COURSE, field 80) moves by itself; a rider in it may steer it.
  // soulsimulation#10336: one put down again keeps the field with nothing in it (a bicycle once ridden): it stands.
  const course = fields.get(F_COURSE) ?? fields.get(BigInt(F_COURSE)), moving = (course?.size ?? course?.length ?? 0) > 0;
  // #3699: a place's opening hours (replica's F_HOURS, field 81), as its creator wrote them.
  const hours = hoursText(fields.get(F_HOURS) ?? fields.get(BigInt(F_HOURS)));
  const pose = poseOf(m);
  const members = membersAt(kind, fields);
  // Its fields set one by one, in the order they print (spreading each optional one cost a third of reading a row)
  const row = { id, name, kind };
  if (entry !== kind) row.entry = entry;
  // K09a: its scale and what it is in, nearest first, by the tree (a nameless parent, a floor or the ground, is left
  // out; its storey is kept as `level`). The outline half of `up` is K16's.
  const scale = scaleOf(kind, fields, { body, root: !m.has(3), floorUnder: children.some((h) => plainKind(kindOf(h) ?? '') === 'eden:floor') });
  if (scale) row.scale = scale;
  row.parent = m.has(3) ? idText(m.get(3)) : null;
  row.path = path;
  if (at.up.length) row.up = at.up;
  if (at.level !== undefined && kind !== 'eden:floor') row.level = at.level;
  row.children = children.length;
  if (pose && Array.isArray(pose.get(2))) { row.pos = nums(pose.get(2)); if (Array.isArray(pose.get(3))) row.rot = nums(pose.get(3)); }
  if (text.length) row.text = text;
  if (of) row.soul = idText(of.get(2)[1]);
  if (moving) row.moving = true;
  if (hours) row.hours = hours;
  if (aliases.length) row.aliases = aliases;
  if (what) row.what = what;
  if (uses.length) row.uses = uses;
  if (members.members) { row.members = members.members; row.started = members.started; }
  row.own = d.own;
  if (called.length) Object.defineProperty(row, 'called', { value: called }); // (not enumerable: never printed)
  // First-day round 4: its course as the record holds it, for `check/aboard.mjs` (not enumerable: never printed)
  if (moving) Object.defineProperty(row, 'course', { value: course });
  // soulsimulation/soulsimulation#4932: what a driven thing says of its drive (87), and a way's middle line, its width
  // (16, 17: mm in its parent's frame) and whether it is a road (120), for `drive/` (not enumerable: never printed)
  const steer = fields.get(F_STEER) ?? fields.get(BigInt(F_STEER));
  if (steer instanceof Map && steer.size) Object.defineProperty(row, 'steer', { value: steer });
  const line = fields.get(F_LINE) ?? fields.get(BigInt(F_LINE)), wide = fields.get(F_LINE_WIDTH) ?? fields.get(BigInt(F_LINE_WIDTH));
  if (Array.isArray(line) && line.length > 1) {
    Object.defineProperty(row, 'line', { value: nums(line) });
    if (wide !== undefined) Object.defineProperty(row, 'wide', { value: Number(wide) });
    const road = fields.get(F_ROAD) ?? fields.get(BigInt(F_ROAD));
    // an empty list too: the world says that this way is no road (soulsimulation/soulsimulation#11391)
    if (Array.isArray(road)) Object.defineProperty(row, 'road', { value: nums(road) });
  }
  // soulsimulation/soulsimulation#10179: the walk the world has it on, for where it is now (`roams.mjs`; not enumerable: never printed)
  const roam = roamOf(fields);
  if (roam) Object.defineProperty(row, 'roam', { value: roam });
  // soulsimulation/soulsimulation#10182: a bus's or a train's stops, read the same way (`callsOf`; not enumerable); #11250: also of
  // one that stands with no course, which says there why
  const calls = fields.get(F_CALLS) ?? fields.get(BigInt(F_CALLS));
  if (calls instanceof Map && calls.size) Object.defineProperty(row, 'calls', { value: calls });
  // #5940: an imported thing's old id (import-eden F_ORIGIN, field 1), which the world page's Explore names it by
  // (`find/page-names.mjs`; not enumerable: never printed)
  const origin = fields.get(F_ORIGIN) ?? fields.get(BigInt(F_ORIGIN));
  if (origin instanceof Uint8Array && origin.length <= 200) Object.defineProperty(row, 'origin', { value: Buffer.from(origin).toString('utf8') });
  // A room's outline ([[x, z] mm, ...], its own frame), for `brief.mjs` `whereOf`: a standing body's node is its
  // floor's, so the room it stands in is found by it; a place's, for the dashboard's map (#6110) (not enumerable: never printed)
  // K16 (#6066): a place's also for `inside.mjs`: what a named place holds by its outline, under the building and on the
  // storey its field 107 names (`within`: `{in, level?}`, K14's `[[scope, counter], level?]`)
  const outline = /:(room|place)$/.test(kind) ? fields.get(F_OUTLINE) ?? fields.get(BigInt(F_OUTLINE)) : null;
  if (Array.isArray(outline)) Object.defineProperty(row, 'outline', { value: nums(outline) });
  const within = /:place$/.test(kind) ? fields.get(F_PLACE_BUILDING) ?? fields.get(BigInt(F_PLACE_BUILDING)) : null;
  if (Array.isArray(within) && Array.isArray(within[0]) && within[0][0] instanceof Uint8Array) {
    Object.defineProperty(row, 'within', { value: { in: idText(within[0]), ...(within.length > 1 ? { level: Number(within[1]) } : {}) } });
  }
  // #6450: the thing a labelled part is a part of (field 107 on an `eden:part`), for `find/find.mjs` `chainOf` (not enumerable: never printed)
  const of107 = /:part$/.test(kind) ? fields.get(F_PLACE_BUILDING) ?? fields.get(BigInt(F_PLACE_BUILDING)) : null;
  if (Array.isArray(of107) && Array.isArray(of107[0]) && of107[0][0] instanceof Uint8Array) Object.defineProperty(row, 'of', { value: idText(of107[0]) });
  // #4837: the public words its text fields hold, by field number (a book's title and first page), for `wordsOf`
  // (not enumerable: printed only where an answer names them)
  const said = saidAt(copy, fields);
  if (said) {
    const shown = cleanAll(said, cleanText);
    Object.defineProperty(row, 'words', { value: shown });
    // as written, for a creator's edit that writes them again (`fields`; not enumerable: never printed)
    if (shown !== said) Object.defineProperty(row, 'wordsWritten', { value: said });
  }
  // #6449: the root's words for the library's kinds (field 110), parsed (not enumerable: never printed)
  if (!m.has(3) && said?.[F_KIND_WORDS]) Object.defineProperty(row, 'kindWords', { value: shownKindWords(said[F_KIND_WORDS]) });
  // #5006 row 17: the name is the thing's own (a title, a name given it), not its kind and counter (not enumerable)
  if (given != null) Object.defineProperty(row, 'titled', { value: true });
  // souls#7822: named by its creator's title (field 4's words), for `renamesOf` (not enumerable: never printed)
  if (title != null) Object.defineProperty(row, 'ownTitle', { value: true });
  // A part's ways (`../view/ways.mjs`): a floor's level (5) and surfaces (14, mm in its thing's frame), a node's slot
  // (record key 4), its boxes (12, mm), its slots (13: [n, x, y, z, yaw mdeg, ...] mm) and the other ends of the links it owns (key 9) (not enumerable: never printed)
  const num = (n) => fields.get(n) ?? fields.get(BigInt(n));
  if (kind === 'eden:floor') {
    Object.defineProperty(row, 'level', { value: Number(num(5)) });
    if (Array.isArray(num(14))) Object.defineProperty(row, 'surfaces', { value: nums(num(14)) });
  }
  if (m.has(4)) Object.defineProperty(row, 'slot', { value: Number(m.get(4)) });
  // soulsimulation/soulsimulation#9535: the way it goes while it walks (its motion's 6, in its parent's frame)
  const pace = m.get(8) instanceof Map ? m.get(8).get(6) : null;
  if (Array.isArray(pace) && pace.some(Number)) Object.defineProperty(row, 'pace', { value: nums(pace) });
  // K09b (#6093): its fields as its record holds them, for its state (`find/state.mjs`), and how many Souls' bodies sit
  // or lie in it now (its children that are bodies) (not enumerable: never printed)
  Object.defineProperty(row, 'fields', { value: fields });
  if (m.has(0)) Object.defineProperty(row, 'apart', { value: new Map(m.get(0).map(([n, h]) => [n, hex(h)])) });
  const inIt = children.filter((h) => bodyAt(h));
  if (inIt.length) Object.defineProperty(row, 'seated', { value: inIt.length });
  if (Array.isArray(num(12))) Object.defineProperty(row, 'solids', { value: nums(num(12)) });
  if (Array.isArray(num(13))) Object.defineProperty(row, 'slots', { value: nums(num(13)) });
  // #5374: a bay's waits (sim `structure::F_WAITS`: each empty slot's number to the empty slots it waits on), a
  // crew's goal (#5373's `F_GOAL`: [bay id, slot number]) and its load (#5412's `F_LOAD`), for
  // `../together/members.mjs` `slotsCard` (not enumerable)
  const waits = num(F_WAITS), goal = members.members ? num(F_GOAL) : null, load = members.members ? num(F_LOAD) : null;
  if (waits instanceof Map) Object.defineProperty(row, 'waits', { value: new Map([...waits].map(([k, v]) => [Number(k), Array.isArray(v) ? v.map(Number) : []])) });
  if (Array.isArray(goal) && goal.length === 2) Object.defineProperty(row, 'goal', { value: { bay: idText(goal[0]), slot: Number(goal[1]) } });
  // #5412: the load a crew's goal names (sim `carry::F_LOAD`), before it holds one (not enumerable)
  if (Array.isArray(load) && load.length === 1) Object.defineProperty(row, 'load', { value: idText(load[0]) });
  const memberActivity = members.members ? num(F_MEMBER_ACTIVITY) : null;
  if (activityId(memberActivity)) Object.defineProperty(row, 'memberActivity', { value: idText(memberActivity) });
  // #8743: why a joined build's work waits now (not enumerable: never printed)
  const wait = members.members ? waitOf(num(F_MEMBER_WAIT)) : null;
  if (wait) Object.defineProperty(row, 'wait', { value: wait });
  // E303: an assembly's braced places (sim `structure::F_BRACED`), by number (not enumerable); absent: not stated
  const braced = num(F_BRACED);
  if (Array.isArray(braced)) Object.defineProperty(row, 'braced', { value: new Set(braced.map(Number)) });
  const ends = (m.get(9) ?? []).map(([, l]) => l).filter((l) => l instanceof Map && plainKind(l.get(1)) !== 'souls:body-of' && Array.isArray(l.get(2)));
  if (ends.length) Object.defineProperty(row, 'links', { value: ends.flatMap((l) => l.get(2).map(idText)).filter((e) => e !== id) });
  // #5673: the same other ends by link kind (`eden:speaker`: [body ids]), for a thing with roles (not enumerable)
  const linked = {};
  for (const l of ends) (linked[plainKind(l.get(1))] ??= []).push(...l.get(2).map(idText).filter((e) => e !== id));
  if (ends.length) Object.defineProperty(row, 'linked', { value: linked });
  // souls#7240: how many bodies are on their way to it, each holding a claim on it: the world's reservation, a
  // `souls:reserves` link from the body that the thing owns, written when the body's form is accepted (before its walk)
  // and taken down when the run ends. A body already sitting or lying in it counts once, in `seated` (not enumerable)
  const ids = readM ? new Set(inIt.map((h) => readM(h)?.get(1)).filter(Array.isArray).map(idText)) : new Set();
  const claimed = new Set((linked[RESERVES] ?? []).filter((b) => !ids.has(b))).size;
  if (claimed) Object.defineProperty(row, 'claimed', { value: claimed });
  // What its children are under: its name, and itself in their `up` when it has a name of its own; a floor's storey.
  // Kept beside each row, so made only for a node with children (soulsimulation/soulsimulation#8107)
  if (!children.length) return { d, ref, row, children, at, under: TOP };
  const mine = given != null ? [{ id, name, ...(scale ? { scale } : {}), by: 'tree', ...(aliases.length ? { aliases } : {}) }] : [];
  const under = { path: [...path, name], up: mine.length ? [...mine, ...at.up] : at.up, level: kind === 'eden:floor' && num(5) != null ? Number(num(5)) : at.level };
  return { d, ref, row, children, at, under };
}

/**
 * Where each node stands in its parent, for the creator (#3694: placing by relation): `{ at: [x, y, z] mm, slot }`
 * by id, from each record's pose (field 7, its position in µm) and slot (field 4). A thing on the move (a walking body)
 * has no pose of its own: its record gives its motion (field 8), with where it last was (5), so it is `moving: true`
 * beside that place (soulsimulation/soulsimulation#9775). A thing on a course keeps the pose it was put with: where it is
 * now is `check/aboard.mjs` `courseSpot`'s. Rows never carry this; only the creator's describe does.
 */
export const posesOf = byRoots((copy) => {
  // From the nodes the rows were just read from, each node's place worked out once: walking the tree again for them made
  // 13 MB of garbage in Eden at every change (soulsimulation/soulsimulation#6444).
  rowsOf(copy);
  const out = new Map();
  for (const n of ROWS.get(copy).nodes.values()) out.set(n.row.id, (n.place ??= placeOf(n.d.m)));
  return out;
});
/** How fast body `id` moves, µm/s, as the last motion the world wrote for it says (its record's field 8, whose 6 is its
 *  velocity): 0 for one that stands or has none. */
export function speedOf(copy, id) {
  rowsOf(copy);
  for (const n of ROWS.get(copy).nodes.values()) if (n.row.id === id) { const v = n.d.m.get(8)?.get?.(6); return Array.isArray(v) ? Math.hypot(...v.map(Number)) : 0; }
  return 0;
}
function placeOf(m) {
  const still = m.get(7) instanceof Map, p = (still ? m.get(7) : poseOf(m))?.get(2);
  return {
    ...(Array.isArray(p) ? { at: p.map((n) => Math.round(Number(n) / 1000)), ...(still ? {} : { moving: true }) } : {}),
    ...(m.has(4) ? { slot: Number(m.get(4)) } : {}),
  };
}

/**
 * The shape facts a creator's `where`, `clear`, `free` and words-`look` read (#5006 finding 5; the fields replica
 * `select` reads a shape from): by id, its slot (field 4) and, when it has them, its outline `[x, z]` (11), solids
 * `[cx, cz, hx, hz, yaw mdeg, ...]` (12), slots `[n, x, y, z, yaw mdeg, ...]` (13) and line `[x, z]` (16, a road or
 * path) with its width (17), mm in its own frame, whether it is a water (18, its level) and its scale in parts per million (23). Rows never carry these; only the creator's `space` answer does.
 */
export function shapesOf(copy) {
  const out = new Map(), walk = walkOf(copy), todo = Object.values(JSON.parse(copy.roots()));
  const nums = (v) => (Array.isArray(v) ? v.map(nums) : Number(v));
  while (todo.length) {
    const d = walk.read(todo.pop());
    if (!d) continue;
    const { m } = d, f = fieldsButGround(copy, m), get = (n) => f.get(n) ?? f.get(BigInt(n)), s = {};
    if (m.has(4)) s.slot = Number(m.get(4));
    for (const [n, k] of [[11, 'outline'], [12, 'solids'], [13, 'slots'], [16, 'line']]) if (Array.isArray(get(n))) s[k] = nums(get(n));
    if (s.line && get(17) !== undefined) s.width = Number(get(17));
    if (get(18) !== undefined) s.water = true;
    if (s.outline && get(19) !== undefined) { const p = plantsOf(get(19)); if (p) s.plants = p; }
    // the id it had in the file it came from, by which a page finds it too
    if (get(1) instanceof Uint8Array || typeof get(1) === 'string') s.origin = typeof get(1) === 'string' ? get(1) : Buffer.from(get(1)).toString();
    // In the building's frame, mm (sim `ground/scene.rs`): a room's doorways (22), [x, z, turn mdeg, width]; a floor's stairs
    // (21), [the level they lead to, width, [[x, z], ...]], and its own level (5)
    if (Array.isArray(get(22))) s.doors = get(22).filter((r) => Array.isArray(r) && r.length > 5).map((r) => nums(r.slice(2, 6)));
    if (plainKind(m.get(2)) === 'eden:floor') {
      if (get(5) !== undefined) s.level = Number(get(5));
      if (Array.isArray(get(21))) s.stairs = get(21).filter((r) => Array.isArray(r) && Array.isArray(r[6]) && r[6].length > 1).map((r) => nums([r[2], r[3], r[6]]));
    }
    if (get(23) !== undefined) s.scale = Number(get(23));
    out.set(idText(m.get(1)), s);
    todo.push(...childrenOf(copy, m, (h) => walk.read(h)?.m ?? null));
  }
  walk.done();
  return out;
}

/** How a page scatters plants over an outline, `{ density a m², apart m }`, from the node's field 19 (JSON, as its bytes, their `{ hex }` or its text); null for none. */
export function plantsOf(v) {
  try {
    const { density, minSpacing } = JSON.parse(typeof v === 'string' ? v : (v?.hex === undefined ? Buffer.from(v) : Buffer.from(v.hex, 'hex')).toString());
    return Number.isFinite(density) && Number.isFinite(minSpacing) ? { density, apart: minSpacing } : null;
  } catch { return null; }
}

/** What changed between two sets of rows: the names added, removed or changed in their own record, in name order. */
export function changedBetween(before, after) {
  const out = [];
  for (const [id, r] of after) if (before.get(id)?.own !== r.own) out.push({ id, name: r.name, ...(before.has(id) ? {} : { added: true }) });
  for (const [id, r] of before) if (!after.has(id)) out.push({ id, name: r.name, removed: true });
  return out.sort((a, b) => byName(a.name, b.name));
}
