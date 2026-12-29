// soulsimulation/soulsimulation#6342: a god's helper is asked for at the world's own address, as its edits are. A world on the
// public address sits under `/w/<slug>`; a home paired against a local world has no prefix. Both keep what they have.

import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import fs, { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, mock, test } from 'node:test';
import { dropHelpers, godSeats, helperClaim, helpersOf, mintHelper, runBuild } from './souls-god.mjs';

const SCOPE = 'ab'.repeat(16), CREATOR = `c_${SCOPE}`, TOKEN = `creator-${SCOPE}-1.${'cd'.repeat(32)}`;
let gateway, port, asked = [], named = null; // `named`: the helper id the stand-in answers next, when set

before(async () => {
  // A gateway stand-in: the helper's token for a POST to `/v2/creator-helper` at any prefix, else 404.
  gateway = createServer((req, res) => {
    asked.push({ method: req.method, url: req.url, authorization: req.headers.authorization });
    if (req.method !== 'POST' || !/^(\/w\/[a-z0-9-]+)?\/v2\/creator-helper(\?|$)/.test(req.url)) return res.writeHead(404, { 'content-type': 'application/json' }).end('{"ok":false,"code":"not-found"}');
    const minutes = Number(new URL(req.url, 'http://x').searchParams.get('minutes') ?? 60);
    const helper = named ?? `${'ef'.repeat(16)}-2`;
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ helper, token: `creator-${helper}.${'01'.repeat(32)}`, expires_in: minutes * 60 }));
  });
  await new Promise((ok) => gateway.listen(0, '127.0.0.1', ok));
  port = gateway.address().port;
});
after(() => gateway.close());

/** A creator's home paired with world `eden` at `gateway` (a `ws` address ending in `/v2/ws`). */
function home(gatewayAt) {
  const at = mkdtempSync(join(tmpdir(), 'souls-helper-'));
  writeFileSync(join(at, 'config.json'), JSON.stringify({ worlds: { eden: { gateway: gatewayAt } } }));
  writeFileSync(join(at, 'credentials.json'), JSON.stringify({ souls: { [CREATOR]: { eden: { token: TOKEN } } } }), { mode: 0o600 });
  return at;
}

for (const [where, prefix] of [['the public address, under /w/<slug>', '/w/eden'], ['a local world, no prefix', '']]) {
  test(`a helper is asked for at the world's own address: ${where}`, async () => {
    const at = home(`ws://127.0.0.1:${port}${prefix}/v2/ws`);
    try {
      asked = [];
      const made = await mintHelper(at, CREATOR, 30, 'yard');
      assert.deepEqual(asked, [{ method: 'POST', url: `${prefix}/v2/creator-helper?minutes=30`, authorization: `Bearer ${TOKEN}` }]);
      assert.equal(made.minutes, 30);
      assert.equal(helperClaim(at, made.seat), 'yard');
      // without --minutes, no query: the gateway's default
      asked = []; named = `${'ef'.repeat(16)}-3`;
      await mintHelper(at, CREATOR, undefined, 'barn');
      named = null;
      assert.equal(asked[0].url, `${prefix}/v2/creator-helper`);
    } finally { rmSync(at, { recursive: true, force: true }); }
  });
}

// soulsimulation/soulsimulation#6581: a helper's seat lives in the god's own home and is named by --creator.
const HELPER = `c_${'ef'.repeat(16)}-2`;
const credentials = (at) => JSON.parse(readFileSync(join(at, 'credentials.json'), 'utf8')).souls;

