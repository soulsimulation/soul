// soulsimulation/soulsimulation#10670: what the check finds in files as people bring them, each made here and small.
import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { boxesGlb } from '../../../test/boxes-glb.mjs';
import { answersOf, inspected } from './inspect.mjs';
import { convert } from './convert.mjs';
import { readModel } from './read.mjs';
import { sizeWords, tell } from './words.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-10670-check-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const file = (name, body) => {
  const path = join(dir, name);
  writeFileSync(path, body);
  return path;
};
const CHAIR = [[-0.22, 0, -0.2, 0.22, 0.45, 0.22], [-0.22, 0.45, -0.22, 0.22, 0.9, -0.18]];
/** The boxes' GLB with its JSON changed by `edit`. */
function glb(name, boxes, edit = () => {}) {
  const b = boxesGlb(boxes), n = b.readUInt32LE(12), json = JSON.parse(b.toString('utf8', 20, 20 + n));
  edit(json);
  let text = JSON.stringify(json);
  while (Buffer.byteLength(text) % 4) text += ' ';
  const head = Buffer.alloc(20);
  b.copy(head, 0, 0, 20);
  head.writeUInt32LE(20 + Buffer.byteLength(text) + b.length - 20 - n, 8);
  head.writeUInt32LE(Buffer.byteLength(text), 12);
  return file(name, Buffer.concat([head, Buffer.from(text), b.subarray(20 + n)]));
}
const check = async (path, answers = {}) => inspected(await readModel(path), answersOf(answers));
const codes = (l) => l.map((f) => f.code);
const material = (m) => (json) => {
  json.materials = [{ name: 'Paint', ...m }];
  json.meshes[0].primitives[0].material = 0;
};

test('a model that fits asks nothing, and its size is as it stands', async () => {
  const { facts, asks } = await check(glb('chair.glb', CHAIR));
  assert.deepEqual([facts.size_m, facts.triangles, facts.draws, asks], [[0.44, 0.9, 0.44], 24, 1, []]);
  assert.match(sizeWords(facts), /44 cm wide, 90 cm high/);
});

test('a chair in millimetres is asked about, and either answer settles it', async () => {
  const path = glb('mm.glb', CHAIR.map((b) => b.map((x) => x * 1000)));
  assert.deepEqual(codes((await check(path)).asks), ['size.unlikely']);
  const tall = await check(path, { height: 0.9 });
  assert.deepEqual([codes(tall.asks), tall.facts.size_m[1]], [[], 0.9]);
  const unit = await check(path, { unit: 'mm' });
  assert.deepEqual([codes(unit.asks), unit.facts.size_m[1]], [[], 0.9]);
  await assert.rejects(convert(path), { code: 'ask.owner' }, 'nothing is made while a question is open');
});

test('movement is told and asked about; left out only when the owner says so', async () => {
  const path = glb('wave.glb', CHAIR, (json) => {
    json.animations = [{ name: 'wave', channels: [], samplers: [] }];
  });
  const { asks } = await check(path);
  assert.deepEqual(codes(asks), ['movement.dropped']);
  assert.deepEqual(codes((await check(path, { still: true })).asks), []);
});

test('old shine, no light, missing directions and too many paints are each told, and none of them asks', async () => {
  const shine = await check(
    glb(
      'shine.glb',
      CHAIR,
      material({
        extensions: {
          KHR_materials_pbrSpecularGlossiness: { diffuseFactor: [0.8, 0.1, 0.1, 1], specularFactor: [0.04, 0.04, 0.04], glossinessFactor: 0.7 },
        },
      }),
    ),
  );
  assert.deepEqual([codes(shine.findings).sort(), shine.asks], [['material.old-shine', 'normals.missing'], []]);
  const many = await check(glb('many.glb', CHAIR, (json) => {
    json.materials = Array.from({ length: 20 }, (_, i) => ({ name: `Paint ${i}` }));
    json.meshes = json.materials.map((_, i) => ({ primitives: [{ ...json.meshes[0].primitives[0], material: i }] }));
    json.nodes = json.meshes.map((_, mesh) => ({ mesh }));
    json.scenes[0].nodes = json.nodes.map((_, i) => i);
  }));
  assert.equal(many.findings.find((f) => f.code === 'materials.many').measured, 20);
  assert.deepEqual([many.facts.draws, many.asks], [20, []]);
});

test('a GLB that lies on its side is stood up by one word', async () => {
  const path = glb('post.glb', [[0, 0, 0, 0.2, 0.2, 3]]);
  assert.deepEqual((await check(path)).facts.size_m, [0.2, 0.2, 3]);
  assert.deepEqual((await check(path, { up: 'z' })).facts.size_m, [0.2, 3, 0.2]);
});

test('a picture of a kind that is not read is asked about, never dropped unsaid', async () => {
  const webp = Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBP', 'latin1'), Buffer.alloc(16)]).toString('base64');
  const path = glb('webp.glb', CHAIR, (json) => {
    json.images = [{ name: 'Wood', uri: `data:image/webp;base64,${webp}` }];
  });
  const { asks } = await check(path);
  assert.deepEqual(codes(asks), ['picture.kind']);
  assert.match(tell(asks)[0].next, /--without-pictures/);
  assert.deepEqual(codes((await check(path, { 'without-pictures': true })).asks), []);
});

test('what is no model says so by name', async () => {
  await assert.rejects(readModel(join(dir, 'none.glb')), { code: 'file.none' });
  await assert.rejects(readModel(file('a.stl', 'solid')), { code: 'file.kind' });
});
