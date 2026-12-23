// The one way this client asks a site, a directory, a gateway or a history (soulsimulation/soulsimulation#8639). It asks and answers as `fetch` does, and is not Node's `fetch`, for two faults of that:
//
// 1. An install, a sync or a long read holds this process for seconds, and fetch then offered a kept connection that
//    the other side had closed meanwhile, or was just closing: the request was reset (`fetch failed`). Its own limit for
//    an idle connection (4 s) counts only while the loop turns, so after a hold one idle for 6 s still went out.
// 2. Asked with `connection: close`, which mends the first, it can end the whole process, and nothing can catch that:
//    `assert(!this.paused)`, when the other side closes behind a large answer that fetch has paused, read or not
//    (nodejs/undici#5360; Node 22.23.5 and 24.22.3, not 26.13.1). A world's entries (1.6 MB) ended the daemon so.
//
// So this goes through node:http, which has neither: each request has a connection of its own, closed with its answer,
// and the answer is read whole before it is handed over. Only `keep` leaves connections open for the next `keep`: for
// many small files read at once, where one each would cost more than the read.
// No request is sent twice. The daemon's own socket needs none of this: it is opened again by itself (`daemon/reconnect.mjs`).

import { delimiter, resolve } from 'node:path';
import { promisify } from 'node:util';

const REDIRECTS = new Set([301, 302, 303, 307, 308]), HOPS_MOST = 20, NO_BODY = new Set([204, 205, 304]);
/** With no signal of the caller's, a request ends after this long, as fetch's did. */
const WITHIN_MS = 300_000;
const kept = new Map();

