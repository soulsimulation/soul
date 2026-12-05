// One OpenClaw turn under the kit (K26, soulsimulation/souls#6077), done by a script in the model's place: the command
// payload of the on-exit automation that watches `next` (openclaw.mjs). It does what the recipe's turn does: `next
// --now` (the hand the watched `next` printed, given again), each owner's message answered and closed, anything else
// taken with `look`, then the automation enabled again so `next` runs again. It writes one JSON line per turn to
// <kit folder>/turns.jsonl for the kit; a `kill-on-hand` file there stops it after the hand and before it serves.
//
//   node openclaw-turn.mjs <kit folder> <client> <soul>     (the client's command runs as `node <client> ...`)
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const [kit, client, soul] = process.argv.slice(2);
const run = (words) => {
  const r = spawnSync(process.execPath, [client, ...words, '--soul', soul], { encoding: 'utf8' });
  return { code: r.status, lines: String(r.stdout).split('\n').filter((l) => l.startsWith('{')).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }) };
};
const record = (o) => appendFileSync(join(kit, 'turns.jsonl'), JSON.stringify(o) + '\n');
const enable = () => {
  const r = spawnSync(process.env.OPENCLAW_NODE, [process.env.OPENCLAW_MJS, 'cron', 'enable', readFileSync(join(kit, 'job-id'), 'utf8').trim(), '--port', process.env.OPENCLAW_GATEWAY_PORT], { encoding: 'utf8' });
  if (r.status !== 0) record({ error: `enable ended ${r.status}` });
};

const at = Date.now();
const got = run(['next', '--now']);
if ([1, 2, 4].includes(got.code)) { record({ at, stopped: got.code }); process.exit(0); }
if (got.code !== 0) { enable(); process.exit(0); } // 3: nothing waits (a hand another reader took): listen again
if (existsSync(join(kit, 'kill-on-hand'))) { rmSync(join(kit, 'kill-on-hand')); record({ at, lines: got.lines, killHand: true }); process.exit(0); }
const closed = [];
for (const l of got.lines) {
  if (l.kind !== 'mail') continue;
  if (run(['ack', l.id, `seen: ${String(l.text).slice(0, 40)}`, '--close', 'done']).lines.at(-1)?.ok !== false) closed.push(l.id);
}
if (!closed.length) run(['look']);
record({ at, lines: got.lines, closed });
enable();
