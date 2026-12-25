// Trial, never merged (soulsimulation/soulsimulation#9535): what a carrier's own commands answer when its load is stopped.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expandScene } from '../../src/creator/scenes.mjs';
import { SPOT } from '../scenes/scripted.mjs';
import { makeHome, startWorld } from '../scenes/world.mjs';
const [engine, out, without] = process.argv.slice(2), here = join(import.meta.dirname, '../scenes'), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const world = await startWorld({ engine, port: 7400, log: console.log });
const s = JSON.parse(readFileSync(join(here, 'blocked-door.setting.json'), 'utf8')); if (without) s.ops = s.ops.filter((o) => o.name !== without);
writeFileSync(join(out, 'setting.json'), JSON.stringify(s)); expandScene(s);
console.log('placed', (await world.god('scene', 'place', join(out, 'setting.json'), '--at', SPOT.join())).ok);
const h = await makeHome(world, join(here, 'blocked-door.cast.json'));
const cmd = async (name, ...w) => { const r = await h.souls([name, ...w], { ms: 150_000 }), a = r.lines.at(-1); console.log(`## ${name} ${w.join(' ')}\n${JSON.stringify(a ?? (r.out + r.err)).slice(0, 7000)}`); return a ?? {}; };
const id = async (who, w) => (await cmd(who, 'find', w)).found?.[0]?.id;
const bench = await id('Bo', 'garden bench');
await cmd('Bo', 'look'); await cmd('Bo', 'find', 'hedge'); await cmd('Bo', 'find', 'sawhorse');
for (const w of ['bench', 'hedge', 'sawhorse']) { const x = await id('Bo', w); if (x) await cmd('Bo', 'inspect', x); }
await cmd('Bo', 'query', JSON.stringify([{ kind: 'eden:hedge', near: 'me' }, { kind: 'eden:sawhorse', near: 'me' }]));
await cmd('Bo', 'help', 'moving'); await cmd('Bo', 'inspect', 'me');
await cmd('Bo', 'carry', 'grip', bench, 'front'); await cmd('Bo', 'carry', 'offer', 'Cass'); await cmd('Cass', 'carry', 'grip', bench, 'back');
for (let k = 0; k < 20; k++) { if ((await cmd('Cass', 'carry', 'accept', 'Bo')).ok) break; await sleep(1000); }
await sleep(3000);
const crew = (await cmd('Bo', 'carry', 'list')).crews?.[0];
await cmd('Bo', 'carry', 'lift', crew.id, bench);
const at = (m) => `${SPOT[0]},${SPOT[1] + m}`;
await cmd('Bo', 'carry', 'to', crew.id, at(3.5), '--wait'); await cmd('Bo', 'carry', 'to', crew.id, at(-2.6), '--wait');
await cmd('Bo', 'carry', 'list'); await cmd('Bo', 'look'); await cmd('Bo', 'inspect', 'me'); await cmd('Bo', 'events'); await cmd('Cass', 'look'); await cmd('Dov', 'look');
const g = await world.god('describe'); console.log('## world', JSON.stringify((g.nodes ?? []).filter((n) => /body|bench|sawhorse|carry/.test(n.kind))).slice(0, 5000));
await cmd('Bo', 'carry', 'set-down', crew.id); await cmd('Cass', 'carry', 'list'); await cmd('Cass', 'carry', 'leave', crew.id);
await h.stop(); await world.stop(); process.exit(0);
