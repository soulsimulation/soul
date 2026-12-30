// The plan's runner (K28, #6079): the part of the Soul's background process that runs a plan (`./plan.mjs`) with no
// model turn between steps. The daemon makes one and gives it what it needs as functions (`deps`), so this file holds
// the rules and the daemon only the wiring:
//
//   now()                        the clock, ms
//   paused()                     true while nothing automatic may be sent (automation paused, the owner's stop)
//   check(acts)                  async: the ranked acts sifted by the local check, `{keep, dropped, resolved, listed}`, as `act`
//                                reads them (a name as the one thing it names, `resolved`: what it meant); throws a
//                                wrong form by name (`code`, `try`, `choices`), handed back as the step refused
//   send(keep, listed)           sends the kept acts as one automatic intent (`listed`: with the dropped ones, whose
//                                pace counts too); `{sequence}`; throws by name
//   rise(keep, {refused})        async: the rise the kept acts wait for, as `act --wait` rises first (a walk, a sit or a
//                                lie the world would refuse while the Soul sits or lies), as acts for `send`; or null.
//                                `refused`: the world has just refused them as held (soul#196), so no local check asks
//   read(words)                  soulsimulation#11826: a command's words as the request it is, or throws its refusal by name
//   command(words)               async: that command, sent as a turn's own is; its answer (`{ok, sequence}`, `{ok: false, code, detail}`)
//   near(sequence)               async: the walk a command refused as out of reach asks for first (`walk:<...>`), or null
//   ended(sequence)              the final answer already come to one of this Soul's intents, `{answer, reason, detail}`, or null
//   numbers()                    `{sequence, next, sent, unanswered}`: the newest numbered, the one the next act takes
//                                (else one more), the newest handed to a socket, and those sent and not yet answered
//   achieved(answer, reason)     whether a final answer is the act done
//   worldDeadline('HH:MM')       the real ms of the next such world time on the published calendar, or null
//   filter(question)             the filter's answer now (`./filter.mjs`), or null while the copy is not current
//   handBack(item)               the item into the wake queue, for the agent's next turn (charged to the one budget)
//   skipped(run)                 souls#7216: a routine's run that ended at a refused step, with no turn (counted, listed)
//   served(id, state, outcome)   closes the owner's message a plan was set for (`--for`), at the plan's end
//   log(line)
//
// - **Never twice.** An act's sequence is reserved and written to the file before it is sent. Started again with a
//   step marked sent: a sequence never numbered, or never handed to a socket, never reached the world and is sent
//   afresh; one sent and still unanswered is waited for; one answered while the client was off is handed back
//   (`unconfirmed`), never guessed.
// - **Never silent.** A wait on an event or a condition has a limit; an act with no final answer OVERDUE_MS after its
//   declared end is handed back.

import { matches } from '../match/match.mjs';
import { ON_TIME_MS } from './schedule.mjs';
import { STEPS_MOST, advance, does, go, handBack, mayPass, newPlan, overdueAt, readPlan, stateOf, stopPlan, waitEnd, writePlan } from './plan.mjs';
import { Refused } from '../match/match.mjs';
import { stoppedWords } from '../check/words.mjs';
import { whyShown } from '../soul/clean.mjs';

/** A world's refusals of a move whose body is held where it is: a rise may free it (soul#196). */
export const HELD = ['resource-held', 'place-already-held'];
/**
 * souls#7441: how long a step whose name was not looked up because the copy was not yet current waits for the copy,
 * checked again at each beat. The beat confirms a connected copy every 3 to 5 s, so this is several chances.
 */
export const COPY_WAIT_MS = 30_000;

