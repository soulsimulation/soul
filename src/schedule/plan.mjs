// Plans (K28, #6079; v2/docs/automation-contract.md section 3): an ordered list of steps the client's background
// process runs by itself, with no model turn between them. One plan per Soul, at most 20 steps, dropped at its end time
// (24 hours unless given).
//
//   plan '<step>' '<step>' ... [--ends <n>s|m|h] [--for <message id>] [--refused skip]
//                                                    a new plan (it replaces the one before); `--for`: it serves that
//                                                    owner's message, closed done at its end (failed at its end time);
//                                                    `--refused skip`: it goes on past a refused act (`mayPass`)
//   plan                                             the plan and the step it is on
//   plan go [--skip]                                 answer a hand-back: carry on (send a refused step again), or skip it
//   plan stop                                        end it
//
// A step, one line each:
//   act <act> [<act> ...]                 a ranked list, as `act` takes it: the first is the act, the rest its fallbacks;
//                                         an act of several words in quotes (`act 'walk:living room'`), a name as `act`
//                                         reads one when the step runs (souls#6651)
//   <act>                                 the same with `act` left out: `take:cup`, `rise`, `walk the bench`
//   say|whisper|shout|set-down|give|wear|lie ...    that command, with its own words and flags (soulsimulation#11826):
//                                         `set-down cup on table`, `say "hi" --to bo`. Every other command is for a turn.
//   wait <n>s|m|h                         a length of time (stored as the real time it ends at)
//   wait until <ISO time>                 a real time
//   wait until world HH:MM                a world time, on the published calendar
//   wait for <event pattern> [within <n>s|m|h]      an event, R9's pattern as JSON (a wake rule's `when`)
//   wait until <filter> [within <n>s|m|h]           a condition: a catalog filter (`./filter.mjs`) that finds something
//   wake <note>                           a wake point: a note to the agent's own future turn
//
// An event or a condition waits one hour unless `within` says otherwise. What the plan hands back (`handBack`) is one
// item for the agent's next turn, with the plan's state. The client never retries a step by itself, and skips one only
// in a plan set with `--refused skip` (soulsimulation#9535), which its state then says, with the reason.
//
// The file, `<home>/souls/<soul>/plan.json`, is written whole (a temporary file, then a rename) before each step
// starts and when it ends. `now` is the caller's clock in ms; this module reads none.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Refused, parseWhen } from '../match/match.mjs';
import { ACTS_MOST } from './schedule.mjs';
import { actsAsSet } from './acts.mjs';
import { parseFilter } from './filter.mjs';

export const STEPS_MOST = 20;
export const ENDS_MS = 86_400_000;
export const LIMIT_MS = 3_600_000;
/** An act with no final receipt this long after its declared end (or its send) is overdue. */
export const OVERDUE_MS = 600_000;
const UNIT = { s: 1000, m: 60_000, h: 3_600_000 };
const DURATION = /^(\d{1,6})(s|m|h)$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
const WORLD = /^world (\d{2}):(\d{2})$/;
const WITHIN = /\s+within (\d{1,6})(s|m|h)$/;

export const planFile = (home, soul) => join(home, 'souls', soul, 'plan.json');

export const durationMs = (text) => {
  const d = DURATION.exec(String(text ?? '').trim());
  return d ? Number(d[1]) * UNIT[d[2]] : null;
};

/** soulsimulation#11826: the client's own commands a step may be: each sends one thing to the world and has an end. */
export const STEP_COMMANDS = new Set(['say', 'shout', 'whisper', 'set-down', 'give', 'wear', 'lie']);
/** The acts said by their word alone, and any act with its thing (`take:cup`, `eden:walk:a-1`): a step with `act` left out. */
const BARE_ACT = /^(rise|sit_down|lie_down|[a-z][\w-]*:\S.*)$/;
const VERBS = new Set(['act', 'wait', 'wake', ...STEP_COMMANDS]);
/** A step that does something in the world: an act, or a command of the client's. */
export const does = (s) => s?.kind === 'act' || s?.kind === 'do';

