// The numbers this client's intents go to the world under. An act held for a sign-in is told its agent under one
// number, and goes under a later one if another client of the Soul numbered past it meanwhile. Its agent keeps the
// number it was told; a stop, which names the act it ends, has to name the world's.
import { ageWords } from './age.mjs';

/** How many are kept: a renumbered act may stay open for an hour (a follow), and few are renumbered. */
const KEPT = 200;

/** `known`: `[told, the world's]` of the orders a process before this one left open. */
export function worldNumbers(known = []) {
  const numbers = new Map(known); // the number told -> the world's
  return {
    /** The world's number of the intent told as `sequence`. */
    of: (sequence) => numbers.get(sequence) ?? sequence,
    /**
     * Numbers the held intents (`queued`, oldest first) after `newest`, each written again (`build`) under its new
     * number; `alias` (the world's -> the one told) is kept with them. → the last number given.
     */
    after(newest, queued, alias) {
      let next = newest;
      for (const q of queued) {
        next++;
        if (q.world !== undefined) delete alias[String(q.world)]; // numbered after an earlier sign-in that dropped
        numbers.delete(q.sequence);
        numbers.set(q.sequence, next); // before the next one is written: a stop held behind its follow names it
        if (numbers.size > KEPT) numbers.delete(numbers.keys().next().value);
        q.bytes = q.build(next);
        q.world = next;
        alias[String(next)] = q.sequence;
      }
      return next;
    },
  };
}

/** How many spans of unsent numbers are kept: one for each client that ended while it held acts, or act refused here. */
const SPANS_KEPT = 64;

/**
 * Which acts this Soul's clients told a number and never got to the world, kept in the Soul's `state` (`unsent`), so that
 * it is known however often the client starts again (`state.sent` alone is raised past the held ones at each start). Made
 * once, as a client starts, from what the one before it wrote: what it had numbered past the newest it sent, it held.
 * `foreign`'s numbers are another client's, and an act held under a later number (`alias`) is kept by the one told.
 *
 * A file of a client from before this says it of its last start only: up to `unknown`, a number not in a span is not known.
 */
export function unsentActs(state) {
  const kept = state.unsent ??= { unknown: state.sent ?? state.sequence, spans: [] };
  const never = (n) => kept.spans.some(([a, b]) => n >= a && n <= b);
  function add(from, to = from) {
    if (from > to) return;
    const spans = [];
    for (const [a, b] of [...kept.spans, [from, to]].sort((x, y) => x[0] - y[0])) {
      const last = spans.at(-1);
      if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b); else spans.push([a, b]);
    }
    while (spans.length > SPANS_KEPT) kept.unknown = Math.max(kept.unknown, spans.shift()[1]);
    kept.spans = spans;
  }
  const newest = Math.max(state.sent ?? 0, kept.unknown);
  let from = newest + 1;
  for (const [a, b] of [...state.foreign].sort((x, y) => x[0] - y[0])) {
    if (b < from) continue;
    add(from, Math.min(a - 1, state.sequence));
    from = b + 1;
  }
  add(from, state.sequence);
  for (const [world, told] of Object.entries(state.alias)) if (Number(world) > newest) add(told);
  return {
    /** The newest number that may have gone to the world from a client before this one. */
    before: newest,
    /** Keeps that the act told as `sequence` never came to the world. The caller saves. */
    add: (sequence) => add(sequence),
    /** Whether it came there: false, null (not known), or true for any other number. */
    sent: (sequence) => (never(sequence) ? false : sequence <= kept.unknown ? null : true),
  };
}

/** The world's longest order, ms (`follow.mjs`): an act older than that is over. */
const LONGEST_MS = 3_600_000;

/**
 * Why `stop` ends nothing: no act this client sent goes on (`which`: the number asked for, if any). The acts sent before
 * it started (numbers up to `before`; the client before it last wrote its state at `lastAt`) are not known to it, so
 * while one may still go on it says that, and what ends one, and names none to the world. `sent`: whether the act asked
 * for ever came to the world (`unsentActs`; null: not known). Times in ms.
 */
export function noneToStop({ which, sent = true, before, startedAt, lastAt, now }) {
  const none = `no act of yours is going${which === undefined ? '' : ` as ${which}`}`;
  if (which !== undefined && sent === false) return `${none}: it never reached the world`;
  if (!(before > 0) || now - lastAt >= LONGEST_MS || which > before) return none;
  const start = `this client started (${ageWords(now - startedAt)} ago)`, walk = 'ends with a walk of your own: act walk:<place>';
  if (which === undefined) return `no act of yours is going that was sent since ${start}. A follow from before that still goes on ${walk}`;
  const was = sent === null ? `${which} is from before ${start}, and it is not known whether it ever reached the world` : `${which} was sent before ${start}`;
  return `${was}, so \`stop\` cannot end it. A follow that still goes on ${walk}`;
}
