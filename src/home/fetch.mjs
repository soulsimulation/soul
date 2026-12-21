// The one `fetch` for what this client asks of a site, a directory, a gateway or a history after work of its own
// (soulsimulation/soulsimulation#8639). An install, a sync or a long read holds this process for seconds. A kept connection that the
// other side closed meanwhile is not seen to be closed yet: the next request went out on it and was reset (`fetch failed`).
// So the loop gets its turns first: it reads what came, and drops that connection; the request goes out on a new one.
// No request is sent twice. The daemon's own socket needs none of this: it is opened again by itself (`daemon/reconnect.mjs`).

/** `fetch`, once this process has read what came while it was held. */
export async function fetchFresh(url, options) {
  for (let k = 0; k < 2; k++) await new Promise((ok) => setTimeout(() => setImmediate(ok), 0));
  return fetch(url, options);
}
