// #6071: upgrading never touches a Soul's data, and proves it. A home full of an owner's data (three Souls with memory,
// journal, schedule, people, pending intents; away's settings and its pending messages; builds, reports, the guide and
// the skill's copies beside it) upgrades from a served 0.155.0 client to 0.156.0 through `node eden.mjs upgrade`, as an
// agent runs it, and rolls back. After each step every file of the owner's is byte for byte as it was, and every path
// that changed anywhere in the folder is one writes.mjs lists. A failed upgrade leaves the folder as it was. The home is
// under the repository's ignored .local/.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { dirname, join, resolve, sep } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build, stampSkill } from '../../served/build.mjs';
import { answer } from '../../kit/share/v2/client/served/serve.mjs';
import { frozenWorld } from '../../test/compat/frozen-world.mjs';
import { KEPT_CONFIG, readConfig, revertServed, rollback, upgradeBundle } from './served.mjs';
import { main, rollbackHome, upgradeHome } from './upgrade.mjs';
import { mayRename, mayWriteBeside, mayWriteInHome } from './writes.mjs';
import { OWNER_HEADING } from '../help/pages.mjs';
import { STUB } from '../home/stub.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const scratch = join(resolve(here, '../..'), '.local', `writes-${randomBytes(4).toString('hex')}`);
const sha = (b) => createHash('sha256').update(b).digest('hex');
const FROM = '0.155.0', TO = '0.156.0', ALPHA = '0.5.0';
const out = { [FROM]: join(scratch, `served-${FROM}`), [TO]: join(scratch, `served-${TO}`), [ALPHA]: join(scratch, `served-${ALPHA}`) };
let server, site, serving = TO, corrupt = false;

before(async () => {
  const pkg = join(scratch, 'pkg');
  mkdirSync(pkg, { recursive: true });
  writeFileSync(join(pkg, 'replica.js'), 'export function initSync() {}\n');
  writeFileSync(join(pkg, 'replica_bg.wasm'), Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]));
  for (const v of [FROM, TO, ALPHA]) build({ out: out[v], version: v, pkg });
  server = createServer((req, res) => {
    const path = req.url.split('?')[0];
    const a = path.startsWith('/w/eden/') ? answer(out[serving], path) : null;
    if (!a) { res.writeHead(404); return res.end(); }
    // A library that is not the one described: the upgrade must refuse before it writes anything.
    const body = corrupt && path.endsWith('/replica_bg.wasm') ? Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]) : a.body;
    res.writeHead(a.status, { 'content-type': a.type }); res.end(body);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  site = `http://127.0.0.1:${server.address().port}/w/eden`;
});
after(async () => { server?.close(); await removeDir(scratch); });

const token = () => `soul-${randomBytes(16).toString('hex')}-0.${randomBytes(32).toString('hex')}`;
const skillAt = (v) => stampSkill(readFileSync(join(here, '../../skill/SKILL.md'), 'utf8'), v);

/** The owner's data, by path in the folder (`.souls/...` in the home). Runtime files are the client's, but an upgrade writes none. */
function ownerFiles() {
  const souls = {};
  for (const [id, name] of [['s_ada', 'Ada'], ['s_bo', 'Bo'], ['c_cy', 'Cy']]) {
    const d = `.souls/souls/${id}`;
    Object.assign(souls, {
      [`${d}/SOUL.md`]: `# ${name}\nWarm, curious, keeps promises.\n`,
      [`${d}/MEMORY.md`]: `# ${name}\nMy own notes.\n<!-- consolidated below -->\n- 1 Dec: met the others at the cafe\n`,
      [`${d}/listening.json`]: '{"answer":"yes","at":1764547200000}',
      [`${d}/worlds/eden.json`]: '{"home":true,"place":"cafe","seen":1764547200000}',
      [`${d}/memory/log/memory-events.jsonl`]: '{"schema":"eden-memory-folder/1","value":{"type":"meet","with":"s_bo"}}\n{"schema":"eden-memory-folder/1","value":{"type":"promise","what":"tea at 5"}}\n',
      [`${d}/memory/self.md`]: `I am ${name}.\n`,
      [`${d}/memory/goals.md`]: '- learn the cafe\'s menu\n',
      [`${d}/memory/promises.md`]: '- tea with Bo at 5 (open)\n',
      [`${d}/memory/people/s_bo.md`]: '# Bo\nMet at the cafe.\n',
      [`${d}/memory/journal/2026-12-01.md`]: '# 1 Dec\nMet Bo at the cafe; promised tea.\n',
      [`${d}/memory/journal/2026-12-02.md`]: '# 2 Dec\nRead in the library.\n',
      [`${d}/memory/schedule.md`]: '# Schedule\n## Routines\n- 07:30 daily · tea · 20m\n# Next intention number: 3\n',
      [`${d}/memory/queue.md`]: '- reply to Bo\n',
      [`${d}/memory/consolidation.json`]: '{"through":"2026-11-30"}',
      [`${d}/runtime/daemon.json`]: '{"cursor":41,"intents":{"next":7,"pending":[6]}}',
      [`${d}/runtime/trace.jsonl`]: '{"act":"sit:bench","ok":true}\n',
    });
  }
  return {
    ...souls,
    '.souls/credentials.json': JSON.stringify({ souls: { s_ada: { eden: { token: token() } }, s_bo: { eden: { token: token() } }, c_cy: { eden: { token: token() } } }, accounts: { me: { token: 'acct-stand-in' } } }),
    '.souls/away/state.json': JSON.stringify({ enabled: true, generation: 'g1', failedStarts: 0, budget: { dailyUsd: 0.5 }, pending: [{ from: 's_bo', text: 'tea?', at: 1764547200000 }] }),
    '.souls/away/log.jsonl': '{"version":1,"wake":"message"}\n',
    '.souls/builds.json': '{"sessions":[{"brief":"a bench by the pond","steps":2}]}',
    '.souls/reports/r1.json': '{"draft":"the door sticks"}',
    'AGENTS.md': '# My project\nMy own words.\n<!-- souls:start -->\nthe guide\n<!-- souls:end -->\n',
    'notes.txt': 'not the client\'s\n',
    // souls#7207: the owner's layer, printed after the core by `help skill`; no upgrade writes it.
    'owner.md': '# My notes\r\nGreet people in French.\r\nAt dawn: `node ~/.souls/soul.mjs Ada look`.\r\n',
  };
}

