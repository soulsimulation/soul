// The kit's own gateway, today's client's way of asking (a kept connection, `fetch`): the gateway is told to stop while
// the world's entries are being read, and while refused answers lie unread. How often would the process end?
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
let died = 0;
process.on('uncaughtException', (e) => { if (/this\.paused/.test(e.message)) died++; else console.log('other', e.code ?? e.message); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), 'real-')), KINDS = join(process.cwd(), 'kit/share/content/kinds');
const run = (path, args, ready) => { const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'] }); return new Promise((ok, no) => { let out = ''; const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); }; p.stdout.on('data', take); p.stderr.on('data', take); p.on('exit', (c) => (ready ? no(new Error(out.slice(-800))) : ok({ code: c, out }))); }); };
const { WORLDD, GATEWAYD, TESTWORLD } = process.env;
await run(TESTWORLD, ['--seed', '1', '--things', '0', '--out', dir]);
const folder = join(dir, 'world'), lib = join(dir, 'entries'); mkdirSync(lib);
for (const d of readdirSync(KINDS, { withFileTypes: true }).filter((x) => x.isDirectory())) for (const f of readdirSync(join(KINDS, d.name)).filter((x) => x.endsWith('.json'))) cpSync(join(KINDS, d.name, f), join(lib, `${d.name}-${f}`));
const s = await run(WORLDD, ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', lib]); if (s.code) throw new Error(s.out);
const token = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[0];
const world = await run(WORLDD, ['serve', '--dir', folder], /listening /);
const gate = (at) => run(GATEWAYD, ['--listen', at, '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)/);
let g = await gate('127.0.0.1:0'); const at = g.m[1], base = `http://${at}`;
const auth = { authorization: `Bearer ${token}` };
const one = await fetch(`${base}/v2/entries`, { headers: auth }); console.log(process.version, 'entries', one.status, (await one.arrayBuffer()).byteLength, 'bytes; connection header', one.headers.get('connection'));
const no = await fetch(`${base}/v1/world/context`); console.log('refused', no.status, (await no.arrayBuffer()).byteLength, 'bytes');
for (const what of ['entries read', 'refused, unread']) {
  died = 0; let hit = 0, asked = 0;
  for (let k = 0; k < 40; k++) {
    let on = true; const held = [];
    const asking = Promise.all([1, 2, 3, 4].map(async () => { while (on) { const before = died; asked++; try { const r = await fetch(what === 'entries read' ? `${base}/v2/entries` : `${base}/v1/world/context`, { headers: what === 'entries read' ? auth : {}, signal: AbortSignal.timeout(1500) }); if (what === 'entries read') await r.json(); else { held.push(r); await sleep(20); } } catch { await sleep(5); } if (died > before) on = false; } }));
    await sleep(20 + Math.random() * 60);
    const d0 = died, ended = new Promise((ok) => g.p.once('exit', ok)); g.p.removeAllListeners('exit'); const e2 = new Promise((ok) => g.p.once('exit', ok)); g.p.kill('SIGTERM'); await Promise.race([e2, sleep(9000)]); await sleep(50); on = false; await asking; if (died > d0) hit++;
    for (let t = 0; ; t++) { try { g = await gate(at); break; } catch (e) { if (t > 20) throw e; await sleep(200); } }
  }
  console.log(`${process.version} gateway stopped 40 times, ${what}: the process would have ended in ${hit} of 40 (${asked} requests)`);
}
g.p.removeAllListeners('exit'); g.p.kill('SIGKILL'); world.p.removeAllListeners('exit'); world.p.kill('SIGKILL'); process.exit(0);
