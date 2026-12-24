#!/usr/bin/env node
// The long run (soulsimulation/soulsimulation#10194): ten Souls of one home in a local test world with
// scripted minds, a scripted owner who writes now and then, and a scripted conductor (`conductor.mjs`) with the published
// commands and nothing else. No model is called; everything stays under --dir and on this machine's loopback.
//
//   node tools/client-eval/director/long.mjs run --dir <fresh folder> --souls <souls checkout> [--hours 24] [--port 17600]
//        [--template worlds/templates/eden-district.json] [--no-faults] [--sends] [--stands 15] [--most-mb 950] [--commit <of a client that is no checkout>]
//   node tools/client-eval/director/long.mjs report --dir <folder>     the report again, of a run that is going or over
//   node tools/client-eval/director/long.mjs standing --dir <folder>   who began nothing for --stands minutes now, and why
//   node tools/client-eval/director/long.mjs stop --dir <folder>       ends a run (a file STOP in its folder does too), and what it left
//
// It runs in the foreground until the hours are over, or until it is stopped (Ctrl-C, SIGTERM), and stops what it
// started either way; a small second process (`mind-the-end`) does that if this one is killed outright. In --dir:
//
//   hours.log      a line an hour (an eighth of the run for one under four hours): what happened, from the records below
//   state.txt      the same moment for somebody who looks in: versions, acts, messages, who stood and why; also printed
//   pids.json      every process of the run, each minute: the world's programs, each Soul's client, the listener
//   run.jsonl      the conductor's deliveries and turns, the owner's messages, the faults; samples.jsonl memory and CPU
//   report.md, report.json    at the end (and by `report`)
//
// A Soul that is awake, has an open plan and begins nothing for --stands minutes is written down with its cause, in run.jsonl,
// long.log, the hour's line and the report; the run goes on.
//
// A stretch in which nothing ran (the machine slept) is written to hours.log, run.jsonl and the head of the report. After a
// restart of the machine nobody writes: hours.log then has no ENDED line, and `report` says that the run broke off. The run
// ends itself when its folder holds more than --most-mb.
//
// The day, as parts of the hours (T): the owner writes to a Soul's page every T/36 (4 minutes at least), asks one Soul to
// host a picnic at 0.06, all to gather at 0.20; the chat is killed at 0.30 and a new one takes over from the notes 0.02
// later; the world is restarted at 0.42; one Soul's client is killed (-9) at 0.50; the owner says at 0.56 to be in for
// the night, which is 0.60 to 0.90, quiet; then a morning. A Soul stays with one thing for T/36, 5 to 40 minutes.
// An engine already built: V2_BIN, V2_REPLICA_PKG and V2_WEB, as the souls checkout's v2/tools/dev/run.sh reads them.
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, realpathSync, renameSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isMain } from '../../lib/is-main.mjs';
import { EXAMPLES } from '../../../src/home/cast-up.mjs';
import { runtimeOf } from '../../../src/home/home.mjs';
import { budgetOf, readAutomation, readTurns } from '../../../src/wake/turns.mjs';
import { command } from './home.mjs';
import { placeBoard } from './kit.mjs';
import { makeConductor, notesOf } from './conductor.mjs';
import { ALL_HOURS, begun, endOf, gapOf, jsonl, ledger, middle, most, remembered, stillWindows, toAct, toldOf, whole, whyStill, windows } from './records.mjs';

const HERE = fileURLToPath(import.meta.url), ROOT = resolve(dirname(HERE), '../../..');
const MIN = 60_000, HOUR = 3_600_000, GAP_MS = 2 * MIN, STOP = 'STOP';
export const OWNER = 'kitowner';
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const est = (t) => new Date(t).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: false });
const clampTo = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/** The run's parts, in ms from its start. `sends`: the Souls' plans are those of a whole day, however short the run. */
export function dayOf(hours, { sends = false } = {}) {
  const T = hours * HOUR, at = (f) => Math.round(T * f);
  return { T, mailMs: Math.max(4 * MIN, at(1 / 36)), gapMs: sends ? 39 * MIN : Math.round(clampTo(at(1 / 36), 5 * MIN, 40 * MIN) / MIN) * MIN, windowMs: clampTo(at(1 / 24), 10 * MIN, HOUR), lineMs: hours >= 4 ? HOUR : Math.max(5 * MIN, at(1 / 8)),
    host: at(0.06), gather: at(0.2), chatEnds: at(0.3), chatBack: at(0.32), restart: at(0.42), kill: at(0.5), nightSaid: at(0.56), night: sends ? { from: T, to: T } : { from: at(0.6), to: at(0.9) } };
}

const PLACES = ['oak-1', 'commons-pavilion', 'commons notice board', 'oak-3', 'street-lamp-1', 'festival-balloon'];
/** `--sends`: the owner sends each Soul somewhere every 10 to 20 minutes and writes nothing else. */
export function sendPlan(day, names) {
  const out = [];
  names.forEach((name, i) => {
    for (let t = (2 + i) * MIN, k = 0; t < day.T - 6 * MIN; t += (10 + (i * 7 + k * 3) % 11) * MIN, k++) out.push({ after: t, name, text: `Go to the ${PLACES[(i + k) % PLACES.length]}, please.` });
  });
  return out;
}

/** The owner's page messages: every `mailMs` outside the night, to the Souls in turn; every other one a walk, the rest a question. */
export function mailPlan(day, names) {
  const out = [];
  for (let t = Math.min(2 * MIN, day.mailMs), k = 0; t < day.T - 6 * MIN; t += day.mailMs, k++) {
    if (t > day.night.from - 2 * MIN && t < day.night.to + MIN) continue;
    out.push({ after: t, name: names[(k * 3) % names.length], text: k % 2 ? 'What are you up to?' : `Go to the ${PLACES[(k / 2) % PLACES.length]}, please.` });
  }
  return out;
}

