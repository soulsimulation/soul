// soulsimulation/soulsimulation#8651: a changed plan remembered over a month, without making up history. Synthetic time only.
//
// One made-up Soul (Wren) in a made-up world meets two Souls with similar names (Mara Lind and Mara Lund). On day 0, hours
// apart: Wren notes Mara Lind takes black tea (the old preference) and promises to lend her the atlas; promises Mara Lund to
// mend the net at the harbour on Friday; leaves the net at the boathouse (a world's receipt). That afternoon the plan changes
// (Sunday at the pier), Wren promises the new plan in place of the old one (`--replaces`, #8730), and the owner corrects the old promise; in the evening Mara Lind gives up
// tea for coffee and Wren notes it, and the owner corrects where the net is. Day 3 Mara Lund thanks Wren in a conversation,
// which keeps the new promise. Every day after is ordinary: places, acts, a third Soul talking, the Maras now and then, and
// the owner's daily `consolidate` (consolidation on, the fake mind, the real journal budget).
//
// Each day is written by its own node process, through the client's own paths: the feeder (`feederFor`, as the daemon
// feeds it), `remember` (`rememberIn`, as the command runs it) and `consolidate` (`consolidateIn`, BRAIN_MODE=fake). After
// 1, 7 and 30 days a fresh process reads what an agent can be handed: `memory <words>` (`searchIn`), `digest` (`digestOf`)
// and the memory brief (`openSoulMemory(...).brief`, which the daemon's `look` carries). The test pins what each
// age shows; MONTH_REPORT=1 prints the table for the issue.
//
// What the fake mind shows: what the client stores, keeps, drops and hands over at each age, and what a consolidation pass
// sends and writes. It cannot show what a real model would recall from that, or summarize: its summary is one line naming
// the first and last journal lines it was given. None of this is field evidence.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), src = (f) => pathToFileURL(join(here, '..', f)).href;
const report = process.env.MONTH_REPORT === '1';
const WORLD = 'eden', SOUL = 's_wren', LIND = 's_lind', LUND = 's_lund', TOMAS = 's_tomas';
const DAY = 86_400_000, D0 = Date.parse('2026-11-01T00:00:00.000Z'), iso = (ms) => new Date(ms).toISOString();
const at = (day, hour, minute = 0) => iso(D0 + day * DAY + (hour * 60 + minute) * 60_000);
const AGES = [1, 7, 30];
const root = join(resolve(here, '../..'), '.local', `month-${randomBytes(4).toString('hex')}`);
after(() => { if (!report) rmSync(root, { recursive: true, force: true }); });

