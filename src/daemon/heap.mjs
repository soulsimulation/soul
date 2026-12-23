// How far the client's heap may grow over what it holds (soulsimulation/soulsimulation#8107). V8 lets a heap reach about
// four times what the last whole collection left before it does the next one. A client on Eden holds 140 MB, and among 50
// Souls reached 510 to 570 MB of heap, over 700 MB in all, in its first three minutes: garbage, not anything kept.
import { setFlagsFromString } from 'node:v8';

export const GROWTH_PERCENT = 30;

/** Sets it for this process, its threads too; read by V8 at each whole collection. A Node without the setting says so in
 *  one line on stderr and goes on as before (in the command line it would refuse to start). */
export const limitHeapGrowth = () => setFlagsFromString(`--heap-growing-percent=${GROWTH_PERCENT}`);
