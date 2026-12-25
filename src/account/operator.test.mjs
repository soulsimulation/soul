// An operator of a site in the client: its login asks for that alone, a world is edited as one only where the command
// says so, and what the site answers decides. The site here is a stand-in for the directory's and the gateway's HTTP;
// their own side is the engine's (`directoryd` tests/, `gatewayd/tests/operator.rs`).
import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { accountCommand, accountList, connectedAccounts, hasAccount } from './account.mjs';
import { LEFT_MS, SURE_MS, asOperator, operatorMay, operatorToken, operatorWorldOf } from './operator.mjs';
import { isOperator } from './operator-id.mjs';

void TEST_HOME;
const SCOPE = '3c'.repeat(16), OPERATOR = `creator-${SCOPE}-${2 ** 45}`, SITE = 'https://site.example';
const secret = (n) => String(n).padStart(64, '0');

/** A site with the worlds eden and mars, where the account behind `sacct_op` is an operator while `site.role`. */
function site() {
  const s = { role: true, up: true, old: false, tokens: 0, asked: [] };
  const json = (status, body) => Response.json(body, { status });
  s.fetch = async (url, init = {}) => {
    const at = new URL(url), auth = new Headers(init.headers).get('authorization');
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    s.asked.push({ path: at.pathname, auth, body });
    if (at.origin !== SITE || !s.up) throw new TypeError('fetch failed');
    const boot = /^\/w\/([a-z0-9-]+)\/v1\/bootstrap$/.exec(at.pathname);
    if (boot) return ['eden', 'mars'].includes(boot[1]) ? json(200, { world: boot[1], directory: '/', gateway: `/w/${boot[1]}/v2/ws` }) : json(404, {});
    if (at.pathname.endsWith('/v1/config')) return json(200, { worldName: at.pathname.includes('eden') ? 'Eden 2026' : 'Mars' });
    if (at.pathname === '/v1/agent/account/login') return json(200, { approvalURL: `${SITE}/pair?request=aq_1`, intervalSeconds: 0, request: { id: 'aq_1', confirm: 'K7QX', ...(body.operator && !s.old ? { operator: true } : {}) } });
    if (at.pathname === '/v1/agent/account/requests/poll') return json(200, { request: { status: 'ready' }, token: 'sacct_op', account: { id: 'acct_1' } });
    if (at.pathname === '/v1/agent/account/logout') return s.ended ? json(401, { refused: 'account.expired' }) : json(200, { ok: true });
    if (at.pathname.endsWith('/v2/creator-token')) {
      if (auth !== 'Bearer operator:sacct_op') return json(401, { refused: 'session-refused' });
      if (s.role === null) return json(503, { refused: 'directory-unavailable', detail: 'whether this account is an operator could not be asked just now, so nothing was allowed: try again in a few seconds' });
      if (!s.role) return json(403, { refused: 'not-an-operator', detail: 'this account is no operator of this site' });
      return json(200, { token: `${OPERATOR}.${secret(++s.tokens)}`, grant: OPERATOR, expires_in: 900, as: 'operator' });
    }
    return json(404, { refused: 'not-found' });
  };
  s.io = { send: s.fetch, get: s.fetch };
  return s;
}
const newHome = () => mkdtempSync(join(tmpdir(), 'souls-operator-'));
const connected = async (s, home = newHome()) => { await accountCommand(home, 'login', [`${SITE}/w/eden/`, '--operator', '--wait'], s.io); return home; };
const refused = (code) => (e) => { assert.equal(e.code, code, e.message); return true; };
const credentials = (home) => JSON.parse(readFileSync(join(home, 'credentials.json'), 'utf8'));

