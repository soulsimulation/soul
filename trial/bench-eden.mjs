// Trial only (soulsimulation/soulsimulation#9634): what the ground's heights add to an edit of 256 things on Eden.
// node bench-eden.mjs <facts.json> <name>=<client folder> ...   The same world, a fresh daemon for each client.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { pair, world } from '../tools/creator-eval/eval.mjs';

const [facts, ...trees] = process.argv.slice(2), arms = trees.map((t) => { const [n, d] = t.split('='); return [n, resolve(d)]; });
const kinds = join(arms[0][1], 'kit/share/content/kinds'), dir = mkdtempSync(join(tmpdir(), 'eb-')), home0 = join(dir, 'h');
mkdirSync(home0);
const env = { PATH: process.env.PATH, HOME: home0, BRAIN_MODE: 'fake' };
const creator = `${randomBytes(16).toString('hex')}-1`, id = `c_${creator}`;
const w = await world(dir, facts, creator);

const med = (v) => { const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const row = (arm, what, v) => console.log(`| ${arm} | ${what} | ${med(v).toFixed(1)} | ${Math.min(...v).toFixed(1)} | ${Math.max(...v).toFixed(1)} | ${v.length} |`);
let spotsAt = null;
const daemons = [];
try {
  console.log('| client | request | median ms | least | most | n |\n|---|---|---|---|---|---|');
  for (const [arm, tree] of arms) {
    const home = join(dir, arm, '.souls');
    mkdirSync(join(home, 'kinds'), { recursive: true });
    const paired = await pair(home, w, `creator-${creator}`, 'creator');
    if (!paired.ok) throw new Error(`pairing refused: ${paired.code}`);
    await new Promise((r) => setTimeout(r, 2500)); // the gateway reads the directory's tokens again every two seconds
    copyFileSync(w.kinds, join(home, 'kinds', 'local.kinds'));
    for (const d of readdirSync(kinds, { withFileTypes: true })) if (d.isDirectory()) for (const f of readdirSync(join(kinds, d.name))) if (f.endsWith('.json')) cpSync(join(kinds, d.name, f), join(home, 'kinds', `${d.name}-${f}`));
    const { request } = await import(pathToFileURL(join(tree, 'src/daemon/client.mjs')));
    const { runtimeOf } = await import(pathToFileURL(join(tree, 'src/home/home.mjs')));
    const rt = runtimeOf(home, id), ask = (q) => request(rt.socket, q, 120_000);
    const cli = (...args) => { const r = spawnSync(process.execPath, [join(tree, 'src/creator/souls-god.mjs'), ...args], { env: { ...env, SOULS_HOME: home }, encoding: 'utf8', maxBuffer: 1 << 28 }); try { return JSON.parse(r.stdout.trim().split('\n').at(-1)); } catch { throw new Error(`${args.join(' ')}: ${r.stdout.slice(-300)} ${r.stderr.slice(-600)}`); } };
    cli('status');
    daemons.push(ask);
    for (let k = 0; ; k++) { const s = await ask({ op: 'status' }); if (s.connected && !s.syncing) break; if (k > 600) throw new Error('no sync'); await new Promise((r) => setTimeout(r, 200)); }
    const d = await ask({ op: 'describe' }), ground = d.nodes.find((n) => /:ground$/.test(String(n.kind).split('@')[0])).id;
    const grid = ([x, z], y, more = {}) => Array.from({ length: 256 }, (_, i) => ({ op: 'place', name: i + 1, kind: 'eden:cup', in: ground, at: [Math.round((x + (i % 16) * 0.5) * 1000), y, Math.round((z + Math.floor(i / 16) * 0.5) * 1000)], ...more }));
    if (!spotsAt) {
      console.log(`Eden: ${d.nodes.length} nodes`);
      for (let k = 0; k < 400 && !spotsAt; k++) { const p = [((k * 37) % 240) - 120, ((k * 53) % 240) - 120], v = await ask({ op: 'edit', check: true, ops: grid(p, 0, { on_ground: true }) }); if (v.ok) spotsAt = p; else if (k < 3 || k === 399) console.log(k, v.code, v.detail); }
      if (!spotsAt) throw new Error('no free grid');
      console.log(`the grid at ${spotsAt}`);
    }
    const flat = grid(spotsAt, 0, { on_ground: true });
    const time = async (q, n, after) => { const v = []; for (let k = 0; k < n + 1; k++) { const t = performance.now(), a = await ask(q); const ms = performance.now() - t; if (!a.ok) throw new Error(JSON.stringify(a).slice(0, 400)); if (k) v.push(ms); if (after) await after(a); } return v; };
    // the ground's height there, from what one real edit made: the same 256 given in full are the arm with no look-up
    const first = await ask({ op: 'edit', ops: flat });
    if (!first.ok) throw new Error(JSON.stringify(first).slice(0, 400));
    await new Promise((r) => setTimeout(r, 1500));
    const now = new Map((await ask({ op: 'describe' })).nodes.map((n) => [n.id, n]));
    const full = flat.map(({ on_ground: _, ...o }) => ({ ...o, at: now.get(first.names[o.name]).at }));
    console.log(`${arm}: heights from ${Math.min(...full.map((o) => o.at[1]))} to ${Math.max(...full.map((o) => o.at[1]))} mm`);
    const moves = (more, dx = 0) => full.map((o) => ({ op: 'move', node: first.names[o.name], at: [o.at[0] + dx, o.at[1], o.at[2]], ...more }));
    row(arm, 'check: 256 moves, x,y,z, a turn given', await time({ op: 'check', ops: moves({ yaw: 0 }) }, 15));
    row(arm, 'check: 256 moves, x,y,z, no turn', await time({ op: 'check', ops: moves({}) }, 15));
    row(arm, 'edit: 256 moves, x,y,z, no turn', await time({ op: 'edit', ops: moves({}) }, 7));
    const undo = async () => { const u = await ask({ op: 'undo' }); if (!u.ok) throw new Error(JSON.stringify(u).slice(0, 300)); };
    for (let k = 0; k < 9; k++) await undo();
    await new Promise((r) => setTimeout(r, 1500));
    row(arm, 'check: 256 places, x,y,z', await time({ op: 'check', ops: full }, 15));
    row(arm, 'check: 256 places, x,z', await time({ op: 'check', ops: flat }, 15));
    row(arm, 'check: 256 places, all 3 m under', await time({ op: 'check', ops: full.map((o) => ({ ...o, at: [o.at[0], o.at[1] - 3000, o.at[2]] })) }, 9));
    row(arm, 'edit: 256 places, x,y,z', await time({ op: 'edit', ops: full }, 7, undo));
    row(arm, 'edit: 256 places, x,z', await time({ op: 'edit', ops: flat }, 7, undo));
    await ask({ op: 'stop' }).catch(() => {});
    daemons.pop();
  }
} finally {
  for (const ask of daemons) await ask({ op: 'stop' }).catch(() => {});
  await w.stop();
}
process.exit(0);
