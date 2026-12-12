// souls#8006: a member of a gathering is woken by a line another member says there. A gathering is any activity this
// Soul joined: an activity it is a member of (the copy's `members`), or a thing it holds a role at (its role links, a
// party's guest). The world gives a member the lines of the others as heard (#5880: members hear each other); a line
// from one of them, said to nobody by name, wakes this Soul's listener as words said to it by name do. One rule for
// every activity, from the copy's members and links alone: no kind is named. Its own lines never come as heard.
//
// Wakes for these lines are coalesced by the queue `next` reads (../daemon/next-queue.mjs, GATHERING_WAKE_MS): a line
// waits that long after the first one not yet handed, so at most one such wake reaches a listener in that time, and the
// turn it wakes is handed every line said since.

import { rolesOf } from './join.mjs';

const local = (k) => String(k).replace(/^[^:]*:/, '');

/**
 * The others in this Soul's gatherings: `Map<id, gathering id>`, each member's body and Soul both (a line comes by
 * either). `mine`: this Soul's ids; `entryOf(row)`: a row's kind entry, whose roles say which of a thing's links are
 * roles one joins (a bed's or a poster's link is not one, nor is a thing whose entry the copy does not hold).
 */
export function gatheringsOf(rows, { mine, entryOf }) {
  const out = new Map();
  const add = (id, g) => { if (id != null && !mine.includes(id) && !out.has(id)) out.set(id, g); };
  for (const r of rows.values()) {
    if (r.members) {
      if (!r.members.some((m) => mine.includes(m.body) || mine.includes(m.soul))) continue;
      for (const m of r.members) { add(m.body, r.id); add(m.soul, r.id); }
    } else if (r.linked) {
      const roles = new Set(rolesOf(entryOf(r)).map((x) => x.role));
      const held = Object.entries(r.linked).filter(([k]) => roles.has(local(k))).flatMap(([, v]) => v);
      if (!held.some((b) => mine.includes(b))) continue;
      for (const b of held) add(b, r.id);
    }
  }
  // each one's twin: a body and its Soul
  for (const x of rows.values()) {
    if (!x.soul || x.id === x.soul) continue;
    if (out.has(x.id)) add(x.soul, out.get(x.id));
    else if (out.has(x.soul)) add(x.id, out.get(x.soul));
  }
  return out;
}

/** The gathering `from` (a body or a Soul) shares with this Soul among `gatherings` (`gatheringsOf`), or null. */
export const gatheringOf = (gatherings, from) => (from == null ? null : gatherings.get(from) ?? null);
