// soulsimulation/soulsimulation#8641: `develop folder`, the rehearsal's folder with its lines written out. A fresh agent's app
// refused the guide's own lines (`R=$(mktemp …)`, `export HOME="$R/home"`, `cd "$R/soul" && git …`), so it built its own
// folder, under the one that held its Soul's home.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test, { after } from 'node:test';
import { reachOf } from '../home/daemons.mjs';
import { folder, homeAbove, SHORT } from './folder.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-folder-test-')), made = [];
after(() => { for (const d of [dir, ...made]) rmSync(d, { recursive: true, force: true }); });
const make = (args, io) => { const r = folder(args, io); made.push(r.folder); return r; };

test('it makes one folder with two in it, a Souls home kept to itself, and nothing else', () => {
  const r = make(['--in', dir]);
  assert.deepEqual(readdirSync(r.folder).sort(), ['home', 'tmp']);
  assert.deepEqual([readdirSync(join(r.folder, 'tmp')), readdirSync(join(r.folder, 'home'))], [[], ['.souls']]);
  // soulsimulation/soulsimulation#10309: `daemons`, `reap` and `doctor` there reach the rehearsal's own clients alone.
  const home = join(r.folder, 'home', '.souls'), row = (h) => ({ pid: 1, home: h });
  assert.deepEqual(readdirSync(home).sort(), ['.gitignore', 'this-home-only']);
  assert.deepEqual(reachOf(home, [row(home), row(join(dir, 'owner', '.souls'))]), { rows: [row(home)], otherHomes: 1 });
  assert.ok(r.lines.filter((l) => / node /.test(l.run) && /souls\.mjs/.test(l.run)).every((l) => l.run.includes(home)), 'the second Soul\'s lines name that home');
  assert.notEqual(make(['--in', dir]).folder, r.folder, 'each call its own');
  // With no place named: `/tmp`, or, where a sandbox refuses that, the temporary folder it gives instead. A test makes nothing in the
  // machine's own /tmp, which is not this run's temporary folder on every computer: its own folder stands for both.
  assert.equal(SHORT, '/tmp');
  const usual = make([], { short: dir, temp: dir }).folder;
  assert.match(basename(usual), /^souls-rehearsal\.\w{6}$/);
  assert.equal(dirname(usual), dir);
});

test('before the first line it says the claim comes first, then whose yes the lines need', () => {
  const r = make(['--in', dir]), keys = Object.keys(r);
  assert.match(r.first, /^the claim, for a change meant for everyone: .*develop guide claim.*A change they keep here needs none$/);
  assert.match(r.yes, /compute yes \(develop, rule 2\)/);
  assert.ok(keys.indexOf('first') < keys.indexOf('yes') && keys.indexOf('yes') < keys.indexOf('lines'), keys.join());
});

test('every line is one plain command an app can read: a real path, nothing computed, one program', { skip: process.platform === 'win32' }, () => {
  const r = make(['--in', dir], { env: {} });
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

test('the second Soul\'s lines carry the owner\'s proxy and its certificate; an address that may hold a login is named, not printed', { skip: process.platform === 'win32' }, () => {
  const at = (env) => make(['--in', dir], { env }), second = (r) => r.lines.filter((l) => /souls\.mjs/.test(l.run)).map((l) => l.run);
  const plain = at({ HTTPS_PROXY: 'http://proxy.example:3128', NO_PROXY: 'localhost,.example', NODE_EXTRA_CA_CERTS: join(dir, 'own ca.pem'), GH_TOKEN: 'secret' });
  assert.equal(second(plain).length, 3); assert.equal(plain.proxy, undefined);
  for (const l of second(plain)) assert.ok(l.includes(` BRAIN_MODE=fake NODE_USE_ENV_PROXY=1 HTTPS_PROXY=http://proxy.example:3128 NO_PROXY=localhost,.example 'NODE_EXTRA_CA_CERTS=${join(dir, 'own ca.pem')}' node `), l);
  for (const l of plain.lines) assert.ok(!/secret/.test(l.run) && (/souls\.mjs/.test(l.run) || !/proxy\.example/.test(l.run)), l.run);
  for (const v of ['http://name:secret@proxy.example:3128', 'name:secret@proxy.example', 'http://proxy.example/?key=secret']) {
    const r = at({ HTTPS_PROXY: v, http_proxy: 'http://proxy.example:3128' });
    assert.ok(!JSON.stringify(r).includes('secret')); assert.match(r.proxy, /name HTTPS_PROXY and do not print it/);
    for (const l of second(r)) assert.ok(l.includes(' HTTPS_PROXY="$HTTPS_PROXY" http_proxy=http://proxy.example:3128 node '), l);
    // Run by a shell that has it, such a line hands it on whole, and nothing else of that shell's.
    const line = second(r)[0], shell = spawnSync('sh', ['-c', `${line.slice(0, line.indexOf(' node '))} env`], { encoding: 'utf8', env: { PATH: process.env.PATH, HTTPS_PROXY: v, GH_TOKEN: 'x' } });
    const got = shell.stdout.split('\n');
    assert.ok(got.includes(`HTTPS_PROXY=${v}`) && got.includes('NODE_USE_ENV_PROXY=1'), shell.stderr); assert.ok(!got.some((l) => l.startsWith('GH_TOKEN')));
  }
  for (const k of ['NO_PROXY', 'no_proxy', 'NODE_USE_ENV_PROXY']) {
    const r = at({ HTTPS_PROXY: 'http://proxy.example:3128', [k]: 'name:secret@proxy.example' });
    assert.ok(!JSON.stringify(r).includes('secret')); assert.ok(r.proxy.includes(`name ${k} and`), r.proxy);
    for (const l of second(r)) assert.ok(l.includes(` ${k}="$${k}"`) && l.includes(' HTTPS_PROXY=http://proxy.example:3128'), l);
  }
  for (const l of second(at({}))) assert.match(l, / BRAIN_MODE=fake node /);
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
