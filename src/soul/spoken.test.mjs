// soulsimulation/soulsimulation#12147: a line with an id in it is not said; every other one is, and one that looks like a command with a hint.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { notToBeSaid, saidHint } from './spoken.mjs';

const HEX = 'cd5e'.repeat(8), BENCH = `${HEX}-5749`, SOUL = `s_${'9d82'.repeat(8)}-0`, BUILD = `${HEX}-207`,
  about = (id) => ({ [BENCH]: { name: 'the long bench' }, [BUILD]: { name: 'two-floor rack', open: true }, [SOUL]: { name: 'Tom' } })[id] ?? {};

test('a line with an id is not said, and the answer has the same line with names', () => {
  for (const [words, instead] of [
    [`I've sent the offer. Stand at the back end of ${BENCH}. Then accept, and we'll lift together.`, "I've sent the offer. Stand at the back end of the long bench. Then accept, and we'll lift together."],
    [`Take the long bench (${BENCH}), please.`, 'Take the long bench, please.'], [`Take the long bench ${BENCH}, please.`, 'Take the long bench, please.'], [`I am on it (crew ${BENCH}) now.`, 'I am on it now.'],
    [`it's at ${BENCH}!`, "it's at the long bench!"], [`Ask ${SOUL}.`, 'Ask Tom.'], [`Look at ${BENCH.toUpperCase()}`, 'Look at it'],
    [`see https://example.com/w/${BENCH} and ${BENCH}`, `see https://example.com/w/${BENCH} and the long bench`], [`Leave ${BENCH}, then join ${BUILD}`, `Leave the long bench, then join ${BUILD}`],
  ]) {
    const no = notToBeSaid(words, about);
    assert.deepEqual([no?.ok, no?.sent, no?.code, no?.instead], [false, false, 'words-hold-an-id', instead], words);
    assert.match(no.detail, /^nothing was said: /);
    assert.equal(notToBeSaid(no.instead, about), null, 'and that line may be said');
  }
});

test('where no line is left to say, none is handed back, and none is spoken of', () => {
  for (const words of [`(${BENCH})`, `(${BENCH}).`, `Come with s_${HEX}-1!`]) {
    const no = notToBeSaid(words, about);
    assert.deepEqual([no.code, 'instead' in no], ['words-hold-an-id', false], words);
    assert.match(no.next, /^say what you mean in your own plain words\./);
  }
});

test('the id of something others can join now is said, with a hint', () => {
  const words = `Who helps? Join with: join ${BUILD}`;
  assert.equal(notToBeSaid(words, about), null);
  assert.match(saidHint(words).hint, /^it was said with its id/);
});

test('a line that looks like a command is said, with a hint', () => {
  for (const words of ['Run `carry accept Ada`, then we lift.', 'type act sit:bench and sit', 'just do node ~/.souls/soul.mjs look', 'say --to Bo hello', 'She said `look at me` and laughed.']) {
    assert.equal(notToBeSaid(words), null, words);
    assert.match(saidHint(words).hint, /^it was said as it is/, words);
  }
});

test('what people say is said, and nothing is remarked on', () => {
  for (const words of [
    'Take my hand.', "Let's go to the fire at 8.", 'Look, a boat!', 'Follow me to the lake!', 'Wait for Bo, then look at the sky.', 'Take the back end of the bench by the fire, please.', 'Act natural: here she comes.', 'Act two: the storm.',
    'Give me a second.', 'Say hello to Mira for me.', 'Stop! Look! Listen!', 'Join us: there is room for one more.', 'Let us join the build and give it a roof.', 'Offer her the lamp, then help me carry the table back.',
    'It was built in 2026, or was it 1998-99?', 'Call me: +49 30 901820, or (555) 010-4477.', 'My card says 4929 1234 5678 9012.', 'Meet me at 12:30, gate 5749-2.', '3.14159265358979323846264338327950288, and so on.', '31415926535897932384626433832795',
    'It is all on https://soul.game/docs/start?from=eden#top, have a look.', 'Write to hello@example.com or see www.example.com/a-b/c_d.', `The film is at https://example.com/watch/${HEX} and https://example.com/w/${BENCH}.`, `Its checksum is ${HEX}.`,
    'Komm, wir gehen zum Feuer – es ist gleich acht Uhr!', 'Schau mal, ein Boot! Nimmst du das hintere Ende der Bank?', '¿Vamos al lago?', '一緒に踊りましょう。',
    'I say -- no, wait -- let us carry it together.', 'We wait --maybe forever-- for Bo.', 'Well-known, half-built, twenty-one: words with a dash.', 'My favourite colour is #cd5ce7.', 'He told me `hush`, and `look` again.', 'Soul.mjs is a funny name.', 'Ada: yes. Bo: no. Cy: act 3.', '', undefined,
  ]) assert.deepEqual([notToBeSaid(words, about), saidHint(words)], [null, {}], String(words));
});
