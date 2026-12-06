// The release's smoke test: what tools/release.mjs builds runs, and a home on an earlier client installs it with
// `upgrade --from` (served.mjs installFrom) and rolls back, the owner's data byte for byte as it was. No world: the
// home's trusted site is an address that never answers. Needs the kit's library (npm run kit).
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from './build.mjs';

const LIB = process.env.SOULS_REPLICA_PKG ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'kit', 'lib');
const dir = mkdtempSync(join(tmpdir(), 'soul-release-'));
after(() => rmSync(dir, { recursive: true, force: true }));   // this test's own temporary folder

const json = (r) => { try { return JSON.parse(r.stdout.trim().split('\n').at(-1)); } catch { return { raw: r.stdout + r.stderr }; } };
const run = (file, args, cwd = dir) => json(spawnSync(process.execPath, [file, ...args], {
  cwd, encoding: 'utf8', timeout: 60_000, env: { PATH: process.env.PATH, HOME: dir, BRAIN_MODE: 'fake' },
}));

/** A home on `earlier`: paired (it has a trusted site), with one Soul's files the owner keeps. */
function homeOn(earlier, name, client = '0.155.0') {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'bin'), { recursive: true });
  cpSync(join(earlier, 'eden.mjs'), join(home, 'bin', 'eden.mjs'));
  cpSync(join(earlier, 'skill.md'), join(home, 'bin', 'skill.md'));
  writeFileSync(join(home, 'config.json'), JSON.stringify({ client, clientSite: 'https://world.invalid/w/test', souls: {} }, null, 2) + '\n');
  mkdirSync(join(home, 'souls', 's_kept'), { recursive: true });
  writeFileSync(join(home, 'souls', 's_kept', 'memory.md'), 'what the owner keeps\n');
  return home;
}

test('the release runs, installs over an earlier client by `upgrade --from`, and rolls back', { skip: !existsSync(join(LIB, 'replica_bg.wasm')) && 'no kit library: npm run kit' }, () => {
  // 5 Dec: the earlier client is a souls-tree build (0.155.0, no line); the release is on the soul line at a lower number.
  const earlier = join(dir, 'earlier'), release = join(dir, 'release');
  build({ out: earlier, version: '0.155.0', pkg: LIB, line: null });
  const c = build({ out: release, version: '0.1.0', pkg: LIB });
  assert.equal(c.version, '0.1.0');
  assert.equal(c.line, 'soul');
  assert.match(readFileSync(join(release, 'eden.mjs'), 'utf8'), /^const VERSION = "0\.1\.0";$/m);
  assert.match(readFileSync(join(release, 'eden.mjs'), 'utf8'), /^const LINE = "soul";$/m);
  assert.doesNotMatch(readFileSync(join(earlier, 'eden.mjs'), 'utf8'), /^const LINE = "/m);
  // K37 (#6088): the client is soul.mjs, and eden.mjs, its first name, is the same bytes; each has its own check line.
  const bytes = readFileSync(join(release, 'soul.mjs')), hex = createHash('sha256').update(bytes).digest('hex');
  assert.deepEqual(readFileSync(join(release, 'eden.mjs')), bytes);
  assert.equal(c.sha256, hex);
  for (const n of ['soul.mjs', 'eden.mjs']) assert.equal(readFileSync(join(release, `${n}.sha256`), 'utf8'), `${hex}  ${n}\n`);

  // The bundle runs on its own: a new folder, `help`.
  const fresh = join(dir, 'fresh');
  mkdirSync(fresh);
  const help = spawnSync(process.execPath, [join(release, 'eden.mjs'), 'help'], { cwd: fresh, encoding: 'utf8', timeout: 60_000, env: { PATH: process.env.PATH, HOME: dir } });
  assert.equal(help.status, 0, help.stdout + help.stderr);
  assert.ok(help.stdout.length > 100, 'help prints its page');

  // A changed byte is refused before anything is written.
  const home = homeOn(earlier, 'owner');
  const before = readFileSync(join(home, 'config.json'));
  const bad = join(dir, 'bad');
  cpSync(release, bad, { recursive: true });
  writeFileSync(join(bad, 'skill.md'), readFileSync(join(bad, 'skill.md'), 'utf8').replace('souls', 'Souls'));
  const refused = run(join(bad, 'eden.mjs'), ['upgrade', '--from', '--home', home]);
  assert.equal(refused.ok, false, JSON.stringify(refused));
  assert.equal(refused.code, 'upgrade.mismatch');
  assert.deepEqual(readFileSync(join(home, 'config.json')), before);
  assert.deepEqual(readFileSync(join(home, 'bin', 'eden.mjs')), readFileSync(join(earlier, 'eden.mjs')));

  // Installed: the release is the home's client, the earlier one kept back, the site and the Soul's files untouched.
  const got = run(join(release, 'eden.mjs'), ['upgrade', '--from', '--home', home]);
  assert.equal(got.ok, true, JSON.stringify(got));
  assert.deepEqual(got.upgraded, { from: '0.155.0', to: '0.1.0' });
  assert.deepEqual(readFileSync(join(home, 'bin', 'eden.mjs')), readFileSync(join(release, 'eden.mjs')));
  assert.ok(existsSync(join(home, 'bin', 'eden-0.155.0.mjs')));
  const cfg = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8'));
  assert.equal(cfg.client, '0.1.0');
  assert.equal(cfg.previousClient, '0.155.0');
  assert.equal(cfg.clientSite, 'https://world.invalid/w/test');
  assert.ok(existsSync(join(home, 'bin', 'lib', cfg.clientLib['0.1.0'], 'replica_bg.wasm')), 'the library is kept by its hash');
  assert.equal(readFileSync(join(home, 'souls', 's_kept', 'memory.md'), 'utf8'), 'what the owner keeps\n');
  assert.equal(run(join(home, 'bin', 'eden.mjs'), ['version', '--home', home]).version, '0.1.0');

  // Again: the client in use, nothing written.
  assert.equal(run(join(release, 'eden.mjs'), ['upgrade', '--from', release, '--home', home]).current, true);

  // Rolled back: the earlier client in use again, the Soul's files as they were.
  const back = run(join(home, 'bin', 'eden.mjs'), ['upgrade', '--rollback', '--home', home]);
  assert.equal(back.ok, true, JSON.stringify(back));
  assert.deepEqual(readFileSync(join(home, 'bin', 'eden.mjs')), readFileSync(join(earlier, 'eden.mjs')));
  assert.equal(JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).client, '0.155.0');
  assert.equal(readFileSync(join(home, 'souls', 's_kept', 'memory.md'), 'utf8'), 'what the owner keeps\n');

  // A home on a client with a higher number (1.0.0, before the soul line had a name) takes the release named too.
  const high = join(dir, 'high');
  build({ out: high, version: '1.0.0', pkg: LIB, line: null });
  const highHome = homeOn(high, 'high-owner', '1.0.0');
  const down = run(join(release, 'eden.mjs'), ['upgrade', '--from', release, '--home', highHome]);
  assert.equal(down.ok, true, JSON.stringify(down));
  assert.deepEqual(down.upgraded, { from: '1.0.0', to: '0.1.0' });
  assert.equal(run(join(highHome, 'bin', 'eden.mjs'), ['version', '--home', highHome]).version, '0.1.0');
  assert.equal(run(join(highHome, 'bin', 'eden.mjs'), ['upgrade', '--rollback', '--home', highHome]).ok, true);
  assert.equal(JSON.parse(readFileSync(join(highHome, 'config.json'), 'utf8')).client, '1.0.0');
});
