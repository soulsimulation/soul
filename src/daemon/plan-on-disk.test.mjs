// soulsimulation/soulsimulation#11081: a plan is answered once it is flushed to the disk, the flush holds no other command,
// and a client killed right after the answer still has the plan. The disk is made slow as slow-storage.test.mjs makes it.

import { strict as assert } from 'node:assert';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { request } from './client.mjs';
import { startSlow } from './slow-storage-fixture.mjs';
import { flushed } from '../home/flushed.mjs';
import { newPlan, planFile, readPlan, writePlan } from '../schedule/plan.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-plan-on-disk-')), SOUL = 's_slowstorage', WRITE_MS = 1500;
const kills = [];
after(async () => {
  for (const kill of kills) await kill();
  await removeDir(dir);
});

test('a plan\'s change is answered only after its flush, other commands meanwhile; killed after the answer, the client still has it', async () => {
  // No world is needed for a plan that waits: it stands from before, and its owner stops it. `set` and `go` answer the same way.
  const home = join(dir, 'slow', '.souls'), file = planFile(home, SOUL), before = newPlan(['wait 1h'], Date.now());
  writePlan(file, before);
  const d = await startSlow(home, { writeMs: WRITE_MS, spare: ['daemon.log', 'trace.jsonl'] }); // each answer waits for its own trace line
  kills.push(d.kill);
  const flushes = () => d.records().filter((r) => r.k === 'call' && r.call === 'sync (promise)' && r.file === 'plan.json').length;
  let answeredAt = null;
  const answer = request(d.rt.socket, { op: 'plan', do: 'stop' }, 60_000).then((a) => { answeredAt = performance.now(); return a; });
  // Once the plan's file says so, its flush is held for WRITE_MS more: `log` is answered in that time, the plan is not.
  while (readPlan(file)?.status === 'running' && answeredAt === null) await new Promise((ok) => setTimeout(ok, 20));
  const written = performance.now();
  assert.equal((await request(d.rt.socket, { op: 'log' }, 30_000)).ok, true);
  assert.equal(answeredAt, null, 'not answered while its flush is held');
  assert.equal(flushes(), 0);
  const said = await answer;
  assert.equal(said.ok, true, JSON.stringify(said));
  assert.equal(said.unsaved, undefined);
  assert.equal(flushes(), 1, 'flushed before the answer');
  assert.ok(answeredAt - written >= WRITE_MS - 100, `held ${Math.round(answeredAt - written)} ms`);
  await d.kill();
  assert.deepEqual([readPlan(file).id, readPlan(file).status], [before.id, said.plan.status]);
  assert.notEqual(said.plan.status, 'running');
});

test('a flush gives null, or why it could not be made', async () => {
  const file = join(dir, 'one.json');
  writePlan(file, newPlan(['wait 1h'], 0));
  const took = [];
  for (let i = 0; i < 20; i++) { writePlan(file, newPlan(['wait 1h'], i)); const t = performance.now(); assert.equal(await flushed(file), null); took.push(performance.now() - t); }
  took.sort((a, b) => a - b);
  console.log(`# this disk, 20 flushes: median ${took[10].toFixed(1)} ms, worst ${took[19].toFixed(1)} ms`);
  assert.equal(await flushed(join(dir, 'none.json')), 'ENOENT');
});
