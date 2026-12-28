// souls#7216: a Soul's client starts again with the computer, on the owner's yes. Today a Soul's background process
// is started by the first command a chat runs; after a restart nothing starts it, and its routines stop without a
// word. souls#8014: once a Soul of the home has work of its own (listening on, or a rule), `pending` carries
// `startup`: the question the agent asks once, with its app's question form, in a turn with no request of its owner's
// to answer; never in a reply to one (it had come with `listening yes`, and so ended every first reply). On the
// owner's yes, `automation startup yes` writes the per-system start entry (`../away/install.mjs`, `installStartJob`): as the owner logs in, the OS runs `automation startup run`,
// which starts the background process of each Soul with work of its own (a rule of any kind, or listening on) and does
// nothing else: no model, no turn, no agent run. `automation startup no` takes the entry away, in one command.
//
//   <home>/startup/answer.json   the owner's answer and when (`{answer: 'yes'|'no', at}`); with none, the question
//                                is still to ask
//   <home>/startup/launch.*      the launcher the entry runs (and on Linux and Windows the entry's own file)

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { uptime } from 'node:os';
import { join } from 'node:path';
import { installStartJob, jobLoaded, removeJob, startArea, startJobOf } from '../away/install.mjs';
import { readSchedule } from '../schedule/schedule.mjs';
import { listeningOf } from '../daemon/stream-lines.mjs';
import { runtimeOf, soulsWithTokens } from './home.mjs';

const answerFile = (home) => join(startArea(home), 'answer.json');
const schedulePath = (home, soul) => join(home, 'souls', soul, 'memory', 'schedule.md');

/** The owner's kept answer, `{answer, at}`, or null while it is still to ask. */
export function startupOf(home) {
  try { const a = JSON.parse(readFileSync(answerFile(home), 'utf8')); return ['yes', 'no'].includes(a?.answer) ? a : null; } catch { return null; }
}

/** The question, as `pending` carries it while the owner has not answered: asked once, with the app's question form. */
export const STARTUP_ASK = {
  ask: 'Should your Souls start again by themselves when this computer starts? Only their background processes start (no model, no turn): their routines and rules go on after a restart.',
  yes: 'automation startup yes', no: 'automation startup no',
  how: 'ask your owner once with your app\'s question form, in a turn with no request of theirs to answer, never in your reply to one; run the command of their answer',
};
/**
 * `{startup: STARTUP_ASK}` for `pending` while the owner has not answered and a Soul of the home has work the start
 * entry would start (`startupSouls`), else nothing. souls#8014: only `pending` carries it.
 */
export const startupAsk = (home, souls) => (startupOf(home) || !startupSouls(home, souls).length ? {} : { startup: STARTUP_ASK });

/** A repeating schedule entry: `every …` (a weekday, a day or an interval). */
export const repeats = (e) => Boolean(e.every || e.interval);
export const repeatingOf = (home, soul) => readSchedule(schedulePath(home, soul)).entries.filter(repeats);

/** What a Soul's client saved, or null: it never ran, or the file cannot be read. */
const savedOf = (home, soul) => { try { return JSON.parse(readFileSync(runtimeOf(home, soul).state, 'utf8')); } catch { return null; } };
/** Whether a Soul has a rule that lives there: a habit, a standing yes to an offer, a wake rule. */
function keepsRules(s, now) {
  const lasts = (r) => !Number.isFinite(r?.expiresAt) || r.expiresAt > now;
  return [s?.habits?.rules, s?.wake?.rules, s?.reflex?.rules?.filter((r) => !(r.fired >= r.max))].some((rules) => Array.isArray(rules) && rules.some(lasts));
}
/** Whether a schedule entry has something still to do: it comes again, or has not come (one whose time passed while nothing
 *  ran is still to be told as missed), or the run it began is not over. */
const toCome = (e, marks, now) => { const m = marks[e.key]; return (repeats(e) || !m) ? e.until === null || now <= e.until : Boolean(m.plan) && m.over === undefined; };
/** The Souls whose processes the start entry starts: each with a login, not quit by its owner, and with work of its
 *  own: a rule of any kind (`rule`) with something still to do, or its owner's yes to listening. */
