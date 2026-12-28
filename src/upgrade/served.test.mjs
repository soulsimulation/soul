import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { servedBy, startEnv } from './served.mjs';

test('a real config rollback header is a named refusal before accepting an older manifest', async t => {
  const server = createServer((_req, res) => res.writeHead(200, { 'content-type': 'application/json', 'x-souls-engine': 'old' }).end(JSON.stringify({ soulClient: { version: '2.36.1' } })));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  await assert.rejects(servedBy(`http://127.0.0.1:${server.address().port}`), { code: 'world.previous-engine', message: /node soul\.mjs upgrade --rollback/ });
});

test('a Soul\'s next process chooses its own library again, but keeps one that was given from outside its home', t => {
  const dir = mkdtempSync(join(tmpdir(), 'souls-start-env-')), home = join(dir, 'home'), engine = join(dir, 'engine');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const d of [join(home, 'bin', 'lib', 'a'), engine]) mkdirSync(d, { recursive: true });
  symlinkSync(home, join(dir, 'link'));
  const lib = (given, at = home) => startEnv(at, { SOULS_REPLICA_PKG: given }).SOULS_REPLICA_PKG;
  assert.equal(lib(join(home, 'bin', 'lib', 'a')), undefined);
  assert.equal(lib(join(dir, 'link', 'bin', 'lib', 'a')), undefined);
  assert.equal(lib(join(home, 'bin', 'lib', 'a'), join(dir, 'link')), undefined);
  assert.equal(lib(engine), engine);
  // gone with an upgrade, and reached by a link: still the loader's own; so is another home's
  writeFileSync(join(home, 'bin', 'eden.mjs'), '');
  assert.equal(lib(join(dir, 'link', 'bin', 'lib', 'gone')), undefined);
  assert.equal(lib(join(home, 'bin', 'lib', 'a'), join(dir, 'other')), undefined);
  assert.equal(startEnv(home, {}).SOULS_HOME, home);
});
