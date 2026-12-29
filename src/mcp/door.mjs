// souls#7208: the tool server's fast door. A tool call's words become the request `requestOf` makes from them, the
// one the command line sends, and it goes to the Soul's background process over its socket from this one process, which
// lives as long as the chat: no program is started per call. `act --wait` is the command line's own loop
// (`../cli/act-wait.mjs`), `next` its own reader and the local commands their own modules, all called here. A command
// with more to it than one request and its wait (pair, start, a stream, a join or a carry's steps, the home's commands)
// runs as the command line, once, by `slow(argv)`: the same answer, at the command line's speed.

import { DEFAULT_PKG, call, named, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { chooseCommandSoul, listSouls } from '../home/commands.mjs';
import { actingAs, tryEach, withWho } from '../home/acting.mjs';
import { taggedRequest } from '../away/owner.mjs';
import { helpFor } from '../help/pages.mjs';
import { actEnd, actWaitMs, DAEMON_PATIENCE_MS, reachAgain, riseFirst } from '../cli/act-wait.mjs';
import { commandFirst, local, nextCommand, pendingOffers, requestOf } from '../cli/souls.mjs';
import { refusedAway } from '../cli/request.mjs';
import { MOVED } from '../cli/rule.mjs';
import { sawOwnerAct, sawPaired } from '../home/first-day.mjs';
import { refusalSaid } from '../soul/clean.mjs';

/** The background process's requests answered here in one call (the daemon's op, after the command's renames). */
export const FAST_OPS = new Set(['act', 'look', 'find', 'inspect', 'query', 'catalog', 'context', 'browse', 'batch', 'can',
  'receipt', 'say', 'shout', 'whisper', 'now', 'halt', 'plan', 'ack', 'converse', 'whatson', 'calendar', 'history', 'events',
  'wait', 'wake', 'reflex', 'habit', 'object', 'set-down', 'lie', 'wear', 'leave', 'stats', 'pray', 'prayers', 'away', 'look-set', 'pending']);
/** The local commands answered here: those `local()` serves (the rest have paths of their own in the command line). */
export const FAST_LOCAL = new Set(['help', 'memory', 'remember', 'digest', 'consolidate', 'rule', 'schedule', 'routine', 'listening', 'first']);

const refusal = (e) => ({ ok: false, code: e.code ?? 'failed', detail: refusalSaid(e), ...(e.try ? { try: e.try } : {}), ...(e.ask ? { ask: e.ask } : {}) });

/**
 * One command's answer, in this process when it can be: `{answer, fast}`. `home` is the home this server serves;
 * `slow(argv)` runs the command line (for what is not on the fast path); `env` holds an away turn's ids.
 */
export async function runFast(words, opts) {
  const argv = commandFirst(words, () => listSouls(opts.home)); // as the command line
  const r = await answered(argv, opts);
  // souls#7215: a moved command answers as the command line does, with `moved` naming its `rule` form
  if (r.fast && MOVED[argv[0]] && r.answer && typeof r.answer === 'object') r.answer.moved = MOVED[argv[0]];
  return r;
}
async function answered(argv, { home, env = process.env, slow, signal = null }) {
  const theirs = refusedAway(argv, env); // soulsimulation/soulsimulation#8804, as the command line
  if (theirs) return { fast: true, answer: theirs };
  if (argv[0] === 'next') {
    const lines = [];
    const code = await nextCommand(home, argv.slice(1), null, { write: (text) => lines.push(...text.split('\n').filter(Boolean).map((l) => JSON.parse(l))), signal });
    return { fast: true, answer: { ok: true, exit: code, lines } };
  }
  let asked;
  try { asked = requestOf(argv, env); } catch (e) { return { fast: true, answer: refusal(e) }; }
  const { req } = asked;
  if (asked.refused) return { fast: true, answer: { ok: false, code: asked.refused, detail: asked.detail, ...(asked.ask ? { ask: asked.ask } : {}) } };
  // soulsimulation/soulsimulation#8283: as the command line: the Soul that acts is named, and never the default in silence
  const fast = (asked.local && FAST_LOCAL.has(asked.local)) || FAST_OPS.has(req?.op), acting = fast ? actingAs(home, asked, argv, env) : null;
  if (acting?.refused) return { fast: true, answer: { ...refusal(acting.refused), ...(acting.refused.souls.length ? { try: tryEach(acting.refused.souls, argv) } : {}) } };
  const helped = (a) => { const page = a && typeof a === 'object' ? helpFor(a, argv) : undefined; if (page) a.help = page; return a; };
  if (asked.local && FAST_LOCAL.has(asked.local)) {
    try { return { fast: true, answer: withWho(helped(await local(asked, home, env)), acting) }; } catch (e) { return { fast: true, answer: withWho(refusal(e), acting) }; }
  }
  const waits = asked.wait && !(req?.op === 'act' && !asked.exact);
  if (!req || !FAST_OPS.has(req.op) || waits || (req.op === 'act' && asked.exact) || (req.op === 'pending' && !req.list)) return { fast: false, answer: await slow(argv) };
  try {
    const { soul, resident } = await chooseCommandSoul(home, asked.soul);
    sawPaired(home); // soulsimulation/soulsimulation#8101, as the command line keeps it
    const ask = (r, within) => (resident ? request(runtimeOf(home, soul).socket, taggedRequest(named(r), env), within)
      : call(home, soul, taggedRequest(named(r), env), { pkg: env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms: within }));
    const ms = (req.op === 'wait' ? (req.seconds ?? 30) * 1000 : 0) + DAEMON_PATIENCE_MS;
    let answer;
    if (asked.wait) {
      req.rise = true; // seated, an act waited for rises first, as the command line does
      answer = await actEnd(ask, await ask(req, ms), { ms: actWaitMs(req), mail: true, early: !(req.acts ?? []).some((a) => /^for=\d+$/.test(String(a))) });
      answer = await riseFirst(ask, req, answer, { ms: actWaitMs(req) });
      // soul#424: refused with a place to stand, as the command line: the walk there (a rider: its stop), the act again once
      answer = await reachAgain(ask, req, answer, { signal });
    } else answer = await ask(req, ms);
    if (['act', 'say'].includes(req.op) && answer && typeof answer === 'object' && answer.ok !== false) sawOwnerAct(home, { forId: req.for ?? asked.forId ?? null });
    // souls#6430, souls#8014: live listening and starting with the computer, in `pending` alone, as the command line
    // has them (soulsimulation/soulsimulation#8101: once the owner has spoken, each once per home).
    if (req.op === 'pending' && answer && typeof answer === 'object') Object.assign(answer, pendingOffers(home, soul, { skill: false }));
    if (asked.now !== undefined && answer && typeof answer === 'object') answer.now = await ask({ op: 'now', text: asked.now }, DAEMON_PATIENCE_MS);
    return { fast: true, answer: withWho(helped(answer), acting) };
  } catch (e) {
    return { fast: true, answer: withWho(refusal(e), acting) };
  }
}
