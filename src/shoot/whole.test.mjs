// A shot waits until what stands in its view is drawn, and says what did not come: three people who had never seen Souls got
// pictures of others sitting on air, their table and their own chair missing, and a Soul in a stranger's clothes.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseShoot, shoot } from './shoot.mjs';
import { unfinished, untilWhole } from './whole.mjs';

const KEYS = ['v2', '__soulsEntity', '__assetStages'];
/** `f` run where the page's own globals are `page`'s. */
const within = (page, f) => { const was = KEYS.map((k) => globalThis[k]); Object.assign(globalThis, Object.fromEntries(KEYS.map((k) => [k, page[k]]))); try { return f(); } finally { KEYS.forEach((k, i) => { globalThis[k] = was[i]; }); } };
class P { constructor(x = 0, y = 0, z = 0) { Object.assign(this, { x, y, z }); } project() { return Object.assign(this, { x: this.x / 10, y: this.y / 10, z: 0.5 }); } }

const LOOK = 'humanoid2-0123456789abcdef', WREN = 'a.1';
/** What stands where the table goes: its model waits for its turn, not asked for yet; of two versions none is there, or one is; its file is broken. */
const HOOK = { name: 'asset frame hook' }, OBJ = { queued: { userData: { fills: Promise.resolve() }, children: [HOOK] }, queuedOwn: { userData: {}, children: [HOOK] }, twoAsked: { userData: {}, children: [{ name: 'lod1' }, HOOK] },
  twoUnseen: { userData: {}, children: [HOOK] }, shutIn: { visible: false, userData: {}, children: [HOOK] }, two: { userData: { lodAsset: 't2' }, children: [{ name: 'lod1' }, HOOK] }, broken: { userData: {}, children: [{ name: 'asset missing' }] },
  ...Object.fromEntries([['lightFailed', 'lod1', 'lod0'], ['fullFailed', 'lod0', 'lod1']].map(([k, failed, shown]) => [k, { userData: { lodAsset: shown }, children: [{ name: failed, visible: false, children: [{ name: 'asset missing' }] }, { name: shown, visible: true, children: [{ name: 'its model' }] }, HOOK] }])) };
/** A page as the ones worlds serve: Wren on a chair of the template's (`origin`), a table set down since, and a pond. */
function pageWith({ table = 'done', wren = LOOK, stand = null, filling = false, far = false, now = [] } = {}) {
  const at = { [WREN]: [1, 0, 0], 's.2': [1, 0, 0], 's.3': [far ? 200 : 3, 0, 0], 's.4': [5, 0, 1] };
  const nodes = new Map([[WREN, { id: WREN, kind: 'souls:body', soul: 's', name: 'Wren', parent: 's.2' }], ['s.2', { id: 's.2', kind: 'eden:chair', origin: 'e_chair', parent: null }],
    ['s.3', { id: 's.3', kind: 'eden:picnic_table', origin: 'e_table', placeName: 'Picnic table', parent: null }], ...now.map((n) => [n, { id: n, kind: 'eden:pond', parent: null }])]);
  const entities = new Map([['e_chair', { def: 'chair' }]]), drawn = new Map([['e_chair', { t0: 0, dur: 0, obj: {} }]]);
  if (table !== 'unheard') { nodes.get('s.3').origin = undefined; nodes.get('s.3').id = 'e_table'; entities.set('e_table', { def: 'table' }); }
  else nodes.get('s.3').origin = undefined;
  if (table !== 'unheard' && table !== 'unbuilt') drawn.set('e_table', { t0: 0, dur: table === 'falling' ? 1e9 : 0, obj: OBJ[table] ?? { userData: {}, children: [{ name: 'its model' }] } });
  const figure = (model, geometry) => ({ position: { x: 1, y: 0, z: 0 }, userData: { bodyModel: model }, ...(geometry ? { geometry } : {}) });
  const people = { name: 'engine humans', children: wren ? [figure(wren)] : [] };
  return { __assetStages: { ...(/^(queued|two|shutIn)/.test(table) ? {} : { t1: /^(loading|broken)$/.test(table) ? 'fit' : 'done' }) },
    v2: { world: { nodes, frame: (id) => ({ elements: [...Array(12).fill(0), ...(at[id === 'e_table' ? 's.3' : id] ?? at['s.4']), 1] }) }, capture: {}, director: { t: 7 } },
    __soulsEntity: { camera: { position: new P(0, 3, 0), updateMatrixWorld() {} }, scene: { children: [people, { children: stand ? [figure(null, { type: 'CapsuleGeometry' })] : [] }], getObjectByName: () => people },
      layer: { filling, building: false, drawn, model: { entities, resolvedDef: (d) => ({ make: d === 'table' ? { kind: 'mesh', asset: 't1', ...(/^(two|shutIn)/.test(table) ? { lod1: 't2' } : {}) } : { kind: 'gen', gen: 'chair/1' } }) } } } };
}
const left = (o, asked = 's.2') => within(pageWith(o), () => unfinished([asked]));
const none = { things: [], looks: [], unlisted: [], blocks: [] };