/** macOS moves idle memory into compressed pages, which `ps` leaves out: there, what `top` calls MEM, with them in it. */
const footprint = (pids) => {
  if (process.platform !== 'darwin') return new Map();
  try {
    return new Map(execFileSync('top', ['-l', '1', '-stats', 'pid,mem', ...pids.flatMap((p) => ['-pid', String(p)])], { encoding: 'utf8', timeout: 20_000, stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').flatMap((l) => {
      const m = /^\s*(\d+)\s+(\d+(?:\.\d+)?)([KMG])/.exec(l);
      return m ? [[Number(m[1]), Math.round(Number(m[2]) * { K: 1 / 1024, M: 1, G: 1024 }[m[3]])]] : [];
    }));
  } catch { return new Map(); }
};
const psOf = (pids) => {
  if (!pids.length) return new Map();
  let out = '';
  try { out = execFileSync('ps', ['-o', 'pid=,rss=,time=', '-p', pids.join(',')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { out = String(e.stdout ?? ''); }
  const whole = footprint(pids);
  return new Map(out.split('\n').flatMap((l) => {
    const m = /^\s*(\d+)\s+(\d+)\s+(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)\s*$/.exec(l);
    return m ? [[Number(m[1]), { mb: whole.get(Number(m[1])) ?? Math.round(Number(m[2]) / 1024), rss: Math.round(Number(m[2]) / 1024), cpuS: Number(m[3] ?? 0) * 86400 + Number(m[4] ?? 0) * 3600 + Number(m[5]) * 60 + Number(m[6]) }]] : [];
  }));
};
/** When this machine last started (`boottime`) or woke (`waketime`), in ms, or null where it does not say. */
const machine = (what) => {
  try {
    const text = process.platform === 'linux' ? (what === 'boottime' ? readFileSync('/proc/stat', 'utf8') : '') : execFileSync('sysctl', ['-n', `kern.${what}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const m = /sec = (\d+)|^btime (\d+)/m.exec(text), sec = Number(m?.[1] ?? m?.[2] ?? 0);
    return sec ? sec * 1000 : null;
  } catch { return null; }
};
/** The commit a checkout is at, or null outside one. */
const commitOf = (dir) => { try { return execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
/** What the folder takes on the disk, in MB, or null. */
const sizeOf = (dir) => { try { return Math.round(Number(execFileSync('du', ['-sk', dir], { encoding: 'utf8', timeout: MIN, stdio: ['ignore', 'pipe', 'ignore'] }).split('\t')[0]) / 1024); } catch (e) { const k = Number(String(e.stdout ?? '').split('\t')[0]); return k ? Math.round(k / 1024) : null; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const commandOf = (pid) => { try { return execFileSync('ps', ['-ww', '-o', 'command=', '-p', String(pid)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const readJson = (f, none = null) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return none; } };
const keep = (f, v) => { writeFileSync(`${f}.tmp`, JSON.stringify(v, null, 1) + '\n'); renameSync(`${f}.tmp`, f); };

/** Stops what `pids.json` of `dir` names: a process goes only while its command still names this run's folder (a pid is
 *  used again by others). → what was stopped */
export async function stopRun(dir, { graceMs = 20_000 } = {}) {
  const p = readJson(join(dir, 'pids.json')), stopped = [];
  if (!p) return stopped;
  const marks = [dir, p.link].filter(Boolean), ours = (pid) => { const c = commandOf(pid); return c && marks.some((m) => c.includes(m)); };
  const lockOf = (id) => readJson(runtimeOf(join(dir, 'home/.souls'), id).lock)?.pid;
  const clients = () => (existsSync(join(dir, 'home/.souls/souls')) ? readdirSync(join(dir, 'home/.souls/souls')).map(lockOf) : []);
  const all = () => [...new Set([p.world, ...Object.values(p.programs ?? {}), ...Object.values(p.clients ?? {}), ...clients(), p.listener])].filter((x) => Number.isInteger(x) && x > 1 && x !== process.pid && ours(x));
  for (const [sig, ms] of [['SIGTERM', graceMs], ['SIGKILL', 3000]]) {
    const list = all();
    if (!list.length) break;
    for (const pid of list) try { process.kill(pid, sig); stopped.push(`${pid} ${sig}`); } catch { /* gone */ }
    for (const end = Date.now() + ms; Date.now() < end && list.some((pid) => ours(pid));) await sleep(300);
  }
  if (p.link) try { unlinkSync(p.link); } catch { /* gone */ }
  return stopped;
}

/** The world: the template with a notice board, served by the checkout's run.sh with this checkout's client. */
async function startWorld({ dir, souls, template, port, log, env = {} }) {
  const W = await import(pathToFileURL(join(souls, 'tools/playtest/arena/new-engine/world.mjs')).href);
  const facts = W.exportFacts(template, join(dir, 'facts.json'), W.mapFor(template, souls), { checkout: souls });
  writeFileSync(facts, JSON.stringify(placeBoard(JSON.parse(readFileSync(facts, 'utf8')), { name: 'commons notice board', at: [6, 6] })));
  const client = join(dir, 'client');
  execFileSync(process.execPath, [join(ROOT, 'served/build.mjs'), '--out', client, '--version', '0.6.99'], { cwd: ROOT, env: { ...process.env, HOME: join(dir, 'home') }, stdio: ['ignore', 'ignore', 'pipe'] });
  const folder = join(dir, 'world');
  mkdirSync(join(folder, 'store'), { recursive: true });
  // a world's sockets are in its folder and their path is short (104 bytes on macOS): run through a short link
  const short = join(tmpdir(), `long-${process.pid}`), link = short.length <= 48 ? short : join('/tmp', `long-${process.pid}`);
  symlinkSync(folder, link);
  port = await W.freePorts(port);
  const child = spawn('bash', [join(souls, 'v2/tools/dev/run.sh'), '--port', String(port), '--dir', link, '--facts', facts, '--client', client],
    { cwd: souls, detached: true, stdio: ['ignore', 'pipe', openSync(join(dir, 'world.log'), 'a')], env: { ...process.env, ...env, HOME: join(dir, 'home'), BRAIN_MODE: 'fake', WORLDD_STORE: `folder:${join(folder, 'store')}` } });
  let said = '';
  child.stdout.on('data', (d) => { said += d; appendFileSync(join(dir, 'world.log'), d); });
  const wait = async (re, ms) => { for (const end = Date.now() + ms; !re.test(said);) { if (child.exitCode !== null || child.signalCode !== null) throw new Error(`the world ended (${child.exitCode ?? child.signalCode}); see world.log`); if (Date.now() > end) throw new Error(`the world did not say ${re} in ${ms / 1000} s`); await sleep(100); } };
  const at = W.addresses(port);
  const programs = () => {
    let out = '';
    try { out = execFileSync('ps', ['-ww', '-o', 'pid=,command=', '-g', String(child.pid)], { encoding: 'utf8' }); } catch { /* none */ }
    return Object.fromEntries(out.split('\n').flatMap((l) => { const m = /^\s*(\d+) (.*)$/.exec(l); const n = m && /(worldd|gatewayd|directoryd|origin\.mjs|caddy)\b/.exec(m[2].split(' --')[0].replace(link, '')); return n && Number(m[1]) !== child.pid ? [[n[1].replace('.mjs', ''), Number(m[1])]] : []; }));
  };
  return { ...at, child, link, port, wait, programs, folder,
    async restart() { const t = Date.now(); said = ''; process.kill(child.pid, 'SIGUSR1'); await wait(/^restarted worldd/m, 10 * MIN); log(`world restarted in ${Date.now() - t} ms`); return Date.now() - t; } };
}

/** One run; → the report. */
export async function run({ dir, souls, hours = 24, template = 'worlds/templates/eden-district.json', port = 17600, faults = true, sends = false, stands = 15, mostMb = 950, commit = commitOf(ROOT) }) {
  mkdirSync(dir, { recursive: true });
  dir = realpathSync(dir);
  if (existsSync(join(dir, 'run.jsonl'))) throw new Error('--dir holds a run already: name a fresh folder');
  const day = dayOf(hours, { sends }), homeDir = join(dir, 'home');
  mkdirSync(homeDir, { recursive: true });
  const log = (s) => { const l = `${est(Date.now())} ${s}`; console.log(l); appendFileSync(join(dir, 'long.log'), `${new Date().toISOString()} ${s}\n`); };
  const told = (row) => appendFileSync(join(dir, 'run.jsonl'), JSON.stringify(row) + '\n');
  const pids = { runner: process.pid, link: null, world: null, programs: {}, clients: {}, listener: null, minder: null };
  const keepPids = () => keep(join(dir, 'pids.json'), pids);
  keepPids();
  // the second process: it ends the run's processes when this one is gone without having done so (its stdin closes)
  const minder = spawn(process.execPath, [HERE, 'mind-the-end', '--dir', dir], { detached: true, stdio: ['pipe', openSync(join(dir, 'minder.log'), 'a'), openSync(join(dir, 'minder.log'), 'a')] });
  minder.stdin.on('error', () => {}); minder.unref();
  pids.minder = minder.pid; keepPids();

  let conductor = null, world = null, over = false, why = ALL_HOURS, stopping = null;
  const timers = new Set();
  const stopAll = () => (stopping ??= (async () => {
    over = true;
    for (const t of timers) clearInterval(t);
    await conductor?.end();
    const stopped = await stopRun(dir);
    log(`stopped: ${stopped.length} signals`);
  })());
  const onSignal = (s) => { why = `stopped by ${s}`; over = true; };
  process.on('SIGINT', onSignal); process.on('SIGTERM', onSignal);
  const pause = async (until) => { while (!over && Date.now() < until) await sleep(Math.min(500, Math.max(1, until - Date.now()))); };

  try {
    world = await startWorld({ dir, souls, template, port, log });
    Object.assign(pids, { world: world.child.pid, link: world.link }); keepPids();
    await world.wait(/^ready /m, 15 * MIN);
    pids.programs = world.programs(); keepPids();
    const h = { folder: homeDir, home: join(homeDir, '.souls'), cli: join(homeDir, '.souls/soul.mjs'), env: { PATH: process.env.PATH, HOME: homeDir, SOULS_HOME: join(homeDir, '.souls'), BRAIN_MODE: 'fake' } };
    mkdirSync(h.home, { recursive: true });
    writeFileSync(h.cli, Buffer.from(await (await fetch(`${world.page}soul.mjs`)).arrayBuffer())); // as INSTALL.md fetches it
    const looks = ['casual', 'punk', 'woman'];
    const cast = [...EXAMPLES.picnic.souls, ...EXAMPLES.workshop.souls].map(({ name, character }, k) => ({ name, character, look: looks[k % 3] }));
    writeFileSync(join(dir, 'cast.json'), JSON.stringify({ format: 'souls-cast/1', story: 'Ten neighbours of one owner share the district.', souls: cast }));
    const up = await command(h, ['cast', 'up', join(dir, 'cast.json'), '--world', world.page, '--owner', OWNER], { timeoutMs: 15 * MIN });
    const people = (up.lines.at(-1)?.souls ?? []).filter((s) => s.id && s.joined).map((s) => ({ name: s.name, id: s.id }));
    if (people.length !== cast.length) throw new Error(`cast up: ${up.out.slice(-600)} ${up.err.slice(-300)}`);
    log(`cast up: ${people.length} Souls in ${Math.round(up.ms / 1000)} s${up.lines.at(-1).ok ? '' : ` (${String(up.lines.at(-1).say).slice(0, 200)})`}`);
    const idOf = Object.fromEntries(people.map((p) => [p.name, p.id]));
    const t0 = Date.now(), at = (ms) => t0 + ms, night = { from: at(day.night.from), to: at(day.night.to) };
    keep(join(dir, 'meta.json'), { t0, hours, stands, mostMb, day, night, people, page: world.page, history: `${world.base}/s/w/dev/history/`, directory: world.directory, template, faults, client: commit, engine: commitOf(souls) });

    const post = (path, body) => fetch(new URL(path, world.directory), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, test_person: OWNER }), signal: AbortSignal.timeout(20_000) }).then((r) => r.json());
    const mail = async (name, text) => {
      const r = await post('/v1/mailbox/put', { soul: idOf[name].replace(/^s_/, 'soul-'), text }).catch((e) => ({ error: String(e.message ?? e) }));
      told({ what: 'mail', id: r.id ?? null, name, soul: idOf[name], at: Date.now(), text, ...(r.id ? {} : { refused: r }) });
    };
    const runCommand = (words, opts) => command(h, words, { timeoutMs: 5 * MIN, ...opts });
    const chat = () => makeConductor({ run: runCommand, notesFile: notesOf(h.home), gapMs: day.gapMs, told, log });

    // memory and processor, each minute; every pid with them
    const sample = () => {
      try {
        pids.clients = Object.fromEntries(people.map((p) => [p.name, readJson(runtimeOf(h.home, p.id).lock)?.pid ?? null]));
        pids.programs = world.programs(); keepPids();
        const named = { ...pids.clients, ...pids.programs }, ps = psOf(Object.values(named).filter(Boolean));
        appendFileSync(join(dir, 'samples.jsonl'), JSON.stringify({ at: Date.now(), load: Math.round(loadavg()[0] * 10) / 10, listening: conductor?.listening ?? false, of: Object.fromEntries(Object.entries(named).map(([n, pid]) => [n, pid ? { pid, ...(ps.get(pid) ?? { gone: true }) } : null])) }) + '\n');
      } catch (e) { log(`sample: ${e.message}`); }
    };
    sample(); timers.add(setInterval(sample, MIN));

    // a stretch without a tick: the machine slept, or stood. It is written down, and no waking window that touches it counts
    let tick = Date.now();
    const ticks = () => {
      const now = Date.now(), from = tick;
      tick = now;
      if (existsSync(join(dir, STOP)) && !over) { why = 'stopped by request'; over = true; }
      if (now - from <= GAP_MS) return;
      const g = gapOf(from, now, machine('waketime')), l = `${est(now)} GAP: ${g.asleep ? 'the machine slept' : 'nothing ran (the machine slept or stood)'} from ${est(from)}, ${Math.round((now - from) / MIN)} min`;
      told(g); appendFileSync(join(dir, 'hours.log'), l + '\n'); log(l);
    };
    timers.add(setInterval(ticks, 10_000));
    // the folder's size: the run ends itself before it takes more than `mostMb`
    const size = () => {
      const mb = sizeOf(dir);
      if (mb === null) return;
      told({ what: 'size', at: Date.now(), mb });
      if (mb > mostMb && !over) { why = `stopped itself: its folder holds ${mb} MB, over ${mostMb}`; over = true; }
    };
    size(); timers.add(setInterval(size, 5 * MIN));

    // who is awake, has an open plan and began nothing for `stands` minutes, and why; the run goes on
    const seen = { last: new Map(), to: t0 }, saidStill = new Set();
    const standing = async () => {
      try {
        for (const x of await standingNow(dir, seen)) {
          const key = `${x.soul} ${x.since} ${x.kind}`;
          if (saidStill.has(key)) continue;
          saidStill.add(key); told({ what: 'stands', ...x });
          if (x.kind !== 'own-wait') log(`${x.name} stands since ${est(x.since)}: ${x.cause}`);
        }
      } catch (e) { log(`standing: ${e.message}`); }
    };
    timers.add(setInterval(standing, Math.max(1, stands / 3) * MIN));

    conductor = chat(); conductor.start();
    log(`the run begins: ${hours} h, night ${est(night.from)} to ${est(night.to)}, a line each ${Math.round(day.lineMs / MIN)} min in hours.log`);
    appendFileSync(join(dir, 'hours.log'), `${est(t0)} begins: ${hours} h, ${versions(readJson(join(dir, 'meta.json')))}. The last line of a run that ended begins with ENDED; without one it broke off.\n`);

    // what happens when
    const events = (sends ? sendPlan : mailPlan)(day, people.map((p) => p.name)).map((m) => [m.after, () => mail(m.name, m.text)]);
    if (!sends) events.push([day.host, () => { conductor.direct(people[0].name, `Host a "Picnic by the notice board" in ${Math.max(5, Math.round(day.gapMs / MIN / 2))} minutes and ask everybody.`); }]);
    if (!sends) events.push([day.gather, () => { conductor.direct('all', `Everybody at the commons-pavilion at ${new Date(Date.now() + Math.max(6 * MIN, day.T * 0.03)).toISOString()}, please.`); }]);
    if (!sends) events.push([day.nightSaid, () => { conductor.direct('all', `Be in for the night from ${new Date(night.from).toISOString()} to ${new Date(night.to).toISOString()}.`); }]);
    if (faults && !sends) {
      events.push([day.chatEnds, async () => { told({ what: 'fault', fault: 'chat-killed', at: Date.now() }); log('fault: the chat is killed'); await conductor.end(); }]);
      events.push([day.chatEnds + (day.chatBack - day.chatEnds) / 2, () => mail(people[4].name, 'Go to the oak-1, please.')]); // written while nobody listens
      events.push([day.chatBack, () => { told({ what: 'fault', fault: 'chat-new', at: Date.now() }); log('a new chat takes over from the notes'); conductor = chat(); conductor.start(); }]);
      events.push([day.restart, async () => {
        const from = Date.now(); log('fault: the world is restarted');
        setTimeout(() => mail(people[6].name, 'What are you up to?'), 1500);
        const ms = await world.restart(); pids.programs = world.programs(); keepPids();
        told({ what: 'fault', fault: 'world-restart', at: from, ms });
      }]);
      events.push([day.kill, async () => {
        const p = people[3], pid = readJson(runtimeOf(h.home, p.id).lock)?.pid;
        if (!pid || !commandOf(pid).includes(dir)) { told({ what: 'fault', fault: 'client-kill', at: Date.now(), name: p.name, skipped: 'its process was not found' }); return; }
        const from = Date.now(); process.kill(pid, 'SIGKILL'); log(`fault: ${p.name}'s client (${pid}) is killed`);
        let back = null; // by itself, before anybody writes to it
        for (const end = from + 3 * MIN; !over && !back && Date.now() < end; await sleep(500)) { const n = readJson(runtimeOf(h.home, p.id).lock)?.pid; if (n && n !== pid && alive(n)) back = Date.now() - from; }
        told({ what: 'fault', fault: 'client-kill', at: from, name: p.name, pid, backByItselfMs: back });
        await mail(p.name, 'What are you up to?');
      }]);
    }
    events.sort((a, b) => a[0] - b[0]);
    let line = 0;
    const lines = (async () => { while (!over && at((line + 1) * day.lineMs) <= at(day.T) + 1000) { await pause(at((line + 1) * day.lineMs)); if (over) return; line++; try { const l = await hourLine(dir, line); appendFileSync(join(dir, 'hours.log'), l + '\n'); log(l); const now = await stateNow(dir, line); writeFileSync(join(dir, 'state.txt'), now); console.log(now); } catch (e) { appendFileSync(join(dir, 'hours.log'), `${est(Date.now())} hour ${line}: no line (${e.message})\n`); } } })();
    for (const [after, act] of events) {
      await pause(at(after));
      if (over) break;
      if (Date.now() - at(after) > 2 * MIN) told({ what: 'late', at: Date.now(), byMs: Date.now() - at(after) });
      Promise.resolve().then(act).catch((e) => { log(`event: ${e.message}`); told({ what: 'error', at: Date.now(), detail: String(e.message) }); });
    }
    await pause(at(day.T));
    if (!over) await lines;
    ticks(); told({ what: 'end', at: Date.now(), why });
    const r = await report(dir);
    appendFileSync(join(dir, 'hours.log'), `ENDED ${est(Date.now())}: ${r.ended}${r.gaps.length ? `; nothing ran for ${sum(r.gaps.map((g) => g.min))} min (${r.gaps.length} gaps)` : ''}\n`);
    over = true;
    log(`the run is over: ${why}. ${join(dir, 'report.md')}`);
    return r;
  } catch (e) { told({ what: 'error', at: Date.now(), detail: String(e.stack ?? e) }); throw e; } finally {
    await stopAll();
    minder.stdin.end();
  }
}

/** Everything the report counts, from the records in `dir` and, while it is up, the world's. The world's rows and the
 *  mailbox's states are kept in the folder each time, so a report can be made again when the world is gone. */
async function facts(dir, now = Date.now()) {
  const meta = readJson(join(dir, 'meta.json')), rows = jsonl(join(dir, 'run.jsonl')), samples = jsonl(join(dir, 'samples.jsonl'));
  const ended = endOf(rows, samples, { runnerUp: /long\.mjs/.test(commandOf(readJson(join(dir, 'pids.json'))?.runner)), bootAt: machine('boottime'), planned: meta.t0 + meta.hours * HOUR, now }), end = ended.at, gaps = rows.filter((r) => r.what === 'gap');
  const kept = readJson(join(dir, 'world-rows.json'), { rows: [], to: meta.t0, states: {} });
  try {
    const fresh = await begun(meta.history, kept.to - 5 * MIN, end), seen = new Set(kept.rows.map((r) => `${r.at} ${r.soul} ${r.kind}`));
    kept.rows.push(...fresh.filter((r) => !seen.has(`${r.at} ${r.soul} ${r.kind}`)));
    kept.to = end;
    for (const m of rows.filter((r) => r.what === 'mail' && r.id && !['done', 'failed'].includes(kept.states[r.id]))) {
      const r = await fetch(new URL('/v1/mailbox/read', meta.directory), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: m.id, test_person: OWNER }), signal: AbortSignal.timeout(20_000) });
      kept.states[m.id] = (await r.json())?.state ?? null;
    }
    keep(join(dir, 'world-rows.json'), kept);
  } catch (e) { if (kept.to === meta.t0) throw e; } // the world is gone: what was kept last
  const mails = ledger(rows.filter((r) => r.what === 'mail' && r.id), rows, kept.states, end);
  return { meta, rows, samples, end, ended, gaps, world: kept.rows, mails, turnList: readTurns(join(dir, 'home/.souls')).filter((r) => r.at >= meta.t0 && !r.back && !r.gone) }; // without what was given back as not printed
}

