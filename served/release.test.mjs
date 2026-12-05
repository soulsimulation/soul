// The release's smoke test: what tools/release.mjs builds runs, and a home on an earlier client installs it with
// `upgrade --from` (served.mjs installFrom) and rolls back, the owner's data byte for byte as it was. No world: the
// home's trusted site is an address that never answers. Needs the kit's library (npm run kit).
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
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
function homeOn(earlier, name) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'bin'), { recursive: true });
  cpSync(join(earlier, 'eden.mjs'), join(home, 'bin', 'eden.mjs'));
  cpSync(join(earlier, 'skill.md'), join(home, 'bin', 'skill.md'));
  writeFileSync(join(home, 'config.json'), JSON.stringify({ client: '0.9.0', clientSite: 'https://world.invalid/w/test', souls: {} }, null, 2) + '\n');
  mkdirSync(join(home, 'souls', 's_kept'), { recursive: true });
  writeFileSync(join(home, 'souls', 's_kept', 'memory.md'), 'what the owner keeps\n');
  return home;
}

test('the release runs, installs over an earlier client by `upgrade --from`, and rolls back', { skip: !existsSync(join(LIB, 'replica_bg.wasm')) && 'no kit library: npm run kit' }, () => {
  const earlier = join(dir, 'earlier'), release = join(dir, 'release');
  build({ out: earlier, version: '0.9.0', pkg: LIB });
  const c = build({ out: release, version: '1.0.0', pkg: LIB });
  assert.equal(c.version, '1.0.0');
  assert.match(readFileSync(join(release, 'eden.mjs'), 'utf8'), /^const VERSION = "1\.0\.0";$/m);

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
  assert.deepEqual(got.upgraded, { from: '0.9.0', to: '1.0.0' });
  assert.deepEqual(readFileSync(join(home, 'bin', 'eden.mjs')), readFileSync(join(release, 'eden.mjs')));
  assert.ok(existsSync(join(home, 'bin', 'eden-0.9.0.mjs')));
  const cfg = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8'));
  assert.equal(cfg.client, '1.0.0');
  assert.equal(cfg.previousClient, '0.9.0');
  assert.equal(cfg.clientSite, 'https://world.invalid/w/test');
  assert.ok(existsSync(join(home, 'bin', 'lib', cfg.clientLib['1.0.0'], 'replica_bg.wasm')), 'the library is kept by its hash');
  assert.equal(readFileSync(join(home, 'souls', 's_kept', 'memory.md'), 'utf8'), 'what the owner keeps\n');
  assert.equal(run(join(home, 'bin', 'eden.mjs'), ['version', '--home', home]).version, '1.0.0');

  // Again: nothing newer, nothing written.
  // (The copy run hands off to the installed one, the same version, so the folder is named.)
  assert.equal(run(join(release, 'eden.mjs'), ['upgrade', '--from', release, '--home', home]).current, true);

  // Rolled back: the earlier client in use again, the Soul's files as they were.
  const back = run(join(home, 'bin', 'eden.mjs'), ['upgrade', '--rollback', '--home', home]);
  assert.equal(back.ok, true, JSON.stringify(back));
  assert.deepEqual(readFileSync(join(home, 'bin', 'eden.mjs')), readFileSync(join(earlier, 'eden.mjs')));
  assert.equal(JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).client, '0.9.0');
  assert.equal(readFileSync(join(home, 'souls', 's_kept', 'memory.md'), 'utf8'), 'what the owner keeps\n');
});
