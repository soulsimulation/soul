// The directory and the gateway hand a token over once. A home that cannot keep it is told so by name before anything
// is asked, and the request waiting stays. Against a stand-in directory and gateway, a made-up token, a home of the
// test's own.

import '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { EventEmitter } from 'node:events';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { after, test } from 'node:test';
import { takeHomeLock } from '../home/lock.mjs';
import { mintHelper } from '../creator/souls-god.mjs';
import { upgradeHome } from '../upgrade/upgrade.mjs';
import { pairAsk, startWait } from './here.mjs';
import { pair } from './pair.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-shut-'));
after(() => removeDir(dir));
const grant = `soul-${'ab'.repeat(16)}-0`, id = `s_${'ab'.repeat(16)}-0`, token = `${grant}.${'cd'.repeat(32)}`;
const directory = 'http://127.0.0.1:1', gateway = 'ws://127.0.0.1:1/v2/ws';

/** The world, in place of `http.request` (no socket): it approves at once, and hands the token over at the first poll
 *  and never again. Gives the paths asked with a POST. */
function world(t, { onPoll, former } = {}) {
  const asked = [], was = http.request;
  let delivered = false;
  const answer = (path) => {
    if (path === '/v1/pair/request') return { code: 'BCDF-GHJK', link: `${directory}/pair?code=1`, interval: 1 };
    if (path === '/v1/pair/poll') {
      onPoll?.();
      if (delivered) return { refused: 'delivered' };
      delivered = true;
      return { token, grant, ...(former ? { former } : {}) };
    }
    if (path === '/v2/creator-helper') return { helper: `${'ef'.repeat(16)}-2`, token: 'made-up', expires_in: 1800 };
    return null;
  };
  http.request = (url, { method }, ok) => Object.assign(new EventEmitter(), { end() {
    if (method === 'POST') asked.push(url.pathname);
    const said = answer(url.pathname);
    setImmediate(() => ok(Object.assign(Readable.from([Buffer.from(JSON.stringify(said))]), { statusCode: said ? 200 : 404, statusMessage: '', headersDistinct: {} })));
  } });
  t.after(() => { http.request = was; });
  return asked;
}
const homeAt = (name) => { const home = join(dir, name, '.souls'); mkdirSync(home, { recursive: true }); return home; };
const args = (home) => ({ home, directory, world: 'w', gateway, device: 'd', label: 'l', name: 'Fern', unit: 1, sleep: async () => {} });
const keptToken = (home) => { try { return JSON.parse(readFileSync(join(home, 'credentials.json'), 'utf8')).souls[id].w.token; } catch { return null; } };
/** Each way a home's `folder` cannot be written: something else by its name, and a folder with no right to write. */
const SHUT = process.platform === 'win32' || process.getuid?.() === 0 ? ['a file'] : ['a file', 'no right'];
function shut(home, how) {
  const locks = join(home, 'locks');
  rmSync(locks, { recursive: true, force: true });
  if (how === 'a file') { writeFileSync(locks, ''); return () => rmSync(locks); }
  mkdirSync(locks); chmodSync(locks, 0o500);
  return () => chmodSync(locks, 0o700);
}
const named = (home) => (e) => {
  assert.equal(e.code, 'home-unreadable', e.stack);
  assert.ok(e.message.includes(join(home, 'locks')), e.message);
  assert.match(e.message, /could not keep the token, so it was not asked for/);
  assert.ok(!e.message.includes(token));
  return true;
};

for (const how of SHUT) {
  test(`a home whose locks folder cannot be written (${how}): pair stops by name before it asks, and pairs once it can`, async (t) => {
    const asked = world(t), home = homeAt(`ask-${SHUT.indexOf(how)}`), open = shut(home, how);
    t.after(() => { if (how !== 'a file') open(); });
    await assert.rejects(pair(args(home)), named(home));
    assert.deepEqual(asked, [], 'nothing was asked');
    await assert.rejects(pairAsk({ home, url: `${directory}/w?gateway=${gateway}`, name: 'Fern', label: 'l' }), named(home));
    assert.deepEqual(asked, [], 'nothing was asked by the command either');
    open();
    assert.equal((await pair(args(home))).soul, id);
    assert.equal(keptToken(home), token);
  });

  test(`a request that waits (${how}): the token is not asked for while the home cannot keep it, and the request stays`, async (t) => {
    const asked = world(t), home = homeAt(`wait-${SHUT.indexOf(how)}`);
    const held = { directory, world: 'w', gateway, url: `${directory}/w`, label: 'l', name: 'Fern', secret: 'ab'.repeat(32), link: `${directory}/pair?code=1`, code: 'BCDF-GHJK', interval: 1, polled: Date.now(), asked: Date.now(), pid: null };
    writeFileSync(join(home, 'pairing.json'), JSON.stringify(held));
    const open = shut(home, how);
    t.after(() => { if (how !== 'a file') open(); });
    const start = () => startWait({ home, within: 5, unit: 1, sleep: async () => {} });
    await assert.rejects(start(), named(home));
    assert.deepEqual(asked, [], 'no poll');
    assert.equal(JSON.parse(readFileSync(join(home, 'pairing.json'), 'utf8')).secret, held.secret, 'the request is kept');
    open();
    const answer = await start();
    assert.deepEqual([answer.step, answer.soul, keptToken(home)], ['approved', id, token]);
  });
}

