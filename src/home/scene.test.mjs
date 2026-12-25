// soulsimulation/soulsimulation#9535: `scene`, on a temporary home with made-up traces (no world): the page as a person
// writes it, whose turn gets which part, and the measure in plain sentences.
import { strict as assert } from 'node:assert';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { pageText } from '../help/pages.mjs';
import { turnOf } from '../wake/turn.mjs';
import { runtimeOf } from './home.mjs';
import { STALE_MS, partOf, readPage, sceneCommand, sceneDirected, sceneOn, tokensIn } from './scene.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-scene-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const SOULS = [{ id: 's_mira', name: 'Mira' }, { id: 's_bo', name: 'Bo' }, { id: 's_dov', name: 'Dov' }], T = Date.UTC(2026, 11, 25, 12);
const PAGE = `# The late guest
Where: the long picnic table
Who:
- Mira, who cooks and wants everyone at one table
- Bo: hungry
- Dov (comes late and is sorry)
- Otto, a neighbour
What happens:
1. Mira puts the bread on the table.
2. When the bread is there: Bo sits down
   and eats.
3. When Bo is eating: Dov comes from far off and finds a seat.

## Good when
- everybody sits at one table
- somebody says something to Dov

## If it goes wrong
- the table is full: somebody brings a chair
`;
let homes = 0;
const fresh = () => {
  const at0 = join(dir, `h${++homes}`), home = join(at0, '.souls'), page = join(at0, 'late-guest.md');
  mkdirSync(home, { recursive: true }); writeFileSync(page, PAGE);
  return { home, page, run: (at, ...words) => sceneCommand(home, words, { souls: SOULS, now: T + at * 1000 }) };
};
/** One Soul's trace: `[seconds, record]`. */
const trace = (home, soul, rows) => { const d = runtimeOf(home, soul).dir; mkdirSync(d, { recursive: true }); writeFileSync(join(d, 'trace.jsonl'), rows.map(([s, r]) => JSON.stringify({ t: T + s * 1000, ...r })).join('\n') + '\n'); };
const act = (s, seq, verb, took = 0.4) => [[s, { k: 'send', seq, ranked: 1, verbs: [verb] }], [s + took, { k: 'answer', seq, cause: 'accepted-first', achieved: false }]];
const no = (s, seq, verb, code) => [[s, { k: 'send', seq, ranked: 1, verbs: [verb] }], [s + 0.2, { k: 'answer', seq, cause: 'refused-never', achieved: false, code }]];
const refused = (f, code) => assert.throws(f, (e) => { assert.equal(e.code, code, e.message); return true; });

test('the page is read as a person writes it: headings with # or a colon, names with a comma, a colon or brackets, a cue after "When"', () => {
  const p = readPage(PAGE);
  assert.deepEqual([p.title, p.where, p.who.map((w) => [w.name, w.part])], ['The late guest', 'the long picnic table', [['Mira', 'who cooks and wants everyone at one table'], ['Bo', 'hungry'], ['Dov', 'comes late and is sorry'], ['Otto', 'a neighbour']]]);
  assert.deepEqual(p.steps, [{ n: 1, cue: null, words: 'Mira puts the bread on the table.' }, { n: 2, cue: 'When the bread is there', words: 'Bo sits down and eats.' }, { n: 3, cue: 'When Bo is eating', words: 'Dov comes from far off and finds a seat.' }]);
  assert.deepEqual([p.good.length, p.wrong], [2, ['the table is full: somebody brings a chair']]);
  // The page that `help scene` shows is one that plays.
  const shown = readPage(/```\n([\s\S]*?)```/.exec(pageText('scene'))[1]);
  assert.deepEqual([shown.title, shown.who.length, shown.steps.length, shown.good.length, shown.wrong.length], ['The late guest', 2, 2, 1, 1]);
});

