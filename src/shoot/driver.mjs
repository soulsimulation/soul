// soulsimulation#11120: where the picture helper (Playwright's driver) and its browser are kept, and which of them a
// picture uses. Both are kept once for a person on a computer, in the user's own cache folder, so that every world of
// their own, each with a souls folder of its own, finds them and asks nothing. A copy an earlier client put into a
// home's `bin/lib` is used as long as it is there; nothing of it is moved or removed. The shared folder is one per
// driver version and laid out as `bin/lib` is: `node_modules/playwright-core` and `browsers/`. Reads only.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * The driver this client installs: its version, the registry's sha512 of its archive (base64), the archive's size, and
 * the Chromium revision that version drives (its `browsers.json`), the one counted where a driver names none.
 */
export const PIN = {
  name: 'playwright-core',
  version: '1.65.1',
  sha512: 'hqPpz7blSMPxWVdoeE1yiBSzXsKiVOd2k+kjCvmUywD2GPO2Dd9HfcWnq9NN0GHbNZDFgZ9JfBFr+X5/BLo0qw==',
  bytes: 3_232_772,
  chromium: '1255',
  url: 'https://registry.npmjs.org/playwright-core/-/playwright-core-1.65.1.tgz',
};

/** The user's cache folder on this system; null where the environment names no person. */
function cacheOf(env, platform) {
  if (platform === 'win32') return env.LOCALAPPDATA || null;
  if (platform === 'darwin') return env.HOME ? join(env.HOME, 'Library', 'Caches') : null;
  return env.XDG_CACHE_HOME || (env.HOME ? join(env.HOME, '.cache') : null);
}
/** The one folder of this person's worlds for the driver and its browser (SOULS_PICTURES names another), or null. */
export function sharedLib(env = {}, platform = process.platform) {
  const at = env.SOULS_PICTURES || (cacheOf(env, platform) && join(cacheOf(env, platform), 'souls-pictures'));
  return at ? join(at, PIN.version) : null;
}
/** The home's own folder, where an earlier client put them, and where they go when the shared one cannot be written. */
export const homeLib = (home) => join(home, 'bin', 'lib');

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

const json = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
/** The version of the driver in one of the two folders, or null. */
export const driverIn = (lib) => json(join(lib, 'node_modules', PIN.name, 'package.json'))?.version ?? null;
/** The Chromium revision a driver's package drives, or null where it names none. */
export const revisionIn = (pkg) => json(join(pkg, 'browsers.json'))?.browsers?.find((b) => b.name === 'chromium')?.revision ?? null;

/** Every folder a browser of Playwright's own may be in: the one the environment names, the shared one, the home's, the driver's default. */
export function browserFolders(libs, env = {}, platform = process.platform) {
  const cache = cacheOf(env, platform);
  return [env.PLAYWRIGHT_BROWSERS_PATH, ...libs.map((l) => join(l, 'browsers')), cache && join(cache, 'ms-playwright')].filter(Boolean);
}
/** The first of `folders` with a whole Chromium of `revision`, full or headless. The driver marks one it has finished; a load that broke off has no mark and is not counted. */
export function browserAt(folders, revision = PIN.chromium) {
  const own = [`chromium-${revision}`, `chromium_headless_shell-${revision}`];
  return folders.find((d) => {
    try { return readdirSync(d).some((n) => own.includes(n) && existsSync(join(d, n, 'INSTALLATION_COMPLETE'))); } catch { return false; }
  }) ?? null;
}

/**
 * The folders in the order they are used: one whose driver has a browser to draw with first (the computer's own
 * Chrome or Edge, or a whole one of the driver's), then one with a driver only; of two alike the pinned version, then
 * the shared one before the home's.
 */
export function ownLibs(home, { env = {}, platform = process.platform, exists = existsSync } = {}) {
  const shared = sharedLib(env, platform);
  // What a client with another pin put there goes on drawing until the owner says yes to this one's.
  let others = [];
  try {
    others = readdirSync(dirname(shared)).filter((v) => /^\d+\.\d+\.\d+$/.test(v) && v !== PIN.version)
      .sort((a, b) => b.localeCompare(a, 'en', { numeric: true })).map((v) => join(dirname(shared), v));
  } catch { /* none yet */ }
  const libs = [...new Set([shared, ...others, home && homeLib(home)].filter(Boolean))];
  const paths = channelPaths(platform, env), system = [...paths.chrome, ...paths.edge].some((p) => exists(p));
  const folders = browserFolders(libs, env, platform);
  const rank = (lib) => (driverIn(lib) === null ? 2 : system || browserAt(folders, revisionIn(join(lib, 'node_modules', PIN.name)) ?? undefined) ? 0 : 1);
  return libs.map((lib) => ({ lib, rank: rank(lib), other: Number(driverIn(lib) !== PIN.version) })).sort((a, b) => a.rank - b.rank || a.other - b.other).map((l) => l.lib);
}
