// soulsimulation/soulsimulation#9535: what a scene needs before it can be played: an empty local world with the scene's
// setting in it, on a checkout of the engine's repository (its `v2/tools/dev/run.sh --copy empty`, every address
// loopback), and a home with the scene's Souls on this checkout's client. Nothing here thinks; play.mjs says who does.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const CLIENT = resolve(import.meta.dirname, '../..');
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** One program to its end: its exit code, its text and its lines that are JSON objects. */
export function run(file, args, { cwd, env = process.env, ms = 120_000 } = {}) {
  return new Promise((ok) => {
    const p = spawn(file, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
    const late = setTimeout(() => p.kill('SIGKILL'), ms);
    p.on('error', (e) => { err += e.message; });
    p.on('close', (code) => { clearTimeout(late); ok({ code, out, err, lines: out.split('\n').flatMap((l) => { try { const v = JSON.parse(l); return v && typeof v === 'object' ? [v] : []; } catch { return []; } }) }); });
  });
}

/** An empty world on the engine checkout `engine`, serving this checkout's client. `page`: drawn as soul.game draws it. */
export async function startWorld({ engine, port = 7400, page = false, log = () => {} }) {
  const folder = mkdtempSync(join(tmpdir(), 'souls-scene-client-')), client = join(folder, 'client');
  const built = await run(process.execPath, [join(CLIENT, 'served/build.mjs'), '--out', client, '--version', JSON.parse(readFileSync(join(CLIENT, 'package.json'), 'utf8')).version], { cwd: CLIENT });
  if (built.code) throw new Error(`the client was not built: ${built.err.slice(-600)}`);
  const p = spawn('bash', [join(engine, 'v2/tools/dev/run.sh'), '--copy', 'empty', ...(page ? ['--page'] : []), '--port', String(port), '--client', client], { cwd: engine, stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '';
  p.stdout.on('data', (d) => { said += d; }); p.stderr.on('data', (d) => { said += d; });
  const stop = () => new Promise((ok) => { if (p.exitCode !== null) ok(); else { p.on('exit', ok); p.kill('SIGTERM'); } });
  for (const end = Date.now() + 900_000; !/^end /m.test(said); await sleep(200)) if (p.exitCode !== null || Date.now() > end) { await stop(); throw new Error(`no world: ${said.slice(-1500)}`); }
  const dir = /^soul {2}(\S+)\/soul/m.exec(said)[1], url = /^world (\S+)/m.exec(said)[1];
  log(`a world of its own: ${url}`);
  return { url, stop, god: async (...words) => { const r = await run(join(dir, 'god'), words); return r.lines.at(-1) ?? { ok: false, unread: (r.out + r.err).slice(-600) }; } };
}

/** A home with the Souls of a cast file (`cast up`), on the client the world serves. */
export async function makeHome(world, castFile, { owner = 'scene-owner' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'souls-scene-')), home = join(dir, '.souls');
  mkdirSync(home);
  writeFileSync(join(home, 'soul.mjs'), Buffer.from(await (await fetch(new URL('soul.mjs', world.url))).arrayBuffer()));
  const env = { PATH: process.env.PATH, HOME: dir, SOULS_HOME: home, BRAIN_MODE: 'fake' };
  const souls = (words, { ms } = {}) => run(process.execPath, [join(home, 'soul.mjs'), ...words], { cwd: dir, env, ms });
  const up = await souls(['cast', 'up', castFile, '--world', world.url, '--owner', owner], { ms: 600_000 }), a = up.lines.at(-1);
  if (!a?.souls?.length) throw new Error(`no cast: ${(up.out + up.err).slice(-1200)}`);
  return { dir, home, souls, people: a.souls.map((s) => ({ name: s.name, id: s.id })), stop: async () => { for (const s of a.souls) await souls(['quit', '--soul', s.id]); } };
}