test('an operator\'s login asks for that alone, and is no login for Souls', async () => {
  const s = site(), home = newHome();
  const step = await accountCommand(home, 'login', [`${SITE}/w/eden/`, '--operator'], s.io);
  assert.equal(step.step, 'approve-account');
  assert.match(step.then, /can edit every world of the site/);
  assert.equal(s.asked.find((a) => a.path === '/v1/agent/account/login').body.operator, true);
  const done = await accountCommand(home, 'login', ['--operator', '--wait'], s.io);
  assert.deepEqual([done.connected, done.alias, done.operator], [true, 'operator', true]);
  assert.deepEqual(connectedAccounts(home).accounts, [{ alias: 'operator', account: 'acct_1', origin: SITE, active: false, operator: true }]);
  assert.equal(hasAccount(home), false, 'a new Soul still needs its own approval');
  await assert.rejects(accountList(home, 'operator', s.io), refused('account-operator-only'));
  await assert.rejects(accountCommand(home, 'accounts', ['--use', 'operator'], s.io), refused('account-operator-only'));
  await assert.rejects(accountCommand(home, 'login', [`${SITE}/w/eden/`, '--as', 'operator'], s.io), refused('account-alias-in-use'));
  // An ordinary login asks for no such thing.
  const plain = site();
  await accountCommand(newHome(), 'login', [`${SITE}/w/eden/`], plain.io);
  assert.equal('operator' in plain.asked.find((a) => a.path === '/v1/agent/account/login').body, false);
});

test('a site that knows no operators is not asked on: it would connect an ordinary agent', async () => {
  const s = site(), home = newHome();
  s.old = true;
  await assert.rejects(accountCommand(home, 'login', [`${SITE}/w/eden/`, '--operator', '--wait'], s.io), refused('operator-unknown-here'));
  assert.equal(s.asked.some((a) => a.path.endsWith('/poll')), false);
  assert.deepEqual(connectedAccounts(home).accounts, []);
});

test('a world by its name, in a home of its own, and the answer says as whom', async () => {
  const s = site(), home = await connected(s);
  const at = await asOperator(home, 'Eden', s.io);
  assert.equal(at.home, join(home, 'operator', 'eden'));
  assert.equal(at.seat, `c_${SCOPE}-${2 ** 45}`);
  assert.equal(at.acting, 'as an operator of this site, in Eden 2026, not as its creator');
  assert.equal(operatorWorldOf(at.home), 'eden');
  assert.equal(operatorWorldOf(home), null);
  assert.deepEqual(credentials(home).souls ?? {}, {}, 'nothing of it among the home\'s own seats');
  if (process.platform !== 'win32') assert.equal(statSync(join(at.home, 'credentials.json')).mode & 0o777, 0o600);
  assert.equal((await asOperator(home, `${SITE}/w/mars/`, s.io)).home, join(home, 'operator', 'mars'));
  await assert.rejects(asOperator(home, undefined, s.io), refused('usage'));
  await assert.rejects(asOperator(home, '../eden', s.io), refused('operator-world'));
  await assert.rejects(asOperator(home, 'https://other.example/w/eden/', { send: s.fetch, get: async () => Response.json({ world: 'eden', directory: '/', gateway: '/w/eden/v2/ws' }) }), refused('operator-other-site'));
  await assert.rejects(asOperator(newHome(), 'eden', s.io), refused('operator-login-first'));
});

