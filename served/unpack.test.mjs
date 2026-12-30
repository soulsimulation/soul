// souls#6344: the loader unpacks the client into `.souls/bin/client/<version>-<digest>/` the first time a command runs.
// Commands started together on a home with no unpacked client each unpack, and none removes a whole tree another is
// running from. Through the built soul.mjs, as served/client.test.mjs does: the loader does not run on its own.
import { TEST_HOME } from '../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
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

const run = (cwd, words, file = soul) => new Promise((ok) => {
  const p = spawn(process.execPath, [file, ...words], { cwd, env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: join(cwd, '.souls') }, stdio: ['ignore', 'pipe', 'pipe'] });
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

// soulsimulation#11473: what a command's start costs
test('a command runs the modules its own file carries, each byte for byte, whatever stands in the unpacked folder', async () => {
  const cwd = join(dir, 'own');
  mkdirSync(cwd);
  const first = await run(cwd, ['help', 'find']);
  assert.equal(first.code, 0, first.err);
  const root = join(clientDir(cwd), readdirSync(clientDir(cwd))[0]);
  const text = readFileSync(soul, 'utf8'), from = text.indexOf('/*', text.indexOf('const FILES = ')) + 2;
  const at = JSON.parse(/^const AT = (.*);$/m.exec(text)[1]);
  const modules = payloadFiles().filter((f) => /\.m?js$/.test(f));
  assert.deepEqual(modules.filter((f) => JSON.parse(text.slice(from + at[f][0], from + at[f][0] + at[f][1])) !== readFileSync(join(root, f), 'utf8')), []);
  for (const f of ['src/cli/help-text.mjs', 'src/home/home.mjs']) writeFileSync(join(root, f), "throw new Error('changed by hand');\n");
  const again = await run(cwd, ['help', 'find']);
  assert.equal(again.out, first.out, again.err);
});

const filesIn = (d) => readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));

test('what Node made of the modules stands in their version\'s folder and nowhere else, open to its owner alone', { skip: process.platform === 'win32' && 'no modes on Windows' }, async () => {
  const cwd = join(dir, 'compiled');
  mkdirSync(cwd);
  const mask = process.umask(0); // a shell that hides nothing by itself
  try { assert.equal((await run(cwd, ['help', 'find'])).code, 0); } finally { process.umask(mask); }
  const home = join(cwd, '.souls'), name = readdirSync(clientDir(cwd))[0], root = join(clientDir(cwd), name);
  assert.ok(filesIn(join(root, '.compiled')).length > 50);
  assert.deepEqual([readdirSync(home).sort(), readdirSync(join(home, 'bin')), readdirSync(clientDir(cwd))], [['.gitignore', 'bin'], ['client'], [name]]);
  for (const d of [root, join(root, '.compiled')]) assert.equal((statSync(d).mode & 0o777).toString(8), '700', d);
});

test('a compiled form that is broken, cut off, another module\'s or another Node\'s, or that cannot be kept, never stops a command', async () => {
  const cwd = join(dir, 'spoilt');
  mkdirSync(cwd);
  const first = await run(cwd, ['help', 'find']);
  const root = join(clientDir(cwd), readdirSync(clientDir(cwd))[0]), kept = join(root, '.compiled'), files = filesIn(kept), good = files.map((f) => readFileSync(f));
  assert.ok(files.length > 50, `${files.length} kept`);
  const spoil = {
    broken: () => files.forEach((f, i) => writeFileSync(f, Buffer.from(good[i]).fill(7, good[i].length >> 1))),
    'cut off': () => files.forEach((f, i) => writeFileSync(f, good[i].subarray(0, good[i].length >> 1))),
    empty: () => files.forEach((f) => writeFileSync(f, '')),
    'another module\'s': () => files.forEach((f, i) => writeFileSync(f, good[(i + 1) % good.length])),
    'another Node\'s': () => { const [node] = readdirSync(kept); renameSync(join(kept, node), join(kept, 'v22.18.0-another')); },
    'a file in its place': () => { rmSync(kept, { recursive: true }); writeFileSync(kept, ''); },
    ...(process.platform === 'win32' ? {} : { 'a folder nobody may write in': () => { rmSync(kept, { force: true }); chmodSync(root, 0o500); } }),
  };
  try {
    for (const [what, make] of Object.entries(spoil)) {
      make();
      const r = await run(cwd, ['help', 'find']);
      assert.deepEqual([r.code, r.out, r.err], [0, first.out, ''], what);
    }
  } finally { chmodSync(root, 0o700); }
});

test('after an update the new client\'s code runs, never what was compiled of the old one, in a folder of the same name too', async () => {
  const cwd = join(dir, 'updated'), mine = join(cwd, '.souls', 'bin', 'eden.mjs'), text = readFileSync(soul, 'utf8');
  mkdirSync(join(cwd, '.souls', 'bin'), { recursive: true });
  const says = async () => JSON.parse((await run(cwd, ['help'], mine)).out).note.slice(0, 20);
  const changed = text.replace('An index line names', 'An index line knows'); // in a module; as long as it was
  assert.notEqual(changed, text);
  writeFileSync(mine, text);
  assert.deepEqual([await says(), await says()], ['An index line names ', 'An index line names ']);
  writeFileSync(mine, changed);
  assert.equal(await says(), 'An index line knows ', 'one of the same version and folder');
  writeFileSync(mine, changed.replace('const VERSION = "2.5.0"', 'const VERSION = "2.5.1"').replace('line knows', 'line shows'));
  assert.deepEqual([await says(), await says()], ['An index line shows ', 'An index line shows '], 'a newer one');
  assert.equal(readdirSync(clientDir(cwd)).length, 2);
  writeFileSync(mine, text);
  assert.equal(await says(), 'An index line names ', 'and back');
});

test('the folder\'s copy hands off to the home\'s client only when that is another one', async () => {
  const cwd = join(dir, 'twin'), bin = join(cwd, '.souls', 'bin'), theirs = join(bin, 'eden.mjs'), hook = join(dir, 'loaded.mjs');
  mkdirSync(bin, { recursive: true });
  copyFileSync(soul, theirs);
  writeFileSync(hook, `import { registerHooks } from 'node:module';
registerHooks({ load(url, c, next) { if (url.endsWith('/bin/eden.mjs')) process.stderr.write('handed off'); return next(url, c); } });
`);
  const typed = (file = soul, words = ['help', 'find']) => new Promise((ok) => {
    const p = spawn(process.execPath, ['--import', pathToFileURL(hook).href, file, ...words], { cwd, env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: join(cwd, '.souls') }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', () => ok({ out, err }));
  });
  const first = await typed(), again = await typed();
  assert.equal(first.err, 'handed off', 'its modules are not unpacked yet: the home\'s client does that');
  assert.deepEqual([again.out, again.err], [first.out, ''], 'the same client, read once');
  assert.equal((await typed(soul, ['upgrade', '--rollback'])).err, 'handed off', 'the home\'s client upgrades itself');
  // a copy that says the same of itself, as long, with other code in a module: the home's client runs, which was checked
  const other = join(dir, 'other.mjs');
  writeFileSync(other, readFileSync(soul, 'utf8').replace('An index line names', 'An index line knows'));
  const r = await typed(other, ['help']);
  assert.equal(r.err, 'handed off');
  assert.match(JSON.parse(r.out).note, /^An index line names /);
});
