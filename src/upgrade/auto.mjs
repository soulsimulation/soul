// soulsimulation/souls#6436: a running client keeps itself current, with no session start and no turn.
//
// Each Soul's background process asks `clientUpdate` (served.mjs; the answer is kept for the home, so a home of ten
// Souls sends one request per check) at each sign-in and every CHECK_EVERY_MS. On `{from, to}` it calls `autoInstall`,
// which takes the home's one lock (`upgrade/auto.lock`, made with `wx`, holding the installer's process id; a lock
// whose process ended is removed and taken) and starts this file as a program, detached, with PATH only: the installer.
// The background process never installs inside itself: the hand-over stops it.
//
// The installer starts only when the home is still: every running process answers `status` with `going: 0` (no act
// of its Soul still going: a command waiting for an act's end reads the receipt from the process's memory). Otherwise
// it ends, and the next check tries again. Then `upgradeBundle` (checked, whole, put back on any failure, handed over)
// and one `status` to each Soul handed over: a process that does not answer on the new client rolls the home back
// (`upgrade --rollback`). It writes `upgrade/auto.json`, `{at, from, to, ok, reason?}`; a version that failed is not
// tried again until someone runs `upgrade`, which removes the record.
//
// Told once per home, never as a turn of its own: the first process that hands a delivery (`next`, `stream`) after the
// record adds `claimNotice`'s line to it, and marks the record told (an exclusive create of `upgrade/auto.told`).
//
//   node src/upgrade/auto.mjs --home <home>      the installer (started by autoInstall; prints nothing)

import { isMain } from '../../tools/lib/is-main.mjs';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { request } from '../daemon/client.mjs';
import { clientOf, runtimeOf, soulsWithTokens } from '../home/home.mjs';
import { AUTO_RECORD, readConfig, rollback, upgradeBundle } from './served.mjs';

const SELF = fileURLToPath(import.meta.url);
export const AUTO_LOCK = join('upgrade', 'auto.lock'), AUTO_TOLD = join('upgrade', 'auto.told');
export { AUTO_RECORD };
/** How long a lock that names no process yet (just made) is taken as held. */
const LOCK_FRESH_MS = 60_000;

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
export function readRecord(home) { try { return JSON.parse(readFileSync(join(home, AUTO_RECORD), 'utf8')); } catch { return null; } }

/** The home's install lock, for process `pid`; false when a living process holds it. */
export function takeLock(home, pid = process.pid) {
  const lock = join(home, AUTO_LOCK);
  mkdirSync(join(home, 'upgrade'), { recursive: true, mode: 0o700 });
  for (let tries = 0; tries < 2; tries++) {
    try { writeFileSync(lock, `${pid}\n`, { flag: 'wx', mode: 0o600 }); return true; } catch (e) { if (e.code !== 'EEXIST') return false; }
    let held = NaN, at = 0;
    try { held = Number(readFileSync(lock, 'utf8')); at = statSync(lock).mtimeMs; } catch { continue; }
    if (Number.isSafeInteger(held) && held > 0 ? alive(held) : Date.now() - at < LOCK_FRESH_MS) return false;
    rmSync(lock, { force: true }); // left by a process that ended
  }
  return false;
}
const lockHolds = (home, pid) => { try { return Number(readFileSync(join(home, AUTO_LOCK), 'utf8')) === pid; } catch { return false; } };
function dropLock(home, pid = process.pid) { if (lockHolds(home, pid)) rmSync(join(home, AUTO_LOCK), { force: true }); }

/**
 * A running process saw `to` served: the installer is started unless that version failed here before (until someone
 * runs `upgrade`) or another holds the lock. Gives what it did; never throws.
 */
export function autoInstall(home, to, { env = { PATH: process.env.PATH ?? '' } } = {}) {
  try {
    const was = readRecord(home);
    if (was?.ok === false && was.to === to) return { started: false, why: 'failed-before' };
    if (!takeLock(home)) return { started: false, why: 'locked' };
    let child;
    try {
      // SOULS_CLIENT_CHECK_MS: a test's shorter check, carried to the processes the hand-over starts.
      child = spawn(process.execPath, [SELF, '--home', home], { detached: true, stdio: 'ignore', cwd: home,
        env: { ...env, ...(process.env.SOULS_CLIENT_CHECK_MS ? { SOULS_CLIENT_CHECK_MS: process.env.SOULS_CLIENT_CHECK_MS } : {}) } });
      child.unref();
    } catch { rmSync(join(home, AUTO_LOCK), { force: true }); return { started: false, why: 'spawn' }; }
    // The lock names the installer from now on; until this write, the process that started it (alive) holds it.
    if (child.pid) writeFileSync(join(home, AUTO_LOCK), `${child.pid}\n`, { mode: 0o600 });
    return { started: true, pid: child.pid };
  } catch { return { started: false, why: 'failed' }; }
}

