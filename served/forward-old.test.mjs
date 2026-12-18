// soulsimulation/soulsimulation#7088, D4: a home of the old 0.15x client moved to the `soul` line by one command (#6898), then
// D1's checks on it. served/forward.test.mjs says what the checks are; this scenario is its own file so the runner
// runs it beside the others (soulsimulation/soulsimulation#8618).
import { strict as assert } from 'node:assert';
import { randomBytes } from 'node:crypto';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { EARLIER, forwardSuite, said1, skip, V } from '../test/forward.mjs';

const { builds, serving, summary, person, inventory, keepSkill, listen, forward, doctorSays, done } = forwardSuite([...V.slice(0, 4), EARLIER]);

test('D4: a home of the old 0.15x client moved to the soul line by one command, then three later builds', { skip, timeout: 600_000 }, async (t) => {
  const p = person('older', 'old');
  serving.old = V[0];
  // A copy of an old home, as the old launcher left it: its folder's client, two Souls paired in one world.
  const folder = join(p.dir, 'project'), home = join(folder, '.souls'), site = p.site;
  mkdirSync(join(home, 'bin'), { recursive: true });
  cpSync(join(builds['0.155.0'], 'eden.mjs'), join(home, 'bin', 'eden.mjs'));
  cpSync(join(builds['0.155.0'], 'skill.md'), join(home, 'bin', 'skill.md'));
  cpSync(join(builds['0.155.0'], 'eden.mjs'), join(folder, 'eden.mjs'));
  const ids = { s_ada: 'Ada', s_bo: 'Bo' };
  writeFileSync(join(home, 'config.json'), JSON.stringify({ version: 1, client: '0.155.0', clientSite: site, worlds: { old: { url: site, worldId: 'old', gateway: `${site.replace(/^http/, 'ws')}/v2/ws` } },
    souls: Object.fromEntries(Object.entries(ids).map(([s, name]) => [s, { name, world: 'old', state: 'active' }])) }, null, 2) + '\n');
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: Object.fromEntries(Object.keys(ids).map((s, k) => [s, { old: { token: `soul-${String(k + 1).padStart(2, '0').repeat(16)}-0.${randomBytes(32).toString('hex')}` } }])) }), { mode: 0o600 });
  for (const s of Object.keys(ids)) { mkdirSync(join(home, 'souls', s), { recursive: true }); writeFileSync(join(home, 'souls', s, 'memory.md'), `what ${s} keeps\n`); }
  const h = { p, t, folder, home, cwd: folder, steps: [], old: true, cmd: 'node soul.mjs' };
  summary.homes.older = h;
  const was = inventory(h);
  // The one command (#6898), in the folder that holds `.souls`: the world's client, then `upgrade`.
  const got = await p.sh(`curl -fsSLo soul.mjs ${site}/eden.mjs`, { cwd: folder });
  assert.equal(got.code, 0, got.stderr);
  const moved = await p.sh('node soul.mjs upgrade', { cwd: folder });
  assert.deepEqual(moved.answer?.upgraded, { from: '0.155.0', to: V[0] }, moved.stdout + moved.stderr);
  assert.deepEqual(inventory(h).keep, was.keep, 'every Soul, name, pairing and file came across');
  keepSkill(h);
  // Each Soul's process starts on the soul line, and the listener.
  for (const s of Object.keys(ids)) { const r = await p.sh(`node soul.mjs status --soul ${s}`, { cwd: folder }); assert.equal(r.code, 0, r.stdout + r.stderr); }
  await listen(h, 's_ada', 'node soul.mjs stream --soul s_ada');
  t.diagnostic(`D4: doctor after the move: ${await doctorSays(h, 'D4 moved')}`);
  h.steps.push({ step: 'D4 the one command', to: V[0], before: was.counts, after: inventory(h).counts });
  t.diagnostic(`D4 the one command moved the 0.155.0 home to ${V[0]}, every Soul and pairing kept: ${said1(inventory(h).counts)}`);
  for (const v of V.slice(1, 4)) await forward(h, v, `D4 ${V[0]}+ to ${v}`);
  done();
});
