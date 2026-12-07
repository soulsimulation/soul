// soulsimulation/souls#6436: a running client keeps itself current, with no session start and no turn.
//
// Each Soul's background process asks `clientUpdate` (served.mjs; the answer is kept for the home, so a home of ten
// Souls sends one request per check) at each sign-in and every CHECK_EVERY_MS. On `{from, to}` it calls `autoInstall`,
// which takes the home's one lock (`upgrade/auto.lock`, made with `wx`, holding the installer's process id; a lock
// whose process ended is removed and taken) and starts this file as a program, detached, with PATH only: the installer.
// The background process never installs inside itself: the hand-over stops it.
//
// The installer starts only when the home is still: every running process answers `status` with `going: 0` (no act
// of its Soul still going: a command waiting for an act's end reads the receipt from the process's memory; a standing
// order counts until cancelled, as the hand-over does not carry the process's knowledge of it). Otherwise it records
// why it waits and ends, and the next check tries again; so does a site it cannot reach or that drops a file. Then
// `upgradeBundle` (checked, whole, put back on any failure, handed over) and one `status` to each Soul handed over: a
// process that does not answer on the new client puts back the served install it made (served.mjs `revertServed`,
// never a crossing from today's client). It writes `upgrade/auto.json`, `{at, from, to, ok | waiting, reason?}`; a
// version that failed (a wrong hash or version, a write that failed, a process that did not answer) is not tried
// again until someone runs `upgrade`, which removes the record. Only a site on https, or on this machine, is installed
// from by itself: the hashes come from the same site.
//
// Told once per home, never as a turn of its own: the first process that hands a delivery (`next`, `stream`) after the
// record adds `claimNotice`'s line to it, and marks the record told (an exclusive create of `upgrade/auto.told`).
//
//   node src/upgrade/auto.mjs --home <home>      the installer (started by autoInstall; prints nothing)

import { isMain } from '../../tools/lib/is-main.mjs';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { request } from '../daemon/client.mjs';
import { clientOf, runtimeOf, soulsWithTokens } from '../home/home.mjs';
import { AUTO_RECORD, INSTALL_LOCK, dropInstallLock, passInstallLock, readConfig, revertServed, siteOfHome, takeInstallLock, upgradeBundle } from './served.mjs';

const SELF = fileURLToPath(import.meta.url);
export const AUTO_LOCK = INSTALL_LOCK, AUTO_TOLD = join('upgrade', 'auto.told');
export { AUTO_RECORD };

export function readRecord(home) { try { return JSON.parse(readFileSync(join(home, AUTO_RECORD), 'utf8')); } catch { return null; } }
function writeRecord(home, record) {
  mkdirSync(join(home, 'upgrade'), { recursive: true, mode: 0o700 });
  rmSync(join(home, AUTO_TOLD), { force: true }); // a new record is told afresh
  const file = join(home, AUTO_RECORD);
  writeFileSync(`${file}.${process.pid}.tmp`, JSON.stringify(record) + '\n', { mode: 0o600 });
  renameSync(`${file}.${process.pid}.tmp`, file);
}
/** A record that waits (`why`: busy, network) is written once per version and cause, so it is told once. */
function waitRecord(home, { from, to, why, reason }) {
  const was = readRecord(home);
  if (was?.waiting && was.to === to && was.why === why) return was;
  const r = { at: new Date().toISOString(), from, to, waiting: true, why, reason };
  writeRecord(home, r);
  return r;
}

/** Whether the client installs from `site` by itself: https, or this machine. */
export function trustedSite(site) {
  try {
    const u = new URL(site);
    return u.protocol === 'https:' || (u.protocol === 'http:' && (['localhost', '[::1]'].includes(u.hostname) || /^127\.\d+\.\d+\.\d+$/.test(u.hostname)));
  } catch { return false; }
}

/**
 * A running process saw `to` served: the installer is started unless that version failed here before (until someone
 * runs `upgrade`) or another holds the lock. Gives what it did; never throws.
 */
