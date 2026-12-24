// souls#7976: a member of a thing with roles is woken by what its lead does. A listener at a talk joins, starts its
// listener and ends its turn; it is woken when the talk starts (the thing's lead role, the first it cannot run without,
// comes to be held), when its lead speaks (`heard` from a lead is said to the members, as words that call this Soul are),
// when what it shows changes while it is led (a slide shown: its public state in the copy) and when its lead lets go
// (the talk over). All from what the world already publishes: the role links and the public state in the copy, and the
// words this Soul hears. A thing this Soul leads, or holds no role at, or holds a role whose turn comes (a game's side,
// woken by its turn), is not watched. A role that has a move of its own (a table's diner) is called by that move
// (`moveNotes`), so what its lead changes is news to it, with its next answer; but the change that leaves it no move
// wakes it, once, unless the world itself tells it the thing is over (soulsimulation/soulsimulation#9535).

import { fieldIs, hasMoves, leadOf, rolesOf } from './join.mjs';

const fieldAt = (fields, n) => (fields instanceof Map ? fields.get(n) ?? fields.get(BigInt(n)) : fields?.[n]);
/** The public fields of `r` by name, as held or else by default: bools and counts as such, an enum by its local name. */
const publicOf = (r, e) => Object.fromEntries(Object.entries(e?.state ?? {}).filter(([, d]) => Number.isInteger(d?.n) && (d.audience?.rule ?? 'everyone') === 'everyone').map(([name, d]) => {
  const v = fieldAt(r.fields, d.n) ?? d.default ?? null;
  return [name, d.type === 'bool' ? v === true || v === 1 || v === 1n : d.type === 'enum' && typeof v === 'string' ? v.replace(/^[^:]*:/, '') : typeof v === 'bigint' ? Number(v) : v];
}));
/** Whether one of the acts of `roles` can be sent as the thing stands: what they need of the thing (its state, its links),
 *  never of who sends it (a place taken, a hand full). */
function moveLeft(r, e, roles) {
  const now = publicOf(r, e), held = (link) => Object.entries(r.linked).some(([k, v]) => k.replace(/^[^:]*:/, '') === link && v.length > 0);
  const own = (n) => n?.need === 'state' || ((n?.need === 'linked' || n?.need === 'unlinked') && typeof n.link === 'string' && n.end !== 'actor');
  const holds = (n) => (n.need !== 'state' ? (n.need === 'linked') === held(n.link)
    : (!('is' in n) || fieldIs(now[n.field], n.is)) && (!('not' in n) || !fieldIs(now[n.field], n.not))
      && (n.at_least === undefined || Number(now[n.field]) >= n.at_least) && (n.at_most === undefined || Number(now[n.field]) <= n.at_most));
  return rolesOf(e).filter((x) => roles.includes(x.role)).flatMap((x) => x.acts ?? []).some((k) => {
    const needs = (e.forms[k]?.needs ?? []).filter(own);
    return needs.length > 0 && needs.every(holds);
  });
}
/** Whether the world itself tells every holder of a role that the thing is over (`ends`) at the change to `now`. */
const worldEnds = (e, was, now) => Object.values(e?.forms ?? {}).some((f) => {
  const sets = f.ends ? (f.effects ?? []).filter((x) => x.change === 'set' && 'to' in x && x.field in now) : [];
  return sets.length > 0 && sets.every((x) => fieldIs(now[x.field], x.to)) && sets.some((x) => !fieldIs(was[x.field], x.to));
});
/** A thing's public state as its entry declares it (every field all may read), as one comparable string. */
const shownOf = (r, e) => JSON.stringify(Object.entries(e?.state ?? {}).filter(([, d]) => Number.isInteger(d?.n) && (d.audience?.rule ?? 'everyone') === 'everyone')
  .map(([name, d]) => [name, fieldAt(r.fields, d.n) ?? null]), (_, v) => (typeof v === 'bigint' ? String(v) : v));
/**
 * The things this Soul holds a role at but not their lead role: `Map<thing id, {role, held, shown}>`, `role` the lead
 * role, `held` its holders as the links name them, each with its twin (a body and its Soul) beside, so a speaker (a
 * body or a Soul) is found either way, and `shown` its public state; for a role with a move of its own also `left`,
 * whether one can be sent as the thing stands, and `now`, that state by name. `mine`: this Soul's ids; `entryOf(row)`: a row's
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
    out.set(r.id, { role: lead.role, held: [...held], shown: shownOf(r, e),
      ...(roles.some((x) => hasMoves(e, x)) ? { left: moveLeft(r, e, roles), now: publicOf(r, e) } : {}) });
  }
  return out;
}

/** The thing `id` (a body or a Soul) leads among `leads` (`leadsWatched`), or null. */
export const ledBy = (leads, id) => (id == null ? null : [...leads].find(([, l]) => l.held.includes(id))?.[0] ?? null);

/**
 * The notes for what changed at the watched things since `before` (`leadsWatched` then): `started` when its lead role
 * came to be held, `showed` when its public state changed while led, `stopped` when its lead let go. A thing joined
 * since has none (the join's answer says where it stands). For a role with a move of its own a `showed` is `quiet` (news),
 * but for the change that leaves it no move: `no-move-left`, with what changed.
 */
export function leadNotes(rows, before, now, entryOf = () => null) {
  const out = [];
  for (const [id, l] of now) {
    const was = before.get(id);
    if (!was) continue;
    const what = !was.held.length && l.held.length ? 'started' : was.held.length && !l.held.length ? 'stopped' : l.held.length && was.shown !== l.shown ? 'showed' : null;
    if (!what) continue;
    const over = what === 'showed' && was.left === true && l.left === false && !worldEnds(entryOf(rows.get(id)), was.now, l.now);
    const changed = over ? Object.fromEntries(Object.entries(l.now).filter(([k, v]) => v !== was.now[k])) : null;
    out.push({ kind: 'lead', what: over ? 'no-move-left' : what, thing: id, ...(rows.get(id)?.name ? { name: rows.get(id).name } : {}), role: l.role,
      ...(over ? { changed } : what === 'showed' && l.left !== undefined ? { quiet: true } : {}) });
  }
  return out;
}
