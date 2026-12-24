// A trial, not for main: a real world from the pinned kit, its gateway and directory behind one address, and people who
// pair, approve and start as an owner does, each on the released client that is served as they come. Fake minds,
// throwaway homes, everything on this machine.
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { answer } from '../../kit/share/v2/client/served/serve.mjs';
import { KIT, programs } from '../kit.mjs';

const bin = (n) => join(programs(), n), KINDS = join(KIT, 'share/content/kinds');
export const versionOf = (d) => JSON.parse(readFileSync(join(d, 'soul-client.json'), 'utf8')).version;
const dir = mkdtempSync(join(tmpdir(), 'client-trial-')), procs = [], rows = [];
export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** What is printed: never a key or token, made up as they all are here. */
const plain = (v, n) => JSON.stringify(v)?.replace(/[0-9a-f]{48,}/g, '<hex>').slice(0, n);
export const check = (what, ok, seen) => { rows.push({ what, ok: !!ok }); console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `: ${plain(seen, 900)}`}`); };
export const note = (what, seen) => console.log(`note ${what}: ${plain(seen, 700)}`);
const base = { PATH: process.env.PATH, HOME: join(dir, 'nobody'), BRAIN_MODE: 'fake' };
mkdirSync(base.HOME);

function run(path, args, ready, env = {}) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { ...base, ...env } }); procs.push(p);
  return new Promise((ok, fail) => {
    let out = ''; const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take); p.stderr.on('data', take);
    p.on('exit', (c) => (ready ? fail(new Error(`${path} ended (${c}): ${out.slice(-2000)}`)) : ok({ code: c, out })));
  });
}
export async function waitFor(what, f, ms = 60_000) {
  let last; for (const until = Date.now() + ms; ;) {
    try { last = await f(); } catch (e) { last = { error: String(e) }; }
    if (last && !last.error) return last;
    if (Date.now() > until) { check(`waited for: ${what}`, false, last ?? null); return null; }
    await sleep(400);
  }
}

// ---- the world, its gateway and directory, and one address for all of them (as the site answers a world)
const creator = `${randomBytes(16).toString('hex')}-1`, godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
const facts = JSON.parse(readFileSync(join(dir, 'testworld-s1-t0.facts.json'), 'utf8'));
facts.kinds.push({ ref: 'e2e-bench@1', hash: Buffer.from('souls/trial/bench').toString('hex').padEnd(64, '0').slice(0, 64), name: 'eden:bench', form: 'point' });
facts.things.push({ id: 'bench-1', def: 'e2e-bench@1', ref: 'e2e-bench@1', parent: null, pose: [0, 0, 6000, 0], scale_ppm: 1_000_000, name: 'the square bench',
  slots: [{ n: 1, id: 'left', kind: 'seat', at: [-400, 465, 20], yaw: 0, capacity: 1 }, { n: 2, id: 'right', kind: 'seat', at: [400, 465, 20], yaw: 0, capacity: 1 }] });
writeFileSync(join(dir, 'facts.json'), JSON.stringify(facts));
const entries = join(dir, 'entries'), world = join(dir, 'world'); mkdirSync(entries);
for (const f of ['seating/bench.json', 'body/humanoid.json', 'calendar/entry.json', 'play/frisbee.json']) copyFileSync(join(KINDS, f), join(entries, f.replace('/', '-')));
const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'facts.json'), '--dir', world, '--souls', '0', '--at', '0,0', '--entries', entries, '--creator', creator]);
if (seeded.code !== 0) throw new Error(seeded.out);
export const letCreatorIn = () => appendFileSync(join(world, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
await run(bin('worldd'), ['serve', '--dir', world], /listening /);
const mailboxKey = join(dir, 'mailbox.key'); writeFileSync(mailboxKey, `trial-${'0'.repeat(32)}\n`);
const { m: dm } = await run(bin('directoryd'), ['--listen', '127.0.0.1:0', '--public-url', 'http://127.0.0.1:1', '--store', join(dir, 'accounts.sqlite'), '--test-sign-in',
  '--pairing', join(dir, 'pairing.sqlite'), '--gateway-tokens', join(world, 'tokens'), '--mailbox-key', mailboxKey], /listening on (\S+)\n/);
const directory = `http://${dm[1]}`;
// the window of clients as the worlds have it: the gateway refuses one under minVersion
const pinFile = join(dir, 'release.json'), WINDOW = { version: '0.6.38', minVersion: '0.6.10', supported: ['0.6.37', '0.6.36'].map((version) => ({ version })) };
writeFileSync(pinFile, JSON.stringify(WINDOW));
const { m: gm } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(world, 'gateway.sock'), '--tokens', join(world, 'tokens'), '--build', `1220${'ab'.repeat(32)}`,
  '--entries', join(world, 'entries'), '--mailbox', dm[1], '--mailbox-key', mailboxKey, '--inbox-dir', join(dir, 'inbox')], /listening (\S+)\n/, { GATEWAYD_CLIENT_PIN: pinFile });
