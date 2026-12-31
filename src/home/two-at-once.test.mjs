// Two programs of one home write one of its files at the same moment: two chats, a client and a command, a page's wish and a
// hook. Each reads the file whole, puts its own entry in and writes it back, so without a lock the later one writes back
// what it read before and the other's entry is gone, though both said ok. Here two real processes do it many times over,
// each through the function the client uses, and every entry of both is there at the end (`byItself`, home/lock.mjs).

import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import fs, { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const homes = [], TIMES = 150, A = `s_${'a'.repeat(32)}-1`, B = `s_${'b'.repeat(32)}-2`;
after(() => { for (const h of homes) rmSync(h, { recursive: true, force: true }); });
const at = (path) => JSON.stringify(new URL(path, import.meta.url).href);
function newHome(files = {}) {
  const home = join(mkdtempSync(join(tmpdir(), 'souls-two-at-once-')), '.souls');
  homes.push(join(home, '..'));
  for (const id of [A, B]) mkdirSync(join(home, 'souls', id, 'runtime'), { recursive: true });
  for (const [name, value] of Object.entries(files)) writeFileSync(join(home, name), typeof value === 'string' ? value : JSON.stringify(value), { mode: 0o600 });
  return home;
}
const kept = (home, name) => JSON.parse(readFileSync(join(home, name), 'utf8'));
/** Each of `programs` in a process of its own, all begun at one moment: `home`, `A`, `B`, `n` (0 to `times`) and `me` (0, 1) are there. */
async function together(home, programs, times = TIMES) {
  const from = Date.now() + 1200;
  const ended = await Promise.all(programs.map(({ use, does }, me) => new Promise((ok) => {
    const code = `${use}\nconst home = ${JSON.stringify(home)}, A = '${A}', B = '${B}', me = ${me};\nwhile (Date.now() < ${from});\nfor (let n = 0; n < ${times}; n++) { ${does} }`;
    const p = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.on('exit', (c) => ok({ c, err: err.slice(-800) }));
  })));
  assert.deepEqual(ended.map((e) => e.c), programs.map(() => 0), JSON.stringify(ended));
}
/** The names `<me>-<n>` of both that are not in `there`. */
const lost = (there, times = TIMES) => [0, 1].flatMap((me) => Array.from({ length: times }, (_, n) => `${me}-${n}`)).filter((k) => !there.includes(k));

test('config.json: what an install keeps and a world met at the same moment', async () => {
  const home = newHome({ 'config.json': {} });
  await together(home, [
    { use: `import { updateConfig } from ${at('../upgrade/served.mjs')};`, does: 'updateConfig(home, (c) => { (c.worlds ??= {})[`0-${n}`] = { url: `http://x/${n}` }; });' },
    { use: `import { openHome } from ${at('../soul/home.mjs')}; const h = openHome(${JSON.stringify(home)});`, does: 'h.ensureWorld(`https://w${n}.example/w/1-${n}`, { at: n });' }]);
  const { worlds } = kept(home, 'config.json');
  assert.deepEqual([Object.keys(worlds).filter((k) => /^0-/.test(k)).length, Object.values(worlds).filter((w) => w.at !== undefined).length], [TIMES, TIMES]);
});

test('config.json: the owner\'s setting beside an install\'s notes', async () => {
  const home = newHome({ 'config.json': {} });
  await together(home, [
    { use: `import { updateConfig } from ${at('../upgrade/served.mjs')};`, does: 'updateConfig(home, (c) => { (c.kept ??= []).push(`0-${n}`); });' },
    { use: `import { outputCommand } from ${at('./output.mjs')}; import { updateConfig } from ${at('../upgrade/served.mjs')};`, does: 'outputCommand(home, ["--chars", String(3000 + n)]); updateConfig(home, (c) => { (c.kept ??= []).push(`1-${c.output?.chars === 3000 + n ? n : "gone"}`); });' }]);
  assert.deepEqual(lost(kept(home, 'config.json').kept), []);
});

test('config.json: a rollback puts back the client, and not what somebody else wrote since it read', async () => {
  for (let k = 0; k < 6; k++) {
    const home = newHome({ 'config.json': { client: '0.6.2', previousClient: '0.6.1', worlds: {} }, 'credentials.json': { souls: {} } });
    mkdirSync(join(home, 'bin'));
    for (const [f, v] of [['eden.mjs', '0.6.2'], ['eden-0.6.1.mjs', '0.6.1']]) writeFileSync(join(home, 'bin', f), `const CLIENT_VERSION = '${v}';\n${'//\n'.repeat(200_000)}`);
    await together(home, [
      { use: `import { rollbackHome } from ${at('../upgrade/upgrade.mjs')};`, does: 'if (n === 5) rollbackHome(home);' },
      { use: `import { updateConfig } from ${at('../upgrade/served.mjs')};`, does: 'updateConfig(home, (c) => { (c.kept ??= []).push(`1-${n}`); });' }], 60);
    const c = kept(home, 'config.json');
    assert.deepEqual([c.client, c.kept.length], ['0.6.1', 60]);
  }
});

test('credentials.json: two logins to two accounts, each with its own secret', async () => {
  const home = newHome({ 'config.json': {}, 'credentials.json': { souls: {} } });
  const use = `import { login } from ${at('../account/account.mjs')};
const page = JSON.stringify({ world: 'eden', directory: '/', gateway: '/w/eden/v2/ws' });
const get = async () => ({ ok: true, status: 200, json: async () => JSON.parse(page), text: async () => page });
const send = async (u, o) => { const b = JSON.parse(o.body); return { ok: true, json: async () => ({ request: { id: 'r' + b.pollSecret.slice(0, 6), confirm: 'c' }, approvalURL: new URL('/pair?request=r' + b.pollSecret.slice(0, 6), u).href }) }; };`;
  await together(home, [0, 1].map(() => ({ use, does: 'await login(home, ["http://127.0.0.1:9/w/eden", "--as", `a${me}-${n}`], { send, get });' })), 60);
  assert.deepEqual(lost(Object.entries(kept(home, 'credentials.json').pendingLogins).filter(([, p]) => p.requestId).map(([k]) => k.slice(1)), 60), []);
});

test('automation.json: the owner\'s pause stays while a share is set', async () => {
  const home = newHome(), use = `import { readAutomation, setAutomation } from ${at('../wake/turns.mjs')};`;
  await together(home, [
    { use, does: 'setAutomation(home, { share: { soul: A, n: 1 + (n % 5) } }); if (readAutomation(home).shares[A] !== 1 + (n % 5)) throw new Error("the share went");' },
    { use, does: 'setAutomation(home, { paused: n % 2 === 0 }); if (readAutomation(home).paused !== (n % 2 === 0)) throw new Error("the pause went");' }]);
});

test('wishes.json: two wishes at once are both kept', async () => {
  const home = newHome(), use = `import { direct } from ${at('../wake/turn.mjs')}; import { join } from 'node:path'; import { readWishes } from ${at('../wake/turns.mjs')};`;
  const does = 'const s = [{ id: A, name: "Ada", dir: join(home, "souls", A) }], words = `${me}-${n}`; direct({ words }, s); const w = readWishes(s[0].dir).wishes.find((x) => x.words === words); if (!w) throw new Error(`${words} went`); direct({ done: w.n }, s); if (readWishes(s[0].dir).wishes.some((x) => x.words === words)) throw new Error(`${words} came back`);';
  await together(home, [{ use, does }, { use, does }]);
  assert.deepEqual(kept(home, join('souls', A, 'wishes.json')).wishes, []);
  assert.equal(kept(home, join('souls', A, 'wishes.json')).n, TIMES * 2, 'each has a number of its own');
});

test('what woke a Soul: the lines two waits hand it are all kept for its turn', async () => {
  const home = newHome(), use = `import { keepWoken } from ${at('../wake/turn.mjs')};`, does = 'keepWoken(home, A, [{ kind: "heard", qid: `${me}-${n}` }]);';
  await together(home, [{ use, does }, { use, does }], 10);
  const { readWoken } = await import('../wake/turn.mjs');
  assert.deepEqual(lost(readWoken(home, A).lines.map((l) => l.qid), 10), []);
});

test('the chats each addressed Soul is kept for', async () => {
  const home = newHome({ 'config.json': { worlds: { eden: { url: 'http://x/' } }, souls: { [A]: { id: A, name: 'Ada', world: 'eden' }, [B]: { id: B, name: 'Bo', world: 'eden' } } }, 'credentials.json': { souls: { [A]: { eden: { token: 't' } }, [B]: { eden: { token: 't' } } } } });
  const use = `import { keepAddressed } from ${at('./acting.mjs')};`, does = 'keepAddressed(home, { session_id: `${me}-${n}`, prompt: me ? "Ada: hello" : "Bo: hello" });';
  await together(home, [{ use, does }, { use, does }], 20);
  assert.deepEqual(lost(Object.keys(kept(home, 'chats.json')), 20), []);
});

test('the index of a Soul\'s pictures: the owner\'s no stays while a refusal is noted', async () => {
  const home = newHome(), use = `import { noteRefusal, readRecordings, setRecordings } from ${at('../shoot/recordings.mjs')}; import { join } from 'node:path'; const dir = join(${JSON.stringify(home)}, 'souls', '${A}');`;
  await together(home, [
    { use, does: 'noteRefusal(dir, { code: "no-browser", at: String(n) });' },
    { use, does: 'setRecordings(dir, { on: n % 2 === 0 }); if (readRecordings(dir).on !== (n % 2 === 0)) throw new Error("the answer went");' }]);
});

// What Windows says of a file that another program has open just then, played here for every system: the rename is refused twice, then goes.
test('a file that another program has open for a moment is written all the same: chats, pictures, wishes, what woke a Soul, the settings', async (t) => {
  const [{ keepAddressed }, { noteRefusal, readRecordings }, { direct, keepWoken, readWoken }, { outputCommand }, { openHome }] = await Promise.all(['./acting.mjs', '../shoot/recordings.mjs', '../wake/turn.mjs', './output.mjs', '../soul/home.mjs'].map((f) => import(f)));
  const home = newHome({ 'config.json': { worlds: { eden: { url: 'http://x/' } }, souls: { [A]: { id: A, name: 'Ada', world: 'eden' }, [B]: { id: B, name: 'Bo', world: 'eden' } } }, 'credentials.json': { souls: { [A]: { eden: { token: 't' } }, [B]: { eden: { token: 't' } } } } }), dir = join(home, 'souls', A);
  const real = fs.renameSync, met = new Map();
  t.after(() => { fs.renameSync = real; syncBuiltinESMExports(); });
  fs.renameSync = (from, to) => {
    const n = (met.get(to) ?? 0) + 1;
    met.set(to, n);
    if (n <= 2) throw Object.assign(new Error('EPERM: played'), { code: 'EPERM', syscall: 'rename' });
    return real(from, to);
  };
  syncBuiltinESMExports();
  keepAddressed(home, { session_id: 'c', prompt: 'Bo: hello' });
  noteRefusal(dir, { code: 'no-browser', at: '1' });
  direct({ words: 'paint' }, [{ id: A, name: 'Ada', dir }]);
  keepWoken(home, A, [{ kind: 'heard', qid: 'q' }]);
  outputCommand(home, ['--chars', '3000']);
  const first = [...met.values()];
  met.clear(); // config.json is refused twice for this writer too
  openHome(home).ensureWorld('https://w.example/w/1');
  assert.deepEqual([kept(home, 'chats.json'), readRecordings(dir).lastRefusal.at, kept(home, join('souls', A, 'wishes.json')).wishes.length, readWoken(home, A).lines.length, kept(home, 'config.json').output.chars, Object.keys(kept(home, 'config.json').worlds).length],
    [{ c: B }, '1', 1, 1, 3000, 2]);
  assert.ok(first.length >= 5 && met.size >= 1 && [...first, ...met.values()].every((n) => n >= 3), JSON.stringify([first, ...met.values()]));
});

test('a home that nobody can write a lock in is still read and written as before; one held all the while is refused, but for what is handed over once', async () => {
  const { byItself, holdFile } = await import('./lock.mjs');
  const home = newHome();
  assert.equal(byItself(home, () => byItself(home, () => 'inside')), 'inside');
  mkdirSync(join(home, 'odd'));
  writeFileSync(join(home, 'odd', 'file'), '');
  assert.equal(byItself(join(home, 'odd', 'file'), () => 'ran'), 'ran', 'no folder to lock');
  const { updateConfig } = await import('../upgrade/served.mjs'), first = join(home, '..', 'new', '.souls');
  updateConfig(first, (c) => { c.kept = 1; });
  assert.match(readFileSync(join(first, '.gitignore'), 'utf8'), /^\*$/m, 'a new home keeps out of git');
  const release = holdFile(join(home, '.lock'));
  let clock = 0;
  const real = performance.now;
  performance.now = () => (clock += 1000);
  try {
    assert.throws(() => byItself(home, () => 'ran', { sleepMs() {} }), { code: 'home-busy' });
    assert.equal(byItself(home, () => 'ran', { sleepMs() {}, anyway: true }), 'ran');
  } finally { performance.now = real; release(); }
});
