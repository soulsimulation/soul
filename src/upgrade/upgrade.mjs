// A home on the former client comes across with its Souls and their memory (Engine v2 R18, #2821).
//
// The former client installs this one by its own `upgrade` (the frozen path, docs/architecture/api.md): the bundle replaced
// stays in `bin/eden-<version>.mjs`, `config.client` and `config.previousClient` say which is which. The home is kept as
// it is. This client's `upgrade` then brings each of its Souls across:
//
//   - A Soul of the former client is one `config.souls` names active whose token in credentials.json is not a v2 token.
//   - It is paired again through W2 with one approval by its owner. The request names the Soul's former id and its world
//     (`former`, `world`); the directory pairs the Soul X11 brought over for that former id, and only for the account
//     that owns it, and its answer says the former id back (`{token, grant, former}`).
//   - Then: the new token is kept under the new id; the old entry moves, untouched, to `formerly` in credentials.json
//     (the one file that holds tokens); the world gets its `gateway`; `aliases.json` maps the former id to the new one
//     (R14); and the Soul's folder takes its new id by a rename, every file in it as it was. (Not a link: R14's memory
//     refuses a folder reached through a symlink, rightly.)
//   - config.json as it was before the first change is kept in `upgrade/config-before.json`; `upgrade.json` records
//     which Soul became which.
//
// `upgrade --rollback` puts the former client back: its bundle, its config, its tokens and its folders' names. The new
// tokens are parked in credentials.json (`upgraded`), so a later upgrade restores them with no second approval. No
// memory file is written either way. A token never reaches an argument, a log line, an error or any file but credentials.json.

import { isMain } from '../../tools/lib/is-main.mjs';
import { heldSay, putFilesBack, replaceFile } from './replace.mjs';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ownerOnly } from '../away/owner.mjs';
import { byItself } from '../home/lock.mjs';
import { CREDENTIALS, Refused, findHome, folderOf, soulRowsOf } from '../home/home.mjs';
import { localId } from '../pair/pair.mjs';
import { mustKeep } from '../home/keeps.mjs';
import { pairAddress } from '../pair/address.mjs';
import { fillHistory } from '../home/doctor.mjs';
import { FOLDER_COPIES, SKILL_COPIES } from './writes.mjs';
import { holdsStub } from '../home/stub.mjs';
import { fetchFresh, proxySettings } from '../home/fetch.mjs';

export const RECORD = 'upgrade.json';
const RECORD_VERSION = 'souls-upgrade/1';
const ALIASES = 'aliases.json', ALIASES_VERSION = 'souls-aliases/1';
const BEFORE = join('upgrade', 'config-before.json');
// 4 Dec: a Soul whose crossing the directory refused for good is asked for again by a bare `upgrade` at most once a day.
// Only these refusals are kept: each is about the Soul, its world or its owner, and the next minute will not change it.
// Anything else (no network, a 5xx, `store`, `account-rate`, an approval that ran out) is asked for again next time.
const REFUSALS = join('upgrade', 'refused.json'), RETRY_AFTER_MS = 24 * 3600_000;
const LASTING =new Set(['world-unplaced', 'unknown-soul', 'not-yours', 'soul-retired', 'not-the-creator', 'not-the-former-soul', 'former', 'declined']);
// The home's client is replaced before its Souls cross, and the new client never hands a command to the earlier one
// (served/loader.mjs): a Soul that has not crossed does not run until it does, or until a rollback.
const refusedSay = (code) => `This Soul of the earlier client has not moved to the new one: its crossing was refused (${code}). `
  + 'Its memory and files in this home are untouched, but the new client cannot run it, so it is not running now. '
  + (LASTING.has(code) ? 'A bare `upgrade` asks again after a day. ' : 'A bare `upgrade` asks again. ')
  + 'To run it on the earlier client meanwhile, `upgrade --rollback` brings that client back for every Soul in this home.';
const V2_TOKEN = /^soul-[0-9a-f]{32}-\d+\.[0-9a-f]{64}$/;
const SOUL_ID = /^s_[A-Za-z0-9_-]+$/;
const VERSION_LINE = /^const VERSION = "([0-9.]+)";$/m;
const SELF = fileURLToPath(import.meta.url);

