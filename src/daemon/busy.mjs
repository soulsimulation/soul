// soulsimulation/soulsimulation#8391: where the daemon's loop is held. Each named section of work that runs without
// yielding (a frame from the world, a command's answer, a save of daemon.json, the beat) is timed; `status` gives each
// section's longest run and its total, this minute and the last (`busy`), and a run of LOGGED_MS or more is logged
// once, by name (`busy: save took 2310 ms`). It measures; it changes nothing.

/** A run of a section this long or longer is logged. */
export const LOGGED_MS = 1000;

/**
 * The sections' timer: `time(name, f)` runs `f` and counts how long it held the loop. `snapshot()` gives
 * `{ sections: { name: { worstMs, totalMs, runs } }, last: {...} }`, this minute's and the last's.
 */
export function makeBusy({ log = () => {}, now = () => performance.now(), clock = Date.now, logged = LOGGED_MS } = {}) {
  let minute = new Map(), last = new Map(), since = clock();
  const roll = () => {
    const t = clock();
    if (t - since < 60_000) return;
    last = minute; minute = new Map(); since = t;
  };
  function count(name, ms) {
    roll();
    const s = minute.get(name) ?? { worstMs: 0, totalMs: 0, runs: 0 };
    s.worstMs = Math.max(s.worstMs, Math.round(ms)); s.totalMs += ms; s.runs++;
    minute.set(name, s);
    if (ms >= logged) log(`busy: ${name} took ${Math.round(ms)} ms`);
  }
  function time(name, f) {
    const t0 = now();
    try { return f(); } finally { count(name, now() - t0); }
  }
  const shown = (m) => Object.fromEntries([...m].sort((a, b) => b[1].worstMs - a[1].worstMs)
    .map(([k, s]) => [k, { worstMs: s.worstMs, totalMs: Math.round(s.totalMs), runs: s.runs }]));
  return { time, count, snapshot: () => { roll(); return { sections: shown(minute), last: shown(last) }; } };
}
