// souls#6425: every command a page hands an agent has one shape, `node ~/.souls/soul.mjs <command> [words]`, from any
// folder, one per call, nothing in front and nothing joined, so one "don't ask again" in an agent app licenses all of
// them. `outOfShape(text)` is the one checker (shared with souls#6415); it reads the whole text, not only code spans, as
// a shell line inside double quotes counts too. Applied to the skill's core, every help page but the design notes
// (help/README.md), and the folder's note for one Soul and for three. With several Souls the Soul's name is the first
// word (`node ~/.souls/soul.mjs <soul> <command>`), so no page teaches a form the client refuses. No world, no daemon.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PAGES, pageText } from '../help/pages.mjs';
import { guideText } from '../home/guide.mjs';
import { FIRST_MESSAGE } from './help-text.mjs';
import { COMMAND_WORDS, homeSoulsNote, leadingSoul, oneSoulEach, requestOf } from './souls.mjs';
import { flagsBehind } from './request.mjs';
import { creatorStart } from '../../served/build.mjs';

export const SHAPE = 'node ~/.souls/soul.mjs';
// The package tools by a pattern, so a search of the source for an install line (souls#6569 A3) finds none here either.
const PACKAGE_TOOL = /np[mx] /g;
const LITERAL = ['&&', 'sh -c', 'bash -c', '$(', '--home', 'SOULS_HOME=', 'my-soul'];

/** Every piece of `text` out of shape; none, an empty list. A usage line's choices (`done|failed`) are in shape. */
export function outOfShape(text) {
  const out = [];
  for (const m of text.matchAll(/\bnode\s+(\S+?\.mjs)\b/g)) if (m[1] !== '~/.souls/soul.mjs') out.push(m[0]);
  for (const s of LITERAL) if (text.includes(s)) out.push(s);
  for (const m of text.matchAll(PACKAGE_TOOL)) out.push(m[0]);
  for (const m of text.matchAll(/`cd [^`\n]*`/g)) out.push(m[0]);
  for (const m of text.matchAll(/\|\s*(grep|head|tail|jq|tee|sh|bash|xargs)\b/g)) out.push(m[0]);
  // A redirect after the client on its line (a word that starts `>`, `>>`, `2>` or `&>`); a placeholder's `<...>` is not one.
  for (const m of text.matchAll(/soul\.mjs([^\n]*)/g)) if (m[1].split(/\s+/).some((w) => /^[\d&]?>/.test(w))) out.push(m[0]);
  // souls#6415: a shell block's line is the client in the shape, or the one fetch; no other command.
  for (const m of text.matchAll(/^```(?:sh|bash|shell|console)\n([\s\S]*?)^```/gm)) {
    for (const line of m[1].split('\n').map((l) => l.trim()).filter(Boolean)) if (!line.startsWith(`${SHAPE} `) && line !== FETCH) out.push(line);
  }
  return out;
}
/** souls#6415: the one fetch, once per machine; the client checks itself on its first `pair`. */
export const FETCH = 'curl -fsS --create-dirs -o ~/.souls/soul.mjs <world>/soul.mjs';

const client = join(dirname(fileURLToPath(import.meta.url)), '../..');
const SOUL = (n, name) => ({ id: `s_${String(n).repeat(32)}-0`, name, world: 'Eden 2026' });
const texts = () => [
  ['skill/SKILL.md', readFileSync(join(client, 'skill/SKILL.md'), 'utf8')],
  ...PAGES.map((p) => [`help ${p}`, pageText(p)]),
  ['the folder\'s note, one Soul', guideText([SOUL(1, 'Juniper')], SHAPE)],
  ['the folder\'s note, three Souls', guideText([SOUL(1, 'Juniper'), SOUL(2, 'Oriel'), SOUL(3, null)], SHAPE)],
  ['help skill\'s note of two Souls', homeSoulsNote([SOUL(1, 'Juniper'), SOUL(2, 'Oriel')])],
  // souls#6421: the creator's start, which an agent may read alone (its size is held in tools/client-eval/budget.json)
  ['skills/creator.md, its start', creatorStart(readFileSync(join(client, 'skills/creator.md'), 'utf8'))],
];

test('A1: the skill, every help page and the folder\'s note write commands in the one shape', () => {
  const bad = texts().map(([name, text]) => [name, outOfShape(text)]).filter(([, found]) => found.length);
  assert.deepEqual(bad, []);
});

test('A6: no page tells the agent to hand its owner a command or to install with a package tool', () => {
  const shoot = ['src/shoot/shoot.mjs', 'src/shoot/clip.mjs'].map((f) => [f, readFileSync(join(client, f), 'utf8')]);
  for (const [name, text] of [...texts(), ...shoot]) {
    assert.doesNotMatch(text, /\bnp[mx] (i|install)\b/, `${name} installs a program`);
    assert.doesNotMatch(text, /give (your|the) owner (a|the) command|command (for )?(your|the) owner to run/i, `${name} hands the owner a command`);
  }
});

test('the checker finds each form out of shape, and passes the shape and a usage line\'s choices', () => {
  for (const bad of ['node soul.mjs look', 'node eden.mjs look', 'node my-soul/soul.mjs look', 'cd x && node ~/.souls/soul.mjs look',
    "sh -c 'node ~/.souls/soul.mjs next'", 'out=$(node ~/.souls/soul.mjs next)', `${'npm'} i -g playwright`, `${'np'}x playwright install`,
    'node ~/.souls/soul.mjs --home h look', 'SOULS_HOME=h node ~/.souls/soul.mjs look', 'run `cd folder` first',
    'node ~/.souls/soul.mjs look | jq .', 'node ~/.souls/soul.mjs next > next.out', 'node ~/.souls/soul.mjs next >> log',
    '```sh\ncurl -fsSO <world>/soul.mjs\n```\n', '```sh\nshasum -a 256 -c soul.mjs.sha256\n```\n']) {
    assert.notDeepEqual(outOfShape(bad), [], bad);
  }
  for (const good of ['node ~/.souls/soul.mjs look', 'node ~/.souls/soul.mjs <soul> <command>', '`act <x,z | thing id>`',
    '`ack <id> "<reply>" --close done|failed`', 'node ~/.souls/soul.mjs <command> [words]', `\`\`\`sh\n${FETCH}\n\`\`\`\n`]) {
    assert.deepEqual(outOfShape(good), [], good);
  }
});

