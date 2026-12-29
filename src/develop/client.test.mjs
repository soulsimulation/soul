// `develop client`: what a world on this computer lacks, said before anything is fetched; and that what it gets comes from
// the owner's own site alone, checked, with the way back. No socket: the site and the world's own commands are stood in for.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { takeFrom } from '../upgrade/served.mjs';
import { client, ownNames } from './client.mjs';
import { help } from '../cli/souls.mjs';
import { commandPath } from '../cli/command-names.mjs';

const root = mkdtempSync(join(tmpdir(), 'develop-client-'));
after(() => rmSync(root, { recursive: true, force: true }));
const SITE = 'https://soul.example/w/eden', WORLD = 'http://127.0.0.1:7400/w/pond-village';
const bundle = (v) => Buffer.from(`const VERSION = "${v}";\nconst LINE = "soul";\nconst FILES = {};\n`);
const sha = (b) => createHash('sha256').update(b).digest('hex');
const got = (v) => ({ 'eden.mjs': bundle(v), 'skill.md': Buffer.from(`---\nversion: ${v}\n---\n`), 'replica.js': Buffer.from('js'), 'replica_bg.wasm': Buffer.from(`wasm ${v}`) });
const described = (v) => { const g = got(v), d = (n) => ({ name: n, version: v, sha256: sha(g[n]), bytes: g[n].length }); return { ...d('eden.mjs'), skill: d('skill.md'), files: [d('replica.js'), d('replica_bg.wasm')] }; };

/** A world's folder as run.sh leaves it, on client `v`; and an owner's own home. */
let n = 0;
function world(v = '0.6.40', site = WORLD) {
  const folder = join(root, `w${++n}`), home = join(folder, 'home', '.souls');
  mkdirSync(join(home, 'bin'), { recursive: true });
  for (const f of ['soul', 'god']) writeFileSync(join(folder, f), '#!/bin/sh\nexit 9\n', { mode: 0o700 });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ client: v, clientSite: site, worlds: { pond: { url: site } } }));
  writeFileSync(join(home, 'bin', 'eden.mjs'), bundle(v));
  return { folder, home };
}
function owner(site = SITE, v = '0.6.42') {
  const home = join(root, `o${++n}`, '.souls'); mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ client: v, ...(site ? { clientSite: site } : {}) }));
  return home;
}
const OWN = async () => ({ soul: ['act', 'look', 'sing'], soulPages: ['acts', 'songs'], god: ['about', 'customs', 'place'], godPages: ['kinds', 'movements'] });
const says = (o = {}) => async (program, words) => (words.at(-1) === 'no-such-command' ? { ok: false, code: 'unknown-command', detail: 'verbs' in o ? o.verbs : 'one of about, place' }
  : words[0] === 'god' ? { ok: true, topics: ['help kinds: a kind of your own'] } : 'soul' in o ? o.soul : { ok: true, topics: ['acts: what it can do'], commands: ['act', 'look'] });
const never = () => { throw new Error('nothing may be asked for or written here'); };

