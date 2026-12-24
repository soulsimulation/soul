// soulsimulation/soulsimulation#6444: what a kind's entry says of its roles and its carrying is worked out once an entry,
// and anew for an entry that changed while the client runs.
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { onceAnEntry } from './once-an-entry.mjs';
import { keptKinds } from './kept.mjs';
import { loadOf } from '../carry/carry.mjs';
import { rolesOf } from '../together/join.mjs';

const holds = (link) => [{ change: 'link', link, from: 'actor' }], lets = (link) => [{ change: 'unlink', link, from: 'actor' }];
/** A thing gripped `half` mm either side of its middle, with one role that `most` may hold. */
const entry = (most, half) => ({
  format: 'souls-entry/1', kind: 'yard:bench', state: {}, geometry: { bounds_mm: [2 * half + 200, 200, 200] },
  points: { back: { role: 'grip', at_mm: [-half, 100, 0] }, front: { role: 'grip', at_mm: [half, 100, 0] } },
  roles: { sitter: { need: 'optional' } }, links: { sitter: { most } },
  forms: { sit: { who: 'anyone', effects: holds('sitter') }, rise: { who: { link: 'sitter' }, effects: lets('sitter') } },
});

test('an entry is read once, however often it is asked for; another with the same words is read by itself', () => {
  let reads = 0;
  const f = onceAnEntry((e) => { reads++; return e ? [e.kind] : []; }), a = { kind: 'yard:bench' };
  assert.equal(f(a), f(a));
  assert.equal(reads, 1);
  assert.deepEqual(f({ ...a }), ['yard:bench']);
  assert.equal(reads, 2);
  assert.deepEqual([f(null), f(undefined)], [[], []], 'no entry: answered, nothing kept');
});

test('nothing found is kept as well', () => {
  let reads = 0;
  const f = onceAnEntry(() => { reads++; return null; }), a = {};
  assert.deepEqual([f(a), f(a), reads], [null, null, 1]);
});

test('an entry a creator changes while the client runs gives the new roles and the new carry', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'souls-once-')), kinds = keptKinds();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(dir, { recursive: true });
  // as the client writes a kind's entry: beside, then renamed into place
  const write = (e, at) => { const f = join(dir, 'yard__bench.json'); writeFileSync(`${f}.new`, JSON.stringify(e)); renameSync(`${f}.new`, f); utimesSync(dir, at, at); };
  const said = () => { const e = kinds(dir, null)['yard:bench']; return { most: rolesOf(e)[0].most, places: loadOf(e).places }; };
  write(entry(1, 900), 1_700_000_000);
  const before = said();
  assert.equal(before.most, 1);
  assert.equal(rolesOf(kinds(dir, null)['yard:bench']), rolesOf(kinds(dir, null)['yard:bench']), 'the same entry: the same answer, not worked out again');
  write(entry(3, 700), 1_700_000_100);
  const after = said();
  assert.equal(after.most, 3);
  assert.notDeepEqual(after.places, before.places, 'its carriers stand where the new, shorter bench has its ends');
  assert.deepEqual(after.places, loadOf(entry(3, 700)).places, 'as one who never saw the old entry reads it');
});
