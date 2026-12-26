// souls#6569: `recordings setup`. A stand-in registry (a counting `fetch`) serves a small archive built here in the
// registry's form (everything under `package/`); a stand-in Chrome or Edge is an empty file where the driver looks for
// one (Windows' places, under a temporary LOCALAPPDATA, so the test runs the same on every system). No network, no
// browser, no npm.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { ownLibs } from './driver.mjs';
import { playwrightFor } from './recall.mjs';
import { ASK, PIN, askBrowser, installBrowser, readPackage, setupCommand, state } from './setup.mjs';

/** A tar archive of `[name, body, type?]` entries, as the registry serves one, gzipped. */
function tgz(entries) {
  const blocks = [];
  for (const [name, body = '', type = '0'] of entries) {
    const data = Buffer.from(body), h = Buffer.alloc(512);
    h.write(name, 0, 100); h.write('0000755\0', 100); h.write('0000000\0', 108); h.write('0000000\0', 116);
    h.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124); h.write('00000000000\0', 136);
    h.write('        ', 148); h.write(type, 156); h.write('ustar\0', 257); h.write('00', 263);
    let sum = 0; for (const b of h) sum += b;
    h.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
    blocks.push(h, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}
const driverOf = (version) => tgz([
  ['package/package.json', JSON.stringify({ name: 'playwright-core', version, main: 'index.js' })],
  ['package/index.js', `module.exports = { chromium: 'stand-in ${version}' };`],
  ['package/cli.js', '// the driver\'s own command'],
  ['package/lib/', '', '5'],
  ['package/lib/server.js', '// the driver'],
]);
const pinOf = (archive, version) => ({ ...PIN, version, sha512: createHash('sha512').update(archive).digest('base64'), bytes: archive.length, url: 'https://registry.example/playwright-core.tgz' });
/** The stand-in registry: serves `archive`, and counts what it is asked. */
const registry = (archive) => {
  const asked = [];
  const get = async (url) => { asked.push(url); return new Response(archive, { status: 200 }); };
  return { asked, get };
};
/** A whole browser as the driver leaves one: its folder with the mark that says the load finished. */
const wholeBrowser = (browsers, name = `chromium_headless_shell-${PIN.chromium}`) => { mkdirSync(join(browsers, name), { recursive: true }); writeFileSync(join(browsers, name, 'INSTALLATION_COMPLETE'), ''); };
/** Another world of the same person on the same computer: a souls folder of its own. */
const another = (c, name) => { const home = join(c.opts.cwd, name, 'souls'); mkdirSync(home, { recursive: true }); return home; };
/** A computer: a temporary home and LOCALAPPDATA, with a stand-in Chrome or Edge where the driver looks for one. */
function computer(browser = null) {
  const root = mkdtempSync(join(tmpdir(), 'setup-')), home = join(root, 'souls'), apps = join(root, 'apps'), shared = join(apps, 'souls-pictures', PIN.version);
  mkdirSync(home, { recursive: true });
  const at = { chrome: ['Google', 'Chrome', 'Application', 'chrome.exe'], edge: ['Microsoft', 'Edge', 'Application', 'msedge.exe'] }[browser];
  if (at) { mkdirSync(join(apps, ...at.slice(0, -1)), { recursive: true }); writeFileSync(join(apps, ...at), ''); }
  return { home, shared, opts: { env: { LOCALAPPDATA: apps }, cwd: root, platform: 'win32', find: () => null } };
}
const files = (dir) => { const all = []; const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else all.push(p); } }; if (existsSync(dir)) walk(dir); return all.sort(); };

test('A1, A4: with Chrome and no driver, setup answers the four fields, writes nothing and asks no one', async () => {
  const { home, opts } = computer('chrome'), { asked, get } = registry(driverOf(PIN.version));
  const before = files(home);
  const r = await setupCommand(home, [], { ...opts, get });
  assert.deepEqual(Object.keys(r).sort(), ['browser', 'driver', 'next', 'ok', 'ready']);
  assert.deepEqual([r.driver, r.browser, r.ready], ['missing', 'chrome', false]);
  assert.ok(r.next.includes(ASK) && r.next.endsWith('On yes: recordings setup --yes.'), r.next);
  assert.equal(asked.length, 0, 'no network request');
  assert.deepEqual(files(home), before, 'no file written');
});

