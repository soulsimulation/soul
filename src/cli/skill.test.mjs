// D4 (0.132 Core), K32 (#6083): the served skill is a short core (skill/SKILL.md) and help pages (help/<topic>.md),
// K04's design (help/README.md); souls#6426: the core is an index that gets to the first act, printed by `help skill`. Each holds its byte limit; each index line has its page and the page's `When:` says
// the same; every command the core or a page writes in code (`<command> ...`) is one the client answers, and a
// daemon command parses with its flags; every command the skill taught before the split is taught in exactly one
// home; a refusal a page explains names it. No world, no daemon.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { awayNext, courseRowOf, nextReturn } from '../check/aboard.mjs';
import { HOME_COMMANDS } from '../home/commands.mjs';
import { STUB } from '../home/stub.mjs';
import { HOSTED_INSTRUCTIONS } from '../mcp/server.mjs';
import { CODE_PAGES, HARNESS_PAGES, INDEXED, PAGES, SECOND, helpFor, pageOf, pageText, skillText, whenOf } from '../help/pages.mjs';
import { HARNESSES, NOT_TESTED, harnessOf } from '../help/harness.mjs';
import { outOfShape } from './shape.test.mjs';
import { newPlan } from '../schedule/plan.mjs';
import { upgradeBundle } from '../upgrade/served.mjs';
import { LISTENING_OFFER, LOCAL, OPS, UNLISTED, help, requestOf } from './souls.mjs';

