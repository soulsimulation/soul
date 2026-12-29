// A command, a note or an answer meant for one Soul never reaches another, also when the one meant is not here any more.
// Every home is made up here. No daemon, network or world.
import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { commandFirst, local, requestOf } from '../cli/souls.mjs';
import { accountPair, soulProfile, soulRevoke } from '../account/account.mjs';
import { runFast } from '../mcp/door.mjs';
import { actingAs, keepAddressed } from './acting.mjs';
import { chooseSoul, dashboard, homeCommand, listSouls } from './commands.mjs';
import { reapReason } from './daemons.mjs';
import { soulsHere } from './guide.mjs';
import { idToday, soulRows } from './home.mjs';
import { takenAnswer } from './taken.mjs';

const A = 's_' + 'ab'.repeat(16) + '-1', B = 's_' + 'ab'.repeat(16) + '-2', C = 's_' + 'ab'.repeat(16) + '-3';
function fixture(t, other = 'Bea', first = B) {
  const home = mkdtempSync(join(realpathSync(tmpdir()), 'actors-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const put = (file, value) => writeFileSync(join(home, file), JSON.stringify(value), { mode: 0o600 });
  const paired = (...ids) => put('credentials.json', { souls: Object.fromEntries(ids.map((id) => [id, { room: { token: 'x' } }])) });
  put('config.json', { default: first, souls: { [A]: { name: 'Ada' }, [B]: { name: other } } });
  put('aliases.json', { version: 'souls-aliases/1', ids: { s_former: A } });
  paired(A, B);
  const read = (...words) => requestOf(commandFirst(words, () => listSouls(home)), {});
  const select = (name, ids = [B]) => chooseSoul(home, name, ids);
  return { home, paired, read, select };
}
const absent = { code: 'no-such-soul' };

test('an unavailable id cannot be replaced by a display name, even after the folder is gone', (t) => {
  const { home, paired, select, read } = fixture(t, A, A);
  assert.equal(select(A, [A, B]), A, 'an id is its own Soul, whatever another is called');
  assert.equal(select('ada', [A, B]), A);
  assert.equal(read('Ada', 'say', 'hello').soul, A);
  mkdirSync(join(home, 'souls', A), { recursive: true });
  paired(B);
  for (const by of [A, 'Ada', undefined, read('Ada', 'say', 'hello').soul]) assert.throws(() => select(by), absent);
  assert.equal(select(B), B);
  rmSync(join(home, 'souls', A), { recursive: true });
  assert.throws(() => select(A), absent);
  assert.equal(read(A, 'say', 'hello').refused, 'unknown-command');
  assert.deepEqual([listSouls(home)[0].name, listSouls(home)[0].nameReadsAsId], [null, A], 'the list still tells the actual name');
});

test('neither an alias nor an unknown canonical id becomes another Soul by name', (t) => {
  for (const word of ['s_former', 'S_FORMER', C, C.toUpperCase()]) {
    const { paired, select, read } = fixture(t, word);
    paired(B);
    assert.throws(() => select(word), absent);
    assert.equal(read(word, 'act', 'wave').refused, 'unknown-command');
    assert.equal(select(B), B);
  }
});

test('a name shared across worlds stays ambiguous while one Soul is unavailable', (t) => {
  const { select } = fixture(t, 'ADA');
  assert.throws(() => select('ada'), { code: 'which-soul' });
  assert.equal(select(B), B);
});

test('ordinary names, old ids, the default and the sole eligible Soul still work', (t) => {
  const { select } = fixture(t, 's_blue');
  for (const word of [B, 's_blue', 'S_BLUE', undefined]) assert.equal(select(word), B);
  for (const word of [A, 'Ada', 'aDa', 's_former']) assert.equal(select(word, [A, B]), A);
  assert.equal(fixture(t, 'Bea', null).select(undefined), B);
});

test('a local note is refused before another Soul can receive it', async (t) => {
  const { home, read, paired } = fixture(t, A);
  mkdirSync(join(home, 'souls', A), { recursive: true });
  paired(B);
  await assert.rejects(local(read('Ada', 'remember', '--self', 'hello'), home, {}), absent);
});

test('a chat stays bound over unpairing until it names a Soul again', (t) => {
  const { home, paired, read } = fixture(t);
  const name = (who) => keepAddressed(home, { session_id: 'sample', prompt: who + ': hello' });
  const acting = (...words) => actingAs(home, read(...words), words, { CODEX_THREAD_ID: 'sample' })?.refused?.code;
  name('Ada');
  assert.equal(acting('say', 'hello'), 'which-soul');
  paired(B);
  assert.equal(acting('say', 'hello'), 'no-such-soul');
  assert.equal(acting('remember', '--self', 'hello'), 'no-such-soul');
  assert.equal(acting('Bea', 'say', 'hello'), undefined);
  paired(A, B);
  assert.equal(acting('say', 'hello'), 'which-soul');
  assert.equal(acting('remember', '--self', 'hello'), 'which-soul');
  assert.equal(acting('listening', 'yes'), 'which-soul');
  assert.equal(acting('schedule', 'remove', '1'), 'which-soul');
  assert.equal(acting('schedule', 'list'), undefined);
  assert.equal(acting('listening'), undefined);
  assert.equal(acting('look'), undefined);
  paired(B);
  name('Bea');
  assert.equal(acting('say', 'hello'), undefined);
});

test('the intended Soul can be used again on return and the other Soul remains reachable', (t) => {
  const { home, paired, select } = fixture(t, A);
  mkdirSync(join(home, 'souls', A), { recursive: true });
  paired(B);
  assert.throws(() => select(A), absent);
  paired(A, B);
  assert.equal(select(A, [A, B]), A);
  assert.equal(select('Ada', [A, B]), A);
  assert.equal(select(B, [A, B]), B);
});

test('a stale default or an empty explicit selector never chooses a namesake', (t) => {
  const { select } = fixture(t, 'Former', 'Former');
  assert.throws(() => select(undefined), absent);
  assert.throws(() => select(''), absent);
  assert.equal(select('Former'), B);
});

test('check all named Souls before keeping a listening answer for any', async (t) => {
  const { home, read, paired } = fixture(t);
  mkdirSync(join(home, 'souls', A), { recursive: true });
  paired(B);
  await assert.rejects(local(read('Bea,Ada', 'listening', 'yes'), home, {}), absent);
  const file = (id) => join(home, 'souls', id, 'listening.json');
  for (const id of [A, B]) assert.equal(existsSync(file(id)), false);
  paired(A, B);
  assert.equal((await local(read('Bea,Ada', 'listening', 'yes'), home, {})).souls.length, 2);
  for (const id of [A, B]) assert.equal(existsSync(file(id)), true);
});

test('a chat stays with its paired Soul when the old default can still answer as a resident', (t) => {
  const { home, read, paired } = fixture(t);
  keepAddressed(home, { session_id: 'sample', prompt: 'Ada: hello' });
  mkdirSync(join(home, 'souls', B), { recursive: true });
  paired(A);
  const acting = (...words) => actingAs(home, read(...words), words, { CODEX_THREAD_ID: 'sample' })?.refused?.code;
  assert.equal(acting('say', 'hello'), 'which-soul');
  assert.equal(acting('remember', '--self', 'hello'), 'which-soul');
  assert.equal(acting('Ada', 'say', 'hello'), undefined);
});

test('the fast tool refuses a missing id before keeping an answer for a namesake', async (t) => {
  const { home, paired } = fixture(t, A);
  paired(B);
  const { fast, answer } = await runFast([A, 'listening', 'yes'], { home, env: {} });
  assert.ok(fast);
  assert.equal(answer.ok, false);
  assert.equal(existsSync(join(home, 'souls', B, 'listening.json')), false);
});

test('the refusal says who is meant, that nothing was done, and what to do', (t) => {
  const { home, paired, select } = fixture(t, 'Bea', A);
  mkdirSync(join(home, 'souls', A), { recursive: true });
  paired(B);
  const said = (by) => { try { select(by); } catch (e) { return e.message; } return null; };
  assert.equal(said('Ada'), 'no-such-soul: "Ada" is not paired on this computer now: nothing was done, for it or for another Soul. Choose a Soul from `list`');
  assert.match(said(undefined), /this computer's default Soul, "Ada", is not paired/);
  assert.match(said(C), /is no Soul of this computer/);
});

test('two Souls of one name: the refusal gives the ids, and each id works', (t) => {
  const { select } = fixture(t, 'ADA');
  assert.throws(() => select('Ada', [A, B]), (e) => e.code === 'which-soul' && e.souls.join() === [A, B].join());
  assert.deepEqual([select(A, [A, B]), select(B, [A, B])], [A, B]);
});

const directory = 'https://example.invalid', url = `${directory}/w/garden/`, grant = (id) => `soul-${id.slice(2)}`;
/** The home with a connected account that lists `souls`; `sent` holds each path asked and its body. */
function account(t, souls, other = A) {
  const f = fixture(t, other), sent = [], file = (n) => join(f.home, n), edit = (n, more) => writeFileSync(file(n), JSON.stringify({ ...JSON.parse(readFileSync(file(n), 'utf8')), ...more }), { mode: 0o600 });
  f.paired(B);
  edit('config.json', { activeAccount: 'main', accounts: { main: { origin: directory, url, accountId: 'acct_owner' } }, worlds: { garden: { url } } });
  edit('credentials.json', { accounts: { main: { token: 'x' } } });
  const answer = (b) => ({ ok: true, status: 200, json: async () => b });
  const send = async (at, o) => { sent.push([new URL(at).pathname, JSON.parse(o.body)]); return answer({ account: { id: 'acct_owner' }, souls }); };
  return { ...f, sent, io: { send, get: async () => answer({ world: 'garden', directory: '/', gateway: '/w/garden/v2/ws' }) } };
}

test('revoke and adopt by an id the account does not have reach no namesake', async (t) => {
  const { home, sent, io } = account(t, [{ id: grant(B), name: A, world: 'garden' }]);
  await assert.rejects(soulRevoke(home, A, io), { code: 'not-yours' });
  await assert.rejects(accountPair(home, A, url, io), { code: 'not-yours' });
  assert.deepEqual([...new Set(sent.map(([path]) => path))], ['/v1/agent/account'], 'the list was read and nothing else was asked');
  assert.equal((await soulRevoke(home, B, io)).soul.id, grant(B));
});

test('export and retire of a Soul that is gone take no other', async (t) => {
  for (const other of [A, 'Ada']) {
    const { home, paired } = fixture(t, other), out = join(home, '..', `out-${Math.random().toString(36).slice(2)}`);
    mkdirSync(join(home, 'souls', A), { recursive: true });
    mkdirSync(join(home, 'souls', B), { recursive: true });
    paired(B);
    const before = readFileSync(join(home, 'credentials.json'), 'utf8');
    for (const word of [A, 'Ada']) {
      await assert.rejects(homeCommand(home, 'export', [word, '--out', out]), (e) => ['no-token', 'which-soul'].includes(e.code), `${word}: ${other}`);
      // with no account connected there is nobody else to ask, and B's own world was not asked
      await assert.rejects(homeCommand(home, 'retire', [word]), (e) => ['account-not-connected', 'which-soul'].includes(e.code), `${word}: ${other}`);
    }
    assert.equal(existsSync(out), false);
    assert.equal(readFileSync(join(home, 'credentials.json'), 'utf8'), before);
    assert.ok(existsSync(join(home, 'souls', B)));
  }
});

test('a chat whose Soul is gone is told so in plain words, with no other Soul to try', async (t) => {
  const { home, paired } = fixture(t);
  mkdirSync(join(home, 'souls', A), { recursive: true });
  keepAddressed(home, { session_id: 'sample', prompt: 'Ada: hello' });
  paired(B);
  const { answer } = await runFast(['say', 'hello'], { home, env: { CODEX_THREAD_ID: 'sample' } });
  assert.deepEqual([answer.ok, answer.code, 'try' in answer], [false, 'no-such-soul', false]);
  assert.match(answer.detail, /^Ada, the Soul this chat was for, is not paired on this computer now: nothing was done/);
});

test('adopt, revoke and retire by an earlier id, in any case, or by an id kept in the settings, reach no namesake', async (t) => {
  for (const word of ['s_former', 'S_FORMER', 's_old']) {
    const called = word.toLowerCase(), listed = { id: grant(B), name: called, world: 'garden' }, { home, sent, io } = account(t, [listed], called);
    const config = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8'));
    writeFileSync(join(home, 'config.json'), JSON.stringify({ ...config, souls: { ...config.souls, s_old: { name: 'Cy' } } }), { mode: 0o600 });
    for (const args of [['adopt', word, url], ['revoke', word], ['retire', word]]) {
      await assert.rejects(homeCommand(home, args[0], args.slice(1), { io }), { code: 'not-yours' }, args.join(' '));
    }
    assert.deepEqual([...new Set(sent.map(([path]) => path))], ['/v1/agent/account'], `${word}: the list was read and nothing else was asked`);
    // by its own id the same Soul is reached, and the way back names it by an id too
    const gone = await homeCommand(home, 'revoke', [B], { io });
    assert.deepEqual([gone.soul.id, gone.next.includes(grant(B))], [grant(B), true]);
  }
});

test('an earlier id is adopted, revoked and retired as the Soul it is', async (t) => {
  const { home, sent, io } = account(t, [{ id: grant(A), name: 'Ada', world: 'garden' }, { id: grant(B), name: 's_former', world: 'garden' }], 's_former');
  for (const command of ['revoke', 'retire']) await homeCommand(home, command, ['s_former'], { io });
  await homeCommand(home, 'adopt', ['s_former', url], { io }).catch(() => null); // the made-up account gives no login
  assert.deepEqual(sent.filter(([path]) => path !== '/v1/agent/account').map(([, body]) => body.soul), [grant(A), grant(A), grant(A)]);
});

test('a retired Soul leaves its name to a living one', (t) => {
  const { home, paired, select } = fixture(t, 'Ada');
  mkdirSync(join(home, 'souls', A), { recursive: true });
  paired(B);
  assert.throws(() => select('Ada'), { code: 'which-soul' });
  const config = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8'));
  config.souls[A].retiredAt = '2026-12-01T00:00:00.000Z';
  writeFileSync(join(home, 'config.json'), JSON.stringify(config), { mode: 0o600 });
  assert.equal(select('Ada'), B);
  assert.throws(() => select(A), absent);
});

/** A home brought over from the earlier client: Ada's row is under her earlier id; Bea is a Soul of another world. */
function upgraded(t, other, ownFirst) {
  const made = fixture(t, other), file = join(made.home, 'config.json');
  const early = { s_former: { id: 's_former', name: 'Ada', world: 'room', account: 'river', state: 'active' } }, rest = { [B]: { id: B, name: other, world: 'garden' }, [C]: { id: C, name: 'Cy' } };
  const put = (souls) => writeFileSync(file, JSON.stringify({ default: C, worlds: { room: { url: 'https://souls.example/w/room/' }, garden: { url: 'https://souls.example/w/garden/' } }, souls }), { mode: 0o600 });
  put({ ...early, ...rest });
  made.paired(A, B, C);
  for (const id of [A, B, C]) mkdirSync(join(made.home, 'souls', id), { recursive: true });
  const rename = async (name) => {
    await soulProfile(made.home, A, ['name', name], { send: async () => ({ ok: true, json: async () => ({ profile: { name } }) }) });
    if (ownFirst) { const { souls } = JSON.parse(readFileSync(file, 'utf8')); put({ [A]: souls[A], ...early, ...rest }); }
  };
  return { ...made, rename, row: () => listSouls(made.home).find((s) => s.id === A) };
}

for (const ownFirst of [false, true]) {
  const order = ownFirst ? 'its row before the earlier one' : 'its row after the earlier one';
  test(`a Soul renamed after an upgrade goes by its new name alone, ${order}`, async (t) => {
    const { home, rename, row, select } = upgraded(t, 'Bea', ownFirst);
    assert.deepEqual([row().name, select('Ada', [A, B, C])], ['Ada', A], 'the carried name, until it is changed');
    await rename('Saffron');
    assert.equal(row().name, 'Saffron');
    for (const word of ['saffron', A, 's_former']) assert.equal(select(word, [A, B, C]), A, word);
    assert.throws(() => select('Ada', [A, B, C]), absent);
    // the same row for whatever else reads it: the new name, and what only the earlier row holds
    assert.deepEqual([takenAnswer(home, A).name, /w\/room/.test(takenAnswer(home, A).try), soulsHere(home).find((s) => s.id === A).name], ['Saffron', true, 'Saffron']);
    assert.equal((await dashboard(home)).souls.find((s) => s.id === A).name, 'Saffron');
  });

  test(`renamed as a Soul of another world is called, it shares that name: a word or a note for it is refused with both ids, ${order}`, async (t) => {
    const { home, rename, select } = upgraded(t, 'SAFFRON', ownFirst);
    await rename('Saffron');
    const kept = () => [A, B, C].map((id) => existsSync(join(home, 'souls', id, 'memory')));
    for (const words of [['say', 'hello', '--soul', 'saffron'], ['remember', '--self', 'mine alone', '--soul', 'Saffron']]) {
      const { answer } = await runFast(words, { home, env: {}, slow: () => { throw new Error('not here'); } });
      assert.deepEqual([answer.ok, answer.code], [false, 'which-soul'], words[0]);
      assert.ok(answer.detail.includes(A) && answer.detail.includes(B), answer.detail);
    }
    assert.deepEqual(kept(), [false, false, false]);
    assert.deepEqual([select('s_former', [A, B, C]), select(B, [A, B, C])], [A, B]);
  });
}

test('a Soul\'s row: today\'s wins field by field, an earlier one fills what is missing, in any order', () => {
  const ids = { s_former: A }, own = [A, { id: A, name: 'Saffron', world: null }], early = ['s_former', { id: 's_former', name: 'Ada', world: 'room', account: 'river' }];
  for (const rows of [[own, early], [early, own]]) assert.deepEqual(soulRows({ souls: Object.fromEntries([...rows, [B, { name: 'Bea' }]]) }, ids), { [A]: { name: 'Saffron', world: 'room', account: 'river', id: A }, [B]: { name: 'Bea', id: B } });
  assert.deepEqual([soulRows({}), soulRows(undefined), soulRows({ souls: { [B]: null } })], [{}, {}, {}]);
  assert.deepEqual([idToday('s_former', ids), idToday(B, ids), idToday('toString', ids)], [A, B, 'toString']);
});

test('retired is read from either row: such a Soul leaves its name free, and its client is one to stop', (t) => {
  for (const at of ['s_former', A]) {
    const { home, paired, select } = upgraded(t, 'Ada', false), file = join(home, 'config.json'), config = JSON.parse(readFileSync(file, 'utf8'));
    config.souls[at] = { ...config.souls[at], retiredAt: '2026-12-01T00:00:00.000Z' };
    writeFileSync(file, JSON.stringify(config), { mode: 0o600 });
    assert.equal(reapReason({ home, soul: A, client: null }), 'retired');
    paired(B, C);
    assert.equal(select('Ada', [B, C]), B, at);
  }
});

test('an upgraded Soul is adopted again by its id or its new name, with the account id its earlier row holds', async (t) => {
  const tried = async (earlier, own, args) => {
    const { home, sent, io } = account(t, [{ id: grant(A), name: 'Saffron', world: 'garden' }]), file = join(home, 'config.json'), config = JSON.parse(readFileSync(file, 'utf8'));
    writeFileSync(file, JSON.stringify({ ...config, souls: { s_former: { name: 'Ada', account: earlier }, [A]: { id: A, name: 'Saffron', ...own }, [B]: config.souls[B] } }), { mode: 0o600 });
    const no = await homeCommand(home, 'adopt', args, { io }).then(() => null, (e) => e.code); // the made-up account gives no login
    return sent.some(([path, body]) => path === '/v1/agent/account/pair' && body.soul === grant(A)) ? 'asked' : no;
  };
  for (const word of [A, 's_former', 'Saffron']) for (const as of [[], ['--as', 'main']]) {
    assert.equal(await tried('acct_owner', {}, [word, url, ...as]), 'asked', `${word} ${as}`);
    assert.equal(await tried('acct_gone', {}, [word, url, ...as]), 'asked', `an account not connected here: ${word} ${as}`);
  }
  assert.equal(await tried('acct_owner', { account: 'main' }, [A, url]), 'asked');
  assert.equal(await tried('acct_owner', { account: 'gone' }, [A, url]), 'account-not-connected', 'what its own row says still holds');
  assert.equal(await tried('acct_owner', { account: 'gone' }, [A, url, '--as', 'main']), 'account-mismatch');
});
