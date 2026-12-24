// A trial, not for main (soulsimulation/soulsimulation#9535): two made-up Souls pick a basket of twelve together, by an
// offer, and everything `next` says meanwhile is written down: which line wakes whom, and whether it names an act.
import { resolve } from 'node:path';
import { castOf, cut, log, makeHome, sleep, startWorld } from './world.mjs';
const world = await startWorld({ souls: resolve(process.env.SOULS_CHECKOUT), client: resolve(process.env.CLIENT_DIR) });
let h = null, code = 0, over = false; const heard = [], refused = [];
try {
  const d = await world.god('describe'), ground = (d.nodes ?? d.things ?? []).find((n) => /:ground/.test(n.kind))?.id;
  const put = await world.god('place', 'eden:harvest_together', '--in', ground, '--at', '4,0,-4', '--title', 'harvest basket'), basket = put.names?.['1']; log(`placed ${cut(put, 400)}`);
  h = await makeHome(world, castOf(2)); const [mira, bo] = h.people;
  const cmd = async (p, ...w) => { const r = await h.souls([p.name, ...w], { ms: 90_000 }), a = r.lines.at(-1) ?? { ok: false, unread: (r.out + r.err).slice(-300) }; if (a.ok === false) refused.push(`${p.name} ${w[0]} ${w[1] ?? ''}`); log(`  ${p.name} $ ${w.join(' ')} ${cut(a, a.ok === false ? 900 : 350)}`); return a; };
  const listening = (async () => { while (!over) { let kid; const r = await Promise.race([h.souls(['next'], { ms: 40_000, onChild: (k) => { kid = k; } }), sleep(20_000).then(() => null)]); if (!r) { kid?.kill('SIGTERM'); continue; }
    for (const l of r.lines.filter((x) => x.soul && x.kind)) { const who = h.people.find((p) => p.id === l.soul)?.name; heard.push({ who, kind: l.kind, what: l.what ?? null, act: /act /.test(l.try ?? '') }); log(`NEXT ${who} ${cut(l, 600)}`); } } })();
  for (const p of [mira, bo]) { await cmd(p, 'look'); await cmd(p, 'act', `walk:${basket}`, '--wait'); }
  await cmd(mira, 'help', 'together'); const offer = await cmd(mira, 'together', 'offer', 'harvest', bo.name); await sleep(3000);
  const yes = await cmd(bo, 'together', 'accept', 'harvest'); if (yes.ok === false) await cmd(bo, 'together', 'accept', offer.offer ?? '');
  await sleep(4000); for (const p of [mira, bo]) await cmd(p, 'look');
  log('PICKING'); const from = heard.length;
  for (let n = 0; n < 12; n++) { const p = n % 2 ? bo : mira; await cmd(p, 'act', `${n % 2 ? 'eden:pick_too' : 'eden:pick'}:${basket}`, '--wait'); await sleep(2500); }
  log(`WORLD ${cut(await world.god('describe', basket), 700)}`); await sleep(25_000);
  const picking = heard.slice(from); await cmd(mira, 'act', `eden:empty_basket:${basket}`, '--wait'); for (const p of [mira, bo]) await cmd(p, 'look'); await sleep(22_000);
  const picked = (await world.god('describe', basket)).fields, by = {}; for (const x of picking) { const k = `${x.who} ${x.kind} ${x.what} ${x.act ? 'names an act' : 'names none'}`; by[k] = (by[k] ?? 0) + 1; }
  over = true; await listening;
  console.log(`RESULT ${JSON.stringify({ client: process.env.CLIENT_REF, whilePicking: by, allHeard: heard.length, refused, after: picked })}`);
} catch (e) { console.log(e.stack); code = 1; } finally { over = true; await h?.stop().catch(() => {}); await world.stop(); }
process.exit(code);
