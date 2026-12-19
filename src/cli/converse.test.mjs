// Engine v2 E26 (#3329): `converse`'s words, the intents each sends, the events that tell a Soul of an invitation
// or a decline, and the offer's parameters as replica's WASM puts them on the wire. The wire tests run on the kit's
// release library (kit/lib, or SOULS_REPLICA_PKG). The frames they hand it are written here with cborg, the encoding
// profile's own reference library (the engine's v2/docs/encoding.md), never by the code under test, and the shapes
// they check by hand are the engine's: an id `[h'<scope>', counter]` (v2/docs/ids.md rule 3), an entry `{1: sequence,
// 2: at, 3: cause, 4: actor, 5: audience, 6: node, 7: changes, 8: events}` (v2/docs/effects.md rule 1), a view item
// frame `{31: item}` and an addressed item `{1: 9, 2: entry bytes, 3: words}` (replica's wasm.rs and speech.rs).

import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { encode as cbor } from 'cborg';
import { DEFAULT_PKG } from '../daemon/client.mjs';
import { KIND, MEMBER, OPENER, converseIntents, offerNote, turnSaid } from '../converse/converse.mjs';
import { pageText } from '../help/pages.mjs';
import { requestOf } from './souls.mjs';

const S = 'ab'.repeat(16);
const [me, other, place, conv] = [`${S}-2`, `${S}-3`, `${S}-1`, `${S}-9`];
const ctx = { ns: 'eden', place };
const scope = Buffer.from(S, 'hex');
const id = (n) => [scope, n];
const encode = (v) => Buffer.from(cbor(v));
const map = (o) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v]));

test('the command words: start, accept, decline, say (public and private), leave, list', () => {
  assert.deepEqual(requestOf(['converse', 'start', other, 'got', 'a', 'minute?']).req,
    { op: 'converse', do: 'start', with: other, words: 'got a minute?' });
  for (const d of ['accept', 'decline', 'leave']) {
    assert.deepEqual(requestOf(['converse', d, conv]).req, { op: 'converse', do: d, conversation: conv });
  }
  assert.deepEqual(requestOf(['converse', 'say', conv, 'hello', '--private']).req,
    { op: 'converse', do: 'say', conversation: conv, words: 'hello', private: true });
  assert.deepEqual(requestOf(['converse']).req, { op: 'converse', do: 'list' });
});

test('start offers the conversation and gives the opening line to the body asked alone', () => {
  assert.deepEqual(converseIntents({ do: 'start', with: other, words: 'got a minute?' }, ctx), [
    { verb: 'activity:offer', target: place, params: { 1: KIND, 2: OPENER, 3: [other] } },
    { verb: 'eden:whisper', target: other, words: 'got a minute?' },
  ]);
  assert.equal(converseIntents({ do: 'start', with: 'Bob' }, ctx).code, 'converse-names-a-body');
  assert.equal(converseIntents({ do: 'start', with: other }, { ns: 'eden', place: null }).code, 'converse-no-place');
});

test('accept, decline and leave name the conversation; a turn is public unless private', () => {
  for (const d of ['accept', 'decline', 'leave']) {
    assert.deepEqual(converseIntents({ do: d, conversation: conv }, ctx), [{ verb: `activity:${d}`, target: conv }]);
  }
  assert.deepEqual(converseIntents({ do: 'say', conversation: conv, words: 'hi all' }, ctx), [{ verb: 'eden:say', words: 'hi all' }]);
  assert.deepEqual(converseIntents({ do: 'say', conversation: conv, words: 'just us', private: true }, ctx),
    [{ verb: 'eden:say', target: conv, words: 'just us' }]);
  assert.deepEqual(converseIntents({ do: 'say', conversation: conv, words: 'still us' }, { ...ctx, privateOf: (id) => id === conv }),
    [{ verb: 'eden:say', target: conv, words: 'still us' }], 'a conversation made private stays so');
  assert.equal(converseIntents({ do: 'say', conversation: conv, words: ' ' }, ctx).code, 'words-empty-or-long');
  assert.equal(converseIntents({ do: 'dance' }, ctx).code, 'converse-unknown');
  assert.equal(MEMBER, 'souls:member');
});

