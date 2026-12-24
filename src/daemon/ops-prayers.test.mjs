// soulsimulation/soulsimulation#9895: a creator reads its Souls' prayers a page at a time and puts one aside, on a
// world whose directory does it and on one from before it. The directory here is a stand-in that answers each frame;
// the whole path is pray.test.mjs.
import '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { requestOf } from '../creator/souls-god.mjs';
import { bind, onPrayerText, prayerOp } from './ops-prayers.mjs';

const sent = [];
/** The daemon signed in to a directory that answers `of(kind, body)`. */
function directory(of) {
  const ws = { send(text) {
    const [[kind, { n, ...body }]] = Object.entries(JSON.parse(text));
    sent.push({ [kind]: body });
    onPrayerText({ reply: { n, ...of(kind, body) } });
  } };
  sent.length = 0;
  bind({ closes: [], log() {}, mail: new Map(), note() {}, passOn() {}, answeredPrayer() {}, save() {}, state: {}, daemon: { ws, signedIn: true } });
}
const asks = (...words) => prayerOp(requestOf(words).req);
const p = { id: 'p_1', soul: 'soul-1', text: 'rain', at: 1, state: 'waiting', answer: null, answered_at: null };

test('#9895: the creator reads on from where a page ended, and the answer says how', async () => {
  directory((kind, { after }) => (after ? { ok: true, prayers: [p], waiting: 101, more: null } : { ok: true, prayers: [p], waiting: 101, more: 'w.0.1.p_1' }));
  const first = await asks('prayers');
  assert.deepEqual([first.waiting, first.more], [101, 'w.0.1.p_1']);
  assert.match(first.note, /^Not all are listed\. More waiting: prayers --after w\.0\.1\.p_1\. Prayers and answers are the words/);
  const next = await asks('prayers', '--after', first.more);
  assert.deepEqual([next.ok, next.note.startsWith('Prayers and answers')], [true, true], 'the end: nothing left out');
  await asks('prayers', '--all');
  assert.deepEqual(sent, [{ prayers: { all: false } }, { prayers: { all: false, after: 'w.0.1.p_1' } }, { prayers: { all: true } }]);
});

test('#9895: a prayer is put aside without an answer, and back', async () => {
  directory((kind, { id, aside }) => ({ ok: true, prayer: { ...p, id, state: aside ? 'set-aside' : 'waiting' } }));
  assert.equal((await asks('prayers', '--aside', 'p_1')).prayer.state, 'set-aside');
  assert.equal((await asks('prayers', '--aside', 'p_1', '--undo')).prayer.state, 'waiting');
  assert.deepEqual(sent, [{ answer: { id: 'p_1', aside: true } }, { answer: { id: 'p_1', aside: false } }]);
});

test('#9895: a world from before it lists as it did, and says it cannot read on or put aside', async () => {
  directory((kind) => (kind === 'answer' ? { ok: false, refused: 'answer.empty' } : { ok: true, prayers: [p] }));
  const { note, ...list } = await asks('prayers');
  assert.deepEqual(list, { ok: true, prayers: [p] });
  assert.match(note, /^Prayers and answers/);
  for (const words of [['prayers', '--after', 'w.0.1.p_1'], ['prayers', '--aside', 'p_1']]) {
    const r = await asks(...words);
    assert.deepEqual([r.ok, r.code], [false, 'prayers.older-world'], words.join(' '));
  }
});

test('#9895: a form it does not know is refused, and nothing is sent', () => {
  for (const words of [['--after'], ['--aside'], ['--after', '--all'], ['--aside', 'p_1', '--redo'], ['--aside', 'p_1', '--all'], ['--aside', 'p_1', '--undo', 'p_2'], ['--after', 'w.0.1.p_1', 'x'], ['p_1'], ['--stray']]) {
    assert.throws(() => requestOf(['prayers', ...words]), { code: 'usage' }, words.join(' '));
  }
});
