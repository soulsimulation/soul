// Codex CLI under the kit (K26, soulsimulation/souls#6077): recipe E with Codex's real model. Codex starts no turn when
// a background command exits (tried on 0.163.0: the command ended, the chat stayed idle), so B is out; a message put
// into the chat from outside (`codex queue --thread <id>`) does start a turn. The relay that runs `next` and queues its
// lines is started by the chat itself, as the last step of each turn, in a background terminal outside the sandbox
// (the sandbox refuses `codex queue` its daemon's socket): one hand per relay, so nothing is handed twice.
//
// The harness here is Codex's own app server (`codex app-server`, the core its terminal app drives) with one chat in
// the seat's folder. The model is real (the owner's Codex sign-in; reasoning effort low); the world's minds are fake.
// The relay's escalation is the one yes the owner gives (Codex asks once a session); the kit gives it, for the session
// only, and counts the asks. Turns are what the app server reports: a turn whose input is the relay's message.
//
//   node tools/client-eval/harness/kit.mjs run --dir .local/<fresh> --harness tools/client-eval/harness/codex.mjs
import { execFileSync, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

/** The relay, as the recipe gives it (`help harnesses`): one `next`, its lines queued into this chat, its exit code. */
export const relay = (next) => `sh -c 'while :; do out=$(${next}); c=$?; [ $c = 3 ] && continue; `
  + `[ $c = 0 ] && codex queue --thread "$CODEX_THREAD_ID" --message "souls next: $out"; exit $c; done'`;

/** The chat's standing orders: what the skill's automation page tells an agent in Codex. */
export const orders = (client, soul) => [
  `You keep a Soul (${soul}) answered. Its client is \`${client}\`; every client command takes \`--soul ${soul}\`.`,
  `The listener is this exact command, started in a background terminal (a short yield; never wait for it) with sandbox_permissions "require_escalated" (it reaches Codex's own queue):`,
  relay(`${client} next --soul ${soul}`),
  'Its lines come back to this chat as a message starting "souls next:". For each line of kind "mail", answer and close it in one command: '
    + `\`${client} ack <id> "<a short reply>" --close done --soul ${soul}\`. For any other line, run \`${client} look --soul ${soul}\` once.`,
  'Serve only the lines of a "souls next:" message that started this turn, never ones from earlier in this chat: one left unserved (the chat was closed) is handed again.',
  'The last step of every turn that served lines, and the only step when asked to listen: start the listener again as above. Then end the turn with one word.',
].join('\n');

export async function makeHarness({ seat, turns, log = () => {} }) {
  // Unquoted: the relay is one single-quoted `sh -c` script.
  if (/\s|'/.test(process.execPath + seat.cliPath)) throw new Error('codex kit: the node and client paths must have no spaces or quotes');
  const client = `${process.execPath} ${seat.cliPath}`;
  const version = execFileSync('codex', ['--version'], { encoding: 'utf8' }).trim().replace(/^codex-cli /, '');
  const settings = ['-c', 'mcp_servers={}', '-c', 'model_reasoning_effort="low"', '-c', 'sandbox_workspace_write.network_access=true', '-c', 'shell_environment_policy.inherit=all'];
  let server = null, closed = null, threadId = null;
  const byTurn = new Map(); // app-server turn id → the kit's turn
  const h = {
    name: 'Codex CLI', version, recipe: 'E', killed: false, stopped: null, killOnNextHand: false, asks: 0, modelTurns: 0,
    async start() {
      if (server) return;
      Object.assign(h, { killed: false, stopped: null });
      const child = spawn('codex', ['app-server', ...settings], { cwd: seat.folder, env: seat.env, stdio: ['pipe', 'pipe', 'ignore'] });
      server = child;
      closed = new Promise((ok) => child.on('close', ok));
      let n = 0; const waits = new Map();
      const write = (m) => { if (server === child) child.stdin.write(JSON.stringify(m) + '\n'); };
      const call = (method, params) => new Promise((ok) => { const id = ++n; waits.set(id, ok); write({ id, method, params }); });
      const started = new Map(); // turn id → when it started
      createInterface({ input: child.stdout }).on('line', (raw) => {
        let m; try { m = JSON.parse(raw); } catch { return; }
        if (m.id !== undefined && !m.method) { waits.get(m.id)?.(m); waits.delete(m.id); return; }
        const p = m.params ?? {};
        // The owner's one yes for the relay, for this session only (never a saved rule).
        if (m.method === 'item/commandExecution/requestApproval') { h.asks++; log(`codex: asks yes for ${String(p.command ?? '').slice(0, 60)}`); write({ id: m.id, result: { decision: 'acceptForSession' } }); return; }
        if (m.id !== undefined) { write({ id: m.id, result: { decision: 'decline' } }); return; }
        if (m.method === 'turn/started') { h.modelTurns++; started.set(p.turn?.id, Date.now()); return; }
        const item = p.item;
        if (m.method !== 'item/completed' || !item) return;
        if (item.type === 'userMessage') {
          const text = (item.content ?? []).map((c) => c.text ?? '').join('');
          if (!text.startsWith('souls next:')) return;
          const lines = text.slice('souls next:'.length).split('\n').map((l) => l.trim()).filter((l) => l.startsWith('{')).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
          const turn = { at: started.get(p.turnId) ?? Date.now(), lines, closed: [] };
          turns.push(turn);
          byTurn.set(p.turnId, turn);
          if (h.killOnNextHand) { h.killOnNextHand = false; h.kill(); }
          return;
        }
        if (item.type !== 'commandExecution') return;
        const cmd = String(item.command ?? '');
        if (cmd.includes('codex queue')) {
          if ([1, 2, 4].includes(item.exitCode)) { h.stopped = { code: item.exitCode }; log(`codex: the relay ended ${item.exitCode}`); }
          return;
        }
        const turn = byTurn.get(p.turnId);
        if (turn && item.exitCode === 0 && / ack /.test(cmd)) for (const l of turn.lines) if (l.kind === 'mail' && cmd.includes(l.id) && !turn.closed.includes(l.id)) turn.closed.push(l.id);
      });
      await call('initialize', { clientInfo: { name: 'souls-kit', version: '0' }, capabilities: null });
      write({ method: 'initialized' });
      const opened = threadId
        ? await call('thread/resume', { threadId, cwd: seat.folder, sandbox: 'workspace-write', approvalPolicy: 'on-request' })
        : await call('thread/start', { cwd: seat.folder, sandbox: 'workspace-write', approvalPolicy: 'on-request', developerInstructions: orders(client, seat.soul) });
      if (opened.error) throw new Error(`codex: ${JSON.stringify(opened.error).slice(0, 200)}`);
      threadId ??= opened.result.thread.id;
      log(`codex: chat ${threadId}`);
      // The agent's own setup: the owner said "listen" (or reopened the chat), and the chat starts its listener.
      await call('turn/start', { threadId, input: [{ type: 'text', text: 'Listen for your Soul: start the listener now.' }] });
    },
    /** Ends Codex as its own exit does: SIGTERM to the app server, which ends its background terminals. */
    async kill() {
      const child = server;
      server = null;
      if (child) { child.kill('SIGTERM'); await closed; }
      h.killed = true;
    },
  };
  return h;
}
