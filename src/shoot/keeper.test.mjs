// The page kept open between looks (soulsimulation/soulsimulation#11473): one for many looks, and who ends it and when. The browser is a stand-in.
import '../../test/guard.mjs';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { freeShare, lookKept, looker, mostBytes, openSoon, serve, weightOf } from './keeper.mjs';
import { atKeeper, keeperAt } from './shoot.mjs';

const W = 'soulsimulation/soulsimulation#11473: ', unix = { skip: process.platform === 'win32' };
/** A stand-in for `openWorld`: each page it opens is kept in `seen.pages`, and `page.ends(what)` is its crash or its closing. */
function browser(ready = 'shot-ready') {
  const seen = { opened: [], closed: 0, pages: [] };
  const open = async ({ address }) => {
    seen.opened.push(address);
    const on = {}, page = { hangs: false, on: (what, f) => { on[what] = f; }, ends: (what) => on[what]?.(), isClosed: () => false, setViewportSize: async () => {},
      evaluate: async () => (page.hangs ? new Promise(() => {}) : null), screenshot: async ({ path }) => { if (path.startsWith(tmpdir())) writeFileSync(path, ''); } };
    seen.pages.push(page);
    return { page, size: [64, 64], drawn: { capture: false, ready, why: 'a stand-in' }, close: async () => { seen.closed += 1; page.ends('close'); } };
  };
  return { seen, open, pw: () => ({}) };
}
const PAGE = 'http://a.test/w/a/', asked = { name: 'a', size: [64, 64], eyes: false, face: false };
/** A keeper beside a profile of its own, started as `lookKept` starts one. */
function kept(t, { opens, ...more } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'souls-keeper-')), profile = join(dir, 'shoot-browser'), { seen, open, pw } = browser();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  let over; const ended = new Promise((ok) => { over = ok; }), started = [], said = [], refused = [];
  const start = (at, how) => { started.push(how); void serve(at, { idle: 150, beat: 20, weighs: async () => 1, free: async () => 1, over, open: opens?.(seen) ?? open, pw, log: (l) => said.push(l), ...more, address: how.address, soon: how.soon }).catch((e) => refused.push(e.message)); };
  const look = (page = PAGE, o = asked) => lookKept(profile, { o, address: page, out: join(dir, 'out', 'x.jpg') }, { start });
  /** It ended by itself within `ms`, for this reason, its browser closed and nothing left. */
  const over_ = async (why, ms = 3_000) => {
    let l; await Promise.race([ended, new Promise((_, no) => { l = setTimeout(() => no(new Error(`still there: ${said}`)), ms); })]); clearTimeout(l);
    assert.match(said.at(-1), why); assert.deepEqual([seen.closed, existsSync(`${profile}.sock`), existsSync(`${profile}-looks`)], [seen.opened.length, false, false]);
  };
  return { dir, profile, seen, ended, started, refused, start, look, over: over_ };
}
const there = async (is) => { for (const end = Date.now() + 3_000; !is() && Date.now() < end;) await new Promise((r) => setTimeout(r, 5)); assert.ok(is()); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** A browser whose page never comes: `begins` ms until the browser is there, and then nothing until it is closed. */
const stuck = (begins = 0) => (seen) => async ({ began }) => {
  await wait(begins); seen.opened.push('stuck');
  return new Promise((_, no) => began(async () => { seen.closed += 1; no(new Error('the browser has been closed')); }));
};

test(`${W}the page is opened once for many looks; one still loading is waited for; another hour is another page`, async () => {
  const { seen, open, pw } = browser('loading'); let waited = 0;
  const eyes = looker('/nowhere', { address: PAGE, open, pw, again: async () => { waited += 1; return { capture: false, ready: 'shot-ready', why: 'a stand-in' }; } });
  const look = async (hour) => (await eyes.look({ o: asked, hour, out: '/nowhere/x.jpg' })).page;
  assert.deepEqual([await look(), await look(), await look(), waited, seen.opened], ['opened', 'kept open', 'kept open', 1, [PAGE]]);
  assert.deepEqual([await look('21:00'), seen.opened.at(-1), seen.closed], ['opened', `${PAGE}?hour=21%3A00`, 1]);
  await eyes.stop();
  assert.equal(seen.closed, 2);
});

test(`${W}a page opened before anybody looks is the one looked through, and is not opened twice`, async () => {
  const { seen, open, pw } = browser(), eyes = looker('/nowhere', { address: PAGE, open, pw }), look = async (hour) => (await eyes.look({ o: asked, hour, out: '/nowhere/x.jpg' })).page;
  await eyes.opens({ size: [64, 64], hour: '12:00' }); await eyes.opens({ size: [64, 64], hour: '12:00' });
  assert.deepEqual([await look('12:00'), await look('12:00'), seen.opened.length], ['kept open', 'kept open', 1]);
  assert.equal(await look('21:00'), 'opened', 'another hour is another page');
  await eyes.stop(); assert.equal(seen.closed, 2);
});

test(`${W}the page of the look to come is opened behind an edit: only where one looked before, and once until somebody looks`, unix, async (t) => {
  const { profile, seen, started, start, look, over } = kept(t, { idle: 400 }), soon = () => openSoon(profile, { address: `${PAGE}?token=secret`, size: [64, 64], beside: null }, start);
  assert.equal(soon(), false, 'no picture was ever drawn here');
  mkdirSync(profile);
  assert.equal(soon(), true);
  await there(() => seen.opened.length); assert.equal(soon(), false, 'it is open');
  assert.equal((await look()).page, 'kept open'); assert.deepEqual([seen.opened.length, started.length, started[0].address.includes('secret')], [1, 1, false]);
  await over(/nobody looked/);
  const other = kept(t, { idle: 100 }); mkdirSync(other.profile);
  const again = () => openSoon(other.profile, { address: PAGE, size: [64, 64] }, other.start);
  assert.equal(again(), true); await other.over(/nobody looked/);
  assert.equal(again(), false, 'nobody looked at the last one');
  await other.look(); assert.equal(existsSync(`${other.profile}.soon`), false, 'somebody looked');
  await atKeeper(keeperAt(other.profile), { op: 'quit' }, 2_000);
});

test(`${W}a page that crashes under a look is opened afresh once, without a word; one that crashes again is a refusal`, async () => {
  const { seen, open, pw } = browser(), broke = [], eyes = looker('/nowhere', { address: PAGE, open, pw, broke: () => broke.push(1) }), look = () => eyes.look({ o: asked, out: '/nowhere/x.jpg' });
  await look();
  seen.pages[0].hangs = true;
  const second = look(); await wait(10); seen.pages[0].ends('crash');
  assert.deepEqual([(await second).page, seen.opened.length, seen.closed], ['opened again', 2, 1]);
  const { ok } = await look(); assert.ok(ok);
  seen.pages[1].ends('crash'); // while nobody looks
  assert.deepEqual([(await look()).page, seen.opened.length], ['opened', 3]);
  const twice = looker('/nowhere', { address: PAGE, pw, open: async (w) => { const o = await open(w); o.page.hangs = true; setTimeout(() => o.page.ends('crash'), 5); return o; } });
  await assert.rejects(twice.look({ o: asked, out: '/nowhere/x.jpg' }), { code: 'page-not-drawing' });
  await twice.stop(); await eyes.stop();
  assert.equal(seen.closed, seen.opened.length);
});

test(`${W}a page that hears no more of its world is opened afresh, not given as the world of now`, async () => {
  const { seen, open, pw } = browser(); let at = 1_000_000, t = 5_000_000;
  const eyes = looker('/nowhere', { address: PAGE, pw, now: () => at, open: async (w) => { const o = await open(w); o.page.evaluate = async () => t; return o; } });
  const look = async (ms, world) => { at += ms; t += world * 1_000; return (await eyes.look({ o: asked, out: '/nowhere/x.jpg' })).page; };
  assert.deepEqual([await look(0, 0), await look(100_000, 99_000), await look(100_000, 92_000)], ['opened', 'kept open', 'kept open'], 'a world a little slow is no page cut off');
  assert.deepEqual([await look(20_000, 2_500), await look(3_000, 1_000), seen.opened.length, seen.closed], ['opened again', 'kept open', 2, 1]);
  await eyes.stop();
});

test(`${W}what its programs hold is counted from itself down, and nobody saying is not nothing`, async () => {
  const rows = [[1, 0, 9], [10, 1, 500], [11, 10, 100], [12, 11, 200], [13, 12, 300], [20, 1, 7000]];
  assert.equal(await weightOf(10, () => rows), 600 * 1024);
  assert.equal(await weightOf(13, () => rows), null, 'it has a browser, or it was not seen');
  assert.equal(await weightOf(10, () => { throw new Error('forbidden'); }), null);
  assert.deepEqual([mostBytes(8 * 2 ** 30), mostBytes(64 * 2 ** 30)], [2 * 2 ** 30, 3 * 2 ** 30]);
});

test(`${W}the process answers over its socket, ends when nobody looks, and leaves nothing`, unix, async (t) => {
  const { dir, profile, seen, started, look, over } = kept(t);
  const first = await look(`${PAGE}?token=secret`);
  assert.deepEqual([first.page, first.picture, readdirSync(join(dir, 'out'))], ['opened', join(dir, 'out', 'x.jpg'), ['x.jpg']], 'the picture is where it was asked for');
  assert.equal((await look()).page, 'kept open');
  assert.deepEqual(started.map((s) => s.address.includes('secret')), [false], 'and no token of the page is told');
  await assert.rejects(serve(profile, { address: PAGE, over: () => {} }), /already/, 'one of them in a home');
  await over(/nobody looked/);
  assert.equal(seen.opened.length, 1);
  assert.equal((await look()).page, 'opened', 'and the next look has a fresh one, without a word');
  await atKeeper(keeperAt(profile), { op: 'quit' }, 2_000);
  const no = Date.now();
  assert.equal(await lookKept(profile, { o: asked, address: PAGE, out: '' }, { start: () => { throw new Error('forbidden'); } }), null, 'where it may not be started the caller draws by itself');
  assert.ok(Date.now() - no < 1_000);
});

test(`${W}looks at the same moment share one; one whose socket is another's leaves that alone and ends`, unix, async (t) => {
  const { profile, seen, look, started, refused, over } = kept(t, { idle: 400 }), four = await Promise.all([look(), look(), look(), look()]);
  assert.deepEqual([four.map((a) => a.page).sort(), seen.opened.length, started.length > 1], [['kept open', 'kept open', 'kept open', 'opened'], 1, true]);
  assert.ok(refused.length === started.length - 1 && refused.every((m) => m === 'one listens here already'));
  await over(/nobody looked/);
  const first = kept(t, { idle: 60_000, beat: 100 }); await first.look(); rmSync(keeperAt(first.profile));
  const other = createServer((c) => c.end()); await new Promise((ok) => other.listen(keeperAt(first.profile), ok)); t.after(() => other.close());
  await first.ended;
  assert.deepEqual([first.seen.closed, existsSync(keeperAt(first.profile)), existsSync(keeperAt(profile))], [1, true, false]);
});

test(`${W}it ends by itself after the computer slept, when its page broke, and when it holds too much or nobody can say`, unix, async (t) => {
  let off = 0;
  const asleep = kept(t, { idle: 3_600_000, now: () => Date.now() + off }); await asleep.look(); off = 60_000; await asleep.over(/slept/);
  let back = 0; const reset = kept(t, { idle: 3_600_000, now: () => Date.now() - back }); await reset.look(); back = 3_600_000; await reset.over(/clock was set/);
  const broken = kept(t, { idle: 60_000 }); await broken.look(); broken.seen.pages[0].ends('crash'); await broken.over(/broke/);
  let held = 10; const heavy = kept(t, { idle: 60_000, limit: 100, weighs: async () => held }); await heavy.look(); await wait(60); assert.equal((await heavy.look()).page, 'kept open'); held = 101; await heavy.over(/more than/);
  let left = 0.2; const short = kept(t, { idle: 60_000, free: async () => left }); await short.look(); await wait(60); assert.equal((await short.look()).page, 'kept open'); left = 0.09; await short.over(/short of memory/);
  const share = await freeShare(); assert.ok(share === null || (share > 0 && share <= 1), 'the system\'s own number');
  const unweighed = kept(t, { idle: 60_000, weighs: async () => null }); assert.ok((await unweighed.look()).ok, 'the look itself is answered'); await unweighed.over(/how much memory/);
});

test(`${W}it ends with the creator's own client process, not while that starts anew`, unix, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'souls-beside-')), beside = join(dir, 'daemon.sock'), up = () => new Promise((ok) => { const s = createServer((c) => c.end()); s.listen(beside, () => ok(s)); });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  let daemon = await up();
  const { look, over } = kept(t, { idle: 60_000, beat: 100, beside });
  await look(); await wait(250); assert.equal((await look()).page, 'kept open');
  await new Promise((r) => daemon.close(r)); daemon = await up(); await wait(250);
  assert.equal((await look()).page, 'kept open');
  await new Promise((r) => daemon.close(r));
  await over(/client's process is gone/);
});

