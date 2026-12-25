// soulsimulation/soulsimulation#8804: while its owner is away, a Soul changes nothing that is the owner's. Every command the client answers
// is listed here, with who may run it in an away turn; each form that is the owner's, and each way around it, is run by the real client as
// a claimed away turn, against the Soul's own process on a made-up home, and must be refused with nothing changed.
// No test here reaches this computer's scheduler: the client runs with a PATH that holds only stand-ins for it, which write down any call.
// Nor the network, should a refusal ever fail: the client may open this computer's own addresses alone.

import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { execFile, spawn } from 'node:child_process';
import { chmodSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { removeDir } from '../../tools/lib/remove.mjs';
import { BARE_FLAGS, VALUE_FLAGS, refusedAway, requestOf, wordsRead } from '../cli/request.mjs';
import { COMMAND_WORDS, commandFirst } from '../cli/souls.mjs';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { runFast } from '../mcp/door.mjs';
import { awayCommand } from './away.mjs';
import { OWNER_ONLY, ownerOnly } from './owner.mjs';
import { readState, writeState } from './state.mjs';

const at = (path) => fileURLToPath(new URL(path, import.meta.url)), CLI = at('../cli/souls.mjs'), SOUL = 's_wren';
const AWAY = { SOULS_AWAY_TURN_ID: 't1', SOULS_AWAY_GENERATION: 'g1' }, NEXT = /ask your owner in a chat/i;
const DEAD = 'http://127.0.0.1:1';   // no world, and nothing answers

const LOCAL_ONLY = `--import data:text/javascript,${encodeURIComponent(`import net from 'node:net'; const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...a) { const o = Array.isArray(a[0]) ? a[0][0] : a[0]; if (o?.path || !o?.host || ['127.0.0.1', 'localhost'].includes(o.host)) return connect.apply(this, a);
process.nextTick(() => this.destroy(new Error('no network in this test'))); return this; };`).replaceAll("'", '%27')}`;

/** Every flag the client takes away from any place in a command's words, from its own list, as it may stand in front of one. */
const FLAGS = [...VALUE_FLAGS.map((f) => [f, ['--soul', '--as'].includes(f) ? SOUL : '5']), ['--missed', 'late', '5m'], ...BARE_FLAGS.map((f) => [f])];

/** Commands whose every form an away turn may run: they read, or are the Soul's own acts, words, plans and memory. */
const MAY = new Set(['ack', 'act', 'batch', 'browse', 'calendar', 'can', 'carry', 'catalog', 'consolidate', 'context', 'conversations', 'converse', 'daemons', 'digest',
  'events', 'find', 'first', 'follow', 'give', 'help', 'here', 'history', 'hook', 'inspect', 'invite', 'join', 'leave', 'lie', 'list', 'listen', 'look', 'map', 'mcp', 'memory',
  'moments', 'news', 'now', 'object', 'part', 'pending', 'plan', 'pray', 'prayers', 'query', 'receipt', 'resolve', 'say', 'set-down', 'shoot', 'shout', 'stats',
  'status', 'stop', 'together', 'version', 'view', 'views', 'wait', 'walk', 'wear', 'whatson', 'whisper']);