const MIRA = `s_${'ab'.repeat(16)}-1`, JUNIPER = `s_${'ab'.repeat(16)}-2`, SAY = `s_${'ab'.repeat(16)}-3`;
const TWO = [{ id: MIRA, name: 'Mira' }, { id: JUNIPER, name: 'Juniper' }, { id: SAY, name: 'Say' }];

test('A2: the first word names one Soul by its id or its name in any case; --soul still does and wins', () => {
  const asked = (...words) => requestOf(leadingSoul(words, TWO));
  for (const first of ['Mira', 'mira', 'MIRA', MIRA]) assert.deepEqual([asked(first, 'look').soul, asked(first, 'look').req], [MIRA, { op: 'look' }], first);
  assert.equal(asked('look', '--soul', 'Mira').soul, 'Mira', '--soul as today');
  assert.equal(asked('mira', 'look', '--soul', 'Juniper').soul, 'Juniper', '--soul wins');
  assert.deepEqual(leadingSoul(['say', 'look'], TWO), ['say', 'look'], 'a Soul named like a command is addressed with --soul');
  assert.equal(asked('bob', 'look').refused, 'unknown-command', 'a word that names no Soul is the unknown command it is today');
  assert.deepEqual(leadingSoul(['look', 'mira'], TWO), ['look', 'mira'], 'a command word first is the command');
  assert.deepEqual(leadingSoul(['twin', 'look'], [{ id: 's_1', name: 'Twin' }, { id: 's_2', name: 'twin' }]), ['twin', 'look'], 'two Souls of one name: neither');
  // soulsimulation/soulsimulation#9535: several names in front, or `all`, for the commands that take several.
  assert.deepEqual(leadingSoul(['Mira,juniper', 'next', '--now'], TWO), ['next', '--now', '--soul', `${MIRA},${JUNIPER}`]);
  assert.deepEqual(leadingSoul(['Mira, Juniper:', 'cast'], TWO), ['cast', '--soul', `${MIRA},${JUNIPER}`]);
  assert.deepEqual(leadingSoul(['mira,juniper', 'direct', 'sing'], TWO), ['direct', `${MIRA},${JUNIPER}`, 'sing']);
  assert.deepEqual([leadingSoul(['all', 'next'], TWO), leadingSoul(['all', 'direct', 'sing'], TWO)], [['next'], ['direct', 'all', 'sing']]);
  assert.deepEqual(leadingSoul(['Mira,Bob', 'next'], TWO), ['Mira,Bob', 'next'], 'one that names no Soul: none is guessed');
  assert.deepEqual(leadingSoul(['Vale, Ann', 'next'], [...TWO, { id: 's_4', name: 'Vale, Ann' }]), ['next', '--soul', 's_4'], 'a name with a comma is that Soul');
  assert.equal(oneSoulEach(leadingSoul(['Mira,Juniper', 'act', 'sit:x-1'], TWO), () => TWO).code, 'one-soul-each');
  assert.equal(oneSoulEach(leadingSoul(['Mira', 'act', 'sit:x-1'], TWO), () => TWO), null);
  assert.equal(oneSoulEach(leadingSoul(['Mira,Juniper', 'next'], TWO), () => TWO), null);
  // history's --soul is its question; the named Soul is the one asking.
  const h = asked('mira', 'history', '--soul', 'Juniper');
  assert.deepEqual([h.soul, h.req], [MIRA, { op: 'history', soul: 'Juniper' }]);
});

