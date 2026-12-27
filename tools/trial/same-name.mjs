// TRIAL, never merged: two real local worlds of one name, one home (soulsimulation/soulsimulation#11279).
// same-name-back.mjs <engine checkout> <earlier client's folder> <new folder> <this client's folder>: the home goes back to the earlier client.
// With V2_BIN and V2_REPLICA_PKG naming the kit's programs.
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
  const env = { PATH: process.env.PATH, HOME: home, TMPDIR: join(home, 'tmp'), SOULS_HOME: join(home, '.souls'), BRAIN_MODE: 'fake' };
  return (...words) => { const r = spawnSync(process.execPath, [join(home, 'soul.mjs'), ...words], { cwd: home, env, encoding: 'utf8', timeout: 120_000 }), v = last(r.stdout); if (!r.stdout?.trim()) v.stderr = (r.stderr ?? '').slice(-400); return v; };
};
const approve = async (w, code) => (await fetch(new URL('/v1/pair/approve', w.base), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, confirm: true, test_person: 'Ada' }) })).ok;
const until = async (ask, ms = 60_000) => { let v; for (const t = Date.now(); Date.now() - t < ms; await sleep(1000)) if ((v = ask())) return v; return v; };
const placeOf = (v) => /"at":\[([-\d.]+),([-\d.]+),([-\d.]+)\]/.exec(JSON.stringify(v))?.slice(1).map(Number);

mkdirSync(D, { recursive: true });
const a = await up(join(D, 'a'), 7810), b = await up(join(D, 'b'), 7830);
const home = join(D, 'one'), soul = clientIn(home), worlds = () => JSON.parse(readFileSync(join(home, '.souls/config.json'), 'utf8')).worlds;
const say = (what, v) => console.log(`FACT  ${what}: ${show(v, 420)}`);
const rows = () => Object.fromEntries(Object.entries(worlds()).map(([k, w]) => [k, w.url]));
const pairUp = async (w, n) => { const r = soul('pair', w.url, '--name', n), ok = !!r.code && await approve(w, r.code), st = ok ? soul('start') : null; return { asked: r.ok, code: r.ok ? undefined : r.code, detail: r.detail, approved: ok, started: st?.ok, startCode: st?.code }; };
const anew = async (n) => { soul(n, 'quit'); const v = await until(() => { const x = soul(n, 'status'); return (x.connected || x.code === 'token-refused') && x; }, 40_000); return { connected: v?.connected, code: v?.code, try: v?.try }; };
const idOf = (n) => soul('list').souls?.find((x) => x.name === n)?.id;
const creator = async (w) => { const g = soul('god', 'pair', w.url, '--creator', `creator-${readFileSync(join(w.dir, 'creator'), 'utf8').trim()}`), ok = !!g.code && await approve(w, g.code), st = ok ? soul('god', 'start') : g; return { asked: g.ok, code: g.ok ? undefined : g.code, approved: ok, started: st?.ok, startCode: st?.code }; };
try {
  say('the client', soul('version'));
  say('Ann paired in the first world', await pairUp(a, 'Ann')); say('addresses', rows());
  say('Ben paired in the second world of that name', await pairUp(b, 'Ben')); say('addresses', rows());
  say('Ann, her program not yet restarted', { connected: soul('Ann', 'status').connected });
  say('Ann, her program started anew', await anew('Ann')); say('Ben, started anew', await anew('Ben'));
  if (process.env.SMALL) {
    say('small mend: Ann at her own address by her name', await pairUp(a, 'Ann')); say('addresses', rows());
    say('Ann, started anew', await anew('Ann')); say('Ben, started anew', await anew('Ben'));
    say('small mend: Ben at his own address by his name', await pairUp(b, 'Ben')); say('addresses', rows());
    say('Ben, started anew', await anew('Ben')); say('Ann, started anew', await anew('Ann'));
    say('the Souls here', soul('list').souls?.map((x) => x.name));
  } else {
    say('way 5a, her world\'s creator paired at its address', await creator(a)); say('addresses', rows());
    say('way 5b, then the command she is told', (await anew('Ann')).try); say('Ann paired again so', await pairUp(a, 'Ann')); say('Ann, started anew', await anew('Ann')); say('Ben, started anew', await anew('Ben'));
    const other = clientIn(join(D, 'two')), r = other('pair', b.url, '--name', 'Eve'), ok = !!r.code && await approve(b, r.code), st = other('start');
    say('way 6, the second world in a home of its own', { approved: ok, started: st.ok }); other('Eve', 'quit'); await sleep(1500);
    say('Eve, started anew', { connected: (await until(() => { const x = other('Eve', 'status'); return x.connected && x; }, 40_000))?.connected }); say('Ann beside her, started anew', await anew('Ann')); say('addresses here', rows()); other('Eve', 'quit');
    say('the Souls here', soul('list').souls?.map((x) => x.name));
  }
  for (const n of ['Ann', 'Ben', 'Cay', 'Dia']) soul(n, 'quit');
} catch (e) { check('the try', false, String(e?.stack ?? e).slice(0, 1500)); }
for (const w of [a, b]) w.p.kill('SIGTERM');
for (const w of [a, b]) for (const t = Date.now(); w.p.exitCode === null && w.p.signalCode === null && Date.now() - t < 40_000;) await sleep(200);
process.exit(wrong ? 1 : 0);
