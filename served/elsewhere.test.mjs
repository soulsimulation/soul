// souls#6570 through the built soul.mjs, as an agent runs it: `~/souls/soul.mjs` in a folder with an older home names
// it (`doctor`, `home-elsewhere`), `import <folder> --yes` moves its Souls into `~/souls/.souls`, and the folder's next
// command uses that home. Its own HOME; fabricated homes and tokens; no world (an address nothing answers), no daemon.

import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { after, before, test } from 'node:test';
import { DEFAULT_PKG } from '../src/daemon/client.mjs';
import { build } from './build.mjs';

const dir = realpathSync(mkdtempSync(join(tmpdir(), 'souls-6570-')));
const out = join(dir, 'served');
before(() => build({ out, version: '2.5.0', pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG }));
after(() => rmSync(dir, { recursive: true, force: true }));

const SECRET = 'cd'.repeat(32);
const id = (n) => `s_${'ab'.repeat(16)}-${n}`;
const json = (file, value) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(value), { mode: 0o600 }); chmodSync(file, 0o600); };
function olderHome(at, names) {
  json(join(at, 'config.json'), { worlds: { eden: { url: 'http://127.0.0.1:9/w/eden', gateway: 'ws://127.0.0.1:9/w/eden/v2/ws' } },
    souls: Object.fromEntries(names.map((name, n) => [id(n + 1), { name, world: 'eden' }])) });
  json(join(at, 'credentials.json'), { souls: Object.fromEntries(names.map((_, n) => [id(n + 1), { eden: { token: `soul-${id(n + 1).slice(2)}.${SECRET}` } }])) });
  for (const n of names.keys()) { mkdirSync(join(at, 'souls', id(n + 1), 'memory'), { recursive: true }); writeFileSync(join(at, 'souls', id(n + 1), 'MEMORY.md'), `${names[n]}'s words.\n`); }
}
/** This machine's own: the process table is the real one, so homes other programs run are left out. */
const ours = (also, home) => (also ?? []).filter((a) => a.folder.startsWith(home));
function run(home, client, cwd, ...args) {
  return new Promise((ok) => {
    const env = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, BRAIN_MODE: 'fake', ...(process.env.SYSTEMROOT ? { SYSTEMROOT: process.env.SYSTEMROOT } : {}) };
    const p = spawn(process.execPath, [client, ...args], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let text = '';
    p.stdout.on('data', (d) => { text += d; });
    p.stderr.on('data', (d) => { text += d; });
    p.on('close', (status) => {
      assert.ok(!text.includes(SECRET), 'A7: no token in any answer or log line');
      const lines = text.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));
      ok({ status, last: lines.at(-1) ?? {}, text });
    });
  });
}

test('A1, A2, A4, A7: doctor names the older home from its folder and from elsewhere; import --yes moves it; the folder then uses ~/souls', async () => {
  const home = join(dir, 'm'), client = join(home, 'souls', 'soul.mjs');
  const project = join(home, 'project'), elsewhere = join(home, 'elsewhere');
  for (const f of [project, elsewhere, dirname(client)]) mkdirSync(f, { recursive: true });
  copyFileSync(join(out, 'soul.mjs'), client);
  olderHome(join(project, '.souls'), ['Mira', 'Say', 'Oriel']);

  assert.deepEqual((await run(home, client, elsewhere, 'list')).last.souls, [], 'the person\'s home, ~/souls/.souls, made and empty');
  const inFolder = await run(home, client, project, 'doctor');
  const [row] = ours(inFolder.last.also, home);
  assert.deepEqual([row?.case, row?.found, row?.folder, row?.souls, row?.try], ['home-elsewhere', 'in-use', project, ['Mira', 'Say', 'Oriel'], `import ${project.split(sep).join('/')}`], inFolder.text);
  assert.match(inFolder.last.say, /`node ~\/souls\/soul\.mjs import /);
  const fromElsewhere = await run(home, client, elsewhere, 'doctor');
  assert.deepEqual(ours(fromElsewhere.last.also, home).map((a) => [a.found, a.folder]), [['ran-here', project]], fromElsewhere.text);

  const dry = await run(home, client, elsewhere, 'import', project);
  assert.equal(dry.last.moved, false, dry.text);
  assert.equal(readdirSync(join(project, '.souls', 'souls')).length, 3);

  // Run from inside the older home's folder, where this very command's client is unpacked.
  const moved = await run(home, client, project, 'import', project, '--yes');
  assert.deepEqual(moved.last.moved?.map((m) => m.name), ['Mira', 'Say', 'Oriel'], moved.text);
  assert.ok(existsSync(moved.last.renamed), moved.text);
  assert.equal(existsSync(join(project, '.souls')), false, 'nothing makes the older .souls again');
  const after = await run(home, client, project, 'list');
  assert.deepEqual(after.last.souls.map((s) => s.name), ['Mira', 'Say', 'Oriel'], 'the old folder\'s next command uses the person\'s home');
  assert.equal(existsSync(join(project, '.souls')), false);
  assert.deepEqual(ours((await run(home, client, project, 'doctor')).last.also, home), [], 'and doctor names nothing more');
});
