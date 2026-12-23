// The one `fetch` for what this client asks of a site, a directory, a gateway or a history after work of its own
// (soulsimulation/soulsimulation#8639). An install, a sync or a long read holds this process for seconds. A kept connection that the
// other side closed meanwhile is not seen to be closed yet: the next request went out on it and was reset (`fetch failed`).
// So the loop gets its turns first: it reads what came, and drops that connection; the request goes out on a new one.
// That does not see a connection the other side is closing at that moment, and fetch's own limit for an idle one (4 s)
// counts only while the loop turns: after a hold it still offers one idle for 6 s, just as the site closes it. So each
// request has a connection of its own, closed with its answer, and none is left for a later one to go out on. Only
// `keep` leaves it open: for many small files read at once, where a connection each would cost more than the read.
// No request is sent twice. The daemon's own socket needs none of this: it is opened again by itself (`daemon/reconnect.mjs`).

/** `fetch`, once this process has read what came while it was held, on a connection of its own unless `keep`. */
export async function fetchFresh(url, options = {}, { keep = false } = {}) {
  for (let k = 0; k < 2; k++) await new Promise((ok) => setTimeout(() => setImmediate(ok), 0));
  return fetch(url, keep ? options : { ...options, headers: { ...options.headers, connection: 'close' } });
}