function readJson(file, fallback = {}) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch (e) {
    if (e.code === 'ENOENT') return fallback;
    throw new Refused('home-unreadable', `${file.endsWith(CREDENTIALS) ? CREDENTIALS : file} cannot be read`);
  }
}
function put(file, bytes, mode, how) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  try { writeFileSync(tmp, bytes, { mode }); chmodSync(tmp, mode); replaceFile(tmp, file, how); } catch (e) { rmSync(tmp, { force: true }); throw e; }
}
const putJson = (file, value, mode = 0o600) => put(file, JSON.stringify(value, null, 2) + '\n', mode);
const credentialsOf = (home) => ({ souls: {}, ...readJson(join(home, CREDENTIALS)) });

/** Where a world's v2 directory and gateway are, from the address today's home knows it by. */
export async function endpointsOf(url, get = fetchFresh) {
  let at;
  try { at = new URL(url); } catch { throw new Refused('pair-world-routing', 'the saved world address is invalid; the home is unchanged'); }
  const loopback = at.protocol === 'http:' && (['localhost', '[::1]'].includes(at.hostname) || at.hostname.endsWith('.localhost') || /^127\.(?:\d{1,3}\.){2}\d{1,3}$/.test(at.hostname));
  const installed = /^\/(preview\/)?w\/([a-z0-9][a-z0-9-]{0,62})(?:\/|$)/.test(at.pathname);
  if ((!installed && !loopback) || (at.protocol !== 'https:' && !loopback)) throw new Refused('pair-world-routing', 'save the canonical or preview world address before upgrading; the home is unchanged');
  return pairAddress(url, get);
}

/** The old database identity is not this home's nickname or its public URL slug. */
function formerWorldOf(home, old, world) {
  const valid = (id) => typeof id === 'string' && id.length > 0 && id.length <= 256
    && id === id.trim() && !/[\u0000-\u001f\u007f]/.test(id);
  const ids = [];
  if (world.worldId !== undefined) {
    if (!valid(world.worldId)) throw new Refused('former-world-invalid', 'the saved old world identity is invalid; the home is unchanged');
    ids.push(world.worldId);
  }
  // Released homes keep their Soul's current world in this noncredential runtime state.
  // A visit elsewhere cannot identify its home world: only the configured URL may supply a fallback.
  const file = join(home, 'souls', old, 'runtime', 'state.json');
  let state;
  try { state = JSON.parse(readFileSync(file, 'utf8')); } catch (e) {
    if (e.code !== 'ENOENT') throw new Refused('former-world-unreadable', 'the saved old world state cannot be read; the home is unchanged');
  }
  if (state?.world === world.url && state.worldId !== undefined) {
    if (!valid(state.worldId)) throw new Refused('former-world-invalid', 'the saved old world identity is invalid; the home is unchanged');
    ids.push(state.worldId);
  }
  if (!ids.length) throw new Refused('former-world-missing', 'the saved old world identity is missing; recover its world configuration before upgrading; the home is unchanged');
  if (new Set(ids).size !== 1) throw new Refused('former-world-conflict', 'saved identities for the same old world disagree; the home is unchanged');
  return ids[0];
}

/** The former client's Souls in the home: active in config.json, with a token that is not a v2 token. */
export function formerSouls(home) {
  const config = readJson(join(home, 'config.json')), creds = credentialsOf(home);
  return Object.entries(config.souls ?? {}).filter(([id, e]) => SOUL_ID.test(id) && e?.state === 'active').flatMap(([id, e]) => {
    const world = Object.keys(creds.souls[id] ?? {}).find((k) => typeof creds.souls[id][k]?.token === 'string' && !V2_TOKEN.test(creds.souls[id][k].token));
    const saved = world && config.worlds?.[world], url = saved?.url;
    if (!world) return [];
    if (!url) throw new Refused('former-world-missing', 'the saved old world address is missing; the home is unchanged');
    return [{ old: id, name: e.name ?? id, world, formerWorld: formerWorldOf(home, id, saved), url }];
  });
}

