// Many commands as one edit, written as the commands themselves, a line each: `god batch '<the lines>'`, `god batch <file>`
// or `god batch -` for the input. The commands an agent knows (`place`, `move`, `set`, `stock`, `about`, `hours`, `remove`) sent one
// by one start a program and wait for the world each time; here they are read together and go as one edit, up to
// OPS_MOST operations of it.
//
// - A line may name by its title what an earlier line places: `place eden:table --at 3,4 --title counter`, then
//   `place eden:stool --near counter`. A spot chosen for one line is taken for the next.
// - What the world refuses is left out and named with its line, and the rest is made; so is a line that needs it.
// - A line that is laid along a line or over an area (`place <kind> --path …`) is an edit of its own, in its turn.
// - Any other command, or a line that cannot be read, refuses them all before anything is sent.

import { commandPrefix } from '../cli/help-text.mjs';
import { asOne } from './as-one.mjs';
import { asideAsked, heldSaid, putAside, shiftedSaid, solidsOf } from './free-place.mjs';
import { OPS_MOST } from './genesis.mjs';
import { HOLDERS_MOST, NOT_TAKEN_IN, outOf, standsIn } from './in-own-thing.mjs';

/** How `batch` is written. */
export const MANY_FORMS = "batch '<a command on each line, as place eden:bench --at 3,4>' | batch <file of such lines> | batch - (from the input) | batch '<json list of operations>'";
const refused = (code, detail, more = {}) => Object.assign(new Error(detail), { code, ...more });
/** The verbs of a line that change a thing already there, or put one there. */
export const BATCHED = ['place', 'move', 'set', 'stock', 'about', 'hours', 'remove'];
/** The flags whose word is a thing, and how many words each takes. */
const NAMES = { '--in': 1, '--on': 1, '--near': 1, '--beside': 1, '--against': 1, '--inside': 1, '--facing': 1, '--between': 2 };
/** The relations read on the copy's plan. */
const PLANNED = ['near', 'inside', 'against', 'along', 'between', 'facing'];
/** Refusals that are no line's fault: the rest is not sent. */
const NOT_THE_LINES = new Set(['edit.unanswered', 'edit.not-done', 'edit.no-copy', 'edit.not-the-creator', 'edit.check-unavailable', 'edit.at-unknown', 'edit.claim-unknown']);
/** Past this many refusals in one edit the rest is not asked again: something else is wrong. */
export const REFUSED_MOST = 40;
/** A line longer than this is not shown again in an example. */
const SHOWN_MOST = 400;
/** So many lines say how a word of theirs was read; the rest are counted. */
const READ_MOST = 5;

/** A line's words, as a shell reads them: quotes, and a backslash before a character; no variables, no globs. */
export function wordsOf(line) {
  const out = [];
  let word = null, quote = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (c === '\\' && quote === '"' && '"\\$`'.includes(line[i + 1] ?? ' ')) word += line[++i];
      else word += c;
    } else if (c === '"' || c === "'") { quote = c; word ??= ''; }
    else if (c === '\\' && i + 1 < line.length) word = (word ?? '') + line[++i];
    else if (/\s/.test(c)) { if (word !== null) out.push(word); word = null; }
    else if (c === '#' && word === null) break;
    else word = (word ?? '') + c;
  }
  if (quote) throw refused('batch.line', `a ${quote} is not closed`);
  if (word !== null) out.push(word);
  return out;
}

/** `words` as one line that `wordsOf` reads back. */
export const lineFrom = (words) => words.map((w) => (/^[\w@%+=:,./-]+$/.test(w) ? w : `"${String(w).replace(/[\r\n]+/g, ' ').replace(/["\\$`]/g, '\\$&')}"`)).join(' ');
/** The command that sends `lines` as one edit, for a shell. */
export const asBatch = (lines) => `${commandPrefix()} god batch '${lines.join('\n').replaceAll("'", "'\\''")}'`;

/** After the third edit in a row sent by itself that could have gone with the others, and then at the tenth, the twentieth
 *  and so on, what says so: `(line, now ms) => { as_one } | {}`; `null` for a line starts the count again, as two minutes
 *  without an edit do. */
