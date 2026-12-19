// A promise kept across fresh processes and a day boundary. Each step below is its own node process on one synthetic
// home, with the time handed in, so nothing is carried over in memory and nothing waits: the real writer records a
// promise to a known person on day 1; on day 2 a new process finds it by search, in the digest's standing next steps
// (though the promise predates the interval asked for), in the day view and in the brief's open commitments; the
// person's own turn in a conversation keeps it through `remember --kept`; on day 3 a new process reads the same promise
// id, its evidence, no reminder left, and one record each however often it is reread. A second Soul in the same home,
// which met the same person, holds none of it. The home is made up: its credentials file holds a made-up token, only
// so the home knows which world each Soul is in.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), src = (f) => pathToFileURL(join(here, '..', f)).href;
const WORLD = 'eden', A = 's_keeper', B = 's_other', MAYA = 's_maya';
const DAY1 = '2026-11-02T20:00:00.000Z', DAY2 = '2026-11-03T09:00:00.000Z', DAY2_LATER = '2026-11-03T09:05:00.000Z', DAY3 = '2026-11-04T08:00:00.000Z';
const MIDNIGHT2 = '2026-11-03T00:00:00.000Z', MIDNIGHT3 = '2026-11-04T00:00:00.000Z';
const WORDS = { n1: 'Maya', p1: 'Cafe', p2: 'Library', t1: 'Thank you, I will look after it.' };

// One step in a fresh process: the real memory modules, opened on the home, at the time given.
const STEP = `
const [{ feederFor }, { digestOf, memoryOf, rememberIn, searchIn, soulDirOf }, { readLog }, { soulDay }] = await Promise.all(
  [${JSON.stringify(src('memory/feeder.mjs'))}, ${JSON.stringify(src('memory/memory.mjs'))}, ${JSON.stringify(src('soul/digest.mjs'))}, ${JSON.stringify(src('home/soul-day.mjs'))}].map((u) => import(u)));
const { op, home, soul, at, args = [], entries = [], words = {}, since = null } = JSON.parse(process.argv[1]);
const dir = soulDirOf(home, soul), now = () => at;
let out;
if (op === 'feed') out = feederFor(home, soul, { world: '${WORLD}', textOf: (ref) => words[ref] ?? null, realOf: () => Date.parse(at), now }).feed(entries);
else if (op === 'remember') { try { out = rememberIn(home, soul, args, { now }); } catch (e) { out = { error: e.message }; } }
else out = { search: searchIn(home, soul, args).matches, digest: digestOf(dir, { since, until: at, refs: true }), day: soulDay(dir), brief: memoryOf(home, soul, { now }).brief({}), log: readLog(dir).map((r) => r.value) };
process.stdout.write(JSON.stringify(out));
`;

