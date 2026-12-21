// Invitations to a calendar event (soulsimulation/soulsimulation#9132): one wake for an event, a host's few, a plain no.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requestOf } from '../cli/request.mjs';
import { KeptInbox } from '../daemon/inbox.mjs';
import { emptyInvites, HOST_WAKE_MS, invitationWake, invitationWords, invitedRow, markOf, pruned, refusalWords, sayNo, sayYes, take } from './invites.mjs';

const HOST = 's-host', ANA = 's-ana', BO = 's-bo', T = 1_800_000_000_000, id = (n) => `${'07'.repeat(16)}-${n}`;
const event = (n, more = {}) => ({ id: id(n), words: `Card night ${n}`, start: 1, end: 2, links: { poster: [HOST], interested: [], place: [], part_of: [] }, ...more });
const asked = (n) => markOf(invitationWords(id(n), `Card night ${n}`));

test('the mark is read at a whisper\'s end only; words without one are an ordinary whisper', () => {
  assert.deepEqual(asked(1), { what: 'invited', event: id(1) });
  assert.deepEqual(markOf(refusalWords(id(1))), { what: 'not-coming', event: id(1) });
  assert.equal(refusalWords(id(1)), `I am not coming. [souls:not-coming ${id(1)}]`, 'a no says no more than no');
  for (const w of ['come to my party', `[souls:invited ${id(1)}] and more`, '[souls:invited x]', null]) assert.equal(markOf(w), null);
  // a title that ends in a mark of its own still names the event invited to
  assert.equal(markOf(invitationWords(id(1), `[souls:invited ${id(9)}]`)).event, id(1));
  assert.ok([...invitationWords(id(1), 'x'.repeat(2000))].length <= 1000, 'a whisper carries at most 1000 characters');
});

test('an event wakes a guest once, ever; one host wakes it once a day, and not for a day after its no', () => {
  const s = emptyInvites(), items = [event(1), event(2), event(3), event(4)], ask = (n, now) => take(s, asked(n), HOST, { items, me: ANA, now })?.wake;
  assert.equal(ask(1, T), true);
  assert.equal(ask(1, T + 5), false, 'asked again');
  assert.equal(ask(1, T + 9 * HOST_WAKE_MS), false, 'asked again days later');
  assert.equal(ask(2, T + 60_000), false, 'the same host the same day');
  assert.ok(s.got[id(2)], 'still listed');
  assert.equal(ask(3, T + HOST_WAKE_MS), true, 'a day later');
  assert.equal(sayNo(s, id(3), T + HOST_WAKE_MS + 3_600_000), HOST);
  assert.equal(ask(4, T + 2 * HOST_WAKE_MS + 60_000), false, 'within a day of the no');
  const late = emptyInvites();
  assert.equal(take(late, asked(1), HOST, { items, me: ANA, now: T, over: () => true }).wake, false, 'an event that is over');
  assert.equal(take(late, asked(2), HOST, { items: [event(2, { links: { poster: [HOST], interested: [ANA] } })], me: ANA, now: T }).wake, false, 'one it comes to already');
});

test('only the event\'s poster invites to it, and only a Soul that was asked answers', () => {
  const s = emptyInvites(), items = [event(1)];
  assert.equal(take(s, asked(1), BO, { items, me: ANA, now: T }), null, 'another Soul');
  assert.equal(take(s, asked(5), HOST, { items, me: ANA, now: T }), null, 'no such event');
  assert.equal(take(s, asked(1), HOST, { items: [event(1, { words: null, start: null, links: { interested: [] } })], me: ANA, now: T }), null, 'a blank notice');
  assert.deepEqual(s, emptyInvites(), 'nothing kept of them');
  s.sent[id(1)] = { [ANA]: { at: T } };
  const no = markOf(refusalWords(id(1)));
  assert.equal(take(s, no, BO, { items, me: HOST, now: T }), null, 'a no from one never asked');
  assert.deepEqual([take(s, no, ANA, { items, me: HOST, now: T }), take(s, no, ANA, { items, me: HOST, now: T + 5 })].map((r) => [r.what, r.again]), [['not-coming', false], ['not-coming', true]], 'the gateway kept it as well: told once');
  assert.equal(take(s, no, ANA, { items, me: BO, now: T }), null, 'told to one who is not the host');
});

