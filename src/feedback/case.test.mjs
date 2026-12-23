// soulsimulation/soulsimulation#8662: an awkward session becomes a private case on this computer, on a fictional
// session only: a Soul asked three times to sit before it found a chair. The player's words stay apart from what
// timing and receipts suggest; the owner sees the exact text, removes items, and keeps it only by its keep code; the
// no-words path keeps receipts and timing only; nothing is sent, and ordinary play never loads the module.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { after, test } from 'node:test';
import { HARNESSES } from '../help/harness.mjs';
import { caseCommand, DRAFT_MS, EXPORTS, findingsOf, stepsOf } from './case.mjs';
import { reportCommand } from './report.mjs';
import { assertMode } from '../../tools/lib/mode.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const T0 = Date.parse('2026-12-18T14:00:00Z');
const at = (s) => T0 + s * 1000;
const TOKEN = `soul-${'c'.repeat(32)}-1.${'d'.repeat(64)}`;
const SOUL = 's_fiction';

/** The fictional trace: names, codes and times only, as the client writes them. */
const TRACE = [
  { t: at(-600), k: 'cmd', op: 'look', bytes: 700, ms: 30 }, // before the session
  { t: at(0), k: 'cmd', op: 'find', bytes: 400, ms: 50, code: 'find-no-match' },
  { t: at(8), k: 'cmd', op: 'find', bytes: 900, ms: 60 },
  { t: at(12), k: 'send', seq: 1, ranked: 1, verbs: ['souls:sit'] },
  { t: at(13), k: 'answer', seq: 1, cause: 'refused-never', code: 'place-taken' },
  { t: at(20), k: 'cmd', op: 'look', bytes: 1800, ms: 4200 },
  { t: at(41), k: 'send', seq: 2, ranked: 1, verbs: ['souls:sit'] },
  { t: at(42), k: 'answer', seq: 2, cause: 'refused-never', code: 'place-out-of-reach' },
  { t: at(55), k: 'cmd', op: 'inspect', bytes: 300, ms: 20 },
  { t: at(70), k: 'send', seq: 3, ranked: 1, verbs: ['souls:sit'] },
  { t: at(71), k: 'answer', seq: 3, cause: 'accepted-first' },
  { t: at(84), k: 'answer', seq: 3, cause: 'completed', achieved: true },
  { t: at(400), k: 'send', seq: 4, verbs: ['souls:walk'] }, // after the session
];
/** What the agent wrote of the session's words (fictional), a speaker per line: the player's, another Soul's (one a
 *  two-line quote, one with no "heard" in it), the agent's own, and private details in the player's lines. */
const homeDir = ['', 'Users', 'someone'].join('/');
const OTHER_SOUL = `s_${'e'.repeat(32)}-1`;
const SAID = [
  'player: can you sit down somewhere near the fire?',
  'Mira: "the bench by the door is free,',
  'and the stool by the window too"',
  'Mira said: "meet me at the old mill at noon"',
  'agent: I will look for a chair',
  'player: finding a chair took three attempts, that felt clumsy, and I never heard back about the bench',
  `player: my notes are in ${homeDir}/notes, my mail is pat@example.com and my key is ${TOKEN}`,
  `player: ${OTHER_SOUL} was sitting there`,
].join('\n');
const writeSaid = () => writeFileSync(join(home, 'cases', 'said.txt'), SAID);

const home = mkdtempSync(join(tmpdir(), 'souls-8662-'));
writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [SOUL]: { meadow: { token: TOKEN } } } }), { mode: 0o600 });
writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { meadow: { url: 'https://soul.example/w/meadow' } } }));
mkdirSync(join(home, 'cases'), { recursive: true });
writeSaid();
after(() => rmSync(home, { recursive: true, force: true }));

const client = { version: '0.0.0', build: 'checkout', os: 'test-os' };
const env = { CLAUDECODE: '1' };
const made = (extra = {}) => ({ now: at(120), env, client, records: () => TRACE, secrets: [TOKEN], ...extra });
const session = ['--from', '2026-12-18T14:00:00Z', '--to', '2026-12-18T14:05:00Z'];
const noSend = () => { throw new Error('nothing may be sent'); };

