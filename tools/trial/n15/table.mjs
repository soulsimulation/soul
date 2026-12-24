// A trial, not for main: what a person would ask for in plain words, each once, by made-up Souls through the real client.
// No model: the words of every command are written here, and where the client prints the next command, that one is sent.
//   node table.mjs <part>
import { resolve } from 'node:path';
import { castOf, cut, log, makeHome, sleep, startWorld } from './world.mjs';

const world = await startWorld({ souls: resolve(process.env.SOULS_CHECKOUT), client: resolve(process.env.CLIENT_DIR) });
let h = null, code = 0;
const rows = [];
try {
  const d = await world.god('describe'), ground = (d.nodes ?? d.things ?? []).find((n) => /:ground/.test(n.kind))?.id;
  const put = async (kind, at, title, more = []) => { const r = await world.god('place', kind, '--in', ground, '--at', at, '--title', title, ...more); if (!r.names?.['1']) log(`PLACE ${title}: ${cut(r, 900)}`); return r.names?.['1']; };
  const T = {};
  for (const [k, kind, at, title] of [['bike', 'eden:bicycle', '30,0,20', 'red bicycle'], ['bench', 'eden:bench', '-60,0,60', 'far bench'],
    ['board', 'eden:notice_board', '2,0,-10', 'notice board'], ['basket', 'eden:harvest_together', '-20,0,-12', 'harvest basket'],
    ['t1', 'eden:table', '20,0,-20', 'long table'], ['t2', 'eden:table', '26,0,-20', 'small table'], ['load', 'mars:pallet_crates', '-30,0,20', 'pallet of crates'],
    ['deck', 'eden:bench', '-44,0,34', 'landing bench']]) T[k] = await put(kind, at, title);
  // cups on the tables, as the creator's own word for a place on a thing has it
  T.c1 = await put('eden:cup', '20,0,-18', 'blue cup'); T.c2 = await put('eden:cup', '26,0,-18', 'white cup');
  log(`things ${JSON.stringify(T)}`);
  h = await makeHome(world, castOf(10));
  const P = Object.fromEntries(h.people.map((p) => [p.name, p]));
  const c = async (name, ...w) => { const r = await h.souls([name, ...w], { ms: 170_000 }), a = r.lines.at(-1) ?? { ok: false, unread: (r.out + r.err).slice(-600) };
    log(`${name} $ ${w.join(' ')} [${Math.round(r.ms / 100) / 10}s] ${cut(a, a.ok === false ? 1800 : 1300)}`); return a; };
  const w = async (k) => { const r = await world.god('describe', T[k] ?? k); log(`WORLD ${k} ${cut(r, 900)}`); return r; };
  const first = (a) => a.found?.[0]?.id;
  // what `next` says to anybody meanwhile
  let over = false; const listening = (async () => { while (!over) { let kid; const r = await Promise.race([h.souls(['next'], { ms: 40_000, onChild: (k) => { kid = k; } }), sleep(20_000).then(() => null)]); if (!r) { kid?.kill('SIGTERM'); continue; }
    for (const l of r.lines.filter((x) => x.soul && x.kind)) log(`NEXT ${h.people.find((p) => p.id === l.soul)?.name} ${cut(l, 700)}`); } })();
  const part = async (title, f) => { log(`==== ${title}`); const t = Date.now(); try { await f(); } catch (e) { log(`BROKE ${e.stack}`); } log(`==== end of ${title}: ${Math.round((Date.now() - t) / 1000)} s`); };

  const parts = {
    'ride the bicycle to the far bench and get off': async () => {
      const id = first(await c('Mira', 'find', 'a bicycle')) ?? T.bike;
      await c('Mira', 'inspect', id); await c('Mira', 'help', 'bicycle');
      await c('Mira', 'act', `ride:${id}`, '--wait'); await c('Mira', 'look'); await c('Mira', 'inspect', id);
      const bench = first(await c('Mira', 'find', 'far bench')) ?? T.bench;
      await w('bike');
      await c('Mira', 'act', `steer:${id}`, `toward=${bench}`, '--wait'); await sleep(5000); await w('bike'); // the entry's own words
      await c('Mira', 'act', `carrier:steer:${id}`, 'x=-57', 'z=57', '--wait');
      for (let n = 0; n < 8; n++) { await sleep(10_000); const r = await c('Mira', 'look'); if (n % 3 === 2) await w('bike'); if (!/going|under way|aboard|riding/i.test(JSON.stringify(r)) && n > 4) break; }
      await w('bike');
      await c('Mira', 'act', 'rise', '--wait'); await c('Mira', 'look'); await c('Mira', 'act', `walk:${bench}`, '--wait'); await w('bike');
      await c('Mira', 'inspect', id); await c('Mira', 'act', `ride:${id}`, '--wait'); await c('Mira', 'act', 'rise', '--wait');
    },
    'set a cup beside another': async () => {
      const table = first(await c('Cass', 'find', 'the long table')) ?? T.t1;
      const one = first(await c('Cass', 'find', 'the blue cup')) ?? T.c1; await c('Cass', 'act', `take:${one}`, '--wait'); await c('Cass', 'look');
      await c('Cass', 'set-down', one, 'on', table, '--wait'); await w('c1');
      const two = first(await c('Cass', 'find', 'the white cup')) ?? T.c2; await c('Cass', 'act', `take:${two}`, '--wait');
      await c('Cass', 'set-down', two, 'next_to', one, '--wait'); await w('c1'); await w('c2'); await c('Cass', 'look'); await c('Cass', 'find', 'cup');
      // and a table is a thing to set on, by its bare name
      await c('Dov', 'act', `take:${one}`, '--wait'); await c('Dov', 'set-down', one, 'next_to', T.t2, '--wait'); await w('c1');
    },
    'pin a notice while somebody stands at the board': async () => {
      await c('Juno', 'act', `walk:${T.board}`, '--wait'); await c('Juno', 'look');
      const a = await c('Tamsin', 'calendar', 'add', 'Evening walk', '--place', T.bench, '--in', '5', '--for', '10'); await c('Tamsin', 'look');
      await sleep(25_000); await c('Tamsin', 'calendar'); await c('Juno', 'calendar'); await w('board');
      if (a.ok === false) { await c('Juno', 'act', 'walk:10,0', '--wait'); await c('Tamsin', 'calendar', 'add', 'Evening walk', '--place', T.bench, '--in', '5', '--for', '10'); await sleep(20_000); await c('Tamsin', 'calendar'); }
    },
    'follow somebody, then stop': async () => {
      await c('Dov', 'follow', 'Eli'); await sleep(6000); await c('Dov', 'look');
      await c('Eli', 'act', 'walk:10,30', '--wait'); await sleep(3000); await c('Dov', 'look'); await c('Eli', 'look'); await w(P.Dov.body ?? 'bike');
      await c('Dov', 'stop'); await sleep(2000); await c('Dov', 'look'); await c('Eli', 'act', 'walk:10,45', '--wait'); await c('Dov', 'look');
    },
    'a message from the owner, and the answer': async () => {
      const key = P.Ravi.id.replace(/^s_/, 'soul-'), post = async (path, body) => { const r = await fetch(new URL(path, world.directory), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, test_person: 'conductor-owner' }) }); return { status: r.status, body: await r.json().catch(() => null) }; };
      const m = await post('/v1/mailbox/put', { soul: key, text: 'Please go and stand by the notice board, then tell me what is on it.' }); log(`OWNER writes ${cut(m, 600)}`);
      await sleep(5000); const p = await c('Ravi', 'pending'); const id = (p.open ?? p.events ?? [])[0]?.id ?? m.body?.id;
      await c('Ravi', 'ack', id, 'On my way.'); await c('Ravi', 'act', `walk:${T.board}`, '--wait', '--for', id); await c('Ravi', 'inspect', T.board);
      await c('Ravi', 'ack', id, 'There is a notice for an evening walk.', '--close', 'done'); await sleep(2000);
      log(`OWNER reads ${cut(await post('/v1/mailbox/read', { id: m.body?.id }), 1500)}`); await c('Ravi', 'pending');
      // the other way: a word for the owner that no message asked for
      await c('Ravi', 'help', 'talk'); await c('Ravi', 'pray', 'Dear creator, could we have a lamp by the board?'); await c('Ravi', 'prayers');
    },
    'carry a pallet together': async () => {
      const load = first(await c('Wren', 'find', 'the pallet of crates')) ?? T.load; await c('Wren', 'inspect', load);
      await c('Wren', 'carry', 'grip', load, 'front'); await c('Otis', 'carry', 'grip', load, 'back');
      const o = await c('Wren', 'carry', 'offer', 'Otis'); await c('Otis', 'look'); const a = await c('Otis', 'carry', 'accept', 'Wren');
      const crew = o.crew ?? a.crew; let l = await c('Wren', 'carry', 'lift', crew, load); if (l.ok === false) { await sleep(3000); l = await c('Wren', 'carry', 'lift', crew, load); }
      await c('Otis', 'look'); await c('Wren', 'carry', 'to', crew, '-44,30'); await sleep(20_000); await c('Wren', 'look'); await w('load');
      await c('Wren', 'carry', 'set-down', crew); await sleep(3000); await w('load'); await c('Wren', 'carry', 'leave', crew); await c('Otis', 'carry', 'leave', crew); await c('Otis', 'look');
    },
    'pick a basket together': async () => {
      const b = first(await c('Mira', 'find', 'the harvest basket')) ?? T.basket;
      for (const n of ['Mira', 'Bo']) await c(n, 'act', `walk:${b}`, '--wait');
      await c('Mira', 'together', 'offer', 'harvest', 'Bo'); await sleep(3000); await c('Bo', 'together', 'accept', 'harvest'); await sleep(4000);
      for (let n = 0; n < 12; n++) { await c(n % 2 ? 'Bo' : 'Mira', 'act', `${n % 2 ? 'eden:pick_too' : 'eden:pick'}:${b}`, '--wait'); await sleep(1500); }
      await w('basket'); await sleep(12_000); await c('Bo', 'act', `eden:pick_too:${b}`, '--wait'); await c('Mira', 'act', `eden:empty_basket:${b}`, '--wait'); await w('basket');
      for (const n of ['Mira', 'Bo']) { await c(n, 'leave', b); await c(n, 'look'); }
    },
  };
  for (const [title, f] of Object.entries(parts)) await part(title, f);
  over = true; await listening; await c('Mira', 'cast');
} catch (e) { console.log(e.stack); code = 1; } finally { await h?.stop().catch(() => {}); await world.stop(); }
process.exit(code);
