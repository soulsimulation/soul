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
// Carried over (docs/architecture/souls.md, "The Souls home"): a client is installed only from a trusted world, the
// home's site or a world of its origin or of `config.trustedOrigins`, and only over https or on this machine
// (`trustedWorld`, souls#6435); the home's other worlds are asked only what they say (their floor, the client they
// recommend), never installed from. No redirect is followed
// (`upgrade.redirect`); every file is checked by length, hash and (client and skill) version before anything is
// written (`upgrade.mismatch`, the home left byte for byte as it was); one version is kept back; a running daemon
// hands over: it is stopped, and the new client starts the Soul's next one. Each intent's sequence is on disk before
// it is sent and nothing resends it (R6), so no intent goes twice.

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, sep } from 'node:path';
import { request } from '../daemon/client.mjs';
import { HOME_NAME, Refused, folderOf, makeHome, runtimeOf, soulsWithTokens } from '../home/home.mjs';
import { SKILL_COPIES } from './writes.mjs';
import { putPrivate } from '../home/held.mjs';
import { byItself } from '../home/lock.mjs';
import { holdsStub } from '../home/stub.mjs';
import { heldSay, putFilesBack, replaceFile } from './replace.mjs';
import { commandPrefix } from '../cli/help-text.mjs';
import { fetchFresh } from '../home/fetch.mjs';

export const LIB = ['replica.js', 'replica_bg.wasm'];
const CHECKED = '.client-check.json', X_Y_Z = /^\d+\.\d+\.\d+$/;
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
 * 5 Dec: a `soul` release names its line, `const LINE = "soul";` in its eden.mjs (served/build.mjs). Read here only for
 * the one rule of souls#6435 (`installedLine`, `standingOf`).
 */
export const lineIn = (text) => /^const LINE = "([a-z][a-z0-9-]*)";$/m.exec(text ?? '')?.[1] ?? null;
/** The line the home's installed client names: undefined when none is installed, null when it names none. */
export function installedLine(home) {
  let text;
  try { text = readFileSync(join(home, 'bin', 'eden.mjs'), 'utf8'); } catch { return undefined; }
  return lineIn(text);
}
/**
 * souls#6435, one number line: an installed client that does not name the line `soul` (a build of the souls tree, 0.15x,
 * or the client before it, 2.36.x) counts as under every floor, and any other version a world serves is newer than it.
 */
const offLine = (home) => { const l = installedLine(home); return l !== undefined && l !== 'soul'; };
/** Whether `served` is newer than the client the home has in use, `have`. */
export function servedIsNewer(home, served, have) {
  return offLine(home) ? served !== have : newer(served, have);
}

/**
 * souls#6435: the protocol of the kit this client is built against (kit/kit.json `protocol`; a test holds the two
 * equal). A world that names a lower one (`world.protocol` in `/v1/config`, souls#6398) has not taken this release yet.
 */
export const KIT_PROTOCOL = 2;
/**
 * souls#6435: where the client in use stands against what its world says: `{standing, say, floor?, to?}`.
 * `have` is the client in use; `haveLine` the line its installed file names (`installedLine`); `soulClient` the world's
 * `{version, minVersion}` (the client it recommends and the oldest it accepts); `world` its `{protocol}`. A fact the world
 * does not give is never a reason: no floor is never `too-old`, no protocol never `newer-than-this-world`.
 */
export function standingOf({ have, haveLine, soulClient, world, kitProtocol = KIT_PROTOCOL }) {
  const run = `\`${commandPrefix()} upgrade\``;
  const floor = X_Y_Z.test(soulClient?.minVersion ?? '') ? soulClient.minVersion : null;
  const to = X_Y_Z.test(soulClient?.version ?? '') ? soulClient.version : null;
  const known = X_Y_Z.test(have ?? '');
  if (floor && ((haveLine !== undefined && haveLine !== 'soul') || (known && newer(floor, have)))) {
    return { standing: 'too-old', say: `This client (${have ?? 'unknown'}) is under the oldest this world accepts, ${floor}: run ${run}; any other command upgrades it first by itself.`, floor, ...(to ? { to } : {}) };
  }
  if (Number.isInteger(world?.protocol) && Number.isInteger(kitProtocol) && kitProtocol > world.protocol) {
    return { standing: 'newer-than-this-world', say: `This client speaks protocol ${kitProtocol}, newer than this world's ${world.protocol}: keep it, and tell the world's owner; the world takes it at its next release.`, ...(floor ? { floor } : {}) };
  }
  if (to && known && (haveLine !== undefined && haveLine !== 'soul' ? to !== have : newer(to, have))) {
    return { standing: 'behind', say: `This world recommends client ${to}: run ${run} to take it (your Souls and memory are kept).`, to, ...(floor ? { floor } : {}) };
  }
  // souls#7088: a client never goes back by itself; one newer than its world serves stays, and says so.
  if (to && known && (haveLine === undefined || haveLine === 'soul') && newer(have, to)) {
    return { standing: 'ahead', say: olderServed(have, to), to, ...(floor ? { floor } : {}) };
  }
  if (!to && !floor) return { standing: 'unknown', say: 'This client has not heard from its world: run `version` again when the world answers.' };
  return { standing: 'current', say: 'This client is the one its world recommends: nothing to do.', ...(floor ? { floor } : {}) };
}

/** souls#7088: the one line that says why a served client older than the one in use is not installed. */
export const olderServed = (have, served) => `This home's client ${have} is newer than the ${served} its world serves, so ${served} is not installed: a client never goes back by itself. Nothing to do; \`${commandPrefix()} upgrade --rollback\` goes back only if the owner asks.`;

