import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { keptStanding, releaseKept, servedBy, startEnv } from './served.mjs';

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

test('soulsimulation/soulsimulation#11484: the release a world named is found by its own address, which its row has in `gateway`; `url` is the site only', t => {
  const home = mkdtempSync(join(tmpdir(), 'kept-')); t.after(() => rmSync(home, { recursive: true, force: true }));
  const keep = (worlds) => writeFileSync(join(home, '.client-check.json'), JSON.stringify({ site: Object.keys(worlds)[0], at: 1, served: '0.6.42', worlds }));
  const named = (release) => ({ served: '0.6.42', world: { release } }), row = (world) => ({ url: 'https://souls.test', gateway: `wss://souls.test/w/${world}/v2/ws` });
  keep({ 'https://souls.test/w/eden': named('0.202'), 'https://souls.test': null });
  assert.equal(releaseKept(home, row('eden')), '0.202', 'as pairing keeps a world');
  assert.equal(releaseKept(home, row('mars')), null, 'another world of the same site, not asked');
  keep({ 'https://souls.test': named('0.203'), 'https://souls.test/w/eden': named('0.202') });
  assert.equal(releaseKept(home, row('eden')), '0.202', 'both kept: its own');
  assert.equal(releaseKept(home, row('mars')), null, "never the site's for a world of it");
  assert.equal(releaseKept(home, { url: 'https://souls.test', gateway: 'wss://souls.test/v2/ws' }), '0.203', 'a site that is one world');
  assert.equal(releaseKept(home, { url: 'https://souls.test' }), '0.203');
  assert.equal(releaseKept(home, undefined), null);
  const longer = (world) => ({ url: 'https://souls.test/preview', gateway: `wss://souls.test/preview/w/${world}/v2/ws` });
  keep({ 'https://souls.test/w/eden': named('0.202'), 'https://souls.test/preview/w/eden': named('0.203') });
  assert.deepEqual([releaseKept(home, longer('eden')), releaseKept(home, longer('mars'))], ['0.203', null], 'a site under a longer path: all of it is in the address');
});

test("soulsimulation/soulsimulation#11484: the oldest client a site's own answer names is said of the home's one world there by its name, of several by none", t => {
  const home = mkdtempSync(join(tmpdir(), 'unmet-')); t.after(() => rmSync(home, { recursive: true, force: true }));
  const site = 'https://souls.test', row = (world) => ({ url: site, gateway: `wss://souls.test/w/${world}/v2/ws` });
  const unmet = (...worlds) => {
    writeFileSync(join(home, 'config.json'), JSON.stringify({ client: '0.6.20', clientSite: site, trustedOrigins: [site], worlds: Object.fromEntries(worlds.map((w) => [w, row(w)])) }));
    writeFileSync(join(home, '.client-check.json'), JSON.stringify({ site, at: Date.now(), served: '0.6.20', worlds: { [site]: { served: '0.6.20', minVersion: '0.6.41' } } }));
    return keptStanding(home).unmet;
  };
  assert.deepEqual(unmet('south'), [{ world: 'south', floor: '0.6.41' }]);
  assert.deepEqual(unmet('south', 'north'), [{ world: site, floor: '0.6.41' }], "the site answers for its first world, which the home doesn't know");
});
