// souls#7976: a member of a thing with roles is woken by what its lead does. A listener at a talk joins, starts its
// listener and ends its turn; it is woken when the talk starts (the thing's lead role, the first it cannot run without,
// comes to be held), when its lead speaks (`heard` from a lead is said to the members, as words that call this Soul are),
// when what it shows changes while it is led (a slide shown: its public state in the copy) and when its lead lets go
// (the talk over). All from what the world already publishes: the role links and the public state in the copy, and the
// words this Soul hears. A thing this Soul leads, or holds no role at, or holds a role whose turn comes (a game's side,
// woken by its turn), is not watched.

import { leadOf } from './join.mjs';

const fieldAt = (fields, n) => (fields instanceof Map ? fields.get(n) ?? fields.get(BigInt(n)) : fields?.[n]);
/** A thing's public state as its entry declares it (every field all may read), as one comparable string. */
const shownOf = (r, e) => JSON.stringify(Object.entries(e?.state ?? {}).filter(([, d]) => Number.isInteger(d?.n) && (d.audience?.rule ?? 'everyone') === 'everyone')
  .map(([name, d]) => [name, fieldAt(r.fields, d.n) ?? null]), (_, v) => (typeof v === 'bigint' ? String(v) : v));
/**
 * The things this Soul holds a role at but not their lead role: `Map<thing id, {role, held, shown}>`, `role` the lead
 * role, `held` its holders as the links name them, each with its twin (a body and its Soul) beside, so a speaker (a
 * body or a Soul) is found either way, and `shown` its public state. `mine`: this Soul's ids; `entryOf(row)`: a row's
 * kind entry.
 */
export function leadsWatched(rows, { mine, entryOf }) {
  const out = new Map();
  for (const r of rows.values()) {
    if (!r.linked || r.members) continue;
    const e = entryOf(r), lead = leadOf(r, e);
    if (!lead || lead.held.some((b) => mine.includes(b))) continue;
    const roles = Object.entries(r.linked).filter(([, held]) => held.some((b) => mine.includes(b))).map(([k]) => k.replace(/^[^:]*:/, ''));
    // a role whose turn comes is woken by its turn (souls#7921), not by each move of the lead's
    if (!roles.length || roles.some((x) => e?.roles?.[x]?.turn)) continue;
    const held = new Set(lead.held);
    for (const x of rows.values()) {
      if (x.soul && held.has(x.id)) held.add(x.soul);
      else if (x.soul && held.has(x.soul)) held.add(x.id);
    }
    out.set(r.id, { role: lead.role, held: [...held], shown: shownOf(r, e) });
  }
  return out;
}

/** The thing `id` (a body or a Soul) leads among `leads` (`leadsWatched`), or null. */
export const ledBy = (leads, id) => (id == null ? null : [...leads].find(([, l]) => l.held.includes(id))?.[0] ?? null);

/**
 * The notes for what changed at the watched things since `before` (`leadsWatched` then): `started` when its lead role
 * came to be held, `showed` when its public state changed while led, `stopped` when its lead let go. A thing joined
 * since has none (the join's answer says where it stands).
 */
export function leadNotes(rows, before, now) {
  const out = [];
  for (const [id, l] of now) {
    const was = before.get(id);
    if (!was) continue;
    const what = !was.held.length && l.held.length ? 'started' : was.held.length && !l.held.length ? 'stopped' : l.held.length && was.shown !== l.shown ? 'showed' : null;
    if (what) out.push({ kind: 'lead', what, thing: id, ...(rows.get(id)?.name ? { name: rows.get(id).name } : {}), role: l.role });
  }
  return out;
}