/**
 * soulsimulation#11826: steps whose quotes were left out (`plan act take:cup act walk:bench`) as the steps they are: a new one at
 * each word that begins one. Only when the first word stands alone so; else the steps are as they came.
 */
export function stepsOf(words) {
  if (!Array.isArray(words) || words.length < 2 || !['act', 'wait', ...STEP_COMMANDS].includes(words[0])) return words;
  const out = [];
  for (const w of words.map(String)) {
    if (VERBS.has(w) && !['say', 'shout', 'whisper', 'wake'].includes(out.at(-1))) out.push(w);
    else if (/^(act|wait|wake|say|shout|whisper) /.test(w) && !/^(say|shout|whisper|wake)$/.test(out.at(-1))) out.push(w);
    else out[out.length - 1] += ` ${!/\s/.test(w) || /^(wait|wake)\b/.test(out.at(-1)) ? w : w.includes("'") ? `"${w.replaceAll('"', '')}"` : `'${w}'`}`;
  }
  return out;
}

const json = (text, code) => {
  try { return JSON.parse(text); } catch { throw new Refused(code, `${text.slice(0, 60)}: JSON on one line`); }
};

/** souls#6651: a step's words, split on spaces as a shell splits them: what is in single or double quotes keeps its
 *  spaces (`'walk:living room'`, `walk:"living room"`). Null when a quote is not closed. */
export function wordsOf(text) {
  const out = [];
  let w = null, q = null;
  for (const ch of String(text)) {
    if (q) { if (ch === q) q = null; else w += ch; continue; }
    if (ch === "'" || ch === '"') { q = ch; w ??= ''; } else if (/\s/.test(ch)) { if (w !== null) out.push(w); w = null; } else w = (w ?? '') + ch;
  }
  if (q) return null;
  if (w !== null) out.push(w);
  return out;
}

/** One step as written. Refuses by name. */
export function parseStep(text) {
  const t = String(text ?? '').trim();
  if (!t || t.includes('\n')) throw new Refused('plan-step-empty', 'a step is one line');
  const [verb] = t.split(/\s+/);
  if (verb === 'act' || BARE_ACT.test(t)) {
    // (a step always waits for its end: `--wait` says nothing more)
    const rest = wordsOf(verb === 'act' ? t.slice(3) : t)?.filter((w) => w !== '--wait');
    const flag = rest?.find((w) => /^--[a-z]/.test(w));
    if (flag) throw new Refused('plan-step-act', `${flag.slice(0, 40)}: a step's act takes no flag; --for, --ends and --refused go on the plan`);
    if (!rest || rest.some((w) => !w.trim())) throw new Refused('plan-step-act', 'a quote is not closed or holds nothing: act \'walk:<words>\' [...]');
    if (rest.length < 1 || rest.length > ACTS_MOST) throw new Refused('plan-step-act', `act <act> [...] (1 to ${ACTS_MOST})`);
    return { kind: 'act', acts: rest, text: t };
  }
  if (verb === 'wake') {
    const note = t.slice(4).trim().replace(/^"(.*)"$/, '$1');
    if (!note || note.length > 200) throw new Refused('plan-step-wake', 'wake <note>, one line up to 200 characters');
    return { kind: 'wake', note, text: t };
  }
  if (verb === 'walk') return { ...parseStep(`act 'walk:${t.slice(4).replace(/\s--wait$/, '').trim().replaceAll("'", '')}'`), text: t };
  if (STEP_COMMANDS.has(verb)) {
    const words = wordsOf(t)?.filter((w) => w !== '--wait');
    if (!words || words.length < 2) throw new Refused('plan-step-command', `${verb} with its words, quoted as on the command line, and each quote closed`);
    return { kind: 'do', words, text: t };
  }
  if (verb !== 'wait') throw new Refused('plan-step-unknown', `${verb.slice(0, 20)}: a step is act, wait, wake, walk, ${[...STEP_COMMANDS].join(', ')}, or an act as <verb>:<name>; any other command is for a turn of your own`);
  let body = t.slice(4).trim(), limitMs = LIMIT_MS;
  const w = WITHIN.exec(body);
  if (w) { limitMs = Number(w[1]) * UNIT[w[2]]; body = body.slice(0, w.index).trim(); }
  const ms = durationMs(/^\d{1,6}$/.test(body) ? `${body}s` : body); // `wait 30`: seconds, as the command takes them
  if (ms !== null) return { kind: 'wait', ms, text: t };
  if (body.startsWith('for ')) {
    const pattern = parseWhen(json(body.slice(4).trim(), 'plan-step-event'));
    return { kind: 'wait', event: pattern, limitMs, text: t };
  }
  if (body.startsWith('until ')) {
    const what = body.slice(6).trim();
    if (what.startsWith('{')) return { kind: 'wait', filter: parseFilter(json(what, 'plan-step-filter')), limitMs, text: t };
    const wt = WORLD.exec(what);
    if (wt) {
      if (Number(wt[1]) > 23 || Number(wt[2]) > 59) throw new Refused('plan-step-time', what);
      return { kind: 'wait', world: `${wt[1]}:${wt[2]}`, text: t };
    }
    if (ISO.test(what) && !Number.isNaN(Date.parse(what))) return { kind: 'wait', at: Date.parse(what), text: t };
    throw new Refused('plan-step-time', `${what.slice(0, 40)}: an ISO time with its zone, world HH:MM, or a filter as JSON`);
  }
  throw new Refused('plan-step-wait', 'wait <n>s|m|h | wait until <time> | wait until world HH:MM | wait for <pattern> | wait until <filter>');
}