/** Who of the run in `dir` is awake, has an open plan and began nothing for the run's `stands` minutes at `now`, and why.
 *  `seen`: what a look before this one read of the world's index (`last`: each Soul's newest act, `to`: read up to there). */
export async function standingNow(dir, seen = { last: new Map(), to: null }, now = Date.now()) {
  const meta = readJson(join(dir, 'meta.json')), home = join(dir, 'home/.souls'), { night } = meta;
  for (const b of await begun(meta.history, (seen.to ?? meta.t0) - 5 * MIN, now)) if (b.at > (seen.last.get(b.soul) ?? 0)) seen.last.set(b.soul, b.at);
  seen.to = now;
  if (now >= night.from && now < night.to) return [];
  const left = budgetOf(readAutomation(home), readTurns(home), now).hourLeft, woke = Math.max(0, ...jsonl(join(dir, 'run.jsonl')).filter((r) => r.what === 'gap').map((r) => r.to));
  return meta.people.flatMap((p) => {
    const since = Math.max(seen.last.get(p.id) ?? 0, meta.t0, now >= night.to ? night.to : 0, woke);
    if (now - since <= (meta.stands ?? 15) * MIN) return [];
    const pid = readJson(runtimeOf(home, p.id).lock)?.pid, why = whyStill(readJson(join(home, 'souls', p.id, 'plan.json')), { now, up: Boolean(pid && alive(pid)), left, clock: est });
    if (!why) return [];
    const { from = 0, ...said } = why, stood = Math.max(since, from); // a wait the plan named before this is not its standing
    return now - stood > (meta.stands ?? 15) * MIN ? [{ at: now, name: p.name, soul: p.id, since: stood, ...said }] : [];
  });
}

