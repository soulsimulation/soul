// soulsimulation/soulsimulation#10029: a flag a command had no use for was left out and the rest sent: `act wave --to bo` waved at nobody in
// particular. The table of ./command-flags.mjs says which command uses which; any other is refused, and every form the client prints goes through.
import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { KEYED } from '../daemon/intents.mjs';
import { HOME_COMMANDS } from '../home/commands.mjs';
import { FLAGS, OWN_WORDS, WORDS, rowOf } from './command-flags.mjs';
import { BARE_FLAGS, LOCAL, OPS, VALUE_FLAGS, requestOf } from './request.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const refusal = (words) => { const r = requestOf(words); assert.ok(r.refused === undefined || (r.req === undefined && r.local === undefined && r.home === undefined), words.join(' ')); return r; };

test('a flag the command has no use for is refused by name with its own flags, and nothing is sent', () => {
  for (const [words, flag, says] of [
    [['act', 'wave', '--to', 'bo'], '--to', /its own: --for, --wait, --key; a gesture to somebody: say --to <name> --gesture <g> "<words>"$/],
    [['walk', '3,4', '--to', 'bo'], '--to', /not a flag of walk;/],
    [['rule', 'add', '09:00', 'act', 'wave', '--for', '5'], '--for', /how long an act lasts is a word of the act: for=<seconds>$/],
    [['schedule', 'add', '09:00', 'act', 'wave', '--for', '5'], '--for', /for=<seconds>$/],
    [['follow', 'Bo', '--to', 'x'], '--to', /its own: --gap, --wait; the name stands behind the command: follow <name>$/],
    [['whisper', 'Bo', 'hi', '--for', 'm-1'], '--for', /ack <message id> "<reply>" --close done$/],
    [['join', 'a:1', '--for', 'm-1'], '--for', /its own: --told, --wait-in-line, --wait/], [['look', '--limit', '5'], '--limit', /its own: --fresh$/], [['find', 'bench', '--at', 'park'], '--at', /its own: --kinds, --path, --in/],
    [['carry', 'lift', 'c:1', 'b:1', '--to', 'x'], '--to', /not a flag of carry;/], [['carry', 'open', 'l:1', '1', '--via', 'd:1'], '--via', /not a flag of carry open; its own: --to/],
    [['calendar', 'interest', 'e:1', '--for', '30'], '--for', /not a flag of calendar;/], [['rule', 'remove', 's1', '--until', '9pm'], '--until', /not a flag of rule;/],
    [['rule', 'add', 'act-ended', 'wake', 'look', '--until', '9pm'], '--until', /not a flag of a wake on an event;/],
    [['plan', 'walk:park', '--now', 'Off to the park'], '--now', /send now "<line>" by itself$/], [['digest', '--limit', '3'], '--limit', /its own: --since/], [['--limit', '5'], '--limit', /not a flag of status;/],
    [['reflex', 'list', '--hours', '3'], '--hours', /not a flag of reflex;/], [['reflex', '--max', '3'], '--max', /not a flag of reflex;/], [['reflex', 'remove', 'r1', '--yes'], '--yes', /not a flag of reflex;/],
    [['plan', '--for', 'm-1'], '--for', /not a flag of plan; with no step after it/], [['plan', '--ends', '5m'], '--ends', /not a flag of plan; with no step after it/], [['wake', 'list', '--day', '5'], '--day', /not a flag of wake;/],
    [['say', 'hi', '--to', 'Bo', '--to', 'Ada'], '--to', /^--to: more than once in say;/], [['look', '--at'], '--at', /not a flag of look;/],
  ]) {
    const r = refusal(words);
    assert.equal(r.refused, 'unknown-flag', `${words.join(' ')}: ${JSON.stringify(r)}`);
    assert.ok(r.detail.startsWith(`${flag}: `) && r.detail.length <= 200, r.detail);
    assert.match(r.detail, says);
  }
  assert.deepEqual(requestOf(['batch', '[{"look":["--limit","5"]}]']).req.reads, [{ op: 'look', refused: 'unknown-flag' }]);
});

