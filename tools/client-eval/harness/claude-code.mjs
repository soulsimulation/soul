// Claude Code under the kit (soulsimulation/soulsimulation#6434): one chat of its headless stream mode
// (`claude -p --input-format stream-json --output-format stream-json`) in the seat's folder, with the cheapest model
// (haiku). Two recipes, chosen by KIT_RECIPE:
//
//   B (default): `next` as a background command; Claude Code tells the chat when it exits; the turn serves, then starts
//     it again as its last step. No idle turns if the app wakes the chat on the exit.
//   A: `stream` under Claude Code's Monitor tool; each line it prints is an event; when the monitor expires (at most
//     10 minutes under `-p`, 30 in the terminal app) the chat starts it again: one idle turn per expiry.
//
// The model is real (the seat's own sign-in: SEAT_CONFIG_DIR, as the engine repository's errands playtest; spend it sparingly);
// the world's minds are fake. HOME is a folder of the seat's own, so nothing of the tester's (memory, settings,
// instruction files, `~/.souls`) reaches the chat; `--setting-sources project` keeps user settings and hooks out. The
// owner's licence is given for this chat only, by the app's own flag (`--allowedTools`): the client's command, and the
// Monitor tool for A. No settings file is written. The standing orders are what the help page tells an agent.
//
// Turns are the stream's own: a turn runs from the record that woke the chat (a task notification, a monitor event, the
// kit's own message) to its `result` record. A turn's lines are the client's JSON lines that reach the chat in it (a
// notice, a task's output, a command's answer); its closes are the `ack <id> … --close` commands that succeeded in it.
//
// KIT_PLUGIN=1 (souls#7210): the chat also loads the Souls plugin for the run (`--plugin-dir`), written for the seat's
// own client (tools/plugin.mjs): its hooks bring the owner's words into each turn and keep a turn going while one is
// unserved. No settings file is written for it either.
//
//   SEAT_CONFIG_DIR=<signed-in Claude config dir> KIT_RECIPE=B node tools/client-eval/harness/kit.mjs run \
//     --dir .local/<fresh> --souls <souls checkout> --harness tools/client-eval/harness/claude-code.mjs
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readSync, openSync, closeSync, fstatSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { writePlugin } from '../../plugin.mjs';

export const MODEL = 'haiku';
/** Monitor's longest watch under `-p` (Claude Code 2.1.337: 10 minutes; 30 in the terminal app). */
export const MONITOR_MS = 600_000;

/** The chat's standing orders for `recipe`: what `help harnesses` and `help awake` tell an agent, nothing more. */
export function orders(client, soul, recipe = 'B') {
  const serve = 'For each line of kind "mail", answer and close it in one command: '
    + `\`${client} ack <id> "<a short reply>" --close done --soul ${soul}\`. For any other line, run \`${client} look --soul ${soul}\` once.`;
  const head = `You keep a Soul (${soul}) answered. Its client is \`${client}\`; every client command takes \`--soul ${soul}\`, one per call, nothing joined or piped.`;
  if (recipe === 'A') {
    return [head,
      `The listener is this exact command, run with your Monitor tool (timeout_ms ${MONITOR_MS}); each line it prints is an event:`,
      `${client} stream --soul ${soul}`,
      serve,
      'Serve each id once; a message is finished only when closed. When the monitor expires, start it again at once: the replay loses nothing. If it ends on its own (your owner said stop), never start it again.',
      'When asked to listen: start the listener as above, then end the turn with one word.',
    ].join('\n');
  }
  return [head,
    'The listener is this exact command, run as a background command (run_in_background, timeout 7200000); never wait for it:',
    `${client} next --soul ${soul}`,
    'When told it exited, read what it printed. Exit 0: serve its lines. ' + serve,
    'Exit 3: start it again, silently. Exit 4 or 1: never start it again.',
    'The last step of every turn that served lines, and the only step when asked to listen: start the listener again as above. Then end the turn with one word.',
  ].join('\n');
}

/** The command line of the chat (after `claude`). */
export function chatArgs({ client, recipe = 'B', model = MODEL, session = null, soul, plugin = null }) {
  const allowed = [`Bash(${client} *)`, ...(recipe === 'A' ? ['Monitor'] : [])];
  return ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--model', model,
    '--setting-sources', 'project', '--strict-mcp-config', '--permission-mode', 'default', '--allowedTools', ...allowed,
    '--append-system-prompt', orders(client, soul, recipe), ...(plugin ? ['--plugin-dir', plugin] : []), ...(session ? ['--resume', session] : [])];
}

const textOf = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((b) => textOf(b?.text ?? b?.content ?? '')).join('\n') : '');
/** The client's JSON lines in a text (a notice, a task's output, a command's answer); the Read tool numbers each line
 *  (`1\t{…}`), so a leading number and tab is not part of the line (souls#7209). */