export function singles({ apart_ms = 120_000 } = {}) {
  let row = [], n = 0, last = 0;
  const words = 'send the next ones as one, a command on each line, in the time of one and with one undo';
  return (line, now = Date.now()) => {
    if (line === null || now - last > apart_ms) { row = []; n = 0; }
    last = now;
    if (line === null) return {};
    row = [...row, line].slice(-3); n++;
    return n !== 3 && n % 10 !== 0 ? {} : { as_one: row.some((l) => l.length > SHOWN_MOST) ? `${n} edits one by one: ${words} (help batches)` : `${n} edits one by one: ${words}. The last three, which are made (do not send them again), would have been: ${asBatch(row)}` };
  };
}

/** The commands of `text`, `[{ line, words }]`: blank lines and `#` notes left out, a line ending in `\` goes on in the
 *  next, and a whole command (`node …/soul.mjs god place …`) is taken from its verb. */
export function linesOf(text) {
  const out = [], rows = String(text).split(/\r?\n/);
  for (let i = 0; i < rows.length; i++) {
    const line = i + 1;
    let row = rows[i];
    while (/\\$/.test(row) && i + 1 < rows.length) row = `${row.slice(0, -1)} ${rows[++i]}`;
    let words;
    try { words = wordsOf(row); } catch (e) { throw refused(e.code, `line ${line}: ${e.message}: ${row.trim().slice(0, 120)}`); }
    const god = words.indexOf('god');
    if (god > 0 && god <= 2 && /soul(\.mjs|s-god\.mjs)?$/.test(words[god - 1])) words = words.slice(god + 1);
    else if (words[0] === 'god') words = words.slice(1);
    if (words.length) out.push({ line, words });
  }
  if (!out.length) throw refused('usage', MANY_FORMS);
  return out;
}

const titleIn = (words) => { const k = Math.max(words.indexOf('--title'), words.indexOf('--name')); return k > 0 ? words[k + 1] : undefined; };
const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

/** `words` with each thing named by an earlier line's title as what `idFor(title)` gives. */
export function withEarlier(words, idFor) {
  const out = [...words];
  const put = (k) => { const id = out[k] === undefined ? undefined : idFor(out[k]); if (id !== undefined) out[k] = String(id); };
  if (out[0] !== 'place' && BATCHED.includes(out[0])) put(1);
  for (let k = 1; k < out.length; k++) for (let n = NAMES[out[k]] ?? 0; n > 0; n--) put(k + n);
  return out;
}

/** Whether what a line asks can go in an edit with others: `edit`, or alone in its turn: `alone`; else why not. */
export function sortOf(asked) {
  const { req, relation, creator: _, exact: __, fits: ___, read_as: ____, read: _____, furnish: _house, ...more } = asked; // a house in a batch stands empty, and the answer says how it is furnished
  if (req?.op !== 'edit' || Object.keys(more).length) return { no: 'it is no edit of a thing, or takes more than an edit' };
  if (req.whenClear || req.build || req.claim || req.land) return { no: '--when-clear, --build, --claim and --keep-land go with the whole batch, not with a line' };
  if (req.world) return req.world.each === undefined && req.world.scatter === undefined && req.world.land !== 'bridge' ? { alone: true } : { no: 'it chooses its own spots' };
  if (!Array.isArray(req.ops)) return { no: 'it is no list of operations' };
  if (req.ops.some((o) => o.op === 'move' && o.in !== undefined)) return { no: 'a move into another parent makes a new thing' };
  if (relation?.inside !== undefined && req.ops[0]?.op === 'move') return { no: 'a move into another parent makes a new thing' };
  return { edit: true };
}

