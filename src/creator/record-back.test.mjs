// The record of a kind of one's own, back from the world (record-back.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { recordBack } from './record-back.mjs';

const H = (c) => `1220${c.repeat(64)}`, S = 'ab'.repeat(16), OLD = `mine:chair@${H('b')}`, NEW = `mine:chair@${H('a')}`, OTHER = `yours:chair@${H('c')}`;
const record = (kind, size) => ({ format: 'souls-entry/1', kind, geometry: { bounds_mm: [size, 900, 500] } });
/** A world with two revisions of a chair, the newest last (its hash sorts first), one thing of each and a bench of the library. */
function world(rows = [[OLD, record('mine:chair', 400)], [NEW, record('mine:chair', 600)]]) {
  const kinds = rows.map(([full, r], k) => ({ id: `${S}-${5 + k}`, full, hex: Buffer.from(JSON.stringify(r)).toString('hex') }));
  const nodes = [{ id: `${S}-0`, kind: 'souls:place', parent: null }, ...kinds.map((k) => ({ id: k.id, kind: 'souls:kind', parent: `${S}-0` })),
    { id: `${S}-20`, kind: 'mine:chair', revision: 'mine:chair@bbbbbbbb', newer: 'mine:chair@aaaaaaaa', parent: `${S}-0` }, { id: `${S}-21`, kind: 'eden:bench', parent: `${S}-0` }];
  const asked = [];
  return { asked, ask: async (r) => {
    asked.push(r.op);
    if (r.op === 'describe') return { ok: true, nodes, kinds: { ...Object.fromEntries(kinds.map((k) => [k.full, {}])), [`eden:bench@${H('9')}`]: {} } };
    const k = kinds.find((x) => x.id === r.node);
    return { ok: true, fields: { 1: k.full, 2: k.hex } };
  } };
}
const homeFor = (t) => { const home = mkdtempSync(join(tmpdir(), 'souls-record-')); t.after(() => rmSync(home, { recursive: true, force: true })); return home; };
const kept = (home, name) => JSON.parse(readFileSync(join(home, 'kinds-own', name), 'utf8'));

test('a kind by its name: the newest record as a file to change; asked again, the file stays', async (t) => {
  const home = homeFor(t), w = world(), a = await recordBack('mine:chair', { home, ask: w.ask });
  assert.deepEqual([a.ok, a.kind, a.revision, a.saved, a.beside], [true, 'mine:chair', 'mine:chair@aaaaaaaa', 'kinds-own/mine.chair.json', undefined], JSON.stringify(a));
  assert.deepEqual(kept(home, 'mine.chair.json'), record('mine:chair', 600));
  assert.deepEqual([...new Set(w.asked)], ['describe', 'fields'], 'the world is only read');
  const b = await recordBack('chair', { home, ask: w.ask });
  assert.deepEqual([b.ok, b.saved, b.already !== undefined], [true, 'kinds-own/mine.chair.json', true]);
});

test('a thing, or a revision, means the record that one has', async (t) => {
  const home = homeFor(t), { ask } = world();
  assert.equal((await recordBack(`${S}-20`, { home, ask })).revision, 'mine:chair@bbbbbbbb');
  assert.deepEqual(kept(home, 'mine.chair.json'), record('mine:chair', 400));
  assert.equal((await recordBack(`${S}-6`, { home: homeFor(t), ask })).revision, 'mine:chair@aaaaaaaa', 'the definition itself, by its id');
  // the newest now goes beside the file that is there, and asked again it stays
  for (const already of [undefined, 'that file holds this very record']) {
    const a = await recordBack('mine:chair@aaaaaaaa', { home, ask });
    assert.deepEqual([a.ok, a.saved, a.already], [true, 'kinds-own/mine.chair.aaaaaaaa.json', already]);
    assert.match(a.beside, /mine\.chair\.json says something else and was left as it is/);
  }
  assert.deepEqual([kept(home, 'mine.chair.json'), kept(home, 'mine.chair.aaaaaaaa.json')], [record('mine:chair', 400), record('mine:chair', 600)]);
});

test('no file is written over, not even one that is no JSON', async (t) => {
  const home = homeFor(t), { ask } = world(), dir = join(home, 'kinds-own');
  mkdirSync(dir);
  for (const f of ['mine.chair.json', 'mine.chair.aaaaaaaa.json']) writeFileSync(join(dir, f), '{ half written');
  const a = await recordBack('mine:chair', { home, ask });
  assert.deepEqual([a.ok, a.code], [false, 'record.file-there']);
  for (const f of readdirSync(dir)) assert.equal(readFileSync(join(dir, f), 'utf8'), '{ half written', f);
});

test('refused, with nothing written: the library\'s, one nobody made, one of two makers, a name that is no file name', async (t) => {
  const home = homeFor(t), codes = async (asked, rows) => { const a = await recordBack(asked, { home, ask: world(rows).ask }); assert.equal(a.ok, false, JSON.stringify(a)); return a; };
  assert.equal((await codes('eden:bench')).code, 'kind.library');
  assert.equal((await codes(`${S}-21`)).code, 'kind.library');
  assert.equal((await codes('mine:sofa')).code, 'kind.unknown');
  const two = await codes('chair', [[NEW, record('mine:chair', 600)], [OTHER, record('yours:chair', 500)]]);
  assert.deepEqual([two.code, two.choices], ['kind.unknown', [NEW, OTHER]]);
  assert.equal((await codes('mine:../../x', [[`mine:../../x@${H('a')}`, record('mine:x', 1)]])).code, 'kind.unread');
  assert.deepEqual(readdirSync(home), []);
});
