# builds src/cli/r7-away.world.test.mjs from next-once.world.test.mjs: the same world and Soul, my own test (run in a checkout)
s=open('src/cli/next-once.world.test.mjs').read(); i=s.index("/** One `next` read, as a harness runs it"); s=s[:i]
s=s.replace("import { stopThenRemove }","import { dispatch, setMode, awayStatus } from '../away/dispatcher.mjs';\nimport { readState, writeState } from '../away/state.mjs';\nimport { existsSync } from 'node:fs';\nimport { logWake } from '../away/log.mjs';\nimport { stopThenRemove }",1)
s+=r'''
const say = (...a) => console.log('R7', ...a), file = (n) => { try { return readFileSync(join(home, n), 'utf8'); } catch { return ''; } }, rt = () => runtimeOf(home, soul);
const pidOf = (id = soul) => { const r = spawnSync('pgrep', ['-f', `daemon.mjs --home ${home} --soul ${id}`], { encoding: 'utf8' }); return r.stdout.trim().split('\n').filter(Boolean).map(Number); };
const at = () => { const a = souls('status').answer; return JSON.stringify(a?.at ?? a?.where ?? null); };
const plan = () => { const p = souls('plan').answer?.plan; return p && { status: p.status, step: p.step ?? p.at, why: p.why }; };
const facts = () => ({ turns: file('turns.jsonl').split('\n').filter(Boolean).length, awayLog: file('away/log.jsonl').split('\n').filter(Boolean).map((l) => JSON.parse(l).event).filter((e) => e !== 'queued').length });
const logFrom = (n) => readFileSync(rt().log, 'utf8').split('\n').slice(n).map((l) => l.replace(/^\S+ /, '').slice(0, 150)).filter(Boolean), logLen = () => readFileSync(rt().log, 'utf8').split('\n').length;
test('what comes back', { timeout: 900_000 }, async () => {
  process.env.SOULS_REPLICA_PKG = PKG; process.env.SOULS_HOME = home; let ran = 0; const none = { home, monitor: false, run: async () => { ran++; return { ok: true, started: true }; } };
  say('away on', JSON.stringify(await setMode({ home }, true, { harness: 'claude', command: '/bin/true', path: process.env.PATH })));
  const cases = {
    'automation-paused': () => say(JSON.stringify(souls('automation', 'pause').answer?.paused)),
    'away-cost-cap': () => { souls('automation', 'resume'); writeState(home, { ...readState(home), costCap: { tokensDay: 1000 } }); logWake(home, { wakeId: 'w_0' }, 'ended', { soul, turnId: 't_0', outcome: 'done', tokens: { total: 1100 } }); },
    'three-failed-starts': () => writeState(home, { ...readState(home), costCap: undefined, restingReason: 'three-failed-starts' }),
  };
  for (const [reason, set] of Object.entries(cases)) {
    say(`== ${reason}`); set();
    say('scheduled', JSON.stringify(souls('schedule', 'add', 'in 25s', `act walk:${named['the west chair']}`).answer?.added ?? null), 'a wake', JSON.stringify(souls('wake', 'add', 'idle', '1').answer?.added ?? souls('wake', 'list').answer?.rules?.length));
    const p = souls('plan', `act walk:${named['the chair in the square']}`, `act walk:${named['the west chair']}`).answer; say('plan', JSON.stringify(p?.plan ? { status: p.plan.status } : p));
    const listener = spawn(process.execPath, [CLI, 'next', '--within', '100s'], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] }); let heard = ''; listener.stdout.on('data', (d) => { heard += d; }); let end = null; listener.on('close', (c) => { end = { code: c, after: Date.now() }; });
    await sleep(1500); const before = { at: at(), plan: plan(), ...facts() }, pid = pidOf(), n = logLen(), t0 = Date.now();
    for (const x of pid) process.kill(x, 'SIGKILL'); await sleep(1500); say('killed', pid.length, 'running now', pidOf().length);
    const r = await dispatch(none); say('dispatch', JSON.stringify({ reason: r.reason, ms: Date.now() - t0 }), 'running now', pidOf().length, 'quit marker', existsSync(rt().quit));
    await sleep(45_000); const r2 = await dispatch(none); await sleep(15_000); const r3 = await dispatch(none);
    const st = await status(); say('a minute later', JSON.stringify({ reasons: [r2.reason, r3.reason], ran, processes: pidOf().length, sameOne: true, connected: st?.connected, before, after: { at: at(), plan: plan(), ...facts() } }));
    say('the listener', JSON.stringify({ code: end?.code, after_s: end ? Math.round((end.after - t0) / 1000) : null, said: heard.split('\n').filter(Boolean).map((l) => l.slice(0, 260)) })); if (!end) listener.kill('SIGKILL');
    say('its log', JSON.stringify(logFrom(n - 1).filter((l) => !/give-back|saved/.test(l)).slice(0, 30)));
    souls('plan', 'stop');
  }
  say('== the owner quits, and a Soul whose login the world refuses'); writeState(home, { ...readState(home), restingReason: 'three-failed-starts' }); souls('quit'); await sleep(1500); await dispatch(none); say('after quit', pidOf().length);
  const c = JSON.parse(file('credentials.json')), g = JSON.parse(file('config.json')), id = `s_${'ab'.repeat(16)}-1`; c.souls[id] = { local: { token: `soul-${id.slice(2)}.${'0'.repeat(64)}` } }; g.souls[id] = { name: 'Never', world: 'local' }; writeFileSync(join(home, 'credentials.json'), JSON.stringify(c), { mode: 0o600 }); writeFileSync(join(home, 'config.json'), JSON.stringify(g));
  await dispatch(none); await sleep(3000); say('a Soul with a refused login, never started here:', pidOf(id).length, 'process'); await request(runtimeOf(home, id).socket, { op: 'stop' }, 2000).catch(() => {}); await sleep(1000); await dispatch(none); say('ended with TERM and looked at again:', pidOf(id).length); for (const x of pidOf(id)) process.kill(x, 'SIGTERM');
  await setMode({ home }, false); await sleep(1000); for (const x of pidOf()) process.kill(x, 'SIGKILL'); await sleep(500); await dispatch(none); say('Away off: running', pidOf().length, 'turns started in all', ran);
});
'''
open('src/cli/r7-away.world.test.mjs','w').write(s)
