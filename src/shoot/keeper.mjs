// The page of a world kept open between looks (soulsimulation/soulsimulation#11473). Opening a browser and loading a whole world is
// nearly all of what a picture costs, and an agent that mends what it made looks many times. So the first `god look`
// starts this process: it opens the page as `./shoot.mjs` does (anonymous, headless, the home's own profile) and
// answers looks one after another over a socket beside the profile. Between looks the page draws twice a second, not
// sixty times. It holds no token.
//
// It ends by itself, and its browser with it, whichever comes first: nobody looked for IDLE_MS; the creator's own
// client process is gone; the computer slept; the page or the browser broke while nobody looked; its programs hold more
// memory than `mostBytes`, or nobody can say how much; the computer itself is short of memory; one look took MOST_MS; another command wants the browser, or
// `god quit`. Should it be killed, the browser ends with the pipe that led to it. One home has one: the socket is taken
// by the first, and kept until its browser is closed; one whose socket is no longer its own ends. The browser's profile admits one browser.
//
// Which page it opens and where it finds the browser's library is settled by the command that starts it. Whoever reaches
// the socket can say only what to look at and at which hour: the pictures go into a folder beside the profile, from where
// the command that asked takes its own (a command shut in a sandbox may reach a process that was started outside it).

import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmodSync, closeSync, copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { freemem, totalmem } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMain } from '../../tools/lib/is-main.mjs';
import { atSocket } from '../home/home.mjs';
import { besideOf, takeMade } from './made.mjs';
import { AGAIN, anonymous, atHour, atKeeper, drawnOf, keeperAt, openWorld, playwrightIn, sizeFor, takeShot } from './shoot.mjs';

const SELF = fileURLToPath(import.meta.url);
/** With no look for this long the browser is closed, ms; and a page this old is loaded anew at the next look. */
export const IDLE_MS = 150_000, AGE_MS = 20 * 60_000;
/** Without a graphics card a page takes a minute to load and every frame is dear: it is kept this many times as long, and draws this seldom, ms. */
const SLOW_KEPT = 4, REST_MS = 500, SLOW_REST_MS = 5_000;
/** A look through it is waited for this long, ms: opening the page, and one slow picture. One that takes MOST_MS ends the process. */
const LOOK_MS = 240_000, MOST_MS = 230_000;
/** How often it asks itself whether it is still wanted, ms; a pause in its own time this much longer was the computer's sleep. */
const BEAT_MS = 10_000, SLEPT_MS = 20_000;
/** A kept page whose world went on this much less than the clock on the wall, ms (and a tenth of the time between, for a world that is slow), hears no more of it. */
const BEHIND_MS = 5_000;
/** In the page: the world's time as a frame drawn now shows it, µs; null where the page does not say. It stands within some seconds once the stream is cut. */
const WORLD_AT = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(globalThis.v2?.director?.t ?? null))));
/** What its programs may hold together: a quarter of this computer's memory, and never more than 3 GB. */
export const mostBytes = (total = totalmem()) => Math.min(3 * 2 ** 30, total / 4);
/** With less than this share of the computer's memory free it is closed at once. */
const SHORT = 0.1;
/** The share of this computer's memory that programs can still have, by the system's own number; null where it does not say. (A Mac keeps
 *  almost nothing `freemem`: what it holds for files is given up when asked for.) */
export async function freeShare() {
  if (process.platform === 'darwin') return new Promise((ok) => execFile('/usr/bin/memory_pressure', ['-Q'], { timeout: 5_000 }, (e, said) => { const n = /free percentage: (\d+)%/.exec(said ?? '')?.[1]; ok(n === undefined ? null : Number(n) / 100); }));
  if (process.platform !== 'linux') return freemem() / totalmem();
  try { const s = readFileSync('/proc/meminfo', 'latin1'), of = (k) => Number(new RegExp(`^${k}:\\s+(\\d+)`, 'm').exec(s)[1]); return of('MemAvailable') / of('MemTotal'); } catch { return null; }
}
/** Where each such process has a folder of its own for its pictures. */
const looksOf = (profile) => `${profile}-looks`;
const fail = (code, message) => Object.assign(new Error(message), { code });

/** Bytes held by the programs `root` started and theirs, all together; null where nobody says (Windows, a sandbox that
 *  forbids it): a page nobody can weigh is not kept. `rows`: `[pid, parent, KB]` of every process, for a test. */
