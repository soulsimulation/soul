// A trial, not for main: a home on the released client 0.6.35, moved to this branch's client and back, on a world started
// from the pinned kit. Fake minds, throwaway homes. Usage: node tools/trial/way-back.mjs <old served dir> <new served dir> <out.json>
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { answer } from '../../kit/share/v2/client/served/serve.mjs';
import { KIT, programs } from '../kit.mjs';

const [OLD, NEW, OUT] = process.argv.slice(2);
const bin = (n) => join(programs(), n), KINDS = join(KIT, 'share/content/kinds');
const versionOf = (d) => JSON.parse(readFileSync(join(d, 'soul-client.json'), 'utf8')).version;
const dir = mkdtempSync(join(tmpdir(), 'way-back-')), procs = [], rows = [];
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const check = (what, ok, seen) => { rows.push({ what, ok: !!ok, ...(ok ? {} : { seen }) }); console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `: ${JSON.stringify(seen)?.slice(0, 900)}`}`); };
const note = (what, seen) => { rows.push({ note: what, seen }); console.log(`note ${what}: ${JSON.stringify(seen)?.slice(0, 700)}`); };
const base = { PATH: process.env.PATH, HOME: join(dir, 'nobody'), BRAIN_MODE: 'fake' };
mkdirSync(base.HOME);

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: base }); procs.push(p);
  return new Promise((ok, fail) => {
    let out = ''; const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take); p.stderr.on('data', take);
    p.on('exit', (c) => (ready ? fail(new Error(`${path} ended (${c}): ${out.slice(-2000)}`)) : ok({ code: c, out })));
  });
}
async function waitFor(what, f, ms = 60_000) {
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
for (const f of ['seating/bench.json', 'body/humanoid.json', 'calendar/entry.json']) copyFileSync(join(KINDS, f), join(entries, f.replace('/', '-')));
const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'facts.json'), '--dir', world, '--souls', '0', '--at', '0,0', '--entries', entries, '--creator', creator]);
if (seeded.code !== 0) throw new Error(seeded.out);
const letCreatorIn = () => appendFileSync(join(world, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
await run(bin('worldd'), ['serve', '--dir', world], /listening /);
const mailboxKey = join(dir, 'mailbox.key'); writeFileSync(mailboxKey, `trial-${'0'.repeat(32)}\n`);
const { m: dm } = await run(bin('directoryd'), ['--listen', '127.0.0.1:0', '--public-url', 'http://127.0.0.1:1', '--store', join(dir, 'accounts.sqlite'), '--test-sign-in',
  '--pairing', join(dir, 'pairing.sqlite'), '--gateway-tokens', join(world, 'tokens'), '--mailbox-key', mailboxKey], /listening on (\S+)\n/);
const directory = `http://${dm[1]}`;
const { m: gm } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(world, 'gateway.sock'), '--tokens', join(world, 'tokens'), '--build', `1220${'ab'.repeat(32)}`,
  '--entries', join(world, 'entries'), '--mailbox', dm[1], '--mailbox-key', mailboxKey, '--inbox-dir', join(dir, 'inbox')], /listening (\S+)\n/);
const gate = gm[1], [gHost, gPort] = [gate.split(':')[0], Number(gate.split(':')[1])];
let serving = OLD;
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname, chunks = []; for await (const c of req) chunks.push(c);
  res.setHeader('connection', 'close');
  if (path === '/w/local/v1/bootstrap') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ world: 'local', directory: '/', gateway: '/w/local/v2/ws' })); }
  const a = path.startsWith('/w/local/') ? answer(serving, path) : null;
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
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const site = `http://127.0.0.1:${server.address().port}/w/local`;

