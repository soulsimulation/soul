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
import { commandFirst } from './souls.mjs';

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
    [['set-down', 'h:1', 'on', 't:1', 'x=1', 'z=0'], 'x=1 z=0', /set-down \[<held thing> \[here\|on\|next_to\] \[<thing>\]\]; for one end of a long top, first walk to that end/],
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

// Read as words, `say "hi" --to=bo` told everybody near "hi --to=bo", and a rule kept `--refused=wake` as one of its steps.
test('--to=bo is --to bo, for every flag of every command that takes a value', () => {
  const read = (...words) => { try { return requestOf(commandFirst(words, () => []), {}); } catch (e) { return { refused: e.code, detail: e.message }; } };
  assert.deepEqual(read('say', 'hi', '--to=bo').req, { op: 'say', words: 'hi', to: 'bo' });
  assert.deepEqual(read('rule', 'add', '09:00', 'act rise', '--refused=wake', '--name=up', '--tell-end'), read('rule', 'add', '09:00', 'act rise', '--refused', 'wake', '--name', 'up', '--tell-end'));
  assert.equal(read('rule', 'add', '09:00', 'act rise', '--refused=wake').onRefused, 'wake');
  assert.deepEqual(read('plan', 'act wave', '--refused=skip', '--ends=5m').req, { op: 'plan', do: 'set', steps: ['act wave'], endsMs: 300_000, refused: 'skip' });
  assert.deepEqual(read('act', 'wave', '--now=I wave = hello'), read('act', 'wave', '--now', 'I wave = hello'), 'a value may hold spaces and signs');
  assert.deepEqual([read('--soul=s_ada', 'find', 'bench', '--limit=3').soul, read('--soul=s_ada', 'find', 'bench', '--limit=3').req.limit], ['s_ada', 3], 'in front of the command too');
  assert.deepEqual(commandFirst(['next', '--now', '--within=9m'], () => []), ['next', '--now', '--within', '9m']);
  assert.equal(read('say', 'hi', '--to=').refused, 'flag-value', 'an empty one is no value');
  assert.deepEqual(read('act', 'sit:a-1', 'seat=left').req.acts, ['sit:a-1', 'seat=left'], 'an act\'s own words stay');
  assert.equal(read('say', 'use --to=bo to whisper').req.words, 'use --to=bo to whisper', 'and so does a text that has one in it');
  assert.equal(read('say', 'constructor', '--next=5').refused, 'unknown-flag');
  let same = 0;
  for (const [row, own] of Object.entries(FLAGS)) for (const flag of own) {
    const words = [...row.split(' '), ...(row === 'walk' ? ['3,4'] : [])], apart = commandFirst([...words, `${flag}=5`], () => []);
    if (apart.includes(`${flag}=5`)) { const r = read(...words, `${flag}=5`); assert.ok(r.refused, `${words.join(' ')} ${flag}=5: ${JSON.stringify(r)}`); continue; } // it stands alone: said, never dropped or sent as a word
    assert.deepEqual(apart, commandFirst([...words, flag, '5'], () => [])); same++;
  }
  assert.ok(same > 90, `${same}`);
  for (const words of [['act', 'wave', '--foo=1'], ['say', 'hi', '--loud=1'], ['rule', 'add', '09:00', 'act rise', '--often=5'], ['look', '--fresh=1']]) assert.equal(read(...words).refused, 'unknown-flag', words.join(' '));
});

test('a flag that says who hears, reads or gets it is never lost behind an equals sign: it counts, or nothing is sent', () => {
  const read = (...words) => requestOf(commandFirst(words, () => []), {}), CONV = `n_${'1'.repeat(32)}-7`;
  // [the words, the flag, its value]: read as with a space between them, and the request names who
  for (const [words, flag, value] of [
    [['say', 'our secret'], '--to', 'bo'], [['say', 'our secret', '--gesture=nod'], '--to', 'bo'], [['shout', 'over here'], '--to', 'bo'], [['say', 'yes, at nine'], '--for', 'm-1'],
    [['say', 'our secret'], '--to', 'Bo Smith'], [['give', 'a:1'], '--to', 'Bo'], [['invite', 's_bo'], '--to', 'e:1'], [['carry', 'open', 'l:1', '1'], '--to', 'b:1'], [['look'], '--soul', 's_ada'], [['say', 'hi'], '--soul', 's_ada'],
    [['ack', 'm-1', 'on my way'], '--close', 'done'],
  ]) for (const at of [words.length, 1]) {
    const joined = [...words.slice(0, at), `${flag}=${value}`, ...words.slice(at)], r = read(...joined), shown = JSON.stringify(r);
    assert.deepEqual(r, read(...words.slice(0, at), flag, value, ...words.slice(at)), joined.join(' '));
    assert.ok(r.req && shown.includes(JSON.stringify(value)) && !shown.includes(`${flag}=`), `${joined.join(' ')}: ${shown}`);
  }
  // a flag the command can't use, or one with no value given one: refused, so no word of it is said to others
  for (const words of [['whisper', 'Bo', 'our secret', '--to=Ada'], ['act', 'write:p-1', 'our secret', '--to=bo'], ['act', 'wave', '--to=bo'], ['converse', 'say', CONV, 'our secret', '--private=yes'], ['converse', 'start', 'Bo', 'our secret', '--to=Bo'],
    ['say', 'our secret', '--only=bo'], ['say', 'our secret', '--to='], ['say', 'our secret', '--To=bo'], ['say', 'our secret', '--To', 'bo'], ['give', 'a:1', '--for=Bo'], ['pray', 'our secret', '--to=bo'], ['now', 'our secret', '--to=bo'],
    ...['--To=Bo Smith', '--only=Bo Smith', '--private=yes please', '--To=Bo\nSmith', '--to:bo', '--to: Bo Smith', '\u2014to', '\u2014to=bo', '\u2013to=Bo Smith'].flatMap((w) => [['say', 'our secret', w], ['shout', 'our secret', w], ['act', 'write:p-1', 'our secret', w], ['whisper', 'Bo', 'our secret', w]]),
    ['rule', 'add', '09:00', 'act rise', '--Refused=wake now']]) {
    const r = read(...words); assert.ok(r.refused && r.req === undefined, `${words.join(' ')}: ${JSON.stringify(r)}`);
    assert.ok(r.detail.length <= 260, r.detail);
  }
  for (const text of ['the flag --To=Bo Smith is odd', '\u2014and then we left', '\u2014to be honest, no', '-- a title', '5 -- 3']) assert.equal(read('say', text).req.words, text, 'a text stays a text');
  assert.match(read('say', 'hi', '--wait=3').detail, /write --wait alone, it takes no value$/); assert.match(read('say', 'hi', '--to:bo').detail, /write --to <value>$/);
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

test('soulsimulation#11826: words of the last rounds of play that were refused for a flag are taken', () => {
  const read = (words) => requestOf(words, {});
  assert.deepEqual(read(['history', '--soul', 'eva', '--soul', 's_me']), { req: { op: 'history', soul: 'eva' }, soul: 's_me' });
  assert.deepEqual(read(['--soul', 's_me', 'history', '--soul', 'eva']), { req: { op: 'history', soul: 'eva' }, soul: 's_me' });
  assert.deepEqual(read(['find', 'bench', '--ready', '--in', 'park', '--verb', 'sit']).req, { op: 'resolve', words: 'bench', in: 'park', verb: 'sit' });
  assert.deepEqual(read(['plan', 'act walk:cafe', '--tell-end']).req, { op: 'plan', do: 'set', steps: ['act walk:cafe'] });
});