const client = join(dirname(fileURLToPath(import.meta.url)), '../..');
const core = readFileSync(join(client, 'skill/SKILL.md'), 'utf8');
const pages = Object.fromEntries(PAGES.map((p) => [p, pageText(p)]));
const COMMANDS = new Set([...OPS, ...LOCAL, ...HOME_COMMANDS, 'shoot', 'view', 'map', 'views', 'upgrade', 'version', 'feedback', 'report', 'turn', 'direct', 'scene', 'output', 'next', 'develop']);
// Code spans that are not commands: values, act words, the event pattern quoted and the whole line (souls#6425).
// souls#7210, souls#7211: `claude plugin …` and `codex plugin …` are the app's own commands (its prompt the owner's button), not the client's.
const NOT_COMMANDS = /^(node (~\/)?(\.?souls\/)?soul\.mjs|claude plugin |codex plugin |in 10m|which-soul|ok: (true|false)|<|'\{|20:00|stopped-locally|not-connected|every <|grep -m1)/;
const bytes = (s) => Buffer.byteLength(s);

/** Each code span that reads as a command line: a lowercase word, then arguments. */
const commandsIn = (text) => [...text.matchAll(/`([^`\n]+)`/g)].map((m) => m[1])
  .filter((s) => /^[a-z][a-z-]*( |$)/.test(s) && !NOT_COMMANDS.test(s) && (s.includes(' ') || COMMANDS.has(s)));
/** The core's index: `help <topic>` → its words, as each line of "## Help pages" writes them. */
const indexOf = (text) => {
  const lines = text.slice(text.indexOf('## Help pages')).split('\n').filter((l) => l.startsWith('- `help '));
  const index = new Map();
  for (const l of lines) for (const m of l.matchAll(/`help ([a-z<>-]+)`: (.*?)(?= `help |$)/g)) index.set(m[1], m[2]);
  return { lines, index };
};

// The one home of each command the skill taught before the split (K04 section 5). `carry`, `parts` and `build` are
// one home, as are the three away pages.
const HOME = {
  core: ['ack', 'act', 'find', 'first', 'help', 'here', 'inspect', 'look', 'pending', 'stop'],
  start: ['listening', 'pair', 'start', 'upgrade'],
  find: ['batch', 'catalog', 'context', 'query'],
  acts: ['can', 'object', 'receipt', 'set-down'],
  talk: ['converse', 'invite', 'conversations', 'now', 'say', 'shout', 'whisper'],
  together: ['follow', 'give', 'join', 'leave', 'together'],
  carry: ['carry', 'part'],
  time: ['calendar', 'plan', 'rule', 'whatson'],
  awake: ['automation', 'status', 'stream'],
  away: ['away'],
  memory: ['history', 'memory', 'remember'],
  pictures: ['map', 'shoot', 'view', 'views'],
  news: ['news'],
  account: ['accounts', 'adopt', 'dashboard', 'export', 'list', 'login', 'logout', 'profile', 'retire', 'revoke'],
  creator: ['pray', 'prayers'],
  upkeep: ['doctor', 'import', 'quit', 'version'], // souls#6570: import's home form, from doctor's home-elsewhere
  safety: ['feedback', 'report'],
};
const FAMILY = { dashboard: 'account', looks: 'account', wakes: 'time', habits: 'time', days: 'time', drive: 'time', parts: 'carry', build: 'carry', 'away-turn': 'away', 'away-setup': 'away', harnesses: 'awake',
  director: 'awake', 'director-turn': 'awake', 'director-notes': 'awake', 'director-together': 'awake', ...Object.fromEntries(HARNESS_PAGES.map((p) => [p, 'awake'])) };
// K53 (#6205): the director's pages name commands that K51 (`cast`, #6203) and K52 (`turn`, `direct`, #6204) add.
// Until one lands it counts as a command the client has; once it does, the check below holds it like any other.
const COMING = ['cast', 'turn', 'direct'].filter((c) => !COMMANDS.has(c));
// What the skill taught before the split (origin/main before K32, by the parser above, with the lines merged after K04).
const TAUGHT_BEFORE = ['ack', 'act', 'automation', 'batch', 'calendar', 'can', 'carry', 'catalog', 'context', 'conversations', 'converse', 'dashboard', 'events', 'feedback', 'find', 'help', 'here', 'history', 'inspect', 'join', 'leave', 'listening', 'login', 'look', 'memory', 'news', 'now', 'pair', 'pending', 'pray', 'prayers', 'profile', 'query', 'quit', 'receipt', 'reflex', 'remember', 'report', 'say', 'schedule', 'set-down', 'shoot', 'shout', 'start', 'stop', 'stream', 'together', 'upgrade', 'view', 'wait', 'wake', 'whatson', 'whisper'];
// souls#7215: what `rule` took over and the ways to receive that left the pages are taught nowhere now.
const LEFT = ['events', 'reflex', 'schedule', 'wait', 'wake'];

// souls#6426: the limits of the tree (help/README.md section 1). `served/instructions.md` holds its own (#6413).
const LIMITS = { start: 2000, approve: 1500, awake: 2500, wakes: 2500, looks: 16000 };
const limitOf = (page) => LIMITS[page] ?? (page.startsWith('harness/') ? 1800 : 2500);

// soulsimulation/soulsimulation#8359: 3,800, not 3,500, for the description's line on a Soul addressed by name alone (244
// bytes of frontmatter, which the app reads and `help skill` does not print); the body is as it was.
test('the core is at most 3,800 bytes; its index at most 14 lines of at most 100 bytes; with help start, at most 5,500', () => {
  assert.ok(bytes(core) <= 3800, `${bytes(core)} bytes`);
  const { lines } = indexOf(core);
  assert.ok(lines.length > 0 && lines.length <= 14, `${lines.length} index lines`);
  for (const l of lines) assert.ok(bytes(l) <= 100, `${bytes(l)} bytes: ${l}`);
  assert.ok(bytes(core) + bytes(pages.start) <= 5500, `core and help start: ${bytes(core) + bytes(pages.start)} bytes`);
  assert.ok(core.includes('\nNew chat or new Soul: `help start`.\n'), 'the core names help start in its own line, not in the index');
  assert.ok(!indexOf(core).index.has('start'));
});

// souls#7916: the agent carries out its owner's wish, never hands the choices back, and starts its listener before any
// turn ends, the first too (a rehearsal guest whose party ended went deaf under "joined or waiting"); said once, near
// the top, before the rules.
test('the core says the agent\'s part before its rules: carry out the wish, report, and keep itself awake', () => {
  const part = core.split('\n## Your part\n')[1]?.split('\n## ')[0] ?? '';
  assert.ok(part && core.indexOf('## Your part') < core.indexOf('## Rules'), 'its own section, before the rules');
  for (const words of ['is yours to carry out', 'Never hand the choices back', 'ask only if', 'the first too', '`help harness`', 'unless your owner said no']) assert.ok(part.includes(words), words);
  assert.ok(bytes(part) <= 500, `${bytes(part)} bytes`);
});

// soulsimulation/soulsimulation#8359: 500, not 300, for the line on a Soul addressed by name, which the stub has said
// since souls#7915; both stay well inside the 1,024 characters the apps take.
test('the frontmatter follows the practice of skills: name souls, a description of at most 500 bytes that says when', () => {
  const front = /^---\n([\s\S]*?)\n---\n/.exec(core)?.[1] ?? '';
  assert.match(front, /^name: souls$/m);
  const description = /^description: (.+)$/m.exec(front)?.[1] ?? '';
  assert.ok(description && bytes(description) <= 500, `${bytes(description)} bytes`);
  assert.match(description, /\bUse when\b/);
  assert.doesNotMatch(description, /\b(I|you|your)\b/i, 'third person');
  // served/build.mjs stampSkill stamps these three.
  assert.match(front, /^\s*version: "\d+\.\d+\.\d+"$/m);
  assert.match(core, /soul\.mjs \d+\.\d+\.\d+/);
  assert.match(core, /skill \d+\.\d+\.\d+/);
});

test('the core alone teaches look, find, act, pending and ack, and names plan for an errand of several acts (souls#6431)', () => {
  const taught = new Set(commandsIn(core).map((s) => s.split(' ')[0]));
  for (const c of ['look', 'find', 'act', 'pending', 'ack', 'plan']) assert.ok(taught.has(c), c);
  for (const words of ["`plan 'act walk:library' 'act sit:<chair id>' --refused skip`", '`plan`:', '`plan stop`', 'a new one replaces it']) assert.ok(pages.time.includes(words), words);
  // souls#6651: a plan step takes a name as act does; one of several words is quoted inside the step
  assert.ok(pages.time.includes("`\"act 'walk:living room'\"`") && !/ids, not names/.test(pages.time));
  assert.doesNotMatch(core, /plan` of ids/);
});

test('help skill prints the installed core byte for byte; from the repository, skill/SKILL.md', () => {
  assert.equal(pageOf('skill'), 'skill');
  const home = mkdtempSync(join(tmpdir(), 'souls-skill-'));
  mkdirSync(join(home, 'bin'));
  const installed = core.replace('skill 0.1.0', 'skill 9.9.9');
  writeFileSync(join(home, 'bin/skill.md'), installed);
  assert.equal(skillText(home), installed);
  const was = process.env.SOULS_COMMAND;
  process.env.SOULS_COMMAND = 'node ~/.souls/soul.mjs'; // the chat's prefix is the shape: no word changes
  try {
    assert.equal(help('/nowhere', null, 'skill').text, core, 'no home: the packaged core, byte for byte');
    assert.equal(help(home, null, 'skill').text, installed, 'the home\'s installed core, byte for byte');
  } finally {
    if (was === undefined) delete process.env.SOULS_COMMAND; else process.env.SOULS_COMMAND = was;
  }
});

test('soulsimulation#8641: a client with no Soul and no skill yet says where to read instead, in `help` and `help skill`', async () => {
  // As a release is unpacked: the client's source with no `skill/` beside it, and no home.
  const dir = mkdtempSync(join(tmpdir(), 'souls-no-skill-')), copy = join(dir, 'client');
  mkdirSync(copy);
  cpSync(join(client, 'src'), join(copy, 'src'), { recursive: true });
  cpSync(join(client, 'package.json'), join(copy, 'package.json'));
  for (const beside of ['packages', 'content', 'plugin', 'served', 'tools', 'node_modules', 'kit']) if (existsSync(join(client, beside))) symlinkSync(join(client, beside), join(copy, beside), 'junction');
  const run = (home, ...words) => { const r = spawnSync(process.execPath, [join(copy, 'src/cli/souls.mjs'), ...words], { encoding: 'utf8', cwd: dir, env: { ...process.env, HOME: dir, USERPROFILE: dir, SOULS_HOME: home } }); return { status: r.status, text: r.stdout, stderr: r.stderr }; };
  const none = join(dir, 'none', '.souls'), index = run(none, 'help'), skill = run(none, 'help', 'skill');
  assert.equal(index.status, 0, index.stderr);
  const { note } = JSON.parse(index.text), refused = JSON.parse(skill.text);
  assert.ok(!note.includes('`help skill`'), 'not sent to a page that is not there');
  assert.equal(refused.code, 'skill-missing');
  for (const said of [note, refused.detail]) {
    const named = [...said.matchAll(/`help ([a-z]+)`/g)].map((m) => m[1]);
    assert.deepEqual(named, ['start', 'develop']);
    for (const page of named) assert.equal(run(none, 'help', page).status, 0, `help ${page} answers here`);
  }
  // So does a home with settings and no Soul: `upgrade` would install nothing there.
  const bare = join(dir, 'bare', '.souls'); mkdirSync(bare, { recursive: true }); writeFileSync(join(bare, 'config.json'), '{}');
  assert.equal(JSON.parse(run(bare, 'help', 'skill').text).detail, refused.detail);
  // A Soul's home that lost its skill keeps its own way back; one that has it is sent to it as before.
  const lost = join(dir, 'lost', '.souls'); mkdirSync(join(lost, 'bin'), { recursive: true }); writeFileSync(join(lost, 'config.json'), '{"clientSite":"https://souls.example"}');
  writeFileSync(join(lost, 'credentials.json'), JSON.stringify({ souls: { 'soul-aa-0': { garden: { token: 'fixture' } } } }));
  assert.match(JSON.parse(run(lost, 'help', 'skill').text).detail, /^no skill in this home: `upgrade` installs it$/);
  const noted = JSON.parse(run(lost, 'help').text).note;
  assert.ok(noted.includes('no skill in this home: `upgrade` installs it.') && !noted.includes('first Soul'), noted);
  // With no site in config.json `upgrade` has nowhere to fetch it from: it says to pair, and so does `help`.
  writeFileSync(join(lost, 'config.json'), '{}');
  assert.match((await upgradeBundle({ home: lost, version: '0.1.0' })).note, /pair a Soul first/);
  for (const said of [JSON.parse(run(lost, 'help', 'skill').text).detail, JSON.parse(run(lost, 'help').text).note]) assert.ok(/first Soul; until then `help start` says how to pair/.test(said) && !said.includes('`upgrade`'), said);
  writeFileSync(join(lost, 'bin/skill.md'), core);
  assert.match(JSON.parse(run(lost, 'help').text).note, /^Each command is taught in the souls skill, which `help skill` prints/);
});

test('every index line has its page and every indexed page its line; each page is at most 2,500 bytes, in the page form', () => {
  const { index } = indexOf(core);
  index.delete('<activity>'); // a kind's own how-to, from its entry: no file
  assert.deepEqual([...index.keys()].sort(), [...INDEXED].sort());
  for (const [topic, words] of index) assert.equal(whenOf(pages[topic]), words, `help ${topic}: its When: is the index line`);
  for (const [topic, text] of Object.entries(pages)) {
    assert.ok(bytes(text) <= limitOf(topic), `help ${topic}: ${bytes(text)} bytes`);
    // An app's page opens with the command that prints it: `# help harness codex` (souls#6427).
    assert.match(text, new RegExp(`^# help ${topic.replace('/', ' ')}\nWhen: .+\n`), `help ${topic} opens in the page form`);
    // Pages name other pages only in their last line, `See also:`, at most three.
    const lines = text.trimEnd().split('\n'), last = lines.at(-1);
    for (const l of lines.slice(0, -1)) for (const m of l.matchAll(/`help ([a-z-]+)`/g)) assert.ok(!PAGES.includes(m[1]), `help ${topic} names help ${m[1]} outside See also: ${l}`);
    if (last.startsWith('See also:')) assert.ok(last.match(/`help [a-z-]+`/g).length <= 3, `help ${topic}: ${last}`);
  }
  // `start` is read with the core (its own line names it), so its See also counts as the index's; souls#6427: the
  // tested table, `harnesses`, hangs off every app's page, which `help harness` reaches.
  const namedBy = (p, by) => by.some((i) => /^See also:.*$/m.exec(pages[i])?.[0].includes(`\`help ${p}\``));
  assert.ok(namedBy('harness', [...INDEXED, 'start']), 'help harness is named by a first page');
  for (const p of SECOND.filter((x) => x !== 'start')) assert.ok(namedBy(p, [...INDEXED, 'start']) || namedBy(p, HARNESS_PAGES), `help ${p} is named by an indexed page's See also`);
  for (const [name, text] of [['core', core], ...Object.entries(pages)]) assert.doesNotMatch(text, /schedule-wake/, `${name}: help schedule-wake is gone (souls#6425)`);
});