/**
 * souls#6435: whether the home installs a client from `site`: https or this machine (as auto.mjs's `trustedSite`), and
 * the home's own site, a world of its origin, or one of `config.trustedOrigins`. Any other world is only asked.
 */
export function trustedWorld(cfg, site) {
  let u;
  try { u = new URL(site); } catch { return false; }
  const here = u.protocol === 'http:' && (['localhost', '[::1]'].includes(u.hostname) || /^127\.\d+\.\d+\.\d+$/.test(u.hostname));
  if (u.protocol !== 'https:' && !here) return false;
  const home = siteOfHome(cfg);
  let origin = null;
  try { origin = home ? new URL(home).origin : null; } catch { /* none */ }
  return site === home || u.origin === origin || (cfg.trustedOrigins ?? []).includes(u.origin);
}

/**
 * souls#6435: what a home's worlds say together, from each world's facts (`{site, trusted, served, minVersion, world}`,
 * null for a world that did not answer). Only a trusted world's client is ever taken (`trustedWorld`). A floor some
 * trusted world's client meets counts for the home: the highest is `floor`. A floor none meets is `unmet` (that world's
 * Souls are refused, never the home's others). The client to run is the lowest trusted one at or above `floor`, from the
 * world `from`; `heldBy` is that world's site when another trusted world recommends a newer one; `protocol` the lowest.
 */
