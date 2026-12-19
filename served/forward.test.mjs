// soulsimulation/soulsimulation#7088 (takes in #6839 and #6898): a home installed the way the start page says takes every later
// client in place, by itself. A stand-in world address serves the built files (build.mjs) of the client it names, the
// world's bootstrap and a directory's pairing calls (the person's click is the directory turning to approved at its
// first poll); fake minds, no world program: each Soul's process runs with its gateway refused. Each check is named for
// the issue's "Done when":
//
//   D1  install as the start page does, pair two Souls, start the listener its answer names; then serve three later
//       builds in turn. After each, with no command typed, every Soul's process and the listener are on the new build
//       within 60 s, and the home holds one client, one skill copy per agent app, one process per Soul, the same Souls
//       and the same pairings.
//   D2  the start page's line run again on the installed home: an upgrade in place that adds nothing.
//   D3  a skip from the first build to the fourth passes the same checks; a served build older than the one installed
//       is refused with a line saying why.
//   D4  a home of the old 0.15x client moved to the `soul` line by one command (#6898), then D1's checks on it.
//
// SOULS_CLIENT_CHECK_MS shortens the client's check so most of the run is short; the skip (D3) runs with the client's
// default check (40 s). soulsimulation/soulsimulation#7190: the 60 s bound is checked by what drives it, never by this runner's
// seconds, which a loaded machine stretches: the default check and look (CHECK_EVERY_MS + CHECK_TICK_MS, 45 s) are the
// only waits between a build served and the move, so each step requires that the home's own check saw the build and
// that one install of it went through at its first try (one download, its record with no wait), the rest being the
// install's own steps. Each step's seconds are measured and kept in the summary; a measured run on a quiet machine
// (SOULS_FORWARD_MEASURED=1) also requires them within 60 s, as before. Each step also runs `doctor`: no old copy of
// the client, and nothing it did not say before the first upgrade. With SOULS_FORWARD_OUT=<file> the summary is
// written there as JSON.
import { strict as assert } from 'node:assert';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { named, request } from '../src/daemon/client.mjs';
import { processes } from '../src/home/daemons.mjs';
import { runtimeOf, soulsWithTokens } from '../src/home/home.mjs';
import { CHECK_EVERY_MS as DEFAULT_CHECK_MS, CHECK_TICK_MS as DEFAULT_TICK_MS } from '../src/upgrade/served.mjs';
import { build } from './build.mjs';

const LIB = process.env.SOULS_REPLICA_PKG ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'kit', 'lib');
const skip = !existsSync(join(LIB, 'replica_bg.wasm')) ? 'no kit library: npm run kit' : false;
const CHECK_MS = 2000, WITHIN_S = 60, MEASURED = process.env.SOULS_FORWARD_MEASURED === '1';
const V = ['1.0.0', '1.1.0', '1.2.0', '1.3.0', '1.4.0'], OLDER = '0.9.0', BAD = '1.5.0';
const dir = mkdtempSync(join(tmpdir(), 'soul-7088-'));
const builds = {}, serving = {}, asked = {}, pairs = { requests: [], polls: new Map() }, summary = { checkMs: CHECK_MS, homes: {} };
const started = [];
let server, origin;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const sha = (b) => createHash('sha256').update(b).digest('hex');

before(async () => {
  if (skip) return;
  for (const v of [...V, OLDER, BAD]) build({ out: builds[v] = join(dir, `served-${v}`), version: v, pkg: LIB });
  // BAD: its client changed by one byte under the world's description (`eden.mjs`, what an install fetches); the copy
  // the start page fetches (`soul.mjs`) is whole.
  const b = readFileSync(join(builds[BAD], 'eden.mjs'));
  b[b.length - 2] ^= 1;
  writeFileSync(join(builds[BAD], 'eden.mjs'), b);
  // An old souls-tree client (0.155.0, no line), as served/old-home.test.mjs makes it: it compares numbers and stays put.
  const earlier = builds['0.155.0'] = join(dir, 'served-0.155.0');
  mkdirSync(earlier, { recursive: true });
  writeFileSync(join(earlier, 'eden.mjs'), 'const VERSION = "0.155.0";\nconst FILES = {};\nconsole.log(JSON.stringify({ ok: true, current: true, version: VERSION }));\n');
  writeFileSync(join(earlier, 'skill.md'), '---\nname: souls\nversion: "0.155.0"\n---\n');
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      res.setHeader('connection', 'close');
      const path = new URL(req.url, 'http://x').pathname;
      const json = (v) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(v)); };
      if (req.method === 'POST' && path === '/v1/pair/request') {
        const code = randomBytes(4).toString('hex').toUpperCase();
        pairs.requests.push({ ...JSON.parse(body), code });
        return json({ code, link: `${origin}/pair?code=${code}`, interval: 1 });
      }
      if (req.method === 'POST' && path === '/v1/pair/poll') {
        // The person approves the card at once: the latest request not yet delivered is answered.
        const r = pairs.requests.findLast((x) => !x.delivered);
        if (!r) return json({ refused: 'delivered' });
        if (!pairs.polls.has(r.code)) { pairs.polls.set(r.code, 1); return json({ pending: 'authorization_pending' }); }
        r.delivered = true;
        const scope = randomBytes(16).toString('hex'), grant = `soul-${scope}-0`;
        return json({ token: `${grant}.${randomBytes(32).toString('hex')}`, grant });
      }
      const m = /^\/w\/([a-z]+)\/(.+)$/.exec(path);
      if (!m || !serving[m[1]]) { res.statusCode = 404; return res.end('{}'); }
      const [, world, name] = m, out = builds[serving[world]];
      // What each world was asked, and the build it served then (souls#7190: what drives a move, in order).
      (asked[world] ??= []).push({ name, served: serving[world] });
      if (name === 'v1/bootstrap') return json({ world, directory: '/', gateway: `/w/${world}/v2/ws` });
      if (name === 'v1/config') return json({ worldName: world, soulClient: JSON.parse(readFileSync(join(out, 'soul-client.json'), 'utf8')) });
      if (/^[\w.-]+$/.test(name) && existsSync(join(out, name))) return res.end(readFileSync(join(out, name)));
      res.statusCode = 404;
      res.end('{}');
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  for (const p of started) p.kill();
  for (const h of Object.values(summary.homes)) for (const s of soulsWithTokens(h.home)) await request(runtimeOf(h.home, s).socket, { op: 'stop' }, 3000).catch(() => {});
  server?.closeAllConnections?.();
  server?.close();
  await sleep(1000);
  if (process.env.SOULS_FORWARD_OUT) writeFileSync(process.env.SOULS_FORWARD_OUT, JSON.stringify(summary.result ?? summary, null, 2) + '\n');
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

