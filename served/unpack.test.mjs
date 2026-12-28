// souls#6344: the loader unpacks the client into `.souls/bin/client/<version>-<digest>/` the first time a command runs.
// Commands started together on a home with no unpacked client each unpack, and none removes a whole tree another is
// running from. Through the built soul.mjs, as served/client.test.mjs does: the loader does not run on its own.
import { TEST_HOME } from '../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { build, payloadFiles } from './build.mjs';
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
  // not `exit`: of several that end together, Node may tell one's end before it has read its last words
  let early;
  p.on('exit', () => { early = out.length; });
  p.on('close', (code) => ok({ code, out, err, early }));
});
const clientDir = (cwd) => join(cwd, '.souls', 'bin', 'client');

test('#6344 A2: six commands started together on a home with no unpacked client all run, twenty rounds', async (t) => {
  const failed = [];
  let early = 0;
  for (let round = 0; round < 20; round++) {
    const cwd = join(dir, `round-${round}`);
    mkdirSync(cwd);
    const all = await Promise.all(Array.from({ length: 6 }, () => run(cwd, ['help', 'find'])));
    for (const r of all) {
      if (r.early < r.out.length) early++;
      if (r.code !== 0 || /ERR_MODULE_NOT_FOUND/.test(r.err) || !r.out.startsWith('# help find') || r.out !== all[0].out) failed.push(`round ${round}: exit ${r.code}, ${r.out.length} characters: ${r.err.slice(0, 300)}`);
    }
    // One whole tree, no temporary copy left beside it.
    const left = readdirSync(clientDir(cwd));
    if (left.length !== 1 || !existsSync(join(clientDir(cwd), left[0], '.whole'))) failed.push(`round ${round}: left ${left.join(', ')}`);
  }
  t.diagnostic(`${early} of 120 had ended before all they printed was read`);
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

test('the files are packed in one comment line, and each comes out of it byte for byte, one that holds the end of a comment too', async () => {
  const text = readFileSync(soul, 'utf8');
  assert.match(text, /^const FILES = \(\) => \{ \/\*\{.*\}\*\/ \};\n/m, 'nothing of the files is a program every command reads');
  const cwd = join(dir, 'bytes');
  mkdirSync(cwd);
  assert.equal((await run(cwd, ['help', 'find'])).code, 0);
  const root = join(clientDir(cwd), readdirSync(clientDir(cwd))[0]), files = payloadFiles();
  const source = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.ok(files.some((f) => source(f).includes('*/')));
  assert.deepEqual(files.filter((f) => readFileSync(join(root, f), 'utf8') !== source(f)), []);
});

test('a client replaced on the disk as it starts for the first time unpacks its own files, never the next one\'s under its name', async () => {
  const cwd = join(dir, 'replaced'), bin = join(cwd, '.souls', 'bin'), mine = join(bin, 'eden.mjs'), hook = join(dir, 'replace.mjs');
  mkdirSync(bin, { recursive: true });
  writeFileSync(mine, readFileSync(soul));
  // The file Node has just read is another client's before it runs, as an upgrade beside it makes it.
  writeFileSync(hook, `import { registerHooks } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
registerHooks({ load(url, c, next) { const r = next(url, c); if (url.endsWith('/bin/eden.mjs')) { const f = ${JSON.stringify(mine)}; writeFileSync(f, readFileSync(f, 'utf8').replaceAll('# help find', '# help next')); } return r; } });
`);
  const p = spawn(process.execPath, ['--import', pathToFileURL(hook).href, mine, 'help', 'find'], { cwd, env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: join(cwd, '.souls') }, stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  assert.equal(await new Promise((ok) => p.on('close', ok)), 0);
  assert.match(readFileSync(mine, 'utf8'), /# help next/, 'it was replaced');
  assert.match(out, /^# help find/);
});