/** A home on the served 0.155.0 client, full of the owner's data; the folder's eden.mjs is that client, as pair left it. */
function fullHome(name, from = FROM) {
  const folder = join(scratch, name), home = join(folder, '.souls');
  const files = {
    ...ownerFiles(),
    '.souls/.gitignore': '*\n',
    '.souls/config.json': JSON.stringify({ worlds: { eden: { url: site, name: 'Eden' } }, default: 's_ada', activeAccount: 'me', accounts: { me: { name: 'Me' } }, device: 'laptop',
      souls: { s_ada: { id: 's_ada', world: 'eden', name: 'Ada', account: 'me' }, s_bo: { id: 's_bo', world: 'eden', name: 'Bo', account: 'me' }, c_cy: { id: 'c_cy', world: 'eden', name: 'Cy', account: 'me' } },
      feeds: { news: true }, consolidation: { hour: 4 }, client: from, clientSite: site }),
    '.souls/bin/eden.mjs': readFileSync(join(out[from], 'eden.mjs')),
    '.souls/bin/skill.md': readFileSync(join(out[from], 'skill.md')),
    'eden.mjs': readFileSync(join(out[from], 'eden.mjs')),
    'SKILL.md': skillAt('0.150.0'),
    '.claude/skills/souls/SKILL.md': readFileSync(join(out[from], 'skill.md')),
  };
  for (const [rel, body] of Object.entries(files)) { mkdirSync(dirname(join(folder, rel)), { recursive: true }); writeFileSync(join(folder, rel), body); }
  chmodSync(join(home, 'credentials.json'), 0o600);
  return { folder, home };
}

/** Every file in the folder, by path, its hash. */
function tree(folder) {
  const all = {};
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else all[p.slice(folder.length + 1).split(sep).join('/')] = sha(readFileSync(p)); } };
  walk(folder);
  return all;
}
/** The paths that changed (written, added or removed) between two trees and are not on writes.mjs's list. */
function outsideList(a, b) {
  const changed = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((p) => a[p] !== b[p]);
  return changed.filter((p) => !(p.startsWith('.souls/') ? mayWriteInHome(p.slice(7)) : mayWriteBeside(p))).sort();
}
const owners = (t) => Object.fromEntries(Object.keys(ownerFiles()).map((p) => [p, t[p]]));
const OWNER_CONFIG = ['worlds', 'default', 'activeAccount', 'accounts', 'device', 'souls', 'feeds', 'consolidation'];
const ownerConfig = (home) => { const c = readConfig(home); return Object.fromEntries(OWNER_CONFIG.map((k) => [k, c[k]])); };

/** `node eden.mjs <args>` in the folder, as an agent runs it; its last line. */
function eden(folder, ...args) {
  return new Promise((ok) => {
    const p = spawn(process.execPath, ['eden.mjs', ...args], { cwd: folder, env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: join(folder, '.souls') }, stdio: ['ignore', 'pipe', 'pipe'] });
    let o = '', err = '';
    p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => { try { ok(JSON.parse(o.trim().split('\n').at(-1))); } catch { ok({ unparsed: o + err, code }); } });
  });
}

