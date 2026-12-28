import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../../src/daemon/client.mjs';
import { runtimeOf } from '../../src/home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(v2, 'src/cli/souls.mjs');
const GOD = join(v2, 'src/creator/souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-ways-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take);
    p.stderr.on('data', take);
    p.on('exit', (c) => (ready ? fail(new Error(`${path} ended (${c}): ${out.slice(-2000)}`)) : ok({ code: c, out })));
  });
}
async function waitFor(f, ms = 30_000) {
  for (const until = Date.now() + ms; ;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > until) throw new Error('timed out');
    await sleep(50);
  }
}
const cli = (path, home, args) => {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1);
  if (process.env.LOUD) console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 600)}`);
  return JSON.parse(last);
};
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: `Wren ${name}`, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  return home;
}

let soulHome, godHome;
async function start() {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  writeFileSync(join(entries, 'body-humanoid.json'), readFileSync(resolve(v2, 'kit/share/content/kinds/body/humanoid.json')));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const soulToken = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[0];
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`,
    '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gatewayUrl = `ws://${m[1]}/v2/ws`;
  const soulId = `s_${soulToken.split('.')[0].slice('soul-'.length)}`;
  soulHome = homeFor('soul', soulId, soulToken, gatewayUrl);
  godHome = homeFor('god', `c_${creator}`, godToken, gatewayUrl);
  daemons.push(runtimeOf(soulHome, soulId), runtimeOf(godHome, `c_${creator}`));
  cli(SOULS, soulHome, ['status']);
  cli(GOD, godHome, ['status']);
  await waitFor(async () => { const s = await request(daemons[0].socket, { op: 'status' }); return s.connected && !s.syncing; });
  await waitFor(async () => (await request(daemons[1].socket, { op: 'status' })).connected);
}

async function stop() {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
}


