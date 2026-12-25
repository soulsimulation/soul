// Trial, never merged: can two carriers with a bench pass the open gate, and if not, what stops them?
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeHome, startWorld } from '../scenes/world.mjs';
const S = join(import.meta.dirname, '../scenes'), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), cut = (v, n = 900) => JSON.stringify(v).slice(0, n);
const world = await startWorld({ engine: process.env.SOULS_CHECKOUT, log: console.log });
const which = process.argv[2], setting = JSON.parse(readFileSync(join(S, 'blocked-door.setting.json'), 'utf8')), at = (name) => setting.ops.find((o) => o.name === name);
if (which === 'field') at('gate').kind = 'eden:field_gate';
if (which.startsWith('horse')) { Object.assign(at('gate'), { kind: 'eden:sawhorse', title: 'Sawhorse' }); for (const o of setting.ops) { if (/hedge-(front|back)-(left|right)/.test(o.name)) o.at[0] = Math.sign(o.at[0]) * 2.85; if (/hedge-(left|right)-/.test(o.name)) o.at[0] = Math.sign(o.at[0]) * 4.8; } setting.footprint_m = [11, 15]; }
if (which === 'horse-yaw' || which === 'horse-wide') at('bench').yaw = 1.5708;
if (which === 'horse-wide') { for (const o of setting.ops) if (/hedge-front/.test(o.name)) o.at[0] = Math.sign(o.at[0]) * 3.1; }
const file = join(tmpdir(), 'setting.json'); writeFileSync(file, JSON.stringify(setting));
const set = await world.god('scene', 'place', file, '--at', '0,-14');
console.log(cut(set, 400));
const id = (k) => String(set.names[k]), gate = id(1), blanket = '0,-16.6', bench = id(12);
const h = await makeHome(world, join(S, 'blocked-door.cast.json'));
const cmd = async (...w) => { const r = await h.souls(w, { ms: 90_000 }); const a = r.lines.at(-1) ?? { ok: false, raw: (r.out + r.err).slice(-300) }; console.log(`${w.join(' ')}\n   ${a.ok === false ? 'REFUSED ' : ''}${cut(a.ok === false ? { code: a.code, detail: a.detail } : a, 500)}`); return a; };
const see = async (what, i) => { const d = await world.god('describe', i); console.log(`SEE ${what}: ${cut(d, 900)}`); return d; };
const reach = async (who, what, aside) => { for (let k = 0; k < 4; k++) { const a = await cmd(who, 'act', what, '--wait'); if (a.ok !== false) return true; const at = /stand at \((-?\d+), (-?\d+)\) mm/.exec(JSON.stringify(a)); await cmd(who, 'act', `walk:${at ? `${at[1] / 1000},${at[2] / 1000}` : aside}`, '--wait'); } return false; };
await cmd('Bo', 'carry', 'grip', bench, 'front'); await cmd('Bo', 'carry', 'offer', 'Cass');
await cmd('Cass', 'carry', 'grip', bench, 'back');
for (let k = 0; k < 10; k++) { if ((await cmd('Cass', 'carry', 'accept', 'Bo')).ok !== false) break; await sleep(1500); }
let crew = null;
for (let k = 0; k < 10 && (crew?.with?.length ?? 0) < 2; k++) { await sleep(1000); crew = (await cmd('Bo', 'carry', 'list')).crews?.[0]; }
await cmd('Bo', 'carry', 'lift', crew.id, bench);
const go = async (label, to) => {
  const seen = async () => { const ns = (await world.god('describe')).nodes ?? []; console.log('WHERE', cut(ns.filter((n) => /^souls:body|crew|activity|carry/.test(`${n.kind} ${n.name}`)).map((n) => [n.kind, n.name, n.at, String(n.parent).slice(-3)]), 900)); };
  setTimeout(() => void seen().catch(() => {}), 11_000); const a = await cmd('Bo', 'carry', 'to', crew.id, to); await sleep(12_000); const d = await world.god('describe'); const n = (i) => d.nodes?.find((x) => String(x.id) === String(i)); console.log(`TRY ${label} -> ${to}: ${a.ok === false ? a.code : 'accepted'}; bench ${cut(n(bench), 300)}`); return a.ok !== false; };
await go('shut', blanket);
await go('back, in line', '0,-7.5');
if (which.startsWith('horse')) {
  await reach('Dov', `pick_up:${gate}`, '-2.5,-12.4'); await cmd('Dov', 'act', 'walk:-3.5,-11', '--wait');
  if ((await cmd('Dov', 'set-down', gate, '--wait')).ok === false) await cmd('Dov', 'set-down', gate, 'next_to', id(2), '--wait');
  await cmd('Dov', 'act', 'walk:-5,-9', '--wait');
} else {
  await cmd('Dov', 'act', 'walk:0.715,-13.387', '--wait'); await reach('Dov', `open:${gate}`, id(3)); await cmd('Dov', 'act', 'walk:3,-12.5', '--wait');
}
await see('after Dov', gate);
if (which === 'horse-turn') { for (const deg of ['90']) { const a = await cmd('Bo', 'carry', 'turn', crew.id, deg); await sleep(9000); console.log('TURN', cut(a, 500)); } }
if (which !== 'horse') { await go('in line, before the way in', '0,-10.5'); await go('through', '0,-15.5'); }
await go('to the blanket', blanket);
await cmd('Bo', 'carry', 'list');
await cmd('Bo', 'carry', 'set-down', crew.id);
const d = await world.god('describe'); console.log('END', cut(d.nodes.find((x) => String(x.id) === bench), 300));
await cmd('Dov', 'act', `walk:${blanket}`, '--wait');
await h.stop(); await world.stop(); process.exit(0);