test('A1: a helper is one more seat of the god\'s home, with its claim beside it, and no home of its own', async () => {
  const at = home(`ws://127.0.0.1:${port}/v2/ws`);
  try {
    const made = await mintHelper(at, CREATOR, 30, 'c:kyard');
    assert.equal(made.seat, HELPER);
    assert.deepEqual(Object.keys(credentials(at)).sort(), [CREATOR, HELPER].sort());
    assert.equal(credentials(at)[HELPER].eden.token, `creator-${'ef'.repeat(16)}-2.${'01'.repeat(32)}`);
    assert.equal(credentials(at)[CREATOR].eden.token, TOKEN, 'the god\'s seat is kept as it was');
    if (process.platform !== 'win32') assert.equal(statSync(join(at, 'credentials.json')).mode & 0o777, 0o600);
    assert.deepEqual(helpersOf(at)[HELPER], { claim: 'c:kyard', creator: CREATOR, world: 'eden', expires_at: made.expires_at });
    assert.ok(!existsSync(join(at, 'helpers')), 'no helpers/<claim>/ folder');
    // A3: with no --creator the god's seat is the one; the helper's only when named
    assert.deepEqual(godSeats(at), [CREATOR]);
    assert.equal(helperClaim(at, HELPER), 'c:kyard', 'an edit with --creator <helper> goes under its claim');
    assert.equal(helperClaim(at, CREATOR), undefined, 'the god\'s own edit is under no claim');
  } finally { rmSync(at, { recursive: true, force: true }); }
});

test('A4: build claim --helper answers the sub-agent\'s line: the prefix and --creator, when it lapses, no SOULS_HOME', async () => {
  const at = home(`ws://127.0.0.1:${port}/v2/ws`);
  const was = process.env.SOULS_COMMAND;
  process.env.SOULS_COMMAND = 'node ~/.souls/soul.mjs';
  try {
    const ask = async (req) => (req.op === 'fields' ? { ok: true, id: 'aa-0', fields: {} } : { ok: true, at: 7 });
    const out = await runBuild({ act: 'claim', part: 'yard', area: [0, 0, 10, 10], helper: true, ttl: 30 }, ask, (minutes, claim) => mintHelper(at, CREATOR, minutes, claim));
    assert.equal(out.helper.creator, HELPER);
    assert.ok(out.then.includes(`node ~/.souls/soul.mjs god <verb> ... --creator ${HELPER}`), out.then);
    assert.ok(out.then.includes(out.helper.expires_at), 'it says when it lapses');
    assert.ok(!/SOULS_HOME=|--home/.test(out.then), out.then);
    assert.ok(!JSON.stringify(out).includes('01'.repeat(32)), 'the helper token is not printed');
    assert.equal(helperClaim(at, HELPER), out.claim.id);
  } finally {
    if (was === undefined) delete process.env.SOULS_COMMAND; else process.env.SOULS_COMMAND = was;
    rmSync(at, { recursive: true, force: true });
  }
});

test('a lapsed or released helper\'s seat is taken out of the home; a live one stays', async () => {
  const at = home(`ws://127.0.0.1:${port}/v2/ws`);
  try {
    await mintHelper(at, CREATOR, 30, 'c:kyard');
    mkdirSync(join(at, 'souls', HELPER, 'runtime'), { recursive: true });
    assert.deepEqual(await dropHelpers(at, { world: 'eden', live: ['c:kyard'] }), [], 'live and its claim held');
    assert.deepEqual(await dropHelpers(at, { world: 'eden', live: [] }), [HELPER], 'its claim released');
    assert.deepEqual(Object.keys(credentials(at)), [CREATOR]);
    assert.deepEqual(helpersOf(at), {});
    assert.ok(!existsSync(join(at, 'souls', HELPER)), 'its folder goes with it');
    const made = await mintHelper(at, CREATOR, 30, 'c:kbarn');
    assert.deepEqual(await dropHelpers(at, { now: Date.parse(made.expires_at) - 1 }), [], 'not lapsed yet');
    assert.deepEqual(await dropHelpers(at, { now: Date.parse(made.expires_at) + 1 }), [HELPER], 'lapsed');
    assert.deepEqual(godSeats(at), [CREATOR]);
  } finally { rmSync(at, { recursive: true, force: true }); }
});

