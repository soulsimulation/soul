// `say --to` says whether that Soul heard it (soulsimulation/soulsimulation#8719): the field read from the world's own
// frames, as it encodes them, and the say's answer against a world that sends it and one that does not.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { encode } from 'cborg';
import { decode } from '../brief/copy.mjs';
import { DEFAULT_PKG } from './client.mjs';
import { bodyIn, heardTo, intentBehind, intentOf, refusedSay, saidTo, toldOf } from './said-to.mjs';

const S = '2b'.repeat(16), id = (n) => [Buffer.from(S, 'hex'), n], text = (n) => `${S}-${n}`;
const map = (o) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v]));
/** The speaker's own copy, as the world frames it: `{31: {1: 9, 2: entry, 3: words, 4: others who heard, 5: 1|0}}`. */
function copyFrame(intent, heard) {
  const entry = encode(map({ 1: 41, 2: 9000, 3: map({ 1: 1, 2: id(intent) }), 4: map({ 1: 1, 2: id(3) }), 5: map({ 1: 1 }), 6: id(1), 7: [],
    8: [map({ 1: 'souls:said', 2: map({ 1: map({ 21: id(8) }), 2: 5000, 3: [], 4: 1000000, ...(heard === undefined ? {} : { 5: id(2) }) }) })] }));
  return encode(map({ 31: encode(map({ 1: 9, 2: entry, 3: Buffer.from('hi'), 4: 1, ...(heard === undefined ? {} : { 5: heard }) })) }));
}
const read = (frame) => { const item = decode(decode(frame).get(31)); return [intentBehind(decode(item.get(2))), heardTo(item)]; };
const receipt = (intent) => decode(encode(map({ 1: map({ 1: 7 }), 2: map({ 1: map({ 1: 1, 2: id(3) }), 2: 12, 3: 1, 4: id(intent), 5: [] }) })));
const refused = decode(encode(map({ 1: map({ 1: 7 }), 2: map({ 1: map({ 1: 1, 2: id(3) }), 2: 12, 3: 2, 4: 'intent.no-words' }) })));

test('the field is read from the own copy: heard, not heard, and an older world that does not say', () => {
  assert.deepEqual(read(copyFrame(70, 1)), [text(70), true]);
  assert.deepEqual(read(copyFrame(70, 0)), [text(70), false]);
  assert.deepEqual(read(copyFrame(70)), [text(70), null]);
  assert.equal(heardTo(map({ 1: 9, 5: 2 })), null, 'a value it does not know says nothing');
  assert.equal(intentBehind(map({ 3: map({ 1: 3 }) })), null, 'an entry the world caused has no intent');
  assert.equal(intentBehind(null), null);
  assert.equal(intentOf(receipt(70)), text(70));
  assert.equal(intentOf(refused), null);
});

test('the kit\'s wireHeard line keeps its six parts, with or without the field at its end', async () => {
  const pkg = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, wire = await import(pathToFileURL(join(pkg, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(pkg, 'replica_bg.wasm')) });
  const line = `heard 41 9000 ${text(1)} - 6869`;
  assert.equal(wire.wireHeard(copyFrame(70)), line);
  for (const h of [0, 1]) assert.ok([line, `${line} ${h}`].includes(wire.wireHeard(copyFrame(70, h))), 'a kit from before the field, or one with it');
});

test('a world that says: heard or not, whichever of the receipt and the copy comes first', async () => {
  for (const [sent, heard] of [[1, true], [0, false]]) for (const copyFirst of [true, false]) {
    const t = saidTo(), told = t.wait(12), [intent, h] = read(copyFrame(70, sent));
    t.copied(text(69), !h); // another line of this Soul's own
    if (copyFirst) t.copied(intent, h);
    t.answered(12, intentOf(receipt(70)));
    if (!copyFirst) t.copied(intent, h);
    assert.equal(await told, heard);
    assert.equal(t.any(), false);
  }
});

test('two says at once are each told of their own line', async () => {
  const t = saidTo(), a = t.wait(12), b = t.wait(13);
  t.copied(text(71), false);
  t.answered(12, text(70));
  t.answered(13, text(71));
  t.copied(text(70), true);
  assert.deepEqual(await Promise.all([a, b]), [true, false]);
});

test('not known: an older world, a refusal and silence each end the wait with nothing said', async () => {
  const older = saidTo(), a = older.wait(12);
  older.answered(12, text(70));
  older.copied(...read(copyFrame(70)));
  assert.equal(await a, null);
  const no = saidTo(), b = no.wait(12);
  no.answered(12, intentOf(refused));
  assert.equal(await b, null);
  const quiet = saidTo({ within: 20 }), c = quiet.wait(12);
  quiet.answered(12, text(70));
  assert.equal(await c, null);
  quiet.copied(text(70), true); // too late: nothing waits, nothing is kept
  assert.equal(quiet.any(), false);
});

test('only a body is named to the world: a thing, or an id the copy does not hold, is not', () => {
  assert.equal(bodyIn({ kind: 'souls:body' }), true);
  assert.equal(bodyIn({ kind: `souls:body@1220${'ab'.repeat(32)}` }), true);
  assert.equal(bodyIn({ kind: 'eden:bench' }), false);
  assert.equal(bodyIn(undefined), false);
});

test('the answer: heard, not heard with what to do next, and as before when it is not known', () => {
  assert.deepEqual(toldOf(null, text(2)), {});
  assert.deepEqual(toldOf(true, text(2)), { heard: true });
  const not = toldOf(false, text(2));
  assert.equal(not.heard, false);
  assert.match(not.note, /Go nearer and say it again/);
  assert.ok(not.note.includes(`whisper ${text(2)} "<words>"`), not.note);
});

test('soulsimulation#8747: a refusal inside the wait is given with its reason and the next step, not only `sent`', async () => {
  const t = saidTo(), told = t.wait(12), said = { kind: 'answer', answer: 2, reason: 'say.to-not-a-body' };
  t.answered(12, intentOf(refused), said);
  assert.deepEqual(await told, { refused: said });
  const a = refusedSay(said, 'Bo');
  assert.deepEqual([a.ok, a.phase, a.code], [false, 'refused', 'say.to-not-a-body']);
  assert.match(a.next, /^nobody heard it: Bo is not there to be spoken to now: `look`/);
  const other = refusedSay({ reason: 'words.too-long', detail: 'at most 500' }, 'Bo');
  assert.deepEqual([other.code, other.detail], ['words.too-long', 'at most 500']);
  assert.match(other.next, /mend what the detail says, then say it again/);
});