test('state: Edge when there is no Chrome; with neither, the browser\'s size comes first', () => {
  const edge = computer('edge');
  assert.equal(state(edge.home, edge.opts).browser, 'edge');
  const none = computer(null), r = state(none.home, none.opts);
  assert.deepEqual([r.driver, r.browser, r.ready], ['missing', 'none', false]);
  assert.match(r.next, /^Pictures need their own browser, about 135 MB to download, 300 MB on disk,/);
  assert.ok(r.next.includes(askBrowser('win32')) && r.next.endsWith('On yes: recordings setup --yes --browser.'), r.next);
  const found = state(none.home, { ...none.opts, find: () => ({}) });
  assert.equal(found.driver, 'found', 'a driver installed elsewhere (a developer\'s own) counts');
});

test('A1: --yes installs the pinned driver once for all of a person\'s worlds, package/ taken off; the client then finds it there first', async () => {
  const { home, shared, opts } = computer('chrome'), archive = driverOf('9.9.9'), pin = pinOf(archive, '9.9.9'), { asked, get } = registry(archive);
  const r = await setupCommand(home, ['--yes'], { ...opts, get, pin });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(asked, [pin.url]);
  assert.deepEqual(r.installed, [{ name: 'playwright-core', version: '9.9.9', bytes: archive.length }]);
  const dir = join(shared, 'node_modules', 'playwright-core');
  assert.deepEqual(files(home), [], 'nothing in the world\'s own souls folder');
  assert.deepEqual(files(shared).map((f) => f.slice(dir.length + 1).split('\\').join('/')), ['cli.js', 'index.js', 'lib/server.js', 'package.json']);
  if (process.platform !== 'win32') assert.equal(statSync(join(dir, 'index.js')).mode & 0o777, 0o755);
  assert.deepEqual([r.driver, r.browser], ['found', 'chrome']);
  assert.deepEqual(playwrightFor(home, { SOULS_PICTURES: dirname(shared) }, opts.cwd), { chromium: 'stand-in 9.9.9' }, 'the shared folder is looked in first');
  const again = await setupCommand(home, ['--yes'], { ...opts, get, pin });
  assert.deepEqual([again.ok, again.installed, asked.length], [true, [], 1], 'the pinned version there: nothing fetched');
  const newer = driverOf('9.9.10'), up = registry(newer);
  const r2 = await setupCommand(home, ['--yes'], { ...opts, get: up.get, pin: pinOf(newer, '9.9.10') });
  assert.equal(r2.installed[0].version, '9.9.10', 'a newer pin is installed by the next --yes');
  assert.equal(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version, '9.9.10');
});

test('A2: a wrong hash or a wrong size installs nothing, and says so', async () => {
  const { home, opts } = computer('chrome'), archive = driverOf('9.9.9'), pin = pinOf(archive, '9.9.9');
  for (const bad of [{ ...pin, sha512: pinOf(driverOf('6.6.6'), '9.9.9').sha512 }, { ...pin, bytes: pin.bytes + 1 }]) {
    const r = await setupCommand(home, ['--yes'], { ...opts, get: registry(archive).get, pin: bad });
    assert.deepEqual([r.ok, r.code, r.driver], [false, 'driver-hash', 'missing']);
    assert.match(r.detail, /nothing was installed/);
    assert.deepEqual(files(opts.cwd).filter((f) => !f.endsWith('chrome.exe')), [], 'nothing new anywhere');
  }
});

test('an archive with a path that climbs out, an absolute path or a link is refused before anything is written', async () => {
  const good = ['package/package.json', JSON.stringify({ name: 'playwright-core', version: '1.0.0' })];
  for (const evil of [['package/../escape.js', 'x'], ['package/lib/../../escape.js', 'x'], ['/etc/escape', 'x'], ['package/C:/escape', 'x'], ['package\\..\\escape.js', 'x'], ['package/link', '', '2'], ['other/index.js', 'x']]) {
    const { home, opts } = computer('chrome'), archive = tgz([good, evil]);
    assert.throws(() => readPackage(archive), { code: 'driver-archive' }, evil[0]);
    const r = await setupCommand(home, ['--yes'], { ...opts, get: registry(archive).get, pin: pinOf(archive, '1.0.0') });
    assert.deepEqual([r.ok, r.code], [false, 'driver-archive'], evil[0]);
    assert.deepEqual(files(opts.cwd).filter((f) => !f.endsWith('chrome.exe')), [], evil[0]);
    assert.equal(existsSync(join(dirname(home), 'escape.js')), false, evil[0]);
  }
});

