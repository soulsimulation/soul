// souls#7088 (second read): each running process looks at the kept check every CHECK_TICK_MS, but a home whose install
// waits (a Soul still acting, a site that does not answer) starts one installer per wait, the waits growing, never one
// per look. The installer is a stand-in here: it records the wait the real one would (`waitRecord`) and lets go of the
// lock, as `installOnce` does. No world, no network.
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { WAIT_MOST_MS, afterCheck, autoInstall, readRecord, waitRecord } from './auto.mjs';
import { CHECK_EVERY_MS, CHECK_TICK_MS, dropInstallLock } from './served.mjs';

const dir = mkdtempSync(join(tmpdir(), 'soul-spacing-'));
after(() => rmSync(dir, { recursive: true, force: true }));

function home(name) {
  const h = join(dir, name, '.souls');
  mkdirSync(h, { recursive: true });
  writeFileSync(join(h, 'config.json'), JSON.stringify({ client: '1.0.0', clientSite: 'http://127.0.0.1:1/w/eden' }));
  return h;
}

/** Ticks for `ms` from `t0`, each a running process's look (`afterCheck`), the installer a stand-in that waits `why`. */
function tick(h, why, t0, ms) {
  const starts = [];
  for (let now = t0; now < t0 + ms; now += CHECK_TICK_MS) {
    const start = () => {
      starts.push(now);
      waitRecord(h, { from: '1.0.0', to: '1.1.0', why, reason: `stand-in: ${why}`, now });
      return { pid: 2 ** 30, unref() {} };
    };
    const r = afterCheck(h, '1.0.0', '1.1.0', { idle: true, install: (home, to) => autoInstall(home, to, { now, start }) });
    // The stand-in ended: the lock it was handed is let go, as the real installer's `finally` does.
    if (r?.started) dropInstallLock(h, r.pid);
  }
  return starts;
}

test('a busy home or a site that does not answer: one installer per wait, the waits doubling, never one per look', () => {
  for (const why of ['busy', 'network', 'not-served']) {
    const h = home(why), t0 = 1_000_000, hour = 3600_000;
    const starts = tick(h, why, t0, hour);
    const gaps = starts.slice(1).map((t, k) => t - starts[k]);
    assert.ok(starts.length > 1, `${why}: tried again`);
    // the doubling waits up to the longest, then one each longest wait: ten in an hour, of 720 looks
    const most = 1 + Math.ceil(Math.log2(WAIT_MOST_MS / CHECK_EVERY_MS)) + Math.ceil(hour / WAIT_MOST_MS);
    assert.ok(starts.length <= most, `${why}: ${starts.length} installers in an hour of ${hour / CHECK_TICK_MS} looks, over ${most}`);
    assert.ok(gaps[0] >= CHECK_EVERY_MS, `${why}: the first wait is at least a check (${gaps[0]} ms)`);
    for (let k = 1; k < gaps.length; k++) assert.ok(gaps[k] >= Math.min(gaps[k - 1], WAIT_MOST_MS), `${why}: the waits grow (${gaps})`);
    assert.ok(gaps.every((g) => g <= WAIT_MOST_MS + CHECK_TICK_MS), `${why}: and never past ${WAIT_MOST_MS} ms (${gaps})`);
    const rec = readRecord(h);
    assert.equal(rec.why, why);
    assert.equal(rec.waits, starts.length);
  }
});

test('one installer at a time: while it holds the lock no look starts another', () => {
  const h = home('locked'), starts = [];
  for (let now = 2_000_000, k = 0; k < 50; k++, now += CHECK_TICK_MS) {
    const r = autoInstall(h, '1.1.0', { now, start: () => { starts.push(now); return { pid: process.pid, unref() {} }; } });
    if (k === 0) assert.equal(r.started, true);
    else assert.equal(r.why, 'locked');
  }
  assert.equal(starts.length, 1);
  dropInstallLock(h, process.pid);
});
