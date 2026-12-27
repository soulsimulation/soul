// TRIAL, never merged: two real local worlds of one name, one home (soulsimulation/soulsimulation#11279).
// same-name-back.mjs <engine checkout> <earlier client's folder> <new folder> <this client's folder>: the home goes back to the earlier client.
// With V2_BIN and V2_REPLICA_PKG naming the kit's programs.
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
const [R, CLIENT, D, NEXT] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wrong = 0; const check = (what, ok, more = '') => { console.log(`${ok ? 'OK   ' : 'WRONG'} ${what} ${ok ? '' : more}`); if (!ok) wrong++; };
const last = (out) => { for (const l of (out ?? '').trim().split('\n').reverse()) try { return JSON.parse(l); } catch { /* not it */ } return {}; };
const show = (v, n = 500) => (JSON.stringify(v) ?? '').slice(0, n);
async function up(dir, port) {
  const w = { out: '' };
  w.p = spawn('bash', [join(R, 'v2/tools/dev/run.sh'), '--copy', 'pond-village', '--dir', dir, '--port', String(port), '--client', CLIENT], { stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  for (const s of [w.p.stdout, w.p.stderr]) s.on('data', (d) => { w.out += d; });
  for (const t = Date.now(); !/^end /m.test(w.out); await sleep(200)) if (w.p.exitCode !== null || Date.now() - t > 300_000) throw Error(`did not start: ${w.out.slice(-1500)}`);
  w.base = new URL(/^ready (\S+)/m.exec(w.out)[1]).origin; w.url = `${w.base}/w/pond-village/`; w.dir = dir;
  return w;
}
const clientIn = (home) => {
  mkdirSync(join(home, 'tmp'), { recursive: true }); copyFileSync(join(CLIENT, 'soul.mjs'), join(home, 'soul.mjs'));
  const env = { PATH: process.env.PATH, HOME: home, TMPDIR: join(home, 'tmp'), SOULS_HOME: join(home, '.souls'), BRAIN_MODE: 'fake' };
  return (...words) => { const r = spawnSync(process.execPath, [join(home, 'soul.mjs'), ...words], { cwd: home, env, encoding: 'utf8', timeout: 120_000 }), v = last(r.stdout); if (!r.stdout?.trim()) v.stderr = (r.stderr ?? '').slice(-400); return v; };
};
const approve = async (w, code) => (await fetch(new URL('/v1/pair/approve', w.base), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, confirm: true, test_person: 'Ada' }) })).ok;
const until = async (ask, ms = 60_000) => { let v; for (const t = Date.now(); Date.now() - t < ms; await sleep(1000)) if ((v = ask())) return v; return v; };
const placeOf = (v) => /"at":\[([-\d.]+),([-\d.]+),([-\d.]+)\]/.exec(JSON.stringify(v))?.slice(1).map(Number);