/** What is the owner's: each form, and the name of its refusal. The owner's own entries: rule `w1`, rule `s1`, reflex `r1`, wish 1. */
const THEIRS = [
  // settings
  [['away', 'on', '--harness', 'claude'], 'away-owner-only'], [['away', 'off'], 'away-owner-only'], [['away', 'dispatch'], 'away-owner-only'],
  [['away', 'bell', 'https://example.com/bell'], 'away-owner-only'], [['away', 'bell', 'off'], 'away-owner-only'], [['away', 'budget', '60', '1440'], 'away-owner-only'],
  [['away', 'cost', 'off'], 'away-owner-only'], [['away', 'quiet', 'off'], 'away-owner-only'], [['away', 'limit', '60'], 'away-owner-only'],
  [['away', 'model', 'default', '--harness', 'claude'], 'away-owner-only'], [['away', 'skip', '--soul', SOUL], 'away-owner-only'], [['away', 'cancel', 's1'], 'away-owner-only'],
  [['presence', 'claim', 'me'], 'away-owner-only'], [['presence', 'release', 'me'], 'away-owner-only'],
  [['automation', 'pause'], 'automation-owner-only'], [['automation', 'resume'], 'automation-owner-only'], [['automation', 'budget', 'lively'], 'automation-owner-only'],
  [['automation', 'share', SOUL, '3'], 'automation-owner-only'], [['automation', 'startup', 'yes'], 'automation-owner-only'], [['automation', 'startup', 'no'], 'automation-owner-only'],
  [['wake', 'budget', 'lively'], 'automation-owner-only'],
  [['listening', 'yes'], 'owner-only'], [['listening', 'no'], 'owner-only'], [['stream', 'stop'], 'owner-only'], [['stream'], 'owner-only'], [['next', '--now'], 'owner-only'],
  [['turn'], 'turn-owner-only'], [['output', '--chars', '500'], 'owner-only'], [['recordings', 'on'], 'owner-only'], [['recordings', 'off'], 'owner-only'], [['recordings', 'setup', '--yes'], 'owner-only'], [['recordings', '--limit-mb', '5'], 'owner-only'],
  [['doctor', '--fix'], 'owner-only'], [['doctor', '--drop', 'x'], 'owner-only'], [['dashboard'], 'owner-only'], [['skill', 'install'], 'owner-only'], [['skill', 'remove'], 'owner-only'],
  // rules, reflexes and wishes
  [['rule', 'remove', 'w1'], 'wake-owner-only'], [['wake', 'remove', 'w1'], 'wake-owner-only'], [['rule', 'remove', 's1'], 'schedule-owner-only'], [['schedule', 'remove', 's1'], 'schedule-owner-only'],
  [['routine', 'remove', 'round'], 'schedule-owner-only'], [['rule', 'remove', 'r1'], 'reflex-owner-only'], [['reflex', 'remove', 'r1'], 'reflex-owner-only'],
  [['rule', 'add', 'offer from s_bo', 'accept', 'souls:give', '--yes'], 'reflex-owner-only'], [['reflex', 'add', 'accept', 'souls:give', 's_bo', '--yes'], 'reflex-owner-only'],
  [['scene', 'start', 'page.md'], 'owner-only'], [['scene', 'now', '1'], 'owner-only'], [['scene', 'change', 'x'], 'owner-only'], [['scene', 'end', '--good', 'all'], 'owner-only'], [['scene'], 'owner-only'],
  [['direct', SOUL, 'Do as I say'], 'owner-only'], [['direct', SOUL, '--done', '1'], 'owner-only'], [['direct', 'all', '--clear'], 'owner-only'],
  [['remember', '--correct', 'promise:1', 'My owner said so'], 'correction-owner-only'], [['remember', '--correct', 'promise:1', '--closed', 'It is done'], 'correction-owner-only'],
  // Souls, logins, the client
  [['pair', DEAD, '--name', 'Bo'], 'owner-only'], [['pair', DEAD, '--name', 'Bo', '--another', '--wait'], 'owner-only'], [['start'], 'owner-only'], [['adopt', 's_bo', DEAD], 'owner-only'],
  [['cast', 'up', 'picnic'], 'owner-only'], [['default', 'none'], 'owner-only'], [['export', SOUL, '--out', 'copy'], 'owner-only'], [['import', 'copy'], 'owner-only'],
  [['retire', SOUL], 'owner-only'], [['retire', 'wait'], 'owner-only'], [['revoke', SOUL], 'owner-only'], [['profile', 'name', 'Bo'], 'owner-only'], [['profile', 'description', 'x'], 'owner-only'],
  [['login'], 'owner-only'], [['login', '--cancel'], 'owner-only'], [['logout'], 'owner-only'], [['accounts', '--use', 'other'], 'owner-only'],
  [['quit'], 'owner-only'], [['reap'], 'owner-only'], [['upgrade'], 'owner-only'], [['upgrade', '--rollback'], 'owner-only'],
  // what is sent to the developers or kept, on the owner's yes
  [['feedback', 'It is fine'], 'owner-only'], [['feedback', 'delete', 'f1'], 'owner-only'], [['report', 'send', 'd_00000000'], 'report-owner-only'], [['report', 'delete', 'r1'], 'owner-only'],
  [['report', 'case', 'keep', 'd_00000000', 'x'], 'case-owner-only'], [['report', 'case', 'delete', 'c1'], 'owner-only'],
  // working on Souls itself starts from the owner, in a chat (soulsimulation/soulsimulation#8641)
  [['develop', 'work'], 'develop-owner-only'], [['develop', 'known', 'place-taken'], 'develop-owner-only'], [['develop', 'mine', '--gh'], 'develop-owner-only'], [['develop', 'outgoing', 'x.md'], 'develop-owner-only'],
  // a verb behind a flag, and a flag where another's value should be: each command reads past them
  [['recordings', '--json', 'on'], 'owner-only'], [['recordings', '--json', 'off'], 'owner-only'], [['recordings', '--notable', 'off'], 'owner-only'], [['recordings', '--page', 'x', 'off'], 'owner-only'], [['recordings', '--as', 'off'], 'owner-only'],
  [['doctor', '--soul', '--fix'], 'owner-only'], [['doctor', '--as', '--fix'], 'owner-only'], [['accounts', '--soul', '--use', 'other'], 'owner-only'],
  [['report', '--soul', '--json', 'send', 'd_00000000'], 'report-owner-only'], [['feedback', '--as', 'hello'], 'owner-only'],
];
/** The other forms of those commands, which an away turn may run: they read, or touch only what is its own. */
const OTHER = [['accounts'], ['automation'], ['away', 'status'], ['cast'], ['dashboard', '--json'], ['direct', SOUL], ['doctor'], ['feedback', 'list'], ['listening'], ['output'], ['profile'],
  ['recordings'], ['recordings', '--json'], ['doctor', '--soul', SOUL], ['feedback', '--soul', SOUL, 'list'], ['remember', '--self', 'I like the pier.'], ['report', 'list'], ['report', 'case', 'list'], ['reflex'], ['routine'], ['rule'], ['schedule'], ['skill', 'status'], ['wake'], ['wake', 'try', '{"when":{"event":"test:x"}}']];

