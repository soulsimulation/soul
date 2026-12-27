// soulsimulation/soulsimulation#11178: each world of a home has a folder of kinds of its own (`kinds-dir.mjs`).
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import { libraryOf } from '../creator/catalog.mjs';
import { entriesMark, kindsDir, kindsDirs, ownKindsDir, ownMark } from './kinds-dir.mjs';

const homes = [];
after(() => homes.forEach((h) => rmSync(h, { recursive: true, force: true })));
const newHome = () => { homes.push(mkdtempSync(join(tmpdir(), 'kinds-'))); return homes.at(-1); };

test('a world is read from its own folder once that is whole, and until then from the one of before', () => {
  const home = newHome(), all = join(home, 'kinds'), own = join(all, 'mars');
  assert.equal(kindsDir(home, 'mars'), all);
  assert.deepEqual(kindsDirs(home), [all], 'also where nothing is kept yet');
  mkdirSync(own, { recursive: true });
  writeFileSync(join(own, 'eden.bench.json'), '{}');
  assert.equal(kindsDir(home, 'mars'), all, 'half written: not yet');
  assert.equal(entriesMark(home, 'mars'), join(all, '.entries-mars.json'));
  assert.deepEqual(kindsDirs(home), [all]);
  writeFileSync(ownMark(home, 'mars'), '{}');
  assert.equal(kindsDir(home, 'mars'), own);
  assert.equal(entriesMark(home, 'mars'), join(own, '.entries.json'));
  assert.equal(kindsDir(home, 'eden'), all, 'each world by itself');
  assert.equal(kindsDir(home, undefined), all, 'a reader that knows no world');
  assert.deepEqual(kindsDirs(home), [all, own]);
});

test('the library with no world (`god find` where no creator is paired yet) is what any world of the home keeps', () => {
  const home = newHome(), own = ownKindsDir(home, 'mars');
  mkdirSync(own, { recursive: true });
  writeFileSync(join(own, 'eden.bench.json'), JSON.stringify({ format: 'souls-entry/1', kind: 'eden:bench' }));
  writeFileSync(ownMark(home, 'mars'), '{}');
  assert.deepEqual(libraryOf(home, undefined).map((e) => e.kind), ['eden:bench']);
});

test('a world\'s name never leads out of the kinds folder', () => {
  const home = newHome(), all = join(home, 'kinds');
  for (const world of ['..', '.', '../..', 'a/b', '/etc', '.hidden', 'a\\b', 'mars-27']) assert.equal(dirname(ownKindsDir(home, world)), all, world);
  assert.equal(new Set(['..', '.', '%2E', '%2E%2E'].map((w) => ownKindsDir(home, w))).size, 4, 'and no two share one');
});

// `pair/pair.mjs` keeps a world's kinds text there, under the world's name.
test('no other module names the folder of all worlds: one that did would judge a world by another\'s kinds', () => {
  const src = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const modules = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? modules(join(dir, e.name))
    : e.name.endsWith('.mjs') && !e.name.endsWith('.test.mjs') ? [join(dir, e.name)] : []));
  const naming = modules(src).filter((f) => /join\(\w+, 'kinds'\)/.test(readFileSync(f, 'utf8'))).map((f) => f.slice(src.length + 1).replaceAll('\\', '/'));
  assert.deepEqual(naming.sort(), ['home/kinds-dir.mjs', 'pair/pair.mjs']);
});