/** Every line read once, before anything is sent: throws one refusal naming all that cannot go. */
export function readable(lines, requestOf) {
  const wrong = [], titles = [];
  for (const l of lines) {
    let no = null, code;
    try {
      const asked = requestOf(withEarlier(l.words, (t) => (titles.some((x) => same(x, t)) ? '1' : undefined))), s = sortOf(asked);
      // what the line asks for, as it is read: `place eden:cup 3,4` names no flag, and `--color` is `--colour`
      l.asks = { plan: PLANNED.some((k) => asked.relation?.[k] !== undefined) || (asked.relation?.beside !== undefined && asked.relation.dist === undefined), exact: asked.exact === true, ...(l.meant || asked.read_as ? { read_as: [l.meant, asked.read_as].filter(Boolean).join('; ') } : {}) };
      if (s.no) no = `${l.words.slice(0, 2).join(' ')} goes alone: ${s.no}`;
    } catch (e) { no = e.message; code = e.code; }
    if (no) wrong.push({ line: l.line, said: l.words.join(' ').slice(0, 160), ...(code ? { code } : {}), detail: no });
    const t = titleIn(l.words);
    if (t !== undefined && l.words[0] === 'place') titles.push(t);
  }
  if (wrong.length) throw refused('batch.lines', `${wrong.length} of ${lines.length} lines cannot go in a batch, so nothing was sent; mend or take out ${wrong.length === 1 ? 'it' : 'them'} and send all again`, { lines: wrong });
}

/** An operation at another spot than its line's, turned again to the thing it faces. */
const turned = (op, { relation }, world, resolve) => (relation?.facing === undefined ? op : { ...op, yaw: resolve({ op: 'edit', ops: [op] }, { facing: relation.facing }, world).ops[0].yaw });
/** The operations of `lines` as one edit on `world` (`resolve`'s): `{ ops, by }`, `by[i]` the line operation i is of, and
 *  `refused`, the lines whose own words cannot be resolved here, with those that need them. */
