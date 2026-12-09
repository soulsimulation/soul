// souls#7208: the kit's reference harness through the tool server: recipe B done by a script, no model, as
// `script.mjs` does it, but every call is a tool call to one `soul.mjs mcp` process that lives as long as the harness
// (the chat): `soul_next` waits (at most 55 s; 3, nothing came, runs it again), each owner's message is closed with
// `soul` (`ack <id> "<reply>" --close done`), anything else is taken with `soul_look`. Killing it kills that process,
// as a dying app would leave it.
//
//   node tools/client-eval/harness/kit.mjs run --dir .local/<fresh> --souls <souls checkout> --harness tools/client-eval/harness/tools.mjs

import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

/** One tool server over stdio: `call(name, args)` → the command's answer (the tool result's JSON). */
export function toolServer({ cliPath, env }) {
  const child = spawn(process.execPath, [cliPath, 'mcp'], { env, stdio: ['pipe', 'pipe', 'ignore'] });
  const waiting = new Map();
  let id = 0;
  createInterface({ input: child.stdout }).on('line', (line) => {
    let m; try { m = JSON.parse(line); } catch { return; }
    const w = waiting.get(m.id); if (!w) return;
    waiting.delete(m.id);
    if (m.error) w.ok({ ok: false, code: 'tool-refused', detail: m.error.message });
    else { try { w.ok(JSON.parse(m.result.content[0].text)); } catch { w.ok({ ok: false, code: 'tool-no-answer' }); } }
  });
  child.on('exit', () => { for (const w of waiting.values()) w.ok({ ok: false, code: 'tool-server-ended' }); waiting.clear(); });
  const rpc = (method, params) => new Promise((ok) => { const n = ++id; waiting.set(n, { ok }); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n'); });
  return { child, rpc, call: (name, args) => rpc('tools/call', { name, arguments: args }), init: () => rpc('initialize', { protocolVersion: '2025-06-18' }) };
}

export async function makeHarness({ seat, turns, log = () => {} }) {
  let server = null, running = false, loop = null;
  const h = {
    name: 'tools', version: 'reference', recipe: 'B', killed: false, stopped: null, killOnNextHand: false, calls: 0,
    async start() {
      if (running) return;
      Object.assign(h, { killed: false, stopped: null });
      running = true;
      server = toolServer({ cliPath: seat.cliPath, env: seat.env });
      await server.init();
      const call = (name, args) => { h.calls++; return server.call(name, { ...args, soul: seat.soul }); };
      loop = (async () => {
        while (running) {
          const r = await call('soul_next', {});
          if (!running) return;
          const code = r.exit ?? (r.ok === false ? 1 : 0), lines = r.lines ?? [];
          if (code === 4) { h.stopped = { code: 4, line: lines.at(-1) }; running = false; log('harness: next said stop'); return; }
          if (code === 1 || code === 2) { h.stopped = { code, line: lines.at(-1) ?? r }; running = false; log(`harness: next ended ${code}`); return; }
          if (code !== 0) continue;
          const turn = { at: Date.now(), lines, closed: [] };
          turns.push(turn);
          if (h.killOnNextHand) { h.killOnNextHand = false; running = false; h.killed = true; server.child.kill('SIGKILL'); return; }
          for (const l of lines) {
            if (l.kind !== 'mail') continue;
            const a = await call('soul', { words: ['ack', l.id, `seen: ${String(l.text).slice(0, 40)}`, '--close', 'done'] });
            if (a?.ok !== false) turn.closed.push(l.id);
          }
          if (!turn.closed.length) await call('soul_look', {});
        }
      })();
    },
    /** Ends the harness at once: its tool server is killed, as a dying app would leave it. */
    async kill() {
      running = false;
      server?.child.kill('SIGKILL');
      await loop?.catch(() => {});
      h.killed = true;
    },
  };
  return h;
}
