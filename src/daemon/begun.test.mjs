// What the owner's `automation pause` holds of the client's own sends, and what it lets end: a drive under way keeps its
// steering and its brake, and a timed act that has got up first is done; a new act without a turn is not sent.
import { strict as assert } from 'node:assert';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { rowsOf } from '../brief/copy.mjs';
import { Wakes } from '../wake/wake.mjs';
import { setAutomation } from '../wake/turns.mjs';
import { Away } from './away.mjs';
import { bind, sendIntent } from './intents.mjs';

test('paused: nothing new goes without a turn, what is under way ends, and the owner\'s own act goes', () => {
  const home = mkdtempSync(join(tmpdir(), 'begun-')), wakes = new Wakes('s_a', { home }), sent = [];
  const copy = { roots: () => '{}' };
  rowsOf(copy);
  const awayControl = new Away({ state: {}, wakes, save: () => {}, barrier: () => null, mail: () => [] });
  awayControl.sent = () => {};
  bind({ NS: 'dev', copy, groundIn: () => null, heldKinds: () => ({}), state: { sequence: 0 }, movesOf: new Map(), nextNumber: () => 1, seat: { grant: { counter: 1 } },
    daemon: { signedIn: true }, awayControl, receiptSent() {}, send() {}, requestAuthority: { getStore: () => null }, wire: { wireIntent: (...xs) => { sent.push(xs[2]); } } });
  const go = (verb, how) => sendIntent([verb], { target: '', ...how });
  setAutomation(home, { paused: true });
  assert.throws(() => go('dev:clap', { automatic: true }), { code: 'automation-paused' });
  go('carrier:stop', { automatic: true, begun: true });
  go('dev:clap', {});
  assert.deepEqual(sent, ['carrier:stop', 'dev:clap']);
});
