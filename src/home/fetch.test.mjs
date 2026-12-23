// soulsimulation/soulsimulation#8639: every request to a site, a directory, a gateway or a history goes out after this process has read what
// came while work of its own held it, so none goes out on a connection the other side has closed meanwhile. Each
// caller is run as it is, against a server in a process of its own that drops the idle connection while this one is held.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { addressOf } from '../account/account.mjs';
import { getter } from '../history/day.mjs';
import { historyOf, pairAddress, worldNameOf } from '../pair/address.mjs';
import { refreshEntries, refreshKindsText } from '../pair/pair.mjs';
import { endpointsOf } from '../upgrade/upgrade.mjs';
import { servedBy } from '../upgrade/served.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-8639-')), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
let site;
/** The site, in a process of its own: a new one for each case, so that no case has another's connection. */
async function siteFor(t) {
  const child = spawn(process.execPath, ['-e', `
    const bootstrap = { world: 'w', directory: '/', gateway: '/w/w/v2/ws', history: '/history/' };
    const answers = { '/w/w/v1/bootstrap': bootstrap, '/v1/config': { soulClient: { version: '1.0.0' } }, '/w/w/v1/config': { worldName: 'A world' }, '/w/w/v2/entries': [], '/w/w/v2/kinds': {} };
    const s = require('node:http').createServer((req, res) => {
      req.resume();
      req.on('end', () => {
        if (req.url === '/file') setTimeout(() => req.socket.resetAndDestroy(), 200);
        res.end(JSON.stringify(answers[req.url] ?? {}));
      });
    });
    s.listen(0, '127.0.0.1', () => console.log(s.address().port));`], { stdio: ['ignore', 'pipe', 'inherit'], env: { PATH: process.env.PATH, HOME: TEST_HOME } });
  t.after(() => child.kill());
  site = `http://127.0.0.1:${await new Promise((ok) => child.stdout.once('data', (d) => ok(Number(String(d)))))}`;
}
after(() => removeDir(dir));

/** A file is fetched, then this process is held while the site drops the connection it came on. */
async function held() {
  await (await fetch(`${site}/file`)).text();
  await sleep(50);
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 600);
}
const at = () => ({ world: 'w', gateway: `${site.replace('http', 'ws')}/w/w/v2/ws` });
for (const [what, ask, good] of [
  ['the world\'s bootstrap, the first request after an install', () => pairAddress(`${site}/w/w`), (a) => a.world === 'w'],
  ['the address an account\'s command names', () => addressOf(`${site}/w/w`), (a) => a.world === 'w'],
  ['the address of a former Soul\'s world', () => endpointsOf(`${site}/w/w`), Boolean],
  ['what the site serves', () => servedBy(site), (c) => c.version === '1.0.0'],
  ['the world\'s name', () => worldNameOf(site, 'w'), (n) => n === 'A world'],
  ['the history\'s address', () => historyOf({ ...at(), directory: site }), (h) => h === `${site}/history/`],
  ['the world\'s entries', () => refreshEntries({ home: join(dir, 'entries'), token: 't', ...at() }), (e) => e.entries === 0],
  ['the world\'s kinds', () => refreshKindsText({ home: join(dir, 'kinds'), token: 't', ...at() }), (k) => k.changed === true],
  ['a file of the history', () => getter(`${site}/history/`)('day.json'), (b) => b.length > 0],
]) {
  test(`${what} is asked on a new connection when the old one was closed while this process was held`, async (t) => {
    await siteFor(t);
    await held();
    const got = await ask();
    assert.ok(good(got), JSON.stringify(got));
  });
}
