// Trial, never merged: can two carriers with a bench pass the open gate, and if not, what stops them?
import { join } from 'node:path';
import { makeHome, startWorld } from '../scenes/world.mjs';
const S = join(import.meta.dirname, '../scenes'), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), cut = (v, n = 900) => JSON.stringify(v).slice(0, n);
const world = await startWorld({ engine: process.env.SOULS_CHECKOUT, log: console.log });
const set = await world.god('scene', 'place', join(S, 'blocked-door.setting.json'), '--at', '0,-14');
const id = (k) => String(set.names[k]), gate = id(1), blanket = id(11), bench = id(13);
const h = await makeHome(world, join(S, 'blocked-door.cast.json'));
const cmd = async (...w) => { const r = await h.souls(w, { ms: 90_000 }); const a = r.lines.at(-1) ?? { ok: false, raw: (r.out + r.err).slice(-300) }; console.log(`${w.join(' ')}\n   ${a.ok === false ? 'REFUSED ' : ''}${cut(a.ok === false ? { code: a.code, detail: a.detail } : a, 500)}`); return a; };
const see = async (what, i) => { const d = await world.god('describe', i); console.log(`SEE ${what}: ${cut(d, 900)}`); return d; };
const reach = async (who, what, aside) => { for (let k = 0; k < 4; k++) { const a = await cmd(who, 'act', what, '--wait'); if (a.ok !== false) return true; const at = /stand at \((-?\d+), (-?\d+)\) mm/.exec(JSON.stringify(a)); await cmd(who, 'act', `walk:${at ? `${at[1] / 1000},${at[2] / 1000}` : aside}`, '--wait'); } return false; };
await see('gate shut', gate);
await cmd('Dov', 'act', `walk:${blanket}`, '--wait');
await reach('Dov', `open:${gate}`, id(2));
await see('gate after open', gate);
await cmd('Dov', 'act', `walk:${blanket}`, '--wait');
await cmd('Dov', 'act', 'walk:-3.5,-9', '--wait');
await cmd('Bo', 'carry', 'grip', bench, 'front'); await cmd('Bo', 'carry', 'offer', 'Cass');
await cmd('Cass', 'carry', 'grip', bench, 'back');
for (let k = 0; k < 10; k++) { if ((await cmd('Cass', 'carry', 'accept', 'Bo')).ok !== false) break; await sleep(1500); }
let crew = null;
for (let k = 0; k < 10 && (crew?.with?.length ?? 0) < 2; k++) { await sleep(1000); crew = (await cmd('Bo', 'carry', 'list')).crews?.[0]; }
await cmd('Bo', 'carry', 'lift', crew.id, bench);
const go = async (label, to) => { const a = await cmd('Bo', 'carry', 'to', crew.id, to); await sleep(12_000); const d = await world.god('describe'); const n = (i) => d.nodes?.find((x) => String(x.id) === String(i)); console.log(`TRY ${label} -> ${to}: ${a.ok === false ? a.code : 'accepted'}; bench ${cut(n(bench), 300)}`); return a.ok !== false; };
await go('gate open, straight in front', '0,-12');
await go('gate open', blanket);
await go('gate open, a point just inside', '0,-15.5');
await go('gate open, a point far inside', '0,-18');
console.log('gone:', cut(await world.god('remove', gate)));
await go('no gate, 1.6 m between the hedges', blanket);
await go('no gate, far inside', '0,-18');
await go('back out', '0,-9');
console.log('gone:', cut(await world.god('remove', id(2))));
await go('no gate, no left hedge', blanket);
await h.stop(); await world.stop(); process.exit(0);
