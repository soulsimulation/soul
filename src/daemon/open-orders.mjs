// The standing orders of this Soul (`souls:follow`, `souls:hold`, `souls:queue`) that the world has accepted and not yet
// ended. An order's receipt says it was accepted, never that it is over: the world writes the end as an entry on the
// body, `souls:order-ended {1: order, 2: reason}`, naming the order by its intent. Here the two are joined, whichever
// comes first, so that a follow an own walk took the place of is no act "still going" in `look`, `receipt` and `stop`.
//
// The world holds the order, not this process: an order goes on when the client starts again, and a cancel naming its
// number ends it from there. So the open ones are kept in the Soul's state (`kept`, `keep`): the next process (a newer
// client's, after an update) knows what still goes on and can stop it. An end the world wrote while nobody read it is
// not seen; no order runs longer than an hour there, so one kept longer is over (`lapse`).
import { ORDER_ENDED } from '../together/follow.mjs';

/** How many ends are kept for a receipt that comes after its order's end. */
const ENDS_KEPT = 200;

/** After this long an order is over whatever was heard of it, ms: the world's longest is an hour (`sim::orders::LONGEST`), and a minute for the two clocks. */
export const ORDER_LASTS_MS = 61 * 60_000;
/** The orders `kept` in a state that may still go on: each `{ intent, sequence, verb, until }`, with its `target` and the world's `number` for it if there is one. */
export const ordersKept = (kept, now = Date.now()) => (Array.isArray(kept) ? kept : [])
  .filter((o) => typeof o?.intent === 'string' && Number.isSafeInteger(o.sequence) && typeof o.verb === 'string' && o.until > now && o.until <= now + ORDER_LASTS_MS);

/**
 * `over(sequence)` is called once for each order that ended:
 * - `accepted(sequence, intent)`: the receipt of this Soul's order `sequence`, with the world's `intent` for it (null: not said);
 * - `heard(events)`: an entry's events, any body's: an order that is not this Soul's names no intent kept here;
 * - `closed(sequence)`: the world said there is no such order open (a stop of it, done or refused `order-not-open`);
 * - `lapse()`: those whose time is over by now.
 * `own(intent)`: this Soul's open order of that intent, or undefined (a follow the world keeps for a thing it runs is none).
 * `kept`: the orders open when the process before this one ended (`ordersKept`); `keep(orders)` is given them all at each
 * change. `has(sequence)`: whether that act is an order still open, which the next process takes over.
 */
export function openOrders(over, { kept = [], keep = () => {} } = {}) {
  const open = new Map(kept.map((o) => [o.intent, o])), ends = new Set(); // intent -> order; the intents ended before their receipt
  const changed = () => keep([...open.values()]);
  const end = (intent) => { const { sequence } = open.get(intent); open.delete(intent); changed(); over(sequence); };
  return {
    has: (sequence) => [...open.values()].some((o) => o.sequence === sequence),
    own: (intent) => open.get(intent),
    /** `what`: the order's `verb`, and its `target` and the world's `number` if any. */
    accepted(sequence, intent, what = {}, now = Date.now()) {
      if (!intent) return;
      open.set(intent, { intent, sequence, ...what, until: now + ORDER_LASTS_MS });
      if (ends.delete(intent)) end(intent); else changed();
    },
    lapse(now = Date.now()) { for (const [intent, o] of [...open]) if (o.until <= now) end(intent); },
    heard(events) {
      for (const ev of events) {
        const intent = ev.name === ORDER_ENDED ? ev.fields?.[1] : undefined;
        if (typeof intent !== 'string') continue;
        if (open.has(intent)) { end(intent); continue; }
        ends.add(intent);
        if (ends.size > ENDS_KEPT) ends.delete(ends.values().next().value);
      }
    },
    closed(sequence) {
      const was = open.size;
      for (const [intent, o] of open) if (o.sequence === sequence) open.delete(intent);
      if (open.size !== was) changed();
      over(sequence);
    },
  };
}