// souls#7428: `help looks` is a short procedure and the look catalogue, generated in soulsimulation/soulsimulation by
// `tools/make/humanoid/look-catalogue.mjs --write` between its markers; the procedure holds the ordinary page limit.
test('help looks: its procedure at most 2,500 bytes, the generated catalogue between its markers', () => {
  const text = pages.looks, a = text.indexOf('<!-- catalogue:start -->'), b = text.indexOf('<!-- catalogue:end -->');
  assert.ok(a > 0 && b > a, 'both markers, in order');
  assert.ok(bytes(text.slice(0, a) + text.slice(b)) <= 2500, `procedure: ${bytes(text.slice(0, a) + text.slice(b))} bytes`);
  assert.match(text.slice(a, b), /## Settings[\s\S]*## Colour names/, 'the catalogue is in it');
});

test('every command the core and the pages write exists, and each daemon command parses with its flags', () => {
  // A quoted JSON list stands as one; a quoted JSON object (a wake rule, souls#6433) as itself, placeholders as ids; a
  // placeholder as an id; an optional part's brackets go.
  const json = [];
  const words = (c) => c.replace(/'(\{[^']*\})'/g, (_, j) => `JSONRULE${json.push(j.replace(/<[^>]*>/g, 'ab-1')) - 1}`).replace(/'[^']*'/g, 'JSONLIST').replace(/"[^"]*"/g, 'x').replace(/<(sequence|cursor|minutes|seconds|n|min|s)>/g, '7').replace(/<[^>]*>/g, 'ab-1').replace(/\[|\]|\.\.\./g, ' ')
    .split(/\s+/).filter(Boolean).map((w) => (w === 'JSONLIST' ? '[]' : /^JSONRULE\d+$/.test(w) ? json[Number(w.slice(8))] : w));
  for (const [name, text] of [['core', core], ...Object.entries(pages)]) {
    const commands = commandsIn(text);
    assert.deepEqual(commands.filter((c) => !COMMANDS.has(c.split(' ')[0]) && !COMING.includes(c.split(' ')[0])), [], `${name}: commands the client does not have`);
    for (const c of commands.filter((x) => x.includes(' '))) {
      const w = words(c);
      if (!OPS.includes(w[0]) || w.some((x) => x.includes('|'))) continue; // a choice of forms is several commands
      const r = requestOf(w);
      assert.equal(r.refused, undefined, `${name}: ${c}: ${r.detail}`);
    }
  }
  assert.equal(requestOf(['act', 'sit:ab-1', '--for', 'm1', '--wait']).wait, true, 'act --for --wait');
  assert.deepEqual(requestOf(['here']).req, { op: 'look' });
  assert.match(core, /node ~\/\.souls\/soul\.mjs <command>/, 'the served file is soul.mjs, in ~/.souls (souls#6425)');
  for (const text of [core, ...Object.values(pages)]) assert.doesNotMatch(text, /souls\.mjs/, 'no other name for the client');
});

