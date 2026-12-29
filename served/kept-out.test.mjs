// soulsimulation#10892: the served client in a chat app's sandbox that refuses its folder or every connection: one line of
// JSON and exit 1, no stack, no "check your connection". The refusals are a preload's; on a Mac also a real sandbox's, on Linux a
// real network of its own.
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { build } from './build.mjs';
import { removeDir } from '../tools/lib/remove.mjs';

const dir = realpathSync(mkdtempSync(join(tmpdir(), 'soul-10892-'))), out = join(dir, 'served');
const skip = process.platform === 'win32' && 'Windows has no such refusal';
before(() => { build({ out, version: '0.4.2' }); });
after(() => removeDir(dir));

/** The start page's `pair`, or other `words`, by a client fetched to `~/.souls/soul.mjs` of a person of its own. */
async function pair(name, { preload = '', profile, inside = [], shut, words = ['pair', 'https://world.invalid/w/eden', '--name', 'Fern', '--wait'] } = {}) {
  const person = join(dir, name), souls = join(person, '.souls'), pre = join(dir, `${name}.mjs`);
  mkdirSync(souls, { recursive: true });
  writeFileSync(join(souls, 'soul.mjs'), readFileSync(join(out, 'soul.mjs')));
  writeFileSync(pre, preload);
  if (shut) { writeFileSync(join(souls, '.gitignore'), '*\n'); chmodSync(souls, 0o500); } // with its .gitignore it is no new folder, whose mode the client sets
  const node = [process.execPath, '--import', pathToFileURL(pre).href, join(souls, 'soul.mjs'), ...words];
  const [cmd, ...args] = profile ? ['/usr/bin/sandbox-exec', '-p', profile, ...node] : [...inside, ...node];
  const p = spawn(cmd, args, { cwd: person, env: { PATH: process.env.PATH, HOME: person, BRAIN_MODE: 'fake' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '', stderr = '';
  p.stdout.on('data', (d) => { stdout += d; }); p.stderr.on('data', (d) => { stderr += d; });
  const code = await new Promise((ok) => p.on('close', ok));
  if (shut) chmodSync(souls, 0o700);
  const lines = stdout.trim().split('\n');
  assert.deepEqual([code, stderr, lines.length], [1, '', 1], `${stdout}${stderr}`);
  return { souls, answer: JSON.parse(lines[0]) };
}
function noFolder({ souls, answer }, code, sandbox = true) {
  assert.equal(answer.code, sandbox ? 'client-blocked' : 'home-unreadable');
  assert.ok(answer.detail.includes(`cannot write in its folder, ${souls} (${code}). Nothing was sent.`), answer.detail);
  assert.deepEqual([/sandbox.*start page's question/.test(answer.detail), /one you can write to/.test(answer.detail)], [sandbox, !sandbox], answer.detail);
  assert.equal(existsSync(join(souls, 'bin')), false);
}
function asks({ souls, answer }) {
  assert.deepEqual([answer.ok, answer.code], [false, 'client-blocked'], JSON.stringify(answer));
  assert.match(answer.detail, /put it to them as it stands, and wait/);
  assert.ok(answer.ask.startsWith('May I run one program for your Soul, Fern, outside your app\'s sandbox') && answer.ask.endsWith('With a no, Fern is not made.'), answer.ask);
  assert.ok(answer.ask.includes(`in the folder ${souls}: by itself it connects only to https://world.invalid/w/eden, updates itself from there,`), answer.ask);
}
// a run that is in a sandbox itself can make no second one
const noSandbox = (process.platform !== 'darwin' || spawnSync('/usr/bin/sandbox-exec', ['-p', '(version 1)(allow default)', '/usr/bin/true']).status !== 0) && 'no macOS sandbox to be had here';
const patched = (body) => `import fs from 'node:fs'; import net from 'node:net'; import dns from 'node:dns'; import { syncBuiltinESMExports } from 'node:module';\n${body}\nsyncBuiltinESMExports();\n`;

test('its folder is one this computer lets nobody write: one line that names the start page', { skip }, async () => {
  noFolder(await pair('readonly', { preload: patched(`for (const s of ['writeFileSync', 'mkdirSync']) { const was = fs[s];
    fs[s] = (p, ...a) => { if (String(p).includes('.souls')) throw Object.assign(new Error('EROFS'), { code: 'EROFS', syscall: 'open', path: p }); return was(p, ...a); }; }`) }), 'EROFS');
});

test('its folder shut by its own rights: told so, with no word of a sandbox', { skip: skip || process.getuid?.() === 0 }, async () => {
  noFolder(await pair('rights', { shut: true }), 'EACCES', false);
});

test('no connection of any kind: the question for the owner, before any card', { skip }, async () => {
  asks(await pair('network', { preload: patched(`
    dns.lookup = (host, o, done) => setImmediate(() => done(Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND', syscall: 'getaddrinfo', hostname: host })));
    const was = net.Socket.prototype.connect;
    net.Socket.prototype.connect = function (...a) {
      if (a.flat()[0]?.host !== '127.0.0.1') return was.apply(this, a);
      setImmediate(() => this.destroy(Object.assign(new Error('connect EPERM'), { code: 'EPERM', syscall: 'connect' }))); return this;
    };`) }));
});

test('in a real sandbox of this Mac: the folder kept, then the network', { skip: noSandbox }, async () => {
  noFolder(await pair('mac-folder', { profile: '(version 1)(allow default)(deny file-write*)(allow file-write* (literal "/dev/null"))' }), 'EPERM');
  asks(await pair('mac-network', { profile: '(version 1)(allow default)(deny network*)' }));
});

test('in a real sandbox of this Mac, a world\'s builder and a cast: the question in their own words', { skip: noSandbox }, async () => {
  const god = ['god', 'pair', 'https://world.invalid/w/eden', '--creator', `creator-${'ab'.repeat(16)}-1`, '--wait'], net = '(version 1)(allow default)(deny network*)';
  const build = (await pair('mac-god', { profile: net, words: god })).answer;
  assert.deepEqual([build.code, build.ask?.startsWith('May I run one program, to build in https://world.invalid/w/eden, outside')], ['client-blocked', true], JSON.stringify(build));
  const cast = (await pair('mac-cast', { profile: net, words: ['cast', 'up', 'picnic', '--world', 'https://world.invalid/w/eden'] })).answer;
  assert.deepEqual([cast.code, cast.ask?.startsWith('May I run one program for your Souls, Mira, Bo, Cass, Dov and Eli, outside')], ['client-blocked', true], JSON.stringify(cast));
  const shut = (await pair('mac-god-folder', { profile: '(version 1)(allow default)(deny file-write*)(allow file-write* (literal "/dev/null"))', words: god })).answer;
  assert.match(shut.detail, /Your app's sandbox does that: ask your owner whether `soul\.mjs` may run outside it, to build in the world they named, .* on this computer, with a background part that stays when this chat is closed, until they say "quit", and wait$/);
});

// what bubblewrap gives a command there; many systems let only their administrator make one
const noNetwork = (process.platform !== 'linux' || spawnSync('unshare', ['-rn', 'true']).status !== 0) && 'no network of its own to be had here';
test('in a real network of its own on Linux: the question, by name and by address', { skip: noNetwork }, async () => {
  asks(await pair('linux-name', { inside: ['unshare', '-rn'] }));
  const { answer } = await pair('linux-address', { inside: ['unshare', '-rn'], words: ['pair', 'http://192.0.2.1/w/eden', '--name', 'Fern', '--wait'] });
  assert.deepEqual([answer.code, answer.ask?.startsWith('May I run one program for your Soul, Fern, outside')], ['client-blocked', true], JSON.stringify(answer));
});
