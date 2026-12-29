// soulsimulation/soulsimulation#10892: a first pairing kept by this computer's rules (a chat app's sandbox) before the card. Sockets and
// files that refuse as a sandbox does, no world and no home but the test's own.
import '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import fs, { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { SANDBOX_MESSAGE, firstAsk } from '../daemon/allow-ask.mjs';
import { mustKeep } from '../home/keeps.mjs';
import { firstInstall } from '../upgrade/served.mjs';
import { pairAddress } from './address.mjs';
import { aloneIn, keptOut } from './kept-out.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-kept-out-'));
after(() => removeDir(dir));
const skip = process.platform === 'win32' && 'Windows has no such refusal', url = 'http://world.example/w/eden/';
const homeAt = (name) => { mkdirSync(join(dir, name)); return join(dir, name, '.souls'); };
const failed = (syscall, code) => Object.assign(new Error(`${syscall} ${code}`), { code, syscall });
/** A request that failed as `cause` says, as fetchFresh throws it. */
const noWay = (cause) => async () => { throw Object.assign(new TypeError(`no connection to world.example (${cause.code}); check your connection, then run it again`, { cause }), { notConnected: true }); };
const thrown = (f) => Promise.resolve().then(f).then(() => assert.fail('it did not fail'), (e) => e);
/** The computer's answer to a connection to itself. */
function inward(t, code) {
  const was = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function () { this.connecting = true; setImmediate(() => this.destroy(failed('connect', code))); return this; };
  t.after(() => { net.Socket.prototype.connect = was; });
}
function asks(e, home, rule) {
  assert.deepEqual([e.code, e.rule], ['client-blocked', rule], e.stack);
  assert.ok(e.message.length <= 200 && /as it stands, and wait$/.test(e.message) && !/connection|one you can write/.test(e.message), e.message);
  for (const said of ['for your Soul, Fern, outside your app\'s sandbox', `in the folder ${home}`, 'http://world.example/w/eden', 'you can say yes without the listener', 'Fern is not made']) assert.ok(e.ask.includes(said), `${said}: ${e.ask}`);
  // what a yes covers and how it ends: the start page's own words
  const same = (s) => s.slice(s.indexOf('A yes covers'), s.indexOf('With a no')).replaceAll('<Name>', 'Fern');
  assert.ok(same(e.ask).length > 200);
  assert.equal(same(e.ask), same(SANDBOX_MESSAGE));
}

for (const rule of ['EPERM', 'EACCES']) {
  test(`a connection refused by a rule (${rule}): the question, naming the Soul, the world and the folder`, { skip }, async () => {
    const home = homeAt(`net-${rule}`), e = await thrown(() => pairAddress(url, noWay(failed('connect', rule))));
    asks(await keptOut(e, { home, name: 'Fern', url }), home, rule);
    const several = await thrown(() => pairAddress(url, noWay(Object.assign(new AggregateError([failed('connect', 'ENETUNREACH'), failed('connect', rule)]), { code: 'ENETUNREACH' }))));
    asks(await keptOut(several, { home, name: 'Fern', url }), home, rule);
  });
}

test('a name that does not resolve where a program may not even reach its own computer: a sandbox, so the question', { skip }, async (t) => {
  inward(t, 'EPERM');
  const home = homeAt('name'), e = await thrown(() => pairAddress(url, noWay(failed('getaddrinfo', 'ENOTFOUND'))));
  asks(await keptOut(e, { home, name: 'Fern', url }), home, 'EPERM');
});