/** The record of which Soul became which. */
export const recordOf = (home) => readJson(join(home, RECORD), { version: RECORD_VERSION, souls: {} });

/**
 * W2's device grant for one former Soul: asks with its former id and world, calls `onAsk({link, code})`, polls until
 * the owner approves, and resolves to `{token, grant, former}` with the former id the directory said back. `ready()` throws
 * when the token could not be kept, as it is handed over once: nothing is asked then. Once the request is out, a poll it
 * stops is left out, and `onHeld(why)` called as that begins, `onHeld(null)` as it ends: a request does not expire, so the
 * owner's approval waits for the home.
 */
export async function pairFormer({ directory, world, former, device, label, onAsk, onHeld, sleep, ready }) {
  const wait = sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const at = new URL(directory);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(at.hostname) || at.hostname.endsWith('.localhost');
  if (at.protocol !== 'https:' && !(at.protocol === 'http:' && loopback)) throw new Refused('directory-not-https', 'the directory must be https, or http on this machine');
  const post = async (path, body) => (await fetchFresh(new URL(path, directory), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  const secret = randomBytes(32).toString('hex');
  ready?.();
  const asked = await post('/v1/pair/request', {
    secret_hash: createHash('sha256').update(secret).digest('hex'), device, label, scope: 'soul', force: false, world, former,
  });
  if (asked.refused) throw new Refused(asked.refused, 'the directory refused the request');
  onAsk?.({ link: asked.link, code: asked.code });
  let interval = asked.interval ?? 5, told = false;
  for (;;) {
    await wait(interval * 1000);
    try { ready?.(); } catch (e) { if (!told) onHeld?.(e.message); told = true; continue; }
    if (told) { told = false; onHeld?.(null); }
    const got = await post('/v1/pair/poll', { secret });
    if (got.pending === 'slow_down') { interval = Math.max(got.interval ?? 0, interval + 5); continue; }
    if (got.pending) continue;
    if (got.refused) throw new Refused(got.refused, got.device ? `connected to ${got.device}` : 'refused');
    if (typeof got.token !== 'string' || typeof got.grant !== 'string') throw new Refused('pair-answer', 'no token in the answer');
    // The directory names the Soul it paired by its former id: any other is not this Soul, and nothing is kept.
    if (got.former !== former) throw new Refused('not-the-former-soul', `the directory paired another Soul than ${former}`);
    return got;
  }
}

/** The crossings refused, by former id: `{code, at}`. */
const refusalsOf = (home) => readJson(join(home, REFUSALS), {});
function noteRefusal(home, old, code, at) {
  putJson(join(home, REFUSALS), { ...refusalsOf(home), [old]: { code, at } });
}
/** A refusal under a day old, which a bare `upgrade` does not ask the directory again for. */
function recentRefusal(home, old, now) {
  const r = refusalsOf(home)[old];
  return r && now >= r.at && now - r.at < RETRY_AFTER_MS ? r : null;
}
const waitingOf = (old, r) => ({ formerly: old, refused: r.code, since: new Date(r.at).toISOString(), say: refusedSay(r.code) });

/** One Soul's crossing, all synchronous so two answers in one process never interleave their writes. */
const keep = (home, soul, got, gateway) => byItself(home, () => keeping(home, soul, got, gateway), { anyway: true });
function keeping(home, soul, { token, grant }, gateway) {
  const now = localId(grant), configFile = join(home, 'config.json'), credFile = join(home, CREDENTIALS);
  if (!existsSync(join(home, BEFORE))) put(join(home, BEFORE), readFileSync(configFile), 0o600);
  const creds = credentialsOf(home);
  creds.souls[now] = { ...creds.souls[now], [soul.world]: { token } };
  if (creds.souls[soul.old]) {
    creds.formerly = { souls: { ...creds.formerly?.souls, [soul.old]: creds.souls[soul.old] } };
    delete creds.souls[soul.old];
  }
  putJson(credFile, creds);
  const config = readJson(configFile);
  config.worlds[soul.world] = { ...config.worlds[soul.world], gateway };
  putJson(configFile, config, 0o600);
  const aliases = readJson(join(home, ALIASES), { version: ALIASES_VERSION, ids: {} });
  aliases.ids = { ...aliases.ids, [soul.old]: now };
  putJson(join(home, ALIASES), aliases, 0o644);
  move(home, soul.old, now);
  const record = recordOf(home);
  putJson(join(home, RECORD), { ...record, version: RECORD_VERSION, souls: { ...record.souls, [soul.old]: now } }, 0o644);
  const refusals = refusalsOf(home);
  if (refusals[soul.old]) { delete refusals[soul.old]; putJson(join(home, REFUSALS), refusals); }
  return now;
}

/** The Soul's folder, `souls/<from>`, is renamed `souls/<to>`: its files are the same files. Never over another. */
function move(home, from, to) {
  const a = join(home, 'souls', from), b = join(home, 'souls', to);
  if (!existsSync(a) || existsSync(b)) return false;
  renameSync(a, b);
  return true;
}

/** After a rollback, the parked new tokens come back with no approval. */
const restoreParked = (home, souls, addresses) => byItself(home, () => restoring(home, souls, addresses));
function restoring(home, souls, addresses) {
  const record = recordOf(home), creds = credentialsOf(home), came = [];
  for (const s of souls) {
    const now = record.souls[s.old];
    if (!now || !creds.upgraded?.souls?.[now]) continue;
    creds.souls[now] = creds.upgraded.souls[now];
    delete creds.upgraded.souls[now];
    creds.formerly = { souls: { ...creds.formerly?.souls, [s.old]: creds.souls[s.old] } };
    delete creds.souls[s.old];
    came.push({ formerly: s.old, soul: now });
  }
  if (!came.length) return came;
  putJson(join(home, CREDENTIALS), creds);
  if (!existsSync(join(home, BEFORE))) put(join(home, BEFORE), readFileSync(join(home, 'config.json')), 0o600);
  const config = readJson(join(home, 'config.json'));
  for (const s of souls.filter((x) => came.some((c) => c.formerly === x.old))) config.worlds[s.world] = { ...config.worlds[s.world], gateway: addresses.get(s.url).gateway };
  putJson(join(home, 'config.json'), config, 0o600);
  for (const c of came) move(home, c.formerly, c.soul);
  return came;
}

/**
 * Brings every Soul of the former client across. `onAsk({formerly, name, link, code})` is called once per Soul that needs
 * its owner's approval. Resolves to `{souls: [{formerly, soul} | {formerly, refused, say}]}`; a Soul refused under a
 * day ago is not asked for again and is answered `{formerly, refused, since, say}`.
 */
export async function upgradeHome({ home, device = hostname().slice(0, 64), label = 'souls upgrade', onAsk, onHeld, sleep, get = fetchFresh, now = Date.now }) {
  const all = formerSouls(home);
  // Validate every route before restoring even one parked token or changing any home file.
  const addresses = new Map(await Promise.all([...new Set(all.map(s => s.url))].map(async url => [url, await endpointsOf(url, get)])));
  const came = restoreParked(home, all, addresses);
  const left = all.filter((s) => !came.some((c) => c.formerly === s.old));
  const waiting = left.map((s) => [s.old, recentRefusal(home, s.old, now())]).filter(([, r]) => r).map(([old, r]) => waitingOf(old, r));
  const paired = await Promise.all(left.filter((s) => !waiting.some((w) => w.formerly === s.old)).map(async (s) => {
    const { directory, gateway } = addresses.get(s.url);
    try {
      const got = await pairFormer({ directory, world: s.formerWorld, former: s.old, device, label, sleep, ready: () => mustKeep(home, { lock: false }), onHeld: (why) => onHeld?.({ formerly: s.old, name: s.name, why }), onAsk: (a) => onAsk?.({ formerly: s.old, name: s.name, ...a }) });
      return { formerly: s.old, soul: keep(home, s, got, gateway) };
    } catch (e) {
      const code = e.code ?? 'failed';
      if (LASTING.has(code)) noteRefusal(home, s.old, code, now());
      return { formerly: s.old, refused: code, say: (code === 'home-unreadable' ? `${e.message}. ` : '') + refusedSay(code) };
    }
  }));
  return { souls: [...came, ...paired, ...waiting] };
}

/**
 * `upgrade --rollback`: the former client again, as the last upgrade found it. Refused when the home keeps no previous
 * client. The client left is skipped by the former client's `upgrade` until a world serves a newer one, as its own rollback does.
 */
export const rollbackHome = (home, options) => byItself(home, () => rollingBack(home, options));
function rollingBack(home, { running } = {}) {
  const configFile = join(home, 'config.json'), config = readJson(configFile), prev = config.previousClient;
  const kept = prev ? join(home, 'bin', `eden-${prev}.mjs`) : null;
  if (!kept || !existsSync(kept)) throw new Refused('nothing-to-roll-back', 'this home keeps no previous client');
  const record = recordOf(home), creds = credentialsOf(home), left = config.client;
  // The bundle, and the folder's copies under each name (or the one running) while they hold the client left.
  const bytes = readFileSync(kept), folder = folderOf(home), inUse = join(home, 'bin', 'eden.mjs');
  const holdsLeft = (f) => { try { return VERSION_LINE.exec(readFileSync(f, 'utf8'))?.[1] === left; } catch { return false; } };
  const clients = [...new Set([inUse, ...[...FOLDER_COPIES.map((n) => join(folder, n)), running].filter((f) => f && holdsLeft(f))])];
  // The skill the upgrade replaced: the home's, and, for a home that crossed (BEFORE), the copies beside it. After any other
  // install those copies stay as they are, which a rollback has always done (served/forward.test.mjs D1).
  const skill = config.previousSkill ? join(home, 'bin', `skill-${config.previousSkill}.md`) : null, skillInUse = join(home, 'bin', 'skill.md');
  const skillBytes = skill && existsSync(skill) ? readFileSync(skill) : null;
  const copies = skillBytes && existsSync(join(home, BEFORE)) ? SKILL_COPIES.map((rel) => join(folder, rel)).filter((f) => existsSync(f) && !holdsStub(f)) : [];
  const swap = (f, b) => put(f, b, 0o755, { aside: true });
  // #8782: a file that is held fails the step it is in, so everything is put back and the same command can run again.
  const was = new Map([...clients, skillInUse, ...copies, configFile, join(home, CREDENTIALS)].map((f) => [f, existsSync(f) ? readFileSync(f) : null]));
  const moved = [];
  let changed = false;
  try {
    for (const f of clients) swap(f, bytes);
    if (skillBytes) {
      put(skillInUse, skillBytes, 0o644, { aside: true });
      for (const f of copies) writeFileSync(f, skillBytes);
    }
    for (const [old, now] of Object.entries(record.souls)) {
      if (creds.formerly?.souls?.[old]) { creds.souls[old] = creds.formerly.souls[old]; delete creds.formerly.souls[old]; changed = true; }
      if (creds.souls[now]) { creds.upgraded = { souls: { ...creds.upgraded?.souls, [now]: creds.souls[now] } }; delete creds.souls[now]; changed = true; }
      if (move(home, now, old)) moved.push([old, now]);
    }
    // #6071: credentials.json is written only when a token moves; a home with no crossing keeps it byte for byte.
    if (changed) putJson(join(home, CREDENTIALS), creds);
    const restored = existsSync(join(home, BEFORE)) ? readJson(join(home, BEFORE)) : config;
    Object.assign(restored, { skippedClient: left, client: prev });
    delete restored.previousClient;
    delete restored.previousSkill;
    // The checksum goes back with its skill, or the next install takes the text put back for an owner's edit. One that was edited stays told as one.
    if (skillBytes && restored.skillSha256 && !config.skillEdited) restored.skillSha256 = createHash('sha256').update(skillBytes).digest('hex');
    putJson(configFile, restored, 0o600);
    rmSync(join(home, BEFORE), { force: true }); // in here: one left behind would be a later rollback's config
  } catch (e) {
    const stuck = moved.filter(([old, now]) => { try { return !move(home, old, now); } catch { return true; } }).map(([old]) => old);
    const { broken } = putFilesBack(was, (f, b) => (copies.includes(f) ? writeFileSync(f, b) : put(f, b, existsSync(f) ? statSync(f).mode & 0o777 : 0o600, { aside: f !== configFile && !f.endsWith(CREDENTIALS) })));
    const not = [...broken.map((f) => basename(f)), ...stuck.map((old) => `souls/${old}`)];
    throw new Refused('upgrade.failed', `${e.code ?? e.message}; ${not.length ? `not put back: ${not.join(', ')}` : 'the home is as it was'}${heldSay(e)}`);
  }
  // The rollback is made: what it no longer needs goes, and one that is held stays until the next install removes it.
  for (const f of [skillBytes && skill, kept]) if (f) try { rmSync(f, { force: true }); } catch { /* held */ }
  return { rolledBack: true, from: left, to: prev, souls: Object.keys(record.souls).length, skipping: left };
}

/** souls#6346: each world in use with no `history` gets the one it names (doctor's fill); `upgrade` never fails for it. */
async function filled(home) {
  try { const wrote = await fillHistory(home); return wrote.length ? { history: wrote } : {}; } catch { return {}; }
}

const ROLLBACK_NOTE = 'The earlier client is back with its Souls. Its own `upgrade` does not install the newer client again that you just left; it waits until a world serves one newer still.';

/**
 * What `upgrade` says when it asked for no Soul: the Souls this client runs are counted first, so nobody reads that theirs
 * are gone, and those whose crossing was refused under a day ago (`refused`, their number) are told apart from them.
 */
function noneAsked(home, refused = 0) {
  const souls = soulRowsOf(home, readJson(join(home, 'config.json'))), one = refused === 1;
  const here = Object.entries(credentialsOf(home).souls).filter(([id, worlds]) => !souls[id]?.retiredAt && Object.values(worlds ?? {}).some((w) => V2_TOKEN.test(w?.token))).length;
  if (refused) {
    return `${one ? 'One Soul' : `${refused} Souls`} of this home still ${one ? 'belongs' : 'belong'} to the earlier client: bringing ${one ? 'it' : 'them'} over was refused less than a day ago, so ${one ? 'it was' : 'they were'} not asked for again now. `
      + `\`upgrade\` asks again a day after a refusal; the list \`souls\` in this answer says why.${here ? ` Your other ${here === 1 ? 'Soul is here and needs' : `${here} Souls are here and need`} nothing.` : ''}`;
  }
  if (!here) return 'No Soul is paired in this home, so there was none to bring over from the earlier client. To pair one, run `pair`.';
  return here === 1 ? 'Your Soul is here. It does not have to be brought over from the earlier client, so there is nothing to do for it.'
    : `Your ${here} Souls are here. None of them has to be brought over from the earlier client, so there is nothing to do for them.`;
}

// 4 Dec: the agent runs `upgrade` at every session's start, and a pair request never expires (directoryd #2258), so
// while the detached half of an earlier `upgrade` is alive and waits on its owners no other is started: its asks are
// given again. Its record names its process; one older than a day is not trusted, as its number may be another's now.
const FINISHING = join('upgrade', 'finishing.json'), FINISHING_FOR_MS = 24 * 3600_000;
const finishingOf = (home) => { try { return JSON.parse(readFileSync(join(home, FINISHING), 'utf8')); } catch { return null; } };
function finishing(home, now) {
  const f = finishingOf(home);
  if (!Number.isInteger(f?.pid) || !(now >= f.at && now - f.at < FINISHING_FOR_MS)) return null;
  try { process.kill(f.pid, 0); } catch (e) { if (e.code !== 'EPERM') return null; } // signal 0: only asks if it lives
  return f;
}
const logLines = (log) => { try { return readFileSync(log, 'utf8').split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l)); } catch { return []; } };
/** Why the crossings that wait for the home to be able to keep a token do, one line for each such Soul. */
const heldOf = (lines) => Object.values(Object.fromEntries(lines.filter((l) => l.step === 'held').map((l) => [l.formerly, l]))).filter((l) => l.say).map(({ formerly, name, say }) => ({ formerly, name, say }));
const asksOf = (lines) => lines.filter((l) => l.step === 'approve').map(({ formerly, name, link, code }) => ({ formerly, name, link, code }));