test('an unknown command names the word it did not read and the next step, whole within the 200 characters shown', () => {
  const said = (...words) => { const r = requestOf(words); assert.equal(r.refused, 'unknown-command', words.join(' ')); assert.ok(r.detail.length <= 200, `${r.detail.length}: ${r.detail}`); return r.detail; };
  for (const [slip, meant] of [['lok', 'look'], ['pendign', 'pending'], ['calender', 'calendar'], ['devlop', 'develop'], ['Sya', 'say'], ['--help', 'help']]) {
    assert.ok(said(slip).startsWith(`${JSON.stringify(slip)} is no command; the nearest: \`${meant}\``), said(slip));
  }
  // No command is near: none is guessed. A verb alone is told the form of an act.
  for (const word of ['config', 'sit', 'dance']) assert.equal(said(word), `"${word}" is no command; \`help\` lists them, and what your Soul does is \`act <verb>:<name or id>\``);
  for (const [slip, hidden] of [['reaq', /`reap`/], ['hok', /`hook`/]]) assert.doesNotMatch(said(slip), hidden, 'a command `help` does not list is not offered');
  // `choices` is a part of an answer: where they stand is said.
  for (const w of ['choices', 'Choices']) assert.match(said(w), /in its `choices`, each ready to send\. What is near and what it offers: `look`/);
  // A command after it: the word stood where a Soul's name goes.
  assert.equal(said('bob', 'look'), '"bob" is no command, nor the name of one Soul here: `list` names them');
  // soulsimulation/soulsimulation#9433: it may be a slip of a command too, so both are said.
  for (const [slip, next, meant] of [['hepl', 'act', 'help'], ['serach', 'look', 'find'], ['Sya', 'stop', 'say']]) {
    assert.equal(said(slip, next), `"${slip}" is no command (the nearest: \`${meant}\`), nor the name of one Soul here (\`list\` names them)`);
  }
  // The creator's client has `search`; here that is `find`, spelt well or not.
  for (const word of ['search', 'serach']) assert.ok(said(word, 'bench').startsWith(`"${word}" is no command; the nearest: \`find\`. `), said(word, 'bench'));
  for (const c of COMMAND_WORDS) for (const slip of [`${c}x`, c.slice(1), `x${c}`]) if (slip && !COMMAND_WORDS.has(slip)) { said(slip); said(slip, 'look'); }
  said('"'.repeat(300)); said('x'.repeat(300), 'look');
  // What a terminal obeys or hides is not repeated, and a very long word is compared with no command.
  assert.ok(said('lo\u009b31mk\u202e\u200b').startsWith('"lo 31mk" is no command'), said('lo\u009b31mk\u202e\u200b'));
  const from = process.cpuUsage().user; said('x'.repeat(1_000_000)); assert.ok(process.cpuUsage().user - from < 1_000_000, 'under a second of work');
});

