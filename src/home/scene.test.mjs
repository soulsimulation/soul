// soulsimulation/soulsimulation#9535: `scene`, on a temporary home with made-up traces (no world): the page as a person
// writes it, whose turn gets which part, and the measure in plain sentences.
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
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
/** A record that says its Soul's client ran, and nothing more. */
const quiet = (home, ...souls) => souls.forEach((s) => trace(home, s, [[0, { k: 'cmd', op: 'status', bytes: 10 }]]));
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
  assert.deepEqual([start.turns, start.yours, start.guests], [['Mira turn', 'Bo turn', 'Dov turn'], ['Mira', 'Bo', 'Dov'], ['Otto']]);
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
  assert.deepEqual(run(50).begun.at(-1), { part: 'step 3', souls: ['Dov: walk, 3.4 s after'] });
  refused(() => run(60, 'end'), 'scene-good');
  const { say, measure } = run(60, 'end', '--good', 'all', 'Dov was made welcome.');
  assert.deepEqual([measure.done, measure.took_s, measure.turns, measure.acts, measure.read_bytes], [true, 60, 4, 6, 3900]);
  assert.deepEqual(measure.each, [{ part: 1, seen_s: { Mira: 2.4 } }, { part: 2, seen_s: { Bo: 3.4 } }, { part: 3, seen_s: { Dov: 3.4 } }]);
  assert.deepEqual([measure.tokens, measure.by_hand], ['not known', { changes: 0, not_on_page: 0, wishes: 0 }]);
  assert.deepEqual(say, ['"The late guest" was played to its end: 3 of 3 begun, 2 of 2 came true.', 'Nothing differed from the page that the client can tell.', 'The director adds: Dov was made welcome.',
    'From "now" to seen: 3.4 s in the middle, 3.4 s at most. Turns: 4. Tokens: not known. The director stepped in 0 times.']);
  assert.equal(sceneOn(home, T + 60_000), null);
  assert.equal(JSON.parse(readFileSync(join(home, 'director/scenes.jsonl'), 'utf8')).measure.done, true);
});

test('a scene that goes another way: what came out differently is said in sentences, one for each thing', () => {
  const { home, page, run } = fresh();
  run(0, 'start', page); run(10, 'now', '1'); run(20, 'now', '3'); run(30, 'change', 'Bo brings a chair, the bench is full'); sceneDirected(home, T + 31_000); run(32, 'now', 'Bo fetches a chair for Dov');
  trace(home, 's_dov', [...no(22, 1, 'souls:sit', 'place-taken'), ...no(25, 2, 'souls:sit', 'place-taken'), ...act(41, 3, 'souls:sit')]);
  trace(home, 's_bo', act(35, 1, 'souls:walk')); quiet(home, 's_mira');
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
  const chat = [line(-5, 'm0', u), line(1, 'm1', u), line(1, 'm1', u), line(2, 'm2', u), '{"type":"user"}'].join('\n');
  assert.deepEqual(tokensIn([chat], T, T + 10_000), { in: 230, of_it_cached: 200, out: 14, files: 1 });
  assert.deepEqual(tokensIn([chat, line(1, 'm1', u)], T, T + 10_000), { in: 230, of_it_cached: 200, out: 14, files: 2 }, 'a message two files have is one message');
  // Not known, and never 0: no time, a usage without numbers, nothing of the scene's time, no usage at all.
  for (const text of [JSON.stringify({ type: 'result', usage: u }), line(1, 'm1', {}), line(-5, 'm0', u), '{"type":"user"}\nnot json']) assert.equal(tokensIn([text], T, T + 10_000), null, text);
  const { page, run } = fresh(), file = join(dir, 'chat.jsonl');
  writeFileSync(file, line(5, 'm1', u)); run(0, 'start', page);
  // Its helpers' files, in a folder of their own, are counted with it; one that is not there is said, and the scene stays on.
  const helpers = join(dir, 'helpers'); mkdirSync(helpers); writeFileSync(join(helpers, 'a.jsonl'), line(6, 'm2', u)); writeFileSync(join(helpers, 'b.jsonl'), line(7, 'm3', u)); writeFileSync(join(helpers, 'notes.txt'), 'no');
  refused(() => run(9, 'end', '--good', 'none', '--tokens-from', join(dir, 'gone.jsonl')), 'scene-tokens');
  const { say, measure } = run(9, 'end', '--good', 'none', '--tokens-from', file, '--tokens-from', helpers, '--tokens-from', join(helpers, 'a.jsonl'));
  assert.match(say.at(-1), /Tokens: 345 read \(300 from the cache\), 21 written\./); assert.equal(measure.tokens.from, '3 of 3 files');
});

