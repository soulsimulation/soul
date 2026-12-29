// K60 (soulsimulation/soulsimulation#6212): `cast up`'s parts that need no world: the file, the names a Soul may not take, and
// a whole cast brought up twice in a home through stand-ins for the pairing, the login and the Souls' clients (the
// world run is cast-up.world.test.mjs).
import { strict as assert } from 'node:assert';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { listeningOf } from '../daemon/stream-lines.mjs';
import { BODIES_SHOWN, EXAMPLES, castUp, castUpArgs, machineNames, readCast, takenFromMachine, worldBodies } from './cast-up.mjs';

const LOCAL = 'http://127.0.0.1:7401/local?gateway=ws://127.0.0.1:7402/v2/ws';
const REMOTE = 'https://soul.game/w/eden/';
const refusal = (f, code) => assert.throws(f, (e) => e.code === code);

test('the two example casts: five Souls each, every one a different body, and both read as files do', () => {
  for (const [name, cast] of Object.entries(EXAMPLES)) {
    const read = readCast(name, { world: LOCAL });
    assert.equal(read.souls.length, 5, name);
    assert.equal(new Set(read.souls.map((s) => s.body)).size, 5, `${name}: a different body each`);
    assert.deepEqual(readCast(JSON.stringify({ ...cast, world: LOCAL })).souls, read.souls);
  }
  assert.notDeepEqual(EXAMPLES.picnic.souls.map((s) => s.body), EXAMPLES.workshop.souls.map((s) => s.body));
});

test('a cast file names its world, and each Soul a name and one paragraph, with a body, a look or neither; the first thing wrong is named', () => {
  const soul = { name: 'Mira', character: 'Keeps bees.', body: 'pip' };
  const file = (o) => JSON.stringify({ world: LOCAL, souls: [soul], ...o });
  assert.equal(readCast(file({})).souls[0].name, 'Mira');
  assert.equal(readCast(JSON.stringify({ souls: [soul] }), { world: LOCAL }).world, LOCAL, '--world names it');
  refusal(() => readCast(JSON.stringify({ souls: [soul] })), 'cast-world');
  refusal(() => readCast('not json'), 'cast-file');
  assert.throws(() => readCast('mine.json', { missing: true }), /there is no file mine\.json, and no example of that name \(picnic/);
  assert.ok(readCast('picnic', { world: LOCAL, missing: true }), 'an example is no file');
  refusal(() => readCast(file({ cats: 1 })), 'cast-file');
  refusal(() => readCast(file({ souls: [] })), 'cast-file');
  refusal(() => readCast(file({ souls: [{ ...soul, bodyy: 'pip' }] })), 'cast-file');
  refusal(() => readCast(file({ souls: [{ ...soul, look: 'punk' }] })), 'cast-file');
  assert.deepEqual(readCast(file({ souls: [{ name: 'Mira', character: 'x' }] })).souls, [{ name: 'Mira', character: 'x' }], 'neither: as it is born');
  assert.deepEqual(readCast(file({ souls: [{ name: 'Mira', character: 'x', look: { height: 1.6 } }] })).souls[0].look, { height: 1.6 }, 'one setting');
  refusal(() => readCast(file({ souls: [{ ...soul, character: 'One.\n\nTwo.' }] })), 'cast-file');
  refusal(() => readCast(file({ souls: [soul, { ...soul, name: 'mira' }] })), 'cast-file');
  refusal(() => readCast(file({ souls: [{ name: 'Bo', character: 'x', look: 'tuxedo' }] })), 'cast-file');
  assert.equal(readCast(file({ souls: [{ name: 'Bo', character: 'x', look: 'punk' }] })).souls[0].look, 'punk');
  assert.deepEqual(castUpArgs(['picnic', '--world', LOCAL, '--owner', 'kit']), { file: 'picnic', world: LOCAL, owner: 'kit' });
  refusal(() => castUpArgs([]), 'cast-up-usage');
  refusal(() => castUpArgs(['a.json', 'b.json']), 'cast-up-usage');
});

test('a name taken from the computer or its account is refused: its user, its host, the device, an account alias', () => {
  const names = machineNames({ host: 'Robins-Laptop.local', user: 'robin', env: { USER: 'robin' }, config: { device: { name: 'studio box' }, accounts: { main: {}, workbench: {} } } });
  for (const n of ['Robin', 'robin bot', 'Robins-Laptop', 'robins', 'Studio Box', 'Workbench']) assert.ok(takenFromMachine(n, names), n);
  for (const n of ['Mira', 'Robinson', 'Main Street', 'Laptop Larry']) assert.equal(takenFromMachine(n, names), false, n);
});

/** A home and stand-ins for everything outside it: pairings write the home's files as the client's do. */
function rig({ account = false, approved = false } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'cast-up-')), calls = [];
  let n = 0;
  const paired = (address, name) => {
    const id = `s_${String(++n).padStart(2, '0')}`;
    const read = (f) => { try { return JSON.parse(readFileSync(join(home, f), 'utf8')); } catch { return {}; } };
    const config = read('config.json'), creds = read('credentials.json');
    config.souls = { ...config.souls, [id]: { id, world: address.world, name } };
    creds.souls = { ...creds.souls, [id]: { [address.world]: { token: `t${n}` } } };
    writeFileSync(join(home, 'config.json'), JSON.stringify(config));
    writeFileSync(join(home, 'credentials.json'), JSON.stringify(creds), { mode: 0o600 });
    return id;
  };
  const io = {
    address: async (url) => ({ directory: new URL(url).origin, world: url.includes('soul.game') ? 'eden' : 'local', gateway: 'ws://x/v2/ws' }),
    hasAccount: () => account,
    login: async () => { calls.push(['login']); return approved ? { connected: true } : { connected: false, link: 'https://soul.game/pair?request=r1', code: 'ABCD' }; },
    pairLocal: async ({ address, name, owner }) => { calls.push(['pairLocal', name, owner]); return paired(address, name); },
    pairAccount: async ({ name }) => { calls.push(['pairAccount', name]); return paired({ world: 'eden' }, name); },
    ask: async (soul, req) => { calls.push(['ask', soul, req.op]); return { ok: true, body: `body-${soul}` }; },
    dress: async (soul, req) => { calls.push(['dress', soul, req.op, req.body ?? req.params]); return { ok: true, phase: 'done' }; },
    bodies: async (gateway) => { calls.push(['bodies', gateway]); return ['pip', 'ada']; },
  };
  return { home, io, calls };
}