test('every command the skill taught before is taught in one home, the core or one page, and written with arguments nowhere else', () => {
  const homeOf = new Map(Object.entries(HOME).flatMap(([home, cs]) => cs.map((c) => [c, home])));
  const taught = (text, c) => commandsIn(text).some((s) => s.split(' ')[0] === c);
  const familyOf = (page) => FAMILY[page] ?? page;
  for (const c of TAUGHT_BEFORE.filter((x) => !LEFT.includes(x))) {
    const home = homeOf.get(c);
    assert.ok(home, `${c} has a home`);
    const texts = home === 'core' ? [core] : PAGES.filter((p) => familyOf(p) === home).map((p) => pages[p]);
    assert.ok(texts.some((t) => taught(t, c)), `${c} is taught in ${home}`);
  }
  // A page may use the core's loop in an example; any other command is written with arguments only in its home.
  for (const [page, text] of Object.entries(pages)) {
    for (const s of commandsIn(text).filter((x) => x.includes(' '))) {
      const c = s.split(' ')[0], home = homeOf.get(c);
      // `help start` is the core's own page, read with it at a session's start: a page may name its commands too.
      if (!home || home === 'core' || home === 'start') continue;
      assert.equal(familyOf(page), home, `help ${page} writes \`${s}\`, which ${home === 'core' ? 'the core' : `help ${home}`} teaches`);
    }
  }
  for (const s of commandsIn(core).filter((x) => x.includes(' '))) assert.equal(homeOf.get(s.split(' ')[0]), 'core', `the core writes \`${s}\`, taught in a page`);
});

