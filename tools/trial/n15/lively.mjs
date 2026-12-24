// A trial, not for main: after the goal all ten sit, speak and rise for some minutes, each by its own commands, and then the world's
// recorded minutes are read for records that go back in time (soulsimulation/soulsimulation#10251).
import { resolve } from 'node:path';
import { cut, log, run, sleep } from './world.mjs';

export async function lively(world, h, minutes) {
  const d = await world.god('describe'), ground = (d.nodes ?? d.things ?? []).find((n) => /:ground/.test(n.kind))?.id, seats = [];
  for (let n = 0; n < h.people.length; n++) { const r = await world.god('place', 'eden:chair', '--in', ground, '--at', `${(n % 5) * 2 - 4},0,${10 + Math.floor(n / 5) * 3}`, '--title', `chair ${n + 1}`); seats.push(r.names?.['1']); if (!seats[n]) log(`no chair: ${cut(r)}`); }
  const end = Date.now() + minutes * 60_000, n = { sat: 0, rose: 0, said: 0, refused: 0 }, why = {};
  log(`LIVELY ${minutes} min, chairs ${seats.filter(Boolean).length}`);
  await Promise.all(h.people.map(async (p, k) => {
    let before = null; const go = async (key, ...words) => { const r = await h.souls([p.name, ...words], { ms: 60_000 }), a = r.lines.at(-1) ?? { ok: false, code: 'unread' };
      if (a.ok === false) { n.refused++; const w = `${key}: ${a.code ?? a.reason ?? cut(a, 160)}`; why[w] = (why[w] ?? 0) + 1; if (why[w] <= 4) log(`LIVELY refused ${p.name} ${key}: ${cut(a, 600)} after ${cut(before, 600)}`); } else n[key]++; if (key !== 'said') before = a; };
    await sleep(k * 700);
    for (let i = 0; Date.now() < end; i++) {
      await go('sat', 'act', `sit:${seats[k]}`, '--wait'); await go('said', 'say', `Sitting for the ${i + 1}. time, and glad of it.`); await sleep(1000 + k * 300);
      await go('rose', 'act', 'rise', '--wait'); await go('said', 'say', 'Up again.'); await sleep(1500 + ((k * 7 + i * 3) % 10) * 200);
    } }));
  log(`LIVELY done ${JSON.stringify({ ...n, why })}`);
  await sleep(65_000); // the last whole minute is written
  const r = await run(process.execPath, [resolve('tools/trial/n15/history-times.mjs'), world.folder], { ms: 300_000 });
  for (const l of `${r.out}${r.err}`.trim().split('\n')) log(`HISTORY ${l}`); log(`HISTORY exit ${r.code}`);
  return { ...n, history: r.out.trim().split('\n').at(-1), exit: r.code };
}
