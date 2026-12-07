// souls#6435: the client holds itself to its world's floor. A stand-in world (`/v1/config` and the files a built
// client is served as, served/build.mjs) gives `soulClient.minVersion`, `supported` and `world` as souls#6398 does; the
// thin command reads the floor from the kept check, upgrades itself once and runs the command in the new client.

import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from '../../served/build.mjs';
import { KIT_PROTOCOL, keptStanding, servedIsNewer, standingOf, upgradeBundle, versionReport, windowOf } from './served.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const CLI = join(here, '../cli/souls.mjs');
const dir = mkdtempSync(join(tmpdir(), 'floor-'));
const built = {};
// Each world: its prefix → what its /v1/config says, and the folder its files come from (null: none served).
const worlds = {};
let server, origin;

before(async () => {
  const pkg = join(dir, 'pkg');
  mkdirSync(pkg, { recursive: true });
  writeFileSync(join(pkg, 'replica.js'), 'export function initSync() {}\n');
  writeFileSync(join(pkg, 'replica_bg.wasm'), Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]));
  for (const v of ['0.2.0', '0.3.0', '0.4.0']) built[v] = { out: join(dir, `served-${v}`), c: build({ out: join(dir, `served-${v}`), version: v, pkg }) };
  server = createServer((req, res) => {
    const [, w, ...rest] = req.url.split('?')[0].split('/'), world = worlds[w], path = rest.join('/');
    if (!world) return res.writeHead(404).end();
    if (path === 'v1/config') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ soulClient: { ...built[world.version].c, minVersion: world.floor, supported: world.supported ?? [world.version] }, ...(world.world ? { world: world.world } : {}) }));
    }
    const file = world.files === false ? null : join(built[world.version].out, path);
    if (!file || !/^[\w.-]+$/.test(path) || !existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200).end(readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server?.closeAllConnections?.(); server?.close(); rmSync(dir, { recursive: true, force: true }); });

/** A home on client `client` of the soul line (an installed file that never runs here), paired in `names`' worlds. */
function homeOn(name, client, names) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'bin'), { recursive: true });
  writeFileSync(join(home, 'bin', 'eden.mjs'), `const VERSION = "${client}";\nconst LINE = "soul";\nconst FILES = {};\n`);
  writeFileSync(join(home, 'config.json'), JSON.stringify({ client, clientSite: `${origin}/${names[0]}`,
    worlds: Object.fromEntries(names.map((n) => [n, { url: `${origin}/${n}` }])) }));
  return home;
}

/** The thin command from this tree, as an agent runs it: exit code and its last JSON line. */
function soul(home, ...args) {
  return new Promise((ok) => {
    const p = spawn(process.execPath, [CLI, ...args], { cwd: dirname(home), env: { PATH: process.env.PATH, SOULS_HOME: home }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => {
      let last = null;
      try { last = JSON.parse(out.trim().split('\n').at(-1)); } catch { /* text */ }
      ok({ code, out, err, last });
    });
  });
}

test('the kit protocol this client names is its kit\'s (kit/kit.json)', () => {
  assert.equal(KIT_PROTOCOL, JSON.parse(readFileSync(join(here, '../../kit/kit.json'), 'utf8')).protocol);
});

test('A2: each of the four standings, with what to do', (t) => {
  const cases = {
    current: { have: '0.3.0', haveLine: 'soul', soulClient: { version: '0.3.0', minVersion: '0.2.0' }, world: { protocol: KIT_PROTOCOL } },
    behind: { have: '0.3.0', haveLine: 'soul', soulClient: { version: '0.4.0', minVersion: '0.2.0' }, world: { protocol: KIT_PROTOCOL } },
    'too-old': { have: '0.1.0', haveLine: 'soul', soulClient: { version: '0.4.0', minVersion: '0.2.0' }, world: { protocol: KIT_PROTOCOL } },
    'newer-than-this-world': { have: '0.5.0', haveLine: 'soul', soulClient: { version: '0.4.0', minVersion: '0.2.0' }, world: { protocol: KIT_PROTOCOL - 1 } },
  };
  for (const [want, facts] of Object.entries(cases)) {
    const s = standingOf(facts);
    t.diagnostic(`${s.standing}: ${s.say}`);
    assert.equal(s.standing, want);
    assert.ok(s.say.length > 20 && s.say.length < 200, s.say);
  }
  assert.match(standingOf(cases.behind).say, /0\.4\.0.*upgrade/);
  assert.match(standingOf(cases['too-old']).say, /0\.1\.0.*0\.2\.0.*upgrade/);
  // A fact the world does not give is never a reason: no floor, no protocol.
  assert.equal(standingOf({ ...cases['too-old'], soulClient: { version: '0.4.0' } }).standing, 'behind');
  assert.equal(standingOf({ ...cases['newer-than-this-world'], world: null }).standing, 'current');
  assert.equal(standingOf({ have: '0.1.0', haveLine: 'soul' }).standing, 'unknown');
  // One number line: an installed client that names no line is under any floor there is.
  assert.equal(standingOf({ ...cases.current, haveLine: null, have: '0.155.0' }).standing, 'too-old');
  assert.equal(standingOf({ ...cases.current, haveLine: undefined }).standing, 'current', 'nothing installed: by number');
});

test('A3: servedIsNewer takes three arguments; the line rules are gone from src', () => {
  assert.equal(servedIsNewer.length, 3);
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : /\.mjs$/.test(e.name) ? [join(d, e.name)] : []));
  const said = walk(join(here, '..')).filter((f) => /onOldLine|lineOfHome/.test(readFileSync(f, 'utf8')) && f !== fileURLToPath(import.meta.url));
  assert.deepEqual(said, []);
});

