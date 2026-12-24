// The director kit's home (K54, soulsimulation/soulsimulation#6206): five Souls paired into ONE home on a local world, and the
// client's thin command run against it with every byte it prints counted. Pairing is the client's own `pair.mjs`,
// approved once per Soul by the dev sign-in's test person (the owner), as the harness kit's seats are paired; the
// difference is that every Soul here shares one SOULS_HOME, as an owner's home with several Souls does.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTestHome } from '../../../src/home/home.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
export const CLI = join(ROOT, 'src/cli/souls.mjs');
export const PAIR = join(ROOT, 'src/pair/pair.mjs');
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** JSON lines of a command's output. */
export const jsonLines = (out) => String(out).split('\n').filter((l) => l.startsWith('{')).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });

/** The home: `{ folder, home, env }`. `pkg` is the replica's WASM package (a souls checkout's engine build). */
export function makeHome(dir, pkg) {
  const folder = resolve(dir, 'home'), home = join(folder, '.souls');
  mkdirSync(folder, { recursive: true });
  makeTestHome(home);
  return { folder, home, env: { PATH: process.env.PATH, HOME: process.env.HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: pkg, BRAIN_MODE: 'fake', ...Object.fromEntries(['SOULS_APPLY_ENTRIES', 'SOULS_APPLY_AUDIT'].filter((k) => process.env[k]).map((k) => [k, process.env[k]])) } };
}

/**
 * The client's command in the home's folder, as a child (`h.cli`: another client file than this checkout's, such as the
 * home's own `soul.mjs`); → { code, signal, lines, out, bytes, ms }. `bytes` is what it
 * printed on stdout, the part an agent reads. `onChild` gets the child's handle; `meter(words, bytes)` is told each run.
 */
export function command(h, words, { onChild, timeoutMs = 120_000, meter } = {}) {
  return new Promise((ok) => {
    const t0 = Date.now();
    const child = spawn(process.execPath, [h.cli ?? CLI, ...words], { cwd: h.folder, env: h.env, stdio: ['ignore', 'pipe', 'pipe'] });
    onChild?.(child);
    let out = '', err = '';
    const t = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('close', (code, signal) => {
      clearTimeout(t);
      const bytes = Buffer.byteLength(out);
      meter?.(words, bytes);
      ok({ code, signal, lines: jsonLines(out), out, err, bytes, ms: Date.now() - t0 });
    });
  });
}

/** Pairs one Soul named `name` into the home: pair.mjs asks, the test person `owner` approves, the Soul is named. → its id */
export async function pairInto(h, world, { label, name, owner, approveMs = 60_000 }) {
  const args = ['--directory', world.directory, '--world', world.world, '--gateway', world.gateway, '--device', 'kit machine',
    '--label', label, '--advert', `${world.page}views/world.json`, '--name', name];
  let asked = null, out = '', err = '';
  const child = spawn(process.execPath, [PAIR, ...args], { cwd: h.folder, env: h.env, stdio: ['ignore', 'pipe', 'pipe'] });
  const done = new Promise((ok) => child.on('close', (code) => ok(code)));
  child.stdout.on('data', (d) => { out += d; asked ??= jsonLines(out).find((j) => j.step === 'approve') ?? null; });
  child.stderr.on('data', (d) => { err += d; });
  const until = Date.now() + approveMs;
  while (!asked && Date.now() < until && child.exitCode === null) await sleep(50);
  if (!asked) { child.kill('SIGKILL'); throw new Error(`${name}: no pairing code: ${out.slice(-300)} ${err.slice(-300)}`); }
  const post = (path, body) => fetch(new URL(path, world.directory), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, test_person: owner }) });
  const approve = await post('/v1/pair/approve', { code: asked.code, confirm: true });
  if (approve.status !== 200) throw new Error(`${name}: the owner's approval answered ${approve.status}`);
  const code = await done;
  const said = jsonLines(out).at(-1);
  if (code !== 0 || !said?.ok) throw new Error(`${name}: pairing failed: ${out.slice(-300)} ${err.slice(-300)}`);
  return said.soul; // --name: kept in config.json and carried by the first `life:join`, so it is born named
}
