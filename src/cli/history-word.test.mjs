// The word `history` in a message, a search or a note took the Soul named with `--soul` away, and the command ran for the home's default Soul:
// history's `--soul` is whom it asks about, and any `history` among the words was taken for the command.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commandFirst, requestOf } from './souls.mjs';

const A = 's_a', B = 's_b';
const two = () => [{ id: A, name: 'Ada' }, { id: B, name: 'Bea', default: true }], one = () => [{ id: A, name: 'Ada', default: true }];
const read = (words, rows = two) => requestOf(commandFirst(words, rows), {});

test('a command with the word history in it goes to the Soul named, wherever the flag stands', () => {
  for (const words of [['memory', 'history'], ['remember', '--self', 'history'], ['say', 'history'], ['say', 'some', 'history', 'today'], ['find', 'history'], ['walk', 'history'], ['act', 'history']]) {
    const plain = requestOf(words, {});
    assert.equal(plain.refused, undefined, words.join(' '));
    for (const said of [['--soul', A, ...words], [...words, '--soul', A], ['Ada', ...words]]) assert.deepEqual(read(said), { ...plain, soul: A }, said.join(' '));
    assert.equal(read(words).soul, undefined, 'none named: the home\'s own choice, as before');
    assert.equal(read([...words, '--soul', A], one).soul, A, 'a home with one Soul');
  }
  assert.equal(read(['--wait', '--soul', A, 'act', 'history']).soul, A);
});

test('history as a flag\'s value is that value: a Soul or a hearer called so', () => {
  assert.deepEqual(read(['say', 'hello', '--to', 'history', '--soul', A]), { soul: A, req: { op: 'say', words: 'hello', to: 'history' } });
  assert.equal(read(['memory', 'home', '--soul', 'history']).soul, 'history');
  assert.equal(read(['memory', 'history', '--soul', 'Unknown']).soul, 'Unknown', 'one the home has not is refused by its name later, never another');
  assert.equal(read(['memory', 'history', '--soul']).refused, 'flag-value');
  assert.equal(read(['say', 'history', '--as', A]).refused, 'unknown-flag');
});

test('the command history keeps whom it asks about apart from who asks', () => {
  const both = { soul: A, req: { op: 'history', soul: B } };
  for (const said of [['--soul', A, 'history', '--soul', B], ['Ada', 'history', '--soul', B], ['history', '--soul', B, '--as', A], ['--as', A, 'history', '--soul', B]]) assert.deepEqual(read(said), both, said.join(' '));
  assert.deepEqual(read(['history', '--soul', B]), { ...both, soul: undefined });
  assert.deepEqual(read(['--soul', A, 'history'], one), { soul: A, req: { op: 'history' } });
});