// #8720: after a private turn there was no way back to aloud, and the answer did not say which a turn went out as.
// Now the flag is remembered for that conversation until the other is given, both ways, and every answer says which
// this turn was and how the next with no flag goes. `remember` keeps the flag as the daemon does (ops-together.mjs).
test('#8720: private, no flag, --aloud, no flag, --private: each flag holds until the other, and each answer says so', () => {
  assert.deepEqual(requestOf(['converse', 'say', conv, 'all', 'of', 'you', '--aloud']).req,
    { op: 'converse', do: 'say', conversation: conv, words: 'all of you', aloud: true });
  assert.equal(requestOf(['converse', 'say', conv, 'hi', '--loud']).refused, 'unknown-flag', 'a flag the command does not take');
  let kept = false;
  const privateOf = (id) => id === conv && kept;
  const turns = [
    [{ words: 'just us', private: true }, 'private'],
    [{ words: 'still just us' }, 'private'],
    [{ words: 'all of you', aloud: true }, 'aloud'],
    [{ words: 'still all of you' }, 'aloud'],
    [{ words: 'us again', private: true }, 'private'],
  ];
  for (const [t, way] of turns) {
    const req = { do: 'say', conversation: conv, ...t };
    const sent = converseIntents(req, { ...ctx, privateOf });
    assert.deepEqual(sent, [way === 'private' ? { verb: 'eden:say', target: conv, words: t.words } : { verb: 'eden:say', words: t.words }], `${t.words}: ${way}`);
    const answer = turnSaid(Boolean(sent[0].target));
    assert.equal(answer.said, way, `${t.words}: the answer says ${way}`);
    assert.match(answer.note, new RegExp(`next turn here with no flag is ${way} too`), `${t.words}: the note says how the next goes`);
    if (t.private) kept = true;
    if (t.aloud) kept = false;
  }
  assert.equal(turnSaid(Boolean(converseIntents({ do: 'say', conversation: conv, words: 'hi' }, ctx)[0].target)).said, 'aloud', 'a conversation never flagged is aloud');
  assert.match(turnSaid(true).note, /members alone hear it.*--aloud says it aloud/);
  assert.match(turnSaid(false).note, /the conversation's members hear it, and its words go on the public stream.*--private says it to the members alone/);
  assert.doesNotMatch(turnSaid(false).note, /all near/, 'a bystander hears no aloud turn (#5880)');
  assert.equal(converseIntents({ do: 'say', conversation: conv, words: 'which?', private: true, aloud: true }, ctx).code, 'converse-private-or-aloud');
});

test('#8720: --private and --aloud on any converse command but say, and on conversations, are refused, not ignored', () => {
  for (const words of [['converse', 'start', other, 'just us', '--private'], ['converse', 'accept', conv, '--aloud'], ['converse', 'list', '--private']]) {
    const r = requestOf(words);
    assert.equal(r.refused, 'converse-flag-on-say', words.join(' '));
    assert.match(r.detail, /converse say/);
  }
  assert.equal(requestOf(['conversations', '--private']).refused, 'unknown-flag');
});

test('#8720: the help, the command header and the command table teach --aloud and that the flag is remembered', () => {
  const talk = pageText('talk');
  assert.match(talk, /`--aloud`/);
  assert.match(talk, /remembered for that conversation until you pass the other flag/);
  assert.match(talk, /`said` is `aloud` or `private`/);
  assert.doesNotMatch(talk, /converse say[^\n]*all near/);
  for (const code of ['converse-private-or-aloud', 'converse-flag-on-say']) assert.match(talk, new RegExp(`\`${code}\``));
  const page = readFileSync(join(import.meta.dirname, '../../docs/commands.md'), 'utf8');
  const row = page.split('\n').find((l) => l.startsWith('| `converse` |'));
  assert.match(row, /\[--private\\\|--aloud\]/);
  assert.match(row, /remembered for that conversation until you pass the other flag/);
  assert.match(row, /`said`/);
  assert.doesNotMatch(row, /converse start <name\\\|id> "<text>" \[--private\]/);
  const header = readFileSync(join(import.meta.dirname, 'souls.mjs'), 'utf8');
  assert.match(header, /converse say <conversation id> "<text>" \[--private\|--aloud\]/);
  assert.match(header, /remembered for that conversation until\s+\/\/\s+you pass the other flag/);
  assert.doesNotMatch(header, /converse start <name\|body id> "<text>" \[--private\]/);
});

test('an invitation reaches the body asked; a decline or a lapse is named to the opener', () => {
  const ev = (name) => ({ name, fields: name === 'souls:offer' ? { 1: conv, 2: KIND, 3: [me], 4: 60_000_000, 5: other } : { 1: conv, 2: other, 3: [me] } });
  assert.deepEqual(offerNote(ev('souls:offer'), me), { kind: 'conversation', what: 'invited', conversation: conv, from: other });
  assert.equal(offerNote(ev('souls:offer'), other), null, 'its own offer is no invitation');
  assert.deepEqual(offerNote(ev('souls:offer-declined'), other), { kind: 'conversation', what: 'declined', conversation: conv });
  assert.deepEqual(offerNote(ev('souls:offer-lapsed'), other), { kind: 'conversation', what: 'lapsed', conversation: conv });
  // A lapse names those asked that did not answer (field 3): each is told, with who asked.
  assert.deepEqual(offerNote(ev('souls:offer-lapsed'), me), { kind: 'conversation', what: 'lapsed', conversation: conv, from: other });
  assert.equal(offerNote(ev('souls:offer-lapsed'), '0'.repeat(32) + '-7'), null, 'one the lapse does not name');
  assert.equal(offerNote(ev('souls:offer-declined'), me), null, 'another opener\'s decline');
  assert.equal(offerNote({ name: 'souls:said', fields: {} }, me), null);
});

test('the offer\'s bounded kind pin on the wire, the role as a name and bodies as ids', async () => {
  const pkg = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
  const wire = await import(pathToFileURL(join(pkg, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(pkg, 'replica_bg.wasm')) });
  const [offer] = converseIntents({ do: 'start', with: other }, ctx);
  const send = (params) => wire.wireIntent(Buffer.from(S, 'hex'), 2n, offer.verb, 1n, new Uint8Array(), 9n, offer.target,
    undefined, undefined, params);
  const bytes = Buffer.from(send(JSON.stringify(offer.params)));
  const plain = Buffer.from(send(undefined));
  // The kind splits its plain name and binary hash; every text stays at most 64 bytes.
  const [plainKind, pin] = KIND.split('@');
  const p = encode(map({ 1: [plainKind, Buffer.from(pin, 'hex')], 2: OPENER, 3: [id(3)] }));
  // By hand, from the profile: a map of three; 1: an array of two, text of 18 then bytes of 34 (58 22: the multihash's
  // 12 20 and its 32 bytes); 2: text of 12; 3: an array of one id, an array of two, bytes of 16 then 3.
  assert.equal(p.toString('hex'), 'a3' + '0182' + '72' + Buffer.from('souls:conversation').toString('hex') + '5822' + pin
    + '02' + '6c' + Buffer.from('souls:opener').toString('hex') + '038182' + '50' + S + '03');
  assert.ok(bytes.includes(p.subarray(1)), 'the parameters map, encoded as the world reads it');
  assert.ok(bytes.length > plain.length && !plain.includes(Buffer.from(KIND)));
  for (const kind of [KIND.slice(0, -1), KIND.replace('@1220', '@1320'), KIND.replace('@1220', '@1220A')]) {
    assert.throws(() => send(JSON.stringify({ ...offer.params, 1: kind })), /activity-kind-bad-pin/);
  }
  assert.throws(() => send(JSON.stringify({ ...offer.params, 2: 'x'.repeat(65) })), /intent.text-too-long/);
  assert.throws(() => wire.wireIntent(Buffer.from(S, 'hex'), 2n, 'eden:use', 1n, new Uint8Array(), 9n,
    offer.target, undefined, undefined, JSON.stringify(offer.params)), /intent.text-too-long/);
  assert.throws(() => send('{"one": 1}'), /params-not-numbered/);
  assert.throws(() => send('{"1": {"a": 1}}'), /param-unsupported/);
});

test('addressed activity frames reach offerNote while speech stays with wireHeard', async () => {
  const pkg = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
  const wire = await import(pathToFileURL(join(pkg, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(pkg, 'replica_bg.wasm')) });
  // An entry by body 1, its cause the world, its actor Soul body 3, public, no changes and one named event.
  const effect = (name, fields) => map({ 1: 41, 2: 9000, 3: map({ 1: 3 }), 4: map({ 1: 1, 2: id(3) }),
    5: map({ 1: 1 }), 6: id(1), 7: [], 8: [map({ 1: name, 2: fields })] });
  const frame = (item) => encode(map({ 31: encode(item) }));
  const addressed = (entry, words) => frame(map({ 1: 9, 2: encode(entry), ...(words ? { 3: words } : {}) }));
  // By hand: an id is an array of two, bytes of 16 then the counter; a frame is a map of one, key 31 (18 1f) to the
  // item's bytes; an addressed item a map of 9 (1: 9) to the entry's bytes; the entry's envelope as above.
  assert.equal(encode(id(3)).toString('hex'), '8250' + S + '03');
  const bare = encode(effect('souls:unrelated', map({ 1: 0 })));
  assert.equal(bare.toString('hex'), 'a8' + '011829' + '02192328' + '03a10103' + '04a20101028250' + S + '03' + '05a10101'
    + '068250' + S + '01' + '0780' + '0881a2016f' + Buffer.from('souls:unrelated').toString('hex') + '02a10100');
  const item = encode(map({ 1: 9, 2: bare }));
  assert.equal(item.subarray(0, 6).toString('hex'), 'a2010902' + '58' + bare.length.toString(16));
  assert.equal(frame(map({ 1: 9, 2: bare })).toString('hex'), 'a1181f58' + item.length.toString(16) + item.toString('hex'));
  const offer = effect('souls:offer', map({ 1: id(9), 2: KIND, 3: [id(2)], 4: 60000000, 5: id(3) }));
  const read = JSON.parse(wire.wireEntry(addressed(offer)));
  assert.equal(read.sequence, 41);
  assert.equal(read.actor, other);
  assert.deepEqual(offerNote(read.events[0], me), { kind: 'conversation', what: 'invited', conversation: conv, from: other });
  assert.equal(offerNote(read.events[0], other), null, 'the opener gets no invitation to itself');
  assert.deepEqual(JSON.parse(wire.wireEntry(frame(map({ 1: 1, 2: offer })))), read, 'ordinary entry decoding is preserved');
  for (const what of ['declined', 'lapsed']) {
    const answer = effect(`souls:offer-${what}`, map({ 1: id(9), 2: id(3), 3: [id(2)] }));
    const decoded = JSON.parse(wire.wireEntry(addressed(answer)));
    assert.deepEqual(offerNote(decoded.events[0], other), { kind: 'conversation', what, conversation: conv });
    // A decline concerns the opener alone; a lapse also the one it names (field 3, a list as `wireEntry` gives it).
    if (what === 'declined') assert.equal(offerNote(decoded.events[0], me), null, 'the decline concerns the opener alone');
    else assert.deepEqual(offerNote(decoded.events[0], me), { kind: 'conversation', what, conversation: conv, from: other }, 'the one that did not answer');
  }
  const said = effect('souls:said', map({ 1: map({ 21: id(8) }), 2: 3000, 3: [id(2)], 4: 1000000 }));
  const speech = addressed(said, Buffer.from('6869', 'hex'));
  assert.equal(wire.wireEntry(speech), '', 'onItem must continue to wireHeard for speech');
  assert.equal(wire.wireHeard(speech), `heard 41 9000 ${place} - 6869`);
  assert.equal(wire.wireEntry(addressed(effect('souls:unrelated', map({ 1: 0 })))), '', 'unrelated addressed events stay out');
  assert.equal(wire.wireEntry(frame(map({ 1: 6, 2: id(1) }))), '', 'other view items stay out');
});
