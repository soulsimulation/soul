// soulsimulation/soulsimulation#9535: one way to look after one Soul, some or all, on a real local world with a scripted
// session (tools/client-eval/director/one-way.mjs): it starts with one Soul, gets a second while it waits, then four,
// with the same three commands throughout.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { oneWay } from '../../tools/client-eval/director/one-way.mjs';

test('one Soul, a second paired while it waits, then four: one listener, the same commands, each message in its own Soul\'s turn once', async () => {
  const r = await oneWay({ log: (l) => console.log(l) });
  assert.deepEqual([r.messages.length, r.lost, r.listeners], [9, 0, 1], JSON.stringify(r)); // 1; 1 and 2; 1 and 4
  assert.ok(r.messages.every((m) => m.closed && !m.again), JSON.stringify(r.messages));
  assert.deepEqual(r.forms, ['<name> ack', '<name> turn', 'ack', 'next', 'turn'], 'nothing new to learn but the name in front');
  assert.ok(r.says.length && r.says.at(-1).includes('Wren') && r.says.at(-1).includes('Juniper'), 'the owner is told of every Soul of the run');
});