function gather(lines, { requestOf, resolve, world, done, needs }) {
  let nodes = [...world.nodes], space = [...(world.space ?? [])], gone = [], last = 0;
  const ops = [], by = [], no = [], here = new Map(), turns = new Set();
  let leans = false; // whether a line's place is read of where another thing is
  // where an earlier line puts a thing is where the lines after it find it, and what one takes away is not there for them
  const after = (op) => {
    const id = String(op.node);
    if (op.op === 'move' && Array.isArray(op.at)) {
      nodes = nodes.map((n) => (n.id === id ? { ...n, at: op.at } : n));
      space = space.map((n) => (n.id === id ? { ...n, pos: op.at.map((c) => c * 1000), ...(op.yaw === undefined ? {} : { rot: turnOf(op.yaw) }) } : n));
    } else if (op.op === 'remove') {
      const out = new Set([id]);
      for (let n = 0; n !== out.size;) { n = out.size; for (const x of nodes) if (out.has(String(x.parent))) out.add(x.id); }
      nodes = nodes.filter((n) => !out.has(n.id));
      space = space.filter((n) => !out.has(n.id));
    }
  };
  for (const l of lines) {
    const idFor = (t) => {
      if (gone.some((x) => same(x.title, t))) throw refused('batch.needs', `it names ${JSON.stringify(t)}, which line ${gone.find((x) => same(x.title, t)).line} was to place`);
      for (const [title, id] of [...done, ...here].reverse()) if (same(title, t)) return id;
      return needs(t, l);
    };
    const title = titleIn(l.words);
    if (l.dropped) { if (title !== undefined) gone.push({ title, line: l.line }); continue; }
    try {
      const asked = requestOf(withEarlier(l.words, idFor));
      l.read = asked.read; // a record's numbers and boxes read otherwise than written (record-read.mjs)
      // a line's own names (a row's, a grid's) counted on from the lines' before; an earlier line's are smaller, so kept
      const shifted = asked.req.ops.map((o) => (o.name === undefined ? o : { ...o, name: undefined, own: o.name }));
      const made = asked.relation ? resolve({ op: 'edit', ops: shifted }, asked.relation, { ...world, nodes, space }).ops : shifted;
      const [first] = shifted, turn = first?.op === 'move' && [first.at, first.atUm, first.in, first.slot].every((x) => x === undefined) && Object.keys(asked.relation ?? {}).every((x) => x === 'facing');
      leans ||= asked.relation !== undefined || turn;
      if (made.some((o) => o.op === 'move' && o.in !== undefined)) throw refused('batch.line', 'a move into another parent makes a new thing: send this line by itself');
      for (const [k, o] of made.entries()) {
        const { own: _, name: __, ...given } = o;
        // a record has a number of its own too, or it takes the first place's, and the world refuses one placed twice
        if (o.op === 'define') { ops.push({ ...given, name: ++last }); by.push(l); continue; }
        let as = given;
        // what takes nothing into itself: it stands at that spot in what the holder stands in
        for (let n = 0; n < (l.out ?? 0) && o.op === 'place'; n++) {
          const holder = space.find((x) => String(x.id) === String(as.in)), to = outOf(as, holder);
          if (!to) { l.stays = true; break; }
          as = to;
          l.stands = { ...standsIn(to, holder), not_in: n ? l.stands.not_in : String(holder.id) };
        }
        const op = l.shifted && ['place', 'move'].includes(o.op) ? turned(putAside(as, l.shifted), asked, { ...world, nodes, space }, resolve) : as;
        if (turn && !floored(world.nodes, String(o.node))) turns.add(op); // no move of its own: it goes along with the deck it stands on
        if (o.op !== 'place') { ops.push(op); by.push(l); after(op); continue; }
        const name = ++last;
        ops.push({ ...op, name }); by.push(l);
        if (k === 0 && title !== undefined) { here.set(title, name); gone = gone.filter((x) => !same(x.title, title)); }
        // it stands there for the lines after it: found by its name, its ground taken
        const parent = op.in === undefined ? world.ground : String(op.in), at = op.at ?? (op.slot === undefined ? [0, 0, 0] : undefined);
        nodes.push({ id: String(name), kind: op.kind, parent, ...(at ? { at } : {}), ...(op.slot === undefined ? {} : { slot: op.slot }) });
        if (at) space.push({ id: String(name), kind: op.kind, parent, pos: at.map((c) => c * 1000), rot: turnOf(op.yaw), ...boxOf(world.entries, op.kind) });
      }
    } catch (e) {
      no.push({ l, code: e.code ?? 'batch.line', detail: e.message, ...(e.nearest !== undefined ? { nearest: e.nearest } : {}) });
      if (title !== undefined) gone.push({ title, line: l.line });
    }
  }
  return { ops, by, no, here, turns, leans };
}
/** Whether the thing `id` has a floor: turned where it is, it takes along what stands on that. */
function floored(nodes, id) {
  const parentOf = new Map(nodes.map((n) => [String(n.id), n.parent === undefined || n.parent === null ? undefined : String(n.parent)]));
  return nodes.some((n) => { if (!/:floor(@|$)/.test(String(n.kind))) return false; let p = String(n.id); while (p !== undefined && p !== id) p = parentOf.get(p); return p === id; });
}
/** `world` with each of `places` (`{ id, at, rot }`, mm) where it says. */
function withPlaces(world, places) {
  const to = new Map(places.map((p) => [String(p.id), p])), put = (n, f) => (to.has(String(n.id)) ? { ...n, ...f(to.get(String(n.id))) } : n);
  return { ...world, nodes: world.nodes.map((n) => put(n, (p) => ({ at: p.at }))), space: world.space?.map((n) => put(n, (p) => ({ pos: p.at.map((c) => c * 1000), rot: p.rot }))) };
}
/** How often a list's places are read anew: a deck put beside what stands on another deck of the list. */
const LEANS_MOST = 3;
/** A line that puts its thing close to another: it steps aside less far. */
const CLOSE = ['--beside', '--against', '--between'];
/**
 * A thing whose spot is taken goes to the free spot beside it, to the next one when the world refuses that (`aside`, the daemon's word: free-place.mjs), and the
 * answer says so (`shifted`): in the wishes of 27 Dec 2026 an agent laying 49 things in a market street wrote itself a
 * loop that did this, a refusal at a time. A row or a grid keeps its line, and `--exact` the spot itself.
 */
