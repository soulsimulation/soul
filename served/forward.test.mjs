// soulsimulation/soulsimulation#7088 (takes in #6839 and #6898): a home installed the way the start page says takes every later
// client in place, by itself. A stand-in world address serves the built files (build.mjs) of the client it names, the
// world's bootstrap and a directory's pairing calls (the person's click is the directory turning to approved at its
// first poll); fake minds, no world program: each Soul's process runs with its gateway refused. Each check is named for
// the issue's "Done when":
//
//   D1  install as the start page does, pair two Souls, start the listener its answer names; then serve three later
//       builds in turn. After each, with no command typed, every Soul's process and the listener are on the new build
//       within 60 s, and the home holds one client, one skill copy per agent app, one process per Soul, the same Souls
//       and the same pairings.
//   D2  the start page's line run again on the installed home: an upgrade in place that adds nothing.
//   D3  a skip from the first build to the fourth passes the same checks; a served build older than the one installed
//       is refused with a line saying why.
//   D4  a home of the old 0.15x client moved to the `soul` line by one command (#6898), then D1's checks on it.
//
// SOULS_CLIENT_CHECK_MS shortens the client's check so most of the run is short; the skip (D3) runs with the client's
// default check (40 s). soulsimulation/soulsimulation#7190: the 60 s bound is checked by what drives it, never by this runner's
// seconds, which a loaded machine stretches: the default check and look (CHECK_EVERY_MS + CHECK_TICK_MS, 45 s) are the
// only waits between a build served and the move, so each step requires that the home's own check saw the build and
// that one install of it went through at its first try (one download, its record with no wait), the rest being the
// install's own steps. Each step's seconds are measured and kept in the summary; a measured run on a quiet machine
// (SOULS_FORWARD_MEASURED=1) also requires them within 60 s, as before. Each step also runs `doctor`: no old copy of
// the client, and nothing it did not say before the first upgrade. With SOULS_FORWARD_OUT=<file> the summary is
// written there as JSON.
// One file per scenario, run side by side (soulsimulation/soulsimulation#8618): D1, D2 and the older build of D3 here,
// D3's skip in forward-skip.test.mjs, D4 in forward-old.test.mjs. What they share is test/forward.mjs.
import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { BAD, CHECK_MS, forwardSuite, lines, OLDER, said1, skip, sleep, V, waitFor, WITHIN_S } from '../test/forward.mjs';

const { serving, pairs, processesOf, inventory, oneOfEach, statusOf, forward, settle, doctorSays, startPage, done } = forwardSuite([...V, OLDER, BAD]);

