// One OpenClaw turn under the kit (K26, soulsimulation/soulsimulation#6077), done by a script in the model's place: the command
// payload of the on-exit automation that watches `next` (openclaw.mjs). It does what the recipe's turn does: reads what
// the watched `next` printed (the automation's command writes it to next.out, its exit code last), answers and closes
// each owner's message, takes anything else with `look`, then enables the automation again so `next` runs again.
// (Not `next --now`: a second read would count as a second hand, and an item is let go after three.) It writes one JSON line per turn to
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
const cron = (verb, file) => {
  const r = spawnSync(process.env.OPENCLAW_NODE, [process.env.OPENCLAW_MJS, 'cron', verb, readFileSync(join(kit, file), 'utf8').trim(), '--port', process.env.OPENCLAW_GATEWAY_PORT], { encoding: 'utf8' });
  if (r.status !== 0) record({ error: `${verb} ${file} ended ${r.status}` });
};
const enable = () => cron('enable', 'job-id');

const at = Date.now();
// What the watched `next` printed, and its exit code as the last line (the automation's own command writes both).
const out = readFileSync(join(kit, 'next.out'), 'utf8').trim().split('\n');
const last = out.at(-1);
const got = { code: /^\d+$/.test(last) ? Number(last) : 1,
  lines: out.filter((l) => l.startsWith('{')).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }) };
// Stopped (the owner said stop, or the Soul cannot go on): the keeper is turned off too, or it would start `next` again.
if ([1, 2, 4].includes(got.code)) { cron('disable', 'keeper-id'); record({ at, stopped: got.code }); process.exit(0); }
if (got.code !== 0) { enable(); process.exit(0); } // 3: nothing waited: listen again
if (existsSync(join(kit, 'kill-on-hand'))) { rmSync(join(kit, 'kill-on-hand')); record({ at, lines: got.lines, killHand: true }); process.exit(0); }
record({ at, lines: got.lines }); // the turn has its lines; what it closed follows
const closed = [];
for (const l of got.lines) {
  if (l.kind !== 'mail') continue;
  if (run(['ack', l.id, `seen: ${String(l.text).slice(0, 40)}`, '--close', 'done']).lines.at(-1)?.ok !== false) { closed.push(l.id); record({ closedIn: at, closed: [l.id] }); }
}
if (!closed.length) run(['look']);
enable();