test('a world whose creator\'s seat is here is not edited as an operator', async () => {
  const s = site(), home = await connected(s);
  const c = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')), mine = `c_${SCOPE}-0`;
  writeFileSync(join(home, 'config.json'), JSON.stringify({ ...c, worlds: { eden: { url: `${SITE}/w/eden/`, gateway: 'wss://site.example/w/eden/v2/ws' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ ...credentials(home), souls: { [mine]: { eden: { token: `creator-${SCOPE}-0.${secret(9)}` } } } }), { mode: 0o600 });
  await assert.rejects(asOperator(home, 'eden', s.io), refused('operator-own-world'));
  assert.equal(s.tokens, 0, 'nothing was asked for');
  assert.equal((await asOperator(home, 'mars', s.io)).world, 'mars');
});

test('a token is used for minutes, then the next is asked for; a role taken away is told at the next command', async () => {
  const s = site(), home = await connected(s);
  let t = 1_000_000;
  const io = { ...s.io, now: () => t }, { home: at } = await asOperator(home, 'eden', io);
  await asOperator(home, 'eden', io);
  assert.equal(s.tokens, 1);
  t += SURE_MS;
  await asOperator(home, 'eden', io);
  assert.equal(s.tokens, 2, 'a command asks again by and by');
  t += 900_000 - LEFT_MS;
  assert.equal((await operatorToken(at, io)).token.endsWith(secret(2)), true, 'the background process goes on with what it has');
  t += 1;
  assert.equal((await operatorToken(at, io)).token.endsWith(secret(3)), true);
  t += SURE_MS;
  s.role = false;
  await assert.rejects(asOperator(home, 'eden', io), (e) => refused('not-an-operator')(e) && /no operator of this site/.test(e.message));
  s.role = null;
  await assert.rejects(asOperator(home, 'eden', io), (e) => refused('directory-unavailable')(e) && /nothing was allowed/.test(e.message));
  s.up = false;
  await assert.rejects(operatorToken(at, { ...io, most: 0 }), refused('operator-unreachable'));
});

test('an answer that is not an operator\'s own is never used', async () => {
  const s = site(), home = await connected(s), creator = `creator-${SCOPE}-0`;
  for (const answer of [{ token: `${creator}.${secret(1)}`, grant: creator, expires_in: 900 }, { token: `${creator}.${secret(1)}`, grant: creator, expires_in: 900, as: 'operator' }, { token: `${creator}.${secret(1)}`, grant: OPERATOR, expires_in: 900, as: 'operator' }]) {
    const send = (url, init) => (String(url).endsWith('/v2/creator-token') ? Response.json(answer) : s.fetch(url, init));
    await assert.rejects(asOperator(home, 'eden', { send, get: s.fetch }), refused('operator-answer'));
  }
  assert.equal(existsSync(join(home, 'operator', 'eden', 'credentials.json')), false);
});

test('a logout takes every world\'s seat with it', async () => {
  const s = site(), home = await connected(s), { home: at } = await asOperator(home, 'eden', s.io);
  await accountCommand(home, 'logout', ['--as', 'operator'], s.io);
  assert.deepEqual([connectedAccounts(home).accounts, credentials(at)], [[], {}]);
  await assert.rejects(asOperator(home, 'eden', s.io), refused('operator-login-first'));
});

test('a connection that ended by itself is logged out here as any other, and says how to connect anew', async () => {
  const s = site(), home = await connected(s);
  s.ended = true;
  const gone = { ...s.io, send: async (at, o) => (new URL(at).pathname.endsWith('/v2/creator-token') ? { ok: false, status: 401, json: async () => ({ refused: 'session-refused' }) } : s.io.send(at, o)) };
  await assert.rejects(asOperator(home, 'eden', gone), (e) => e.code === 'session-refused' && /ended after 30 days.*--operator --again/.test(e.detail ?? e.message));
  await accountCommand(home, 'logout', ['--as', 'operator'], s.io);
  assert.deepEqual(connectedAccounts(home).accounts, []);
});

test('what is the creator\'s alone is not asked for', () => {
  for (const asked of [{ pair: 'x' }, { start: true }, { directory: '/v1/worlds/visitors' }, ...['pending', 'ack', 'prayers', 'aside', 'answer'].map((op) => ({ req: { op } })), { build: { act: 'claim', helper: true } }]) assert.throws(() => operatorMay(asked), refused('operator-edits-only'));
  for (const asked of [{ req: { op: 'edit' } }, { req: { op: 'undo' } }, { req: { op: 'upload' } }, { req: { op: 'export' } }, { build: { act: 'claims' } }]) operatorMay(asked);
});

test('an operator\'s id is told from a creator\'s and a helper\'s', () => {
  for (const id of [OPERATOR, `c_${SCOPE}-${2 ** 45 + 7}`, `${SCOPE}.${2 ** 45}`]) assert.equal(isOperator(id), true, id);
  for (const id of [`creator-${SCOPE}-0`, `${SCOPE}-${2 ** 45 - 1}`, `${SCOPE}-${2 ** 44 + 9}`, `${SCOPE}-${2 ** 45 + 2 ** 44}`, '', null]) assert.equal(isOperator(id), false, String(id));
});
