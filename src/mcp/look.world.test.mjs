// soul#229 / souls#6242: a freshly approved name follows the hosted connector into the ordinary daemon arrival.
// Real kit world and gateway, isolated homes, and a stand-in directory approving only this test's seeded tokens.
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { basename, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { mcpService } from './server.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const root = resolve(import.meta.dirname, '../..');
const bin = (name) => process.env[name.toUpperCase()] ?? join(root, 'kit/bin/linux-x64', name);
const pkg = process.env.SOULS_REPLICA_PKG ?? join(root, 'kit/lib');
const scratch = join(root, '.local/229');
mkdirSync(scratch, { recursive: true });
const dir = mkdtempSync(join(scratch, 'look-')), sessionsRoot = join(dir, 'sessions');
const procs = [], servers = [];
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
let service, base, gateway, available = true, tokens, approvalToken, directory, rpcId = 0;
function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, BRAIN_MODE: 'fake' } });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok(m); };
    p.stdout.on('data', take); p.stderr.on('data', take);
    p.on('exit', (code) => ready || code ? fail(new Error(`${path} exited ${code}: ${out}`)) : ok(out));
  });
}
async function listen(handler) {
  const server = createServer(handler); servers.push(server);
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return `http://127.0.0.1:${server.address().port}`;
}
async function waitFor(f) {
  const until = Date.now() + 15_000;
  for (;;) { const got = await f(); if (got) return got; assert.ok(Date.now() < until, 'world answered within the fixture deadline'); await sleep(50); }
}
function openService() {
  service = mcpService({ root: sessionsRoot, pkg, idleMs: 2000, gatewayOf: () => available ? gateway : null, directoryOf: () => directory });
}
const form = (body) => ({ method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
async function authorize({ name = 'Ada', soul = '' } = {}) {
  const redirect = 'https://app.example/callback', verifier = randomBytes(32).toString('base64url');
  const reg = await (await fetch(`${base}/w/local/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ redirect_uris: [redirect] }) })).json();
  const posted = await fetch(`${base}/w/local/oauth/authorize`, form({ response_type: 'code', client_id: reg.client_id, redirect_uri: redirect,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', name, soul }));
  assert.equal(posted.status, 303, await posted.text());
  const back = await waitFor(async () => { const r = await fetch(posted.headers.get('location'), { redirect: 'manual' }); return r.status === 302 ? new URL(r.headers.get('location')) : null; });
  const reply = await fetch(`${base}/w/local/oauth/token`, form({ grant_type: 'authorization_code', code: back.searchParams.get('code'), client_id: reg.client_id, redirect_uri: redirect, code_verifier: verifier }));
  assert.equal(reply.status, 200);
  return { ...(await reply.json()), client: reg.client_id };
}
async function rpc(token, method, params) {
  const r = await fetch(`${base}/w/local/mcp`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, params }) });
  return { status: r.status, body: await r.json() };
}
async function tool(token, name, args = {}) {
  const r = await rpc(token, 'tools/call', { name, arguments: args });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(!r.body.error, JSON.stringify(r.body));
  return JSON.parse(r.body.result.content.find((c) => c.text.startsWith('{')).text); // the first answer's line (souls#7892) is not JSON
}
function direct(token, op) {
  const home = service.sessions.dirOf('local', token);
  const soul = Object.keys(JSON.parse(readFileSync(join(home, 'config.json'))).souls ?? {})[0] ?? `s_${basename(home).split('-')[0]}`;
  return request(runtimeOf(home, soul).socket, { op });
}

before(async () => {
  await run(bin('testworld'), ['--seed', '1', '--things', '6', '--out', dir]);
  const world = join(dir, 'world'), entries = join(dir, 'entries'); mkdirSync(entries);
  writeFileSync(join(entries, 'body-humanoid.json'), readFileSync(join(root, 'kit/share/content/kinds/body/humanoid.json')));
  await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t6.facts.json'), '--dir', world, '--souls', '2', '--at', '5,5', '--entries', entries]);
  tokens = readFileSync(join(world, 'souls.tokens'), 'utf8').trim().split('\n'); approvalToken = tokens[0];
  await run(bin('worldd'), ['serve', '--dir', world], /listening /);
  const [, addr] = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(world, 'gateway.sock'), '--tokens', join(world, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(world, 'entries')], /listening (\S+)\n/);
  gateway = `ws://${addr}/v2/ws`;
  directory = await listen(async (req, res) => {
    for await (const _ of req) { /* only the fixture's request */ }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(req.url.endsWith('/request') ? { code: 'ABCD-EFGH', link: '/pair', interval: 1 } : { token: approvalToken }));
  });
  openService(); base = await listen((req, res) => service.handle(req, res));
});
after(async () => {
  await service?.close();
  for (const server of servers) server.close();
  await stopThenRemove(procs, dir);
});

test('soul#229: approved first arrival, readable look parity, and no rejoin after idle or service restart', async () => {
  // The raw-token path has no chosen name: it must remain outside the world, even after synchronization.
  const outside = await tool(tokens[1], 'eden_look');
  assert.match(outside.not_in_world, /needs a name first/);
  assert.ok(outside.here.includes('the hall'), 'current names are readable even in the bodyless fallback');

  const grant = await authorize();
  available = false;
  assert.equal((await rpc(grant.access_token, 'initialize', {})).status, 404, 'failed first open');
  await service.close(); openService(); available = true;
  const renewed = await (await fetch(`${base}/w/local/oauth/token`, form({ grant_type: 'refresh_token', refresh_token: grant.refresh_token, client_id: grant.client }))).json();
  const token = renewed.access_token;
  const [initial, concurrent] = await Promise.all([tool(token, 'eden_look'), tool(token, 'eden_status')]);
  assert.equal(concurrent.ok, true);
  assert.doesNotMatch(initial.not_in_world ?? '', /needs a name first/);
  // Opening waits for sync; arrival can still be pending, and its ordinary status must say so truthfully.
  if (initial.not_in_world) assert.match(initial.not_in_world, /arriving/);
  await waitFor(async () => (await tool(token, 'eden_status')).body);
  assert.equal((await tool(token, 'eden_status')).sequence, 1, 'concurrent first opens send one ordinary arrival');
  const look = await tool(token, 'eden_look'), local = await direct(tokens[0], 'look');
  assert.equal(look.not_in_world, undefined);
  assert.deepEqual({ room: look.room, here: look.here, place: look.place }, { room: local.room, here: local.here, place: local.place });
  assert.notEqual(look.room.name, 'place 0');
  assert.ok(!look.here.some((name) => /^kind \d+$/.test(name)), JSON.stringify(look.here));
  assert.ok(Object.values(JSON.parse(readFileSync(join(service.sessions.dirOf('local', tokens[0]), 'config.json'))).souls).some((soul) => soul.name === 'Ada'));
  const named = await tool(token, 'eden_find', { words: 'frame stand' });
  assert.ok(named.found.some((thing) => thing.name.includes('frame stand')));

  const left = await tool(token, 'eden_act', { verbs: ['life:leave'] });
  assert.equal(left.sent, true);
  await waitFor(async () => !(await tool(token, 'eden_status')).body);
  await waitFor(() => service.sessions.open === 0); // the same approved connector, after idle expiry
  const reopened = await tool(token, 'eden_look');
  assert.ok(reopened.not_in_world);
  assert.equal((await tool(token, 'eden_status')).body, null);
  assert.equal((await tool(token, 'eden_status')).sequence, left.sequence, 'reopening sends no arrival intent');
  assert.equal(JSON.parse(readFileSync(join(service.sessions.dirOf('local', tokens[0]), 'config.json'))).souls, undefined);
  await service.close(); openService();
  assert.ok((await tool(token, 'eden_look')).not_in_world, 'consumption survives service restart');
  assert.equal((await tool(token, 'eden_status')).body, null);
  assert.equal((await tool(token, 'eden_status')).sequence, left.sequence, 'reopening sends no arrival intent');

  // Re-authorizing that intentionally-left existing Soul never imports the new-Soul name field.
  const existing = await authorize({ name: 'must not arrive', soul: `s_${tokens[0].split('.')[0].slice(5)}` });
  await service.close(); openService();
  assert.ok((await tool(existing.access_token, 'eden_look')).not_in_world);
  assert.equal((await tool(existing.access_token, 'eden_status')).body, null);
  assert.equal((await tool(existing.access_token, 'eden_status')).sequence, left.sequence);
});
