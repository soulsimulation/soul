// soulsimulation/soulsimulation#8449: the kit's world programs for this machine. The pin may name a tarball of
// `bin/<platform>/` for a machine the kit itself has none for; where there is none, the fetch and the test runner say so.

import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { HOST, hostPrograms, noProgramsWhy, unpackPrograms } from './kit.mjs';

test('the pin names programs for a machine by its platform, or none', () => {
  const p = { version: '2.44', programs: { 'darwin-arm64': { url: 'https://example.invalid/k.tar.gz', sha256: 'ab' } } };
  assert.deepEqual(hostPrograms(p, 'darwin-arm64'), p.programs['darwin-arm64']);
  assert.equal(hostPrograms(p, 'win32-x64'), null);
  assert.equal(hostPrograms({ version: '2.44' }, 'darwin-arm64'), null);
  assert.equal(hostPrograms({ programs: { 'darwin-arm64': { url: 'u' } } }, 'darwin-arm64'), null, 'a pin with no hash names nothing');
});

test('a kit with no programs for this machine says so plainly, naming the ones it has', () => {
  const kit = { version: '2.44', platforms: ['linux-x64'] };
  assert.equal(noProgramsWhy(kit, { host: 'darwin-arm64', has: true }), null);
  // (the programs' variables are not spelled here: a test file that names them is taken for one that starts a world)
  assert.match(noProgramsWhy(kit, { host: 'darwin-arm64', has: false }),
    /^kit 2\.44 has no world programs for darwin-arm64, this machine \(it has them for linux-x64\); [A-Z, ]+ and [A-Z]+ naming a build for darwin-arm64 run them$/);
  assert.equal(noProgramsWhy(null, { has: false }), 'no kit is fetched (npm run kit)');
});

test('a programs tarball unpacks into the kit\'s bin/<platform>, and one for another machine is refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kit-programs-')), src = join(dir, 'src'), kit = join(dir, 'kit');
  mkdirSync(join(src, 'bin', HOST), { recursive: true });
  mkdirSync(kit);
  writeFileSync(join(src, 'bin', HOST, 'worldd'), '#!/bin/sh\n');
  const tarball = join(dir, 'programs.tar.gz');
  assert.equal(spawnSync('tar', ['-czf', tarball, '-C', src, 'bin']).status, 0);
  unpackPrograms(tarball, { into: kit });
  assert.ok(existsSync(join(kit, 'bin', HOST, 'worldd')));
  assert.throws(() => unpackPrograms(tarball, { into: kit, host: 'plan9-mips' }), /holds no bin\/plan9-mips\//);
});
