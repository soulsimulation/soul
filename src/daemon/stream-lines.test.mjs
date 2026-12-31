// #5921: the daemon's events as `stream` lines, the kinds a stream prints, and the owner's kept listening answer.
import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { STREAM_ALL, STREAM_FATAL, STREAM_KINDS, kindsOf, lineOf, listeningOf, mailLine, needsTurn, setListening, wakeLine, newerActOf, markNewer } from './stream-lines.mjs';
import { assertMode } from '../../tools/lib/mode.mjs';

test('an owner message and a wake are lines with their stable ids; replay marks the ones printed at start', () => {
  assert.deepEqual(mailLine({ id: 'm_9', text: 'walk back inside', at: 17 }, { serving: true, replay: true }),
    { kind: 'mail', id: 'm_9', text: 'walk back inside', at: 17, serving: true, serve: 'act <act> --for m_9, or ack m_9 "<reply>" --close done|failed', replay: true });
  assert.deepEqual(lineOf({ kind: 'mail', id: 'm_1', text: 'run', at: 3 }).replay, undefined, 'a live one is not replay');
  assert.deepEqual(wakeLine({ wakeId: 'wake-12', rule: 'w3', why: 'Ada arrives', count: 2, untrusted: true }),
    { kind: 'wake', wakeId: 'wake-12', rule: 'w3', why: 'Ada arrives', count: 2, untrusted: true, try: 'look, then act on why, or end the turn' });
  assert.equal(wakeLine({ wakeId: 'wake-1', intentionId: 'i7', why: 'kept inbox' }, { replay: true }).intention, 'i7');
});

test('words said to this Soul by name or whispered are called; other words are heard; both untrusted', () => {
  const ctx = { name: 'Freeman' };
  assert.deepEqual(lineOf({ kind: 'heard', from: 'Ada', words: 'Freeman, over here', whisper: false }, ctx),
    { kind: 'called', from: 'Ada', words: 'Freeman, over here', whisper: false, untrusted: true, try: 'say "<reply>"' });
  assert.equal(lineOf({ kind: 'heard', from: 'Ada', words: 'psst', whisper: true }, ctx).kind, 'called');
  assert.equal(lineOf({ kind: 'heard', from: 'Ada', words: 'Freemanly weather', whisper: false }, ctx).kind, 'heard', 'a whole word only');
  assert.equal(lineOf({ kind: 'heard', from: 'Ada', words: 'nice day', whisper: false }, ctx).untrusted, true);
});

test('words heard say who spoke by name, beside the id; an id the copy does not name stays alone', () => {
  const ctx = { name: 'Freeman', nameOf: (id) => ({ 'b-6': 'Ada' })[id] ?? null, gathering: () => 'table-1' };
  assert.deepEqual(lineOf({ kind: 'heard', from: 'b-6', words: 'Freeman, over here', whisper: false }, ctx),
    { kind: 'called', from: 'b-6', name: 'Ada', words: 'Freeman, over here', whisper: false, untrusted: true, try: 'say "<reply>"' });
  const whisper = lineOf({ kind: 'heard', from: 'b-6', words: 'psst', whisper: true }, ctx);
  assert.deepEqual([whisper.name, whisper.try], ['Ada', 'whisper b-6 "<reply>"'], 'a whisper back still goes to the id');
  const near = lineOf({ kind: 'heard', from: 'b-6', words: 'nice day', whisper: false }, ctx);
  assert.deepEqual([near.kind, near.name, near.gathering], ['heard', 'Ada', 'table-1']);
  assert.equal('name' in lineOf({ kind: 'heard', from: 'b-7', words: 'nice day', whisper: false }, ctx), false);
});

test('#9110: a member out of reach of the part its crew holds has a turn, with where to stand and the command; not in a build the world runs', () => {
  const e = { kind: 'activity', what: 'hold-out-of-reach', activity: 'crew-1', load: 'part-1', stand_at: [3.2, -1], next: 'you do not hold it yet: stand at 3.2,-1 with your hands free (`carry grip part-1 <left|right>`): your hands go on when you arrive' };
  const line = lineOf(e);
  assert.deepEqual(line, { kind: 'member', what: 'hold-out-of-reach', activity: 'crew-1', stand_at: [3.2, -1], untrusted: true, try: e.next });
  assert.equal(needsTurn(line), true);
  for (const ctx of [{ worldRuns: () => true }, { memberActivity: () => 'build-1' }]) assert.equal(needsTurn(lineOf(e, ctx)), false, 'the world walks it');
});

