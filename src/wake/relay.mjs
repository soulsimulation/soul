// souls#6567: `next --relay <app>`, the client as its own relay into an open chat (recipe E). Some apps start no turn
// when a background command ends (Codex 0.163.0: tried), but do start one for a message put into the chat from outside
// (`codex queue --thread <id> --message …`). With a relay, `next` waits as it does; when lines come it queues one
// message into this chat and exits 0; a time limit with nothing waits again, with no exit and no turn.
//
// Only an app of this table: `--relay` takes one of its names and nothing else, and its program is started with an
// argument array, never through a shell, so the one licensed command never runs any other program. A second app is
// one more row, added by the task that measured it.
//
// The message: `souls next:`, then the lines, one JSON line each. An owner's message (`mail`) is carried whole; every
// other line is cut to its kind, Soul and id, and the agent reads the rest with `look`. A queued message reads as the
// person's own words in the chat, so nothing another Soul said is ever put there.
import { execFile } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { harnessCommand } from '../away/runner.mjs';
import { fitLines } from '../cli/fit.mjs';

export const RELAYS = {
  codex: { env: 'CODEX_THREAD_ID', program: 'codex', args: (thread, text) => ['queue', '--thread', thread, '--message', text] },
};
/** The message's fixed start. */
export const RELAY_START = 'souls next:';
/** The message's budget when the home sets none (`output --chars`): the owner's messages first, the rest next time. */
export const RELAY_CHARS = 8000;
/** How long the app's own command may take to queue the message. */
export const RELAY_SEND_MS = 10_000;
const THREAD = /^[A-Za-z0-9-]{1,128}$/;

/** The relay row and this chat's thread for `name`, or `{ refused: { code, detail } }`: a name not in the table, or
 *  no thread (or one that is not letters, digits and dashes) in the environment. */
export function relayOf(name, env = process.env, relays = RELAYS) {
  const relay = Object.hasOwn(relays, name) ? relays[name] : null;
  if (!relay) return { refused: { code: 'next-usage', detail: `--relay takes one of: ${Object.keys(relays).join(', ')}` } };
  const thread = env[relay.env];
  if (!THREAD.test(String(thread ?? ''))) {
    return { refused: { code: 'relay-no-thread', detail: `--relay ${name} runs only inside its chat: ${relay.env} is ${thread ? 'not letters, digits and dashes' : 'not set'} here` } };
  }
  return { relay, thread };
}

/** One printed line of `next` as the message carries it: an owner's message whole, and the line that tells of those let go, any other line its kind, Soul and id. */
export function carried(l) {
  if (l?.kind === 'mail' || l?.kind === 'mail-over') return l;
  if (l?.kind === 'turns') return { kind: l.kind, turns: l.turns, say: l.say }; // soulsimulation#9535: this home's own Souls by name, nobody's words
  return { kind: l?.kind ?? null, soul: l?.soul ?? null, id: l?.id ?? l?.qid ?? l?.wakeId ?? null };
}

/** The message for `lines` (what `next` would print), within `chars` characters (a very long message keeps its start). */
export function messageOf(lines, chars = RELAY_CHARS) {
  const head = `${RELAY_START}\n`;
  return head + fitLines(lines.map(carried), chars ? Math.max(chars - head.length, 1) : null).replace(/\n$/, '');
}

/** The program a relay row names, found on `env`'s PATH as Away finds its harness (`harnessCommand`): on Windows npm's
 *  `codex.cmd` shim is run as its JS entry through this Node, never through a shell (souls#6641). → `{ file, prefix }`,
 *  or null when it is not on the PATH. A path is taken as it is. */
export function programOf(program, env = process.env) {
  if (isAbsolute(program)) return { file: program, prefix: [] };
  try {
    const c = harnessCommand(program, env);
    return typeof c === 'string' ? { file: c, prefix: [] } : c;
  } catch {
    return null;
  }
}

/** Queues `text` into `thread` with the app's own command (its output is not passed through). → `{ ok: true }`, or
 *  `{ ok: false, exit, detail }` (`exit` the program's exit code, null when it did not start or ran over its time). */
export function send(relay, thread, text, { timeoutMs = RELAY_SEND_MS, env = process.env } = {}) {
  return new Promise((ok) => {
    const p = programOf(relay.program, env);
    if (!p) return ok({ ok: false, exit: null, detail: `${relay.program} was not found` });
    execFile(p.file, [...p.prefix, ...relay.args(thread, text)], { timeout: timeoutMs, windowsHide: true, maxBuffer: 1 << 20, env }, (e, _out, err) => {
      if (!e) return ok({ ok: true });
      const exit = typeof e.code === 'number' ? e.code : null;
      const why = e.code === 'ENOENT' ? `${relay.program} was not found` : e.killed ? `${relay.program} took over ${timeoutMs / 1000} s` : `${relay.program} exited ${exit ?? e.signal}`;
      ok({ ok: false, exit, detail: `${why}${String(err ?? '').trim() ? `: ${String(err).trim().slice(0, 160)}` : ''}` });
    });
  });
}

/**
 * The relay's loop: `read()` runs one `next` and resolves `{ code, lines }` (its exit code, the lines it would print);
 * `deliver(lines)` queues them. Lines (0): delivered, then `{ code: 0 }`, or `{ code: 1, failed }` when the app's command
 * failed (the lines were handed and not taken: the next `next` is handed them again at once). Nothing (3): read again.
 * Anything else (stopped, cannot, a signal): `{ code, lines }`, printed as `next` prints them.
 */
export async function relayed(read, deliver, { nothing = 3, signal } = {}) {
  for (;;) {
    const { code, lines } = await read();
    if (code === nothing && !signal?.aborted) continue;
    if (code !== 0) return { code, lines };
    const sent = await deliver(lines);
    return sent.ok ? { code: 0 } : { code: 1, failed: sent };
  }
}
