// OpenClaw under the kit (K26, soulsimulation/soulsimulation#6077): recipe B through OpenClaw's own scheduler. An on-exit
// automation watches `next` (`openclaw cron add --on-exit "<client> next"`); when it exits, the Gateway fires the job's
// payload, and the payload's turn serves and enables the job again, which starts `next` again. In real use the payload
// is a model turn in the chat (`--message ... --session current`); here a command payload (openclaw-turn.mjs) takes
// the model's place, as hermes.mjs does for Hermes: the wake path is OpenClaw's own, no model is called.
//
// The Gateway is a fresh one of the installed OpenClaw, its state and config in the kit's folder, on a loopback port
// with no channels and no model provider; the owner's own Gateway is never used.
//
//   OPENCLAW_MJS=<openclaw package>/openclaw.mjs OPENCLAW_NODE=<node 24 or newer> \
//     node tools/client-eval/harness/kit.mjs run --dir .local/<fresh> --harness tools/client-eval/harness/openclaw.mjs
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, watch, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const TURN = join(dirname(fileURLToPath(import.meta.url)), 'openclaw-turn.mjs');

export async function makeHarness({ seat, turns, log = () => {} }) {
  const mjs = process.env.OPENCLAW_MJS, node = process.env.OPENCLAW_NODE ?? process.execPath;
  if (!mjs) throw new Error('OPENCLAW_MJS: openclaw.mjs of an installed OpenClaw');
  const port = process.env.OPENCLAW_KIT_PORT ?? '19437';
  const kit = join(seat.folder, '.openclaw-kit');
  mkdirSync(join(kit, 'state'), { recursive: true });
  writeFileSync(join(kit, 'state', 'openclaw.json'), JSON.stringify({ gateway: { mode: 'local', bind: 'loopback', port: Number(port), auth: { mode: 'none' } } }));
  writeFileSync(join(kit, 'turns.jsonl'), '');
  const env = { ...seat.env, OPENCLAW_STATE_DIR: join(kit, 'state'), OPENCLAW_CONFIG_PATH: join(kit, 'state', 'openclaw.json'), OPENCLAW_GATEWAY_PORT: port,
    OPENCLAW_MJS: mjs, OPENCLAW_NODE: node };
  const cli = (words) => spawnSync(node, [mjs, ...words, '--port', port], { env, cwd: seat.folder, encoding: 'utf8', timeout: 60_000 });
  const version = JSON.parse(readFileSync(join(dirname(mjs), 'package.json'), 'utf8')).version;
  let gateway = null, closed = null, read = 0, tail = null;
  const h = {
    name: 'OpenClaw', version, recipe: 'B', killed: false, stopped: null,
    async start() {
      if (gateway) return;
      Object.assign(h, { killed: false, stopped: null });
      const child = spawn(node, [mjs, 'gateway', 'run', '--port', port, '--auth', 'none', '--bind', 'loopback'], { env, cwd: seat.folder, stdio: ['ignore', 'pipe', 'ignore'] });
      gateway = child;
      closed = new Promise((ok) => child.on('close', ok));
      await new Promise((ok, no) => {
        createInterface({ input: child.stdout }).on('line', (l) => { if (/\[gateway\] ready/.test(l)) ok(); });
        child.on('close', (c) => no(new Error(`openclaw gateway ended ${c} before ready`)));
      });
      if (!existsSync(join(kit, 'job-id'))) {
        // The recipe's one setup: an automation that watches `next` and, when it exits, runs the turn.
        // The turn is not handed the command's output, so the command keeps it: next.out, its exit code as the last line.
        const out = join(kit, 'next.out');
        const r = cli(['cron', 'add', '--name', 'souls-next', '--on-exit', `${process.execPath} ${seat.cliPath} next --soul ${seat.soul} > ${out}; echo $? >> ${out}`, '--on-exit-cwd', seat.folder,
          '--command-argv', JSON.stringify([process.execPath, TURN, kit, seat.cliPath, seat.soul]), '--command-cwd', seat.folder, '--no-deliver', '--json']);
        const id = JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))).id;
        if (!id) throw new Error(`openclaw cron add: ${r.stdout.slice(0, 200)} ${r.stderr.slice(0, 200)}`);
        writeFileSync(join(kit, 'job-id'), id);
        log(`openclaw: automation ${id} watches next`);
        // The keeper: an on-exit job turns itself off when it fires, and only its turn turns it on again; a Gateway
        // stopped between the two would leave nothing listening. Enabling a job that watches already changes nothing.
        const k = cli(['cron', 'add', '--name', 'souls-keeper', '--every', '30s', '--command-argv', JSON.stringify([node, mjs, 'cron', 'enable', id, '--port', port]),
          '--command-cwd', seat.folder, '--no-deliver', '--json']);
        if (k.status !== 0) throw new Error(`openclaw keeper: ${k.stderr.slice(0, 200)}`);
        writeFileSync(join(kit, 'keeper-id'), JSON.parse(k.stdout.slice(k.stdout.indexOf('{'))).id);
      }
      // The turns file read as soon as it changes (and every 100 ms), so a close counts before the kit sees it.
      const pull = () => {
        const all = readFileSync(join(kit, 'turns.jsonl'), 'utf8').split('\n').filter(Boolean);
        for (const raw of all.slice(read)) {
          const t = JSON.parse(raw);
          if (t.error) { log(`openclaw: ${t.error}`); continue; }
          if (t.stopped) { h.stopped = { code: t.stopped }; log(`openclaw: next ended ${t.stopped}`); continue; }
          if (t.closedIn) { const turn = turns.find((x) => x.at === t.closedIn); if (turn) turn.closed.push(...t.closed); continue; }
          turns.push({ at: t.at, lines: t.lines, closed: [] });
          if (t.killHand) h.kill();
        }
        read = all.length;
      };
      if (!tail) { tail = setInterval(pull, 100); tail.unref(); watch(join(kit, 'turns.jsonl'), { persistent: false }, pull); }
    },
    /** Ends OpenClaw as its own stop does: SIGTERM to the Gateway, which ends the watched command's process tree. */
    async kill() {
      const child = gateway;
      gateway = null;
      if (child) { child.kill('SIGTERM'); await closed; }
      h.killed = true;
    },
    set killOnNextHand(v) { if (v) writeFileSync(join(kit, 'kill-on-hand'), ''); },
    get killOnNextHand() { return existsSync(join(kit, 'kill-on-hand')); },
  };
  return h;
}
