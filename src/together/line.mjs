// soulsimulation/soulsimulation#9143: waiting in line for a full role. `join <id> [<role>] --wait-in-line` at a role
// with no free place sends the world's standing order `souls:queue` on the thing, naming the role's own join as the act
// at the head, the role's link and how many it takes. The line is the world's: in order of arrival, public, and left
// by `stop`, by walking off or by any act of this Soul's own that takes its legs. The world tells each one in it its
// place, offers the role to the head when it has room (for 20 s of world time) and refuses it to anyone else meanwhile;
// the head's own join takes it. A turn of an agent takes longer than those 20 s, and the Soul said yes when it asked to
// wait: so this client sends that join itself when the place is offered, once, and wakes the Soul with what came of it
// (`holdsBack` says when it does not). Here: the intent, and what this Soul's stream says of its own line. No kind is
// named: the role, its join and its count come from the thing's entry (`rolesOf`).

export const QUEUE = 'souls:queue';
export const ORDER = 'souls:order';
export const ORDER_ENDED = 'souls:order-ended';
/** The world's word to one in a line for a role: its place, 1 the head (`{1: order, 2: place}`). */
export const PLACE = 'souls:order-place';
/** The world's offer of the role to the head (`{1: order, 2: thing, 3: act, 5: until, µs of world time}`). */
export const TAKE = 'souls:order-take';
/** How an order ends when its head did not take the role while it was offered. */
export const LAPSED = 'souls:order-offer-lapsed';
export const DONE = 'souls:done';
export const LINE_FLAG = '--wait-in-line';
/** How long the order lasts, µs of world time: under the hour the world allows an order. */
export const LASTS_US = 3_540_000_000;
/** How long the world offers the head its place, s. */
export const OFFER_S = 20;
/** A client the world's words did not reach for this long may have missed an offer and its end: it does not know whether
 *  it is still in line. Under the offer's time, since an offer made as it went away ends only after it is back. */
export const MISSED_MS = 15_000;
/** What a world from before lines for a role answers the order (it takes a slot's sit or lie only). */
export const NO_LINE = 'order-queue-act';

/**
 * Why this client does not send the role's join itself when the place is offered, or null when it does: the role is
 * not known here (`no-role`: the order was not sent by `join --wait-in-line`), another act or order of this Soul's own
 * is under way (`busy`: `others`, the sequences going apart from the line's), or it has been told to stop (`stopped`).
 * Then the offer is said to the Soul as a line, with the join to send.
 */
export function holdsBack({ role, others = [], stopped = false }) {
  return !role ? 'no-role' : stopped ? 'stopped' : others.length ? 'busy' : null;
}

const local = (k) => String(k).replace(/^[^:]*:/, '');

/** The `souls:queue` intent for role `role` of `thing` (its kind `kind`, the role's join `enter`, `most` holders), at
 *  world time `nowUs`; or a refusal by name when the copy's clock is not known. */
export function lineIntent({ thing, kind, enter, role, most, nowUs }) {
  if (!Number.isFinite(nowUs)) return { code: 'clock-unknown', detail: 'the world\'s time is not known yet: `look`, then again' };
  const ns = String(kind).split(':')[0];
  return { verb: QUEUE, target: thing, params: { 1: `${ns}:${enter}`, 2: `${ns}:${role}`, 3: most }, expiry: Math.floor(nowUs) + LASTS_US };
}

/** `2` as `2nd`. */
export const nth = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

/**
 * What an entry's events say about this Soul's own line (`mine`: its ids; `node`: the entry's body): its place
 * (`{ what: 'place', thing, place }`), the role offered to it (`{ what: 'offered', thing, act, role?, until_us? }`), and
 * its order's end when it did not take the role (`{ what: 'ended', thing, why, role? }`; an end by taking it says
 * nothing). `state` keeps the open lines seen: `orders` (the order's intent to its thing), `places` (thing to place),
 * `roles` (thing to the role this client asked for, set by the command that sent the order) and `over` (the orders seen
 * to end, the newest 16). An offer for an order this client did not see begin (it was started again just then) names its
 * thing, and is this Soul's all the same.
 */
export function lineNotes(node, events, mine, state) {
  const out = [], over = state.over ??= new Set();
  if (!mine.includes(node)) return out;
  for (const ev of events) {
    const order = String(ev.fields?.[1] ?? '');
    if (ev.name === ORDER && ev.fields?.[2] === QUEUE) {
      state.orders.set(order, ev.fields[3] ?? null);
      if (state.orders.size > 16) state.orders.delete(state.orders.keys().next().value);
      continue;
    }
    if (ev.name === TAKE && ev.fields?.[5] != null && ev.fields[2] != null && !state.orders.has(order) && !over.has(order)) state.orders.set(order, ev.fields[2]);
    if (!state.orders.has(order)) continue;
    const thing = state.orders.get(order), role = state.roles.get(thing);
    if (ev.name === PLACE && Number.isInteger(Number(ev.fields?.[2]))) {
      const place = Number(ev.fields[2]);
      state.places.set(thing, place);
      out.push({ what: 'place', thing, place, ...(role ? { role } : {}) });
    } else if (ev.name === TAKE && ev.fields?.[5] != null) {
      out.push({ what: 'offered', thing, act: local(ev.fields[3]), ...(role ? { role } : {}), until_us: Number(ev.fields[5]) });
    } else if (ev.name === ORDER_ENDED) {
      const why = ev.fields?.[2] ?? null;
      state.orders.delete(order); state.places.delete(thing);
      over.add(order);
      if (over.size > 16) over.delete(over.values().next().value);
      out.push(why === DONE ? { what: 'done', thing } : { what: 'ended', thing, why, ...(role ? { role } : {}) });
      state.roles.delete(thing);
    }
  }
  return out;
}

