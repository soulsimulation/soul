// TEMPORARY (souls#6671): measures the Windows tree kill on a real runner. Removed before the pull request is ready.
import { test } from 'node:test';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { awayCommand } from './away.mjs';
import { area } from './state.mjs';

const root = fileURLToPath(new URL('../../.local/6671diag/', import.meta.url)); mkdirSync(root, { recursive: true });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const who = (pid) => {
  if (process.platform !== 'win32') return null;
  try { return String(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Get-CimInstance Win32_Process -Filter "ProcessId=${pid}" | Select-Object Name,ParentProcessId,CreationDate | ConvertTo-Json -Compress`], { encoding: 'utf8', windowsHide: true })).trim(); } catch (e) { return `error ${e.message}`; }
};

test('diag: tree kill on this system, leader alive and leader gone', { timeout: 600_000 }, async (t) => {
  for (const exits of [false, true]) for (let n = 0; n < 5; n++) {
    const conns = [];
    const probe = createServer((c) => { let b = ''; c.on('data', (d) => { b += d; }); c.on('error', () => {}); const rec = { c, closedAt: null, pid: () => Number(b) }; c.once('close', () => { rec.closedAt = Date.now(); }); conns.push(rec); });
    await new Promise((ok) => probe.listen(0, '127.0.0.1', ok));
    const h = mkdtempSync(join(root, 'd-'));
    const source = `const {spawn}=require('node:child_process');spawn(process.execPath,['-e','process.on("SIGTERM",()=>{});const s=require("node:net").connect(${probe.address().port},"127.0.0.1",()=>s.write(String(process.pid)));setInterval(()=>{},1000)'],{stdio:'ignore'});${exits ? 'setTimeout(()=>process.exit(0),500);' : ''}setInterval(()=>{},1000);`;
    const parent = spawn(process.execPath, ['-e', source], { detached: true, stdio: 'ignore' });
    const leaderGone = new Promise((ok) => parent.once('exit', ok));
    const until = Date.now() + 5000; while (!conns.length || !conns[0].pid()) { if (Date.now() > until) break; await pause(5); }
    if (exits) await leaderGone;
    const d = conns[0]?.pid();
    mkdirSync(join(area(h), 'turn.lock'), { recursive: true });
    writeFileSync(join(area(h), 'turn.lock/owner.json'), JSON.stringify({ pid: 2147483647 }));
    writeFileSync(join(area(h), 'child.json'), JSON.stringify({ pid: parent.pid, turnId: 'orphan', generation: 'old' }));
    const t0 = Date.now();
    const off = await awayCommand(['off'], { home: h, souls: [], remove: async () => ({ removed: true }), waitMs: 100 });
    const offMs = Date.now() - t0, at = Date.now();
    let pidAlive = true; try { process.kill(d, 0); } catch { pidAlive = false; }
    const closedAtOff = conns[0]?.closedAt !== null;
    for (const end = Date.now() + 3000; conns[0] && conns[0].closedAt === null && Date.now() < end;) await pause(5);
    const closedMs = conns[0]?.closedAt === null ? 'never (3 s)' : conns[0].closedAt - at;
    t.diagnostic(JSON.stringify({ exits, n, leader: parent.pid, descendant: d, offOk: off.ok, offMs, pidAlive, closedAtOff, closedMs, atPid: pidAlive ? who(d) : null }));
    try { if (process.platform === 'win32') parent.kill('SIGKILL'); else process.kill(-parent.pid, 'SIGKILL'); } catch {}
    if (conns[0]?.closedAt === null) try { process.kill(d, 'SIGKILL'); } catch {}
    for (const r of conns) r.c.destroy(); probe.close();
    rmSync(h, { recursive: true, force: true });
  }
});
