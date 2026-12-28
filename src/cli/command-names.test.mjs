// Place and Soul names in suggested commands are quoted: one name with every sign through each command that carries one,
// and plain names, which read as they did.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { TEST_HOME } from '../../test/home.mjs';
import { workLines } from '../carry/carry.mjs';
import { bind, soulNamed } from '../daemon/intents.mjs';
import { crewTry } from '../daemon/refusal.mjs';
import { resolved } from '../find/resolve.mjs';
import { onElsewhere } from '../together/gathering.mjs';
import { gatheringStep, presentAt, talkersAt, talkText } from '../together/join.mjs';
import { tryEach } from '../home/acting.mjs';
import { commandName, commandPath, commandWord, nameArg, nameCalled, nameWords, quotedWords, typedWord } from './command-names.mjs';

const id = (n) => `${'0'.repeat(31)}1-${n}`, ODD = 'Bo "x" $(a) $HOME `b`; c & d | e > f % g ! \\ h\nnext \'i';
/** `command` is plain words and quoted text and nothing else; `<words>` is what the agent fills in. */
const plain = (command) => { assert.match(command.replaceAll('<words>', 'words'), /^(?:[\p{L}\p{N}:._ -]|"[\p{L}\p{M}\p{N} .,'()-]*")+$/u); return command; };
const inCode = (text) => /`([^`\n]*)`$/.exec(text)[1];

test('a name in a command: a plain one as it is, quoted where it is more than one word, any other by its id', () => {
  assert.deepEqual(['Ada', 'Ada-2', 'Café', '東京', 'Old Tom', 'Joe\'s', 'Ada, Bo'].map((n) => nameArg(n, id(4))), ['Ada', 'Ada-2', 'Café', '東京', '"Old Tom"', '"Joe\'s"', '"Ada, Bo"']);
  for (const n of [ODD, 'A&B', '$HOME', '`b`', 'a"b', 'two\nlines', ' Ada', '--soul', '', null, undefined]) assert.equal(nameArg(n, id(4)), id(4), String(n));
  assert.equal(nameArg(ODD), null, 'no id: no word for it');
  // the words and the id together, and back
  assert.match(nameWords(ODD, id(4)), /^Bo x a HOME b c d e f g h next 'i \(\S+\)$/);
  assert.deepEqual([nameArg(nameWords(ODD, id(4))), nameCalled(nameWords(ODD, id(4))), nameArg(nameWords('Ada', id(4)))], [id(4), 'Bo x a HOME b c d e f g h next \'i', 'Ada']);
  assert.equal(quotedWords('5 $ "now" `x` \\', { platform: 'linux' }), '"5 \\$ \\"now\\" \\`x\\` \\\\"');
});

test('a command printed again keeps its flags; a name that looks like one is still a word', () => {
  const said = ['look', '--fresh', '--at=-3,4', '--title=the old mill', 'Rosa Lee', '-- well', '--a=--b', '--', '--$(two) x'];
  assert.deepEqual(said.map((w) => typedWord(w, { platform: 'linux' })), ['look', '--fresh', '--at=-3,4', '--title="the old mill"', '"Rosa Lee"', '"-- well"', '--a=--b', '--', "'--$(two) x'"]);
  assert.deepEqual(said.map((w) => typedWord(w, { platform: 'win32' })), ['look', '--fresh', '--at="-3,4"', '--title="the old mill"', '"Rosa Lee"', '"-- well"', '--a=--b', '--', '"<it, as it is written>"']);
  assert.equal(commandWord('--fresh'), 'fresh');
  // the names in front of it stay words, whatever signs they begin with or hold
  const names = ['Juniper', '--drop', 'one & $(two)', "Rosa's `x`"];
  assert.deepEqual(tryEach(names, ['look', '--fresh']), names.map((n) => `${commandWord(n)} look --fresh`));
  if (process.platform !== 'win32') assert.deepEqual(tryEach(names.slice(1), ['look', '--in=a;b']), ["drop look --in='a;b'", "'one & $(two)' look --in='a;b'", "'Rosa'\\''s `x`' look --in='a;b'"]);
});

test('quoting on Windows: cmd and PowerShell each hand a program the word that was printed', { skip: process.platform !== 'win32' && 'Windows only' }, () => {
  const GAP = '<it, as it is written>', file = join(TEST_HOME, 'said words.mjs');
  writeFileSync(file, 'console.log(JSON.stringify(process.argv.slice(2)));\n');
  const words = ['Fern', 'Rosa Lee', "Rosa's house", 'one & two', 'one|two>three', 'one;two (three)', 'one,two', '@one', 'one^two', 'C:\\one two\\'];
  const gaps = ['one $two', 'one`two', 'one"two', 'one %two% three', 'one\u201dtwo'];
  const line = [commandPath(file), ...words.map((w) => commandWord(w)), ...gaps.map((w) => commandWord(w)), commandWord('--one two'), commandName('Fern'), commandPath('C:\\one two\\three'), quotedWords('one & "two"'), quotedWords('one & two')].join(' ');
  const said = [...words, ...gaps.map(() => GAP), 'one two', 'Fern', 'C:/one two/three', GAP, 'one & two'];
  const cmd = execFileSync('cmd.exe', ['/d', '/s', '/c', `"node ${line}"`], { encoding: 'utf8', windowsVerbatimArguments: true });
  assert.deepEqual(JSON.parse(cmd), said, 'cmd');
  const shell = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(`node ${line}`, 'utf16le').toString('base64')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  assert.deepEqual(JSON.parse(shell), said, 'PowerShell');
});

