// soulsimulation#8100 (A1): the served client on an older Node says so first, in one line with the start page's sentence and
// the version found, and exits 1: before any network call, with no home made and nothing unpacked. The older Node is this
// one told it is 20.11.0 (or 18.20.4) by a preload; CI runs the built client on a real Node 20 too (check.yml).
import '../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { build, NODE } from './build.mjs';
import { removeDir } from '../tools/lib/remove.mjs';

const dir = mkdtempSync(join(tmpdir(), 'soul-8100-'));
const out = join(dir, 'served'), home = join(dir, 'person'), asked = [];
let server, site;

before(async () => {
  build({ out, version: '0.4.2' });
  mkdirSync(home, { recursive: true });
  server = createServer((req, res) => { asked.push(req.url); res.writeHead(404).end('{}'); });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  site = `http://127.0.0.1:${server.address().port}/w/test`;
});
after(async () => { server?.close(); await removeDir(dir); });

/** The client fetched as the start page says (`~/.souls/soul.mjs`), run by a Node that says it is `version`. */
const run = (version, ...args) => new Promise((ok) => {
  const souls = join(home, '.souls');
  rmSync(souls, { recursive: true, force: true });
  mkdirSync(souls, { recursive: true });
  writeFileSync(join(souls, 'soul.mjs'), readFileSync(join(out, 'soul.mjs')));
  const pre = join(dir, `node-${version}.mjs`);
  writeFileSync(pre, `Object.defineProperty(process.versions, 'node', { value: ${JSON.stringify(version)} });\n`);
  const p = spawn(process.execPath, ['--import', pathToFileURL(pre).href, join(souls, 'soul.mjs'), ...args], { cwd: home, env: { PATH: process.env.PATH, HOME: home, BRAIN_MODE: 'fake' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '', stderr = '';
  p.stdout.on('data', (d) => { stdout += d; });
  p.stderr.on('data', (d) => { stderr += d; });
  p.on('close', (code) => ok({ code, stdout, stderr, left: readdirSync(souls) }));
});

test('the minimum is package.json\'s, the one the start page names', () => {
  assert.equal(NODE, '22.18');
  assert.match(readFileSync(join(out, 'soul.mjs'), 'utf8'), /^const NODE = "22\.18";$/m);
  assert.match(readFileSync(join(out, 'instructions.md'), 'utf8'), /"Needs Node 22\.18 or newer \(nodejs\.org\)\."/);
});

for (const version of ['20.11.0', '18.20.4', '22.17.1']) {
  test(`on Node ${version}: one line, exit 1, no call, nothing written`, async () => {
    asked.length = 0;
    const r = await run(version, 'pair', site, '--name', 'Ada', '--wait');
    assert.equal(r.code, 1);
    assert.equal(r.stderr, '');
    const lines = r.stdout.trim().split('\n');
    assert.equal(lines.length, 1, r.stdout);
    assert.deepEqual(JSON.parse(lines[0]), { ok: false, code: 'node-too-old', say: `Needs Node 22.18 or newer (nodejs.org). This computer has Node ${version}.` });
    assert.deepEqual(asked, [], 'no request reached the world');
    assert.deepEqual(r.left, ['soul.mjs'], 'nothing beside the fetched client: no .gitignore, no unpacked files');
  });
}

test('on Node 22.18 it goes on past the check', async () => {
  const r = await run('22.18.0', 'version');
  assert.doesNotMatch(r.stdout, /node-too-old/);
  assert.ok(existsSync(join(home, '.souls', 'bin', 'client')), 'unpacked');
});
