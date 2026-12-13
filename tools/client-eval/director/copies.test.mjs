// soulsimulation/soulsimulation#7239: copies.mjs reads a Linux process's TCP bytes from `ss`, and a daemon's sync counts as
// what they counted across a minute.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { delta, ssOf } from './copies.mjs';

test('ss: the bytes of one process\'s sockets, by local and peer address', () => {
  const text = [
    'ESTAB 0 0 127.0.0.1:40000 127.0.0.1:8443 users:(("node",pid=41,fd=21))',
    '\t cubic wscale:7,7 rto:204 bytes_sent:1200 bytes_acked:1200 bytes_received:56000 segs_out:10',
    'ESTAB 0 0 127.0.0.1:40002 127.0.0.1:8443 users:(("node",pid=412,fd=22))',
    '\t cubic bytes_sent:9 bytes_received:9',
    'ESTAB 0 0 127.0.0.1:40004 127.0.0.1:8443 users:(("node",pid=41,fd=23))',
    '\t cubic bytes_acked:7 bytes_received:3',
  ].join('\n');
  assert.deepEqual([...ssOf(text, 41)], [['127.0.0.1:40000 127.0.0.1:8443', { in: 56000, out: 1200 }], ['127.0.0.1:40004 127.0.0.1:8443', { in: 3, out: 7 }]]);
});

test('delta: counts and counts by name, less their earlier values', () => {
  assert.deepEqual(delta({ follows: 2, notApplied: { 'change-3': 1 }, on: true }, { follows: 5, notApplied: { 'change-3': 4, timers: 2 }, on: true }),
    { follows: 3, notApplied: { 'change-3': 3, timers: 2 }, on: true });
});