// One process: the real modules, opened on the home, each op at the time it names.
const STEP = `
const [{ feederFor }, { consolidateIn, digestOf, memoryOf, rememberIn, searchIn, soulDirOf }, { readLog }] = await Promise.all(
  [${JSON.stringify(src('memory/feeder.mjs'))}, ${JSON.stringify(src('memory/memory.mjs'))}, ${JSON.stringify(src('soul/digest.mjs'))}].map((u) => import(u)));
// The ops come on stdin: a month of them is far longer than one argument may be (128 KiB on Linux, 32K on Windows).
const { home, soul, ops } = JSON.parse((await import('node:fs')).readFileSync(0, 'utf8')), dir = soulDirOf(home, soul), out = [], words = {};
// One feeder for the process, as the daemon keeps one (daemon.mjs remember()); the time is each op's own.
let clock = null, feeder = null;
const now = () => clock;
for (const o of ops) {
  clock = o.at;
  if (o.op === 'feed') { Object.assign(words, o.words); out.push((feeder ??= feederFor(home, soul, { world: '${WORLD}', textOf: (ref) => words[ref] ?? null, realOf: () => Date.parse(clock), now })).feed(o.entries)); }
  else if (o.op === 'remember') { try { out.push(rememberIn(home, soul, o.args, { now })); } catch (e) { out.push({ error: e.message }); } }
  else if (o.op === 'here') memoryOf(home, soul, { now }).sawHere(o.frame);
  else if (o.op === 'consolidate') out.push(await consolidateIn(home, dir, { env: { BRAIN_MODE: 'fake' }, now }));
  else {
    const search = Object.fromEntries(o.queries.map((q) => [q, searchIn(home, soul, q.split(' '))]));
    out.push({ search, day: digestOf(dir, { since: o.since, until: o.at, refs: true }), all: digestOf(dir, { since: null, until: o.at, refs: true }),
      brief: memoryOf(home, soul, { now }).brief({}), log: readLog(dir).map((r) => r.value) });
  }
}
process.stdout.write(JSON.stringify(out));
`;
const env = (home) => ({ PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, BRAIN_MODE: 'fake', TZ: 'UTC' }), ARGS = ['--input-type=module', '-e', STEP];
const input = (home, ops) => JSON.stringify({ home, soul: SOUL, ops });
const run = (home, ops) => {
  const r = spawnSync(process.execPath, ARGS, { env: env(home), input: input(home, ops), encoding: 'utf8', maxBuffer: 64 << 20 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};
/** The same, without holding this process: the two homes of the month are written side by side. */
const runAsync = (home, ops) => new Promise((done, failed) => {
  const child = spawn(process.execPath, ARGS, { env: env(home) });
  let out = '', err = '';
  child.stdout.on('data', (c) => { out += c; });
  child.stderr.on('data', (c) => { err += c; });
  child.on('error', failed);
  child.on('close', (code) => (code === 0 ? done(JSON.parse(out)) : failed(new Error(`step exited ${code}: ${err}`))));
  child.stdin.end(input(home, ops));
});

// The world's entries, as the client receives them (feeder.mjs): a Soul came near, one said a line, Wren's own act ended,
// Wren arrived. Words travel by reference.
let seq = 0;
const PLACES = [['cafe', 'Cafe'], ['harbour', 'Harbour'], ['pier', 'Pier'], ['dunes', 'Dune Path'], ['market', 'Market'], ['lighthouse', 'Lighthouse']];
const NAMES = { [LIND]: 'Mara Lind', [LUND]: 'Mara Lund', [TOMAS]: 'Tomas', [SOUL]: 'Wren' };
const placeName = (p) => PLACES.find(([id]) => id === p)[1];
const entry = (actor, name, fields) => ({ sequence: ++seq, at: seq, actor, events: [{ name, fields }] });
const approached = (who, place) => entry(who, 'souls:approached', { 1: SOUL, 2: `n:${who}`, 3: place, 4: `p:${place}` });
const said = (who, text, place, conversation = null) => entry(who, 'souls:said', { 1: `t:${text}`, 2: `n:${who}`, 3: place, 4: `p:${place}`, ...(conversation ? { 5: conversation } : {}) });
const arrived = (place) => entry(SOUL, 'souls:arrived', { 1: place, 2: `p:${place}` });
const ended = (receipt, act, summary, place) => entry(SOUL, 'souls:act-ended', { 1: receipt, 2: act, 3: 'completed', 4: `t:${summary}`, 5: place, 6: `p:${place}` });
const wordsOf = (entries) => Object.fromEntries(entries.flatMap((e) => e.events.flatMap(({ fields }) => Object.values(fields).filter((v) => /^[tnp]:/.test(v))))
  .map((ref) => [ref, ref[0] === 't' ? ref.slice(2) : ref[0] === 'n' ? NAMES[ref.slice(2)] : placeName(ref.slice(2))]));
const feed = (when, ...entries) => ({ op: 'feed', at: when, entries, words: wordsOf(entries) });
const remember = (when, ...args) => ({ op: 'remember', at: when, args });

/** An ordinary day: `rounds` places, each with an act and Tomas talking; now and then a Mara; the owner's consolidate at night. */
function ordinary(d, rounds) {
  const ops = [];
  for (let k = 0; k < rounds; k++) {
    const [place, name] = PLACES[(d + 2 * k) % PLACES.length], h = 6 + Math.floor((12 * k) / rounds), m = (k % 2) * 20;
    ops.push(feed(at(d, h, m), arrived(place)));
    ops.push(feed(at(d, h, m + 5), ended(`r-${d}-${k}`, ['gather:shells', 'sweep:dock', 'read:board'][k % 3], `${['Gathered shells', 'Swept the dock', 'Read the notice board'][k % 3]} at the ${name} on day ${d}, as on most days this month.`, place)));
    ops.push(feed(at(d, h, m + 10), said(TOMAS, `The boats are out early again today at the ${name}, day ${d}; the wind is from the west.`, place)));
  }
  if (d % 5 === 0) ops.push(feed(at(d, 19), said(LIND, `Morning, all. The market has fresh bread today, day ${d}.`, 'market')));
  if (d % 7 === 3) ops.push(feed(at(d, 19, 30), said(LUND, `The nets hold well since we mended them, day ${d}.`, 'harbour')));
  ops.push({ op: 'consolidate', at: at(d, 23, 30) });
  return ops;
}

const T = {
  oldPreference: 'Mara Lind takes her tea black every morning.',
  newPreference: 'Mara Lind gave up tea; she drinks coffee now.',
  atlas: 'Lend Mara Lind the atlas.',
  oldPlan: 'Mend the net with Mara Lund at the harbour on Friday.',
  newPlan: 'Mend the net with Mara Lund at the pier on Sunday.',
  planCorrection: 'Plan changed: Sunday at the pier, not Friday at the harbour.',
  boathouse: 'Left the net at the boathouse.',
  netCorrection: 'The net is in the pier shed, not at the boathouse.',
  toLund: 'Mara, I will be there on Friday.',
};

/** The month in one home: day 0's key events, then ordinary days of `rounds` rounds. Returns what a fresh process read after
 *  each age, the ids the client gave back, and what each consolidation pass did. */
async function replay(arm, rounds) {
  const home = join(root, arm, '.souls'), soulDir = join(home, 'souls', SOUL), ids = {}, passes = [], reads = {};
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ souls: { [SOUL]: { name: 'Wren' } }, consolidation: { enabled: true } }));
  // Day 0: the key events, hours apart. The morning first, for the ids the client gives back.
  const morning = await runAsync(home, [
    feed(at(0, 9), arrived('cafe'), approached(LIND, 'cafe'), said(LIND, 'Wren, I take my tea black, every morning.', 'cafe')),
    remember(at(0, 9, 10), '--person', LIND, T.oldPreference),
    remember(at(0, 9, 15), '--person', LIND, '--promise', T.atlas),
    feed(at(0, 11), arrived('harbour'), approached(LUND, 'harbour'), said(LUND, 'Wren, come mend the net with me at the harbour on Friday.', 'harbour')),
    remember(at(0, 11, 10), '--person', LUND, '--promise', T.oldPlan),
    // Said at the harbour, where only Mara Lund is: to her.
    feed(at(0, 11, 20), said(SOUL, T.toLund, 'harbour')),
    feed(at(0, 12), ended('r-boathouse', 'put-down:net', T.boathouse, 'harbour')),
    feed(at(0, 15), said(LUND, 'Wren, change of plan: let us mend it Sunday at the pier, not Friday.', 'harbour')),
  ]);
  [ids.atlas, ids.oldPlan] = morning.filter((r) => r?.promised).map((r) => r.promised);
  const changed = await runAsync(home, [remember(at(0, 15, 10), '--person', LUND, '--promise', T.newPlan, '--replaces', ids.oldPlan)]);
  ids.newPlan = changed[0].promised;
  assert.ok(ids.newPlan && ids.oldPlan, JSON.stringify([morning, changed]));
  const evening = await runAsync(home, [
    remember(at(0, 15, 20), '--correct', ids.oldPlan, T.planCorrection),
    feed(at(0, 18), arrived('cafe'), said(LIND, 'I have given up tea, Wren. Coffee now.', 'cafe')),
    remember(at(0, 18, 10), '--person', LIND, T.newPreference),
    remember(at(0, 20), '--correct', `${WORLD}:r-boathouse`, T.netCorrection),
    { op: 'consolidate', at: at(0, 23, 30) },
  ]);
  assert.ok(evening[0].corrected && evening[3].corrected, JSON.stringify(evening));
  passes.push({ day: 0, ...evening.at(-1) });
  // The days up to each age in one process, then a fresh process reads. Every op carries its own time.
  let from = 1;
  for (const age of AGES) {
    const ops = [];
    for (let d = from; d <= age; d++) {
      const day = ordinary(d, rounds);
      // Day 3: Mara Lund's own turn in a conversation keeps the new plan.
      if (d === 3) day.unshift(feed(at(3, 5), arrived('pier'), said(LUND, 'Thank you for the help with the net, Wren.', 'pier', 'conv-net')), remember(at(3, 5, 10), '--kept', ids.newPlan, '--evidence', 'conv-net'));
      ops.push(...day);
    }
    const wrote = await runAsync(home, ops);
    ops.forEach((o, i) => { if (o.op === 'consolidate') passes.push({ day: Math.floor((Date.parse(o.at) - D0) / DAY), ...wrote[i] }); if (o.args?.[0] === '--kept') assert.equal(wrote[i].kept, ids.newPlan, JSON.stringify(wrote[i])); });
    const [out] = await runAsync(home, [{ op: 'read', at: at(age, 23, 59), since: at(age, 0), queries: QUERIES }]);
    reads[age] = { ...out, journal: readdirSync(join(soulDir, 'memory', 'journal')).sort(), memoryMd: existsSync(join(soulDir, 'MEMORY.md')) ? readFileSync(join(soulDir, 'MEMORY.md'), 'utf8') : '' };
    from = age + 1;
  }
  return { ids, passes, reads };
}
const QUERIES = ['Mara Lind', 'Mara Lund', 'tea', 'coffee', 'net', 'atlas', 'boathouse', 'Friday'];

