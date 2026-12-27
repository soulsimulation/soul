#!/usr/bin/env node
// The page of a world kept open between looks (soulsimulation/soulsimulation#11473). Opening a browser and loading a whole world is
// nearly all of what a picture costs, and an agent that mends what it made looks many times. So the first `god look`
// starts this process: it opens the page as `./shoot.mjs` does (anonymous, headless, the home's own profile), answers
// looks one after another over a socket beside the profile, and ends by itself IDLE_MS after the last, or when another
// command wants the browser. Between looks the page draws twice a second, not sixty times. It holds no token: it is
// given the page's address, what to look at and the file to write. Where pictures have been looked at before, an edit that
// makes something has the page opened meanwhile (`warm`): the look that follows does not wait for the world to load.

import { chmodSync, mkdirSync, openSync, closeSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMain } from '../../tools/lib/is-main.mjs';
import { atSocket } from '../home/home.mjs';
import { takeMade } from './made.mjs';
import { LOOK_SIZE, atKeeper, findPlaywright, globalNodeModules, keeperAt, openWorld, takeShot } from './shoot.mjs';

const SELF = fileURLToPath(import.meta.url);
/** With no look for this long the browser is closed, ms; and a page this old is loaded anew at the next look. */
export const IDLE_MS = 150_000, AGE_MS = 20 * 60_000;
/** Without a graphics card a page takes a minute to load and every frame is dear: it is kept this many times as long, and draws this seldom, ms. */
const SLOW_KEPT = 4, REST_MS = 500, SLOW_REST_MS = 5_000;
/** A look through it is waited for this long, ms: opening the page, and one slow picture. */
const LOOK_MS = 240_000;

/** Before the page loads: its frames can be made rare (`__souls_rest`, ms between two), so a page nobody looks at costs next to nothing. */
export const RESTS = () => {
  const g = globalThis, raf = g.requestAnimationFrame.bind(g), caf = g.cancelAnimationFrame.bind(g), held = new Map();
  let n = 0;
  g.requestAnimationFrame = (f) => { if (!g.__souls_rest) return raf(f); const id = -(++n); held.set(id, { f, t: setTimeout(() => { held.delete(id); raf(f); }, g.__souls_rest) }); return id; };
  g.cancelAnimationFrame = (id) => { const h = held.get(id); if (!h) return caf(id); clearTimeout(h.t); held.delete(id); };
  g.__souls_wake = () => { g.__souls_rest = false; for (const { f, t } of [...held.values()]) { clearTimeout(t); raf(f); } held.clear(); };
};

/** Looks through one page after another: `look({ o, address, out, roots })` and `end()`. `open` stands in for the browser in a test. */
export function looker(profile, { log = () => {}, open = openWorld, pw = (roots) => findPlaywright([...roots, globalNodeModules()]), now = Date.now } = {}) {
  let held = null;
  const end = async () => { const h = held; held = null; await h?.close(); };
  const load = async (address, size, roots) => {
    await end();
    const w = await open({ address, profile, size, pw: pw(roots), fallback: true, nearly: true, keeper: true, light: true, prepare: (page) => page.addInitScript(RESTS) });
    return (held = { ...w, address, size, since: now() });
  };
  const rests = (h) => h.page.evaluate((ms) => { globalThis.__souls_rest = ms; }, h.drawn.noCard ? SLOW_REST_MS : REST_MS).catch(() => {});
  const fits = (address) => held && held.address === address && held.drawn.ready !== 'loading' && now() - held.since <= AGE_MS && !held.page.isClosed?.();
  /** The page opened for a look that is likely to come. Whatever page is open stays: the last look chose it, and may have named its address in another way. */
  const warm = async ({ address, roots = [] }) => { if (!fits(held?.address ?? address)) await rests(await load(address, LOOK_SIZE, roots)); };
  const look = async ({ o, address, out, roots = [] }) => {
    const started = now(), parts = [], took = (what) => { parts.push(`${what} ${now() - started}`); };
    let h = held, kept = true;
    // a page only nearly drawn, an old one, another world's, or one that has ended is not looked through again
    if (!fits(address)) { h = await load(address, o.size, roots); kept = false; took('page opened'); }
    const take = async () => {
      if (h.size.join() !== o.size.join()) { await h.page.setViewportSize({ width: o.size[0], height: o.size[1] }); h.size = o.size; }
      await h.page.evaluate(() => globalThis.__souls_wake?.());
      try { return await (o.made || o.around || o.whole ? takeMade : takeShot)(o, { page: h.page, drawn: h.drawn, out, started, took }); } finally { log(`look, ms from its start: ${parts.join(', ')}, done ${now() - started}`); await rests(h); }
    };
    try { return { ...await take(), page: kept ? 'kept open' : 'opened' }; } catch (e) {
      // a refusal of the look itself stands; a page that broke meanwhile (its world restarted, the browser ended) is opened once more
      if (!kept || (e.code && e.code !== 'page-not-drawing')) throw e;
      h = await load(address, o.size, roots); kept = false;
      return { ...await take(), page: 'opened again' };
    }
  };
  return { look, warm, end, slow: () => !!held?.drawn.noCard };
}