export function planRunner(file, self, deps) {
  const nextNumber = () => { const n = deps.numbers(); return n.next ?? n.sequence + 1; };
  let plan = readPlan(file);
  let busy = false, again = false;
  // souls#7441: when the step now checked first met a copy not yet current, `{cur, at}`. In memory only: a restart, a
  // pause or another step starts the wait afresh, so time the step was not checked never counts against it.
  let copyWait = null;
  const save = () => { writePlan(file, plan); deps.over?.(plan); };
  const back = (what, extra, now) => {
    const item = handBack(plan, what, extra, now);
    save();
    // souls#7159: a routine's run that finished wakes no one unless its routine says `tell end`
    if (!(what === 'finished' && plan.routine && !plan.routine.tellEnd)) deps.handBack(item);
    deps.log(`plan ${plan.id}: ${what}${what === 'finished' || what === 'ended' ? '' : ` at step ${plan.step + 1}`}`);
    // souls#7174: a plan set for an owner's message closes it at its end (an outcome is a name: the mailbox takes no spaces)
    if (plan.for !== undefined && (what === 'finished' || what === 'ended')) deps.served?.(plan.for, what === 'finished' ? 'done' : 'failed', `plan-${what}`);
  };
  // souls#7216: a refused step. A routine's run whose routine says `refused skip` (its default) ends there, is counted
  // and listed, and wakes no one: the next repeat runs. `wake` and `stop`, and every plan the agent set, are handed back.
  // soulsimulation#9535: a plan set with `--refused skip` goes on past it where `mayPass` allows: no turn, and what was
  // skipped and why stays in the plan's state for the next turn and the owner. The next step starts at once.
  const refused = (extra, now) => {
    if (!plan.routine && mayPass(plan, extra)) {
      deps.log(`plan ${plan.id}: refused at step ${plan.step + 1} (${extra.reason}); skipped, it goes on`);
      advance(plan, now, { skipped: true, refused: String(extra.reason), ...(extra.detail ? { detail: whyShown(extra.detail) } : {}) });
      save();
      again = true;
      return;
    }
    if (!plan.routine || (plan.routine.refused ?? 'skip') !== 'skip') { back('refused', extra, now); return; }
    handBack(plan, 'refused', extra, now);
    plan.status = 'skipped';
    save();
    deps.skipped?.({ routine: plan.routine.name, entry: plan.routine.entry, plan: plan.id, step: plan.step + 1, ...extra, at: new Date(now).toISOString() });
    deps.log(`plan ${plan.id}: refused at step ${plan.step + 1}; routine ${plan.routine.name} skips this run`);
  };

  /** One step's work; true when the plan moved on and the next step may start now. */
  async function once() {
    const p = plan;
    if (!p || p.status !== 'running') { copyWait = null; return false; }
    const now = deps.now();
    if (now > p.endsAt) { back('ended', {}, now); return false; }
    if (p.step >= p.steps.length) { back('finished', {}, now); return false; }
    if (deps.paused()) { copyWait = null; return false; }
    const s = p.steps[p.step];
    let cur = p.current;
    if (!cur || cur.n !== p.step) {
      cur = p.current = { n: p.step, startedAt: now };
      if (s.ms !== undefined) cur.until = now + s.ms;
      if (s.at !== undefined) cur.until = s.at;
      if (s.world !== undefined) cur.until = deps.worldDeadline(s.world);
      if (s.event || s.filter) cur.limitAt = now + s.limitMs;
      save();
    }
    if (s.kind === 'wake') { back('wake', { note: s.note }, now); return false; }
    if (s.kind === 'wait') {
      // A world time waits for the copy's calendar; then it is a real time like the others.
      if (s.world !== undefined && (cur.until === null || cur.until === undefined)) {
        cur.until = deps.worldDeadline(s.world);
        if (cur.until === null || cur.until === undefined) return false;
        save();
      }
      const holds = s.filter ? deps.filter(s.filter) : null;
      if (s.filter && holds === null && now < cur.limitAt) return false;
      const end = waitEnd(s, cur, now, { hit: cur.hit === true, holds });
      if (!end) return false;
      if (end.overdue) { back('overdue', {}, now); return false; }
      advance(p, now, { ...(end.late > ON_TIME_MS ? { lateMs: end.late } : {}), ...(end.found ? { found: end.found } : {}) });
      save();
      return true;
    }
    // An act.
    // soulsimulation#11826: the walk a command's refusal asks for (`near`) runs as an act of the same step; then the command again
    const walking = cur.walk !== undefined && !cur.walked, asAct = s.kind === 'act' || walking;
    if (cur.answer) {
      if (cur.answer.ok && walking) {
        p.current = { n: cur.n, startedAt: cur.startedAt, walk: cur.walk, walked: true };
        save();
        return true;
      }
      const walk = cur.answer.ok || asAct || cur.walked ? null : await deps.near?.(cur.sequence);
      if (plan !== p || p.status !== 'running' || p.current !== cur) return false; // changed meanwhile
      if (walk) {
        p.current = { n: cur.n, startedAt: cur.startedAt, walk };
        save();
        return true;
      }
      if (cur.answer.ok) { advance(p, now, cur.resolved ? { resolved: cur.resolved } : {}); save(); return true; }
      // soul#196: a step the world refused as held, sent with no rise before it (the local check saw nothing to rise
      // from), rises first and goes once more if the Soul sits or lies; else the refusal is handed back as it came
      if (!asAct || !HELD.includes(cur.answer.reason) || cur.rise || cur.held) {
        refused({ reason: cur.answer.reason ?? cur.answer.answer, ...(cur.answer.detail ? { detail: cur.answer.detail } : {}) }, now);
        return false;
      }
      cur.held = cur.answer;
      delete cur.answer; delete cur.sequence; delete cur.sentAt; delete cur.endsBy;
      save();
    }
    if (cur.sequence !== undefined) {
      if (now >= overdueAt(cur)) back('overdue', {}, now);
      return false;
    }
    if (!asAct) return command(p, s, cur, now);
    // soul#194: a step the world would refuse while the Soul sits or lies rises first, as `act --wait` does: the rise
    // is sent and waited for, then the step is checked and sent
    if (cur.rise && !cur.rise.answer) {
      if (now >= overdueAt({ ...cur.rise, overdueFrom: cur.overdueFrom })) back('overdue', {}, now);
      return false;
    }
    if (cur.rise && !cur.rise.answer.ok) {
      const r = cur.rise.answer;
      // soul#196: a rise sent for the world's own refusal of the step: that refusal is handed back, the rise's as detail
      if (cur.held) refused({ reason: cur.held.reason, rise: true, detail: `${cur.held.detail ? `${cur.held.detail}; ` : ''}the rise was refused ${r.reason ?? r.answer}${r.detail ? `: ${r.detail}` : ''}`.slice(0, 300) }, now);
      else refused({ reason: r.reason ?? r.answer, rise: true, ...(r.detail ? { detail: r.detail } : {}) }, now);
      return false;
    }
    // souls#6651: a step that names its thing is read as `act` reads it; one it cannot read (two at the top, nothing
    // found) is handed back with the choices, never guessed
    let checked = null, wrong = null;
    try { checked = await deps.check(walking ? [cur.walk] : s.acts); } catch (e) { if (!e?.code) throw e; wrong = e; }
    if (plan !== p || p.status !== 'running' || p.current !== cur || cur.sequence !== undefined) return false; // changed while checked
    if (wrong) {
      const named = { detail: whyShown(wrong.message), ...(wrong.try ? { try: wrong.try } : {}), ...(wrong.choices ? { choices: wrong.choices } : {}) };
      // souls#7441: a name not looked up because the copy was not yet current is not the name's fault: the step waits
      // for the copy and is checked again at the next beat. A copy still not current after COPY_WAIT_MS is handed back
      // by that cause (`copy-not-current`), never as the name's.
      if (wrong.stale) {
        if (copyWait?.cur !== cur) {
          copyWait = { cur, at: now };
          deps.log(`plan ${p.id}: step ${p.step + 1} waits for the copy to be current`);
        }
        if (now < copyWait.at + COPY_WAIT_MS) return false;
        copyWait = null;
        refused({ reason: 'copy-not-current', ...named }, now);
        return false;
      }
      refused({ reason: wrong.code, ...named }, now);
      return false;
    }
    copyWait = null;
    const { keep, dropped, resolved, listed } = checked;
    if (resolved?.length) cur.resolved = resolved.length === 1 ? resolved[0] : resolved;
    // #8435: each dropped act in words, by its form; the reasons as they are in `reasons`
    if (!keep.length) { refused({ reason: 'stopped-locally', detail: stoppedWords(dropped), reasons: dropped.map((d) => d.reason) }, now); return false; }
    const rise = cur.rise ? null : await deps.rise?.(keep, { refused: cur.held !== undefined });
    if (plan !== p || p.status !== 'running' || p.current !== cur || cur.sequence !== undefined || (rise && cur.rise)) return false;
    if (cur.held && !cur.rise && !rise) {
      refused({ reason: cur.held.reason, ...(cur.held.detail ? { detail: cur.held.detail } : {}) }, now);
      return false;
    }
    if (deps.paused()) return false;
    if (rise) {
      // Reserved and written before it goes, as the step's own act is
      cur.rise = { sequence: nextNumber() };
      save();
      try {
        const { sequence } = deps.send(rise);
        cur.rise = { sequence, sentAt: deps.now() };
        save();
        deps.log(`plan ${p.id}: step ${p.step + 1} rises first, as ${sequence}`);
      } catch (err) {
        delete cur.rise;
        refused({ reason: err.code ?? 'refused', rise: true }, now);
      }
      return false;
    }
    // Reserved and written before it goes: a crash after this never sends it twice.
    cur.sequence = nextNumber();
    save();
    try {
      const { sequence } = deps.send(keep, listed);
      cur.sequence = sequence;
      cur.sentAt = deps.now();
      save();
      deps.log(`plan ${p.id}: step ${p.step + 1} sent as ${sequence}`);
    } catch (err) {
      delete cur.sequence;
      refused({ reason: err.code ?? 'refused' }, now);
    }
    return false;
  }

  /**
   * soulsimulation#11826: a step that is a command of the client's (`set-down`, `say`): run as a turn runs it, its intent waited
   * for as an act's is. `asked` is written before it goes: started again with that and no number, it is not known whether
   * it went, and it is handed back. True when it is done already.
   */
  async function command(p, s, cur, now) {
    if (cur.asked) { back('unconfirmed', {}, now); return false; }
    cur.asked = now;
    save();
    let out;
    try { out = await deps.command(s.words); } catch (e) { out = { ok: false, code: e.code ?? 'refused', detail: e.message }; }
    if (plan !== p || p.current !== cur) return false; // another plan, or this step skipped, meanwhile
    delete cur.asked;
    if (out?.sequence !== undefined && out.ok !== false) {
      Object.assign(cur, { sequence: out.sequence, sentAt: deps.now() });
      const end = deps.ended?.(out.sequence);
      if (end) cur.answer = { ok: deps.achieved(end.answer, end.reason), ...end };
      save();
      deps.log(`plan ${p.id}: step ${p.step + 1} (${s.words[0]}) sent as ${out.sequence}`);
      return p.status === 'running' && cur.answer !== undefined;
    }
    save();
    if (p.status !== 'running') return false; // paused meanwhile: it goes again, or on, with the plan
    if (out?.ok === false) { refused({ reason: out.code ?? out.reason ?? 'refused', ...(out.detail ? { detail: whyShown(out.detail) } : {}), ...(out.try ? { try: out.try } : {}) }, now); return false; }
    advance(p, now);
    save();
    return true;
  }

  /** Runs what can run now: steps that end at once (a passed time, a held condition) follow each other. */
  async function tick() {
    if (busy) { again = true; return; }
    busy = true;
    try {
      for (let k = 0; k <= STEPS_MOST + 1; k++) if (!(await once())) break;
    } catch (e) {
      deps.log(`plan: ${String(e.message ?? e).slice(0, 200)}`);
    } finally {
      busy = false;
      if (again) { again = false; setImmediate(tick); }
    }
  }

  /** Started again: an act marked sent is looked up by its number (see the header). */
  function resume() {
    const cur = plan?.current, s = plan?.steps[plan.step];
    // A rise sent and not answered, or answered while off: dropped, and the step's own check asks again (a Soul that
    // rose is not asked to rise again)
    if (cur?.rise && !cur.rise.answer && !deps.numbers().unanswered.includes(cur.rise.sequence)) { delete cur.rise; save(); }
    if (!cur || !does(s) || cur.sequence === undefined || cur.answer) return;
    if (plan.status !== 'running' && plan.status !== 'paused') return;
    const n = deps.numbers();
    if (cur.sequence > n.sequence || (n.sent ?? 0) < cur.sequence) {
      deps.log(`plan ${plan.id}: step ${plan.step + 1} never reached the world; it goes again`);
      delete cur.sequence; delete cur.sentAt;
      save();
    } else if (!n.unanswered.includes(cur.sequence)) {
      if (plan.status === 'running') back('unconfirmed', { sequence: cur.sequence }, deps.now());
    }
  }

  return {
    get plan() { return plan; },
    tick,
    resume,
    /** An answer to one of this Soul's intents (the daemon's `answer` event). */
    answered(e) {
      const cur = plan?.current;
      if (cur?.rise && !cur.rise.answer && e.sequence !== null && cur.rise.sequence === e.sequence) {
        if (e.answer === 3) { if (e.left_ms !== undefined) { cur.rise.endsBy = deps.now() + e.left_ms; save(); } return; }
        cur.rise.answer = { ok: deps.achieved(e.answer, e.reason), answer: e.answer, ...(e.reason ? { reason: e.reason } : {}), ...(e.detail ? { detail: whyShown(e.detail) } : {}) };
        save();
        tick();
        return;
      }
      if (!cur || e.sequence === null || cur.sequence !== e.sequence || cur.answer) return;
      if (e.answer === 3) { if (e.left_ms !== undefined) { cur.endsBy = deps.now() + e.left_ms; save(); } return; }
      cur.answer = { ok: deps.achieved(e.answer, e.reason), answer: e.answer, ...(e.reason ? { reason: e.reason } : {}), ...(e.detail ? { detail: whyShown(e.detail) } : {}) };
      save();
      tick();
    },
    /** An event near the Soul: a wait for it ends. */
    event(ev) {
      const s = plan?.steps[plan.step], cur = plan?.current;
      if (!s?.event || !cur || cur.n !== plan.step || cur.hit || !matches(s.event, ev, self)) return;
      cur.hit = true;
      save();
      tick();
    },
    /** The owner's message: no new step is sent; the act under way is left to end. */
    owner() {
      if (plan?.status === 'running') back('owner', {}, deps.now());
    },
    /** A body act the agent sent itself: the plan pauses, and the answer says so. */
    hand() {
      if (plan?.status !== 'running') return null;
      plan.status = 'paused';
      plan.paused = { what: 'agent', n: plan.step, at: deps.now() };
      save();
      return { ...stateOf(plan), say: 'your plan is paused by your own act: plan go carries on, plan stop ends it' };
    },
    /** The daemon's `{"op":"plan"}`: `do` set (with `steps`; `routine`, a routine's run), go (with `skip`), stop, or list. */
    op(req) {
      const now = deps.now();
      if (req.do === 'set') {
        const old = plan && (plan.status === 'running' || plan.status === 'paused') ? plan.id : null;
        const next = newPlan(req.steps, now, { ...(req.endsMs ? { endsMs: req.endsMs } : {}), asSet: !req.routine, ...(req.refused !== undefined ? { refused: req.refused } : {}) });
        next.steps.forEach((s, k) => {
          try { if (s.kind === 'do') deps.read?.(s.words); } catch (e) { throw new Refused(e.code ?? 'plan-step-command', `step ${k + 1}: ${e.message}`); }
        });
        if (req.routine) next.routine = req.routine;
        if (req.by) next.by = req.by; // #8804: `owner`, or `me` (the Soul, in an away turn)
        if (old) deps.over?.({ id: old, status: 'stopped' });
        plan = next;
        save();
        if (req.for !== undefined) { plan.for = req.for; save(); } // souls#7174: the owner's message it serves
        tick();
        return { ok: true, plan: stateOf(plan), ...(old ? { replaced: old } : {}) };
      }
      if (req.do === 'go') { go(plan, { skip: req.skip === true }, now); save(); tick(); return { ok: true, plan: stateOf(plan) }; }
      if (req.do === 'stop') { stopPlan(plan, now); save(); return { ok: true, plan: stateOf(plan) }; }
      if (req.do === undefined || req.do === 'list') return { ok: true, plan: stateOf(plan) };
      throw new Refused('plan-unknown-do', 'set, go, stop or list');
    },
  };
}