test('a promise to a known person stays one promise across fresh processes and days: found, owed, kept with evidence, no longer owed', () => {
  const home = join(realpathSync(mkdtempSync(join(tmpdir(), 'e5-continuity-'))), '.souls');   // memory refuses a path through a symlink
  try {
    const step = (input) => {
      const r = spawnSync(process.execPath, ['--input-type=module', '-e', STEP, JSON.stringify({ home, ...input })], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, BRAIN_MODE: 'fake', TZ: 'UTC' }, encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      return JSON.parse(r.stdout);
    };
    const approached = (soul, sequence) => ({ sequence, at: sequence, actor: MAYA, events: [{ name: 'souls:approached', fields: { 1: soul, 2: 'n1', 3: 'cafe', 4: 'p1' } }] });
    const thanked = { sequence: 20, at: 20, actor: MAYA, events: [{ name: 'souls:said', fields: { 1: 't1', 2: 'n1', 3: 'cafe', 4: 'p1', 5: 'conv-atlas' } }] };
    const read = (soul, at, since, words = ['atlas']) => step({ op: 'read', soul, at, since, args: words });
    const kind = (log, type) => log.filter((v) => v.type === type);

    // Day 1. Both Souls meet Maya; only the first promises her something.
    step({ op: 'feed', soul: A, at: DAY1, entries: [approached(A, 1)], words: WORDS });
    step({ op: 'feed', soul: B, at: DAY1, entries: [approached(B, 2)], words: WORDS });
    writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: Object.fromEntries([A, B].map((s) => [s, { [WORLD]: { token: `soul-${'ab'.repeat(16)}-0.${'cd'.repeat(32)}` } }])) }), { mode: 0o600 });
    const made = step({ op: 'remember', soul: A, at: DAY1, args: ['--person', MAYA, '--promise', 'Bring her the atlas.'] });
    assert.match(made.promised ?? '', /^promise:/, JSON.stringify(made));
    assert.deepEqual([made.with, made.by], ['Maya', 'me']);
    const ID = made.promised;

    // Day 2, a new process: the promise is found, still owed, and in the day it was made.
    const morning = read(A, DAY2, MIDNIGHT2);
    const found = morning.search.filter((m) => m.text.includes('Bring her the atlas.'));
    assert.equal(found.length, 1, JSON.stringify(morning.search));
    assert.equal(found[0].id, MAYA);
    assert.ok(found[0].text.includes(`[${ID}]`) && found[0].text.endsWith('— open'), found[0].text);
    assert.ok(morning.brief.includes(`[${ID}] I promised "Maya": "Bring her the atlas."`), morning.brief);
    assert.deepEqual(morning.day.promises.map((p) => [p.id, p.by, p.person, p.what, p.at, p.kept]), [[ID, 'me', 'Maya', 'Bring her the atlas.', DAY1, null]]);
    const day1 = morning.day.days.find((d) => d.day === '2026-11-02').entries.find((e) => e.text === 'Promised Maya: Bring her the atlas.');
    assert.deepEqual(day1?.refs, [ID]);

    // Maya thanks her in a conversation, and the digest of day 2 so far still names what is owed: the promise was made
    // before the interval, so it is not told again as new, but it stands in what is next.
    step({ op: 'feed', soul: A, at: DAY2, entries: [thanked], words: WORDS });
    const owed = read(A, DAY2, MIDNIGHT2).digest;
    assert.ok(!owed.text.includes('I promised "Maya"'), owed.text);
    const next = owed.lines.find((l) => l.text.startsWith('Next:'));
    assert.ok(next?.text.includes('keep my promise to "Maya"') && next.refs.includes(ID), owed.text);

    // Kept, by her own turn in that conversation, through the supported path; the same call again writes nothing new.
    assert.deepEqual(step({ op: 'remember', soul: A, at: DAY2_LATER, args: ['--kept', ID, '--evidence', 'conv-atlas'] }), { kept: ID, evidence: 'conv-atlas' });
    assert.ok(step({ op: 'remember', soul: A, at: DAY3, args: ['--kept', ID, '--evidence', 'conv-atlas'] }).error, 'a second kept is refused');
    // And the second Soul, which met Maya too, has no promise of the first's to keep.
    assert.match(step({ op: 'remember', soul: B, at: DAY2_LATER, args: ['--kept', ID, '--evidence', 'conv-atlas'] }).error ?? '', /No promise/);

    // Day 3 brings something new (she walks to the library), so the digest has a day to tell and would name anything owed.
    step({ op: 'feed', soul: A, at: DAY3, entries: [{ sequence: 30, at: 30, actor: A, events: [{ name: 'souls:arrived', fields: { 1: 'library', 2: 'p2' } }] }], words: WORDS });
    const settled = read(A, DAY3, MIDNIGHT3).log.length;

    // Day 3, a new process, read twice: one promise, one keeping, the same ids and evidence everywhere; nothing owed.
    for (let n = 0; n < 2; n++) {
      step({ op: 'feed', soul: A, at: DAY3, entries: [approached(A, 1), thanked], words: WORDS });   // the world's entries seen again
      const later = read(A, DAY3, MIDNIGHT2);
      assert.equal(later.log.length, settled, 'rereading and refeeding add no record');
      assert.deepEqual(kind(later.log, 'commitment').map((c) => [c.id, c.personId, c.by, c.what, c.at]), [[ID, MAYA, 'me', 'Bring her the atlas.', DAY1]]);
      assert.deepEqual(kind(later.log, 'commitment.kept').map((k) => [k.id, k.commitmentId, k.personId, k.evidence, k.at]), [[`kept:${ID}`, ID, MAYA, 'conv-atlas', DAY2_LATER]]);
      const lines = later.search.filter((m) => m.text.includes('Bring her the atlas.'));
      assert.equal(lines.length, 1, JSON.stringify(later.search));
      assert.ok(lines[0].text.includes(`[${ID}]`) && lines[0].text.endsWith('— kept, conv-atlas'), lines[0].text);
      assert.ok(!later.brief.includes(ID) && !later.brief.includes('atlas'), later.brief);
      assert.deepEqual(later.day.promises.map((p) => [p.id, p.person, p.what, p.kept]), [[ID, 'Maya', 'Bring her the atlas.', { at: DAY2_LATER, evidence: 'conv-atlas' }]]);
      const keptEntries = later.day.days.flatMap((d) => d.entries).filter((e) => e.text === 'Kept its promise to Maya: Bring her the atlas.');
      assert.deepEqual(keptEntries.map((e) => e.refs), [[ID, 'conv-atlas', `kept:${ID}`]]);
      // Day 2's digest tells the keeping with its evidence and owes nothing; day 3's has nothing new and no reminder.
      const kept = later.digest.lines.find((l) => l.text === 'I kept my promise to "Maya".');
      assert.deepEqual(kept?.refs, [ID, 'conv-atlas'], later.digest.text);
      assert.ok(!later.digest.text.includes('keep my promise'), later.digest.text);
      const today = read(A, DAY3, MIDNIGHT3).digest;
      assert.ok(today.text.includes('I went to "Library".') && !today.text.includes('keep my promise') && !today.text.includes('Maya'), today.text);
    }

    // The second Soul: Maya is known to it, but the promise and its keeping are not in its memory anywhere.
    const other = read(B, DAY3, null, ['Maya']);
    assert.ok(other.search.length > 0, 'the other Soul knows Maya');
    assert.ok(!JSON.stringify(other).includes('atlas') && !JSON.stringify(other).includes(ID), JSON.stringify(other.search));
    assert.deepEqual([kind(other.log, 'commitment').length, kind(other.log, 'commitment.kept').length, other.day.promises.length], [0, 0, 0]);
    assert.ok(!readFileSync(join(home, 'souls', B, 'memory', 'log', 'memory-events.jsonl'), 'utf8').includes(ID));
  } finally {
    rmSync(dirname(home), { recursive: true, force: true });
  }
});