/** A person's computer: their home folder, the world their client came from. Commands run as an agent runs them. */
/**
 * souls#7567: on Windows a person's commands run with the session's own variables (SystemRoot, PSModulePath,
 * LOCALAPPDATA, TEMP, ...), as on any real Windows machine. With PATH and the home alone, each process listing
 * (PowerShell) took about 44 s on the Windows runner; with the session's, under a second. The home is the person's
 * own, and nothing of the tester's Souls or minds is passed.
 */
const session = () => (process.platform !== 'win32' ? {} : Object.fromEntries(Object.entries(process.env)
  .filter(([k]) => !/^(SOULS_|BRAIN_|CLAUDE|ANTHROPIC|OPENAI|CODEX|GH_|GITHUB_TOKEN$|HOME$|USERPROFILE$|HOMEDRIVE$|HOMEPATH$)/i.test(k))));

function person(name, world, { checkMs = CHECK_MS } = {}) {
  const home = join(dir, name);
  mkdirSync(home, { recursive: true });
  const env = { ...session(), PATH: process.env.PATH, HOME: home, USERPROFILE: home, BRAIN_MODE: 'fake', CLAUDECODE: '1', ...(checkMs ? { SOULS_CLIENT_CHECK_MS: String(checkMs) } : {}) };
  /** A command line as the page writes it: `~/` is the person's home; only node and curl, never through a shell. */
  const sh = (line, { cwd = home, wait = true } = {}) => {
    const [program, ...args] = [...line.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]).map((w) => (w.startsWith('~/') ? join(home, w.slice(2)) : w));
    assert.ok(['node', 'curl'].includes(program), program);
    const p = spawn(program === 'node' ? process.execPath : 'curl', args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    const out = { p, line, stdout: '', stderr: '', code: null };
    p.stdout.on('data', (d) => { out.stdout += d; });
    p.stderr.on('data', (d) => { out.stderr += d; });
    out.done = new Promise((ok) => p.on('close', (code) => { out.code = code; ok(out); }));
    if (!wait) { started.push(p); return out; }
    return out.done.then(() => Object.assign(out, { answer: out.stdout.trim().split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l)).at(-1) ?? null }));
  };
  return { name, dir: home, world, site: `${origin}/w/${world}`, env, sh, checkMs };
}

/**
 * This home's background processes. The table lists every Soul's process on the machine, the other test files' among
 * them, and one of those may end and its folder be removed while the table is read: a home that is gone is not this one.
 */
function processesOf(h) {
  const real = (x) => { try { return realpathSync(x); } catch { return x; } }, home = realpathSync(h.home);
  return processes().filter((x) => real(x.home) === home);
}

