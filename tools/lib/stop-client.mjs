// A test's way to stop a Soul's running client before it removes the client's home. The client answers `stop` once
// nothing more is written there, but its process still works in its runtime folder and holds its log open until it
// ends; Windows removes no folder a running process holds (EBUSY). So the process is waited for, by the pid its lock
// named before the stop (the lock is released before the answer). One still running after that is a leak and throws:
// the home is then not removed, and no retry hides it (souls#6926). Its folder may stay held a moment after it ends
// on Windows; `removeDir` (tools/lib/remove.mjs) waits that out.
import { readFileSync } from 'node:fs';
import { request } from '../../src/daemon/client.mjs';

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/** Stops the client at `rt` (a `runtimeOf`) and waits up to `within` ms for its process to end; its answer, or null.
 *  Throws `client-still-running` if it has not ended by then. */
export async function stopClient(rt, within = 5000) {
  let pid = null;
  try { pid = JSON.parse(readFileSync(rt.lock, 'utf8')).pid; } catch { /* no client holds it */ }
  const said = await request(rt.socket, { op: 'stop' }).catch(() => null);
  if (Number.isSafeInteger(pid) && pid > 0 && pid !== process.pid) {
    for (const until = Date.now() + within; alive(pid) && Date.now() < until;) await new Promise((r) => setTimeout(r, 20));
    if (alive(pid)) throw Object.assign(new Error(`the client (pid ${pid}) still runs ${within} ms after its stop`), { code: 'client-still-running' });
  }
  return said;
}