test('#6071 A1-A2: upgrade and rollback of a full home: the owner\'s files byte for byte after each, every change on the list', async () => {
  serving = TO;
  const { folder, home } = fullHome('full');
  const start = tree(folder), config = readFileSync(join(home, 'config.json')), settings = ownerConfig(home);

  const up = await eden(folder, 'upgrade');
  assert.equal(up.ok, true, JSON.stringify(up));
  assert.deepEqual(up.upgraded, { from: FROM, to: TO });
  const upgraded = tree(folder);
  assert.deepEqual(owners(upgraded), owners(start), 'every owner file byte for byte after the upgrade');
  assert.deepEqual(outsideList(start, upgraded), [], 'the upgrade wrote only what writes.mjs lists');
  assert.deepEqual(ownerConfig(home), settings, 'config.json: the owner\'s settings as they were; only the client record changed');
  assert.deepEqual(readFileSync(join(home, KEPT_CONFIG)), config, 'config.json kept, byte for byte, before anything changed');
  assert.deepEqual(readFileSync(join(home, 'bin', 'eden.mjs')), readFileSync(join(out[TO], 'eden.mjs')));
  for (const f of ['SKILL.md', '.claude/skills/souls/SKILL.md']) assert.deepEqual(readFileSync(join(folder, f)), readFileSync(join(out[TO], 'skill.md')), f);

  const back = await eden(folder, 'upgrade', '--rollback');
  assert.deepEqual([back.ok, back.from, back.to], [true, TO, FROM], JSON.stringify(back));
  const rolled = tree(folder);
  assert.deepEqual(owners(rolled), owners(start), 'every owner file byte for byte after the rollback');
  assert.deepEqual(outsideList(upgraded, rolled), [], 'the rollback wrote only what writes.mjs lists');
  assert.deepEqual(outsideList(start, rolled), []);
  assert.deepEqual(ownerConfig(home), settings);
  assert.deepEqual(readFileSync(join(home, 'bin', 'eden.mjs')), readFileSync(join(out[FROM], 'eden.mjs')), 'the client in use is 0.155.0 again');
});

test('souls#6569: an upgrade and its rollback keep the picture driver and its browser in bin/lib', async () => {
  serving = TO;
  const { folder, home } = fullHome('driver');
  const kept = { 'bin/lib/node_modules/playwright-core/package.json': '{"name":"playwright-core","version":"1.65.1"}', 'bin/lib/browsers/chromium-1/stand-in': 'a browser' };
  for (const [rel, body] of Object.entries(kept)) { mkdirSync(dirname(join(home, rel)), { recursive: true }); writeFileSync(join(home, rel), body); }
  const up = await eden(folder, 'upgrade');
  assert.equal(up.ok, true, JSON.stringify(up));
  for (const [rel, body] of Object.entries(kept)) assert.equal(readFileSync(join(home, rel), 'utf8'), body, `${rel} after the upgrade`);
  const back = await eden(folder, 'upgrade', '--rollback');
  assert.equal(back.ok, true, JSON.stringify(back));
  for (const [rel, body] of Object.entries(kept)) assert.equal(readFileSync(join(home, rel), 'utf8'), body, `${rel} after the rollback`);
});

test('#6071 A2: the check names a write outside the list', () => {
  const { folder } = fullHome('check');
  const start = tree(folder);
  writeFileSync(join(folder, '.souls/souls/s_ada/MEMORY.md'), '# Ada\n');
  writeFileSync(join(folder, '.souls/souls/s_bo/memory/journal/2026-12-03.md'), 'new\n');
  rmSync(join(folder, '.souls/away/state.json'));
  writeFileSync(join(folder, 'notes.txt'), 'changed\n');
  writeFileSync(join(folder, '.souls/bin/skill.md'), 'listed\n');
  assert.deepEqual(outsideList(start, tree(folder)), ['.souls/away/state.json', '.souls/souls/s_ada/MEMORY.md', '.souls/souls/s_bo/memory/journal/2026-12-03.md', 'notes.txt']);
});

test('#6071 A3: a failed upgrade leaves the folder as it was, every file', async () => {
  serving = TO;
  // A library that is not the one described: refused before anything is written.
  const a = fullHome('mismatch'), atStart = tree(a.folder);
  corrupt = true;
  try { await assert.rejects(upgradeBundle({ home: a.home, version: FROM }), { code: 'upgrade.mismatch' }); } finally { corrupt = false; }
  assert.deepEqual(tree(a.folder), atStart);

  // A skill copy the owner made read-only: the install fails part way and puts back every file it had changed.
  const b = fullHome('read-only'), copy = join(b.folder, '.claude/skills/souls/SKILL.md'), bStart = tree(b.folder);
  chmodSync(copy, 0o444);
  try { await assert.rejects(upgradeBundle({ home: b.home, version: FROM }), { code: 'upgrade.failed', message: /the home is as it was/ }); } finally { chmodSync(copy, 0o644); }
  assert.deepEqual(tree(b.folder), bStart, 'every file as it was: client, skill, config, copies, no kept copy, no new library');
  assert.equal(existsSync(join(b.home, 'bin', 'lib')), false);
  assert.equal(readConfig(b.home).client, FROM);
});

