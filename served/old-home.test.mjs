// souls#6898: one command moves a home on a souls-tree client (0.15x, no line) to the `soul` line: the world's client,
// fetched into the home's folder and run with `upgrade`. The home's own client never does it (it compares numbers, and
// 0.4.2 is below 0.155.0). A copy of an old home with two paired Souls, fake minds, a stand-in world serving the soul
// release; its Souls, their names, their worlds, their tokens and their files come across as they were. A home already on the soul
// line is left as it is. Needs the kit's library (npm run kit).
import '../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from './build.mjs';
import { removeDir } from '../tools/lib/remove.mjs';

const LIB = process.env.SOULS_REPLICA_PKG ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'kit', 'lib');
const skip = !existsSync(join(LIB, 'replica_bg.wasm')) && 'no kit library: npm run kit';
const dir = mkdtempSync(join(tmpdir(), 'soul-6898-'));
const earlier = join(dir, 'earlier'), release = join(dir, 'release');
let server, site;

before(async () => {
  if (skip) return;
  // A released souls-tree client (0.155.0, no line), as far as this needs it: a served bundle whose `upgrade` compares
  // numbers and stays put, as every released 0.15x client does; a client built from this tree would carry today's rules.
  mkdirSync(earlier, { recursive: true });
  writeFileSync(join(earlier, 'eden.mjs'), 'const VERSION = "0.155.0";\nconst FILES = {};\nconsole.log(JSON.stringify({ ok: true, current: true, version: VERSION }));\n');
  writeFileSync(join(earlier, 'skill.md'), '---\nname: souls\nversion: "0.155.0"\n---\n');
  build({ out: release, version: '0.4.2', pkg: LIB });
  // The world: its /v1/config names the soul release, and its files are served beside it.
  server = createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    if (path === '/w/test/v1/config') {
      res.setHeader('content-type', 'application/json');
      return res.end(JSON.stringify({ soulClient: JSON.parse(readFileSync(join(release, 'soul-client.json'), 'utf8')) }));
    }
    const name = path.startsWith('/w/test/') ? path.slice('/w/test/'.length) : null;
    if (name && /^[\w.-]+$/.test(name) && existsSync(join(release, name))) return res.end(readFileSync(join(release, name)));
    res.writeHead(404).end('{}');
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  site = `http://127.0.0.1:${server.address().port}/w/test`;
});
after(async () => { server?.close(); await removeDir(dir); });

/** `node <file> <args>` in the home's folder, as the owner's agent runs it (no SOULS_HOME, fake minds): its last JSON line. */
const run = (folder, file, ...args) => new Promise((ok) => {
  const p = spawn(process.execPath, [file, ...args], { cwd: folder, env: { PATH: process.env.PATH, HOME: dir, BRAIN_MODE: 'fake' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { err += d; });
  // `said`: everything it printed, to check no token ever reaches it
  p.on('close', () => { let last; try { last = JSON.parse(out.trim().split('\n').at(-1)); } catch { last = { raw: out + err }; } ok(Object.defineProperty(last, 'said', { value: out + err })); });
});
// v2 Soul tokens in their form (soul-<32 hex>-<n>.<64 hex>), made up: no world ever issued them.
const TOKENS = { s_ada: `soul-${'a'.repeat(32)}-0.${'1'.repeat(64)}`, s_bo: `soul-${'b'.repeat(32)}-0.${'2'.repeat(64)}` };
const noToken = (r) => { for (const t of Object.values(TOKENS)) assert.ok(!r.said.includes(t), 'no token is printed'); };
const credentials = (home) => readFileSync(join(home, 'credentials.json'));
const config = (home) => JSON.parse(readFileSync(join(home, 'config.json'), 'utf8'));

/** A copy of a home on `from`'s client: two Souls paired in one world, each with its own files, and the folder's copy of the client. */
function homeOn(from, name, client) {
  const folder = join(dir, name), home = join(folder, '.souls');
  mkdirSync(join(home, 'bin'), { recursive: true });
  cpSync(join(from, 'eden.mjs'), join(home, 'bin', 'eden.mjs'));
  cpSync(join(from, 'skill.md'), join(home, 'bin', 'skill.md'));
  cpSync(join(from, 'eden.mjs'), join(folder, 'soul.mjs'));
  writeFileSync(join(home, 'config.json'), JSON.stringify({
    version: 1, client, clientSite: site, worlds: { test: { url: site, worldId: 'test' } },
    souls: { s_ada: { name: 'Ada', world: 'test', state: 'active' }, s_bo: { name: 'Bo', world: 'test', state: 'active' } },
  }, null, 2) + '\n');
  // The pairing: each Soul's token for its world (made up for this home), in the one file that holds tokens.
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { s_ada: { test: { token: TOKENS.s_ada } }, s_bo: { test: { token: TOKENS.s_bo } } } }, null, 2) + '\n', { mode: 0o600 });
  for (const s of ['s_ada', 's_bo']) {
    mkdirSync(join(home, 'souls', s), { recursive: true });
    writeFileSync(join(home, 'souls', s, 'memory.md'), `what ${s} keeps\n`);
  }
  return { folder, home };
}
/** The one command: the world's client into the folder, then `upgrade` (the fetch is a copy here, as curl would write it). */
const moveCommand = async ({ folder }) => { cpSync(join(release, 'eden.mjs'), join(folder, 'soul.mjs')); return run(folder, 'soul.mjs', 'upgrade'); };

