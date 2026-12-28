// What each thing holds after an act that moves an amount (water from a butt into a can). The world may do such an act
// with less than asked, down to nothing at all from an empty source, and answers "done" each time. What it moved it
// writes on the two things' entries, which it does not send to a Soul; so the amounts told here are what each holds in
// the copy, said as that, never as what was moved.

const idIn = (v) => (typeof v === 'string' ? v : null);

/** The value of field `def` of `row` at world time `now` (µs): a stored whole number, or a value that changes with time
 *  (`[value, per_s, set_us]`) brought to `now` within its bounds. Null when the copy holds none. */
function valueOf(row, def, now) {
  const raw = row.fields?.get(def.n) ?? row.fields?.get(BigInt(def.n));
  if (def.type === 'int') return Number.isSafeInteger(Number(raw ?? NaN)) ? Number(raw) : null;
  if (def.type !== 'timed' || !Array.isArray(raw)) return null;
  const [value, perS, set] = raw.map(Number), within = (n) => Math.min(Math.max(n, def.min ?? -Infinity), def.max ?? Infinity);
  const v = within(within(value) + Math.trunc((perS * Math.max(0, Number(now) - set)) / 1e6)); // the world's own rule (`replica::timed`)
  return Number.isSafeInteger(v) ? v : null;
}

/**
 * The amounts the things of act `form` on `target` hold now, `[{ id, name, field, amount, unit?, most? }]`, one for each
 * end of each amount the form moves: the thing itself and the ones `args` name. An end the act left to the world to
 * choose is not guessed. `hidden(id)` is true of a thing private to another; a field not public is left out too.
 */
export function amountsNow(form, target, args, { rows, kinds, now, hidden = () => false }) {
  const kindOf = (row) => kinds[row?.entry ?? row?.kind], out = new Map();
  for (const e of kindOf(rows.get(target))?.forms?.[form]?.effects ?? []) {
    if (e?.change !== 'transfer') continue;
    for (const [end, field] of [[e.from, e.field], [e.into, e.into_field ?? e.field]]) {
      const id = end === 'this' ? target : idIn(args?.[end?.arg]), row = rows.get(id), def = kindOf(row)?.state?.[field];
      if (!row || def?.audience?.rule !== 'everyone' || hidden(id)) continue;
      const amount = valueOf(row, def, now);
      if (amount !== null) out.set(`${id} ${field}`, { id, name: row.name, field, amount, ...(def.unit ? { unit: def.unit } : {}), ...(Number.isSafeInteger(def.max) ? { most: def.max } : {}) });
    }
  }
  return [...out.values()];
}

/** What a done act's receipt says of them; null where the act moves no amount this Soul can see. */
export const amountsSaid = (now) => (now.length ? { now, moved: 'not told by the world: `now` is what each holds, not what this act moved' } : null);