test('a locks folder that goes bad while the answer is on its way: the token is kept all the same', async (t) => {
  const home = homeAt('late');
  world(t, { onPoll: () => { rmSync(join(home, 'locks'), { recursive: true, force: true }); writeFileSync(join(home, 'locks'), ''); } });
  assert.equal((await pair(args(home))).soul, id);
  assert.equal(keptToken(home), token);
});

test('a home whose own files cannot be read or written is refused the same way, and nothing of the check is left', async (t) => {
  const asked = world(t), home = homeAt('damaged');
  writeFileSync(join(home, 'credentials.json'), '{');
  await assert.rejects(pair(args(home)), { code: 'home-unreadable' });
  rmSync(join(home, 'credentials.json'));
  writeFileSync(join(home, 'config.json'), '{');
  await assert.rejects(pair(args(home)), { code: 'home-unreadable' });
  rmSync(join(home, 'config.json'));
  if (SHUT.length > 1) {
    mkdirSync(join(home, 'locks'));
    chmodSync(home, 0o500);
    try { await assert.rejects(pair(args(home)), (e) => e.code === 'home-unreadable' && e.message.includes(`${home} `) && /EACCES/.test(e.message)); } finally { chmodSync(home, 0o700); }
  }
  assert.deepEqual(asked, []);
  mkdirSync(join(home, 'locks'), { recursive: true });
  assert.equal((await pair({ ...args(home), until: Date.now() })).pending, true);
  assert.deepEqual(readdirSync(home).filter((f) => !['locks', '.gitignore'].includes(f)), []);
  assert.deepEqual(readdirSync(join(home, 'locks')), []);
});

test('a home not there yet is not made before the approval, and a folder it cannot be made in is refused by name', async (t) => {
  const asked = world(t), above = join(dir, 'none'), home = join(above, 'deeper', '.souls');
  mkdirSync(above);
  assert.equal((await pair({ ...args(home), until: Date.now() })).pending, true);
  assert.deepEqual([asked, readdirSync(above)], [['/v1/pair/request'], []]);
  if (SHUT.length > 1) {
    chmodSync(above, 0o500);
    try { await assert.rejects(pair(args(home)), (e) => e.code === 'home-unreadable' && e.message.includes(`${above} cannot be written (EACCES)`)); } finally { chmodSync(above, 0o700); }
    assert.equal(asked.length, 1, 'nothing more was asked');
  }
  assert.equal((await pair(args(home))).soul, id);
  assert.equal(keptToken(home), token);
});

test('a god\'s helper: its token is not asked for while the home cannot keep it', async (t) => {
  const asked = world(t), home = homeAt('god'), creator = `c_${'cd'.repeat(16)}-0`;
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { w: { gateway } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [creator]: { w: { token: `creator-${'cd'.repeat(16)}-0.${'ef'.repeat(32)}` } } } }), { mode: 0o600 });
  const open = shut(home, 'a file');
  await assert.rejects(mintHelper(home, creator, 30, 'c:kyard'), named(home));
  assert.deepEqual(asked, []);
  assert.ok(!existsSync(join(home, 'helpers.json')));
  open();
  assert.equal((await mintHelper(home, creator, 30, 'c:kyard')).seat, `c_${'ef'.repeat(16)}-2`);
});

for (const when of ['before it asks', 'while the owner answers']) {
  test(`upgrade, which pairs a former Soul again (locks shut ${when}): refused by name, no token asked for, and it crosses once the folder is mended`, async (t) => {
    const asked = world(t, { former: 's_ada' }), home = homeAt(`former-${when.split(' ')[0]}`);
    mkdirSync(join(home, 'souls', 's_ada'), { recursive: true });
    writeFileSync(join(home, 'souls', 's_ada', 'memory.txt'), 'unaltered');
    writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { w: { url: `${directory}/w`, worldId: 'w' } }, souls: { s_ada: { name: 'Ada', world: 'w', state: 'active' } } }));
    writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { s_ada: { w: { token: 'made-up-former' } } } }), { mode: 0o600 });
    let open = when === 'before it asks' ? shut(home, 'a file') : null;
    const upgrade = () => upgradeHome({ home, sleep: async () => {}, onAsk: () => { open ??= shut(home, 'a file'); } });
    const [no] = (await upgrade()).souls;
    assert.equal(no.refused, 'home-unreadable');
    assert.ok(no.say.includes(join(home, 'locks')), no.say);
    assert.deepEqual(asked, when === 'before it asks' ? [] : ['/v1/pair/request'], 'no poll');
    assert.equal(JSON.parse(readFileSync(join(home, 'credentials.json'), 'utf8')).souls.s_ada.w.token, 'made-up-former');
    open();
    assert.equal((await upgrade()).souls[0].soul, id);
    assert.equal(keptToken(home), token);
    assert.equal(readFileSync(join(home, 'souls', id, 'memory.txt'), 'utf8'), 'unaltered');
  });
}

test('every command that takes a lock of the home is refused by the same name, with the system\'s code beside it', (t) => {
  for (const how of SHUT) {
    const home = homeAt(`lock-${SHUT.indexOf(how)}`), open = shut(home, how);
    t.after(() => { if (how !== 'a file') open(); });
    for (const name of ['turns', 'start-0', 'builds']) {
      assert.throws(() => takeHomeLock(home, name), (e) => e.code === 'home-unreadable' && e.lock === (how === 'a file' ? 'EEXIST' : 'EACCES') && e.message.includes(join(home, 'locks')));
    }
  }
});
