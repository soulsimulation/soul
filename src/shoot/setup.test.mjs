// souls#6569: `recordings setup`. A stand-in registry (a counting `fetch`) serves a small archive built here in the
// registry's form (everything under `package/`); a stand-in Chrome or Edge is an empty file where the driver looks for
// one (Windows' places, under a temporary LOCALAPPDATA, so the test runs the same on every system). No network, no
// browser, no npm.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { playwrightFor } from './recall.mjs';
import { ASK, ASK_BROWSER, PIN, readPackage, setupCommand, state } from './setup.mjs';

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
/** A computer: a temporary home and LOCALAPPDATA, with a stand-in Chrome or Edge where the driver looks for one. */
function computer(browser = null) {
  const root = mkdtempSync(join(tmpdir(), 'setup-')), home = join(root, 'souls'), apps = join(root, 'apps');
  mkdirSync(home, { recursive: true });
  const at = { chrome: ['Google', 'Chrome', 'Application', 'chrome.exe'], edge: ['Microsoft', 'Edge', 'Application', 'msedge.exe'] }[browser];
  if (at) { mkdirSync(join(apps, ...at.slice(0, -1)), { recursive: true }); writeFileSync(join(apps, ...at), ''); }
  return { home, opts: { env: { LOCALAPPDATA: apps }, cwd: root, platform: 'win32', find: () => null } };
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
  assert.match(r.next, /^Pictures need their own browser, about 150 MB/);
  assert.ok(r.next.includes(ASK_BROWSER) && r.next.endsWith('On yes: recordings setup --yes --browser.'), r.next);
  const found = state(none.home, { ...none.opts, find: () => ({}) });
  assert.equal(found.driver, 'found', 'a driver installed elsewhere (a developer\'s own) counts');
});

test('A1: --yes installs the pinned driver into the home\'s bin/lib, package/ taken off; the client then finds it there first', async () => {
  const { home, opts } = computer('chrome'), archive = driverOf('9.9.9'), pin = pinOf(archive, '9.9.9'), { asked, get } = registry(archive);
  const r = await setupCommand(home, ['--yes'], { ...opts, get, pin });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(asked, [pin.url]);
  assert.deepEqual(r.installed, [{ name: 'playwright-core', version: '9.9.9', bytes: archive.length }]);
  const dir = join(home, 'bin', 'lib', 'node_modules', 'playwright-core');
  assert.deepEqual(files(join(home, 'bin')).map((f) => f.slice(dir.length + 1).split('\\').join('/')), ['cli.js', 'index.js', 'lib/server.js', 'package.json']);
  if (process.platform !== 'win32') assert.equal(statSync(join(dir, 'index.js')).mode & 0o777, 0o755);
  assert.deepEqual([r.driver, r.browser], ['found', 'chrome']);
  assert.deepEqual(playwrightFor(home, {}, opts.cwd), { chromium: 'stand-in 9.9.9' }, 'the home\'s bin/lib is looked in first');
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
    assert.equal(existsSync(join(home, 'bin')), false, 'bin/lib holds nothing new');
  }
});

test('an archive with a path that climbs out, an absolute path or a link is refused before anything is written', async () => {
  const good = ['package/package.json', JSON.stringify({ name: 'playwright-core', version: '1.0.0' })];
  for (const evil of [['package/../escape.js', 'x'], ['package/lib/../../escape.js', 'x'], ['/etc/escape', 'x'], ['package/C:/escape', 'x'], ['package\\..\\escape.js', 'x'], ['package/link', '', '2'], ['other/index.js', 'x']]) {
    const { home, opts } = computer('chrome'), archive = tgz([good, evil]);
    assert.throws(() => readPackage(archive), { code: 'driver-archive' }, evil[0]);
    const r = await setupCommand(home, ['--yes'], { ...opts, get: registry(archive).get, pin: pinOf(archive, '1.0.0') });
    assert.deepEqual([r.ok, r.code], [false, 'driver-archive'], evil[0]);
    assert.equal(existsSync(join(home, 'bin')), false, evil[0]);
    assert.equal(existsSync(join(dirname(home), 'escape.js')), false, evil[0]);
  }
});

test('--browser: refused where Chrome is; with no browser, the installed driver fetches its own into bin/lib/browsers', async () => {
  const chrome = computer('chrome');
  await assert.rejects(setupCommand(chrome.home, ['--browser'], chrome.opts), { code: 'usage' });
  const no = await setupCommand(chrome.home, ['--yes', '--browser'], { ...chrome.opts, get: registry(driverOf('1.0.0')).get });
  assert.deepEqual([no.ok, no.code], [false, 'browser-not-needed']);
  assert.equal(existsSync(join(chrome.home, 'bin')), false);
  const { home, opts } = computer(null), archive = driverOf('9.9.9'), runs = [];
  const run = (cmd, args, o) => { runs.push({ cmd, args, at: o.env.PLAYWRIGHT_BROWSERS_PATH }); mkdirSync(join(home, 'bin', 'lib', 'browsers', `chromium-${PIN.chromium}`), { recursive: true }); return { status: 0 }; };
  const r = await setupCommand(home, ['--yes', '--browser'], { ...opts, get: registry(archive).get, pin: pinOf(archive, '9.9.9'), run });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(runs, [{ cmd: process.execPath, args: [join(home, 'bin', 'lib', 'node_modules', 'playwright-core', 'cli.js'), 'install', 'chromium'], at: join(home, 'bin', 'lib', 'browsers') }]);
  assert.deepEqual([r.driver, r.browser, r.ready], ['found', 'chromium', true]);
});

test('--yes --browser with a driver found elsewhere (a global one) and no Chrome or Edge: the home\'s own driver first, then its browser', async () => {
  const { home, opts } = computer(null), archive = driverOf('9.9.9'), { asked, get } = registry(archive), runs = [];
  const run = (cmd, args) => { runs.push(args.slice(1)); return { status: 0 }; };
  const r = await setupCommand(home, ['--yes', '--browser'], { ...opts, find: () => ({}), get, pin: pinOf(archive, '9.9.9'), run });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(asked.length, 1, 'one fetch: the pinned driver');
  assert.deepEqual(runs, [['install', 'chromium']], 'one run: its browser');
});

test('the download stops past the pinned size; a Chromium of another revision is not counted', async () => {
  const { home, opts } = computer(null), archive = driverOf('9.9.9'), pin = pinOf(archive, '9.9.9');
  const long = Buffer.concat([archive, Buffer.alloc(1 << 20)]);
  let pulled = 0;
  const endless = async () => new Response(new ReadableStream({ pull(c) { pulled++; c.enqueue(new Uint8Array(64 * 1024)); } }), { status: 200 });
  for (const get of [async () => new Response(long, { status: 200 }), endless]) {
    const r = await setupCommand(home, ['--yes'], { ...opts, get, pin });
    assert.deepEqual([r.ok, r.code], [false, 'driver-hash']);
    assert.equal(existsSync(join(home, 'bin')), false);
  }
  assert.ok(pulled < 100, `${pulled} chunks read of an endless answer`);
  mkdirSync(join(home, 'bin', 'lib', 'browsers', 'chromium-1000'), { recursive: true });
  assert.equal(state(home, opts).browser, 'none');
  mkdirSync(join(home, 'bin', 'lib', 'browsers', `chromium_headless_shell-${PIN.chromium}`), { recursive: true });
  assert.equal(state(home, opts).browser, 'chromium');
});