test('the skill teaches recall in two steps, and where a Soul is now and has been (#6050, 5 Dec)', () => {
  assert.match(core, /`help memory`/);
  for (const words of ['`memory <words>`', 'then `find` or `inspect` those ids', '`find <its name>`', '`history --soul <name>`']) assert.ok(pages.memory.includes(words), words);
});

test('a refusal a page explains names that page in `help`; so does an answer that opens a state the core does not teach', () => {
  for (const [code, page] of Object.entries(CODE_PAGES)) assert.ok(pages[page].includes(`\`${code}\``), `help ${page} explains ${code}`);
  assert.equal(helpFor({ ok: false, code: 'boarding-frame-away' }, ['act']), 'help refusals');
  assert.equal(helpFor({ ok: true, phase: 'refused', code: 'carry-crew-too-small' }, ['carry', 'lift']), 'help carry');
  assert.equal(helpFor({ ok: false, code: 'feedback-private' }, ['feedback']), 'help safety');
  assert.equal(helpFor({ ok: false, code: 'not-connected' }, ['act']), undefined, 'a core refusal names no page');
  assert.equal(helpFor({ ok: true, to_join: [] }, ['look']), undefined, 'a plain look names none');
  assert.equal(helpFor({ ok: true, to_join: ['a lecture: join lec-1'] }, ['look']), 'help together');
  assert.equal(helpFor({ ok: true, phase: 'done' }, ['act', 'sit:b-1']), undefined, 'a done act names none');
  assert.equal(helpFor({ ok: true }, ['listening', 'yes']), 'help harness', 'souls#6427: the app\'s own listener');
  assert.equal(helpFor({ ok: true }, ['converse', 'start', 'Ada', 'hi']), 'help talk');
  assert.equal(helpFor({ ok: true }, ['carry', 'open', 'beam-1']), 'help carry');
  assert.equal(helpFor({ ok: true, aboard: 'the ferry, under way' }, ['act', 'board:f-1']), 'help acts');
  assert.equal(helpFor({ ok: true, help: 'help find' }, ['look']), undefined, 'one help field, never replaced');
});

