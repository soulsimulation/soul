// soulsimulation/soulsimulation#8641: `develop folder`, the rehearsal's folder with its lines written out. A fresh agent's app
// refused the guide's own lines (`R=$(mktemp …)`, `export HOME="$R/home"`, `cd "$R/soul" && git …`), so it built its own
// folder, under the one that held its Soul's home.
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test, { after } from 'node:test';
import { folder, homeAbove } from './folder.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-folder-test-')), made = [];
after(() => { for (const d of [dir, ...made]) rmSync(d, { recursive: true, force: true }); });
const make = (args, io) => { const r = folder(args, io); made.push(r.folder); return r; };

test('it makes one folder with two empty ones in it, and nothing else', () => {
  const r = make(['--in', dir]);
  assert.deepEqual(readdirSync(r.folder).sort(), ['home', 'tmp']);
  for (const d of ['home', 'tmp']) assert.deepEqual(readdirSync(join(r.folder, d)), []);
  assert.notEqual(make(['--in', dir]).folder, r.folder, 'each call its own');
  // With no place named: `/tmp`, or, where a sandbox refuses that, the temporary folder it gives instead.
  const usual = make([]).folder, places = process.platform === 'win32' ? [tmpdir()] : ['/tmp', tmpdir()];
  assert.match(basename(usual), /^souls-rehearsal\.\w{6}$/);
  assert.ok(places.includes(dirname(usual)), `${usual} is in ${places.join(' or ')}`);
});

test('every line is one plain command an app can read: a real path, nothing computed, one program', { skip: process.platform === 'win32' }, () => {
  const r = make(['--in', dir]);
  for (const { what, run } of r.lines) {
    assert.ok(!/[$`;&|"\n]|\bcd\b|\bexport\b/.test(run), `${what}: ${run}`);
    assert.match(run, /^(?:git|npm|node|env|rm) /, what);
    assert.ok(run.includes(r.folder), `${what} names the folder`);
  }
  // Behind a proxy Node's own download needs its switch; no address or password of the proxy is printed.
  const kit = (env) => make(['--in', dir], { env }).lines.find((l) => l.what === 'the world kit').run;
  assert.match(kit({ https_proxy: 'http://name:secret@proxy' }), /^env NODE_USE_ENV_PROXY=1 node /);
  assert.ok(!/secret/.test(kit({ https_proxy: 'http://name:secret@proxy' })) && /^node /.test(kit({})));
  const odd = join(dir, 'a b\'s'); mkdirSync(odd);
  assert.ok(make(['--in', odd]).lines[0].run.includes(`'${join(odd, 'souls-rehearsal.').replaceAll('\'', '\'\\\'\'')}`), 'a space or a quote in the path is quoted');
});

test('where /tmp cannot be used, the temporary folder the app gives its commands is', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, () => {
  const shut = join(dir, 'shut'); mkdirSync(shut); chmodSync(shut, 0o500);
  assert.throws(() => folder(['--in', shut]), (e) => e.code === 'develop-folder-place' && /cannot be written here \(EACCES\)/.test(e.message));
  // The order, without shutting the machine's own /tmp: another folder stands for it (`short`).
  const open = join(dir, 'open'), given = join(dir, 'given'); mkdirSync(open); mkdirSync(given);
  const at = (short, temp) => dirname(make([], { short, temp }).folder);
  assert.equal(at(open, given), open, 'the first where it can be used');
  assert.equal(at(shut, given), given, 'one that cannot be written');
  assert.equal(at(join(dir, 'none'), given), given, 'one that is not there');
  assert.throws(() => folder([], { short: shut, temp: join(dir, 'none') }), (e) => e.code === 'develop-folder-place' && e.message.includes(`${shut} cannot be written here (EACCES); ${join(dir, 'none')} is not a folder`));
});

test('a place under a folder that holds a Souls home is refused, with that home and where to go; nothing is made', () => {
  const chat = join(dir, 'chat'), below = join(chat, 'work', 'deep');
  mkdirSync(join(chat, '.souls'), { recursive: true }); mkdirSync(below, { recursive: true });
  for (const at of [chat, below]) assert.throws(() => folder(['--in', at]), (e) => e.code === 'develop-folder-place' && e.message.includes(join(realpathSync.native(chat), '.souls')) && /without --in it is made in/.test(e.message));
  assert.deepEqual(readdirSync(below), []);
  assert.equal(homeAbove(below), join(realpathSync.native(chat), '.souls'));
  assert.equal(homeAbove(below, realpathSync.native(chat)), null, 'the person\'s own folder, where it is said not to count');
  assert.throws(() => folder(['--in', join(dir, 'nowhere')]), { code: 'develop-folder-place' });
  for (const bad of [['--in'], ['here'], ['--in', dir, 'x']]) assert.throws(() => folder(bad), { code: 'develop-usage' });
  assert.ok(!existsSync(join(dir, 'nowhere')));
});
