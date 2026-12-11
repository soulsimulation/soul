// Client-eval runners stop their worlds on handled signals and JS exits: on SIGINT or SIGTERM (Ctrl-C, an interrupted
// run) each stop registered here runs, newest first, and the process then exits 130 or 143; on any other exit (an
// uncaught error, `process.exit`) each one's quick stop, a signal sent at once, still reaches what it started. Without
// this a run interrupted half way left its worldd and gatewayd running.
// In-process handlers cannot clean up after forcible termination: SIGKILL, or Node's external kill on Windows.
// Windows signal-handler coverage does not establish cleanup after such an external termination.
//
//   const off = atEnd(stop, quick)   stop: async, the full stop; quick: sync, a signal to the same processes
//   off()                            once the runner has stopped them itself

const ends = [];
let armed = false, ending = false;

async function onSignal(sig) {
  if (ending) return;
  ending = true;
  for (const e of ends.splice(0).reverse()) {
    try { await e.stop(); } catch { /* the next one still runs */ }
  }
  process.exit(sig === 'SIGINT' ? 130 : 143);
}

function onExit() {
  for (const e of ends.splice(0).reverse()) {
    try { e.quick?.(); } catch { /* gone */ }
  }
}

/** Runs `stop` (async) when the run is interrupted, and `quick` (sync) when it exits any other way, until `off()`. */
export function atEnd(stop, quick = null) {
  if (!armed) {
    armed = true;
    process.on('SIGINT', onSignal);
    process.on('SIGTERM', onSignal);
    process.on('exit', onExit);
  }
  const e = { stop, quick };
  ends.push(e);
  return () => { const i = ends.indexOf(e); if (i >= 0) ends.splice(i, 1); };
}

/** Register each child before startup waits. Ownership ends with that ChildProcess, never with a reusable PID. */
export async function startOwnedWorld(startWorld, options = {}) {
  const stops = new Set();
  const stop = async () => { for (const end of [...stops].reverse()) await end(); };
  try {
    const world = await startWorld({ ...options, onSpawn(child, metadata = {}) {
      const { processGroup = false } = metadata;
      let active = true;
      const live = () => active && child.exitCode === null && child.signalCode === null;
      const signal = (name) => {
        if (!live()) return;
        if (processGroup) { try { process.kill(-child.pid, name); return; } catch { /* try the original child */ } }
        try { child.kill(name); } catch { /* gone */ }
      };
      const end = async () => {
        if (!live()) return;
        await new Promise((done) => {
          let afterKill;
          const finished = () => { clearTimeout(hard); clearTimeout(afterKill); child.off('exit', finished); done(); };
          // The shared starter's existing 15 s grace and 300 ms after SIGKILL; no longer wait is introduced.
          const hard = setTimeout(() => { signal('SIGKILL'); afterKill = setTimeout(finished, 300); }, 15_000);
          child.once('exit', finished);
          signal('SIGTERM');
        });
      };
      const off = atEnd(end, () => signal('SIGTERM'));
      const ended = () => { active = false; stops.delete(end); off(); };
      stops.add(end);
      child.once('exit', ended);
      child.once('error', () => { if (!child.pid) ended(); });
      if (!live()) ended();
      options.onSpawn?.(child, metadata);
    } });
    return { world, stop };
  } catch (error) { await stop(); throw error; }
}