export async function weightOf(root = process.pid, rows = processes) {
  const all = await Promise.resolve().then(rows).catch(() => null);
  if (!all?.some(([, parent]) => parent === root)) return null;
  const mine = new Set([root]); let kb = 0;
  for (let more = true; more;) { more = false; for (const [pid, parent, k] of all) if (mine.has(parent) && !mine.has(pid)) { mine.add(pid); kb += k; more = true; } }
  return kb * 1024;
}
/** Every process of this computer as `[pid, parent, KB held]`: numbers alone, no command and no user. */
function processes() {
  if (process.platform === 'win32') return null;
  if (process.platform === 'linux') return readdirSync('/proc').filter((d) => /^\d+$/.test(d)).flatMap((d) => {
    try { const s = readFileSync(`/proc/${d}/status`, 'latin1'), of = (k) => Number(new RegExp(`^${k}:\\s+(\\d+)`, 'm').exec(s)?.[1] ?? 0); return [[Number(d), of('PPid'), of('RssAnon') + of('RssShmem')]]; } catch { return []; }
  });
  return new Promise((ok, no) => execFile('/bin/ps', ['-axo', 'pid=,ppid=,rss='], { timeout: 5_000, maxBuffer: 8 << 20 }, (e, said) => (e ? no(e) : ok(said.trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number))))));
}
/** Whether something listens at `socket`. */
const listens = (socket) => new Promise((ok) => {
  const c = atSocket(socket, (path) => createConnection(path)), over = (is) => { c.destroy(); ok(is); };
  c.setTimeout(2_000, () => over(true)); c.on('connect', () => over(true)); c.on('error', (e) => over(!['ENOENT', 'ECONNREFUSED'].includes(e.code)));
});

/** Before the page loads: its frames can be made rare (`__souls_rest`, ms between two), so a page nobody looks at costs next to nothing. */
export const RESTS = () => {
  const g = globalThis, raf = g.requestAnimationFrame.bind(g), caf = g.cancelAnimationFrame.bind(g), held = new Map();
  let n = 0;
  g.requestAnimationFrame = (f) => { if (!g.__souls_rest) return raf(f); const id = -(++n); held.set(id, { f, t: setTimeout(() => { held.delete(id); raf(f); }, g.__souls_rest) }); return id; };
  g.cancelAnimationFrame = (id) => { const h = held.get(id); if (!h) return caf(id); clearTimeout(h.t); held.delete(id); };
  g.__souls_wake = () => { g.__souls_rest = false; for (const { f, t } of [...held.values()]) { clearTimeout(t); raf(f); } held.clear(); };
};

/** Looks through one page, `address`, again and again: `look({ o, out, hour })`, and `stop()`, which closes the browser whatever
 *  is under way. `broke`: called when the page or its browser is gone and nobody asked for it. `open`, `again` and `pw` stand
 *  in for the browser in a test. */
