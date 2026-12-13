// souls#7307: the files carried from soulsimulation/soulsimulation are their source's bytes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { CARRIED, carry, check } from './carry.mjs';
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