/** One home's state, as the test compares it: what must stay, and what there must be one of. */
function inventory(h) {
  const read = (f) => { try { return readFileSync(f); } catch { return null; } };
  const cfg = JSON.parse(read(join(h.home, 'config.json')));
  const souls = soulsWithTokens(h.home).sort();
  const soulFiles = {};
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) { if (e.name !== 'runtime') walk(p); } else soulFiles[p.slice(h.home.length)] = sha(readFileSync(p)); } };
  walk(join(h.home, 'souls'));
  // Every copy of the client in the home's folder (by its first line), the one in use and the one kept back.
  const isClient = (f) => /^const VERSION = "\d+\.\d+\.\d+";$/m.test(read(f)?.toString('utf8') ?? '');
  const folderClients = readdirSync(h.folder).filter((n) => n.endsWith('.mjs') && isClient(join(h.folder, n)));
  const bin = readdirSync(join(h.home, 'bin'));
  const version = (f) => /^const VERSION = "(\d+\.\d+\.\d+)";$/m.exec(read(f)?.toString('utf8') ?? '')?.[1] ?? null;
  // Every skill file under the person's home folder, by the agent app's folder it is in (the home's own `bin` apart).
  // Every home (`.souls`) and skill file under the person's home folder, each skill by the agent app's folder it is in.
  const skills = {}, homes = [], skillVersions = [];
  const find = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      // souls#8099: the one home `~/.souls` is also the folder the skill's copies are kept in
      if (e.isDirectory()) { if (e.name === '.souls') { homes.push(p); if (p === h.folder) find(p); } else if (e.name !== 'node_modules') find(p); }
      else if (e.name === 'SKILL.md') {
        const app = p.slice(h.p.dir.length + 1).split(/[\\/]/).find((x) => x.startsWith('.') && x !== '.souls') ?? 'folder';
        skills[app] = (skills[app] ?? 0) + 1;
        skillVersions.push(/^\s*version:\s*"?([0-9.]+)"?\s*$/m.exec(readFileSync(p, 'utf8'))?.[1] ?? null);
      }
    }
  };
  find(h.p.dir);
  const procs = processesOf(h);
  return {
    keep: { souls, names: souls.map((s) => cfg.souls?.[s]?.name ?? null), worlds: cfg.worlds, credentials: sha(read(join(h.home, 'credentials.json'))), soulFiles,
      // The owner's settings: all of config.json but the client's record and the news feeds' own bookkeeping.
      settings: Object.fromEntries(Object.entries(cfg).filter(([k]) => !['client', 'previousClient', 'previousSkill', 'skippedClient', 'clientSite', 'clientLib', 'skillSha256', 'skillEdited', 'souls', 'worlds', 'feeds'].includes(k))) },
    counts: { homes: homes.length, folderClients: folderClients.length, inUse: version(join(h.home, 'bin', 'eden.mjs')), folderVersions: folderClients.map((n) => version(join(h.folder, n))),
      keptBack: bin.filter((f) => /^eden-.+\.mjs$/.test(f)).length, unpacked: (existsSync(join(h.home, 'bin', 'client')) ? readdirSync(join(h.home, 'bin', 'client')) : []).filter((d) => !d.includes('.tmp')).length,
      skillFiles: Object.values(skills).reduce((a, b) => a + b, 0), skillsPerApp: skills, skillVersions: [...new Set(skillVersions)], processes: procs.length, processesPerSoul: Math.max(0, ...souls.map((s) => procs.filter((x) => x.soul === s).length)) },
  };
}
function oneOfEach(h, inv, version, { skill = version } = {}) {
  const c = inv.counts;
  assert.equal(c.homes, 1, 'one home');
  assert.equal(c.inUse, version, 'the home\'s client is the new build');
  // The folder's copy the agent runs keeps its bytes (souls#6415 A6) and hands each command to the home's one client.
  assert.equal(c.folderClients, h.old ? 2 : 1, `no copy of the client added to the folder: ${c.folderClients}`);
  assert.ok(c.keptBack <= 1, 'at most the one client kept back for a rollback');
  assert.ok(c.unpacked <= 2, `the unpacked clients of the one in use and the one kept back: ${c.unpacked}`);
  assert.deepEqual(Object.keys(c.skillsPerApp).sort(), ['.agents', '.claude'], 'the skill where each agent app keeps it');
  for (const [app, n] of Object.entries(c.skillsPerApp)) assert.equal(n, 1, `one skill file for ${app}`);
  assert.deepEqual(c.skillVersions, [skill], 'each skill copy replaced in place by the new build\'s');
  assert.equal(c.processes, inv.keep.souls.length, 'one background process per Soul');
  assert.equal(c.processesPerSoul, 1, 'never two for a Soul');
}

const statusOf = (h, s) => request(runtimeOf(h.home, s).socket, { op: 'status' }, 3000).catch(() => null);
/**
 * One request to a Soul's process, and its answer. soulsimulation/soulsimulation#8757: a runner whose processors and disk
 * are taken answers some requests past ANSWER_MS with nothing held in the process itself. So an answer that is late is
 * not failed by the clock: it is followed as the client tells its caller to, by `receipt <asked>`, and judged by the
 * process's own measure (`status`'s `busy`): no work of its own held its loop for ANSWER_MS. One that answers nothing
 * within LATE_MS, the wait a wake already has here, fails.
 */
const ANSWER_MS = 3000, LATE_MS = 20_000;
async function ask(h, soul, req, label) {
  const { socket } = runtimeOf(h.home, soul), sent = named(req);
  const inTime = await request(socket, sent, ANSWER_MS).catch((e) => { if (e.code !== 'daemon-not-answering') throw e; return null; });
  if (inTime) return inTime;
  const became = await waitFor(async () => { const r = (await request(socket, { op: 'receipt', asked: sent.asked }, ANSWER_MS)).asked; return r?.answered ? r : null; },
    LATE_MS, `${label}: what became of \`${req.op}\`, not answered in ${ANSWER_MS} ms`);
  const status = await waitFor(() => statusOf(h, soul), LATE_MS, `${label}: a status after it`);
  const held = [status.busy.sections, status.busy.last].flatMap((m) => Object.entries(m)).filter(([, x]) => x.worstMs >= ANSWER_MS);
  assert.deepEqual(held, [], `${label}: \`${req.op}\` was late because the process's own work held its loop`);
  return req.op === 'status' ? status : { ok: became.ok, late: true };
}
const lines = (out) => out.stdout.trim().split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));
async function waitFor(f, ms, what) {
  for (const until = Date.now() + ms; ;) {
    const v = await Promise.resolve().then(f).catch(() => null);
    if (v) return v;
    if (Date.now() > until) throw new Error(`timed out waiting for ${what}`);
    await sleep(100);
  }
}
/**
 * Live processes whose parent is `pid`, but a Soul's background process (detached, its own session, counted with the
 * others): a listener that moved runs in its own process, with no child running the listener again.
 */