export function looker(profile, { address, roots = [], log = () => {}, broke = () => {}, open = openWorld, again = drawnOf, pw = () => playwrightIn(roots), now = Date.now } = {}) {
  let held = null, close = null, stopped = false;
  const shut = async () => { const c = close; held = close = null; await c?.(); };
  const stop = () => { stopped = true; return shut(); };
  const load = async (size, hour) => {
    await shut();
    // the browser is there before its page is: told to stop meanwhile, it is closed as soon as it has begun
    const began = (c) => { close = c; if (stopped) void shut(); };
    const steps = {}, w = await open({ timings: steps, address: hour ? atHour(address, hour) : address, profile, size, pw: pw(), fallback: true, nearly: true, keeper: true, light: true, began, prepare: (page) => page.addInitScript(RESTS) });
    close = w.close;
    log(`the page opened, ms: browser ${steps.launchMs}, page ${steps.loadMs}, world ${steps.drawnMs}`);
    if (stopped) { await shut(); throw fail('page-not-drawing', 'it was told to end'); }
    const h = { size, ...w, hour, since: now() };
    // a page that ends answers nothing more: whoever waits for it is told at once
    h.gone = new Promise((_, no) => { for (const [on, what] of [[w.page, 'crash'], [w.page, 'close']]) on.on?.(what, () => { if (h.over) return; h.over = true; no(fail('page-not-drawing', `the page broke while it was looked at. ${AGAIN}`)); if (held === h && !stopped) broke(); }); });
    h.gone.catch(() => {});
    return (held = h);
  };
  const rests = (h) => (h.over ? null : h.page.evaluate((ms) => { globalThis.__souls_rest = ms; }, h.drawn.noCard ? SLOW_REST_MS : REST_MS).catch(() => {}));
  /** A page that was only nearly drawn is waited for once more: loading it from the start would take longer still. */
  const whole = async (h) => {
    const { browser, noCard } = h.drawn;
    h.drawn = { ...await again(h.page, { fallback: true, nearly: true, noCard }), browser, noCard };
  };
  const look = async ({ o, out, hour = null }) => {
    const started = now();
    let h = held, kept = true;
    // an old page, one that has ended, or one of another hour is not looked through again
    if (!h || h.over || h.hour !== hour || now() - h.since > AGE_MS || h.page.isClosed?.()) { h = await load(o.size, hour); kept = false; }
    const take = () => Promise.race([h.gone, (async () => {
      const size = sizeFor(o.size, h.drawn.noCard);
      if (h.size.join() !== size.join()) { await h.page.setViewportSize({ width: size[0], height: size[1] }); h.size = size; }
      await h.page.evaluate(() => globalThis.__souls_wake?.());
      const t = await h.page.evaluate(WORLD_AT), at = now(), was = h.world, passed = was ? at - was.at : 0;
      // what it still shows is the world of some time ago: never given as the world of now
      if (kept && was && t !== null && passed - (t - was.t) / 1_000 > BEHIND_MS + passed / 10) throw fail('page-not-drawing', 'the page kept open hears no more of the world');
      h.world = t === null ? null : { t, at };
      if (kept && h.drawn.ready === 'loading') await whole(h);
      try { return await (o.made || o.around || o.whole ? takeMade : takeShot)({ ...o, size }, { page: h.page, drawn: h.drawn, out, started, kept }); } finally { log(`a look, ms: ${now() - started}${kept ? '' : ', the page opened'}`); await rests(h); }
    })()]);
    try { return { ...await take(), page: kept ? 'kept open' : 'opened' }; } catch (e) {
      // a refusal of the look itself stands; a page that broke meanwhile (its world restarted, the browser ended) is opened once more
      if (stopped || !kept || (e.code && e.code !== 'page-not-drawing')) throw e;
      h = await load(o.size, hour); kept = false;
      return { ...await take(), page: 'opened again' };
    }
  };
  /** Opened before anybody looks, as the look to come wants it. */
  const opens = async ({ size, hour = null }) => { if (!held) await rests(await load(size, hour)); };
  return { look, opens, stop, holds: () => !!held && !held.over, slow: () => !!held?.drawn.noCard };
}

/** Listens beside `profile` until it is told to end, or it ends by itself as the top of this file says. `beside`: the socket of the
 *  creator's own client process. `weighs`, `free`, `now`, `beat`: what a test gives in their place. */
