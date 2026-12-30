// Why a bus or a train, what a train pulls, or a stop stands where nothing goes (soulsimulation/soulsimulation#11250):
// the one reason, for whoever finds it, looks at it, would drive it or sits in it. The world writes it on the thing that
// runs the line (`aboard.mjs` `lineFault`); what is pulled and a stop say nothing themselves, so theirs is read from the
// thing that would pull them or call there. What pulls what, and what calls where, is what the kinds' entries say
// (`ride.line`: `hauls`, `calls_at`). Where the world says no reason, nothing is said.
import { callsOf, lineFault } from './aboard.mjs';
import { nameSaid } from '../soul/clean.mjs';
import { readableDetail } from '../daemon/refusal.mjs';

/** The world's reason for one that stands off its way with somebody in it or in between: it goes on by itself, every other only once a creator mends it. */
export const PASSES = 'line-off-its-way';
/** How near `standing` looks, metres; the most wagons and the most stops it names in one line, and the most lines. */
const NEAR_M = 30, NAMED = 2, LINES = 3;

const LINED = new WeakMap();
/** What `kinds` say of lines, kept per kinds object: each kind with a line of its own, `hauled` and `called` the kinds some line takes along or calls at. */
function linesOf(kinds) {
  let l = LINED.get(kinds);
  if (!l) {
    l = { own: new Map(), hauled: new Set(), called: new Set() };
    for (const [k, e] of Object.entries(kinds)) {
      const line = e?.ride?.line;
      if (!line) continue;
      l.own.set(k, line);
      for (const h of line.hauls ?? []) l.hauled.add(h);
      for (const c of line.calls_at ?? []) l.called.add(c);
    }
    LINED.set(kinds, l);
  }
  return l;
}
const far = (a, b) => (a.pos && b.pos ? Math.hypot(...a.pos.map((v, i) => v - b.pos[i])) : Infinity);
const idle = (r) => !callsOf(r) && !r.course;

/** Why `row`, which runs a line by its own entry, runs none now, in the world's words: `{ name, words }`; null while it runs, or the world says no reason. */
function ownReason(row, rows, kinds) {
  if (!row || !linesOf(kinds).own.has(row.entry ?? row.kind) || !idle(row)) return null;
  const fault = lineFault(row);
  return fault && { ...fault, words: readableDetail(fault.words, rows.values()) };
}

/** What does not go, and why: `{ pulled, why }` for a wagon, `{ stop, why }` for a stop, `{ why }` for what runs a line itself; `of` and `words`, the
 *  thing the world wrote a reason on and that reason, where it is one's. Null for what goes, and for any other thing. */
function reasonOf(row, rows, kinds) {
  if (!row || !kinds) return null;
  const { own, hauled, called } = linesOf(kinds), kind = row.entry ?? row.kind, mine = ownReason(row, rows, kinds);
  if (mine) return { why: mine.words, of: row, words: mine.words };
  const pulled = hauled.has(kind);
  if (own.has(kind) || !(pulled || called.has(kind)) || !idle(row)) return null;
  // what goes along the same ground, the nearest first, as the world reads it
  const by = [...rows.values()].filter((r) => r.parent === row.parent && own.get(r.entry ?? r.kind)?.[pulled ? 'hauls' : 'calls_at']?.includes(kind)).sort((a, b) => far(a, row) - far(b, row));
  if (pulled) {
    if (!by.length) return { pulled, why: 'nothing known here pulls it' };
    const why = ownReason(by[0], rows, kinds);
    return why && { pulled, of: by[0], words: why.words, why: `${nameSaid(by[0].name)} (${by[0].id}), the nearest that could pull it, runs none: ${why.words}` };
  }
  if (!by.length) return { stop: true, why: 'nothing known here calls at it' };
  // a stop some line calls at is in use, however many others stand
  if (by.some((r) => callsOf(r)?.calls.some((c) => c.stop === row.id))) return null;
  const first = by.find((r) => ownReason(r, rows, kinds)), words = first && ownReason(first, rows, kinds).words;
  if (first) return { stop: true, of: first, words, why: `${nameSaid(first.name)} (${first.id}) runs no line: ${words}` };
  return by.every(callsOf) ? { stop: true, why: 'no line that runs calls at it' } : null;
}
/** Why nothing goes with `row`, in one line of words for whoever reads of it; null for a thing that goes, or has nothing to do with a line. */
export function noLineOf(row, rows, kinds) {
  const r = reasonOf(row, rows, kinds);
  return r && `${r.stop ? 'nothing stops here now' : 'runs no line now'}: ${r.why}`;
}
/** Why the wagon `row` stands, for whoever sits in it (`aboard.mjs` `aboardOf`): it says nothing itself. Null for any other thing. */
export function pulledBy(row, rows, kinds) {
  const r = reasonOf(row, rows, kinds);
  return r?.pulled ? r.why : null;
}

/**
 * The lines for `look`: one for each reason the world wrote on a bus or a train, where that, a wagon it would pull or a stop
 * it would call at is within NEAR_M of this Soul, the nearest first: `line`, the reason and what else stands by it, and `short`, the reason alone. What was put
 * somewhere alone is left to `find` and `inspect`. `metres(row)`: how far a row is; `[]` with none.
 */
export function standing(rows, kinds, metres) {
  if (!metres) return [];
  const { own, hauled, called } = linesOf(kinds), by = new Map(), id = (r) => `${nameSaid(r.name)} (${r.id})`;
  const near = [...rows.values()].filter((r) => { const k = r.entry ?? r.kind; return own.has(k) || hauled.has(k) || called.has(k); })
    .map((r) => ({ r, m: metres(r) })).filter((x) => x.m <= NEAR_M).sort((a, b) => a.m - b.m);
  for (const { r } of near) {
    const why = reasonOf(r, rows, kinds);
    if (!why?.of) continue;
    if (!by.has(why.of.id)) by.set(why.of.id, { of: why.of, words: why.words, wagons: [], stops: [] });
    if (why.pulled || why.stop) by.get(why.of.id)[why.pulled ? 'wagons' : 'stops'].push(r);
  }
  const some = (l) => `${l.slice(0, NAMED).map(id).join(', ')}${l.length > NAMED ? ` and ${l.length - NAMED} more` : ''}`;
  return [...by.values()].slice(0, LINES).map(({ of, words, wagons, stops }) => {
    const so = [wagons.length ? `${some(wagons)} ${wagons.length > 1 ? 'stand' : 'stands'} too` : null, stops.length ? `nothing stops at ${some(stops)}` : null].filter(Boolean);
    const short = `${id(of)} runs no line now: ${words}`;
    return { short, line: so.length ? `${short}; so ${so.join(', and ')}` : short };
  });
}
