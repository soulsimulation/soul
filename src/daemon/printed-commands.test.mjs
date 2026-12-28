// soulsimulation/soulsimulation#9215: a command shown to an agent works when it is sent exactly as printed, or says
// plainly which word the agent fills in (`<reply>`, `<left|right>`) and where a word's choices are read. Three sweeps
// hold every line to it, with no world:
//   1. the source: each command written in code in any string of src/ is one the client takes, shape and all;
//   2. the listener's lines (`stream-lines.mjs`): one sample for each kind of event, its commands read as an agent does;
//   3. the world's own kinds, from the pinned kit: each act a line can name for a role's holder is one the kind has, with
//      every word it must be given.
// A line that fails is mended where it is written. Not reached: a command put together from pieces (`['act', …].join`), one
// in prose with no backticks (the listener's lines apart), the world's own words, and whether the world then takes the act.

import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadWaitNote } from '../carry/load-waits.mjs';
import { holdSaid } from '../carry/hold-words.mjs';
import { memberWaitNote } from '../carry/leave-waits.mjs';
import { offersOf } from '../check/offers.mjs';
import { COMMAND_WORDS, requestOf } from '../cli/souls.mjs';
import { PAGES, pageText } from '../help/pages.mjs';
import { invitationWake } from '../schedule/invites.mjs';
import { actsText, asksOf, rolesOf, turnText } from '../together/join.mjs';
import { lineLine } from '../together/line.mjs';
import { moveNotes } from '../together/members.mjs';
import { restartNote } from './restarted.mjs';
import { movedAsleepNote } from '../find/asleep.mjs';
import { lineOf, mailLine, wakeLine } from './stream-lines.mjs';
import { askedAsideKeeper, askedNote } from '../together/asked-aside.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const under = (dir, ext) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? under(join(dir, e.name), ext) : e.name.endsWith(ext) ? [join(dir, e.name)] : []));
const HOLE = '\u0000';
/** The fixed words the source names (`LINE_FLAG`): a line that prints one prints its value. */
const CONSTS = new Map(under(join(ROOT, 'src'), '.mjs').flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/^(?:export )?const ([A-Z][A-Z_]+) = '([^'\n]*)'/gm)].map((m) => [m[1], m[2]])));

/** Every string of a source file, comments and patterns apart: `{text, line, before}`, a template's `${…}` as HOLE and
 *  its own strings beside it; `before`, the code just ahead of it. */
function stringsOf(src) {
  const out = [];
  let i = 0, line = 1, last = '';
  const take = (n = 1) => { for (const c of src.slice(i, i + n)) if (c === '\n') line++; i += n; };
  const code = (inside) => {
    for (let depth = 0; i < src.length;) {
      const c = src[i], two = src.slice(i, i + 2);
      if (/\s/.test(c)) { take(); continue; }
      if (two === '//') { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (two === '/*') { take(src.indexOf('*/', i + 2) + 2 - i); continue; }
      if (c === '/' && (!/[\w)\]$]$/.test(last) || /\b(return|typeof|case|of|in)$/.test(last))) { // a pattern
        for (let set = false, first = true; first || src[i] !== '/' || set; first = false) { if (src[i] === '\\') i++; else if (src[i] === '[') set = true; else if (src[i] === ']') set = false; i++; }
        i++; last = ')'; continue;
      }
      if (c === '\'' || c === '"' || c === '`') {
        const at = { text: '', line, before: last };
        for (take(); src[i] !== c;) {
          if (src[i] === '\\') { at.text += src[i + 1] === 'n' ? '\n' : src[i + 1]; take(2); }
          else if (c === '`' && src.startsWith('${', i)) { take(2); last = ''; const from = i; code(true); at.text += CONSTS.get(src.slice(from, i - 1)) ?? HOLE; }
          else { at.text += src[i]; take(); }
        }
        take(); out.push(at); last = ')'; continue;
      }
      if (c === '{') depth++;
      if (c === '}' && depth-- === 0 && inside) { take(); return; }
      const word = /^[\w$]+/.exec(src.slice(i, i + 80))?.[0] ?? c;
      last = `${last}${/[\w$]$/.test(last) && /^[\w$]/.test(word) ? ' ' : ''}${word}`.slice(-40);
      i += word.length;
    }
  };
  code(false);
  return out;
}

