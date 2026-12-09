// #5921: the daemon's events as `stream` lines, the kinds a stream prints, and the owner's kept listening answer.
import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { STREAM_ALL, STREAM_FATAL, STREAM_KINDS, kindsOf, lineOf, listeningOf, mailLine, setListening, wakeLine } from './stream-lines.mjs';
import { assertMode } from '../../tools/lib/mode.mjs';

test('an owner message and a wake are lines with their stable ids; replay marks the ones printed at start', () => {
  assert.deepEqual(mailLine({ id: 'm_9', text: 'walk back inside', at: 17 }, { serving: true, replay: true }),
    { kind: 'mail', id: 'm_9', text: 'walk back inside', at: 17, serving: true, serve: 'act <act> --for m_9, or ack m_9 "<reply>" --close done|failed', replay: true });
  assert.deepEqual(lineOf({ kind: 'mail', id: 'm_1', text: 'run', at: 3 }).replay, undefined, 'a live one is not replay');
  assert.deepEqual(wakeLine({ wakeId: 'wake-12', rule: 'w3', why: 'Ada arrives', count: 2, untrusted: true }),
    { kind: 'wake', wakeId: 'wake-12', rule: 'w3', why: 'Ada arrives', count: 2, untrusted: true, urgent: true, try: 'look, then act on why, or end the turn' });
  assert.equal(wakeLine({ wakeId: 'wake-1', intentionId: 'i7', why: 'kept inbox' }, { replay: true }).intention, 'i7');
});

test('words said to this Soul by name or whispered are called; other words are heard; both untrusted', () => {
  const ctx = { name: 'Freeman' };
  assert.deepEqual(lineOf({ kind: 'heard', from: 'Ada', words: 'Freeman, over here', whisper: false }, ctx),
    { kind: 'called', from: 'Ada', words: 'Freeman, over here', whisper: false, untrusted: true, urgent: true, try: 'say "<reply>"' });
  assert.equal(lineOf({ kind: 'heard', from: 'Ada', words: 'psst', whisper: true }, ctx).kind, 'called');
  assert.equal(lineOf({ kind: 'heard', from: 'Ada', words: 'Freemanly weather', whisper: false }, ctx).kind, 'heard', 'a whole word only');
  assert.equal(lineOf({ kind: 'heard', from: 'Ada', words: 'nice day', whisper: false }, ctx).untrusted, true);
});

test('an offer is an invite with its answer; an activity word is a member line', () => {
  const hug = lineOf({ kind: 'together', what: 'offered', touch: 'hug', offer: 'o_4', from: 'Ada' });
  assert.deepEqual(hug, { kind: 'invite', what: 'offered', word: 'hug', from: 'Ada', offer: 'o_4', try: 'together accept o_4 | together decline o_4', untrusted: true });
  assert.match(lineOf({ kind: 'conversation', what: 'invited', conversation: 'c_2', from: 'Bo' }).try, /^converse accept c_2/);
  assert.match(lineOf({ kind: 'carry', what: 'offered', offer: 'k_1', from: 'Bo' }).try, /^carry accept k_1/);
  assert.equal(lineOf({ kind: 'conversation', what: 'declined', conversation: 'c_2', who: 'Bo' }).try, undefined, 'an answer to my own needs none');
  assert.deepEqual(lineOf({ kind: 'activity', what: 'joined', activity: 'a_1', who: 'Ada' }), { kind: 'member', what: 'joined', activity: 'a_1', who: 'Ada', untrusted: true });
});

test('an act sent for a message ends as an act-end line; any other act end is no line', () => {
  const ctx = { forOf: (s) => (s === 57 ? 'm_9' : undefined), closed: (id) => (id === 'm_9' ? 'done' : null) };
  assert.deepEqual(lineOf({ kind: 'answer', sequence: 57, answer: 1 }, ctx), { kind: 'act-end', sequence: 57, for: 'm_9', phase: 'done', closed: 'done' });
  assert.deepEqual(lineOf({ kind: 'answer', sequence: 57, answer: 2, reason: 'seat.taken' }, ctx).reason, 'seat.taken');
  assert.equal(lineOf({ kind: 'answer', sequence: 57, answer: 3 }, ctx), null, 'accepted is not an end');
  assert.equal(lineOf({ kind: 'answer', sequence: 58, answer: 1 }, ctx), null);
});