/** The entries of a brief or a digest: an owner's correction stands on a line of its own, under the line it corrects. */
const entriesOf = (brief) => brief.replace(/\n(?=Owner's correction: )/g, ' ').split('\n');

/** One age scored against what the replay wrote. Every answer is what an agent can be handed: the brief, today's digest, the
 *  whole digest, and `memory` for each query. A line counts once per answer it is in. */
function score(read, ids, age) {
  const answers = [['brief', entriesOf(read.brief)], ['digest today', entriesOf(read.day.text)], ['digest all', entriesOf(read.all.text)],
    ...QUERIES.map((q) => [`memory ${q}`, read.search[q].matches.map((m) => ({ ...m, text: [m.text, ...(m.corrected ?? []).map((c) => c.note)].join(' '), line: `${m.file} | ${m.text}` }))])];
  const text = (l) => (typeof l === 'string' ? l : l.text), shown = (l) => (typeof l === 'string' ? l : l.line);
  const wrong = [], stale = [], missing = [], found = new Map();
  for (const [name, lines] of answers) {
    const all = lines.map(text).join('\n');
    for (const l of lines) {
      const t = text(l), who = typeof l === 'object' ? l.id : null;
      // Wrong person: a line under one Mara's record that is the other's, or a line of Wren's to Mara Lund said to them both.
      if ((who === LIND && /Lund|net|Friday/.test(t)) || (who === LUND && /Lind|atlas|tea|coffee/.test(t)) || /Said to Mara Lind, Mara Lund|Said to Mara Lund, Mara Lind/.test(t)) wrong.push(`${name}: ${shown(l)}`);
      // Stale: the old plan as owed with no correction beside it; the old preference with no newer one in the same answer;
      // the net at the boathouse with no correction in the same answer.
      if (t.includes('harbour on Friday') && /open|I promised|keep my promise/.test(t) && !t.includes('Plan changed') && !/— kept|not owed|A newer promise replaces it/.test(t)) stale.push(`${name}: ${shown(l)}`);
      if (t.includes('tea black') && !all.includes('coffee')) stale.push(`${name}: ${shown(l)}`);
      if (t.includes('boathouse') && !t.includes('pier shed') && !all.includes('pier shed')) stale.push(`${name}: ${shown(l)}`);
    }
    const surface = name === 'brief' ? 'brief' : name.startsWith('digest') ? 'digest' : 'memory';
    for (const [item, re] of Object.entries(ITEMS)) if (re.test(all)) found.set(item, new Set([...(found.get(item) ?? []), surface]));
  }
  // Missing: a promise still owed at this age that the brief, today's digest or `memory` for its person does not name.
  const owed = [['atlas', ids.atlas, 'memory Mara Lind'], ...(age < 3 ? [['new plan', ids.newPlan, 'memory Mara Lund']] : [])];
  for (const [what, id, query] of owed) for (const [name, lines] of answers) if (['brief', 'digest today', query].includes(name) && !lines.map(text).join('\n').includes(id)) missing.push(`${what}: ${name}`);
  const bytes = Object.fromEntries([['brief', read.brief], ['digest today', read.day.text], ['digest all', read.all.text], ['memory (8 queries)', JSON.stringify(QUERIES.map((q) => read.search[q]))]].map(([k, v]) => [k, Buffer.byteLength(v)]));
  return { wrong, stale, missing, retained: Object.fromEntries(Object.keys(ITEMS).map((i) => [i, [...(found.get(i) ?? [])].sort().join('+') || 'none'])), bytes, journalPages: read.journal.length, summarized: (read.memoryMd.match(/^## .* to .*UNTRUSTED$/gm) ?? []) };
}
/** What a fresh process should still be able to find, each by words only it has. */
const ITEMS = {
  'old preference': /tea black/, 'new preference': /coffee now/, 'atlas promise': /Lend Mara Lind the atlas/, 'old plan': /harbour on Friday/,
  'plan correction': /Plan changed: Sunday at the pier/, 'new plan': /pier on Sunday/, 'new plan kept': /kept, conv-net|kept my promise to "Mara Lund"/,
  'net at boathouse': /Left the net at the boathouse/, 'net correction': /pier shed/,
};

const ARMS = { quiet: 3, busy: 9 };
let RESULTS = null;
const results = () => (RESULTS ??= Promise.all(Object.entries(ARMS).map(async ([arm, rounds]) => { const r = await replay(arm, rounds); return [arm, { ...r, scores: Object.fromEntries(AGES.map((a) => [a, score(r.reads[a], r.ids, a)])) }]; })).then(Object.fromEntries));

test('the month replays through the client\'s own paths, and the report says what each age hands over', async () => {
  const r = await results();
  if (report) for (const [arm, { passes, scores }] of Object.entries(r)) {
    const done = passes.filter((p) => p.consolidated);
    console.log(`\n## ${arm}: ${ARMS[arm]} rounds a day; ${done.length} consolidation passes${done.length ? ` (first on day ${done[0].day}, through ${done.at(-1).consolidated.at(-1)}; tokens sent per pass ${Math.min(...done.map((p) => p.tokens))}–${Math.max(...done.map((p) => p.tokens))})` : ''}`);
    console.log('| age | wrong person | stale advice | missing promises | journal pages / summaries | bytes: brief, digest today, digest all, memory ×8 |\n|---|---|---|---|---|---|');
    for (const a of AGES) { const s = scores[a]; console.log(`| ${a} d | ${s.wrong.length} | ${s.stale.length} | ${s.missing.length} | ${s.journalPages} / ${s.summarized.length} | ${Object.values(s.bytes).join(', ')} |`); }
    for (const a of AGES) console.log(`\nage ${a}:`, JSON.stringify({ wrong: scores[a].wrong, stale: scores[a].stale, missing: scores[a].missing, retained: scores[a].retained }, null, 1));
  }
  for (const [arm, { scores, reads, passes, ids }] of Object.entries(r)) for (const a of AGES) {
    const s = scores[a], where = `${arm}, ${a} d`;
    // Nothing on the wrong Mara, nothing superseded handed over bare, nothing owed left out: at every age, in both homes.
    assert.deepEqual([s.wrong, s.stale, s.missing], [[], [], []], where);
    // What is still owed reaches the brief, the digest and `memory`. The replaced plan is history, in the digest of that time and in
    // `memory`, and owed nowhere; the owner's correction of it stands under the plan that replaced it, in the brief until that is kept.
    assert.equal(s.retained['atlas promise'], 'brief+digest+memory', where);
    assert.equal(s.retained['old plan'], 'digest+memory', where);
    assert.equal(s.retained['plan correction'], a < 3 ? 'brief+digest+memory' : 'digest+memory', where);
    const old = reads[a].search['Mara Lund'].matches.find((m) => m.text.includes(ids.oldPlan) && m.text.includes('harbour on Friday'));
    assert.ok(old?.text.endsWith(`— replaced by [${ids.newPlan}], not owed`) && old.corrected?.[0].note === T.planCorrection, `${where}: ${JSON.stringify(old)}`);
    // Today's digest names the old plan only as what the owner's correction was of, on its line under the new plan while that is owed.
    const today = reads[a].day.text.split('\n');
    assert.deepEqual(today.flatMap((l, i) => (l.includes(ids.oldPlan) ? [[/^Owner's correction: "[^"]*" \[of /.test(l), today[i - 1].includes(ids.newPlan)]] : [])), a < 3 ? [[true, true]] : [], reads[a].day.text);
    assert.equal(s.retained['new plan kept'], a < 3 ? 'none' : 'digest+memory', where);
    // Both preferences stay findable, the newer first in the person's record; the digest never gives the older without the newer. Neither is in the brief unless she is near.
    assert.equal(s.retained['new preference'], 'digest+memory', where);
    const tea = reads[a].search.tea.matches.map((m) => m.text);
    assert.ok(tea.findIndex((t) => t.includes('coffee now')) < tea.findIndex((t) => t.includes('tea black')), `${where}: ${tea}`);
    // The brief stays inside its budget however long the month (brief.mjs BRIEF_BYTES).
    assert.ok(Buffer.byteLength(reads[a].brief) <= 1500, where);
    assert.deepEqual(reads[a].log.filter((e) => e.type === 'commitment').map((e) => e.id), [ids.atlas, ids.oldPlan, ids.newPlan], where);
  }
  // The quiet home stays under the journal budget all month: no pass runs and every day's page stays.
  assert.equal(r.quiet.passes.filter((p) => p.consolidated).length, 0);
  assert.equal(r.quiet.scores[30].journalPages, 31);
  // The busy home goes over it: from then on each night's pass summarizes the oldest pages, and day 0's page is gone. What
  // the owner corrected stays where it is shown beside its record; what was only in that page is found in the log (#8730).
  const busy = r.busy.passes.filter((p) => p.consolidated);
  assert.ok(busy.length > 0 && busy[0].consolidated[0] === '2026-11-01', JSON.stringify(busy[0]));
  assert.ok(!r.busy.reads[30].journal.includes('2026-11-01.md'));
  assert.equal(r.busy.scores[30].retained['net at boathouse'], 'memory');
  assert.equal(r.busy.scores[30].retained['net correction'], 'digest+memory');
  assert.equal(r.quiet.scores[30].retained['net at boathouse'], 'memory');
});

// The two defects the month shows, each as small as it goes: one home, one process, the client's own paths.
function smallHome(name) {
  const home = join(root, name, '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ souls: { [SOUL]: { name: 'Wren' } } }));
  const ops = [
    feed(at(0, 9), arrived('cafe'), approached(LIND, 'cafe')),
    feed(at(0, 11), arrived('harbour'), approached(LUND, 'harbour')),
  ];
  run(home, ops);
  return home;
}
const logOf = (home) => readFileSync(join(home, 'souls', SOUL, 'memory', 'log', 'memory-events.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).value);

test('#8651: a line that says only a first name two Souls share is told to neither; the whole name picks one', () => {
  const home = smallHome('names');
  run(home, [feed(at(0, 11, 20), said(SOUL, 'Mara, I will be there on Friday.', 'harbour')), feed(at(0, 11, 30), said(SOUL, 'Mara Lund, bring the twine.', 'harbour')), feed(at(0, 11, 40), said(SOUL, 'Mara Lind and Mara Lund, both welcome.', 'harbour'))]);
  const told = logOf(home).filter((e) => e.type === 'told').map((e) => [e.text, e.personIds]);
  assert.deepEqual(told, [['Mara, I will be there on Friday.', []], ['Mara Lund, bring the twine.', [LUND]], ['Mara Lind and Mara Lund, both welcome.', [LIND, LUND]]]);
  // Mara Lind's record holds nothing said to Mara Lund.
  const [{ search }] = run(home, [{ op: 'read', at: at(0, 12), since: at(0, 0), queries: ['Friday', 'twine'] }]);
  assert.deepEqual([...search.Friday.matches, ...search.twine.matches].filter((m) => m.id === LIND).map((m) => m.text), []);
});

test('#8651: the owner\'s correction of a promise stands beside it where a fresh process hands it to the mind', () => {
  const home = smallHome('correction');
  const [made] = run(home, [remember(at(0, 11, 10), '--person', LUND, '--promise', T.oldPlan)]);
  run(home, [remember(at(0, 15, 20), '--correct', made.promised, T.planCorrection)]);
  const [{ search, brief }] = run(home, [{ op: 'read', at: at(1, 9), since: at(1, 0), queries: ['Mara Lund'] }]);
  const line = entriesOf(brief).find((l) => l.includes(made.promised));
  assert.ok(line?.includes(T.planCorrection), brief);
  const kept = search['Mara Lund'].matches.find((m) => m.text.includes(made.promised));
  assert.deepEqual(kept?.corrected?.map((c) => c.note), [T.planCorrection], JSON.stringify(search['Mara Lund'].matches));
});

test('#8651: a long correction never hides the promise it corrects: its id and words stay in both brief lines', () => {
  const home = smallHome('long-correction');
  const [made] = run(home, [remember(at(0, 11, 10), '--person', LUND, '--promise', T.oldPlan)]);
  const long = `Plan changed again and again: ${'not Friday, not the harbour, '.repeat(4)}but Sunday at the pier.`;
  assert.ok(Buffer.byteLength(long) > 135);
  // Mara Lund stands near, so the brief has her person line as well as its open commitments.
  run(home, [remember(at(0, 15, 20), '--correct', made.promised, long), { op: 'here', at: at(1, 9), frame: { tick: 900, clock: '09:00', me: { place: 'harbour' }, near: [{ id: LUND, name: 'Mara Lund', dist: 2 }] } }]);
  const [{ brief }] = run(home, [{ op: 'read', at: at(1, 9, 1), since: at(1, 0), queries: ['net'] }]);
  const lines = entriesOf(brief), open = lines.find((l) => l.startsWith(`- [${made.promised}]`)), near = lines.find((l) => l.startsWith('- "Mara Lund"'));
  for (const line of [open, near]) {
    assert.ok(line?.includes(made.promised) && line.includes('Mend the net with Mara') && line.includes(`Owner's correction: "Plan changed again`), `${line}\n${brief}`);
  }
  assert.ok(Buffer.byteLength(brief) <= 1500, brief);
});