test('soulsimulation#9552: a kept hold is news with its words, and a turn only where there is a command; not in a build the world runs', () => {
  const e = { kind: 'activity', what: 'hold-kept', activity: 'crew-1', load: 'part-1', why: 'member-gone', note: 'it stays up' };
  assert.deepEqual(lineOf(e), { kind: 'member', what: 'hold-kept', activity: 'crew-1', why: 'member-gone', note: 'it stays up', untrusted: true });
  assert.equal(needsTurn(lineOf(e)), false);
  const alone = { ...e, next: 'let go: `leave crew-1`' };
  assert.deepEqual([lineOf(alone).try, needsTurn(lineOf(alone))], [alone.next, true]);
  for (const ctx of [{ worldRuns: () => true }, { memberActivity: () => 'build-1' }]) assert.equal(needsTurn(lineOf(alone, ctx)), false);
});

test('soulsimulation#9552: a member gone whom this Soul may not see is news in words, with nobody named', () => {
  const e = { kind: 'activity', what: 'gone', activity: 'crew-1', note: 'a member is gone' }, line = lineOf(e);
  assert.deepEqual(line, { kind: 'member', what: 'gone', activity: 'crew-1', note: 'a member is gone', untrusted: true });
  assert.equal(needsTurn(line), false);
});

