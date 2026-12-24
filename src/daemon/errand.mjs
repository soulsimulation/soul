// soulsimulation/soulsimulation#10194: the act an agent sent while its plan was paused. An owner's message pauses a
// running plan (../schedule/plan-run.mjs); the turn that serves it sends an act and ends, so whether the plan goes on is
// often still open when that act ends. Then the end needs one more turn, also when it closed the message: told to
// nobody, the plan stayed paused and the Soul stood where the act left it until something else came.
//
// - Only the newest such act counts, and only while the plan is paused: `plan go`, `plan stop` or a new plan settles it
//   (`settled`). An act the agent waits for itself (`--wait`) is no errand: that command's answer has the end, and the
//   paused plan. With no paused plan nothing is handed.
// - The end is handed, never acted on: the client does not carry the plan on, whatever the owner said.
// - Kept in the Soul's state beside the queue and the cursor, in one write: a restart neither loses the end nor hands it twice.
// - An end that never comes (lost while the client was off, or never sent) is handed as `unknown` once it is overdue,
//   as a plan's own step is; a later one is then not handed again.

import { OVERDUE_MS } from '../schedule/plan.mjs';

export const DECIDE = 'plan go | plan stop';

export class Errand {
  /** `state`: the Soul's kept state, which holds `errand`; `plan()`: its plan now, or null. */
  constructor(state, plan) { this.state = state; this.plan = plan; }
  get #paused() { const p = this.plan(); return p?.status === 'paused' ? p : null; }

  /** The agent sent act `sequence`, for message `id` or null. `waits`: it reads the act's end itself. Whether it changed anything. */
  sent(sequence, id, now, { waits = false } = {}) {
    const had = this.settled();
    if (waits || !this.#paused) return had;
    this.state.errand = { sequence, for: id ?? null, by: now + OVERDUE_MS };
    return true;
  }

  /** The plan was decided on, or a newer act went. Whether there was an errand. */
  settled() { const had = this.state.errand !== undefined; delete this.state.errand; return had; }

  /** Whether the end of act `sequence` still leaves a paused plan to decide on. */
  open(sequence) { return this.#paused !== null && this.state.errand?.sequence === sequence; }

  /** The message act `sequence` was sent for (null: none), or undefined when it is not the errand. */
  forOf(sequence) { const e = this.state.errand; return e?.sequence === sequence ? e.for : undefined; }

  /** The paused plan the end of act `sequence` leaves to decide on, as its line says it, or null. */
  planAt(sequence) {
    return this.open(sequence) && !this.state.errand.unknown ? this.paused() : null;
  }

  /** The paused plan as the end's line says it, and the answer of an act sent meanwhile; null when none is paused. */
  paused() {
    const p = this.#paused;
    return p && { id: p.id, status: p.status, what: p.paused?.what ?? null, ...(p.steps?.[p.step] ? { on: p.steps[p.step].text } : {}),
      say: 'your plan is still paused: plan go carries on, plan stop ends it; what your owner asked comes first' };
  }

  /** An answer of the world: a progress answer moves the time it is due, a final one ends the wait. Whether it changed anything. */
  answered({ sequence, answer, left_ms: left }, now) {
    const e = this.state.errand;
    if (!e || e.sequence !== sequence) return false;
    if (answer !== 3) e.ended = true;
    else if (left !== undefined) e.by = now + left + OVERDUE_MS;
    else return false;
    return true;
  }

  /** The line of an end that never came, once, or null. `closed(id)`: how the message closed, or null. */
  overdue(now, closed) {
    const e = this.state.errand, plan = e && !e.ended && !e.unknown && now >= e.by ? this.planAt(e.sequence) : null;
    if (!plan) return null;
    e.unknown = true;
    return { kind: 'act-end', sequence: e.sequence, for: e.for, phase: 'unknown', detail: 'no end of this act was heard: look says where you are', closed: closed(e.for), plan, try: DECIDE };
  }
}