// souls#6442: the refusals a live agent met at least twice in errands-v1 (souls#6546, its results in souls
// tools/client-eval/results), each with the answer its site gives for the errand's act: a `try` the client runs as
// written, or `stop` and one sentence saying who can change it.
const S = 1_000_000;
// A balloon at its stop for 60 s of each 180 s lap (world time 0 is a landing), as check/aboard.test.mjs has it.
const balloon = { id: 'b-1', name: 'eden-balloon', course: new Map([[1, [[[0, 0, 0], 60 * S]]], [2, 1]]) };
const courseAt = (_, t) => (Number(t) % (180 * S) < 60 * S ? [0n, 0n, 0n, 0n, 0n, 0n] : [0n, 1n, 2n, 0n, 0n, -3n]);
const MET = {
  // fly: `act ride:<the balloon>` while it is aloft, and again; a rise aboard it is refused the same way
  'boarding-frame-away': () => [
    awayNext(nextReturn(courseRowOf(new Map([['b-1', balloon], ['s-1', { id: 's-1', parent: 'b-1' }]]), 's-1'), { courseAt, now: 100 * S }), 'ride:b-1', { walk: '-20.0,30.0', real: Date.parse('2026-12-29T10:00:00.400Z') }),
    awayNext(nextReturn(balloon, { courseAt, now: 59.5 * S }), 'eden:rise'),
    awayNext(nextReturn({ id: 'b-1', name: 'eden-balloon' }, { courseAt, now: 0 }), 'ride:b-1'),
  ],
};
const words = (line) => [...line.matchAll(/'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2]);

test('a refusal a live agent met says what to do next: a try that runs as written, or stop and who can change it', () => {
  const [aloft, leaving, lost] = MET['boarding-frame-away']();
  assert.deepEqual([aloft, leaving], [{ try: "plan 'act walk:-20.0,30.0' 'wait until 2026-12-29T10:01:22Z' 'act ride:b-1'" }, { try: "plan 'wait 123s' 'act eden:rise'" }], 'there first, then back at its stop, then the act again; aboard already, only the wait');
  assert.deepEqual([lost.stop, /creator/.test(lost.why), lost.try], [true, true, undefined]);
  for (const [code, fixture] of Object.entries(MET)) {
    for (const answer of fixture()) {
      assert.ok(answer.try || (answer.stop === true && /^[^.;]+$/.test(answer.why)), `${code}: a try, or stop and one sentence`);
      if (!answer.try) continue;
      const w = words(answer.try), { req } = requestOf(w);
      assert.ok(!w.some((x) => ['cd', '--home'].includes(x)), `${code}: ${answer.try} is in the one shape`);
      if (req.op === 'plan') assert.equal(newPlan(req.steps, 0).steps.length, req.steps.length, `${code}: each step of ${answer.try} parses`);
    }
  }
});

// A code the page explains that only the world gives, which the client passes on as it comes (its source: worldd).
const RELAYED = new Set(['in-a-crew']);

test('every code the refusals page names is in the client\'s source, or is one the world gives and the client relays', () => {
  const src = join(client, 'src');
  const text = readdirSync(src, { recursive: true }).map(String).filter((f) => f.endsWith('.mjs') && !f.endsWith('.test.mjs') && f.replace(/\\/g, '/') !== 'help/pages.mjs')
    .map((f) => readFileSync(join(src, f), 'utf8')).join('\n');
  const codes = [...pages.refusals.matchAll(/`([a-z][a-z0-9]*(?:[-_][a-z0-9]+)+)`/g)].map((m) => m[1]);
  assert.ok(codes.length >= 10, 'the page names its codes');
  for (const code of codes) assert.ok(RELAYED.has(code) !== text.includes(code), `help refusals names \`${code}\`: ${RELAYED.has(code) ? 'the client has it now; take it off RELAYED' : 'no source file has it'}`);
});

test('help with no topic lists the index and the commands; a page prints its text; an unknown topic names the pages', () => {
  const h = help('/nowhere', null, undefined);
  assert.equal(h.ok, true);
  assert.deepEqual(new Set(h.commands), new Set([...COMMANDS].filter((c) => !UNLISTED.has(c))));
  assert.deepEqual(h.topics, INDEXED.map((p) => `help ${p}: ${whenOf(pages[p])}`));
  assert.equal(help('/nowhere', null, 'find').text, pages.find);
  assert.equal(help('/nowhere', null, 'listening').text, pages.awake, 'help listening prints the page that took its text');
  assert.equal(help('/nowhere', null, 'automation').text, pages.awake, 'help automation, its old name, prints it too');
  assert.throws(() => help('/nowhere', null, 'nope'), (e) => e.code === 'help-topics' && /`help` lists the pages; help <activity>/.test(e.message));
});

test('#5887: the away teaching is in help away and its two pages; the listening offer is in `listening`\'s own answer', () => {
  assert.match(pages.awake.trimEnd().split('\n').at(-1), /`help away`/, 'help awake names help away (souls#6426)');
  for (const words of ['up to 4 turns an hour', 'Only when your owner asks for turns while no chat is open', 'tokens per away turn']) assert.ok(pages.away.includes(words), words);
  for (const words of ['A waking turn starts with `pending`', 'Times and deadlines', 'Then end the turn: they answer in their time', 'what they say after waits for the next turn']) assert.ok(pages['away-turn'].includes(words), words);
  assert.ok(pages['away-setup'].includes('away bell'));
  assert.match(LISTENING_OFFER, /^May I keep a live listener running in this chat/);
});

test('K53 (#6205): the director pages hold the loop, the turn\'s words and the notes\' template', () => {
  assert.ok(core.includes('`help director`'));
  for (const words of ['`next --now`', '`cast`', '`direct <Soul|all> "<words>"`', '`automation pause`', '`.souls/director/NOTES.md`', 'near is not consent']) assert.ok(pages.director.includes(words), words);
  for (const words of ['`<soul> turn` starts it', '`pending`', '`direct`', 'never read another Soul\'s folder', '**A helper each.**', '**Without helpers.**']) assert.ok(pages['director-turn'].includes(words), words);
  // soulsimulation#9535: the loop is taught once, for one Soul and for ten, in help awake
  for (const words of ['One way, for one Soul, some or all', '`Mira,Bo next`', '`turns`', '`Mira turn`', 'Start `next` again, last']) assert.ok(pages.awake.includes(words), words);
  assert.ok(!/^\d\. /m.test(pages.director), 'help director numbers no loop of its own');
  // soulsimulation#9535: what a conductor missed: who starts a first turn, and how a group's goal is held by the world
  assert.ok(pages.director.includes('**First turns.** Neither `cast up` nor a wish starts a turn') && pages.director.includes('`turns`'));
  for (const words of ['never one sentence to `all`', '"in a rule"', 'stays open 60 seconds', 'It is done when the world says so']) assert.ok(pages['director-together'].includes(words), words);
  for (const words of ['## Cast', '## Standing directions', '## Story so far', '## Moments', '**Hand over**']) assert.ok(pages['director-notes'].includes(words), words);
});

// souls#6427: a page per app, from the one table of apps; `help harness` picks the app this command runs in.
const HEADINGS = ['Approve', 'Stay awake', 'Ask', 'Cannot', 'Tested'];
const sectionOf = (text, h) => text.split(`## ${h}\n`)[1]?.split('\n## ')[0] ?? '';

test('souls#6427 A1: help harness prints the page of the app it runs in; help harness <name> that app\'s', () => {
  assert.equal(pageOf('harness', { CLAUDECODE: '1' }), 'harness/claude-code');
  assert.equal(pageOf('harness', { CODEX_THREAD_ID: 'x' }), 'harness/codex');
  assert.equal(pageOf('harness', { CODEX_SANDBOX: 'seatbelt' }), 'harness/codex', 'two marks of one app');
  assert.equal(pageOf('harness', { CURSOR_TRACE_ID: 'x' }), 'harness/cursor');
  assert.equal(pageOf('harness', {}), 'harness/other');
  for (const h of HARNESSES) assert.equal(pageOf(`harness ${h.page}`), `harness/${h.page}`);
  assert.equal(pageOf('harness nowhere'), null);
  assert.equal(harnessOf({ GEMINI_CLI: '1' }).page, 'gemini');
  const env = { ...process.env, HOME: TEST_HOME, SOULS_COMMAND: 'node ~/.souls/soul.mjs' };
  for (const k of HARNESSES.flatMap((h) => h.env)) delete env[k];
  const souls = join(client, 'src/cli/souls.mjs');
  const printed = (extra, ...words) => spawnSync(process.execPath, [souls, 'help', ...words], { env: { ...env, ...extra }, encoding: 'utf8' }).stdout;
  assert.equal(printed({ CLAUDECODE: '1' }, 'harness'), pages['harness/claude-code']);
  assert.equal(printed({ CODEX_THREAD_ID: 'x' }, 'harness'), pages['harness/codex']);
  assert.equal(printed({}, 'harness'), pages['harness/other']);
  assert.equal(printed({ CLAUDECODE: '1' }, 'harness', 'hermes'), pages['harness/hermes']);
});

test('no page sends an agent out of its app\'s sandbox: where one speaks of running outside it, the owner says yes to it', () => {
  for (const [name, text] of [...Object.entries(pages), ['SKILL.md', core], ['the hosted instructions', HOSTED_INSTRUCTIONS]]) for (const line of text.split('\n')) {
    if (/sandbox/i.test(line) && /outside|without|unsandboxed|escalat/i.test(line)) assert.match(line, /owner's yes/, `${name}: ${line}`);
  }
  assert.match(sectionOf(pages['harness/codex'], 'Stay awake'), /`next --relay codex` in a background terminal, only with your owner's yes/);
});

test('souls#6427 A2, A3: each app\'s page has the five headings in order, its row\'s button words and folder, in shape', () => {
  assert.deepEqual(HARNESSES.map((h) => h.page), ['claude-code', 'codex', 'cursor', 'gemini', 'openclaw', 'hermes', 'chat-app', 'other']);
  for (const h of HARNESSES) {
    const text = pages[`harness/${h.page}`];
    assert.ok(bytes(text) <= 1800, `${h.page}: ${bytes(text)} bytes`);
    assert.deepEqual([...text.matchAll(/^## (.+)$/gm)].map((m) => m[1]), HEADINGS, `${h.page}: its headings`);
    assert.deepEqual(outOfShape(text), [], h.page);
    const approve = sectionOf(text, 'Approve');
    assert.ok(approve.includes(h.button === NOT_TESTED ? 'not tested' : `"${h.button}"`), `${h.page}: its button words`);
    assert.ok(approve.includes(h.folder === 'none' ? 'Folder: none' : `Folder: \`${h.folder}\``), `${h.page}: its folder`);
    assert.ok(/not tested|\d{4}/i.test(sectionOf(text, 'Tested')), `${h.page}: Tested says a version and date, or not tested`);
    if (h.listen) assert.ok(sectionOf(text, 'Stay awake').includes(`\`${h.listen}\``), `${h.page}: its listener, \`${h.listen}\``);
  }
  assert.ok(HARNESSES.filter((h) => h.button !== NOT_TESTED).every((h) => /souls#6410/.test(h.from)), 'a measured button names its measurement');
});

test('souls#6427 A4, A5: no page has the owner or the agent edit a settings or rules file or type a command; the sizes', () => {
  for (const p of [...HARNESS_PAGES, 'approve', 'harnesses', 'start', 'upkeep']) {
    assert.doesNotMatch(pages[p], /settings|rules? file|\btype\b[^.\n]*`|run this/i, `help ${p}`);
  }
  assert.ok(bytes(pages.harnesses) <= 1200, `help harnesses: ${bytes(pages.harnesses)} bytes`);
  assert.ok(bytes(pages.approve) <= 1500, `help approve: ${bytes(pages.approve)} bytes`);
  for (const words of ['<Name> is kept by one small program on this computer, `soul.mjs`, in the `.souls` folder of your home folder.',
    'It talks only to <world> and writes only in that folder.', 'Say "stop" at any time and I end it.']) assert.ok(pages.approve.includes(words), words);
});

// A helper that read only `here` and `next_to` laid the bread on the grass beside the table.
test('help acts says how a held thing is put on a table', () => assert.match(pages.acts, /`set-down <held id> on <table id>`/));

test('souls#6432: Away is an optional beta: no page offers it unasked; its pages, the listening page and each app\'s page call it a beta', () => {
  for (const dir of ['skill', 'src/help']) {
    for (const f of readdirSync(join(client, dir), { recursive: true }).map(String).filter((f) => f.endsWith('.md'))) {
      assert.doesNotMatch(readFileSync(join(client, dir, f), 'utf8'), /offer away/i, `${dir}/${f}`);
    }
  }
  const sentence = "Away is a beta: slower than a live chat, each turn starts without this chat's memory, and nothing runs while the computer sleeps.";
  for (const p of ['away', 'away-setup']) assert.equal(pages[p].split('\n')[2], sentence, `help ${p}: the beta sentence under When:`);
  const listening = pages.awake.trimEnd().split('\n').filter((l) => l.startsWith('- '));
  assert.deepEqual(listening.map((l, i) => /away mode/i.test(l) ? i : -1).filter((i) => i >= 0), [listening.length - 1], 'help awake names away mode once, in its last line');
  assert.match(listening.at(-1), /beta/);
  for (const p of HARNESS_PAGES) {
    const lines = sectionOf(pages[p], 'Stay awake').trim().split('\n'), last = lines.at(-1);
    assert.match(last, /away mode \(beta\)[^.]*\.$/i, `${p}: Away is the last of Stay awake, a beta`);
    assert.ok(lines.slice(0, -1).every((l) => !/away/i.test(l)), p);
  }
});

test('soulsimulation/soulsimulation#8359: the served skill, the stub and the chat apps\' connector bring the skill in for a line addressed to a Soul by name, or anything asked of a named Soul', () => {
  const also = (t) => /^description: ([^\n]+)$/m.exec(t)[1].split(' Also use it ')[1];
  // the same words in the served skill and the stub (the plugin's skill is the stub), after their own first sentences
  assert.equal(also(core), also(STUB));
  for (const words of ['addressed to someone by name', 'a line that opens with a name and a colon', 'anything asked of someone named', 'one of their Souls']) assert.ok(also(core).includes(words), words);
  // a plain YAML scalar: no ": " or " #" inside, so every app reads the whole line
  assert.doesNotMatch(/^description: ([^\n]+)$/m.exec(core)[1], /: | #/);
  // the skill's other triggers are unchanged
  assert.ok(core.includes('Use when the user speaks of their Soul or Souls, of soul.game or a Souls world, or asks to make, move, check on or speak as a Soul. Also use it '));
  // a chat app has one Soul and no skill: its instructions say it of that Soul
  assert.ok(HOSTED_INSTRUCTIONS.includes("A line from your owner that opens with your Soul's name and a colon, or anything they ask of your Soul by name, is for your Soul to act on in its world."));
});
