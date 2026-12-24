// A trial, not for main (soulsimulation/soulsimulation#9535): one local test world, made from the empty template with the
// published programs of the world kit, and a home of made-up Souls on this checkout's client. No model is called.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const T0 = Date.now();
export const clock = (t = Date.now()) => { const s = Math.round((t - T0) / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
export const log = (s) => console.log(`${clock()} ${s}`);
export const cut = (v, n = 700) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > n ? `${s.slice(0, n)} …(${s.length})` : s; };

export function run(file, args, { cwd, env, ms = 120_000, onChild } = {}) {
  return new Promise((ok) => {
    const t = Date.now(), p = spawn(file, args, { cwd, env: env ?? process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    onChild?.(p);
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
    const kill = setTimeout(() => p.kill('SIGKILL'), ms);
    p.on('close', (code) => { clearTimeout(kill);
      const lines = out.split('\n').flatMap((l) => { try { const v = JSON.parse(l); return v && typeof v === 'object' ? [v] : []; } catch { return []; } });
      ok({ code, out, err, lines, bytes: Buffer.byteLength(out), ms: Date.now() - t }); });
  });
}

/** The world of `souls` (a checkout of the engine's repository), its programs from the environment (V2_BIN, V2_REPLICA_PKG, V2_WEB). */
export async function startWorld({ souls, client, port = 7400 }) {
  const p = spawn('bash', [join(souls, 'v2/tools/dev/run.sh'), '--copy', 'empty', '--port', String(port), '--client', client], { cwd: souls, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '';
  p.stdout.on('data', (d) => { said += d; }); p.stderr.on('data', (d) => { said += d; });
  for (const end = Date.now() + 180_000; !/^end /m.test(said); await sleep(200)) if (p.exitCode !== null || Date.now() > end) throw new Error(`no world: ${said.slice(-1500)}`);
  const folder = /^soul {2}(\S+)\/soul/m.exec(said)[1], page = /^world (\S+)/m.exec(said)[1];
  const world = { page, folder, directory: Object.assign(new URL('/', page), { port: String(port + 1) }).href, base: new URL('/', page).href, name: page.split('/').at(-2),
    async god(...words) { const r = await run(join(folder, 'god'), words); return r.lines.at(-1) ?? { unread: (r.out + r.err).slice(-600) }; },
    // from here on the world keeps its recorded minutes: with a store only the world's record names a creator, so all placing comes first
    async keep() { mkdirSync(join(folder, 'store')); p.kill('SIGUSR1');
      for (const end = Date.now() + 90_000; !/^restarted worldd/m.test(said); await sleep(200)) if (p.exitCode !== null || Date.now() > end) throw new Error(`no restart: ${said.slice(-1500)}`);
      const d = await world.god('describe'); log(`KEEPS its minutes: ${cut(d.nodes?.length ?? d.things?.length ?? d, 200)} things after the restart; history ${readdirSync(join(folder, 'world/history')).join(' ')}`); if (d.ok === false) throw new Error(cut(d)); },
    stop: () => new Promise((ok) => { p.on('exit', ok); p.kill('SIGTERM'); }) };
  return world;
}

/** A home with the Souls of `cast`, on the client the world serves. */
export async function makeHome(world, cast, owner = 'conductor-owner') {
  const dir = mkdtempSync(join(tmpdir(), 'n15-home-')), home = join(dir, '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'this-home-only'), '');
  writeFileSync(join(home, 'soul.mjs'), Buffer.from(await (await fetch(`${world.page}soul.mjs`)).arrayBuffer()));
  const env = { PATH: process.env.PATH, HOME: dir, SOULS_HOME: home, BRAIN_MODE: 'fake' };
  const souls = (words, opts = {}) => run(process.execPath, [join(home, 'soul.mjs'), ...words], { cwd: dir, env, ...opts });
  writeFileSync(join(dir, 'cast.json'), JSON.stringify({ format: 'souls-cast/1', story: 'Ten neighbours of one owner.', souls: cast }));
  const up = await souls(['cast', 'up', join(dir, 'cast.json'), '--world', world.page, '--owner', owner], { ms: 600_000 });
  const a = up.lines.at(-1);
  if (!a?.souls?.length) throw new Error(`cast up: ${up.out.slice(-800)} ${up.err.slice(-400)}`);
  log(`cast up: ${a.souls.length} Souls in ${Math.round(up.ms / 1000)} s; answer: ${cut({ ...a, souls: a.souls.length }, 900)}`);
  return { dir, home, souls, people: a.souls.map((s) => ({ name: s.name, id: s.id })), stop: async () => { for (const s of a.souls) await souls(['quit', '--soul', s.id]); } };
}

const NAMES = ['Mira', 'Bo', 'Cass', 'Dov', 'Eli', 'Juno', 'Tamsin', 'Ravi', 'Wren', 'Otis'];
export const castOf = (n) => NAMES.slice(0, n).map((name, k) => ({ name, character: `${name} is one of ten neighbours, and glad to do things with the others.`, look: ['casual', 'punk', 'woman'][k % 3] }));

/** The things of the three goals and a notice board, by the creator's own commands. → their ids */
export async function furnish(world, { bay = resolve('tools/trial/n15/rack-bay.scene.json') } = {}) {
  const d = await world.god('describe');
  const ground = (d.nodes ?? d.things ?? []).find((n) => /:ground/.test(n.kind))?.id;
  if (!ground) throw new Error(`no ground: ${cut(d, 1500)}`);
  const put = async (kind, at, title) => { const r = await world.god('place', kind, '--in', ground, '--at', at, '--title', title); if (r.ok === false) log(`place ${title}: ${cut(r)}`); return r; };
  const placed = {};
  for (const [key, kind, at, title] of [['board', 'eden:notice_board', '2,0,-4', 'notice board'], ['meal1', 'eden:shared_meal', '-12,0,-6', 'long meal table'], ['meal2', 'eden:shared_meal', '-12,0,2', 'second meal table'], ['piste', 'eden:petanque_piste', '14,0,2', 'petanque piste']]) placed[key] = await put(kind, at, title);
  placed.bay = await world.god('scene', 'place', bay, '--at', '0,-24');
  placed.chairs = [];
  for (let n = 0; n < 10; n++) { const r = await put('eden:chair', `${(n % 5) * 2 - 4},0,${10 + Math.floor(n / 5) * 3}`, `chair ${n + 1}`); if (!r.names?.['1']) throw new Error(`no chair: ${cut(r)}`); placed.chairs.push(r.names['1']); }
  log(`placed: ${cut(placed, 1800)}`);
  return placed;
}