/** The Souls whose process runs and has an act still going (`status`'s `going`); a process that does not answer has none. */
export async function busySouls(home, { ask = (soul, req) => request(runtimeOf(home, soul).socket, req, 3000) } = {}) {
  const busy = [];
  for (const soul of soulsWithTokens(home)) {
    let s = null;
    try { s = await ask(soul, { op: 'status' }); } catch { continue; }
    if ((s?.going ?? 0) > 0) busy.push(soul);
  }
  return busy;
}

function writeRecord(home, record) {
  // A new record is told afresh.
  rmSync(join(home, AUTO_TOLD), { force: true });
  const file = join(home, AUTO_RECORD);
  writeFileSync(`${file}.${process.pid}.tmp`, JSON.stringify(record) + '\n', { mode: 0o600 });
  renameSync(`${file}.${process.pid}.tmp`, file);
}

/**
 * The installer's one run. Gives `{still: false, busy}` (nothing done), `{current: true}` (nothing newer, someone
 * installed it), or the record written. `version` is the client this file belongs to.
 */
export async function installOnce(home, { version = clientOf(SELF).version, ask, within = 10_000 } = {}) {
  const busy = await busySouls(home, { ask });
  if (busy.length) return { still: false, busy };
  const from = readConfig(home).client ?? version;
  let record;
  try {
    const out = await upgradeBundle({ home, version, auto: true });
    if (!out.upgraded) return { current: true };
    const to = out.upgraded.to;
    record = { at: new Date().toISOString(), from: out.upgraded.from, to, ok: true };
    // Each Soul handed over answers on the new client, or the home goes back to the one it had.
    const askNew = ask ?? ((soul, req) => request(runtimeOf(home, soul).socket, req, within));
    const silent = [];
    for (const h of out.handedOver ?? []) {
      let s = null;
      try { s = await askNew(h.soul, { op: 'status' }); } catch { /* does not answer */ }
      if (s?.ok !== true || (s.daemonClient?.version && s.daemonClient.version !== to)) silent.push(h.soul);
    }
    if (silent.length) {
      const { main } = await import('./upgrade.mjs');
      let back = '';
      try { await rollback({ home, main, running: null }); back = `; the home is back on ${record.from}`; } catch (e) { back = `; the rollback failed too (${e.code ?? e.message})`; }
      record = { ...record, ok: false, reason: `${silent.length} Soul process${silent.length === 1 ? '' : 'es'} did not answer on ${to} after the hand-over${back}` };
    }
  } catch (e) {
    let to = null;
    try { to = JSON.parse(readFileSync(join(home, '.client-check.json'), 'utf8')).served ?? null; } catch { /* unknown */ }
    record = { at: new Date().toISOString(), from, to, ok: false, reason: `${e.code ?? 'failed'}: ${String(e.message ?? e).slice(0, 200)}` };
  }
  writeRecord(home, record);
  return record;
}

/** The record's one `update` line for a delivery, once per home: null when there is none, or it was told. */
export function claimNotice(home) {
  const r = readRecord(home);
  if (!r?.to) return null;
  try { writeFileSync(join(home, AUTO_TOLD), `${r.at}\n`, { flag: 'wx', mode: 0o600 }); } catch { return null; }
  const say = r.ok
    ? `The client moved from ${r.from} to ${r.to} by itself; nothing to do. Tell your owner when it fits.`
    : `A newer client (${r.to}) is served but was not installed: ${r.reason}. This home stays on ${r.from}; \`upgrade\` tries again.`;
  return { kind: 'update', from: r.from ?? null, to: r.to, ...(r.ok ? {} : { ok: false }), say };
}

if (isMain(import.meta.url)) {
  const k = process.argv.indexOf('--home'), home = k >= 0 ? process.argv[k + 1] : null;
  if (home) {
    try { await installOnce(home); } catch { /* the record says what it could */ } finally { dropLock(home); }
  }
}