test('--browser: refused where Chrome is; with no browser, the installed driver fetches the headless one alone, into the shared folder', async () => {
  const chrome = computer('chrome');
  await assert.rejects(setupCommand(chrome.home, ['--browser'], chrome.opts), { code: 'usage' });
  const no = await setupCommand(chrome.home, ['--yes', '--browser'], { ...chrome.opts, get: registry(driverOf('1.0.0')).get });
  assert.deepEqual([no.ok, no.code], [false, 'browser-not-needed']);
  assert.equal(existsSync(chrome.shared), false);
  const { home, shared, opts } = computer(null), archive = driverOf('9.9.9'), runs = [];
  const run = (cmd, args, o) => { runs.push({ cmd, args, at: o.env.PLAYWRIGHT_BROWSERS_PATH }); wholeBrowser(join(shared, 'browsers')); return { status: 0 }; };
  const r = await setupCommand(home, ['--yes', '--browser'], { ...opts, get: registry(archive).get, pin: pinOf(archive, '9.9.9'), run });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(runs, [{ cmd: process.execPath, args: [join(shared, 'node_modules', 'playwright-core', 'cli.js'), 'install', 'chromium', '--only-shell', '--no-remove'], at: join(shared, 'browsers') }]);
  assert.deepEqual([r.driver, r.browser, r.ready], ['found', 'chromium', true]);
});

test('#11120: a second world of the same person finds both and asks nothing; the first world\'s folder taken away, it still does', async () => {
  const one = computer(null), { home, shared, opts } = one, archive = driverOf(PIN.version), { asked, get } = registry(archive), pin = pinOf(archive, PIN.version);
  const run = () => { wholeBrowser(join(shared, 'browsers')); return { status: 0 }; };
  assert.equal((await setupCommand(home, ['--yes', '--browser'], { ...opts, get, pin, run })).ready, true);
  const second = another(one, 'second');
  assert.deepEqual(state(second, { ...opts, pin }), { driver: 'found', browser: 'chromium', ready: true, next: 'Pictures are set up.' });
  const again = await setupCommand(second, ['--yes', '--browser'], { ...opts, get, pin, run: () => assert.fail('loaded twice') });
  assert.deepEqual([again.ok, again.installed, asked.length], [true, [], 1]);
  assert.deepEqual(files(second), []);
  rmSync(home, { recursive: true });
  assert.equal(state(second, { ...opts, pin }).ready, true);
});

test('#11120: what an earlier client put into a world\'s own folder is used and left as it is; nothing is asked or loaded', async () => {
  const { home, shared, opts } = computer(null), own = join(home, 'bin', 'lib'), dir = join(own, 'node_modules', 'playwright-core');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'playwright-core', version: PIN.version, main: 'index.js' }));
  writeFileSync(join(dir, 'index.js'), "module.exports = { chromium: 'the home\\'s own' };");
  wholeBrowser(join(own, 'browsers'), `chromium-${PIN.chromium}`);
  const before = files(home), kept = process.env.PLAYWRIGHT_BROWSERS_PATH;
  const r = await setupCommand(home, ['--yes', '--browser'], { ...opts, get: () => assert.fail('fetched'), run: () => assert.fail('loaded') });
  assert.deepEqual([r.ok, r.ready, r.installed, r.next], [true, true, [], 'Pictures are set up.']);
  try {
    delete process.env.PLAYWRIGHT_BROWSERS_PATH;
    assert.deepEqual(playwrightFor(home, { SOULS_PICTURES: dirname(shared) }, opts.cwd), { chromium: 'the home\'s own' });
    assert.equal(process.env.PLAYWRIGHT_BROWSERS_PATH, join(own, 'browsers'), 'the driver is told where its browser is');
    // Another world installed the helper alone into the shared folder: this one keeps the pair that draws.
    process.env.PLAYWRIGHT_BROWSERS_PATH = join(opts.cwd, 'nothing');
    playwrightFor(home, { SOULS_PICTURES: dirname(shared) }, opts.cwd);
    assert.equal(process.env.PLAYWRIGHT_BROWSERS_PATH, join(own, 'browsers'), 'a named folder without a browser does not hide it');
  } finally { if (kept === undefined) delete process.env.PLAYWRIGHT_BROWSERS_PATH; else process.env.PLAYWRIGHT_BROWSERS_PATH = kept; }
  assert.deepEqual(files(home), before);
});

