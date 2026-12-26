// souls#6569: `recordings setup`, what pictures need on this computer, and with the owner's yes, the one missing piece.
// A still or a clip is drawn by a browser the client drives through Playwright's driver (`./shoot.mjs`). Most computers
// already have Chrome or Edge; only the driver is missing. `recordings setup` says what is there and installs nothing.
// `recordings setup --yes` installs the driver, `playwright-core` at the one version pinned in ./driver.mjs, once for all
// of a person's worlds on the computer (`sharedLib` there): fetched from the package registry as one archive, its size
// and sha512 checked before anything is written, unpacked here (no `npm`, none of the package's own scripts run). The
// browser stays the computer's own Chrome, then Edge (`launch` in ./shoot.mjs). Only on a computer with neither,
// `--yes --browser` has the driver fetch its own Chromium beside it: the headless one alone. It draws stills and records
// films as the full one does (WebGL 2 on the graphics card, VP9), at half the size, so the full one is not fetched
// (soulsimulation#11120). Where the shared folder cannot be written, both go into the home's `bin/lib`, as before. A newer
// pin is installed by the next `--yes`, never by itself.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve, sep } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { fetchFresh } from '../home/fetch.mjs';
import { PIN, browserAt, browserFolders, channelPaths, driverIn, homeLib, ownLibs, revisionIn, sharedLib } from './driver.mjs';
import { findPlaywright, globalNodeModules, playwrightRoots } from './shoot.mjs';

export { PIN, channelPaths };

/** The words the agent asks its owner in, through its app's question form, before `--yes`. */
export const ASK = 'Pictures need a small helper program (3 MB to download, 14 MB on disk), kept once on this computer for all your worlds. It uses the Chrome already on this computer. Install it?';
/** The driver's headless Chromium in MB, to download and on disk (measured for revision 1255). */
const SIZES = { darwin: [110, 220], win32: [135, 300], linux: [135, 300] };
export const sizeOf = (platform = process.platform) => { const [load, disk] = SIZES[platform] ?? SIZES.linux; return `${load} MB to download, ${disk} MB on disk`; };
export const askBrowser = (platform) => `Pictures need a small helper program (3 MB to download, 14 MB on disk) and its own browser (about ${sizeOf(platform)}), kept once on this computer for all your worlds. Install them?`;
export const askBrowserOnly = (platform) => `Pictures need their own browser (about ${sizeOf(platform)}), kept once on this computer for all your worlds, as it has no Chrome or Edge. Install it?`;
export const USAGE = 'recordings setup [--yes [--browser]]';

const fail = (code, detail) => Object.assign(new Error(detail), { code });

/** The browser pictures would use: the computer's Chrome, else Edge, else a whole Chromium of Playwright's own, else none. */
export function browserOf(home, { env = process.env, platform = process.platform, exists = existsSync, pin = PIN } = {}) {
  const paths = channelPaths(platform, env);
  if (paths.chrome.some((p) => exists(p))) return 'chrome';
  if (paths.edge.some((p) => exists(p))) return 'edge';
  const libs = ownLibs(home, { env, platform, exists });
  return browserAt(browserFolders(libs, env, platform), revisionIn(join(libs[0], 'node_modules', PIN.name)) ?? pin.chromium) ? 'chromium' : 'none';
}

/** The version of the client's own driver pictures would use, the shared one or the home's, or null. */
export const ownDriver = (home, { env = process.env, platform = process.platform, exists = existsSync } = {}) => driverIn(ownLibs(home, { env, platform, exists })[0]);

/** Whether the pinned driver is there, and a browser it can draw with: the pinned one's own, for a computer without Chrome or Edge. */
function pinned(home, { env, platform, exists, pin }) {
  const libs = ownLibs(home, { env, platform, exists });
  return { driver: libs.some((l) => driverIn(l) === pin.version), browser: browserAt(browserFolders(libs, env, platform), pin.chromium) !== null };
}

/** Where the missing piece goes: the folder all of this person's worlds share, else, where that cannot be written, the home's. */
function placeOf(home, { env, platform }) {
  const shared = sharedLib(env, platform);
  if (!shared) return homeLib(home);
  try { mkdirSync(shared, { recursive: true, mode: 0o700 }); rmSync(mkdtempSync(join(shared, '.try-')), { recursive: true }); return shared; } catch { return homeLib(home); }
}

/**
 * What pictures need here, as `{driver, browser, ready, next}`: nothing about the computer but these. Reads only: no
 * file is written and nothing is fetched. `find` is the driver lookup (`findPlaywright` over the usual folders).
 */