export function windowOf(worlds) {
  const known = worlds.filter(Boolean);
  const offers = known.filter((w) => w.trusted && X_Y_Z.test(w.served ?? '')).sort((a, b) => (a.served === b.served ? 0 : newer(a.served, b.served) ? 1 : -1));
  const top = offers.at(-1)?.served ?? null;
  const floors = known.filter((w) => X_Y_Z.test(w.minVersion ?? ''));
  const met = floors.filter((w) => !newer(w.minVersion, top ?? '0.0.0'));
  const floor = met.map((w) => w.minVersion).reduce((a, b) => (newer(b, a) ? b : a), null);
  const pick = offers.find((w) => !floor || !newer(floor, w.served)) ?? null;
  const protocols = known.map((w) => w.world?.protocol).filter(Number.isInteger);
  return { served: pick?.served ?? null, from: pick?.site ?? null, floor, protocol: protocols.length ? Math.min(...protocols) : null,
    heldBy: pick && offers.some((w) => newer(w.served, pick.served)) ? pick.site : null,
    unmet: floors.filter((w) => !met.includes(w)).map((w) => ({ site: w.site, floor: w.minVersion })) };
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
    r = await fetchFresh(`${site}${path}`, { redirect: 'manual', signal: AbortSignal.timeout(within) });
  } catch (e) {
    throw Object.assign(new Refused('upgrade.unreachable', `${path}: ${e.notConnected ? e.message : e.cause?.code ?? e.message}`), { cause: e });
  }
  if (path === '/v1/config' && r.headers.get('x-souls-engine') === 'old') throw new Refused('world.previous-engine', `This world has rolled back to the previous engine. Run: ${commandPrefix()} upgrade --rollback`);
  if (r.status >= 300 && r.status < 400) throw new Refused('upgrade.redirect', `${path} answered ${r.status}; no redirect is followed`);
  if (r.status !== 200) throw new Refused('upgrade.not-served', `${path} answered ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

/** What the site says of its clients and itself: its `soulClient`, and its `world` (souls#6398; null when it names none). */
export async function worldConfig(site, within) {
  let body;
  try { body = JSON.parse(await get(site, '/v1/config', within)); } catch (e) {
    if (e instanceof Refused) throw e;
    throw new Refused('upgrade.not-a-world', '/v1/config is not JSON');
  }
  if (typeof body?.soulClient?.version !== 'string') throw new Refused('upgrade.not-a-world', '/v1/config has no soulClient');
  return { soulClient: body.soulClient, world: body.world && typeof body.world === 'object' ? body.world : null };
}
/** What the site serves: its `soulClient`. */
export async function servedBy(site, within) {
  return (await worldConfig(site, within)).soulClient;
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
/**
 * Reads config.json, lets `f` change it, and writes it whole (souls#7207: the owner's answer to the skill's offer too),
 * by a file of this process's own beside it: with one name for all, two commands at once wrote into one file, and
 * config.json was read empty or kept half written (soulsimulation/soulsimulation#10118). And one at a time (`byItself`).
 */
export function updateConfig(home, f) {
  return byItself(home, () => {
    const cfg = readConfig(home);
    f(cfg);
    makeHome(home);
    putPrivate(configFile(home), cfg);
    return cfg;
  });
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

/** souls#7207: the answer names the skill an agent had edited in place, kept where it is said. */
const edits = (cfg) => (cfg.skillEdited ? { skillEdited: { file: `.souls/${cfg.skillEdited}`, say: `The home's skill had been changed in place; it is kept whole in .souls/${cfg.skillEdited}, and the new one replaced it. Notes of the owner's belong in ~/.souls/owner.md, which no upgrade writes.` } } : {});
/** config.json as it was before the last install changed anything (#6071). */
export const KEPT_CONFIG = join('upgrade', 'config-last.json');
const KEPT_FILE = /^(eden|skill)-[0-9.]+\.(mjs|md)$/;
/** souls#7207: the home's skill as an agent had changed it in place, kept whole by the install that replaced it. */
export const SKILL_EDITED = join('upgrade', 'skill-edited.md');

/**
 * #6071: every file `install` may change or add, as it is now (its bytes, or null where there is none), so a failed
 * install puts the home back as it was. The libraries and unpacked clients are only added to before the end.
 */
function saved(home) {
  const bin = join(home, 'bin'), at = (d) => { try { return readdirSync(d); } catch { return []; } };
  const files = [join(home, '.gitignore'), join(home, 'config.json'), join(home, `config.json.${process.pid}.tmp`), join(home, KEPT_CONFIG), join(home, `${KEPT_CONFIG}.tmp`), join(home, SKILL_EDITED), join(bin, 'eden.mjs'), join(bin, 'skill.md'),
    join(bin, '.eden.mjs.next'), join(bin, '.skill.md.next'), ...at(bin).filter((f) => KEPT_FILE.test(f)).map((f) => join(bin, f)),
    ...SKILL_COPIES.map((rel) => join(folderOf(home), rel))];
  // A path that is a folder is not one of these files: it is left alone, and writing over it fails the install.
  const bytes = (f) => { try { return readFileSync(f); } catch (e) { if (e.code === 'ENOENT') return null; if (e.code === 'EISDIR') return undefined; throw e; } };
  return { files: new Map(files.map((f) => [f, bytes(f)]).filter(([, b]) => b !== undefined)), bin: existsSync(bin), libs: at(join(bin, 'lib')), upgrade: existsSync(join(home, 'upgrade')) };
}
/** The home as `was` (saved) has it. Returns the added files it could not remove; throws when a file could not be put back. */
function putBack(home, was) {
  const bin = join(home, 'bin'), at = (d) => { try { return readdirSync(d); } catch { return []; } };
  const added = at(bin).filter((f) => KEPT_FILE.test(f) && !was.files.has(join(bin, f))).map((f) => join(bin, f));
  const { broken, left } = putFilesBack(was.files);
  // #8782: the client kept back goes only once the one in use is there again.
  if (broken.length) throw new Error(broken.map((f) => basename(f)).join(', '));
  left.push(...putFilesBack(new Map(added.map((f) => [f, null]))).left);
  for (const d of at(join(bin, 'lib'))) if (!was.libs.includes(d)) rmSync(join(bin, 'lib', d), { recursive: true, force: true });
  if (!was.libs.length && existsSync(join(bin, 'lib')) && !at(join(bin, 'lib')).length) rmSync(join(bin, 'lib'), { recursive: true });
  if (!was.bin && existsSync(bin) && !at(bin).length) rmSync(bin, { recursive: true });
  if (!was.upgrade && existsSync(join(home, 'upgrade')) && !at(join(home, 'upgrade')).length) rmSync(join(home, 'upgrade'), { recursive: true });
  return left;
}

/**
 * Writes what `fetchChecked` gave. First config.json is kept as it was (`upgrade/config-last.json`); then the library,
 * the client and skill replaced kept back, the new ones, the client record and the skill's copies. A step that fails
 * puts every file back as it was and is refused (`upgrade.failed`); nothing the owner keeps is written (writes.mjs).
 */
const install = (home, site, c, got) => orPutBack(home, () => installing(home, site, c, got));
/** `step`, or the home as it was before it and `upgrade.failed`, saying why and, for a held file, what to do (#8782). */
const orPutBack = (home, step) => byItself(home, () => steppingBack(home, step)); // what is put back is config.json too
function steppingBack(home, step) {
  let was;
  try { was = saved(home); return step(); } catch (e) {
    let left = [];
    try { if (was) left = putBack(home, was); } catch (f) { throw new Refused('upgrade.failed', `${e.code ?? e.message}; putting the home back also failed (${f.code ?? f.message}): ${KEPT_CONFIG} holds config.json as it was${heldSay(e) || '. Run the same command again'}`); }
    throw new Refused('upgrade.failed', `${e.code ?? e.message}; the home is as it was${left.length ? `, but for ${left.map((f) => basename(f)).join(', ')} left over in it` : ''}${heldSay(e)}`);
  }
}
function installing(home, site, c, got) {
  const bin = join(home, 'bin'), inUse = join(bin, 'eden.mjs');
  makeHome(home); // a new home gets its .gitignore (0.133 Q2)
  if (existsSync(configFile(home))) {
    mkdirSync(join(home, 'upgrade'), { recursive: true, mode: 0o700 });
    writeFileSync(join(home, `${KEPT_CONFIG}.tmp`), readFileSync(configFile(home)), { mode: 0o600 });
    replaceFile(join(home, `${KEPT_CONFIG}.tmp`), join(home, KEPT_CONFIG));
  }
  mkdirSync(bin, { recursive: true, mode: 0o700 });
  const lib = putLib(home, got), was = readConfig(home);
  for (const n of ['eden.mjs', 'skill.md']) writeFileSync(join(bin, `.${n}.next`), got[n]);
  for (const f of readdirSync(bin)) if (/^(eden|skill)-[0-9.]+\.(mjs|md)$/.test(f)) rmSync(join(bin, f));
  // The client replaced is kept back under its config version, else (a home whose config names none) its own.
  const prior = existsSync(inUse) ? (/^[0-9.]+$/.test(was.client ?? '') ? was.client : clientVersion(readFileSync(inUse, 'utf8'))) : null;
  const keep = !!prior;
  if (keep) replaceFile(inUse, join(bin, `eden-${prior}.mjs`));
  const skill = join(bin, 'skill.md'), keptSkill = keep && existsSync(skill) ? skillVersion(readFileSync(skill, 'utf8')) : null;
  // souls#7207: the install knows the hash of the skill it shipped. One changed in place since (an agent's edit of
  // bin/skill.md) is kept whole and named in the answer before it is replaced: never merged, never dropped.
  const edited = existsSync(skill) && was.skillSha256 && sha256(readFileSync(skill)) !== was.skillSha256;
  if (edited) { mkdirSync(join(home, 'upgrade'), { recursive: true, mode: 0o700 }); writeFileSync(join(home, SKILL_EDITED), readFileSync(skill)); }
  if (keptSkill) replaceFile(skill, join(bin, `skill-${keptSkill}.md`));
  for (const n of ['eden.mjs', 'skill.md']) replaceFile(join(bin, `.${n}.next`), join(bin, n), { aside: true });
  const cfg = updateConfig(home, (x) => {
    x.client = c.version;
    x.previousClient = keep ? prior : null;
    if (keptSkill) x.previousSkill = keptSkill; else delete x.previousSkill;
    delete x.skippedClient;
    x.clientSite = site;
    x.skillSha256 = sha256(got['skill.md']);
    if (edited) x.skillEdited = SKILL_EDITED.split('\\').join('/'); else delete x.skillEdited;
    x.clientLib = Object.fromEntries(Object.entries({ ...x.clientLib, [c.version]: lib }).filter(([v]) => v === c.version || v === x.previousClient));
  });
  // souls#7207: a copy that holds the stub (a home in the person's own folder) is never written: it never changes.
  for (const rel of SKILL_COPIES) { const f = join(folderOf(home), rel); if (existsSync(f) && !holdsStub(f)) writeFileSync(f, got['skill.md']); }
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
  return { local, served, skill, latest: served && servedIsNewer(home, served, local) ? served : local };
}

/**
 * `version`, with no daemon: `clientVersions` after asking the site what it serves now (#6190: never the kept check,
 * which could say an old version for as long as it was kept, after an upgrade too; the answer is kept for `status`), and `behind`
 * when the site serves a client newer than the one in use. `version` is the running copy's. souls#6435: and where the
 * client stands (`standing`, `say`: `standingOf`), and `heldBy`, the world that keeps the home on an older client.
 */
export async function versionReport({ home, version, now, within }) {
  await clientUpdate({ home, version, now, within, fresh: true }).catch(() => null);
  const v = clientVersions(home), local = v.local ?? version ?? null, copies = skillCopies(home);
  const clientBehind = !!(v.served && local && servedIsNewer(home, v.served, local) && v.served !== readConfig(home).skippedClient);
  const { standing, say, heldBy, unmet } = keptStanding(home, { have: local, haveLine: installedLine(home) }) ?? standingOf({ have: local, haveLine: installedLine(home) });
  return { local, served: v.served, skill: v.skill, copies, latest: clientBehind ? v.served : local, behind: clientBehind || copies.some((x) => x.behind),
    standing, say, ...(heldBy ? { heldBy } : {}), ...(unmet?.length ? { unmet } : {}) };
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
    try { text = readFileSync(join(folderOf(home), file), 'utf8'); } catch { return []; }
    const version = /^---\n[\s\S]*?^name: souls$/m.test(text) ? skillVersion(text) ?? null : null;
    return [{ file, version, behind: !!(version && have && newer(have, version)) }];
  });
}

/** `upgrade` with no newer client: each skill copy behind the home's skill becomes it (#6071). Gives the files. */
function refreshCopies(home) {
  const behind = skillCopies(home).filter((x) => x.behind).map((x) => x.file);
  if (behind.length) { const bytes = readFileSync(join(home, 'bin', 'skill.md')); for (const f of behind) writeFileSync(join(folderOf(home), f), bytes); }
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
 * version (a home today's client upgraded has the bundle but not yet the library). Null when there is none, or when
 * the home's site is not one it installs from (`trustedWorld`: plain http off this machine is never asked).
 */
export async function libFor(home, version) {
  const cfg = readConfig(home);
  if (cfg.clientLib?.[version] && existsSync(join(home, 'bin', 'lib', cfg.clientLib[version]))) return cfg.clientLib[version];
  const site = siteOfHome(cfg);
  // souls#6873: fetched only from a world the home installs from, https or this machine, as `bundleStep`.
  if (!site || !trustedWorld(cfg, site)) return null;
  const c = await servedBy(site);
  if (c.version !== version || !Array.isArray(c.files)) return null;
  const lib = putLib(home, await fetchChecked(site, c, LIB));
  updateConfig(home, (x) => { x.clientSite ??= site; x.clientLib = { ...x.clientLib, [version]: lib }; });
  return lib;
}


/**
 * Stops each Soul's running daemon, and, when the home's client is a served v2 client, starts the next from it;
 * gives each Soul handed over. #6644: `still(souls)`, when given (the client's own install, auto.mjs), is awaited right
 * before a process is stopped: of the Souls left, the first between two acts, so one that acts for long keeps none of
 * the others waiting; null leaves the processes of all that are left running as they are (`{soul, behind: true}`),
 * handed over at a later check. `souls` limits the hand-over to those Souls.
 * `within` bounds the wait for each stopped process to let go of its lock.
 * souls#7231: the next process is started by the home's client's own `status`, and judged by that start's own word
 * (`call` in ../daemon/client.mjs: its `ready`, or that it ended, with the patience every start has on a loaded
 * machine), never cut at a fixed time. Cut at 10 s, a start that took 15 s on a loaded machine left its Soul with no
 * process, and the installer put a good install back.
 * `command`: the program that runs this home's client (`<folder>/soul` of a world somebody runs on this computer). It
 * starts the next process then, with the environment it gives (its own library and folders), none of this process's.
 */
/** Tells the `soul` of a world on this computer to run the command alone: a newer engine's starts its test Soul at the first use. */
export const ALONE = { SOULS_COPY_ALONE: '1' };

/** What a Soul's next process is started with: the library this client's loader chose is its own, so the next client's loader
 *  chooses again; one that was given (a world on this computer names its engine's) stays. */
export function startEnv(home, given = process.env) {
  const env = { ...given, SOULS_HOME: home }, real = (p) => { try { return realpathSync(p); } catch { return p; } }, lib = env.SOULS_REPLICA_PKG;
  // also one that is gone since, or that another home's loader chose: it lies in `bin/lib` beside a home's client
  if (lib && (real(lib).startsWith(join(real(home), 'bin', 'lib') + sep) || (basename(dirname(lib)) === 'lib' && existsSync(join(dirname(dirname(lib)), 'eden.mjs'))))) delete env.SOULS_REPLICA_PKG;
  return env;
}

/** The process a daemon's lock names, or null (gone, or not written yet). */
const lockHolder = (lock) => { try { return JSON.parse(readFileSync(lock, 'utf8')).pid ?? null; } catch { return null; } };

export async function handOver(home, { within = 10_000, still = null, souls = null, command = null } = {}) {
  const moved = [], start = isServedClient(join(home, 'bin', 'eden.mjs'));
  const left = soulsWithTokens(home).filter((soul) => (!souls || souls.includes(soul)) && existsSync(runtimeOf(home, soul).lock));
  while (left.length) {
    const soul = still ? await still(left) : left[0];
    if (!soul) { moved.push(...left.map((s) => ({ soul: s, behind: true }))); break; }
    left.splice(left.indexOf(soul), 1);
    const rt = runtimeOf(home, soul);
    if (!existsSync(rt.lock)) continue;
    const holder = lockHolder(rt.lock);
    let unsaved; // soulsimulation/soulsimulation#10027: what it could not save as it stopped
    try { ({ unsaved } = await request(rt.socket, { op: 'stop' })); } catch { continue; }   // a lock left by a process that ended
    // souls#7231: until the stopped process lets go of its lock. A lock that names another process is the next one
    // (a listener that moved with the home started it at once), not this one still ending: it is not waited out.
    const ending = () => existsSync(rt.lock) && (holder === null || [holder, null].includes(lockHolder(rt.lock)));
    for (const until = Date.now() + within; ending() && Date.now() < until;) await new Promise((r) => setTimeout(r, 25));
    if (!start) { moved.push({ soul, started: false, ok: true, ...(unsaved ? { unsaved } : {}) }); continue; }
    const env = startEnv(home);
    // Waited for without blocking this process: an `upgrade` run in a command (or a test serving the site from this
    // process) goes on answering while the next process starts.
    const said = await new Promise((ok) => {
      let out = '';
      const words = ['status', '--soul', soul], stdio = ['ignore', 'pipe', 'ignore'];
      const c = command ? spawn(command, words, { env: { PATH: process.env.PATH ?? '', ...ALONE }, stdio }) : spawn(process.execPath, [join(home, 'bin', 'eden.mjs'), ...words], { env, stdio });
      c.stdout.on('data', (d) => { out += d; });
      c.on('close', () => ok(out));
      c.on('error', () => ok(out));
    });
    let status = null;
    try { status = JSON.parse(said.trim().split('\n').at(-1)); } catch { /* said nothing */ }
    moved.push({ soul, started: status?.started === true, ok: command && !status ? false : status?.ok !== false, ...(unsaved ? { unsaved } : {}) });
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
  await waitInstallLock(home, lockWait, 'upgrade');
  try {
    const record = () => { try { return JSON.parse(readFileSync(join(home, AUTO_RECORD), 'utf8')); } catch { return null; } };
    if (record()?.ok === false) rmSync(join(home, AUTO_RECORD), { force: true });
    const out = await bundleStep({ home, version, within });
    if (out.upgraded && record()?.waiting) rmSync(join(home, AUTO_RECORD), { force: true }); // what it waited to do is done
    return out;
  } finally { dropInstallLock(home); }
}
/**
 * The skill's file back in a home that lost it (`help skill` sends there), from a trusted world that serves the client in
 * use, checked as an install checks it. What the answer says of it: `skillBack`, its version, or `skillMissing`, why not.
 */
async function skillBack(home, cfg, have, answers) {
  const file = join(home, 'bin', 'skill.md'), next = join(home, 'bin', '.skill.md.next');
  if (existsSync(file)) return {};
  const from = answers.find((a) => a?.soulClient?.version === have && a.soulClient.skill && trustedWorld(cfg, a.site));
  if (!from) return { skillMissing: `no world of this home serves client ${have} and its skill now; the next client \`upgrade\` installs brings it` };
  try {
    const bytes = (await fetchChecked(from.site, from.soulClient, ['skill.md']))['skill.md'];
    mkdirSync(join(home, 'bin'), { recursive: true, mode: 0o700 });
    writeFileSync(next, bytes);
    replaceFile(next, file, { aside: true });
    updateConfig(home, (x) => { x.skillSha256 = sha256(bytes); });
    return { skillBack: from.soulClient.skill.version };
  } catch (e) { rmSync(next, { force: true }); return { skillMissing: String(e.message ?? e).slice(0, 200) }; }
}
async function bundleStep({ home, version, within, still = null }) {
  const cfg = readConfig(home), site = siteOfHome(cfg), have = cfg.client ?? version;
  if (!site) return { current: true, version: have, note: 'no site yet: pair a Soul first' };
  // souls#6435: every world of the home is asked (the home's site's refusal is this step's); the client taken is the
  // newest each of them accepts, fetched from a world that serves it and checked against that world's description.
  const { answers, window: w } = await askWorlds(home, cfg, within, Date.now(), { strict: true, keep: false });
  // `from` is a trusted world (windowOf takes no other's client), and is checked again here, on the path that installs.
  if (w.from && !trustedWorld(cfg, w.from)) throw new Refused('upgrade.untrusted', `${w.from} is not a world this home installs from`);
  const held = w.heldBy ? { heldBy: worldNamed(cfg, w.heldBy) } : {};
  const c = w.from ? answers.find((a) => a?.site === w.from).soulClient : null;
  const under = standingOf({ have, haveLine: installedLine(home), soulClient: { version: w.served, minVersion: w.floor } }).standing === 'too-old';
  // A world that serves no files beside its client (today's, or a stand-in) has nothing for this step. Under the floor,
  // the version the owner passed over (`skippedClient`) is taken all the same.
  if (!c || !servedIsNewer(home, c.version, have) || (c.version === cfg.skippedClient && !under)) {
    await libFor(home, have).catch(() => null);
    const skill = await skillBack(home, cfg, have, answers), refreshed = refreshCopies(home), served = c?.version ?? answers[0].soulClient.version;
    // souls#7088: a served client older than the one in use (same line) is refused, with the line saying why.
    const back = X_Y_Z.test(served ?? '') && X_Y_Z.test(have ?? '') && !offLine(home) && newer(have, served) ? { refused: 'upgrade.older-served', say: olderServed(have, served) } : {};
    return { current: true, version: have, served, ...back, ...held, ...skill, ...(refreshed.length ? { refreshed } : {}) };
  }
  const now = install(home, site, c, await fetchChecked(w.from, c));
  return { upgraded: { from: have, to: now.client }, kept: now.previousClient ?? null, ...edits(now), ...held, handedOver: await handOver(home, { still }) };
}