test('what of the view is not drawn yet: a thing being built, falling into place or whose model is on its way; a Soul not in its own look', () => {
  assert.deepEqual(left({}), none);
  for (const table of ['unbuilt', 'loading', 'falling', 'queued', 'queuedOwn', 'twoAsked', 'twoUnseen']) assert.deepEqual(left({ table }), { ...none, things: ['Picnic table'] }, table);
  assert.deepEqual(left({ table: 'shutIn' }), none, 'in a shut cupboard the page asks for no model: nothing to wait for');
  assert.deepEqual(left({ table: 'two' }), none, 'one of the two stands there');
  assert.deepEqual(left({ table: 'broken' }), { ...none, blocks: ['Picnic table'] }, 'its file did not load: a plain block, not waited for but said');
  for (const table of ['lightFailed', 'fullFailed']) assert.deepEqual(left({ table }), none, `${table}: the page draws the other version and hides the block`);
  assert.deepEqual(left({ table: 'unheard' }), { ...none, unlisted: ['Picnic table'] }, 'the stream has it, the page has not said a word of it');
  assert.deepEqual(left({ filling: true }), { ...none, things: ['ground'] });
  assert.deepEqual(left({ wren: 'woman-casual' }), { ...none, looks: ['Wren'] }, "a stranger's clothes");
  assert.deepEqual(left({ wren: null, stand: true }), { ...none, looks: ['Wren'] }, 'a capsule in its place');
  // two on one bench, half a metre apart: each goes by its own name, and the capsule on the neighbour's place is not taken for drawn
  const bench = (other) => { const p = pageWith({}), { scene } = p.__soulsEntity, [people, plain] = scene.children, bo = { position: { x: 1.4, y: 0, z: 0 } }; people.children[0].name = 'v2_a_1_b';
    p.v2.world.nodes.set('a.12', { id: 'a.12', kind: 'souls:body', soul: 't', name: 'Bo', parent: 's.2' }); if (other) plain.children.push({ ...bo, name: 'v2_a_12_c', userData: {}, geometry: { type: 'CapsuleGeometry' } }); else people.children.push({ ...bo, name: 'v2_a_12', userData: { bodyModel: LOOK } }); return within(p, () => unfinished(['s.2'])); };
  assert.deepEqual([bench(true), bench(false)], [{ ...none, looks: ['Bo'] }, none]);
  assert.deepEqual(left({ wren: null }), { ...none, unlisted: ['Wren'] }, 'a body that is not drawn');
  assert.deepEqual(left({ table: 'loading', far: true }), none, 'out of the view');
  assert.deepEqual(left({ table: 'loading', far: true }, 'e_table').things, ['Picnic table'], 'but for what was asked for');
  assert.equal(within({}, () => unfinished([null])), null, 'a page that cannot say');
});