test('a name that does not resolve otherwise stays what it is, and says what a sandbox would mean', { skip }, async (t) => {
  inward(t, 'ECONNREFUSED');
  const e = await keptOut(await thrown(() => pairAddress(url, noWay(failed('getaddrinfo', 'ENOTFOUND')))), { home: homeAt('lost'), name: 'Fern', url });
  assert.deepEqual([e.code, e.ask], ['pair-world-routing', undefined]);
  assert.match(e.message, /check your connection.*If this computer is online and the address is right, your app's sandbox is likely why/);
  assert.ok(e.message.length <= 300, 'the loader prints 300 characters');
});

test('a network that is not there says the same: a lost connection, or a sandbox', { skip }, async (t) => {
  inward(t, 'ECONNREFUSED');
  const both = Object.assign(new AggregateError([failed('connect', 'EHOSTUNREACH'), failed('connect', 'ENETUNREACH')]), { code: 'EHOSTUNREACH' });
  for (const [n, cause] of [failed('connect', 'ENETUNREACH'), both].entries()) {
    const e = await keptOut(await thrown(() => pairAddress(url, noWay(cause))), { home: homeAt(`away-${n}`), name: 'Fern', url });
    assert.deepEqual([e.code, e.ask], ['pair-world-routing', undefined]);
    assert.match(e.message, /check your connection.*If this computer is online and the address is right, your app's sandbox is likely why/);
  }
});

test('Linux: a network with nothing in it but the program is a sandbox\'s; one with a card is not, though it is offline', () => {
  const head = 'Inter-|   Receive  |  Transmit\n face |bytes packets|bytes packets\n', line = (n) => `${n.padStart(6)}: 0 0 0 0\n`;
  assert.equal(aloneIn(head + line('lo')), true);
  assert.equal(aloneIn(head + line('lo') + line('tunl0') + line('sit0')), true, 'the ones every new network gets');
  assert.equal(aloneIn(head + line('lo') + line('wlp69s0')), false);
  assert.equal(aloneIn(head + line('lo') + line('eth0')), false);
  assert.equal(aloneIn(''), false);
});

test('a site that is away is told as before', { skip }, async () => {
  for (const cause of [failed('connect', 'ECONNREFUSED'), failed('connect', 'ETIMEDOUT')]) {
    const e = await thrown(() => pairAddress(url, noWay(cause))), was = e.message;
    assert.equal((await keptOut(e, { home: homeAt(cause.code), name: 'Fern', url })).message, was);
  }
});

test('the first install keeps the cause too', { skip }, async (t) => {
  inward(t, 'EPERM');
  const home = homeAt('install'), at = 'http://127.0.0.1:1/w/eden', e = await thrown(() => firstInstall({ home, url: at }));
  assert.equal(e.code, 'upgrade.unreachable');
  const said = await keptOut(e, { home, name: 'Fern', url: at });
  assert.deepEqual([said.code, said.rule], ['client-blocked', 'EPERM']);
  assert.ok(said.ask.includes(`${at}, updates itself from there`));
});

for (const code of ['EPERM', 'EACCES', 'EROFS']) {
  test(`a folder of the user's own that a rule refuses (${code}), the home there or not yet: the question, no word of rights`, { skip }, async (t) => {
    const home = homeAt(`dir-${code}`), was = { mkdirSync: fs.mkdirSync, openSync: fs.openSync };
    const back = () => { Object.assign(fs, was); syncBuiltinESMExports(); };
    t.after(back);
    for (const there of [false, true]) {
      if (there) mkdirSync(home);
      for (const step of ['mkdirSync', 'openSync']) fs[step] = (...a) => { if (String(a[0]).startsWith(join(dir, `dir-${code}`))) throw Object.assign(failed(step, code), { path: a[0] }); return was[step](...a); };
      syncBuiltinESMExports();
      const e = await thrown(() => mustKeep(home));
      back();
      assert.equal(e.code, 'home-unreadable');
      asks(await keptOut(e, { home, name: 'Fern', url }), home, code);
    }
  });
}

test('a folder whose own rights are shut opens by no yes to a sandbox: told as before', { skip: skip || process.getuid?.() === 0 }, async (t) => {
  const home = homeAt('shut'), file = join(home, 'credentials.json');
  mkdirSync(home); writeFileSync(file, '{}');
  t.after(() => chmodSync(home, 0o700));
  chmodSync(file, 0o000);
  const unread = await keptOut(await thrown(() => mustKeep(home)), { home, name: 'Fern', url });
  chmodSync(file, 0o600); chmodSync(home, 0o500);
  const unwritten = await keptOut(await thrown(() => mustKeep(home)), { home, name: 'Fern', url });
  assert.deepEqual([unread.code, unread.ask, unwritten.code, unwritten.ask], ['home-unreadable', undefined, 'home-unreadable', undefined]);
});

test('without a name, and in a home that has other Souls, the question says so', { skip }, async () => {
  const home = homeAt('more');
  mkdirSync(home); writeFileSync(join(home, 'config.json'), '{}');
  const { ask } = await keptOut(await thrown(() => pairAddress(url, noWay(failed('connect', 'EPERM')))), { home, url });
  assert.match(ask, /^May I run one program for your Soul outside .*the worlds of any other Souls there, updates itself from the site it first came from,.*your Soul is not made\.$/);
});

test('a folder that may not be looked into: the question speaks of other Souls there, as nobody can say there are none', { skip: skip || process.getuid?.() === 0 }, (t) => {
  const home = homeAt('unseen');
  mkdirSync(home, { mode: 0o000 });
  t.after(() => chmodSync(home, 0o700));
  assert.match(firstAsk({ home, name: 'Fern', url }), /the worlds of any other Souls there/);
});

test('a world\'s builder and a cast get the same question in their own words, and a name that does not resolve no page that is not theirs', { skip }, async (t) => {
  const home = homeAt('builds'), gone = () => thrown(() => pairAddress(url, noWay(failed('connect', 'EPERM'))));
  const { ask } = await keptOut(await gone(), { home, url, builds: true });
  assert.match(ask, /^May I run one program, to build in http:\/\/world\.example\/w\/eden, outside your app's sandbox, .* its background part, which keeps the connection, .* With a no, I can't build there\.$/);
  assert.doesNotMatch(ask, /listener|Soul/);
  const cast = firstAsk({ home, url, names: ['Mira', 'Bo', 'Cass'] });
  assert.match(cast, /^May I run one program for your Souls, Mira, Bo and Cass, outside .* keeps them connected, .* or something they wait for happens .* With a no, they are not made\.$/);
  assert.equal(firstAsk({ home, url, names: ['Fern'] }), firstAsk({ home, name: 'Fern', url }), 'a cast of one is one Soul');
  inward(t, 'ECONNREFUSED');
  const e = await keptOut(await thrown(() => pairAddress(url, noWay(failed('getaddrinfo', 'ENOTFOUND')))), { home, url, builds: true });
  assert.match(e.message, /If this computer is online and the address is right, your app's sandbox is likely why: put `ask` to your owner as it stands, and wait$/);
  assert.deepEqual([e.code, e.ask, e.message.length <= 300], ['pair-world-routing', ask, true], 'the whole question, as a builder\'s guide has none');
});
