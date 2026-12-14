// The home's guide (Engine v2 R19, #3327). Pairing writes it as one marked block in the folder's AGENTS.md; the
// owner's text before and after it is kept byte for byte, and a second write changes nothing (A1). For one Soul it is
// at most 500 bytes and names only commands this client has, in this chat's shape (A2, souls#6425). The directory is a stub on this machine; the
// home is under the repository's ignored .local/.

import { strict as assert } from 'node:assert';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { LOCAL, OPS } from '../cli/souls.mjs';
import { guideText, worldLabel, writeGuide } from '../home/guide.mjs';
import { readSeat } from '../home/home.mjs';
import { pair } from './pair.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(resolve(here, '../..'), '.local', `r19-guide-${randomBytes(4).toString('hex')}`);
after(() => rmSync(dir, { recursive: true, force: true }));
const START = '<!-- eden-soul-guide:start -->', END = '<!-- eden-soul-guide:end -->';

/** A directory that approves at once, handing out the grant `soul-<scope>-<n>`. */
async function directory(scope, n) {
  const server = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.url === '/v1/pair/request') return res.end(JSON.stringify({ code: 'BCDF-GHJK', link: 'x', interval: 1 }));
      if (req.url === '/w/eden/v1/config') return res.end(JSON.stringify({ worldKey: 'eden', worldName: 'Eden 2026' }));   // the world's own record
      res.end(JSON.stringify({ token: `soul-${scope}-${n}.${'cd'.repeat(32)}`, grant: `soul-${scope}-${n}` }));
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return server;
}
const pairOne = async (home, scope, n = 0) => {
  const server = await directory(scope, n);
  try {
    return await pair({ home, directory: `http://127.0.0.1:${server.address().port}`, world: 'eden', gateway: 'ws://x', device: 'd', label: 'l', unit: 1, sleep: async () => {} });
  } finally { server.close(); }
};

test('A1: pairing writes the guide as a marked block; the text around it is kept byte for byte; a second write changes nothing', async () => {
  const folder = join(dir, 'a1'), home = join(folder, '.souls');
  mkdirSync(folder, { recursive: true });
  const before = '# My project\n\nOwner rules, with a trailing space \n\n';
  const after = '\n\n## Kept after\n\nMore of the owner\'s text.\n';
  writeFileSync(join(folder, 'AGENTS.md'), `${before}${START}\nan older client's guide\n${END}${after}`);
  writeFileSync(join(folder, 'CLAUDE.md'), '@AGENTS.md\n');

  const out = await pairOne(home, 'ab'.repeat(16));
  assert.deepEqual(out.guide, ['AGENTS.md'], 'CLAUDE.md imports AGENTS.md, so it gets no second copy');
  const text = readFileSync(join(folder, 'AGENTS.md'), 'utf8');
  const start = text.indexOf(START), end = text.indexOf(END) + END.length;
  assert.equal(text.slice(0, start), before, 'before the block: byte for byte');
  assert.equal(text.slice(end), after, 'after the block: byte for byte');
  assert.match(text.slice(start, end), new RegExp(`- s_${'ab'.repeat(16)}-0 in Eden 2026\n`), 'the world by its own name');
  assert.equal(JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).worlds.eden.name, 'Eden 2026', 'pairing keeps the name');
  assert.equal(readSeat(home, `s_${'ab'.repeat(16)}-0`).worldName, 'Eden 2026', '`status` gives it as worldName beside the key');
  assert.equal(readFileSync(join(folder, 'CLAUDE.md'), 'utf8'), '@AGENTS.md\n');

  assert.deepEqual(writeGuide(home), [], 'a second write writes nothing');
  assert.equal(readFileSync(join(folder, 'AGENTS.md'), 'utf8'), text);

  // A second Soul paired here: the block names both, and the owner's text is still as it was.
  await pairOne(home, 'ef'.repeat(16), 3);
  const two = readFileSync(join(folder, 'AGENTS.md'), 'utf8');
  assert.ok(two.startsWith(before) && two.endsWith(after));
  assert.match(two, /- s_e/);
  assert.match(two, /Several live here: put the Soul's name first, `node soul\.mjs <soul> <command>`/);
});

test('A1: a folder with no AGENTS.md gets the block alone; a SOULS_HOME that is not .souls writes into itself', async () => {
  const home = join(dir, 'bare');
  await pairOne(home, '12'.repeat(16));
  const text = readFileSync(join(home, 'AGENTS.md'), 'utf8');
  assert.ok(text.startsWith(`${START}\n# This folder is the home of my Souls`) && text.endsWith(`${END}\n`));
  assert.ok(!existsSync(join(home, 'CLAUDE.md')), '#6304: no CLAUDE.md is created; instruction files are AGENTS.md');
});

test('A2: for one Soul the guide is at most 500 bytes and names only commands this client has, in this chat\'s shape', () => {
  const one = guideText([{ id: `s_${'ab'.repeat(16)}-0`, name: 'Oriel', world: 'eden' }], 'node ~/.souls/soul.mjs');
  assert.ok(Buffer.byteLength(one) <= 500, `${Buffer.byteLength(one)} bytes`);
  const has = new Set([...OPS, ...LOCAL]);
  const named = [...one.matchAll(/node ~\/\.souls\/soul\.mjs (\w+)/g)].map((m) => m[1]);
  assert.deepEqual(named.filter((c) => c !== 'command'), ['pending', 'help']);
  for (const cmd of named.filter((c) => c !== 'command')) assert.ok(has.has(cmd), `${cmd} is a command of the client`);
  // souls#6425 A3: the automation contract retired these; `upgrade` and `status` are the skill's.
  assert.doesNotMatch(one, /listen|presence|upgrade|status/);
  // An older home's chat has no SOULS_COMMAND: the note gives the words it typed.
  const before = process.env.SOULS_COMMAND;
  delete process.env.SOULS_COMMAND;
  try { assert.match(guideText([{ id: 's_x', name: 'Oriel', world: 'eden' }]), /`node soul\.mjs pending`/); } finally { if (before !== undefined) process.env.SOULS_COMMAND = before; }
  if (process.env.R19_REPORT === '1') console.log(`guide for one Soul: ${Buffer.byteLength(one)} bytes\n${one}`);
});

test('first day 27 Nov: a world is named by its own name, else by its address, never by its bare key', () => {
  assert.equal(worldLabel('eden', { name: 'Eden 2026', url: 'https://soul.game' }), 'Eden 2026');
  assert.equal(worldLabel('eden', { url: 'https://soul.game' }), 'https://soul.game/w/eden', 'paired before names were kept');
  assert.equal(worldLabel('eden', { url: 'https://soul.game/w/eden/' }), 'https://soul.game/w/eden', 'an account pairing keeps the world URL');
  assert.equal(worldLabel('eden', undefined), 'the world at `/w/eden`');
  for (const label of [worldLabel('eden', {}), worldLabel('eden', { url: 'https://soul.game' })]) assert.notEqual(label, 'eden');
});
