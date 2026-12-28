// The first slot of a thing that admits another and nothing holds (soulsimulation/soulsimulation#7503): what `place --in`
// without --at or --slot, `place --on` and a plan's `on` take.

import { recordOf } from './revisions.mjs';

const plainKind = (k) => String(k ?? '').replace(/@.*$/, '');
/** One kind, written with or without its namespace and pin. */
const sameKind = (a, b) => { const [x, y] = [plainKind(a), plainKind(b)]; return x === y || ((!x.includes(':') || !y.includes(':')) && x.split(':').pop() === y.split(':').pop()); };

/**
 * The parent's first free slot that admits `kind`. `parentKind`: its revision where `describe` says one, for a creator's
 * own kind defined again can have other slots. `kinds` is describe's (or the copy's) kinds by name; `held` the
 * slots its children hold now. describe gives each slot as what it admits (`["thing"]`, kinds by name); a kind's
 * entry as `{admits, posture}`. Answers `{ slot }`, `{ tried }` (every slot, and why each was not taken) when it
 * has slots and none will do, or `{ none: true }` when the parent's kind is not known here or has no slots.
 */
export function freeSlot(kinds, parentKind, held, kind) {
  const entry = recordOf(kinds ?? {}, parentKind);
  const slots = Object.entries(entry?.slots ?? {});
  if (!slots.length) return { none: true };
  const holds = new Set([...(held ?? [])].map(Number));
  const takes = (s) => (Array.isArray(s) ? s.some((a) => a === 'thing' || sameKind(a, kind)) : s?.admits !== 'body' && !s?.posture);
  const tried = [];
  for (const [n, s] of slots) {
    if (!takes(s)) tried.push({ slot: Number(n), not: `admits ${Array.isArray(s) ? s.join(', ') || 'nothing' : s?.posture ? 'a body' : s?.admits}` });
    else if (holds.has(Number(n))) tried.push({ slot: Number(n), not: 'held' });
    else return { slot: Number(n) };
  }
  return { tried };
}

/** The refusal when a parent's slots will not do: named, with each slot it tried. */
export function noFreeSlot(where, parentKind, tried) {
  return Object.assign(new Error(`${where} (${plainKind(parentKind)}) has no free slot for it: ${tried.map((t) => `${t.slot} ${t.not}`).join('; ')}`), { code: 'place.no-free-slot', tried });
}
