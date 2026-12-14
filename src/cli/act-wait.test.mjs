// soulsimulation/soulsimulation#8261: what an act's answer says of its length (`actEnd`, act-wait.mjs), with no world.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { actEnd } from './act-wait.mjs';

// A short sit was answered "about 1800 s left": the world's 30-minute limit read as
// its length, so an agent told it sat for half an hour saw it stand after seconds. The answer gives the length the act
// will really last (the world's expected end, else the length its form repeats for), and the limit only as a limit.
test('#8261: a sit answered at once gives its own length, and the world\'s limit only as a limit', async () => {
  const at = (s) => new Date(Date.now() + s * 1000).toISOString();
  const ask = (accepted) => async (r) => (r.op === 'act-end-line' ? { ok: true, sequence: 7 }
    : { ok: true, receipt: { sequence: 7, answers: [{ answer: 'accepted', ...accepted }, ...(r.quiet ? [] : [{ answer: 'receipt' }])] }, ...(r.quiet ? { mail: [], listener: true } : {}) });
  const limit = { left_s: 1800, ends_by: at(1800) };
  // a sit whose form sits 45 s: about 45 s, the limit by its end
  const sit = await actEnd(ask(limit), { ok: true, sequence: 7, sent: true, lasts_s: 45 }, { early: true, sleep: async () => {} });
  assert.equal(sit.phase, 'running');
  assert.ok(Math.abs(sit.left_s - 45) <= 1, `its own length: ${sit.left_s}`);
  assert.doesNotMatch(sit.detail, /1800|1799/);
  assert.equal(sit.ends_by, limit.ends_by, 'the limit, as the latest it ends');
  // the world says nothing of its length: none is claimed, the limit is only a limit
  const plain = await actEnd(ask(limit), { ok: true, sequence: 7, sent: true }, { early: true, sleep: async () => {} });
  assert.equal(plain.left_s, undefined, JSON.stringify(plain));
  assert.ok(Math.abs(plain.limit_s - 1800) <= 1);
  assert.match(plain.detail, /at the latest/);
  assert.doesNotMatch(plain.detail, /about 1[78]\d\d s/);
  // a sit that lasts 10 s is not answered early: it is waited for to its end, on a clock that moves as it sleeps (soul#316:
  // the real one spun a minute here)
  let t = Date.now();
  const short = await actEnd(ask(limit), { ok: true, sequence: 7, sent: true, lasts_s: 10 }, { early: true, now: () => t, sleep: async (ms) => { t += ms; } });
  assert.equal(short.phase, 'done');
});