// ---- a person: their home folder, the start page's lines, their Soul
const transcript = [];
function ran(p, file, args, { json = true, ms = 90_000, env = {} } = {}) {
  return new Promise((ok) => {
    const c = spawn(process.execPath, [file, ...args], { cwd: p.dir, env: { ...base, HOME: p.dir, SOULS_HOME: p.home, SOULS_CLIENT_CHECK_MS: p.auto ? '2000' : '86400000', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = ''; const t = setTimeout(() => c.kill('SIGKILL'), ms);
    c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { err += d; });
    c.on('close', (code) => { clearTimeout(t); let a = null; try { a = JSON.parse(out.trim().split('\n').at(-1)); } catch { /* text */ }
      transcript.push({ who: p.name, args, code, out: out.slice(-1500), err: err.slice(-600) }); ok(json ? a ?? { unread: out.slice(-500) + err.slice(-500) } : out); });
  });
}
const soul = (p, ...a) => ran(p, join(p.home, 'soul.mjs'), a);
const config = (p) => JSON.parse(readFileSync(join(p.home, 'config.json'), 'utf8'));
const folder = (p) => join(p.home, 'souls', p.soul);
const state = (p) => JSON.parse(readFileSync(join(folder(p), 'runtime/daemon.json'), 'utf8'));
const files = (d, at = '') => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name), `${at}${e.name}/`) : [`${at}${e.name}`])) : []);
const hashes = (d) => Object.fromEntries(files(d).map((f) => [f, createHash('sha256').update(readFileSync(join(d, f))).digest('hex').slice(0, 16)]));
async function person(name) {
  const p = { name, dir: join(dir, name) }; p.home = join(p.dir, '.souls'); mkdirSync(p.home, { recursive: true });
  const r = await fetch(`${site}/soul.mjs`); writeFileSync(join(p.home, 'soul.mjs'), Buffer.from(await r.arrayBuffer()));
  const asked = await soul(p, 'pair', site, '--name', name); check(`${name}: pair asks for one approval`, asked.code && asked.step === 'approve', asked);
  const ap = await fetch(`${directory}/v1/pair/approve`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: asked.code, confirm: true, test_person: name }) });
  check(`${name}: the owner approves`, ap.status === 200, ap.status);
  const st = await soul(p, 'start'); check(`${name}: start, approved and started`, st.approved && st.started, st); p.soul = st.soul;
  return p;
}
const online = (p) => waitFor(`${p.name} connected`, async () => { const s = await soul(p, 'status'); return s.connected && !s.syncing && s; });
async function mail(p, text) {
  const r = await (await fetch(`${directory}/v1/mailbox/put`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ soul: p.soul.replace(/^s_/, 'soul-'), text, test_person: p.name }) })).json();
  return r.id;
}
const god = { name: 'god', dir: join(dir, 'god') }; god.home = join(god.dir, '.souls'); mkdirSync(join(god.home, 'kinds'), { recursive: true });
writeFileSync(join(god.home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${gate}/v2/ws` } } }));
writeFileSync(join(god.home, 'credentials.json'), JSON.stringify({ souls: { [`c_${creator}`]: { local: { token: godToken } } } }), { mode: 0o600 });
const G = (...a) => ran(god, join(KIT, '../src/creator/souls-god.mjs'), a, { env: { SOULS_REPLICA_PKG: join(KIT, 'lib') } });

/** What a Soul keeps, as its client says it. */
async function keeps(p) {
  const [v, rules, memory, pend, souls, listening, doctor] = [await soul(p, 'version'), await soul(p, 'rule'), await soul(p, 'memory', 'lantern'), await soul(p, 'pending'), await soul(p, 'list'), await soul(p, 'listening'), await soul(p, 'doctor')];
  return { version: v.version, rules: (rules.rules ?? []).map((r) => r.id).sort(), memory: memory.matches?.length ?? memory, open: (pend.open ?? []).map((o) => o.id).sort(), souls: (souls.souls ?? []).map((s) => s.id ?? s).sort(), listening: listening.answer ?? null, doctor: { healthy: doctor.healthy, problems: (doctor.problems ?? []).map((x) => x.case) } };
}
const same = (a, b) => { const { version: _a, ...x } = a, { version: _b, ...y } = b; return JSON.stringify(x) === JSON.stringify(y); };
/** It still lives in the world: it acts, speaks, sits and stands, and the world answers each. */
async function lives(p, when) {
  const s = await online(p); check(`${p.name} ${when}: connected, one body`, s?.body && (!p.body || p.body === s.body), { was: p.body, is: s?.body }); p.body ??= s?.body;
  for (const w of [['act', 'wave', '--wait'], ['say', `hello, ${when}`], ['act', `sit:${p.bench}`, '--wait'], ['act', 'stand', '--wait']]) {
    let r = await soul(p, ...w); if (r.stillRunning) r = await soul(p, 'receipt', String(r.sequence), '--wait'); check(`${p.name} ${when}: ${w.slice(0, 2).join(' ').replace(p.bench, '<bench>')}`, r.ok, r);
  }
}
const logs = (p) => { try { return readFileSync(join(folder(p), 'runtime/daemon.log'), 'utf8').split('\n').filter((l) => /state-damaged|save-failed|TypeError|ReferenceError|uncaught|unhandled/i.test(l)); } catch { return []; } };

try {
  console.log(`old ${versionOf(OLD)}, new ${versionOf(NEW)}`);
  const [ada, bo] = [await person('Ada'), await person('Bo')];
  for (const p of [ada, bo]) { await online(p); check(`${p.name}: joins the world`, (await soul(p, 'act', 'life:join', '--wait')).ok); }
  letCreatorIn(); // the directory writes the gateway's tokens anew at each pairing, so the creator's goes in after the last
  for (const p of [ada, bo]) p.bench = (await waitFor(`${p.name} finds the bench`, async () => ((await soul(p, 'find', 'bench')).found ?? [])[0]))?.id;
  await lives(ada, 'on the old client'); await lives(bo, 'on the old client');
  // What a Soul keeps, made on the old client.
  await soul(bo, 'whisper', ada.body, 'the lantern is yours to keep');
  const met = await waitFor('Ada knows Bo', async () => { const a = await soul(ada, 'around'); for (const id of [bo.body, bo.soul, bo.soul.replace(/^s_/, ''), 'Bo']) if ((await soul(ada, 'remember', '--person', id, 'Bo lent me a lantern')).ok) return id; return { error: a }; }, 30_000); note('Ada knows Bo by', met === bo.body ? 'body' : met === 'Bo' ? 'name' : met ? 'Soul id' : null);
  for (const w of [['remember', '--self', 'I keep a lantern by the door'], ['remember', '--person', met ?? bo.body, '--promise', 'bring the lantern back', '--by', 'me'],
    ['rule', 'add', 'every day 07:30', 'act', 'wave'], ['rule', 'add', 'called', 'wake', 'someone called me'], ['rule', 'add', 'idle 240', 'wake', 'a quiet while'], ['listening', 'yes'], ['output', '--chars', '9000']]) {
    const r = await soul(ada, ...w); check(`Ada on the old client: ${w.slice(0, 2).join(' ')}`, r.ok, r);
  }
  const m1 = await mail(ada, 'a first message, left open'); await waitFor("Ada's message in pending", async () => ((await soul(ada, 'pending')).open ?? []).some((o) => o.id === m1));
  const k0 = await keeps(ada), kB0 = await keeps(bo), memory0 = hashes(join(folder(ada), 'memory')), keys0 = Object.keys(state(ada)).sort(), cfg0 = config(ada);
  note('Ada keeps, old client', k0); check('the old client is the released one', k0.version === versionOf(OLD), k0);

  // Forward. Ada's home moves by itself, as an owner's does; Bo's by the command.
  serving = NEW; ada.auto = true;
  await soul(ada, 'quit'); await soul(ada, 'status'); // a client started with the short check, as the 40 s one would come to it
  await waitFor('Ada moves to the new client by itself', async () => config(ada).client === versionOf(NEW), 120_000);
  ada.auto = false;
  const upB = await soul(bo, 'upgrade'); check('Bo: `upgrade` installs the new client and hands over', upB.upgraded?.to === versionOf(NEW) && upB.handedOver?.every((h) => h.ok), upB);
  await waitFor("Ada's process runs the new client", async () => (await soul(ada, 'status')).daemonClient?.version === versionOf(NEW));
  const k1 = await keeps(ada), kB1 = await keeps(bo);
  check('Ada keeps everything, new client', same(k0, k1) && k1.version === versionOf(NEW), { k0, k1 }); check('Bo keeps everything, new client', same(kB0, kB1), { kB0, kB1 });
  check('her memory files are byte for byte as they were', JSON.stringify(memory0) === JSON.stringify(hashes(join(folder(ada), 'memory'))), { before: memory0, after: hashes(join(folder(ada), 'memory')) });
  await lives(ada, 'on the new client'); await lives(bo, 'on the new client');

  // What only the new client keeps: an invitation given and got, a creator's change near a Soul, a rule and a memory made on it.
  await waitFor('the creator is connected', async () => { const s = await G('status'); return s.connected && !s.syncing && s; });
  const ground = (await G('describe')).nodes?.find((n) => /:ground/.test(n.kind));
  const placed = await G('place', 'eden:calendar_entry', '--in', ground.id, '--at', '7,0,5'), night = Object.values(placed.names ?? {})[0];
  await waitFor('the blank item', async () => (await soul(ada, 'calendar')).blank?.some((b) => b.id === night));
  const add = await soul(ada, 'calendar', 'add', 'Lantern night', '--place', ground.id, '--in', '30', '--for', '60'); check('Ada posts an event', add.ok, add);
  await waitFor('Bo sees it', async () => (await soul(bo, 'calendar')).items?.some((i) => i.id === night));
  await waitFor('Ada sees her own event', async () => (await soul(ada, 'calendar')).items?.some((i) => i.id === night));
  const inv = await soul(ada, 'invite', bo.body, '--to', night); check('Ada invites Bo (new command)', inv.ok, inv);
  await waitFor('Bo holds the invitation', async () => (await soul(bo, 'calendar')).items?.find((i) => i.id === night)?.invited === true);
  const drag = await G('move', ada.bench, '--by', '0.3,0'); check('the creator moves the bench near Ada', drag.ok, drag);
  await sleep(6000);
  const news = await soul(ada, 'events'); check('Ada is told of it on the new client', /creator/i.test(JSON.stringify(news)), news);
  const r9 = await soul(ada, 'rule', 'add', 'every mon 09:00', 'act', 'wave'); check('Ada adds a rule on the new client', r9.ok, r9);
  const mem = await soul(ada, 'remember', '--self', 'the second lantern is new'); check('Ada remembers on the new client', mem.ok, mem);
  const m2 = await mail(ada, 'a second message, left open'); await waitFor('the second message', async () => ((await soul(ada, 'pending')).open ?? []).some((o) => o.id === m2));
  await sleep(1500);
  const s2 = state(ada), sB2 = state(bo);
  note('keys of daemon.json only the new client writes (Ada, Bo)', [Object.keys(s2).filter((k) => !keys0.includes(k)), Object.keys(sB2).filter((k) => !keys0.includes(k))]);
  note('kinds of line kept for `next` (Ada, Bo)', [s2, sB2].map((s) => JSON.stringify(s).match(/"kind":"(creator|member|wake|called|mail|invite)"/g)?.reduce((a, k) => ({ ...a, [k]: (a[k] ?? 0) + 1 }), {})));
  const k2 = await keeps(ada), memory2 = hashes(join(folder(ada), 'memory')); note('Ada keeps, before going back', k2);

  // Back. Ada while the world still serves the new client; Bo after the world went back to serving the old one.
  const back = await soul(ada, 'upgrade', '--rollback'); check('Ada: `upgrade --rollback` puts the released client back and hands over', back.ok && back.to === versionOf(OLD) && back.handedOver?.every((h) => h.ok), back);
  serving = OLD;
  const stay = await soul(bo, 'upgrade'); note('Bo asks `upgrade` while the world serves the older client', stay);
  check('Bo stays on the new client until his owner asks', (await soul(bo, 'version')).version === versionOf(NEW), await soul(bo, 'version'));
  const backB = await soul(bo, 'upgrade', '--rollback'); check('Bo: `upgrade --rollback`', backB.ok && backB.to === versionOf(OLD), backB);
  const k3 = await keeps(ada); check('Ada keeps everything made on both clients, back on the old one', same(k2, k3) && k3.version === versionOf(OLD), { k2, k3 });
  check('her memory files are byte for byte as the new client left them', JSON.stringify(memory2) === JSON.stringify(hashes(join(folder(ada), 'memory'))), null);
  check('the messages are both still open', [m1, m2].every((m) => k3.open.includes(m)), k3.open);
  await lives(ada, 'back on the old client'); await lives(bo, 'back on the old client');
  const nx = await soul(ada, 'next', '--now'); check('Ada back on the old client: `next` reads what waited', nx.ok !== false, nx); note('what `next` handed', nx);
  const bw = await soul(bo, 'wait', '2'); check('Bo back on the old client: `wait` answers', bw.ok, bw); note('what `wait` gave Bo', bw);
  const cal = await soul(bo, 'calendar', 'interest', night); check('Bo answers the event on the old client', cal.ok, cal);
  const ack = await soul(ada, 'ack', m1, 'done', '--close', 'done'); check('Ada closes the first message on the old client', ack.ok, ack);
  check('no damaged state, failed save or thrown error in a log', [ada, bo].every((p) => logs(p).length === 0), [logs(ada), logs(bo)]);
  check('nothing set aside as damaged', [ada, bo].every((p) => !files(join(folder(p), 'runtime')).some((f) => /damaged/.test(f))), files(join(folder(ada), 'runtime')));
  const cfg3 = config(ada); note('config.json keys, before and after', [Object.keys(cfg0).sort(), Object.keys(cfg3).sort()]);

  // Forward a second time.
  serving = NEW;
  const again = await soul(ada, 'upgrade'); note('Ada: a bare `upgrade` after a rollback', again);
  const named = await ran(ada, join(NEW, 'soul.mjs'), ['upgrade', '--from', NEW]); check('Ada: the release named goes forward again', named.upgraded?.to === versionOf(NEW) || named.current || again.upgraded?.to === versionOf(NEW), { again, named });
  const k4 = await keeps(ada); check('Ada keeps everything, forward again', same({ ...k3, open: k3.open.filter((x) => x !== m1) }, k4), { k3, k4 });
  await lives(ada, 'forward again');
  check('no thrown error in a log at the end', [ada, bo].every((p) => logs(p).length === 0), [logs(ada), logs(bo)]);
  for (const p of [ada, bo]) await soul(p, 'quit');
  await G('quit');
} catch (e) { check('the trial ran to its end', false, String(e.stack ?? e)); }
const failed = rows.filter((r) => r.ok === false);
writeFileSync(OUT, JSON.stringify({ failed: failed.length, rows, transcript }, null, 1));
console.log(`${rows.filter((r) => r.ok).length} ok, ${failed.length} failed`);
server.closeAllConnections?.(); server.close(); for (const p of procs) p.kill('SIGKILL');
process.exit(failed.length ? 1 : 0);