test('A1: under the floor the next command upgrades, then runs in the new client; a failed upgrade is refused', async () => {
  worlds.a1 = { version: '0.2.0', floor: '0.2.0', world: { release: '0.159.0', protocol: KIT_PROTOCOL, kit: '2.2' } };
  const home = homeOn('a1', '0.1.0', ['a1']);
  const v = await soul(home, 'version');
  assert.equal(v.last.standing, 'too-old', v.out);
  assert.equal(JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).client, '0.1.0', '`version` runs under the floor');
  const r = await soul(home, 'list');
  assert.equal(r.code, 0, r.out + r.err);
  assert.equal(r.last.ok, true, r.out);
  assert.deepEqual(r.last.clientUpgraded, { from: '0.1.0', to: '0.2.0' }, 'the answer is the new client\'s');
  assert.equal(JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).client, '0.2.0');
  assert.ok(readdirSync(join(home, 'bin', 'client')).some((d) => d.startsWith('0.2.0-')), 'the new client ran');
  // Once: the next command runs here, at the floor.
  const again = await soul(home, 'list');
  assert.equal(again.last.ok, true);
  assert.equal(again.last.clientUpgraded, undefined);

  // The world's files cannot be had: refused, with the floor and the version, and the command to try.
  worlds.a1f = { version: '0.2.0', floor: '0.2.0', files: false };
  const stuck = homeOn('a1f', '0.1.0', ['a1f']);
  await soul(stuck, 'version');
  const no = await soul(stuck, 'list');
  assert.equal(no.code, 1);
  assert.equal(no.last.code, 'client-too-old', no.out);
  assert.equal(no.last.try, 'upgrade');
  assert.match(no.last.detail, /0\.1\.0.*0\.2\.0/);
  assert.equal(JSON.parse(readFileSync(join(stuck, 'config.json'), 'utf8')).client, '0.1.0', 'the home as it was');

  // A5: the five run on any client under any floor.
  for (const cmd of [['version'], ['doctor'], ['help'], ['export'], ['upgrade']]) {
    const x = await soul(stuck, ...cmd);
    assert.notEqual(x.last?.code, 'client-too-old', `${cmd}: ${x.out}`);
  }
});

test('A5: with the world unreachable and no kept check, a command runs as today', async () => {
  const home = homeOn('gone', '0.1.0', ['nowhere']);
  // A port nothing listens on.
  const closed = createServer();
  await new Promise((ok) => closed.listen(0, '127.0.0.1', ok));
  const gone = `http://127.0.0.1:${closed.address().port}/w`;
  await new Promise((ok) => closed.close(ok));
  writeFileSync(join(home, 'config.json'), JSON.stringify({ client: '0.1.0', clientSite: gone, worlds: { w: { url: gone } } }));
  const r = await soul(home, 'list');
  assert.equal(r.last.ok, true, r.out);
  assert.equal(keptStanding(home), null, 'nothing kept');
  // Unreachable now, with nothing heard: the standing is unknown, never too-old.
  await versionReport({ home, within: 300 });
  assert.equal(keptStanding(home).standing, 'unknown');
  assert.equal((await soul(home, 'list')).last.ok, true);
});

test('A4: two worlds, floors 0.2.0 and 0.3.0, recommending 0.4.0 and 0.3.0: the home runs 0.3.0, held by the second', async () => {
  worlds.first = { version: '0.4.0', floor: '0.2.0' };
  worlds.second = { version: '0.3.0', floor: '0.3.0' };
  assert.deepEqual(windowOf([{ site: 'first', served: '0.4.0', minVersion: '0.2.0' }, { site: 'second', served: '0.3.0', minVersion: '0.3.0' }]),
    { served: '0.3.0', from: 'second', floor: '0.3.0', protocol: null, heldBy: 'second' });
  const home = homeOn('two', '0.2.0', ['first', 'second']);
  assert.equal((await soul(home, 'version')).last.standing, 'too-old', 'under the second world\'s floor');
  const r = await soul(home, 'list');
  assert.deepEqual(r.last.clientUpgraded, { from: '0.2.0', to: '0.3.0' }, r.out + r.err);
  const cfg = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8'));
  assert.equal(cfg.client, '0.3.0');
  assert.equal(cfg.clientSite, `${origin}/first`, 'the home\'s trusted site is kept');
  const v = await soul(home, 'version');
  assert.equal(v.last.local, '0.3.0', v.out);
  assert.equal(v.last.latest, '0.3.0');
  assert.equal(v.last.standing, 'current');
  assert.equal(v.last.heldBy, 'second');
  // `upgrade` does not take the first world's 0.4.0 either.
  const u = await upgradeBundle({ home });
  assert.equal(u.current, true, JSON.stringify(u));
  assert.equal(u.heldBy, 'second');
  assert.equal(JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).client, '0.3.0');
});