test('commands side by side: none loses what another wrote, and each answer is true', async () => {
  const cli = join(import.meta.dirname, '../cli/souls.mjs');
  for (let round = 0; round < 4; round++) {
    const { home, page, run } = fresh();
    for (const s of SOULS) mkdirSync(join(home, 'souls', s.id), { recursive: true });
    writeFileSync(join(home, 'config.json'), JSON.stringify({ souls: Object.fromEntries(SOULS.map((s) => [s.id, { name: s.name }])) }));
    run((Date.now() - T) / 1000, 'start', page);
    const says = (...words) => new Promise((ok) => { let out = ''; const p = spawn(process.execPath, [cli, ...words], { env: { PATH: process.env.PATH, HOME: join(home, '..'), SOULS_HOME: home, BRAIN_MODE: 'fake' }, stdio: ['ignore', 'pipe', 'ignore'] }); p.stdout.on('data', (b) => { out += b; }); p.on('close', () => ok(out)); });
    const answers = await Promise.all([says('scene', 'now', '1'), says('scene', 'change', 'Bo waits'), says('direct', 'Mira', 'be kind'), says('direct', 'Dov', 'be quick'), says('scene', 'now', 'Bo sings')]);
    assert.ok(answers.every((a) => /"ok":true/.test(a)), answers.join(''));
    const on = sceneOn(home);
    assert.deepEqual([on.begun.map((b) => b.n).sort(), on.changes.length, on.directs], [[1, null], 1, 2], `round ${round}`);
  }
  // A lock another command holds: refused in words, nothing written.
  const { home, page, run } = fresh(); run(0, 'start', page);
  mkdirSync(join(home, 'locks/scene.lock'), { recursive: true }); writeFileSync(join(home, 'locks/scene.lock/holder.json'), JSON.stringify({ pid: process.pid, token: 'x' }));
  refused(() => run(1, 'now', '1'), 'scene-busy'); assert.equal(sceneDirected(home, T), false);
  assert.equal(sceneOn(home, T).begun.length, 0);
  rmSync(join(home, 'locks'), { recursive: true }); writeFileSync(join(home, 'locks'), 'a file where the locks belong');
  assert.equal(sceneDirected(home, T), false, 'the wish was kept: its command does not fail for the count');
});

