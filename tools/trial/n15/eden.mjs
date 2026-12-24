// A trial, not for main: Eden 2026 as today's repository makes it, once with the world's own map (as soul.game's Eden is
// imported) and once without; one made-up Soul asks for a cup in the cafe, and for a bicycle.
//   node eden.mjs map|nomap     run from the engine's checkout
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cut, log, sleep } from './world.mjs';

const souls = resolve(process.env.SOULS_CHECKOUT), arm = process.argv[2], dir = join(process.env.RUNNER_TEMP, `eden-${arm}`);
const from = (f) => import(pathToFileURL(join(souls, 'tools/playtest/arena/new-engine', f)).href);
const W = await from('world.mjs'), { pairSeat } = await from('seat.mjs');
mkdirSync(dir, { recursive: true });
const template = 'worlds/templates/eden-2026.json', facts = W.exportFacts(template, join(dir, 'facts.json'), arm === 'map' ? W.mapFor(template, souls) : null, { checkout: souls });
log(`facts written (${arm})`);
const world = await W.startWorld({ template, facts, dir: join(dir, 'w'), checkout: souls });
log(`world up: ${cut(Object.keys(world))}`);
let s = null, code = 0;
try {
  mkdirSync(join(dir, 'seats/ada2/.souls'), { recursive: true }); writeFileSync(join(dir, 'seats/ada2/.souls/this-home-only'), '');
  s = await pairSeat({ world, dir: join(dir, 'seats'), label: 'ada2', name: 'Mira', pkg: process.env.V2_REPLICA_PKG });
  const c = async (...w) => { const t = Date.now(), a = await s.cli(...w); log(`Mira $ ${w.join(' ')} [${Math.round((Date.now() - t) / 100) / 10}s] ${cut(a, 1800)}`); return a; };
  await c('profile', 'name', 'Mira'); log(`joined ${cut(await s.join())}`); await c('look');
  const done = async (...w) => { let a = await c(...w, '--wait'); for (let n = 0; n < 50 && a.stillRunning; n++) { await sleep(3000); const x = await s.cli('receipt', String(a.sequence)), one = x.receipt ?? x.receipts?.[0] ?? x; if (one.going === false || (one.answers ?? []).some((y) => y.answer === 'receipt')) { log(`END ${cut(one, 900)}`); break; } } return a; };
  const cup = (await c('find', 'a cup')).found; const inCafe = (await c('find', 'a cup in the cafe')).found;
  await c('find', 'cup of coffee'); await c('find', 'a coffee'); await c('look');
  for (const x of [...(cup ?? []).slice(0, 2), ...(inCafe ?? []).slice(0, 3)].filter((x, k, all) => all.findIndex((y) => y.id === x.id) === k)) {
    await c('inspect', x.id);
    await done('act', `take:${x.id}`);
    const l = await c('look'); const held = Array.isArray(l.holding) ? l.holding[0]?.id : null;
    if (held) { await done('act', `sip:${held}`); await done('set-down', held, 'next_to', x.parent ?? x.id); await c('look'); }
  }
  await c('act', 'take a cup', '--wait'); await c('look');
  const bike = (await c('find', 'a bicycle')).found?.[0]?.id;
  if (bike) { await c('inspect', bike); await done('act', `ride:${bike}`); await c('look'); await c('inspect', bike); await done('act', 'rise'); }
} catch (e) { console.log(e.stack); code = 1; } finally { await s?.stop?.().catch(() => {}); await W.stopWorld(world).catch((e) => log(e.message)); }
process.exit(code);
