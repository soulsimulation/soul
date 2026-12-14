// soulsimulation/soulsimulation#8126: a chat app finds the thing its owner means with the acts ready to send, and acts
// on the first answer, in two calls. N2's test world seeded with one Soul, a creator and the bench's entry, served by
// `worldd serve` behind the real gateway; the creator puts a bench near the Soul; a chat app's connector (the hosted
// endpoint, signed in through a stand-in directory as look.world.test.mjs does) then calls eden_resolve "the bench"
// and eden_act with the first answer's sit act. Run with the kit's world programs, or WORLDD, GATEWAYD, TESTWORLD and
// SOULS_REPLICA_PKG naming a build. Fake minds; its own folder under .local/.
import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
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
const KINDS = join(root, 'kit/share/content/kinds');
const GOD = join(root, 'src/creator/souls-god.mjs');
const scratch = join(root, '.local/8126');
mkdirSync(scratch, { recursive: true });
const dir = mkdtempSync(join(scratch, 'resolve-')), sessionsRoot = join(dir, 'sessions');
const creator = `${randomBytes(16).toString('hex')}-1`;
const procs = [], servers = [];
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
let service, base, gateway, approvalToken, directory, godHome, rpcId = 0;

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
async function waitFor(f, ms = 20_000) {
  const until = Date.now() + ms;
  for (;;) { const got = await f(); if (got) return got; assert.ok(Date.now() < until, 'world answered within the fixture deadline'); await sleep(100); }
}
const god = (args) => {
  const r = spawnSync(process.execPath, [GOD, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: godHome, SOULS_REPLICA_PKG: pkg, BRAIN_MODE: 'fake' }, encoding: 'utf8' });
  return JSON.parse(r.stdout.trim().split('\n').at(-1));
};
const form = (body) => ({ method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
/** The chat app's sign-in (OAuth with PKCE), approved by the stand-in directory: its connector token. */
async function authorize(name = 'Ada') {
  const redirect = 'https://app.example/callback', verifier = randomBytes(32).toString('base64url');
  const reg = await (await fetch(`${base}/w/local/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ redirect_uris: [redirect] }) })).json();
  const posted = await fetch(`${base}/w/local/oauth/authorize`, form({ response_type: 'code', client_id: reg.client_id, redirect_uri: redirect,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', name, soul: '' }));
  assert.equal(posted.status, 303, await posted.text());
  const back = await waitFor(async () => { const r = await fetch(posted.headers.get('location'), { redirect: 'manual' }); return r.status === 302 ? new URL(r.headers.get('location')) : null; });
  const reply = await fetch(`${base}/w/local/oauth/token`, form({ grant_type: 'authorization_code', code: back.searchParams.get('code'), client_id: reg.client_id, redirect_uri: redirect, code_verifier: verifier }));
  assert.equal(reply.status, 200);
  return (await reply.json()).access_token;
}
let calls = 0;
async function tool(token, name, args = {}) {
  calls++;
  const r = await fetch(`${base}/w/local/mcp`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method: 'tools/call', params: { name, arguments: args } }) });
  const body = await r.json();
  assert.equal(r.status, 200, JSON.stringify(body));
  assert.ok(!body.error, JSON.stringify(body));
  return JSON.parse(body.result.content.find((c) => c.text.startsWith('{')).text); // the first answer's line (souls#7892) is not JSON
}

before(async () => {
  await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  const world = join(dir, 'world'), entries = join(dir, 'entries'); mkdirSync(entries);
  for (const f of ['body/humanoid.json', 'seating/bench.json']) cpSync(join(KINDS, f), join(entries, f.replace('/', '-')));
  await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', world, '--souls', '1', '--at', '5,5', '--entries', entries, '--creator', creator]);
  approvalToken = readFileSync(join(world, 'souls.tokens'), 'utf8').trim().split('\n')[0];
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(world, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', world], /listening /);
  const [, addr] = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(world, 'gateway.sock'), '--tokens', join(world, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(world, 'entries')], /listening (\S+)\n/);
  gateway = `ws://${addr}/v2/ws`;
  // The creator puts a bench three metres from the Soul.
  godHome = join(dir, 'god', '.souls');
  mkdirSync(join(godHome, 'kinds'), { recursive: true });
  cpSync(join(KINDS, 'seating/bench.json'), join(godHome, 'kinds', 'seating-bench.json'));
  writeFileSync(join(godHome, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } } }));
  writeFileSync(join(godHome, 'credentials.json'), JSON.stringify({ souls: { [`c_${creator}`]: { local: { token: godToken } } } }), { mode: 0o600 });
  chmodSync(join(godHome, 'credentials.json'), 0o600);
  god(['status']);
  await waitFor(async () => (await request(runtimeOf(godHome, `c_${creator}`).socket, { op: 'status' })).connected);
  const ground = god(['describe']).nodes.find((n) => /:ground$/.test(n.kind)).id;
  const placed = god(['place', 'eden:bench', '--in', ground, '--at', '8,0,5']);
  assert.equal(placed.ok, true, JSON.stringify(placed));
  directory = await listen(async (req, res) => {
    for await (const _ of req) { /* only the fixture's request */ }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(req.url.endsWith('/request') ? { code: 'ABCD-EFGH', link: '/pair', interval: 1 } : { token: approvalToken }));
  });
  service = mcpService({ root: sessionsRoot, pkg, gatewayOf: () => gateway, directoryOf: () => directory });
  base = await listen((req, res) => service.handle(req, res));
});
after(async () => {
  if (godHome) await request(runtimeOf(godHome, `c_${creator}`).socket, { op: 'stop' }).catch(() => {});
  await service?.close();
  for (const server of servers) server.close();
  await stopThenRemove(procs, dir);
});

