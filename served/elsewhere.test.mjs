// souls#6570 through the built soul.mjs, as an agent runs it: `~/.souls/soul.mjs` in a folder with an older home names
// it (`doctor`, `home-elsewhere`), `import <folder> --yes` moves its Souls into `~/.souls`, and the folder's next
// command uses that home. souls#8099: the home of the client's earlier folder, `~/souls/.souls`, is named the same way
// from any folder. Its own HOME; fabricated homes and tokens; no world (an address nothing answers), no daemon.

import '../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { after, before, test } from 'node:test';
import { DEFAULT_PKG } from '../src/daemon/client.mjs';
import { build } from './build.mjs';
import { removeDir } from '../tools/lib/remove.mjs';

const dir = realpathSync(mkdtempSync(join(tmpdir(), 'souls-6570-')));
const out = join(dir, 'served');
before(() => build({ out, version: '2.5.0', pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG }));
after(() => removeDir(dir));

const SECRET = 'cd'.repeat(32);
const id = (n) => `s_${'ab'.repeat(16)}-${n}`;
const json = (file, value) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(value), { mode: 0o600 }); chmodSync(file, 0o600); };
function olderHome(at, names, first = 1) {
  json(join(at, 'config.json'), { worlds: { eden: { url: 'http://127.0.0.1:9/w/eden', gateway: 'ws://127.0.0.1:9/w/eden/v2/ws' } },
    souls: Object.fromEntries(names.map((name, n) => [id(n + first), { name, world: 'eden' }])) });
  json(join(at, 'credentials.json'), { souls: Object.fromEntries(names.map((_, n) => [id(n + first), { eden: { token: `soul-${id(n + first).slice(2)}.${SECRET}` } }])) });
  for (const n of names.keys()) { mkdirSync(join(at, 'souls', id(n + first), 'memory'), { recursive: true }); writeFileSync(join(at, 'souls', id(n + first), 'MEMORY.md'), `${names[n]}'s words.\n`); }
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

test('A1, A2, A4, A7: doctor names the older home from its folder and from elsewhere; import --yes moves it; the folder then uses ~/.souls', async () => {
  const home = join(dir, 'm'), client = join(home, '.souls', 'soul.mjs');
  const project = join(home, 'project'), elsewhere = join(home, 'elsewhere');
  for (const f of [project, elsewhere, dirname(client)]) mkdirSync(f, { recursive: true });
  copyFileSync(join(out, 'soul.mjs'), client);
  olderHome(join(project, '.souls'), ['Mira', 'Say', 'Oriel']);

  assert.deepEqual((await run(home, client, elsewhere, 'list')).last.souls, [], 'the person\'s home, ~/.souls, made and empty');
  const inFolder = await run(home, client, project, 'doctor');
  const [row] = ours(inFolder.last.also, home);
  assert.deepEqual([row?.case, row?.found, row?.folder, row?.souls, row?.try], ['home-elsewhere', 'in-use', project, ['Mira', 'Say', 'Oriel'], `import ${project.split(sep).join('/')}`], inFolder.text);
  assert.match(inFolder.last.say, /`node ~\/\.souls\/soul\.mjs import /);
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

test('souls#8099 A2: the earlier ~/souls/.souls is named by doctor from any folder; import ~/souls --yes moves both Souls into ~/.souls, once', async () => {
  const home = join(dir, 'earlier'), client = join(home, '.souls', 'soul.mjs'), earlier = join(home, 'souls'), chat = join(home, 'chat');
  for (const f of [chat, dirname(client)]) mkdirSync(f, { recursive: true });
  copyFileSync(join(out, 'soul.mjs'), client);
  // As the client before souls#8099 left a machine: its copy in ~/souls, its home beside it, the owner's notes there.
  olderHome(join(earlier, '.souls'), ['Mira', 'Say']);
  copyFileSync(join(out, 'soul.mjs'), join(earlier, 'soul.mjs'));
  writeFileSync(join(earlier, 'owner.md'), 'Greet in French.\n');

  for (const cwd of [chat, tmpdir()]) {
    const doctor = await run(home, client, cwd, 'doctor');
    const [row] = ours(doctor.last.also, home);
    assert.deepEqual([row?.found, row?.folder, row?.souls, row?.try], ['earlier', earlier, ['Mira', 'Say'], `import ${earlier.split(sep).join('/')}`], doctor.text);
    assert.match(row.say, /^The Soul client's earlier folder \(~\/souls\/, before ~\/\.souls\) holds an older home/, row.say);
    assert.match(row.say, /`node ~\/\.souls\/soul\.mjs import /);
  }
  const moved = await run(home, client, chat, 'import', earlier, '--yes');
  assert.deepEqual(moved.last.moved?.map((m) => m.name), ['Mira', 'Say'], moved.text);
  assert.equal(existsSync(join(earlier, '.souls')), false, moved.text);
  assert.ok(existsSync(moved.last.renamed), 'kept under another name');
  assert.equal(readFileSync(join(earlier, 'owner.md'), 'utf8'), 'Greet in French.\n', 'nothing else of the folder is touched');
  const list = await run(home, client, chat, 'list');
  assert.deepEqual(list.last.souls.map((s) => s.name), ['Mira', 'Say'], list.text);
  const creds = JSON.parse(readFileSync(join(home, '.souls', 'credentials.json'), 'utf8'));
  assert.deepEqual(Object.keys(creds.souls).sort(), [id(1), id(2)], 'their logins came with them: no pairing again');
  assert.equal(existsSync(join(home, '.souls-moving')), false, 'nothing left in transit');
  // Once: a second run names nothing and moves nothing.
  assert.deepEqual(ours((await run(home, client, chat, 'doctor')).last.also, home), []);
  const again = await run(home, client, chat, 'import', earlier, '--yes');
  assert.deepEqual([again.status, again.last.ok, again.last.code], [1, false, 'not-a-soul-export'], again.text); // no home there now
  assert.deepEqual(readdirSync(home).filter((f) => f !== 'AppData').sort(), ['.souls', 'chat', 'souls']); // Windows keeps its own AppData there
});