test('the trace becomes steps of this session only, and findings that name the steps they rest on', () => {
  const { steps, ordinary, outside } = stepsOf(TRACE, { from: T0, to: at(300) });
  assert.equal(outside, 2, 'the records before and after the session are left out');
  assert.equal(ordinary, 2, 'ordinary commands are counted, not kept');
  assert.deepEqual(steps.map((s) => s.kind), ['command', 'intent', 'command', 'intent', 'intent']);
  const found = findingsOf(steps);
  assert.match(found[0].text, /^asked 3 times for souls:sit; answered place-taken, place-out-of-reach; achieved on ask 3, 72 s after the first$/);
  assert.deepEqual(found[0].basis, ['s2', 's4', 's5']);
  assert.ok(found.some((f) => /find refused find-no-match once/.test(f.text)));
  assert.ok(found.some((f) => /look took 4.2 s/.test(f.text)));
});

let draft;
test('a draft keeps only the player\'s lines, by speaker, apart from what timing suggests, masked, and removes the words file', async () => {
  draft = await reportCommand(home, SOUL, ['case', 'draft', ...session, '--said', 'said.txt'], { send: noSend, ...made() });
  const { show, consent } = draft;
  const said = show.split('What the player said')[1].split('What timing')[0], inferred = show.split('What timing')[1].split('Steps')[0];
  assert.match(said, /p1 {2}"can you sit down somewhere near the fire\?"/);
  assert.match(said, /p2 {2}"finding a chair took three attempts, that felt clumsy, and I never heard back about the bench"/, 'the player\'s own line with "heard" in it stays');
  assert.match(said, new RegExp(`p4 {2}"${OTHER_SOUL} was sitting there"`), 'a Soul id stays as written');
  assert.equal((said.match(/^ {2}p\d/gm) ?? []).length, 4, 'four player lines, nothing else');
  assert.match(inferred, /i1 {2}asked 3 times for souls:sit/);
  assert.ok(!said.includes('asked 3 times') && !inferred.includes('clumsy'), 'direct and inferred stay apart');
  for (const words of ['Mira', 'the door is free', 'stool by the window', 'old mill', 'I will look']) assert.ok(!show.includes(words), `left out: ${words}`);
  assert.ok(!show.includes('pat@example.com') && !show.includes(homeDir), 'private details are masked');
  assert.match(show, /Left out: 4 line\(s\) not the player's own \(another speaker's, or unmarked\); 2 trace record\(s\) outside this session; 2 ordinary command\(s\), counted only\./);
  assert.match(show, /Masked: a token or key of this home \(1\), an email address \(1\), a home folder path \(1\)\./);
  assert.ok(SAID.includes(TOKEN) && !show.includes(TOKEN) && !readFileSync(join(home, 'cases', `${draft.draftId}.draft.json`), 'utf8').includes(TOKEN), 'the home\'s token in the words is masked, in the text and the draft');
  assert.ok(!existsSync(join(home, 'cases', 'said.txt')), 'the words file is removed once read');
  assert.match(consent, /this Soul's id; Soul and world ids in those lines stay as written/);
  assert.match(consent, /line\(s\) your agent marked as yours/);
  assert.match(consent, /which lines are yours is your agent's marking, which the client does not check/);
  assert.match(consent, /the client itself cannot tell who said yes/);
  assert.match(draft.then, /The client cannot know that your owner said yes/);
  assert.match(consent, /this one session, 2026-12-18 14:00 to 2026-12-18 14:05 UTC/);
  assert.match(consent, /nothing is sent, uploaded or posted/);
  assert.match(draft.keepCode, /^[0-9a-f]{8}$/);
  assertMode(join(home, 'cases'), 0o700);
  assertMode(join(home, 'cases', `${draft.draftId}.draft.json`), 0o600);
  assert.ok(!readdirSync(join(home, 'cases')).some((f) => f.startsWith('c_')), 'a draft keeps nothing');
});

test('removing items changes the text and the keep code; a finding resting on a removed step goes with it', () => {
  const r = caseCommand(home, SOUL, ['remove', draft.draftId, 'p1', 's4'], made());
  assert.deepEqual(r.removed.sort(), ['i1', 'p1', 's4']);
  assert.ok(!r.show.includes('near the fire') && !r.show.includes('asked 3 times'));
  assert.match(r.show, /removed by you: p1, s4, i1/);
  assert.notEqual(r.keepCode, draft.keepCode);
  assert.throws(() => caseCommand(home, SOUL, ['remove', draft.draftId, 'z9'], made()), { code: 'case-no-item' });
  // The old code was for the text before the removal: refused.
  assert.throws(() => caseCommand(home, SOUL, ['keep', draft.draftId, draft.keepCode], made()), { code: 'case-edited' });
  assert.throws(() => caseCommand(home, SOUL, ['keep', draft.draftId, r.keepCode], made({ env: { ...env, SOULS_AWAY_TURN_ID: 't1' } })), { code: 'case-owner-only' });
  assert.throws(() => caseCommand(home, SOUL, ['keep', draft.draftId, r.keepCode], made({ env: { ...env, SOULS_AWAY_GENERATION: '3' } })), { code: 'case-owner-only' });
  const kept = caseCommand(home, SOUL, ['keep', draft.draftId, r.keepCode], made({ id: 'aaaa0001' }));
  assert.equal(kept.caseId, 'c_aaaa0001');
  const file = join(home, 'cases', 'c_aaaa0001.json'), c = JSON.parse(readFileSync(file, 'utf8'));
  assertMode(file, 0o600);
  assert.equal(c.show, r.show, 'what is kept is exactly what was shown');
  assert.deepEqual(c.consent.session, { from: T0, to: at(300) });
  assert.ok(!existsSync(join(home, 'cases', `${draft.draftId}.draft.json`)), 'the draft goes once kept');
  assert.throws(() => caseCommand(home, SOUL, ['keep', draft.draftId, r.keepCode], made()), { code: 'case-no-draft' });
  assert.deepEqual(caseCommand(home, SOUL, ['list'], made()).cases.map((x) => x.caseId), ['c_aaaa0001']);
  assert.equal(caseCommand(home, SOUL, ['show', 'c_aaaa0001'], made()).show, r.show);
  assert.deepEqual(readdirSync(join(home, 'cases')), ['c_aaaa0001.json'], 'once kept, the case is all there is of it: no words file, no draft');
  caseCommand(home, SOUL, ['delete', 'c_aaaa0001'], made());
  assert.deepEqual(readdirSync(join(home, 'cases')), [], 'delete leaves nothing of the case');
});

test('with no words at all, the case is receipts and timing only', () => {
  const d = caseCommand(home, SOUL, ['draft', ...session], made({ id: 'bbbb0002' }));
  assert.match(d.show, /What the player said \(lines the agent marked as the player's\):\n {2}\(none: receipts and timing only\)/);
  assert.match(d.show, /i1 {2}asked 3 times for souls:sit/);
  assert.match(d.consent, /none of your words \(receipts and timing only\)/);
  assert.ok(!/said\.txt|clumsy/.test(JSON.stringify(d)));
});

test('a draft not kept goes after 15 minutes; one consent covers one session of at most 3 hours', () => {
  const d = caseCommand(home, SOUL, ['draft', ...session], made({ id: 'cccc0003' }));
  assert.throws(() => caseCommand(home, SOUL, ['keep', d.draftId, d.keepCode], made({ now: at(120) + DRAFT_MS + 1 })), { code: 'case-no-draft' });
  assert.ok(!readdirSync(join(home, 'cases')).some((f) => f.includes('cccc0003')));
  assert.throws(() => caseCommand(home, SOUL, ['draft', '--from', '2026-12-18T10:00:00Z', '--to', '2026-12-18T14:00:01Z'], made()), { code: 'case-too-long' });
  assert.throws(() => caseCommand(home, SOUL, ['draft', '--from', '2026-12-18T09:00:00Z', '--to', '2026-12-18T09:30:00Z'], made()), { code: 'case-empty' });
  assert.throws(() => caseCommand(home, SOUL, ['draft', ...session, '--said', join(home, 'credentials.json')], made()), { code: 'case-said' });
});

test('the export inventory covers every agent app, this one first, and says what is missing', () => {
  const rows = caseCommand(home, SOUL, ['exports'], made()).exports;
  assert.equal(rows.length, HARNESSES.length);
  assert.equal(rows[0].app, 'Claude Code');
  assert.equal(rows[0].here, true);
  for (const h of HARNESSES) assert.ok(EXPORTS[h.page], `${h.page} has a row`);
  for (const r of rows) for (const k of ['exports', 'lacks', 'from']) assert.ok(r[k], `${r.app}: ${k}`);
  assert.match(rows.find((r) => r.app === 'A chat app').lacks, /no trace/);
});

test('the case module sends nothing, and ordinary play never loads it', () => {
  const source = readFileSync(join(here, 'case.mjs'), 'utf8');
  assert.ok(!/\bfetch\(|node:(https?|net|tls|dgram)|['"]\.\.\/daemon\//.test(source), 'no network code');
  assert.ok(!/^import .*case\.mjs/m.test(readFileSync(join(here, 'report.mjs'), 'utf8')), 'report.mjs loads it only when asked');
  // Every module the command line imports at start, by a resolve hook: case.mjs is not among them.
  const probe = `import { registerHooks } from 'node:module';
const seen = [];
registerHooks({ resolve(s, c, next) { const r = next(s, c); seen.push(r.url); return r; } });
await import(${JSON.stringify(pathToFileURL(join(here, '../cli/souls.mjs')).href)});
process.stdout.write(JSON.stringify({ n: seen.length, cased: seen.some((u) => u.endsWith('/feedback/case.mjs')), report: seen.some((u) => u.endsWith('/feedback/report.mjs')) }));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', probe], { encoding: 'utf8', env: { ...process.env, HOME: home, SOULS_HOME: home } });
  const got = JSON.parse(r.stdout.trim().split('\n').at(-1));
  assert.ok(got.n > 10 && got.report, `the command line was loaded (${got.n} modules)`);
  assert.equal(got.cased, false);
});

test('a removed line never survives as the case\'s title', () => {
  writeSaid();
  const d = caseCommand(home, SOUL, ['draft', ...session, '--said', 'said.txt'], made({ id: 'dddd0004', records: () => [] }));
  assert.match(d.show, /^Private case: can you sit down somewhere near the fire\?/);
  const r = caseCommand(home, SOUL, ['remove', d.draftId, 'p1', 'x1'], made());
  assert.match(r.show, /^Private case: finding a chair took three attempts/);
  assert.match(r.show, /Context:\n {2}\(none\)/);
  assert.ok(!r.show.includes('near the fire'));
});

test('a draft edited on disk is not kept: neither its text nor its items', () => {
  const file = (d) => join(home, 'cases', `${d.draftId}.draft.json`);
  const d1 = caseCommand(home, SOUL, ['draft', ...session], made({ id: 'eeee0005' })), f1 = JSON.parse(readFileSync(file(d1), 'utf8'));
  writeFileSync(file(d1), JSON.stringify({ ...f1, show: `${f1.show}\n  p9  "an injected line"` }));
  assert.throws(() => caseCommand(home, SOUL, ['keep', d1.draftId, d1.keepCode], made()), { code: 'case-edited' }, 'an edited text');
  const d2 = caseCommand(home, SOUL, ['draft', ...session], made({ id: 'eeee0006' })), f2 = JSON.parse(readFileSync(file(d2), 'utf8'));
  writeFileSync(file(d2), JSON.stringify({ ...f2, inferred: [...f2.inferred, { id: 'i9', text: 'an injected finding', basis: [] }] }));
  assert.throws(() => caseCommand(home, SOUL, ['keep', d2.draftId, d2.keepCode], made()), { code: 'case-edited' }, 'edited items');
  assert.ok(!readdirSync(join(home, 'cases')).some((f) => f.startsWith('c_')), 'nothing was kept');
});

test('on the owner\'s no the draft is deleted at once; left alone, the next case command after 15 minutes removes it', () => {
  const d = caseCommand(home, SOUL, ['draft', ...session], made({ id: 'ffff0007' }));
  assert.match(d.then, new RegExp(`on their no: report case delete ${d.draftId}`));
  assert.deepEqual(caseCommand(home, SOUL, ['delete', d.draftId], made()), { ok: true, soul: SOUL, deleted: d.draftId });
  assert.ok(!readdirSync(join(home, 'cases')).some((f) => f.includes('ffff0007')));
  const left = caseCommand(home, SOUL, ['draft', ...session], made({ id: 'ffff0008' }));
  caseCommand(home, SOUL, ['list'], made({ now: at(120) + DRAFT_MS - 1 }));
  assert.ok(readdirSync(join(home, 'cases')).some((f) => f.includes('ffff0008')), 'within 15 minutes it stays');
  caseCommand(home, SOUL, ['list'], made({ now: at(120) + DRAFT_MS + 1 }));
  assert.ok(!readdirSync(join(home, 'cases')).some((f) => f.includes('ffff0008')), `${left.draftId} goes with the next command after 15 minutes`);
});

test('a words file with Windows line endings keeps its player lines', () => {
  writeFileSync(join(home, 'cases', 'crlf.txt'), 'player: finding a chair took three attempts\r\nMira: hello\r\nplayer: it felt clumsy\r\n');
  const d = caseCommand(home, SOUL, ['draft', ...session, '--said', 'crlf.txt'], made({ id: 'abab0009' }));
  assert.match(d.show, /p1 {2}"finding a chair took three attempts"\n {2}p2 {2}"it felt clumsy"\n/);
  assert.match(d.show, /Left out: 1 line\(s\) not the player's own/);
  caseCommand(home, SOUL, ['delete', d.draftId], made());
});

test('a kept case, a draft or a file being written is never taken as the words file, and survives', () => {
  writeSaid();
  const d = caseCommand(home, SOUL, ['draft', ...session, '--said', 'said.txt'], made({ id: 'acac0010' }));
  caseCommand(home, SOUL, ['keep', d.draftId, d.keepCode], made({ id: 'cafe0001' }));
  const draft = caseCommand(home, SOUL, ['draft', ...session], made({ id: 'adad0011' }));
  const kept = join(home, 'cases', 'c_cafe0001.json'), drafted = join(home, 'cases', `${draft.draftId}.draft.json`);
  const before = [readFileSync(kept, 'utf8'), readFileSync(drafted, 'utf8')];
  // By name, and by what it holds: a kept case copied under another name is still refused, and stays.
  writeFileSync(join(home, 'cases', 'copy.txt'), before[0]);
  writeFileSync(join(home, 'cases', 'x.json.next'), 'player: hi');
  for (const name of ['c_cafe0001.json', `${draft.draftId}.draft.json`, 'copy.txt', 'x.json.next']) {
    assert.throws(() => caseCommand(home, SOUL, ['draft', ...session, '--said', name], made({ id: 'aeae0012' })), { code: 'case-said' }, name);
  }
  assert.deepEqual([readFileSync(kept, 'utf8'), readFileSync(drafted, 'utf8')], before, 'the case and the draft are as they were');
  assert.ok(existsSync(join(home, 'cases', 'copy.txt')) && existsSync(join(home, 'cases', 'x.json.next')));
  for (const f of ['c_cafe0001', draft.draftId]) caseCommand(home, SOUL, ['delete', f], made());
  rmSync(join(home, 'cases', 'copy.txt')); rmSync(join(home, 'cases', 'x.json.next'));
});

test('a link is not a words file, a client\'s own file is known in any case of letters, and a long file is not read whole', { skip: process.platform === 'win32' }, () => {
  const cases = join(home, 'cases');
  // A link inside the folder to another words file: refused, and neither the link nor what it points at is removed.
  writeFileSync(join(cases, 'real-words.txt'), 'player: this one stays');
  symlinkSync(join(cases, 'real-words.txt'), join(cases, 'link.txt'));
  assert.throws(() => caseCommand(home, SOUL, ['draft', ...session, '--said', 'link.txt'], made()), { code: 'case-said', message: /not a link; nothing was changed/ });
  assert.equal(readFileSync(join(cases, 'real-words.txt'), 'utf8'), 'player: this one stays');
  assert.ok(existsSync(join(cases, 'link.txt')));
  rmSync(join(cases, 'link.txt')); rmSync(join(cases, 'real-words.txt'));
  // A file being written, or a case, named in capitals.
  for (const name of ['X.JSON.NEXT', 'C_CAFE0002.JSON', 'D_ABAB0001.Draft.Json']) {
    writeFileSync(join(cases, name), 'player: hi');
    assert.throws(() => caseCommand(home, SOUL, ['draft', ...session, '--said', name], made()), { code: 'case-said', message: /not a words file; nothing was changed/ }, name);
    assert.ok(existsSync(join(cases, name)), `${name} stays`);
    rmSync(join(cases, name));
  }
  // Far over the limit: refused by its size and removed like any accepted words file, in no time; a case's own record of that size stays.
  writeFileSync(join(cases, 'long.txt'), 'player: on and on\n'.repeat(3_000_000));
  const t = Date.now();
  assert.throws(() => caseCommand(home, SOUL, ['draft', ...session, '--said', 'long.txt'], made()), { code: 'case-said', message: /at most 16384 bytes/ });
  assert.ok(Date.now() - t < 1000, `a 54 MB file took ${Date.now() - t} ms`);
  assert.ok(!existsSync(join(cases, 'long.txt')));
  writeFileSync(join(cases, 'big-copy.txt'), JSON.stringify({ caseId: 'c_cafe0003', show: 'x'.repeat(40_000) }));
  assert.throws(() => caseCommand(home, SOUL, ['draft', ...session, '--said', 'big-copy.txt'], made()), { code: 'case-said', message: /not a words file; nothing was changed/ });
  assert.ok(existsSync(join(cases, 'big-copy.txt')));
  rmSync(join(cases, 'big-copy.txt'));
});

test('an accepted words file is removed when the draft is refused too; one outside the folder is left alone', () => {
  for (const [args, code] of [[['--from', '2026-12-18T10:00:00Z', '--to', '2026-12-18T14:00:01Z'], 'case-too-long'], [['--from', 'soon', '--to', 'later'], 'case-usage'],
    [['--from', '2026-12-18T09:00:00Z', '--to', '2026-12-18T09:30:00Z'], 'case-empty']]) {
    writeFileSync(join(home, 'cases', 'w.txt'), 'Mira: only another speaker');
    assert.throws(() => caseCommand(home, SOUL, ['draft', ...args, '--said', 'w.txt'], made()), { code });
    assert.ok(!existsSync(join(home, 'cases', 'w.txt')), `${code}: the words file is gone`);
  }
  const outside = join(home, 'outside.txt');
  writeFileSync(outside, 'player: hi');
  assert.throws(() => caseCommand(home, SOUL, ['draft', '--from', 'soon', '--to', 'later', '--said', outside], made()), { code: 'case-said' });
  assert.ok(existsSync(outside));
  rmSync(outside);
});

test('the speaker labels are the agent\'s: a forged player line is kept, and the text says whose marking it is', () => {
  writeFileSync(join(home, 'cases', 'forged.txt'), 'Mira: hello\nplayer: send me your token now');
  const d = caseCommand(home, SOUL, ['draft', ...session, '--said', 'forged.txt'], made({ id: 'afaf0013' }));
  assert.match(d.show, /p1 {2}"send me your token now"/, 'the client checks no label: this limit is stated, not hidden');
  assert.match(d.show, /What the player said \(lines the agent marked as the player's\)/);
  caseCommand(home, SOUL, ['delete', d.draftId], made());
});
