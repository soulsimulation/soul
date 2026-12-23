// souls#6347: on Windows Node reports mode 666 for any writable file, so a test that credentials.json is mode 600
// stopped every command that needs a Soul's seat there. One helper, `seatIsPrivate`, decides: off Windows the mode
// must be 600 as before; on Windows it is not checked. Windows is faked here (the platform, and the 666 it reports),
// so this runs on any machine; on a real Windows machine the same file proves it there. It starts no world program:
// the Soul's real background process is started against a gateway on the loopback that refuses.
//
// Line endings differ by checkout on Windows: nothing here compares bytes of a checked-in file. The command socket is
// a named pipe there: the client's own `call` reaches it, never a path.

import '../../test/guard.mjs';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { removeDir } from '../../tools/lib/remove.mjs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pair } from '../pair/pair.mjs';
import { call } from '../daemon/client.mjs';
import { connectedAccounts } from '../account/account.mjs';
import { doctorCommand } from './doctor.mjs';
import { CREDENTIALS, readSeat, runtimeOf, seatIsPrivate } from './home.mjs';

const WINDOWS = process.platform === 'win32';
const grant = `soul-${'ab'.repeat(16)}-0`, ID = `s_${'ab'.repeat(16)}-0`;
const none = async () => { throw new Error('no network in this test'); };

/** Runs `f` while this process says it is on Windows. Sync only, so nothing else runs under the fake. */
function asWindows(f) {
  const was = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { ...was, value: 'win32' });
  try { return f(); } finally { Object.defineProperty(process, 'platform', was); }
}

/** A port on the loopback that nothing listens on: the gateway refuses. */
async function refusingPort() {
  const s = createServer();
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  const port = s.address().port;
  await new Promise((ok) => s.close(ok));
  return port;
}

/** A stand-in directory that approves at once and answers 404 to everything after the token. */
async function directory(t) {
  const server = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.url === '/v1/pair/request') return res.end(JSON.stringify({ code: 'BCDF-GHJK', link: 'http://127.0.0.1/pair?code=1', interval: 1 }));
      if (req.url === '/v1/pair/poll') return res.end(JSON.stringify({ token: `${grant}.${'cd'.repeat(32)}`, grant }));
      res.writeHead(404).end('{}');
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}

/** A home paired by the client's own writer, `pair`, to a world whose gateway refuses. */
async function pairedHome(t) {
  const dir = mkdtempSync(join(tmpdir(), 'seat-private-')), home = join(dir, '.souls');
  // The test ends its background process first; Windows may hold that ended process's folder a moment longer.
  t.after(() => removeDir(dir));
  const gateway = `ws://127.0.0.1:${await refusingPort()}/v2/ws`;
  const got = await pair({ home, directory: await directory(t), world: 'w', gateway, device: 'test', label: 'test', name: 'Fern', unit: 1, sleep: async () => {} });
  assert.equal(got.soul, ID);
  return { dir, home, gateway };
}

test('the helper: 600 is private; 644 is not, off Windows; on Windows the mode is not checked', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'seat-private-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, CREDENTIALS);
  writeFileSync(file, '{}', { mode: 0o600 }); chmodSync(file, 0o600);
  if (WINDOWS) {
    const said = seatIsPrivate(file);
    assert.equal(said.ok, true);
    assert.equal(said.checked, false);
  } else {
    assert.deepEqual(seatIsPrivate(file), { ok: true, mode: 0o600, checked: true });
    chmodSync(file, 0o644);
    assert.deepEqual(seatIsPrivate(file), { ok: false, mode: 0o644, checked: true });
  }
  // What Windows reports for any writable file, whatever it was written with.
  chmodSync(file, 0o666);
  const said = seatIsPrivate(file, 'win32');
  assert.equal(said.ok, true);
  assert.equal(said.checked, false);
});

test('a paired home: readSeat returns the seat; at 666 on Windows it still does, and off Windows 644 is refused as before', async (t) => {
  const { home, gateway } = await pairedHome(t);
  const seat = readSeat(home, ID);
  assert.equal(seat.world, 'w');
  assert.equal(seat.gateway, gateway);
  assert.equal(seat.grant.actor, 'soul');

  const creds = join(home, CREDENTIALS);
  chmodSync(creds, 0o666);
  assert.equal(asWindows(() => readSeat(home, ID)).world, 'w', 'Windows reports 666: the seat is read');
  assert.deepEqual(asWindows(() => connectedAccounts(home)), { ok: true, accounts: [] }, 'the account reader reads it too');
  if (!WINDOWS) {
    chmodSync(creds, 0o644);
    assert.throws(() => readSeat(home, ID), { code: 'credentials-too-open' });
    assert.throws(() => connectedAccounts(home), { code: 'credentials-too-open' });
  }
});

test('doctor: on Windows one note and no fault for the mode; off Windows --fix repairs 644', async (t) => {
  const { home } = await pairedHome(t);
  const creds = join(home, CREDENTIALS);
  chmodSync(creds, 0o666);
  const quiet = { get: none, list: () => [] };   // no world, no process table
  const told = await doctorCommand(home, [], { ...quiet, platform: 'win32' });
  assert.deepEqual(told.notes.filter((n) => n.case === 'credentials-unchecked').map((n) => n.say),
    ['On Windows the client cannot check that `credentials.json` is private; it relies on your user folder\'s own protection.']);
  assert.ok(!told.problems.some((p) => /credentials/.test(p.case)), JSON.stringify(told.problems));
  const fixedThere = await doctorCommand(home, ['--fix'], { ...quiet, platform: 'win32' });
  assert.ok(!fixedThere.fixed.some((f) => f.case === 'credentials-open'), 'no mode is claimed fixed on Windows');
  if (WINDOWS) return;
  assert.equal((await doctorCommand(home, [], quiet)).notes?.some((n) => n.case === 'credentials-unchecked') ?? false, false, 'off Windows the mode is checked: no note');
  chmodSync(creds, 0o644);
  const fixed = await doctorCommand(home, ['--fix'], quiet);
  assert.ok(fixed.fixed.some((f) => f.case === 'credentials-open'));
  assert.equal(seatIsPrivate(creds).ok, true);
});

test('the real background process starts for a paired Soul: status answers, not connected, and its log holds no "not started"', async (t) => {
  const { home } = await pairedHome(t);
  const rt = runtimeOf(home, ID);
  try {
    const status = await call(home, ID, { op: 'status' });
    assert.equal(status.ok, true, JSON.stringify(status));
    assert.equal(status.soul, ID);
    assert.equal(status.world, 'w');
    assert.equal(status.connected, false);
    assert.ok(!existsSync(rt.log) || !readFileSync(rt.log, 'utf8').includes('not started'));
  } finally {
    // Stopped, and ended, before the home is removed: `t.after` hooks run in the order added, the removal first.
    let pid = null;
    try { pid = JSON.parse(readFileSync(rt.lock, 'utf8')).pid; } catch { /* no lock: not running */ }
    await call(home, ID, { op: 'stop' }).catch(() => {});
    for (const until = Date.now() + 15_000; pid && Date.now() < until; await new Promise((ok) => setTimeout(ok, 100))) {
      try { process.kill(pid, 0); } catch { break; }
    }
  }
});
