// Every client-eval runner that starts a world stops it however the run ends: on SIGINT or SIGTERM (Ctrl-C, a killed
// run) each stop registered here runs, newest first, and the process then exits 130 or 143; on any other exit (an
// uncaught error, `process.exit`) each one's quick stop, a signal sent at once, still reaches what it started. Without
// this a run killed half way left its worldd and gatewayd running.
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

/** A process group's quick stop (a world started detached, as `run.sh` is): SIGTERM to the group, else the process. */
export const signalGroup = (pid) => () => { try { process.kill(-pid, 'SIGTERM'); } catch { try { process.kill(pid, 'SIGTERM'); } catch { /* gone */ } } };