const memoryOf = (samples, names) => names.map((n) => ({ name: n, mb: samples.map((s) => s.of[n]?.mb).filter(Number.isFinite) }));
/** Processor seconds a Soul's client used over the samples (a new process begins at nothing). */
const cpuOf = (samples, name) => samples.reduce((sum, s, k) => { const a = samples[k - 1]?.of[name], b = s.of[name]; return k && a?.cpuS != null && b?.cpuS != null ? sum + (a.pid === b.pid ? Math.max(0, b.cpuS - a.cpuS) : b.cpuS) : sum; }, 0);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

const versions = (meta) => `engine ${meta.engine ?? 'commit not known'}, client ${meta.client ?? 'commit not known'}`;
/** How many processors the processes `names` kept busy over the samples, on average. */
const busy = (samples, names) => { const s = (samples.at(-1)?.at - samples[0]?.at) / 1000; return s > 0 ? (sum(names.map((n) => cpuOf(samples, n))) / s).toFixed(2) : '?'; };
const PROGRAMS = ['directoryd', 'worldd', 'gatewayd', 'origin', 'caddy'];

/** What somebody who looks in now wants to know, from the run's own records; `state.txt`, written anew at each hour's line. */
export async function stateNow(dir, n) {
  const f = await facts(dir), { meta, rows, end } = f, names = meta.people.map((p) => p.name), hour = end - meta.day.lineMs, within = (r) => r.at >= hour && r.at < end;
  const acts = f.world.filter((r) => r.at >= meta.t0 && r.at < end), stood = rows.filter((r) => r.what === 'stands' && r.kind !== 'own-wait'), lost = f.mails.filter((m) => m.lost), twice = f.mails.filter((m) => m.twice), last = f.samples.at(-1);
  const mb = sum(names.map((x) => last?.of[x]?.mb ?? 0)), recent = f.samples.filter(within), named = (ms) => ms.map((m) => `${m.name} ${est(m.at)}`).join(', ');
  return [`STATE ${versions(meta)}`,
    `${est(end)} EST: line ${n}, ${((end - meta.t0) / HOUR).toFixed(1)} of ${meta.hours} h; began ${est(meta.t0)}, ends ${est(meta.t0 + meta.hours * HOUR)}; night ${est(meta.night.from)} to ${est(meta.night.to)}`,
    `acts: ${acts.filter(within).length} since the last line, ${acts.length} in all; began nothing since the last line: ${names.filter((x, k) => !acts.some((a) => within(a) && a.soul === meta.people[k].id)).join(' ') || 'none'}`,
    `owner's messages: ${f.mails.length} sent, ${lost.length} lost${lost.length ? ` (${named(lost)})` : ''}, ${twice.length} answered twice${twice.length ? ` (${named(twice)})` : ''}`,
    `stood over ${meta.stands} min with an open plan: ${stood.length} times${stood.length ? `, last: ${stood.slice(-6).map((x) => `${x.name} from ${est(x.since)}: ${x.cause}`).join('; ')}` : ''}`,
    `processors: the ${names.length} clients ${busy(recent, names)} since the last line, ${busy(f.samples, names)} in all; the world's programs ${busy(recent, PROGRAMS)} and ${busy(f.samples, PROGRAMS)}; load ${last?.load ?? '?'}`,
    `memory: clients ${mb} MB, worldd ${last?.of.worldd?.mb ?? '?'} MB; folder ${rows.filter((r) => r.what === 'size').at(-1)?.mb ?? '?'} of ${meta.mostMb} MB; gaps ${f.gaps.length}; errors ${rows.filter((r) => r.what === 'error').length}`, ''].join('\n');
}

