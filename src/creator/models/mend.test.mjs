// soulsimulation/soulsimulation#10670: a file that fits keeps its shapes and pictures, and its materials suit the page.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { mended } from './mend.mjs';

const BIN = Buffer.from('the shapes and the pictures, byte for byte ..');
function glb(materials, more = {}, uses = materials.map((_, i) => i)) {
  const pad = (b, by) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, by)]);
  const json = pad(Buffer.from(JSON.stringify({ asset: { version: '2.0' }, materials, meshes: [{ primitives: uses.map((m) => (m === null ? {} : { material: m })) }], ...more })), 32), bin = pad(BIN, 0), head = Buffer.alloc(20), tail = Buffer.alloc(8);
  head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + json.length + bin.length, 8); head.writeUInt32LE(json.length, 12); head.write('JSON', 16);
  tail.writeUInt32LE(bin.length); tail.write('BIN\0', 4);
  return Buffer.concat([head, json, tail, bin]);
}
const read = (b) => { const end = 20 + b.readUInt32LE(12); return { json: JSON.parse(b.subarray(20, end)), rest: b.subarray(end), size: b.readUInt32LE(8) }; };
const paint = { metallicFactor: 0, roughnessFactor: 0.6 };

test('nothing wrong: the very same bytes', () => {
  const file = glb([{ pbrMetallicRoughness: paint }, { pbrMetallicRoughness: { metallicFactor: 1, roughnessFactor: 0.3 } }, { pbrMetallicRoughness: { roughnessFactor: 0.4 } },
    { pbrMetallicRoughness: paint, emissiveFactor: [1, 0.8, 0.4], extensions: { KHR_materials_emissive_strength: { emissiveStrength: 3 } } }]);
  const { bytes, findings } = mended(file);
  assert.equal(bytes, file);
  assert.deepEqual(findings, []);
});

test('glow, glass, a light of its own, and a material that says nothing: set right, the shapes untouched', () => {
  const file = glb([
    { name: 'lamp', pbrMetallicRoughness: paint, emissiveFactor: [1, 0.5, 0], extensions: { KHR_materials_emissive_strength: { emissiveStrength: 40 } } },
    { name: 'pane', pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0 }, extensions: { KHR_materials_transmission: { transmissionFactor: 1 }, KHR_materials_volume: {}, KHR_materials_ior: { ior: 1.5 } } },
    { name: 'sign', pbrMetallicRoughness: { baseColorTexture: { index: 0 } }, extensions: { KHR_materials_unlit: {} } },
    { name: 'plaster', pbrMetallicRoughness: { baseColorFactor: [0.8, 0.2, 0.1, 1] } },
    { name: 'in no use', extensions: { KHR_materials_unlit: {} } },
  ], { extensionsUsed: ['KHR_materials_emissive_strength', 'KHR_materials_transmission', 'KHR_materials_volume', 'KHR_materials_ior', 'KHR_materials_unlit'], extensionsRequired: ['KHR_materials_transmission'] }, [0, 1, 2, 3, null]);
  const { bytes, findings } = mended(file), { json, rest, size } = read(bytes), [lamp, pane, sign, plaster, , plain] = json.materials;
  assert.equal(size, bytes.length);
  assert.ok(rest.equals(read(file).rest));
  assert.equal(lamp.extensions.KHR_materials_emissive_strength.emissiveStrength, 4);
  assert.equal(pane.extensions, undefined);
  assert.deepEqual([pane.alphaMode, pane.pbrMetallicRoughness], ['BLEND', { metallicFactor: 0, roughnessFactor: 0.06, baseColorFactor: [1, 1, 1, 0.19999999999999996] }]);
  assert.deepEqual([sign.extensions, sign.pbrMetallicRoughness.metallicFactor, sign.pbrMetallicRoughness.baseColorTexture], [undefined, 0, { index: 0 }]);
  assert.deepEqual(plaster.pbrMetallicRoughness, { baseColorFactor: [0.8, 0.2, 0.1, 1], metallicFactor: 0, roughnessFactor: 0.9 });
  assert.deepEqual([json.meshes[0].primitives[4].material, plain.pbrMetallicRoughness.metallicFactor], [5, 0]);
  assert.deepEqual([json.extensionsUsed, json.extensionsRequired], [['KHR_materials_emissive_strength', 'KHR_materials_unlit'], undefined]);
  assert.deepEqual(findings.map((f) => [f.code, f.where]).sort(), [['material.unlit', 'sign'], ['material.unsaid', 'plaster, plain'], ['surface.glow', 'lamp'], ['surface.see-through', 'pane']]);
  assert.equal(mended(bytes).bytes, bytes, 'set right once');
});

test('an extension the file needs stays named, though nothing else in the file names it; one that is new is named', () => {
  const need = ['KHR_mesh_quantization'], { json } = read(mended(glb([{ name: 'plaster' }], { extensionsUsed: need, extensionsRequired: need })).bytes);
  assert.deepEqual([json.extensionsUsed, json.extensionsRequired], [need, need]);
  assert.deepEqual(read(mended(glb([{ pbrMetallicRoughness: paint, emissiveFactor: [9, 0, 0] }])).bytes).json.extensionsUsed, ['KHR_materials_emissive_strength']);
});

test('an old shine material keeps its colour and its picture: the page reads only rough and metal', () => {
  const old = (more) => ({ name: 'crate', extensions: { KHR_materials_pbrSpecularGlossiness: { diffuseFactor: [1, 0, 0, 1], specularFactor: [0, 0, 0], glossinessFactor: 0.25, ...more } } });
  const { bytes, findings } = mended(glb([old(), old({ diffuseTexture: { index: 0 }, specularGlossinessTexture: { index: 1 }, glossinessFactor: 1 })], { extensionsUsed: ['KHR_materials_pbrSpecularGlossiness'] })), { json } = read(bytes);
  assert.deepEqual(json.materials.map((m) => m.pbrMetallicRoughness), [{ baseColorFactor: [1, 0, 0, 1], metallicFactor: 0, roughnessFactor: 0.75 }, { baseColorFactor: [1, 0, 0, 1], metallicFactor: 0, roughnessFactor: 0.5, baseColorTexture: { index: 0 } }]);
  assert.deepEqual([json.materials[0].extensions, json.extensionsUsed, findings.map((f) => f.code)], [undefined, undefined, ['material.old-shine']]);
});

test('a shape with colours at its corners and no material keeps them as they are; one with neither is grey', () => {
  const file = glb([], { meshes: [{ primitives: [{ attributes: { COLOR_0: 1 } }, { attributes: {} }] }] }), { json } = read(mended(file).bytes);
  assert.deepEqual(json.meshes[0].primitives.map((p) => json.materials[p.material].pbrMetallicRoughness.baseColorFactor[0]), [1, 0.8]);
});

test('a hole in the list of materials, or words where numbers belong, does not stop it: the world judges the file', () => {
  assert.doesNotThrow(() => mended(glb([null, { emissiveFactor: 'red', pbrMetallicRoughness: { baseColorFactor: 5 }, extensions: { KHR_materials_transmission: { transmissionFactor: 1 } } }])));
});
