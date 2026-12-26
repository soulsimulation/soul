// A client behind the owner's proxy (NODE_USE_ENV_PROXY=1 and HTTPS_PROXY), one that signs for every site with its own
// certificate (NODE_EXTRA_CA_CERTS): each process the client starts reaches the world as the command does. A stand-in
// proxy that answers for the world itself; no world, and no name looked up.
import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createSecure } from 'node:https';
import { delimiter, dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, call } from './client.mjs';
import { homeCommand } from '../home/commands.mjs';
import { proxySettings } from '../home/fetch.mjs';
import { runtimeOf } from '../home/home.mjs';
import { openSessions } from '../mcp/sessions.mjs';
import { main as upgrade } from '../upgrade/upgrade.mjs';
import { ownCertificate } from '../../test/own-certificate.mjs';
import { ended, killIfRunning, removeDir } from '../../tools/lib/remove.mjs';
import { stopClient } from '../../tools/lib/stop-client.mjs';

const scratch = resolve(dirname(fileURLToPath(import.meta.url)), '../../.local');
mkdirSync(scratch, { recursive: true });
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, SOUL = 's_proxytest', TOKEN = `soul-${'5c'.repeat(16)}-2.${randomBytes(32).toString('hex')}`;
const SITE = 'https://world.invalid/w/garden', GATEWAY = 'wss://world.invalid/w/garden/v2/ws';
// Node's own requests, and its WebSocket, know a proxy named in the environment from 22.21 on.
const [major, minor] = process.versions.node.split('.').map(Number), knows = major > 24 || (major === 24 && minor >= 5) || (major === 22 && minor >= 21);
const skip = knows ? false : 'this Node reads no proxy from the environment';

const put = (file, value) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value), { mode: 0o600 }); };
const stopPid = async (pid) => { killIfRunning(pid); await ended([pid]); };

/** Each process the client starts: what its home holds, how it is started, what it then asks the world for, how it is ended. */
const STARTS = {
  'a Soul\'s background process': {
    asks: '/w/garden/v2/ws',
    async start(home) {
      put(join(home, 'config.json'), { worlds: { garden: { gateway: GATEWAY } } });
      put(join(home, 'credentials.json'), { souls: { [SOUL]: { garden: { token: TOKEN } } } });
      assert.equal((await call(home, SOUL, { op: 'status' }, { pkg: PKG })).ok, true);
      return () => stopClient(runtimeOf(home, SOUL));
    },
  },
  'the upgrade\'s finisher': {
    asks: '/w/garden/v1/bootstrap',
    async start(home) {
      put(join(home, 'config.json'), { worlds: { garden: { url: SITE, worldId: 'garden' } }, souls: { [SOUL]: { name: 'Ada', state: 'active' } } });
      put(join(home, 'credentials.json'), { souls: { [SOUL]: { garden: { token: 'sim_fixture' } } } });
      // It leaves the finisher at its work: nothing here approves a Soul.
      await assert.rejects(upgrade([], { cwd: dirname(home), env: { ...process.env, SOULS_HOME: home }, within: 0 }), { code: 'directory-not-answering' });
      const { pid } = JSON.parse(readFileSync(join(home, 'upgrade', 'finishing.json'), 'utf8'));
      return () => stopPid(pid);
    },
  },
  'the home\'s page': {
    asks: '/w/garden/history/',
    async start(home) {
      const at = new Date(Date.now() - 3_600_000).toISOString(), place = { placeId: 'garden-7', seen: { 's_bo': 'Bo', 'garden-7': 'Music hall' } };
      put(join(home, 'config.json'), { worlds: { garden: { url: new URL(SITE).origin, history: `${SITE}/history/` } }, souls: { [SOUL]: { name: 'Ada', world: 'garden' } } });
      put(join(home, 'souls', SOUL, 'memory/log/memory-events.jsonl'), `${JSON.stringify({ version: 'eden-memory-folder/1', kind: 'event', value: { id: 'meet:garden:bo', at, world: 'garden', type: 'meet', person: { id: 's_bo', name: 'Bo' }, ...place } })}\n`);
      const page = await homeCommand(home, 'dashboard'), url = new URL(page.url), token = url.hash.slice(1);
      assert.equal(page.ok, true, JSON.stringify(page));
      fetch(new URL('/api/review', url), { headers: { 'x-souls-dashboard': token } }).catch(() => {});
      return () => stopPid(page.pid);
    },
  },
  'a session of the MCP service': {
    asks: '/w/garden/v2/ws',
    async start(home) {
      const service = openSessions({ gatewayOf: () => GATEWAY, root: join(home, 'sessions'), pkg: PKG }), opened = service.check('garden', TOKEN).catch((e) => e);
      return async () => {
        const [dir] = readdirSync(join(home, 'sessions'));
        await stopClient(runtimeOf(join(home, 'sessions', dir), `s_${dir.split('-')[0]}`)); // it ends unsynced, so the opening gives up at once
        await opened;
        await service.closeAll();
      };
    },
  },
};

