import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { definitionOf, requestOf } from '../creator/souls-god.mjs';
import { loadPack } from '../creator/pack.mjs';
import { inShape } from './help-text.mjs';
import { unreadWords } from './unread-file.mjs';

test('a short name that is not found says where the command looked, and to give the full path', () => {
  const short = new RegExp(`^there is no file loom\\.json in ${process.cwd().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}, where this command looks: give its full path$`);
  for (const f of [() => definitionOf('define', ['loom.json']), () => requestOf(['event', '--programme', 'loom.json'])]) assert.throws(f, { code: 'file-unreadable', message: short });
  assert.equal(unreadWords('/a/loom.json', { code: 'ENOENT' }), 'there is no file /a/loom.json');
  assert.equal(unreadWords('loom.json', { code: 'EACCES' }), 'loom.json: EACCES');
});

test('a pack\'s file by a short name says so too; a pack by its name does not', () => {
  const home = mkdtempSync(join(tmpdir(), 'unread-'));
  try {
    assert.throws(() => loadPack('corner.pack.json', home), { code: 'pack.unknown', message: /^there is no file corner\.pack\.json in .+: give its full path$/ });
    assert.throws(() => loadPack('corner', home), { code: 'pack.unknown', message: 'no pack corner here' });
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test('a page names the files of the home it is printed for', () => {
  const page = 'Run `node ~/.souls/soul.mjs god find x`; its walls: `~/.souls/kinds-own/mine.hut.json`.';
  assert.equal(inShape(page, { SOULS_COMMAND: '/w/pond/soul', SOULS_HOME: '/w/pond/home/.souls' }), 'Run `/w/pond/soul god find x`; its walls: `/w/pond/home/.souls/kinds-own/mine.hut.json`.');
  assert.equal(inShape(page, { SOULS_COMMAND: 'node ~/.souls/soul.mjs', SOULS_HOME: '/people/pat/.souls' }), page, 'the usual home stays as it is written');
  assert.match(inShape(page, { SOULS_COMMAND: 'node soul.mjs' }), /`~\/\.souls\/kinds-own/, 'no home named: as written');
});