// Trial, never merged: things as creators left them, and again with what the client's own answer advises, in a real local
// world: defined, placed, offered to a scripted Soul, used by it. Red by itself when one of the wanted lines does not hold.
const said = (o) => console.log(JSON.stringify(o).replaceAll(dir, '<folder>').replaceAll(v2, '<repository>').replaceAll(tmpdir(), '<temp>'));
const record = (n) => JSON.parse(readFileSync(join(here, 'records', `${n}.json`), 'utf8'));
const god = (...w) => cli(GOD, godHome, w), soul = (...w) => cli(SOULS, soulHome, w);
const code = (a) => (a?.ok === true || (a?.phase ?? a?.final ?? a?.result) === 'done' ? 'ok' : `${a?.code ?? a?.receipt?.reason ?? a?.reason ?? a?.phase ?? 'no'}: ${String(a?.detail ?? a?.message ?? a?.say ?? '').slice(0, 240)}`);
let ground, body, n = 0, bad = 0;
const at = (id) => god('describe', id).at;
function put(r) {
  const [w, , d] = r.geometry.bounds_mm.map((v) => v / 1000), spot = god('free', `${Math.ceil(w + 4)}x${Math.ceil(d + 6)}`, '--near', '0,0'), f = spot.at ?? spot.spot, first = Array.isArray(f) && f.length > 1 ? [f[0], f.at(-1)] : [0, 0];
  let a;
  for (const p of [first, [12, 6], [-20, 10], [10, -20], [-20, -20]]) {
    a = god('place', r.kind, '--in', ground, '--at', p.join(','));
    if (a.ok) return { id: Object.values(a.names)[0] };
    const free = /free spot: \((-?[\d.]+), -?[\d.]+, (-?[\d.]+)\)/.exec(a.detail ?? '');
    if (free) { a = god('place', r.kind, '--in', ground, '--at', `${free[1]},${free[2]}`); if (a.ok) return { id: Object.values(a.names)[0] }; }
  }
  return { why: code(a) };
}
async function use(name, r, want) {
  r = { ...structuredClone(r), kind: `trial:t${n += 1}` };
  const row = { name, told: null, defined: null, placed: null, offered: null, used: null }, define = () => { const f = join(dir, `t${n}.json`); writeFileSync(f, JSON.stringify(r)); return god('define', f); };
  let d = define();
  if (d.code === 'kind.not-drawn') { // refused for how it is drawn: tried on with a plain box for its looks, all else as it was
    row.refused = code(d);
    const [w, h, dp] = r.geometry.bounds_mm;
    r = { ...r, looks: { shape: { palette: { wood: '#8a6a45' }, shapes: [{ kind: 'box', at: [0, h / 2, 0], size: [w, h, dp], tint: 'wood' }] } } }; d = define();
  }
  row.defined = code(d); row.told = d.use ?? null;
  const p = d.ok ? put(r) : { why: 'not defined' }; row.placed = p.id ? 'ok' : p.why;
  if (p.id) {
    let told; // the Soul's own copy of the thing and its kind comes a moment later
    const read = () => { told = soul('object', p.id); return told.ok && !/entry is not on this machine/.test(told.note ?? ''); };
    await waitFor(read, 15_000).catch(() => { row.late = told; });
    const spot = at(p.id); row.offered = [...new Set([...JSON.stringify(told).matchAll(/"(?:act|usage|climb)":"([^"]+)"/g)].map((m) => m[1].replaceAll(p.id, '<id>')))].slice(0, 6);
    const climb = (told.offers ?? []).find((o) => /^climb to (deck|top) of /.test(o.name)) ?? (told.places?.[0] && !told.ways_up && { place: told.places[0].id }), declared = r.geometry.floors?.length, forms = Object.entries(r.forms ?? {}).filter(([, f]) => f.who !== 'world').map(([k]) => k).reverse();
    row.used = [];
    row.climb = climb?.name ? 'offered' : climb ? 'named as a place' : declared ? 'not offered' : 'no floor'; if (told.ways_up) row.ways_up = told.ways_up.map((w) => w.name);
    if (climb) {
      const up = soul('act', climb.place, '--wait'); await sleep(500);
      const b = god('describe', body), h = b.in?.some((x) => x.id === p.id) ? b.at[1] : b.at[1] - spot[1], top = r.geometry.floors[0].top_mm / 1000; row.up = Math.abs(h - top) < 0.05; row.used.push(`go up: ${code(up)}; stands ${h.toFixed(2)} m up of ${top}, ${b.in?.some((x) => x.id === p.id) ? 'on it' : 'beside it'}`);
      if (row.up) { const down = soul('walk', `${spot[0].toFixed(1)},${(spot.at(-1) + r.geometry.bounds_mm[2] / 2000 + 3).toFixed(1)}`, '--wait'); row.down = code(down); }
    }
    for (const f of forms) {
      let a = soul('act', `${f}:${p.id}`, '--wait'); const wait = /wait (\d+) s/.exec(code(a));
      if (wait) { row.waited = [...(row.waited ?? []), `${f}: ${wait[1]} s`]; await sleep((Number(wait[1]) + 1) * 1000); a = soul('act', `${f}:${p.id}`, '--wait'); }
      row.used.push(`${f}: ${code(a)}`);
    }
    if (forms.length) { const away = soul('walk', `${(spot[0] + r.geometry.bounds_mm[0] / 2000 + 3).toFixed(1)},${spot.at(-1).toFixed(1)}`, '--wait'); row.away = code(away); }
    if (!row.used.length) row.used = 'nothing there to use';
    row.removed = code(god('remove', p.id));
  }
  row.as_wanted = want(row); if (!row.as_wanted) bad = 1; said(row); return row;
}
const nothing = (r) => r.used === 'nothing there to use', upThere = (r) => r.up === true, allDone = (r) => Array.isArray(r.used) && r.used.every((u) => / ok$/.test(u)) && r.away === 'ok';
const advised = (r, row) => { const t = row.told?.up; if (!t) return null; const i = t.search(/"(floors|ladders)":/); return { ...r, geometry: { ...r.geometry, ...JSON.parse(`{${t.slice(i)}}`) } }; };
try {
  await start();
  ground = god('describe').nodes.find((m) => /:ground(@|$)/.test(m.kind)).id; soul('act', 'life:join');
  body = await waitFor(() => { const b = soul('status').body; return typeof b === 'string' ? b : b?.id; }, 20_000);
  // Which low floors a body steps onto with no way up of their own. The rule checked: a top up to two steps of 220 mm gets
  // a tread at half its height (sim ground/scene.rs, treads_of), and the ground joins a step only when it is less than
  // 220 mm up (sim ground/mod.rs, meets): so every top under 440 mm is stepped onto, and 440 itself is not.
  const step = (mm, box, size = 4000) => ({ format: 'souls-entry/1', owner: 'thing', kind: `trial:s${mm}${box ? 'b' : 'n'}`, text: { card: 'A step.' }, geometry: { bounds_mm: [size, mm, size], solids_mm: box ? [[0, 0, size / 2, size / 2, 0, 0, mm]] : [[0, 0, 50, 50, 0, 0, 50]], floors: [{ top_mm: mm, size_mm: [size, size], at_mm: [0, 0] }] },
    looks: { shape: { palette: { wood: '#8a6a45' }, shapes: [{ kind: 'box', at: [0, mm / 2, 0], size: [size, mm, size], tint: 'wood' }] } } });
  for (const mm of [300, 340, 380, 420, 439, 440, 460]) for (const box of [true, false]) {
    const r = step(mm, box), f = join(dir, `s${mm}${box}.json`), row = { mm, block: box, rule: mm < 440 ? 'up' : 'refused', tries: [] }; writeFileSync(f, JSON.stringify(r));
    row.defined = code(god('define', f)); const p = put(r); row.placed = p.id ? 'ok' : p.why;
    if (p.id) {
      const spot = at(p.id); let told; await waitFor(() => { told = soul('object', p.id); return told.places?.length; }, 15_000).catch(() => {});
      for (let k = 0; k < 2 && told?.places?.length; k++) {
        const up = soul('act', told.places[0].id, '--wait'); await sleep(400);
        const b = god('describe', body), on = b.in?.some((x) => x.id === p.id), h = b.at[1]; let down = null, off = null;
        if (on) { down = code(soul('walk', `${spot[0].toFixed(1)},${(spot.at(-1) + 5).toFixed(1)}`, '--wait')); await sleep(400); const c = god('describe', body); off = !c.in?.some((x) => x.id === p.id); }
        row.tries.push({ up: code(up).slice(0, 90), on, h_m: on ? h : 0, down, off });
      }
      row.removed = code(god('remove', p.id));
    }
    const good = (x) => (mm < 440 ? x.on && Math.abs(x.h_m - mm / 1000) < 0.005 && x.down === 'ok' && x.off : !x.on);
    row.as_wanted = row.tries.length === 2 && row.tries.every(good); if (!row.as_wanted) bad = 1; said(row);
  }
} catch (e) { bad = 1; said({ failed: String(e.stack ?? e).slice(0, 1500) }); } finally { await stop().catch(() => {}); }
said({ end: bad ? 'red' : 'green' }); process.exit(bad);