test('every command has its row, and every shared flag outside it is refused', () => {
  const commands = new Set(Object.keys(FLAGS).map((row) => row.split(' ')[0]));
  for (const op of [...OPS, ...LOCAL]) assert.ok(commands.has(op) || ['automation', 'away'].includes(op), `${op} has no row`); // (those two read their own words)
  for (const [row, own] of Object.entries(FLAGS)) { const op = { walk: 'act', shout: 'say' }[row] ?? row.split(' ')[0]; assert.equal(own.includes('--key'), KEYED.has(op), `${row}: the daemon's list of what takes a key`); }
  let refused = 0;
  for (const [row, own] of Object.entries(FLAGS)) for (const flag of [...VALUE_FLAGS, ...BARE_FLAGS]) {
    if (own.includes(flag) || ['--soul', '--now', '--fresh'].includes(flag)) continue; // (`--fresh` has its own refusal, fresh-usage)
    const words = [...row.split(' '), ...(row === 'walk' ? ['3,4'] : []), flag, ...(BARE_FLAGS.includes(flag) ? [] : ['5'])];
    assert.equal(refusal(words).refused, 'unknown-flag', words.join(' '));
    refused++;
  }
  assert.ok(refused > 700, `${refused}`);
});

test('a word the command does not take is refused by name with its form, and nothing is sent', () => {
  for (const [words, word, says] of [
    [['set-down', 'h:1', 'on', 't:1', 'x=1', 'z=0'], 'x=1 z=0', /set-down <held id> \[here\|on\|next_to\] \[<thing id>\]; for one end of a long top, first walk to that end/],
    [['set-down', 'h:1', 'on', 't:1', 'east', 'end', '--wait', '--key', 'k'], 'east end', /nothing was sent/],
    [['quit', 'Ivy'], 'Ivy', /named in front: <name> <command>$/], [['look', 'the', 'table'], 'table', /inspect <id or name>$/], [['whatson', 'tomorrow'], 'tomorrow', /whatson \[--hours <n>\]$/],
    [['pair', 'http://w', '--name', 'Ivy', 'Bell'], 'Bell', /in quotes$/], [['carry', 'set-down', 'c:1', '3,4'], '3,4', /carry to <crew id> <x>,<z>$/], [['converse', 'decline', 'c:1', 'not now'], 'not now', /whisper <name>/],
    [['stop', '3', 'please'], 'please', /act <verb>:<id>/], [['catalog', 'chairs'], 'chairs', /find <words> --kinds$/], [['history', 'park'], 'park', /--at <place>/],
    [['revoke', 'Ivy', 'Bell', '--as', 'home'], 'Bell', /in quotes$/], [['retire', 'Ivy', 'Bell'], 'Bell', /in quotes$/], [['adopt', 'Ivy', 'Bell', 'http://w'], 'Bell', /in quotes$/], [['adopt', 'Ivy', 'Bell'], 'Bell', /in quotes$/], [['import', 'my', 'folder'], 'folder', /in quotes$/],
    [['doctor', 'zz'], 'zz', /--fix/], [['doctor', 'zz', '--fix', '--drop', 'a'], 'zz', /--fix/], [['login', 'Ivy'], 'Ivy', /<world url>/], [['recordings', 'on', 'please'], 'please', /recordings on/], [['logout', 'Ivy'], 'Ivy', /logout \[--as <alias>\]$/],
  ]) {
    const r = refusal(words);
    assert.equal(r.refused, 'unknown-word', `${words.join(' ')}: ${JSON.stringify(r)}`);
    assert.ok(r.detail.startsWith(`${JSON.stringify(word)}: `) && r.detail.length <= 220, r.detail);
    assert.match(r.detail, says);
  }
});