/**
 * soulsimulation#9535: the refusals a plan set with `--refused skip` never passes: the next act would meet the same, or
 * would undo what the Soul does now. Every other refusal is about the one thing or place the step names.
 */
export const NEVER_PASSED = new Set([
  'soul-not-embodied', 'soul-retired', 'body-missing', 'body-gone', 'body-unknown', 'name-first', 'no-copy-yet', // the Soul is not in the world
  'not-permitted', 'not-entitled', 'object.private', // it has no permission
  'token-refused', 'replaced', 'agent.replaced', 'client-too-old', // the world no longer takes this client
  'world-archived', 'copy-not-current', // the world is gone, or cannot be read
  'soul.slow-down', 'agent.slow-down', 'intent.ids-exhausted', // the world takes no act from it now
  'claim-taken', 'left', // the Soul's own newer act has its body: the next step would take it back
]);

/**
 * Whether plan `p` goes on past the act it is on, refused for `reason` (`reasons`: each act's own, where the local check
 * stopped them all): only when set so, never twice in a row (waits between them do not count; an act done does), and
 * only while an act is left after it.
 */
export function mayPass(p, { reason, reasons }) {
  if (p.pass !== true || NEVER_PASSED.has(reason) || (reasons?.length && reasons.every((r) => NEVER_PASSED.has(String(r).replaceAll('_', '-'))))) return false;
  const last = p.done.findLast((d) => does(p.steps[d.n]));
  return last?.refused === undefined && p.steps.slice(p.step + 1).some(does);
}

/** A new plan from its steps' words. Refuses by name; nothing is kept from a plan that does not parse. `asSet`: its acts
 *  are checked as what is being set now (`actsAsSet`); a routine's run, set and kept earlier, runs as it was. `refused`:
 *  what it does at a refused act, `skip` or nothing. */