test(`${W}whoever reaches the keeper chooses neither its page nor its files nor the code it runs`, unix, async (t) => {
  const { dir, profile, seen, look, started } = kept(t, { idle: 5_000 });
  await look();
  const ask = (more) => atKeeper(keeperAt(profile), { op: 'look', of: fileURLToPath(new URL('./keeper.mjs', import.meta.url)), o: asked, address: started[0].address, ...more }, 2_000);
  assert.deepEqual(await ask({ address: 'http://b.test/w/a/?shot=1' }), { other: true });
  const { answer } = await ask({ out: join(dir, 'mine.png'), roots: [dir], hour: '21:00&x=1' });
  assert.equal(dirname(dirname(answer.picture)), `${profile}-looks`);
  assert.deepEqual([dirname(answer.picture), existsSync(join(dir, 'mine.png')), seen.opened.length], [dirname(answer.picture), false, 1]);
  assert.equal((await look('http://a.test/w/b/')).page, 'opened', 'a look at another world ends it and starts one of its own');
  assert.deepEqual([started.length, seen.closed], [2, 1]);
  await atKeeper(keeperAt(profile), { op: 'quit' }, 2_000);
});

test(`${W}told to end, it lets go of the browser at once, whatever it is doing`, unix, async (t) => {
  for (const begins of [0, 200]) {
    const { profile, seen, ended, look } = kept(t, { opens: stuck(begins), idle: 60_000 }), looked = look().catch((e) => e);
    await (begins ? there(() => existsSync(`${profile}.sock`)) : there(() => seen.opened.length));
    await wait(40);
    const t0 = Date.now();
    await atKeeper(keeperAt(profile), { op: 'quit' }, 3_000);
    await ended;
    assert.ok(Date.now() - t0 < 1_500);
    assert.equal((await looked).code, 'page-not-drawing');
    if (!begins) assert.equal(seen.closed, 1);
    await there(() => seen.closed === 1);
  }
});

test(`${W}a page that never answers ends it, and the one who looks is told`, unix, async (t) => {
  const { look, over } = kept(t, { opens: stuck(), most: 100 });
  await assert.rejects(look(), (e) => e.code === 'page-not-drawing' && /did not answer in time/.test(e.message));
  await over(/did not answer/);
});

test(`${W}a keeper that cannot be started does not end the command that asked for it`, unix, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'souls-keeper-')), was = process.execPath;
  t.after(() => { process.execPath = was; rmSync(dir, { recursive: true, force: true }); });
  process.execPath = join(dir, 'gone');
  const t0 = Date.now();
  assert.equal(await lookKept(join(dir, 'shoot-browser'), { o: asked, address: PAGE, out: join(dir, 'x.jpg') }), null);
  assert.ok(Date.now() - t0 < 2_000, 'nor is it waited for');
});
