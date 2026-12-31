// soulsimulation/soulsimulation#6436: a running client keeps itself current, with no session start and no turn.
//
// Each Soul's background process asks `clientUpdate` (served.mjs; the answer is kept for the home, so a home of ten
// Souls sends one request per check) at each sign-in and every CHECK_EVERY_MS. On `{from, to}` it calls `autoInstall`,
// which takes the home's one lock (`upgrade/auto.lock`, made with `wx`, holding the installer's process id; a lock
// whose process ended is removed and taken) and starts this file as a program, detached, with PATH only: the installer.
// The background process never installs inside itself: the hand-over stops it.
//
// The installer starts at once when the home is still: no running process answers `status` with an act of its Soul still
// going (a command waiting for an act's end reads the receipt from the process's memory). A standing order (a follow) is
// none: the world holds it, and the next process takes it over (`../daemon/open-orders.mjs`). A process of a client
// before that says no `orders`, and all it has going counts. Otherwise the installer records why it waits and ends, and the
// next check tries again. A home whose Souls are never all still at one look waits so for BUSY_MOST_MS, then the client is
// installed all the same: that cuts nothing, as each Soul's process is stopped between two of its own acts. So does a site it cannot reach or that drops a file, each
// told by its own cause (`causeOf`); a file of the wrong length again and again waits twice as long each time. Then
// `upgradeBundle` (checked, whole, put back on any failure, handed over) and one `status` to each Soul handed over: a
// process that does not answer on the new client puts back the served install it made (served.mjs `revertServed`,
// never a crossing from the former client, nor a config field it did not write). Each Soul's process is stopped only once
// it has no act going, the first that has none first (#6644); one still acting at the hand-over's (or the revert's) deadline stays on its client, and
// asks for the installer once it is still (`afterCheck`). It writes `upgrade/auto.json`, `{at, from, to, ok | waiting, reason?}`; a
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
import { mkdirSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { request } from '../daemon/client.mjs';
import { clientOf, runtimeOf, soulsWithTokens } from '../home/home.mjs';
import { AUTO_RECORD, CHECK_EVERY_MS, INSTALL_LOCK, clientVersion, dropInstallLock, handOver, passInstallLock, readConfig, revertServed, siteOfHome, takeInstallLock, upgradeBundle } from './served.mjs';

const SELF = fileURLToPath(import.meta.url);
export const AUTO_LOCK = INSTALL_LOCK, AUTO_TOLD = join('upgrade', 'auto.told');
export { AUTO_RECORD };

export function readRecord(home) { try { return JSON.parse(readFileSync(join(home, AUTO_RECORD), 'utf8')); } catch { return null; } }
function writeRecord(home, record, { told = false } = {}) {
  mkdirSync(join(home, 'upgrade'), { recursive: true, mode: 0o700 });
  if (!told) rmSync(join(home, AUTO_TOLD), { force: true }); // a new record is told afresh
  const file = join(home, AUTO_RECORD);
  writeFileSync(`${file}.${process.pid}.tmp`, JSON.stringify(record) + '\n', { mode: 0o600 });
  renameSync(`${file}.${process.pid}.tmp`, file);
}
/**
 * A record that waits (`why`: busy, or a cause of `causeOf`) is written once per version and cause, so it is told once.
 * #6644: a file of the wrong length (`short`) costs a whole download each time: each one for the same version doubles
 * the wait before the next try (`tries`, `retryAt`, from CHECK_EVERY_MS up to a day). A wait of another cause between
 * two (a busy check, a site that did not answer) keeps them, and keeps the backoff told; only an install, a failure
 * kept or a newer version clears them. The first says so; the later ones are not told.
 * souls#7088: and every wait of the same version, whatever its cause (a busy Soul, a site that did not answer),
 * spaces the next try: `waits`, and `nextTry` CHECK_EVERY_MS after the first, twice as long after each one after,
 * up to WAIT_MOST_MS (the ten minutes the check once took). The processes look at the kept check every few seconds;
 * the installer starts again only once `nextTry` is past, so a home waiting on a standing order or a broken site starts
 * one installer in each wait, never one a look.
 */
const BACKOFF_MAX_MS = 24 * 3600_000;
export const WAIT_MOST_MS = Math.max(CHECK_EVERY_MS, 10 * 60_000);
/** How long a home whose Souls are never all still at one look waits for that, ms; its next check after it installs. */
export const BUSY_MOST_MS = 30 * 60_000;
/** Since when (ms) the home's Souls were found busy, by its waiting record, whatever version it waited for; null: they were not. */
const busySince = (was) => (was?.waiting ? Date.parse(was.busySince ?? (was.why === 'busy' ? was.at : '')) || null : null);
export function waitRecord(home, { from, to, why, reason, now = Date.now() }) {
  const was = readRecord(home), same = was?.waiting && was.to === to;
  const backoff = same && was.tries ? { tries: was.tries, retryAt: was.retryAt } : null;
  const waits = (same ? was.waits ?? 0 : 0) + 1;
  const since = busySince(was) ?? (why === 'busy' ? now : null);
  const spacing = { waits, nextTry: new Date(now + Math.min(CHECK_EVERY_MS * 2 ** (waits - 1), WAIT_MOST_MS)).toISOString(), ...(since ? { busySince: new Date(since).toISOString() } : {}) };
  if (same && was.why === why && why !== 'short') { const again = { ...was, ...spacing }; writeRecord(home, again, { told: true }); return again; }
  let r;
  if (why === 'short') {
    const tries = (backoff?.tries ?? 0) + 1;
    r = same && was.why === 'short' ? { ...was } : { at: new Date(now).toISOString(), from, to, waiting: true, why,
      reason: tries === 1 ? `${reason}; each time a file comes so again, the next try waits twice as long, up to a day` : reason };
    Object.assign(r, { tries, retryAt: new Date(now + Math.min(CHECK_EVERY_MS * 2 ** (tries - 1), BACKOFF_MAX_MS)).toISOString() });
    Object.assign(r, spacing, { nextTry: r.retryAt }); // its own doubling wait spaces it
  } else r = { at: new Date(now).toISOString(), from, to, waiting: true, why, reason, ...backoff, ...spacing };
  writeRecord(home, r, { told: !!backoff });
  return r;
}

/**
 * #6644: why an install did not happen, from its refusal: `final` (a full-length wrong hash or version, a failed write:
 * not tried again by itself), else a waiting cause tried at a later check, with words that name it.
 */
const CAUSES = {
  'upgrade.unreachable': ['network', 'the site did not answer'],
  'upgrade.redirect': ['redirect', 'the site answered with a redirect, which is not followed'],
  'upgrade.not-served': ['not-served', 'the site does not serve every file of that client'],
  'world.previous-engine': ['previous-engine', 'the world has rolled back to its previous engine'],
  'upgrade.not-a-world': ['not-a-world', 'the site\'s /v1/config does not describe a client'],
};
export function causeOf(e) {
  const code = e?.code, text = String(e?.message ?? e).replace(/; check your connection(, then run it again)?$/, ''), detail = (text.startsWith(`${code}: `) ? text : `${code ?? 'error'}: ${text}`).slice(0, 240);
  if (code === 'upgrade.failed' || (code === 'upgrade.mismatch' && !/ bytes, not /.test(e.message ?? ''))) return { final: true, reason: detail };
  if (code === 'upgrade.mismatch') return { why: 'short', reason: `the site gave a file of the wrong length (${detail})` };
  const [why, said] = CAUSES[code] ?? (typeof code === 'string' ? ['refused', `the install was refused (${code})`] : ['error', 'the installer met an unexpected error']);
  return { why, reason: `${said} (${detail})` };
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
export function autoInstall(home, to, { env = { PATH: process.env.PATH ?? '' }, now = Date.now(), start = spawn } = {}) {
  try {
    const was = readRecord(home), cfg = readConfig(home);
    if (was?.ok === false && was.to === to) return { started: false, why: 'failed-before' };
    if (was?.waiting && was.to === to && was.retryAt && Date.parse(was.retryAt) > now) return { started: false, why: 'backing-off' };
    if (was?.waiting && was.to === to && was.nextTry && Date.parse(was.nextTry) > now) return { started: false, why: 'waiting' };
    if (!trustedSite(siteOfHome(cfg))) {
      writeRecord(home, { at: new Date().toISOString(), from: cfg.client ?? null, to, ok: false,
        reason: 'the home\'s site is not https, and its client installs itself only from an https site or this machine' });
      return { started: false, why: 'not-https' };
    }
    if (!takeInstallLock(home)) return { started: false, why: 'locked' };
    let child;
    try {
      // SOULS_CLIENT_CHECK_MS: a test's shorter check, carried to the processes the hand-over starts.
      child = start(process.execPath, [SELF, '--home', home, '--to', to], { detached: true, stdio: 'ignore', cwd: home,
        env: { ...env, ...(process.env.SOULS_CLIENT_CHECK_MS ? { SOULS_CLIENT_CHECK_MS: process.env.SOULS_CLIENT_CHECK_MS } : {}) } });
      child.unref();
    } catch { dropInstallLock(home); return { started: false, why: 'spawn' }; }
    // The lock names the installer from now on; until this write, the process that started it (alive) holds it.
    if (child.pid) passInstallLock(home, child.pid);
    return { started: true, pid: child.pid };
  } catch { return { started: false, why: 'failed' }; }
}

/** How many acts a process's `status` says its end would lose: those going but the standing orders (`orders`), which the next process takes over. */
const midActs = (s) => (s?.going ?? 0) - (s?.orders ?? 0);
/** The Souls whose process runs and has such an act going; a process that does not answer has none. */
export async function busySouls(home, { ask = (soul, req) => request(runtimeOf(home, soul).socket, req, 3000) } = {}) {
  const busy = [];
  for (const soul of soulsWithTokens(home)) {
    let s = null;
    try { s = await ask(soul, { op: 'status', peek: true }); } catch { continue; }
    if (midActs(s) > 0) busy.push(soul);
  }
  return busy;
}

/** #6644: the client a Soul's process started now runs: the home's `bin/eden.mjs`, by the version it says. */
export function homeClient(home) {
  try { return clientVersion(readFileSync(join(home, 'bin', 'eden.mjs'), 'utf8')) ?? null; } catch { return null; }
}
/**
 * souls#6839 with #7088: whether the home gave up installing `to` by itself (its record says it failed, and it is not
 * tried again until someone runs `upgrade`). Only then is a running listener told to run `upgrade`; otherwise the
 * listener moves with the home and says the move, one line per version.
 */
export function gaveUp(home, to) {
  try { const r = JSON.parse(readFileSync(join(home, AUTO_RECORD), 'utf8')); return r?.ok === false && r.to === to; } catch { return false; }
}

/**
 * #6644: whether this process runs another client than the home's: an install, or the revert of one, left it running
 * (an act of its Soul still going at the hand-over); once it has none, it asks for the installer, which hands it over.
 * Gives the home's client then, else null.
 */
export function behindHome(home, version) {
  const c = homeClient(home);
  return version && c && c !== version ? c : null;
}

/**
 * #6644: what the running process does after each check: `to` (served and newer) is installed; else, or when `to`
 * failed here before (a revert may have left this process on it), a process on another client than the home's, with
 * no act going, asks for the installer to hand it over.
 */
export function afterCheck(home, version, to, { idle, install = autoInstall } = {}) {
  const r = to ? install(home, to) : null;
  if ((!to || r?.why === 'failed-before') && idle) {
    const c = behindHome(home, version);
    if (c) return install(home, c);
  }
  return r;
}

/** Hand-over and revert each wait this long at most for stillness; the installer keeps its lock fresh meanwhile. */
const STILL_WITHIN_MS = 15 * 60_000, REVERT_STILL_WITHIN_MS = 10 * 60_000, STILL_POLL_MS = 250;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
/**
 * #6644: `handOver`'s `still`: a Soul's process is stopped only once it has no act going, so an act started during
 * the download or the hand-over of another Soul is not cut. Of the Souls left it gives the first found so, so that one
 * that acts for long keeps no other waiting. One deadline for the whole hand-over (under the lock's 30 minutes); a Soul
 * still acting then is left on its process, handed over at a later check.
 */
function stillness(home, ask, within) {
  const until = Date.now() + within, lock = join(home, INSTALL_LOCK);
  return async (souls) => {
    for (;;) {
      for (const soul of souls) {
        let s = null;
        try { s = await ask(soul, { op: 'status', peek: true }); } catch { return soul; } // a process that does not answer has no act to cut
        if (midActs(s) <= 0) return soul;
      }
      if (Date.now() >= until) return null;
      // The lock this installer holds stays fresh while it waits (a lock older than 30 minutes is stale).
      try { if (Number(readFileSync(lock, 'utf8')) === process.pid) { const t = new Date(); utimesSync(lock, t, t); } } catch { /* none held */ }
      await sleep(STILL_POLL_MS);
    }
  };
}
const plural = (n, one, many) => (n === 1 ? one : many);

/**
 * The installer's one run, for `to` (what the check saw served). Gives the record written, or `{current: true}`
 * (nothing newer: someone installed it). `version` is the client this file belongs to.
 */
export async function installOnce(home, { to = null, version = clientOf(SELF).version, ask, within = 10_000, stillWithin = STILL_WITHIN_MS, revertWithin = REVERT_STILL_WITHIN_MS } = {}) {
  const from = readConfig(home).client ?? version, installed = homeClient(home) ?? from;
  const askNow = ask ?? ((soul, req) => request(runtimeOf(home, soul).socket, req, 3000));
  if (to && to === installed) {
    // A process an install (or its revert) left behind asked: hand over each process on another client than the
    // home's, once it is still; the record's `behind` keeps only those still left.
    const behind = [];
    for (const soul of soulsWithTokens(home)) {
      let s = null;
      try { s = await askNow(soul, { op: 'status', peek: true }); } catch { continue; }
      const v = s?.daemonClient?.version;
      if (v && v !== installed) behind.push(soul);
    }
    const handedOver = behind.length ? await handOver(home, { souls: behind, still: stillness(home, askNow, stillWithin) }) : [];
    const rec = readRecord(home);
    if (rec?.behind) {
      const moved = new Set(handedOver.filter((h) => !h.behind).map((h) => h.soul));
      const left = rec.behind.filter((soul) => !moved.has(soul));
      if (left.length !== rec.behind.length) {
        if (left.length) rec.behind = left; else delete rec.behind;
        writeRecord(home, rec, { told: true });
      }
    }
    return { current: true, handedOver };
  }
  const busy = await busySouls(home, { ask });
  const since = busySince(readRecord(home));
  if (busy.length && !(since && Date.now() - since >= BUSY_MOST_MS)) {
    return waitRecord(home, { from, to, why: 'busy', reason: `${busy.length} Soul${busy.length === 1 ? ' has an act' : 's have acts'} still going (${busy.join(', ')}); after half an hour of this it is installed all the same, and each Soul moves to it between two acts` });
  }
  let record;
  try {
    const still = stillness(home, askNow, stillWithin);
    const out = await upgradeBundle({ home, version, auto: true, still });
    if (!out.upgraded) return { current: true };
    const now = out.upgraded.to;
    record = { at: new Date().toISOString(), from: out.upgraded.from, to: now, ok: true };
    const behind = (out.handedOver ?? []).filter((h) => h.behind).map((h) => h.soul);
    if (behind.length) Object.assign(record, { behind, reason: `${behind.join(', ')} kept an act going through the hand-over, so ${plural(behind.length, 'its process stays', 'their processes stay')} on ${record.from} until it ends; a later check hands ${plural(behind.length, 'it', 'them')} over` });
    const unsaved = (out.handedOver ?? []).flatMap((h) => (h.unsaved ?? []).map((u) => ({ soul: h.soul, ...u })));
    if (unsaved.length) record.unsaved = unsaved;
    // Each Soul handed over answers on the new client, or the served install is put back.
    const askNew = ask ?? ((soul, req) => request(runtimeOf(home, soul).socket, req, within));
    const silent = [];
    for (const h of (out.handedOver ?? []).filter((x) => !x.behind)) {
      let s = null;
      try { s = await askNew(h.soul, { op: 'status', peek: true }); } catch { /* does not answer */ }
      if (s?.ok !== true || (s.daemonClient?.version && s.daemonClient.version !== now)) silent.push(h.soul);
    }
    if (silent.length) {
      // The revert waits for stillness on its own deadline; a Soul still acting after it stays on `now` until a later
      // check hands it back (`behindHome`: its process runs another client than the home's).
      let back = '', left = [];
      try {
        const reverted = await revertServed(home, { from: record.from, to: now, still: stillness(home, askNow, revertWithin) });
        left = (reverted.handedOver ?? []).filter((h) => h.behind).map((h) => h.soul);
        back = `; the home is back on ${record.from}`;
        if (left.length) back += `, but ${left.join(', ')} kept an act going, so ${plural(left.length, 'its process stays', 'their processes stay')} on ${now} until it ends; a later check hands ${plural(left.length, 'it', 'them')} back`;
      } catch (e) { back = `; putting ${record.from} back failed too (${e.code ?? e.message})`; }
      delete record.behind;
      record = { ...record, ok: false, ...(left.length ? { behind: left } : {}), reason: `${silent.length} Soul process${silent.length === 1 ? '' : 'es'} did not answer on ${now} after the hand-over${back}` };
    }
  } catch (e) {
    const cause = causeOf(e);
    if (!cause.final) return waitRecord(home, { from, to, why: cause.why, reason: cause.reason });
    record = { at: new Date().toISOString(), from, to, ok: false, reason: cause.reason };
  }
  writeRecord(home, record);
  return record;
}

/** The record's one `update` line for a delivery, once per home: null when there is none, or it was told. */
export function claimNotice(home) {
  const r = readRecord(home);
  if (!r?.to) return null;
  const on = readConfig(home).client ?? r.from; // the version it is on now, whatever changed it since the record
  try { writeFileSync(join(home, AUTO_TOLD), `${r.at}\n`, { flag: 'wx', mode: 0o600 }); } catch { return null; }
  const lost = r.unsaved ? `not saved as the old process stopped: ${r.unsaved.map((u) => `${u.file} of ${u.soul} (${u.code}): ${u.detail}`).join('; ')}` : null;
  const say = r.ok ? `The client moved from ${r.from} to ${r.to} by itself; ${lost ?? 'nothing to do'}${r.reason ? ` (${r.reason})` : ''}. Tell your owner when it fits.`
    : r.waiting ? `A newer client (${r.to}) is served; it installs itself at a later check, not yet: ${r.reason}.`
      : `A newer client (${r.to}) is served but was not installed: ${r.reason}. This home stays on ${on}; \`upgrade\` tries again.${lost ? ` Also ${lost}.` : ''}`;
  return { kind: 'update', from: r.from ?? null, to: r.to, ...(r.ok ? {} : r.waiting ? { waiting: true } : { ok: false }), say };
}

/** The line `claimNotice` gave was not printed: it is given once more. */
export function unclaimNotice(home) { rmSync(join(home, AUTO_TOLD), { force: true }); }

if (isMain(import.meta.url)) {
  const arg = (n) => { const k = process.argv.indexOf(n); return k >= 0 ? process.argv[k + 1] : undefined; };
  const home = arg('--home');
  if (home) {
    try { await installOnce(home, { to: arg('--to') ?? null }); } catch { /* the record says what it could */ } finally { dropInstallLock(home); }
  }
}