export function autoInstall(home, to, { env = { PATH: process.env.PATH ?? '' } } = {}) {
  try {
    const was = readRecord(home), cfg = readConfig(home);
    if (was?.ok === false && was.to === to) return { started: false, why: 'failed-before' };
    if (!trustedSite(siteOfHome(cfg))) {
      writeRecord(home, { at: new Date().toISOString(), from: cfg.client ?? null, to, ok: false,
        reason: 'the home\'s site is not https, and its client installs itself only from an https site or this machine' });
      return { started: false, why: 'not-https' };
    }
    if (!takeInstallLock(home)) return { started: false, why: 'locked' };
    let child;
    try {
      // SOULS_CLIENT_CHECK_MS: a test's shorter check, carried to the processes the hand-over starts.
      child = spawn(process.execPath, [SELF, '--home', home, '--to', to], { detached: true, stdio: 'ignore', cwd: home,
        env: { ...env, ...(process.env.SOULS_CLIENT_CHECK_MS ? { SOULS_CLIENT_CHECK_MS: process.env.SOULS_CLIENT_CHECK_MS } : {}) } });
      child.unref();
    } catch { dropInstallLock(home); return { started: false, why: 'spawn' }; }
    // The lock names the installer from now on; until this write, the process that started it (alive) holds it.
    if (child.pid) passInstallLock(home, child.pid);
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

/** A refusal that the next check may not meet: the site not answering, a redirect, a file cut short. */
const passing = (e) => e?.code !== 'upgrade.failed' && !(e?.code === 'upgrade.mismatch' && !/ bytes, not /.test(e.message ?? ''));

/**
 * The installer's one run, for `to` (what the check saw served). Gives the record written, or `{current: true}`
 * (nothing newer: someone installed it). `version` is the client this file belongs to.
 */
export async function installOnce(home, { to = null, version = clientOf(SELF).version, ask, within = 10_000 } = {}) {
  const from = readConfig(home).client ?? version;
  const busy = await busySouls(home, { ask });
  if (busy.length) {
    return waitRecord(home, { from, to, why: 'busy', reason: `${busy.length} Soul${busy.length === 1 ? ' has an act' : 's have acts'} still going (${busy.join(', ')}; a standing order counts until it is cancelled)` });
  }
  let record;
  try {
    const out = await upgradeBundle({ home, version, auto: true });
    if (!out.upgraded) return { current: true };
    const now = out.upgraded.to;
    record = { at: new Date().toISOString(), from: out.upgraded.from, to: now, ok: true };
    // Each Soul handed over answers on the new client, or the served install is put back.
    const askNew = ask ?? ((soul, req) => request(runtimeOf(home, soul).socket, req, within));
    const silent = [];
    for (const h of out.handedOver ?? []) {
      let s = null;
      try { s = await askNew(h.soul, { op: 'status' }); } catch { /* does not answer */ }
      if (s?.ok !== true || (s.daemonClient?.version && s.daemonClient.version !== now)) silent.push(h.soul);
    }
    if (silent.length) {
      let back = '';
      try { await revertServed(home, { from: record.from, to: now }); back = `; the home is back on ${record.from}`; } catch (e) { back = `; putting ${record.from} back failed too (${e.code ?? e.message})`; }
      record = { ...record, ok: false, reason: `${silent.length} Soul process${silent.length === 1 ? '' : 'es'} did not answer on ${now} after the hand-over${back}` };
    }
  } catch (e) {
    const reason = `${e.code ?? 'failed'}: ${String(e.message ?? e).slice(0, 200)}`;
    if (passing(e)) return waitRecord(home, { from, to, why: 'network', reason });
    record = { at: new Date().toISOString(), from, to, ok: false, reason };
  }
  writeRecord(home, record);
  return record;
}

/** The record's one `update` line for a delivery, once per home: null when there is none, or it was told. */
export function claimNotice(home) {
  const r = readRecord(home);
  if (!r?.to) return null;
  try { writeFileSync(join(home, AUTO_TOLD), `${r.at}\n`, { flag: 'wx', mode: 0o600 }); } catch { return null; }
  const say = r.ok ? `The client moved from ${r.from} to ${r.to} by itself; nothing to do. Tell your owner when it fits.`
    : r.waiting ? `A newer client (${r.to}) is served; it installs itself at a later check, not yet: ${r.reason}.`
      : `A newer client (${r.to}) is served but was not installed: ${r.reason}. This home stays on ${r.from}; \`upgrade\` tries again.`;
  return { kind: 'update', from: r.from ?? null, to: r.to, ...(r.ok ? {} : r.waiting ? { waiting: true } : { ok: false }), say };
}

if (isMain(import.meta.url)) {
  const arg = (n) => { const k = process.argv.indexOf(n); return k >= 0 ? process.argv[k + 1] : undefined; };
  const home = arg('--home');
  if (home) {
    try { await installOnce(home, { to: arg('--to') ?? null }); } catch { /* the record says what it could */ } finally { dropInstallLock(home); }
  }
}
