// A runner that starts a world stops it however the run ends (`ends.mjs`), and waits on a creator's copy's own ready
// signal (`search/run.mjs` `creatorCopyReady`), failing by name when the world kit is missing (`kitMissing`).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { creatorCopyReady, kitMissing } from './search/run.mjs';

const RUNNER = pathToFileURL(join(import.meta.dirname, 'search/run.mjs')).href;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (f, ms) => { for (const end = Date.now() + ms; Date.now() < end;) { if (f()) return true; await new Promise((r) => setTimeout(r, 50)); } return f(); };

/** A runner in a child process: it starts a long program as a world's are started (`run`), prints its pid
 *  (`kid <pid>`), then `then`. */
function runner(then) {
  const code = `import { run } from ${JSON.stringify(RUNNER)};
const { m } = await run('sh', ['-c', 'echo $$; exec sleep 300'], /^(\\d+)\\n/);
console.log('kid', m[1]);
${then}`;
  const p = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { out += d; });
  const ended = new Promise((ok) => p.on('exit', (c, s) => ok({ code: c, signal: s })));
  after(() => { const k = Number(/kid (\d+)/.exec(out)?.[1]); if (k) try { process.kill(k, 'SIGKILL'); } catch { /* gone */ } p.kill('SIGKILL'); });
  return { p, ended, out: () => out };
}

/** The pid of the program the runner started, as it printed it. */
async function childOf(r) {
  await until(() => /kid \d+/.test(r.out()), 10_000);
  return Number(/kid (\d+)/.exec(r.out())?.[1]);
}

test('a runner killed half way (SIGTERM) stops what it started, then exits 143', async () => {
  const r = runner(`await new Promise(() => {});`);
  const kid = await childOf(r);
  assert.ok(kid && alive(kid), `the runner's program runs: ${r.out()}`);
  r.p.kill('SIGTERM');
  const end = await r.ended;
  assert.equal(end.code, 143, `exits as a SIGTERM does: ${JSON.stringify(end)} ${r.out()}`);
  assert.ok(await until(() => !alive(kid), 5_000), 'the program it started is stopped');
});

test('a runner that ends on an error still stops what it started', async () => {
  const r = runner(`setTimeout(() => { throw new Error('half way'); }, 300); await new Promise(() => {});`);
  const kid = await childOf(r);
  assert.ok(kid && alive(kid), r.out());
  const end = await r.ended;
  assert.equal(end.code, 1, r.out());
  assert.ok(await until(() => !alive(kid), 5_000), 'the program it started is stopped');
});

test("a creator's copy is waited for by its ready signal, however long its sync, and a daemon that cannot start fails by name", async () => {
  const answers = (list) => { let k = 0; return async () => list[Math.min(k++, list.length - 1)]; };
  // Still syncing over many answers (a big world): waited for, not timed out.
  const syncing = { ok: true, connected: true, syncing: true, syncs: [] };
  const ready = { ok: true, connected: true, syncing: false, syncs: [{ kind: 'scope' }] };
  const got = await creatorCopyReady('eden', answers([{ ok: true, connected: false }, ...Array(20).fill(syncing), ready]), { every: 1 });
  assert.deepEqual(got, ready);
  // A copy connected but not yet synced once is not ready.
  await assert.rejects(creatorCopyReady('eden', answers([{ ok: true, connected: true, syncing: false, syncs: [] }]), { every: 1, backstopMs: 30 }), /eden: not ready after/);
  // A daemon that ends as it starts: at once, with its reason.
  const t0 = Date.now();
  await assert.rejects(creatorCopyReady("eden's creator's copy", answers([{ ok: false, code: 'daemon-not-started', detail: 'c_1 is down after 3 starts' }]), { every: 1 }),
    /eden's creator's copy: the creator's daemon did not start: c_1 is down after 3 starts/);
  assert.ok(Date.now() - t0 < 1000, 'not after a timeout');
});

test('a checkout with no world kit is named before a world is built', () => {
  const dir = mkdtempSync(join(tmpdir(), 'souls-kit-'));
  try {
    assert.match(kitMissing(dir), /no world kit in .*node tools\/kit\.mjs fetch/);
    mkdirSync(join(dir, 'kit', 'share'), { recursive: true });
    writeFileSync(join(dir, 'kit', 'kit.json'), '{}');
    assert.equal(kitMissing(dir), null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