/** The hour's one line. */
export async function hourLine(dir, n) {
  const f = await facts(dir), { meta, rows, end } = f, names = meta.people.map((p) => p.name), from = Math.max(meta.t0, end - meta.day.lineMs), within = (r) => r.at >= from && r.at < end;
  const acts = f.world.filter(within), still = meta.people.filter((p) => !acts.some((a) => a.soul === p.id)).map((p) => p.name);
  const s = f.samples.filter(within), last = s.at(-1), mb = names.map((x) => last?.of[x]?.mb).filter(Number.isFinite), deliveries = rows.filter((r) => r.what === 'delivery' && within(r)), turns = rows.filter((r) => r.what === 'turn' && within(r));
  const night = end > meta.night.from && from < meta.night.to;
  return `${est(end)} hour ${n}${night ? ' (night)' : ''} | acts ${acts.length}, still: ${still.join(' ') || 'none'} | stood over ${meta.stands ?? 15} min: ${[...new Set(rows.filter((r) => r.what === 'stands' && r.kind !== 'own-wait' && within(r)).map((r) => `${r.name} (${r.kind})`))].join(' ') || 'none'} | deliveries ${deliveries.length}, turns ${turns.length}, charged ${f.turnList.filter((r) => r.charged && within(r)).length} | mail ${f.mails.filter(within).length} sent, ${f.mails.filter((m) => m.lost).length} lost and ${f.mails.filter((m) => m.twice).length} twice so far | ${mb.length} clients ${sum(mb)} MB, most ${most(mb)} | CPU ${Math.round(sum(names.map((x) => cpuOf(s, x))))} s | worldd ${last?.of.worldd?.mb ?? '?'} MB | load ${last?.load ?? '?'} | listener ${last?.listening ? 'on' : 'off'} | refused ${sum(turns.map((t) => t.refused.length))} | folder ${rows.filter((r) => r.what === 'size').at(-1)?.mb ?? '?'} MB | errors ${rows.filter((r) => r.what === 'error' && within(r)).length}`;
}

