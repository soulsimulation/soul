// The served client upgrades itself (Engine v2 R17, #2818), from what its world serves (v2/client/served/build.mjs)
// under today's frozen names (docs/architecture/api.md, "Soul client upgrade"): `/v1/config`'s `soulClient`, `/eden.mjs`,
// `/skill.md`, and beside them the daemon's library (`replica.js`, `replica_bg.wasm`) named in `soulClient.files`.
// The command `upgrade` is the loader's (v2/client/served/loader.mjs): this module's bundle step, then R18's `main`
// (`./upgrade.mjs`, which brings a home's Souls of today's client across); `upgrade --rollback` is R18's `main`, then
// `handOver`.
//
// The home keeps today's record (tools/world-launcher/soul/home.mjs `installBundle`), so either client reads it:
// `config.client` is the version in use, the one replaced is `bin/eden-<version>.mjs` and `config.previousClient`, its
// skill `bin/skill-<version>.md` and `config.previousSkill`. Added: `config.clientSite`, the home's one trusted site
// (the world address its first `pair` named; else the first world of a trusted origin, for a home today's client
// brought), and `config.clientLib`, each kept version's library folder, `.souls/bin/lib/<the wasm's sha256, 16 hex>/`.
//
// Carried over (docs/architecture/souls.md, "The Souls home"): only that site is asked; no redirect is followed
// (`upgrade.redirect`); every file is checked by length, hash and (client and skill) version before anything is
// written (`upgrade.mismatch`, the home left byte for byte as it was); one version is kept back; a running daemon
// hands over: it is stopped, and the new client starts the Soul's next one. Each intent's sequence is on disk before
// it is sent and nothing resends it (R6), so no intent goes twice.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { request } from '../daemon/client.mjs';
import { Refused, makeHome, runtimeOf, soulsWithTokens } from '../home/home.mjs';
import { SKILL_COPIES } from './writes.mjs';
import { commandPrefix } from '../cli/help-text.mjs';