test('souls#7975: `--soul <soul>` in front is the same as after the command, `next` and `stream` included', () => {
  assert.deepEqual(flagsBehind(['--soul', 'Juniper', 'next', '--within', '9m']), ['next', '--within', '9m', '--soul', 'Juniper']);
  assert.deepEqual(flagsBehind(['--soul', 'Juniper', 'stream', '--next']), ['stream', '--next', '--soul', 'Juniper']);
  assert.deepEqual(requestOf(flagsBehind(['--soul', 'Mira', 'look'])), { req: { op: 'look' }, soul: 'Mira' });
  assert.deepEqual(requestOf(flagsBehind(['--soul', MIRA, 'history', '--soul', 'Juniper'])), { req: { op: 'history', soul: 'Juniper' }, soul: MIRA }, 'history\'s --soul is its question');
  for (const as of [['next', '--soul', 'Mira'], ['--soul', 'Mira'], ['--soul', '--now', 'next'], ['--soul', 'Mira', '--now'], ['--limit', '5'], ['--now', 'hi', 'now', 'there'], ['find', '--limit', '5']]) assert.deepEqual(flagsBehind(as), as);
  // #8804: and so is every flag any command takes
  assert.deepEqual(flagsBehind(['--limit', '5', '--wait', '--missed', 'late', '5m', '--soul', 'Mira', 'next', 'x']), ['next', 'x', '--limit', '5', '--wait', '--missed', 'late', '5m', '--soul', 'Mira']);
});