export const clientLines = (text) => String(text).split('\n').map((l) => l.replace(/^\s*\d+\t/, '').trim())
  // A monitor's event comes wrapped in its notice's tags (`<event>{…}</event>`).
  .map((l) => (l.startsWith('{"') ? l : l.includes('<event>{"') ? l.slice(l.indexOf('{"'), l.lastIndexOf('}') + 1) : l)).filter((l) => l.startsWith('{"'))
  .flatMap((l) => { try { const j = JSON.parse(l); return j && typeof j.kind === 'string' ? [j] : []; } catch { return []; } });

/**
 * Reads the chat's stream, one record at a time (`read(record, at)`), into the kit's `turns`. Returns the reader, with
 * `modelTurns`, `cost`, `denials`, and `onHand`/`onStop` hooks: `onHand(turn)` when a turn first gets a message,
 * `onStop(code)` when the listener ends on its own (4, 1 or 2).
 */
export function reader(turns, { listener = / (next|stream) --soul / } = {}) {
  let turn = null, wokeAt = null, early = []; // lines that came with the wake, before the turn's first record
  const uses = new Map(); // tool_use id → its command
  const r = {
    session: null, modelTurns: 0, cost: 0, denials: 0, onHand: () => {}, onStop: () => {},
    read(m, at) {
      if (m.session_id) r.session = m.session_id;
      if (m.type === 'result') {
        r.cost += Number(m.total_cost_usd ?? 0) - (r.lastCost ?? 0); r.lastCost = Number(m.total_cost_usd ?? 0);
        r.denials += (m.permission_denials ?? []).length;
        turn = null; wokeAt = null; early = [];
        return;
      }
      if (m.type === 'system' && m.subtype === 'task_notification') {
        wokeAt ??= at;
        const code = /exit code (\d+)/.exec(m.summary ?? '')?.[1];
        // The notice names the command by the model's own description; its tool use names the command (souls#7209).
        const what = uses.get(m.tool_use_id) ?? m.description ?? m.summary ?? '';
        if (code && ['1', '2', '4'].includes(code) && listener.test(what)) r.onStop(Number(code));
        take(clientLines(m.summary ?? ''));
        return;
      }
      if (m.type === 'user' && !turn) {
        wokeAt ??= at;
        take([textOf(m.message?.content)].flatMap(clientLines));
        return;
      }
      if (m.type === 'assistant' && !turn) {
        turn = { at: wokeAt ?? at, lines: [], closed: [] };
        turns.push(turn);
        r.modelTurns++;
        const lines = early; early = [];
        take(lines);
      }
      if (!turn) return;
      for (const b of Array.isArray(m.message?.content) ? m.message.content : []) {
        if (b.type === 'tool_use') uses.set(b.id, String(b.input?.command ?? ''));
        if (b.type === 'tool_result') {
          const cmd = uses.get(b.tool_use_id) ?? '';
          const out = textOf(b.content);
          if (!b.is_error && / ack /.test(cmd)) for (const l of turn.lines) if (l.kind === 'mail' && cmd.includes(l.id) && !turn.closed.includes(l.id)) turn.closed.push(l.id);
          if (!/ ack /.test(cmd)) take(clientLines(out));
        }
        if (b.type === 'text' && m.type === 'user') take(clientLines(b.text));
      }
      if (typeof m.message?.content === 'string' && m.type === 'user') take(clientLines(m.message.content));
    },
  };
  const take = (lines) => {
    if (!turn) { early.push(...lines); return; }
    const had = turn.lines.some((l) => l.kind === 'mail');
    for (const l of lines) if (!turn.lines.some((x) => x.id && x.id === l.id && x.kind === l.kind)) turn.lines.push(l);
    if (!had && turn.lines.some((l) => l.kind === 'mail')) r.onHand(turn);
  };
  return r;
}

/**
 * The notices that wake the chat (a monitor's event, a background command's end) as the chat's own transcript records
 * them: the headless stream writes a monitor's event nowhere, only the turn it starts (2.1.337, souls#7209). Polls
 * `<config>/projects/*\/<session>.jsonl` and hands each new notice to `read` as a `user` record; a resumed chat's
 * transcript is read from where it ended (`resumed`). → stop()
 */
export function noticesOf(config, sessionOf, read, { every = 200, resumed = false } = {}) {
  let file = null, at = 0, rest = '';
  const t = setInterval(() => {
    const session = sessionOf();
    if (!session) return;
    let fd;
    if (!file) {
      const dirs = existsSync(join(config, 'projects')) ? readdirSync(join(config, 'projects')) : [];
      const d = dirs.find((x) => existsSync(join(config, 'projects', x, `${session}.jsonl`)));
      if (!d) return;
      file = join(config, 'projects', d, `${session}.jsonl`);
      if (resumed) { try { at = fstatSync(fd = openSync(file, 'r')).size; } catch { /* read from the start */ } finally { if (fd !== undefined) closeSync(fd); fd = undefined; } }
    }
    try { fd = openSync(file, 'r'); const size = fstatSync(fd).size; if (size <= at) return; const buf = Buffer.alloc(size - at); readSync(fd, buf, 0, buf.length, at); at = size; rest += buf.toString('utf8'); } catch { return; } finally { if (fd !== undefined) closeSync(fd); }
    const lines = rest.split('\n'); rest = lines.pop();
    for (const l of lines) {
      let m; try { m = JSON.parse(l); } catch { continue; }
      const c = m?.message?.content;
      if (m?.type === 'user' && typeof c === 'string' && c.includes('<task-notification>')) read({ type: 'user', message: { content: c } }, Date.now());
    }
  }, every);
  return () => clearInterval(t);
}

