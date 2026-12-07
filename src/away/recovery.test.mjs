import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { turnPath } from './runner.mjs';
import { spawn } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import { dispatch, setMode } from './dispatcher.mjs';
import { awayCommand } from './away.mjs';
import { area, lock, readState } from './state.mjs';
import { reapable } from '../home/daemons.mjs';
const root = fileURLToPath(new URL('../../.local/5749/', import.meta.url)); mkdirSync(root, { recursive: true });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/** Stops a detached child and its group; Windows has no process groups, so there it stops the child by its handle. */
const stop = (c) => { try { if (process.platform === 'win32') c.kill('SIGKILL'); else process.kill(-c.pid, 'SIGKILL'); } catch {} };
function home(t) { const h = mkdtempSync(join(root, 'recovery-')); t.after(() => rmSync(h, { recursive: true, force: true })); return h; }
test('an orphan child keeps owner exclusion across different Souls after dispatcher crash', async (t) => {
  const h = home(t), child = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { detached: true, stdio: 'ignore' });
  t.after(() => stop(child));
  mkdirSync(join(area(h), 'turn.lock'), { recursive: true });
  writeFileSync(join(area(h), 'turn.lock/owner.json'), JSON.stringify({ pid: 2147483647 }));
  writeFileSync(join(area(h), 'child.json'), JSON.stringify({ pid: child.pid, started: Date.now(), turnId: 'old', generation: 'old' }));
  const second = lock(h); second?.(); assert.equal(second, null);
  const opts = { home: h, souls: ['s_other'], ask: async () => ({ ok: true }) }; await setMode(opts, true);
  assert.equal((await dispatch({ ...opts, run: () => assert.fail('a different Soul cannot bypass the owner lock') })).reason, 'turn-running');
});
test('away off cannot complete ahead of an in-flight installation then leave a job behind', async (t) => {
  const h = home(t); let entered, resume;
  const ready = new Promise((r) => { entered = r; }), held = new Promise((r) => { resume = r; }); let installed = false;
  const options = { home: h, souls: [], script: 'stand-in', env: {}, resolveHarness: () => process.execPath,
    install: async () => { entered(); await held; installed = true; return { platform: 'darwin' }; }, remove: async () => { installed = false; return { removed: true }; } };
  const on = awayCommand(['on', '--harness', 'codex'], options); await ready;
  let offReturned = false; const off = awayCommand(['off'], options).then((v) => { offReturned = true; return v; });
  await pause(30); const premature = offReturned; resume(); await on; const result = await off;
  assert.equal(premature, false); assert.equal(result.ok, true); assert.equal(installed, false); assert.equal(readState(h).enabled, false);
});
test('off stops the whole orphan group when its leader exits before a descendant', async (t) => {
  // The descendant holds a connection to this test while it lives: its end is read from the connection, never from its
  // pid, which Windows may give to a new process as soon as the old one has ended.
  const conns = [], ends = [];
  const probe = createNetServer((c) => { conns.push(c); ends.push(new Promise((ok) => c.once('close', ok))); c.on('error', () => {}); });
  await new Promise((ok) => probe.listen(0, '127.0.0.1', ok));
  t.after(() => { for (const c of conns) c.destroy(); probe.close(); });
  const h = home(t);
  const source = `const {spawn}=require('node:child_process');spawn(process.execPath,['-e','process.on("SIGTERM",()=>{});require("node:net").connect(${probe.address().port},"127.0.0.1");setInterval(()=>{},1000)'],{stdio:'ignore'});setInterval(()=>{},1000);`;
  const parent = spawn(process.execPath, ['-e', source], { detached: true, stdio: 'ignore' });
  t.after(() => stop(parent));
  const until = Date.now() + 5000; while (!conns.length) { assert.ok(Date.now() < until, 'the descendant connected'); await pause(5); }
  mkdirSync(join(area(h), 'turn.lock'), { recursive: true });
  writeFileSync(join(area(h), 'turn.lock/owner.json'), JSON.stringify({ pid: 2147483647 }));
  writeFileSync(join(area(h), 'child.json'), JSON.stringify({ pid: parent.pid, started: Date.now(), turnId: 'orphan', generation: 'old' }));
  const off = await awayCommand(['off'], { home: h, souls: [], remove: async () => ({ removed: true }), waitMs: 100 });
  assert.equal(off.ok, true); assert.equal(existsSync(join(area(h), 'child.json')), false);
  // Its process has ended when off answers; the loopback tells this test so at its next turn.
  const ended = await Promise.race([ends[0].then(() => true), pause(1000).then(() => false)]);
  assert.equal(ended, true, 'the descendant ended');
});
test('Windows orphan cleanup enumerates descendants and taskkills each live branch with tree flag', async (t) => {
  const { stopOwnedChild } = await import('./process.mjs'); const h = home(t);
  mkdirSync(area(h), { recursive: true }); writeFileSync(join(area(h), 'child.json'), JSON.stringify({ pid: 400, started: 1000, turnId: 'windows-orphan' }));
  const live = new Set([401, 402, 403]), commands = [];
  const exec = (file, args) => {
    commands.push({ file, args });
    // 403 names 400 as its parent but is older than the leader: an earlier holder of that pid was its parent.
    if (file === 'powershell.exe') return JSON.stringify([{ ProcessId: 401, ParentProcessId: 400, Started: 1010 }, { ProcessId: 402, ParentProcessId: 401, Started: 1020 }, { ProcessId: 403, ParentProcessId: 400, Started: 500 }]);
    assert.equal(file, 'taskkill.exe'); assert.ok(args.includes('/T')); assert.ok(args.includes('/F')); live.delete(Number(args[1])); return '';
  };
  const kill = (pid) => { if (!live.has(pid)) throw Object.assign(new Error('gone'), { code: 'ESRCH' }); };
  assert.equal(await stopOwnedChild(h, { platform: 'win32', exec, kill, waitMs: 0 }), true);
  assert.deepEqual([...live], [403]); assert.equal(commands.filter((c) => c.file === 'taskkill.exe').length, 2);
  assert.equal(existsSync(join(area(h), 'child.json')), false);
});
test('a recorded pid now held by a newer process is already gone: off and reap kill nothing (souls#6704)', async (t) => {
  const { stopOwnedChild, childAlive } = await import('./process.mjs'); const h = home(t);
  mkdirSync(area(h), { recursive: true });
  const record = { pid: 400, started: Date.parse('2026-12-07T10:00:00Z'), turnId: 'reused' };
  // The newer process started a minute after the leader; `ps -o lstart=` prints it in local time.
  const newer = record.started + 60_000, d = new Date(newer);
  const lstart = `${d.toDateString().slice(0, 8)}${String(d.getDate()).padStart(2, ' ')} ${d.toTimeString().slice(0, 8)} ${d.getFullYear()}`;
  const signals = [], live = () => {};
  const windowsExec = (file, args) => {
    if (file === 'powershell.exe') return JSON.stringify([{ ProcessId: 400, ParentProcessId: 4, Started: newer }, { ProcessId: 401, ParentProcessId: 400, Started: newer + 5 }]);
    signals.push({ file, args }); return '';
  };
  const posixExec = (file, args) => { if (file === 'ps') return `${lstart}\n`; signals.push({ file, args }); return ''; };
  const kill = (pid, signal) => { if (signal) signals.push({ pid, signal }); };
  for (const [platform, exec] of [['win32', windowsExec], ['linux', posixExec]]) {
    writeFileSync(join(area(h), 'child.json'), JSON.stringify(record));
    assert.equal(childAlive(h, { platform, exec, kill: live }), false, platform);
    const reaped = reapable({ home: h, list: () => [], platform, exec, kill: live });
    assert.deepEqual(reaped.children, [], platform);
    assert.equal(await stopOwnedChild(h, { platform, exec, kill, waitMs: 0 }), true, platform);
    assert.deepEqual(signals, [], `${platform}: nothing was signalled or killed`);
    assert.equal(existsSync(join(area(h), 'child.json')), false, platform);
  }
});
test('a record from before start times is stopped by its pid as before, and given its leader\'s start time first (souls#6704)', async (t) => {
  const { stopOwnedChild, childAlive, childRecord } = await import('./process.mjs'); const h = home(t);
  mkdirSync(area(h), { recursive: true });
  const leaderStarted = Date.parse('2026-12-07T10:00:00Z'), d = new Date(leaderStarted);
  const lstart = `${d.toDateString().slice(0, 8)}${String(d.getDate()).padStart(2, ' ')} ${d.toTimeString().slice(0, 8)} ${d.getFullYear()}`;
  const runs = {
    win32: { live: new Set([400, 401]), exec(file, args) {
      if (file === 'powershell.exe') return JSON.stringify([{ ProcessId: 400, ParentProcessId: 4, Started: leaderStarted }, { ProcessId: 401, ParentProcessId: 400, Started: leaderStarted + 5 }]);
      assert.equal(file, 'taskkill.exe'); this.live.delete(Number(args[1])); return '';
    } },
    linux: { live: new Set([400, -400]), exec(file) { assert.equal(file, 'ps'); return `${lstart}\n`; } },
  };
  for (const [platform, run] of Object.entries(runs)) {
    writeFileSync(join(area(h), 'child.json'), JSON.stringify({ pid: 400, turnId: 'legacy' }));
    const exec = run.exec.bind(run);
    const kill = (pid, signal) => { if (!run.live.has(pid)) throw Object.assign(new Error('gone'), { code: 'ESRCH' }); if (signal) { run.live.delete(pid); run.live.delete(-pid); } };
    assert.equal(childAlive(h, { platform, exec, kill }), true, platform);
    assert.equal(childRecord(h).started, leaderStarted, `${platform}: the leader's own start time is kept for the next stop`);
    assert.equal(await stopOwnedChild(h, { platform, exec, kill, waitMs: 0 }), true, platform);
    assert.equal(run.live.size, 0, `${platform}: the legacy turn was stopped`);
    assert.equal(existsSync(join(area(h), 'child.json')), false, platform);
  }
});
test('off cannot report success while a process group remains after cleanup', async (t) => {
  const h = home(t); mkdirSync(area(h), { recursive: true });
  writeFileSync(join(area(h), 'child.json'), JSON.stringify({ pid: 400001, started: Date.now(), turnId: 'stubborn' }));
  const result = await awayCommand(['off'], { home: h, souls: [], platform: 'linux', kill: () => {}, exec: () => '', waitMs: 0, remove: async () => ({ removed: true }) });
  assert.equal(result.ok, false); assert.equal(result.code, 'away-turn-stopping');
});
test('off leaves no saved agent PATH, harness or command behind', async (t) => {
  const h = home(t), options = { home: h, souls: [], env: { PATH: '/usr/bin' }, script: 'stand-in', resolveHarness: () => process.execPath,
    install: async () => ({ platform: 'darwin' }), remove: async () => ({ removed: true }) };
  await awayCommand(['on', '--harness', 'codex'], options);
  assert.equal(readState(h).path, '/usr/bin');
  assert.equal((await awayCommand(['off'], options)).ok, true);
  const state = readState(h);
  for (const key of ['path', 'harness', 'command']) assert.equal(key in state, false, key);
  // The state that enables away already names the agent to launch; a failed install leaves none of it behind.
  let enabledWithout = false;
  const failing = { ...options, ask: async (_, req) => { if (req.do === 'mode' && req.enabled && !readState(h).command) enabledWithout = true; return { ok: true }; },
    install: async () => { throw new Error('scheduler refused'); } };
  await assert.rejects(awayCommand(['on', '--harness', 'codex'], { ...failing, souls: ['s_a'] }), /scheduler refused/);
  assert.equal(enabledWithout, false);
  const after = readState(h); assert.equal(after.enabled, false);
  for (const key of ['path', 'harness', 'command']) assert.equal(key in after, false, key);
});
test('the turn PATH keeps only absolute entries', () => {
  const parts = turnPath(['.', 'bin', '/usr/bin', ''].join(delimiter)).split(delimiter);
  assert.deepEqual(parts, [dirname(process.execPath), '/usr/bin']);
});
