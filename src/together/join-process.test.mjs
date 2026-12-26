// souls#6498: the public `join` command on an activity the world runs, through the daemon's socket: the plan is the
// production `joinPlan` over a copy, and every request the command sends is recorded. Joining sends exactly one
// `activity:join` (the daemon's `take` step) and nothing else: no walk, no grip, no start.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { atSocket, runtimeOf } from '../home/home.mjs';
import { ANY, joinPlan } from './join.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const cli = fileURLToPath(new URL('../cli/souls.mjs', import.meta.url));
// Under the system's temporary folder, so the socket path stays short (each case's own folder is removed after it).
const root = join(tmpdir(), 'souls-world-run-join');
mkdirSync(root, { recursive: true });
const KINDS = join(import.meta.dirname, '../../kit/share/content/kinds/construction');
const read = (f) => JSON.parse(readFileSync(join(KINDS, `${f}.json`), 'utf8'));
const id = (n) => `${'ab'.repeat(16)}-${n}`;
const [ground, me, site, build] = [1, 2, 3, 4].map(id);

/** A copy with an assembly and the activity under it with no member, whose entry says the world runs its steps. */
function copyOf() {
  const carry = { ...read('carry'), state: { member_steps: { default: 'assembly' } } }, plan = read('rack_bay');
  const kinds = { [carry.kind]: carry, [plan.kind]: plan };
  const rows = new Map([
    [ground, { id: ground, kind: 'eden:ground' }],
    [me, { id: me, kind: 'souls:body', soul: 's_build', parent: ground, pos: [0, 0, 0] }],
    [site, { id: site, kind: plan.kind, name: 'the site', parent: ground, pos: [3e6, 0, 0] }],
    [build, { id: build, kind: `${carry.kind}_activity`, parent: site, pos: [3e6, 0, 0], started: false, members: [] }],
  ]);
  const served = { activities: [{ kind: carry.kind, roles: [{ role: 'mars:front', most: 1 }, { role: 'mars:back', most: 1 }, { role: 'mars:side', most: 4 }] }] };
  return { rows, ctx: { served, kinds, mine: ['s_build', me], me, entryOf: (r) => (r ? kinds[r.entry ?? r.kind] : null), at: (k) => (rows.get(k)?.pos ? { pos: rows.get(k).pos } : null) } };
}

async function fixture(t, { refused = null } = {}) {
  const home = mkdtempSync(join(root, 'case-')), seen = [], { rows, ctx } = copyOf();
  const respond = (req) => {
    if (req.op === 'status') return { ok: true, soul: 's_build' };
    if (req.op === 'join' && req.step === 'plan') { const p = joinPlan(rows, req, ctx); return p.code ? { ok: false, ...p } : { ok: true, ...p }; }
    if (req.op === 'join' && req.step === 'take') return { ok: true, sequence: 17 };
    if (req.op === 'receipt') return { ok: true, receipt: { sequence: req.sequence, answers: refused ? [{ answer: 'refused', reason: refused, detail: 'the world refused' }] : [{ answer: 'accepted' }, { answer: 'receipt', entries: ['joined'] }] } };
    return { ok: false, code: 'unexpected-request' };
  };
  const server = createServer((socket) => {
    let buffer = '';
    socket.on('data', (bytes) => {
      buffer += bytes;
      if (!buffer.includes('\n')) return;
      const { asked: _name, ...req } = JSON.parse(buffer.split('\n')[0]); // soulsimulation/soulsimulation#8391: its name aside
      seen.push(req);
      socket.end(JSON.stringify(respond(req)) + '\n');
    });
  });
  await new Promise((resolve) => atSocket(runtimeOf(home, 's_build').socket, (path) => server.listen(path, resolve)));
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); await removeDir(home); });
  return { seen, run: (args) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, ...args, '--soul', 's_build'], {
      cwd: home, env: { PATH: process.env.PATH, BRAIN_MODE: 'fake', SOULS_HOME: home, DATA_DIR: join(home, 'data'), TMPDIR: home }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '', err = '';
    child.stdout.on('data', (b) => { out += b; }); child.stderr.on('data', (b) => { err += b; });
    child.on('error', reject);
    child.on('exit', () => { try { resolve(JSON.parse(out.trim().split('\n').at(-1))); } catch { reject(new Error(`no JSON from the command: ${err}`)); } });
  }) };
}
/** The requests that change the world or move the body: everything but the reads: the plan, the status, the
 *  receipt, and the parts its own act ended (soulsimulation/soulsimulation#9254). */
const sent = (seen) => seen.filter((r) => !(r.op === 'status' || r.op === 'receipt' || (r.op === 'join' && ['plan', 'ended'].includes(r.step))));

test('souls#6498 A2: joining an activity the world runs, with no member yet, sends exactly one activity:join', async (t) => {
  const f = await fixture(t);
  const answer = await f.run(['join', build]);
  assert.equal(answer.ok, true, JSON.stringify(answer));
  assert.equal(answer.joined, build);
  assert.match(answer.next, /end your turn; `next` wakes you/);
  assert.deepEqual(sent(f.seen), [{ op: 'join', step: 'take', activity: build, role: ANY }]);
});

test('souls#6498 A2: a join the world refuses is said once: no walk, no second join, no start', async (t) => {
  const f = await fixture(t, { refused: 'activity-full' });
  const answer = await f.run(['join', build]);
  assert.equal(answer.ok, false);
  assert.equal(answer.joined, false);
  assert.deepEqual(sent(f.seen).map((r) => r.step), ['take']);
});
