// How far the client's heap may grow over what it holds (soulsimulation/soulsimulation#8107). V8 lets a heap reach about
// four times what the last whole collection left before it does the next one. A client on Eden holds 140 MB, and among 50
// Souls reached 510 to 570 MB of heap, over 700 MB in all, in its first three minutes: garbage, not anything kept.
import { getHeapSpaceStatistics, setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

export const GROWTH_PERCENT = 30;

/** Sets it for this process, its threads too; read by V8 at each whole collection. A Node without the setting says so in
 *  one line on stderr and goes on as before (in the command line it would refuse to start). */
export const limitHeapGrowth = () => setFlagsFromString(`--heap-growing-percent=${GROWTH_PERCENT}`);

/** Trial only: once nothing was asked for `after` ms, the garbage is collected and its room given back, one time until something is asked again. */
export function giveBackWhenIdle(last, log, after = 10_000) {
  setFlagsFromString('--expose-gc');
  const gc = runInNewContext('gc'), room = () => getHeapSpaceStatistics().find((s) => s.space_name === 'new_space').space_size;
  let done = 0;
  setInterval(() => {
    const at = last();
    if (at === done || Date.now() - at < after) return;
    done = at;
    const was = process.memoryUsage(), young = room(), t0 = performance.now();
    gc({ type: 'major', flavor: 'last-resort' });
    const ms = Math.round(performance.now() - t0), now = process.memoryUsage(), mb = (b) => Math.round(b / 1048576);
    log(`trial gave back in ${ms} ms: heap ${mb(was.heapTotal)} to ${mb(now.heapTotal)} MB, new objects' room ${mb(young)} to ${mb(room())}, resident ${mb(was.rss)} to ${mb(now.rss)}`);
  }, 1000).unref();
}
