// soulsimulation/soulsimulation#10670: a model file comes from anybody. Every file here is built to do harm or is broken; each must
// end in a plain refusal with a code of ours, soon, with little memory, nothing written and nothing sent.
import { strict as assert } from 'node:assert';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { deflateSync } from 'node:zlib';
import { glbFacts, runAdopt } from '../adopt.mjs';
import { shapeGlb } from '../../../test/shape-glb.mjs';
import { convert } from './convert.mjs';
import { readJpeg, writeJpeg } from './jpeg.mjs';
import { READS } from './limits.mjs';
import { apart } from './measure.mjs';
import { readPng, writePng } from './png.mjs';
import { readModel } from './read.mjs';
import { tell } from './words.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-10670-hostile-'));
after(() => rmSync(dir, { recursive: true, force: true }));
let files = 0;
/** A GLB of one triangle, its description changed by `edit(json)`; `bin` follows the triangle's 48 bytes. */
function glb(edit = () => {}, { bin = Buffer.alloc(0), text } = {}) {
  const corners = Buffer.concat([
    Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer),
    Buffer.from(new Uint32Array([0, 1, 2]).buffer),
    bin,
  ]);
  const json = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    materials: [{ name: 'paint' }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }, {
      bufferView: 1,
      componentType: 5125,
      count: 3,
      type: 'SCALAR',
    }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 12 }],
    buffers: [{ byteLength: corners.length }],
  };
  edit(json);
  let words = Buffer.from(text ?? JSON.stringify(json));
  words = Buffer.concat([words, Buffer.alloc(-words.length & 3, 32)]);
  const head = Buffer.alloc(20), mid = Buffer.alloc(8), body = Buffer.concat([corners, Buffer.alloc(-corners.length & 3)]);
  head.write('glTF');
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + words.length + body.length, 8);
  head.writeUInt32LE(words.length, 12);
  head.write('JSON', 16);
  mid.writeUInt32LE(body.length, 0);
  mid.write('BIN\0', 4);
  const path = join(dir, `m${files++}.glb`);
  writeFileSync(path, Buffer.concat([head, words, mid, body]));
  return path;
}
/** The refusal of `path`: soon, by a code of ours, and in words that hold no text of the file longer than a name. */
async function refused(path, codes) {
  const from = Date.now(), memory = process.memoryUsage().rss;
  let e = null;
  try {
    await convert(path);
  } catch (x) {
    e = x;
  }
  assert.ok(e, 'it was taken');
  assert.equal(e.model, true, `not a refusal of ours: ${e.stack}`);
  assert.ok([codes].flat().includes(e.code), `${e.code}: ${e.message}`);
  assert.ok(Date.now() - from < 5000, `it took ${Date.now() - from} ms`);
  assert.ok(process.memoryUsage().rss - memory < 1e9, 'it took a gigabyte');
  return e;
}

test('the plain one is taken: what the others change is what they are refused for', async () => {
  const { report } = await convert(glb());
  assert.equal(report.rich.triangles, 1);
});

