import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { changedLine, noteOf, releaseWords, wordsSince } from './release-line.mjs';

test('the merged titles make one line, without their numbers', () => {
  assert.equal(changedLine([
    'An older Node is refused first, in one line: Needs Node 22.18 or newer (soulsimulation/soulsimulation#8100) (#303)',
    'soulsimulation/soulsimulation#8261: quit on a stopped home starts nothing; a sit gives its own length (#310)',
    'Document one background process per Soul in copy measurements (#287)',
  ].join('\n')), 'What changed: An older Node is refused first, in one line: Needs Node 22.18 or newer. '
    + 'quit on a stopped home starts nothing; a sit gives its own length. Document one background process per Soul in copy measurements.');
});

test('nothing merged, or nothing read, makes no line', () => {
  assert.equal(changedLine(''), '');
  assert.equal(changedLine('\n (#12)\n'), '');
});

test('the notes come first, by whom they are for; every merged title is folded away below, nothing in it read as a tag', () => {
  const notes = [noteOf('---\nfor: creators\n---\nA pond is real water.\n'), noteOf('A drive goes in the car you name.\n'), noteOf('---\nfor: internal\n---\nA test.\n')];
  assert.equal(releaseWords(notes, 'Ponds <b> (#3)\n#5: Drives'), '**For Souls and their owners**\n\n- A drive goes in the car you name.\n\n**For creators**\n\n- A pond is real water.\n\n'
    + '<details><summary>Everything merged (2)</summary>\n\n- Ponds &lt;b>\n- Drives\n\n</details>');
  assert.equal(releaseWords([null], 'Drives (#5)'), 'What changed: Drives.', 'with no note, as before');
  assert.equal(releaseWords([], ''), '');
  assert.throws(() => noteOf('---\nfor: everyone\n---\nx', 'changes/x.md'), /changes\/x\.md: for is souls, creators or internal, not everyone/);
  const many = releaseWords([noteOf('One.')], Array.from({ length: 3000 }, (_, i) => `${'t'.repeat(60)} ${i}`).join('\n'));
  assert.ok(many.length < 100_000 && /- and \d+ more\n\n<\/details>$/.test(many), String(many.length));
});

test('from a repository: only the notes that are new since the release before, and more titles than a page of GitHub\'s has', () => {
  const dir = mkdtempSync(join(tmpdir(), 'soul-notes-')), git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd: dir, stdio: 'pipe' });
  try {
    git('init', '-q'); mkdirSync(join(dir, 'changes'));
    writeFileSync(join(dir, 'changes/old.md'), 'Old.\n'); git('add', '.'); git('commit', '-qm', 'Old'); git('tag', 'v0.0.1');
    writeFileSync(join(dir, 'changes/new.md'), 'New.\n'); writeFileSync(join(dir, 'changes/README.md'), 'How.\n'); writeFileSync(join(dir, 'changes/old.md'), 'Old, mended.\n');
    git('add', '.'); git('commit', '-qm', 'Newer (#7)');
    assert.equal(wordsSince('v0.0.1', dir), '**For Souls and their owners**\n\n- New.\n\n<details><summary>Everything merged (1)</summary>\n\n- Newer\n\n</details>');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('each note in changes/ can be read: one that cannot would leave the release with nothing said', () => {
  const dir = new URL('../changes/', import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x !== 'README.md')) {
    assert.match(f, /^[\w.-]+\.md$/, `changes/${f}: a note is one .md file, by its issue or a short slug`);
    noteOf(readFileSync(new URL(f, dir), 'utf8'), `changes/${f}`);
  }
});