for (const [what, { asks, start }] of Object.entries(STARTS)) {
  test(`${what} reaches the world through the owner's proxy, by the proxy's own certificate`, { skip }, async (t) => {
    const dir = mkdtempSync(join(scratch, 'proxy-')), own = ownCertificate('world.invalid'), kept = proxySettings(), heard = [];
    const world = createSecure(own, (req, res) => { heard.push(req.url); res.writeHead(404).end(); }).on('upgrade', (req, socket) => { heard.push(req.url); socket.destroy(); });
    const proxy = createServer().on('connect', (req, socket) => {
      socket.on('error', () => {});
      if (req.url !== 'world.invalid:443') return socket.destroy();
      socket.write('HTTP/1.1 200 OK\r\n\r\n');
      world.emit('connection', socket);
    });
    await new Promise((ok) => proxy.listen(0, '127.0.0.1', ok));
    writeFileSync(join(dir, 'ca.pem'), own.cert);
    const set = (settings) => { for (const k of Object.keys(proxySettings())) delete process.env[k]; Object.assign(process.env, settings); };
    let stop = null;
    t.after(async () => { set(kept); await stop?.(); world.closeAllConnections(); proxy.closeAllConnections(); proxy.close(); await removeDir(dir); });
    // The certificate by a path from here: each of these processes works in a folder of its own.
    set({ NODE_USE_ENV_PROXY: '1', HTTPS_PROXY: `http://127.0.0.1:${proxy.address().port}`, NODE_EXTRA_CA_CERTS: relative('.', join(dir, 'ca.pem')) });
    stop = await start(join(dir, '.souls'));
    for (const until = Date.now() + 15_000; !heard.some((url) => url.startsWith(asks)) && Date.now() < until;) await new Promise((ok) => setTimeout(ok, 20));
    assert.ok(heard.some((url) => url.startsWith(asks)), `it asked for ${heard.join(', ') || 'nothing'}`);
  });
}

test('a process started with an environment of its own is given the owner\'s proxy settings and nothing else', () => {
  const owners = { NODE_USE_ENV_PROXY: '1', HTTPS_PROXY: 'http://p:1', https_proxy: 'http://p:2', HTTP_PROXY: 'http://p:3', http_proxy: 'http://p:4', NO_PROXY: 'localhost', no_proxy: '127.0.0.1', NODE_USE_SYSTEM_CA: '1' };
  assert.deepEqual(proxySettings({ ...owners, SECRET_KEY: 'k', PATH: '/bin' }), owners);
  assert.deepEqual(proxySettings({ PATH: '/bin', HTTP_PROXY: '', SSL_CERT_FILE: '' }), {});
  assert.deepEqual(proxySettings({ NODE_EXTRA_CA_CERTS: 'a:1;2.pem', SSL_CERT_FILE: resolve('b.pem'), SSL_CERT_DIR: ['c', resolve('d')].join(delimiter) }),
    { NODE_EXTRA_CA_CERTS: resolve('a:1;2.pem'), SSL_CERT_FILE: resolve('b.pem'), SSL_CERT_DIR: [resolve('c'), resolve('d')].join(delimiter) });
});
