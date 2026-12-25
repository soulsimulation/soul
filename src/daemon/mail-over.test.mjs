// soulsimulation/soulsimulation#10469: what the next chat hears of an owner's messages that were let go. The whole way, in a
// client process of its own, is in mail-time.test.mjs.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { carried } from '../wake/relay.mjs';
import { unchargedWhy } from '../wake/turns.mjs';
import { shownWhole } from '../cli/fit.mjs';
import { TOLD_WITHIN_MS, WORDS_MOST, letGo, overItem, overLine, stillTold } from './mail-over.mjs';
import { MOST, NextQueue } from './next-queue.mjs';
import { PROMPT_MOST, hookAnswer } from '../wake/hooks.mjs';

const T0 = 1_766_000_000, GONE = 5_000_000;
const listOf = (n, text = (k) => `words ${k}`) => Array.from({ length: n }, (_, k) => k).reduce((l, k) => letGo(l, { id: `m_${k}`, text: text(k), at: T0 + k, said: { point: [0, 0, 0] } }, GONE + k), []);

test('the newest three with their words, oldest first, and how many more; the same one is not told twice', () => {
  const l = overLine(letGo(listOf(5), { id: 'm_4', text: 'words 4', at: T0 + 4 }, GONE));
  assert.deepEqual([l.messages.map((m) => m.text), l.more], [['words 2', 'words 3', 'words 4'], 2]);
  assert.equal(l.messages[0].at, new Date((T0 + 2) * 1000).toISOString());
  assert.equal(overLine(listOf(3)).more, undefined);
  assert.ok(!JSON.stringify(listOf(5)).includes('words 0'), 'nor are the words of the others kept');
});

test('one that something chosen on the page went with says so, since what it was is not kept', () => {
  const over = (m) => overLine(letGo([], { id: 'm_1', text: 'make THAT one red', at: T0, ...m }, GONE)).messages[0].chose;
  for (const m of [{ said: { selected: [{ id: 'x' }] } }, { said: { point: [1, 0, 2] } }, { about: { box: '1,2,3,4' } }]) assert.match(over(m), /ask what/);
  for (const m of [{}, { said: { view: {} } }]) assert.equal(over(m), undefined);
});

test('long words are cut and say so, no sign in half: the line fits whole into what the prompt hook gives a chat', async () => {
  const l = overLine(listOf(9, () => `x${'\u{1F333}'.repeat(1000)}`));
  assert.deepEqual(l.messages.map((m) => [Buffer.byteLength(m.text) <= WORDS_MOST / 3 + 3, m.text.startsWith('x\u{1F333}'), m.text.isWellFormed(), m.cut]), Array(3).fill([true, true, true, true]));
  assert.equal(overLine(listOf(1, () => 'x'.repeat(WORDS_MOST))).messages[0].cut, undefined, 'one alone has all the room');
  const ask = async (_, req) => (req.op === 'turn' ? { ok: true, open: [], items: [...Array(9).fill({ kind: 'heard', words: 'hello there' }), l] } : { ok: true, connected: true, waiting: { items: 10, wakes: 0 } });
  const { context } = await hookAnswer('prompt', { souls: [{ id: 's_1', name: 'Juniper', listening: 'yes' }], ask });
  assert.ok(Buffer.byteLength(context) <= PROMPT_MOST && context.includes(JSON.stringify(l.messages)), context);
});

test('signs that JSON writes longer count as long as they are written; each message says how old its words are', () => {
  const l = overLine(listOf(3, () => '"\n\u0001'.repeat(300)), GONE + 3 * 3_600_000 + 5);
  assert.ok(Buffer.byteLength(JSON.stringify(l.messages.map((m) => m.text))) < WORDS_MOST + 30, JSON.stringify(l));
  assert.deepEqual(l.messages.map((m) => [m.cut, m.age]), Array(3).fill([true, '3 h']));
  assert.equal(overLine(letGo([], { id: 'm_0', text: 'x', at: T0, came: GONE - 16 * 60_000 }, GONE), GONE).messages[0].age, '16 min');
});