const children = (pid, table = parents()) => table.filter(([ppid, args]) => ppid === pid && !/daemon[\\/]daemon\.mjs/.test(args));
/** The longest a child of the listener (a `status` starting a Soul's process) is waited for: a start's own patience. */
const LISTENER_CHILD_MS = 30_000;
/** Every live process's parent and command line: `ps` where there is one; on Windows, PowerShell's process table, as
 *  daemons.mjs `processes` asks it (souls#6616). Windows gives an ended process's id out again and leaves it as the
 *  parent of what that one started, so a process older than its parent is not its child (`ownChildren`, #8757). */
function parents() {
  if (process.platform === 'win32') {
    const script = 'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,CommandLine,@{n="Started";e={if ($_.CreationDate) {([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds()}}} | ConvertTo-Json -Compress';
    const rows = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true, maxBuffer: 256 << 20 }).trim() || '[]');
    return ownChildren(Array.isArray(rows) ? rows : [rows]).map((r) => [Number(r.ParentProcessId), r.CommandLine ?? '']);
  }
  return execFileSync('ps', ['-A', '-o', 'ppid=,args='], { encoding: 'utf8', maxBuffer: 256 << 20 }).trim().split('\n')
    .map((l) => /^\s*(\d+)\s+(.*)$/.exec(l)).filter(Boolean).map((m) => [Number(m[1]), m[2]]);
}
/** Windows' rows without those older than the process that has their parent's id now; an unknown start keeps its row. */
function ownChildren(rows) {
  const started = new Map(rows.map((r) => [r.ProcessId, r.Started]));
  return rows.filter((r) => r.Started == null || !(r.Started < started.get(r.ParentProcessId)));
}

/** The skill where each agent app keeps it, beside the home, as an agent puts it once (the upgrade replaces each in place). */
function keepSkill(h) {
  for (const rel of ['.claude/skills/souls/SKILL.md', '.agents/skills/souls/SKILL.md']) {
    mkdirSync(dirname(join(h.folder, rel)), { recursive: true });
    cpSync(join(h.home, 'bin', 'skill.md'), join(h.folder, rel));
  }
}

/** The listener the pairing answer names, started as the agent's app starts it. */
async function listen(h, soul, line) {
  // A stream, which runs on across builds; Claude Code's answer names `next` since souls#7209, the same command's one read.
  line = line.replace(/ next\b/, ' stream');
  assert.match(line, / stream\b/, 'the listener is the stream');
  // The owner's turn budget (`quiet`, 4 deliveries an hour, until they choose) is raised so each move can ring once.
  const budget = await h.p.sh(`${h.cmd} wake budget 30 --soul ${soul}`, { cwd: h.cwd });
  assert.equal(budget.code, 0, budget.stdout + budget.stderr);
  h.listener = h.p.sh(line, { cwd: h.cwd, wait: false });
  await waitFor(async () => (await statusOf(h, soul))?.listener?.streams > 0, 30_000, 'the listener attached')
    .catch(async (e) => { throw new Error(`${e.message}: ${line}; status ${JSON.stringify((await statusOf(h, soul))?.listener ?? null)}; said ${h.listener.stdout}${h.listener.stderr}`); });
  h.listenerSoul = soul;
  await deliver(h, 'the listener as started');
}

/**
 * One thing the owner's page sends through the listener: a wake its Soul's process hands to the stream. It must reach
 * the listener as one line, after the move.
 */
async function deliver(h, label) {
  const n = h.rings = (h.rings ?? 0) + 1, name = `test:ring${n}`, from = lines(h.listener).length;
  assert.equal((await ask(h, h.listenerSoul, { op: 'wake', do: 'add', rule: { when: { event: name }, why: `The bell rang (${n})` } }, label)).ok, true);
  const rung = await ask(h, h.listenerSoul, { op: 'event', event: { name } }, label);
  assert.ok(rung.late ? rung.ok : rung.fired > 0, `${label}: the wake fired`); // a late one by the wake itself, next
  await waitFor(() => lines(h.listener).slice(from).some((l) => l.kind === 'wake' && /The bell rang \(\d+\)/.test(JSON.stringify(l)) && JSON.stringify(l).includes(`(${n})`)), 20_000, `${label}: the wake through the listener`)
    .catch((e) => { throw new Error(`${e.message}: ${h.listener.stdout.slice(-1500)}${h.listener.stderr}`); });
  assert.ok((await ask(h, h.listenerSoul, { op: 'status' }, label)).listener?.streams > 0, `${label}: the listener is attached to the new process`);
}

/** Serves `version` and waits, with no command typed, for every Soul's process and the listener to be on it. */
function forward(h, version, label) {
  return settle(h, version, label, () => { serving[h.p.world] = version; }, { served: true });
}
/**
 * After `act` (a build served; a command), every Soul's process and the listener are on `version` (a served build by
 * the home's own check and one install; within 60 s on a measured run), the listener says so from the client it now
 * runs, a wake reaches it there, and the home holds one of everything.
 */
