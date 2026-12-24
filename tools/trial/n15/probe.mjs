// Is a rule on a calendar item sent at its moment when nothing else is asked of the client? Three Souls, two tables; then
// each client's whole log. (soulsimulation/soulsimulation#9535)
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { castOf, cut, furnish, log, makeHome, sleep, startWorld } from './world.mjs';
const world = await startWorld({ souls: resolve(process.env.SOULS_CHECKOUT), client: resolve(process.env.CLIENT_DIR) });
let h = null, code = 0;
try {
  const placed = await furnish(world), t1 = placed.meal1.names['1'], t2 = placed.meal2.names['1'];
  h = await makeHome(world, castOf(5));
  const c = async (...w) => { const r = await h.souls(w); log(`$ ${w.join(' ')} ${cut(r.lines.at(-1) ?? r.err, 900)}`); return r.lines.at(-1) ?? {}; };
  await c('Mira', 'calendar', 'add', 'Supper', '--place', t1, '--in', '2', '--for', '15');
  let item; while (!item) { await sleep(2000); item = ((await c('Mira', 'calendar')).items ?? [])[0]; }
  // Bo: a rule and nothing more. Cass: a rule, then sits down at the other table. Dov: the rule after a yes. Eli: said yes, no rule.
  await c('Bo', 'rule', 'add', `item ${item.id}`, 'act', `join_diner:${t1}`);
  await c('Cass', 'rule', 'add', `item ${item.id}`, 'act', `join_diner:${t1}`); await c('Cass', 'join', t2, 'diner');
  await c('Dov', 'calendar', 'interest', item.id); await c('Dov', 'rule', 'add', `item ${item.id}`, 'act', `join_diner:${t1}`);
  await c('Eli', 'calendar', 'interest', item.id);
  await c('Eli', 'calendar'); await c('Bo', 'rule');
  await c('Mira', 'join', t1, 'cook'); await c('Mira', 'act', `serve:${t1}`, '--wait');
  log('quiet from here'); await sleep(200_000);
  log(`table 1: ${cut((await world.god('describe', t1)).holds, 900)}`);
  for (const p of h.people) { await c(p.name, 'rule'); await c(p.name, 'look'); }
  await c('next', '--now'); await c('automation');
  await sleep(150_000); await c('next', '--now');
  for (const p of h.people) { const dir = join(h.home, 'souls', p.id, 'runtime'); console.log(`FILES ${p.name} ${readdirSync(dir).join(' ')}`); for (const f of readdirSync(dir).filter((f) => /\.log$/.test(f))) console.log(`LOG ${p.name} ${f}\n${readFileSync(join(dir, f), 'utf8').slice(-9000)}`); }
} catch (e) { console.log(e.stack); code = 1; } finally { await h?.stop().catch(() => {}); await world.stop(); }
process.exit(code);