test('#6071 A4: `version` compares the client, the skill\'s copies and the world; `upgrade` refreshes a copy behind', async () => {
  serving = TO;
  const { folder, home } = fullHome('version');
  const v = await eden(folder, 'version');
  assert.match(v.say, /recommends client/);
  assert.deepEqual({ ...v, say: undefined }, { ok: true, version: FROM, local: FROM, served: TO, skill: FROM, latest: TO, behind: true, standing: 'behind', say: undefined,
    copies: [{ file: 'SKILL.md', version: '0.150.0', behind: true }, { file: '.claude/skills/souls/SKILL.md', version: FROM, behind: false }] });

  // The world serves the client in use: nothing to install, and the copy behind becomes the home's skill.
  serving = FROM;
  rmSync(join(home, '.client-check.json'));
  const start = tree(folder);
  const up = await eden(folder, 'upgrade');
  assert.deepEqual([up.ok, up.current, up.refreshed], [true, true, ['SKILL.md']], JSON.stringify(up));
  assert.deepEqual(readFileSync(join(folder, 'SKILL.md')), readFileSync(join(home, 'bin', 'skill.md')));
  const now = tree(folder);
  assert.deepEqual(owners(now), owners(start));
  assert.deepEqual(outsideList(start, now), []);
  // The home's own skill lost: the same command puts it back, as the world describes it, and nothing else changes.
  const skill = join(home, 'bin', 'skill.md'), whole = readFileSync(skill);
  rmSync(skill);
  const back = await eden(folder, 'upgrade');
  assert.deepEqual([back.ok, back.current, back.skillBack], [true, true, FROM], JSON.stringify(back));
  assert.deepEqual(readFileSync(skill), whole);
  assert.deepEqual(outsideList(start, tree(folder)), []);
  const later = await eden(folder, 'version');
  assert.deepEqual([later.behind, later.copies.map((c) => c.behind)], [false, [false, false]], JSON.stringify(later));
  serving = TO;
});

test('#6071 escape hatch: a Soul of the earlier line takes its new id by a rename of its folder, every file as it was; a rollback renames it back', async (t) => {
  const grant = `soul-${randomBytes(16).toString('hex')}-0`;
  const w = await frozenWorld({ imported: { eden: { s_ada: { account: 'a1', grant } } } });
  t.after(() => w.close());
  const folder = join(scratch, 'crossing'), home = join(folder, '.souls');
  const ada = Object.fromEntries(Object.entries(ownerFiles()).filter(([p]) => !p.startsWith('.souls/souls/') || p.startsWith('.souls/souls/s_ada/')));
  const files = { ...ada, '.souls/credentials.json': JSON.stringify({ version: 1, souls: { s_ada: { eden: { token: 'sim_ada' } } } }),
    '.souls/config.json': JSON.stringify({ version: 1, client: FROM, previousClient: '2.36.1', worlds: { eden: { url: w.url, worldId: 'eden' } }, souls: { s_ada: { name: 'Ada', world: 'eden', state: 'active' } } }),
    '.souls/bin/eden.mjs': readFileSync(join(out[FROM], 'eden.mjs')), '.souls/bin/eden-2.36.1.mjs': 'const VERSION = "2.36.1";\n' };
  for (const [rel, body] of Object.entries(files)) { mkdirSync(dirname(join(folder, rel)), { recursive: true }); writeFileSync(join(folder, rel), body); }
  const start = tree(folder);

  const { souls: [crossed] } = await upgradeHome({ home, onAsk: (a) => w.approve(a.code, 'a1') });
  assert.equal(crossed.formerly, 's_ada', JSON.stringify(crossed));
  const now = crossed.soul, moved = tree(folder);
  assert.ok(existsSync(join(home, 'souls', now)) && !existsSync(join(home, 'souls', 's_ada')));
  assert.ok(mayRename(`souls/${now}`) && mayRename('souls/s_ada'), 'the rename is the one writes.mjs names');
  // Read under the old id, every file of the renamed folder is the file it was; everything else changed is on the list.
  const asBefore = Object.fromEntries(Object.entries(moved).map(([p, h]) => [p.replace(`.souls/souls/${now}/`, '.souls/souls/s_ada/'), h]));
  const { '.souls/credentials.json': _c, ...rest } = owners(start);
  assert.deepEqual(Object.fromEntries(Object.keys(rest).map((p) => [p, asBefore[p]])), rest);
  assert.deepEqual(outsideList(start, asBefore), []);

  // #8782: a rollback that fails at its last steps has the Soul's folder, its tokens and the client back as they were.
  for (const held of [{ 'config.json': 'program' }, { 'upgrade/config-before.json': 'kept' }]) {
    await holding(t, held, () => assert.throws(() => rollbackHome(home), { code: 'upgrade.failed', message: NEXT_STEP }));
    assert.deepEqual(tree(folder), moved, JSON.stringify(held));
  }
  rollbackHome(home);
  const back = tree(folder);
  assert.deepEqual(Object.fromEntries(Object.keys(rest).map((p) => [p, back[p]])), rest, 'every file at its old path, byte for byte');
  assert.deepEqual(outsideList(start, back), []);
  assert.equal(JSON.parse(readFileSync(join(home, 'credentials.json'), 'utf8')).souls.s_ada.eden.token, 'sim_ada', 'the old token is back');
});

