// souls#6569: `recordings setup`, what pictures need on this computer, and with the owner's yes, the one missing piece.
// A still or a clip is drawn by a browser the client drives through Playwright's driver (`./shoot.mjs`). Most computers
// already have Chrome or Edge; only the driver is missing. `recordings setup` says what is there and installs nothing.
// `recordings setup --yes` installs the driver, `playwright-core` at the one version pinned here, into the home's
// `bin/lib/node_modules`: fetched from the package registry as one archive, its size and sha512 checked before anything
// is written, unpacked here (no `npm`, none of the package's own scripts run). The browser stays the computer's own
// Chrome, then Edge (`launch` in ./shoot.mjs). Only on a computer with neither, `--yes --browser` has the driver fetch
// its own Chromium into `bin/lib/browsers`. An upgrade keeps `bin/lib` (../upgrade/served.mjs `prune`); a newer pin is
// installed by the next `--yes`, never by itself.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { fetchFresh } from '../home/fetch.mjs';
import { findPlaywright, globalNodeModules, homeLib, playwrightRoots } from './shoot.mjs';

/**
 * The driver this client installs: its version, the registry's sha512 of its archive (base64), the archive's size, and
 * the Chromium revision that version drives (its `browsers.json`), the only one of its own browsers counted as there.
 */
export const PIN = {
  name: 'playwright-core',
  version: '1.65.1',
  sha512: 'hqPpz7blSMPxWVdoeE1yiBSzXsKiVOd2k+kjCvmUywD2GPO2Dd9HfcWnq9NN0GHbNZDFgZ9JfBFr+X5/BLo0qw==',
  bytes: 3_232_772,
  chromium: '1255',
  url: 'https://registry.npmjs.org/playwright-core/-/playwright-core-1.65.1.tgz',
};
/** The words the agent asks its owner in, through its app's question form, before `--yes`. */
export const ASK = 'Pictures need a small helper program (about 3 MB) in your souls folder. It uses the Chrome already on this computer. Install it?';
export const ASK_BROWSER = 'Pictures need a small helper program (about 3 MB) in your souls folder, and its own browser (about 150 MB). Install them?';
export const ASK_BROWSER_ONLY = 'Pictures need their own browser (about 150 MB) in your souls folder, as this computer has no Chrome or Edge. Install it?';
export const USAGE = 'recordings setup [--yes [--browser]]';

const fail = (code, detail) => Object.assign(new Error(detail), { code });

/** Where Playwright's driver finds the computer's own Chrome and Edge (its `chrome` and `msedge` channels), per system. */
export function channelPaths(platform = process.platform, env = process.env) {
  if (platform === 'darwin') {
    return { chrome: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'], edge: ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'] };
  }
  if (platform === 'win32') {
    const roots = [env.LOCALAPPDATA, env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.ProgramFiles, env['ProgramFiles(x86)']].filter(Boolean);
    return {
      chrome: roots.map((r) => join(r, 'Google', 'Chrome', 'Application', 'chrome.exe')),
      edge: roots.map((r) => join(r, 'Microsoft', 'Edge', 'Application', 'msedge.exe')),
    };
  }
  return { chrome: ['/opt/google/chrome/chrome'], edge: ['/opt/microsoft/msedge/msedge'] };
}

/** The folders Playwright's own browsers may be in: the home's, the one the environment names, the driver's default. */
function browserFolders(home, env, platform) {
  const cache = platform === 'win32' ? env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'ms-playwright')
    : platform === 'darwin' ? join(env.HOME ?? homedir(), 'Library', 'Caches', 'ms-playwright')
      : join(env.XDG_CACHE_HOME ?? join(env.HOME ?? homedir(), '.cache'), 'ms-playwright');
  return [join(homeLib(home), 'browsers'), env.PLAYWRIGHT_BROWSERS_PATH, cache].filter(Boolean);
}

/** The browser pictures would use: the computer's Chrome, else Edge, else a Chromium of Playwright's own, else none. */
export function browserOf(home, { env = process.env, platform = process.platform, exists = existsSync, pin = PIN } = {}) {
  const paths = channelPaths(platform, env);
  if (paths.chrome.some((p) => exists(p))) return 'chrome';
  if (paths.edge.some((p) => exists(p))) return 'edge';
  const own = [`chromium-${pin.chromium}`, `chromium_headless_shell-${pin.chromium}`];
  const has = (d) => { try { return readdirSync(d).some((n) => own.includes(n)); } catch { return false; } };
  return browserFolders(home, env, platform).some(has) ? 'chromium' : 'none';
}

