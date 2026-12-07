// A test's way to stop a Soul's running client before it removes the client's home. The client answers `stop` once
// nothing more is written there, but its process still works in its runtime folder and holds its log open until it
// ends; Windows removes no folder a running process holds (EBUSY). So the process is waited for, by the pid its lock
// named before the stop (the lock is released before the answer).
import { readFileSync } from 'node:fs';
import { request } from '../../src/daemon/client.mjs';

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/** Stops the client at `rt` (a `runtimeOf`) and waits up to `within` ms for its process to end; its answer, or null. */
export async function stopClient(rt, within = 5000) {
  let pid = null;
  try { pid = JSON.parse(readFileSync(rt.lock, 'utf8')).pid; } catch { /* no client holds it */ }
  const said = await request(rt.socket, { op: 'stop' }).catch(() => null);
  if (Number.isSafeInteger(pid) && pid > 0 && pid !== process.pid) {
    for (const until = Date.now() + within; alive(pid) && Date.now() < until;) await new Promise((r) => setTimeout(r, 20));
  }
  return said;
}