test('a 0.15x home: its own `upgrade` stays put; the world\'s client run with `upgrade` moves it to the soul line, every Soul as it was', { skip }, async () => {
  const old = homeOn(earlier, 'old', '0.155.0'), before = config(old.home), paired = credentials(old.home);
  // The home's own client compares numbers: 0.4.2 is not newer than 0.155.0, so nothing moves.
  const own = await run(old.folder, join(old.home, 'bin', 'eden.mjs'), 'upgrade');
  assert.equal(config(old.home).client, '0.155.0', JSON.stringify(own));

  const moved = await moveCommand(old);
  assert.equal(moved.ok, true, JSON.stringify(moved));
  assert.deepEqual(moved.upgraded, { from: '0.155.0', to: '0.4.2' });
  assert.equal(moved.home.ok, true, 'v2 Souls need no crossing: no directory is asked');
  assert.deepEqual(readFileSync(join(old.home, 'bin', 'eden.mjs')), readFileSync(join(release, 'eden.mjs')));
  assert.match(readFileSync(join(old.home, 'bin', 'eden.mjs'), 'utf8'), /^const LINE = "soul";$/m);
  const cfg = config(old.home);
  assert.equal(cfg.client, '0.4.2');
  assert.equal(cfg.previousClient, '0.155.0', 'the old client is kept back for a rollback');
  assert.deepEqual(cfg.souls, before.souls, 'every Soul, its name and its world');
  assert.deepEqual(cfg.worlds, before.worlds, 'every pairing');
  assert.equal(cfg.clientSite, site);
  assert.deepEqual(credentials(old.home), paired, 'every Soul\'s token, byte for byte');
  noToken(moved);
  for (const s of ['s_ada', 's_bo']) assert.equal(readFileSync(join(old.home, 'souls', s, 'memory.md'), 'utf8'), `what ${s} keeps\n`);
  assert.equal((await run(old.folder, 'soul.mjs', 'version')).version, '0.4.2');

  // Run again, the home is on the line: nothing moves.
  const again = await run(old.folder, 'soul.mjs', 'upgrade');
  assert.equal(again.current, true, JSON.stringify(again));
  assert.equal(config(old.home).client, '0.4.2');

  // The way back is the soul client's rollback, to the kept 0.155.0.
  const back = await run(old.folder, join(old.home, 'bin', 'eden.mjs'), 'upgrade', '--rollback');
  assert.equal(back.ok, true, JSON.stringify(back));
  assert.equal(config(old.home).client, '0.155.0');
  assert.deepEqual(config(old.home).souls, before.souls);
  assert.deepEqual(credentials(old.home), paired, 'and after the rollback');
  noToken(back);
});

test('a home already on the soul line is left alone by the same command', { skip }, async () => {
  const on = homeOn(release, 'on-line', '0.4.2'), before = config(on.home);
  const r = await moveCommand(on);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.current, true, JSON.stringify(r));
  assert.equal(r.upgraded, undefined);
  const cfg = config(on.home);
  assert.deepEqual([cfg.client, cfg.previousClient, cfg.souls, cfg.worlds], [before.client, before.previousClient, before.souls, before.worlds], 'the home as it was');
  assert.deepEqual(readFileSync(join(on.home, 'bin', 'eden.mjs')), readFileSync(join(release, 'eden.mjs')));
});
