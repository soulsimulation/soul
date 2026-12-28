// A command the creator's help pages and refusals print is one an agent can send: it names a program an owner's computer
// has, a command of it, and every word that command must be given. The Soul's own pages and lines are held to the same in
// `daemon/printed-commands.test.mjs` (soulsimulation/soulsimulation#9215).
// Each command written in code is sent through the client's own reader, its options left out and then said, with a value
// for each word left to the agent. Not judged: whether the world has such a thing and would take the act. A command passes
// when any filling is taken, so a word whose name promises the wrong form (`<name>` where an id must stand) is not seen.

import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { test } from 'node:test';
import { HOLE, ROOT, stringsOf, under } from '../../test/source-strings.mjs';
import { COMMAND_WORDS, requestOf as soulRequest } from '../cli/souls.mjs';
import { PACK_FIX } from './pack.mjs';
import { SCENE_FIX } from './scenes.mjs';
import { CREATOR_PAGES, CREATOR_PAGES_DIR, FIX, UNDO_FIX, VERBS, creatorPageText, requestOf } from './souls-god.mjs';

const ID = `${'ab'.repeat(16)}-7`, HASH = `1220${'ab'.repeat(32)}`;
/** What a word left to the agent (`<id>`) stands for, by its name; the first that fits. Several words: a choice of options, one of them. */
const SLOTS = [
  [/^(verb|an edit)$/, 'place eden:bench --at 3,4'], [/^where$/, `--here ${ID}`], [/^(which|filter)$/, '--kind eden:bench'], [/^what to do$/, '--remove'],
  [/hash/, HASH], [/x,y,z/, '1,0,2'], [/x,z/, '3,4'], [/rrggbb/i, '#aa3300'], [/HH:MM/i, '19:00'], [/^WxD$/, '4x3'], [/url/, 'https://a.example/w/town'],
  [/\.json|record/, 'x.json'], [/\.(glb|gltf)/, 'x.glb'], [/\.png/, 'x.png'], [/file/, 'x.json'], [/W,D/i, '4,3'], [/name:name/, 'mine:thing'], [/kind/, 'eden:bench'],
  [/minutes|seconds|count|number|metres|degrees|^[nmrs]$/, '7'], [/soul id/, `s_${'ab'.repeat(16)}-0`], [/\bid\b|place|thing|building|room/, ID],
];
const slot = (name) => { const [one] = name.split('|'); return (SLOTS.find(([is]) => is.test(one)) ?? [0, 'word'])[1]; };
/** Tried in turn where the value by a word's name is not taken: a word's name does not always say its form. */
const VALUES = [ID, '7', 'word', 'mine:thing', '3,4', '#aa3300', '19:00', '4x3', 'x.json', 'x.glb', 'x.png', '--dry'];
/** The short forms the pages write for a value (`x,z`), outside quotes. */
const BARE = [['x0,z0,x1,z1', '0,0,4,4'], ['cx,cz,w,d', '0,0,4,4'], ['cx,cz,r', '0,0,4'], ['x,y,z', '1,0,2'], ['w,h,d', '1,1,1'], ['x,z', '3,4'], ['w,d', '4,3'], ['WxD', '4x3'], ['HH:MM', '19:00'], ['n', '2'], ['m', '2'], ['r', '2']];
const plainly = (part) => BARE.reduce((s, [form, v]) => s.replace(new RegExp(`(?<=^|[\\s=])${form}(?=$|\\s)`, 'g'), v), part);
const filled = (command, value = slot) => command.replace(/<([^<>]+)>/g, (_, name) => value(name)).replace(/#rrggbb/g, '#aa3300').split(/('[^']*'|"[^"]*")/).map((p, i) => (i % 2 ? p : plainly(p))).join('');
/** `command` filled in: by each word's name; else one word as another value or, of `<hill|knoll>`, the first of them; else all as one. */
function* fillings(command) {
  yield filled(command);
  const slots = [...command.matchAll(/<([^<>]+)>/g)].map((m) => m[1]);
  for (let i = 0; i < slots.length; i++) for (const v of [slots[i].split('|')[0], ...VALUES]) { let n = 0; yield filled(command, (name) => (n++ === i ? v : slot(name))); }
  for (const v of VALUES) yield filled(command, () => v);
}
const shellWords = (s) => [...s.matchAll(/(?:[^\s"']|"(?:[^"\\]|\\.)*"|'[^']*')+/g)].map((m) => m[0].replace(/"((?:[^"\\]|\\.)*)"|'([^']*)'/g, (_, a, b) => a ?? b));

const masked = (s) => s.replace(/'[^']*'|"[^"]*"|<[^<>]*>/g, (x) => '\u0001'.repeat(x.length));
/** `command` with its options left out, and with them said. */
const said = (command) => {
  const once = (part) => { let s = command; for (let n = 0; n < 4; n++) s = s.replace(/'[^']*'|"[^"]*"| ?\[([^\][]*)\]| \.\.\.(?= |$)/g, (m, inside) => (/^['"]/.test(m) ? m : inside === undefined ? '' : part(inside))); return s.trim(); };
  return new Set([once(() => ''), once((inside) => ` ${inside}`)]);
};
/** Each command a line with bars means: `--at <a>|--thing <b>` and `public|private` are one of them at a time. */
function choices(command) {
  const s = masked(command), m = /(?<= )--[a-z-]+(?: [^\s|]+)?(?:\|--[a-z-]+(?: [^\s|]+)?)+/.exec(s) ?? /(?<=^|\s|:|=)[\w.:#,-]+(?:\|[\w.:#,-]+)+(?=$|\s|=|:)/.exec(s);
  if (!m) return [command];
  const text = command.slice(m.index, m.index + m[0].length), cut = [...m[0].matchAll(/\|/g)].map((x) => x.index);
  return [-1, ...cut].map((at, i) => text.slice(at + 1, cut[i])).flatMap((one) => choices(command.slice(0, m.index) + one + command.slice(m.index + m[0].length)));
}

/** Code that begins with a command's name and is no command to send, with why. */
const NAMES = new Map([
  ['scene place', 'a command by its name, in a sentence that says what it reads'],
  ['pack save', 'a command by its name, in a sentence that says what makes such a file'],
  ['check batch', 'a command by its name: `batch` stands before it with its words'],
  ['place garden:birdbath', 'said beside the command that has `--at`, for what is left out without `--place`'],
  ['place <kind> --state weaving=true', 'the option is what is told; where it goes is any place'],
  ['place eden:pond', 'its `--at x,z` follows after the other waters in brackets'],
  ['about <id>', 'said beside its own line, which has what it changes'],
  ["node ~/.souls/soul.mjs god about <id> [--title '<t>'] [--alias '<a>' ...] [--use '<use>' ...] [--what '<w>']", 'each may be left out, not all: it changes nothing without one'],
  ['event <thing id> ...', 'the words after it are left out: the line before has them'],
]);

const PROGRAM = /^(?:node ~\/\.souls\/soul\.mjs (?:(god) )?|(god) )/;
const GODS = /^(?:node ~\/\.souls\/soul\.mjs )?god (?!mode\b)[a-z]/; // `god mode` is what it is called
/** Why the client does not take `words` (an agent's, after the program), or null. A file that is not here was read as one: its command is right. */
function refusal(words, creators) {
  try {
    const at = words.indexOf('--world'), r = creators ? requestOf(at < 0 ? words : words.toSpliced(at, 2)) : soulRequest(words);
    return r?.refused && r.refused !== 'unknown-command' ? `${r.refused}: ${r.detail}` : null; // unknown there: a command of the home's own, answered before
  } catch (e) { return e.code === 'file-unreadable' || /ENOENT/.test(e.message) ? null : `${e.code ?? e.name}: ${e.message}`; }
}
/** What is wrong with the code `span` of a page or a refusal, or null; undefined: it is no command. */
function wrongWith(span) {
  const code = span.replaceAll('\\|', '|'), program = PROGRAM.exec(code), command = program ? code.slice(program[0].length) : code, verb = /^[a-z][a-z-]*(?=\s|$)/.exec(command)?.[0];
  if (/\bsouls-god\b|\bsouls\.mjs\b/.test(code)) return 'names a program no owner has: `god <command>`';
  if (!verb) return undefined;
  const creators = VERBS.includes(verb) && !(program && !program[1] && !program[2]);
  if (!creators && !COMMAND_WORDS.has(verb)) return program ? `there is no command ${verb}` : undefined;
  if (program && !creators && (program[1] || program[2])) return `there is no command god ${verb}`;
  // a command by its name alone, or by an option of it; one with ` ...` where its words go says that they are left out
  if (NAMES.has(command) || NAMES.has(code) || /^[a-z-]+(?: --[a-z-]+)*$/.test(command) || /(?<![>\]])\s\.\.\.(?=\s|$)/.test(command.replace(/ ?\[[^\]]*\]/g, ''))) return null;
  for (const one of masked(command).includes(' | ') ? command.split(/(?<!<[^<>]*) \| /) : [command]) {
    for (const way of [...said(one)].flatMap(choices)) {
      const why = refusal(shellWords(filled(way)), creators);
      if (why && [...fillings(way)].every((sent) => refusal(shellWords(sent), creators))) return `sent as \`${filled(way)}\`: ${why.slice(0, 200)}`;
    }
  }
  return null;
}
/** The code in a page: between backticks, and each line of a block. */
const codeIn = (text) => text.split(/^\s*```.*$/m).flatMap((part, i) => (i % 2 ? part.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')) : [...part.matchAll(/``(.+?)``|`([^`]+)`/g)].map((m) => (m[1] ?? m[2]).replace(/\s*\n\s*/g, ' ').trim())));
const wrongIn = (name, text) => codeIn(text).map((c) => [c, wrongWith(c)]).filter(([, why]) => why).map(([c, why]) => `${name}: ${c}: ${why}`);

const pagesAndFixes = () => [...CREATOR_PAGES.map(creatorPageText), ...Object.values({ ...FIX, ...PACK_FIX, ...SCENE_FIX })].join('\n');

test('every command the creator\'s help pages write in code names a program, a command and the words it must be given', () => {
  const pages = [['god help', readFileSync(join(CREATOR_PAGES_DIR, '../creator.md'), 'utf8')], ...CREATOR_PAGES.map((p) => [`god help ${p}`, creatorPageText(p)])].filter(([, text]) => text);
  const read = pages.flatMap(([, text]) => codeIn(text)).filter((c) => c.includes(' ') && wrongWith(c) !== undefined).length;
  assert.ok(pages.length > 15 && read > 150, `${pages.length} pages, ${read} commands read`);
  assert.deepEqual(pages.flatMap(([p, text]) => wrongIn(p, text)), []);
});

test('every command the creator\'s refusals name in what to do is one too', () => {
  const fixes = Object.entries({ ...FIX, ...SCENE_FIX, ...PACK_FIX, ...UNDO_FIX }).filter(([, text]) => typeof text === 'string');
  assert.deepEqual([...NAMES.keys()].filter((n) => !pagesAndFixes().includes(`\`${n}\``)), [], 'a name kept here that no page and no refusal writes any more');
  assert.ok(fixes.length > 250, `${fixes.length} refusals read`);
  assert.deepEqual(fixes.flatMap(([code, text]) => wrongIn(code, text)), []);
  // in a sentence, outside backticks: at least its program and its command
  assert.deepEqual(fixes.flatMap(([code, text]) => [...text.matchAll(/\bsouls-god\b|\bgod ([a-z][a-z-]*)/g)].filter((m) => !VERBS.includes(m[1]) && m[0] !== 'god mode').map((m) => `${code}: ${m[0]}`)), []);
});

test('every command for a creator written in code in the client\'s source is one too', () => {
  const wrong = [];
  let read = 0;
  for (const path of under(join(ROOT, 'src'), '.mjs').filter((f) => !f.endsWith('.test.mjs'))) {
    const file = relative(ROOT, path).split(sep).join('/'), own = file.startsWith('src/creator/');
    for (const s of stringsOf(readFileSync(path, 'utf8'))) {
      // in the creator's own files each piece of code; elsewhere, and where a whole text is a command, what names `god`
      for (const c of [...codeIn(s.text).filter((x) => own || GODS.test(x)), ...(GODS.test(s.text) && !s.text.includes('`') ? [s.text] : [])]) {
        if (!c.includes(' ') || c.startsWith(HOLE)) continue;
        read++;
        const why = wrongWith(c.replaceAll(HOLE, '<value>'));
        if (why) wrong.push(`${file}: ${c.replaceAll(HOLE, '◦')} (line ${s.line}): ${why}`);
      }
    }
  }
  assert.ok(read > 70, `${read} commands read`);
  assert.deepEqual(wrong, []);
});

test('the reading finds each fault it is for, and leaves what is right', () => {
  for (const bad of ['make --like <kind> --height 9 --place --at x,z', 'souls-god upload <file>', 'node ~/.souls/soul.mjs god nothing <id>', 'god nothing', 'history --at <place>|--thing', 'recolor <id>']) assert.ok(wrongWith(bad), bad);
  for (const good of ['place eden:bench --at 3,4', 'history --at <place>|--thing <id>|--soul <name>', 'place ... --state lit=true', 'recolor --part', 'undo', 'god uploads', 'node ~/.souls/soul.mjs god look <name, id or x,z[,wide]>']) assert.equal(wrongWith(good), null, good);
  for (const none of ['lit=true', 'eden:bench', 'x,z']) assert.equal(wrongWith(none), undefined, none);
});