test('an offer is an invite with its answer; an activity word is a member line', () => {
  const hug = lineOf({ kind: 'together', what: 'offered', touch: 'hug', offer: 'o_4', from: 'Ada' });
  assert.deepEqual(hug, { kind: 'invite', what: 'offered', word: 'hug', from: 'Ada', offer: 'o_4', try: 'together accept o_4 | together decline o_4', untrusted: true });
  assert.match(lineOf({ kind: 'conversation', what: 'invited', conversation: 'c_2', from: 'Bo' }).try, /^converse accept c_2/);
  assert.match(lineOf({ kind: 'carry', what: 'offered', offer: 'k_1', from: 'Bo' }).try, /^carry accept k_1/);
  const end = lineOf({ kind: 'carry', what: 'offered', offer: 'k_1', from: 'Bo', yours: { load: 'ab-7', end: 'back', name: 'long bench' } }); // #12147
  assert.equal(end.note, 'your end is the back of "long bench": once you have accepted, `carry grip ab-7 back` walks you there');
  assert.match(end.try, /^carry accept k_1/);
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

test('souls#7174: a line that needs a turn carries its command (`try`); news carries none, and a default stream prints only the first', () => {
  // The owner's new words, until an act or a plan serves them.
  const fresh = mailLine({ id: 'm_3', text: 'come back', at: 1 });
  assert.deepEqual([fresh.try, needsTurn(fresh)], ['act <act> --for m_3, or ack m_3 "<reply>" --close done|failed', true]);
  assert.equal(mailLine({ id: 'm_3', text: 'come back', at: 1 }, { serving: true }).try, undefined, 'served: news');
  assert.ok(!('urgent' in fresh), 'no urgent flag');
  // A whisper answers by whisper; words not for it are news; a prayer's answer is a call.
  assert.equal(lineOf({ kind: 'heard', from: '7', words: 'psst', whisper: true }, { name: 'Wren' }).try, 'whisper 7 "<reply>"');
  assert.equal(needsTurn(lineOf({ kind: 'heard', from: '7', words: 'nice day', whisper: false }, { name: 'Wren' })), false);
  assert.equal(needsTurn(lineOf({ kind: 'prayer-answered', quoted: { answer: 'yes' } })), true);
  // An act of the agent's the world refused needs a turn; one its own newer move or stop ended, or one done, is news.
  const ctx = { forOf: () => null, closed: () => null, superseded: (s) => s === 41 };
  assert.deepEqual(lineOf({ kind: 'answer', sequence: 40, answer: 2, reason: 'seat.taken' }, ctx), { kind: 'act-end', sequence: 40, for: null, phase: 'refused', reason: 'seat.taken', closed: null, try: 'receipt 40' });
  assert.equal(needsTurn(lineOf({ kind: 'answer', sequence: 41, answer: 2, reason: 'claim-taken' }, ctx)), false);
  assert.equal(needsTurn(lineOf({ kind: 'answer', sequence: 40, answer: 4, reason: 'completed' }, ctx)), false);
  assert.equal(needsTurn(lineOf({ kind: 'answer', sequence: 40, answer: 4, reason: 'blocked' }, ctx)), true, 'resolved, not achieved');
  // Got up, and still on the way to where it will stand: the end of the rise says so.
  assert.equal(lineOf({ kind: 'answer', sequence: 40, answer: 1 }, { ...ctx, landing: (s) => (s === 40 ? 'getting off: the world is still taking you to where you will stand' : null) }).landing, 'getting off: the world is still taking you to where you will stand');
  assert.ok(!('landing' in lineOf({ kind: 'answer', sequence: 41, answer: 1 }, ctx)));
  // Every plan hand-back says what it asks; an invitation its answer; the connection's news nothing.
  const plan = (what) => wakeLine({ wakeId: 'w', rule: 'plan:p1', why: 'x', plan: { id: 'p1', status: what === 'finished' ? 'done' : 'paused', what } });
  for (const what of ['refused', 'overdue', 'unconfirmed']) assert.deepEqual([plan(what).kind, plan(what).try], ['plan', 'plan go | plan go --skip | plan stop'], what);
  for (const what of ['wake', 'owner', 'finished', 'ended']) assert.equal(needsTurn(plan(what)), true, what);
  assert.equal(needsTurn(lineOf({ kind: 'together', what: 'offered', touch: 'hug', offer: 'o_4', from: 'Ada' })), true);
  assert.equal(needsTurn(lineOf({ kind: 'conversation', what: 'declined', conversation: 'c_2', who: 'Bo' })), false);
  assert.equal(needsTurn(lineOf({ kind: 'reconnected', gap_ms: 10 })), false);
  assert.equal(needsTurn(lineOf({ kind: 'token-refused' })), true, 'a fatal error');
  // An activity this Soul joined ended: its turn, the world's `leave` when it names one; another's join is news.
  assert.equal(lineOf({ kind: 'activity', what: 'ended', activity: 'a-1', next: 'it is over: `leave a-1`' }).try, 'leave a-1');
  // #8306: an exit the world refused: `leave` while this Soul still holds its place as the line is handed over;
  // already out, it is an ordinary end.
  {
    const e = { kind: 'activity', what: 'not-released', activity: 'a-1', why: 'field_differs', over: true }, home = 'tell your owner how it went, or end the turn';
    const held = lineOf(e, { holds: (id) => id === 'a-1' }), out = lineOf(e, { holds: () => false });
    assert.deepEqual([held.what, held.why, held.try], ['not-released', 'field_differs', 'leave a-1']);
    assert.deepEqual([out.what, out.try, out.why], ['ended', home, undefined], 'no refusal named to one that is out');
    assert.equal(lineOf(e).try, 'leave a-1', 'not asked yet (the queue): as held');
  }
  assert.equal(needsTurn(lineOf({ kind: 'activity', what: 'ended', activity: 'a-1' })), true);
  assert.equal(needsTurn(lineOf({ kind: 'activity', what: 'joined', activity: 'a-1', who: 'b' })), false);
});

test('soulsimulation#8522: an event\'s end the world lets each holder out at says so in words, names the event and its end, and never asks for leave', () => {
  const event = { id: 'ev-1', title: 'A dance tonight', ended_at: '18:52' }, home = 'tell your owner how it went, or end the turn';
  const e = { kind: 'activity', what: 'ended', activity: 'a-1', why: 'entry-ended', over: true, event };
  for (const holds of [undefined, () => true, () => false]) {
    const l = lineOf(e, holds ? { holds } : {});
    assert.equal(l.try, home, 'no `leave`: the world lets the holder out itself, and refuses a leave once it has (`not-joined`)');
    assert.deepEqual(l.event, event);
    assert.match(l.note, /^the event "A dance tonight" ended at 18:52, so it is over for everyone there: /);
    assert.match(l.note, holds?.() === false ? /you have been let out of your place at a-1/ : /the world is letting you out of your place/);
    assert.doesNotMatch(l.note, /`leave/);
    assert.equal(needsTurn(l), true, 'a turn: the agent is told');
  }
  // A queued line asked again as it is handed: let out by then, and still the event's words.
  const out = lineOf({ ...lineOf(e), kind: 'activity' }, { holds: () => false });
  assert.deepEqual(out, lineOf(e, { holds: () => false }));
  // An end whose timed thing the copy holds no calendar item for still says the time is up, with no `leave`.
  const bare = lineOf({ ...e, event: undefined }, { holds: () => true });
  assert.deepEqual([bare.try, bare.note.startsWith('the time of what was held there ended, so it is over')], [home, true]);
  assert.equal(needsTurn(lineOf({ kind: 'activity', what: 'ended', activity: 'a-1' })), true);
  assert.equal(needsTurn(lineOf({ kind: 'activity', what: 'joined', activity: 'a-1', who: 'b' })), false);
});

test('souls#7175: a mail line carries what its words name, ready to send', () => {
  const meant = [{ id: 'b-1', name: 'bench', act: 'act sit:b-1 --for m_2 --wait' }];
  assert.deepEqual(mailLine({ id: 'm_2', text: 'sit on the bench', at: 5, meant }).meant, meant);
  assert.equal('meant' in mailLine({ id: 'm_3', text: 'hello', at: 6, meant: [] }), false);
  assert.equal(mailLine({ id: 'm_2', text: 'sit on the bench', at: 5, meant }).try, 'act <act> --for m_2, or ack m_2 "<reply>" --close done|failed', 'still its command (souls#7174)');
});

test('souls#7921: a turn that came to this Soul is a member line with its command, which `next` queues and hands once, as a word said to it', async () => {
  const { NextQueue } = await import('./next-queue.mjs');
  const { unchargedWhy } = await import('../wake/turns.mjs');
  const thing = `${'ab'.repeat(16)}-90`;
  const l = lineOf({ kind: 'turn', what: 'your-turn', thing, name: 'chess table', role: 'black', yours: `yours to send here: move_black, resign_black (\`act <verb>:${thing}\`)`, note: 'your turn' });
  assert.deepEqual(l, { kind: 'member', what: 'your-turn', activity: thing, name: 'chess table', role: 'black', yours: `yours to send here: move_black, resign_black (\`act <verb>:${thing}\`)`,
    note: 'your turn', untrusted: true, try: 'your turn: send one of yours now (the commands are in yours)' });
  assert.equal(needsTurn(l), true);
  assert.ok(STREAM_ALL.includes(l.kind), 'a default stream (every kind, the lines that need a turn) prints it');
  // a card table's turn (a link passed round, souls#6485) has no acts named: look first
  // soulsimulation#9141: another member's turn is news: no `try`, so it wakes nobody's `next` and no default stream
  assert.deepEqual(lineOf({ kind: 'turn', what: 'turn-passed', thing, had: 'Bo', has: 'Cy', why: 'left', note: "turn: Bo left; Cy's turn" }),
    { kind: 'member', what: 'turn-passed', activity: thing, had: 'Bo', has: 'Cy', why: 'left', note: "turn: Bo left; Cy's turn", untrusted: true });
  assert.match(lineOf({ kind: 'turn', what: 'your-turn', thing, note: 'your turn' }).try, /^your turn: `look`, then send your move at /);
  const q = new NextQueue();
  assert.equal(q.add(l, 0), true);
  const handed = q.hand(1);
  assert.equal(handed.length, 1);
  assert.equal(handed[0].what, 'your-turn');
  assert.deepEqual(q.hand(2), [], 'handed once');
  assert.equal(unchargedWhy([l]), 'its turn in a game');
});

test('#8373: a move of this Soul\'s that opened is a member line with its command, which `next` hands once', async () => {
  const { NextQueue } = await import('./next-queue.mjs');
  const { unchargedWhy } = await import('../wake/turns.mjs');
  const thing = `${'ab'.repeat(16)}-91`;
  const l = lineOf({ kind: 'move', what: 'your-move', thing, name: 'see saw', moves: ['push_off_end_1'], command: `act push_off_end_1:${thing}`, note: 'your move' });
  assert.deepEqual(l, { kind: 'member', what: 'your-move', activity: thing, name: 'see saw', moves: ['push_off_end_1'], untrusted: true, try: `your move: \`act push_off_end_1:${thing}\`` });
  assert.equal(needsTurn(l), true);
  const q = new NextQueue();
  assert.equal(q.add(l, 0), true);
  assert.equal(q.hand(1).length, 1);
  assert.deepEqual(q.hand(2), [], 'handed once');
  assert.equal(unchargedWhy([l]), 'its move at a thing it holds a place at');
});

test('soulsimulation/soulsimulation#8310: sit, rise, dance, then the sit\'s late act-end: the line says a newer act came after it', () => {
  // The acts this Soul sent, as the daemon keeps them: a sit (3), a rise (4), a word said (5, no act) and a dance (6).
  const sent = [{ sequence: 3, verbs: ['eden:sit'] }, { sequence: 4, verbs: ['eden:rise'] }, { sequence: 5, verbs: ['souls:say'], words: true }, { sequence: 6, verbs: ['eden:dance'] }];
  const ctx = { forOf: () => null, closed: () => null, newer: (s) => newerActOf(sent, s) };
  const end = lineOf({ kind: 'answer', sequence: 3, answer: 1 }, ctx);
  assert.deepEqual(end, { kind: 'act-end', sequence: 3, for: null, phase: 'done', closed: null, newer: { sequence: 6, act: 'dance' },
    note: '`dance` (6) was sent after this act: the Soul is not doing this now' });
  // The newest act's own end says nothing of the kind; a word said is no act.
  assert.equal(lineOf({ kind: 'answer', sequence: 6, answer: 1 }, ctx).newer, undefined);
  assert.equal(newerActOf(sent.slice(0, 3), 4), null);
  // A `stop` is named as what the agent typed.
  assert.deepEqual(newerActOf([{ sequence: 3, verbs: ['eden:sit'] }, { sequence: 4, verbs: ['souls:cancel'] }], 3), { sequence: 4, act: 'stop' });
  // Queued before the newer acts went (a listener that reads it later): marked when it is handed, never dropped.
  const early = lineOf({ kind: 'answer', sequence: 3, answer: 1 }, { forOf: () => null, closed: () => null, newer: () => null });
  assert.equal(early.newer, undefined);
  assert.deepEqual(markNewer(early, ctx.newer).newer, { sequence: 6, act: 'dance' });
  assert.equal(markNewer({ kind: 'mail', id: 'm_1' }, ctx.newer).newer, undefined);
});

test('#8395: a world-run child ending is news, unless the world directs a leave', async () => {
  const { memberNotes } = await import('../together/members.mjs');
  const { NextQueue } = await import('./next-queue.mjs');
  const [ended] = memberNotes({ node: 'child', removed: ['child'], events: [{ name: 'souls:activity-left' }] }, []);
  const ctx = { memberActivity: (id) => id === 'child' ? 'parent' : undefined };
  assert.deepEqual(lineOf(ended, ctx),
    { kind: 'member', what: 'ended', activity: 'child', parent_activity: 'parent', untrusted: true });
  assert.equal(needsTurn(lineOf(ended, ctx)), false);
  const queue = new NextQueue();
  assert.equal(queue.add(lineOf(ended, ctx)), false);
  assert.deepEqual(queue.hand(), []);
  assert.equal(lineOf({ ...ended, activity: 'ordinary' }, ctx).try, 'tell your owner how it went, or end the turn');
  assert.equal(lineOf({ ...ended, next: 'it is over' }, ctx).try, 'leave child');
});