test('#8126 A2: a chat app resolves "the bench" and sits on its first answer in two calls', async () => {
  const token = await authorize();
  // The session opens and the Soul arrives; then the owner asks for the bench.
  await tool(token, 'eden_look');
  await waitFor(async () => (await tool(token, 'eden_status')).body);
  await waitFor(async () => (await tool(token, 'eden_find', { words: 'bench' })).found?.length);
  calls = 0;
  const resolved = await tool(token, 'eden_resolve', { words: 'the bench' });
  assert.equal(resolved.ok, true, JSON.stringify(resolved));
  const [first] = resolved.found;
  assert.match(first.name, /bench/i, JSON.stringify(resolved.found));
  const sit = first.acts.find((a) => /^act sit:/.test(a));
  assert.ok(sit, `the first answer's acts offer a sit: ${JSON.stringify(first.acts)}`);
  // As the tool says: the words after `act` are eden_act's verbs; a part in [brackets] may be left out.
  const verbs = sit.replace(/\s+\[[^\]]*\]/g, '').split(/\s+/).slice(1);
  const acted = await tool(token, 'eden_act', { verbs });
  assert.equal(calls, 2, 'resolve, then act');
  assert.equal(acted.ok, true, JSON.stringify(acted));
  assert.equal(acted.sent, true, JSON.stringify(acted));
  // The world takes it: the receipt, read from the session's own client, is not refused.
  const home = service.sessions.dirOf('local', approvalToken);
  const soul = Object.keys(JSON.parse(readFileSync(join(home, 'config.json'))).souls ?? {})[0] ?? `s_${basename(home).split('-')[0]}`;
  const receipt = await waitFor(async () => { const r = await request(runtimeOf(home, soul).socket, { op: 'receipt', sequence: acted.sequence }); return r.receipt?.answers?.length ? r.receipt : null; });
  assert.ok(receipt.answers.every((a) => a.answer !== 'refused'), JSON.stringify(receipt));
  // eden_inspect reads what the bench offers, by the id resolve gave.
  const inspected = await tool(token, 'eden_inspect', { id: first.id });
  assert.equal(inspected.ok, true, JSON.stringify(inspected));
  console.log(JSON.stringify({ resolved: { name: first.name, acts: first.acts }, verbs, receipt: receipt.answers.map((a) => a.answer) }));
});
