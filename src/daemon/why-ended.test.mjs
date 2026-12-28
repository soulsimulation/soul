import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { sayWhy, whyEnded } from './why-ended.mjs';

const dir = mkdtempSync(join(tmpdir(), 'why-ended-')), log = join(dir, 'daemon.log');
after(() => rmSync(dir, { recursive: true, force: true }));
const T = '2026-12-28T00:41:00.000Z ';
const ended = (text) => { writeFileSync(log, text); return whyEnded(log); };
/** What Node itself prints when a program breaks off so. */
const broke = (code) => spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' }).stderr;

test('a program that broke off is said by its error, not by the last line it printed', () => {
  for (const [code, line] of [
    ['let a; let a;', /^SyntaxError: Identifier 'a' has already been declared$/],
    ["import 'no-such-package-here';", /^Error \[ERR_MODULE_NOT_FOUND\]: Cannot find package/],
    ["import { writeFileSync } from 'node:fs'; writeFileSync('/no/such/folder/x', '');", /^Error: ENOENT: no such file or directory/],
    ["throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC', errno: -28 });", /^Error: ENOSPC: no space left on device, write$/],
  ]) {
    const why = ended(`${T}listening for s_a, pid 1\n${broke(code)}`);
    assert.match(why.line, line);
    assert.equal(why.broke, true);
  }
});

test('an error of an earlier start is not this one\'s, and a line the client logged stands', () => {
  assert.deepEqual(ended(`${T}up\n${broke('let a; let a;')}${T}not started: no-gateway\n`), { line: 'not started: no-gateway', broke: false });
  assert.deepEqual(ended(`${T}syncing the copy\n`), { line: 'syncing the copy', broke: false });
});

test('each cause comes with what to do; a line that says it itself with nothing', () => {
  const say = (line, more = {}) => sayWhy({ line, broke: true }, { name: 'Fern', log, ...more });
  assert.match(say('Error: ENOSPC: no space left on device, write'), /disk is full.*Tell your owner/);
  assert.match(say("Error: EACCES: permission denied, open 'x'"), /may not read or write.*Tell your owner/);
  assert.match(say('FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory'), /ran out of memory/);
  assert.match(say('SyntaxError: Unexpected token'), /`upgrade` gets the newest client.*`upgrade --rollback`.*daemon\.log\.$/);
  assert.equal(sayWhy({ line: 'not started: no-gateway', broke: false }, { name: 'Fern', log }), null);
  assert.match(sayWhy({ line: 'syncing the copy', broke: false }, { name: 'Fern', log, silent: true }), /had not finished starting\. Run the same command again/);
});