const gate = gm[1], [gHost, gPort] = [gate.split(':')[0], Number(gate.split(':')[1])];
let serving = null;
/** The world serves the client set in `folder` from now on, with the window beside it as a Souls release has it. */
export function serve(folder) { serving = servedOf(folder); }
function servedOf(folder) {
  const at = join(dir, `served-${versionOf(folder)}`);
  if (!existsSync(at)) { cpSync(folder, at, { recursive: true }); writeFileSync(join(at, 'release.json'), JSON.stringify({ ...WINDOW, world: { release: null, protocol: 2, kit: '2.48' } })); }
  return at;
}
const servers = [];
/** One address of the world; `set()` is the client set it hands out. */
async function addressOf(set) {
const server = createServer(async (req, res) => {
  const path = req.url.split('?')[0], chunks = []; for await (const c of req) chunks.push(c);
  res.setHeader('connection', 'close');
  if (path === '/w/local/v1/bootstrap') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ world: 'local', directory: '/', gateway: '/w/local/v2/ws' })); }
  const a = path.startsWith('/w/local/') ? answer(set(), path) : null;
  if (a) { res.writeHead(a.status, { 'content-type': a.type }); return res.end(a.body); }
  const to = path.startsWith('/w/local/v2/') ? `http://${gate}${req.url.slice('/w/local'.length)}` : path.startsWith('/w/local/') ? null : `${directory}${req.url}`;
  if (!to) { res.statusCode = 404; return res.end('{}'); }
  const { host, connection, 'content-length': _l, ...headers } = req.headers;
  const r = await fetch(to, { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined }).catch(() => null);
  if (!r) { res.statusCode = 502; return res.end(); }
  const e = r.headers.get('etag'); res.writeHead(r.status, { 'content-type': r.headers.get('content-type') ?? 'text/plain', ...(e ? { etag: e } : {}) });
  res.end(Buffer.from(await r.arrayBuffer()));
});
server.on('upgrade', (req, sock, head) => {
  const up = connect(gPort, gHost, () => {
    up.write(`${req.method} ${req.url.replace('/w/local', '')} HTTP/1.1\r\n${Object.entries({ ...req.headers, host: gate }).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
    if (head.length) up.write(head); up.pipe(sock); sock.pipe(up);
  });
  up.on('error', () => sock.destroy()); sock.on('error', () => up.destroy()); sock.on('close', () => up.destroy()); up.on('close', () => sock.destroy());
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); servers.push(server);
return `http://127.0.0.1:${server.address().port}/w/local`;
}
const shared = await addressOf(() => serving);

// ---- a person: their home folder, the start page's lines, their Soul
export function ran(p, file, args, { json = true, ms = 90_000, env = {} } = {}) {
  return new Promise((ok) => {
    const c = spawn(process.execPath, [file, ...args], { cwd: p.dir, env: { ...base, HOME: p.dir, SOULS_HOME: p.home, SOULS_CLIENT_CHECK_MS: p.auto ? '2000' : '86400000', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = ''; const t = setTimeout(() => c.kill('SIGKILL'), ms);
    c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { err += d; });
    c.on('close', () => { clearTimeout(t); let a = null; try { a = JSON.parse(out.trim().split('\n').at(-1)); } catch { /* text */ }
      ok(json ? a ?? { unread: out.slice(-500) + err.slice(-500) } : out); });
  });
}
export const soul = (p, ...a) => ran(p, join(p.home, 'soul.mjs'), a);
export const config = (p) => JSON.parse(readFileSync(join(p.home, 'config.json'), 'utf8'));
export const folder = (p) => join(p.home, 'souls', p.soul);
export const state = (p) => JSON.parse(readFileSync(join(folder(p), 'runtime/daemon.json'), 'utf8'));
export const files = (d, at = '') => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name), `${at}${e.name}/`) : [`${at}${e.name}`])) : []);
/** The lines of a home's memory files, without the head the newer client puts on each (it says whose file it is, and marks the text). */
export const kept = (d) => Object.fromEntries(files(d).filter((f) => f.endsWith('.md')).map((f) => [f, readFileSync(join(d, f), 'utf8').replace(/^<!-- The client writes this file anew[^\n]*\n/, '')]));
export const hashes = (d) => Object.fromEntries(files(d).map((f) => [f, createHash('sha256').update(readFileSync(join(d, f))).digest('hex').slice(0, 16)]));
/** `own`: the client set this person's address hands out (`p.gets`), as before a new one is served. A client moves by itself
 *  to the version its world serves, at its first check, so clients of three versions stay beside each other only so. */
export async function person(name, own = null) {
  const p = { name, dir: join(dir, name), gets: own }, site = own ? await addressOf(() => servedOf(p.gets)) : shared; p.home = join(p.dir, '.souls'); mkdirSync(p.home, { recursive: true });
  const r = await fetch(`${site}/soul.mjs`); writeFileSync(join(p.home, 'soul.mjs'), Buffer.from(await r.arrayBuffer()));
  const asked = await soul(p, 'pair', site, '--name', name); check(`${name}: pair asks for one approval`, asked.code && asked.step === 'approve', asked);
  const ap = await fetch(`${directory}/v1/pair/approve`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: asked.code, confirm: true, test_person: name }) });
  check(`${name}: the owner approves`, ap.status === 200, ap.status);
  const st = await soul(p, 'start'); check(`${name}: start, approved and started`, st.approved && st.started, st); p.soul = st.soul;
  return p;
}
export const online = (p) => waitFor(`${p.name} connected`, async () => { const s = await soul(p, 'status'); return s.connected && !s.syncing && s; });
export async function mail(p, text) {
  const r = await (await fetch(`${directory}/v1/mailbox/put`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ soul: p.soul.replace(/^s_/, 'soul-'), text, test_person: p.name }) })).json();
  return r.id;
}
const god = { name: 'god', dir: join(dir, 'god') }; god.home = join(god.dir, '.souls'); mkdirSync(join(god.home, 'kinds'), { recursive: true });
writeFileSync(join(god.home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${gate}/v2/ws` } } }));
writeFileSync(join(god.home, 'credentials.json'), JSON.stringify({ souls: { [`c_${creator}`]: { local: { token: godToken } } } }), { mode: 0o600 });
export const G = (...a) => ran(god, join(KIT, '../src/creator/souls-god.mjs'), a, { env: { SOULS_REPLICA_PKG: join(KIT, 'lib') } });

const logs = (p) => { try { return readFileSync(join(folder(p), 'runtime/daemon.log'), 'utf8').split('\n').filter((l) => /state-damaged|save-failed|TypeError|ReferenceError|uncaught|unhandled/i.test(l)); } catch { return []; } };
export const clean = (when, ...people) => {
  check(`no damaged state, failed save or thrown error in a log, ${when}`, people.every((p) => logs(p).length === 0), people.map(logs));
  check(`nothing set aside as damaged, ${when}`, people.every((p) => !files(join(folder(p), 'runtime')).some((f) => /damaged/.test(f))), null);
};
/** Something the creator places, by its title. */
export async function placed(kind, at, title) {
  await waitFor('the creator is connected', async () => { const s = await G('status'); return s.connected && !s.syncing && s; });
  const ground = (await G('describe')).nodes?.find((n) => /:ground/.test(n.kind));
  const r = await G('place', kind, '--in', ground.id, '--at', at, ...(title ? ['--title', title] : [])); check(`the creator places ${kind}`, r.ok, r);
  return { id: Object.values(r.names ?? {})[0], ground: ground.id };
}
/** It still lives in the world: it acts, speaks, sits and stands, and the world answers each. */
export async function lives(p, when) {
  const s = await online(p); check(`${p.name} ${when}: connected, one body`, s?.body && (!p.body || p.body === s.body), { was: p.body, is: s?.body }); p.body ??= s?.body;
  for (const w of [['act', 'wave', '--wait'], ['say', `hello, ${when}`], ['act', `sit:${p.bench}`, '--wait'], ['act', 'stand', '--wait']]) {
    let r = await soul(p, ...w); if (r.stillRunning) r = await soul(p, 'receipt', String(r.sequence), '--wait'); check(`${p.name} ${when}: ${w.slice(0, 2).join(' ').replace(p.bench, '<bench>')}`, r.ok, r);
  }
}
export const findBench = async (p) => { p.bench = (await waitFor(`${p.name} finds the bench`, async () => ((await soul(p, 'find', 'bench')).found ?? [])[0]))?.id; };
/** Ends the trial: red when a check failed, or when it stopped before its end. */
export async function trial(body) {
  try { await body(); } catch (e) { check('the trial ran to its end', false, String(e.stack ?? e)); }
  const failed = rows.filter((r) => !r.ok).length;
  console.log(`${rows.length - failed} ok, ${failed} failed`);
  for (const s of servers) { s.closeAllConnections?.(); s.close(); } for (const p of procs) p.kill('SIGKILL');
  process.exit(failed || !rows.length ? 1 : 0);
}
