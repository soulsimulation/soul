// E203 (#5425): souls-god's help gives each construction part's footprint as it rests (a frame lies flat, its top
// along +x; a beam, a 2x4 and a sheet as drawn) and a row that clears it. Each footprint is the part's entry's bounds
// as it rests, and four placed by that row (`place --row 4 --gap g`, the spots opsOf sends) or that grid (`--grid 2x2
// --gap gx,gz`) do not overlap.

import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { validateEntry } from '../../tools/entry/format.mjs';
import { creatorPageText, ENTRY_FORMAT, FIX, opsOf, UNDO_FIX, withFix } from './souls-god.mjs';
import { withoutNotes } from './define-place.mjs';

const HERE = new URL('.', import.meta.url);
const KINDS = new URL('../../kit/share/content/kinds/construction/', HERE);
const PARTS = ['mars:rack_upright', 'mars:rack_upright_12ft', 'mars:deck_beam', 'mars:two_by_four', 'mars:plywood_sheet'];

test('the help gives a row and a grid for each construction part that lay four side by side, as each rests', () => {
  const help = readFileSync(new URL('souls-god.mjs', HERE), 'utf8').split('\n').filter((l) => l.startsWith('//'));
  for (const kind of PARTS) {
    const line = help.find((l) => l.includes(` ${kind} `));
    assert.ok(line, `a help line for ${kind}`);
    const m = /lies along (x|z), ([\d.]+) by ([\d.]+) m\s+--row 4( --along z)? --gap ([\d.]+) \| --grid 2x2 --gap ([\d.]+,[\d.]+)$/.exec(line);
    assert.ok(m, `${kind}: footprint, row and grid in the help: ${line}`);
    const [, along, sx, sz, alongZ, gap, grid] = m;
    // As it rests: a kind raised about its foot (a frame) lies with its height along x and its width along z.
    const e = JSON.parse(readFileSync(new URL(`${kind.slice(5)}.json`, KINDS), 'utf8'));
    const [w, h, d] = e.geometry.bounds_mm;
    const raised = e.points?.foot?.at_mm?.every((v) => v === 0) && h >= w && h >= d;
    const [x, z] = raised ? [h, w] : [w, d];
    assert.deepEqual([Number(sx), Number(sz)], [x, z].map((v) => Math.round(v / 10) / 100), `${kind}: its footprint as it rests`);
    assert.equal(along, x >= z ? 'x' : 'z', `${kind}: lies along its longer side`);
    const box = ([px, , pz]) => [px - x / 2, px + x / 2, pz - z / 2, pz + z / 2];
    for (const [how, words] of [['row', ['--row', '4', '--gap', gap, ...(alongZ ? ['--along', 'z'] : [])]], ['grid', ['--grid', '2x2', '--gap', grid]]]) {
      const spots = opsOf('place', [kind, '--in', 'g', '--at', '0,0,0', ...words]).map((o) => o.at);
      assert.equal(spots.length, 4);
      for (let i = 0; i < 4; i++)
        for (let j = i + 1; j < 4; j++) {
          const [a, b] = [box(spots[i]), box(spots[j])];
          assert.ok(!(a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3]), `${kind}: ${how} ${i + 1} and ${j + 1} overlap: ${words.join(' ')}`);
        }
    }
  }
});

test('#10090: `help acts` holds a whole record to copy, and it and the refusal give the address of the format', () => {
  const page = creatorPageText('acts'), record = JSON.parse(withoutNotes(/```json\n([\s\S]*?)```/.exec(page)[1]));
  assert.deepEqual([record.format, Object.keys(record.forms)], ['souls-entry/1', ['sit', 'weave', 'rest']]);
  assert.deepEqual(validateEntry(record), [], 'what the page writes out is a record as it stands');
  // what the page says to leave out can be: a bench with its seat alone, and a statue
  const { state: _s, looks: { table: _t, ...looks }, ...rest } = record, { sit } = record.forms;
  const bench = { ...rest, looks, forms: { sit } }, { points: _p, slots: _l, forms: _f, ...statue } = bench;
  for (const plain of [bench, statue]) assert.deepEqual(validateEntry(plain), [], Object.keys(plain).join(' '));
  const mill = JSON.parse(`{${/`("unit": "count", "default": \{[^`]*)`/.exec(page)[1]}}`);
  assert.deepEqual(validateEntry({ ...record, state: { ...record.state, mill: { n: 30, type: 'timed', audience: { rule: 'everyone' }, ...mill } } }), [], 'and its field that always moves');
  for (const text of [page, FIX['kind.invalid']]) assert.ok(text.includes(ENTRY_FORMAT), text);
  assert.ok(!FIX['kind.invalid'].includes('content/kinds'), 'a folder a creator does not have');
  for (const [topic, most] of [['acts', 9000], ['kinds', 2500]]) assert.ok(Buffer.byteLength(creatorPageText(topic)) <= most, topic);
});

test('soulsimulation/soulsimulation#11484: every record of `help own-things` is one as it stands', () => {
  const records = [...creatorPageText('own-things').matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(withoutNotes(m[1])));
  assert.deepEqual(records.map((r) => r.kind), ['mine:fan', 'mine:lookout', 'mine:stand']);
  for (const r of records) assert.deepEqual(validateEntry(r), [], r.kind);
  assert.ok(creatorPageText('acts').includes('`help own-things`'));
});

test('soulsimulation/soulsimulation#11831: the records of `help gates`, `shuts`, `by-itself` and `chance` are records as they stand', () => {
  for (const [page, kinds] of [['gates', ['mine:gate']], ['shuts', ['mine:portcullis']], ['by-itself', ['mine:lamp']], ['chance', ['mine:well']]]) {
    const records = [...creatorPageText(page).matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]));
    assert.deepEqual(records.map((r) => r.kind), kinds);
    for (const r of records) assert.deepEqual(validateEntry(r), [], r.kind);
    assert.ok(creatorPageText('acts').includes(`\`help ${page}\``));
  }
  assert.doesNotMatch(creatorPageText('acts'), /nobody can be kept out|Nothing is drawn by chance/);
});

