// soulsimulation/soulsimulation#9437: `help <command>` and `<command> --help` name the page that teaches the command,
// for every command `help` lists, and `<command> --help` runs nothing of it. No world, no network.
import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { COMMAND_PAGES, PAGES, helpFor, pageOf, pageText } from '../help/pages.mjs';
import { runFast } from '../mcp/door.mjs';
import { USAGES } from './request.mjs';
import { COMMAND_WORDS, UNLISTED, commandFirst, help, local, requestOf } from './souls.mjs';

const client = join(dirname(fileURLToPath(import.meta.url)), '../..');
const dir = mkdtempSync(join(tmpdir(), 'help-cmd-')), home = join(dir, '.souls');
mkdirSync(home, { recursive: true });
after(() => rmSync(dir, { recursive: true, force: true }));
const LISTED = help(home, null, undefined).commands;

/** What the words answer, as both doors make it: a page's `{ok, text}`, or a refusal with the `help` it is given. */
const asked = async (...words) => {
  const argv = commandFirst(words, () => []);
  const answer = await local(requestOf(argv), home, {}).catch((e) => ({ ok: false, code: e.code, detail: e.message }));
  return { ...answer, help: helpFor(answer, argv) };
};

test('the table of commands and pages is the Help column of docs/commands.md, for every command help lists', () => {
  const rows = readFileSync(join(client, 'docs/commands.md'), 'utf8').split(/^## /m).find((s) => s.startsWith("The Soul's commands"));
  const column = [...rows.matchAll(/^\| `([a-z][a-z-]*)` \|(.*)\|$/gm)].map((m) => [m[1], m[2].split(/(?<!\\)\|/)[2].trim()])
    .filter(([, page]) => page !== 'none').map(([c, page]) => [c, page === 'core' ? 'skill' : page.replace(/^help /, '')]);
  assert.deepEqual(Object.fromEntries([...COMMAND_PAGES].sort()), Object.fromEntries(column.sort()));
  assert.deepEqual([...COMMAND_PAGES.keys()].sort(), LISTED);
});

test('help <command> and <command> --help print the page that teaches it; the core, which is long, is named, whole in the 200 characters shown', async () => {
  for (const c of LISTED) {
    for (const words of c === 'help' ? [['help', c]] : [['help', c], [c, '--help'], [c, 'x', '--help']]) {
      const a = await asked(...words), said = words.join(' ');
      if (a.ok) { assert.ok([c, COMMAND_PAGES.get(c)].includes(a.topic), `${said}: ${a.topic}`); assert.ok(a.howto || a.topic === 'skill' || a.text.includes(pageText(a.topic).split('\n')[0]), said); continue; }
      assert.equal(COMMAND_PAGES.get(c), 'skill', `${said}: a page is printed, not only named`);
      const page = `help ${COMMAND_PAGES.get(c)}`;
      assert.deepEqual([a.code, a.help], ['help-topics', page], said);
      assert.ok(a.detail.includes(`\`${page}\``) && a.detail.length <= 200, `${said}: ${a.detail}`);
      assert.ok(pageOf(COMMAND_PAGES.get(c)), `${page} prints a page`);
    }
  }
  // Other spellings of the question are the same question; words that only hold one, or look like one, are not.
  for (const flag of ['-h', '-H', '--Help', '--HELP', '--help=all']) {
    for (const c of LISTED) assert.deepEqual(commandFirst([c, 'x', flag], () => []), commandFirst([c, 'x', '--help'], () => []), `${c} x ${flag}`);
    assert.deepEqual(await asked('help', 'look', flag), await asked('help', 'look', '--help'), `help look ${flag}`);
    assert.deepEqual((await asked('help', flag)).commands, LISTED, `help ${flag}`);
  }
  for (const text of ['what does -h do', '--helper', '-hi', 'help', '-5']) assert.deepEqual(commandFirst(['say', 'Bob', text], () => []), ['say', 'Bob', text], text);
  for (const [c, words] of [['retire', 'retire <name|id> [--as alias] | retire wait'], ['revoke', 'revoke <name|id> [--as alias]']])
    assert.ok((await asked(c, '--help')).text.startsWith(`\`${c}\` is a command: ${words}. This page, \`help account\`, teaches it.\n\n# help account`), c);
  assert.equal((await asked('skill', '--help')).topic, 'account', 'the command `skill`, not the core');
  assert.deepEqual((await asked('help', '--help')).commands, LISTED, 'help itself: its index');
});

test('a command no page teaches says so; a word that is no command, page or kind is answered as before', async () => {
  for (const c of [...COMMAND_WORDS].filter((w) => UNLISTED.has(w))) {
    for (const words of [['help', c], [c, '--help']]) {
      const a = await asked(...words);
      assert.deepEqual([a.ok, a.code, a.help], [false, 'help-topics', undefined], words.join(' '));
      assert.ok((USAGES[c] ? a.detail.endsWith(`: ${USAGES[c]}`) : /no page teaches it; .*docs\/commands\.md$/.test(a.detail)) && a.detail.length <= 200, a.detail);
    }
  }
  assert.match((await asked('help', 'frobnicate')).detail, /^no page or kind "frobnicate": /);
  assert.equal(requestOf(commandFirst(['frobnicate', '--help'], () => [])).refused, 'unknown-command');
});

test('help <word> names the pages that use a word which is no page, command or kind, as the commands that open them', async () => {
  // Each page's own words, read apart from the client's search: a word is letters, with a hyphen or an apostrophe inside.
  const wordsOf = (page) => new Set(pageText(page).toLowerCase().match(/(?<![\w'’-])[a-z]+(?:[-'’][a-z]+)*(?![\w'’-])/g));
  const words = new Map(PAGES.map((p) => [p, wordsOf(p)])), all = [...new Set([...words.values()].flatMap((w) => [...w]))];
  const users = (w) => PAGES.filter((p) => words.get(p).has(w)), opens = (p) => `help ${p.replace('/', ' ')}`;
  const free = all.filter((w) => !pageOf(w) && !COMMAND_WORDS.has(w));
  const seen = { one: 0, few: 0, many: 0 };
  for (const w of free.filter((_, i) => i % 7 === 0)) {
    const a = await asked('help', w), named = [...a.detail.matchAll(/`(help [^`]+)`/g)].map((m) => m[1]), more = Number(/ and (\d+) more$/.exec(a.detail)?.[1] ?? 0);
    assert.deepEqual([a.ok, a.code, a.help], [false, 'help-topics', undefined], w);
    assert.ok(a.detail.length <= 200, a.detail);
    for (const c of named) {
      const page = PAGES.find((p) => opens(p) === c);
      assert.ok(page && pageText(page).toLowerCase().includes(w), `${c} opens a page that has "${w}"`);
      assert.equal(pageOf(c.replace(/^help /, '')), page, `${c} is a command that prints it`);
    }
    // Inside a longer word ("quiet" in "quiet-hours") it counts too, so there can be more pages than those read above.
    assert.equal(new Set(named).size, Math.min(3, named.length + more), a.detail);
    if (named.length + more <= 3) for (const p of users(w)) assert.ok(named.includes(opens(p)), `${w}: ${opens(p)} is left out: ${a.detail}`);
    else assert.ok(named.length + more >= users(w).length, a.detail);
    seen[named.length === 1 ? 'one' : more ? 'many' : 'few']++;
  }
  assert.ok(seen.one && seen.few && seen.many, JSON.stringify(seen));

  // Capital or small letters are the same question, but for the word as it was typed.
  const word = free.find((w) => w.length > 6 && users(w).length === 1), tail = (a) => a.detail.slice(a.detail.indexOf(': '));
  for (const typed of [word.toUpperCase(), word[0].toUpperCase() + word.slice(1)]) assert.equal(tail(await asked('help', typed)), tail(await asked('help', word)), typed);
  assert.match((await asked('help', 'Together')).detail, /^no page or kind "Together": pages that use it: `help together`/, 'the page of that name is first');
  // Words in a row are looked for as they stand, over a line's end too; a long row of them leaves room for the pages.
  const row = pageText('safety').split('\n').slice(3).join('\n').match(/[A-Za-z]+(?:\s[A-Za-z]+){9,}/)[0].split(/\s+/);
  assert.match((await asked('help', ...row)).detail, /…": pages that use it: `help safety`$/);
  // Not a use: a part of a longer word, a sign, a word no page has. Each is refused as before.
  for (const none of [word.slice(1, -1), '.', '(', `${word}zz`]) assert.match((await asked('help', none)).detail, /: `help` lists the pages; help <activity>: its how-to/, none);
});

test('a kind with a command\'s name keeps its how-to, which names the command\'s page too; --help asks for the command', async (t) => {
  mkdirSync(join(home, 'kinds'));
  t.after(() => rmSync(join(home, 'kinds'), { recursive: true }));
  writeFileSync(join(home, 'kinds/calendar.json'), JSON.stringify({ format: 'souls-entry/1', kind: 'eden:calendar', owner: 'thing', card: {}, text: {} }));
  const kind = await asked('help', 'calendar'), command = await asked('calendar', '--help');
  assert.deepEqual([kind.howto?.[0].kind, kind.help], ['eden:calendar', 'help time']);
  assert.deepEqual([command.howto, command.ok, command.topic], [undefined, true, 'time']);
});

test('<command> --help sends nothing and changes nothing: no note to the developers, no logout', async () => {
  // The directory, in the program itself: each request is written down and answered as taken.
  const log = join(dir, 'asked.log'), stand = join(dir, 'stand-in.mjs'), origin = 'https://soul.example', soul = `s_${'ab'.repeat(16)}-1`;
  writeFileSync(stand, `import { appendFileSync } from 'node:fs';
import https from 'node:https';
import { PassThrough, Readable } from 'node:stream';
https.request = (url, options, answered) => {
  appendFileSync(${JSON.stringify(log)}, new URL(url).pathname + '\\n');
  queueMicrotask(() => answered(Object.assign(Readable.from([Buffer.from('{"ok":true,"id":"fb_01"}')]), { statusCode: 200, statusMessage: 'OK', headersDistinct: {} })));
  return new PassThrough();
};
globalThis.fetch = async (url) => { throw new Error('asked with fetch: ' + url); };\n`);
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { eden: { url: `${origin}/eden` } }, souls: { [soul]: { name: 'Mira', world: 'eden' } },
    accounts: { main: { url: `${origin}/eden`, origin } }, activeAccount: 'main' }));
  const kept = JSON.stringify({ souls: { [soul]: { eden: { token: `soul-${'ab'.repeat(16)}-1.${'cd'.repeat(32)}` } } }, accounts: { main: { token: 'stand-in' } } });
  writeFileSync(join(home, 'credentials.json'), kept, { mode: 0o600 });
  const run = (...args) => {
    const r = spawnSync(process.execPath, ['--import', pathToFileURL(stand).href, join(client, 'src/cli/souls.mjs'), ...args], { cwd: dir, env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake', SOULS_HOME: home }, encoding: 'utf8' });
    return JSON.parse(r.stdout.trim().split('\n').at(-1));
  };
  for (const [words, page] of [[['feedback', '--help'], 'help safety'], [['Mira', 'feedback', '--help'], 'help safety'], [['logout', '--help'], 'help account'],
    [['feedback', '-h'], 'help safety'], [['logout', '-h'], 'help account'], [['logout', '--Help'], 'help account'], [['logout', '--help=all'], 'help account']]) {
    const a = run(...words);
    assert.deepEqual([a.ok, `help ${a.topic}`], [true, page], `${words.join(' ')}: ${JSON.stringify(a).slice(0, 300)}`);
    // The tool server reads the same words the same way, in this process.
    const door = await runFast(words, { home, env: {}, slow: () => assert.fail(`${words.join(' ')} ran`) });
    assert.equal(`help ${door.answer.topic}`, page, JSON.stringify(door.answer).slice(0, 300));
  }
  assert.equal(existsSync(log) ? readFileSync(log, 'utf8') : '', '', 'nothing was asked of the directory');
  assert.equal(readFileSync(join(home, 'credentials.json'), 'utf8'), kept, 'the login is kept');
  // The check is not vacuous: a note that is one is sent, and seen here.
  assert.equal(run('feedback', 'the gate is shut').id, 'fb_01');
  assert.equal(readFileSync(log, 'utf8'), '/v1/agent/feedback\n');
});
