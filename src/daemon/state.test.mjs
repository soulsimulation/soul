// souls#6348: a Soul's saved state, `runtime/daemon.json`, cut short by a crash or a power cut never stops its client.
// The daemon sets the file aside beside itself, starts from an empty state, logs it once, and its first `status` and
// first `look` say what was lost. No gateway is needed: the daemon's gateway refuses, and status and look still answer.

import { strict as assert } from 'node:assert';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { DEFAULT_PKG, call, request } from './client.mjs';
import { runtimeOf } from '../home/home.mjs';

const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOUL = 's_statetest';
const dir = mkdtempSync(join(tmpdir(), 'souls-state-'));
const home = join(dir, '.souls'), rt = runtimeOf(home, SOUL);
const SAVED = JSON.stringify({ cursor: null, sequence: 41, unanswered: [], foreign: [], alias: {}, sent: 41 }) + '\n';

mkdirSync(home, { recursive: true });
// A gateway on a port nothing listens on: the daemon runs, reconnecting, and answers its socket.
writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: 'ws://127.0.0.1:1/v2/ws' } } }));
writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [SOUL]: { local: { token: `soul-${'5e'.repeat(16)}-2.${randomBytes(32).toString('hex')}` } } } }), { mode: 0o600 });

after(async () => {
  await request(rt.socket, { op: 'stop' }).catch(() => {});
  rmSync(dir, { recursive: true, force: true });
});

const setAside = () => readdirSync(rt.dir).filter((f) => /^daemon\.damaged-.+\.json$/.test(f));

for (const [how, damage] of [['empty', () => ''], ['cut to half its length', () => SAVED.slice(0, Math.floor(SAVED.length / 2))]]) {
  test(`a daemon.json ${how}: set aside beside itself, the client starts from an empty state and says so once`, async () => {
    const before = setAside().length;
    writeFileSync(rt.state, damage(), { mode: 0o600 });

    const first = await call(home, SOUL, { op: 'status' }, { pkg: PKG });
    assert.equal(first.ok, true, JSON.stringify(first));
    assert.equal(first.started, true);
    assert.equal(first.sequence, 0, 'the empty state');
    const kept = setAside();
    assert.equal(kept.length, before + 1, 'the damaged file is kept beside itself');
    const name = kept.find((f) => first.recovered?.kept === f);
    assert.ok(name, `status names the kept file: ${JSON.stringify(first.recovered)}`);
    assert.equal(readFileSync(join(rt.dir, name), 'utf8'), damage());
    assert.deepEqual(Object.keys(first.recovered).sort(), ['file', 'kept', 'lost']);
    assert.equal(first.recovered.file, 'daemon.json');
    assert.match(first.recovered.lost, /wake rules/);

    const second = await request(rt.socket, { op: 'status' });
    assert.equal(second.ok, true);
    assert.equal(second.recovered, undefined, 'said once');

    const look = await request(rt.socket, { op: 'look' }, 20_000);
    assert.equal(look.recovered?.kept, name, 'the first look says it too');
    assert.equal((await request(rt.socket, { op: 'look' }, 20_000)).recovered, undefined);

    const lines = readFileSync(rt.log, 'utf8').split('\n').filter((l) => l.includes(name));
    assert.equal(lines.length, 1, 'one log line');
    assert.match(lines[0], /state-damaged: daemon\.json did not read/);

    assert.equal((await request(rt.socket, { op: 'stop' })).ok, true);
    // Its next start reads its own state as written: nothing more is set aside.
    if (existsSync(rt.state)) JSON.parse(readFileSync(rt.state, 'utf8'));
  });
}

test('a good daemon.json is read as it is, and nothing is set aside', async () => {
  const before = setAside().length;
  writeFileSync(rt.state, SAVED, { mode: 0o600 });
  const s = await call(home, SOUL, { op: 'status' }, { pkg: PKG });
  assert.equal(s.ok, true);
  assert.equal(s.sequence, 41);
  assert.equal(s.recovered, undefined);
  assert.equal(setAside().length, before);
  assert.equal((await request(rt.socket, { op: 'stop' })).ok, true);
});
