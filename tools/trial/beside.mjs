// A trial, not for main: three released clients beside each other in one real world, each with its own Soul: they see and
// hear each other, whisper, play in pairs, and the oldest then moves to the newest while the others stay.
//   node tools/trial/beside.mjs <served set of the oldest> <of the middle one> <of the newest>
import { G, check, clean, config, findBench, letCreatorIn, lives, note, online, person, placed, sleep, soul, trial, versionOf, waitFor } from './world.mjs';

const SETS = process.argv.slice(2), NEW = SETS.at(-1);
const has = (v, w) => JSON.stringify(v ?? null).includes(w);
/** Whether `p` is told `words`, by any of the reads its agent has. */
const hears = (p, words) => waitFor(`${p.name} is told "${words}"`, async () => {
  p.told = `${p.told ?? ''}${JSON.stringify([await soul(p, 'events'), await soul(p, 'pending')])}`; return p.told.includes(words);
}, 40_000);

await trial(async () => {
  console.log(`beside each other: ${SETS.map(versionOf).join(', ')}`);
  const all = [];
  for (const [i, set] of SETS.entries()) { const p = await person(['Ada', 'Bo', 'Cy'][i], set); p.on = versionOf(set); all.push(p); }
  for (const p of all) { await online(p); check(`${p.name} joins the world`, (await soul(p, 'act', 'life:join', '--wait')).ok); }
  letCreatorIn();
  for (const p of all) await findBench(p);
  for (const p of all) await lives(p, `on ${p.on}`);
  for (const p of all) check(`${p.name} runs ${p.on}`, (await soul(p, 'status')).daemonClient?.version === p.on && config(p).client === p.on, [(await soul(p, 'status')).daemonClient, config(p).client]);

  for (const p of all) for (const o of all) if (o !== p && await waitFor(`${p.name} (${p.on}) sees ${o.name} (${o.on})`, async () => { const l = await soul(p, 'look'), near = [l.souls_near, l.here, l.bodies]; return has(near, o.body) || has(near, o.name) || { error: near }; }, 30_000)) check(`${p.name} (${p.on}) sees ${o.name} (${o.on})`, true);
  for (const p of all) {
    const line = `${p.name} says the tide is number ${all.indexOf(p) + 1}`, r = await soul(p, 'say', line); check(`${p.name} (${p.on}) says a line`, r.ok, r);
    for (const o of all) if (o !== p && await hears(o, line)) check(`${o.name} (${o.on}) hears ${p.name} (${p.on})`, true);
    for (const o of all) if (o !== p) {
      const w = `for ${o.name} alone from ${p.name}`, s = await soul(p, 'whisper', o.body, w); check(`${p.name} (${p.on}) whispers to ${o.name}`, s.ok, s);
      if (await hears(o, w)) check(`${o.name} (${o.on}) is told ${p.name}'s whisper (${p.on})`, true);
    }
  }

  // Two at a time at one frisbee, thrown both ways: the newest with each of the others.
  const { id: disc } = await placed('eden:frisbee', '6,0,-10', 'Frisbee');
  for (const p of all) await waitFor(`${p.name} is offered the frisbee`, async () => has((await soul(p, 'look')).to_join, disc), 30_000);
  const move = async (p, form) => {
    // the act is offered once the disc has landed at this end, so one refused before that is sent again
    let r; for (const until = Date.now() + 40_000; Date.now() < until; await sleep(1000)) { r = await soul(p, 'act', `${form}:${disc}`, '--wait'); if (r.stillRunning) r = await soul(p, 'receipt', String(r.sequence), '--wait'); if (r.ok) break; }
    check(`${p.name} (${p.on}): ${form}`, r?.ok, r);
  };
  const [ada, bo, cy] = all;
  for (const o of [ada, bo]) {
    const j1 = await soul(o, 'join', disc, 'end_a'); check(`${o.name} (${o.on}) takes one end`, j1.ok, j1);
    const j2 = await soul(cy, 'join', disc, 'end_b'); check(`${cy.name} (${cy.on}) takes the other`, j2.ok, j2);
    await move(o, 'throw_from_end_a_to_end_b'); await move(cy, 'throw_from_end_b_to_end_a');
    for (const p of [o, cy]) { const l = await soul(p, 'leave', disc); check(`${p.name} (${p.on}) leaves`, l.ok, l); }
  }

  // The oldest moves on while the others stand there; it is the same Soul in the same body, and they still hear it.
  ada.gets = NEW;
  const up = await soul(ada, 'upgrade'); check(`Ada goes from ${ada.on} to ${versionOf(NEW)}`, up.upgraded?.to === versionOf(NEW), up);
  ada.on = versionOf(NEW); await lives(ada, `on ${ada.on}`);
  // the other two stood where the frisbee is, too far to hear the bench: they come over
  for (const o of [bo, cy]) { let r = await soul(o, 'act', `walk:${o.bench}`, '--wait'); if (r.stillRunning) r = await soul(o, 'receipt', String(r.sequence), '--wait'); check(`${o.name} (${o.on}) walks to the bench`, r.ok, r); }
  const line = 'Ada says she moved on', told = await soul(ada, 'say', line); check('Ada says a line on her new client', told.ok, told);
  for (const o of [bo, cy]) if (await hears(o, line)) check(`${o.name} (${o.on}) hears Ada after it`, true);
  check('Bo is still on his own client', config(bo).client === bo.on && (await soul(bo, 'status')).connected, config(bo).client);
  note('what each client says of its version', await Promise.all(all.map(async (p) => { const v = await soul(p, 'version'); return [p.name, v.version, v.behind ?? null, v.served ?? null]; })));
  clean('at the end', ...all);
  for (const p of all) await soul(p, 'quit');
  await G('quit');
});