test('every command says how many words it takes, takes that many, and refuses one more', () => {
  for (const op of [...OPS, ...LOCAL]) assert.ok(Object.hasOwn(WORDS, op) || ['automation', 'away'].includes(op), `${op} has no row`);
  for (const op of HOME_COMMANDS) assert.ok(Boolean(WORDS[op]) !== OWN_WORDS.has(op), `${op} has a row, or refuses its own`);
  for (const [row, most] of Object.entries(WORDS)) {
    if (!most) continue;
    const [op, sub] = row.split(' '), full = [op, ...(sub ? [sub] : []), ...Array(most[0] - (sub ? 1 : 0)).fill('7')];
    assert.notEqual(requestOf(full).refused, 'unknown-word', full.join(' '));
    assert.equal(refusal([...full, '8']).refused, 'unknown-word', `${full.join(' ')} 8`);
  }
  // a flag's value is no word, and an empty word an unset variable leaves is none
  for (const words of [['carry', 'grip', 'l:1', 'side', '2', '--from', '1', '--out', '1'], ['pair', 'http://w', '--name', 'Ivy Bell', '--look', 'punk', '--wait', '--within', '9'], ['start', '--within', '5'], ['digest', '--source', 'x'], ['status', ''], ['revoke', 'Ivy Bell', '--as', 'home'], ['retire', 'wait'], ['adopt', 'Ivy Bell', 'http://w', '--as', 'home'], ['doctor', '--fix', '--drop', 'a', 'b'], ['login', 'http://w', '--as', 'home', '--device', 'mac', '--label', 'my laptop', '--wait'], ['recordings', 'on', '--limit-mb', '5'], ['import', 'my folder', '--yes'], ['export', 'Ivy', '--out', 'x'], ['list', '--account', '--as', 'home'], ['accounts', '--use', 'home']]) assert.equal(requestOf(words).refused, undefined, words.join(' '));
});