// An agent starting a session runs `upgrade` itself (4 Dec, the skill's first rule; until then it asked its owner
// first). `status` and `look` say `update` too: they ask the home's site what it serves (souls.mjs), not the platform
// feed, which is read every 6 h.
// #6436: SOULS_CLIENT_CHECK_MS is a test's shorter interval (at least 1 s), nothing else.
// souls#6839/#7088: the site's answer is kept 40 s, so a home asks its site at most once in 40 s, however many Souls and
// commands it has; each running process looks at the kept answer every CHECK_TICK_MS (a file read, no request), so a
// newer client is seen within CHECK_EVERY_MS + CHECK_TICK_MS of being served (45 s) and installed and handed over a few
// seconds later: the running client and its listener are on it within 60 s (served/forward.test.mjs checks what drives
// it; its measured run on a quiet machine, SOULS_FORWARD_MEASURED=1, the seconds).
export const CHECK_EVERY_MS = Math.max(Number(process.env.SOULS_CLIENT_CHECK_MS) || 40_000, 1000), CHECK_WITHIN_MS = 1500, UPGRADE_ASK_WITHIN_MS = 5000;
export const CHECK_TICK_MS = Math.min(5000, Math.max(250, Math.floor(CHECK_EVERY_MS / 4)));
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
/** The lock for a command its owner's agent asked for (`again`), waited for while an install is under way. */
async function waitInstallLock(home, ms, again) {
  for (const until = Date.now() + ms; !takeInstallLock(home);) {
    if (Date.now() >= until) throw new Refused('upgrade.busy', `the client is installing itself in this home now; run \`${again}\` again in a minute`);
    await new Promise((r) => setTimeout(r, 250));
  }
}
/** Names `pid` as the lock's holder (the installer a running client started). */
export const passInstallLock = (home, pid) => writeFileSync(join(home, INSTALL_LOCK), `${pid}\n`, { mode: 0o600 });
export function dropInstallLock(home, pid = process.pid) {
  try { if (Number(readFileSync(join(home, INSTALL_LOCK), 'utf8')) === pid) rmSync(join(home, INSTALL_LOCK), { force: true }); } catch { /* gone */ }
}