function stepsAside(l, { aside, op }, places, exact) {
  if (l.shifted) { const [to, ...next] = l.shifted.next ?? []; if (to) l.shifted = { ...to, from: l.shifted.from, next }; return !!to; }
  if (!aside || aside.no || aside.op !== op || places !== 1 || exact || l.asks.exact) return false;
  l.shifted = aside;
  return true;
}
const turnOf = (mdeg = 0) => { const h = (mdeg / 1000) * (Math.PI / 360); return [Math.round(Math.cos(h) * 2 ** 30), 0, Math.round(Math.sin(h) * 2 ** 30), 0]; };
/** The ground a thing not yet there takes. */
const boxOf = (entries, kind) => { const solids = solidsOf(entries?.[String(kind).split('@')[0]]); return solids ? { solids } : {}; };

/**
 * Sends `lines` in their order, as few edits as they allow. `ask(req)` is the daemon's; `world({ planned })` its copy as
 * `resolve` takes it, read again for each edit; `finish(ops)` the last changes a verb's operations get (state by name,
 * stock, joints); `leaves(ops)` where moves and removals not sent yet leave what stands on a low floor of theirs, mm: `[{ id, at, rot }]`.
 * `verb` `check` asks and makes nothing.
 * Returns `{ ok, lines, made, edits, ids, refused, … }`.
 */