mkdirSync(D, { recursive: true });
const a = await up(join(D, 'a'), 7810), b = await up(join(D, 'b'), 7830);
const home = join(D, 'one'), soul = clientIn(home), seats = [], KEYS = ['pond-village', 'pond-village-2'];
const settings = () => JSON.parse(readFileSync(join(home, '.souls/config.json'), 'utf8'));
async function enter(k, w) {
  const g = soul('god', 'pair', w.url, '--creator', `creator-${readFileSync(join(w.dir, 'creator'), 'utf8').trim()}`), okg = !!g.code && await approve(w, g.code), gs = soul('god', 'start');
  check(`the creator of ${KEYS[k]} is paired`, okg && gs.ok === true, show(g) + show(gs));
  const p = soul('pair', w.url, '--name', `Ann${k}`), okp = !!p.code && await approve(w, p.code), ps = soul('start');
  check(`a Soul of ${KEYS[k]} is paired`, okp && ps.ok !== false, show(p) + show(ps));
  seats.push({ w, creator: gs.soul });
}
let round = 0; const groundOf = [];
async function use(label) {
  round++;
  for (const [k, s] of seats.entries()) {
    const key = KEYS[k], far = [[[-11, -70], [6, -64]], [[-11, -68.5], [6, -62.5]]][round % 2][k], at = [[-14, -66], [12, -60]][k], kind = ['eden:bench', 'eden:stool'][k], name = `Ann${k}`;
    const st = await until(() => { const v = soul('god', 'status', '--world', key); return v.connected && v; }); check(`${label} ${key}: the creator is connected`, st?.connected === true && st.soul === s.creator, show(st));
    const on = await until(() => { const v = soul(name, 'status'); return v.connected && v; }); check(`${label} ${key}: the Soul is connected`, on?.connected === true, show(on));
    soul(name, 'act', 'life:join', '--wait');
    const walked = soul(name, 'act', `walk:${far.join(',')}`, '--wait'), body = soul(name, 'status').body, seen = soul('god', 'describe', String(body), '--world', key), here = placeOf(seen);
    check(`${label} ${key}: the Soul walks, and this world's creator sees it there`, walked.phase === 'done' && !!here && Math.hypot(here[0] - far[0], here[2] - far[1]) < 0.7, `${show(walked)} ${show(here)}`);
    let put = {}, no = '';
    for (const g of new Set([groundOf[k], ...(JSON.stringify(seen).match(/[0-9a-f]{32}-\d+/g) ?? [])].filter(Boolean))) if (g !== String(body) && (put = soul('god', 'place', kind, '--in', g, '--at', at.join(','), '--world', key)).ok) { groundOf[k] = g; break; } else no += show(put, 200);
    const id = put.names?.['1'] ?? put.id, there = soul('god', 'describe', String(id), '--world', key), spot = placeOf(there);
    check(`${label} ${key}: the creator places a thing, and it stands there`, put.ok === true && !!spot && Math.hypot(spot[0] - at[0], spot[2] - at[1]) < 1 && JSON.stringify(there).includes(kind), no + show(there));
    check(`${label} ${key}: one undo takes it back`, (() => { const u = soul('god', 'undo', '--world', key); return u.ok === true || u.undone === true; })());
  }
  console.log(`INFO  ${label}: list ${show(soul('list'), 1200)}`);
  for (const key of KEYS.slice(0, seats.length)) { const v = soul('god', 'status', '--world', key); console.log(`INFO  ${label} ${key}: ${show({ see: v.see, page: v.page, say: v.say, watch: v.watch }, 500)}`); }
}
try {
  await enter(0, a);
  const first = settings().client; console.log(`INFO  the earlier client ${first}`);
  await use('earlier client, one world');
  const nx = soul('upgrade', '--from', NEXT); check('the home takes the next client', nx.upgraded?.to && settings().client === nx.upgraded.to && settings().client !== first, show(nx, 900));
  await enter(1, b);
  check('two worlds, each with its own address', show(Object.keys(settings().worlds)) === show(KEYS) && settings().worlds[KEYS[0]].url === a.base && settings().worlds[KEYS[1]].url === b.base, show(settings().worlds, 900));
  await use('next client');
  const back = soul('upgrade', '--rollback'); check('the home goes back to the earlier client', back.ok === true && settings().client === first, show(back, 900));
  check('with both worlds and all four seats in it', show(Object.keys(settings().worlds)) === show(KEYS) && settings().worlds[KEYS[0]].url === a.base && settings().worlds[KEYS[1]].url === b.base, show(settings().worlds, 900));
  await use('back on the earlier client');
  for (const s of seats) soul('god', 'quit', '--creator', String(s.creator)); for (const k of [0, 1]) soul(`Ann${k}`, 'quit');
  for (const k of [0, 1]) console.log(`INFO  start of Ann${k}: ${show(soul('start', `Ann${k}`), 900)}`); for (const k of [0, 1]) soul('god', 'start', '--world', KEYS[k]);
  await use('the earlier client, its programs started anew');
  const doc = soul('doctor'); console.log(`INFO  doctor of the earlier client: ${show(doc, 1500)}`);
  const on = soul('upgrade', '--from', NEXT); check('forward again', settings().client === nx.upgraded?.to, show(on, 900));
  await use('next client again');
  const back2 = soul('upgrade', '--rollback'); check('back once more', back2.ok === true && settings().client === first, show(back2, 600));
  const p = soul('pair', b.url, '--name', 'Cay'), okp = !!p.code && await approve(b, p.code), ps = soul('start'); console.log(`INFO  the earlier client pairs one more in the second world: ${okp} ${show(ps, 300)}; worlds ${show(settings().worlds, 700)}`);
  await sleep(5000); for (const n of ['Ann0', 'Ann1', 'Cay']) { const v = soul(n, 'status'); console.log(`INFO  then ${n}: ${show({ connected: v.connected, world: v.world, code: v.code, detail: v.detail }, 400)}`); }
  soul('Ann0', 'quit'); soul('start', '--soul', 'Ann0'); await sleep(8000); { const v = soul('Ann0', 'status'); console.log(`INFO  then Ann0, started anew: ${show({ connected: v.connected, world: v.world, code: v.code, say: v.say, detail: v.detail, try: v.try }, 700)}`); }
  for (const s of seats) soul('god', 'quit', '--creator', String(s.creator)); for (const k of [0, 1]) soul(`Ann${k}`, 'quit');
} catch (e) { check('the try', false, String(e?.stack ?? e).slice(0, 1500)); }
for (const w of [a, b]) w.p.kill('SIGTERM');
for (const w of [a, b]) for (const t = Date.now(); w.p.exitCode === null && w.p.signalCode === null && Date.now() - t < 40_000;) await sleep(200);
console.log(wrong ? `${wrong} WRONG` : 'all of it right'); process.exit(wrong ? 1 : 0);
