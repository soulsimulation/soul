// Trial, never merged (soulsimulation/soulsimulation#9535): two made-up Souls put cups to the left of a cup, from both sides of it, in
// twenty places, each knowing only the lines its own commands print. The world's own record judges; no model runs.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeHome, openBook, startWorld } from '../scenes/world.mjs';

const PLACES = Number(process.env.PLACES ?? 20), book = openBook(), log = (s) => console.log(s);
let seed = 20261225; // a small generator of its own, so a run can be made again
const rnd = (lo, hi) => { seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) | 0; return lo + (((seed ^ (seed >>> 13)) >>> 0) / 2 ** 32) * (hi - lo); };
const WAY = { N: [0, -1], NE: [0.7071, -0.7071], E: [1, 0], SE: [0.7071, 0.7071], S: [0, 1], SW: [-0.7071, 0.7071], W: [-1, 0], NW: [-0.7071, -0.7071] };
const cast = { format: 'souls-cast/1', story: 'Two neighbours and their cups.', souls: [{ name: 'Mira', character: 'Mira sets tables.', look: 'woman' }, { name: 'Bo', character: 'Bo sets tables too.', look: 'casual' }] };
let worstOff = 0, nearSouls = 0, failed = 0, looked = 0, wrongWay = 0;
const check = (ok, what) => { if (!ok) { failed++; log(`  WRONG ${what}`); } };
try {
  const world = await startWorld({ book, engine: process.env.SOULS_CHECKOUT, log, gone: (why) => { log(why); process.exit(1); } });
  const file = join(world.folder, 'cast.json'), page = join(world.folder, 'page.md');
  writeFileSync(file, JSON.stringify(cast)); writeFileSync(page, 'two cups\n');
  const h = await makeHome(world, file, { book, page });
  const god = async (ops) => { const a = await world.god('batch', JSON.stringify(ops)); if (a.ok === false) throw new Error(`not placed: ${JSON.stringify(a).slice(0, 700)}`); return a; };
  const nodes = async () => (await world.god('describe')).nodes ?? [], at = (all, id) => { const n = all.find((x) => String(x.id) === id); let [x, z] = [0, 0]; for (let k = n; k?.at; k = all.find((o) => o.id === k.parent)) { x += k.at[0]; z += k.at[2]; } return n ? [x, z] : null; };
  const souls = h.people.map(({ name }) => ({ name, cmd: async (...words) => { const r = await h.souls([name, ...words], { ms: 150_000 }), a = r.lines.at(-1) ?? { ok: false, detail: (r.out + r.err).slice(-300) }; if (a.ok === false || process.env.TRACE) log(`    ${name} ${words.join(' ')} -> ${JSON.stringify(a).slice(0, 700)}`); return a; } }));
  const body = (all, name) => String(all.find((n) => /^souls:body/.test(n.kind) && n.name === name).id);
  const start = await nodes(), ground = String(start.find((n) => String(n.id) === body(start, 'Mira')).parent);
  /** Every distance the copy printed with a way, against the record: within half a wind of it, and a little for the cups' own size. */
  const ways = (look, all, name) => { for (const line of look.here ?? []) { const m = /\(([0-9a-f]{32}-\d+), ([\d.]+) m(?: ([NESW]{1,2}))?\)/.exec(line), a = m && at(all, m[1]), b = at(all, body(all, name)); if (!a || Number(m[2]) < 0.5) continue; looked++;
    const d = [a[0] - b[0], a[1] - b[1]], w = WAY[m[3]], cos = w ? (d[0] * w[0] + d[1] * w[1]) / Math.hypot(...d) : -1; if (cos < Math.cos((24 * Math.PI) / 180)) { wrongWay++; log(`  WRONG WAY ${line}: it lies ${d.map((v) => v.toFixed(2))}`); } }
    for (const line of look.souls_near ?? []) { const m = /^(\w+) \(([\d.]+) m(?: ([NESW]{1,2}))?\)/.exec(line), a = m && at(all, body(all, m[1])), b = at(all, body(all, name)); if (!a) continue; nearSouls++; const d = [a[0] - b[0], a[1] - b[1]], w = WAY[m[3]] ?? [0, 0]; if ((d[0] * w[0] + d[1] * w[1]) / Math.hypot(...d) < Math.cos((24 * Math.PI) / 180)) { wrongWay++; log(`  WRONG WAY ${line}: it stands ${d.map((v) => v.toFixed(2))}`); } } };
  for (let k = 0; k < PLACES; k++) {
    const mid = [rnd(-9, 9), rnd(-22, -6)], turn = rnd(0, 2 * Math.PI), far = rnd(2.5, 4), away = k % 2 ? 6 : 1; // every second time six metres off
    // the setting: the cup in the middle, and each Soul walked to its own side of it, with a cup at its feet
    const stands = [0, Math.PI].map((t) => [mid[0] + Math.cos(turn + t) * far, mid[1] + Math.sin(turn + t) * far]);
    await Promise.all(souls.map((s, i) => s.cmd('walk', stands[i].map((v) => v.toFixed(2)).join(), '--wait')));
    const laid = await god([{ op: 'place', name: 1, kind: 'eden:cup', in: ground, at: [mid[0], 0, mid[1]], title: 'Blue cup' }, ...souls.map((s, i) => ({ op: 'place', name: i + 2, kind: 'eden:cup', in: ground, at: [stands[i][0] + 0.3, 0, stands[i][1]], title: `${s.name}'s cup` }))]);
    const id = (title) => String(laid.names?.[title === 'Blue cup' ? 1 : souls.findIndex((s) => title.startsWith(s.name)) + 2]), blue = id('Blue cup');
    if (!/-\d+$/.test(blue)) throw new Error(`the cups' ids: ${JSON.stringify(laid).slice(0, 500)}`);
    // each Soul: takes its own cup, and is asked to put it to the left of the blue one
    const said = await Promise.all(souls.map(async (s) => {
      let own = null; // as an agent does: it finds its cup, then takes it by the id the answer gives
      for (let t = 0; t < 10 && !own; t++) { own = ((await s.cmd('find', `${s.name}'s`, 'cup', '--fresh')).found ?? []).find((f) => f.name === `${s.name}'s cup`)?.id; if (!own) await new Promise((ok) => setTimeout(ok, 500)); }
      await s.cmd('act', `pick_up:${own}`, '--wait');
      const look = await s.cmd('look', '--fresh'); ways(look, await nodes(), s.name);
      const held = look.holding?.[0]?.id; if (!held) log(`    ${s.name} holds ${JSON.stringify(look.holding)}`);
      const from = at(await nodes(), body(await nodes(), s.name)), walk = await s.cmd('walk', String(away), 'm', 'left', 'of', 'the', 'Blue', 'cup', '--wait');
      const stood = at(await nodes(), body(await nodes(), s.name));
      const down = await s.cmd('set-down', held ?? 'none', 'here', '--wait');
      return { from, stood, place: walk.resolved?.place ?? walk.place, down: down.ok !== false };
    }));
    const all = await nodes(), b = at(all, blue), row = [];
    souls.forEach((s, i) => {
      const c = at(all, id(`${s.name}'s cup`)), see = [b[0] - said[i].from[0], b[1] - said[i].from[1]], d = [c[0] - b[0], c[1] - b[1]], l = Math.hypot(...see);
      const left = (d[0] * see[1] - d[1] * see[0]) / l, on = (d[0] * see[0] + d[1] * see[1]) / l; // how far to its left as it saw it, and how far beyond
      row.push(`${s.name} ${left.toFixed(2)} m left, ${on.toFixed(2)} m beyond, said "${said[i].place}"`);
      check(said[i].down && left > 0.4 && Math.abs(on) < left, `${s.name}'s cup is not on its left of the blue cup`);
    });
    // each is told the other's words, walks there, and reads off its own look whose cup is there
    const found = [];
    await Promise.all(souls.map((s, i) => s.cmd('walk', stands[i].map((v) => v.toFixed(2)).join(), '--wait'))); // back first: nobody stands where the other is to go
    for (const [i, s] of souls.entries()) {
      const words = String(said[1 - i].place ?? 'nowhere'), other = `${souls[1 - i].name}'s cup`;
      await s.cmd('walk', ...words.split(' '), '--wait');
      const there = at(await nodes(), body(await nodes(), s.name)), off = Math.hypot(there[0] - said[1 - i].stood[0], there[1] - said[1 - i].stood[1]);
      worstOff = Math.max(worstOff, off); check(off <= 0.5, `${s.name}, told "${words}", stands ${off.toFixed(2)} m from where the other stood`);
      const look = await s.cmd('look', '--fresh'); ways(look, await nodes(), s.name);
      const nowAt = await s.cmd('walk', stands[i].map((v) => v.toFixed(2)).join(), '--wait'); void nowAt;
      const near = (look.here ?? []).map((t) => /^(.+) \([0-9a-f]{32}-\d+, ([\d.]+) m/.exec(t)).filter(Boolean).map((m) => [m[1], Number(m[2])]).sort((x, y) => x[1] - y[1])[0];
      found.push(`${s.name} finds ${near?.join(' ')} m`); check(near?.[0] === other, `${s.name}, told "${words}", finds ${near?.[0]} and not ${other}`);
    }
    log(`${k + 1}. blue cup at ${mid.map((v) => v.toFixed(1))}: ${row.join('; ')}; ${found.join(', ')}`);
    await god([blue, ...souls.map((s) => id(`${s.name}'s cup`))].map((node) => ({ op: 'remove', node })));
  }
  // a side of the Soul itself is a compass word, or it is said why not
  for (const s of souls) {
    const all = await nodes(), from = at(all, body(all, s.name)), a = await s.cmd('walk', '2', 'm', 'N', '--wait'), then = await nodes(), to = at(then, body(then, s.name)), no = await s.cmd('walk', '2', 'm', 'ahead', '--wait');
    log(`${s.name}: 2 m N took it ${[0, 1].map((k) => (to[k] - from[k]).toFixed(2))} (${a.resolved?.place}); 2 m ahead: ${no.detail}`);
    check(Math.hypot(to[0] - from[0], to[1] - from[1] + 2) < 0.3 && no.ok === false, `${s.name}'s 2 m N`);
  }
  // two carry a bench to a side of a thing, said in words
  const laid = await god([{ op: 'place', name: 1, kind: 'eden:cup', in: ground, at: [4, 0, -14], title: 'Blue cup' }, { op: 'place', name: 2, kind: 'eden:bench', in: ground, at: [-4, 0, -14], title: 'Bench' }]), [cup, bench] = [1, 2].map((n) => String(laid.names[n])), [mira, bo] = souls;
  await Promise.all(souls.map((s, i) => s.cmd('walk', `-4,${i ? -12 : -16}`, '--wait')));
  await bo.cmd('carry', 'grip', bench, 'front'); await bo.cmd('carry', 'offer', 'Mira'); await mira.cmd('carry', 'grip', bench, 'back');
  await mira.cmd('carry', 'accept', 'Bo');
  const crewOf = async () => (await bo.cmd('carry', 'list')).crews?.find((c) => c.with?.some((w) => w.name === 'you')); let crew = null;
  for (let k = 0; k < 30 && (crew?.with?.length ?? 0) < 2; k++) { await new Promise((ok) => setTimeout(ok, 1000)); crew = await crewOf(); }
  await bo.cmd('carry', 'lift', crew.id, bench);
  const went = await bo.cmd('carry', 'to', crew.id, '2', 'm', 'E', 'of', 'the', 'Blue', 'cup', '--wait'), after = await nodes(), [c, b] = [at(after, cup), at(after, bench)], ends = souls.map((s) => at(after, body(after, s.name))), mid = [0, 1].map((k) => (ends[0][k] + ends[1][k]) / 2);
  log(`carried: said "${went.place}", the two stand about ${mid.map((v) => v.toFixed(2))}, the cup at ${c.map((v) => v.toFixed(2))} (bench ${b?.map((v) => v.toFixed(2))})`);
  check(Math.hypot(mid[0] - c[0] - 2, mid[1] - c[1]) < 0.5, 'the bench is not 2 m E of the blue cup');
  log(`\n${PLACES} places, ${PLACES * 2} cups put to the left, ${PLACES * 2} found by the other's words; ${looked} printed ways to things (told, they stood at most ${worstOff.toFixed(2)} m from where the other had) and ${nearSouls} to the other Soul against the record, ${wrongWay} wrong; ${failed} wrong in all.`);
} catch (e) { failed++; log(e.stack); }
log((await book.end()).join('\n'));
process.exit(failed || wrongWay ? 1 : 0);
