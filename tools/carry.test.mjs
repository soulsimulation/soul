// souls#7307: the files carried from soulsimulation/soulsimulation are their source's bytes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { AHEAD, CARRIED, carry, check } from './carry.mjs';
import { ROOT } from './kit.mjs';

test('each carried file is its source\'s bytes: the kit\'s copy when the kit carries it, else the recorded hash', () => {
  const { problems, against } = check();
  assert.deepEqual(problems, []);
  assert.deepEqual(Object.keys(against), CARRIED);
});

test('a copy edited here is refused, against the kit and against the record', () => {
  const dir = mkdtempSync(join(tmpdir(), 'carry-'));
  try {
    const share = join(dir, 'share'), root = join(dir, 'root');
    for (const f of CARRIED) {
      mkdirSync(dirname(join(share, f)), { recursive: true });
      writeFileSync(join(share, f), readFileSync(join(ROOT, f)));
    }
    mkdirSync(join(root, 'tools/entry'), { recursive: true });
    carry(share, { root });
    assert.deepEqual(check({ root, share }).problems, []);
    writeFileSync(join(root, CARRIED[0]), `${readFileSync(join(root, CARRIED[0]), 'utf8')}// edited\n`);
    assert.match(check({ root, share }).problems.join(), /not the kit's bytes/);
    assert.match(check({ root, share: join(dir, 'none') }).problems.join(), /not the bytes carried.json records/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a file carried newer than one kit has it is held to its recorded hash, and to the kit again with any other kit', () => {
  const dir = mkdtempSync(join(tmpdir(), 'carry-'));
  try {
    const share = join(dir, 'share'), root = join(dir, 'root');
    for (const f of CARRIED) {
      mkdirSync(dirname(join(share, f)), { recursive: true });
      writeFileSync(join(share, f), readFileSync(join(ROOT, f)));
    }
    mkdirSync(join(root, 'tools/entry'), { recursive: true });
    carry(share, { root });
    for (const [f, version] of Object.entries(AHEAD)) {
      writeFileSync(join(share, f), 'the older file of that kit\n');
      assert.deepEqual(check({ root, share, version }).problems, []);
      assert.equal(check({ root, share, version }).against[f], 'record');
      assert.match(check({ root, share, version: `${version}1` }).problems.join(), new RegExp(`^${f}: not the kit's bytes`), 'another kit: its bytes count');
      const kept = readFileSync(join(root, f));
      writeFileSync(join(root, f), `${kept} `);
      assert.match(check({ root, share, version }).problems.join(), new RegExp(`^${f}: not the bytes carried.json records`), 'edited here');
      writeFileSync(join(root, f), kept);
    }
    // only what is named is let ahead
    const other = CARRIED.find((f) => !AHEAD[f]);
    writeFileSync(join(share, other), 'another\n');
    assert.deepEqual(check({ root, share, version: Object.values(AHEAD)[0] }).problems.map((p) => p.split(':')[0]), [other]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