test('it waits until all of it is there, and no longer; what does not come in its time is named', async () => {
  const run = async (states, limits) => { let k = 0; const t0 = Date.now(), r = await untilWhole({ evaluate: async (fn, args) => within(pageWith(states[Math.min(k++, states.length - 1)]), () => fn(args)) }, 's.2', { every: 5, ...limits }); return { ...r, asked: k, ms: Date.now() - t0 }; };
  assert.deepEqual({ ...await run([{}]), ms: 0 }, { waited: false, note: null, asked: 1, ms: 0 });
  assert.deepEqual({ ...await run([{ table: 'unheard', wren: 'man' }, { table: 'unbuilt', wren: 'man' }, { table: 'loading' }, {}]), ms: 0 }, { waited: true, note: null, asked: 4, ms: 0 });
  const never = await run([{ table: 'loading', wren: 'man' }], { upTo: 60, look: 30 });
  assert.equal(never.note, 'the picture was taken before all of it was drawn (still being drawn after 0 s: "Picnic table"; not shown in their own look yet: Wren). Run the same command again for a new picture');
  assert.equal((await untilWhole({ evaluate: async () => ({ things: [], looks: ['Wren'], unlisted: [], blocks: ['Red chair'] }) }, null, { look: 0 })).note, 'the picture was taken before all of it was drawn (not shown in their own look yet: Wren), and a plain block stands where a model did not load: "Red chair". Run the same command again for a new picture; if a block is still there, its model file may be broken');
  assert.match((await untilWhole({ evaluate: async () => ({ things: ['  '], looks: ['Wren'], unlisted: [] }) }, null, { upTo: 0 })).note, /after 0 s: one without a name; not shown in their own look yet: Wren\)/);
  const broken = await run([{ table: 'broken' }]); assert.deepEqual([broken.waited, broken.note], [false, 'a plain block stands where a model did not load: "Picnic table". Run the same command again for a new picture; if a block is still there, its model file may be broken']);
  const pond = await run([{ now: ['s.4'] }], { unlisted: 40 });
  assert.equal(pond.note, null, 'what the page never lists is no fault of the picture'); assert.ok(pond.ms >= 40 && pond.ms < 1_000, `${pond.ms} ms`);
  assert.deepEqual(await untilWhole({ evaluate: async () => undefined }), { waited: false, note: null });
});

test('a shot of a chair is taken once the table beside it is there, and the camera is put again after the wait', async () => {
  const home = mkdtempSync(join(tmpdir(), 'whole-')), did = [];
  const shot = async (states) => {
    let k = 0; did.length = 0;
    const page = { goto: async () => {}, screenshot: async () => { did.push('picture'); return Buffer.alloc(9); }, waitForFunction: async () => ({ jsonValue: async () => 'capture' }), evaluate: async (fn, args) => {
      const src = String(fn);
      if (src.includes('webgl2')) return 'some card';
      if (src.includes('capture.aim')) { did.push('aim'); return { spot: { id: 's.2', name: args[0], role: 'thing' }, aim: { eye: [1, 2, 3], target: [0, 0, 0] } }; }
      if (fn === unfinished) { did.push('asks'); return within(pageWith(states[Math.min(k++, states.length - 1)]), () => fn(args)); }
      return undefined;
    } };
    const pw = { chromium: { launchPersistentContext: async () => ({ pages: () => [page], clearCookies: async () => {}, close: async () => {} }) } };
    return shoot(parseShoot(['chair']), { page: 'https://soul.example/w/x/', out: join(home, 'c.png'), profile: join(home, 'p'), pw });
  };
  const r = await shot([{ table: 'unheard' }, { table: 'loading' }, {}]);
  assert.deepEqual([r.ok, r.note, did], [true, undefined, ['aim', 'asks', 'asks', 'asks', 'aim', 'picture']]);
});