test('an older helper\'s home of its own still builds under its claim when SOULS_HOME names it', () => {
  const at = mkdtempSync(join(tmpdir(), 'souls-helper-old-'));
  try {
    writeFileSync(join(at, 'helper.json'), JSON.stringify({ claim: 'c:kold', creator: CREATOR, expires_in: 600 }));
    assert.equal(helperClaim(at, HELPER), 'c:kold');
  } finally { rmSync(at, { recursive: true, force: true }); }
});

test('two god seats in one home: one world\'s claims never take out another world\'s live helper', async () => {
  const at = home(`ws://127.0.0.1:${port}/v2/ws`);
  const OTHER = `c_${'12'.repeat(16)}-1`, MARS = `c_${'34'.repeat(16)}-3`;
  try {
    // a second god seat, for world `mars`, in the same home
    const config = JSON.parse(readFileSync(join(at, 'config.json'), 'utf8'));
    config.worlds.mars = { gateway: `ws://127.0.0.1:${port}/w/mars/v2/ws` };
    writeFileSync(join(at, 'config.json'), JSON.stringify(config));
    const creds = JSON.parse(readFileSync(join(at, 'credentials.json'), 'utf8'));
    creds.souls[OTHER] = { mars: { token: `creator-${'12'.repeat(16)}-1.${'cd'.repeat(32)}` } };
    writeFileSync(join(at, 'credentials.json'), JSON.stringify(creds), { mode: 0o600 });
    named = null; await mintHelper(at, CREATOR, 30, 'c:kyard');
    named = `${'34'.repeat(16)}-3`; await mintHelper(at, OTHER, 30, 'c:kfield');
    assert.equal(helpersOf(at)[MARS].world, 'mars');
    assert.deepEqual(godSeats(at).sort(), [CREATOR, OTHER].sort());
    // eden's `build claims` lists eden's claims only: mars's helper is not judged by them
    assert.deepEqual(await dropHelpers(at, { world: 'eden', live: ['c:kyard'] }), []);
    assert.deepEqual(await dropHelpers(at, { world: 'eden', ended: 'c:kfield' }), [], 'a claim id is a world\'s own');
    assert.deepEqual(await dropHelpers(at, { world: 'mars', live: [] }), [MARS]);
    assert.deepEqual(Object.keys(helpersOf(at)), [HELPER]);
  } finally { named = null; rmSync(at, { recursive: true, force: true }); }
});

test('a helper seat the gateway names is refused by name when malformed or already held; nothing is written', async () => {
  const at = home(`ws://127.0.0.1:${port}/v2/ws`);
  const before = () => [readFileSync(join(at, 'credentials.json'), 'utf8'), existsSync(join(at, 'helpers.json')) ? readFileSync(join(at, 'helpers.json'), 'utf8') : null];
  try {
    for (const bad of ['../s_x', 'EF-2', `${'ef'.repeat(16)}`, `${'ef'.repeat(16)}-2/x`]) {
      named = bad;
      const was = before();
      await assert.rejects(mintHelper(at, CREATOR, 30, 'c:kyard'), { code: 'helper-seat-malformed' }, bad);
      assert.deepEqual(before(), was);
    }
    // a seat this home holds: the god's own (as the gateway might name it), then a helper's already kept
    const creds = JSON.parse(readFileSync(join(at, 'credentials.json'), 'utf8'));
    const GOD2 = `c_${'56'.repeat(16)}-4`;
    creds.souls[GOD2] = { eden: { token: `creator-${'56'.repeat(16)}-4.${'cd'.repeat(32)}` } };
    writeFileSync(join(at, 'credentials.json'), JSON.stringify(creds), { mode: 0o600 });
    named = `${'56'.repeat(16)}-4`;
    let was = before();
    await assert.rejects(mintHelper(at, CREATOR, 30, 'c:kyard'), { code: 'helper-seat-taken' });
    assert.deepEqual(before(), was, 'the held seat keeps its token');
    named = null; await mintHelper(at, CREATOR, 30, 'c:kyard');
    was = before();
    await assert.rejects(mintHelper(at, CREATOR, 30, 'c:kbarn'), { code: 'helper-seat-taken' });
    assert.deepEqual(before(), was);
    assert.equal(helperClaim(at, HELPER), 'c:kyard');
  } finally { named = null; rmSync(at, { recursive: true, force: true }); }
});

