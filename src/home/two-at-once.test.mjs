// Two commands at once in one home: an agent's first `act` and `say` both note that pairing finished (first-day.mjs),
// so two processes write config.json together. Each writes a file of its own beside it and renames that in: neither
// a reader nor the settings kept ever has a file half written (soulsimulation/soulsimulation#10118).

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { updateConfig } from '../upgrade/served.mjs';
import { firstDayOf } from './first-day.mjs';

const WORLDS = { local: { url: 'https://world.example/w/local/', gateway: 'wss://world.example/v2/ws' } };
/** Another process that notes the pairing and is held with half of config.json's new text written, until told to go on. */
const HELD = `
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
const write = fs.writeFileSync;
fs.writeFileSync = (file, text, options) => {
  if (!/config\\.json/.test(String(file))) return write(file, text, options);
  const fd = fs.openSync(file, 'w', 0o600), half = text.length >> 1;
  fs.writeSync(fd, text.slice(0, half));
  write(1, 'half');
  fs.readSync(0, Buffer.alloc(1));
  fs.writeSync(fd, text.slice(half));
  fs.closeSync(fd);
};
syncBuiltinESMExports();
const { sawPaired } = await import(${JSON.stringify(new URL('./first-day.mjs', import.meta.url).href)});
sawPaired(process.argv[1]);
`;

test('a command that writes config.json while another is half way through writing it leaves it whole, and so does the other', { timeout: 30_000 }, async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'souls-two-')), file = join(home, 'config.json');
  t.after(() => rmSync(home, { recursive: true, force: true }));
  writeFileSync(file, JSON.stringify({ worlds: WORLDS }));
  const whole = (when) => { const text = readFileSync(file, 'utf8'); try { assert.deepEqual(JSON.parse(text).worlds, WORLDS); } catch { assert.fail(`${when}, config.json reads ${JSON.stringify(text)}`); } };

  const other = spawn(process.execPath, ['--input-type=module', '-e', HELD, home], { stdio: ['pipe', 'pipe', 'inherit'] });
  t.after(() => other.kill());
  const ended = new Promise((ok) => other.on('exit', ok));
  await new Promise((ok, fail) => { other.stdout.once('data', ok); other.once('exit', () => fail(new Error('it never wrote'))); });

  whole('with the other half way');
  // Longer than the other's text, as two real changes differ: what the other still writes must not land in it.
  updateConfig(home, (c) => { c.trustedOrigins = ['https://one.example', 'https://two.example', 'https://three.example']; });
  whole('after this one\'s write');
  other.stdin.end('x');
  assert.equal(await ended, 0);
  whole('after the other\'s');
  assert.notEqual(firstDayOf(home).paired, null, 'and what the other noted is kept');
  assert.deepEqual(readdirSync(home).filter((f) => f.endsWith('.tmp')), [], 'no copy is left');
});

test('a copy whose process ended before it was renamed in goes with a later write; that of one still running stays', (t) => {
  const home = mkdtempSync(join(tmpdir(), 'souls-two-')), ago = new Date(Date.now() - 5 * 60_000);
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const { pid } = spawnSync(process.execPath, ['-e', '']);
  for (const of of [pid, process.ppid]) { const f = join(home, `config.json.${of}.tmp`); writeFileSync(f, '{'); utimesSync(f, ago, ago); }
  updateConfig(home, (c) => { c.worlds = WORLDS; });
  assert.deepEqual(readdirSync(home).filter((f) => f.endsWith('.tmp')), [`config.json.${process.ppid}.tmp`]);
});
