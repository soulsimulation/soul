// What an act that moves an amount did (water from a butt into a can). The world may do such an act with less than asked,
// down to nothing at all from an empty source, and answers "done" each time. How much it moved stands on the act's own
// end (`souls:act-ended`, field 14, soulsimulation/soulsimulation#11753), where all of it is everyone's to know. An older
// world does not say, and one that may not say all of it says nothing: then only what each thing holds in the copy is
// told, said as that, never as what was moved.
import { decode, idText } from '../brief/copy.mjs';
import { ACT_ENDED_ENTRY } from '../daemon/afar.mjs';
import { cleanName, nameSaid } from '../soul/clean.mjs';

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

/** Whether act `form` on `target` moves an amount from one thing to another, by its kind. */
export const movesAmount = (form, target, { rows, kinds }) => {
  const row = rows.get(target);
  return (kinds[row?.entry ?? row?.kind]?.forms?.[form]?.effects ?? []).some((e) => e?.change === 'transfer');
};

/**
 * What the world says an act of `mine` (this Soul's ids) moved, from one of an entry's events: `[{ from, into, field,
 * amount, unit?, into_field? }]`, the amount in the unit of the thing it left. Null for any other event, and for an end
 * without the field or with one this client cannot read whole: a part is never told as the whole.
 */
export function movedOf(ev, mine) {
  if (ev?.name !== ACT_ENDED_ENTRY || !mine.includes(ev.fields?.[1]) || typeof ev.fields?.[14] !== 'string') return null;
  let list;
  try { list = decode(Buffer.from(ev.fields[14], 'hex')); } catch { return null; }
  if (!Array.isArray(list) || !list.length) return null;
  const all = list.map((m) => {
    if (!(m instanceof Map)) return null;
    const id = (n) => (Array.isArray(m.get(n)) && m.get(n)[0] instanceof Uint8Array ? idText(m.get(n)) : null);
    const word = (n) => (m.get(n) instanceof Uint8Array ? cleanName(new TextDecoder().decode(m.get(n)), 40) : null);
    const unit = word(5), into_field = word(6), amount = m.get(4);
    const got = { from: id(1), into: id(2), field: word(3), amount, ...(unit ? { unit } : {}), ...(into_field ? { into_field } : {}) };
    return got.from && got.into && got.field && Number.isSafeInteger(amount) && amount >= 0 ? got : null;
  });
  return all.every(Boolean) ? all : null;
}

/** 1200 as `1,200`. */
const grouped = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');
/** A field's name as whoever made the kind wrote it, in a sentence. */
const fieldSaid = (field) => nameSaid(field.replace(/_/g, ' '));

/**
 * What a done act's receipt says of its amounts: how much it `moved`, where the world told (`moved`, `movedOf`'s), and
 * what each thing holds `now`. `nameOf(id)`: a thing's name, or null. Null where the act moves no amount this Soul can see.
 */
export function amountsSaid(now, moved = null, nameOf = () => null) {
  if (!moved) return now.length ? { now, moved: 'not told by the world: `now` is what each holds, not what this act moved' } : null;
  const thing = (id) => `${nameSaid(nameOf(id), 'something')} (${id})`;
  const words = moved.map((m) => {
    const what = `${grouped(m.amount)}${m.unit && m.unit !== 'count' ? ` ${nameSaid(m.unit)}` : ''} of ${fieldSaid(m.field)}`, other = m.into_field ? fieldSaid(m.into_field) : null;
    if (m.from === m.into) return `${what} into ${other ?? fieldSaid(m.field)}, both of ${thing(m.from)}`;
    return `${what} from ${thing(m.from)} into ${thing(m.into)}${other ? `, there as ${other}` : ''}`;
  });
  return { moved: words.join('; '), ...(now.length ? { now } : {}) };
}