// soulsimulation/soulsimulation#9871: read as "no helpers", a list that could not be read let a helper build outside its
// claim, and the next helper made was written over the others.
for (const [how, damage] of [['held by another program', null], ['cut short', '{"c_'], ['empty', ''], ['a helper with no claim', JSON.stringify({ [HELPER]: {} })]]) {
  test(`helpers.json ${how}: no claim is guessed, no helper is asked for, and nothing is written over it`, async (t) => {
    const at = home(`ws://127.0.0.1:${port}/v2/ws`), file = join(at, 'helpers.json');
    t.after(() => { named = null; mock.restoreAll(); syncBuiltinESMExports(); rmSync(at, { recursive: true, force: true }); });
    await mintHelper(at, CREATOR, 30, 'c:kyard');
    if (damage !== null) writeFileSync(file, damage);
    const kept = readFileSync(file, 'utf8'), logins = readFileSync(join(at, 'credentials.json'), 'utf8');
    const real = fs.readFileSync;
    mock.method(Atomics, 'wait', () => 'timed-out'); // the tries again, without their second
    if (damage === null) mock.method(fs, 'readFileSync', (f, ...more) => { if (f === file) throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); return real(f, ...more); });
    syncBuiltinESMExports();
    const refused = (e) => e.code === 'home-unreadable' && /^home-unreadable: helpers\.json (cannot be read \(EPERM\)|is damaged).*nothing was sent: /.test(e.message) && e.message.length <= 200;
    asked = []; named = `${'ef'.repeat(16)}-3`;
    assert.throws(() => helperClaim(at, HELPER), refused, 'the claim an edit goes under');
    assert.throws(() => godSeats(at), refused, 'a helper\'s seat is never taken for the god\'s');
    await assert.rejects(mintHelper(at, CREATOR, 30, 'c:kbarn'), refused);
    assert.deepEqual(asked, [], 'no token was asked for');
    await assert.rejects(dropHelpers(at, { world: 'eden', live: [] }), refused);
    mock.restoreAll(); syncBuiltinESMExports();
    assert.deepEqual([readFileSync(file, 'utf8'), readFileSync(join(at, 'credentials.json'), 'utf8')], [kept, logins]);
  });
}

test('an older helper\'s helper.json that cannot be read is refused, never no claim; a home with neither file has no helpers', () => {
  const at = home(`ws://127.0.0.1:${port}/v2/ws`);
  try {
    assert.equal(helperClaim(at, CREATOR), undefined); assert.deepEqual(helpersOf(at), {});
    writeFileSync(join(at, 'helper.json'), '{"claim":');
    assert.throws(() => helperClaim(at, CREATOR), (e) => e.code === 'home-unreadable' && /helper\.json is damaged/.test(e.message));
  } finally { rmSync(at, { recursive: true, force: true }); }
});

test('a helper whose token could not be kept leaves no seat that builds outside its claim', async (t) => {
  const at = home(`ws://127.0.0.1:${port}/v2/ws`), file = join(at, 'helpers.json');
  t.after(() => { mock.restoreAll(); syncBuiltinESMExports(); rmSync(at, { recursive: true, force: true }); });
  const real = fs.renameSync;
  mock.method(fs, 'renameSync', (from, to) => { if (to === file) throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' }); return real(from, to); });
  syncBuiltinESMExports();
  await assert.rejects(mintHelper(at, CREATOR, 30, 'c:kyard'), { code: 'ENOSPC' });
  assert.deepEqual(Object.keys(credentials(at)), [CREATOR]);
});