/** A driver as `recordings setup` leaves one, of a version that drives Chromium `revision`. */
function wholeDriver(lib, version, revision) {
  const dir = join(lib, 'node_modules', 'playwright-core');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'playwright-core', version, main: 'index.js' }));
  writeFileSync(join(dir, 'browsers.json'), JSON.stringify({ browsers: [{ name: 'chromium', revision }] }));
  writeFileSync(join(dir, 'index.js'), `module.exports = { chromium: 'of ${version}' };`);
}
const playwrightWith = (home, opts, shared, named) => {
  const kept = process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (named) process.env.PLAYWRIGHT_BROWSERS_PATH = named; else delete process.env.PLAYWRIGHT_BROWSERS_PATH;
  try { return [playwrightFor(home, { SOULS_PICTURES: dirname(shared) }, opts.cwd).chromium, process.env.PLAYWRIGHT_BROWSERS_PATH]; } finally { if (kept === undefined) delete process.env.PLAYWRIGHT_BROWSERS_PATH; else process.env.PLAYWRIGHT_BROWSERS_PATH = kept; }
};

test('#11120: when the pin moves, the pair of the version before goes on drawing; one yes brings the new pair, and nothing is asked again', async () => {
  const { home, shared, opts } = computer(null), before = join(dirname(shared), '1.9.0');
  wholeDriver(before, '1.9.0', '900');
  wholeBrowser(join(before, 'browsers'), 'chromium_headless_shell-900');
  const was = state(home, opts);
  assert.deepEqual([was.driver, was.browser, was.ready], ['found', 'chromium', true]);
  assert.ok(was.next.startsWith('Pictures are set up. A newer helper is pinned') && was.next.includes(askBrowser('win32')) && was.next.endsWith('recordings setup --yes --browser.'), was.next);
  assert.deepEqual(playwrightWith(home, opts, shared), ['of 1.9.0', join(before, 'browsers')]);
  // The helper alone, as `--yes` without `--browser` brings it: the pair before still draws, and only the browser is asked for.
  wholeDriver(shared, PIN.version, PIN.chromium);
  assert.equal(ownLibs(home, opts)[0], before);
  assert.match(state(home, opts).next, /A newer helper is pinned: ask your owner "Pictures need their own browser/);
  const r = await setupCommand(home, ['--yes', '--browser'], { ...opts, get: () => assert.fail('the helper again'), run: () => { wholeBrowser(join(shared, 'browsers')); return { status: 0 }; } });
  assert.deepEqual([r.ok, r.installed, r.next], [true, [{ browser: 'chromium' }], 'Pictures are set up.']);
  assert.deepEqual(playwrightWith(home, opts, shared), [`of ${PIN.version}`, join(shared, 'browsers')]);
  assert.ok(existsSync(join(before, 'browsers', 'chromium_headless_shell-900')), 'the one before is left: another world may use it');
});

test('#11120: a person\'s own Playwright that does not say which browser it drives keeps the folder the environment names', () => {
  const { home, shared, opts } = computer(null), dir = join(opts.cwd, 'node_modules', 'playwright'), named = join(opts.cwd, 'their-browsers');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'playwright', version: '1.50.0', main: 'index.js' }));
  writeFileSync(join(dir, 'index.js'), "module.exports = { chromium: 'theirs' };");
  wholeBrowser(join(shared, 'browsers'));
  assert.deepEqual(playwrightWith(home, opts, shared, named), ['theirs', named]);
});