/** The pinned driver's version in the home, or null. */
export function homeDriver(home) {
  try { return JSON.parse(readFileSync(join(homeLib(home), 'node_modules', PIN.name, 'package.json'), 'utf8')).version ?? null; } catch { return null; }
}

/**
 * What pictures need here, as `{driver, browser, ready, next}`: nothing about the computer but these. Reads only: no
 * file is written and nothing is fetched. `find` is the driver lookup (`findPlaywright` over the usual folders).
 */
export function state(home, { env = process.env, cwd = process.cwd(), platform = process.platform, exists = existsSync, pin = PIN, find = (roots) => findPlaywright([...roots, globalNodeModules()]), prefix = '' } = {}) {
  const driver = homeDriver(home) || find(playwrightRoots(home, env, cwd)) ? 'found' : 'missing';
  const browser = browserOf(home, { env, platform, exists, pin }), ready = driver === 'found' && browser !== 'none';
  // souls#6931: `prefix` names the client in the command (`node ~/.souls/soul.mjs`), for an answer read outside `recordings`.
  const setup = `${prefix ? `${prefix} ` : ''}recordings setup --yes`;
  const next = ready ? (homeDriver(home) && homeDriver(home) !== pin.version ? `Pictures are set up. A newer helper is pinned: ask your owner "${ASK}", and on yes run ${setup}.` : 'Pictures are set up.')
    : browser === 'none'
      ? `Pictures need their own browser, about 150 MB, as this computer has no Chrome or Edge. Ask your owner "${driver === 'missing' ? ASK_BROWSER : ASK_BROWSER_ONLY}" On yes: ${setup} --browser.`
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

/** The driver, fetched, checked against `pin` and unpacked into the home's `bin/lib/node_modules/<name>`; writes nothing until all is checked. */
export async function installDriver(home, { pin = PIN, get = fetchFresh } = {}) {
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
  const files = readPackage(body), lib = join(homeLib(home), 'node_modules'), dir = join(lib, pin.name), tmp = `${dir}.part`;
  rmSync(tmp, { recursive: true, force: true });
  try {
    for (const f of files) {
      const to = resolve(tmp, ...f.path.split('/'));
      if (!to.startsWith(resolve(tmp) + sep)) throw fail('driver-archive', `the archive holds ${f.path}, outside its package folder`);
      mkdirSync(resolve(to, '..'), { recursive: true });
      writeFileSync(to, f.data, { mode: f.mode });
    }
    // The driver there before is moved aside, not removed, until the new one is in place: a failed rename puts it back.
    const old = `${dir}.old`;
    rmSync(old, { recursive: true, force: true });
    if (existsSync(dir)) renameSync(dir, old);
    try { renameSync(tmp, dir); } catch (e) { if (existsSync(old)) renameSync(old, dir); throw e; }
    rmSync(old, { recursive: true, force: true });
  } catch (e) { rmSync(tmp, { recursive: true, force: true }); throw e; }
  return { name: pin.name, version: pin.version, bytes: body.length };
}

/** The driver's own Chromium, fetched by the installed driver into the home's `bin/lib/browsers`. */
export function installBrowser(home, { run = spawnSync } = {}) {
  const cli = join(homeLib(home), 'node_modules', PIN.name, 'cli.js');
  if (!existsSync(cli)) throw fail('driver-missing', 'the helper program is not installed in this home: recordings setup --yes first');
  const r = run(process.execPath, [cli, 'install', 'chromium'], { env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: join(homeLib(home), 'browsers') }, stdio: 'ignore', timeout: 30 * 60_000, windowsHide: true });
  if (r.status !== 0) throw fail('browser-fetch', 'the browser could not be fetched; nothing else changed');
  return { browser: 'chromium' };
}

/** `recordings setup [--yes [--browser]]`: what pictures need; with `--yes`, the missing piece installed into the home. */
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
    // The browser is fetched by the home's own driver, so --browser installs it even where another driver was found.
    const mine = homeDriver(home), browser = args.includes('--browser') && was.browser === 'none';
    if (mine ? mine !== pin.version : (was.driver === 'missing' || browser)) installed.push(await installDriver(home, { pin, get }));
    if (browser) installed.push(installBrowser(home, { run }));
  } catch (e) {
    if (!e.code) throw e;
    return { ok: false, code: e.code, detail: e.message, installed, ...look() };
  }
  return { ok: true, installed, ...look() };
}
