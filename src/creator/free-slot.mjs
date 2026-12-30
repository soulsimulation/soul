// The first slot of a thing that admits another and has room for it (soulsimulation/soulsimulation#7503): what `place --in`
// without --at or --slot, `place --on` and a plan's `on` take.

import { recordOf } from './revisions.mjs';

const plainKind = (k) => String(k ?? '').replace(/@.*$/, '');
/** One kind, written with or without its namespace and pin. */
const sameKind = (a, b) => { const [x, y] = [plainKind(a), plainKind(b)]; return x === y || ((!x.includes(':') || !y.includes(':')) && x.split(':').pop() === y.split(':').pop()); };

/**
 * The parent's first slot that admits `kind` and has room for one more. `parentKind`: its revision where `describe` says one, for a creator's
 * own kind defined again can have other slots. `kinds` is describe's (or the copy's) kinds by name; `held` the
 * slots its children hold now, one for each child. How many a slot takes (a shelf six, a chest ten) only the kind's record says: `records`,
 * the home's by name, its slots in the order the world numbers them; without it, one. describe gives each slot as what it admits (`["thing"]`, kinds by name); a kind's
 * entry as `{admits, posture}`. Answers `{ slot }`, `{ tried }` (every slot, and why each was not taken) when it
 * has slots and none will do, or `{ none: true }` when the parent's kind is not known here or has no slots.
 */
export function freeSlot(kinds, parentKind, held, kind, records = {}) {
  const entry = recordOf(kinds ?? {}, parentKind);
  const slots = Object.entries(entry?.slots ?? {});
  if (!slots.length) return { none: true };
  const own = Object.values(recordOf(records ?? {}, parentKind)?.slots ?? {}), known = own.length === slots.length && slots.every(([n], i) => Number(n) === i + 1);
  const most = (n) => (known ? own[n - 1]?.most ?? 1 : 1), holds = [...(held ?? [])].map(Number), full = (n) => holds.filter((h) => h === n).length >= most(n);
  const takes = (s) => (Array.isArray(s) ? s.some((a) => a === 'thing' || sameKind(a, kind)) : s?.admits !== 'body' && !s?.posture);
  const tried = [];
  for (const [n, s] of slots) {
    if (!takes(s)) tried.push({ slot: Number(n), not: `admits ${Array.isArray(s) ? s.join(', ') || 'nothing' : s?.posture ? 'a body' : s?.admits}` });
    else if (full(Number(n))) tried.push({ slot: Number(n), not: most(Number(n)) > 1 ? `full (${most(Number(n))})` : 'held' });
    else return { slot: Number(n) };
  }
  return { tried };
}

/** The refusal when a parent's slots will not do: named, with each slot it tried. */
export function noFreeSlot(where, parentKind, tried) {
  return Object.assign(new Error(`${where} (${plainKind(parentKind)}) has no free slot for it: ${tried.map((t) => `${t.slot} ${t.not}`).join('; ')}`), { code: 'place.no-free-slot', tried });
}