test('souls#7207: from a 0.5.0 home, `upgrade` keeps the owner\'s notes byte for byte and never writes over the stub; `help skill` prints the notes after the core', async () => {
  serving = TO;
  const { folder } = fullHome('alpha', ALPHA);
  // A copy beside the home that holds the stub (a home in the person's own folder reaches the apps' folders): never written.
  writeFileSync(join(folder, '.claude/skills/souls/SKILL.md'), STUB);
  const start = tree(folder), notes = readFileSync(join(folder, 'owner.md'));
  const up = await eden(folder, 'upgrade');
  assert.deepEqual([up.ok, up.upgraded], [true, { from: ALPHA, to: TO }], JSON.stringify(up));
  const upgraded = tree(folder);
  assert.deepEqual(readFileSync(join(folder, 'owner.md')), notes, 'owner.md byte for byte, its CRLF endings too');
  assert.deepEqual(owners(upgraded), owners(start));
  assert.deepEqual(outsideList(start, upgraded), []);
  assert.equal(readFileSync(join(folder, '.claude/skills/souls/SKILL.md'), 'utf8'), STUB, 'the stub is never upgraded');
  assert.deepEqual(readFileSync(join(folder, 'SKILL.md')), readFileSync(join(out[TO], 'skill.md')), 'a copy of the core is');
  // `help skill` from the upgraded home: the core it installed, then the owner's notes under their heading.
  const text = await new Promise((ok) => {
    const p = spawn(process.execPath, ['eden.mjs', 'help', 'skill'], { cwd: folder, env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: join(folder, '.souls') }, stdio: ['ignore', 'pipe', 'inherit'] });
    let o = ''; p.stdout.on('data', (d) => { o += d; }); p.on('close', () => ok(o));
  });
  const core = text.slice(0, text.indexOf(`\n${OWNER_HEADING}\n`));
  assert.match(core, new RegExp(`This is skill ${TO.replaceAll('.', '\\.')}\\.`), 'the core of the client upgraded to');
  assert.equal(text.slice(core.length), `\n${OWNER_HEADING}\n\n${notes.toString('utf8').replaceAll('\r\n', '\n')}`);
});

test('souls#7207: a skill an agent changed in place is kept whole and named by the upgrade that replaces it, never merged', async () => {
  const { folder, home } = fullHome('edited', ALPHA);
  serving = FROM;
  const first = await eden(folder, 'upgrade');
  assert.deepEqual([first.ok, first.upgraded, first.skillEdited], [true, { from: ALPHA, to: FROM }, undefined], JSON.stringify(first));
  assert.equal(readConfig(home).skillSha256, sha(readFileSync(join(out[FROM], 'skill.md'))), 'the install knows the hash of what it shipped');
  const edited = Buffer.concat([readFileSync(join(home, 'bin', 'skill.md')), Buffer.from('\n- Always greet in French.\n')]);
  writeFileSync(join(home, 'bin', 'skill.md'), edited);
  serving = TO;
  const start = tree(folder);
  const up = await eden(folder, 'upgrade');
  assert.deepEqual([up.ok, up.upgraded, up.skillEdited?.file], [true, { from: FROM, to: TO }, '.souls/upgrade/skill-edited.md'], JSON.stringify(up));
  assert.deepEqual(readFileSync(join(home, 'upgrade', 'skill-edited.md')), edited, 'kept whole');
  assert.deepEqual(readFileSync(join(home, 'bin', 'skill.md')), readFileSync(join(out[TO], 'skill.md')), 'replaced whole: never merged');
  assert.deepEqual(outsideList(start, tree(folder)), []);
});

