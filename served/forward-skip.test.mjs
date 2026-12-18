// soulsimulation/soulsimulation#7088, D3's skip: a home installed as the start page says, moved from the first build to the
// fourth in one step, on the client's default check (40 s). served/forward.test.mjs says what the checks are; this
// scenario is its own file so the runner runs it beside the others (soulsimulation/soulsimulation#8618).
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { DEFAULT_CHECK_MS, forwardSuite, skip, V } from '../test/forward.mjs';

const { forward, startPage, done } = forwardSuite([V[0], V[3]]);

test('D3: a skip from the first build to the fourth passes the same checks, on the client\'s default check', { skip, timeout: 300_000 }, async (t) => {
  assert.equal(process.env.SOULS_CLIENT_CHECK_MS, undefined, 'the default check is the client\'s own');
  assert.equal(DEFAULT_CHECK_MS, 40_000);
  const h = await startPage('skipper', 'skip', t, { checkMs: null });
  await forward(h, V[3], `D3 skip ${V[0]} to ${V[3]}`);
  done();
});
