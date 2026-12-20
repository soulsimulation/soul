// soul#432: a rider's place to stand, as the daemon reads it, from the world's own bytes to the receipt. The refusal is
// the world's fixture line (replica fixtures/intents/stand.txt: a real `setdown.frame` with field 9, keys 3 and 4), read
// as the daemon's frame handler reads it (`wireFrame`, `answerParts`, `answerStand`), then given on a receipt read as
// the daemon gives it (`receiptStand`), with the ride's seats' courses (field 88) run by the library's own `courseAt`.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { encodeCourse } from '../check/aboard.mjs';
import { DEFAULT_PKG } from './client.mjs';
import { answerParts } from './refusal.mjs';
import { answerStand, receiptStand } from './stand-at.mjs';

const FIXTURE = readFileSync(new URL('../../test/fixtures/world-stand.txt', import.meta.url), 'utf8').trim().split('\n');
const bytes = (hex) => Uint8Array.from(Buffer.from(hex, 'hex'));
const S = 1_000_000;
const RIDE = `${'7d'.repeat(16)}-22`;

// The ride's seat 1, across and back at 1 m/s: 0.5 m over the place the world named (in the ride's axes) for 10 s,
// up to 30 m, 10 s there, and down again. Still at the low station from 0 to 10 s and again from 79 s (29.5 m each way).
const seatCourse = (at) => new Map([
  [1, [[[at[0], at[1] + 500_000, at[2]], 10 * S], [[at[0], 30 * S, at[2]], 10 * S]]],
  [2, 2], [3, S], [4, 0], [5, 1000 * S],
]);

test('soul#432: a rider\'s refusal from the world\'s bytes, to the receipt: aboard, and when its seat stops at the place', async () => {
  const wire = await import(pathToFileURL(join(DEFAULT_PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(DEFAULT_PKG, 'replica_bg.wasm')) });
  // The frame handler: the answer line, its kind, and its place
  const frame = bytes(FIXTURE[3]);
  const { kind, c, d } = answerParts(wire.wireFrame(frame));
  assert.deepEqual([kind, c, d], ['answer', '2', 'setdown.frame']);
  const stand = answerStand(c, frame);
  assert.equal(stand.on, RIDE);
  assert.deepEqual([stand.again, stand.carried], [true, true]);
  assert.equal(answerStand('1', frame), null, 'a receipt or any other answer carries no place');
  // The receipt read, with the copy's rider in seat 1 of the ride
  const courses = new Map([[1, seatCourse(stand.at)]]);
  // The library reads the course's bytes as the replica writes them: its seat at 20 s is on the way up
  const [, y20, , , vy20] = Array.from(wire.courseAt(encodeCourse(courses.get(1)), BigInt(20 * S)), Number);
  assert.deepEqual([y20, vy20], [stand.at[1] + 10_500_000, S], 'the library runs the course as written');
  const coursesOf = (id) => (id === RIDE ? courses : null);
  const read = (now, body = { parent: RIDE, slot: 1 }) => receiptStand(stand, { body, coursesOf, courseAt: wire.courseAt, now });
  assert.deepEqual(read(20 * S), { ...stand, aboard: true, stop_in_s: 59 }, 'down again at 79 s: 59 s from 20 s');
  assert.deepEqual(read(5 * S), { ...stand, aboard: true, stop_in_s: 0 }, 'it stands there now');
  assert.deepEqual(read(20 * S, { parent: RIDE, slot: 2 }), { ...stand, aboard: true }, 'no course for its seat: no time said');
  assert.deepEqual(read(20 * S, { parent: `${'7d'.repeat(16)}-1`, slot: undefined }), { ...stand, aboard: false }, 'off the ride');
  assert.equal(read(20 * S, null), stand, 'no body in the copy: nothing more said');
  // A place that is no rider's is given as it is
  const walk = answerStand('2', bytes(FIXTURE[1]));
  assert.equal(receiptStand(walk, { body: { parent: RIDE, slot: 1 }, coursesOf, courseAt: wire.courseAt, now: 0 }), walk);
});
