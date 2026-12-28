// A creator's refusal leads on: what `help`, `define` and the edits say to do next is a thing that can be done
// (soulsimulation/soulsimulation#11484). Refusals taken from the run through the whole guide of 28 Dec 2026.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { leads, noPage, notJson } from './leads.mjs';
import { FIX, creatorPageText, ownerValue, withFix } from './souls-god.mjs';
import { parseLook } from './space.mjs';

const dir = mkdtempSync(join(tmpdir(), 'leads-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const ID = `${'0a'.repeat(16)}-68`;
/** `god <words>` as an agent runs it, in a folder with no home: its last line. */
const god = (...words) => JSON.parse(spawnSync(process.execPath, [fileURLToPath(new URL('./souls-god.mjs', import.meta.url)), ...words], { cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: dir } }).stdout.trim().split('\n').at(-1));

test('a word help has no page for: the page that is nearly it, else those that use it; each opens', () => {
  assert.equal(god('help', 'act').detail, 'no page "act": `help acts` is the nearest');
  for (const word of ['house', 'colour', 'picture']) {
    const said = god('help', word).detail, pages = [...said.matchAll(/`help ([a-z-]+)`/g)].map((m) => m[1]);
    assert.ok(pages.length, said);
    for (const p of pages) { const r = spawnSync(process.execPath, [fileURLToPath(new URL('./souls-god.mjs', import.meta.url)), 'help', p], { encoding: 'utf8', env: { PATH: process.env.PATH, HOME: dir } }); assert.equal(r.status, 0, p); assert.match(r.stdout, new RegExp(word.replace(/s$/, ''), 'i')); }
  }
  // a command of the Soul's own program: the page that teaches it, printed; a verb of `god` keeps its forms
  const page = (word) => spawnSync(process.execPath, [fileURLToPath(new URL('./souls-god.mjs', import.meta.url)), 'help', word], { encoding: 'utf8', env: { PATH: process.env.PATH, HOME: dir } }).stdout;
  assert.match(page('recordings'), /^`recordings` is a command of the Soul's own program, not of `god`\. This page, `help pictures`, teaches it\.\n\n# help pictures/);
  assert.match(page('undo'), /^god undo /);
  assert.equal(noPage('zzyzx', [['acts', 'a loom']]), 'no page "zzyzx", and none uses that word');
  assert.equal(noPage('(', [['acts', 'a (loom)']]), 'no page "("');
  assert.equal(god('help', 'act').topics.length > 10, true, 'and all the pages, as before');
});

test('a file or a list that is not JSON: the line and the sign where it breaks, and no word about a record\'s sections', () => {
  const file = join(dir, 'loom.json');
  writeFileSync(file, '{\n  "format": "souls-entry/1",\n  "kind": "mine:loom",,\n}');
  const a = god('define', file);
  assert.deepEqual([a.code, a.detail], ['kind.invalid', `${file} is not JSON: line 3, sign 23`]);
  assert.match(a.fix, /^mend it there/); assert.doesNotMatch(a.fix, /souls-entry/);
  writeFileSync(file, '{"format": "souls-entry/1", "geometry": {');
  assert.match(god('define', file).detail, /is not JSON: it ends before it is whole$/);
  writeFileSync(file, '{"format": "souls-entry/1", "looks": , "geometry": {}}');
  assert.match(god('define', file).detail, /is not JSON: (line 1, sign 38|Unexpected token ',', .*"looks": , )/, 'where the reader names no spot, the words round it');
  assert.equal(notJson('{"a"', '{"a"', new SyntaxError('Unexpected end of JSON input')).detail, 'the record is not JSON: it ends before it is whole');
  writeFileSync(file, '// a loom\r\n// of mine\n  // wide\n{\n  "format": "souls-entry/1",\n  "kind": "mine:loom",,\n}');
  assert.match(god('define', file).detail, /is not JSON: line 6, sign 23$/, 'its `//` lines are counted');
  const b = god('batch', '[{"op":"remove" "node":"1"}]');
  assert.match(b.detail, /^batch takes a JSON list of operations: the list is not JSON: line 1, sign 17$/); assert.match(b.fix, /^mend it there/);
});

test('an id that is gone, and a name typed for one: `god search`, which lists things; never `find`, which lists kinds', () => {
  for (const code of ['edit.node-missing', 'relation-unknown', 'select.id-unknown']) { assert.match(FIX[code], /god search <its name or kind>/); assert.doesNotMatch(FIX[code], /`find`|describe again/); }
  const said = (detail) => withFix({ ok: false, code: 'edit.batch', detail }).fix;
  assert.match(said('old bench is not an id'), /god search "old bench"` gives that of a thing here by its name$/);
  assert.match(said('undefined is not an id'), /god search <its name>` gives it$/);
  assert.match(said('68 is not an id'), /god search <its name>` gives it$/);
  assert.equal(said('op 2 has no "in"'), FIX['edit.batch'], 'any other says what it said');
  // the word typed is in the command said; an id that is gone keeps the general line
  const missing = (detail) => withFix({ ok: false, code: 'edit.node-missing', detail }).fix;
  assert.match(missing('bank-bench is not in the copy'), /god search "bank-bench"` gives the ids of the things here by that name or kind$/);
  assert.match(missing('old bench is not in the copy. Nothing was made'), /god search "old bench"`/);
  assert.match(missing('mine:chair is not a thing in the copy; describe lists them'), /god search "?mine:chair"?`/);
  assert.match(missing('bed is not in the copy'), /god search "?bed"?`/, 'a word of a to f alone is a word');
  for (const gone of [ID, `s_${'a1'.repeat(16)}-1`, `c_${'ab'.repeat(16)}-4`, '68', 'undefined', 'x'.repeat(200)]) assert.equal(missing(`${gone} is not in the copy`), FIX['edit.node-missing'], gone);
});

test('a section only the library has: which to take out, and `make`; a building\'s words stay their own', () => {
  const said = (key) => withFix({ ok: false, code: 'kind.invalid', detail: `a creator's kind has no ${key} section` }).fix;
  assert.match(said('areas'), /^take `areas` out of the record\. .*god make --name mine:<name> --like <its kind>`/);
  for (const key of ['stock', 'closed', 'ride']) assert.match(said(key), /^take /);
  // a section mistyped is not thrown away, and one like none leads to where all are listed
  for (const [key, as] of [['geomtry', 'geometry'], ['slot', 'slots'], ['look', 'looks'], ['Forms', 'forms']]) { assert.match(said(key), new RegExp(`^is \`${key}\` its \`${as}\`\\? `)); assert.doesNotMatch(said(key), /take|make/); }
  for (const key of ['price', 'x', 'building', 'vehicle']) assert.equal(said(key), FIX['kind.invalid'], key); assert.equal(leads({ ok: true }, 'x'), null);
});

test('a Soul\'s id as `status` prints it, with s_ before it, is that Soul', () => {
  assert.equal(ownerValue(`s_${ID}`), ID); assert.equal(ownerValue(`soul:${ID}`), ID);
  assert.throws(() => ownerValue('s_68'), { code: 'usage' });
});

test('looking with a Soul\'s eyes from a spot, and `trace` of a thing: both say the command that does each', () => {
  assert.throws(() => parseLook(['10,20', '--eyes']), (e) => e.code === 'usage' && /look <Soul's name> --eyes\. The spot itself: look 10,20$/.test(e.message));
  assert.match(god('trace', ID).detail, new RegExp(`history --thing ${ID}$`));
  assert.doesNotMatch(god('trace', '900').detail, /history/);
});

test('a welcome or its visitors in a world at home, which has neither: what does it there', () => {
  assert.match(withFix({ ok: false, code: 'no-worlds' }).fix, /one run at home has none\. There `customs` .* `who`/);
});

test('history a world does not name yet: the whole command that asks for it', () => {
  assert.match(withFix({ ok: false, code: 'no-history', detail: 'x' }).fix, /^`\S.* doctor --fix`/);
  assert.ok(creatorPageText('acts'));
});