async function settle(h, version, label, act, { skill, served = false } = {}) {
  const was = inventory(h), before = lines(h.listener).length, pid = h.listener.p.pid, from = (asked[h.p.world] ??= []).length;
  const t0 = Date.now();
  await act();
  const souls = was.keep.souls;
  let processesAt = null, listenerAt = null;
  await waitFor(async () => {
    if (processesAt === null && (await Promise.all(souls.map((s) => statusOf(h, s)))).every((s) => s?.daemonClient?.version === version)) processesAt = Date.now();
    if (listenerAt === null && lines(h.listener).slice(before).some((l) => l.kind === 'update' && l.to === version && l.running === version)) listenerAt = Date.now();
    return processesAt !== null && listenerAt !== null;
  }, (WITHIN_S + 30) * 1000, `${label}: processes and listener on ${version}`).catch((e) => {
    const rec = (() => { try { return readFileSync(join(h.home, 'upgrade', 'auto.json'), 'utf8').trim(); } catch { return 'none'; } })();
    throw new Error(`${e.message} (processes ${processesAt !== null}, listener ${listenerAt !== null}; its world asked ${JSON.stringify([...new Set((asked[h.p.world] ?? []).slice(from).map((r) => `${r.name}@${r.served}`))])}; record ${rec}; listener said ${h.listener.stdout.slice(-800)}${h.listener.stderr.slice(-400)})`);
  });
  const took = { processes: (processesAt - t0) / 1000, listener: (listenerAt - t0) / 1000 };
  // The bound from the default check: seen within its check and look, then installed and handed over as measured here
  // (a measure that includes this run's own wait for its check, so it is counted twice when the check is shortened).
  const look = (DEFAULT_CHECK_MS + DEFAULT_TICK_MS) / 1000, worst = look + Math.max(took.processes, took.listener) * (h.p.checkMs ? 1 : 0);
  took.worstDefault = Math.round(worst * 10) / 10;
  // souls#7190: the check and the look leave the install its share of the bound, whatever the machine's load.
  assert.ok(look < WITHIN_S, `${label}: the default check and look, ${look} s, within ${WITHIN_S} s`);
  // The seconds themselves only on a quiet machine, a measured run (SOULS_FORWARD_MEASURED=1).
  if (MEASURED) {
    assert.ok(took.processes <= WITHIN_S && took.listener <= WITHIN_S, `${label}: on ${version} within ${WITHIN_S} s (${JSON.stringify(took)})`);
    assert.ok(worst <= WITHIN_S, `${label}: with the default ${DEFAULT_CHECK_MS / 1000} s check, at most ${worst} s`);
  }
  assert.equal(h.listener.code, null, `the listener runs on: ${h.listener.stderr}`);
  assert.equal(h.listener.p.pid, pid);
  // The listener moved in its own process: no child runs the listener again. A short-lived child it may still have (a
  // `status` that starts a stopped Soul's process with the home's client, daemon/client.mjs `startHomes`) is waited out
  // by its exit, never counted: on a loaded machine it can outlive the hand-over's lines.
  let kids = [];
  await waitFor(() => { kids = children(pid); return kids.length === 0 || kids.some(([, args]) => /\b(stream|next)\b/.test(args)); },
    LISTENER_CHILD_MS, `${label}: the listener's own children ended`).catch((e) => { throw new Error(`${e.message}: ${JSON.stringify(kids)}`); });
  assert.deepEqual(kids, [], 'the listener moved in its own process: no child runs it again');
  const said = lines(h.listener).slice(before).filter((l) => l.kind === 'update');
  assert.deepEqual(said.map((l) => l.to), [version], `one update line for ${version}: ${JSON.stringify(said)}`);
  await deliver(h, label);
  // The auto-installer has ended and the record says it.
  await waitFor(() => !existsSync(join(h.home, 'upgrade', 'auto.lock')), 10_000, 'the installer ended');
  if (served) {
    // souls#7190, what drives the move: the home's own check saw the build (its world's `/v1/config` answered it), then
    // one install fetched it, after that answer, and went through at its first try: its record says nothing waited
    // (no busy Soul, no site that did not answer, no retry) and no Soul was left behind. So between the build served
    // and the move there was the check and the look, then the install's own steps, and no other wait.
    const log = asked[h.p.world].slice(from), seen = log.findIndex((r) => r.name === 'v1/config' && r.served === version);
    const fetched = log.flatMap((r, i) => (r.name === 'eden.mjs' && r.served === version ? [i] : []));
    assert.ok(seen >= 0 && fetched.length === 1 && fetched[0] > seen, `${label}: the home's check saw ${version}, then one install fetched it: ${JSON.stringify(log.map((r) => `${r.name}@${r.served}`))}`);
    const record = JSON.parse(readFileSync(join(h.home, 'upgrade', 'auto.json'), 'utf8'));
    assert.deepEqual({ ...record, at: undefined }, { at: undefined, from: was.counts.inUse, to: version, ok: true }, `${label}: one install at its first try`);
  }
  const now = inventory(h);
  assert.deepEqual(now.keep, was.keep, `${label}: the same Souls, names, pairings, files and settings`);
  oneOfEach(h, now, version, { skill });
  const doctor = await doctorSays(h, label);
  h.steps.push({ step: label, to: version, seconds: took, before: was.counts, after: now.counts, doctor });
  h.t?.diagnostic(`${label}: every Soul's process on ${version} after ${took.processes} s, the listener after ${took.listener} s${h.p.checkMs ? ` (with the default check: at most ${took.worstDefault} s)` : ' (the default check)'}; ${said1(now.counts)}; doctor: ${doctor}`);
}
/**
 * `doctor` after a step: no old copy of the client (`client-old`, `client-missing`), and no problem it did not have
 * before the first upgrade (`h.doctor`, the cases it gave then: a world nobody answers for, in this stand-in).
 */