test('the daemon\'s own life is a daemon line, a refused token a fatal error, anything else no line', () => {
  assert.deepEqual(lineOf({ kind: 'reconnected', gap_ms: 4200, say: '…' }), { kind: 'daemon', what: 'reconnected', gap_ms: 4200 });
  assert.equal(lineOf({ kind: 'disconnected', why: 'behind' }).why, 'behind');
  assert.equal(lineOf({ kind: 'replaced', detail: 'x' }).what, 'replaced');
  assert.deepEqual([lineOf({ kind: 'token-refused' }).kind, lineOf({ kind: 'token-refused' }).fatal], ['error', true]);
  assert.ok(STREAM_FATAL.has('token-refused') && !STREAM_FATAL.has('daemon-not-answering'));
  assert.equal(lineOf({ kind: 'synced' }), null);
});

test('--kinds picks some, --all adds heard, member and calendar, an unknown kind is refused by name', () => {
  assert.deepEqual(kindsOf(undefined).kinds, STREAM_KINDS);
  assert.deepEqual(kindsOf(undefined, true).kinds, STREAM_ALL);
  assert.deepEqual(kindsOf('mail,wake').kinds, ['mail', 'wake']);
  assert.deepEqual(kindsOf('mail,nope'), { refused: 'stream-kinds', detail: `--kinds takes some of ${STREAM_ALL.join(',')}, not nope` });
  assert.equal(kindsOf('').refused, 'stream-kinds');
});

test('D2: the owner\'s answer is kept in the Soul\'s folder, private, and changed by a later answer', () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'souls-listening-')), 'souls', 's_x');
  assert.equal(listeningOf(dir), null, 'not asked yet');
  assert.deepEqual(setListening(dir, 'yes', 0), { answer: 'yes', at: '1970-01-01T00:00:00.000Z' });
  assert.equal(listeningOf(dir).answer, 'yes');
  setListening(dir, 'no');
  assert.equal(listeningOf(dir).answer, 'no');
  assertMode(join(dir, 'listening.json'), 0o600);
  assert.equal(setListening(dir, 'maybe'), null);
  assert.equal(JSON.parse(readFileSync(join(dir, 'listening.json'), 'utf8')).answer, 'no', 'an answer that is not one leaves it');
});

test('souls#7174: lines that should interrupt the agent are urgent, with what to do; the rest are news', () => {
  // The owner's new words: urgent until an act or a plan serves them.
  const fresh = mailLine({ id: 'm_3', text: 'come back', at: 1 });
  assert.deepEqual([fresh.urgent, fresh.try, fresh.serve], [true, fresh.serve, 'act <act> --for m_3, or ack m_3 "<reply>" --close done|failed']);
  assert.equal(mailLine({ id: 'm_3', text: 'come back', at: 1 }, { serving: true }).urgent, undefined, 'served: news');
  // A whisper answers by whisper; a prayer's answer is called too.
  assert.equal(lineOf({ kind: 'heard', from: '7', words: 'psst', whisper: true }, { name: 'Wren' }).try, 'whisper 7 "<reply>"');
  assert.equal(lineOf({ kind: 'heard', from: '7', words: 'nice day', whisper: false }, { name: 'Wren' }).urgent, undefined, 'words not for it: news');
  assert.equal(lineOf({ kind: 'prayer-answered', quoted: { answer: 'yes' } }).urgent, true);
  // An act of the agent's the world refused is urgent; one its own newer move or stop ended is news; done is news.
  const ctx = { forOf: () => null, closed: () => null, superseded: (s) => s === 41 };
  assert.deepEqual(lineOf({ kind: 'answer', sequence: 40, answer: 2, reason: 'seat.taken' }, ctx), { kind: 'act-end', sequence: 40, for: null, phase: 'refused', reason: 'seat.taken', closed: null, urgent: true, try: 'receipt 40' });
  assert.equal(lineOf({ kind: 'answer', sequence: 41, answer: 2, reason: 'claim-taken' }, ctx).urgent, undefined);
  assert.equal(lineOf({ kind: 'answer', sequence: 40, answer: 4, reason: 'completed' }, ctx).urgent, undefined);
  assert.equal(lineOf({ kind: 'answer', sequence: 40, answer: 4, reason: 'blocked' }, ctx).urgent, true, 'resolved, not achieved');
  // A plan or routine that stopped for the agent is urgent; its end or a pause for the owner's message is news.
  const plan = (what) => wakeLine({ wakeId: 'w', rule: 'plan:p1', why: 'x', plan: { id: 'p1', status: what === 'finished' ? 'done' : 'paused', what } });
  for (const what of ['refused', 'overdue', 'unconfirmed']) assert.deepEqual([plan(what).kind, plan(what).urgent, plan(what).try], ['plan', true, 'plan go | plan go --skip | plan stop'], what);
  assert.equal(plan('wake').urgent, true);
  for (const what of ['finished', 'ended', 'owner']) assert.equal(plan(what).urgent, undefined, what);
});