export const LIB = ['replica.js', 'replica_bg.wasm'];
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const num = (v) => String(v).split('.').map(Number);
/** Whether version `a` is above `b` (x.y.z, by number); anything is above no version. */
export function newer(a, b) {
  if (!b) return true;
  const x = num(a), y = num(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}
/** The client's version line, the first `const VERSION = "x.y.z";` at the start of a line. */
export const clientVersion = (text) => /^const VERSION = "(\d+\.\d+\.\d+)";$/m.exec(text)?.[1];
/** Whether the home's client is this one (a v2 bundle), so its daemon can be started. */
export const isServedClient = (file) => { try { return /^const FILES = /m.test(readFileSync(file, 'utf8')); } catch { return false; } };
/**
 * 4 Dec: the served (v2) line began again at 0.x while the client before it (tools/world-launcher, 2.36.x) has higher
 * numbers. A home whose installed client is a bundle of that earlier line is older than any served client, whatever
 * the numbers say; a home with no installed client is compared by number.
 */
export const onOldLine = (home) => { const f = join(home, 'bin', 'eden.mjs'); return existsSync(f) && !isServedClient(f); };
/**
 * 5 Dec: a `soul` release names its line, `const LINE = "soul";` in its eden.mjs and `line` in its soul-client.json
 * (served/build.mjs); a client built in the souls tree (0.15x) names none. The home's line is its installed client's.
 */
export const lineIn = (text) => /^const LINE = "([a-z][a-z0-9-]*)";$/m.exec(text ?? '')?.[1] ?? null;
export const lineOfHome = (home) => { try { return lineIn(readFileSync(join(home, 'bin', 'eden.mjs'), 'utf8')); } catch { return null; } };
/**
 * Whether `served`, on `line` (null: none), is newer than the client the home has in use, `have`. A home on a line
 * takes only that line's clients, compared by number, and never hears of another line's; a home on no line takes any
 * other version of a line's client, and others by number.
 */
export function servedIsNewer(home, served, have, line = null) {
  if (onOldLine(home)) return true;
  const mine = lineOfHome(home);
  if (mine) return line === mine && newer(served, have);
  return line ? served !== have : newer(served, have);
}
const skillVersion = (text) => /^---\n[\s\S]*?^\s*version:\s*"?([0-9][0-9.]*)"?\s*$/m.exec(text)?.[1];

/** The site a world url names: its origin and path, with no query, fragment or trailing slash. */
export function siteOf(url) {
  let u;
  try { u = new URL(url); } catch { throw new Refused('upgrade.not-a-url', String(url).slice(0, 80)); }
  if (!['http:', 'https:'].includes(u.protocol)) throw new Refused('upgrade.not-a-url', u.protocol);
  return `${u.origin}${u.pathname.replace(/\/+$/, '')}`;
}

async function get(site, path, within = 30_000) {
  let r;
  try {
    r = await fetch(`${site}${path}`, { redirect: 'manual', signal: AbortSignal.timeout(within) });
  } catch (e) {
    throw new Refused('upgrade.unreachable', `${path}: ${e.cause?.code ?? e.message}`);
  }
  if (path === '/v1/config' && r.headers.get('x-souls-engine') === 'old') throw new Refused('world.previous-engine', `This world has rolled back to the previous engine. Run: ${commandPrefix()} upgrade --rollback`);
  if (r.status >= 300 && r.status < 400) throw new Refused('upgrade.redirect', `${path} answered ${r.status}; no redirect is followed`);
  if (r.status !== 200) throw new Refused('upgrade.not-served', `${path} answered ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

/** What the site serves: its `soulClient`. */
export async function servedBy(site, within) {
  let c;
  try { c = JSON.parse(await get(site, '/v1/config', within)).soulClient; } catch (e) {
    if (e instanceof Refused) throw e;
    throw new Refused('upgrade.not-a-world', '/v1/config is not JSON');
  }
  if (typeof c?.version !== 'string') throw new Refused('upgrade.not-a-world', '/v1/config has no soulClient');
  return c;
}

/** Fetches `names` of what `c` describes, each checked before the next is asked for. */
export async function fetchChecked(site, c, names = ['eden.mjs', 'skill.md', ...LIB]) {
  const described = { 'eden.mjs': [c, clientVersion], 'skill.md': [c.skill, skillVersion] };
  const got = {};
  for (const name of names) {
    const [d, versionOf] = described[name] ?? [c.files.find((f) => f.name === name)];
    if (!d) throw new Refused('upgrade.not-served', `${name} is not in soulClient`);
    const b = await get(site, `/${name}`);
    const why = b.length !== d.bytes ? `${b.length} bytes, not ${d.bytes}`
      : sha256(b) !== d.sha256 ? `its hash is not ${d.sha256}`
        : versionOf && versionOf(b.toString('utf8')) !== d.version ? `it does not say version ${d.version}` : null;
    if (why) throw new Refused('upgrade.mismatch', `${name}: ${why}; nothing was written`);
    got[name] = b;
  }
  return got;
}

const configFile = (home) => join(home, 'config.json');
export function readConfig(home) {
  try { return JSON.parse(readFileSync(configFile(home), 'utf8')); } catch (e) {
    if (e.code === 'ENOENT') return {};
    throw new Refused('home-unreadable', 'config.json cannot be read');
  }
}
function updateConfig(home, f) {
  const cfg = readConfig(home);
  f(cfg);
  makeHome(home);
  writeFileSync(`${configFile(home)}.tmp`, JSON.stringify(cfg, null, 2) + '\n', { mode: 0o600 });
  renameSync(`${configFile(home)}.tmp`, configFile(home));
  return cfg;
}

/** The home's one trusted site: the first pair's, else the first world of an origin today's client trusted. */
export function siteOfHome(cfg) {
  if (cfg.clientSite) return cfg.clientSite;
  const w = Object.values(cfg.worlds ?? {}).find((x) => { try { return (cfg.trustedOrigins ?? []).includes(new URL(x.url).origin); } catch { return false; } });
  return w ? siteOf(w.url) : null;
}

/** Writes the library by its hash, once; gives its folder's name. */
function putLib(home, got) {
  const lib = sha256(got['replica_bg.wasm']).slice(0, 16), dir = join(home, 'bin', 'lib', lib);
  if (!existsSync(join(dir, LIB[1]))) {
    rmSync(`${dir}.tmp`, { recursive: true, force: true });
    mkdirSync(`${dir}.tmp`, { recursive: true });
    for (const n of LIB) writeFileSync(join(`${dir}.tmp`, n), got[n]);
    rmSync(dir, { recursive: true, force: true });
    renameSync(`${dir}.tmp`, dir);
  }
  return lib;
}

/** config.json as it was before the last install changed anything (#6071). */
export const KEPT_CONFIG = join('upgrade', 'config-last.json');
const KEPT_FILE = /^(eden|skill)-[0-9.]+\.(mjs|md)$/;

/**
 * #6071: every file `install` may change or add, as it is now (its bytes, or null where there is none), so a failed
 * install puts the home back as it was. The libraries and unpacked clients are only added to before the end.
 */
function saved(home) {
  const bin = join(home, 'bin'), at = (d) => { try { return readdirSync(d); } catch { return []; } };
  const files = [join(home, '.gitignore'), join(home, 'config.json'), join(home, 'config.json.tmp'), join(home, KEPT_CONFIG), join(home, `${KEPT_CONFIG}.tmp`), join(bin, 'eden.mjs'), join(bin, 'skill.md'),
    join(bin, '.eden.mjs.next'), join(bin, '.skill.md.next'), ...at(bin).filter((f) => KEPT_FILE.test(f)).map((f) => join(bin, f)),
    ...SKILL_COPIES.map((rel) => join(dirname(home), rel))];
  // A path that is a folder is not one of these files: it is left alone, and writing over it fails the install.
  const bytes = (f) => { try { return readFileSync(f); } catch (e) { if (e.code === 'ENOENT') return null; if (e.code === 'EISDIR') return undefined; throw e; } };
  return { files: new Map(files.map((f) => [f, bytes(f)]).filter(([, b]) => b !== undefined)), bin: existsSync(bin), libs: at(join(bin, 'lib')), upgrade: existsSync(join(home, 'upgrade')) };
}
function putBack(home, was) {
  const bin = join(home, 'bin'), at = (d) => { try { return readdirSync(d); } catch { return []; } };
  for (const f of at(bin)) if (KEPT_FILE.test(f) && !was.files.has(join(bin, f))) rmSync(join(bin, f), { force: true });
  for (const [f, b] of was.files) {
    if (b === null) rmSync(f, { force: true });
    else if (!existsSync(f) || !readFileSync(f).equals(b)) writeFileSync(f, b);
  }
  for (const d of at(join(bin, 'lib'))) if (!was.libs.includes(d)) rmSync(join(bin, 'lib', d), { recursive: true, force: true });
  if (!was.libs.length && existsSync(join(bin, 'lib')) && !at(join(bin, 'lib')).length) rmSync(join(bin, 'lib'), { recursive: true });
  if (!was.bin && existsSync(bin) && !at(bin).length) rmSync(bin, { recursive: true });
  if (!was.upgrade && existsSync(join(home, 'upgrade')) && !at(join(home, 'upgrade')).length) rmSync(join(home, 'upgrade'), { recursive: true });
}

/**
 * Writes what `fetchChecked` gave. First config.json is kept as it was (`upgrade/config-last.json`); then the library,
 * the client and skill replaced kept back, the new ones, the client record and the skill's copies. A step that fails
 * puts every file back as it was and is refused (`upgrade.failed`); nothing the owner keeps is written (writes.mjs).
 */
function install(home, site, c, got) {
  const was = saved(home);
  try { return installing(home, site, c, got); } catch (e) {
    try { putBack(home, was); } catch (f) { throw new Refused('upgrade.failed', `${e.code ?? e.message}; putting the home back also failed (${f.code ?? f.message}): ${KEPT_CONFIG} holds config.json as it was`); }
    throw new Refused('upgrade.failed', `${e.code ?? e.message}; the home is as it was`);
  }
}
function installing(home, site, c, got) {
  const bin = join(home, 'bin'), inUse = join(bin, 'eden.mjs');
  makeHome(home); // a new home gets its .gitignore (0.133 Q2)
  if (existsSync(configFile(home))) {
    mkdirSync(join(home, 'upgrade'), { recursive: true, mode: 0o700 });
    writeFileSync(join(home, `${KEPT_CONFIG}.tmp`), readFileSync(configFile(home)), { mode: 0o600 });
    renameSync(join(home, `${KEPT_CONFIG}.tmp`), join(home, KEPT_CONFIG));
  }
  mkdirSync(bin, { recursive: true, mode: 0o700 });
  const lib = putLib(home, got), was = readConfig(home);
  for (const n of ['eden.mjs', 'skill.md']) writeFileSync(join(bin, `.${n}.next`), got[n]);
  for (const f of readdirSync(bin)) if (/^(eden|skill)-[0-9.]+\.(mjs|md)$/.test(f)) rmSync(join(bin, f));
  // The client replaced is kept back under its config version, else (a home whose config names none) its own.
  const prior = existsSync(inUse) ? (/^[0-9.]+$/.test(was.client ?? '') ? was.client : clientVersion(readFileSync(inUse, 'utf8'))) : null;
  const keep = !!prior;
  if (keep) renameSync(inUse, join(bin, `eden-${prior}.mjs`));
  const skill = join(bin, 'skill.md'), keptSkill = keep && existsSync(skill) ? skillVersion(readFileSync(skill, 'utf8')) : null;
  if (keptSkill) renameSync(skill, join(bin, `skill-${keptSkill}.md`));
  for (const n of ['eden.mjs', 'skill.md']) renameSync(join(bin, `.${n}.next`), join(bin, n));
  const cfg = updateConfig(home, (x) => {
    x.client = c.version;
    x.previousClient = keep ? prior : null;
    if (keptSkill) x.previousSkill = keptSkill; else delete x.previousSkill;
    delete x.skippedClient;
    x.clientSite = site;
    x.clientLib = Object.fromEntries(Object.entries({ ...x.clientLib, [c.version]: lib }).filter(([v]) => v === c.version || v === x.previousClient));
  });
  for (const rel of SKILL_COPIES) { const f = join(dirname(home), rel); if (existsSync(f)) writeFileSync(f, got['skill.md']); }
  try { prune(home, cfg); } catch { /* the client's own files: removed by the next install */ }
  return cfg;
}

/**
 * Keeps the library and unpacked client of the version in use and the one kept back; removes the others. Only a
 * library's folder (its hash) is pruned: the picture driver and its browser (`node_modules/`, `browsers/`, souls#6569)
 * stay through every upgrade.
 */
function prune(home, cfg) {
  const keep = [cfg.client, cfg.previousClient].filter(Boolean), libs = Object.values(cfg.clientLib ?? {});
  const at = (d) => { try { return readdirSync(d); } catch { return []; } };
  for (const d of at(join(home, 'bin', 'lib'))) if (/^[0-9a-f]{16}(\.tmp)?$/.test(d) && !libs.includes(d)) rmSync(join(home, 'bin', 'lib', d), { recursive: true, force: true });
  for (const d of at(join(home, 'bin', 'client'))) if (!keep.includes(d.split('-')[0])) rmSync(join(home, 'bin', 'client', d), { recursive: true, force: true });
}

/**
 * #5922: `status`'s `client`, from the thin command and the MCP session alike: the client in use (`local`), what the
 * home's site serves (`served`, from the check kept by `clientUpdate`), the home's skill copy (`skill`) and the newer
 * of `local` and `served` (`latest`); null where unknown. The skill's own `0.1.0` is a placeholder until a release
 * stamps it.
 */
export function clientVersions(home) {
  const read = (f) => { try { return readFileSync(join(home, ...f), 'utf8'); } catch { return null; } };
  const json = (f) => { try { return JSON.parse(read(f)); } catch { return null; } };
  const xyz = (v) => (/^\d+\.\d+\.\d+$/.test(v ?? '') ? v : null);
  const cfg = json(['config.json']) ?? {}, kept = json(['.client-check.json']), site = siteOfHome(cfg);
  const local = xyz(cfg.client), served = site && kept?.site === site ? xyz(kept.served) : null;
  const skill = /^---\n[\s\S]*?^\s*version:\s*"?(\d+\.\d+\.\d+)"?\s*$/m.exec(read(['bin', 'skill.md']) ?? '')?.[1] ?? null;
  return { local, served, skill, latest: served && servedIsNewer(home, served, local, kept?.line ?? null) ? served : local };
}

/** The line of the client the home's site serves, from the check `clientUpdate` kept (null: none, or not checked). */
function servedLine(home) {
  try { return JSON.parse(readFileSync(join(home, CHECKED), 'utf8')).line ?? null; } catch { return null; }
}

/**
 * `version`, with no daemon: `clientVersions` after asking the site what it serves now (#6190: never the kept check,
 * which said an old version for up to 10 minutes, after an upgrade too; the answer is kept for `status`), and `behind`
 * when the site serves a client newer than the one in use. `version` is the running copy's.
 */
export async function versionReport({ home, version, now, within }) {
  await clientUpdate({ home, version, now, within, fresh: true }).catch(() => null);
  const v = clientVersions(home), local = v.local ?? version ?? null, copies = skillCopies(home);
  const clientBehind = !!(v.served && local && servedIsNewer(home, v.served, local, servedLine(home)) && v.served !== readConfig(home).skippedClient);
  return { local, served: v.served, skill: v.skill, copies, latest: clientBehind ? v.served : local, behind: clientBehind || copies.some((x) => x.behind) };
}

/**
 * #6071: the skill's copies in the folder beside the home (`SKILL.md`, `.claude/skills/souls/`, `.agents/skills/souls/`)
 * that are there: each one's version, and `behind` when the home's skill (`bin/skill.md`) is newer. A copy that names no
 * skill version is not this skill's and is never behind.
 */
export function skillCopies(home) {
  let have = null;
  try { have = skillVersion(readFileSync(join(home, 'bin', 'skill.md'), 'utf8')) ?? null; } catch { /* none installed */ }
  return SKILL_COPIES.flatMap((file) => {
    let text;
    try { text = readFileSync(join(dirname(home), file), 'utf8'); } catch { return []; }
    const version = /^---\n[\s\S]*?^name: souls$/m.test(text) ? skillVersion(text) ?? null : null;
    return [{ file, version, behind: !!(version && have && newer(have, version)) }];
  });
}

/** `upgrade` with no newer client: each skill copy behind the home's skill becomes it (#6071). Gives the files. */
function refreshCopies(home) {
  const behind = skillCopies(home).filter((x) => x.behind).map((x) => x.file);
  if (behind.length) { const bytes = readFileSync(join(home, 'bin', 'skill.md')); for (const f of behind) writeFileSync(join(dirname(home), f), bytes); }
  return behind;
}

/**
 * The first `pair` in a home with no client: the world's address becomes its one trusted site, and what it serves
 * is installed. A home that has a site already is left alone. `mine` (`{version, sha256}`, the copy that runs,
 * souls#6415): of the served version with another hash, it is refused `client-hash-differs` before anything is
 * fetched or written; a copy of another version is not compared (what is installed is checked, and runs the command).
 */
export async function firstInstall({ home, url, mine }) {
  if (siteOfHome(readConfig(home))) return null;
  const site = siteOf(url), c = await servedBy(site);
  if (mine && c.version === mine.version && c.sha256 !== mine.sha256) throw new Refused('client-hash-differs', 'the download was cut or changed; fetch it again');
  if (!Array.isArray(c.files) || !c.skill) throw new Refused('upgrade.not-served', `${site} serves no client files`);
  return install(home, site, c, await fetchChecked(site, c));
}

/**
 * The library for `version`'s daemon, folder name: kept, else fetched from the home's site when it serves that
 * version (a home today's client upgraded has the bundle but not yet the library). Null when there is none.
 */
export async function libFor(home, version) {
  const cfg = readConfig(home);
  if (cfg.clientLib?.[version] && existsSync(join(home, 'bin', 'lib', cfg.clientLib[version]))) return cfg.clientLib[version];
  const site = siteOfHome(cfg);
  if (!site) return null;
  const c = await servedBy(site);
  if (c.version !== version || !Array.isArray(c.files)) return null;
  const lib = putLib(home, await fetchChecked(site, c, LIB));
  updateConfig(home, (x) => { x.clientSite ??= site; x.clientLib = { ...x.clientLib, [version]: lib }; });
  return lib;
}


/**
 * Stops each Soul's running daemon, and, when the home's client is a served v2 client, starts the next from it;
 * gives each Soul handed over. #6644: `still(soul)`, when given (the client's own install, auto.mjs), is awaited right
 * before that Soul's process is stopped: true once it has no act going; false leaves the process running as it is
 * (`{soul, behind: true}`), handed over at a later check. `souls` limits the hand-over to those Souls.
 */
export async function handOver(home, { within = 10_000, still = null, souls = null } = {}) {
  const moved = [], start = isServedClient(join(home, 'bin', 'eden.mjs'));
  for (const soul of soulsWithTokens(home)) {
    if (souls && !souls.includes(soul)) continue;
    const rt = runtimeOf(home, soul);
    if (!existsSync(rt.lock)) continue;
    if (still && !(await still(soul))) { moved.push({ soul, behind: true }); continue; }
    try { await request(rt.socket, { op: 'stop' }); } catch { continue; }   // a lock left by a process that ended
    for (const until = Date.now() + within; existsSync(rt.lock) && Date.now() < until;) await new Promise((r) => setTimeout(r, 25));
    if (!start) { moved.push({ soul, started: false, ok: true }); continue; }
    const env = { ...process.env, SOULS_HOME: home };
    delete env.SOULS_REPLICA_PKG;
    const r = spawnSync(process.execPath, [join(home, 'bin', 'eden.mjs'), 'status', '--soul', soul], { encoding: 'utf8', env, timeout: within });
    let status = null;
    try { status = JSON.parse(r.stdout.trim().split('\n').at(-1)); } catch { /* said nothing */ }
    moved.push({ soul, started: status?.started === true, ok: status?.ok !== false });
  }
  return moved;
}

/**
 * `upgrade`'s bundle step: a newer client from the home's site, installed and handed over. Passes over the client a
 * rollback left until the site serves a newer one. A home with no site yet has nothing to fetch. The site's
 * `/v1/config` is asked within `within`: the agent runs `upgrade` at every session's start, so a network that drops
 * what it is sent costs a few seconds and `upgrade.unreachable`, not the 30 s a file is given.
 */
export async function upgradeBundle({ home, version, within = UPGRADE_ASK_WITHIN_MS, auto = false, lockWait = INSTALL_LOCK_WAIT_MS, still = null }) {
  if (auto) return bundleStep({ home, version, within, still });
  // #6436: an `upgrade` asked for (not the running client's own, auto.mjs) takes the home's one install lock, waiting
  // for an install under way, and tries again a version that failed by itself.
  for (const until = Date.now() + lockWait; !takeInstallLock(home);) {
    if (Date.now() >= until) throw new Refused('upgrade.busy', 'the client is installing itself in this home now; run `upgrade` again in a minute');
    await new Promise((r) => setTimeout(r, 250));
  }
  try {
    try { if (JSON.parse(readFileSync(join(home, AUTO_RECORD), 'utf8')).ok === false) rmSync(join(home, AUTO_RECORD), { force: true }); } catch { /* none */ }
    return await bundleStep({ home, version, within });
  } finally { dropInstallLock(home); }
}
async function bundleStep({ home, version, within, still = null }) {
  const cfg = readConfig(home), site = siteOfHome(cfg), have = cfg.client ?? version;
  if (!site) return { current: true, version: have, note: 'no site yet: pair a Soul first' };
  const c = await servedBy(site, within);
  // A world that serves no files beside its client (today's, or a stand-in) has nothing for this step.
  if (!Array.isArray(c.files) || !c.skill || !servedIsNewer(home, c.version, have, c.line ?? null) || c.version === cfg.skippedClient) {
    await libFor(home, have).catch(() => null);
    const refreshed = refreshCopies(home);
    return { current: true, version: have, served: c.version, ...(refreshed.length ? { refreshed } : {}) };
  }
  const now = install(home, site, c, await fetchChecked(site, c));
  return { upgraded: { from: have, to: now.client }, kept: now.previousClient ?? null, handedOver: await handOver(home, { still }) };
}

// An agent starting a session runs `upgrade` itself (4 Dec, the skill's first rule; until then it asked its owner
// first). `status` and `look` say `update` too: they ask the home's site what it serves (souls.mjs), not the platform
// feed, which is read every 6 h.
// #6436: SOULS_CLIENT_CHECK_MS is a test's shorter interval (at least 1 s), nothing else.
export const CHECK_EVERY_MS = Math.max(Number(process.env.SOULS_CLIENT_CHECK_MS) || 10 * 60_000, 1000), CHECK_WITHIN_MS = 1500, UPGRADE_ASK_WITHIN_MS = 5000;
/** #6436: what the running client's own install did last (auto.mjs). */
export const AUTO_RECORD = join('upgrade', 'auto.json');

/**
 * #6436: one install per home at a time, the running client's own (auto.mjs) or one asked for (`upgrade`):
 * `upgrade/auto.lock`, made with `wx`, holding the installer's process id. A lock whose process ended, or older than
 * LOCK_STALE_MS (an installer takes minutes; a process id can be reused), is stale. Only the holder of the takeover
 * marker (`auto.lock.take`, made with `wx`) removes a stale lock, so two takers never both win.
 */
export const INSTALL_LOCK = join('upgrade', 'auto.lock');
const LOCK_STALE_MS = 30 * 60_000, LOCK_FRESH_MS = 60_000, INSTALL_LOCK_WAIT_MS = 60_000;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
function stale(file, now = Date.now()) {
  let pid = NaN, at = 0;
  try { pid = Number(readFileSync(file, 'utf8')); at = statSync(file).mtimeMs; } catch { return false; }
  if (now - at > LOCK_STALE_MS) return true;
  return Number.isSafeInteger(pid) && pid > 0 ? !alive(pid) : now - at > LOCK_FRESH_MS;
}
/** The home's install lock, for process `pid`; false when another holds it. */
export function takeInstallLock(home, pid = process.pid) {
  const lock = join(home, INSTALL_LOCK), take = `${lock}.take`;
  mkdirSync(join(home, 'upgrade'), { recursive: true, mode: 0o700 });
  const make = () => { try { writeFileSync(lock, `${pid}\n`, { flag: 'wx', mode: 0o600 }); return true; } catch { return false; } };
  if (make()) return true;
  if (!stale(lock)) return false;
  // A marker left by a taker that ended mid-takeover is itself stale after a minute.
  try { if (Date.now() - statSync(take).mtimeMs > LOCK_FRESH_MS) rmSync(take, { force: true }); } catch { /* none */ }
  try { writeFileSync(take, `${pid}\n`, { flag: 'wx', mode: 0o600 }); } catch { return false; }
  try {
    if (!stale(lock)) return false; // taken over by another between the look and the marker
    rmSync(lock, { force: true });
    return make();
  } finally { rmSync(take, { force: true }); }
}
/** Names `pid` as the lock's holder (the installer a running client started). */
export const passInstallLock = (home, pid) => writeFileSync(join(home, INSTALL_LOCK), `${pid}\n`, { mode: 0o600 });
export function dropInstallLock(home, pid = process.pid) {
  try { if (Number(readFileSync(join(home, INSTALL_LOCK), 'utf8')) === pid) rmSync(join(home, INSTALL_LOCK), { force: true }); } catch { /* gone */ }
}

/** #6644: the config fields `install` writes; a revert puts back only these, so a change made since (a pair) stays. */
const INSTALL_FIELDS = ['client', 'previousClient', 'previousSkill', 'skippedClient', 'clientSite', 'clientLib'];

/**
 * #6436: the running client's own install put back, when a Soul's new process did not answer: the client kept back
 * (`bin/eden-<from>.mjs`), its skill and the client's fields of config.json as the install found them
 * (`upgrade/config-last.json`; every other field as it is now), then the hand-over (`still`: as `handOver`). Only what
 * `install` changed: never a crossing from today's client (upgrade.json, a Soul's folder, credentials.json), and no
 * `skippedClient`: the version is tried again when `upgrade` is run.
 */
export async function revertServed(home, { from, to, still = null }) {
  const bin = join(home, 'bin'), kept = join(bin, `eden-${from}.mjs`), cfg = readConfig(home);
  if (cfg.client !== to || !existsSync(kept) || !existsSync(join(home, KEPT_CONFIG))) throw new Refused('upgrade.not-kept', `the client ${from} was not kept back`);
  const was = JSON.parse(readFileSync(join(home, KEPT_CONFIG), 'utf8'));
  renameSync(kept, join(bin, 'eden.mjs'));
  const skill = cfg.previousSkill ? join(bin, `skill-${cfg.previousSkill}.md`) : null;
  if (skill && existsSync(skill)) {
    const bytes = readFileSync(skill);
    for (const rel of SKILL_COPIES) { const f = join(dirname(home), rel); if (existsSync(f)) writeFileSync(f, bytes); }
    renameSync(skill, join(bin, 'skill.md'));
  }
  // The client the install found kept back is gone (one version is kept): the record names none then.
  if (was.previousClient && !existsSync(join(bin, `eden-${was.previousClient}.mjs`))) { was.previousClient = null; delete was.previousSkill; }
  updateConfig(home, (x) => {
    for (const k of INSTALL_FIELDS) { if (k in was) x[k] = was[k]; else delete x[k]; }
    x.clientLib = { ...was.clientLib, ...cfg.clientLib };
  });
  return { revertedTo: from, handedOver: await handOver(home, { still }) };
}
const CHECKED = '.client-check.json', X_Y_Z = /^\d+\.\d+\.\d+$/;

/**
 * `{from, to}` when the home's site serves a newer client than the one in use, the one `upgrade` would install; else
 * null. The site's answer, or that it gave none, is kept in `.client-check.json` for 10 minutes, so a session costs one
 * small request; a check that fails, or takes longer than `within`, says nothing. `fresh` asks the site whatever is kept.
 */
export async function clientUpdate({ home, version, now = Date.now(), within = CHECK_WITHIN_MS, fresh = false }) {
  const cfg = readConfig(home), site = siteOfHome(cfg), have = cfg.client ?? version;
  if (!site || !X_Y_Z.test(have ?? '')) return null;
  let kept = null;
  try { kept = JSON.parse(readFileSync(join(home, CHECKED), 'utf8')); } catch { /* not checked yet */ }
  const useKept = !fresh && kept?.site === site && now >= kept.at && now - kept.at < CHECK_EVERY_MS;
  let served = useKept ? kept.served : undefined, line = useKept ? kept.line ?? null : null;
  if (served === undefined) {
    const c = await servedBy(site, within).then((x) => (Array.isArray(x.files) && x.skill && X_Y_Z.test(x.version) ? x : null), () => null);
    served = c?.version ?? null;
    line = typeof c?.line === 'string' ? c.line : null;
    try {
      writeFileSync(join(home, `${CHECKED}.${process.pid}.tmp`), JSON.stringify({ site, at: now, served, line }) + '\n', { mode: 0o600 });
      renameSync(join(home, `${CHECKED}.${process.pid}.tmp`), join(home, CHECKED));
    } catch { /* asked again next time */ }
  }
  return X_Y_Z.test(served ?? '') && servedIsNewer(home, served, have, line) && served !== cfg.skippedClient ? { from: have, to: served } : null;
}

/** souls#6839: how old the answer kept for the home may be before a running listener has the site asked again. */
export const LISTEN_CHECK_MS = 60_000;
const checkedAt = (home) => { try { const { at } = JSON.parse(readFileSync(join(home, CHECKED), 'utf8')); return Number.isFinite(at) ? at : null; } catch { return null; } };

/**
 * souls#6839: a running listener's check (`stream`): the answer kept for the home while it is younger than `every`, else
 * the site's (`clientUpdate`, kept again). However many listen, a home asks the site at most once in `every`, and a
 * newer client is seen within `every` of its being served (the last answer kept was asked before it). → `{ update,
 * waitMs }`: `update` as `clientUpdate`, `waitMs` until the answer kept is `every` old.
 */
export async function listenerCheck({ home, now = Date.now(), every = LISTEN_CHECK_MS, ask = clientUpdate }) {
  const at = checkedAt(home), due = at === null || now < at || now - at >= every;
  const update = await ask({ home, now, fresh: due }).catch(() => null);
  // An answer that could not be kept (an unwritable home) still waits a whole `every`.
  const from = Math.max(checkedAt(home) ?? 0, due ? now : at);
  return { update, waitMs: Math.max(1000, from + every - now) };
}

/**
 * `upgrade --from <folder>`: a `soul` release unpacked on this machine (`soul-client-<x.y.z>.tar`), installed into a
 * home that already has a client, before any world serves that release. The folder's `soul-client.json` describes its
 * files as a world's `/v1/config` does, and each file is checked the same way (length, hash, version) before anything
 * is written. The home's trusted site is kept; the client replaced is kept back for `upgrade --rollback`; the daemons
 * hand over. The release named is installed whatever the numbers say (5 Dec: it is asked for by name, and a release of
 * the `soul` line may carry a lower number than a souls-tree client); only the very client in use is not installed again.
 */
export async function installFrom({ home, dir }) {
  const cfg = readConfig(home), site = siteOfHome(cfg), have = cfg.client ?? null;
  if (!site) throw new Refused('upgrade.no-home', 'this home has no client yet: pair a Soul first, then install the release');
  let c;
  try { c = JSON.parse(readFileSync(join(dir, 'soul-client.json'), 'utf8')); } catch { throw new Refused('upgrade.not-a-release', `${dir} has no readable soul-client.json`); }
  if (!X_Y_Z.test(c?.version ?? '') || !Array.isArray(c.files) || !c.skill) throw new Refused('upgrade.not-a-release', 'soul-client.json describes no client');
  if (c.version === have && (c.line ?? null) === lineOfHome(home)) return { current: true, version: have, release: c.version };
  const described = { 'eden.mjs': [c, clientVersion], 'skill.md': [c.skill, skillVersion] };
  const got = {};
  for (const name of ['eden.mjs', 'skill.md', ...LIB]) {
    const [d, versionOf] = described[name] ?? [c.files.find((f) => f.name === name)];
    if (!d) throw new Refused('upgrade.not-a-release', `${name} is not in soul-client.json`);
    let b;
    try { b = readFileSync(join(dir, name)); } catch { throw new Refused('upgrade.not-a-release', `${name} is not in ${dir}`); }
    const why = b.length !== d.bytes ? `${b.length} bytes, not ${d.bytes}`
      : sha256(b) !== d.sha256 ? `its hash is not ${d.sha256}`
        : versionOf && versionOf(b.toString('utf8')) !== d.version ? `it does not say version ${d.version}` : null;
    if (why) throw new Refused('upgrade.mismatch', `${name}: ${why}; nothing was written`);
    got[name] = b;
  }
  const now = install(home, site, c, got);
  return { upgraded: { from: have, to: now.client }, kept: now.previousClient ?? null, handedOver: await handOver(home) };
}

/**
 * `upgrade --rollback`: R18's `main` puts back the client kept (and, for a home that came from today's client, its
 * Souls); the skill it kept goes back to `bin/skill.md` too, and the daemons hand over.
 */
export async function rollback({ home, main, running }) {
  const cfg = readConfig(home), kept = cfg.previousSkill ? join(home, 'bin', `skill-${cfg.previousSkill}.md`) : null;
  const skill = kept && existsSync(kept) ? readFileSync(kept) : null;
  const out = await main(['--rollback'], { running, env: { ...process.env, SOULS_HOME: home } });
  if (skill) writeFileSync(join(home, 'bin', 'skill.md'), skill);
  return { ...out, handedOver: await handOver(home) };
}
