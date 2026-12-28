// What of a model shines, as the lights of its record (soulsimulation/soulsimulation#11550).
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join as path } from 'node:path';
import { test } from 'node:test';
import { deflateSync } from 'node:zlib';
import { fitRecord, glbFacts, ownRecord, runAdopt } from '../adopt.mjs';
import { ball, box, fileOf, finished, join, row } from './forms.mjs';
import { FURTHEST, glowsIn, LEAST, lightsOf, MOST } from './lights.mjs';
import { averages } from './glow-pictures.mjs';
import { writePng } from './png.mjs';
import { glowing, paint } from './skins.mjs';

const lightsIn = (form) => glbFacts(Buffer.from(fileOf(finished(form), 'x'))).lights;

test('a lantern in a model lights its surroundings from where it hangs, in its colour; a pinprick does not', () => {
  const post = box(0.1, 2, 0.1, { skin: paint('#333333') }), [one, ...more] = lightsIn(join(post, ball(0.15, 0.15, 0.15, { skin: glowing('#ff3c00') }).at(0.5, 2, 0)));
  assert.equal(more.length, 0);
  // the record's frame: the middle of the whole is x 0, its foot y 0
  assert.ok(Math.abs(one.at[0] - 500 + 300) < 5 && Math.abs(one.at[1] - 2150) < 5 && Math.abs(one.at[2]) < 5, `${one.at}`);
  assert.ok(one.reach_mm > 6000 && one.reach_mm < 14_000, `${one.reach_mm}`);
  assert.match(one.color, /^#ff[0-5][0-9a-f]0[0-9a-f]$/);
  assert.deepEqual(lightsIn(join(post, ball(0.01, 0.01, 0.01, { skin: glowing('#ff3c00') }))), []);
  assert.deepEqual(lightsIn(post), []);
});

test('near ones of one colour are one light, other colours their own, and never more than a record holds', () => {
  const lamp = (c) => () => ball(0.1, 0.1, 0.1, { skin: glowing(c) });
  assert.equal(lightsIn(row(3, [0.3, 0, 0], lamp('#ffd27a'))).length, 1);
  assert.equal(lightsIn(join(row(2, [0.3, 0, 0], lamp('#ff2020')), row(2, [0.3, 0, 0], lamp('#2040ff')).at(0, 0.4, 0))).length, 2);
  const street = lightsIn(row(30, [6, 0, 0], lamp('#ffd27a')));
  assert.equal(street.length, MOST);
  for (const l of street) assert.ok(l.reach_mm >= LEAST * 1000 && l.reach_mm <= FURTHEST * 1000 && l.at.every(Number.isInteger));
});

test('a dim one has a dim colour, and what is broken lights nothing', () => {
  const tri = (s, glow) => [{ at: [0, 0, 0, s, 0, 0, 0, s, 0], glow }], sum = (c) => [1, 3, 5].reduce((n, i) => n + parseInt(c.slice(i, i + 2), 16), 0);
  const [bright] = lightsOf(tri(1, [1, 1, 1])), [dim] = lightsOf(tri(0.1, [1, 1, 1]));
  assert.ok(sum(bright.color) === 765 && sum(dim.color) < 300, `${bright.color} ${dim.color}`);
  assert.deepEqual(lightsOf([...tri(0, [1, 1, 1]), ...tri(Number.NaN, [1, 1, 1]), ...tri(1, [0, 0, 0])]), []);
});

test('a model that shines everywhere, in every colour, is soon answered', () => {
  const at = (i, n) => (Math.imul(i + 1, n) >>> 0) / 2 ** 32, from = performance.now();
  const lights = lightsOf(Array.from({ length: 100_000 }, (_, i) => {
    const [x, y, z] = [at(i, 2654435761) * 1000, at(i, 2246822519) * 20, at(i, 3266489917) * 1000];
    return { at: [x, y, z, x + 0.2, y, z, x, y + 0.2, z], glow: [at(i, 668265263), at(i, 374761393), at(i, 40503)] };
  }));
  assert.ok(lights.length <= MOST);
  assert.ok(performance.now() - from < 10_000, `${performance.now() - from} ms`);
});

test('the record names them beside the model, and says nothing when there are none', () => {
  const facts = { bounds_mm: [1000, 1000, 1000], tops: [], lights: [{ at: [0, 900, 0], reach_mm: 4000, color: '#ffcc88' }] };
  assert.deepEqual(fitRecord({ kind: 'mine:lamp', facts, model: 'upload:x' }).record.looks, { model: 'upload:x', lights: facts.lights });
  assert.deepEqual(fitRecord({ kind: 'mine:lamp', facts: { ...facts, lights: [] }, model: 'upload:x' }).record.looks, { model: 'upload:x' });
});

test('adopted again, a thing goes on giving off what its owner wrote; a row for a state the new record lacks goes', async () => {
  const home = mkdtempSync(path(tmpdir(), 'lights-')), file = path(home, 'pot.glb'), record = ownRecord(home, 'mine:pot'), steam = { like: 'steam', from: [180, 240, 0] };
  writeFileSync(file, Buffer.from(fileOf(finished(ball(0.2, 0.2, 0.2, { skin: glowing('#ffcc88') })), 'x')));
  const io = { home, ask: async (r) => (r.op === 'upload' ? { ok: true, hash: `1220${'a'.repeat(64)}`, state: 'allowed' } : { ok: true, names: {} }), library: [], keepUpload: () => ({}), withTops: (r) => ({ record: r, written: 0, too_high: [] }) };
  const adopt = () => runAdopt({ file, kind: 'mine:pot' }, io), first = await adopt();
  assert.ok(first.ok && first.record.looks.gives_off === undefined && first.gives_off === undefined, JSON.stringify(first));
  mkdirSync(dirname(record), { recursive: true });
  const earlier = (gives_off) => writeFileSync(record, JSON.stringify({ ...first.record, looks: { ...first.record.looks, gives_off } }));
  earlier([steam, { ...steam, field: 'heat', at: { boiling: 1000 } }, null, 7]);
  const again = await adopt();
  assert.deepEqual(again.record.looks.gives_off, [steam]);
  assert.match(again.gives_off, /kept from the record before \(1\)/);
  assert.deepEqual(JSON.parse(readFileSync(record, 'utf8')), again.record);
  assert.ok(again.record.looks.lights.length === 1 && again.record.looks.model.startsWith('upload:'));
  for (const odd of ['steam', {}, []]) { earlier(odd); assert.equal((await adopt()).record.looks.gives_off, undefined); }
  writeFileSync(record, '{ not a record'); assert.equal((await adopt()).ok, true);
});

test('a picture it shines through dims it; one no world takes lights nothing, and is not opened', async () => {
  const half = { width: 2, height: 1, data: Uint8Array.from([255, 255, 255, 255, 0, 0, 0, 255]) }, png = Buffer.from(writePng(half)), huge = Buffer.from(png), asked = [];
  huge.writeUInt32BE(30_000, 16);
  const json = { materials: [0, 0, 1, 7].map((index) => ({ emissiveFactor: [1, 0.5, 0], emissiveTexture: { index } })), textures: [{ source: 0 }, { source: 1 }] };
  const glow = glowsIn(json, averages((image) => (asked.push(image), [png, huge][image])));
  assert.ok(Math.abs(glow(0)[0] - 0.5) < 0.01 && Math.abs(glow(0)[1] - 0.25) < 0.01, `${glow(0)}`);
  assert.deepEqual(glow(1), glow(0));
  assert.deepEqual(asked, [0], 'a picture is read once');
  for (const none of [2, 3, 4, undefined]) assert.equal(glow(none), null);
  assert.equal(glowsIn(json)(0), null, 'without the reader of pictures it lights nothing');

  // the same through `adopt`, which loads that reader itself: a lamp whose shade is half dark
  const home = mkdtempSync(path(tmpdir(), 'lights-')), file = path(home, 'lamp.glb'), plain = Buffer.from(fileOf(finished(box(1, 1, 0.1, { skin: glowing('#ffffff', 1) })), 'x'));
  const long = plain.readUInt32LE(12), told = JSON.parse(plain.subarray(20, 20 + long).toString()), bin = plain.subarray(28 + long);
  told.bufferViews.push({ buffer: 0, byteOffset: bin.length, byteLength: png.length });
  told.images = [...(told.images ?? []), { bufferView: told.bufferViews.length - 1, mimeType: 'image/png' }];
  told.textures = [...(told.textures ?? []), { source: told.images.length - 1 }];
  for (const m of told.materials) m.emissiveTexture = { index: told.textures.length - 1 };
  const body = Buffer.concat([bin, png, Buffer.alloc((4 - (png.length % 4)) % 4)]);
  told.buffers[0].byteLength = body.length;
  let words = JSON.stringify(told); words = words.padEnd(Math.ceil(words.length / 4) * 4);
  const u32 = (...n) => Buffer.from(Uint32Array.from(n).buffer);
  writeFileSync(file, Buffer.concat([u32(0x46546C67, 2, 28 + words.length + body.length, words.length, 0x4E4F534A), Buffer.from(words), u32(body.length, 0x004E4942), body]));
  const said = await runAdopt({ file, kind: 'mine:lamp' }, { home, ask: async () => ({ ok: true, hash: `1220${'a'.repeat(64)}`, state: 'allowed', names: {} }), library: [], keepUpload: () => ({}), withTops: (r) => ({ record: r, written: 0, too_high: [] }) });
  const [one] = said.record.looks.lights, [full] = glbFacts(plain).lights;
  assert.ok(Math.abs(one.reach_mm / full.reach_mm - 0.5 ** 0.25) < 0.01, `${one.reach_mm} of ${full.reach_mm}`);
});

test('adopt says that a model lights what is near; an owner who wants none, or others, keeps them so', async () => {
  const home = mkdtempSync(path(tmpdir(), 'lights-')), file = path(home, 'pot.glb'), record = ownRecord(home, 'mine:pot');
  let sent = 'a';
  const write = (skin) => writeFileSync(file, Buffer.from(fileOf(finished(ball(0.2, 0.2, 0.2, { skin })), 'x')));
  const io = { home, ask: async (r) => (r.op === 'upload' ? { ok: true, hash: `1220${sent.repeat(64)}`, state: 'allowed' } : { ok: true, names: {} }), library: [], keepUpload: () => ({}), withTops: (r) => ({ record: r, written: 0, too_high: [] }) };
  const adopt = () => runAdopt({ file, kind: 'mine:pot' }, io), earlier = (lights) => { const r = JSON.parse(readFileSync(record, 'utf8')); writeFileSync(record, JSON.stringify({ ...r, looks: { ...r.looks, lights } })); };
  write(glowing('#ffcc88'));
  const first = await adopt(), own = first.record.looks.lights;
  assert.match(first.lights, /^one place in it glows: the record names it as a light on what is near \(`looks.lights`\), seen where the page draws such lights\. Tell your owner; for none write \[\] there/);
  earlier([]);
  for (const s of ['a', 'b', 'b']) { sent = s; const again = await adopt(); assert.deepEqual(again.record.looks.lights, []); assert.match(again.lights, /^none, as the record before says/); }
  // the same model keeps the ones that stand in its record; a new one has its own
  const dimmer = [{ ...own[0], reach_mm: 3000 }];
  earlier(dimmer);
  const same = await adopt();
  assert.deepEqual(same.record.looks.lights, dimmer);
  assert.match(same.lights, /kept from the record before/);
  sent = 'c';
  assert.deepEqual((await adopt()).record.looks.lights, own);
  for (const odd of ['bright', {}, null]) { earlier(odd); assert.deepEqual((await adopt()).record.looks.lights, own); }
  sent = 'd';
  write(paint('#333333'));
  const plain = await adopt();
  assert.ok(plain.record.looks.lights === undefined && plain.lights === undefined, JSON.stringify(plain));
});

test('a light outside the box the file says, or nowhere, is none: the world would refuse the record', () => {
  const lit = (corners, node = {}) => {
    const bin = Buffer.alloc(36);
    corners.forEach((v, i) => bin.writeFloatLE(v, i * 4));
    let words = JSON.stringify({ asset: { version: '2.0' }, buffers: [{ byteLength: 36 }], bufferViews: [{ buffer: 0, byteLength: 36 }], accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 1] }],
      materials: [{ emissiveFactor: [1, 1, 1] }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }], nodes: [{ mesh: 0, ...node }], scenes: [{ nodes: [0] }], scene: 0 });
    words = words.padEnd(Math.ceil(words.length / 4) * 4);
    const u32 = (...n) => Buffer.from(Uint32Array.from(n).buffer);
    return glbFacts(Buffer.concat([u32(0x46546C67, 2, 28 + words.length + 36, words.length, 0x4E4F534A), Buffer.from(words), u32(36, 0x004E4942), bin])).lights;
  };
  assert.equal(lit([0, 0, 0, 1, 0, 0, 0, 1, 0]).length, 1);
  assert.deepEqual(lit([1e6, 0, 0, 1e6 + 1, 0, 0, 1e6, 1, 0]), []);
  assert.deepEqual(lit([3e38, 0, 0, 0, 3e38, 0, 0, 0, 3e38], { scale: [1e300, 1e300, 1e300] }), []);
});

test('a picture that says a second, larger size is not opened', () => {
  const part = (kind, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(kind, 4, 'latin1'); d.copy(b, 8); return b; };
  const size = (n) => { const d = Buffer.alloc(13); d.writeUInt32BE(n, 0); d.writeUInt32BE(n, 4); d[8] = 1; return d; };
  const two = (n) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), part('IHDR', size(8)), part('IHDR', size(n)), part('IDAT', deflateSync(Buffer.alloc((n / 8 + 1) * n, 1))), part('IEND', Buffer.alloc(0))]);
  const of = averages((image) => two([8, 1024][image]));
  assert.ok(of(0)?.length === 3, `${of(0)}`);
  assert.throws(() => of(1), { code: 'picture.too-large' });
  const json = { materials: [{ emissiveFactor: [1, 1, 1], emissiveTexture: { index: 0 } }], textures: [{ source: 1 }] };
  assert.equal(glowsIn(json, averages((image) => two([8, 1024][image])))(0), null);
});