/** One tiny call through the seat's login: `claude auth status` can say signed in while a real call is refused. */
function preflight(env) {
  const r = spawnSync('claude', ['-p', 'Reply with the single word: ok', '--model', MODEL, '--max-turns', '1', '--setting-sources', 'project'],
    { encoding: 'utf8', input: '', timeout: 120_000, env, cwd: env.HOME });
  if (r.status !== 0 || !/\bok\b/i.test(r.stdout)) throw new Error(`claude-code kit: the seat's first call failed (${r.status}): ${(r.stderr || r.stdout).slice(0, 200)}`);
}

export async function makeHarness({ seat, turns, log = () => {} }) {
  const recipe = process.env.KIT_RECIPE ?? 'B';
  if (!['A', 'B'].includes(recipe)) throw new Error('KIT_RECIPE: A or B');
  if (!process.env.SEAT_CONFIG_DIR) throw new Error('claude-code kit: SEAT_CONFIG_DIR, the signed-in Claude config directory the seat uses');
  if (/\s|'/.test(process.execPath + seat.cliPath)) throw new Error('claude-code kit: the node and client paths must have no spaces or quotes');
  const client = `${process.execPath} ${seat.cliPath}`;
  const home = join(seat.folder, 'home');
  mkdirSync(home, { recursive: true });
  const env = { ...seat.env, HOME: home, CLAUDE_CONFIG_DIR: process.env.SEAT_CONFIG_DIR, LANG: 'en_US.UTF-8', TERM: 'dumb' };
  const version = execFileSync('claude', ['--version'], { encoding: 'utf8', env }).trim().replace(/ \(Claude Code\)$/, '');
  preflight(env);
  const plugin = process.env.KIT_PLUGIN === '1' ? writePlugin(join(seat.folder, 'plugin'), { node: process.execPath, script: seat.cliPath }) : null;
  let chat = null, closed = null, session = null;
  const r = reader(turns);
  const h = {
    name: 'Claude Code', version: `${version}, -p, ${MODEL}${plugin ? ', Souls plugin' : ''}`, recipe, killed: false, stopped: null, killOnNextHand: false,
    /** A: one turn per monitor expiry. B: none. */
    idleTurns: (ms) => (recipe === 'A' ? Math.floor(ms / MONITOR_MS) : 0),
    get modelTurns() { return r.modelTurns; },
    get cost() { return r.cost; },
    get denials() { return r.denials; },
    async start() {
      if (chat) return;
      Object.assign(h, { killed: false, stopped: null });
      r.lastCost = 0; // a new process counts its cost from 0
      // Its own process group, so kill() ends the chat and every command it started, as the app's own exit would.
      const child = spawn('claude', chatArgs({ client, recipe, session, soul: seat.soul, plugin }), { cwd: seat.folder, env, detached: true, stdio: ['pipe', 'pipe', 'ignore'] });
      chat = child;
      closed = new Promise((ok) => child.on('close', ok));
      r.onHand = () => { if (h.killOnNextHand) { h.killOnNextHand = false; h.kill(); } };
      r.onStop = (code) => { h.stopped = { code }; log(`claude-code: the listener ended ${code}`); };
      const stopNotices = noticesOf(process.env.SEAT_CONFIG_DIR, () => (chat === child ? session : null), (m, at) => r.read(m, at), { resumed: Boolean(session) });
      child.on('close', stopNotices);
      createInterface({ input: child.stdout }).on('line', (raw) => {
        let m; try { m = JSON.parse(raw); } catch { return; }
        if (chat !== child) return;
        r.read(m, Date.now());
        if (r.session && r.session !== session) { session = r.session; log(`claude-code: chat ${session}`); }
      });
      child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: 'Listen for your Soul: start the listener now.' } }) + '\n');
    },
    /** Ends the chat's process group (SIGTERM), as closing the app does. */
    async kill() {
      const child = chat;
      chat = null;
      if (child) { try { process.kill(-child.pid, 'SIGTERM'); } catch { /* gone */ } await closed; }
      h.killed = true;
      log(`claude-code: ${r.modelTurns} model turns, $${r.cost.toFixed(3)}, ${r.denials} permission denials`);
    },
  };
  return h;
}
