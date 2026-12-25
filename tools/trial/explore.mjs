// A trial, never merged (soulsimulation/soulsimulation#9535): what the world answers where three scenes go wrong.
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeHome, startWorld } from '../scenes/world.mjs';
const cut = (v, n = 1100) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > n ? `${s.slice(0, n)} …(${s.length})` : s; };
const T0 = Date.now(), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const world = await startWorld({ engine: process.env.SOULS_CHECKOUT, log: console.log });
let h, code = 0;
try {
  const d = await world.god('describe'), ground = (d.nodes ?? d.things ?? []).find((n) => /:ground/.test(n.kind))?.id;
  const put = async (kind, at, title, inside = ground) => { const r = await world.god('place', kind, '--in', inside, '--at', at, '--title', title); console.log(`place ${title}: ${cut(r, 260)}`); return r.names?.['1'] ?? r.id; };
  const t = {};
  t.table = await put('eden:table', '-10,0,-4', 'supper table');
  t.c1 = await put('eden:chair', '-10.4,0,-5', 'chair one'); t.c2 = await put('eden:chair', '-9.6,0,-5', 'chair two'); t.far = await put('eden:chair', '-16,0,2', 'garden chair');
  t.counter = await put('eden:counter', '-13,0,-6', 'kitchen counter'); t.loaf = await put('eden:loaf', '0.3,0.9,0', 'fresh loaf', t.counter);
  for (const x of [-7.6, -4.6, -1.6 - 0.8, 2.4, 4.6, 7.6]) await put('eden:hedge', `${x + 12},0,-12`, 'hedge');
  t.gate = await put('eden:garden_gate', '12,0,-12', 'garden gate'); t.bench = await put('eden:bench', '12,0,-7', 'garden bench');
  t.stage = await put('eden:stage_floor', '0,0,10', 'stage'); t.mic = await put('eden:microphone', '0,0,10', 'microphone'); t.guitar = await put('eden:guitar', '9,0,14', 'guitar');
  t.s1 = await put('eden:chair', '-0.6,0,13.5', 'seat one');
  const cast = join(tmpdir(), 'cast.json');
  writeFileSync(cast, JSON.stringify({ format: 'souls-cast/1', story: 'Three neighbours.', souls: ['Bo', 'Cass', 'Dov'].map((name) => ({ name, character: `${name} likes to help.`, look: 'casual' })) }));
  h = await makeHome(world, cast);
  const c = async (...words) => { const s = Date.now(), r = await h.souls(words, { ms: 180_000 }), a = r.lines.at(-1); console.log(`\n${Math.round((s - T0) / 1000)}s $ ${words.join(' ')} [${Date.now() - s} ms, exit ${r.code}]\n${cut(a ?? r.out + r.err)}`); return a ?? {}; };
  // the supper
  await c('Bo', 'look'); await c('Bo', 'act', `pick_up:${t.loaf}`, '--wait'); await c('Bo', 'act', `walk:${t.table}`, '--wait'); await c('Bo', 'set-down', t.loaf, 'next_to', t.table, '--wait'); await c('Bo', 'help', 'acts');
  await c('Bo', 'act', `sit:${t.c1}`, '--wait'); await c('Cass', 'act', `sit:${t.c2}`, '--wait'); await c('Dov', 'act', `sit:${t.c1}`, `sit:${t.c2}`, '--wait'); await c('Dov', 'find', 'a free chair near the supper table');
  await c('Cass', 'act', `pick_up:${t.far}`, '--wait'); await c('Cass', 'act', `walk:${t.table}`, '--wait'); await c('Cass', 'set-down', t.far, 'next_to', t.table, '--wait'); await c('Cass', 'set-down', t.far, 'here', '--wait'); await c('Dov', 'act', `sit:${t.far}`, '--wait');
  await c('Dov', 'say', 'Sorry I am late!'); await c('Dov', 'act', 'rise', '--wait');
  // the gate
  await c('Dov', 'inspect', t.gate); await c('Dov', 'can', 'walk:12,-16'); await c('Dov', 'act', 'walk:12,-16', '--wait'); await c('Dov', 'act', 'walk:12,-9', '--wait');
  await c('Bo', 'carry', 'grip', t.bench, 'front'); await c('Cass', 'carry', 'grip', t.bench, 'back'); const o = await c('Bo', 'carry', 'offer', 'Cass'); const crew = o.crew?.id ?? o.crew; await c('Cass', 'carry', 'accept', 'Bo');
  await c('Bo', 'carry', 'list'); await c('Bo', 'carry', 'lift', String(crew), t.bench); await sleep(3000);
  await c('Bo', 'carry', 'to', String(crew), '12,-16'); await sleep(12_000); await c('Bo', 'carry', 'list'); await c('Bo', 'look');
  await c('Dov', 'act', `open:${t.gate}`, '--wait'); await c('Dov', 'act', 'walk:15,-9', '--wait'); await c('Bo', 'carry', 'to', String(crew), '12,-16'); await sleep(15_000); await c('Bo', 'carry', 'list'); await c('Bo', 'carry', 'set-down', String(crew)); await sleep(2000);
  await c('Bo', 'look', t.bench); await c('Bo', 'carry', 'leave', String(crew)); await c('Cass', 'carry', 'leave', String(crew));
  // the performance
  await c('Bo', 'look', t.stage); await c('Bo', 'find', 'a guitar'); await c('Bo', 'act', `take:${t.guitar}`, '--wait'); await c('Bo', 'act', `walk:${t.stage}`, '--wait'); await c('Bo', 'act', `play_happy:${t.guitar}`, '--wait');
  await c('Cass', 'act', `sing_happy:${t.mic}`, '--wait'); await c('Dov', 'act', `sit:${t.s1}`, '--wait'); await c('Dov', 'act', 'clap', '--wait'); await c('Dov', 'find', 'applause'); await c('Bo', 'act', 'bow', '--wait'); await c('Dov', 'look');
} catch (e) { console.log(e.stack); code = 1; } finally { await h?.stop().catch(() => {}); await world.stop(); }
process.exit(code);