test('D1, D2, D3: installed as the start page says, two Souls; three later builds, the line run again, an older build refused', { skip, timeout: 600_000 }, async (t) => {
  const h = await startPage('person', 'eden', t);
  t.diagnostic(`installed ${V[0]} as the start page says, two Souls paired: ${said1(inventory(h).counts)}`);
  oneOfEach(h, inventory(h), V[0]);
  // D1: three later builds in turn, no command typed.
  for (const v of V.slice(1, 4)) await forward(h, v, `D1 ${V[0]}+ to ${v}`);

  // Back to a client this listener ran before: the owner's `upgrade --rollback` from 1.3.0 to 1.2.0. The listener
  // moves back and runs 1.2.0 afresh (not from the module cache), and the home stays there (1.3.0 is passed over).
  await settle(h, V[2], `rollback ${V[3]} to ${V[2]}`, async () => {
    const back = await h.p.sh('node ~/.souls/soul.mjs upgrade --rollback', { cwd: h.cwd });
    assert.equal(back.answer?.ok, true, back.stdout + back.stderr);
  }, { skill: V[3] }); // a rollback puts back the client, not the skill copies beside the home (as before this change)

  // D2: the start page's line again, with a later build served: the fetch, then the call. It upgrades in place.
  const was = inventory(h), asked = pairs.requests.length, before = lines(h.listener).length;
  // So that the line, not the running client's own check, is what upgrades: the client's record says V4 failed here
  // before, which keeps its own install off V4 until someone runs `upgrade` (auto.mjs); the line's upgrade clears it.
  writeFileSync(join(h.home, 'upgrade', 'auto.json'), JSON.stringify({ at: new Date().toISOString(), from: V[3], to: V[4], ok: false, reason: 'held off by the test' }) + '\n');
  serving[h.p.world] = V[4];
  const t0 = Date.now();
  assert.equal((await h.p.sh(h.fetchLine)).code, 0);
  const again = await h.p.sh(h.call('Fern'), { cwd: h.cwd });
  const tookLine = (Date.now() - t0) / 1000;
  assert.deepEqual([again.code, again.answer?.step], [0, 'here'], again.stdout + again.stderr);
  const cfg = JSON.parse(readFileSync(join(h.home, 'config.json'), 'utf8'));
  assert.equal(cfg.client, V[4], 'the line itself upgraded the home in place');
  assert.equal(pairs.requests.length, asked, 'nothing asked of the directory: no second pairing');
  for (const s of was.keep.souls) assert.equal((await statusOf(h, s))?.daemonClient?.version, V[4], 'each Soul\'s process handed over');
  await waitFor(() => lines(h.listener).slice(before).some((l) => l.kind === 'update' && l.running === V[4]), WITHIN_S * 1000, 'the listener on the line\'s build');
  const now = inventory(h);
  assert.deepEqual(now.keep, was.keep, 'D2: the same Souls, pairings, files and settings');
  oneOfEach(h, now, V[4]);
  await doctorSays(h, 'D2');
  h.steps.push({ step: 'D2 the start page\'s line again', to: V[4], seconds: { line: tookLine }, before: was.counts, after: now.counts });
  t.diagnostic(`D2 the start page's line again with ${V[4]} served: upgraded in place in ${tookLine} s, no pairing asked; ${said1(now.counts)}`);

  // D3: an older build served: nothing moves, and `upgrade` and `version` say why in one line.
  const at = inventory(h);
  serving[h.p.world] = OLDER;
  await sleep(3 * CHECK_MS + 1000);
  for (const s of at.keep.souls) assert.equal((await statusOf(h, s))?.daemonClient?.version, V[4], 'no process went back');
  const up = await h.p.sh('node ~/.souls/soul.mjs upgrade', { cwd: h.cwd });
  assert.equal(up.answer?.refused, 'upgrade.older-served', up.stdout + up.stderr);
  assert.match(up.answer.say, new RegExp(`${V[4].replaceAll('.', '\\.')} is newer than the ${OLDER.replaceAll('.', '\\.')} its world serves.*never goes back`));
  const version = await h.p.sh('node ~/.souls/soul.mjs version', { cwd: h.cwd });
  assert.deepEqual([version.answer?.local, version.answer?.served, version.answer?.standing], [V[4], OLDER, 'ahead'], version.stdout);
  const doctor = await h.p.sh('node ~/.souls/soul.mjs doctor', { cwd: h.cwd });
  assert.deepEqual([doctor.answer?.client?.installed, doctor.answer?.client?.served, doctor.answer?.client?.standing], [V[4], OLDER, 'ahead'], doctor.stdout);
  assert.equal(JSON.parse(readFileSync(join(h.home, 'config.json'), 'utf8')).client, V[4]);
  assert.deepEqual(inventory(h).keep, at.keep);
  h.steps.push({ step: 'D3 an older build served', to: OLDER, refused: up.answer.say });

  // D2, a failed upgrade: the line again with a build whose client does not match what its world describes. The line
  // stops, saying why; the home stays on its client and the copy downloaded starts no Soul's process.
  const kept = inventory(h), pids = await Promise.all(kept.keep.souls.map(async (s) => (await statusOf(h, s))?.pid));
  writeFileSync(join(h.home, 'upgrade', 'auto.json'), JSON.stringify({ at: new Date().toISOString(), from: V[4], to: BAD, ok: false, reason: 'held off by the test' }) + '\n');
  serving[h.p.world] = BAD;
  assert.equal((await h.p.sh(h.fetchLine)).code, 0);
  const failed = await h.p.sh(h.call('Fern'), { cwd: h.cwd });
  assert.notEqual(failed.code, 0, failed.stdout);
  assert.equal(failed.answer?.code, 'upgrade-failed', failed.stdout + failed.stderr);
  assert.match(failed.answer.detail, new RegExp(`newer than the home's ${V[4].replaceAll('.', '\\.')}; the home and this copy stay on ${V[4].replaceAll('.', '\\.')} .*run the command again later\\. Installing ${BAD.replaceAll('.', '\\.')} failed: upgrade\\.mismatch`));
  assert.equal(JSON.parse(readFileSync(join(h.home, 'config.json'), 'utf8')).client, V[4], 'the home is on its client');
  const after = await Promise.all(kept.keep.souls.map((s) => statusOf(h, s)));
  assert.deepEqual(after.map((x) => [x?.pid, x?.daemonClient?.version]), pids.map((p) => [p, V[4]]), 'the same processes, on the home\'s client');
  const procs = processesOf(h);
  assert.deepEqual(procs.map((x) => x.client?.version ?? x.client), kept.keep.souls.map(() => V[4]), 'no process of the downloaded copy');
  assert.deepEqual(inventory(h).keep, kept.keep);
  // souls#7103: the downloaded copy, never checked, is put back with the home's checked client, so the commands after
  // it run that client: `status`, then `start` once Fern's process has quit, starts it on the home's client.
  assert.ok(readFileSync(join(h.folder, 'soul.mjs')).equals(readFileSync(join(h.home, 'bin', 'eden.mjs'))), 'the folder\'s copy is the home\'s checked client again');
  const fern = kept.keep.souls[kept.keep.names.indexOf('Fern')];
  const status = await h.p.sh(`node ~/.souls/soul.mjs status --soul ${fern}`, { cwd: h.cwd });
  assert.equal(status.code, 0, status.stdout + status.stderr);
  const quit = await h.p.sh(`node ~/.souls/soul.mjs quit --soul ${fern}`, { cwd: h.cwd });
  assert.equal(quit.code, 0, quit.stdout + quit.stderr);
  await waitFor(async () => (await statusOf(h, fern)) === null, 20_000, 'Fern\'s process gone');
  const start = await h.p.sh(`node ~/.souls/soul.mjs start --soul ${fern}`, { cwd: h.cwd });
  assert.equal(start.code, 0, start.stdout + start.stderr);
  assert.equal((await waitFor(() => statusOf(h, fern), 20_000, 'Fern started again'))?.daemonClient?.version, V[4], 'started on the home\'s client');
  const afterStart = processesOf(h);
  assert.deepEqual(afterStart.map((x) => x.client?.version ?? x.client), kept.keep.souls.map(() => V[4]), 'no process of the downloaded copy after status and start');
  t.diagnostic(`D2 after the failed line: the folder's copy is the home's ${V[4]} again; status and start ran on it`);
  t.diagnostic(`D2 the line again, the served client not as its world describes: refused (${failed.answer.detail}); the home stays on ${V[4]}, no process started`);
  t.diagnostic(`D3 ${OLDER} served over ${V[4]}: nothing moved; upgrade says: ${up.answer.say}`);
  done();
});