export function startupSouls(home, souls = soulsWithTokens(home), now = Date.now()) {
  return souls.filter((soul) => {
    if (existsSync(runtimeOf(home, soul).quit)) return false;
    const saved = savedOf(home, soul), marks = saved?.schedule?.marks ?? {};
    return readSchedule(schedulePath(home, soul)).entries.some((e) => toCome(e, marks, now)) || listeningOf(join(home, 'souls', soul))?.answer === 'yes' || keepsRules(saved, now);
  });
}

/** `automation startup run`, what the entry runs: each such Soul's process asked `status`, which starts it. `peek`: nobody
 *  reads these answers, so what is told once (what was missed meanwhile) waits for the next one that somebody does. */
export async function startupRun(home, { call, souls = startupSouls(home) }) {
  const started = [], failed = [];
  for (const soul of souls) {
    if (existsSync(runtimeOf(home, soul).quit)) continue; // its owner quit it while the ones before it started
    try { const r = await call(home, soul, { op: 'status', peek: true }); (r?.ok === false ? failed : started).push(r?.ok === false ? { soul, code: r.code ?? 'refused' } : soul); }
    catch (e) { failed.push({ soul, code: e.code ?? 'failed' }); }
  }
  return { ok: failed.length === 0, started, ...(failed.length ? { failed } : {}) };
}

/** What `automation` shows: the answer, the entry's file and whether the OS holds it. */
export async function startupView(home, { platform = process.platform, agentsDir, exec, uid } = {}) {
  const kept = startupOf(home);
  let job = null;
  try { job = startJobOf({ home, platform, agentsDir }); } catch { /* not a system it has an entry for */ }
  const written = Boolean(job && existsSync(job.file));
  const loaded = written ? await jobLoaded({ job, ...(exec ? { exec } : {}), ...(uid !== undefined ? { uid } : {}) }) : false;
  return { answer: kept?.answer ?? null, at: kept?.at ?? null, entry: written ? { id: job.id, file: job.file, loaded } : null,
    say: kept?.answer === 'yes' ? (written ? 'Your Souls\' background processes start with this computer; automation startup no stops that.' : 'Your owner said yes, but the start entry is not there: automation startup yes writes it again.')
      : kept?.answer === 'no' ? 'Your Souls do not start with this computer; the next command of a chat starts them.' : 'Not asked yet: ask your owner once (automation startup yes|no).' };
}

/** `automation startup yes|no`: the owner's answer kept, and the start entry written or taken away. */
export async function setStartup(home, answer, { now = Date.now(), install = installStartJob, remove = removeJob, platform = process.platform, agentsDir, ...rest } = {}) {
  let done;
  if (answer === 'yes') done = await install({ home, platform, agentsDir, ...rest });
  else done = await remove({ home, platform, ...rest, job: startJobOf({ home, platform, agentsDir }) });
  mkdirSync(startArea(home), { recursive: true, mode: 0o700 });
  writeFileSync(answerFile(home), JSON.stringify({ answer, at: new Date(now).toISOString() }) + '\n', { mode: 0o600 });
  return answer === 'yes'
    ? { ok: true, startup: 'yes', entry: { id: done.id, file: done.file }, say: 'Your Souls\' background processes now start with this computer, at your login. If it asks permission for background work, approve it. automation startup no takes it away.' }
    : { ok: true, startup: 'no', removed: done.files ?? [], say: 'Your Souls no longer start with this computer; the next command of a chat starts them.' };
}

/**
 * For `doctor`: each Soul with a repeating rule whose client has not run since the computer started (its saved state
 * is older than the start, or missing): its routine waits for the next command of a chat, or the start entry.
 */
export function notStartedSinceBoot(home, souls, { now = Date.now(), bootAt } = {}) {
  const out = [];
  for (const soul of souls) {
    const rules = repeatingOf(home, soul);
    if (!rules.length || existsSync(runtimeOf(home, soul).quit)) continue; // one its owner quit is left quit
    // A sandboxed agent app may refuse the machine's uptime: then nothing is said, never a guess.
    if (bootAt === undefined) { try { bootAt = now - uptime() * 1000; } catch { return out; } }
    let at = null;
    try { at = statSync(runtimeOf(home, soul).state).mtimeMs; } catch { /* never ran */ }
    if (at !== null && at >= bootAt) continue;
    out.push({ soul, rules: rules.map((e) => e.name ?? e.id), lastRan: at === null ? null : new Date(at).toISOString() });
  }
  return out;
}