/** The report, as data and as one page. */
export async function report(dir) {
  const f = await facts(dir), { meta, rows, end, world, samples, mails } = f, { people, night, day } = meta;
  const names = people.map((p) => p.name), nameOf = (id) => people.find((p) => p.id === id)?.name ?? id;
  const wins = whole(windows(meta.t0, end, day.windowMs, night), f.gaps), still = stillWindows(world, people.map((p) => p.id), wins);
  const turns = rows.filter((r) => r.what === 'turn'), deliveries = rows.filter((r) => r.what === 'delivery'), handed = rows.filter((r) => r.what === 'handed');
  const charged = f.turnList.filter((r) => r.charged);
  // the home's list says what each daemon handed; what the conductor was given is what `next` printed
  const daemonHands = f.turnList.filter((r) => r.mode === 'live' && r.why !== 'found nothing').flatMap((r) => (r.souls ?? []).map((s) => ({ at: r.at, soul: s, cause: r.cause, charged: r.charged })));
  const kindOf = (cause) => (/^(called|invite|act-end|member|creator|mail|heard)\b/.exec(cause)?.[1] ?? null), wake = (k) => k === 'wake' || k === 'plan';
  const near = (d, x) => x.at >= d.at - 1000 && x.at < d.at + MIN && x.items.some((i) => i.soul === d.soul && (kindOf(d.cause) ? i.kind === kindOf(d.cause) : wake(i.kind)));
  const unseen = daemonHands.filter((d) => !rows.some((x) => (x.what === 'handed' || x.what === 'dropped') && near(d, x)));
  const pageActs = mails.filter((m) => m.acts).map((m) => ({ name: m.name, s: toAct(world, m.soul, m.at, m.at + (m.answeredAfterMs ?? 0)) })).filter((x) => x.s !== null);
  const directed = rows.filter((r) => r.what === 'directed').map((d) => ({ words: d.words.slice(0, 60), to: d.to, turnMs: d.turns.map((t) => t.at - d.at), actMs: d.turns.map((t) => toAct(world, people.find((p) => p.name === t.name)?.id, d.at, t.at)) }));
  const mem = memoryOf(samples, names), hoursRun = (end - meta.t0) / HOUR;
  const bytes = turns.map((t) => t.bytes), dBytes = deliveries.map((d) => d.bytes + (d.cast ?? 0) + sum(turns.filter((t) => t.at >= d.at && t.at < d.at + d.ms).map((t) => Buffer.byteLength(t.line))));
  const reasons = {}; for (const t of turns) for (const x of t.refused) reasons[x.code] = (reasons[x.code] ?? 0) + 1;
  const skipped = {}; for (const t of turns) if (t.skipped) { const k = `${t.skipped.what} ${t.skipped.reason ?? ''}`.trim(); skipped[k] = (skipped[k] ?? 0) + 1; }
  const gaps = samples.slice(1).flatMap((s, k) => (s.at - samples[k].at > 3 * MIN ? [{ at: samples[k].at, min: Math.round((s.at - samples[k].at) / MIN) }] : []));
  const r = {
    schema: 'souls-long-run/1', date: new Date(meta.t0).toISOString(), hours: Math.round(hoursRun * 100) / 100, ended: f.ended.why, whole: f.ended.whole && !f.gaps.length, gaps: f.gaps.map((g) => ({ from: est(g.from), to: est(g.to), min: Math.round((g.to - g.from) / MIN), asleep: g.asleep })), folderMb: rows.filter((x) => x.what === 'size').at(-1)?.mb ?? null, souls: names.length,
    mail: { sent: mails.length, notSent: rows.filter((x) => x.what === 'mail' && !x.id).length, lost: mails.filter((m) => m.lost), twice: mails.filter((m) => m.twice), handedAgain: mails.filter((m) => m.again).length, states: mails.reduce((a, m) => ({ ...a, [m.state]: (a[m.state] ?? 0) + 1 }), {}), answerS: { middle: middle(mails.map((m) => m.answeredAfterMs)) / 1000, most: most(mails.map((m) => m.answeredAfterMs)) / 1000 } },
    acts: { begun: world.filter((x) => x.at >= meta.t0 && x.at < end).length, windowMin: day.windowMs / MIN, windows: wins.length * names.length, still: still.map((s) => ({ name: nameOf(s.soul), from: est(s.from) })),
      perSoul: Object.fromEntries(people.map((p) => [p.name, world.filter((x) => x.soul === p.id && x.at >= meta.t0 && x.at < end).length])), finishedBySoulsOwnMemory: Object.fromEntries(people.map((p) => [p.name, remembered(join(dir, 'home/.souls'), p.id).filter((x) => x.phase === 'completed' && x.at >= meta.t0).length])) },
    stands: rows.filter((x) => x.what === 'stands').map((x) => ({ name: x.name, from: est(x.since), minutes: Math.round(((world.find((w) => w.soul === x.soul && w.at > x.since + 1000)?.at ?? end) - x.since) / MIN), kind: x.kind, cause: x.cause })),
    direction: { pageToActS: { n: pageActs.length, middle: middle(pageActs.map((x) => x.s)) / 1000, most: most(pageActs.map((x) => x.s)) / 1000 }, chat: directed },
    turns: { deliveries: deliveries.length, soulTurns: turns.length, unasked: turns.filter((t) => t.why === 'unasked').length, perSoul: Object.fromEntries(names.map((n) => [n, turns.filter((t) => t.id === people.find((p) => p.name === n).id).length])), charged: charged.length, chargedInOneMoment: most([...charged.reduce((m, c) => m.set(Math.round(c.at / 1000), (m.get(Math.round(c.at / 1000)) ?? 0) + 1), new Map()).values()]),
      bytesPerSoulTurn: middle(bytes), bytesPerDelivery: middle(dBytes), secondsPerSoulTurn: middle(turns.map((t) => t.ms)) / 1000,
      estimate: { note: 'four bytes a token, answers read once, the skill (about 1,450 tokens) read first in each Soul turn; what a model writes and re-reads is not in it', tokens: Math.round((sum(bytes) + sum(dBytes)) / 4 + turns.length * 1450) } },
    arrivals: toldOf(turns, (id) => remembered(join(dir, 'home/.souls'), id), end),
    idleTurns: turns.filter((t) => t.items.length && !t.plan && !t.served.length && !t.said).reduce((a, t) => { const k = [...new Set(t.items.map((i) => i.kind))].sort().join('+'); return { ...a, [k]: (a[k] ?? 0) + 1 }; }, {}),
    lines: { handedByClientsNotPrintedByNext: unseen.map((u) => ({ at: est(u.at), name: nameOf(u.soul), cause: String(u.cause).slice(0, 80), charged: u.charged })), droppedWithTheChat: rows.filter((x) => x.what === 'dropped').flatMap((x) => x.items).length },
    night: { deliveries: deliveries.filter((d) => d.at >= night.from && d.at < night.to).length, turns: turns.filter((t) => t.at >= night.from && t.at < night.to).length, begun: world.filter((x) => x.at >= night.from && x.at < night.to).length },
    memory: { perSoul: Object.fromEntries(mem.map((m) => [m.name, { first: m.mb[0] ?? null, middle: middle(m.mb), most: most(m.mb), last: m.mb.at(-1) ?? null }])), all: { first: sum(mem.map((m) => m.mb[0] ?? 0)), most: most(samples.map((s) => sum(names.map((n) => s.of[n]?.mb ?? 0)))), last: sum(mem.map((m) => m.mb.at(-1) ?? 0)) }, worldd: { first: samples[0]?.of.worldd?.mb ?? null, last: samples.at(-1)?.of.worldd?.mb ?? null } },
    cpu: { processors: { clients: busy(samples, names), world: busy(samples, PROGRAMS) }, perSoulSecondsAnHour: Object.fromEntries(names.map((n) => [n, Math.round(cpuOf(samples, n) / hoursRun)])), load: { cores: cpus().length, middle: middle(samples.map((s) => s.load)), most: most(samples.map((s) => s.load)), eachMinute: samples.map((s) => `${est(s.at)} ${s.load}`), minutesOver: samples.filter((s) => s.load > cpus().length * 1.5).length } },
    faults: rows.filter((x) => x.what === 'fault'), sessions: rows.filter((x) => x.what === 'session'), hosted: rows.filter((x) => x.what === 'hosted'), refusals: reasons, planStepsPassedOver: skipped, notMeasured: gaps, errors: rows.filter((x) => x.what === 'error').map((x) => x.detail.slice(0, 300)),
  };
  keep(join(dir, 'report.json'), r);
  const row = (a, b) => `| ${a} | ${b} |`;
  writeFileSync(join(dir, 'report.md'), [`# Long run: ${r.souls} Souls, ${r.hours} h (${r.ended})`, '', `${versions(meta)}; from ${new Date(meta.t0).toISOString()}.`, '',
    ...(r.gaps.length ? [`**NOT A WHOLE RUN: nothing ran for ${sum(r.gaps.map((g) => g.min))} minutes** (${r.gaps.map((g) => `${g.from} to ${g.to}${g.asleep ? ', asleep' : ''}`).join('; ')}). Waking windows that touch these are left out; messages and events around them came late.`, ''] : []), '| measure | |', '|---|---|',
    row('owner messages', `${r.mail.sent} sent; lost ${r.mail.lost.length}, answered twice ${r.mail.twice.length}, handed again ${r.mail.handedAgain}; ${JSON.stringify(r.mail.states)}; first answer after ${r.mail.answerS.middle} s in the middle, ${r.mail.answerS.most} at most`),
    row(`waking windows of ${r.acts.windowMin} min with nothing begun`, `${r.acts.still.length} of ${r.acts.windows}: ${Object.entries(r.acts.still.reduce((a, s) => ({ ...a, [s.name]: [...(a[s.name] ?? []), s.from] }), {})).map(([n, t]) => `${n} ${t.join(' ')}`).join('; ') || 'none'}`),
    row(`stood over ${meta.stands ?? 15} min awake with an open plan`, meta.stands === undefined ? 'not looked at in this run' : `${r.stands.filter((x) => x.kind !== 'own-wait').map((x) => `${x.name} from ${x.from}, ${x.minutes} min: ${x.cause}`).join('; ') || 'none'}; besides, ${r.stands.filter((x) => x.kind === 'own-wait').length} times a wait the plan itself names`),
    row('sent somewhere, and the turn over before the arrival', `${r.arrivals.length} times; the next turn came ${middle(r.arrivals.filter((x) => x.told).map((x) => x.s))} s after the arrival in the middle, ${most(r.arrivals.filter((x) => x.told).map((x) => x.s))} at most; over a minute: ${r.arrivals.filter((x) => x.s > 60).map((x) => `${x.name} ${est(x.at)} ${x.s} s${x.told ? '' : ', none came'}`).join('; ') || 'none'}`),
    row('turns handed something that did nothing with it', JSON.stringify(r.idleTurns)),
    row('things begun, by the world', `${r.acts.begun}: ${Object.entries(r.acts.perSoul).map(([n, k]) => `${n} ${k}`).join(', ')}`),
    row('page message to the act, by the world', `${r.direction.pageToActS.n}: middle ${r.direction.pageToActS.middle} s, most ${r.direction.pageToActS.most} s`),
    ...directed.map((d) => row(`chat to ${d.to}: "${d.words}"`, `turn after ${middle(d.turnMs) / 1000} s (most ${most(d.turnMs) / 1000}); act after ${middle(d.actMs) == null ? '?' : middle(d.actMs) / 1000} s (most ${most(d.actMs) == null ? '?' : most(d.actMs) / 1000})`)),
    row('deliveries, Soul turns, charged', `${r.turns.deliveries}, ${r.turns.soulTurns} (${r.turns.unasked} unasked), ${r.turns.charged}; charged in one second at most ${r.turns.chargedInOneMoment}`),
    row('lines clients handed that `next` never printed', `${r.lines.handedByClientsNotPrintedByNext.length} (${r.lines.handedByClientsNotPrintedByNext.filter((x) => x.charged).length} charged)`),
    row('night', `${r.night.deliveries} deliveries, ${r.night.turns} turns, ${r.night.begun} begun`),
    row('memory a Soul, MB (first, middle, most, last)', Object.entries(r.memory.perSoul).map(([n, m]) => `${n} ${m.first}, ${m.middle}, ${m.most}, ${m.last}`).join('; ')),
    row('memory of all, MB', `first ${r.memory.all.first}, most ${r.memory.all.most}, last ${r.memory.all.last}; worldd ${r.memory.worldd.first} to ${r.memory.worldd.last}`),
    row('processors kept busy, on average', `all clients ${r.cpu.processors.clients}, the world's programs ${r.cpu.processors.world}`),
    row('processor a Soul, seconds an hour', Object.entries(r.cpu.perSoulSecondsAnHour).map(([n, k]) => `${n} ${k}`).join(', ')), row('load of the machine', `middle ${r.cpu.load.middle}, most ${r.cpu.load.most} on ${r.cpu.load.cores} processors${r.cpu.load.minutesOver ? `; ${r.cpu.load.minutesOver} of ${samples.length} minutes over one and a half times that: the seconds in this report are not a fair measurement of those minutes` : ''}. Each minute: ${r.cpu.load.eachMinute.join(', ')}`),
    row('estimate of tokens read', `${r.turns.estimate.tokens} (${r.turns.estimate.note})`),
    row('faults', r.faults.map((x) => `${x.fault} ${est(x.at)}${x.ms ? ` ${x.ms} ms` : ''}${'backByItselfMs' in x ? ` back by itself: ${x.backByItselfMs ?? 'no'}` : ''}`).join('; ')),
    row('refused commands', JSON.stringify(r.refusals)), row('plan steps passed over', JSON.stringify(r.planStepsPassedOver)), row('folder, MB', `${r.folderMb ?? '?'} (stops itself over ${meta.mostMb ?? '?'})`), row('gaps in the samples', r.notMeasured.map((g) => `${est(g.at)} ${g.min} min`).join('; ') || 'none'), row('errors', r.errors.length), ''].join('\n'));
  return r;
}

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2), opt = (k) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
  const dir = opt('dir') && resolve(opt('dir')), souls = opt('souls') ?? process.env.SOULS_CHECKOUT, hours = Number(opt('hours') ?? 24);
  if (argv[0] === 'mind-the-end' && dir) {
    for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => {});
    process.stdin.resume();
    await new Promise((ok) => { process.stdin.on('end', ok); process.stdin.on('error', ok); });
    const stopped = await stopRun(dir);
    if (stopped.length) console.log(`${new Date().toISOString()} the runner was gone; stopped ${stopped.join(', ')}`);
  } else if (argv[0] === 'stop' && dir) {
    // asked first, so that it writes its report and ends its own; then whatever is left
    const runs = () => /long\.mjs/.test(commandOf(readJson(join(dir, 'pids.json'))?.runner));
    if (runs()) { writeFileSync(join(dir, STOP), ''); for (const end = Date.now() + 2 * MIN; runs() && Date.now() < end;) await sleep(500); }
    console.log([runs() ? 'its runner has not ended' : 'its runner has ended', ...(await stopRun(dir))].join('\n'));
  }
  else if (argv[0] === 'report' && dir) { await report(dir); console.log(readFileSync(join(dir, 'report.md'), 'utf8')); }
  else if (argv[0] === 'standing' && dir) {
    const list = await standingNow(dir);
    console.log(list.map((x) => `${x.name} since ${est(x.since)}: ${x.cause}`).join('\n') || 'nobody who is awake and has an open plan');
  } else if (argv[0] === 'run' && dir && souls && hours > 0 && hours <= 72) {
    const r = await run({ dir, souls: resolve(souls), hours, port: Number(opt('port') ?? 17600), faults: !argv.includes('--no-faults'), sends: argv.includes('--sends'), stands: Number(opt('stands') ?? 15), mostMb: Number(opt('most-mb') ?? 950), ...(opt('commit') ? { commit: opt('commit') } : {}), ...(opt('template') ? { template: opt('template') } : {}) });
    console.log(readFileSync(join(dir, 'report.md'), 'utf8'));
    process.exit(!r.whole || r.mail.lost.length || r.mail.twice.length || r.acts.still.length ? 1 : 0);
  } else { console.error(readFileSync(HERE, 'utf8').split('\n').slice(5, 10).map((l) => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(2); }
}