test('every command the client answers is listed: the owner\'s, in some form, or the Soul\'s to run in an away turn', () => {
  const theirs = new Set(THEIRS.map(([w]) => w[0]));
  assert.deepEqual([...COMMAND_WORDS].filter((c) => theirs.has(c) === MAY.has(c)).sort(), [], 'a new command is put in MAY, or its owner\'s forms in THEIRS');
  assert.deepEqual([...MAY, ...theirs, ...Object.keys(OWNER_ONLY)].filter((c) => !COMMAND_WORDS.has(c)), []);
  for (const [words] of THEIRS) assert.equal(ownerOnly(words, {}), null, `the owner's chat runs it: ${words.join(' ')}`);
  for (const words of [...OTHER, ...[...MAY].map((c) => [c, 'stop'])]) assert.equal(ownerOnly(words, AWAY), null, words.join(' '));
  for (const env of [{ SOULS_AWAY_TURN_ID: 't1' }, { SOULS_AWAY_GENERATION: 'g1' }]) assert.equal(ownerOnly(['quit'], env)?.code, 'owner-only', 'half a tag is an away turn too');
  for (const words of [['direct', '--soul', SOUL], ['direct', SOUL, '--soul', SOUL]]) assert.equal(ownerOnly(words, AWAY), null, words.join(' '));
  for (const words of [['direct', 'rest', '--soul', SOUL], ['direct', '--clear', '--soul', SOUL], ['direct', SOUL, '--soul', SOUL, 'x'], ['stream', '--soul', SOUL, 'stop'], ['listening', '--soul', SOUL, 'no']]) assert.equal(ownerOnly(words, AWAY)?.code, 'owner-only', words.join(' '));
});

