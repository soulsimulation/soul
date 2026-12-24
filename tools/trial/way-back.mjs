// A trial, not for main: a home on a released client, moved to the next one, back, and forward again, on a real world.
//   node tools/trial/way-back.mjs <old served set> <new served set>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { G, check, clean, config, files, findBench, folder, kept, letCreatorIn, lives, mail, note, online, person, placed, ran, serve, sleep, soul, state, trial, versionOf, waitFor } from './world.mjs';

const [OLD, NEW] = process.argv.slice(2);

/** What a Soul keeps, as its client says it. */
async function keeps(p) {
  const [v, rules, memory, pend, souls, listening, doctor] = [await soul(p, 'version'), await soul(p, 'rule'), await soul(p, 'memory', 'lantern'), await soul(p, 'pending'), await soul(p, 'list'), await soul(p, 'listening'), await soul(p, 'doctor')];
  return { version: v.version, rules: (rules.rules ?? []).map((r) => r.id).sort(), memory: memory.matches?.length ?? memory, open: (pend.open ?? []).map((o) => o.id).sort(), souls: (souls.souls ?? []).map((s) => s.id ?? s).sort(), listening: listening.answer ?? null, doctor: { healthy: doctor.healthy, problems: (doctor.problems ?? []).map((x) => x.case) } };
}
const same = (a, b) => { const { version: _a, ...x } = a, { version: _b, ...y } = b; return JSON.stringify(x) === JSON.stringify(y); };
await trial(async () => {
  serve(OLD);
  console.log(`old ${versionOf(OLD)}, new ${versionOf(NEW)}`);
  const [ada, bo] = [await person('Ada'), await person('Bo')];
  for (const p of [ada, bo]) { await online(p); check(`${p.name}: joins the world`, (await soul(p, 'act', 'life:join', '--wait')).ok); }
  letCreatorIn();
  for (const p of [ada, bo]) await findBench(p);
  await lives(ada, 'on the old client'); await lives(bo, 'on the old client');
  // What a Soul keeps, made on the old client.
  await soul(bo, 'whisper', ada.body, 'the lantern is yours to keep');
  const met = await waitFor('Ada knows Bo', async () => { const a = await soul(ada, 'around'); for (const id of [bo.body, bo.soul, bo.soul.replace(/^s_/, ''), 'Bo']) if ((await soul(ada, 'remember', '--person', id, 'Bo lent me a lantern')).ok) return id; return { error: a }; }, 30_000); note('Ada knows Bo by', met === bo.body ? 'body' : met === 'Bo' ? 'name' : met ? 'Soul id' : null);
  for (const w of [['remember', '--self', 'I keep a lantern by the door'], ['remember', '--person', met ?? bo.body, '--promise', 'bring the lantern back', '--by', 'me'],
    ['rule', 'add', 'every day 07:30', 'act', 'wave'], ['rule', 'add', 'called', 'wake', 'someone called me'], ['rule', 'add', 'idle 240', 'wake', 'a quiet while'], ['listening', 'yes'], ['output', '--chars', '9000']]) {
    const r = await soul(ada, ...w); check(`Ada on the old client: ${w.slice(0, 2).join(' ')}`, r.ok, r);
  }
  const m1 = await mail(ada, 'a first message, left open'); await waitFor("Ada's message in pending", async () => ((await soul(ada, 'pending')).open ?? []).some((o) => o.id === m1));
  const k0 = await keeps(ada), kB0 = await keeps(bo), memory0 = kept(join(folder(ada), 'memory')), keys0 = Object.keys(state(ada)).sort(), cfg0 = config(ada);
  note('Ada keeps, old client', k0); check('the old client is the released one', k0.version === versionOf(OLD), k0);

  // Forward. Ada's home moves by itself, as an owner's does; Bo's by the command.
  serve(NEW); ada.auto = true;
  await soul(ada, 'quit'); await soul(ada, 'status'); // a client started with the short check, as the 40 s one would come to it
  await waitFor('Ada moves to the new client by itself', async () => config(ada).client === versionOf(NEW), 120_000);
  ada.auto = false;
  const upB = await soul(bo, 'upgrade'); check('Bo: `upgrade` installs the new client and hands over', upB.upgraded?.to === versionOf(NEW) && upB.handedOver?.every((h) => h.ok), upB);
  await waitFor("Ada's process runs the new client", async () => (await soul(ada, 'status')).daemonClient?.version === versionOf(NEW));
  const k1 = await keeps(ada), kB1 = await keeps(bo);
  check('Ada keeps everything, new client', same(k0, k1) && k1.version === versionOf(NEW), { k0, k1 }); check('Bo keeps everything, new client', same(kB0, kB1), { kB0, kB1 });
  { const now = kept(join(folder(ada), 'memory')), lost = Object.entries(memory0).flatMap(([f, t]) => t.split('\n').filter((l) => !(now[f] ?? '').split('\n').includes(l)).map((l) => `${f}: ${l}`)); check('every line of her memory files is still there', Object.keys(memory0).length > 0 && lost.length === 0, lost); note('her memory files, before and after', [Object.keys(memory0), Object.keys(now)]); note('put aside as written by hand (nobody wrote any)', now['by-hand.md'] ?? null); }
  await lives(ada, 'on the new client'); await lives(bo, 'on the new client');

  // Made on the new client: an invitation given and got, a creator's change near a Soul, a rule and a memory.
  const { id: night, ground } = await placed('eden:calendar_entry', '7,0,5');
  await waitFor('the blank item', async () => (await soul(ada, 'calendar')).blank?.some((b) => b.id === night));
  const add = await soul(ada, 'calendar', 'add', 'Lantern night', '--place', ground, '--in', '30', '--for', '60'); check('Ada posts an event', add.ok, add);
  await waitFor('Bo sees it', async () => (await soul(bo, 'calendar')).items?.some((i) => i.id === night));
  await waitFor('Ada sees her own event', async () => (await soul(ada, 'calendar')).items?.some((i) => i.id === night));
  const inv = await soul(ada, 'invite', bo.body, '--to', night); check('Ada invites Bo', inv.ok, inv);
  await waitFor('Bo holds the invitation', async () => (await soul(bo, 'calendar')).items?.find((i) => i.id === night)?.invited === true);
  const drag = await G('move', ada.bench, '--by', '0.3,0'); check('the creator moves the bench near Ada', drag.ok, drag);
  await sleep(6000);
  const news = await soul(ada, 'events'); check('Ada is told of it on the new client', /creator/i.test(JSON.stringify(news)), news);
  const r9 = await soul(ada, 'rule', 'add', 'every mon 09:00', 'act', 'wave'); check('Ada adds a rule on the new client', r9.ok, r9);
  const mem = await soul(ada, 'remember', '--self', 'the second lantern is new'); check('Ada remembers on the new client', mem.ok, mem);
  const m2 = await mail(ada, 'a second message, left open'); await waitFor('the second message', async () => ((await soul(ada, 'pending')).open ?? []).some((o) => o.id === m2));
  await sleep(1500);
  const s2 = state(ada), sB2 = state(bo);
  note('keys of daemon.json only the new client writes (Ada, Bo)', [Object.keys(s2).filter((k) => !keys0.includes(k)), Object.keys(sB2).filter((k) => !keys0.includes(k))]);
  note('kinds of line kept for `next` (Ada, Bo)', [s2, sB2].map((s) => JSON.stringify(s).match(/"kind":"(creator|member|wake|called|mail|invite)"/g)?.reduce((a, k) => ({ ...a, [k]: (a[k] ?? 0) + 1 }), {})));

  // Words said to Ada on the new client: one line her agent was shown, and one nobody was, just before she goes back.
  const SHOWN = 'the blue kite is on the roof', UNREAD = 'the red kite is in the pond', has = (v, w) => JSON.stringify(v ?? null).includes(w);
  await soul(bo, 'whisper', ada.body, SHOWN);
  await waitFor('Ada is shown the first words', async () => has(await soul(ada, 'pending'), SHOWN));
  note('the first words again at once, new client (they are told once)', has(await soul(ada, 'pending'), SHOWN));
  const k2 = await keeps(ada); note('Ada keeps, before going back', k2);
  const w2 = await soul(bo, 'whisper', ada.body, UNREAD); check('Bo whispers a second line', w2.ok, w2);
  await waitFor('the second words are in her file', () => has(state(ada), UNREAD), 20_000);
  await waitFor('and in what she remembers of Bo', () => files(join(folder(ada), 'memory')).some((f) => readFileSync(join(folder(ada), 'memory', f), 'utf8').includes(UNREAD)), 20_000);
  await sleep(1500);
  const memory2 = kept(join(folder(ada), 'memory'));
  // the second line pushes the whisper about the lantern out of Bo's last three, so what a search finds is read after it too
  const finds = async () => ((await soul(ada, 'memory', 'lantern')).matches ?? []).map((m) => `${m.file}: ${m.text}`), found2 = await finds(); k2.memory = found2.length;
  const box = state(ada).inbox ?? {}; note('her inbox on disk: kept words, lines noted as told, marks', [box.items?.length, box.told?.length, (box.items ?? []).map((i) => Object.keys(i).filter((x) => ['shown', 'again', 'twice'].includes(x)))]);

  // Back. Ada while the world still serves the new client; Bo after the world went back to serving the old one.
  const back = await soul(ada, 'upgrade', '--rollback'); check('Ada: `upgrade --rollback` puts the released client back and hands over', back.ok && back.to === versionOf(OLD) && back.handedOver?.every((h) => h.ok), back);
  const after = await waitFor('Ada, back on the old client, is given the words nobody was shown', async () => { const v = [await soul(ada, 'pending')]; return has(v, UNREAD) && v; }, 30_000);
  check('the words nobody was shown are not lost by going back', !!after, null); note('the words already shown come a second time on the old client', has(after, SHOWN));
  serve(OLD);
  const stay = await soul(bo, 'upgrade'); note('Bo asks `upgrade` while the world serves the older client', stay);
  check('Bo stays on the new client until his owner asks', (await soul(bo, 'version')).version === versionOf(NEW), await soul(bo, 'version'));
  const backB = await soul(bo, 'upgrade', '--rollback'); check('Bo: `upgrade --rollback`', backB.ok && backB.to === versionOf(OLD), backB);
  const k3 = await keeps(ada); check('Ada keeps everything made on both clients, back on the old one', same(k2, k3) && k3.version === versionOf(OLD), { k2, k3 });
  { const now = kept(join(folder(ada), 'memory')), all = Object.values(now).join('\n').split('\n'), lost = Object.entries(memory2).flatMap(([f, t]) => t.split('\n').filter((l) => !(now[f] ?? '').split('\n').includes(l)).map((l) => `${f}: ${l}${all.includes(l) ? ' (elsewhere now)' : ''}`)); check('every line the new client left in her memory files is still there', Object.keys(memory2).length > 0 && lost.length === 0, lost); note('files whose text differs', Object.keys(now).filter((f) => now[f] !== memory2[f])); }
  const found3 = await finds(); check('a search of her memory finds the same lines, back on the old client', found2.length > 0 && JSON.stringify(found2) === JSON.stringify(found3), { found2, found3 });
  check('the messages are both still open', [m1, m2].every((m) => k3.open.includes(m)), k3.open);
  await lives(ada, 'back on the old client'); await lives(bo, 'back on the old client');
  const nx = await soul(ada, 'next', '--now'); check('Ada back on the old client: `next` reads what waited', nx.ok !== false, nx); note('what `next` handed', nx);
  const bw = await soul(bo, 'wait', '2'); check('Bo back on the old client: `wait` answers', bw.ok, bw); note('what `wait` gave Bo', bw);
  const cal = await soul(bo, 'calendar', 'interest', night); check('Bo answers the event on the old client', cal.ok, cal);
  const ack = await soul(ada, 'ack', m1, 'done', '--close', 'done'); check('Ada closes the first message on the old client', ack.ok, ack);
  clean('back on the old client', ada, bo);
  const cfg3 = config(ada); note('config.json keys, before and after', [Object.keys(cfg0).sort(), Object.keys(cfg3).sort()]);

  // Forward a second time.
  serve(NEW);
  const again = await soul(ada, 'upgrade'); note('Ada: a bare `upgrade` after a rollback', again);
  const named = await ran(ada, join(NEW, 'soul.mjs'), ['upgrade', '--from', NEW]); check('Ada: the release named goes forward again', named.upgraded?.to === versionOf(NEW) || named.current || again.upgraded?.to === versionOf(NEW), { again, named });
  const k4 = await keeps(ada); check('Ada keeps everything, forward again', same({ ...k3, open: k3.open.filter((x) => x !== m1) }, k4), { k3, k4 });
  await lives(ada, 'forward again');
  note('put aside as written by hand, forward again (nobody wrote any)', kept(join(folder(ada), 'memory'))['by-hand.md'] ?? null);
  clean('at the end', ada, bo);
  for (const p of [ada, bo]) await soul(p, 'quit');
  await G('quit');
});
