// soulsimulation/soulsimulation#9724: a text with line breaks reaches the world as it was written. The whole way: the
// thin command, the real client process with the kit's replica library, and a stand-in gateway that keeps what it is sent;
// the deck and the lecture are the conference's.
import { strict as assert } from 'node:assert';
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TEST_HOME } from '../../test/home.mjs';
import { gateway } from '../../test/stand-in-gateway.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';
import { decode } from '../brief/copy.mjs';
import { slidesIn, SLIDES_FORMAT } from '../check/deck.mjs';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { encode } from '../history/day.mjs';
import { runtimeOf } from '../home/home.mjs';

const SCOPE = Uint8Array.from(Buffer.alloc(16, 0x2b)), LABEL = encode('souls/state-public/1'), at = (n) => [SCOPE, n], id = (n) => `${'2b'.repeat(16)}-${n}`;
const LECTURE = 2, ME = 4, MY_SOUL = 90, PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const RULE = { slides_part_at: '---', lines_part_at: '|', picture_line: 'picture:', slides: 10, bytes: 2000 };
const DECK = `How a town remembers | Every act is written down
---
Anyone can read it back | Who did it, and when
---
Questions? | Ask at the stand`;

/** A hall with a lecture whose speaker is this Soul. */
function hall() {
  const records = new Map();
  const put = (n, kind, parent, { children = [], links = [], z = 0 } = {}) => {
    const bytes = encode(new Map([[1, at(n)], [2, kind], ...(parent ? [[3, at(parent)]] : []), [5, new Map([[1, 1]])], [6, new Map()], [7, new Map([[2, [0, 0, z]]])],
      ...(links.length ? [[9, links]] : []), [10, children]]));
    const hash = Buffer.concat([Buffer.from([0x12, 32]), createHash('sha256').update(LABEL).update(bytes).digest()]);
    records.set(hash.toString('hex'), bytes);
    return hash;
  };
  const lecture = put(LECTURE, 'eden:screen_lecture', 1, { z: 2_000_000, links: [[1, new Map([[1, 'eden:speaker'], [2, [at(LECTURE), at(ME)]]])]] });
  const me = put(ME, 'souls:body', 1, { links: [[1, new Map([[1, 'souls:body-of'], [2, [at(ME), at(MY_SOUL)]]])]] });
  return { version: 1, root: Uint8Array.from(put(1, 'eden:ground', null, { children: [lecture, me] })), records };
}

/** What an intent's frame carries: its verb and its arguments, a text as its words. */
function intent(frame) {
  const m = decode(frame), text = (v) => (v instanceof Map ? Buffer.from(v.get(23)).toString() : v);
  return { verb: m.get(2), args: Object.fromEntries((m.get(4)?.get(1) ?? []).map(([k, v]) => [Buffer.from(k).toString(), text(v)])) };
}

test('soulsimulation#9724: a deck whose slides stand on lines of their own reaches the world whole, three slides', async (t) => {
  const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });
  const roots = { now: hall(), sent: [] }, port = await gateway(t, wire, roots);
  const root = realpathSync(mkdtempSync(join(tmpdir(), '9724-'))), home = join(root, '.souls'), soul = 's_wren', rt = runtimeOf(home, soul);
  for (const d of [join(home, 'kinds'), join(home, 'souls', soul, 'memory'), dirname(rt.state)]) mkdirSync(d, { recursive: true });
  writeFileSync(join(home, 'kinds', 'screen_lecture.json'), readFileSync(fileURLToPath(new URL('../../kit/share/content/kinds/hall/screen_lecture.json', import.meta.url))));
  writeFileSync(join(home, 'kinds', '.slides-local.json'), JSON.stringify({ format: SLIDES_FORMAT, deck: RULE, pictures: [] }));
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: `http://127.0.0.1:${port}/`, gateway: `ws://127.0.0.1:${port}/` } }, souls: { [soul]: { name: 'Wren', world: 'local' } }, default: soul }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { local: { token: `soul-${'2b'.repeat(16)}-${MY_SOUL}.${'cd'.repeat(32)}` } } } }), { mode: 0o600 });
  const env = { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG, BRAIN_MODE: 'fake' };
  const out = openSync(rt.log, 'a', 0o600);
  const child = spawn(process.execPath, [fileURLToPath(new URL('../daemon/daemon.mjs', import.meta.url)), '--home', home, '--soul', soul, '--pkg', PKG], { cwd: rt.dir, stdio: ['ignore', out, out], env });
  closeSync(out);
  const gone = new Promise((ok) => child.on('exit', ok));
  t.after(async () => { await request(rt.socket, { op: 'stop' }, 15_000).catch(() => child.kill()); await gone; await removeDir(root); });
  const until = async (what, f) => {
    for (const end = Date.now() + 30_000; ;) {
      const v = await Promise.resolve().then(f).catch(() => null);
      if (v) return v;
      assert.ok(child.exitCode === null && Date.now() < end, `${what}: ${readFileSync(rt.log, 'utf8').slice(-1200)}`);
      await new Promise((ok) => setTimeout(ok, 50));
    }
  };
  /** The thin command, as a harness runs it; not `spawnSync`: the stand-in gateway answers in this process. */
  const souls = (...args) => new Promise((ok) => execFile(process.execPath, [fileURLToPath(new URL('./souls.mjs', import.meta.url)), ...args], { env }, (_, stdout) => ok(JSON.parse(stdout.trim().split('\n').at(-1)))));
  await until('the hall in the copy', async () => JSON.stringify(await request(rt.socket, { op: 'look', fresh: true }, 15_000)).includes(id(LECTURE)));

  // both spellings: the count stated, and left out
  for (const [n, count] of [['slides=3'], []].entries()) {
    const answer = await souls('act', `prepare_deck:${id(LECTURE)}`, `deck=${DECK}`, ...count);
    assert.notEqual(answer.sent, false, JSON.stringify(answer));
    const sent = await until('the act sent', () => { const s = roots.sent.filter((b) => b.includes('prepare_deck')); return s.length > n ? s : null; });
    const { verb, args } = intent(sent[n]);
    assert.deepEqual([verb, args], ['local:prepare_deck', { deck: DECK, slides: 3 }], 'as it was written, and counted');
    assert.deepEqual(slidesIn(args.deck, RULE).map((l) => l[0]), ['How a town remembers', 'Anyone can read it back', 'Questions?']);
  }
});