export function state(home, { env = process.env, cwd = process.cwd(), platform = process.platform, exists = existsSync, pin = PIN, find = (roots) => findPlaywright([...roots, globalNodeModules()]), prefix = '' } = {}) {
  const mine = ownDriver(home, { env, platform, exists }), driver = mine || find(playwrightRoots(home, env, cwd)) ? 'found' : 'missing';
  const browser = browserOf(home, { env, platform, exists, pin }), ready = driver === 'found' && browser !== 'none';
  // souls#6931: `prefix` names the client in the command (`node ~/.souls/soul.mjs`), for an answer read outside `recordings`.
  const setup = `${prefix ? `${prefix} ` : ''}recordings setup --yes`;
  // An older helper goes on drawing; the newer one needs its own browser too where the computer has none.
  const there = pinned(home, { env, platform, exists, pin }), alone = browser === 'chromium' && !there.browser;
  const newer = alone ? `"${there.driver ? askBrowserOnly(platform) : askBrowser(platform)}", and on yes run ${setup} --browser` : `"${ASK}", and on yes run ${setup}`;
  const next = ready ? (mine && mine !== pin.version ? `Pictures are set up. A newer helper is pinned: ask your owner ${newer}.` : 'Pictures are set up.')
    : browser === 'none'
      ? `Pictures need their own browser, about ${sizeOf(platform)}, as this computer has no Chrome or Edge. Ask your owner "${driver === 'missing' ? askBrowser(platform) : askBrowserOnly(platform)}" On yes: ${setup} --browser.`
      : `Ask your owner "${ASK}" On yes: ${setup}.`;
  return { driver, browser, ready, next };
}

/**
 * A gzipped tar archive's plain files, read here (no tar program): `[{path, mode, data}]`, each path below the archive's
 * `package/` folder with that folder taken off. Refuses, before anything is written, an entry that is not a plain file
 * or a folder (a link, a device, a long-name or pax header), a path that is absolute or climbs out, and a broken header.
 */
export function readPackage(gz) {
  const tar = gunzipSync(gz), out = [];
  const text = (h, at, n) => h.toString('utf8', at, at + n).replace(/\0[\s\S]*$/, '');
  for (let at = 0; at + 512 <= tar.length;) {
    const h = tar.subarray(at, at + 512);
    if (h.every((b) => b === 0)) break;
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : h[i];
    if (sum !== parseInt(text(h, 148, 8).trim(), 8)) throw fail('driver-archive', 'the archive has a broken header');
    const size = parseInt(text(h, 124, 12).trim() || '0', 8), type = h[156] === 0 ? '0' : String.fromCharCode(h[156]);
    if (!Number.isSafeInteger(size) || size < 0 || at + 512 + size > tar.length) throw fail('driver-archive', 'the archive is cut short');
    const prefix = text(h, 345, 155), name = prefix ? `${prefix}/${text(h, 0, 100)}` : text(h, 0, 100);
    if (type !== '0' && type !== '5') throw fail('driver-archive', `the archive holds ${name}, which is not a plain file or a folder`);
    const parts = name.split('/');
    if (parts[0] !== 'package' || name.includes('\\') || parts.slice(1).some((p) => p === '..' || p === '.' || p.includes(':')) || parts.slice(1, -1).some((p) => p === '')) {
      throw fail('driver-archive', `the archive holds ${name}, outside its package folder`);
    }
    const path = parts.slice(1).filter(Boolean).join('/');
    if (type === '0' && path) out.push({ path, mode: parseInt(text(h, 100, 8).trim() || '644', 8) & 0o111 ? 0o755 : 0o644, data: tar.subarray(at + 512, at + 512 + size) });
    at += 512 + Math.ceil(size / 512) * 512;
  }
  if (!out.some((f) => f.path === 'package.json')) throw fail('driver-archive', 'the archive has no package.json');
  return out;
}

/**
 * The archive's bytes, read no further than `most`: an answer that says or turns out longer is stopped there, and
 * `null` says so. Nothing is written.
 */
