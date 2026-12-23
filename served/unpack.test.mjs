// souls#6344: the loader unpacks the client into `.souls/bin/client/<version>-<digest>/` the first time a command runs.
// Commands started together on a home with no unpacked client each unpack, and none removes a whole tree another is
// running from. Through the built soul.mjs, as served/client.test.mjs does: the loader does not run on its own.
import { TEST_HOME } from '../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { build } from './build.mjs';
import { removeDir } from '../tools/lib/remove.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-unpack-'));
let soul;
before(() => { build({ out: join(dir, 'served'), version: '2.5.0' }); soul = join(dir, 'served', 'soul.mjs'); });
after(() => removeDir(dir));

const run = (cwd, words) => new Promise((ok) => {
  const p = spawn(process.execPath, [soul, ...words], { cwd, env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: join(cwd, '.souls') }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { err += d; });
  p.on('exit', (code) => ok({ code, out, err }));
});
const clientDir = (cwd) => join(cwd, '.souls', 'bin', 'client');

test('#6344 A2: six commands started together on a home with no unpacked client all run, twenty rounds', async () => {
  const failed = [];
  for (let round = 0; round < 20; round++) {
    const cwd = join(dir, `round-${round}`);
    mkdirSync(cwd);
    const all = await Promise.all(Array.from({ length: 6 }, () => run(cwd, ['help', 'find'])));
    for (const r of all) {
      if (r.code !== 0 || /ERR_MODULE_NOT_FOUND/.test(r.err) || !r.out.startsWith('# help find')) failed.push(`round ${round}: exit ${r.code}: ${r.err.slice(0, 300)}`);
    }
    // One whole tree, no temporary copy left beside it.
    const left = readdirSync(clientDir(cwd));
    if (left.length !== 1 || !existsSync(join(clientDir(cwd), left[0], '.whole'))) failed.push(`round ${round}: left ${left.join(', ')}`);
  }
  assert.deepEqual(failed, [], `${failed.length} of 120 failed`);
});

test('#6344 A3: a client folder without its .whole marker (made by hand) is replaced and the command runs', async () => {
  const cwd = join(dir, 'damaged');
  mkdirSync(cwd);
  assert.equal((await run(cwd, ['help', 'find'])).code, 0);
  const [name] = readdirSync(clientDir(cwd));
  const root = join(clientDir(cwd), name);
  rmSync(join(root, '.whole'));
  rmSync(join(root, 'src'), { recursive: true, force: true });
  writeFileSync(join(root, 'left-by-hand'), '');
  const r = await run(cwd, ['help', 'find']);
  assert.equal(r.code, 0, r.err);
  assert.ok(existsSync(join(root, '.whole')), 'the new tree is whole');
  assert.ok(!existsSync(join(root, 'left-by-hand')), 'the damaged tree is gone');
  assert.deepEqual(readdirSync(clientDir(cwd)), [name], 'nothing moved aside is left');
});