export function newPlan(texts, now, { endsMs = ENDS_MS, asSet = true, refused = undefined } = {}) {
  if (refused !== undefined && refused !== 'skip') throw new Refused('plan-refused', '--refused skip: go on past a refused act; left out, a refused act stops the plan and wakes you');
  texts = stepsOf(texts);
  if (!Array.isArray(texts) || texts.length < 1 || texts.length > STEPS_MOST) throw new Refused('plan-steps', `1 to ${STEPS_MOST} steps, each one quoted line`);
  const steps = texts.map((x, k) => {
    try { const s = parseStep(x); if (asSet && s.acts) actsAsSet(s.acts); return s; } catch (e) { throw new Refused(e.code ?? 'plan-step', `step ${k + 1}: ${e.message}`); }
  });
  return { v: 1, id: `p${now.toString(36)}`, setAt: now, endsAt: now + endsMs, status: 'running', step: 0, steps, current: null, done: [], paused: null, ...(refused === 'skip' ? { pass: true } : {}) };
}

export function readPlan(file) {
  if (!existsSync(file)) return null;
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; }
}

/** Written whole: a temporary file, then a rename, so a crash leaves the old plan or the new one. */
export function writePlan(file, plan) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(`${file}.tmp`, JSON.stringify(plan) + '\n', { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}

const iso = (t) => (Number.isFinite(t) ? new Date(t).toISOString() : null);

/** The plan's state as a hand-back and `plan` show it: the step it is on, the steps done and left. */
export function stateOf(p) {
  if (!p) return null;
  const s = p.steps[p.step];
  return {
    id: p.id, ...(p.routine ? { routine: p.routine.name } : {}), status: p.status, ...(p.paused ? { what: p.paused.what } : {}),
    ...(s ? { step: p.step + 1, of: p.steps.length, on: s.text } : { of: p.steps.length }),
    ...(p.current?.sequence !== undefined ? { sequence: p.current.sequence } : {}),
    ...(p.current?.until !== undefined ? { until: iso(p.current.until) } : {}),
    ...(p.current?.limitAt !== undefined ? { limit: iso(p.current.limitAt) } : {}),
    ...(p.paused?.note ? { note: p.paused.note } : {}), ...(p.paused?.reason ? { reason: p.paused.reason } : {}),
    ...(p.paused?.detail ? { detail: p.paused.detail } : {}), ...(p.paused?.reasons ? { reasons: p.paused.reasons } : {}), ...(p.paused?.try ? { try: p.paused.try } : {}),
    ...(p.paused?.choices ? { choices: p.paused.choices } : {}),
    ...(p.paused?.lateMs ? { lateMs: p.paused.lateMs } : {}),
    ...(p.pass ? { refused: 'skip' } : {}),
    done: p.done.map((d) => ({ step: d.n + 1, ...(d.skipped ? { skipped: true } : {}), ...(d.refused !== undefined ? { on: p.steps[d.n].text, reason: d.refused, ...(d.detail ? { detail: d.detail } : {}) } : {}), ...(d.lateMs ? { lateMs: d.lateMs } : {}), ...(d.found ? { found: d.found } : {}),
      ...(d.resolved ? { resolved: d.resolved } : {}) })),
    left: p.steps.slice(p.step + (p.status === 'done' ? 0 : 1)).map((x) => x.text),
    ends: iso(p.endsAt), ...(p.for !== undefined ? { for: p.for } : {}),
  };
}

const SAY = {
  wake: 'a wake point: plan go carries on, plan stop ends it, or set a new plan',
  refused: 'a step was refused: plan go sends it again, plan go --skip skips it, plan stop ends it',
  overdue: 'a step is overdue: plan go waits again, plan go --skip skips it, plan stop ends it',
  unconfirmed: 'a sent step was never confirmed (the client restarted): plan go sends it again, plan go --skip skips it',
  owner: 'paused for your owner\'s message: plan go carries on, plan stop ends it',
  agent: 'paused by your own act: plan go carries on, plan stop ends it',
  finished: 'the plan finished: decide what comes next',
  ended: 'the plan reached its end time and was dropped',
};

/**
 * Pauses the plan (or ends it, for `finished` and `ended`) and gives the item the agent's next turn is handed: one
 * `plan` item, charged to the one budget like any wake. It says whose the plan is (`by`, #8804), where the plan does. `extra` is what the step's end said (a reason, a note).
 */
export function handBack(p, what, extra, now) {
  p.paused = { what, n: p.step, at: now, ...extra };
  if (what === 'finished') p.status = 'done';
  else if (what === 'ended') p.status = 'ended';
  else p.status = 'paused';
  const passed = p.done.filter((d) => d.refused !== undefined).length;
  const plan = { ...stateOf(p), say: `${passed ? `${passed} refused step${passed === 1 ? ' was' : 's were'} skipped (\`done\` says which and why); ` : ''}${SAY[what]}` };
  return { rule: `plan:${p.id}`, intentionId: p.id, why: `plan ${p.id}: ${what}${p.paused.note ? `: ${p.paused.note}` : ''}`, count: 1, at: now,
    plan, priority: 'promises', ...(p.by ? { intention: { setAt: iso(p.setAt), by: p.by } } : {}) };
}

/**
 * souls#7159, souls#7216: whether a routine's occurrence (its entry `entry`) may start its run now, with plan `p` the
 * Soul's plan: null (start it); `{busy}` when another plan is under way, or paused and not this routine's (told as
 * missed); `{held}` when this routine says `refused stop` and its own run waits at a refused step (no wake: the agent
 * was handed that run already). This routine's own run paused otherwise is replaced by the new one.
 */
export function occurrenceBlock(p, entry) {
  if (p && (p.status === 'running' || (p.status === 'paused' && p.routine?.entry !== entry))) return { busy: p.id };
  if (p?.status === 'paused' && p.routine?.entry === entry && p.routine.refused === 'stop' && p.paused?.what === 'refused') return { held: p.id };
  return null;
}

/** The step is done: on to the next, or the plan finished. */
export function advance(p, now, extra = {}) {
  p.done.push({ n: p.step, at: now, ...extra });
  p.step++;
  p.current = null;
  p.paused = null;
}

/**
 * `plan go`: carry on from a pause. A refused or unconfirmed act is sent again (its step starts afresh); an overdue
 * step waits again; a wake point is passed; with `skip`, the step it stopped at is skipped. Refuses by name.
 */
export function go(p, { skip = false } = {}, now) {
  if (!p || p.status === 'done' || p.status === 'ended' || p.status === 'stopped' || p.status === 'skipped') throw new Refused('plan-none', 'no plan is paused or running: plan lists it');
  if (p.status === 'running' && !skip) return p;
  const what = p.paused?.what;
  if (skip) advance(p, now, { skipped: true });
  else if (what === 'wake') advance(p, now);
  else if (what === 'refused' || what === 'unconfirmed') p.current = null;
  else if (what === 'overdue' && p.current) {
    if (p.current.limitAt !== undefined) p.current.limitAt = now + (p.steps[p.step].limitMs ?? LIMIT_MS);
    else p.current.overdueFrom = now;
  }
  p.status = 'running';
  p.paused = null;
  return p;
}

/** `plan stop`. */
export function stopPlan(p, now) {
  if (!p || p.status === 'done' || p.status === 'ended' || p.status === 'stopped' || p.status === 'skipped') throw new Refused('plan-none', 'no plan is paused or running');
  p.status = 'stopped';
  p.paused = { what: 'stopped', n: p.step, at: now };
  return p;
}

/** A wait's end, or null while it waits. `holds` is the filter's answer now (for a condition). */
export function waitEnd(s, cur, now, { hit = false, holds = null } = {}) {
  if (s.ms !== undefined || s.at !== undefined || s.world !== undefined) {
    if (cur.until === null || cur.until === undefined) return null;
    return now >= cur.until ? { done: true, late: now - cur.until } : null;
  }
  if (s.event && hit) return { done: true };
  if (s.filter && holds?.ids.length) return { done: true, found: holds.names };
  return now >= cur.limitAt ? { overdue: true } : null;
}

/** When an act step with no final receipt is overdue (ms on the caller's clock). */
export const overdueAt = (cur) => Math.max(cur.overdueFrom ?? 0, cur.endsBy ?? cur.sentAt ?? 0) + OVERDUE_MS;