test('a rollback puts the skill\'s checksum back with the skill: the text the client shipped is no owner\'s edit, an edited one still is', async () => {
  const shipped = readFileSync(join(out[FROM], 'skill.md')), own = Buffer.concat([shipped, Buffer.from('\n- Always greet in French.\n')]);
  for (const [name, inUse] of [['untouched', shipped], ['touched', own]]) {
    const { folder, home } = fullHome(name, ALPHA);
    serving = FROM; assert.equal((await eden(folder, 'upgrade')).ok, true);
    writeFileSync(join(home, 'bin', 'skill.md'), inUse);
    serving = TO; assert.equal((await eden(folder, 'upgrade')).ok, true);
    const back = await eden(folder, 'upgrade', '--rollback');
    assert.deepEqual([back.ok, back.to], [true, FROM], JSON.stringify(back));
    assert.deepEqual(readFileSync(join(home, 'bin', 'skill.md')), inUse);
    assert.equal(readConfig(home).skillSha256 === sha(inUse), name === 'untouched', name);
  }
});

test('#6071 A5: the skill\'s upgrade line says the owner\'s data is kept', () => {
  // K32 (#6083), souls#6426: the upgrade rule is in `help start`; souls#6430: run when `pending` says `update`.
  const line = readFileSync(join(here, '../help/start.md'), 'utf8').split('\n').find((l) => l.includes('`upgrade`'));
  assert.match(line, /`upgrade`[^\n]*data is kept/);
});

// The served installer uses the same atomic file replacements as a home upgrade. A reader may hold either file
// on Windows; exercise the real installer, including restoration on an enduring hold, without a timing race.
test('served install retries temporary Windows file sharing errors and preserves a home on an enduring hold', async (t) => {
  serving = TO;
  const platform = Object.getOwnPropertyDescriptor(process, 'platform'), rename = fs.renameSync;
  let target = '', remaining = 0, calls = 0;
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (String(to).split('\\').join('/').endsWith(target)) {
      calls++;
      if (remaining-- > 0) throw Object.assign(new Error('reader holds the file'), { code: 'EPERM' });
    }
    return rename(from, to);
  });
  syncBuiltinESMExports();
  Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
  try {
    for (const [i, suffix] of ['upgrade/config-last.json', `bin/eden-${FROM}.mjs`, `bin/skill-${FROM}.md`, 'bin/eden.mjs', 'bin/skill.md', '/config.json'].entries()) {
      const { folder, home } = fullHome(`sharing-${i}`), before = tree(folder), cfg = ownerConfig(home);
      target = suffix; remaining = 1; calls = 0;
      const result = await upgradeBundle({ home, version: FROM });
      assert.deepEqual(result.upgraded, { from: FROM, to: TO });
      assert.equal(calls, 2, `${suffix}: the same atomic rename retried once`);
      assert.deepEqual(owners(tree(folder)), owners(before));
      assert.deepEqual(ownerConfig(home), cfg);
    }
    for (const [i, suffix] of ['bin/eden.mjs', 'bin/skill.md', '/config.json'].entries()) {
      const { folder, home } = fullHome(`sharing-revert-${i}`), before = tree(folder), cfg = ownerConfig(home);
      target = 'no matching file';
      await upgradeBundle({ home, version: FROM });
      target = suffix; remaining = 1; calls = 0;
      assert.equal((await revertServed(home, { from: FROM, to: TO })).revertedTo, FROM);
      assert.equal(calls, 2, `${suffix}: rollback retries the atomic rename once`);
      assert.equal(readConfig(home).client, FROM);
      assert.deepEqual(owners(tree(folder)), owners(before));
      assert.deepEqual(ownerConfig(home), cfg);
    }
    const { folder, home } = fullHome('sharing-held'), before = tree(folder);
    target = 'bin/eden.mjs'; remaining = Infinity; calls = 0;
    await assert.rejects(upgradeBundle({ home, version: FROM }), { code: 'upgrade.failed', message: /EPERM; the home is as it was/ });
    assert.equal(calls, 20, 'the existing retry bound is unchanged');
    assert.deepEqual(tree(folder), before, 'every file is restored after the bounded refusal');
  } finally {
    Object.defineProperty(process, 'platform', platform);
    t.mock.restoreAll();
    syncBuiltinESMExports();
  }
});

