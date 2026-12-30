// `god try` in the daemon (soulsimulation/soulsimulation#11555), with a stand-in for the kit and the world: a client whose kit, or
// whose world, is from before the question says so, and never waits, sends an act or says that one was done.
import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { rowsOf } from '../brief/copy.mjs';
import { tryOf } from '../creator/try.mjs';
import { bind as bindIntents } from './intents.mjs';
import { bind, creatorOp, unreadEdits } from './ops-creator.mjs';

const S = '5b'.repeat(16), A = `${S}-7`, B = `${S}-8`, ME = `${'5a'.repeat(16)}-1`;

/** A creator's daemon beside two bells: `world(sequence, waiting)` answers what is sent. */
function yard(t, world, { wire: more = {}, actor = 'creator' } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'souls-try-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const copy = { roots: () => '{}', record: () => null }, rows = rowsOf(copy), kinds = { 'yard:bell': { forms: { ring: {}, lift: {} } } }, sent = [], editsWaiting = new Map();
  for (const [id, name] of [[A, 'low bell'], [B, 'high bell']]) rows.set(id, { id, parent: null, kind: 'yard:bell', name });
  const state = { sequence: 0 }, seat = { world: 'local', grant: { actor, counter: 1 } }, daemon = { copyVersion: '00', signedIn: true };
  const wire = { wireIntent: (...a) => Buffer.from(`${a[2]} ${a[6]}`), wireTry: (...a) => Buffer.from(`try ${a[4].split(' ').map((h) => Buffer.from(h, 'hex')).join(' + ')} x${a[5]}`), wireFrame: () => 'answer - - 1 - - -', ...more };
  bindIntents({ NS: 'yard', ME, copy, groundIn: () => A, heldKinds: () => kinds, state, movesOf: new Map(), seat, daemon, driveCtx: () => ({}), findOne: () => null, findRows: () => [], arrivalNow: () => null, unreachedNow: () => null, wire });
  bind({ ageAfter: async () => 0, closing: (a) => a, copy, creatorTrace: { add() {} }, editsWaiting, home, heldKinds: () => kinds, INTENT_MOST: 1024, note() {}, queued: [], save() {}, scope: '', seat, state, unhex: () => new Uint8Array(),
    send: (bytes, sequence) => { sent.push(String(bytes)); queueMicrotask(() => world(sequence, editsWaiting)); }, wire, daemon });
  return { sent, waiting: editsWaiting, ask: (...words) => creatorOp(tryOf(words)) };
}
const tried = (s, w) => w.get(s)({ tried: { stand_in: ME, ran_ms: 5000, cut_short: false, left_out: 0, rows: [{ act: 0, answer: '00', from_ms: 0, to_ms: 1500, changes: [{ at_ms: 1000, did: 'set', id: B, kind: 'yard:bell', field: 'rung', from: false, to: true }] }] } });

test('#11555: the acts go as one question, and what came of them is told by the names here', async (t) => {
  const y = yard(t, tried), a = await y.ask(`ring:${A}`, '--then', `lift:${B}`, '--again', '3');
  assert.deepEqual([a.ok, a.tried[0].done, a.tried[0].happened], [true, true, ['1 s: "high bell" rung: no -> yes']]);
  assert.deepEqual([y.sent, y.waiting.size], [[`try yard:ring ${A} + yard:lift ${B} x3`], 0]);
});

test('#11555: a kit without the question, and a world without it, are said to be that', async (t) => {
  const kit = yard(t, tried, { wire: { wireTry: undefined } }), a = await kit.ask(`ring:${A}`);
  assert.deepEqual([a.ok, a.code, kit.sent], [false, 'try.unavailable', []]);
  // a world before the question refuses its bytes unread, under no sequence: as the daemon hands that on
  const world = yard(t, (_, w) => { for (const s of unreadEdits(w)) w.get(s)(w.get(s).unread ?? { kept: null }); }), b = await world.ask(`ring:${A}`);
  assert.deepEqual([b.ok, b.code, b.tried, world.waiting.size], [false, 'try.unavailable', undefined, 0]);
});

test('#11555: a world that has no room says so, and a Soul\'s home asks nothing', async (t) => {
  const busy = await yard(t, (s, w) => w.get(s)({ answer: 2, reason: 'try.busy' })).ask(`ring:${A}`);
  assert.deepEqual([busy.ok, busy.code], [false, 'try.busy']);
  const soul = yard(t, tried, { actor: 'soul' });
  assert.deepEqual([(await soul.ask(`ring:${A}`)).code, soul.sent], ['edit.not-the-creator', []]);
});

test('#11555: two acts in one, an act on nothing and an act on what is not there send nothing', async (t) => {
  const y = yard(t, tried);
  assert.equal((await creatorOp({ op: 'try', acts: [[`ring:${A}`, `lift:${B}`]], again: 1 })).code, 'try.one-each');
  assert.equal((await y.ask('wave')).code, 'try.no-thing');
  assert.equal((await y.ask('ring:the middle bell')).ok, false);
  assert.deepEqual(y.sent, []);
});
