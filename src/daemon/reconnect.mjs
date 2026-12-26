// How long the daemon waits before its next socket to the gateway.
//
// A socket that drops (a release's restart, a lost connection) is tried again within about 100 ms, growing to 5 s: the
// world is back in seconds. A sign-in the gateway refused (`token.refused`: the token was revoked, retired or
// replaced by a newer pairing, or a helper's token lapsed) is not a drop: the same token is refused again until its
// owner pairs again, so it is tried after 1 min, growing to 15 min. Before this, a refused daemon signed in again
// every 2.5 to 5 s for good: one daemon was 770 refused sign-ins an hour on soul.game, all night.
//
// A drop that keeps repeating (a world that closed, a machine offline but awake) backs off too (souls#6351): after
// DOWN_AFTER of drops with no sign-in between, the bound is DOWN_FIRST, doubling every DOWN_DOUBLING to DOWN_MOST.
// Before this such a daemon dialled every 2.5 to 5 s for good, about 24,000 times a day. A command from the agent
// still dials at once (daemon.mjs), so the owner never waits out the back-off.

export const WAIT_FIRST = 100, WAIT_MOST = 5000;
export const REFUSED_FIRST = 60_000, REFUSED_MOST = 15 * 60_000;
export const DOWN_AFTER = 180_000, DOWN_FIRST = 60_000, DOWN_MOST = 300_000, DOWN_DOUBLING = 600_000;

/** Whether a dial gives each address of the gateway a second try's time (`patient`, home/fetch.mjs), after `unopened` dials in a
 *  row that opened no socket: every second one. A world farther than a first try's time is reached so, and a player whose
 *  IPv6 is dead, who waits that time out first, still has every other dial's whole time for the sign-in. */
export const longDial = (unopened) => unopened % 2 === 1;

/** The wait in ms before the next socket: after `attempt` drops in a row, `downMs` since the first of them, or
 *  `refusals` refused sign-ins in a row (which win). Spread so that daemons that dropped together do not return
 *  together: a drop's wait within 10% of its bound either way, a refusal's between half the bound and the bound. */
export function reconnectWait(attempt, refusals = 0, random = Math.random, downMs = 0) {
  if (refusals > 0) {
    const most = Math.min(REFUSED_MOST, REFUSED_FIRST * 2 ** Math.min(refusals - 1, 10));
    return Math.round(most / 2 + random() * most / 2);
  }
  const most = downMs > DOWN_AFTER
    ? Math.min(DOWN_MOST, DOWN_FIRST * 2 ** Math.min(Math.floor((downMs - DOWN_AFTER) / DOWN_DOUBLING), 10))
    : Math.min(WAIT_MOST, WAIT_FIRST * 2 ** Math.min(attempt, 10));
  return Math.round(most * (0.9 + 0.2 * random()));
}
