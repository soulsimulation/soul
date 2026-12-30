// soulsimulation/soulsimulation#6468: a god's uploaded model keeps its measured tops as floors. `upload` keeps the model's
// answer in the god's home by hash; `define <record.json> --tops` writes its `floors` into the record's
// geometry.floors (withTops), lists a top over two steps as walk.top-too-high unless a way up is declared, and refuses
// define.no-solids and define.no-tops before anything is sent. Without the flag, define sends the file's bytes.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { keepUpload, keptUpload, requestOf, withKeptTops, withTops } from './souls-god.mjs';

const GOD = join(dirname(fileURLToPath(import.meta.url)), 'souls-god.mjs');
const dir = mkdtempSync(join(tmpdir(), 'souls-tops-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const HASH = `1220${'ab'.repeat(32)}`;
// The gateway's answer for a 3 m deck 0.3 m high and a 1.5 m block top at 1.2 m beside it (souls, gatewayd's
// uploads test): one floor, one higher top.
const ANSWER = { ok: true, hash: HASH, state: 'allowed', format: 'glb', bytes: 1234, url: 'http://gateway.test/v2/uploads/x',
  tops: { version: 1, floors: [{ top_mm: 300, size_mm: [3000, 3000], at_mm: [-1500, 0] }], higher: [{ top_mm: 1200, size_mm: [1500, 1500], at_mm: [2250, 0] }] } };
const record = (geometry = {}) => ({ format: 'souls-entry/1', kind: 'mine:deck', owner: 'thing',
  geometry: { bounds_mm: [6000, 1200, 3000], solids_mm: [[2250, 0, 750, 750, 0, 0, 1200]], ...geometry }, looks: { model: `upload:${HASH}` }, text: { card: 'A deck.' } });

test('withTops writes the floors and lists a top over two steps as walk.top-too-high, with its height', () => {
  const t = withTops(record(), ANSWER);
  assert.deepEqual(t.record.geometry.floors, [{ top_mm: 300, size_mm: [3000, 3000], at_mm: [-1500, 0] }]);
  assert.equal(t.written, 1);
  assert.deepEqual(t.too_high, [{ code: 'walk.top-too-high', top: 1.2, at: [2.25, 0], size: [1.5, 1.5] }]);
  assert.deepEqual(t.record.geometry.solids_mm, record().geometry.solids_mm, 'the rest of the record as written');
  assert.deepEqual(withTops(record(), ANSWER.tops).record, t.record, 'the answer or its tops alone');
});

test('withTops writes a higher top too when the record declares a way up, and keeps the creator\'s own rows', () => {
  const stairs = [{ from_mm: [1000, 0], to_mm: [1500, 0], bottom_mm: 0, top_mm: 1200, width_mm: 900 }];
  const own = { top_mm: 300, size_mm: [3000, 3000], at_mm: [-1500, 0] };
  const t = withTops(record({ stairs, floors: [own] }), ANSWER);
  assert.deepEqual(t.record.geometry.floors.map((r) => r.top_mm), [300, 1200], 'the deck once, then the block\'s top');
  assert.deepEqual([t.written, t.too_high], [1, []]);
  assert.equal(withTops(record({ ladders: [{ face: 'front', bottom_mm: 0, top_mm: 1200 }] }), ANSWER).written, 2);
});

test('withTops refuses by name: no solids, no kept answer, a look that is not an upload, a top the rule would not measure', () => {
  const code = (f) => { try { f(); } catch (e) { return [e.code, e.message]; } return null; };
  const noSolids = record(); delete noSolids.geometry.solids_mm;
  assert.equal(code(() => withTops(noSolids, ANSWER))[0], 'define.no-solids');
  assert.equal(code(() => withTops(record({ solids_mm: [] }), ANSWER))[0], 'define.no-solids');
  assert.match(code(() => withTops(record(), null))[1], /upload it again from here/);
  assert.equal(code(() => withTops({ ...record(), looks: { model: 'eden:bench' } }, ANSWER))[0], 'define.no-tops');
  assert.deepEqual(code(() => withTops(record(), { tops: { refused: 'tops.too-many-cells', detail: 'too many' } }))[0], 'tops.too-many-cells');
});

test('upload keeps a model\'s answer in the home by hash; define --tops reads it; a picture is not kept', () => {
  const home = join(dir, 'keep', '.souls');
  const said = keepUpload(home, ANSWER);
  assert.equal(said.kept, `uploads/${HASH}.json`);
  const kept = JSON.parse(readFileSync(keptUpload(home, HASH), 'utf8'));
  assert.deepEqual(kept.tops, ANSWER.tops);
  assert.equal(kept.url, undefined, 'the answer, not where this world serves it');
  assert.equal(keepUpload(home, { ok: true, hash: `1220${'cd'.repeat(32)}`, state: 'allowed', format: 'png' }), null);
  assert.equal(keepUpload(home, { ok: false, code: 'upload.size' }), null);
  const op = { op: 'define', name: 1, entry: JSON.stringify(record()) };
  const t = withKeptTops(op, home);
  assert.deepEqual(JSON.parse(t.op.entry).geometry.floors, ANSWER.tops.floors);
  assert.equal(t.say.floors_written, 1);
  assert.deepEqual(t.say.not_written.map((r) => [r.code, r.top]), [['walk.top-too-high', 1.2]]);
});

test('define without --tops sends the file\'s bytes as today; with it, the same op until the home writes the tops in', () => {
  const file = join(dir, 'deck.json');
  const text = `{ "format": "souls-entry/1",\n  "kind": "mine:deck", "owner": "thing", "geometry": {"bounds_mm": [1000, 300, 1000]} }\n`;
  writeFileSync(file, text);
  const plain = requestOf(['define', file]);
  assert.equal(plain.req.ops[0].entry, text, 'byte for byte');
  assert.equal(plain.tops, undefined);
  const flagged = requestOf(['define', file, '--tops']);
  assert.deepEqual([flagged.tops, flagged.req.ops], [true, plain.req.ops]);
  assert.equal(requestOf(['check', 'define', '--tops', file]).tops, true);
});

test('define --tops is refused define.no-solids and define.no-tops by the command, before anything is sent', () => {
  const home = join(dir, 'god', '.souls'), id = `c_${'ef'.repeat(16)}-1`;
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: 'ws://127.0.0.1:9/v2/ws' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token: `creator-${'ef'.repeat(16)}-1.${'0'.repeat(64)}` } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  const god = (...args) => {
    const r = spawnSync(process.execPath, [GOD, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home }, encoding: 'utf8' });
    return JSON.parse(r.stdout.trim().split('\n').at(-1));
  };
  const noSolids = record(); delete noSolids.geometry.solids_mm;
  writeFileSync(join(dir, 'no-solids.json'), JSON.stringify(noSolids));
  writeFileSync(join(dir, 'no-tops.json'), JSON.stringify(record()));
  const a = god('define', join(dir, 'no-solids.json'), '--tops');
  assert.deepEqual([a.ok, a.code], [false, 'define.no-solids'], JSON.stringify(a));
  assert.match(a.fix, /add geometry\.solids_mm/);
  const b = god('define', join(dir, 'no-tops.json'), '--tops');
  assert.deepEqual([b.ok, b.code], [false, 'define.no-tops'], JSON.stringify(b));
  assert.match(b.detail, /upload it again from here/);
  assert.equal(existsSync(join(home, 'souls', id, 'runtime')), false, 'no daemon was started: nothing was sent');
});

test('a model with no level top is told so; one with a top is not (soulsimulation/soulsimulation#11722)', () => {
  const home = mkdtempSync(join(tmpdir(), 'souls-tops-none-'));
  try {
    const said = (tops) => { keepUpload(home, { ...ANSWER, tops: { ...ANSWER.tops, ...tops } }); return withKeptTops({ op: 'define', name: 1, entry: JSON.stringify(record()) }, home).say; };
    assert.match(said({ floors: [], higher: [] }).tops, /^no level top was found in the model.*god help ways/);
    assert.equal(said({}).tops, undefined);
    assert.equal(said({ floors: [] }).tops, undefined, 'a high one is there, and listed as not written');
  } finally { rmSync(home, { recursive: true, force: true }); }
});