export async function serve(profile, { address, beside = null, idle = IDLE_MS, most = MOST_MS, beat = BEAT_MS, weighs = weightOf, free = freeShare, limit = mostBytes(), now = Date.now, over = () => process.exit(0), log = () => {}, soon = null, ...more } = {}) {
  const socket = keeperAt(profile), looks = join(looksOf(profile), randomUUID()), nodeOf = () => { try { const f = statSync(socket); return `${f.ino} ${f.mtimeMs}`; } catch { return null; } };
  let its = null; const mine = () => process.platform === 'win32' || nodeOf() === its;
  let row = Promise.resolve(), waiting = 0, looked = now(), beaten = now(), alone = 0, ending = null, left = null, timer = null;
  const eyes = looker(profile, { address, log, broke: () => { if (!waiting) leave('its page broke'); }, now, ...more });
  /** Closes the browser at once, whatever is under way, and gives up the socket after it, so that nobody takes the profile for free
   *  before it is; a browser that takes longer than 5 s ends with this process. A socket another has taken is left alone (`close` removes it by name). */
  const end = () => (ending ??= (async () => {
    clearInterval(timer);
    let t; await Promise.race([eyes.stop().catch(() => {}), new Promise((r) => { t = setTimeout(r, 5_000); })]); clearTimeout(t);
    if (mine()) server.close(); else server.unref();
  })());
  /** `end`, and the process with it, as soon as what is still to be answered has been sent. */
  function leave(why) { if (why && !ending) log(`ends: ${why}`); return left ??= end().then(() => setTimeout(() => { rmSync(looks, { recursive: true, force: true }); try { rmdirSync(looksOf(profile)); } catch { /* another's are in it */ } over(); }, 50)); }
  const heavy = async () => { if (!eyes.holds()) return null; const [held, left] = await Promise.all([weighs(), free()]); if (left !== null && left < SHORT) return 'the computer is short of memory'; if (held === null) return 'nobody can say how much memory its page holds'; return held > limit ? `its page holds ${Math.round(held / 2 ** 20)} MB, more than ${Math.round(limit / 2 ** 20)}` : null; };
  /** By the clock on the wall, which goes on while the computer sleeps; a timer of its own would not. */
  const asks = async () => {
    const t = now(), slept = Math.abs(t - beaten) > beat + SLEPT_MS; beaten = t; // set back, too, it says nothing any more of how long nobody looked
    if (ending || waiting) return;
    if (!mine()) return leave('another has its place');
    if (slept) return leave('the computer slept, or its clock was set');
    if (t - looked > (eyes.slow() ? idle * SLOW_KEPT : idle)) return leave('nobody looked');
    alone = beside && !await listens(beside) ? alone + 1 : 0; // twice, so that a client that starts anew keeps it
    const why = alone > 1 ? 'the client\'s process is gone' : await heavy();
    if (why && !waiting) return leave(why);
  };
  const one = async (req) => {
    if (ending) throw fail('page-not-drawing', 'it has ended');
    mkdirSync(looks, { recursive: true, mode: 0o700 });
    const got = eyes.look({ o: req.o, hour: /^\d\d:\d\d$/.test(req.hour ?? '') ? req.hour : null, out: join(looks, `${randomUUID()}.${req.jpeg ? 'jpg' : 'png'}`) });
    got.catch(() => {}); // one that comes to nothing after its time has nobody to tell
    let t; const late = new Promise((_, no) => { t = setTimeout(() => { no(fail('page-not-drawing', `the page did not answer in time. ${AGAIN}`)); void leave('its page did not answer'); }, most); });
    try { return await Promise.race([got, late]); } finally { clearTimeout(t); }
  };
  const server = createServer((c) => {
    let said = '';
    c.on('error', () => {});
    c.on('data', (d) => {
      said += d;
      const k = said.indexOf('\n'); if (k < 0) return;
      let req; try { req = JSON.parse(said.slice(0, k)); } catch { c.end(); return; }
      said = '';
      const answer = (a) => { if (!c.destroyed) c.end(`${JSON.stringify(a)}\n`); };
      if (req.op === 'there') return answer({ ok: true });
      if (req.op === 'quit') { void end().then(() => answer({ ok: true })).then(() => leave()); return; }
      if (ending || req.op !== 'look' || req.of !== SELF || req.address !== address) return answer({ other: true }); // another version of the client, or another world: it opens its own
      rmSync(soonAt(profile), { force: true });
      waiting += 1;
      row = row.then(() => one(req)).then((a) => answer({ answer: a }), (e) => answer({ refused: { code: e.code ?? (ending ? 'page-not-drawing' : 'look-failed'), message: ending && !e.code ? 'another command took the browser: look again' : String(e.message ?? e).split('\n')[0] } }))
        .then(async () => { waiting -= 1; looked = now(); if (!waiting && !ending) { const why = await heavy(); if (why && !waiting) void leave(why); } });
    });
  });
  const listen = () => new Promise((ok, no) => { server.once('error', no); atSocket(socket, (path) => server.listen(path, () => { server.off('error', no); ok(); })); });
  // two looks at once may each have started one: the first has the place. Only a socket nobody answers at is taken away, and no newer one
  for (let tries = 0; ; tries++) {
    const was = nodeOf();
    try { await listen(); break; } catch (e) {
      if (e.code !== 'EADDRINUSE' || tries > 2) throw e;
      if (await atKeeper(socket, { op: 'there' }, 1_000).then(() => true, (no) => no.code === 'keeper-silent')) throw new Error('one listens here already');
      if (process.platform !== 'win32' && was !== null && nodeOf() === was) rmSync(socket, { force: true });
    }
  }
  its = nodeOf();
  if (process.platform !== 'win32') chmodSync(socket, 0o600);
  rmSync(looksOf(profile), { recursive: true, force: true }); // what one that was killed has left
  timer = setInterval(() => void asks(), beat);
  if (soon) {
    waiting += 1;
    row = row.then(() => (ending ? null : eyes.opens(soon))).then(() => heavy(), (e) => `it could not be opened: ${String(e?.message ?? e).split('\n')[0]}`).then((why) => { waiting -= 1; looked = now(); if (why && !waiting && !ending) void leave(why); });
  }
  return { end };
}

/** Beside `profile`: the page was opened for a look to come, and nobody has looked since. */
const soonAt = (profile) => `${profile}.soon`;
/** Opens the page kept open before anybody looks, and waits for nothing: whether it was begun. Only where pictures were drawn before (their
 *  profile is there), with none open, and once until somebody looks: who builds and never looks has it opened one time. Not on
 *  Windows, where no page is kept. */
export function openSoon(profile, { address, size, hour = null, roots = [], beside = null }, start = begin) {
  if (process.platform === 'win32' || !existsSync(profile) || existsSync(keeperAt(profile)) || existsSync(soonAt(profile))) return false;
  writeFileSync(soonAt(profile), '', { mode: 0o600 });
  start(profile, { address: anonymous(address), roots, beside, soon: { size, hour } });
  return true;
}