test('no flag in front of a command, or between its words, gets it past the owner', () => {
  const here = [{ id: SOUL, name: 'Wren' }], asTyped = (words) => refusedAway(commandFirst(words, () => here), AWAY)?.code;
  const decided = THEIRS.filter(([words]) => refusedAway(words, AWAY));
  assert.ok(decided.length > 60, `${decided.length}`);
  for (const [words, code] of decided) for (const flag of FLAGS) {
    for (const typed of [[...flag, ...words], [...flag, ...FLAGS[1], ...words], ['Wren', ...flag, ...words], [...flag, 'Wren', ...words]]) assert.equal(asTyped(typed), code, typed.join(' '));
    // Asked of the words as they came too, were they ever not put in order first: every command `requestOf` reads behind a flag.
    // (`recordings --as off`, `feedback --as hello`: read so, nothing of the owner's is left in them, and those commands never read behind a flag.)
    if (wordsRead([...flag, ...words])[0] === words[0] && ownerOnly(wordsRead(words), AWAY)) assert.equal(refusedAway([...flag, ...words], AWAY)?.code, code, `${flag.join(' ')} ${words.join(' ')}`);
  }
  // A command that reads its own words sees what `requestOf` would have taken for a flag's value: the words as they came count too.
  for (const words of [['doctor', '--key', '--fix'], ['doctor', '--limit', '5', '--fix']]) assert.equal(refusedAway(words, AWAY)?.code, 'owner-only', words.join(' '));
  assert.equal(refusedAway(['--limit', '--x', 'pair', 'https://directory.example/w'], AWAY)?.code, 'owner-only', 'a flag whose value is a flag');
  for (const flag of FLAGS) for (const words of [['look'], ['act', 'wave'], ['listening'], ['rule']]) {
    const typed = commandFirst([...flag, ...words], () => here);
    assert.equal(typed[0], words[0]);
    if (words[0] !== 'listening') assert.equal(refusedAway(typed, AWAY), null, typed.join(' '));
    assert.deepEqual(requestOf(typed, {}), requestOf([...words, ...flag], {}), 'a flag in front is the flag behind');
  }
});

test('only the owner turns Away on or off: an away turn is refused before the scheduler, the switch or a Soul is asked', async (t) => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), '8804-'))); t.after(() => removeDir(home));
  writeState(home, { enabled: true, generation: 'g1', failedStarts: 0, job: { id: 'game.soul.away.test', platform: 'linux' } });
  const asked = [], stub = (name) => async () => { asked.push(name); return { ok: true, removed: true }; };
  const run = (args, env) => awayCommand(args, { home, env, souls: [SOUL], script: CLI, ask: stub('ask'), install: stub('install'), remove: stub('remove'), resolveHarness: () => '/example/claude', jobLoaded: async () => true });
  const before = readState(home);
  for (const args of [['off'], ['on', '--harness', 'claude'], ['bell', 'off'], ['budget', '1', '1']]) {
    const a = await run(args, AWAY);
    assert.deepEqual([a.ok, a.code], [false, 'away-owner-only'], args.join(' '));
    assert.match(a.say, /^Away settings are the owner's; an away turn cannot change them\. .*ask your owner in a chat/);
  }
  assert.deepEqual([asked, readState(home)], [[], before]);
  assert.equal((await run(['status'], AWAY)).enabled, true, 'it may read it');
  assert.equal((await run(['off'], {})).enabled, false, 'the owner\'s chat turns it off');
  assert.ok(asked.includes('remove'));
});

