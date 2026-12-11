// souls#7545: the reference ladders `help looks` names: pictures of generated looks whose every rung is a look this
// client could set, in the catalogue's own settings and words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ladderCommand, ladders } from './ladders.mjs';
import { pageText } from './pages.mjs';

const page = pageText('looks');
/** The catalogue's settings: name → its line (the words it takes are in that line). */
const settings = Object.fromEntries([...page.matchAll(/^- (\w+): (.*)$/gm)].map((m) => [m[1], m[2]]));
const colours = new Set([...page.matchAll(/^- \w+ \([^)]*\): (.*)\.$/gm)].flatMap((m) => m[1].split(', ')));

test('every ladder is a JPEG with a caption, and help looks names it', () => {
  const all = ladders();
  assert.deepEqual(Object.keys(all).sort(), ['hair-back', 'weight']);
  for (const [name, l] of Object.entries(all)) {
    const bytes = Buffer.from(l.data, 'base64');
    assert.deepEqual([...bytes.subarray(0, 3)], [0xff, 0xd8, 0xff], `${name}: a JPEG`);
    assert.ok(bytes.length < 160_000, `${name}: ${bytes.length} bytes, carried in every client`);
    assert.equal(l.type, 'image/jpeg');
    assert.ok(l.caption.length > 10 && l.rungs.length >= 5, name);
    assert.ok(page.includes(`look ladder ${name}`), `help looks names ${name}`);
  }
});

test('every rung is a look this client can set: catalogue settings, words it takes, under 2 KiB', () => {
  for (const [name, l] of Object.entries(ladders())) {
    for (const { label, look } of l.rungs) {
      assert.ok(Buffer.byteLength(JSON.stringify(look)) <= 2048, `${name} ${label}`);
      assert.equal(look.preset, undefined, 'a rung never names a preset');
      for (const [k, v] of Object.entries(look)) {
        assert.ok(settings[k], `${name} ${label}: ${k} is a setting`);
        if (typeof v === 'number') {
          const [lo, hi] = /([\d.]+) to ([\d.]+)/.exec(settings[k]).slice(1).map(Number);
          assert.ok(v >= lo && v <= hi, `${name} ${label}: ${k} ${v} in ${lo} to ${hi}`);
        } else if (/A colour/.test(settings[k])) assert.ok(colours.has(v) || /^#[0-9a-f]{6}$/.test(v), `${name} ${label}: ${k} ${v} is a colour name`);
        else assert.match(settings[k], new RegExp(`[ (,]${v}[ ,.(]`), `${name} ${label}: ${k} takes ${v}`);
      }
    }
  }
});

test('look ladder: the list, a picture written with its rungs, and refusals by name', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ladder-'));
  const list = ladderCommand([], { cwd: dir });
  assert.deepEqual(list.ladders.map((l) => l.name).sort(), ['hair-back', 'weight']);
  const w = ladderCommand(['weight'], { cwd: dir });
  assert.equal(w.picture, join(dir, 'ladder-weight.jpg'));
  assert.ok(existsSync(w.picture) && readFileSync(w.picture).equals(Buffer.from(ladders().weight.data, 'base64')));
  assert.deepEqual(w.rungs[0], ladders().weight.rungs[0]);
  assert.equal(ladderCommand(['hair-back', '--out', 'back.jpg'], { cwd: dir }).picture, join(dir, 'back.jpg'));
  assert.equal(ladderCommand(['height'], { cwd: dir }).code, 'no-such-ladder');
  assert.equal(ladderCommand(['weight', '--out', 'w.png'], { cwd: dir }).code, 'usage');
  assert.equal(ladderCommand(['weight', '--out'], { cwd: dir }).code, 'usage');
});
