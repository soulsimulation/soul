// Two hosts post a notice in the same second, five times: which come up, and what each host hears of its own (soulsimulation/soulsimulation#9535).
import { resolve } from 'node:path';
import { castOf, cut, furnish, log, makeHome, sleep, startWorld } from './world.mjs';

const world = await startWorld({ souls: resolve(process.env.SOULS_CHECKOUT), client: resolve(process.env.CLIENT_DIR) });
let h = null, code = 0;
try {
  const placed = await furnish(world), id = (k) => placed[k].names['1'];
  h = await makeHome(world, castOf(2));
  const rounds = [];
  for (let n = 1; n <= 5; n++) {
    const title = (k) => `Supper ${n} of ${h.people[k].name}`;
    const said = await Promise.all(h.people.map((p, k) => h.souls([p.name, 'calendar', 'add', title(k), '--place', id(k ? 'meal2' : 'meal1'), '--in', '30', '--for', '5'])));
    said.forEach((r, k) => log(`ADD ${h.people[k].name} ${cut(r.lines.at(-1), 300)}`));
    await sleep(100_000);
    const list = JSON.stringify((await h.souls([h.people[0].name, 'calendar'])).lines.at(-1));
    const heard = [];
    for (const p of h.people) {
      const r = await h.souls([p.name, 'next', '--now']); heard.push(r.lines.filter((l) => l.kind && l.kind !== 'daemon').map((l) => l.try ?? l.what ?? l.kind).join(' | '));
      const e = await h.souls([p.name, 'events']); log(`EVENTS ${p.name} ${cut((e.lines.at(-1)?.events ?? e.lines).filter((x) => /calendar|refused|thing-reserved/.test(JSON.stringify(x))).slice(-4), 900)}`);
    }
    const row = { round: n, answered: said.map((r) => r.lines.at(-1)?.ok), up: h.people.map((_, k) => list.includes(title(k))), heard };
    rounds.push(row); log(`ROUND ${JSON.stringify(row)}`);
  }
  console.log(`RESULT ${JSON.stringify({ client: process.env.CLIENT_ARM, posted: rounds.length * 2, came_up: rounds.flatMap((r) => r.up).filter(Boolean).length, lost_and_told: rounds.flatMap((r) => r.up.map((u, k) => !u && /did not come up/.test(r.heard[k]))).filter(Boolean).length })}`);
} catch (e) { console.log(e.stack); code = 1; } finally { await h?.stop().catch(() => {}); await world.stop(); }
process.exit(code);
