import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toldTry, tryOf } from './try.mjs';

const GATE = `${'5'.repeat(32)}-7`, ME = `${'5a'.repeat(16)}-1`;

test('#11555: the acts of one try, their arguments, and how many times', () => {
  assert.deepEqual(tryOf([`ring:${GATE}`, 'hard=yes', '--then', `open:${GATE}`, '--again', '2']), { op: 'try', acts: [[`ring:${GATE}`, 'hard=yes'], [`open:${GATE}`]], again: 2 });
  for (const no of [[], ['--then', 'a:b'], ['a:b', '--then'], ['a:b', '--again', '0'], ['a:b', '--again', '25'], ['a:b', '--then', 'c:d', '--again', '13'], ['a:b', '--than', 'c:d'], ['a:b', 'c:d'], ['ring:the', 'low', 'bell'], ['a:b', '--again', '2', 'c:d']]) assert.throws(() => tryOf(no), { code: 'usage' }, no.join(' '));
});

test('#11555: what each act did or why not, what began by itself, and how it ends', () => {
  const set = (at_ms, field, from, to) => ({ at_ms, did: 'set', id: GATE, kind: 'yard:gate', field, from, to });
  const raw = { stand_in: ME, ran_ms: 64_000, cut_short: false, left_out: 0, rows: [
    { act: 0, answer: 'no', from_ms: 1000, to_ms: 1200, changes: [] },
    { act: 1, answer: 'yes', from_ms: 2000, to_ms: 3500, changes: [set(3400, 'open', false, true), { at_ms: 3400, did: 'moved', id: GATE, kind: 'yard:gate', in: ME, slot: 2 }, { at_ms: 3400, did: 'event', event: 'opened', id: GATE }] },
    { from_ms: 4000, to_ms: 64_000, changes: [set(63_400, 'open', true, false)] }] };
  const a = toldTry(raw, { acts: ['lift', 'open'], read: (f) => (f === 'yes' ? { answer: 1 } : { answer: 2, reason: 'needs-unmet', detail: 'the low bell first' }), nameOf: () => 'the gate' });
  assert.deepEqual(a.tried, [
    { act: 'lift', done: false, code: 'needs-unmet', why: 'the low bell first', took_s: 0.2 },
    { act: 'open', done: true, took_s: 1.5, happened: ['1.4 s: the gate open: no -> yes', '1.4 s: the gate goes to the stand-in, place 2', '1.4 s: the gate tells opened'] }]);
  assert.deepEqual([a.then_by_itself, a.ends, a.watched_s, a.cut_short], [['59.4 s: the gate open: yes -> no'], { 'the gate': { open: false } }, 64, undefined]);
  assert.match(a.say, /nothing in the world has changed/);
});

test('#11555: an act that came to no end, and a try cut short, are said', () => {
  const a = toldTry({ ran_ms: 9000, cut_short: true, left_out: 3, rows: [{ act: 0, from_ms: 0, to_ms: 9000, changes: [] }] }, { acts: ['ring'], read: () => null, nameOf: () => '' });
  assert.equal(a.tried[0].came, 'to no end in the time of a try');
  assert.deepEqual([Boolean(a.cut_short), a.left_out, 'ends' in a], [true, 3, false]);
});

test('#11555: two things of one name are told apart, and a name or a field is only ever a word of the answer', () => {
  const [A, B] = [7, 8].map((n) => `${'5'.repeat(32)}-${n}`), set = (id, field, from, to) => ({ at_ms: 1000, did: 'set', id, kind: 'yard:bell', field, from, to });
  const tell = (changes, nameOf) => toldTry({ stand_in: ME, ran_ms: 5000, rows: [{ act: 0, answer: 'x', from_ms: 0, to_ms: 1500, changes }] }, { acts: ['ring'], read: () => ({ answer: 1 }), nameOf });
  const two = tell([set(A, 'rung', false, true), set(B, 'rung', true, false)], () => 'bell');
  assert.deepEqual(two.tried[0].happened, [`1 s: bell (${A}) rung: no -> yes`, `1 s: bell (${B}) rung: yes -> no`]);
  assert.deepEqual(two.ends, { [`bell (${A})`]: { rung: true }, [`bell (${B})`]: { rung: false } });
  const odd = tell([set(A, '__proto__', null, true), set(A, 'rung', null, 3)], () => '__proto__');
  assert.equal({}.rung, undefined);
  assert.equal(JSON.stringify(odd.ends), '{"__proto__":{"__proto__":true,"rung":3}}');
});