/** Listens beside `profile` until it is told to end or nobody has looked for `idle` ms. */
export async function serve(profile, { idle = IDLE_MS, over = () => process.exit(0), ...more } = {}) {
  const eyes = looker(profile, more), socket = keeperAt(profile);
  // two looks at once may each have started one: the second leaves the first its place
  if (await atKeeper(socket, { op: 'there' }, 1_000).then(() => true, () => false)) throw new Error('one listens here already');
  let row = Promise.resolve(), timer = null, ended = false;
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
      if (req.op === 'quit') { row = row.then(() => end()).then(() => answer({ ok: true })).then(() => setTimeout(over, 20)); return; }
      clearTimeout(timer);
      if (ended || req.of !== SELF) return answer({ other: true }); // another version of the client asks: it opens its own
      if (req.op === 'warm') { answer({ ok: true }); row = row.then(() => eyes.warm(req)).catch(() => {}).then(rest); return; } // what went wrong, the look says
      row = row.then(() => eyes.look(req)).then((a) => answer({ answer: a }), (e) => answer({ refused: { code: e.code ?? 'look-failed', message: String(e.message ?? e).split('\n')[0] } })).then(rest);
    });
  });
  const rest = () => { clearTimeout(timer); timer = setTimeout(() => { row = row.then(() => end()).then(() => over()); }, eyes.slow() ? idle * SLOW_KEPT : idle); };
  const end = async () => { if (ended) return; ended = true; clearTimeout(timer); server.close(); if (process.platform !== 'win32') rmSync(socket, { force: true }); await eyes.end(); };
  return new Promise((ok, no) => {
    server.once('error', no);
    if (process.platform !== 'win32') rmSync(socket, { force: true });
    atSocket(socket, (path) => server.listen(path, () => { if (process.platform !== 'win32') chmodSync(socket, 0o600); rest(); ok({ end }); }));
  });
}

/** One look through the page kept open, which is started when there is none. Null where no such process can be reached or
 *  started (a computer that forbids it): the caller then draws the picture itself, as before. */
export async function lookKept(profile, req, { start = begin, ms = LOOK_MS } = {}) {
  const socket = keeperAt(profile), ask = () => atKeeper(socket, { ...req, op: 'look', of: SELF }, ms);
  // the page's own words of what it waits for stay with that process; said here once, as a look without it says them
  const slow = setTimeout(() => process.stderr.write('Still waiting for the picture: the first one opens the world\'s page, which can take up to 90 s (3 minutes where this computer draws without a graphics card); the next ones are quick. If this command is cut off, give it again.\n'), 10_000);
  try { return await through(); } finally { clearTimeout(slow); }
  async function through() {
    let a = await ask().catch((e) => (e.code === 'keeper-silent' ? Promise.reject(e) : null));
    if (!a || a.other) {
      if (a) await atKeeper(socket, { op: 'quit' }, 10_000).catch(() => {}); // another version's: gone before this one's begins
      try { start(profile); } catch { return null; }
      for (const until = Date.now() + 5_000; Date.now() < until && (!a || a.other);) { await new Promise((r) => setTimeout(r, 25)); a = await ask().catch((e) => (e.code === 'keeper-silent' ? Promise.reject(e) : null)); }
    }
    if (!a || a.other) return null;
    if (a.refused) throw Object.assign(new Error(a.refused.message), { code: a.refused.code });
    return a.answer;
  }
}
/** Has the page opened ahead of a look, and waits for nothing: another command goes on. */
export async function warm(profile, { address, roots = [] }, { start = begin } = {}) {
  const said = await atKeeper(keeperAt(profile), { op: 'warm', of: SELF, address, roots }, 1_000).catch(() => null);
  if (!said) start(profile, ['--open', address, ...roots.flatMap((r) => ['--root', r])]);
}
function begin(profile, more = []) {
  mkdirSync(dirname(profile), { recursive: true, mode: 0o700 });
  const log = openSync(`${profile}.log`, 'w', 0o600);
  try { spawn(process.execPath, [SELF, '--profile', resolve(profile), ...more], { detached: true, stdio: ['ignore', log, log], windowsHide: true }).unref(); } finally { closeSync(log); }
}

if (isMain(import.meta.url)) {
  const said = (flag) => process.argv.flatMap((w, i) => (process.argv[i - 1] === flag ? [w] : [])), [profile] = said('--profile'), [address] = said('--open');
  if (!profile) { console.error('keeper.mjs --profile <folder> [--open <page>]: started by `god look`'); process.exit(2); }
  for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => process.exit(0));
  serve(profile, { log: (line) => console.error(line) }).then(() => (address ? warm(profile, { address, roots: said('--root') }, { start: () => {} }) : null)).catch((e) => { console.error(String(e?.message ?? e)); process.exit(1); });
}
