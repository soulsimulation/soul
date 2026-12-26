// soulsimulation/soulsimulation#11081: a plan is answered once it is flushed to the disk, the flush holds no other command,
// and a client killed right after the answer still has the plan. The disk is made slow as slow-storage.test.mjs makes it.

import { strict as assert } from 'node:assert';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { request } from './client.mjs';
import { startSlow } from './slow-storage-fixture.mjs';
import { planFile, readPlan } from '../schedule/plan.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-plan-on-disk-')), SOUL = 's_slowstorage', WRITE_MS = 1500;
const kills = [];
after(async () => {
  for (const kill of kills) await kill();
  await removeDir(dir);
});
const set = (text) => ({ op: 'plan', do: 'set', steps: [`act ${text}`] });

test('a plan is answered only after its flush, other commands meanwhile; killed after the answer, the client still has it', async () => {
  const home = join(dir, 'slow', '.souls'), d = await startSlow(home, { writeMs: WRITE_MS });
  kills.push(d.kill);
  const flushes = () => d.records().filter((r) => r.k === 'call' && r.call === 'sync (promise)' && r.file === 'plan.json').length;
  const asked = performance.now();
  let answeredAt = null;
  const answer = request(d.rt.socket, set('walk:3,4'), 60_000).then((a) => { answeredAt = performance.now(); return a; });
  // Once the plan's file stands, its flush is held for WRITE_MS more: `log` is answered in that time, the plan is not.
  while (!readPlan(planFile(home, SOUL)) && answeredAt === null) await new Promise((ok) => setTimeout(ok, 20));
  assert.equal((await request(d.rt.socket, { op: 'log' }, 30_000)).ok, true);
  assert.equal(answeredAt, null, 'not answered while its flush is held');
  assert.equal(flushes(), 0);
  const said = await answer;
  assert.equal(said.ok, true, JSON.stringify(said));
  assert.equal(said.unsaved, undefined);
  assert.equal(flushes(), 1, 'flushed before the answer');
  await d.kill();
  const kept = readPlan(planFile(home, SOUL));
  assert.equal(kept.id, said.plan.id);
  const again = await startSlow(home, { out: join(dir, 'slow', 'again.jsonl') });
  kills.push(again.kill);
  assert.equal((await request(again.rt.socket, { op: 'plan', do: 'list' }, 30_000)).plan.id, said.plan.id);
  console.log(`# held ${WRITE_MS} ms a write: the plan's answer took ${Math.round(answeredAt - asked)} ms`);
});

test('on an ordinary disk the flush costs an answer little', async () => {
  const home = join(dir, 'fast', '.souls'), d = await startSlow(home);
  kills.push(d.kill);
  const took = [];
  for (let i = 0; i < 10; i++) {
    const t = performance.now();
    assert.equal((await request(d.rt.socket, set(`walk:${i},4`), 30_000)).ok, true);
    took.push(Math.round(performance.now() - t));
  }
  console.log(`# ordinary disk, ten plans, ms: ${took.join(' ')}`);
});
