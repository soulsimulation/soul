// K26 (soulsimulation/soulsimulation#6077), souls#6567: the Codex recipe's relay is the client's own `next --relay codex`, one
// command in the one shape; its run is tested in src/wake/relay.test.mjs (the world run with Codex's model is
// `kit.mjs run --harness codex.mjs`).
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { orders, relay } from './codex.mjs';

test('the relay is one client command: next --relay codex, with no shell around it', () => {
  assert.equal(relay('node eden.mjs', 's_w'), 'node eden.mjs next --relay codex --soul s_w');
  for (const s of ['sh -c', '$(', '&&', 'codex queue', ';']) assert.ok(!relay('node eden.mjs', 's_w').includes(s), s);
});

test('the standing orders give the relay, the escalation and the turn\'s last step', () => {
  const o = orders('node eden.mjs', 's_w');
  assert.match(o, /require_escalated/);
  assert.ok(o.includes(relay('node eden.mjs', 's_w')));
  assert.match(o, /last step of every turn/);
  assert.doesNotMatch(o, /sh -c/);
});