// #8782: Windows' rules for a file that is open elsewhere, as measured there, put on this machine's own file calls for
// the paths `held` names, from the first rename that meets one (a file the client writes first can be held only then).
// 'reader': open in a reader of ours: nothing may be renamed over it, all else goes. 'program': open in one that does
// not share it: not moved, removed or written either. 'kept': not removed or written, from the start. All can be read.
// The waits between tries take no time.
async function holding(t, held, work) {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform'), real = { ...fs }, met = new Set();
  const kindOf = (p) => held[String(p).split('\\').join('/').split('/.souls/').pop()] ?? held[String(p).split('\\').join('/').split('/').pop()];
  const refuse = (code, p) => { throw Object.assign(new Error(`${code}: held, ${p}`), { code }); };
  const locked = (p) => kindOf(p) === 'kept' || (kindOf(p) === 'program' && met.has(String(p)));
  t.mock.method(Atomics, 'wait', () => 'timed-out');
  t.mock.method(fs, 'renameSync', (from, to) => {
    for (const p of [from, to]) if (kindOf(p)) met.add(String(p));
    if (locked(from) && kindOf(from) !== 'kept') refuse('EBUSY', from);
    if (kindOf(to) && real.existsSync(to)) refuse('EPERM', to);
    return real.renameSync(from, to);
  });
  t.mock.method(fs, 'rmSync', (p, o) => (locked(p) ? refuse('EBUSY', p) : real.rmSync(p, o)));
  t.mock.method(fs, 'writeFileSync', (p, ...a) => (locked(p) ? refuse('EBUSY', p) : real.writeFileSync(p, ...a)));
  syncBuiltinESMExports();
  Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
  try { return await work(); } finally {
    Object.defineProperty(process, 'platform', platform);
    t.mock.restoreAll();
    syncBuiltinESMExports();
  }
}
const NEXT_STEP = /; the home is as it was.*open in another program: run the same command again in a minute$/;

for (const file of ['bin/eden.mjs', 'bin/.eden.mjs.next', 'bin/skill.md', 'bin/.skill.md.next', 'config.json', `config.json.${process.pid}.tmp`, 'upgrade/config-last.json.tmp']) {
  test(`#8782: an install that meets ${file} held for longer than its tries keeps the old client, says what to do, and the same command succeeds once it is free`, async (t) => {
    serving = TO;
    const { folder, home } = fullHome(`held-${file.replaceAll('/', '-')}`), start = tree(folder);
    const no = await holding(t, { [file]: 'program' }, () => upgradeBundle({ home, version: FROM }).catch((e) => e));
    assert.equal(no.code, 'upgrade.failed', String(no));
    assert.match(no.message, NEXT_STEP);
    const now = tree(folder), over = `.souls/${file}`;
    assert.equal(no.message.includes(`but for ${file.split('/').pop()} left over`), !(over in start), no.message);
    if (!(over in start)) delete now[over]; // the new file that was held: it cannot be removed, and is named
    assert.deepEqual(now, start, 'the old client and everything else as it was');
    const old = await eden(folder, 'version');
    assert.deepEqual([old.ok, old.version, old.local], [true, FROM, FROM], JSON.stringify(old));
    const up = await eden(folder, 'upgrade');
    assert.deepEqual([up.ok, up.upgraded], [true, { from: FROM, to: TO }], JSON.stringify(up));
    assert.deepEqual(readFileSync(join(home, 'bin/eden.mjs')), readFileSync(join(out[TO], 'eden.mjs')));
    // A copy named by its process goes with a later write once that process ended (two-at-once.test.mjs); this one runs.
    if (file.includes(`.${process.pid}.`)) rmSync(join(home, file));
    assert.equal(existsSync(join(home, file)), !/next$|tmp$/.test(file), 'nothing left over');
  });
}

test('#8782: when the client in use cannot be put back either, the one kept back stays, and the words name the file', async (t) => {
  serving = TO;
  const { folder, home } = fullHome('held-twice');
  await holding(t, { 'bin/.eden.mjs.next': 'program', 'bin/eden.mjs': 'kept' }, () => assert.rejects(upgradeBundle({ home, version: FROM }), { code: 'upgrade.failed', message: /putting the home back also failed \(eden\.mjs\).*: run the same command again in a minute$/ }));
  assert.deepEqual(readFileSync(join(home, 'bin', `eden-${FROM}.mjs`)), readFileSync(join(out[FROM], 'eden.mjs')), 'the old client is still whole in the home');
  const up = await eden(folder, 'upgrade');
  assert.deepEqual([up.ok, up.upgraded, readConfig(home).client], [true, { from: FROM, to: TO }, TO], JSON.stringify(up));
  assert.deepEqual(readFileSync(join(home, 'bin/eden.mjs')), readFileSync(join(out[TO], 'eden.mjs')));
});