/** #6644: the config fields `install` writes; a revert puts back only these, so a change made since (a pair) stays. */
const INSTALL_FIELDS = ['client', 'previousClient', 'previousSkill', 'skippedClient', 'clientSite', 'clientLib', 'skillSha256', 'skillEdited'];

/**
 * #6436: the running client's own install put back, when a Soul's new process did not answer: the client kept back
 * (`bin/eden-<from>.mjs`), its skill and the client's fields of config.json as the install found them
 * (`upgrade/config-last.json`; every other field as it is now), then the hand-over (`still`: as `handOver`). Only what
 * `install` changed: never a crossing from today's client (upgrade.json, a Soul's folder, credentials.json), and no
 * `skippedClient`: the version is tried again when `upgrade` is run.
 */
export async function revertServed(home, { from, to, still = null, command = null }) {
  const bin = join(home, 'bin'), kept = join(bin, `eden-${from}.mjs`), cfg = readConfig(home);
  if (cfg.client !== to || !existsSync(kept) || !existsSync(join(home, KEPT_CONFIG))) throw new Refused('upgrade.not-kept', `the client ${from} was not kept back`);
  const was = JSON.parse(readFileSync(join(home, KEPT_CONFIG), 'utf8'));
  orPutBack(home, () => {
    replaceFile(kept, join(bin, 'eden.mjs'), { aside: true });
    const skill = cfg.previousSkill ? join(bin, `skill-${cfg.previousSkill}.md`) : null;
    if (skill && existsSync(skill)) {
      const bytes = readFileSync(skill);
      for (const rel of SKILL_COPIES) { const f = join(folderOf(home), rel); if (existsSync(f) && !holdsStub(f)) writeFileSync(f, bytes); }
      replaceFile(skill, join(bin, 'skill.md'), { aside: true });
    }
    // The client the install found kept back is gone (one version is kept): the record names none then.
    if (was.previousClient && !existsSync(join(bin, `eden-${was.previousClient}.mjs`))) { was.previousClient = null; delete was.previousSkill; }
    updateConfig(home, (x) => {
      for (const k of INSTALL_FIELDS) { if (k in was) x[k] = was[k]; else delete x[k]; }
      x.clientLib = { ...was.clientLib, ...cfg.clientLib };
    });
  });
  return { revertedTo: from, handedOver: await handOver(home, { still, command }) };
}

