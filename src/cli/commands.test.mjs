// souls#6599 (contract C1): docs/commands.md lists every command the client answers, the Soul's and the creator's,
// with its words, its answer's top-level fields, its help page and the version that added it. These checks hold the
// code to the page, as home/layout.test.mjs holds the home: a command with no row, a row whose command the client no
// longer answers, a help page that does not teach its command, or an answer made here with a field its row does not
// list, each fails. No world, no daemon.
import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { LAYER_VERBS, LIBRARY, VERBS, WORLD_VERBS, layerOf, runLayer } from '../creator/souls-god.mjs';
import { PART_VERBS } from '../creator/parts.mjs';
import { PLACE_VERBS } from '../creator/places.mjs';
import { PAGES, pageText } from '../help/pages.mjs';
import { homeCommand } from '../home/commands.mjs';
import { outputCommand } from '../home/output.mjs';
import { COMMAND_TABLE, COMMAND_WORDS, directWords, help, pairingState, runViews } from './souls.mjs';

const CLIENT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const PAGE = readFileSync(join(CLIENT, 'docs/commands.md'), 'utf8');
const section = (heading) => PAGE.split(/^## /m).find((s) => s.startsWith(heading)) ?? '';
const listOf = (text) => [...text.matchAll(/`([A-Za-z_]\w*)`/g)].map((m) => m[1]);
/** The fields every answer may carry, and the wait fields, each listed once above the tables. */
const COMMON = new Set(listOf(/\*\*Fields any answer may carry\*\*([\s\S]*?)\n\n/.exec(PAGE)?.[1] ?? ''));
const WAIT = new Set(listOf(/\*\*The wait fields\*\*([\s\S]*?)\n\n/.exec(PAGE)?.[1] ?? ''));

test('views: a page that drew nothing is not waited for once more by each further name', async () => {
  const asked = [], r = await runViews(['bench', 'pier', 'lamp', 'gate'], async ([name]) => {
    asked.push(name);
    if (name === 'bench') throw Object.assign(new Error('nothing called bench'), { code: 'nothing-by-that-name' });
    if (name === 'lamp') throw Object.assign(new Error('the page was still loading the world after 90 s'), { code: 'page-not-drawing' });
    return { ok: true, picture: 'v.png' };
  });
  assert.deepEqual(asked, ['bench', 'pier', 'lamp']);
  assert.deepEqual([r.ok, ...r.views.map((v) => `${v.name} ${v.code ?? 'drawn'}`)], [true, 'bench nothing-by-that-name', 'pier drawn', 'lamp page-not-drawing', 'gate page-not-drawing']);
  const each = await runViews(['lamp', 'gate'], async ([name]) => { if (name === 'lamp') throw Object.assign(new Error('lamp cannot be shown'), { code: 'page-not-drawing', aimed: true }); return { ok: true }; });
  assert.deepEqual(each.views.map((v) => v.ok), [false, true], 'a page that drew all but the lamp is asked for the gate');
});

/** A table's rows: `command` → its cells. A cell's `\|` is a choice inside it, not a cell's end. */
const rowsOf = (heading) => new Map([...section(heading).matchAll(/^\| `([a-z][a-z-]*)` \|(.*)\|$/gm)]
  .map((m) => [m[1], m[2].split(/(?<!\\)\|/).map((c) => c.trim())]));
const SOUL = rowsOf("The Soul's commands"), GOD = rowsOf("The creator's verbs");

/** A row's fields: its own names, the wait fields when it says so, and another row's where it says `as <command>`. */
function fieldsOf(rows, command, seen = new Set()) {
  const cell = rows.get(command)?.[1] ?? '';
  const out = new Set();
  for (const m of cell.matchAll(/\bas (the Soul's )?`([a-z-]+)`/g)) {
    const from = m[1] ? SOUL : rows;
    if (!seen.has(m[2])) for (const f of fieldsOf(from, m[2], new Set([...seen, command]))) out.add(f);
  }
  for (const f of listOf(cell.replace(/\bas (the Soul's )?`[a-z-]+`/g, ''))) out.add(f);
  if (/the wait fields/.test(cell)) for (const f of WAIT) out.add(f);
  return out;
}
/** The top-level fields of `answer` its row does not list. */
const unlisted = (rows, command, answer) => {
  const listed = fieldsOf(rows, command);
  return Object.keys(answer).filter((k) => !COMMON.has(k) && !listed.has(k)).map((k) => `${command}: ${k}`);
};

test('the page was read: both tables, every row with five cells, none empty', () => {
  assert.ok(SOUL.size > 80 && GOD.size > 50, `rows read: ${SOUL.size} and ${GOD.size}`);
  assert.ok(COMMON.has('ok') && WAIT.has('phase'), 'the common and wait fields were read');
  assert.match(PAGE, /Add commands and fields\. Never remove a command or change what a field means within a major version/);
  assert.match(PAGE, /The skill's core teaches at most 12\s+commands/);
  for (const [name, rows] of [['Soul', SOUL], ['creator', GOD]]) {
    for (const [command, cells] of rows) {
      assert.equal(cells.length, 4, `${name} ${command}: words, fields, help, added`);
      assert.ok(cells.every(Boolean), `${name} ${command}: no empty cell`);
      assert.match(cells[3], /^\d+\.\d+\.\d+$/, `${name} ${command}: added in a version`);
    }
  }
});

test('every command the Soul\'s client answers has a row, and every row is a command it answers', () => {
  assert.deepEqual([...COMMAND_WORDS].filter((c) => !SOUL.has(c)).sort(), [], 'commands the client answers with no row');
  assert.deepEqual([...SOUL.keys()].filter((c) => !COMMAND_WORDS.has(c)), [], 'rows of commands the client does not answer');
  // `help` lists the commands to a newcomer: each is on the page too.
  assert.deepEqual(help('/nowhere', null, undefined).commands.filter((c) => !SOUL.has(c)), []);
  // The help index names this page once: `help` with no topic, beside the index lines.
  const index = help('/nowhere', null, undefined);
  assert.equal(JSON.stringify(index).split(COMMAND_TABLE).length - 1, 1);
  assert.ok(COMMAND_TABLE.endsWith('/docs/commands.md'));
});

test('souls#7215: help lists every command a page teaches and none that no page teaches', () => {
  const listed = help('/nowhere', null, undefined).commands;
  assert.deepEqual(listed.filter((c) => SOUL.get(c)?.[2] === 'none'), [], 'listed by help, taught by no page');
  assert.deepEqual([...SOUL].filter(([c, cells]) => cells[2] !== 'none' && !listed.includes(c)).map(([c]) => c), [], 'taught by a page, not listed by help');
  // The four `rule` took over answer one more release, and their rows say so.
  for (const c of ['schedule', 'routine', 'wake', 'reflex']) assert.ok(fieldsOf(SOUL, c).has('moved'), `${c}: moved`);
});

test('every verb the creator\'s client answers has a row, and every row is a verb it answers', () => {
  assert.deepEqual(VERBS.filter((v) => !GOD.has(v)), [], 'verbs the creator\'s client answers with no row');
  assert.deepEqual([...GOD.keys()].filter((v) => !VERBS.includes(v)), [], 'rows of verbs the creator\'s client does not answer');
  // Each verb set a branch of requestOf reads is within VERBS, so no verb reaches the daemon without a row.
  for (const set of [WORLD_VERBS, LAYER_VERBS, PLACE_VERBS, PART_VERBS, [...LIBRARY]]) assert.deepEqual(set.filter((v) => !VERBS.includes(v)), []);
});

test('each row\'s help page teaches its command: the page writes it in code', () => {
  const core = readFileSync(join(CLIENT, 'skill/SKILL.md'), 'utf8');
  // souls#6472: the creator's guide is its core and the pages beside it (`god help <topic>`)
  const creator = [join(CLIENT, 'skills/creator.md'), ...readdirSync(join(CLIENT, 'skills/creator')).map((f) => join(CLIENT, 'skills/creator', f))].map((f) => readFileSync(f, 'utf8')).join('\n');
  const writes = (text, c) => [...text.matchAll(/`([^`\n]+)`/g)].some((m) => m[1] === c || m[1].startsWith(`${c} `) || new RegExp(`(souls-god(\\.mjs)?|soul\\.mjs god) ${c}( |$)`).test(m[1]));
  const wrong = [];
  for (const [c, [, , page]] of SOUL) {
    if (page === 'none') continue;
    const text = page === 'core' ? core : PAGES.includes(page.replace(/^help /, '')) ? pageText(page.replace(/^help /, '')) : null;
    if (!text || !writes(text, c)) wrong.push(`${c}: ${page}`);
  }
  for (const [v, [, , page]] of GOD) if (page !== 'none' && (page !== 'skills/creator.md' || !writes(creator, v))) wrong.push(`${v}: ${page}`);
  assert.deepEqual(wrong, [], 'rows whose help page does not teach the command');
});

// The answers this client makes with no world and no daemon, made as its own tests make them: each answer's fields
// are on its row.
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'souls-6599-')));
after(() => rmSync(dir, { recursive: true, force: true }));

test('an answer made here carries no top-level field its row does not list', async () => {
  const home = join(dir, '.souls'), wrong = [];
  const soul = (command, answer) => wrong.push(...unlisted(SOUL, command, answer));
  const god = (verb, answer) => wrong.push(...unlisted(GOD, verb, answer));
  soul('help', help('/nowhere', null, undefined));
  soul('views', await runViews(['bench', 'pier'], async () => ({ ok: true, picture: 'v.png' })));
  for (const command of ['list', 'daemons', 'doctor']) soul(command, await homeCommand(home, command, [], { list: () => [] }));
  soul('output', outputCommand(home, ['--chars', '4000']));
  soul('output', outputCommand(home, []));
  // Before the owner approves, look and status say where the pairing stands.
  for (const last of [{ step: 'approve', link: 'https://world.test/a', code: 'ABCD' }, { ok: false, code: 'declined' }, { soul: 's_x-0' }]) {
    writeFileSync(join(home, 'pairing.log'), `${JSON.stringify({ step: 'approve', link: 'https://world.test/a', code: 'ABCD' })}\n${JSON.stringify(last)}\n`);
    for (const command of ['look', 'status']) soul(command, pairingState(home));
  }
  // The creator's layer verbs, over a daemon that answers as the real one does.
  const ask = async (r) => (r.op === 'fields' ? { ok: true, id: 'root', fields: {} } : r.op === 'describe' ? { ok: true, nodes: [{ id: 'a', kind: 'k', marks: { owner: 'god', access: 1 } }], kinds: [] }
    : { ok: true, sequence: 7, names: {}, at: 1, age: { ms: 0 }, changed: {} });
  god('zone-suggest', await runLayer(layerOf('zone-suggest', ['park']), ask));
  god('secret', await runLayer(layerOf('secret', []), ask));
  god('layers', await runLayer(layerOf('layers', []), ask));
  god('zone', await runLayer(layerOf('zone', ['green', 'park', '--rect', '0,0,10,10']), ask));
  god('own', await runLayer(layerOf('own', ['a', 'god']), ask));
  assert.deepEqual(wrong, [], 'fields in an answer that its row does not list');
  // The check is not vacuous: a field no row names is caught.
  assert.deepEqual(unlisted(SOUL, 'list', { ok: true, souls: [], surprise: 1 }), ['list: surprise']);
});

test('soulsimulation#9535: a Soul named in front is the one whose wishes `direct` reads or keeps; another one after it is not guessed', () => {
  const souls = [{ id: 's_a', name: 'Mira' }, { id: 's_b', name: 'Bo' }], front = (...w) => directWords([...w, '--soul', 's_a'], souls);
  assert.deepEqual([front(), front('mira'), front('s_a')], [['s_a'], ['s_a'], ['s_a']]);
  assert.deepEqual(front('--done', '2'), ['s_a', '--done', '2']);
  assert.deepEqual(front('Mira', 'rest', 'now'), ['s_a', 'rest', 'now']);
  assert.deepEqual(front('rest now'), ['s_a', 'rest now']);
  for (const w of [['Bo', 'rest'], ['all', 'rest'], ['s_b']]) assert.deepEqual(front(...w), [...w, '--soul', 's_a'], 'refused as before');
  assert.deepEqual(directWords(['Bo', 'rest'], souls), ['Bo', 'rest']);
});
