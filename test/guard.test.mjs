// What test/guard.mjs lets a test see: its own homes and clients, and no others, here and in a program it starts.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test, { after } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const GUARD = fileURLToPath(new URL('./guard.mjs', import.meta.url));
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'souls-guard-test-')));
after(() => rmSync(dir, { recursive: true, force: true }));
// Two made homes. The program below has `mine` as its temporary folder, so `theirs` stands for a person's home.
const mine = join(dir, 'mine'), theirs = join(dir, 'theirs'), caught = join(dir, 'caught');
for (const at of [mine, theirs]) { mkdirSync(join(at, '.souls'), { recursive: true }); writeFileSync(join(at, '.souls', 'credentials.json'), '{"souls":{}}'); }
const { NODE_OPTIONS: _, ...rest } = process.env;
const env = { ...rest, TMPDIR: mine, TEMP: mine, TMP: mine, SOULS_TEST_ROOT: mine, SOULS_TEST_GUARD: caught };
const run = (code) => { rmSync(caught, { force: true }); return JSON.parse(execFileSync(process.execPath, [`--import=${pathToFileURL(GUARD).href}`, '--input-type=module', '-e', code], { env, encoding: 'utf8' })); };
const said = () => { try { return readFileSync(caught, 'utf8'); } catch { return ''; } };
const READ = `import { readFileSync } from 'node:fs'; import { readFile } from 'node:fs/promises';
  const got = []; for (const f of FILES) { try { readFileSync(f); got.push('read'); } catch (e) { got.push(e.code); } try { await readFile(f); got.push('read'); } catch (e) { got.push(e.code); } }`;
const files = `const FILES = ${JSON.stringify([join(mine, '.souls', 'credentials.json'), join(theirs, '.souls', 'credentials.json'), join(dir, 'nowhere', '.souls', 'credentials.json')])};`;

test('a home outside the temporary folder is not opened, and the run is told, though the test hears only an error', () => {
  assert.deepEqual(run(`${READ.replace('const got', `${files} const got`)} console.log(JSON.stringify(got));`), ['read', 'read', 'EACCES', 'EACCES', 'ENOENT', 'ENOENT']);
  assert.match(said(), /readFileSync .*theirs/);
  assert.doesNotMatch(said(), /mine/);
});

test('a program a test starts with an environment of its own, no TMPDIR in it, is held the same way', () => {
  const child = `${files}${READ}console.log(JSON.stringify(got));`;
  assert.deepEqual(run(`import { execFileSync } from 'node:child_process';
    process.stdout.write(execFileSync(process.execPath, ['--input-type=module', '-e', ${JSON.stringify(child)}], { env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot } }));`),
  ['read', 'read', 'EACCES', 'EACCES', 'ENOENT', 'ENOENT']);
  assert.match(said(), /theirs/);
});

test('a process list leaves out the clients of other homes, as ps and as the Windows table write them', () => {
  const line = (home) => `  71 9000 01:00 node /c/daemon.mjs --home ${home} --soul s_a-0 --pkg /p`, table = (home) => `71\t1\t5\t9\t"C:\\n\\node.exe" "C:\\c\\daemon.mjs" --home "${home}" --soul s_a-0`;
  const rows = [line(join(mine, '.souls')), line(join(theirs, '.souls')), table(join(mine, '.souls')), table(join(theirs, '.souls')), '  72 10 01:00 vim daemon.mjs'];
  assert.deepEqual(run(`import { ownRows } from ${JSON.stringify(pathToFileURL(GUARD).href)}; console.log(JSON.stringify(ownRows(${JSON.stringify(rows.join('\n'))}).split('\\n')));`), [rows[0], rows[2], rows[4]]);
});
