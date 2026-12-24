#!/usr/bin/env node
// A trial (soulsimulation/soulsimulation#6444): what a real older client does with Souls that are threads of one process.
//   node mark-try.mjs <older client's tree> <fresh short folder>
// Only on a hosted machine: `daemons`, `doctor` and `reap` look at every home of the computer they run on.
import { execFile, execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KIT } from '../../kit.mjs';

if (process.env.GITHUB_ACTIONS !== 'true') { console.error('only on a hosted machine'); process.exit(2); }
const [OLD, folder] = process.argv.slice(2).map((p) => resolve(p)), home = join(folder, '.souls'), PKG = join(KIT, 'lib'), W = 'http://world.invalid/local';
const ids = [...'abcdef0123'].map((c) => `s_${c.repeat(32)}-0`);
mkdirSync(home, { recursive: true, mode: 0o700 });
writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: Object.fromEntries(ids.map((id) => [id, { [W]: { token: `soul-${id.slice(2)}.${'0'.repeat(64)}` } }])) }), { mode: 0o600 });
writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { [W]: { url: 'http://world.invalid', gateway: 'ws://world.invalid/v2/ws' } }, souls: Object.fromEntries(ids.map((id, k) => [id, { name: `N${k}`, world: W }])) }));
for (const id of ids) mkdirSync(join(home, 'souls', id, 'runtime'), { recursive: true, mode: 0o700 });
const env = { PATH: process.env.PATH, HOME: folder, SOULS_HOME: home, BRAIN_MODE: 'fake', SOULS_REPLICA_PKG: PKG, MALLOC_ARENA_MAX: '1' };
const house = spawn(process.execPath, [fileURLToPath(new URL('./mark-house.mjs', import.meta.url)), home, PKG, ...ids], { env, cwd: home, stdio: ['ignore', 'inherit', 'inherit'] });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const pidOf = (id) => { try { return JSON.parse(readFileSync(join(home, 'souls', id, 'runtime', 'daemon.lock'), 'utf8')).pid; } catch { return null; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const holds = () => ids.map((id) => { const p = pidOf(id); return p === null ? '-' : alive(p) ? 'R' : 'D'; }).join('');   // no lock, runs, dead lock
const old = (...a) => new Promise((ok) => { const t = Date.now(); execFile(process.execPath, [join(OLD, 'src/cli/souls.mjs'), ...a], { env, cwd: folder }, (e, out) => { let r; try { r = JSON.parse(out.trim().split('\n').at(-1)); } catch { r = out.slice(0, 300); } ok({ code: e?.code ?? 0, ms: Date.now() - t, r }); }); });
const say = (what, x) => console.log(`${what}: ${typeof x === 'string' ? x : JSON.stringify(x)} | locks ${holds()} | house ${house.exitCode === null && house.signalCode === null ? 'runs' : 'ended'}`);

for (let k = 0; k < 150 && !ids.every((id) => existsSync(join(home, 'souls', id, 'runtime', 'daemon.sock'))); k++) await sleep(200);
await sleep(1000);
const marks = ids.map(pidOf);
say('ten Souls up', { house: house.pid, distinct: new Set(marks).size });
const rss = (p) => Number(execFileSync('ps', ['-o', 'rss=', '-p', String(p)], { encoding: 'utf8' }));
const pss = (p) => { try { const t = readFileSync(`/proc/${p}/smaps_rollup`, 'utf8'); return ['Pss', 'Private_Dirty'].map((k) => Number(new RegExp(`^${k}:\\s+(\\d+)`, 'm').exec(t)[1])); } catch { return null; } };
say('the ten small processes, kB each', { rss: marks.map(rss), 'pss, own': marks.map(pss) });
const list = await old('daemons');
say('older `daemons`', { ms: list.ms, sees: list.r.daemons?.length, answering: list.r.daemons?.filter((d) => d.answering).length, reap: list.r.daemons?.map((d) => d.reap) });
const out = await old('export', ids[0], '--out', join(folder, 'transit'));
say('older `export` of the first', out);
process.kill(marks[1], 'SIGTERM'); await sleep(2000); say('TERM to the second one\'s small process', '');
process.kill(marks[2], 'SIGKILL'); await sleep(2000); say('KILL to the third one\'s small process', '');
const again = await old('status', '--soul', ids[2]);
say('older `status` of the third', { code: again.code, started: again.r.started, own: again.r.pid !== marks[2], why: again.r.detail });
const quit = await old('quit', '--soul', ids[3]);
say('older `quit` of the fourth', { code: quit.code, ok: quit.r.ok });
const doc = await old('doctor');
say('older `doctor`', { code: doc.code, problems: doc.r.problems?.map((p) => [p.case, ids.indexOf(p.subject)]) });
house.kill('SIGKILL'); await sleep(500); say('KILL to the house', { small: marks.filter(alive).length });
const back = await old('status', '--soul', ids[5]);
say('older `status` of the sixth', { code: back.code, started: back.r.started, why: back.r.detail });
for (const id of ids) { const p = pidOf(id); if (p && alive(p)) process.kill(p, 'SIGTERM'); }
