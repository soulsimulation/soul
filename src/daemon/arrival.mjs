// The one act a client sends for its Soul unasked: the `life:join` a new Soul comes into the world by, with its name
// (daemon.mjs `arrive`). It goes once, and is written down before it goes. So where it was lost, its number is all that is
// left of it: the world or this client stopped before the world had taken it. Whether it can still land is read here.

/** What a new Soul's join takes at most, from sent to its body here, ms. */
export const ARRIVES_MS = 30_000;

/** How the client's own join stands while its Soul has no body here:
 *  - `held`: it goes with the sign-in;
 *  - `going`: it went on the connection there is now, less than ARRIVES_MS ago;
 *  - `refused`: the world, or this client for it, said no;
 *  - `landed`: the world took it, longer ago than that, and the body is not here (it has left since);
 *  - `lost`: nobody will answer it. It went on a connection that is gone or from a run of the client before this one, or
 *    this connection has been silent about it too long.
 *  `held` and `here`: it waits for the sign-in, it went on this connection; `answer`: the last it had in this run;
 *  `ms`: since it went, null when another run sent it. */
export function joinStands({ held, here, answer, ms }) {
  if (held) return 'held';
  if (answer === 'refused' || answer === 'unread') return 'refused';
  const soon = ms !== null && ms < ARRIVES_MS;
  if (answer === 'receipt') return soon ? 'going' : 'landed';
  return here && soon ? 'going' : 'lost';
}