const PROXY = ['NODE_USE_ENV_PROXY', 'HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'NO_PROXY', 'no_proxy', 'NODE_USE_SYSTEM_CA'];
// Where a proxy that signs for the sites itself has its certificate. Some builds of Node read SSL_CERT_FILE and SSL_CERT_DIR unasked, the others with NODE_USE_SYSTEM_CA.
const CERTIFICATES = { NODE_EXTRA_CA_CERTS: resolve, SSL_CERT_FILE: resolve, SSL_CERT_DIR: (v) => v.split(delimiter).map((p) => p && resolve(p)).join(delimiter) };
/** The owner's proxy settings, for a process this client starts with an environment of its own: without them it asks past the proxy, or does not trust it, and reaches nothing. Paths are made whole: it may work in another folder. */
export const proxySettings = (env = process.env) => Object.fromEntries([...PROXY.map((k) => [k, (v) => v]), ...Object.entries(CERTIFICATES)].filter(([k]) => env[k]).map(([k, whole]) => [k, whole(env[k])]));

/** The connections a request uses: its own, or the kept ones. Through the owner's proxy when Node's own requests go so (NODE_USE_ENV_PROXY). */
function agentOf(lib, keep) {
  const { proxyEnv } = lib.globalAgent.options, options = proxyEnv ? { proxyEnv } : {};
  if (!keep) return new lib.Agent({ ...options, keepAlive: false });
  if (!kept.has(lib)) kept.set(lib, new lib.Agent({ ...options, keepAlive: true, timeout: 4000 }));
  return kept.get(lib);
}

/** One request and its whole answer, or its first `most` bytes and one more. Rejects with the socket's own error. */
async function ask(url, { method, headers, body, signal, keep, most }) {
  const { default: lib } = await import(url.protocol === 'https:' ? 'node:https' : 'node:http');
  return new Promise((ok, fail) => {
    const req = lib.request(url, { method, headers, signal, agent: agentOf(lib, keep) }, (res) => {
      const parts = []; let had = 0;
      const done = () => ok({ status: res.statusCode, statusText: res.statusMessage, headers: res.headersDistinct, body: Buffer.concat(parts) });
      res.on('data', (d) => {
        parts.push(d); had += d.length;
        if (had > most) { parts.push(parts.pop().subarray(0, d.length - (had - most - 1))); done(); res.destroy(); }
      });
      res.on('error', fail); // the connection lost before the answer's end, or the signal
      res.on('end', done);
    });
    req.on('error', fail);
    req.end(body);
  });
}

/** `bytes` unpacked as `content-encoding` names, the last packing first. Longer than `most` and one, unpacked, or packed in a way not known here: a failure. */
async function unpacked(bytes, encoding, most) {
  const names = (encoding ?? '').toLowerCase().split(',').map((n) => n.trim()).filter((n) => n && n !== 'identity').reverse();
  if (!bytes.length || !names.length) return bytes;
  const zlib = await import('node:zlib'), by = { gzip: zlib.gunzip, 'x-gzip': zlib.gunzip, deflate: zlib.inflate, br: zlib.brotliDecompress };
  if (!names.every((n) => Object.hasOwn(by, n))) throw new Error('the answer is packed in a way this client does not know');
  for (const n of names) bytes = await promisify(by[n])(bytes, most === Infinity ? {} : { maxOutputLength: most + 1 });
  return bytes;
}

/**
 * `fetch(url, options)` for this client: `method`, `headers`, `body` (text or bytes), `signal` and `redirect` mean what
 * they mean there, and so do its answer (a `Response`) and its failures (`fetch failed` with the `cause`, or the
 * signal's own reason: a time limit covers the whole answer). `most`: an answer longer than this is asked for as it is
 * (not packed) and cut one byte past it, for the caller to refuse; one packed all the same fails when it unpacks to more.
 */
export async function fetchFresh(url, options = {}, { keep = false, most = Infinity } = {}) {
  // What came while this process was held is read first, so a kept connection the other side has closed is dropped.
  for (let k = 0; k < 2; k++) await new Promise((ok) => setTimeout(() => setImmediate(ok), 0));
  const { signal = AbortSignal.timeout(WITHIN_MS), redirect = 'follow' } = options, headers = new Headers(options.headers);
  let at = new URL(url), method = (options.method ?? 'GET').toUpperCase(), body = options.body ?? undefined;
  const usual = { accept: '*/*', 'accept-encoding': most === Infinity ? 'gzip, deflate, br' : 'identity', 'user-agent': 'node', ...(typeof body === 'string' ? { 'content-type': 'text/plain;charset=UTF-8' } : {}) };
  for (const [name, value] of Object.entries(usual)) if (!headers.has(name)) headers.set(name, value);
  try {
    for (let hops = 0; ; hops++) {
      signal.throwIfAborted();
      if (at.username || at.password) throw new Error('an address with a name or a password in it'); // refused as fetch does
      const r = await ask(at, { method, headers: Object.fromEntries(headers), body, signal, keep, most });
      const said = new Headers(Object.entries(r.headers).flatMap(([name, values]) => values.map((v) => [name, v]))), to = said.get('location');
      if (!REDIRECTS.has(r.status) || to === null || redirect === 'manual') {
        const whole = NO_BODY.has(r.status) || method === 'HEAD' ? null : await unpacked(r.body, said.get('content-encoding'), most);
        return new Response(whole, { status: r.status, statusText: r.statusText, headers: said });
      }
      if (redirect === 'error') throw new Error('unexpected redirect');
      if (hops === HOPS_MOST) throw new Error('redirect count exceeded');
      const next = new URL(to, at);
      if (!['http:', 'https:'].includes(next.protocol)) throw new Error('a redirect to no http(s) address');
      // As fetch does: a 303, or a POST answered 301 or 302, goes on as a GET; a login never goes on to another origin.
      if ((r.status === 303 && method !== 'HEAD') || (r.status < 303 && method === 'POST')) {
        method = 'GET'; body = undefined;
        for (const h of ['content-type', 'content-length', 'content-encoding', 'content-language', 'content-location']) headers.delete(h);
      }
      if (next.origin !== at.origin) for (const h of ['authorization', 'proxy-authorization', 'cookie', 'host']) headers.delete(h);
      at = next;
    }
  } catch (e) {
    if (signal.aborted) throw signal.reason;
    throw new TypeError('fetch failed', { cause: e });
  }
}
