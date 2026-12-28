// The standing orders of this Soul (`souls:follow`, `souls:hold`, `souls:queue`) that the world has accepted and not yet
// ended. An order's receipt says it was accepted, never that it is over: the world writes the end as an entry on the
// body, `souls:order-ended {1: order, 2: reason}`, naming the order by its intent. Here the two are joined, whichever
// comes first, so that a follow an own walk took the place of is no act "still going" in `look`, `receipt` and `stop`.
import { ORDER_ENDED } from '../together/follow.mjs';

/** How many ends are kept for a receipt that comes after its order's end. */
const ENDS_KEPT = 200;

/**
 * `over(sequence)` is called once for each order that ended:
 * - `accepted(sequence, intent)`: the receipt of this Soul's order `sequence`, with the world's `intent` for it (null: not said);
 * - `heard(events)`: an entry's events, any body's: an order that is not this Soul's names no intent kept here;
 * - `closed(sequence)`: the world said there is no such order open (a stop of it, done or refused `order-not-open`).
 */
export function openOrders(over) {
  const open = new Map(), ends = new Set(); // intent -> sequence; the intents ended before their receipt
  const end = (intent) => { const s = open.get(intent); open.delete(intent); over(s); };
  return {
    accepted(sequence, intent) {
      if (!intent) return;
      open.set(intent, sequence);
      if (ends.delete(intent)) end(intent);
    },
    heard(events) {
      for (const ev of events) {
        const intent = ev.name === ORDER_ENDED ? ev.fields?.[1] : undefined;
        if (typeof intent !== 'string') continue;
        if (open.has(intent)) { end(intent); continue; }
        ends.add(intent);
        if (ends.size > ENDS_KEPT) ends.delete(ends.values().next().value);
      }
    },
    closed(sequence) { for (const [intent, s] of open) if (s === sequence) open.delete(intent); over(sequence); },
  };
}