test('A2: through the program, in a home with two Souls, the name first answers for that Soul', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'shape-')), home = join(dir, '.souls');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { eden: { url: 'https://directory.example/eden' } }, souls: { [MIRA]: { name: 'Mira', world: 'eden' }, [JUNIPER]: { name: 'Juniper', world: 'eden' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: Object.fromEntries([MIRA, JUNIPER].map((id) => [id, { eden: { token: `soul-${id.slice(2)}.${'cd'.repeat(32)}` } }])) }), { mode: 0o600 });
  const run = (...args) => {
    const r = spawnSync(process.execPath, [join(client, 'src/cli/souls.mjs'), ...args], { cwd: dir, env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake', SOULS_HOME: home }, encoding: 'utf8' });
    return JSON.parse(r.stdout.trim().split('\n').at(-1));
  };
  assert.equal(run('juniper', 'listening').soul, JUNIPER);
  assert.equal(run('MIRA', 'listening').soul, MIRA);
  assert.equal(run('listening', '--soul', 'Juniper').soul, JUNIPER);
  assert.equal(run('--soul', 'Juniper', 'listening').soul, JUNIPER, 'souls#7975: --soul in front');
  assert.equal(run('listening').code, 'which-soul', 'no name: which Soul, as today');
  // souls#8014: the name as the owner's line writes it, with its colon (or a comma), names it too.
  assert.equal(run('Juniper:', 'listening').soul, JUNIPER);
  assert.equal(run('mira,', 'listening').soul, MIRA);
  assert.equal(run('Bob:', 'listening').code, 'unknown-command', 'a name of no Soul here is no Soul');
  // souls#8014: `help skill` names the home's Souls and the rule, so the first command already names its Soul.
  const skill = spawnSync(process.execPath, [join(client, 'src/cli/souls.mjs'), 'help', 'skill'], { cwd: dir, env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake', SOULS_HOME: home }, encoding: 'utf8' }).stdout;
  assert.match(skill, /\n## This computer's Souls\n\n(Mira, Juniper|Juniper, Mira)\. Your owner's line names the one this chat runs \(`(Mira|Juniper): …`\): put that name first in every command, `node \S*soul\.mjs (Mira|Juniper) look`\./);
  assert.equal(homeSoulsNote([{ id: MIRA, name: 'Mira' }]), '', 'one Soul: the core alone, byte for byte');
  assert.ok(skill.indexOf('\n## Help pages\n') < skill.indexOf('\n## This computer\'s Souls\n'), 'the core, then the note');
  assert.equal(run('bob', 'listening').code, 'unknown-command');
  assert.match(run('lok').detail, /^"lok" is no command; the nearest: `look`.* is `act <verb>:<name or id>`$/, 'whole, as the program prints it');
  assert.equal(run('hepl', 'act').detail, '"hepl" is no command (the nearest: `help`), nor the name of one Soul here (`list` names them)');
  assert.equal(run('serach', 'look').detail, '"serach" is no command (the nearest: `find`), nor the name of one Soul here (`list` names them)');
  // souls#6438: which Soul teaches the shape: the command as given, once with each Soul's name first.
  const which = run('look', '--fresh');
  assert.equal(which.code, 'which-soul');
  assert.match(which.detail, /^which-soul: this computer has several Souls: add `--soul <name>` for the one this chat runs: (Mira, Juniper|Juniper, Mira)$/);
  assert.deepEqual(which.try.sort(), ['Juniper look --fresh', 'Mira look --fresh']);
  // `next` is handled before the other commands' words are read: the leading Soul reaches it as --soul <id>.
  assert.deepEqual(leadingSoul(['juniper', 'next', '--within', '9m'], [{ id: MIRA, name: 'Mira' }, { id: JUNIPER, name: 'Juniper' }]), ['next', '--within', '9m', '--soul', JUNIPER]);
});

test('A4: a chat with another prefix reads its own in a printed page, never ~/.souls', () => {
  const r = spawnSync(process.execPath, [join(client, 'src/cli/souls.mjs'), 'help', 'director-turn'], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_COMMAND: 'node souls/soul.mjs' }, encoding: 'utf8' });
  assert.match(r.stdout, /`node souls\/soul\.mjs <soul> <command>`/);
  assert.doesNotMatch(r.stdout, /~\/\.souls/);
});

test('A5: help schedule-wake is gone, and no file under skill/ or help/ names it', () => {
  assert.equal(PAGES.includes('schedule-wake'), false);
  for (const [name, text] of texts()) assert.doesNotMatch(text, /schedule-wake/, name);
});

test('souls#6415 A5: the start page writes every command in the one shape, the one fetch its only other', () => {
  const page = readFileSync(join(client, 'served/instructions.md'), 'utf8');
  assert.deepEqual(outOfShape(page), []);
  assert.deepEqual(outOfShape(FIRST_MESSAGE), [], 'the first message, which the build stamps into the page');
  // souls#6413: the pairing call is the first command; the fetch follows it, for a computer with no client yet
  assert.ok(page.includes(`\`${FETCH}\``), 'the page fetches the client once, into ~/.souls');
  assert.doesNotMatch(page, /shasum|sha256sum|mkdir/, 'no separate check, no folder to make');
  // soulsimulation/soulsimulation#12300: the call ends at once with the link, and waits with one word more; souls#6778:
  // one more Soul is the same call with one word
  assert.ok(page.includes(`\`\`\`sh\n${SHAPE} pair <world> --name "<Name>"\n\`\`\``), 'the page\'s pair call');
  assert.match(page, /run the same command with `--wait`/);
  assert.match(page, /add `--another`/);
  assert.doesNotMatch(page, /soul\.mjs start\b/, 'no start after pair');
});

test('souls#6415 A5: every line the client builds with its prefix is in the shape, and names the prefix it was given', () => {
  // In a process of its own: some lines are built once, when their module loads (as under the loader, which sets it first).
  const strings = (prefix) => {
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', `
      const [god, here, doctor, home] = await Promise.all(['src/creator/souls-god.mjs', 'src/pair/here.mjs', 'src/home/doctor.mjs', 'src/soul/home.mjs'].map((f) => import(new URL(f, ${JSON.stringify(pathToFileURL(join(client, '/')).href)}))));
      const all = [...Object.values(god.FIX), doctor.DOCTOR_LINE, home.guideHomeHead([], [])];
      for (const w of [here.SOUL_WORDS, here.CREATOR_WORDS]) for (const v of Object.values(w)) all.push(typeof v === 'function' ? v(7) : v);
      process.stdout.write(JSON.stringify(all.filter((t) => t.includes(${JSON.stringify(prefix)}))));`], { cwd: client, env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_COMMAND: prefix }, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  const built = strings(SHAPE);
  assert.ok(built.length >= 15, `the lines that carry the prefix: ${built.length}`);
  assert.deepEqual(built.map((t) => [t, outOfShape(t)]).filter(([, bad]) => bad.length), []);
  // The fallback copy in the chat's own folder: the same lines, with its words.
  const fallback = strings('node souls/soul.mjs');
  assert.equal(fallback.length, built.length);
  assert.ok(fallback.every((t) => !t.includes('~/.souls')), 'never the other prefix');
});