/**
 * `{from, to}` when the home's site serves a newer client than the one in use, the one `upgrade` would install; else
 * null. The site's answer, or that it gave none, is kept in `.client-check.json` for CHECK_EVERY_MS (40 s), so a session costs one
 * small request; a check that fails, or takes longer than `within`, says nothing. `fresh` asks the site whatever is kept;
 * `since` asks it when the answer kept is older than that time (souls#6840: a sign-in, so a process started under a world
 * that serves a newer client since the last check hears of it at once, not up to 15 minutes later).
 */
export async function clientUpdate({ home, version, now = Date.now(), within = CHECK_WITHIN_MS, fresh = false, since = null }) {
  const cfg = readConfig(home), site = siteOfHome(cfg), have = cfg.client ?? version;
  if (!site || !X_Y_Z.test(have ?? '')) return null;
  const kept = readKept(home);
  const useKept = !fresh && kept?.site === site && now >= kept.at && now - kept.at < CHECK_EVERY_MS && !(since !== null && kept.at < since);
  const served = useKept ? kept.served : (await askWorlds(home, cfg, within, now)).window.served;
  return X_Y_Z.test(served ?? '') && servedIsNewer(home, served, have) && served !== cfg.skippedClient ? { from: have, to: served } : null;
}

function readKept(home) {
  try { return JSON.parse(readFileSync(join(home, CHECKED), 'utf8')); } catch { return null; /* not checked yet */ }
}
/** The address a world of the home (`world`, its row in config.json) answers at. A row's `url` may be only its site's origin, where a site of
 *  several worlds answers for its first; the world's own path, to `/w/<world>`, is then in `gateway` (`wss://site/w/<world>/v2/ws`). */