test('a page that cannot be played is refused with what it lacks, in plain words; a second scene, or no scene, is refused too', () => {
  const { home, page, run } = fresh();
  refused(() => run(0), 'no-scene'); refused(() => run(0, 'end', '--good', 'all'), 'no-scene');
  writeFileSync(page, 'Who:\n- Mira\n');
  assert.throws(() => run(0, 'start', page), /no title.*nothing under "What happens"/);
  writeFileSync(page, '# X\nWho:\n- Zed\nWhat happens:\n- Zed waves\n');
  refused(() => run(0, 'start', page), 'scene-cast'); refused(() => run(0, 'start', join(dir, 'none.md')), 'scene-page'); refused(() => run(0, 'dance'), 'scene-usage');
  assert.equal(existsSync(join(home, 'director/scene.json')), false);
  writeFileSync(page, PAGE); run(0, 'start', page);
  refused(() => run(1, 'start', page), 'scene-on'); refused(() => run(1, 'now', '9'), 'scene-step');
});

test('each Soul\'s turn holds its own part and what has begun for it, and nothing of another\'s; a guest is never directed', () => {
  const { home, page, run } = fresh(), start = run(0, 'start', page);
  assert.deepEqual([start.turns, start.guests], [['Mira turn', 'Bo turn', 'Dov turn'], ['Otto']]);
  assert.match(partOf(home, 's_dov', T).now, /^not begun/);
  assert.deepEqual(run(10, 'now', '1').turns, ['Mira turn']);
  const two = run(20, 'now', 'the bread is there'); // by its words, too
  assert.deepEqual([two.now, two.who, two.turns], ['2. Bo sits down and eats.', ['Bo'], ['Bo turn']]);
  const bo = partOf(home, 's_bo', T + 26_000);
  assert.deepEqual([bo.now, bo.since_s, bo.you], ['Bo sits down and eats.', 6, 'hungry']);
  assert.ok(!JSON.stringify(partOf(home, 's_mira', T + 26_000)).includes('sorry'), 'Dov\'s part is Dov\'s');
  assert.deepEqual(run(30, 'change', 'Bo keeps a seat for Dov, the bench is short').turns, ['Bo turn', 'Dov turn']);
  assert.deepEqual([partOf(home, 's_dov', T + 31_000).changed, partOf(home, 's_mira', T + 31_000).changed], [['Bo keeps a seat for Dov, the bench is short'], undefined]);
  assert.equal(turnOf({ home, soul: 's_bo', name: 'Bo', scene: bo, answer: { ok: true } }).scene.title, 'The late guest');
  // Nobody touched it for hours: it is over, whoever forgot to end it.
  assert.equal(partOf(home, 's_bo', T + 31_000 + STALE_MS), null); assert.equal(sceneOn(home, T + 31_000 + STALE_MS).stale, true);
});

test('a scene that goes as written: done, every number from what the clients wrote down, and nothing came out differently', () => {
  const { home, page, run } = fresh();
  run(0, 'start', page); run(10, 'now', '1'); run(20, 'now', '2'); run(40, 'now', '3');
  trace(home, 's_mira', [[1, { k: 'cmd', op: 'turn', bytes: 900 }], ...act(2, 1, 'souls:walk'), [11, { k: 'cmd', op: 'turn', bytes: 1000 }], ...act(12, 2, 'souls:put')]);
  trace(home, 's_bo', [...act(5, 1, 'souls:walk'), [21, { k: 'cmd', op: 'turn', bytes: 1000 }], ...no(22, 2, 'souls:sit', 'place-taken'), ...act(23, 3, 'souls:sit')]);
  trace(home, 's_dov', [[41, { k: 'cmd', op: 'turn', bytes: 1000 }], ...act(43, 1, 'souls:walk')]);
  assert.deepEqual(run(50).begun.at(-1), { part: '3. Dov comes from far off and finds a seat.', souls: ['Dov: walk, 3.4 s after'] });
  refused(() => run(60, 'end'), 'scene-good');
  const { say, measure } = run(60, 'end', '--good', 'all', 'Dov was made welcome.');
  assert.deepEqual([measure.done, measure.took_s, measure.turns, measure.acts, measure.read_bytes], [true, 60, 4, 6, 3900]);
  assert.deepEqual(measure.each, [{ part: 1, seen_s: { Mira: 2.4 } }, { part: 2, seen_s: { Bo: 3.4 } }, { part: 3, seen_s: { Dov: 3.4 } }]);
  assert.deepEqual([measure.tokens, measure.by_hand], ['not known', { changes: 0, not_on_page: 0, wishes: 0 }]);
  assert.deepEqual(say, ['"The late guest" was played to its end: 3 of 3 begun, 2 of 2 came true.', 'It came out as the page says.', 'The director adds: Dov was made welcome.',
    'From "now" to seen: 3.4 s in the middle, 3.4 s at most. Turns: 4. Tokens: not known. The director stepped in 0 times.']);
  assert.equal(sceneOn(home, T + 60_000), null);
  assert.equal(JSON.parse(readFileSync(join(home, 'director/scenes.jsonl'), 'utf8')).measure.done, true);
});