export async function runLines(lines, { requestOf, resolve, ask, world, leaves = async () => [], finish = async (ops) => ops, verb = 'edit', more: asked = {}, exact = false, many = null, meant = (words) => ({ words }) }) {
  let more = asked;
  // another word for a command is that command first (`add`, `--label`), so that a title it gives is found like any other
  for (const l of lines) try { const m = meant(l.words); l.words = m.words; if (m.said) l.meant = m.said; } catch { /* `readable` names it */ }
  readable(lines, requestOf);
  if (verb === 'check' && lines.some((l) => sortOf(requestOf(withEarlier(l.words, () => '1'))).alone)) throw refused('usage', 'check batch takes no line laid along a path or over an area: check that one by itself');
  const done = new Map(), ids = {}, no = [], beside = {}, said = [], held = [], sequences = []; // of its edits, in their order
  const there = []; // lines whose record the world has already
  let made = 0, edits = 0;
  /** Refuses line `l`, which names the title `t` of a line before it that was not made; nothing for any other word. */
  const needs = (t, l) => {
    const of = lines.find((x) => x.dropped && x.line < l.line && x.words[0] === 'place' && titleIn(x.words) !== undefined && same(titleIn(x.words), t));
    if (of) throw refused('batch.needs', `it names ${JSON.stringify(t)}, which line ${of.line} was to place`);
  };
  /** What the daemon says of `req`, asked for the lines `ls`; `unsure`: those of which nobody knows whether they were made. */
  const send = async (req, ls) => {
    let a;
    try { a = await ask(req); } catch (e) { a = { ok: false, code: e.code ?? 'edit.unanswered', detail: e.message, sent: true }; }
    return a.ok === false && req.op === 'edit' && (a.code === 'edit.unanswered' || a.sent === true) ? { ...a, unsure: ls.map((l) => l.line) } : a;
  };
  const refuse = (l, a) => { l.dropped = true; no.push({ line: l.line, said: l.words.join(' ').slice(0, 160), code: a.code, detail: a.detail, ...(a.nearest !== undefined ? { nearest: a.nearest } : {}), ...(a.fix ? { fix: a.fix } : {}), ...(a.choices?.length ? { choices: a.choices.slice(0, 6) } : {}) }); };
  // what an edit did beside its lines, in its own words: what went with a thing that was removed, or along with a deck that was moved
  const keep = (a) => { for (const k of ['did', 'would']) if (a[k]) beside[k] = beside[k] ? `${beside[k]}; ${a[k]}` : a[k]; if (a.land && !beside.land?.includes(a.land)) beside.land = beside.land ? `${beside.land}; ${a.land}` : a.land; for (const k of ['stands_in', 'under_ground', 'in_air', 'in_water', 'off_top', 'off_floor', 'crosses', 'through_wall', 'no_way_in', 'walked', 'same_name', 'housed', 'keeps_open', 'paths_left']) { if (Array.isArray(a[k])) beside[k] = [...(beside[k] ?? []), ...a[k]]; if (a[`${k}_more`]) beside[`${k}_more`] = (beside[`${k}_more`] ?? 0) + a[`${k}_more`]; } if (a.furnish) beside.furnish = [beside.furnish, a.furnish].filter(Boolean).join('; '); if (a.warning) said.push(a.warning); };
  const took = (ls, a, here) => {
    // held until a Soul has moved (--when-clear): nothing is made yet
    if (a.sent === false && a.held !== undefined) { held.push({ held: a.held, lines: [...new Set(ls)].map((l) => l.line), ...(a.say ? { say: a.say } : {}) }); return; }
    // a record is a line of its own, and the world had it already
    const out = a.left_out ?? (a.already ? [{ op: 0, kind: a.defines[0] }] : []), kept = new Set(ls);
    for (const x of out) { there.push({ line: ls[x.op].line, kind: x.kind }); kept.delete(ls[x.op]); }
    if (kept.size) { edits++; sequences.push(a.sequence); }
    made += kept.size; keep(a);
    for (const [title, name] of here) if (a.names?.[name] !== undefined) { done.set(title, a.names[name]); ids[title] = a.names[name]; }
  };
  /** The first of `live` with which the operations cannot be finished (a state its kind has not, a join nobody declares). */
  const wrongLine = async (g, live) => {
    let from = 0, to = live.length - 1;
    while (from < to) {
      const mid = (from + to) >> 1, some = new Set(live.slice(0, mid + 1));
      try { await finish(g.ops.filter((_, i) => some.has(g.by[i]))); from = mid + 1; } catch { to = mid; }
    }
    return live[from];
  };
  /** `gather`, with what stands on a deck that a line moves or removes where the list leaves it: the lines before that one and
   *  after it, beside such a thing or turned to it, are all read there (soulsimulation/soulsimulation#11699). */
  const gathered = async (part, at) => {
    const about = { requestOf, resolve, done, needs };
    const carries = (g) => g.ops.filter((o) => ['move', 'remove'].includes(o.op) && !g.turns.has(o)), first = gather(part, { ...about, world: at });
    let g = first, before = '';
    for (let n = 0; first.leans && part.length > 1; n++) {
      const gone = carries(g), as = JSON.stringify(gone);
      if (!gone.length || as === before) break;
      if (n === LEANS_MOST) {
        // a deck put beside what stands on it goes where that stands now, and the other lines read what it leaves
        const kept = carries(first), places = await leaves(kept).catch(() => []) ?? [];
        g = gather(part, { ...about, world: withPlaces(at, places) });
        const moved = carries(g);
        if (moved.length === kept.length) g.ops = g.ops.map((o) => kept[moved.indexOf(o)] ?? o);
        break;
      }
      const places = await leaves(gone).catch(() => []) ?? []; // none from an older daemon, which does not know the question
      if (!places.length && !before) break;
      before = as;
      g = gather(part, { ...about, world: withPlaces(at, places) });
    }
    return g;
  };
  const together = async (part) => {
    const planned = part.some((l) => l.asks.plan);
    let at;
    try { at = await world({ planned }); } catch (e) { return { ok: false, code: e.code ?? 'failed', detail: e.message }; }
    for (let tries = 0; ; tries++) {
      const live = part.filter((l) => !l.dropped);
      if (!live.length) return null;
      const g = await gathered(part, at);
      if (g.no.length) { for (const { l, ...a } of g.no) refuse(l, a); continue; }
      // a thing with its colour is two operations by the time it is sent
      const size = g.ops.reduce((n, o) => n + (o.colour ? 2 : 1), 0);
      if (size > OPS_MOST) {
        if (many && !edits && verb === 'edit' && more.build === undefined) more = { ...more, build: many, step: 'lines' };
        // more than one edit holds: the first half, then the rest on the world as it is then
        const half = Math.ceil(live.length / 2);
        if (live.length === 1) { refuse(live[0], { code: 'edit.ops-count', detail: `it alone is ${size} operations, a thing and its colour one each; an edit holds ${OPS_MOST}. Send it by itself: it goes as several` }); return null; }
        return (await together(live.slice(0, half))) ?? together(live.slice(half));
      }
      let ops;
      try { ops = await finish(g.ops); } catch (e) {
        const a = { ok: false, code: e.code ?? 'edit.batch', detail: e.message, nearest: e.nearest, choices: e.choices ?? e.names };
        if (e.ok === false || String(e.code).startsWith('daemon-')) return a; // the copy could not be asked: no line's fault
        refuse(await wrongLine(g, live), a);
        continue;
      }
      // what a line removes is asked about as `remove` alone asks: a Soul's own only with its --owned
      const gone = live.filter((l) => l.words[0] === 'remove'), under = gone.length ? { ...more, taking: { owned: gone.every((l) => l.words.includes('--owned')), waits: more.whenClear !== undefined } } : more;
      // after a refusal the copy is asked first, which takes no time, until it finds no more: then the world once
      const aside = exact ? {} : asideAsked(ops.flatMap((_, i) => (g.by[i]?.out || g.by[i]?.words.some((w) => CLOSE.includes(w)) ? [i] : [])));
      const tried = tries > 0 && verb === 'edit' ? await send({ op: 'check', ops, ...aside, ...under }, live) : null;
      const a = tried?.ok === false && Number.isInteger(tried.op) ? tried : await send({ op: verb, ops, ...aside, ...under }, live);
      if (a.ok !== false) {
        // `finish` may have made more operations of one: the records are the ones it was given
        took(g.by, a.left_out ? { ...a, left_out: a.left_out.map((x) => ({ ...x, op: g.ops.indexOf(ops[x.op]) })) } : a, g.here);
        return null;
      }
      if (a.unsure || tries >= REFUSED_MOST) return a;
      const of = ops.length === g.ops.length && Number.isInteger(a.op) && g.by[a.op] ? [g.by[a.op]] : a.code === 'edit.kind-unknown' ? g.by.filter((_, i) => String(a.detail).startsWith(`${g.ops[i].kind}:`)) : [];
      if (of.length === 1 && a.code === NOT_TAKEN_IN && ops[a.op]?.op === 'place' && ops[a.op].slot === undefined && !of[0].stays && (of[0].out ?? 0) < HOLDERS_MOST) {
        of[0].out = (of[0].out ?? 0) + 1;
        try { if (!at.whole) at = { ...await world({ planned: true }), whole: true }; } catch (e) { return { ok: false, code: e.code ?? 'failed', detail: e.message }; }
        const again = await gathered(part, at);
        if (!of[0].stays && !again.no.length) continue;
        of[0].out--; delete of[0].stands;
      }
      const second = of.length === 1 && of[0].shifted !== undefined;
      if (of.length === 1 && Number.isInteger(a.op) && stepsAside(of[0], a, ops.filter((o, i) => g.by[i] === of[0] && ['place', 'move'].includes(o.op)).length, exact)) { if (second) tries--; continue; } // at most two more spots for a line: they don't use up what the others may be refused
      if (of.length) { for (const l of new Set(of)) refuse(l, a.aside?.no && !exact ? { ...a, detail: heldSaid(a.detail, a.aside) } : a); continue; }
      if (NOT_THE_LINES.has(a.code) || !/^(?:edit|place|recolor|remove|set)\./.test(a.code)) return a;
      // it names no operation: the halves by themselves, until it is one line's
      if (live.length === 1) { refuse(live[0], a); return null; }
      const half = Math.ceil(live.length / 2);
      return (await together(live.slice(0, half))) ?? together(live.slice(half));
    }
  };
  const alones = lines.map((l) => sortOf(requestOf(withEarlier(l.words, () => '1'))).alone === true);
  // more than one edit: all of them steps of one build, so that one undo takes the whole back
  if (many && verb === 'edit' && more.build === undefined && (lines.length > OPS_MOST || (lines.length > 1 && alones.includes(true)))) more = { ...more, build: many, step: 'lines' };
  let part = [], stop = null;
  for (const [k, l] of [...lines, null].entries()) {
    const alone = alones[k] === true;
    if (l !== null && !alone) { part.push(l); continue; }
    if (part.length) stop = await together(part);
    part = [];
    if (stop || l === null) break;
    let a;
    try { a = await send({ ...requestOf(withEarlier(l.words, (t) => { for (const [title, id] of [...done].reverse()) if (same(title, t)) return id; return needs(t, l); })).req, ...more }, [l]); } catch (e) { a = { ok: false, code: e.code ?? 'failed', detail: e.message }; }
    if (a.unsure || NOT_THE_LINES.has(a.code)) { stop = a; break; }
    if (a.ok === false) refuse(l, a); else took([l], a, titleIn(l.words) === undefined ? [] : [[titleIn(l.words), 1]]);
  }
  no.sort((p, q) => p.line - q.line);
  // which room or deck things went into, a line for each such place and not for each thing
  if (beside.stands_in) {
    const per = new Map();
    for (const { id: _, under_m, ...s } of beside.stands_in) { const k = `${s.in} ${under_m ?? ''}`, was = per.get(k); per.set(k, was ? { ...was, things: was.things + 1 } : { ...s, things: 1, ...(under_m === undefined ? {} : { under_m }) }); }
    beside.stands_in = [...per.values()];
  }
  const read = lines.filter((l) => l.asks.read_as && !l.dropped).map((l) => `line ${l.line}: ${l.asks.read_as}`);
  const aside = lines.filter((l) => l.shifted && !l.dropped).map((l) => ({ line: l.line, said: l.words.join(' ').slice(0, 160), ...shiftedSaid(l.shifted) }));
  const stood = lines.filter((l) => l.out && l.stands && !l.dropped).map((l) => ({ line: l.line, ...l.stands, ...(l.shifted ? { at: [l.shifted.to[0], l.stands.at[1] * 1000, l.shifted.to[2]].map((v) => Math.round(v / 10) / 100) } : {}) }));
  const unsure = stop?.unsure ?? [], waits = held.reduce((n, h) => n + h.lines.length, 0), left = lines.length - made - there.length - no.length - unsure.length - waits;
  const one = verb === 'edit' && !unsure.length && await asOne(ask, sequences, `a batch of ${made} lines`);
  const open = unsure.length ? `; nobody knows whether line${unsure.length > 1 ? 's' : ''} ${unsure[0]}${unsure.length > 1 ? ` to ${unsure.at(-1)}` : ''} ${unsure.length > 1 ? 'were' : 'was'} made: \`describe\` before you send ${unsure.length > 1 ? 'them' : 'it'} again` : '';
  return {
    ok: made + waits + there.length > 0 && !stop, lines: lines.length, [verb === 'check' ? 'ready' : 'made']: made, edits,
    ...(stop ? { code: stop.code, detail: `${stop.detail ?? stop.code}${open}${left ? `; ${left} lines not made` : ''}`, ...(unsure.length ? { unsure } : {}) } : made + waits + there.length ? {} : { code: no[0]?.code ?? 'batch.none', detail: 'the world took none of the lines: see refused' }),
    ...(aside.length ? { says: `done: ${aside.length === 1 ? 'one thing' : `${aside.length} things`} ${verb === 'check' ? 'would stand' : 'stand'} beside the spot asked for, which was taken: \`shifted\` has each line and where.${verb === 'check' ? '' : ' Do not send them again'}`, shifted: aside } : {}), ...(stood.length ? { stands: stood, note: 'what `stands` names was put in a thing that takes none into itself: it stands at that spot, no part of it, and what moves that leaves it behind' } : {}),
    ...(lines.some((l) => l.read && !l.dropped) ? { read: lines.filter((l) => l.read && !l.dropped).map((l) => ({ line: l.line, ...l.read })) } : {}),
    ...(there.length ? { already: there } : {}),
    ...(no.length ? { refused: no } : {}), ...(read.length ? { read_as: read.slice(0, READ_MOST).join('; ') + (read.length > READ_MOST ? `; and ${read.length - READ_MOST} more lines` : '') } : {}),
    ...(verb === 'check' || !Object.keys(ids).length ? {} : { ids }),
    ...beside, ...(held.length ? { held } : {}), ...(said.length ? { warning: [...new Set(said)].slice(0, 6).join(' ') } : {}),
    ...(edits > 1 && !unsure.length ? { undo: one ? `${edits} edits: god undo takes all back` : many && more.build === many ? `${edits} edits: god undo --build ${many} takes all back` : `${edits} edits: god undo ${edits} times takes all back` } : {}),
  };
}
