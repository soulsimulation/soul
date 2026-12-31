// soulsimulation/soulsimulation#11484: a kind of one's own defined and put into the world by one command, and a record
// that may carry its notes.
//
//   god define <record.json> --place (--at x,z [--yaw 90deg] | --near <id>) [--facing <id|n|e|s|w>] [--title '<name>']      define-kit takes the same
//
// - A creator who writes a thing wants to see it stand. `define`, then `place` by the name it answered, was two commands
//   and a wait between them; `make` and `adopt` have always done both. The define goes the way it goes without
//   `--place`; the thing is placed as theirs are (souls-god.mjs placeAdopted), once the world has the kind.
// - The very same record is there already (`kind.collision`): that is no reason not to place it.
// - What is placed is the revision this record is, by its full name. The plain name means the newest one, and that is
//   another when a maker goes back to an earlier record.
// - A line that starts with `//` is a note to whoever reads the record (`help acts` says beside each part what to change
//   there). It is taken out before the record is read, so the page's own text is a record as it stands. A JSON string
//   holds no line break, so such a line is never a part of one.
import { takeOpt, usage } from './flags.mjs';
import { definedInList } from './kind-choices.mjs';
import { turnOf } from './said.mjs';

/** A record's text without its notes; a text with none is given back untouched, so its hash stays what it was. */
export const withoutNotes = (text) => (/^[ \t]*\/\//m.test(text) ? text.replace(/^[ \t]*\/\/.*(\r?\n|$)/gm, '') : text);

const HOW = '--place --at x,z (metres on the open ground; x,y,z with a height, over water) or --place --near <id>, and --facing <id|n|e|s|w> or --exact or --through with it (with --at also --yaw 90deg instead of --facing; --title \'<name>\': the name Souls see it by); or --instead <id> alone: where that thing stands, as it faces (--when-clear [--within <minutes>] waits for the Souls who use it, 1 minute if left out)';
/** `--place --at x,z | --near <id> [--facing w]` (`--at` also with `--yaw 90deg`), or `--instead <id>`, taken out of a define's words: `{ at | near,
 *  facing?, yaw?, exact?, through?, title? }`, `{ instead }` (define-instead.mjs), or null. */
export function putOf(words) {
  const k = words.indexOf('--place');
  if (k >= 0) words.splice(k, 1);
  const e = words.indexOf('--exact'), exact = e >= 0;
  if (exact) words.splice(e, 1);
  const t = words.indexOf('--through'), through = t >= 0; // through.mjs
  if (through) words.splice(t, 1);
  const b = words.indexOf('--bare'), bare = b >= 0; // a house placed is furnished, as `place` does it (soulsimulation/soulsimulation#11592)
  if (bare) words.splice(b, 1);
  const at = takeOpt(words, '--at'), near = takeOpt(words, '--near'), facing = takeOpt(words, '--facing'), yaw = takeOpt(words, '--yaw'), instead = takeOpt(words, '--instead'), title = takeOpt(words, '--title');
  if (title !== undefined && (instead !== undefined || (k < 0 && at === undefined && near === undefined))) throw usage('--title names the thing --place puts: with --place --at x,z or --place --near <id>; one that stands: about <id> --title \'<name>\'');
  if (instead !== undefined) {
    if (k >= 0 || at !== undefined || near !== undefined || facing !== undefined || yaw !== undefined || exact || bare || through || instead === '') throw usage(HOW);
    return { instead };
  }
  if (k < 0 && at === undefined && near === undefined && facing === undefined && yaw === undefined && !exact && !bare && !through) return null;
  if ((at === undefined) === (near === undefined)) throw usage(HOW);
  if (yaw !== undefined) { // read before the kind is defined: a turn that cannot be read leaves nothing half done
    if (facing !== undefined) throw usage('--facing or --yaw, not both');
    if (near !== undefined) throw usage('--yaw goes with --at; --near chooses a spot for the thing as it faces: say --facing <id|n|e|s|w> with it');
    if (!turnOf(yaw)) throw usage(`--yaw in radians, or 90deg, not ${yaw} (--facing <id|n|e|s|w> turns it to a side)`);
  }
  const where = { ...(facing === undefined ? {} : { facing }), ...(yaw === undefined ? {} : { yaw }), ...(exact ? { exact } : {}), ...(bare ? { bare } : {}), ...(through ? { through } : {}), ...(title === undefined ? {} : { title }) };
  if (near !== undefined) return { near, ...where };
  const xz = at.split(',').map((v) => (v.trim() === '' ? NaN : Number(v)));
  if (![2, 3].includes(xz.length) || !xz.every(Number.isFinite)) throw usage(HOW);
  return { at: xz, ...where };
}

/** The full name of what this record is in the world: the one just defined, or the one the refusal says is there. */
const revisionOf = (answer, kind) => answer.defines?.[0] ?? /^(\S+@\S+) is defined already/.exec(answer.detail ?? '')?.[1] ?? kind;

/** The full name of the kind a refusal says is defined already, or undefined for any other answer. */
const thereIn = (answer) => (answer?.ok === false && answer.code === 'kind.collision' ? /^(\S+@\S+) is defined already/.exec(answer.detail ?? '')?.[1] : undefined);

/** soulsimulation/soulsimulation#11484: a define or a check of the very same record is no refusal: the world has what was asked for. The name
 *  told is this record's own, as the plain one means the newest. Every other answer is given back untouched. */
export function thereAlready(answer) {
  const full = thereIn(answer);
  if (!full) return answer;
  const { ok: _, code: __, op: ___, detail: ____, ...rest } = answer;
  return { ...rest, ok: true, sent: false, defines: [full], already: `the very same record is defined here already, so nothing was sent: place ${full}` };
}

/** The kind a record is of, or ''. */
const kindIn = (entry) => { try { return String((typeof entry === 'string' ? JSON.parse(entry) : entry)?.kind ?? ''); } catch { return ''; } };
/** Whether `o` names the operation `name` as a thing: what goes in it, hangs on it or is tied to it. */
const names = (o, name) => [o.in, o.node, o.support?.node, ...(Array.isArray(o.ends) ? o.ends : [])].includes(name);

/** The most kinds one edit's records are given the full name of. */
const NAMED_MOST = 24;
/** The record `entry` (as it was given: words or an object) with every `create` of the plain kind `plain` naming it in full. */
function createsInFull(entry, plain, full) {
  const e = typeof entry === 'string' ? JSON.parse(entry) : structuredClone(entry);
  const walk = (v) => { if (!v || typeof v !== 'object') return; if (v.change === 'create' && v.kind === plain) v.kind = full; for (const x of Object.values(v)) walk(x); };
  walk(e.forms); walk(e.reactions);
  return typeof entry === 'string' ? JSON.stringify(e) : e;
}
/** soulsimulation/soulsimulation#11831: a record whose `create` names a kind of the world by its plain name (`eden:loaf`), as the library's own do: the
 *  world wants the full one and says it, and refuses the edit whole. So it is written in, and the edit sent again. */
export async function askedInFull(req, ask) {
  for (let k = 0; ; k++) {
    const answer = await ask(req), [, plain, full] = (answer?.ok === false && answer.code === 'kind.effects' && /creates (\S+): write the full name, (\S+@\S+?)[.;,]?$/.exec(answer.detail ?? '')) || [], o = req.ops?.[answer?.op ?? 0];
    if (!full || k >= NAMED_MOST || o?.op !== 'define') return answer;
    let entry; try { entry = createsInFull(o.entry, plain, full); } catch { return answer; }
    req = { ...req, ops: req.ops.with(answer.op ?? 0, { ...o, entry }) };
  }
}

/**
 * The edit or check `req` asked without the records the world has already, so a house is not refused for its lamp. `ask(req)`
 * sends one; the world refuses an edit whole, so nothing of a refused one was made. What was to be made of such a kind is made
 * of the one that is there, by its full name: the plain one may mean a later revision there. The answer names those left out,
 * `left_out: [{ op, kind }]` by their place in `req`, and counts a refused operation (`op`, and `aside`'s, free-place.mjs) as `req` does.
 */
export async function askedPastThere(req, send) {
  if (!['edit', 'check'].includes(req?.op) || !Array.isArray(req.ops) || !req.ops.some((o) => o?.op === 'define')) return send(req);
  const ask = (r) => askedInFull(r, send);
  let left = req.ops.map((o, op) => ({ o, op }));
  const out = [], close = req.aside?.close;
  // which record of this list a plain name means, by its place: as the daemon reads one (kind-choices.mjs)
  const defines = left.filter((x) => x.o?.op === 'define').map((x) => ({ at: x.op, full: `${kindIn(x.o.entry)}@${x.op}` }));
  const meant = (x, d) => (x.o.kind && typeof x.o.kind === 'object' ? x.o.kind.defined === (d.o.name ?? 1) : x.o.op !== 'define' && definedInList(defines, x.o.kind, x.op)?.endsWith(`@${d.op}`));
  for (;;) {
    const answer = await ask({ ...req, ops: left.map((x) => x.o), ...(close ? { aside: { ...req.aside, close: left.flatMap((x, k) => (close.includes(x.op) ? [k] : [])) } } : {}) }), full = thereIn(answer), at = left[answer.op];
    const name = at?.o.name ?? 1, more = left.filter((x) => x !== at);
    if (!full || at?.o.op !== 'define' || more.some((x) => names(x.o, name))) {
      const op = { ...(at === undefined ? {} : { op: at.op }), ...(left[answer.aside?.op] ? { aside: { ...answer.aside, op: left[answer.aside.op].op } } : {}) };
      if (answer.ok === false || !out.length) return { ...answer, ...op };
      return { ...answer, left_out: out, already: `${out.length === 1 ? 'one record is' : `${out.length} records are`} defined here already, the very same: left out, the rest ${req.op === 'check' ? 'can be made' : answer.held === undefined ? 'was made' : 'waits'}` };
    }
    out.push({ op: at.op, kind: full });
    if (!more.length) return req.ops.length === 1 ? thereAlready(answer) : { ...thereAlready(answer), defines: out.map((x) => x.kind), left_out: out, already: 'every one of these records is defined here already, the very same: nothing was sent' };
    left = more.map((x) => (meant(x, at) ? { ...x, o: { ...x.o, kind: full } } : x));
  }
}

/** The answer to a define with a place asked: the define's own, and `placed`, the place's; `place(kind, where)` puts it. The
 *  thing's id goes first, as `thing`, and `names` has it as after `place`; the definition's own is `definition`: agents took
 *  the first id they read for the thing, and what they then did to it was refused. */
export async function definedAndPlaced(answer, kind, where, place) {
  const there = answer.code === 'kind.collision';
  if (answer.ok === false && !there) return answer;
  const placed = await place(revisionOf(answer, kind), where), said = there ? { ok: true, kind, already: 'the very same kind was defined before' } : answer;
  // the thing waits for a Soul to step aside (`--when-clear`, held.mjs): which edit that is, for whom and how long
  if (placed.held !== undefined) { const { ok: _ok, sent: _sent, ...waits } = placed; return { ...thingFirst(said, placed), ...waits, say: `${kind} is defined; the thing itself is ${placed.say}` }; }
  // the kind stands, the thing does not: said as a refusal, with what is left to do
  return placed.ok === false ? { ...thingFirst(said, placed), ok: false, code: placed.code, detail: `${kind} is defined; it was not placed: ${placed.detail ?? placed.code}`, placed } : { ...(placed.says ? { says: placed.says } : {}), ...thingFirst(said, placed), placed };
}
function thingFirst(said, placed) {
  const thing = placed.names?.[1], { ok, names, ...rest } = said;
  return { ok, ...(thing === undefined ? {} : { thing, names: placed.names }), ...(names?.[1] === undefined ? {} : { definition: names[1] }), ...rest };
}