test('find: talking with a Soul it found', () => {
  const acts = (name) => resolved({ found: [{ id: id(4), name, soul: 's4', kind: 'souls:body' }] }, { rows: new Map([[id(4), { id: id(4), name }]]) }).found[0].acts;
  assert.deepEqual(acts(ODD).map(plain), [`act walk:${id(4)}`, `converse start ${id(4)} "<words>"`, `say --to ${id(4)} "<words>"`]);
  assert.deepEqual(acts('Old Tom').slice(1), ['converse start "Old Tom" "<words>"', 'say --to "Old Tom" "<words>"']);
});

test('who needs help: the offer to accept, and whom to ask', () => {
  const lines = (name) => workLines({ rows: new Map([[id(30), { id: id(30), members: [{ body: id(20), role: 'x:front' }] }], [id(31), { id: id(31), members: [{ body: id(21), role: 'x:front' }] }]]),
    crews: [{ id: id(30) }, { id: id(31) }], mine: [id(6)], offers: [{ crew: id(30), from: id(20) }], nameOf: () => name, metres: () => 5, needs: () => null })
    .map((l) => /(?:carry accept|say --to).*$/.exec(l)[0]);
  assert.deepEqual(lines(ODD).map(plain), [`carry accept ${id(30)}`, `say --to ${id(21)} "I can help"`]);
  assert.deepEqual(lines('Ada'), ['carry accept Ada', 'say --to Ada "I can help"']);
});

test('a crew\'s member told where to stand', () => {
  const rows = (name) => new Map([[id(92), { id: id(92), members: [{ body: id(2), role: 'x:front' }, { body: id(4), role: 'x:back' }] }], [id(4), { id: id(4), name }]]);
  const said = (name) => crewTry({ verbs: ['part:unseat'], target: id(92), answers: [{ detail: `${name} (${id(4)}) stands 2209 mm from where it waits; next: stand at (5114, -7328) mm` }] }, { rows: rows(name), mine: [id(2)] }).command;
  assert.equal(plain(said(ODD).replace('5.114,-7.328:', 'there')), `say --to ${id(4)} "Please walk there your place is there"`);
  assert.equal(said('Old Tom'), 'say --to "Old Tom" "Please walk 5.114,-7.328: your place is there"');
});

test('a gathering on now: the way there', () => {
  const entry = { links: { host: { n: 1, from: 'body', most: 1 } }, roles: { host: { need: 'required', places: { in: 'this', slots: ['s'] } } },
    forms: { be_host: { who: 'anyone', effects: [{ change: 'link', link: 'host', from: 'actor' }] }, stop: { who: { link: 'host' }, effects: [{ change: 'unlink', link: 'host', from: 'actor' }] } } };
  const way = (name) => inCode(onElsewhere(new Map([[id(7), { id: id(7), name, titled: true, kind: 'w:fete', linked: {} }]]), { mine: ['me'], metres: () => 90, entryOf: () => entry, on: new Set([id(7)]) })[0]);
  assert.equal(plain(way(ODD)), `act walk:${id(7)}`);
  assert.deepEqual(['Garden fete', 'Joe\'s fete', 'Garden fete --late'].map(way), ['find Garden fete', 'find "Joe\'s fete"', 'find "Garden fete --late"']);
});

test('at a gathering: who is there to talk with, and the greeting', () => {
  const rows = new Map([[id(4), { id: id(4), soul: 's4' }], [id(5), { id: id(5), soul: 's5' }]]), roles = [{ held: [id(4)] }], o = { mine: ['me'], nameOf: () => ODD };
  const held = talkersAt(rows, roles, o), by = presentAt(rows, id(9), roles, { ...o, at: () => ({ pos: [0, 0, 0] }) });
  assert.deepEqual([held, by], [[nameWords(ODD, id(4))], [nameWords(ODD, id(5))]]);
  assert.equal(plain(inCode(talkText(held))), `converse start ${id(4)} "<words>"`);
  assert.equal(plain(gatheringStep({ talk: by, me: 'Cy' }).command), `say --to ${id(5)} "Hello Bo x a HOME b c d e f g h next 'i, I'm Cy"`);
  assert.equal(plain(gatheringStep({ talk: held, me: ODD }).command).includes('I\'m Bo x a'), true);
  assert.deepEqual([inCode(talkText(['Old Tom', 'Ivy'])), gatheringStep({ talk: ['Ivy'], me: 'Cy' }).command], ['converse start "Old Tom" "<words>"', 'say --to Ivy "Hello Ivy, I\'m Cy"']);
});

test('a Soul the copy does not hold: the search for it', () => {
  bind({ ME: id(1), copy: { roots: () => '{}', record: () => undefined } });
  const search = (w) => /in the copy: (.*); usage$/.exec(soulNamed(w, 'x', 'usage').detail.replace(/\n/g, ' '))[1];
  assert.equal(search('Ivy'), 'find "Ivy" or look');
  assert.equal(plain(/find .*(?= or look)/.exec(search(ODD))[0]), 'find "Bo x a HOME b c d e f g h next \'i"');
  assert.equal(search('$`"'), 'look');
});