const inCode = (text) => [...text.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]);
const first = (command) => /^[a-z][a-z-]*(?=\s|$)/.exec(command)?.[0];
/** A command line's words as a shell reads them. */
const shellWords = (s) => [...s.matchAll(/(?:[^\s"']|"(?:[^"\\]|\\.)*"|'[^']*')+/g)].map((m) => m[0].replace(/"((?:[^"\\]|\\.)*)"|'([^']*)'/g, (_, a, b) => a ?? b));
/** `command` with each word left to the agent filled: `<a|b>` and `a|b` by the first choice, `<word>` by `value`. */
const filled = (command, value) => command.split(/<([^<>]+)>/).map((p, i) => (i % 2 === 0 ? p : p.includes('|') ? p.split('|')[0] : value)).join('').replace(/([\w-]+)(?:\|[\w-]+)+/g, '$1');

/** What stands in for a word left to the agent, tried in turn: an id, a count, a name, a Soul's id, an event, a world's address. */
const VALUES = ['ab-7', '7', 'sit', `s_${'ab'.repeat(16)}-0`, 'called', 'https://a.example'];

/** What is wrong with `command` as printed, or null: each way of it (` | ` or `, or ` between them) is a command the client takes. */
function wrongWith(command, values = VALUES) {
  if (/[();&]|\.\.\./.test(command.split(/"(?:[^"\\]|\\.)*"|'[^']*'|<[^<>]*>/).join(''))) return 'has a remark in it that a shell reads as the command\'s: put the command alone in backticks';
  if (/\bundefined\b|\bnull\b|\[object/.test(command)) return 'has a value that was not there';
  for (const way of command.split(/(?<!<[^<>]*)(?: \| |, or )/)) {
    if (!COMMAND_WORDS.has(first(way))) return `\`${way}\` is no command: a choice is written <a|b>`;
    const said = values.map((v) => {
      const r = requestOf(shellWords(filled(way, v).replaceAll(HOLE, v)));
      return r.refused && r.refused !== 'unknown-command' ? `${r.refused}: ${String(r.detail).slice(0, 160)}` : null; // unknown there: a command of the home's own (`upgrade`), answered before
    });
    if (said.every(Boolean)) return said[0];
  }
  return null;
}
/** The commands a line's text holds: those in backticks; with none there, the text itself where it begins with one. */
const commandsOf = (text) => { if (/^\0\s{2,}\(/.test(text)) return [`look ${text}`]; const spans = inCode(text).filter((s) => COMMAND_WORDS.has(first(s))); return spans.length || inCode(text).length ? spans : COMMAND_WORDS.has(first(text)) ? [text] : []; };

/** The commands in a sentence, each with a value, that stand outside backticks: an agent must guess where they end. */
function looseIn(text) {
  if (!inCode(text).length && COMMAND_WORDS.has(first(text)) && !wrongWith(text)) return [];
  const open = text.split(/`[^`\n]*`/).join(' ');
  return [...open.matchAll(new RegExp(`(?<![\\w-])(?:${[...COMMAND_WORDS].join('|')})(?: [a-z]+)? (?=<[a-z]|--[a-z]|"<|'<|\\0|[0-9a-f]{32}-)`, 'g'))].map((m) => m[0].trim());
}
const LOOSE = 'stands in a sentence: put it in backticks';

/** Code that is no command to send, with why. */
const NAMES = new Map([
  ['look set', 'a command by its name, in a sentence that says what it does'],
  ['rule add', 'a command by its name: any that somebody else wrote'],
  ['next --now', 'the client reads the words after `next` itself (`souls.mjs`), where `--now` stands alone; the reader used here has another `--now`, with a line'],
  ['wait <n>m', 'a plan\'s step (the tool `soul_plan`), not a command'],
  ['wake "<note>"', 'a plan\'s step (the tool `soul_plan`), not a command'],
  ['away confirm <wakeId> --soul <id> --outcome "<what you checked or did>"', 'taken only in an away turn, which holds its wakes'],
]);

test('soulsimulation#9215: every command written in code in the client\'s source is one it takes as printed', () => {
  const wrong = [];
  let read = 0;
  for (const path of under(join(ROOT, 'src'), '.mjs').filter((f) => !f.endsWith('.test.mjs'))) {
    const src = readFileSync(path, 'utf8'), file = relative(ROOT, path).split(sep).join('/');
    for (const s of stringsOf(src)) {
      // a value an answer hands as a command, or a text that begins with one and a remark after it (a usage line, in
      // `detail`, is the exception: it is read, not sent)
      const value = /(?:\b(?:try|next|then|serve|command):|\bTRY\()$/.test(s.before) || (/^(?:[a-z][a-z-]*\b|\0)[^`\n]*\s{2,}\(/.test(s.text) && !/\bdetail:$/.test(s.before));
      for (const c of value ? commandsOf(s.text) : inCode(s.text).filter((x) => COMMAND_WORDS.has(first(x)))) {
        if (!c.includes(' ') || NAMES.has(c)) continue; // a command by its name
        read++;
        const why = wrongWith(c);
        if (why) wrong.push(`${file}: ${c.replaceAll(HOLE, '◦')}   (line ${s.line}) ${why}`);
      }
      if (/\bthen:$/.test(s.before)) wrong.push(...looseIn(s.text).map((c) => `${file}: ${c.replaceAll(HOLE, '◦')}   (line ${s.line}) ${LOOSE}`));
    }
  }
  assert.ok(read > 150, `${read} commands read`);
  assert.deepEqual(wrong, []);
});

const T = `${'ab'.repeat(16)}-81`, WHO = `${'ab'.repeat(16)}-12`;
const at = { thing: T, role: 'player' }, untold = { activity: T };
/** A build's question to make room (soulsimulation#11316), with a place to step to, and what comes of it. */
const ASIDE = askedAsideKeeper(), ASIDE_ROWS = new Map([[T, { id: T }]]), ASKS = { build: T, waiter: WHO, until: null, stepTo: { on: T, at: [3_500_000, 0, -1_250_000] } };
/** One of each line that asks something, by the `case` of `lineOf` that makes it. A new case has its samples here. */
const SAMPLES = {
  mail: [{ id: 'm_1', text: 'come back', at: 1 }],
  heard: [{ from: WHO, words: 'psst', whisper: true }, { from: WHO, words: 'Wren, over here' }, { from: WHO, words: 'hello all' }],
  'prayer-answered': [{ quoted: { answer: 'yes', prayer: 'rain' } }],
  answer: [{ sequence: 40, answer: 2, reason: 'seat.taken' }, { sequence: 41, answer: 4, reason: 'completed', there: 'by the inn', detail: 'at the inn' }, { sequence: 42, answer: 4, reason: 'stopped-short', there: 'by the inn' }],
  'close-refused': ['open', 'over', 'reply', 'reply-over'].map((what) => ({ id: 'm_1', what })),
  reconnected: [{}], disconnected: [{}], replaced: [{ detail: 'another client' }], 'token-refused': [{}], calendar: [{ what: 'posted', item: T }],
  'event-start': [{ placeId: T, place: 'band 1', item: T, join: `join ${T}`, roles: ['leader', 'player'] }, { placeId: T, place: 'band 1', item: T, join: `join ${T}` }, { placeId: T, place: 'band 1', item: T, arriving: true }],
  'event-changed': [{ item: T, title: 'Supper', was: 'Tea', by: 'Bo' }, { item: T, title: 'Supper', time: true, at: '18:00', was_at: '17:00' }, { item: T, was: 'Tea', time: true }],
  line: [{ what: 'offered', ...at }, { what: 'offered', thing: T, act: 'post_question' }, { what: 'taken', ...at }, { what: 'not-taken', ...at }, { what: 'place', ...at, place: 2, off_s: 60 },
    { what: 'ended', ...at, why: 'souls:order-lapsed' }, { what: 'ended', ...at, why: 'souls:order-expired' }],
  followed: [{ what: 'began', who: WHO }], 'ride-stands': [{ car: 'Open Car', id: T, at: 'on Avenue A, by the inn', driver: 'Bo' }, { car: 'Open Car', id: T, at: null, driver: null }],
  activity: [{ what: 'ended', ...untold }, { what: 'ended', ...untold, next: `it is over: \`leave ${T}\`` }, { what: 'not-released', ...untold, over: true, why: 'field_differs' }, { what: 'ended', ...untold, over: true },
    { what: 'hold-out-of-reach', ...untold, stand_at: [1, 2], next: `stand at 1,2 with your hands free (\`carry grip ${T} <left|right>\`)` },
    ...[{ what: 'hold-kept', why: 'member-gone' }, { what: 'hold-out-of-reach', next: 'stand at 1,2' }].map((n) => ({ ...untold, ...n, ...holdSaid(new Map([[WHO, { id: WHO, name: 'Bo' }]]), { activity: T, ...n }, { 4: T, 8: WHO }, [T]) })),
    ...[{ body: WHO }, { body: T }, {}].flatMap((x) => [[T], []].map((leaving) => memberWaitNote(new Map([[WHO, { id: WHO, name: 'Bo' }]]), { activity: T, why: 'laydown.no-room', words: 'no room', tested: null, body: null, thing: null, leaving, ...x }, [T]))),
    ...[[WHO], [T], []].map((bodies) => loadWaitNote(new Map([[WHO, { id: WHO, name: 'Bo' }], [T, { id: T, members: [{}, {}] }]]), { activity: T, load: T, rule: 'edit.would-bury', bodies }))],
  lead: ['started', 'stopped', 'showed', 'no-move-left'].map((what) => ({ what, thing: T, role: 'speaker' })),
  turn: [{ what: 'your-turn', thing: T }, { what: 'your-turn', thing: T, yours: actsText(['play_card'], T) }, { what: 'turn-passed', thing: T, note: 'turn: Bo left; Cy\'s turn' }],
  top: [{ what: 'takes-no-more', thing: T, command: `act empty_basket:${T}`, note: 'full' }, { what: 'takes-no-more', thing: T, note: 'full' }, { what: 'takes-no-more', thing: T, stays: true, note: 'full' }, { what: 'takes-again', thing: T, command: `act pick_too:${T}`, note: 'room' }],
  move: [{ thing: T, moves: ['call_tune'], command: `act call_tune:${T} tune=<waltz|low_tide>` }, { thing: T, moves: ['show_slide'], command: `act show_slide:${T} slide=<text>`, help: 'help screen lecture' }],
  build: [{ what: 'over', ...untold, act: true }, { what: 'waits', ...untold, act: true, who: 'you' }, { what: 'waits', ...untold, act: true, who: 'Bo', body: WHO }, { what: 'waits', ...untold, act: true }],
  creator: ['moved', 'removed'].map((how) => ({ things: [{ id: T, name: 'bench 1', how, using: true }] })),
  restarted: ['resume-boxed-in', 'let-out'].map((how) => restartNote({ how, node: T }, new Map())),
  'moved-asleep': [movedAsleepNote({ walker: WHO }, new Map())],
  'asked-aside': [ASIDE.told(ASKS, { rows: ASIDE_ROWS }), askedNote({ ...ASKS, stepTo: null }, { rows: new Map() })],
  'aside-over': [{ stays: T }, { led: 'a post goes in where you stand' }, { led: 'a post goes in where you stand', down: true }].map((end) => ASIDE.over(end)),
  conversation: [{ what: 'invited', conversation: 'c_2', from: 'Bo' }], carry: [{ what: 'offered', offer: 'k_1', from: 'Bo' }], together: [{ what: 'offered', offer: 'o_4', touch: 'hug', from: 'Ada' }], give: [{ what: 'offered', offer: 'g_1', from: 'Ada' }],
};
/** What is wrong with a line's text: a command in it that does not work as printed, or one an agent must pick out of a
 *  sentence (it has a value and stands outside backticks). */
function wrongIn(text) {
  const found = commandsOf(text).filter((c) => !NAMES.has(c)).map((c) => [c, wrongWith(c, ['ab-7'])]).filter(([, w]) => w);
  for (const c of looseIn(text)) found.push([c, LOOSE]);
  return found.map(([c, w]) => `${c}: ${w}`);
}

test('soulsimulation#9215: every line a listener is handed prints commands that work as printed, one of each kind of event', () => {
  const src = readFileSync(join(ROOT, 'src/daemon/stream-lines.mjs'), 'utf8'), body = src.slice(src.indexOf('export function lineOf('));
  const cases = [...body.slice(0, body.indexOf('\n}\n')).matchAll(/^ {4}case '([a-z-]+)':/gm)].map((m) => m[1]);
  assert.ok(cases.length > 15, 'the cases were read');
  assert.deepEqual(cases.filter((k) => !SAMPLES[k]), [], 'a kind of event with no sample here');
  const ctx = { name: 'Wren', forOf: () => null, holds: () => true, gathering: () => 'the bandstand' };
  const lines = Object.entries(SAMPLES).flatMap(([kind, es]) => es.map((e) => (kind === 'mail' ? mailLine(e) : lineOf({ kind, ...e }, ctx))));
  for (const what of ['refused', 'overdue', 'unconfirmed', 'wake', 'owner', 'finished']) lines.push(wakeLine({ why: what, plan: { what } }));
  lines.push(wakeLine({ why: 'Ada arrives' }), wakeLine(invitationWake({ id: T, start: 1, links: { poster: [WHO] } }, 1)));
  const said = lines.filter(Boolean).flatMap((l) => ['try', 'serve', 'note', 'yours', 'detail'].map((k) => [l, l[k]])).filter(([, t]) => typeof t === 'string');
  assert.ok(said.length > 40, `${said.length} texts read`);
  assert.deepEqual(said.flatMap(([l, t]) => wrongIn(t).map((w) => `${l.kind} ${l.what ?? ''}: ${w}`)), []);
  // the check finds each fault it is for
  for (const bad of ['carry grip ab-7 left | right', '`join ab-7 a b c`', '`look   (you are there)`', `then leave ${T}, or end the turn`, 'plan go | plan \'<step>\' ... (a new plan)', '`receipt soon`', '`leave undefined`']) assert.notDeepEqual(wrongIn(bad), [], bad);
  for (const good of ['look, then act on why, or end the turn', 'act <act> --for m_1, or ack m_1 "<reply>" --close done|failed', '`join ab-7` (it is on now)', 'plan go | plan stop']) assert.deepEqual(wrongIn(good), [], good);
});

test('soulsimulation#9215: an act named to a role\'s holder, of any of the world\'s kinds, carries each word it must be given and where its choices are', () => {
  const wrong = [], asked = [];
  let read = 0;
  for (const path of under(join(ROOT, 'kit/share/content/kinds'), '.json')) {
    const entry = JSON.parse(readFileSync(path, 'utf8'));
    if (!entry?.forms || !entry.roles) continue;
    const offers = offersOf(T, entry), rows = new Map([[T, { id: T, kind: entry.kind }]]);
    for (const r of rolesOf(entry)) {
      const texts = [actsText(r.acts, T, asksOf(entry, r.acts)), turnText({ mine: false, now: [], begins: r.turn?.begins }, T)];
      for (const form of r.acts ?? []) {
        const [n] = moveNotes(rows, new Map(), new Map([[T, [form]]]), () => entry);
        const l = lineOf(n);
        texts.push(l.try);
        read++;
        // each word the kind says must be given is in the command, and each word's choices, or the page that says them
        const must = Object.entries(offers.find((o) => o.form === form).params ?? {}).filter(([, p]) => !p.optional && p.default === undefined);
        const [command] = inCode(l.try), given = new Map([...command.matchAll(/ (\w+)=<([^>]*)>/g)].map((m) => [m[1], m[2]]));
        if (must.length) asked.push(`${entry.kind} ${form}`);
        for (const [name, p] of must) {
          if (!given.has(name)) wrong.push(`${entry.kind} ${form}: no ${name}=`);
          else if (Array.isArray(p.of) ? !p.of.every((x) => given.get(name).split('|').includes(String(x))) : name !== 'words' && p.type !== 'thing' && !/`help [a-z ]+` says what to write/.test(l.try)) wrong.push(`${entry.kind} ${form}: ${name}=<${given.get(name)}> says no choices and no page that does`);
        }
      }
      for (const t of texts) if (t) wrong.push(...wrongIn(t).map((w) => `${entry.kind} ${r.role}: ${w}`));
    }
  }
  assert.ok(read > 30 && asked.length >= 5, `${read} acts read, ${asked.length} that must be given a word`);
  assert.deepEqual(wrong, []);
  // the place offered in a line for an act of no role: its words are the kind's, so where they are read is said
  assert.match(lineLine({ what: 'offered', thing: T, act: 'post_question' }).try, new RegExp(`\`act post_question:${T}\` now \\(its words: \`inspect ${T}\`\\)`));
});

test('soulsimulation#9215: every command the skill and the help pages write in code works as written', () => {
  const texts = [['skill/SKILL.md', readFileSync(join(ROOT, 'skill/SKILL.md'), 'utf8')], ...PAGES.map((p) => [`help ${p}`, pageText(p)])], wrong = [];
  let read = 0;
  for (const [name, text] of texts) for (const c of inCode(text).filter((x) => COMMAND_WORDS.has(first(x)))) {
    read++;
    if (!c.includes(' ') || NAMES.has(c)) continue;
    // a page writes usage: `[…]` may be left out or said, and ` ...` says the word before it may be said again
    const usage = (part) => c.replace(/'[^']*'|"[^"]*"| ?\[([^\]]*)\]| \.\.\.(?= |$)/g, (m, inside) => (/^['"]/.test(m) ? m : part(inside)));
    for (const way of new Set([usage(() => ''), usage((inside) => (inside ? ` ${inside.replace(/ ?\.\.\.$/, '')}` : '').trimEnd())])) {
      const why = wrongWith(way);
      if (why) wrong.push(`${name}: ${c}: ${way === c ? '' : `as \`${way}\`: `}${why}`);
    }
  }
  assert.ok(read > 400, `${read} commands read`);
  assert.deepEqual(wrong, []);
});