test('souls#8099: the earlier copy ~/souls/soul.mjs, run from anywhere once ~/.souls exists, uses ~/.souls and never names it older or moves it back', async () => {
  const home = join(dir, 'backward'), souls = join(home, '.souls'), earlier = join(home, 'souls'), old = join(earlier, 'soul.mjs'), chat = join(home, 'chat');
  for (const f of [chat, souls, earlier]) mkdirSync(f, { recursive: true });
  copyFileSync(join(out, 'soul.mjs'), join(souls, 'soul.mjs'));
  olderHome(souls, ['Ivy'], 7);                    // the person's home, with a Soul of its own
  olderHome(join(earlier, '.souls'), ['Mira']);    // and the earlier one, not moved yet
  copyFileSync(join(out, 'soul.mjs'), old);       // a skill file or a note still runs `node ~/souls/soul.mjs`

  for (const cwd of [chat, tmpdir()]) {
    const rows = ours((await run(home, old, cwd, 'doctor')).last.also, home);
    assert.ok(!rows.some((r) => r.folder === souls || r.home === souls), `~/.souls is never an older home: ${JSON.stringify(rows)}`);
  }
  const back = await run(home, old, chat, 'import', souls, '--yes');
  assert.equal(back.last.ok, false, back.text);
  assert.equal(back.last.code, 'move-backward', back.text);
  assert.ok(existsSync(join(souls, 'souls', id(7))) && existsSync(join(souls, 'soul.mjs')), 'Ivy and the client stay in ~/.souls');
  assert.deepEqual(readdirSync(home).filter((f) => f.startsWith('.souls')), ['.souls'], 'nothing renamed');

  // The earlier copy moves the earlier home forward, into ~/.souls, and then uses ~/.souls from any folder.
  const moved = await run(home, old, chat, 'import', earlier, '--yes');
  assert.deepEqual(moved.last.moved?.map((m) => m.name), ['Mira'], moved.text);
  for (const cwd of [chat, tmpdir()]) {
    const list = await run(home, old, cwd, 'list');
    assert.deepEqual(list.last.souls.map((s) => s.name).sort(), ['Ivy', 'Mira'], list.text);
  }
  assert.equal(existsSync(join(earlier, '.souls')), false, 'no new home made beside the earlier copy');
});
