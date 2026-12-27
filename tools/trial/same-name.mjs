// TRIAL, never merged: two real local worlds of one name, one home (soulsimulation/soulsimulation#11279).
// same-name.mjs <engine checkout> <client folder> <new folder>, with V2_BIN and V2_REPLICA_PKG naming the kit's programs.
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
const [R, CLIENT, D] = process.argv.slice(2);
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
  const env = { PATH: process.env.PATH, HOME: home, TMPDIR: join(home, 'tmp'), SOULS_HOME: join(home, '.souls'), SOULS_REPLICA_PKG: process.env.V2_REPLICA_PKG, BRAIN_MODE: 'fake' };
  return (...words) => { const r = spawnSync(process.execPath, [join(home, 'soul.mjs'), ...words], { cwd: home, env, encoding: 'utf8', timeout: 120_000 }), v = last(r.stdout); if (!r.stdout?.trim()) v.stderr = (r.stderr ?? '').slice(-400); return v; };
};
const approve = async (w, code) => (await fetch(new URL('/v1/pair/approve', w.base), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, confirm: true, test_person: 'Ada' }) })).ok;
const until = async (ask, ms = 60_000) => { let v; for (const t = Date.now(); Date.now() - t < ms; await sleep(1000)) if ((v = ask())) return v; return v; };
const placeOf = (v) => /"at":\[([-\d.]+),([-\d.]+),([-\d.]+)\]/.exec(JSON.stringify(v))?.slice(1).map(Number);

mkdirSync(D, { recursive: true });
const a = await up(join(D, 'a'), 7810), b = await up(join(D, 'b'), 7830);
try {
  for (const [name, order] of [['one', [a, b]], ['two', [b, a]]]) {
    const home = join(D, name), soul = clientIn(home), seats = [];
    for (const [k, w] of order.entries()) {
      const g = soul('god', 'pair', w.url, '--creator', `creator-${readFileSync(join(w.dir, 'creator'), 'utf8').trim()}`), okg = !!g.code && await approve(w, g.code), gs = soul('god', 'start');
      check(`${name} ${k}: the creator is paired`, okg && gs.ok === true, show(g) + show(gs));
      const p = soul('pair', w.url, '--name', `Ann${k}`), okp = !!p.code && await approve(w, p.code), ps = soul('start');
      check(`${name} ${k}: a Soul is paired`, okp && ps.ok !== false, show(p) + show(ps));
      seats.push({ w, creator: gs.soul, soul: ps.soul ?? soul('list')?.souls?.find?.((s) => s.name === `Ann${k}`)?.id });
    }
    const worlds = JSON.parse(readFileSync(join(home, '.souls/config.json'), 'utf8')).worlds;
    check(`${name}: two worlds, each with its own address`, show(Object.keys(worlds)) === '["pond-village","pond-village-2"]' && worlds['pond-village'].url === order[0].base && worlds['pond-village-2'].url === order[1].base, show(worlds, 900));
    for (const [k, s] of seats.entries()) {
      const key = ['pond-village', 'pond-village-2'][k], far = [[-11, -70], [6, -64]][k], at = [[-14, -66], [12, -60]][k], kind = ['eden:bench', 'eden:stool'][k];
      const st = await until(() => { const v = soul('god', 'status', '--world', key); return v.connected && v; }); check(`${name} ${key}: the creator is connected`, st?.connected === true && st.soul === s.creator, show(st));
      const on = await until(() => { const v = soul(`Ann${k}`, 'status'); return v.connected && v; }); check(`${name} ${key}: the Soul is connected`, on?.connected === true, show(on));
      soul(`Ann${k}`, 'act', 'life:join', '--wait');
      const walked = soul(`Ann${k}`, 'act', `walk:${far.join(',')}`, '--wait'), body = soul(`Ann${k}`, 'status').body, here = placeOf(soul('god', 'describe', String(body), '--world', key));
      check(`${name} ${key}: the Soul walks, and this world's creator sees it there`, walked.phase === 'done' && !!here && Math.hypot(here[0] - far[0], here[2] - far[1]) < 0.7, `${show(walked)} ${show(here)}`);
      const round = soul('god', 'describe', String(body), '--world', key); let put = {};
      for (const g of new Set(JSON.stringify(round).match(/[0-9a-f]{32}-\d+/g))) if (g !== String(body) && (put = soul('god', 'place', kind, '--in', g, '--at', at.join(','), '--world', key)).ok) break; check(`${name} ${key}: the creator places a thing`, put.ok === true, show(put));
      const id = put.names?.['1'] ?? put.id, seen = soul('god', 'describe', String(id), '--world', key), spot = placeOf(seen);
      check(`${name} ${key}: and it stands there`, !!spot && Math.hypot(spot[0] - at[0], spot[2] - at[1]) < 1 && JSON.stringify(seen).includes(kind), show(seen));
      check(`${name} ${key}: one undo takes the thing back`, (() => { const u = soul('god', 'undo', '--world', key); return u.ok === true || u.undone === true; })());
    }
    for (const s of seats) { soul('god', 'quit', '--creator', String(s.creator)); } for (const k of [0, 1]) soul(`Ann${k}`, 'quit');
  }
} catch (e) { check('the try', false, String(e?.stack ?? e).slice(0, 1500)); }
for (const w of [a, b]) w.p.kill('SIGTERM');
for (const w of [a, b]) for (const t = Date.now(); w.p.exitCode === null && w.p.signalCode === null && Date.now() - t < 40_000;) await sleep(200);
console.log(wrong ? `${wrong} WRONG` : 'all of it right'); process.exit(wrong ? 1 : 0);
