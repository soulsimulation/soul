import '../../test/guard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, utimesSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { turnPath } from './runner.mjs';
import { spawn } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import { awayStatus, dispatch, setMode } from './dispatcher.mjs';
import { awayCommand } from './away.mjs';
import { area, lock, readState, writeState } from './state.mjs';
import { daemons, reap, reapable } from '../home/daemons.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';
const root = fileURLToPath(new URL('../../.local/5749/', import.meta.url)); mkdirSync(root, { recursive: true });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/** Stops a detached child and its group; Windows has no process groups, so there it stops the child by its handle. */
const stop = (c) => { try { if (process.platform === 'win32') c.kill('SIGKILL'); else process.kill(-c.pid, 'SIGKILL'); } catch {} };
function home(t) { const h = mkdtempSync(join(root, 'recovery-')); t.after(() => removeDir(h)); return h; }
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
  const on = awayCommand(['on', '--harness', 'codex', '--model', 'default'], options); await ready;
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
/** Windows' process table as away/process.mjs `windowsTable` reads it: pid, parent, start in ms, working set, no command line. */
const table = (...rows) => rows.map(([pid, parent, started]) => `${pid}\t${parent}\t${started}\t4096\t`).join('\r\n');
test('Windows orphan cleanup enumerates descendants and taskkills each live branch with tree flag', async (t) => {
  const { stopOwnedChild } = await import('./process.mjs'); const h = home(t);
  mkdirSync(area(h), { recursive: true }); writeFileSync(join(area(h), 'child.json'), JSON.stringify({ pid: 400, started: 1000, turnId: 'windows-orphan' }));
  const live = new Set([401, 402, 403]), commands = [];
  const exec = (file, args) => {
    commands.push({ file, args });
    // 403 names 400 as its parent but is older than the leader: an earlier holder of that pid was its parent.
    if (file === 'powershell.exe') return table([401, 400, 1010], [402, 401, 1020], [403, 400, 500]);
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
    if (file === 'powershell.exe') return table([400, 4, newer], [401, 400, newer + 5]);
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
test('a turn recorded by its number alone, from before start times were kept, is never ended: off and reap say what it is', async (t) => {
  const { stopOwnedChild, childAlive, childRecord } = await import('./process.mjs'); const h = home(t);
  mkdirSync(area(h), { recursive: true });
  const started = Date.parse('2026-12-07T10:00:00Z'), d = new Date(started);
  const lstart = `${d.toDateString().slice(0, 8)}${String(d.getDate()).padStart(2, ' ')} ${d.toTimeString().slice(0, 8)} ${d.getFullYear()}`;
  for (const platform of ['win32', 'linux']) {
    const record = { pid: 400, turnId: 'legacy' }, ended = [], live = new Set([400, 401, -400]);
    const file = join(area(h), 'child.json'), written = (ms) => { writeFileSync(file, JSON.stringify(record)); utimesSync(file, ms / 1000, ms / 1000); };
    written(started + 5000);
    const exec = (file, args) => {
      if (file === 'powershell.exe') return table([400, 4, started], [401, 400, started + 5]);
      if (file === 'ps') return `${lstart}\n`;
      ended.push(args); return '';
    };
    const kill = (pid, signal) => { if (!live.has(pid)) throw Object.assign(new Error('gone'), { code: 'ESRCH' }); if (signal) ended.push([pid, signal]); };
    const options = { platform, exec, kill, waitMs: 0 };
    assert.equal(childAlive(h, options), true, `${platform}: while it runs, no other turn starts beside it`);
    assert.equal(await stopOwnedChild(h, options), false, platform);
    const off = await awayCommand(['off'], { home: h, souls: [], ...options, remove: async () => ({ removed: true }) });
    assert.equal(off.ok, false); assert.match(off.say, /process number, 400\. .*started at 2026-12-07T10:00:00.*may be another program.*away\/child\.json/, platform);
    const reaped = await reap({ home: h, list: () => [], ...options });
    assert.deepEqual([reaped.ok, reaped.orphanTurnsStopped, reaped.failed.map((f) => [f.pid, f.code])], [false, [], [[400, 'away-turn-unproven']]], platform);
    assert.match(reaped.say, /may be another program/);
    const listed = await daemons({ home: h, list: () => [], ...options });
    assert.deepEqual([listed.orphanTurns.map((c) => c.pid), 'then' in listed], [[400], false], `${platform}: nobody is sent to reap for it`);
    writeState(h, { ...readState(h), enabled: true, job: { platform } });
    const status = await awayStatus({ home: h, souls: [], ...options, jobLoaded: async () => true });
    assert.deepEqual([status.running, status.code], [false, 'away-turn-unproven'], platform); assert.match(status.say, /may be another program/);
    for (const said of [status.runs.say, status.summary.find((l) => l.startsWith('Next turn: '))]) { assert.match(said, /none until this is settled.*may be another program/); assert.doesNotMatch(said, /not loaded/); }
    assert.deepEqual(ended, [], `${platform}: nothing was signalled or killed`);
    assert.deepEqual(childRecord(h), record, `${platform}: its record is not given a start time that may be another program's`);
    // The record was written as its turn began: a process at its number that started after that is another program.
    written(started - 5000);
    assert.equal(childAlive(h, options), false, `${platform}: another program at the number holds up no turn`);
    assert.equal(await stopOwnedChild(h, options), true, platform);
    assert.deepEqual([existsSync(file), ended], [false, []], `${platform}: the record goes, and nothing was signalled or killed`);
    written(started + 5000);
    live.clear();
    assert.equal(await stopOwnedChild(h, options), true, `${platform}: once nothing runs under the number, the record goes`);
    assert.equal(existsSync(join(area(h), 'child.json')), false, platform);
  }
});
test('an unreadable record of a turn holds the next one no longer than that turn may run, and status says it', async (t) => {
  const h = home(t), file = join(area(h), 'child.json'), signals = [], minutes = 60_000;
  const options = { home: h, souls: ['s_a'], ask: async () => ({ ok: true }), platform: 'linux', exec: () => '', waitMs: 0, jobLoaded: async () => true,
    kill: (pid, signal) => { signals.push([pid, signal]); }, remove: async () => ({ removed: true }) };
  await setMode(options, true); writeState(h, { ...readState(h), job: { platform: 'linux' } });
  const cut = (text, ago) => { writeFileSync(file, text); const at = (Date.now() - ago) / 1000; utimesSync(file, at, at); };
  const takes = () => { const release = lock(h); release?.(); return release !== null; };
  for (const text of ['{"pid":40', '', '\0\0\0\0']) {
    cut(text, 1 * minutes);
    assert.equal(takes(), false, 'its turn may still run');
    assert.equal((await dispatch({ ...options, run: () => assert.fail('no second turn beside it') })).reason, 'turn-running');
    const status = await awayStatus(options);
    assert.deepEqual([status.ok, status.running, status.code], [true, false, 'away-record-unreadable']);
    const until = /before (\S+); then Away goes on by itself/.exec(status.say)[1], left = Date.parse(until) - Date.now();
    assert.ok(left > 19 * minutes && left < 21 * minutes, `the default limit of 20 minutes and one more, from the record's time: ${left}`);
    for (const said of [status.say, status.runs.say]) assert.match(said, /away\/child\.json in this home, cannot be read .*owner can remove that file/);
    cut(text, 22 * minutes);
    assert.equal(takes(), true, 'its turn is over');
    assert.deepEqual([(await awayStatus(options)).running, (await awayStatus(options)).code], [true, undefined]);
  }
  writeState(h, { ...readState(h), turnLimitMin: 45 }); assert.equal(takes(), false, 'the owner lets a turn run 45 minutes');
  cut('{', -600 * minutes); assert.equal(takes(), true, 'a time the clock has yet to reach holds nothing');
  cut('{', 1 * minutes);
  const off = await awayCommand(['off'], options);
  assert.equal(off.ok, false); assert.match(off.say, /cannot be read/); assert.equal(existsSync(file), true);
  cut('{', 50 * minutes);
  assert.equal((await awayCommand(['off'], options)).ok, true); assert.equal(existsSync(file), false, 'the record goes with it');
  assert.deepEqual(signals, [], 'nothing is signalled or killed');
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
  await awayCommand(['on', '--harness', 'codex', '--model', 'default'], options);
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