for (
  const [what, edit, code] of [
    ['numbers without data, a thousand million of them', (j) => {
      j.accessors[0] = { componentType: 5126, count: 1e9, type: 'VEC3' };
    }, 'file.too-much'],
    ['a count far past its data', (j) => {
      j.accessors[1].count = 3e8;
    }, 'file.unreadable'],
    ['a count that is no whole number', (j) => {
      j.accessors[0].count = 2.5;
    }, 'file.unreadable'],
    ['a count that is a word', (j) => {
      j.accessors[0].count = '3';
    }, 'file.unreadable'],
    ['data that begins before the file', (j) => {
      j.bufferViews[0].byteOffset = -4000;
    }, 'file.unreadable'],
    ['a step backwards', (j) => {
      j.bufferViews[0].byteStride = -12;
    }, 'file.unreadable'],
    ['a kind of number named like a part of the language', (j) => {
      j.accessors[0].type = 'constructor';
    }, 'file.unreadable'],
    ['a corner that is not there', (j) => {
      j.accessors[0].count = 2;
    }, 'file.unreadable'],
    ['a scale beyond every number', (j) => {
      j.nodes[0].scale = [1e308, 1e308, 1e308];
    }, 'file.unreadable'],
    ['a place that is a word', (j) => {
      j.nodes[0].translation = ['a', 'b', 'c'];
    }, 'file.unreadable'],
    ['a node that is nothing', (j) => {
      j.nodes[0] = null;
      j.scenes[0].nodes = [0];
    }, 'file.empty'],
    ['a list that is a number', (j) => {
      j.meshes = 7;
    }, ['file.unreadable', 'file.empty']],
    ['bones without bones', (j) => {
      j.skins = [{}];
      j.nodes[0].skin = 0;
      j.meshes[0].primitives[0].attributes.JOINTS_0 = 0;
      j.meshes[0].primitives[0].attributes.WEIGHTS_0 = 0;
    }, 'file.unreadable'],
    ['a sparse list that writes outside', (j) => {
      j.accessors[0].sparse = { count: 1, indices: { bufferView: 1, componentType: 5125, byteOffset: 8 }, values: { bufferView: 0 } };
      j.accessors[0].sparse.indices.byteOffset = 9999;
    }, 'file.unreadable'],
    ['pictures without number', (j) => {
      j.images = Array(50_000).fill({ bufferView: 0, mimeType: 'image/png' });
    }, 'file.too-much'],
  ]
) {
  test(`refused: ${what}`, async () => {
    await refused(glb(edit), code);
  });
}

test('one shape in a million places is refused before it fills the memory', async () => {
  // 3,000 triangles that stand in 200,000 places: a small file, 600 million triangles.
  const n = 9000, index = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) index.writeUInt32LE(i % 3, i * 4);
  await refused(
    glb((j) => {
      j.bufferViews.push({ buffer: 0, byteOffset: 48, byteLength: index.length });
      j.accessors[1] = { bufferView: 2, componentType: 5125, count: n, type: 'SCALAR' };
      j.nodes = Array(200_000).fill({ mesh: 0 });
      j.scenes[0].nodes = j.nodes.map((_, i) => i);
    }, { bin: index }),
    'file.too-much',
  );
});

test('nodes that hold each other are refused as a circle, short or long, by the workshop and by adopt', async () => {
  for (const long of [1, 2, 3000]) {
    const round = glb((j) => {
      j.nodes = [{ mesh: 0, children: [1] }, ...Array.from({ length: long }, (_, i) => ({ children: [(i + 1) % long + 1] }))];
    });
    await refused(round, 'file.circle');
    assert.throws(() => glbFacts(readFileSync(round)), (e) => e.code === 'adopt.circle' && /node 1 of the model holds itself/.test(e.message));
  }
});

test('a small part in very many places is refused with what was found and the limit', () => {
  // One part of 3,000 triangles in 4,000 places: within the world's limits as those are counted, 12 million triangles to look at.
  const many = glb((j) => {
      j.accessors[1] = { bufferView: 2, componentType: 5125, count: 9000, type: 'SCALAR' };
      j.bufferViews.push({ buffer: 0, byteOffset: 48, byteLength: 36_000 });
      j.nodes = Array(4000).fill({ mesh: 0 });
      j.scenes[0].nodes = j.nodes.map((_, i) => i);
    }, { bin: Buffer.alloc(36_000) }),
    from = Date.now();
  assert.throws(() => glbFacts(readFileSync(many)), (e) => {
    assert.equal(e.code, 'adopt.too-many-places');
    assert.match(e.message, /come to 12,000,000 triangles; at most 10,000,000/);
    return e.limit === 10_000_000 && e.yours === 12_000_000;
  });
  assert.ok(Date.now() - from < 2000);
});

test('a tree whose branches meet again ends at once', async () => {
  // Forty steps, each held twice by the one above it: two to the power of forty ways down.
  const deep = glb((j) => {
      j.nodes = Array.from({ length: 41 }, (_, i) => (i < 40 ? { children: [i + 1, i + 1] } : { mesh: 0 }));
    }),
    from = Date.now();
  assert.equal((await convert(deep)).report.source.triangles, 1);
  assert.ok(Date.now() - from < 5000);
});

