// soulsimulation/soulsimulation#10277: a thing takes no more. An act of this Soul's raises a count there (what is picked
// into a basket), and needs it under a top: the count at that top shuts the act for each who has one. The world publishes
// all of it, the count, the top, the kind's words for it and the act that makes room, so each member is told by its own
// client, from the copy and the entry alone, as it is told `your move`; no kind is named here.

import { mustWords, printedAct } from '../check/offers.mjs';

const local = (v) => String(v ?? '').replace(/^[^:]*:/, '');
const setsOf = (form, field) => (form?.effects ?? []).filter((e) => e.change === 'set' && e.field === field);
const needsOf = (form) => (form?.needs ?? []).filter((n) => n?.need === 'state');
const within = (n, v) => (n.at_least === undefined || v >= n.at_least) && (n.at_most === undefined || v <= n.at_most);

/**
 * The counts with a top that an act of this Soul's raises, at each thing where it holds the link that sends the act:
 * `Map<thing id, {form, full, says, room, ever}>`, for the first such act in the entry's order. `full`: the count is over what the
 * act needs; `says`: the kind's words for that; `room`: this Soul's own act that brings the count down and can be sent as
 * the count stands (one of its links', or one anyone sends), or null; `ever`: whether any act there brings it down. A link whose role has a turn is left out: its holder is told its turn. `mine`: this Soul's ids.
 */
export function topsHeld(rows, { mine, entryOf }) {
  const out = new Map();
  for (const r of rows.values()) {
    if (!r.linked || r.members) continue;
    const entry = entryOf(r), forms = entry?.forms;
    if (!forms) continue;
    const held = new Set(Object.entries(r.linked).filter(([, by]) => by.some((b) => mine.includes(b))).map(([k]) => local(k)));
    if (!held.size) continue;
    const own = Object.keys(forms).filter((k) => held.has(forms[k]?.who?.link) && !entry.roles?.[forms[k].who.link]?.turn);
    for (const form of own) {
      const top = needsOf(forms[form]).find((n) => n.at_most !== undefined && setsOf(forms[form], n.field).some((e) => e.by > 0)), def = entry.state?.[top?.field];
      if (!def) continue;
      const got = r.fields instanceof Map ? r.fields.get(def.n) ?? r.fields.get(BigInt(def.n)) : undefined, count = Number(got ?? def.default ?? 0);
      const makesRoom = (k) => setsOf(forms[k], top.field).some((e) => e.by < 0 || (typeof e.to === 'number' && e.to <= top.at_most));
      const lowers = (k) => makesRoom(k)
        && needsOf(forms[k]).filter((n) => n.field === top.field).every((n) => within(n, count)) && !mustWords(entry, k);
      out.set(r.id, { form, full: count > top.at_most, says: entry.text?.[top.says] ?? null, room: [...own, ...Object.keys(forms).filter((k) => forms[k]?.who === 'anyone')].find(lowers) ?? null, ever: Object.keys(forms).some(makesRoom) });
      break;
    }
  }
  return out;
}

/**
 * The notes for what changed since `before` (`topsHeld` then): `takes-no-more` when a count reached its top, with this
 * Soul's own act that makes room (`command`) if it has one, or that none there does (`stays`); `takes-again` when there is room again, with the act that was
 * shut, to those who could not make the room themselves. A thing joined since has none.
 */
export function topNotes(rows, before, now, entryOf = () => null) {
  const out = [];
  for (const [id, t] of now) {
    const was = before.get(id);
    if (!was || was.full === t.full || (was.full && was.room)) continue;
    const name = rows.get(id)?.name, form = t.full ? t.room : t.form;
    out.push({ kind: 'top', what: t.full ? 'takes-no-more' : 'takes-again', thing: id, ...(name ? { name } : {}),
      ...(form ? { command: printedAct(id, entryOf(rows.get(id)), form) } : {}), ...(t.full && !t.ever ? { stays: true } : {}), note: t.full ? t.says ?? 'it takes no more' : 'there is room again' });
  }
  return out;
}

/** For the queue's `drop`, whether a line (or an event kept for `wait`) says of a thing what is so no more. */
export const topOver = (now) => (l) => (l.what === 'takes-no-more' || l.what === 'takes-again') && now.get(l.activity ?? l.thing)?.full !== (l.what === 'takes-no-more');
