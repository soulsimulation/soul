
/** Every byte between the client and the gateway waits WAY ms, each way: a world far away. */
let WAY = 0; const trips = { up: 0, down: 0 };
function relay(to) {
  const [host, port] = to.split(':');
  const s = net.createServer((a) => {
    const b = net.connect(Number(port), host); a.setNoDelay(true); b.setNoDelay(true);
    const pass = (x, y, k) => { x.on('data', (d) => { trips[k]++; setTimeout(() => y.write(d), WAY); }); x.on('close', () => setTimeout(() => y.destroy(), WAY)); x.on('error', () => {}); };
    pass(a, b, 'up'); pass(b, a, 'down');
  });
  return new Promise((ok) => s.listen(0, 'localhost', () => { ok(`localhost:${s.address().port}`); s.unref(); }));
}
const runs = (args) => new Promise((ok) => {
  const t = performance.now(), p = spawn(process.execPath, [GOD, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: godHome, SOULS_REPLICA_PKG: PKG, BRAIN_MODE: 'fake' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let o = ''; p.stdout.on('data', (d) => { o += d; }); p.on('close', () => { let a; try { a = JSON.parse(o.trim().split('\n').at(-1)); } catch { a = { ok: false, code: 'unread', detail: o.slice(0, 200) }; } ok({ ms: Math.round(performance.now() - t), a }); });
});
const med = (v) => [...v].sort((x, y) => x - y)[v.length >> 1];
await begin();
const out = { things: process.env.THINGS ?? '0', rows: [] };
try {
  const desk = await runs(['place', 'eden:bench', '--in', ground, '--at', '10,10']), at = Object.values(desk.a.names ?? {})[0];
  if (!at) throw new Error(JSON.stringify(desk.a));
  for (const way of (process.env.WAYS ?? '0,80').split(',').map(Number)) {
    WAY = way; const T = {};
    const go = async (n, args) => { const r = await runs(args); (T[n] ??= []).push(r); if (r.a.ok === false) console.log(n, JSON.stringify(r.a).slice(0, 240)); await sleep(700); return Object.values(r.a.names ?? {})[0]; };
    for (let k = 0; k < Number(process.env.ROUNDS ?? 6); k++) {
      const made = [];
      await go('help (asks no world)', ['help']);
      made.push(await go('place at a spot', ['place', 'eden:bench', '--in', ground, '--at', `${-20 - k * 3},${20}`]));
      made.push(await go('place beside', ['place', 'eden:bench', '--beside', at, '--dir', 'e', '--dist', '3']));
      made.push(await go('place near', ['place', 'eden:bench', '--near', at]));
      if (made[0]) await go('move', ['move', made[0], '--at', `${-20 - k * 3},0,24`]);
      await go('take away', ['remove', made[0]]); 
      for (const id of made.slice(1)) if (id) await runs(['remove', id]);
      await sleep(500);
    }
    // many things of one place: 55 in one batch, and ten one by one
    for (let k = 0; k < 3; k++) {
      const spot = (i) => [-60 + (i % 11) * 3, 0, 60 + Math.floor(i / 11) * 3];
      const r = await runs(['batch', JSON.stringify(Array.from({ length: 55 }, (_, i) => ({ op: 'place', name: i + 1, kind: 'eden:bench', in: ground, at: spot(i) })))]);
      (T['55 things, one batch'] ??= []).push(r); if (r.a.ok === false) console.log('batch', JSON.stringify(r.a).slice(0, 300));
      await sleep(1500); const ids = Object.values(r.a.names ?? {});
      if (ids.length) await runs(['batch', JSON.stringify(ids.map((node) => ({ op: 'remove', node })))]);
      await sleep(1000);
      const t = performance.now(), ten = []; for (let i = 0; i < 10; i++) ten.push(await runs(['place', 'eden:bench', '--in', ground, '--at', `${-60 + i * 3},50`]));
      (T['10 things, one by one'] ??= []).push({ ms: Math.round(performance.now() - t), a: { ok: ten.every((x) => x.a.ok !== false) } });
      const made = ten.flatMap((x) => Object.values(x.a.names ?? {})); if (made.length) await runs(['batch', JSON.stringify(made.map((node) => ({ op: 'remove', node })))]);
      await sleep(1000);
    }
    for (const [n, v] of Object.entries(T)) { const row = { way, name: n, ms: med(v.map((x) => x.ms)), all: v.map((x) => x.ms), ok: v.every((x) => x.a.ok !== false) }; out.rows.push(row); console.log(String(way).padStart(3), n.padEnd(22), row.ms, JSON.stringify(row.all), row.ok ? '' : 'REFUSED'); }
  }
} finally { writeFileSync(process.env.OUT ?? 'far.json', JSON.stringify(out, null, 1)); WAY = 0; await end(); }
process.exit(0);