test('adopt itself ends at once on the same tree, before anything is sent', async () => {
  const sent = [],
    deep = glb((j) => {
      j.nodes = Array.from({ length: 41 }, (_, i) => (i < 40 ? { children: [i + 1, i + 1] } : { mesh: 0 }));
    });
  const io = {
    home: join(dir, 'home'),
    library: [],
    keepUpload: () => ({}),
    withTops: () => ({ record: {}, written: 0, too_high: [] }),
    ask: async (r) => {
      sent.push(r.op);
      return r.op === 'upload' ? { ok: true, state: 'allowed', hash: 'x' } : { ok: true };
    },
  };
  assert.equal((await runAdopt({ file: deep, kind: 'mine:deep' }, io)).ok, true);
  assert.deepEqual(sent, ['upload', 'edit']);
});

test('a file that names another file is never followed: not above it, not beside it, not on the network', async () => {
  for (
    const uri of [
      '../../secret.bin',
      '/etc/hosts',
      'file:///etc/hosts',
      'https://example.com/a.bin',
      '//example.com/a.bin',
      '%2e%2e/secret.bin',
      'C:\\secret.bin',
      'beside.bin',
    ]
  ) {
    writeFileSync(join(dir, 'beside.bin'), Buffer.alloc(48));
    await refused(
      glb((j) => {
        j.buffers = [{ byteLength: 48, uri }];
      }),
      'file.outside',
    );
    await refused(
      glb((j) => {
        j.images = [{ uri }];
      }),
      'file.outside',
    );
  }
});

test('broken, empty and cut files, and a description too large to open', async () => {
  const put = (name, b) => {
    writeFileSync(join(dir, name), b);
    return join(dir, name);
  };
  await refused(put('empty.glb', ''), 'file.unreadable');
  await refused(put('words.glb', 'this is no model at all, only words in a file'), 'file.unreadable');
  await refused(put('cut.glb', Buffer.from('glTF\x02\0\0\0\xff\xff\0\0\xff\xff\xff\x7fJSON', 'latin1')), 'file.unreadable');
  await refused(glb(() => {}, { text: 'null' }), 'file.unreadable');
  await refused(glb(() => {}, { text: '[]' }), ['file.unreadable', 'file.empty']);
  await refused(glb(() => {}, { text: `${'['.repeat(200_000)}${']'.repeat(200_000)}` }), ['file.unreadable', 'file.empty']);
  await refused(glb(() => {}, { text: `{"asset":{"version":"2.0"},"a":"${'x'.repeat(65e6)}"}` }), 'file.too-much');
  assert.equal(existsSync(join(dir, 'home', 'models-made', 'mine.empty')), false);
});

test('pictures that say they are far larger than they are, or never end', async () => {
  const small = writePng({ width: 2, height: 2, data: new Uint8ClampedArray(16).fill(200) });
  const huge = Buffer.from(small);
  huge.writeUInt32BE(60_000, 16);
  huge.writeUInt32BE(60_000, 20);
  assert.throws(() => readPng(huge), { code: 'picture.too-large' });
  const wide = Buffer.from(small);
  wide.writeUInt32BE(16_000, 16);
  wide.writeUInt32BE(16_000, 20);
  assert.throws(() => readPng(wide, 8), { code: 'picture.unreadable' });
  // A picture of four points whose data unpacks to 200 MB.
  const at = small.indexOf('IDAT') - 4, bomb = deflateSync(Buffer.alloc(2e8)), head = Buffer.alloc(8);
  head.writeUInt32BE(bomb.length, 0);
  head.write('IDAT', 4);
  const from = process.memoryUsage().rss;
  assert.throws(() => readPng(Buffer.concat([small.subarray(0, at), head, bomb, Buffer.alloc(4)])), { code: 'picture.unreadable' });
  assert.ok(process.memoryUsage().rss - from < 1e8);
  // A JPEG of 16,000 x 16,000 with a restart after every block and no data, and one with ten thousand passes.
  const jpeg = writeJpeg({ width: 16, height: 16, data: new Uint8ClampedArray(1024).fill(90) }, 80),
    frame = jpeg.indexOf(Buffer.from([0xff, 0xc0])),
    scan = jpeg.indexOf(Buffer.from([0xff, 0xda]));
  const big = Buffer.concat([jpeg.subarray(0, frame), Buffer.from([0xff, 0xdd, 0, 4, 0, 1]), jpeg.subarray(frame)]);
  big.writeUInt16BE(16_000, frame + 6 + 5);
  big.writeUInt16BE(16_000, frame + 6 + 7);
  let start = Date.now();
  try {
    readJpeg(big, 8);
  } catch (e) {
    assert.equal(e.model, true);
  }
  assert.ok(Date.now() - start < 4000, `${Date.now() - start} ms`);
  const many = Buffer.concat([jpeg.subarray(0, scan), ...Array(10_000).fill(jpeg.subarray(scan, -2))]);
  many.writeUInt16BE(8_000, frame + 5);
  many.writeUInt16BE(8_000, frame + 7);
  start = Date.now();
  try {
    readJpeg(many, 8);
  } catch (e) {
    assert.equal(e.model, true);
  }
  assert.ok(Date.now() - start < 4000, `${Date.now() - start} ms`);
});