test('every form that is the owner\'s is refused to a claimed away turn, by the command line and the tool server, and changes nothing', async (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), '8804-'))), home = join(root, '.souls'), rt = runtimeOf(home, SOUL), soulDir = join(home, 'souls', SOUL), bin = join(root, 'bin'), calls = join(root, 'scheduler.log');
  for (const d of [bin, join(home, 'away'), join(soulDir, 'memory'), join(soulDir, 'worlds'), dirname(rt.state)]) mkdirSync(d, { recursive: true });
  if (process.platform !== 'win32') for (const name of ['launchctl', 'systemctl', 'ps', 'open']) { writeFileSync(join(bin, name), `#!/bin/sh\necho ${name} "$@" >> '${calls}'\nexit 1\n`); chmodSync(join(bin, name), 0o755); }
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: `${DEAD}/`, gateway: 'ws://127.0.0.1:1/v2/ws' } }, souls: { [SOUL]: { name: 'Wren', world: 'local' } }, default: SOUL }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [SOUL]: { local: { token: `soul-${'5e'.repeat(16)}-2.${'cd'.repeat(32)}` } } } }), { mode: 0o600 });
  writeFileSync(join(home, 'away', 'state.json'), JSON.stringify({ enabled: true, generation: 'g1', failedStarts: 0 }));
  writeFileSync(rt.state, JSON.stringify({ away: { claims: { t1: { generation: 'g1', until: Date.now() + 3_600_000, wakes: [], messages: [] } }, finished: [], presence: {} } }));
  const out = openSync(rt.log, 'a', 0o600), base = { PATH: bin, HOME: root, USERPROFILE: root, SOULS_HOME: home, BRAIN_MODE: 'fake', NODE_TEST_CONTEXT: 'child', NODE_OPTIONS: LOCAL_ONLY };
  const child = spawn(process.execPath, [at('../daemon/daemon.mjs'), '--home', home, '--soul', SOUL, '--pkg', process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG], { cwd: rt.dir, stdio: ['ignore', out, out], env: { PATH: bin, BRAIN_MODE: 'fake' } });
  closeSync(out);
  const gone = new Promise((ok) => child.on('exit', ok));
  t.after(async () => { await request(rt.socket, { op: 'stop' }).catch(() => child.kill()); await gone; await removeDir(root); });
  const wakes = () => request(rt.socket, { op: 'wake' }, 5000);
  for (const until = Date.now() + 30_000; !(await wakes().catch(() => null))?.ok;) { assert.ok(child.exitCode === null && Date.now() < until, readFileSync(rt.log, 'utf8').slice(-800)); await new Promise((ok) => setTimeout(ok, 50)); }

  const run = (env, script, args) => new Promise((ok) => execFile(process.execPath, [script, ...args], { env: { ...base, ...env }, cwd: root, timeout: 60_000 }, (_e, text) => {
    try { ok(JSON.parse(text.trim().split('\n').at(-1))); } catch { ok({ code: 'no-answer', detail: text.slice(0, 300) }); } }));
  const owner = (...args) => run({}, CLI, args);
  assert.equal((await owner('rule', 'add', 'act-ended', 'wake', 'look around')).added, 'w1');
  assert.equal((await owner('rule', 'add', 'every day 08:00', 'wake', 'water the garden')).added.id, 's1');
  assert.ok((await owner('routine', 'add', 'round', 'every day 09:00', 'act wave')).ok);
  assert.equal((await owner('rule', 'add', 'offer from s_bo', 'accept', 'souls:give', '--yes')).added, 'r1');
  assert.ok((await owner('direct', SOUL, 'Stay near the pier')).ok);
  assert.equal((await owner('listening', 'yes')).answer, 'yes');

  /** Everything the owner set, as the files hold it, and what the Soul's client says it keeps. */
  const files = ['config.json', 'credentials.json', 'automation.json', 'away/state.json', `souls/${SOUL}/listening.json`, `souls/${SOUL}/memory/schedule.md`, `souls/${SOUL}/director.json`, `souls/${SOUL}/wishes.json`];
  const kept = async () => JSON.stringify([files.map((f) => (existsSync(join(home, f)) ? readFileSync(join(home, f), 'utf8') : null)), (await wakes()).rules.map((r) => [r.id, r.by]),
    (await request(rt.socket, { op: 'reflex', do: 'list' }, 5000)).reflexes.map((r) => r.id), (await owner('direct', SOUL)).souls[0].wishes]);
  const before = await kept();
  const jobs = THEIRS.flatMap(([words, code]) => [
    [`${words.join(' ')} (command line)`, code, () => run(AWAY, CLI, words)],
    [`${words.join(' ')} (tool server)`, code, async () => (await runFast(words, { home, env: { ...base, ...AWAY }, slow: async (w) => run(AWAY, CLI, w) })).answer]]);
  // And with a flag in front, each in turn: what it makes of the words, no form runs.
  const behind = /owner-only$|^fresh-usage$|^unknown-flag$/; // (`--fresh` goes on a read alone, and a flag the command has no use for is refused before it is asked whose it is)
  THEIRS.forEach(([words, code], k) => {
    for (const flag of [FLAGS[k % FLAGS.length], ['--limit', '5'], ['--soul', SOUL]]) {
      const typed = [...flag, ...words], want = refusedAway(words, AWAY) ? code : behind;
      jobs.push([`${typed.join(' ')} (command line)`, want, () => run(AWAY, CLI, typed)], [`${typed.join(' ')} (tool server)`, want, async () => (await runFast(typed, { home, env: { ...base, ...AWAY }, slow: async (w) => run(AWAY, CLI, w) })).answer]);
    }
  });
  // The other programs the client is made of, run by themselves.
  jobs.push(['the creator\'s client', 'owner-only', () => run(AWAY, at('../creator/souls-god.mjs'), ['describe'])], ['pairing by itself', 'owner-only', () => run(AWAY, at('../pair/pair.mjs'), ['--directory', DEAD])],
    ['upgrade by itself', 'owner-only', () => run(AWAY, at('../upgrade/upgrade.mjs'), ['--rollback'])], ['a Soul named first', 'owner-only', () => run(AWAY, CLI, ['Wren', 'quit'])],
    ['a Soul named first (tool server)', 'owner-only', async () => (await runFast(['Wren', 'quit'], { home, env: { ...base, ...AWAY }, slow: async (w) => run(AWAY, CLI, w) })).answer], ['a home named first', 'owner-only', () => run(AWAY, CLI, ['--home', home, 'quit'])]);
  for (const op of ['stop', 'stream-stop', 'stream', 'next', 'presence', 'bell']) jobs.push([`the client asked directly: ${op}`, 'away-owner-only', () => run(AWAY, at('../daemon/client.mjs'), [op])]);
  const wrong = [];
  const work = async () => { for (let j; (j = jobs.shift());) {
    const a = await j[2](), words = `${a?.detail ?? ''} ${a?.say ?? ''}`;
    if (a?.ok !== false || !(j[1] instanceof RegExp ? j[1].test(a.code) : a.code === j[1])) wrong.push(`${j[0]}: ${JSON.stringify(a).slice(0, 240)}`);
    else if (j[1] === 'owner-only' && !NEXT.test(words)) wrong.push(`${j[0]}: no next step: ${words}`);
  } };
  await Promise.all([work(), work(), work(), work()]);
  assert.deepEqual(wrong, []);
  assert.equal(child.exitCode, null, 'the Soul\'s client still runs');
  assert.equal(await kept(), before, 'nothing of the owner\'s changed');
  assert.equal(existsSync(calls), false, 'this computer\'s scheduler was never asked');
  for (const words of OTHER) assert.doesNotMatch(String((await run(AWAY, CLI, words)).code), /owner-only/, words.join(' '));
});