test('a Soul\'s turn says the scene is the director\'s, that its owner goes first and that it may say no; a part that has begun waits for it', () => {
  const { home, page, run } = fresh(); run(0, 'start', page);
  const turn = (soul, answer = { ok: true }) => turnOf({ home, soul, scene: partOf(home, soul, T + 11_000), answer });
  assert.match(turn('s_mira').next, /^a scene is on .*not begun: stand ready, take no seat and no thing yet unless `scene\.you` says so/);
  const began = run(10, 'now', '1'); run(10, 'change', 'Mira gives the bread to Bo at once');
  assert.match(began.then, /end your call if your app wakes you, else wait for your helpers; then `scene`.*No `sleep` and no loop/);
  const t = turn('s_mira');
  assert.equal(t.scene.from, 'the director of this scene'); assert.doesNotMatch(JSON.stringify(t.scene), /from your owner|"your owner"/);
  assert.match(t.scene.how, /owner's own messages and wishes go first.*you may say no/);
  assert.match(t.next, /^your part of the scene has begun.*not what has happened\. What it has not done yet, do in this turn by its own acts.*`find <word>`.*nothing twice/);
  assert.match(turn('s_mira', { ok: true, open: [{ id: 'm1', text: 'come home' }] }).next, /^serve each open message.*; then your part of the scene/);
  assert.match(turn('s_mira', { ok: true, items: [{ kind: 'called', qid: 'c1' }] }).next, /^act on what waits.*your part of the scene/);
  // A later turn of the same part, others' parts begun since: what was done is not asked for a second time.
  run(12, 'now', '2'); run(13, 'now', '3');
  const later = turnOf({ home, soul: 's_mira', scene: partOf(home, 's_mira', T + 90_000), answer: { ok: true, items: [{ kind: 'called', qid: 'c2' }] } });
  assert.deepEqual([later.scene.now, later.scene.since_s], ['Mira puts the bread on the table.', 80]);
  assert.match(later.next, /What it has not done yet, do in this turn/); assert.doesNotMatch(later.next, /is yours to do|no report/);
  // No room: what has begun and the last change stay whole.
  const small = turnOf({ home, soul: 's_mira', scene: { ...partOf(home, 's_mira', T + 11_000), where: 'w'.repeat(300), you: 'y'.repeat(300) }, answer: { ok: true }, most: 1500 });
  assert.deepEqual([small.scene.now, small.scene.changed, [...small.scene.where].length, [...small.scene.you].length], ['Mira puts the bread on the table.', ['Mira gives the bread to Bo at once'], 80, 80]);
});

test('`scene` alone never repeats the page, so a turn that asks it learns no other Soul\'s part; with a Soul in front it is refused', () => {
  const { home, page, run } = fresh(); run(0, 'start', page); run(10, 'now', '1'); run(11, 'change', 'Dov hides the ring'); run(12, 'now', 'Bo looks for the ring');
  const seen = JSON.stringify(run(20));
  assert.doesNotMatch(seen, /bread|ring|chair|sorry|cooks|sits down/);
  assert.match(seen, /"next":"step 2 of 3, as the page says"/); assert.match(seen, /"part":"not on the page, 1"/);
  refused(() => run(20, '--soul', 's_bo'), 'scene-usage');
  assert.ok(home);
});

test('what nothing wrote down is "not known", for that Soul alone; joining and letting go are nothing to see', () => {
  const { home, page, run } = fresh();
  run(0, 'start', page); run(10, 'now', '1'); run(20, 'now', '2'); run(30, 'now', '3');
  trace(home, 's_bo', [[21, { k: 'cmd', op: 'turn', bytes: 1000 }], ...act(22, 1, 'souls:sit')]); trace(home, 's_dov', act(31, 1, 'souls:walk'));
  mkdirSync(join(runtimeOf(home, 's_mira').dir, 'trace.jsonl'), { recursive: true }); // a folder where the record belongs: unreadable
  assert.deepEqual(run(35).begun[0].souls, ['Mira: not known, its client\'s record cannot be read']);
  const { say, measure } = run(40, 'end', '--good', 'all');
  assert.deepEqual([measure.done, measure.each[0].seen_s, measure.not_known_of, measure.turns], ['not known', { Mira: 'not known' }, ['Mira'], 1]);
  assert.match(say[0], /whether every part was played is not known/); assert.ok(say.includes('What Mira did is not known: the record of that client cannot be read.'));
  assert.doesNotMatch(say.join(' '), /did nothing/); assert.match(say.at(-1), /Turns: 1 \(Mira: not known\)\./);
  // Nobody's record: no number at all. A record whose start was let go does not say what came before.
  const none = fresh(); none.run(0, 'start', none.page); none.run(1, 'now', '1');
  const m = none.run(5, 'end', '--good', 'none').measure; assert.deepEqual([m.turns, m.acts, m.read_bytes, m.now_to_seen_s], Array(4).fill('not known'));
  const cut = fresh(); cut.run(0, 'start', cut.page); cut.run(1, 'now', '1'); trace(cut.home, 's_mira', act(3, 1, 'souls:walk')); writeFileSync(join(runtimeOf(cut.home, 's_mira').dir, 'trace.old.jsonl'), `${JSON.stringify({ t: T + 2000, k: 'cmd', op: 'look' })}\n`);
  assert.match(cut.run(4).begun[0].souls[0], /not known/);
  // A Soul whose client only joined it, one that only let go: not seen, and the scene is not done.
  const idle = fresh(); idle.run(0, 'start', idle.page); idle.run(10, 'now', '1'); idle.run(20, 'now', '2'); idle.run(30, 'now', '3');
  trace(idle.home, 's_mira', act(11, 1, 'life:join')); trace(idle.home, 's_bo', act(21, 1, 'souls:cancel')); trace(idle.home, 's_dov', [[31, { k: 'send', seq: 1, ranked: 2, verbs: ['souls:sit', 'souls:lie_down'] }], [32, { k: 'answer', seq: 1, cause: 'accepted-first' }]]);
  assert.deepEqual(idle.run(35).begun[2].souls, ['Dov: sit or lie_down, 2 s after'], 'which of two was taken is not known');
  const end = idle.run(40, 'end', '--good', 'all'); assert.deepEqual([end.measure.done, end.measure.acts], [false, 1]); assert.match(end.say.join(' '), /Mira did nothing that shows.*Bo did nothing that shows/);
});

test('who is who on the page: a guest may have a Soul\'s name, one name never stands twice, the longest name first and as it is written', () => {
  const start = (who, steps, souls = SOULS) => { const { home, page } = fresh(); writeFileSync(page, `# X\nWho:\n${who.map((w) => `- ${w}\n`).join('')}What happens:\n${steps.map((w) => `- ${w}\n`).join('')}`); return { home, a: () => sceneCommand(home, ['start', page], { souls, now: T }) }; };
  const guest = start(['Mira, who cooks', 'Bo (guest), who sings'], ['Bo sings']), a = guest.a();
  assert.deepEqual([a.yours, a.guests, partOf(guest.home, 's_bo', T)], [['Mira'], ['Bo'], null]);
  assert.deepEqual(sceneCommand(guest.home, ['now', '1'], { now: T }).turns, []);
  assert.throws(start(['Bo, who cooks', 'bo (guest), who sings'], ['Bo sings']).a, /two lines under "Who" say bo.*which is which/);
  const names = [{ id: 's_bo', name: 'Bo' }, { id: 's_lee', name: 'Bo Lee' }, { id: 's_will', name: 'Will' }], many = start(['Bo', 'Bo Lee', 'Will'], ['Bo Lee cooks, she will need salt', 'Will and Bo eat'], names);
  assert.deepEqual(many.a().unsure, ['step 1: "will" is read as a word, not as Will']); assert.deepEqual([1, 2].map((n) => sceneCommand(many.home, ['now', String(n)], { now: T }).who), [['Bo Lee'], ['Bo', 'Will']]);
  assert.deepEqual(start(['Mira', 'Bo'], ['The rain begins', 'they all run']).a().unsure, ['step 1 names nobody: all are given it']);
  // Words told at once: a name in any case is that Soul; unsure, or naming nobody, they are asked about and told to nobody.
  const tell = (...w) => { const r = sceneCommand(many.home, w, { now: T }); return r.told ?? r.who; };
  assert.deepEqual([tell('change', 'only bo knows'), tell('now', 'bo lee and WILL dance'), tell('change', 'everybody eats')], [['Bo'], ['Bo Lee', 'Will'], ['Bo', 'Bo Lee', 'Will']]);
  for (const w of ['they all sing', 'all of them sit down', 'both of you wait', 'Everyone claps']) assert.equal(tell('change', w).length, 3, w);
  const before = JSON.stringify(sceneOn(many.home, T));
  for (const w of [['change', 'after all, the rain stops'], ['change', 'both doors are shut'], ['now', 'the lamps go out, each in turn'], ['change', 'Bo Lee will wait'], ['change', 'everybody will eat'], ['now', 'only Miro knows'], ['change', 'the rain begins']]) refused(() => tell(...w), 'scene-who');
  assert.equal(JSON.stringify(sceneOn(many.home, T)), before, 'nobody was told');
  assert.deepEqual(readPage('Who:\n- Bo (a guest from another home), who sings\n- Otto (Guest, a neighbour)\n- Dov (guest of honour)').who, [{ name: 'Bo', part: 'who sings', guest: true }, { name: 'Otto', part: 'a neighbour', guest: true }, { name: 'Dov', part: 'guest of honour' }]);
  assert.throws(start(['Mira', 'Bo'], ['Mira waves'], [{ id: 's_mira', name: 'Mira', world: 'eden' }, { id: 's_bo', name: 'Bo', world: 'mars' }]).a, /one world: Mira is in eden, Bo is in mars/);
});

test('a file that is no scene stops nobody\'s turn and the next scene begins; one nobody ended has its line, and hours nobody watched are not counted', () => {
  const { home, page, run } = fresh(); mkdirSync(join(home, 'director'));
  for (const bad of ['null', '{"v":2,"begun":1}', '[]', 'x']) { writeFileSync(join(home, 'director/scene.json'), bad); assert.deepEqual([partOf(home, 's_mira', T), sceneDirected(home, T)], [null, true], bad); }
  run(0, 'start', page); run(60, 'now', '1');
  const late = STALE_MS / 1000 + 100;
  run(late, 'start', page);
  assert.deepEqual(readFileSync(join(home, 'director/scenes.jsonl'), 'utf8').trim().split('\n').map((l) => { const r = JSON.parse(l); return [r.left, Date.parse(r.endedAt) - T, r.measure]; }), [['nobody ended it', 60_000, undefined]]);
  const { say, measure } = run(late + 3 * 86_400, 'end', '--good', 'none');
  assert.deepEqual([measure.took_s, measure.left_s], [0, 3 * 86_400]); assert.ok(say.includes('Nobody touched it for 72 hours before this end: they are not counted.'), say.join('\n'));
});