test('#11120: a load that broke off is not counted as a browser, and the same command loads it again', async () => {
  const { home, shared, opts } = computer(null), archive = driverOf(PIN.version), pin = pinOf(archive, PIN.version), { get } = registry(archive);
  const half = () => { mkdirSync(join(shared, 'browsers', `chromium_headless_shell-${PIN.chromium}`), { recursive: true }); return { status: null, signal: 'SIGTERM' }; };
  const broke = await setupCommand(home, ['--yes', '--browser'], { ...opts, get, pin, run: half });
  assert.deepEqual([broke.ok, broke.code, broke.browser, broke.ready], [false, 'browser-fetch', 'none', false]);
  assert.match(broke.next, /Pictures need their own browser \(about 135 MB/, 'the helper is there: only the browser is asked for');
  const whole = await setupCommand(home, ['--yes', '--browser'], { ...opts, get: () => assert.fail('the helper again'), pin, run: () => { wholeBrowser(join(shared, 'browsers')); return { status: 0 }; } });
  assert.deepEqual([whole.ok, whole.ready], [true, true]);
});

test('#11120: two worlds that install the helper at the same moment both end with it whole, and leave nothing beside it', async () => {
  const one = computer('chrome'), { home, shared, opts } = one, archive = driverOf('9.9.9'), pin = pinOf(archive, '9.9.9'), second = another(one, 'second');
  const old = join(shared, 'node_modules', 'playwright-core.part-1-1'), now = join(shared, 'node_modules', 'playwright-core.part-2-2');
  for (const d of [old, now]) mkdirSync(d, { recursive: true });
  utimesSync(old, new Date(Date.now() - 7_200_000), new Date(Date.now() - 7_200_000));
  const both = await Promise.all([home, second].map((h) => setupCommand(h, ['--yes'], { ...opts, pin, get: registry(archive).get })));
  assert.deepEqual(both.map((r) => [r.ok, r.ready]), [[true, true], [true, true]], JSON.stringify(both));
  assert.deepEqual(readdirSync(join(shared, 'node_modules')).sort(), ['playwright-core', 'playwright-core.part-2-2'], 'an unpacking of two hours ago is swept, one of now is another world\'s');
});

test('#11120: where the shared folder cannot be written, both go into the home as before', async () => {
  const { home, opts } = computer(null), archive = driverOf(PIN.version), pin = pinOf(archive, PIN.version), own = join(home, 'bin', 'lib');
  writeFileSync(join(opts.cwd, 'a-file'), '');
  const env = { ...opts.env, SOULS_PICTURES: join(opts.cwd, 'a-file') };
  const r = await setupCommand(home, ['--yes', '--browser'], { ...opts, env, get: registry(archive).get, pin, run: (_c, _a, o) => { wholeBrowser(o.env.PLAYWRIGHT_BROWSERS_PATH); return { status: 0 }; } });
  assert.deepEqual([r.ok, r.ready], [true, true], JSON.stringify(r));
  assert.ok(existsSync(join(own, 'node_modules', 'playwright-core', 'index.js')) && existsSync(join(own, 'browsers')));
  assert.throws(() => installBrowser(another({ opts }, 'x'), { ...opts, env }), { code: 'driver-missing' });
});

test('--yes --browser with a driver found elsewhere (a global one) and no Chrome or Edge: the client\'s own driver first, then its browser', async () => {
  const { home, opts } = computer(null), archive = driverOf('9.9.9'), { asked, get } = registry(archive), runs = [];
  const run = (cmd, args) => { runs.push(args.slice(1)); return { status: 0 }; };
  const r = await setupCommand(home, ['--yes', '--browser'], { ...opts, find: () => ({}), get, pin: pinOf(archive, '9.9.9'), run });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(asked.length, 1, 'one fetch: the pinned driver');
  assert.deepEqual(runs, [['install', 'chromium', '--only-shell', '--no-remove']], 'one run: its browser');
});

test('the download stops past the pinned size; a Chromium of another revision is not counted', async () => {
  const { home, opts } = computer(null), archive = driverOf('9.9.9'), pin = pinOf(archive, '9.9.9');
  const long = Buffer.concat([archive, Buffer.alloc(1 << 20)]);
  let pulled = 0;
  const endless = async () => new Response(new ReadableStream({ pull(c) { pulled++; c.enqueue(new Uint8Array(64 * 1024)); } }), { status: 200 });
  for (const get of [async () => new Response(long, { status: 200 }), endless]) {
    const r = await setupCommand(home, ['--yes'], { ...opts, get, pin });
    assert.deepEqual([r.ok, r.code], [false, 'driver-hash']);
    assert.deepEqual(files(opts.cwd), []);
  }
  assert.ok(pulled < 100, `${pulled} chunks read of an endless answer`);
  wholeBrowser(join(home, 'bin', 'lib', 'browsers'), 'chromium-1000');
  assert.equal(state(home, opts).browser, 'none');
  wholeBrowser(join(home, 'bin', 'lib', 'browsers'));
  assert.equal(state(home, opts).browser, 'chromium');
});
