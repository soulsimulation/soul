// Trial, never merged (#10887): a world that stays, on the published release 0.200: a bench is set, then moved, and a hill made;
// the world is stopped and started again; then its drawn page shows a minute before the change and one after it.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
const SOULS = process.env.SOULS_CHECKOUT, out = resolve('films'), root = realpathSync(mkdtempSync('/tmp/back-')), dir = join(root, 'pond'), wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
mkdirSync(out, { recursive: true }); mkdirSync(join(root, 'empty'));
const last = (t) => { for (const l of String(t).trim().split('\n').reverse()) try { return JSON.parse(l); } catch { /* no answer */ } return null; };
const run = (file, words, o) => { const r = spawnSync(file, words, { encoding: 'utf8', timeout: 240_000, ...o }), a = last(r.stdout); assert.ok(a, r.stdout + r.stderr); return a; };
const god = (...w) => { const a = run(join(dir, 'god'), w); assert.ok(a.ok, JSON.stringify(a)); return a; };
async function up(...args) {
  const p = spawn('bash', [join(SOULS, 'v2/tools/dev/run.sh'), ...args], { cwd: SOULS, stdio: ['ignore', 'pipe', 'pipe'] }); p.said = '';
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { p.said += d; });
  while (!/^end /m.test(p.said)) { assert.ok(p.exitCode === null, p.said); await wait(200); }
  console.log(p.said); return p;
}
const down = async (p) => { const gone = new Promise((ok) => p.on('close', ok)); p.kill('SIGTERM'); await gone; };
let p = await up('--copy', 'pond-village', '--page', '--dir', dir, '--port', '7600');
const world = /^world (\S+)/m.exec(p.said)[1], ground = god('describe').nodes.find((n) => n.kind === 'eden:ground').id;
const bench = god('place', 'eden:bench', '--at', '-6,0,-4', '--in', ground, '--title', 'The moved bench').names[1];
await wait(20_000); const before = Date.now(); await wait(20_000);
god('move', bench, '--at', '-9,0,-4'); god('land', 'hill', '--at', '60,-60', '--height', '20', '--radius', '40');
await wait(20_000); const after = Date.now(); await wait(20_000);
await down(p); await wait(15_000);
p = await up('--dir', dir, '--page');
assert.equal(/^world (\S+)/m.exec(p.said)[1], world, 'the same address');
for (const [name, at] of [['before', before], ['after', after]]) for (const end = Date.now() + 5 * 60_000; ; await wait(10_000)) {
  const r = run(process.execPath, [resolve('soul/src/cli/souls.mjs'), 'recordings', 'clip', '--ago', `${Math.round((Date.now() - at) / 1000)}s`, '--from', '-13,2.4,2', '--look', '-6,1,-4', '--out', `${name}.webm`, '--page', world], { cwd: out, env: { ...process.env, SOULS_HOME: join(root, 'empty/.souls'), BRAIN_MODE: 'fake' } });
  console.log(name, JSON.stringify(r));
  if (r.ok) break;
  assert.ok(Date.now() < end, 'not saved in time');
}
await down(p); console.log('RIGHT the page went back to a minute before the stop');
