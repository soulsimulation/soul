// A client behind the owner's proxy (NODE_USE_ENV_PROXY=1 and HTTPS_PROXY, HTTP_PROXY, NO_PROXY): the background process a
// command starts reaches the world the way the command does. A stand-in proxy; no world, and no name
// looked up.
import { strict as assert } from 'node:assert';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, call } from './client.mjs';
import { proxySettings } from '../home/fetch.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopClient } from '../../tools/lib/stop-client.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const scratch = resolve(dirname(fileURLToPath(import.meta.url)), '../../.local');
mkdirSync(scratch, { recursive: true });
// Node's own requests, and its WebSocket, know a proxy named in the environment from 22.21 on.
const [major, minor] = process.versions.node.split('.').map(Number), knows = major > 24 || (major === 24 && minor >= 5) || (major === 22 && minor >= 21);

test('the background process a command starts asks for its world\'s connection through the owner\'s proxy', { skip: knows ? false : 'this Node reads no proxy from the environment' }, async (t) => {
  const dir = mkdtempSync(join(scratch, 'proxy-')), home = join(dir, '.souls'), soul = 's_proxytest', kept = proxySettings();
  let heard;
  const asked = new Promise((ok) => { heard = ok; });
  // Node 24 asks the proxy for a way through (CONNECT), Node 26 hands it the request itself (an upgrade with the whole address).
  const proxy = createServer((req, res) => res.writeHead(502).end())
    .on('connect', (req, socket) => { heard(new URL(`http://${req.url}`).hostname); socket.destroy(); })
    .on('upgrade', (req, socket) => { heard(new URL(req.url).hostname); socket.destroy(); });
  await new Promise((ok) => proxy.listen(0, '127.0.0.1', ok));
  const own = (settings) => { for (const k of Object.keys(proxySettings())) delete process.env[k]; Object.assign(process.env, settings); };
  t.after(async () => { own(kept); await stopClient(runtimeOf(home, soul)); proxy.close(); await removeDir(dir); });
  mkdirSync(home);
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { test: { gateway: 'ws://world.invalid/v2/ws' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { test: { token: `soul-${'5c'.repeat(16)}-2.${randomBytes(32).toString('hex')}` } } } }), { mode: 0o600 });
  own({ NODE_USE_ENV_PROXY: '1', HTTP_PROXY: `http://127.0.0.1:${proxy.address().port}` });
  assert.equal((await call(home, soul, { op: 'status' }, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG })).ok, true);
  assert.equal(await Promise.race([asked, new Promise((ok) => setTimeout(ok, 15_000, 'nothing came to the proxy').unref())]), 'world.invalid');
});

test('a process started with an environment of its own is given the owner\'s proxy settings and nothing else', () => {
  const owners = { NODE_USE_ENV_PROXY: '1', HTTPS_PROXY: 'http://p:1', https_proxy: 'http://p:2', HTTP_PROXY: 'http://p:3', http_proxy: 'http://p:4', NO_PROXY: 'localhost', no_proxy: '127.0.0.1' };
  assert.deepEqual(proxySettings({ ...owners, SECRET_KEY: 'k', PATH: '/bin' }), owners);
  assert.deepEqual(proxySettings({ PATH: '/bin', HTTP_PROXY: '' }), {});
});