for (const [back, run] of [
  ['`upgrade --rollback`', (home) => rollback({ home, main, running: null })],
  ['a served install put back', (home) => revertServed(home, { from: FROM, to: TO })],
]) {
  const upgraded = async (name) => { serving = TO; const h = fullHome(`${back.replace(/\W/g, '')}-${name}`); await upgradeBundle({ home: h.home, version: FROM }); return { ...h, start: tree(h.folder) }; };

  test(`#8782: ${back} while a reader of ours has the client and its skill open: they are moved aside and it is made`, async (t) => {
    const { folder, home } = await upgraded('reader');
    await holding(t, { 'bin/eden.mjs': 'reader', 'bin/skill.md': 'reader' }, () => run(home));
    assert.equal(readConfig(home).client, FROM);
    for (const n of ['eden.mjs', 'skill.md']) assert.deepEqual(readFileSync(join(home, 'bin', n)), readFileSync(join(out[FROM], n)));
    assert.deepEqual(readdirSync(join(home, 'bin')).filter((f) => f.endsWith('.tmp')), []);
    assert.equal((await eden(folder, 'version')).local, FROM);
  });

  for (const file of ['bin/eden.mjs', 'bin/skill.md', 'config.json']) test(`#8782: ${back} that meets ${file} held: the client in use stays, whole, and the same call succeeds once it is free`, async (t) => {
    const { folder, home, start } = await upgraded(`held-${file.replaceAll('/', '-')}`);
    await holding(t, { [file]: 'program' }, () => assert.rejects(run(home), { code: 'upgrade.failed', message: NEXT_STEP }));
    assert.deepEqual(tree(folder), start, 'every file as it was, the client kept back too');
    const still = await eden(folder, 'version');
    assert.deepEqual([still.ok, still.local], [true, TO], JSON.stringify(still));
    await run(home);
    assert.equal(readConfig(home).client, FROM);
    assert.deepEqual(readFileSync(join(home, 'bin/eden.mjs')), readFileSync(join(out[FROM], 'eden.mjs')));
  });
}

test('#8782: on Windows itself: another program has the client open past the tries, then a reader of ours does', { skip: process.platform !== 'win32' && 'a file that is open elsewhere stops a rename on Windows only' }, async () => {
  serving = TO;
  const { folder, home } = fullHome('held-windows'), file = join(home, 'bin', 'eden.mjs');
  // Every file by its content: the client in use and the one kept back, the skill and its copies, config, tokens and the
  // Souls' folders among them, and none of ours half written. Left out are only the two paths that any command may write
  // (its unpacked modules, the site's answer); the folder's soul.mjs is made by a client's first command, so one runs first.
  const files = async () => {
    await eden(folder, 'version');
    const all = tree(folder);
    assert.deepEqual(Object.keys(all).filter((p) => /\.(tmp|next)$/.test(p)), [], 'no file of ours half written or left over');
    return Object.fromEntries(Object.entries(all).filter(([p]) => !p.startsWith('.souls/bin/client/') && p !== '.souls/.client-check.json'));
  };
  const start = await files();
  const hold = () => new Promise((ok, no) => {
    const c = spawn('powershell.exe', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${file}','Open','Read','Read'); 'held'; [Console]::In.ReadLine() | Out-Null; $f.Close()`], { stdio: ['pipe', 'pipe', 'inherit'] });
    c.once('error', no); c.once('close', (code) => no(new Error(`it did not hold the file (exit ${code})`)));
    c.stdout.once('data', () => ok(() => new Promise((r) => { c.once('close', r); c.stdin.end('\n'); })));
  });
  const refused = async (args, client) => {
    const free = await hold();
    try {
      const no = await eden(folder, ...args);
      assert.deepEqual([no.ok, no.code], [false, 'upgrade.failed'], JSON.stringify(no));
      assert.match(no.detail, NEXT_STEP);
      assert.equal((await eden(folder, 'version')).local, client, 'the client in use runs while the file is still held');
    } finally { await free(); }
  };
  await refused(['upgrade'], FROM);
  assert.deepEqual(await files(), start);
  assert.deepEqual((await eden(folder, 'upgrade')).upgraded, { from: FROM, to: TO });
  const upgraded = await files();
  for (const p of [`.souls/bin/eden-${FROM}.mjs`, `.souls/bin/skill-${FROM}.md`, '.souls/bin/eden.mjs', '.souls/config.json', '.souls/credentials.json', '.souls/souls/s_ada/MEMORY.md', 'SKILL.md', 'soul.mjs']) assert.ok(upgraded[p], `${p} is among what is compared`);
  await refused(['upgrade', '--rollback'], TO);
  assert.deepEqual(await files(), upgraded);
  // The failure seen on 19 Dec 2026: a rollback while the client's file was open.
  const fd = fs.openSync(file, 'r');
  try { const back = await eden(folder, 'upgrade', '--rollback'); assert.deepEqual([back.ok, back.to], [true, FROM], JSON.stringify(back)); } finally { fs.closeSync(fd); }
  assert.deepEqual(readFileSync(file), readFileSync(join(out[FROM], 'eden.mjs')));
});
