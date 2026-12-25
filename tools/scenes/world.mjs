// soulsimulation/soulsimulation#9535: what a scene needs before it can be played: an empty local world with the scene's
// setting in it, on a checkout of the engine's repository (its `v2/tools/dev/run.sh --copy empty`, every address
// loopback), and a home with the scene's Souls on this checkout's client. Nothing here thinks; play.mjs says who does.
//
// All of it is put in one book before it is started, and `book.end()` stops exactly that, by its own ids: the programs
// still at work, the Souls' clients (of this home alone), the world, and the folders made here.
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { processes } from '../../src/home/daemons.mjs';

export const CLIENT = resolve(import.meta.dirname, '../..');
const LOOPBACK = ['127.0.0.1', 'localhost', '[::1]'];
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** What a scene started and how each is stopped. Once it ends nothing more is started. */
export function openBook() {
  const stops = [], running = new Set();
  let ending = null;
  return {
    running,
    get over() { return ending !== null; },
    add(stop) { if (ending) throw new Error('the scene is ending'); stops.push(stop); },
    /** A new folder of the scene's own; none once it ends. */
    folder(name) { if (ending) throw new Error('the scene is ending'); return realpathSync(mkdtempSync(join(tmpdir(), name))); },
    /** Stops all of it, once, the newest first: the sentences of what stays. */
    end: () => (ending ??= (async () => {
      await Promise.all([...running].map((p) => endGroup(p)));
      const stays = [];
      for (const stop of stops.reverse()) { try { stays.push(await stop()); } catch (e) { stays.push(`Not stopped cleanly: ${e.message}`); } }
      return stays.flat().filter(Boolean);
    })()),
  };
}