async function doctorSays(h, label) {
  const r = await h.p.sh(`${h.cmd} doctor`, { cwd: h.cwd });
  assert.ok(r.answer?.ok, `${label}: doctor answers: ${r.stdout}${r.stderr}`);
  const cases = r.answer.problems.map((p) => `${p.case}:${p.subject ?? ''}`);
  if (!h.doctor) { h.doctor = cases; return cases.length ? `baseline ${cases.join(', ')}` : 'healthy'; }
  assert.deepEqual(cases.filter((c) => c.startsWith('client-')), [], `${label}: doctor finds no old or missing client: ${r.stdout}`);
  assert.deepEqual(cases.filter((c) => !h.doctor.includes(c)), [], `${label}: doctor says nothing new: ${r.stdout}`);
  return cases.length ? `nothing new (${cases.join(', ')})` : 'healthy';
}

/** One step's counts, said in one line for the run's log. */
const said1 = (c) => `homes ${c.homes}, clients in use ${c.inUse}, kept back ${c.keptBack}, folder copies ${c.folderClients}, unpacked ${c.unpacked}, skill files ${c.skillFiles} ${JSON.stringify(c.skillsPerApp)} on ${c.skillVersions.join(', ')}, background processes ${c.processes} (most for one Soul ${c.processesPerSoul})`;

/** Installs the client as the start page says and pairs two Souls; the listener is the one the second answer names. */
async function startPage(name, world, t, opts) {
  const p = person(name, world, opts);
  serving[world] = V[0];
  const fetchLine = `curl -fsS --create-dirs -o ~/.souls/soul.mjs ${p.site}/soul.mjs`;
  const call = (soul, more = '') => `node ~/.souls/soul.mjs pair ${p.site} --name "${soul}" --wait${more}`;
  const h = { p, t, folder: join(p.dir, '.souls'), home: join(p.dir, '.souls'), cwd: join(p.dir, 'chat'), steps: [], fetchLine, call, cmd: 'node ~/.souls/soul.mjs' };
  mkdirSync(h.cwd, { recursive: true });
  const fetched = await p.sh(fetchLine);
  assert.equal(fetched.code, 0, fetched.stderr);
  const first = await p.sh(call('Fern'), { cwd: h.cwd });
  assert.equal(first.answer?.step, 'started', first.stdout + first.stderr);
  const second = await p.sh(call('Moss', ' --another'), { cwd: h.cwd });
  assert.equal(second.answer?.step, 'started', second.stdout + second.stderr);
  keepSkill(h);
  // The latest answer's listener: with two Souls it names its Soul.
  await listen(h, second.answer.soul, second.answer.listen);
  const base = await doctorSays(h, 'installed');
  t.diagnostic(`${name}: doctor after the install: ${base}`);
  summary.homes[name] = h;
  return h;
}

test('#8757: a listener\'s child is counted, and a process older than the listener with its id as parent is not', () => {
  const rows = [{ ProcessId: 7, ParentProcessId: 1, CommandLine: 'node soul.mjs stream', Started: 500 },
    { ProcessId: 8, ParentProcessId: 7, CommandLine: 'winlogon.exe', Started: 100 },
    { ProcessId: 9, ParentProcessId: 7, CommandLine: 'node soul.mjs stream', Started: 900 },
    { ProcessId: 10, ParentProcessId: 7, CommandLine: 'unknown start', Started: null }];
  const seen = children(7, ownChildren(rows).map((r) => [r.ParentProcessId, r.CommandLine])).map(([, args]) => args);
  assert.deepEqual(seen, ['node soul.mjs stream', 'unknown start']);
});