async function capped(r, most) {
  if (Number(r.headers?.get?.('content-length')) > most) return null;
  const chunks = [];
  let n = 0;
  for await (const c of r.body ?? []) {
    n += c.length;
    if (n > most) return null;   // leaving the loop cancels the rest of the answer
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

/** Folders left by an unpacking that broke off more than an hour ago, taken away: this program's own, by their name. */
function sweep(lib, name) {
  let all = [];
  try { all = readdirSync(lib); } catch { /* none yet */ }
  for (const n of all) if (n.startsWith(`${name}.part`)) { try { if (Date.now() - statSync(join(lib, n)).mtimeMs > 3_600_000) rmSync(join(lib, n), { recursive: true, force: true }); } catch { /* another took it */ } }
}

/**
 * The driver, fetched, checked against `pin` and unpacked into `<place>/node_modules/<name>`; writes nothing until all is
 * checked. It is unpacked beside and renamed into place whole, so a break-off leaves no half driver under its name, and
 * of two worlds that install it at the same moment the second finds the first's and keeps that.
 */
export async function installDriver(home, { pin = PIN, get = fetchFresh, env = process.env, platform = process.platform } = {}) {
  let body;
  try {
    const r = await get(pin.url, {}, { most: pin.bytes });
    if (!r.ok) throw new Error(`the registry answered ${r.status}`);
    body = await capped(r, pin.bytes);
  } catch (e) { throw fail('driver-fetch', `the helper program could not be fetched (${String(e.message).split('\n')[0].slice(0, 120)}); nothing was installed`); }
  const wrong = () => fail('driver-hash', `the helper program fetched is not the one this client names (${pin.name} ${pin.version}); nothing was installed`);
  if (body === null) throw wrong();
  const sha512 = createHash('sha512').update(body).digest('base64');
  if (body.length !== pin.bytes || sha512 !== pin.sha512) throw wrong();
  const files = readPackage(body), place = placeOf(home, { env, platform }), lib = join(place, 'node_modules'), dir = join(lib, pin.name), tmp = `${dir}.part-${process.pid}-${Date.now()}`;
  sweep(lib, basename(dir));
  try {
    for (const f of files) {
      const to = resolve(tmp, ...f.path.split('/'));
      if (!to.startsWith(resolve(tmp) + sep)) throw fail('driver-archive', `the archive holds ${f.path}, outside its package folder`);
      mkdirSync(resolve(to, '..'), { recursive: true });
      writeFileSync(to, f.data, { mode: f.mode });
    }
    // Another version there before is moved aside, not removed, until the new one is in place: a failed rename puts it back.
    const old = `${dir}.old`;
    if (driverIn(place) !== pin.version) {
      rmSync(old, { recursive: true, force: true });
      if (existsSync(dir)) renameSync(dir, old);
      try { renameSync(tmp, dir); } catch (e) { if (driverIn(place) !== pin.version) { if (existsSync(old)) renameSync(old, dir); throw e; } }
      rmSync(old, { recursive: true, force: true });
    }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  return { name: pin.name, version: pin.version, bytes: body.length };
}

/**
 * The driver's own headless Chromium, fetched by the client's installed driver. The driver holds a lock on the folder while
 * it loads, so a second world waits and then finds the browser there; it marks one that is whole and loads one without
 * the mark again. `--no-remove`: it takes no browser away that another world may use.
 */
export function installBrowser(home, { run = spawnSync, env = process.env, platform = process.platform, pin = PIN } = {}) {
  const lib = ownLibs(home, { env, platform }).find((l) => driverIn(l) === pin.version);
  if (!lib) throw fail('driver-missing', 'the helper program is not installed: recordings setup --yes first');
  const cli = join(lib, 'node_modules', pin.name, 'cli.js'), at = join(placeOf(home, { env, platform }), 'browsers');
  const r = run(process.execPath, [cli, 'install', 'chromium', '--only-shell', '--no-remove'], { env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: at }, stdio: 'ignore', timeout: 30 * 60_000, windowsHide: true });
  if (r.status !== 0) throw fail('browser-fetch', 'the browser could not be fetched; nothing else changed. Run the same command again: it starts over');
  return { browser: 'chromium' };
}

/** `recordings setup [--yes [--browser]]`: what pictures need; with `--yes`, the missing piece installed. */
export async function setupCommand(home, args = [], { env = process.env, cwd = process.cwd(), platform = process.platform, exists = existsSync, find, get = fetchFresh, run = spawnSync, pin = PIN } = {}) {
  const unknown = args.filter((a) => a !== '--yes' && a !== '--browser');
  if (unknown.length || (args.includes('--browser') && !args.includes('--yes'))) throw fail('usage', USAGE);
  const look = () => state(home, { env, cwd, platform, exists, pin, ...(find ? { find } : {}) });
  const was = look();
  if (!args.includes('--yes')) return { ok: true, ...was };
  if (args.includes('--browser') && (was.browser === 'chrome' || was.browser === 'edge')) {
    return { ok: false, code: 'browser-not-needed', detail: `this computer has ${was.browser === 'chrome' ? 'Chrome' : 'Edge'}, so no browser is fetched`, ...was };
  }
  const installed = [];
  try {
    // The browser is fetched by the client's own driver, so --browser installs it even where another driver was found.
    const there = pinned(home, { env, platform, exists, pin }), browser = args.includes('--browser') && !there.browser;
    if (!there.driver && (ownDriver(home, { env, platform, exists }) || was.driver === 'missing' || browser)) installed.push(await installDriver(home, { pin, get, env, platform }));
    if (browser) installed.push(installBrowser(home, { run, env, platform, pin }));
  } catch (e) {
    if (!e.code) throw e;
    return { ok: false, code: e.code, detail: e.message, installed, ...look() };
  }
  return { ok: true, installed, ...look() };
}
