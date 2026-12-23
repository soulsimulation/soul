// The directory and the gateway hand a token over once. A home that cannot keep it is told so by name before anything
// is asked, and the request waiting stays. Against a stand-in directory and gateway, a made-up token, a home of the
// test's own.

import '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { EventEmitter } from 'node:events';
import fs, { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { Readable } from 'node:stream';
import { after, test } from 'node:test';
import { takeHomeLock } from '../home/lock.mjs';
import { mintHelper } from '../creator/souls-god.mjs';
import { main as upgradeCommand, upgradeHome } from '../upgrade/upgrade.mjs';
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
/** A refusal is printed whole (a command prints 200 characters), and names no path and no token. */
const whole = (e, home) => { assert.ok(e.message.length <= 200, `${e.message.length}: ${e.message}`); assert.ok(!e.message.includes(home) && !e.message.includes(token), e.message); return true; };
const named = (home) => (e) => {
  assert.equal(e.code, 'home-unreadable', e.stack);
  assert.match(e.message, /^home-unreadable: make this home's folder `locks` one you can write to, then run the same command again: .*No token was asked for$/);
  whole(e, home);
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
  await assert.rejects(pair(args(home)), (e) => whole(e, home) && /^home-unreadable: run `doctor`, .*credentials\.json cannot be read/.test(e.message));
  rmSync(join(home, 'credentials.json'));
  writeFileSync(join(home, 'config.json'), '{');
  await assert.rejects(pair(args(home)), { code: 'home-unreadable' });
  rmSync(join(home, 'config.json'));
  if (SHUT.length > 1) {
    mkdirSync(join(home, 'locks'));
    chmodSync(home, 0o500);
    try { await assert.rejects(pair(args(home)), (e) => whole(e, home) && /^home-unreadable: make this home's folder one you can write to, .*\(EACCES\)/.test(e.message)); } finally { chmodSync(home, 0o700); }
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
    try { await assert.rejects(pair(args(home)), (e) => whole(e, above) && /^home-unreadable: make the folder this home goes in one you can write to, .*none cannot be written \(EACCES\)/.test(e.message)); } finally { chmodSync(above, 0o700); }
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

/** soulsimulation/soulsimulation#9556: this computer's rules refuse the client every write of files by `name`, for `times`;
 *  `only`: of these steps alone, with `code`. */
function rules(t, name, times = Infinity, only = ['openSync', 'writeFileSync', 'mkdirSync', 'renameSync'], code = 'EPERM') {
  const was = {};
  let left = times;
  for (const step of only) {
    was[step] = fs[step];
    fs[step] = (...a) => {
      const reads = step === 'openSync' && a[1] === 'r';
      if (!reads && typeof a[0] === 'string' && basename(a[0]).startsWith(name) && left-- > 0) throw Object.assign(new Error('refused by the test'), { code, syscall: step, path: a[0] });
      return was[step](...a);
    };
  }
  syncBuiltinESMExports();
  const end = () => { Object.assign(fs, was); syncBuiltinESMExports(); };
  t.after(end);
  return end;
}
for (const name of ['credentials.json', 'credentials.lock', 'config.json']) {
  test(`rules of this computer that refuse ${name}: pair stops before it asks, and says it is the owner's to allow`, async (t) => {
    const asked = world(t), home = homeAt(`rules-${name}`);
    mkdirSync(join(home, 'locks'));
    const end = rules(t, name);
    await assert.rejects(pair(args(home)), (e) => {
      assert.equal(e.message, `home-unreadable: run the same command again: ${name} could not be written (EPERM). Refused again: this computer's rules likely block it; tell your owner. No token was asked for`);
      return whole(e, home);
    });
    assert.deepEqual(asked, []);
    end();
    assert.equal((await pair(args(home))).soul, id);
    assert.equal(keptToken(home), token);
  });
}
test('a full disk that still takes an empty file: pair stops before it asks, says to make room, and leaves nothing', async (t) => {
  const asked = world(t), home = homeAt('full'), end = rules(t, 'credentials.json', Infinity, ['writeFileSync'], 'ENOSPC');
  await assert.rejects(pair(args(home)), (e) => whole(e, home) && /^home-unreadable: make room on this disk, .*credentials\.json cannot be written \(ENOSPC\)/.test(e.message));
  assert.deepEqual([asked, readdirSync(home).filter((f) => f.endsWith('.tmp'))], [[], []]);
  end();
  assert.equal((await pair(args(home))).soul, id);
});

/** The files of `home` that hold a token given to this test, but for credentials.json itself. */
const tokensIn = (home) => readdirSync(home, { withFileTypes: true }).filter((f) => f.isFile() && f.name !== 'credentials.json' && readFileSync(join(home, f.name), 'utf8').includes('.cdcd')).map((f) => f.name);
test('a login file that cannot be replaced: however often it is tried, no copy with the token stays beside it', async (t) => {
  const home = homeAt('rename');
  rules(t, 'credentials.json', Infinity, ['renameSync']);
  for (let k = 0; k < 2; k++) { world(t); await assert.rejects(pair(args(home)), { code: 'EPERM' }); }
  assert.deepEqual([tokensIn(home), readdirSync(home).filter((f) => f.startsWith('credentials'))], [[], []]);
  const former = formerHome('rename-former');
  world(t, { former: 's_ada' });
  assert.equal((await upgradeHome({ home: former, sleep: async () => {} })).souls[0].refused, 'EPERM');
  assert.deepEqual([tokensIn(former), readdirSync(former).filter((f) => f.startsWith('credentials'))], [[], ['credentials.json']]);
});
test('copies an earlier try left with a token in them go at the next write; one that may be another command\'s stays', async (t) => {
  const home = homeAt('left'), old = new Date(Date.now() - 120_000), gone = 2 ** 30;
  const put = (name, at) => { writeFileSync(join(home, name), token); if (at) utimesSync(join(home, name), at, at); };
  put('credentials.json.tmp', old); put(`credentials.json.${gone}.tmp`, old);
  const stay = [`credentials.json.${gone + 1}.tmp`, `credentials.json.${process.ppid}.tmp`, 'credentials.json.mine.tmp', 'credentials.json.bak'];
  put(stay[0]); for (const f of stay.slice(1)) put(f, old);
  world(t);
  assert.equal((await pair(args(home))).soul, id);
  assert.deepEqual(readdirSync(home).filter((f) => f.startsWith('credentials')).sort(), ['credentials.json', ...stay].sort());
});

test('a login file held for a moment only is no refusal', async (t) => {
  const home = homeAt('moment');
  world(t); rules(t, 'credentials.json', 2);
  assert.equal((await pair(args(home))).soul, id);
  assert.equal(keptToken(home), token);
});

/** A home with one Soul of the earlier client, Ada, to bring across. */
function formerHome(name) {
  const home = homeAt(name);
  mkdirSync(join(home, 'souls', 's_ada'), { recursive: true });
  writeFileSync(join(home, 'souls', 's_ada', 'memory.txt'), 'unaltered');
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { w: { url: `${directory}/w`, worldId: 'w' } }, souls: { s_ada: { name: 'Ada', world: 'w', state: 'active' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { s_ada: { w: { token: 'made-up-former' } } } }), { mode: 0o600 });
  return home;
}
const crossed = (home, { souls: [s] }) => {
  assert.equal(s.soul, id, JSON.stringify(s));
  assert.equal(keptToken(home), token);
  assert.equal(readFileSync(join(home, 'souls', id, 'memory.txt'), 'utf8'), 'unaltered');
};

for (const when of ['before it asks', 'while the owner answers']) {
  test(`upgrade takes no lock, so a locks folder shut ${when} stops no crossing`, async (t) => {
    world(t, { former: 's_ada' });
    const home = formerHome(`former-${when.split(' ')[0]}`), first = when === 'before it asks';
    if (first) shut(home, 'a file');
    crossed(home, await upgradeHome({ home, sleep: async () => {}, onAsk: () => { if (!first) shut(home, 'a file'); } }));
  });
}

test('upgrade in a home that cannot keep the token: refused before it asks, and it crosses once it can', async (t) => {
  const asked = world(t, { former: 's_ada' }), home = formerHome('former-rules'), end = rules(t, 'credentials.json');
  const [no] = (await upgradeHome({ home, sleep: async () => {} })).souls;
  assert.equal(no.refused, 'home-unreadable');
  assert.match(no.say, /^home-unreadable: run the same command again: credentials\.json could not be written \(EPERM\)/);
  assert.deepEqual(asked, []);
  end();
  crossed(home, await upgradeHome({ home, sleep: async () => {} }));
});

test('upgrade whose home cannot keep the token for some polls: those are left out, it says so once, and one approval is enough', async (t) => {
  const asked = world(t, { former: 's_ada' }), home = formerHome('former-moment'), held = [];
  let end = null, waits = 0;
  const out = await upgradeHome({ home, onAsk: () => { end = rules(t, 'credentials.json'); }, onHeld: (h) => held.push(h),
    sleep: async () => { if (++waits === 3) { assert.deepEqual(asked, ['/v1/pair/request'], 'no poll meanwhile'); end(); } } });
  crossed(home, out);
  assert.deepEqual(asked, ['/v1/pair/request', '/v1/pair/poll'], 'asked once');
  assert.deepEqual(held.map((h) => [h.formerly, /credentials\.json could not be written/.test(h.why)]), [['s_ada', true], ['s_ada', false]], 'as it begins and as it ends');
});

test('upgrade run again while such a crossing waits says what it waits for, and no more once that is mended', async () => {
  const home = formerHome('former-waits'), log = (...lines) => writeFileSync(join(home, 'upgrade.log'), lines.map((l) => JSON.stringify(l) + '\n').join(''));
  mkdirSync(join(home, 'upgrade')); writeFileSync(join(home, 'upgrade', 'finishing.json'), JSON.stringify({ pid: process.pid, at: Date.now() }));
  const approve = { step: 'approve', formerly: 's_ada', name: 'Ada', link: `${directory}/pair?code=1`, code: 'BCDF-GHJK' }, held = { step: 'held', formerly: 's_ada', name: 'Ada', say: 'what to do' };
  const again = () => upgradeCommand([], { cwd: dir, env: { SOULS_HOME: home } });
  log(approve, held);
  assert.deepEqual((await again()).held, [{ formerly: 's_ada', name: 'Ada', say: 'what to do' }]);
  log(approve, held, { ...held, say: null });
  const { held: none, asks } = await again();
  assert.deepEqual([none, asks.length], [undefined, 1]);
});

test('every command that takes a lock of the home is refused by the same name, with the system\'s code beside it', (t) => {
  for (const how of SHUT) {
    const home = homeAt(`lock-${SHUT.indexOf(how)}`), open = shut(home, how);
    t.after(() => { if (how !== 'a file') open(); });
    for (const name of ['turns', 'start-0', 'builds']) {
      assert.throws(() => takeHomeLock(home, name), (e) => e.code === 'home-unreadable' && e.lock === (how === 'a file' ? 'EEXIST' : 'EACCES') && /^home-unreadable: make this home's folder `locks` one/.test(e.message) && whole(e, home));
    }
  }
});