/** One look at the page `address` through the page kept open, which is started when there is none, or when the one there was has
 *  died. Null where no such process can be reached or started (a computer that forbids it), or it finds no browser: the caller
 *  then draws the picture itself, as before. */
export async function lookKept(profile, { o, address: page, out, roots = [], beside = null }, { start = begin, ms = LOOK_MS } = {}) {
  const address = anonymous(page), socket = keeperAt(profile), ask = () => atKeeper(socket, { op: 'look', of: SELF, o, hour: o.hour ?? null, address, jpeg: /\.jpe?g$/i.test(out) }, ms);
  // the page's own words of what it waits for stay with that process; said here once, as a look without it says them
  const slow = setTimeout(() => process.stderr.write('Still waiting for the picture: the first one opens the world\'s page, which can take up to 90 s (3 minutes where this computer draws without a graphics card); the next ones are quick. If this command is cut off, give it again.\n'), 10_000);
  try { return await through(); } finally { clearTimeout(slow); }
  async function through() {
    const asked = () => ask().catch((e) => (e.code === 'keeper-silent' ? Promise.reject(fail('page-not-drawing', `the page did not answer in time. ${AGAIN}`)) : null));
    let a = await asked();
    if (!a || a.other) {
      if (a) await atKeeper(socket, { op: 'quit' }, 10_000).catch(() => {}); // another version's or another world's: gone before this one's begins
      let its; try { its = start(profile, { address, roots, beside }); } catch { return null; }
      // one that has ended before it answered (a sandbox that lets nobody listen) is not waited for
      for (const until = Date.now() + 5_000; Date.now() < until && (!a || a.other);) { const last = its?.ended; await new Promise((r) => setTimeout(r, 25)); a = await asked(); if (last) break; }
    }
    if (!a || a.other || a.refused?.code === 'no-browser') return null;
    if (a.refused) throw fail(a.refused.code, a.refused.message);
    const { picture, near, sides, ...said } = a.answer;
    mkdirSync(dirname(resolve(out)), { recursive: true });
    const at = (from, word) => { const to = word ? besideOf(out, word) : out; bring(profile, from, to); return to; };
    return { ...said, picture: at(picture), ...(near ? { near: at(near, 'near') } : {}), ...(sides ? { sides: sides.map((s) => ({ ...s, picture: at(s.picture, s.from) })) } : {}) };
  }
}
/** A picture brought from the keeper's folder, and from nowhere else, to where it was wanted. */
function bring(profile, from, to) {
  if (dirname(dirname(resolve(from))) !== resolve(looksOf(profile)) || !['.png', '.jpg'].includes(extname(from))) throw fail('look-failed', 'the picture is not where it should be');
  try { renameSync(from, to); } catch (e) {
    if (e.code === 'ENOENT' && !existsSync(from)) throw fail('page-not-drawing', `the picture was gone before it was taken. ${AGAIN}`);
    copyFileSync(from, to); rmSync(from, { force: true }); // another disk
  }
}
function begin(profile, how) {
  mkdirSync(dirname(profile), { recursive: true, mode: 0o700 });
  const log = openSync(`${profile}.log`, 'w', 0o600);
  // how it is to begin goes by the environment: a list of processes shows every user the words of a command
  const its = { ended: false }, ends = () => { its.ended = true; };
  // it stays when the command has gone: beside its profile, as the client's own process does, and not in the caller's folder
  how = { ...how, roots: how.roots.map((r) => resolve(r)), beside: how.beside && resolve(how.beside) };
  try { spawn(process.execPath, [SELF, '--profile', resolve(profile)], { detached: true, cwd: dirname(resolve(profile)), stdio: ['ignore', log, log], windowsHide: true, env: { ...process.env, SOULS_KEEPER: JSON.stringify(how) } }).on('error', ends).on('exit', ends).unref(); } finally { closeSync(log); }
  return its;
}

if (isMain(import.meta.url)) {
  const at = process.argv.indexOf('--profile'), profile = at > 0 ? process.argv[at + 1] : null, how = JSON.parse(process.env.SOULS_KEEPER ?? 'null');
  delete process.env.SOULS_KEEPER;
  if (!profile || !how) { console.error('keeper.mjs is started by `god look`'); process.exit(2); }
  for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => process.exit(0));
  serve(profile, { ...how, log: (line) => console.error(line) }).catch((e) => { console.error(String(e?.message ?? e)); process.exit(1); });
}