/** A program in a group of its own: a Ctrl-C or a closed window reaches this command alone, which stops the rest in order. */
const start = (file, args, options) => { const p = spawn(file, args, { ...options, detached: true, stdio: ['ignore', 'pipe', 'pipe'] }); p.on('exit', () => { p.left = inGroup(p.pid); }); return p; };
const signal = (pid, s) => { try { process.kill(pid, s); return true; } catch { return false; } };
/** Who is in group `g` now, each by its number and the time it started; null when the system does not say. */
function inGroup(g) {
  if (!signal(-g, 0)) return [];
  const ask = (file, args) => execFileSync(file, args, { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n');
  try { return ask('ps', ['-o', 'pid=,lstart=', '-p', ask('pgrep', ['-g', String(g)]).join(',')]).map((l) => l.trim().replace(/\s+/g, ' ')); } catch { return signal(-g, 0) ? null : []; }
}
/** Whether the group `p` led is still the one started here. While `p` runs its number is its own; once it has ended the
 *  system may give the number to anybody's program, so one of those `p` left behind must still be in it (`p.left`, by
 *  number and start). `gone`: nobody of ours is; `unknown`: the system does not say. */
function groupOf(p) {
  if (p.exitCode === null && p.signalCode === null) return 'ours';
  const now = inGroup(p.pid);
  return now === null || (now.length && !p.left) ? 'unknown' : now.some((who) => p.left.includes(who)) ? 'ours' : 'gone';
}
/** Ends the group that `p` leads, whoever of it still runs, and signals no other. False: some of it runs on, or may. */
export async function endGroup(p, ms = 60_000, how = 'SIGTERM') {
  if (!p?.pid) return true;
  if (groupOf(p) === 'ours') signal(-p.pid, how);
  for (const until = Date.now() + ms; ; await sleep(50)) { const is = groupOf(p); if (is !== 'ours' || Date.now() > until) return is === 'gone'; }
}

/** One program to its end: its exit code, its text and its lines that are JSON objects. With `book` it ends with the scene. */
export async function run(file, args, { cwd, env = process.env, ms = 120_000, book } = {}) {
  if (book?.over) throw new Error('the scene is ending');
  return new Promise((ok) => {
    const p = start(file, args, { cwd, env }), late = setTimeout(() => endGroup(p, 1000, 'SIGKILL'), ms);
    let out = '', err = '';
    book?.running.add(p);
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
    p.on('error', (e) => { err += e.message; });
    p.on('close', (code) => { clearTimeout(late); book?.running.delete(p); ok({ code, out, err, lines: out.split('\n').flatMap((l) => { try { const v = JSON.parse(l); return v && typeof v === 'object' ? [v] : []; } catch { return []; } }) }); });
  });
}

/** An empty world on the engine checkout `engine`, serving this checkout's client. `page`: drawn as soul.game draws it.
 *  `gone(why)`: the world ended by itself. */
export async function startWorld({ book, engine, port = 7400, page = false, log = () => {}, gone = () => {} }) {
  const built = book.folder('souls-scene-client-'), client = join(built, 'client'), began = Date.now(), waited = () => Math.round((Date.now() - began) / 1000);
  let p = null, said = '', dead = false, up = false;
  const last = () => said.trim().split('\n').at(-1).slice(0, 160);
  book.add(() => { rmSync(built, { recursive: true, force: true }); });
  log('Building the Souls\' client from this checkout, a few seconds.');
  const made = await run(process.execPath, [join(CLIENT, 'served/build.mjs'), '--out', client, '--version', '0.0.1'], { cwd: CLIENT, book });
  if (made.code !== 0) throw new Error(`the client was not built: ${made.err.slice(-600)}`);
  book.add(async () => {
    const all = await endGroup(p), dir = /^soul {2}(\S+)\/soul/m.exec(said)?.[1];
    return all ? dir && existsSync(dir) ? `The world has ended; its folder stays: ${dir}` : null : `The world still runs: its programs are the process group ${p.pid}.`;
  });
  log(`Starting a world on the engine in ${engine}. It needs caddy; for a version of the engine that is new on this computer it first compiles it (that needs Rust), up to 15 minutes.${page ? ' It also builds the page.' : ''}`);
  p = start('bash', [join(engine, 'v2/tools/dev/run.sh'), '--copy', 'empty', ...(page ? ['--page'] : []), '--port', String(port), '--client', client], { cwd: engine });
  p.stdout.on('data', (d) => { said += d; }); p.stderr.on('data', (d) => { said += d; });
  p.on('error', (e) => { said += e.message; dead = true; }); p.on('exit', () => { dead = true; if (up && !book.over) gone(last()); });
  for (let told = 30; !/^end /m.test(said); await sleep(200)) {
    if (dead || book.over || waited() > 900) throw new Error(`no world: ${said.slice(-1500)}`);
    if (waited() >= told) { log(`  still at it after ${waited()} s: ${last()}`); told += 30; }
  }
  const dir = /^soul {2}(\S+)\/soul/m.exec(said)?.[1], url = /^world (\S+)/m.exec(said)?.[1];
  if (!dir || !url || !LOOPBACK.includes(new URL(url).hostname)) throw new Error(`no world on this computer alone: ${said.slice(-1500)}`);
  up = true; log(`A world of its own: ${url}`);
  return { url, folder: built, god: async (...words) => { const r = await run(join(dir, 'god'), words, { book }); return r.lines.at(-1) ?? { ok: false, unread: (r.out + r.err).slice(-600) }; } };
}

/** A home with the Souls of a cast file (`cast up`) and the scene's `page`, on the client the world serves. What was
 *  played stays when it ends: the page, and what the home wrote down of the scene. */
export async function makeHome(world, castFile, { book, page, owner = 'scene-owner' }) {
  const dir = book.folder('souls-scene-'), home = join(dir, '.souls'), env = { PATH: process.env.PATH, HOME: dir, SOULS_HOME: home, BRAIN_MODE: 'fake' };
  const command = (words, of) => run(process.execPath, [join(home, 'soul.mjs'), ...words], { cwd: dir, env, ...of });
  book.add(async () => {
    const souls = join(home, 'souls'), clients = () => processes().filter((c) => c.home === home);
    const stopped = async () => { // one that was only starting answers no `quit`: ended by its process id
      for (const c of clients()) { try { process.kill(c.pid, 'SIGTERM'); } catch { /* it has ended */ } }
      for (const until = Date.now() + 10_000; clients().length && Date.now() < until;) await sleep(100);
      return clients().length ? `Still running, with the home ${home}: the Souls' clients, processes ${clients().map((c) => c.pid).join(', ')}.` : null;
    };
    if (existsSync(souls)) await Promise.all(readdirSync(souls).map((id) => command(['quit', '--soul', id], { ms: 20_000 })));
    const runs = await stopped();
    if (runs) return runs;
    const played = ['scenes.jsonl', 'scene.json'].filter((f) => existsSync(join(home, 'director', f)));
    for (const f of played) copyFileSync(join(home, 'director', f), join(dir, `played.${f}`));
    rmSync(home, { recursive: true, force: true });
    if (!played.length) rmSync(join(dir, basename(page)), { force: true });
    try { rmdirSync(dir); } catch { return [await stopped(), `Kept in ${dir}: ${readdirSync(dir).join(', ')}.`]; }
    return stopped();
  });
  mkdirSync(home); copyFileSync(page, join(dir, basename(page)));
  writeFileSync(join(home, 'soul.mjs'), Buffer.from(await (await fetch(new URL('soul.mjs', world.url))).arrayBuffer()));
  const up = await command(['cast', 'up', castFile, '--world', world.url, '--owner', owner], { ms: 600_000, book }), a = up.lines.at(-1);
  if (a?.ok !== true || !a.souls?.length) throw new Error(`not every Soul joined: ${(up.out + up.err).slice(-1200)}`);
  return { dir, home, souls: (words, { ms } = {}) => command(words, { ms, book }), people: a.souls.map((s) => ({ name: s.name, id: s.id })) };
}
