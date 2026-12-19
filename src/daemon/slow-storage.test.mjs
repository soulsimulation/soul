// soulsimulation/soulsimulation#8668: on a runner whose disk stalled (#8638) each client's beat came 3.5 to 4.1 s
// apart. With every write under the Soul's home held 1000 ms (slow-storage-fixture.mjs) the daemon's beat comes as far
// apart (median 2 s, worst 4 s over 60 beats), and the loop is held only by the lines it appends to its own log
// (`daemon.log`) and trace (`trace.jsonl`): with those two files left as the disk takes them, every other write still
// held 1000 ms, the beat keeps its second. That is what this test keeps: a new write on the loop's way (in the beat or
// in a command's answer) makes the beat late here, and the held calls it names say where. The log and trace appends are
// the open finding on #8668, not hidden: they are spared by name below.
// No gateway is needed: the daemon's gateway refuses, and its beat and commands go on.

import { strict as assert } from 'node:assert';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { request } from './client.mjs';
import { beatCalls, spread, startSlow } from './slow-storage-fixture.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-slow-storage-'));
const kills = [];
after(async () => {
  for (const kill of kills) await kill();
  await removeDir(dir);
});

const BEATS = 12, WRITE_MS = 1000, LATE_MS = 500;

test('#8668: with writes held 1 s but the log and trace appends, the beat keeps its second, idle and answering', async () => {
  const d = await startSlow(join(dir, 'held', '.souls'), { writeMs: WRITE_MS, spare: ['daemon.log', 'trace.jsonl'] });
  kills.push(d.kill);
  const beats = () => d.records().filter((r) => r.k === 'beat' && r.gap !== null);
  const from = beats().length;
  // Commands asked meanwhile: `status`, and a wake rule added, whose answer waits for its save on the saver's thread.
  for (let i = 0; beats().length < from + BEATS; i++) {
    await (i % 4 === 0
      ? request(d.rt.socket, { op: 'wake', do: 'add', rule: { when: { event: `test:slow-${i}` }, why: 'A save under slow storage' } }, 60_000)
      : request(d.rt.socket, { op: 'status' }, 60_000));
    await new Promise((ok) => setTimeout(ok, 250));
  }
  const records = d.records(), seen = beats().slice(from), gaps = spread(seen.map((b) => b.gap));
  const held = Object.keys(beatCalls(records)).filter((c) => !/^(statSync|existsSync|readFileSync|readdirSync|lstatSync) /.test(c));
  assert.deepEqual(held, [], `no write is held inside a beat: ${held.join(', ')}`);
  assert.ok(gaps.worst < 1000 + LATE_MS, `each beat within ${LATE_MS} ms of its second: ${JSON.stringify(gaps)}; held on the loop: ${
    JSON.stringify(records.filter((r) => r.k === 'call' && r.thread === 'loop').map((r) => `${r.call} ${r.site}`).slice(-12))}`);
  // The holds were real: the saver's writes, on its own thread, each took the stall.
  assert.ok(records.some((r) => r.k === 'call' && r.thread !== 'loop' && r.call === 'fsyncSync' && r.ms >= WRITE_MS - 50), 'the saver\'s flush was held');
});