test('a scene that goes another way: what came out differently is said in sentences, one for each thing', () => {
  const { home, page, run } = fresh();
  run(0, 'start', page); run(10, 'now', '1'); run(20, 'now', '3'); run(30, 'change', 'Bo brings a chair, the bench is full'); sceneDirected(home, T + 31_000); run(32, 'now', 'Bo fetches a chair for Dov');
  trace(home, 's_dov', [...no(22, 1, 'souls:sit', 'place-taken'), ...no(25, 2, 'souls:sit', 'place-taken'), ...act(41, 3, 'souls:sit')]);
  trace(home, 's_bo', act(35, 1, 'souls:walk'));
  const { say, measure } = run(60, 'end', '--good', '1');
  assert.deepEqual(say.slice(0, -1), ['"The late guest" did not come out whole: 2 of 3 begun, 1 of 2 came true.',
    'Step 2 never began: "Bo sits down and eats".', 'Not on the page: "Bo fetches a chair for Dov".',
    'In step 1 ("Mira puts the bread on the table") Mira did nothing that shows.', 'In step 3 ("Dov comes from far off and finds a seat") the world refused what Dov tried (place-taken, 2 times).',
    'Changed: Bo brings a chair, the bench is full.', 'Did not come true: "somebody says something to Dov".']);
  assert.deepEqual([measure.done, measure.by_hand], [false, { changes: 1, not_on_page: 1, wishes: 1 }]);
  assert.match(say.at(-1), /stepped in 3 times\.$/);
  // Who is only spoken of in a part is not said to have done nothing; who was to act and did not is.
  run(100, 'start', page); run(110, 'now', 'Mira welcomes Dov, and Bo says something kind'); trace(home, 's_mira', act(111, 9, 'souls:say'));
  assert.deepEqual(run(120, 'end', '--good', 'none').say.filter((s) => /did nothing/.test(s)), ['In "Mira welcomes Dov, and Bo says something kind" Bo did nothing that shows.']);
});

test('tokens are read from what the app wrote, once for each message and within the scene only; a file with none is not known', () => {
  const line = (s, id, u) => JSON.stringify({ type: 'assistant', timestamp: new Date(T + s * 1000).toISOString(), message: { id, usage: u } });
  const u = { input_tokens: 10, cache_creation_input_tokens: 5, cache_read_input_tokens: 100, output_tokens: 7 };
  assert.deepEqual(tokensIn([line(-5, 'm0', u), line(1, 'm1', u), line(1, 'm1', u), line(2, 'm2', u), '{"type":"user"}'].join('\n'), T, T + 10_000), { in: 230, of_it_cached: 200, out: 14 });
  assert.deepEqual(tokensIn(JSON.stringify({ type: 'result', usage: u }), T, T), { in: 115, of_it_cached: 100, out: 7 });
  assert.equal(tokensIn('{"type":"user"}\nnot json', T, T + 1), null);
  const { page, run } = fresh(), file = join(dir, 'chat.jsonl');
  writeFileSync(file, line(5, 'm1', u)); run(0, 'start', page);
  // Its helpers' files, in a folder of their own, are counted with it; one that is not there is said, and the scene stays on.
  const helpers = join(dir, 'helpers'); mkdirSync(helpers); writeFileSync(join(helpers, 'a.jsonl'), line(6, 'm2', u)); writeFileSync(join(helpers, 'b.jsonl'), line(7, 'm3', u)); writeFileSync(join(helpers, 'notes.txt'), 'no');
  refused(() => run(9, 'end', '--good', 'none', '--tokens-from', join(dir, 'gone.jsonl')), 'scene-tokens');
  const { say, measure } = run(9, 'end', '--good', 'none', '--tokens-from', file, '--tokens-from', helpers);
  assert.match(say.at(-1), /Tokens: 345 read \(300 from the cache\), 21 written\./); assert.equal(measure.tokens.from, '3 of 3 files');
});