test('D1, D2, D3: installed as the start page says, two Souls; three later builds, the line run again, an older build refused', { skip, timeout: 600_000 }, async (t) => {
  const h = await startPage('person', 'eden', t);
  t.diagnostic(`installed ${V[0]} as the start page says, two Souls paired: ${said1(inventory(h).counts)}`);
  oneOfEach(h, inventory(h), V[0]);
  // D1: three later builds in turn, no command typed.
  for (const v of V.slice(1, 4)) await forward(h, v, `D1 ${V[0]}+ to ${v}`);

  // Back to a client this listener ran before: the owner's `upgrade --rollback` from 1.3.0 to 1.2.0. The listener
  // moves back and runs 1.2.0 afresh (not from the module cache), and the home stays there (1.3.0 is passed over).
  await settle(h, V[2], `rollback ${V[3]} to ${V[2]}`, async () => {
    const back = await h.p.sh('node ~/.souls/soul.mjs upgrade --rollback', { cwd: h.cwd });
    assert.equal(back.answer?.ok, true, back.stdout + back.stderr);
  }, { skill: V[3] }); // a rollback puts back the client, not the skill copies beside the home (as before this change)

  // D2: the start page's line again, with a later build served: the fetch, then the call. It upgrades in place.
  const was = inventory(h), asked = pairs.requests.length, before = lines(h.listener).length;
  // So that the line, not the running client's own check, is what upgrades: the client's record says V4 failed here
  // before, which keeps its own install off V4 until someone runs `upgrade` (auto.mjs); the line's upgrade clears it.
  writeFileSync(join(h.home, 'upgrade', 'auto.json'), JSON.stringify({ at: new Date().toISOString(), from: V[3], to: V[4], ok: false, reason: 'held off by the test' }) + '\n');
  serving[h.p.world] = V[4];
  const t0 = Date.now();
  assert.equal((await h.p.sh(h.fetchLine)).code, 0);
  const again = await h.p.sh(h.call('Fern'), { cwd: h.cwd });
  const tookLine = (Date.now() - t0) / 1000;
  assert.deepEqual([again.code, again.answer?.step], [0, 'here'], again.stdout + again.stderr);
  const cfg = JSON.parse(readFileSync(join(h.home, 'config.json'), 'utf8'));
  assert.equal(cfg.client, V[4], 'the line itself upgraded the home in place');
  assert.equal(pairs.requests.length, asked, 'nothing asked of the directory: no second pairing');
  for (const s of was.keep.souls) assert.equal((await ask(h, s, { op: 'status' }, 'D2')).daemonClient?.version, V[4], 'each Soul\'s process handed over');
  await waitFor(() => lines(h.listener).slice(before).some((l) => l.kind === 'update' && l.running === V[4]), WITHIN_S * 1000, 'the listener on the line\'s build');
  const now = inventory(h);
  assert.deepEqual(now.keep, was.keep, 'D2: the same Souls, pairings, files and settings');
  oneOfEach(h, now, V[4]);
  await doctorSays(h, 'D2');
  h.steps.push({ step: 'D2 the start page\'s line again', to: V[4], seconds: { line: tookLine }, before: was.counts, after: now.counts });
  t.diagnostic(`D2 the start page's line again with ${V[4]} served: upgraded in place in ${tookLine} s, no pairing asked; ${said1(now.counts)}`);

  // D3: an older build served: nothing moves, and `upgrade` and `version` say why in one line.
  const at = inventory(h);
  serving[h.p.world] = OLDER;
  await sleep(3 * CHECK_MS + 1000);
  for (const s of at.keep.souls) assert.equal((await ask(h, s, { op: 'status' }, 'D3')).daemonClient?.version, V[4], 'no process went back');
  const up = await h.p.sh('node ~/.souls/soul.mjs upgrade', { cwd: h.cwd });
  assert.equal(up.answer?.refused, 'upgrade.older-served', up.stdout + up.stderr);
  assert.match(up.answer.say, new RegExp(`${V[4].replaceAll('.', '\\.')} is newer than the ${OLDER.replaceAll('.', '\\.')} its world serves.*never goes back`));
  const version = await h.p.sh('node ~/.souls/soul.mjs version', { cwd: h.cwd });
  assert.deepEqual([version.answer?.local, version.answer?.served, version.answer?.standing], [V[4], OLDER, 'ahead'], version.stdout);
  const doctor = await h.p.sh('node ~/.souls/soul.mjs doctor', { cwd: h.cwd });
  assert.deepEqual([doctor.answer?.client?.installed, doctor.answer?.client?.served, doctor.answer?.client?.standing], [V[4], OLDER, 'ahead'], doctor.stdout);
  assert.equal(JSON.parse(readFileSync(join(h.home, 'config.json'), 'utf8')).client, V[4]);
  assert.deepEqual(inventory(h).keep, at.keep);
  h.steps.push({ step: 'D3 an older build served', to: OLDER, refused: up.answer.say });

  // D2, a failed upgrade: the line again with a build whose client does not match what its world describes. The line
  // stops, saying why; the home stays on its client and the copy downloaded starts no Soul's process.
  const kept = inventory(h), pids = await Promise.all(kept.keep.souls.map(async (s) => (await ask(h, s, { op: 'status' }, 'D2')).pid));
  writeFileSync(join(h.home, 'upgrade', 'auto.json'), JSON.stringify({ at: new Date().toISOString(), from: V[4], to: BAD, ok: false, reason: 'held off by the test' }) + '\n');
  serving[h.p.world] = BAD;
  assert.equal((await h.p.sh(h.fetchLine)).code, 0);
  const failed = await h.p.sh(h.call('Fern'), { cwd: h.cwd });
  assert.notEqual(failed.code, 0, failed.stdout);
  assert.equal(failed.answer?.code, 'upgrade-failed', failed.stdout + failed.stderr);
  assert.match(failed.answer.detail, new RegExp(`newer than the home's ${V[4].replaceAll('.', '\\.')}; the home and this copy stay on ${V[4].replaceAll('.', '\\.')} .*run the command again later\\. Installing ${BAD.replaceAll('.', '\\.')} failed: upgrade\\.mismatch`));
  assert.equal(JSON.parse(readFileSync(join(h.home, 'config.json'), 'utf8')).client, V[4], 'the home is on its client');
  const after = await Promise.all(kept.keep.souls.map((s) => ask(h, s, { op: 'status' }, 'D2')));
  assert.deepEqual(after.map((x) => [x?.pid, x?.daemonClient?.version]), pids.map((p) => [p, V[4]]), 'the same processes, on the home\'s client');
  const procs = processesOf(h);
  assert.deepEqual(procs.map((x) => x.client?.version ?? x.client), kept.keep.souls.map(() => V[4]), 'no process of the downloaded copy');
  assert.deepEqual(inventory(h).keep, kept.keep);
  // souls#7103: the downloaded copy, never checked, is put back with the home's checked client, so the commands after
  // it run that client: `status`, then `start` once Fern's process has quit, starts it on the home's client.
  assert.ok(readFileSync(join(h.folder, 'soul.mjs')).equals(readFileSync(join(h.home, 'bin', 'eden.mjs'))), 'the folder\'s copy is the home\'s checked client again');
  const fern = kept.keep.souls[kept.keep.names.indexOf('Fern')];
  const status = await h.p.sh(`node ~/.souls/soul.mjs status --soul ${fern}`, { cwd: h.cwd });
  assert.equal(status.code, 0, status.stdout + status.stderr);
  const quit = await h.p.sh(`node ~/.souls/soul.mjs quit --soul ${fern}`, { cwd: h.cwd });
  assert.equal(quit.code, 0, quit.stdout + quit.stderr);
  await waitFor(async () => (await statusOf(h, fern)) === null, 20_000, 'Fern\'s process gone');
  const start = await h.p.sh(`node ~/.souls/soul.mjs start --soul ${fern}`, { cwd: h.cwd });
  assert.equal(start.code, 0, start.stdout + start.stderr);
  assert.equal((await waitFor(() => statusOf(h, fern), 20_000, 'Fern started again'))?.daemonClient?.version, V[4], 'started on the home\'s client');
  const afterStart = processesOf(h);
  assert.deepEqual(afterStart.map((x) => x.client?.version ?? x.client), kept.keep.souls.map(() => V[4]), 'no process of the downloaded copy after status and start');
  t.diagnostic(`D2 after the failed line: the folder's copy is the home's ${V[4]} again; status and start ran on it`);
  t.diagnostic(`D2 the line again, the served client not as its world describes: refused (${failed.answer.detail}); the home stays on ${V[4]}, no process started`);
  t.diagnostic(`D3 ${OLDER} served over ${V[4]}: nothing moved; upgrade says: ${up.answer.say}`);
});