test('without --yes it says what the world lacks and what would be fetched, and writes nothing', async () => {
  const w = world(), before = readFileSync(join(w.home, 'config.json'), 'utf8'), asked = [];
  const a = await client([w.folder], { home: owner(), own: OWN, ask: says(), served: async (site) => { asked.push(site); return described('0.6.42'); }, files: never, take: never });
  assert.deepEqual(asked, [SITE]);
  assert.deepEqual(a.missing, { soul: ['sing'], soul_pages: ['songs'], god: ['customs'], god_pages: ['movements'] });
  assert.match(a.say, /has client 0\.6\.40; your own site serves 0\.6\.42\. Not known there: sing, god customs, help songs, god help movements\. On your owner's yes/);
  assert.equal(a.then, `develop client ${commandPath(w.folder)} --yes`); assert.ok(a.bytes > 0);
  assert.equal(readFileSync(join(w.home, 'config.json'), 'utf8'), before);
});

test('a list that was cut, or no answer, is said and never taken for a lack', async () => {
  const io = { home: owner(), own: OWN, served: async () => described('0.6.42') };
  const cut = await client([world().folder], { ...io, ask: says({ verbs: `one of ${'about, access, '.repeat(20)}`.slice(0, 200) }) });
  assert.equal(cut.missing.god, undefined); assert.deepEqual(cut.unread, ['god']);
  const none = await client([world().folder], { ...io, ask: async () => null });
  assert.deepEqual(none.missing, {}); assert.equal(none.unread.length, 4); assert.match(none.say, /did not say all it knows/);
});

test('--yes installs the client of the owner\'s own site, keeps the world\'s address and the one before', async () => {
  const w = world(), from = [], hands = [];
  const files = async (site) => { from.push(site); return got('0.6.42'); };
  const a = await client([w.folder, '--yes'], { home: owner(), own: never, ask: never, served: async () => described('0.6.42'), files,
    take: (o) => takeFrom({ ...o, hand: async (home, { command }) => { hands.push(command); return [{ soul: 's_1', started: true, ok: true }]; } }) });
  assert.deepEqual(from, [SITE]); assert.deepEqual(hands, [join(w.folder, 'soul')]);
  const cfg = JSON.parse(readFileSync(join(w.home, 'config.json'), 'utf8'));
  assert.equal(cfg.client, '0.6.42'); assert.equal(cfg.previousClient, '0.6.40'); assert.equal(cfg.clientSite, WORLD);
  assert.deepEqual(readFileSync(join(w.home, 'bin', 'eden.mjs')), bundle('0.6.42')); assert.ok(existsSync(join(w.home, 'bin', 'eden-0.6.40.mjs')));
  assert.equal(a.world_client, '0.6.42'); assert.match(a.say, /upgrade --rollback/);
  assert.ok(!existsSync(join(w.home, 'upgrade', 'auto.lock')), 'the lock is given back');
});

test('a client that does not start there is put back', async () => {
  const w = world(), hand = async () => [{ soul: 's_1', started: false, ok: false }];
  await assert.rejects(takeFrom({ home: w.home, from: SITE, command: join(w.folder, 'soul'), served: async () => described('0.6.42'), files: async () => got('0.6.42'), hand,
    revert: async (home, o) => { assert.equal(o.command, join(w.folder, 'soul')); return { revertedTo: o.from }; } }), { code: 'upgrade.did-not-start', message: /0\.6\.40 is back there/ });
});

test('a file that is not the published one changes nothing', async () => {
  const w = world(), before = readFileSync(join(w.home, 'config.json'), 'utf8');
  const files = async () => { throw Object.assign(new Error('eden.mjs: its hash is not the published one; nothing was written'), { code: 'upgrade.mismatch' }); };
  await assert.rejects(client([w.folder, '--yes'], { home: owner(), served: async () => described('0.6.42'), files }), { code: 'upgrade.mismatch' });
  assert.equal(readFileSync(join(w.home, 'config.json'), 'utf8'), before); assert.deepEqual(readFileSync(join(w.home, 'bin', 'eden.mjs')), bundle('0.6.40'));
});

test('no older client, no other place, no home of its own', async () => {
  const io = { own: OWN, ask: never, served: async () => described('0.6.42'), files: never, take: never };
  assert.match((await client([world('0.6.42').folder, '--yes'], { ...io, home: owner() })).say, /nothing to do/);
  const cases = [[['w'], 'develop-usage'], [[], 'develop-usage'], [[world().folder, 'https://elsewhere.example'], 'develop-usage'], [[root], 'develop-no-world'], [[world('0.6.40', SITE).folder], 'develop-no-world']];
  for (const [args, code] of cases) await assert.rejects(client(args, { ...io, home: owner(), served: never }), { code });
  const w = world();
  await assert.rejects(client([w.folder], { ...io, home: w.home, served: never }), { code: 'develop-own-client' });
  for (const home of [null, owner(null), owner('http://elsewhere.example/w/eden')]) await assert.rejects(client([w.folder], { ...io, home, served: never }), { code: 'develop-no-client' });
});

test('its own names are the ones its help and its commands have', async () => {
  const mine = await ownNames(() => help(null, null, undefined));
  for (const [k, has] of Object.entries({ soul: ['act', 'look', 'develop'], soulPages: ['acts', 'safety'], god: ['place', 'customs', 'undo'], godPages: ['kinds', 'movements'] })) for (const n of has) assert.ok(mine[k].includes(n), `${k}: ${n}`);
  // names alone, so that they can be held against another client's
  for (const l of Object.values(mine)) for (const n of l) assert.match(n, /^[a-z][a-z0-9-]*$/);
});

test('typed as a command it answers: the program names its own commands and does not wait for itself', () => {
  const w = world(), home = owner(), net = join(root, 'net.mjs');
  // the owner's own site, stood in for
  writeFileSync(net, `import https from 'node:https'; import { EventEmitter } from 'node:events'; import { Readable } from 'node:stream';
    https.request = (url, _o, took) => { const req = new EventEmitter(), body = String(url).endsWith('/v1/config') ? { soulClient: ${JSON.stringify(described('0.6.42'))} } : {};
      req.write = req.setTimeout = req.destroy = () => req;
      req.end = () => { setImmediate(() => took(Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), { statusCode: 200, headers: {}, headersDistinct: {} }))); return req; };
      return req; };`);
  const r = spawnSync(process.execPath, ['--import', pathToFileURL(net).href, fileURLToPath(new URL('../cli/souls.mjs', import.meta.url)), 'develop', 'client', w.folder],
    { cwd: root, encoding: 'utf8', timeout: 60_000, env: { PATH: process.env.PATH, HOME: join(home, '..'), SOULS_HOME: home } });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const a = JSON.parse(r.stdout);
  assert.deepEqual([a.ok, a.world_client, a.served, a.unread.length], [true, '0.6.40', '0.6.42', 4]);
});