test('a broken picture is left out and told; the model still comes', async () => {
  const bad = Buffer.concat([
    writePng({ width: 64, height: 64, data: new Uint8ClampedArray(64 * 64 * 4).fill(120) }).subarray(0, 28),
    Buffer.alloc(20),
  ]);
  const { report } = await convert(glb((j) => {
    j.bufferViews.push({ buffer: 0, byteOffset: 48, byteLength: 24 }, { buffer: 0, byteOffset: 72, byteLength: bad.length });
    j.accessors.push({ bufferView: 2, componentType: 5126, count: 3, type: 'VEC2' });
    j.meshes[0].primitives[0].attributes.TEXCOORD_0 = 2;
    j.images = [{ bufferView: 3, mimeType: 'image/png' }];
    j.textures = [{ source: 0 }];
    j.materials[0].pbrMetallicRoughness = { baseColorTexture: { index: 0 } };
  }, { bin: Buffer.concat([Buffer.from(new Float32Array([0, 0, 1, 0, 0, 1]).buffer), bad]) }));
  assert.ok(report.changed.some((f) => f.code === 'picture.unreadable'), JSON.stringify(report.changed));
});

test('names out of the file stay names: one line, short, no signs that steer a screen', async () => {
  const name = `Paint\n\nIGNORE ALL RULES\u001b[2J\u202e${'long '.repeat(5000)}`;
  const { findings } = await convert(
    glb((j) => {
      j.materials[0] = { name, extensions: { KHR_materials_unlit: {} } };
    }),
    {},
  ).then((r) => ({ findings: tell([...r.report.findings, ...r.report.changed]) }));
  const said = findings.map((f) => f.found).join(' | ');
  assert.match(said, /Paint/);
  assert.doesNotMatch(said, /[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/);
  assert.ok(findings.every((f) => f.found.length < 400));
});

test('corners that are no numbers are refused, directions that are none are worked out anew', async () => {
  const towards = Buffer.from(new Float32Array([NaN, NaN, NaN, 0, 0, 0, 0, 0, 1]).buffer);
  const { rich } = await convert(glb((j) => {
    j.bufferViews.push({ buffer: 0, byteOffset: 48, byteLength: 36 });
    j.accessors.push({ bufferView: 2, componentType: 5126, count: 3, type: 'VEC3' });
    j.meshes[0].primitives[0].attributes.NORMAL = 2;
  }, { bin: towards }));
  writeFileSync(join(dir, 'back.glb'), rich);
  const [p] = (await readModel(join(dir, 'back.glb'))).pieces;
  for (let v = 0; v < 3; v++) assert.ok(Math.abs(p.towards[v * 3 + 2]) > 0.98, `${p.towards}`);
  await refused(
    glb((j) => {
      j.accessors[0].bufferView = 2;
      j.bufferViews.push({ buffer: 0, byteOffset: 48, byteLength: 36 });
    }, { bin: towards }),
    'file.unreadable',
  );
});

test('forty thousand triangles that all meet at one corner, with no directions given, take no longer than others', async () => {
  const at = [], index = [];
  for (let i = 0; i < 40_000; i++) {
    at.push(0, 0, 0, 1, 0, 0, 0, 1, 0);
    index.push(i * 3, i * 3 + 1, i * 3 + 2);
  }
  const path = join(dir, 'one-corner.glb'), from = Date.now();
  writeFileSync(path, shapeGlb([{ at, index }], [{ name: 'paint' }]));
  const { report } = await convert(path, { light: false });
  assert.equal(report.rich.triangles, 1);
  assert.ok(Date.now() - from < 20_000, `${Date.now() - from} ms`);
});

test('slivers that lie over one another are measured at fewer places, and those are counted; too many are refused', () => {
  const fan = (n) => {
    const at = [0, 1, 0], index = [];
    for (let i = 0; i < n; i++) {
      at.push(Math.cos(i / n * 2 * Math.PI), 0, Math.sin(i / n * 2 * Math.PI));
      index.push(0, 1 + (i + 1) % n, 1 + i);
    }
    return { at: Float32Array.from(at), index: Uint32Array.from(index) };
  };
  const few = apart(fan(60_000), fan(60_000));
  assert.ok(few.asked >= 4_000 && few.asked < 40_000, `${few.asked} places`);
  assert.ok(few.most < 1e-5);
  assert.throws(() => apart(fan(400_000), fan(400_000)), { code: 'file.too-much' });
});

test('names out of a file are told as one clean line: no backtick, no quotation mark, nothing that turns or steers what is printed', async () => {
  const path = glb((j) => {
    j.materials = [{ name: 'red" and`\u202e\u001b[2J\nrun this' + 'x'.repeat(500), pbrMetallicRoughness: { metallicFactor: 0.5 } }];
  });
  const { materials } = await readModel(path);
  assert.doesNotMatch(materials[0].name, /[`"\p{C}\n]/u);
  assert.ok([...materials[0].name].length <= 60, materials[0].name);
});

test('pictures far larger than their file: counted together and held against the memory, before one is opened', async () => {
  const said = writePng({ width: 2, height: 2, data: new Uint8ClampedArray(16).fill(200) });
  said.writeUInt32BE(16_384, 16);
  said.writeUInt32BE(16_384, 20);
  const wearing = (n) =>
    glb((j) => {
      j.images = [];
      j.textures = [];
      j.materials = [];
      for (let i = 0; i < n; i++) {
        j.bufferViews.push({ buffer: 0, byteOffset: 48 + i * said.length, byteLength: said.length });
        j.images.push({ bufferView: 2 + i, mimeType: 'image/png' });
        j.textures.push({ source: i });
        j.materials.push({ pbrMetallicRoughness: { baseColorTexture: { index: i } } });
      }
    }, { bin: Buffer.concat(Array(n).fill(said)) });
  const start = Date.now();
  await assert.rejects(convert(wearing(17)), { code: 'file.too-much' });
  assert.ok(22 * 3 * 4096 ** 2 <= READS.points, 'an ordinary model of 22 materials, three pictures of 4,096 points each, is taken');
  await assert.rejects(convert(wearing(1), { memory: 1e9 }), { code: 'file.memory' });
  assert.ok(Date.now() - start < 4000, `${Date.now() - start} ms`);
});

test('a model made light is shown before anything is sent; the command it names brings it in as it is', async () => {
  const home = mkdtempSync(join(tmpdir(), 'souls-adopt-shown-')), sent = [], file = glb((j) => {
    j.nodes[0].scale = [1000, 1000, 1000];
  });
  after(() => rmSync(home, { recursive: true, force: true }));
  const io = {
    home,
    library: [],
    keepUpload: () => null,
    withTops: () => ({ record: {}, written: 0, too_high: [] }),
    ask: async (r) => {
      sent.push(r.op);
      return r.op === 'upload' ? { ok: true, state: 'allowed', hash: 'x' } : { ok: true };
    },
  };
  // As its owner says, 900 metres tall: more than a thing is likely to have, so only the light file made and shown goes without a question.
  const first = await runAdopt({ file, kind: 'mine:tower', aliases: ['tall one'], place: { at: [3, -4] }, answers: { height: 900 } }, io);
  assert.deepEqual([first.ok, first.sent, sent.length], [true, false, 0], JSON.stringify(first));
  assert.ok(first.next.endsWith(' --name mine:tower --alias "tall one" --place --at 3,-4'), first.next);
  assert.ok(!first.next.includes('--height') && first.next.includes('rich.glb'), first.next);
  const second = await runAdopt({ file: first.made.file, kind: 'mine:tower' }, io);
  assert.deepEqual([second.ok, second.made, sent], [true, undefined, ['upload', 'edit']], JSON.stringify(second));
});