test('the value of every flag in the command list is no word of its command', () => {
  let read = 0;
  for (const line of readFileSync(join(ROOT, 'docs/commands.md'), 'utf8').split("## The creator's verbs")[0].split('\n')) {
    const [, name, forms = ''] = /^\| `([a-z-]+)` \| (.*?) \| /.exec(line) ?? [];
    if (!name) continue;
    for (const [, flag] of forms.matchAll(/(--[a-z-]+) (?:\\?["']?<|\d)/g)) for (const row of Object.keys(WORDS).filter((r) => WORDS[r] && r.split(' ')[0] === name)) {
      assert.notEqual(requestOf([...row.split(' '), flag, 'x']).refused, 'unknown-word', `${row} ${flag} x`);
      read++;
    }
  }
  assert.ok(read > 20, `${read} flags`);
});

test('reflex add keeps its hours and its most times, wherever they stand', () => {
  for (const words of [['add', 'accept', 'souls:give', 's_bo', '--hours', '3', '--max', '4', '--yes'], ['--hours', '3', '--max', '4', 'add', 'accept', 'souls:give', 's_bo', '--yes']]) {
    const { req } = requestOf(['reflex', ...words], {});
    assert.deepEqual([req?.rule.expires, req?.rule.max], [10_800, 4], words.join(' '));
  }
  assert.equal(requestOf(['plan', 'walk:park', '--for', 'm-1', '--ends', '5m']).req.for, 'm-1');
  assert.deepEqual(requestOf(['plan', 'act walk:park', '--refused', 'skip', 'act wave']).req, { op: 'plan', do: 'set', steps: ['act walk:park', 'act wave'], refused: 'skip' });
  // `wake` is what a plan does anyway, and a routine takes the word: agents that wrote it lost the plan and wrote it again
  assert.deepEqual(requestOf(['plan', 'act walk:park', '--refused', 'wake']), requestOf(['plan', 'act walk:park']));
  for (const bad of [['act walk:park', '--refused', 'often'], ['act walk:park', '--refused'], ['go', '--refused', 'wake'], ['--refused', 'wake']]) assert.ok(requestOf(['plan', ...bad]).refused, bad.join(' '));
  assert.equal(requestOf(['plan', '--refused', 'skip']).refused, 'plan-refused', 'no step after it: nothing is set, and nothing is read as if it were');
});

test('a word too many after give, and a number after listen, are refused', () => {
  for (const words of [['give', 'a:1', 'b:2', '--to', 'Bo'], ['give', 'a:1', '--to', 'Bo', 'Jones'], ['give', 'accept', 'o:1', 'now']]) assert.equal(refusal(words).refused, 'give-usage', words.join(' '));
  assert.equal(refusal(['listen', '5']).refused, 'listen-usage');
  assert.deepEqual([requestOf(['listen']).req, requestOf(['listen', '--follow']).req.follow, requestOf(['give', 'a:1', '--to', 'Bo']).req.to], [{ op: 'listen' }, true, 'Bo']);
});

/** Every file a Soul or its owner reads a form in: the guide, its pages, the command list, and the client's own answers. */
function printed() {
  const under = (dir) => readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? under(join(dir, e.name)) : [join(dir, e.name)]));
  return [...under('skill'), ...under('docs'), ...under('src')].filter((f) => /\.(md|mjs)$/.test(f) && !/\.test\.mjs$|^src[\\/]creator[\\/]|creator[^\\/]*\.md$/.test(f));
}
/** The commands with a flag in `text`: `[words up to the flag, flag]` for each, a form cut where its code span, string or alternative ends. */
function* forms(text) {
  for (const line of text.split('\n')) for (const m of line.matchAll(/(?<=[`'"]|\| )([a-z][a-z-]*) [^`\n]*/g)) {
    if (!rowOf([m[1]])) continue;
    const form = m[0].replaceAll('\\|', '|').split(/ \| (?=[a-z-]+(?: |$))|[;:.,)] |(?<=[^\\ (\[])['"](?=[,;)\]]|$)/)[0];
    const words = form.split(/[\s[\]()]+/).filter(Boolean);
    for (const [k, w] of words.entries()) for (const flag of w.match(/(?<![\w-])--[a-z][a-z-]*/g) ?? []) yield [words.slice(0, k), flag, form];
  }
}
/** What `file` prints: a program without its comments, the command list without the creator's verbs (their client reads its own words). */
function textOf(file) {
  const text = readFileSync(join(ROOT, file), 'utf8').replaceAll('\r\n', '\n');
  return file.endsWith('.mjs') ? text.replace(/^\s*(\/\/|\/\*|\*).*$|\s\/\/ .*$/gm, '') : text.split("\n## The creator's verbs")[0];
}
test('every form with a flag that the guide, its pages, the command list and the client\'s answers print goes through', () => {
  const seen = new Map();
  for (const file of printed()) for (const [words, flag, form] of forms(textOf(file))) {
    const [op, second = ''] = words;
    for (const sub of second.split('|')) seen.set(`${rowOf([op, sub])} ${flag}`, `${file}: ${form}`);
  }
  const lost = [], other = ['look --out', 'give --page']; // `look ladder` reads its own words (../help/ladders.mjs), and "give the world page as --page" is a sentence
  for (const [pair, where] of seen) {
    if (other.includes(pair)) continue;
    const words = pair.split(' '), flag = words.pop();
    if (words[0] === 'walk') words.push('3,4');
    const r = requestOf([...words, flag, ...(BARE_FLAGS.includes(flag) ? [] : ['5'])]);
    if (['unknown-flag', 'fresh-usage'].includes(r.refused)) lost.push(`${pair}: ${r.detail} (${where})`);
  }
  assert.deepEqual(lost, []);
  assert.ok(seen.size > 90, `${seen.size} forms`);
});
