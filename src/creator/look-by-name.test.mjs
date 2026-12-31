// A look by name reads the world once, and while the picture is made (soulsimulation/soulsimulation#12212).
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { askOnce, runLook } from './space.mjs';

const ID = 'ab-3', ground = { id: 'ab-0', kind: 'eden:ground@x', parent: null }, bench = { id: ID, name: 'green bench', kind: 'eden:bench@x', parent: 'ab-0', pos: [0, 0, 0], solids: [[0, 0, 1000, 500, 0, 0, 450]] };

/** A page that draws `shown` when `drawing` is over; what was asked by then is in `before`. */
function world(shown, { nodes = [ground, bench], stale = () => false } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'look-name-')), asked = [], state = { asked, opened: 0, before: null, nodes };
  globalThis.v2 = { capture: { ready: () => true, aim: () => ({ spot: shown, aim: { eye: [1, 2, 3], target: [0, 0, 0] } }), why: () => null, where: () => [] }, director: { t: 7 }, world: { nodes: new Map() } };
  const page = { goto: async () => { state.opened++; state.first = [...asked]; }, screenshot: async () => { await new Promise((ok) => setTimeout(ok, 20)); state.before = [...asked]; state.shot?.(); return Buffer.alloc(9); }, waitForFunction: async () => ({ jsonValue: async () => 'capture' }),
    evaluate: async (fn, args) => (String(fn).includes('webgl2') ? true : args ? fn(args) : String(fn).includes('director') ? 7 : undefined) };
  const pw = { chromium: { launchPersistentContext: async () => ({ pages: () => [page], clearCookies: async () => {}, close: async () => {} }) } };
  const daemon = async (r) => {
    asked.push(r.op);
    if (r.op === 'made') return { ok: true, rows: [], made_at: 0, sure: true };
    if (r.op === 'space') return { ok: true, at: 42, origins: true, nodes: state.nodes, ...(stale() ? { stale: true } : {}) };
    return r.op === 'describe' ? { ok: true, nodes: state.nodes } : { ok: false, code: 'unknown-op' };
  };
  const ask = askOnce(daemon), recordOf = async (id) => ((await ask({ op: 'describe' })).nodes.some((n) => n.id === id) ? { kind: 'eden:bench', slots: { seat: { admits: 'body' } }, geometry: {} } : null);
  return Object.assign(state, { home, look: (...args) => runLook([...args, '--out', 'a.png'], { home, ask, pw, cwd: home, env: { SOULS_PAGE: 'https://soul.example/w/local' }, lit: async () => [], recordOf }) });
}
const v2 = globalThis.v2;
test.afterEach(() => { globalThis.v2 = v2; });

test('a look by name asks for the world once and for what is in it once, and for nothing after its picture', async () => {
  const w = world({ id: 'ab.3', name: 'green bench', role: 'thing' }), seen = await w.look('green bench');
  assert.equal(seen.ok, true);
  assert.ok(seen.use.can.length, 'what a Soul can do with it is said');
  assert.match(seen.light.is, /^by daylight/);
  assert.deepEqual([...w.asked].sort(), ['describe', 'made', 'space']);
  assert.deepEqual(w.before, w.asked, 'all of it before the picture was there');
});

test('a look by numbers asks for neither', async () => {
  const w = world(null);
  globalThis.v2.capture.aim = () => null;
  await w.look('3,4').catch(() => {}); // this page has no ground to show
  assert.deepEqual([w.opened, w.first], [1, ['made']]);
});

test('a name of nothing is refused with no page opened, one of several things is left to the page and still has its words', async () => {
  const w = world({ id: 'ab.3', name: 'green bench', role: 'thing' }, { nodes: [ground, bench, { ...bench, id: 'ab-4', pos: [9e6, 0, 0] }] });
  await assert.rejects(w.look('green bunch'), (e) => e.code === 'nothing-by-that-name' && e.choices.join() === 'green bench');
  assert.deepEqual([w.opened, w.asked.includes('describe')], [0, false]);
  const seen = await w.look('green bench');
  assert.deepEqual([w.opened, seen.spot.id, seen.use.can.length > 0], [1, 'ab.3', true]);
  assert.deepEqual(w.before, w.asked);
});

test('what came into the world while the picture was made is asked for again', async () => {
  const w = world({ id: 'ab.9', name: 'new bench', role: 'thing' }, { nodes: [ground, bench, { ...bench, id: 'ab-8', name: 'new bench 1' }, { ...bench, id: 'ab-7', name: 'new bench 2' }] });
  w.shot = () => { w.nodes = [...w.nodes, { ...bench, id: 'ab-9', name: 'new bench' }]; };
  const seen = await w.look('new bench');
  assert.ok(seen.use.can.length, 'its words are those of now');
  assert.deepEqual(w.asked.filter((op) => op !== 'made'), ['space', 'describe', 'space', 'describe']);
});

test('a page that fails after a wait: the words are of the world as it is then', async () => {
  const w = world({ id: 'ab.3', name: 'green bench', role: 'thing' });
  w.shot = () => { w.nodes = [ground, { ...bench, pos: [50e6, 0, 0] }]; throw Object.assign(new Error('the page did not load'), { code: 'page-not-reachable' }); };
  const seen = await w.look('green bench');
  assert.deepEqual([seen.picture, seen.words.at], [null, [50, 0]]);
});

test('an answer is kept for one command, each question by itself; a refusal and a copy that was not brought current are asked anew', async () => {
  const asked = [], says = { ok: true }, ask = askOnce(async (r) => { asked.push(r.node ?? r.op); return { ...says }; });
  await Promise.all([ask({ op: 'fields', node: 'a' }), ask({ op: 'fields', node: 'b' }), ask({ op: 'fields', node: 'a' }), ask({ op: 'made' }), ask({ op: 'made' })]);
  assert.deepEqual(asked.splice(0), ['a', 'b', 'made', 'made']);
  for (const bad of [{ stale: true }, { ok: false }]) { Object.assign(says, bad); await ask({ op: 'space' }); await ask({ op: 'space' }); assert.deepEqual(asked.splice(0), ['space', 'space']); Object.assign(says, { ok: true, stale: false }); }
  await ask({ op: 'space' }); ask.again(); await ask({ op: 'space' }); await ask({ op: 'space' });
  assert.deepEqual(asked, ['space', 'space']);
  let n = 0;
  const cut = askOnce(async () => { if (!n++) throw new Error('cut'); return { ok: true }; });
  await assert.rejects(cut({ op: 'space' }), /cut/);
  assert.equal((await cut({ op: 'space' })).ok, true);
});