const NAMES = new Set(['robin']);

test('a local cast comes up: each Soul paired by the local world, joined, dressed, its SOUL.md and the notes written', async () => {
  const { home, io, calls } = rig();
  const cast = readCast('picnic', { world: LOCAL });
  const a = await castUp({ home, cast, owner: 'kitowner', names: NAMES, io, every: 1 });
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.equal(a.exit, 0);
  assert.deepEqual(a.souls.map((s) => [s.name, s.paired, s.joined, s.dressed, s.soul_md, s.body]),
    cast.souls.map((s) => [s.name, 'local', true, true, 'written', s.body]));
  assert.deepEqual(calls.filter((c) => c[0] === 'pairLocal').map((c) => c.slice(1)), cast.souls.map((s) => [s.name, 'kitowner']));
  assert.deepEqual(calls.filter((c) => c[0] === 'dress').map((c) => [c[2], c[3]]), cast.souls.map((s) => ['wear', s.body]));
  assert.equal(readFileSync(join(home, 'souls', 's_01', 'SOUL.md'), 'utf8'), `# Mira\n${cast.souls[0].character}\n`);
  const notes = readFileSync(join(home, 'director', 'NOTES.md'), 'utf8');
  assert.match(notes, /^# Director notes\nWorld: http:\/\/127\.0\.0\.1:7401\/local\?gateway=\S+ {3}Updated: \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ\n/);
  assert.match(notes, /\n## Cast\n- Mira \(s_01\): Mira keeps bees and speaks in short, warm lines\.; body pip\n- Bo \(s_02\)/);
  assert.match(notes, /\n## Story so far\nMira wants a picnic/);
  assert.equal(a.notes, 'written');
});

test('soulsimulation#10892: with no body and no look nothing is set, on the first run and the second; one setting is sent as it is', async () => {
  const { home, io, calls } = rig();
  const cast = readCast(JSON.stringify({ world: LOCAL, souls: [{ name: 'Noor', character: 'She likes quiet.' }, { name: 'Ida', character: 'She is late.', look: { height: 1.6 } }] }));
  const a = await castUp({ home, cast, names: NAMES, io, every: 1 });
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.deepEqual(a.souls.map((s) => [s.name, s.joined, 'dressed' in s, 'look' in s]), [['Noor', true, false, false], ['Ida', true, true, true]]);
  assert.deepEqual(calls.filter((c) => c[0] === 'dress').map((c) => c.slice(1)), [['s_02', 'look-set', '{"height":1.6}']], 'Noor keeps the look she is born with');
  assert.match(readFileSync(join(home, 'director', 'NOTES.md'), 'utf8'), /- Noor \(s_01\): She likes quiet\.; look as born\n- Ida \(s_02\): She is late\.; look params\n/);
  calls.length = 0;
  const again = await castUp({ home, cast: { ...cast, souls: cast.souls.slice(0, 1) }, names: NAMES, io, every: 1 });
  assert.deepEqual([again.ok, calls.filter((c) => c[0] !== 'ask'), again.souls[0].as_born], [true, [], undefined]);
  assert.ok(!/look set|wear/.test(again.say), again.say);
});

test('safe to run twice: every Soul kept, its look untouched, the owner\'s SOUL.md and notes never overwritten', async () => {
  const { home, io, calls } = rig();
  const cast = readCast('workshop', { world: LOCAL });
  await castUp({ home, cast, names: NAMES, io, every: 1 });
  writeFileSync(join(home, 'souls', 's_02', 'SOUL.md'), '# Tamsin\nThe owner rewrote this.\n');
  writeFileSync(join(home, 'director', 'NOTES.md'), '# Director notes\nthe owner\'s\n');
  calls.length = 0;
  const again = await castUp({ home, cast, names: NAMES, io, every: 1 });
  assert.equal(again.ok, true, JSON.stringify(again));
  assert.deepEqual(again.souls.map((s) => [s.paired, s.soul_md, s.joined, 'dressed' in s]), cast.souls.map(() => ['kept', 'kept', true, false]));
  assert.deepEqual(calls.filter((c) => c[0] !== 'ask'), [], 'no pairing and no dress the second time');
  assert.equal(readFileSync(join(home, 'souls', 's_02', 'SOUL.md'), 'utf8'), '# Tamsin\nThe owner rewrote this.\n');
  assert.equal(readFileSync(join(home, 'director', 'NOTES.md'), 'utf8'), '# Director notes\nthe owner\'s\n');
  assert.equal(again.notes, 'kept');
  // One more Soul in the file: only it is paired.
  const more = { ...cast, souls: [...cast.souls, { name: 'Ivo', character: 'Ivo sweeps.', look: 'casual' }] };
  calls.length = 0;
  const third = await castUp({ home, cast: more, names: NAMES, io, every: 1 });
  assert.deepEqual(third.souls.map((s) => s.paired), [...cast.souls.map(() => 'kept'), 'local']);
  assert.deepEqual(calls.filter((c) => c[0] === 'dress').map((c) => c.slice(2)), [['look-set', '{"preset":"casual"}']]);
});

test('a name from the computer is refused before anything is asked of any world', async () => {
  const { home, io, calls } = rig();
  const cast = readCast(JSON.stringify({ world: LOCAL, souls: [{ name: 'Mira', character: 'x', body: 'pip' }, { name: 'Robin', character: 'y', body: 'ada' }] }));
  await assert.rejects(castUp({ home, cast, names: NAMES, io }), (e) => e.code === 'cast-name-taken' && /Robin/.test(e.message) && !/Mira/.test(e.message));
  assert.deepEqual(calls, []);
});

test('soul.game: never a pairing without the owner\'s login; one approval asked for the whole cast, then all paired with no code', async () => {
  const first = rig();
  const cast = readCast('picnic', { world: REMOTE });
  const a = await castUp({ home: first.home, cast, names: NAMES, io: first.io });
  assert.equal(a.step, 'approve-login');
  assert.equal(a.exit, 2);
  assert.deepEqual([a.link, a.code], ['https://soul.game/pair?request=r1', 'ABCD']);
  assert.match(a.say, /once, for the whole cast/);
  assert.deepEqual(first.calls, [['login']], 'one login asked; nothing paired');
  // The owner approved: the next run pairs every Soul through the account.
  const second = rig({ approved: true });
  const b = await castUp({ home: second.home, cast, names: NAMES, io: second.io, every: 1 });
  assert.equal(b.ok, true, JSON.stringify(b));
  assert.deepEqual(second.calls.filter((c) => c[0].startsWith('pair')), cast.souls.map((s) => ['pairAccount', s.name]));
  assert.ok(b.souls.every((s) => s.paired === 'account'));
  // Already logged in: no login asked at all.
  const third = rig({ account: true });
  await castUp({ home: third.home, cast, names: NAMES, io: third.io, every: 1 });
  assert.equal(third.calls.filter((c) => c[0] === 'login').length, 0);
});

test('a Soul that does not join or is refused its body is named, and the rest still come up', async () => {
  const { home, io } = rig();
  io.dress = async (soul, req) => (req.body === 'kweku' ? { ok: false, code: 'wear.unknown-preset' } : { ok: true });
  const cast = readCast('picnic', { world: LOCAL });
  const a = await castUp({ home, cast, names: NAMES, io, every: 1 });
  assert.equal(a.ok, false);
  assert.equal(a.exit, 1);
  assert.deepEqual(a.souls.find((s) => s.name === 'Bo').dressed, { refused: 'wear.unknown-preset' });
  assert.equal(a.souls.filter((s) => s.dressed === true).length, 4);
  assert.match(a.say, /not ready: Bo \(wear\.unknown-preset\)/);
});

test('#8396 a sent change of look needs confirmation before the Soul is ready', async () => {
  const { home, io } = rig();
  io.dress = async (soul, req) => req.body === 'kweku'
    ? { ok: true, stillRunning: true, sequence: 8 }
    : { ok: true };
  const cast = readCast('picnic', { world: LOCAL });
  const a = await castUp({ home, cast, names: NAMES, io, every: 1 });
  assert.equal(a.ok, false);
  assert.deepEqual(a.souls.find((s) => s.name === 'Bo').dressed, { pending: true, sequence: 8 });
  assert.match(a.say, /4 of 5 Souls ready.*Bo .*receipt 8 --wait/);
});

test('a body the world does not have: its bodies are listed once, with the words that dress each Soul left without one', async () => {
  const cast = readCast('picnic', { world: LOCAL });
  const up = async (change) => {
    const { home, io, calls } = rig();
    io.dress = async (soul, req) => (['kweku', 'nyx'].includes(req.body) ? { ok: false, code: 'body-unknown' } : { ok: true });
    Object.assign(io, change);
    return { calls, a: await castUp({ home, cast, names: NAMES, io, every: 1 }) };
  };
  const { a, calls } = await up({});
  assert.equal(a.exit, 1);
  assert.deepEqual(a.souls.find((s) => s.name === 'Bo').dressed, { refused: 'body-unknown' });
  assert.deepEqual(a.bodies, ['pip', 'ada']);
  assert.deepEqual(calls.filter((c) => c[0] === 'bodies'), [['bodies', 'ws://x/v2/ws']], 'read once');
  assert.match(a.say, /not ready: Bo \(body-unknown\), Eli \(body-unknown\)\. This world's bodies: pip, ada\. Correct the file and run cast up again, or dress Bo with `Bo wear <body>`, Eli with `Eli wear <body>`\. /);
  // The list cannot be read: the refusal stands as it is, with the way to dress them.
  const { a: b } = await up({ bodies: async () => [] });
  assert.equal('bodies' in b, false);
  assert.match(b.say, /Eli \(body-unknown\)\. Correct the file and run cast up again, or dress Bo with/);
  // The list is the world's own: a long one is cut, and the answer says by how many.
  const { a: long } = await up({ bodies: async () => Array.from({ length: 5000 }, (_, k) => `b${k}`) });
  assert.equal(long.bodies.length, BODIES_SHOWN);
  assert.match(long.say, new RegExp(`b${BODIES_SHOWN - 1} and ${5000 - BODIES_SHOWN} more\\. Correct the file`));
  // Nothing refused, or refused for something else: no list is asked for.
  const other = await up({ dress: async () => ({ ok: false, code: 'not-permitted' }) });
  assert.deepEqual([other.calls.some((c) => c[0] === 'bodies'), 'bodies' in other.a, /wear </.test(other.a.say)], [false, false, false]);
});

test('#11007 a second run dresses a Soul the first one left undressed, and never one that wears something', async () => {
  const cast = readCast(JSON.stringify({ world: LOCAL, souls: [{ name: 'Mira', character: 'x', body: 'pip' }, { name: 'Bo', character: 'y', look: 'punk' }] }));
  /** Both paired by a first run that ended before either was dressed; then a run in which Mira's client says `worn`. */
  const second = async (...worn) => {
    const { home, io, calls } = rig(), { dress, ask } = io;
    io.dress = async () => { throw new Error('the run ended here'); };
    await castUp({ home, cast, names: NAMES, io, every: 1 });
    calls.length = 0;
    io.dress = dress;
    io.ask = async (soul, req) => ({ ...await ask(soul, req), ...(req.worn ? { worn: soul === 's_01' ? (worn.length > 1 ? worn.shift() : worn[0]) : 'look' } : {}) });
    const a = await castUp({ home, cast, names: NAMES, io, every: 1, wornMs: 20 });
    return { a, dressed: calls.filter((c) => c[0] === 'dress').map((c) => c.slice(1)) };
  };
  const none = await second('none');
  assert.deepEqual(none.dressed, [['s_01', 'wear', 'pip']], 'Mira alone; Bo has chosen since');
  assert.deepEqual(none.a.souls.map((s) => [s.paired, s.dressed]), [['kept', true], ['kept', undefined]]);
  assert.match(none.a.say, /^2 of 2 Souls ready in the world\. Dressed only now: Mira\. /);
  for (const worn of ['body', 'look']) assert.deepEqual([(await second(worn)).dressed, (await second(worn)).a.ok], [[], true], worn);
  // The copy may be an old one at first: nothing is given before the world has confirmed it.
  assert.deepEqual((await second('unread', 'unread', 'look')).dressed, []);
  assert.deepEqual((await second('unread', 'none')).dressed, [['s_01', 'wear', 'pip']]);
  const unread = await second('unread');
  assert.deepEqual([unread.dressed, unread.a.ok, unread.a.souls[0].dressed], [[], false, { unknown: 'look-unread' }]);
  assert.match(unread.a.say, /not ready: Mira \(look-unread\)/);
  // An older client's process does not say it: the Soul is kept as before.
  const older = await second(undefined);
  assert.deepEqual([older.dressed, older.a.ok], [[], true]);
});

test('a Soul of the owner\'s own that shares a name with one in a cast is never dressed, as its SOUL.md says; the answer says how', async () => {
  const { home, io, calls } = rig(), { ask } = io;
  io.ask = async (soul, req) => ({ ...await ask(soul, req), ...(req.worn ? { worn: 'none' } : {}) });
  const cast = readCast('picnic', { world: LOCAL });
  const mine = async (text) => {
    calls.length = 0;
    if (text === null) rmSync(join(home, 'souls', 's_01', 'SOUL.md'), { force: true });
    else { mkdirSync(join(home, 'souls', 's_01'), { recursive: true }); writeFileSync(join(home, 'souls', 's_01', 'SOUL.md'), text); }
    const a = await castUp({ home, cast, names: NAMES, io, every: 1, wornMs: 20 });
    return { a, eli: a.souls.find((s) => s.name === 'Eli'), dressed: calls.filter((c) => c[0] === 'dress' && c[1] === 's_01') };
  };
  await io.pairLocal({ address: { world: 'local' }, name: 'Eli', owner: 'me' }); // by hand, before any cast
  for (const text of ['# Eli\nMy own Eli.\n', null]) {
    const { a, eli, dressed } = await mine(text);
    assert.deepEqual([a.ok, eli.paired, eli.as_born, 'dressed' in eli, dressed], [true, 'kept', true, false, []], JSON.stringify(eli));
    assert.match(a.say, /Left as born, not made by this file: Eli \(`Eli wear nyx` dresses it\)\. /);
  }
  // the SOUL.md that run wrote for him makes him no Soul of the cast's at the next
  assert.equal(readFileSync(join(home, 'souls', 's_01', 'SOUL.md'), 'utf8').split('\n').length, 4);
  calls.length = 0;
  await castUp({ home, cast, names: NAMES, io, every: 1, wornMs: 20 });
  assert.deepEqual(calls.filter((c) => c[0] === 'dress' && c[1] === 's_01'), []);
  // one letter changed in what cast up wrote: the owner's now
  const { character } = cast.souls.find((s) => s.name === 'Eli');
  assert.deepEqual((await mine(`# Eli\n${character} \n`)).dressed, []);
  assert.deepEqual((await mine(`# Eli\n${character}\n`)).dressed.length, 1, 'to the letter cast up\'s own');
});

test('the world\'s bodies: read beside its gateway, older releases left out; none when the list cannot be read', async () => {
  const asked = [], says = (body, ok = true) => async (url) => { asked.push(url); return { ok, json: async () => body }; };
  const list = (...presets) => ({ format: 'souls/bodies/1', bodies: presets.map((preset) => ({ preset })) });
  assert.deepEqual(await worldBodies('wss://soul.game/w/eden/v2/ws', says(list('pip', 'pip@1', 'ada', 'old@2', 'two words', 7))), ['pip', 'ada', 'old@2']);
  assert.deepEqual(asked, ['https://soul.game/w/eden/v2/bodies/bodies.json']);
  for (const get of [says(list('pip'), false), says({ format: 'souls/bodies/2', bodies: [{ preset: 'pip' }] }), says(null), says({ format: 'souls/bodies/1', bodies: [null] }), async () => { throw new Error('no network'); }]) {
    assert.deepEqual(await worldBodies('ws://127.0.0.1:1/v2/ws', get), []);
  }
});

// soulsimulation/soulsimulation#10892: each Soul waited 45 s for a client an app's sandbox keeps, and had a question of its own.
test('an app\'s sandbox keeps the clients: every Soul is paired, no wait, one question for all; after a yes the same command brings them in, each with its first turn', async () => {
  const { home, io, calls } = rig();
  const cast = readCast('picnic', { world: LOCAL }), open = io.ask;
  // the client a sandbox ends has written its file already, with no place in the world's stream
  const left = (soul, cursor) => { const dir = join(home, 'souls', soul, 'runtime'); mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'daemon.json'), JSON.stringify({ cursor })); };
  io.ask = async (soul) => { left(soul, null); throw Object.assign(new Error('kept'), { code: 'client-blocked', ask: `the question at ${soul}` }); };
  const at = Date.now(), a = await castUp({ home, cast, names: NAMES, io, every: 1, again: 'node soul.mjs cast up picnic' });
  assert.ok(Date.now() - at < 5000);
  assert.deepEqual([a.ok, a.exit, a.code, a.ask], [false, 1, 'client-blocked', 'the question at s_05'], 'asked last, when all five are in the home');
  assert.deepEqual(a.souls.map((s) => [s.paired, s.joined, s.code, 'ask' in s, 'detail' in s]), cast.souls.map(() => ['local', false, 'client-blocked', false, false]));
  assert.equal(a.say, 'Paired, each login kept here: Mira, Bo, Cass, Dov, Eli. Your app\'s sandbox keeps this command from their clients, so they may not be in the world. Unless your user said yes to `ask` in this chat, ' +
    'put it to them as it stands, and wait. After a yes, `node soul.mjs cast up picnic` outside the sandbox, the way your app offers; a yes without the listener: add `--no-listener`.');
  assert.equal('notes' in a, false);
  assert.equal(existsSync(join(home, 'director')), false, 'the notes are written when the cast is in the world');
  io.ask = async (soul, req) => { if (soul !== 's_01') throw Object.assign(new Error('kept'), { code: 'client-blocked', ask: 'q' }); return req.worn ? { ok: true, worn: 'pip' } : open(soul, req); };
  assert.match((await castUp({ home, cast, names: NAMES, io, every: 1 })).say, /Eli\. In the world: Mira\. Your app's sandbox keeps this command from the clients of the others, so they may not be in the world\./);
  calls.length = 0;
  io.ask = async (soul, req) => {
    assert.equal(listeningOf(join(home, 'souls', soul))?.answer, 'no', 'kept before the client starts');
    left(soul, 'aa');
    return req.worn ? { ok: true, worn: 'none' } : open(soul, req);
  };
  const after = await castUp({ home, cast, names: NAMES, io, every: 1, noListener: true });
  assert.deepEqual([after.ok, calls.filter((c) => c[0] === 'pairLocal').length, after.turns?.length, after.souls.every((s) => s.dressed === true && !('first' in s))], [true, 0, 5, true], JSON.stringify(after));
  assert.equal((await castUp({ home, cast, names: NAMES, io, every: 1 })).turns, undefined, 'named once');
  assert.deepEqual([castUpArgs(['picnic', '--no-listener']).noListener, castUpArgs(['picnic']).noListener], [true, undefined]);
});

test('an app\'s sandbox keeps the world or the home: one question that names the cast, before any Soul is paired', { skip: process.platform === 'win32' }, async () => {
  const refused = (code) => Object.assign(new TypeError('no connection to 127.0.0.1:7401; check your connection'), { cause: Object.assign(new Error('connect'), { syscall: 'connect', code }) });
  for (const step of ['address', 'pairLocal']) {
    const { home, io } = rig(), cast = readCast('picnic', { world: LOCAL });
    io[step] = async () => { throw refused('EPERM'); };
    await assert.rejects(castUp({ home, cast, names: NAMES, io, every: 1 }), (e) => e.code === 'client-blocked' && e.ask.startsWith('May I run one program for your Souls, Mira, Bo, Cass, Dov and Eli, outside your app\'s sandbox') &&
      e.ask.includes('which keeps them connected') && e.ask.endsWith('With a no, they are not made.'), step);
    assert.equal(existsSync(join(home, 'director')), false, `${step}: nothing is written of a cast that is not there`);
  }
  // some are here already: the question is for those to be made; where all are, for the home's own
  const made = rig(), picnic = readCast('picnic', { world: LOCAL }), two = { ...picnic, souls: picnic.souls.slice(0, 2) };
  await castUp({ home: made.home, cast: two, names: NAMES, io: made.io, every: 1 });
  made.io.address = async () => { throw refused('EPERM'); };
  const again = (cast) => castUp({ home: made.home, cast, names: NAMES, io: made.io, every: 1 }).then(() => assert.fail('it was let through'), (e) => e.ask);
  assert.match(await again(picnic), /^May I run one program for your Souls, Cass, Dov and Eli, outside .* With a no, they are not made\.$/);
  assert.match(await again(two), /^May I run one program for Mira and your other Soul here outside .* With a no, they do not move, /);
  const { home, io } = rig();
  io.pairLocal = async () => { throw refused('ECONNREFUSED'); };
  const away = await castUp({ home, cast: readCast('picnic', { world: LOCAL }), names: NAMES, io, every: 1 });
  assert.deepEqual([away.souls.length, away.souls[0].paired, 'ask' in away], [5, 'failed', false], 'a world that is away is told as before');
});