test('soulsimulation/soulsimulation#11831: `help number` gives the face that shows a count, whole', () => {
  const page = creatorPageText('number'), faces = JSON.parse(`{${/`("faces": \[[^`]*\])`/.exec(page)[1]}}`).faces, lamp = JSON.parse(/```json\n([\s\S]*?)```/.exec(page)[1]);
  const row = faces[0].shows.board.rows[0], counts = (type) => ({ ...lamp, state: { ...lamp.state, [row.field]: { n: 30, type, ...(type === 'int' ? { unit: 'count', min: 0, max: 1000 } : {}), default: type === 'int' ? 0 : false, audience: { rule: 'everyone' } } },
    looks: { ...lamp.looks, shape: { ...lamp.looks.shape, faces } }, text: { ...lamp.text, [faces[0].shows.board.idle]: 'Tally', [row.says]: 'Struck' } });
  assert.deepEqual(validateEntry(counts('int')), []);
  assert.notDeepEqual(validateEntry(counts('bool')), [], 'the check reads the board');
});

test('soulsimulation/soulsimulation#10439: what a refused undo is told to do is something an undo can do, and does not lead back to it', () => {
  for (const code of ['edit.would-bury', 'edit.would-cut-off', 'edit.in-use', 'edit.terrain-under-soul']) {
    const no = { ok: false, code, detail: 'held' };
    assert.match(withFix(no).fix, /--when-clear/, `${code}: an edit can wait`);
    assert.equal(withFix(no, { undo: true }).fix, UNDO_FIX[code]);
    assert.doesNotMatch(UNDO_FIX[code], /--when-clear/, `${code}: an undo cannot`);
  }
  // what the table has only for edits, an undo gets all the same; an undo that was done gets nothing
  assert.equal(withFix({ ok: false, code: 'undo.conflict' }, { undo: true }).fix, FIX['undo.conflict']);
  // a world of before says it of any change since, a lamp a Soul lit as well: another place alone would be no way on
  // (a tick without room for it refuses it once: again comes first); true of a world that puts a thing beside its place and
  // of one that does not yet
  assert.match(FIX['undo.conflict'], /Send it again; if it is refused as before, .*change by hand what should be otherwise\. .* may go to another place beside it, and the answer says so$/);
  // the change itself, not a way opened first: that would be the newest edit, and the next undo takes it back
  assert.match(UNDO_FIX['edit.would-cut-off'], /make the change itself by hand, so that a way out stays$/);
  assert.deepEqual(withFix({ ok: true, undone: true }, { undo: true }), { ok: true, undone: true });
  assert.match(FIX['undo.not-the-build'], /by hand; else undo/, 'to keep the newer edit comes first');
});

test('undo --list, undo --edit <n>, redo --edit <n>: the words, and what is no number', async () => {
  const { requestOf } = await import('./souls-god.mjs'), req = (...words) => requestOf(words).req;
  assert.deepEqual([req('undo'), req('redo'), req('undo', '--build', 'hut')], [{ op: 'undo' }, { op: 'redo' }, { op: 'undo', build: 'hut' }]);
  assert.deepEqual([req('undo', '--list'), req('undo', '--list', '5'), req('undo', '--edit', '412'), req('redo', '--edit', '0')], [{ op: 'kept', told: 20 }, { op: 'kept', told: 5 }, { op: 'undo', of: '412' }, { op: 'redo', of: '0' }]);
  for (const bad of [['undo', '--edit', 'x'], ['undo', '--edit'], ['undo', '--edit', '4', '--build', 'hut'], ['undo', '--list', '0'], ['undo', '--list', '5', '6'], ['undo', '412'], ['redo', '--build', 'hut'], ['redo', 'x']]) assert.throws(() => requestOf(bad), { code: 'usage' }, bad.join(' '));
});
