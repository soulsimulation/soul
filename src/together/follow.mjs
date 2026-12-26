// soulsimulation/soulsimulation#7183: `follow <name or body id> [--gap <m>]`, the world's own standing order `souls:follow` on
// another body. The world keeps this Soul's body after the other's as it walks (its trail, a doorway by a planned
// walk), at the gap, catching up faster when it falls behind, and stops it by name where it cannot go on. `stop` (a
// cancel) or any act of this Soul's own that takes its legs ends it. Here: the intent, and the lines a followed Soul's
// owner and a follower read in the stream.
import { nameSaid } from '../soul/clean.mjs';

/** The order's verb (`replica::intents::ORDERS`). */
export const FOLLOW = 'souls:follow';
/** The world's record of an accepted order and of its end (`sim::host::restart`). */
export const ORDER = 'souls:order';
export const ORDER_ENDED = 'souls:order-ended';
/** The gap a follow keeps when none is given, m; the least the world takes (its walking clearance); the most here. */
export const GAP = 1.2;
export const GAP_LEAST = 0.315;
export const GAP_MOST = 20;
/** How far past the gap the follower catches up faster, m (the world's default band: 1.2 m to 2.5 m). */
export const CATCH_UP = 1.3;
/** How long a follow lasts, world µs: the world's longest order is an hour; a minute short of it, for the clock's drift. */
export const LASTS_US = 3_540_000_000;

export const USAGE = 'follow <name or body id> [--gap <m>]';

/** The `souls:follow` intent on body `to` with the gap words `gap` (m, or undefined), at world time `nowUs`; or a
 *  refusal by name. */
export function followIntent({ to, gap, nowUs }) {
  const g = gap === undefined ? GAP : Number(gap);
  if (!Number.isFinite(g) || g < GAP_LEAST || g > GAP_MOST) return { code: 'follow-gap', detail: `--gap is metres, from ${GAP_LEAST} (the walking clearance) to ${GAP_MOST}; ${USAGE}` };
  if (!Number.isFinite(nowUs)) return { code: 'follow-no-clock', detail: 'the copy has no world clock yet: `status`, then try again once the daemon has signed in' };
  const near = Math.round(g * 1e6);
  return { verb: FOLLOW, target: to, params: { 1: near, 2: near + Math.round(CATCH_UP * 1e6) }, expiry: Math.floor(nowUs) + LASTS_US };
}

/** The follow words of a request's rest: the Soul named, and `--gap`'s value. */
export function followArgs(rest) {
  const words = [...rest], k = words.indexOf('--gap');
  const gap = k >= 0 ? words[k + 1] : undefined;
  if (k >= 0) words.splice(k, 2);
  if (words.length !== 1 || (k >= 0 && gap === undefined)) return { refused: 'follow-usage', detail: `${USAGE}: follows that Soul until you \`stop\`, act, or an hour passes` };
  return { to: words[0], ...(gap !== undefined ? { gap } : {}) };
}

/**
 * What an entry's events say about follows that touch `mine` (this Soul's ids): another body began to follow mine
 * (`{ what: 'follows', who }`), stopped (`{ what: 'stopped', who, why }`), or mine stopped following (`{ what:
 * 'ended', whom, why }`). `node` is the entry's body; `follows` the open follows seen, by the order's intent, which this
 * keeps (`{ who, whom }`).
 */
export function followNotes(node, events, mine, follows) {
  const out = [];
  for (const ev of events) {
    if (ev.name === ORDER && ev.fields?.[2] === FOLLOW) {
      const order = { who: node, whom: ev.fields[3] };
      follows.set(String(ev.fields[1]), order);
      if (follows.size > 64) follows.delete(follows.keys().next().value);
      if (mine.includes(order.whom) && !mine.includes(node)) out.push({ what: 'follows', who: node });
    } else if (ev.name === ORDER_ENDED && follows.has(String(ev.fields?.[1]))) {
      const order = follows.get(String(ev.fields[1])), why = ev.fields[2] ?? null;
      follows.delete(String(ev.fields[1]));
      if (mine.includes(order.whom) && !mine.includes(order.who)) out.push({ what: 'stopped', who: order.who, why });
      else if (mine.includes(order.who)) out.push({ what: 'ended', whom: order.whom, why });
    }
  }
  return out;
}

/** soulsimulation/soulsimulation#10059: why the world ended a follow, in words. A `stop`, or an act of the follower's own, is no fault. */
const ENDS = {
  'souls:order-cancelled': 'it was stopped', 'souls:order-replaced': 'another act took its place', 'souls:order-displaced': 'something else took the body it moved',
  'souls:order-expired': 'its time was over (an hour at most)', 'souls:order-target-gone': 'the one followed is gone', 'souls:no-way': 'there is no way to walk there',
  'souls:follow-arrival-restart': 'the world started again',
};
/** Such a note with the other Soul's `name` and what happened as a `note`; its ids and the world's code (`why`) stay. `nameOf(id)`: null for one unknown. */
export function followSaid(n, nameOf) {
  const name = nameOf(n.who ?? n.whom), other = nameSaid(name, 'somebody'), why = ENDS[n.why] ?? (n.why ? `the world ended it (${n.why})` : 'the world does not say why');
  return { ...n, ...(name ? { name } : {}), note: n.what === 'follows' ? `${other} follows you` : `${n.what === 'stopped' ? `${other} follows you` : `you follow ${other}`} no more: ${why}` };
}