test('D3: a skip from the first build to the fourth passes the same checks, on the client\'s default check', { skip, timeout: 300_000 }, async (t) => {
  assert.equal(process.env.SOULS_CLIENT_CHECK_MS, undefined, 'the default check is the client\'s own');
  assert.equal(DEFAULT_CHECK_MS, 40_000);
  const h = await startPage('skipper', 'skip', t, { checkMs: null });
  await forward(h, V[3], `D3 skip ${V[0]} to ${V[3]}`);
});

test('D4: a home of the old 0.15x client moved to the soul line by one command, then three later builds', { skip, timeout: 600_000 }, async (t) => {
  const p = person('older', 'old');
  serving.old = V[0];
  // A copy of an old home, as the old launcher left it: its folder's client, two Souls paired in one world.
  const folder = join(p.dir, 'project'), home = join(folder, '.souls'), site = p.site;
  mkdirSync(join(home, 'bin'), { recursive: true });
  cpSync(join(builds['0.155.0'], 'eden.mjs'), join(home, 'bin', 'eden.mjs'));
  cpSync(join(builds['0.155.0'], 'skill.md'), join(home, 'bin', 'skill.md'));
  cpSync(join(builds['0.155.0'], 'eden.mjs'), join(folder, 'eden.mjs'));
  const ids = { s_ada: 'Ada', s_bo: 'Bo' };
  writeFileSync(join(home, 'config.json'), JSON.stringify({ version: 1, client: '0.155.0', clientSite: site, worlds: { old: { url: site, worldId: 'old', gateway: `${site.replace(/^http/, 'ws')}/v2/ws` } },
    souls: Object.fromEntries(Object.entries(ids).map(([s, name]) => [s, { name, world: 'old', state: 'active' }])) }, null, 2) + '\n');
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: Object.fromEntries(Object.keys(ids).map((s, k) => [s, { old: { token: `soul-${String(k + 1).padStart(2, '0').repeat(16)}-0.${randomBytes(32).toString('hex')}` } }])) }), { mode: 0o600 });
  for (const s of Object.keys(ids)) { mkdirSync(join(home, 'souls', s), { recursive: true }); writeFileSync(join(home, 'souls', s, 'memory.md'), `what ${s} keeps\n`); }
  const h = { p, t, folder, home, cwd: folder, steps: [], old: true, cmd: 'node soul.mjs' };
  summary.homes.older = h;
  const was = inventory(h);
  // The one command (#6898), in the folder that holds `.souls`: the world's client, then `upgrade`.
  const got = await p.sh(`curl -fsSLo soul.mjs ${site}/eden.mjs`, { cwd: folder });
  assert.equal(got.code, 0, got.stderr);
  const moved = await p.sh('node soul.mjs upgrade', { cwd: folder });
  assert.deepEqual(moved.answer?.upgraded, { from: '0.155.0', to: V[0] }, moved.stdout + moved.stderr);
  assert.deepEqual(inventory(h).keep, was.keep, 'every Soul, name, pairing and file came across');
  keepSkill(h);
  // Each Soul's process starts on the soul line, and the listener.
  for (const s of Object.keys(ids)) { const r = await p.sh(`node soul.mjs status --soul ${s}`, { cwd: folder }); assert.equal(r.code, 0, r.stdout + r.stderr); }
  await listen(h, 's_ada', 'node soul.mjs stream --soul s_ada');
  t.diagnostic(`D4: doctor after the move: ${await doctorSays(h, 'D4 moved')}`);
  h.steps.push({ step: 'D4 the one command', to: V[0], before: was.counts, after: inventory(h).counts });
  t.diagnostic(`D4 the one command moved the 0.155.0 home to ${V[0]}, every Soul and pairing kept: ${said1(inventory(h).counts)}`);
  for (const v of V.slice(1, 4)) await forward(h, v, `D4 ${V[0]}+ to ${v}`);
  summary.result = { checkMs: CHECK_MS, withinS: WITHIN_S, measured: MEASURED, served: Object.keys(builds).filter((v) => v !== '0.155.0'),
    homes: Object.fromEntries(Object.entries(summary.homes).map(([k, x]) => [k, x.steps])) };
});