/** The lines `state` holds as the client's saved state keeps them, so one started again while its Soul waits still knows
 *  them: `[{ thing, role, order?, place?, sequence?, until }]`, `until` the wall time (ms) the order is over by; `was`,
 *  what was kept before, whose `until` holds. Each role asked for is one, from the moment its order is sent. */
export function keptLines(state, was = [], now = Date.now()) {
  const orders = new Map([...state.orders].map(([order, thing]) => [thing, order]));
  return [...state.roles].map(([thing, role]) => {
    const order = orders.get(thing), place = state.places.get(thing), sequence = state.sequences.get(thing);
    const before = (was ?? []).find((l) => l.thing === thing && l.sequence === sequence);
    return { thing, role, ...(order ? { order } : {}), ...(place ? { place } : {}), ...(sequence !== undefined ? { sequence } : {}), until: before?.until ?? now + LASTS_US / 1000 };
  });
}
/** The state of the lines `kept` (`keptLines`), those over by now left out. */
export function linesOf(kept, now = Date.now()) {
  const state = { orders: new Map(), places: new Map(), roles: new Map(), sequences: new Map() };
  for (const l of Array.isArray(kept) ? kept : []) {
    if (!l?.thing || !l.role || !(l.until > now)) continue;
    state.roles.set(l.thing, l.role);
    if (l.order) state.orders.set(l.order, l.thing);
    if (l.place) state.places.set(l.thing, l.place);
    if (l.sequence !== undefined) state.sequences.set(l.thing, l.sequence);
  }
  return state;
}

/** How long the client goes on asking for a place it was offered while its own copy still shows the place held, ms:
 *  half of what the world keeps it for. */
export const TAKE_WITHIN_MS = 10_000;
/**
 * Whether the join the client asked for an offered place was refused by the client's own copy and not by the world:
 * the offer can reach it before the entry in which the one before it left, so the copy still shows the place held.
 * Nothing was sent then (no sequence), and the same join is asked again once the copy has followed.
 */
export const lagging = (out) => out?.ok === false && out.sent !== true && out.sequence === undefined && (out.code === 'role-taken' || out.code === 'seats-full');

/** A line's note as the stream says it (`stream-lines.mjs`): an offer and a lost turn each need a turn (`try`); a
 *  place is news. */
export function lineLine(e) {
  const at = { activity: e.thing, ...(e.role ? { role: e.role } : {}), untrusted: true };
  const again = `join ${e.thing}${e.role ? ` ${e.role}` : ''} ${LINE_FLAG}`;
  if (e.what === 'place' && e.off_s !== undefined) return { kind: 'member', what: 'in-line', ...at, place: e.place, off_s: e.off_s,
    note: `your client was away from the world for ${e.off_s} s: you were ${nth(e.place)} in line then. If you still are, it takes the place for you when it is yours; if your turn came meanwhile, the place was passed on`,
    try: `\`look ${e.thing}\`; to wait again, from the back: \`${again}\`` };
  if (e.what === 'place' && e.again) return { kind: 'member', what: 'in-line', ...at, place: e.place, note: `your client started again: you were ${nth(e.place)} in line, and it still takes the place for you when it is yours` };
  if (e.what === 'place') return { kind: 'member', what: 'in-line', ...at, place: e.place, note: `you are ${nth(e.place)} in line` };
  if (e.what === 'offered') {
    const take = e.role ? `join ${e.thing} ${e.role}` : `act ${e.act}:${e.thing}`;
    const held = e.held === 'busy' ? ' (your client did not take it for you: another act of yours is under way)' : e.held === 'stopped' ? ' (your client did not take it for you: it was told to stop)' : '';
    return { kind: 'member', what: 'place-free', ...at, note: `the place you waited in line for is free, and yours to take${held}`,
      try: `it is kept for you for ${OFFER_S} s: \`${take}\` now${e.role ? '' : ` (any words it takes: \`inspect ${e.thing}\`)`}` };
  }
  // the client sent the role's join itself when the place was offered: what came of it
  if (e.what === 'taken') return { kind: 'member', what: 'place-taken', ...at, note: 'you have the place you waited in line for: your client took it for you',
    try: `you are in: \`look ${e.thing}\` for your moves` };
  if (e.what === 'not-taken') return { kind: 'member', what: 'place-not-taken', ...at, ...(e.code ? { code: e.code } : {}),
    note: `the place you waited in line for came free and your client sent your join; it was refused${e.detail ? `: ${String(e.detail).slice(0, 300)}` : ''}`,
    try: `${e.next ? `${String(e.next).slice(0, 200)}; ` : ''}you are out of the line: to wait again, from the back: \`${again}\`` };
  if (e.what !== 'ended') return null;
  const why = String(e.why ?? '');
  return { kind: 'member', what: 'line-left', ...at, why,
    ...(why === LAPSED ? { note: `you lost your turn: the place was offered to you and not taken within ${OFFER_S} s`, try: `to wait again, from the back: \`${again}\`; or end the turn` }
      : /expired|target-gone|no-way/.test(why) ? { note: 'you are no longer in line', try: `\`look\`; to wait again: \`${again}\`` }
        : { note: 'you left the line' }) };
}
