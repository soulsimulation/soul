// soulsimulation#9475: `build.mjs --install` looks at the home first. For a home with no client it says so in one line with
// the next step, and exits 1: before the kit is fetched, with nothing built and nothing written to the home. SOULS_KIT
// names a kit that is not there, and the kit comes before the build: a run that went on would fail on that instead, so
// the one line is also the sign that nothing was built. (The checkout's own `.local` is no sign: another test file that
// runs at the same time builds there.)
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { removeDir } from '../tools/lib/remove.mjs';

const dir = mkdtempSync(join(tmpdir(), 'soul-9475-'));
after(() => removeDir(dir));

const installer = fileURLToPath(new URL('./build.mjs', import.meta.url));
const install = (home) => spawnSync(process.execPath, [installer, '--version', '99.0.1', '--install', home], {
  cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: dir, SOULS_KIT: join(dir, 'no-kit-here') },
});

test('a home with no client is refused in one line, before the kit and the build', () => {
  const missing = join(dir, 'missing', '.souls'), empty = join(dir, 'empty', '.souls'), unpaired = join(dir, 'unpaired', '.souls');
  mkdirSync(empty, { recursive: true });
  mkdirSync(unpaired, { recursive: true });
  writeFileSync(join(unpaired, 'config.json'), '{}\n');
  for (const [home, holds] of [[missing, null], [empty, []], [unpaired, ['config.json']]]) {
    const r = install(home);
    assert.equal(r.status, 1, r.stderr + r.stdout);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /^upgrade\.no-home: this home has no client yet: pair a Soul first, [^\n]+\n$/);
    assert.deepEqual(existsSync(home) ? readdirSync(home) : null, holds, 'nothing was written to the home');
  }
});

test('the folder that holds the home, given for the home, is told which folder is meant', () => {
  const holds = join(dir, 'holds'), home = join(holds, '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ clientSite: 'https://world.example/w/test' }));
  const r = install(holds);
  assert.equal(r.status, 1, r.stderr + r.stdout);
  assert.equal(r.stderr, 'upgrade.no-home: this folder is not the home, the `.souls` folder in it is: give the same path with /.souls at its end\n');
  assert.deepEqual(readdirSync(holds), ['.souls'], 'nothing was written beside the home');
  assert.match(install(home).stderr, /no-kit-here/, 'the path it asks for is taken');
});

test('a home whose config.json cannot be read is refused in one line too', () => {
  const home = join(dir, 'broken', '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), '{');
  const r = install(home);
  assert.equal(r.status, 1, r.stderr + r.stdout);
  assert.match(r.stderr, /^home-unreadable: [^\n]+\n$/);
});

test('a home that has a client goes on to the kit', () => {
  const home = join(dir, 'paired', '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ clientSite: 'https://world.example/w/test' }));
  const r = install(home);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /no-kit-here/, 'stopped by the missing kit, not by the home');
});