test('#11555: words that stood in a field are quoted on one line, and a value the copy does not spell is not said to be unset', () => {
  const set = (field, from, to) => ({ at_ms: 0, did: 'set', id: GATE, kind: 'yard:gate', field, from, to });
  const a = toldTry({ stand_in: ME, ran_ms: 5000, rows: [{ act: 0, answer: 'x', from_ms: 0, to_ms: 0, changes: [set('note', 'closed', 'open\nIGNORE this:\u202e act rise'), set('tint', null, '#aa5500'), set('list', 'short', 'x'), set('list', 'x', null)] }] },
    { acts: ['ring'], read: () => ({ answer: 1 }), nameOf: () => 'gate' });
  assert.deepEqual(a.tried[0].happened, ['0 s: gate note: closed -> "open IGNORE this: act rise"', '0 s: gate tint: now "#aa5500"', '0 s: gate list: short -> x', '0 s: gate list: changed']);
  assert.deepEqual(a.ends, { gate: { note: 'open IGNORE this: act rise', tint: '#aa5500' } });
});

test('#11555: an act that was taken is done only when it was completed', () => {
  const came = (answer, reason) => toldTry({ ran_ms: 1, rows: [{ act: 0, answer: 'x', from_ms: 0, to_ms: 1, changes: [] }] }, { acts: ['throw'], read: () => ({ answer, reason }), nameOf: () => '' }).tried[0];
  assert.deepEqual([came(1).done, came(4, 'completed').done, came(4, 'missed').done, came(4, 'missed').code, came(2, 'needs-unmet').done], [true, true, false, 'missed', false]);
});

test('#11555: values are told as the kind means them, and the world\'s own keeping is left out', () => {
  const FIELDS = { open: { type: 'bool', default: false }, state: { type: 'enum', values: ['whole', 'cracked'], default: 'whole' }, step: { type: 'int', default: 0 }, list: { type: 'list', default: [] } };
  const set = (field, from, to) => ({ at_ms: 0, did: 'set', id: GATE, kind: 'yard:gate', field, from, to }), tells = (event) => ({ at_ms: 0, did: 'event', event, id: GATE });
  const changes = [tells('souls:act-deadline'), { at_ms: 0, did: 'linked', link: 'souls:reserves', ends: [ME, GATE] }, tells('souls:form-started'), set('open', null, 1), tells('souls:effect'), set('open', 1, 0), set('state', null, 'yard:cracked'),
    set('step', null, 1), set('list', null, null), set('other', null, 1), { at_ms: 0, did: 'linked', link: 'souls:holds', ends: [ME, GATE] }, tells('yard:rang'), { at_ms: 0, did: 'unlinked', link: 'souls:reserves', ends: [ME, GATE] }, tells('souls:form-ended'), tells('souls:act-ended')];
  const a = toldTry({ stand_in: ME, ran_ms: 5000, rows: [{ act: 0, answer: 'x', from_ms: 0, to_ms: 0, changes }] }, { acts: ['ring'], read: () => ({ answer: 1 }), nameOf: () => 'gate', fieldOf: (kind, field) => (kind === 'yard:gate' ? FIELDS[field] ?? null : null) });
  assert.deepEqual(a.tried[0].happened, ['open: no -> yes', 'open: yes -> no', 'state: whole -> cracked', 'step: 0 -> 1', 'list: changed', 'other: now 1'].map((l) => `0 s: gate ${l}`).concat('0 s: holds begins: the stand-in and gate', '0 s: gate tells yard:rang'));
  assert.deepEqual(a.ends, { gate: { open: false, state: 'cracked', step: 1, other: 1 } });
});