function addressOf(world) {
  const own = /^wss?:\/\/[^/]+((?:\/[^/?#]+)*\/w\/[^/?#]+)\/v2\/ws\/?$/.exec(world?.gateway ?? '')?.[1], url = siteOf(world?.url);
  return own && !url.endsWith(own) ? `${new URL(url).origin}${own}` : url;
}
/** The release a world of the home (`world`, its row) named when the home last asked it what it serves, or null: nothing is asked here. */
export function releaseKept(home, world) {
  try { return readKept(home)?.worlds?.[addressOf(world)]?.world?.release ?? null; } catch { return null; /* no address */ }
}
/** The address of every world of the home, its one trusted site first; none when it has no trusted site. */
function sitesOfHome(cfg) {
  const first = siteOfHome(cfg), out = first ? [first] : [];
  if (first) for (const w of Object.values(cfg.worlds ?? {})) { try { const s = addressOf(w); if (!out.includes(s)) out.push(s); } catch { /* no address */ } }
  return out;
}
/** The name the home gives the world at `site` (its key in config.json's `worlds`), else the site. The site's own answer is no world's by name where the home has several of it. */
function worldNamed(cfg, site) {
  const at = (address) => Object.entries(cfg.worlds ?? {}).filter(([, w]) => { try { return address(w) === site; } catch { return false; } }).map(([name]) => name);
  const [own] = at(addressOf), ofSite = at((w) => siteOf(w.url));
  return own ?? (ofSite.length === 1 ? ofSite[0] : site);
}
/**
 * souls#6435: asks each world of the home what it serves and says (`/v1/config`, within `within`, together), and keeps
 * the answers in `.client-check.json`: `{site, at, served, worlds: {<site>: {served, minVersion, supported, world} | null}}`,
 * `served` being the client the home should run (`windowOf`). A world that does not answer is kept as null. `upgrade`
 * (`strict`) throws the home's own site's refusal and keeps nothing (#6071: a failed upgrade leaves every file as it was).
 */
async function askWorlds(home, cfg, within, now, { strict = false, keep = true } = {}) {
  const sites = sitesOfHome(cfg);
  const answers = await Promise.all(sites.map((s, i) => worldConfig(s, within).then((a) => ({ site: s, ...a }), (e) => { if (strict && i === 0) throw e; return null; })));
  const facts = answers.map((a) => {
    const c = a?.soulClient;
    if (!c) return null;
    return { served: Array.isArray(c.files) && c.skill && X_Y_Z.test(c.version) ? c.version : null, minVersion: X_Y_Z.test(c.minVersion ?? '') ? c.minVersion : null,
      supported: Array.isArray(c.supported) ? c.supported.filter((v) => X_Y_Z.test(v ?? '')) : null,
      world: a.world ? { release: a.world.release ?? null, protocol: Number.isInteger(a.world.protocol) ? a.world.protocol : null, kit: a.world.kit ?? null } : null };
  });
  const window = windowOf(facts.map((f, i) => f && { site: sites[i], trusted: trustedWorld(cfg, sites[i]), ...f }));
  if (keep) try {
    const kept = { site: sites[0], at: now, served: window.served, worlds: Object.fromEntries(sites.map((s, i) => [s, facts[i]])) };
    writeFileSync(join(home, `${CHECKED}.${process.pid}.tmp`), JSON.stringify(kept) + '\n', { mode: 0o600 });
    renameSync(join(home, `${CHECKED}.${process.pid}.tmp`), join(home, CHECKED));
  } catch { /* asked again next time */ }
  return { answers, window };
}
/**
 * souls#6435: where a client stands, from the kept check alone (no request): `standingOf` against the home's worlds
 * together (`windowOf`), with `heldBy`, the name of the world that keeps the home on an older client, and `unmet`, each
 * world whose floor no trusted world's client meets, by name. `have` is the client judged: the one running, else the
 * home's (`config.client`); `haveLine` its line, else the installed file's. Null when nothing is kept for the home's site.
 */
export function keptStanding(home, { have = null, haveLine } = {}) {
  const cfg = readConfig(home), site = siteOfHome(cfg), kept = readKept(home);
  if (!site || kept?.site !== site || !kept.worlds || typeof kept.worlds !== 'object') return null;
  const w = windowOf(Object.entries(kept.worlds).map(([s, f]) => f && typeof f === 'object' && { site: s, ...f, trusted: trustedWorld(cfg, s) }));
  const judged = have ?? cfg.client ?? null;
  return { ...standingOf({ have: judged, haveLine: have ? haveLine : installedLine(home), soulClient: { version: w.served, minVersion: w.floor }, world: { protocol: w.protocol } }),
    have: judged, heldBy: w.heldBy ? worldNamed(cfg, w.heldBy) : null, unmet: w.unmet.map((u) => ({ world: worldNamed(cfg, u.site), floor: u.floor })) };
}

/** souls#6839: how old the answer kept for the home may be before a running listener has the site asked again: the
 * home's own check (#7088), so a listener asks no more often than the running client does. */
export const LISTEN_CHECK_MS = CHECK_EVERY_MS;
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

/** The trusted site of a home a release can be installed into: one that already has a client. Refused for any other. */
export function installSite(home) {
  const site = siteOfHome(readConfig(home));
  // soulsimulation#8641: the folder that holds the home, named for the home itself (its `.souls` left off)
  if (!site && !existsSync(configFile(home)) && existsSync(configFile(join(home, HOME_NAME)))) throw new Refused('upgrade.no-home', 'this folder is not the home, the `.souls` folder in it is: give the same path with /.souls at its end');
  if (!site) throw new Refused('upgrade.no-home', 'this home has no client yet: pair a Soul first, then install the release');
  return site;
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
  const site = installSite(home), have = readConfig(home).client ?? null;
  let c;
  try { c = JSON.parse(readFileSync(join(dir, 'soul-client.json'), 'utf8')); } catch { throw new Refused('upgrade.not-a-release', `${dir} has no readable soul-client.json`); }
  if (!X_Y_Z.test(c?.version ?? '') || !Array.isArray(c.files) || !c.skill) throw new Refused('upgrade.not-a-release', 'soul-client.json describes no client');
  if (c.version === have && !offLine(home)) return { current: true, version: have, release: c.version };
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
  return { upgraded: { from: have, to: now.client }, kept: now.previousClient ?? null, ...edits(now), handedOver: await handOver(home) };
}

/**
 * `develop client <folder> --yes`: the client that `from` serves, installed into `home`, the home of a world somebody runs on
 * this computer, whose own address serves only the client its sources name. `from` is the site the person's own home has its
 * client from (../develop/client.mjs asks nothing else); each file is checked by length, hash and version as in any
 * `upgrade`. The home keeps its world's address as its site, so it never asks `from` again by itself. A client that does
 * not start there (`command`, as in `handOver`) is put back at once, and the answer says so.
 */
export async function takeFrom({ home, from, command, served = servedBy, files = fetchChecked, hand = handOver, revert = revertServed, lockWait = INSTALL_LOCK_WAIT_MS }) {
  const site = installSite(home);
  await waitInstallLock(home, lockWait, 'develop client');
  try {
    const have = readConfig(home).client ?? null, c = await served(from);
    if (!X_Y_Z.test(c?.version ?? '') || !Array.isArray(c.files) || !c.skill) throw new Refused('upgrade.not-served', `${from} serves no client files`);
    if (have && !newer(c.version, have)) return { current: true, version: have, served: c.version };
    const now = install(home, site, c, await files(from, c)), handedOver = await hand(home, { command });
    if (have && handedOver.some((m) => !m.ok)) {
      const back = await revert(home, { from: have, to: now.client, command });
      throw new Refused('upgrade.did-not-start', `client ${now.client} did not start in that world, so ${back.revertedTo} is back there${back.handedOver?.some((m) => !m.ok) ? ', but its Souls did not start with it either: `status` there says why' : '; the world is as it was'}`);
    }
    return { upgraded: { from: have, to: now.client }, kept: now.previousClient ?? null, ...edits(now), handedOver };
  } finally { dropInstallLock(home); }
}

/**
 * `upgrade --rollback`: R18's `main` puts back the client kept (and, for a home that came from today's client, its
 * Souls); the skill it kept goes back to `bin/skill.md` too, and the daemons hand over. It holds the home's install lock,
 * as `upgrade` does, so an installer still handing over does not write its record after it.
 */
export async function rollback({ home, main, running, lockWait = INSTALL_LOCK_WAIT_MS }) {
  await waitInstallLock(home, lockWait, 'upgrade --rollback');
  try {
    const out = await main(['--rollback'], { running, env: { ...process.env, SOULS_HOME: home } });
    recordAfterRollback(home);
    return { ...out, handedOver: await handOver(home) };
  } finally { dropInstallLock(home); }
}
/** The installer's record made true again after a rollback, before a daemon of the client put back, whose own words it
 *  then is, can tell it: a move forward is no longer so, and the version left is not installed by itself again, so such a
 *  record goes; why another version was not installed stands, and names the version the home is on now. */
function recordAfterRollback(home) {
  const file = join(home, AUTO_RECORD);
  try {
    const r = JSON.parse(readFileSync(file, 'utf8')), { client, skippedClient } = readConfig(home);
    if (r.ok === true || r.to === skippedClient) rmSync(file, { force: true });
    else if (client && r.from !== client) {
      writeFileSync(`${file}.${process.pid}.tmp`, JSON.stringify({ ...r, from: client }) + '\n', { mode: 0o600 });
      renameSync(`${file}.${process.pid}.tmp`, file);
    }
  } catch { /* none */ }
}