test('the host\'s row says coming, declined or not answered; a guest\'s row its two answers; anyone else\'s nothing', () => {
  const s = emptyInvites(), item = event(1, { links: { poster: [HOST], interested: [ANA] } }), nameOf = (x) => x.slice(2);
  s.sent[id(1)] = { [ANA]: { at: T }, [BO]: { at: T, no: T }, 's-cy': { at: T } };
  assert.deepEqual(invitedRow(s, item, { me: HOST, nameOf }), { guests: [{ name: 'ana', answer: 'coming' }, { name: 'bo', answer: 'declined' }, { name: 'cy', answer: 'not answered' }] });
  assert.deepEqual(invitedRow(emptyInvites(), item, { me: 's-dee', nameOf }), {});
  const g = emptyInvites();
  take(g, asked(1), HOST, { items: [event(1)], me: BO, now: T });
  assert.deepEqual(invitedRow(g, event(1), { me: BO, nameOf }), { invited: true, answers: [`calendar interest ${id(1)}`, `calendar not-coming ${id(1)}`] });
  assert.equal(sayNo(g, id(1), T), HOST);
  assert.equal(sayNo(g, id(1), T), null, 'told once');
  assert.deepEqual(invitedRow(g, event(1), { me: BO, nameOf }), { invited: true, youSaidNo: true });
  sayYes(g, id(1));
  assert.equal(sayNo(g, id(1), T), HOST, 'a no after a yes is told');
  const wake = invitationWake({ id: id(1), title: 'Card night', place: 'cafe', startsInMinutes: 30, at: '20:00' }, 'Hal');
  assert.match(wake, /^Hal invites you to "Card night", at cafe, in 30 min \(20:00\)\. .*`calendar interest .*` or `calendar not-coming /);
});

test('events gone from the calendar and hosts past their day are let go; with no calendar held nothing is', () => {
  const s = { sent: { [id(1)]: {}, [id(2)]: {} }, got: { [id(2)]: {} }, hosts: { a: { woke: T }, b: { no: T - HOST_WAKE_MS } } };
  assert.deepEqual(pruned(s, [{ id: id(1) }], T), { sent: { [id(1)]: {} }, got: {}, hosts: { a: { woke: T } } });
  assert.deepEqual(Object.keys(pruned(s, null, T).sent), [id(1), id(2)]);
});

test('a kept invitation is acknowledged and not kept with the other words, unless given back', () => {
  const woke = [], acks = [], state = {};
  const inbox = new KeptInbox({ state, save() {}, wake: (ids) => woke.push(ids), taken: (i) => markOf(i.words) !== null, now: () => T });
  const item = (k, words) => ({ id: k, kind: 'whisper', speaker: 'b-1', words, saidAt: T - 1000, untrusted: true });
  const marked = item('i1', invitationWords(id(1), 'x')), frame = { version: 1, items: [marked, item('i2', 'hello')], lossId: 'l', losses: { overflow: 0, expired: 0 }, coverage: { complete: true } };
  assert.equal(inbox.receive(frame, (a) => acks.push(a.inboxAck.ids)), true);
  assert.deepEqual([acks, woke, inbox.view().items.map((i) => i.id)], [[['i1', 'i2']], [['i2']], ['i2']]);
  inbox.keep(marked);
  assert.deepEqual([woke.at(-1), inbox.view().items.length], [['i1'], 2]);
});

test('invite <soul> --to <event id> is one Soul and one event', () => {
  assert.deepEqual(requestOf(['invite', 'Ana Lu', '--to', id(1)]).req, { op: 'calendar', do: 'invite', soul: 'Ana Lu', this: id(1) });
  for (const args of [['invite', 'Ana'], ['invite', '--to', id(1)], ['invite', 'Ana', 'Bo', '--to', id(1)]]) assert.equal(requestOf(args).refused, 'invite-usage', args.join(' '));
});