/**
 * The command: `upgrade` starts the crossing detached (its lines in `<home>/upgrade.log`) and returns each owner's link
 * and code; `upgrade --rollback` rolls back. `--finish` is the detached half.
 */
export async function main(argv, { cwd = process.cwd(), env = process.env, running = process.argv[1], within = 15_000, now = Date.now } = {}) {
  const home = findHome({ cwd, env, homedir: homedir() });
  if (argv.includes('--rollback')) return { ok: true, ...rollbackHome(home, { running }), note: ROLLBACK_NOTE };
  if (argv.includes('--finish')) {
    const say = (v) => process.stdout.write(JSON.stringify(v) + '\n');
    try {
      const out = await upgradeHome({ home, onAsk: (a) => say({ ok: true, step: 'approve', ...a, say: 'Open the link signed in, check the code matches, and approve.' }),
        onHeld: ({ why, ...a }) => say({ ok: true, step: 'held', ...a, say: why && `${why.replace(/^home-unreadable: /, '')}. The upgrade waits on, and needs no second approval.` }) });
      return { ok: out.souls.every((s) => s.soul), done: true, ...out, ...(await filled(home)) };
    } finally {
      if (finishingOf(home)?.pid === process.pid) rmSync(join(home, FINISHING), { force: true });
    }
  }
  const all = formerSouls(home), parked = credentialsOf(home).upgraded?.souls ?? {}, record = recordOf(home);
  // A Soul refused under a day ago is not asked for again (unless its token is parked here and needs no directory).
  const waiting = all.filter((s) => !parked[record.souls[s.old]] && recentRefusal(home, s.old, now()));
  const souls = all.filter((s) => !waiting.includes(s));
  const waits = waiting.map((s) => waitingOf(s.old, recentRefusal(home, s.old, now())));
  if (!souls.length && waits.length) return { ok: true, upgraded: false, souls: waits, note: noneAsked(home, waits.length), ...(await filled(home)) };
  if (!souls.length) return { ok: true, upgraded: false, note: noneAsked(home), ...(await filled(home)) };
  const log = join(home, 'upgrade.log'), pending = finishing(home, now());
  if (pending && !logLines(log).some((l) => l.done)) {
    const asks = asksOf(logLines(log)), held = heldOf(logLines(log));
    return { ok: true, upgrading: asks.length, asks, ...(held.length ? { held } : {}), asked: new Date(pending.at).toISOString(), ...(waits.length ? { souls: waits } : {}),
      then: 'Asked before and still waiting: each Soul crosses once its owner approves its link; no new link is asked for meanwhile (upgrade.log).' };
  }
  writeFileSync(log, '', { mode: 0o600 });
  const fd = openSync(log, 'a');
  const finish = spawn(process.execPath, [SELF, '--finish'], {
    detached: true, stdio: ['ignore', fd, fd], cwd, env: { PATH: env.PATH ?? '', SOULS_HOME: home, ...proxySettings(env) },
  });
  closeSync(fd); // the finisher has its own copy of the log
  finish.unref();
  putJson(join(home, FINISHING), { pid: finish.pid, at: now() });
  for (const until = Date.now() + within; Date.now() < until;) {
    const lines = logLines(log);
    const asks = asksOf(lines), done = lines.find((l) => l.done);
    if (done) return done;
    if (asks.length === souls.length) {
      return { ok: true, upgrading: souls.length, asks, ...(waits.length ? { souls: waits } : {}),
        then: 'Each Soul crosses once its owner approves its link; the upgrade goes on in the background (upgrade.log).' };
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Refused('directory-not-answering', 'no answer from the directory');
}

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2);
  try {
    const theirs = ownerOnly(['upgrade']);
    if (theirs) throw new Refused(theirs.code, theirs.detail);
    process.stdout.write(JSON.stringify(await main(argv)) + '\n');
  } catch (e) {
    process.stdout.write(JSON.stringify({ ok: false, code: e.code ?? 'failed', detail: String(e.message ?? e).slice(0, 200) }) + '\n');
    process.exitCode = 1;
  }
}