test('the prompt hook: a heading of its own; with several Souls, what did not fit is given again, each once', async () => {
  const left = new Map(['Ada', 'Bo', 'Cy'].map((name, k) => [`s_${k}`, { name, q: new NextQueue() }]));
  for (const { q } of left.values()) q.add(overItem(listOf(3, () => '"'.repeat(1000))), 0);
  const souls = [...left].map(([id, { name }]) => ({ id, name, listening: 'yes' }));
  const ask = async (id, req) => {
    const { q } = left.get(id);
    if (req.op === 'told') return { ok: q.overShown(req.whole) || true };
    if (req.op === 'turn') return { ok: true, open: [], items: q.hand(1, { all: true, keepOver: req.tell }).map((l) => ({ ...overLine(l.list), qid: l.qid })) };
    return { ok: true, connected: true, waiting: { items: q.view().waiting, wakes: 0 } };
  };
  for (const { name } of souls) {
    const { context } = await hookAnswer('prompt', { souls, ask });
    assert.ok(Buffer.byteLength(context) <= PROMPT_MOST && context.includes(`{"soul":"${name}"`), context);
    assert.match(context, /^Souls: your owner wrote while no chat ran\. Those messages are over/);
    assert.doesNotMatch(context, /unserved|--close/);
  }
  assert.equal(await hookAnswer('prompt', { souls, ask }), null, 'each told once');
});

test('what a reader showed of it: whole, or not', () => {
  const l = { ...overLine(listOf(1)), qid: 'mail-over-7' }, short = { ...l, messages: [{ ...l.messages[0], text: 'wo' }] };
  assert.deepEqual([shownWhole({ items: [l] }, { items: [l] }), shownWhole({ over: l }, { over: l }), shownWhole({ over: l }, { over: short }), shownWhole({ over: l }, {})], [['mail-over-7'], ['mail-over-7'], [], []]);
});

test('a chat that starts is given the line when nothing else waits', async () => {
  const over = overLine(listOf(1)), ask = async (_, req) => (req.list ? { ok: true, connected: true, open: [], over, events: [] } : { ok: true, connected: true, due: false, mail: 0, over: true });
  const got = await hookAnswer('start', { souls: [{ id: 's_1', name: 'Juniper', listening: 'yes' }], ask });
  assert.ok(got.context.includes(JSON.stringify(over)), got.context);
});

test('told within a day of the letting-go, and not once something newer from the owner stands', () => {
  const list = listOf(2), ids = (o) => stillTold(list, { now: GONE, ...o }).map((m) => m.id);
  assert.deepEqual([ids({}), ids({ newest: T0 }), ids({ newest: T0 + 1 }), ids({ newest: -Infinity })], [['m_0', 'm_1'], ['m_0', 'm_1'], ['m_1'], ['m_0', 'm_1']]);
  assert.deepEqual([ids({ now: GONE + TOLD_WITHIN_MS - 1 }), ids({ now: GONE + TOLD_WITHIN_MS }), ids({ now: GONE + TOLD_WITHIN_MS + 1 })], [['m_0', 'm_1'], ['m_1'], []]);
});

test('in the queue it wakes nobody: handed to a reader of all, or beside another line; an older client finds words to print', () => {
  const q = new NextQueue(), kinds = (o) => q.hand(5, o).map((l) => l.kind);
  q.add(overItem(listOf(1)), 0);
  assert.deepEqual([q.ready(5), q.wakeAt(5), kinds({})], [false, null, []]);
  assert.equal(q.ready(5, { all: true }), true);
  assert.deepEqual([typeof q.over().line.note, typeof q.over().line.try], ['string', 'string']);
  q.add({ kind: 'heard', words: 'hey', try: 'say' }, 4);
  assert.deepEqual(kinds({}), [], 'nor beside words that wait for more');
  q.add({ kind: 'called', from: 's_1', words: 'hey', try: 'say' }, 5);
  assert.deepEqual(kinds({}), ['mail-over', 'called', 'heard']);
  q.add(overItem(listOf(1)), 5); q.add({ kind: 'heard', words: 'hey', try: 'say' }, 5);
  assert.deepEqual(kinds({ beside: true }), ['mail-over'], 'beside a line that is not in this queue');
});

test('in the queue: handed once, back when its reader did not print it, kept over a restart and before the words of others', () => {
  let q = new NextQueue();
  q.add({ kind: 'mail-over', list: listOf(1) }, 0);
  for (let k = 0; k < MOST + 5; k++) q.add({ kind: 'called', from: `s_${k}`, words: 'hey', try: 'say' }, 1);
  q = new NextQueue(JSON.parse(JSON.stringify(q.snapshot())));
  const [first] = q.hand(2, { all: true, unprinted: true });
  assert.equal(first.kind, 'mail-over');
  assert.equal(q.over(), undefined, 'in a reader\'s hand');
  q.unhand([first.qid]);
  assert.equal(q.over().line.list[0].id, 'm_0');
  assert.equal(q.hand(3, { all: true })[0].kind, 'mail-over');
  assert.ok(!q.hand(4, { all: true }).some((l) => l.kind === 'mail-over'));
});

test('a chat woken through another app gets the words, and its turn is listed uncharged', () => {
  const l = overLine(listOf(1));
  assert.deepEqual(carried(l), l);
  assert.equal(unchargedWhy([l]), 'an owner message that was over');
});
