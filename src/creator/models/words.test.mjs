// soulsimulation/soulsimulation#10670: every code has its words, and the words say who does what.
import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { LIMITS, needsOf } from './limits.mjs';
import { ahead, change, inOneLine, onCard, sizeWords, tell, trueTo, WORDS, wordsOf } from './words.mjs';

test('every code the check or the converter can give has words', () => {
  const here = new URL('./', import.meta.url), without = [];
  for (const f of readdirSync(here).filter((x) => x.endsWith('.mjs') && !x.includes('.test.') && x !== 'words.mjs')) {
    for (const m of readFileSync(new URL(f, here), 'utf8').matchAll(/\b(?:finding|problem|over|tell)\(\s*'([a-z]+\.[a-z-]+)'/g)) {
      if (!WORDS[m[1]] && m[1] !== 'ask.owner') without.push(`${f}: ${m[1]}`);
    }
  }
  assert.deepEqual(without, []);
});

test('each entry has a sentence for what was found and at least one for what to do; an answer names its word', () => {
  for (const [code, w] of Object.entries(WORDS)) {
    const s = w.found({ code, measured: 3, limit: 2, where: 'lid' });
    assert.match(s, /^["A-Z].*\.$/s, `${code}: ${s}`);
    assert.doesNotMatch(s, /undefined|NaN|null/, code);
    assert.ok(w.true ?? w.false ?? w.ask, code);
    if (w.ask) assert.match(w.ask, /--[a-z]/, `${code}: the word that answers it`);
  }
});

test('the numbers are said as people say them', () => {
  assert.equal(
    wordsOf({ code: 'file.bytes', measured: 49_800_000, limit: 3_000_000, fixed_by_convert: true }).found,
    'The file is 50 MB; a world takes at most 3.0 MB, because everyone who visits downloads it.',
  );
  assert.match(wordsOf({ code: 'size.unlikely', measured: 180, fixed_by_convert: 'ask' }).found, /^Its longest side would be 180 m,/);
  assert.match(wordsOf({ code: 'size.unlikely', measured: 0.004, fixed_by_convert: 'ask' }).found, /would be 4 mm,/);
  assert.match(
    wordsOf({ code: 'picture.points', measured: 4 * 4096 * 4096, limit: 4 * 2048 * 2048, fixed_by_convert: true }).found,
    /take 358 MB .* at most 89 MB/,
  );
  assert.equal(onCard(1024 * 1024), 5_592_405);
});

test('a name from the file is shown, a path never', () => {
  assert.match(
    wordsOf({ code: 'picture.side', measured: 4096, limit: 2048, where: 'C:\\work\\lamp\\Wood.png', fixed_by_convert: true }).found,
    /^The picture "Wood.png" is/,
  );
});

test('what waits for the owner comes first, then what the tool cannot do; many of one kind are one entry with the worst', () => {
  const said = tell([
    { code: 'triangles', measured: 200_000, limit: 80_000, fixed_by_convert: true },
    ...[2100, 8192, 4096].map((measured) => ({ code: 'picture.side', measured, limit: 2048, where: `p${measured}`, fixed_by_convert: true })),
    { code: 'mesh.copies-left-out', measured: 12, fixed_by_convert: false },
    { code: 'size.unlikely', measured: 500, fixed_by_convert: 'ask' },
  ]);
  assert.deepEqual(said.map((s) => s.code), ['size.unlikely', 'mesh.copies-left-out', 'triangles', 'picture.side']);
  assert.equal(said[3].times, 3);
  assert.match(said[3].found, /8,192 points.* 2 others like it\.$/);
});

test('a code from a newer converter is said, not hidden', () =>
  assert.match(wordsOf({ code: 'new.thing', measured: 5, limit: 4 }).found, /new\.thing.*5, at most 4/));

test('what changed, line by line', () => {
  assert.deepEqual(
    change({ bytes: 20e6, triangles: 900_000, draws: 116, pictures: [[4096, 4096], [2048, 2048]] }, {
      bytes: 2.7e6,
      triangles: 80_000,
      draws: 1,
      pictures: [[2048, 2048], [1024, 1024]],
    }),
    [
      'File: 20 MB to 2.7 MB',
      'Triangles: 900,000 to 80,000',
      'Drawn in: 116 parts to 1 part',
      'Pictures: 2, unchanged',
      'Pictures on the graphics card: 112 MB to 28 MB',
    ],
  );
  assert.match(
    trueTo({ outline: { most_mm: 3.24, nearly_all_mm: 0.4 }, unseen_from_m: 1.2 }),
    /is less than 1 mm off .*at worst 3\.2 mm.* From about 1\.2 m away one hardly sees it/,
  );
});

test('what was changed is one line, and names only what changed', () => {
  const line = inOneLine({ bytes: 50e6, triangles: 600_000, pictures: [[4096, 4096], [4096, 4096]] }, {
    bytes: 2.8e6,
    triangles: 80_000,
    pictures: [[2048, 2048]],
    outline: { most_mm: 7.21, nearly_all_mm: 0.4 },
  });
  assert.equal(
    line,
    'Made light on this computer: 50 MB to 2.8 MB; 600,000 to 80,000 triangles; 2 pictures to 1; pictures at most 2,048 points a side, before 4,096. The outline is less than 1 mm off nearly everywhere, 7.2 mm at worst. Your own file is unchanged.',
  );
  const same = { bytes: 1e5, triangles: 900, pictures: [], outline: { most_mm: 0, nearly_all_mm: 0 } };
  assert.match(inOneLine(same, same, false, { where: 'a, b, c', measured: 5 }), /unchanged\. Left out: a, b, c and 2 more\.$/);
  assert.match(inOneLine(same, same, false, null, { measured: 2 }), /unchanged\. It stands still: its movement is left out, because making it lighter/);
  assert.match(inOneLine(same, same, false, null, { measured: 0 }), /unchanged\.$/, 'bones that nothing moves');
  assert.doesNotMatch(
    inOneLine({ bytes: 4e6, triangles: 900, pictures: [] }, { bytes: 1e5, triangles: 900, pictures: [], outline: { most_mm: 0, nearly_all_mm: 0 } }),
    /triangles|picture|\n/,
  );
});

test('the size is told, in the unit one would use', () =>
  assert.match(sizeWords({ size_m: [0.44, 90, 0.004] }), /^In the world it is 44 cm wide, 90 m high and 4 mm deep\./));

test('one material and many read alike', () => {
  const say = (measured, where) => wordsOf({ code: 'surface.half-metal', measured, where, fixed_by_convert: true }).found;
  assert.match(say(1, 'Paint 1/2'), /^The material "Paint 1\/2" is half metal/);
  assert.match(say(7, 'A, B, C, D, E'), /^Each of 7 materials \(A, B, C, D, E, …\) is half metal/);
  assert.match(say(2, 'A, B'), /^Each of 2 materials \(A, B\) is/);
});

test('the help pages give the limits as they are', () => {
  const page = (name) => readFileSync(new URL(`../../../skills/creator/${name}.md`, import.meta.url), 'utf8'), n = (v) => v.toLocaleString('en');
  for (const v of [LIMITS.bytes, LIMITS.triangles, LIMITS.side]) assert.ok(page('assets').includes(n(v)), `assets.md: ${n(v)}`);
  assert.ok(page('assets').replace(/\s+/g, ' ').includes(`at most ${LIMITS.pictureBytes / 1e6} MB`));
});

test('a long work says beforehand what it takes; a short one says nothing', () => {
  const picture = (side, depth) => ({ kind: 'png', width: side, height: side, bytes: Buffer.alloc(25, depth) });
  assert.equal(ahead(needsOf(300_000, [picture(4096, 8)])), null);
  assert.match(ahead(needsOf(4_000_000, [])), /about 40 seconds and up to 3 GB of memory/);
  assert.match(ahead(needsOf(9_610_000, [])), /about 2 minutes and up to 6 GB of memory/);
  assert.match(ahead(needsOf(12, [picture(16_384, 8)])), /about 10 seconds and up to 3 GB/);
  assert.match(ahead(needsOf(12, [picture(16_384, 16)])), /about 20 seconds and up to 5 GB/);
});
