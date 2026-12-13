// A GLB 2.0 model made of boxes, for tests that upload a model (soulsimulation/soulsimulation#6468): there is no model file in
// either repository, so a test builds its own, as the gateway's own test does (souls, v2/crates/gatewayd/tests/
// uploads.rs, `fn glb`). Float positions and u16 indices, one mesh, one node; each box's faces wound outward.

/**
 * The GLB of `boxes`, each `[x0, y0, z0, x1, y1, z1]` in metres (y up). A box's top faces up and its underside down,
 * so a measured top is a box's top.
 */
export function boxesGlb(boxes) {
  const tris = [];
  for (const [x0, y0, z0, x1, y1, z1] of boxes) {
    const p = (x, y, z) => [x ? x1 : x0, y ? y1 : y0, z ? z1 : z0];
    // Each face as four corners counter-clockwise seen from outside, then two triangles.
    const faces = [
      [p(0, 1, 0), p(0, 1, 1), p(1, 1, 1), p(1, 1, 0)], // top (+y)
      [p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1)], // underside (-y)
      [p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)], // front (+z)
      [p(1, 0, 0), p(0, 0, 0), p(0, 1, 0), p(1, 1, 0)], // back (-z)
      [p(1, 0, 1), p(1, 0, 0), p(1, 1, 0), p(1, 1, 1)], // right (+x)
      [p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0)], // left (-x)
    ];
    for (const [a, b, c, d] of faces) tris.push([a, b, c], [a, c, d]);
  }
  const n = tris.length * 3;
  const positions = Buffer.alloc(n * 12);
  tris.flat().flat().forEach((v, i) => positions.writeFloatLE(v, i * 4));
  const indices = Buffer.alloc(Math.ceil((n * 2) / 4) * 4);
  for (let i = 0; i < n; i++) indices.writeUInt16LE(i, i * 2);
  const bin = Buffer.concat([positions, indices]);
  const all = tris.flat();
  const min = [0, 1, 2].map((k) => Math.min(...all.map((v) => v[k]))), max = [0, 1, 2].map((k) => Math.max(...all.map((v) => v[k])));
  let text = JSON.stringify({
    asset: { version: '2.0' },
    buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteLength: positions.length }, { buffer: 0, byteOffset: positions.length, byteLength: n * 2 }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: n, type: 'VEC3', min, max },
      { bufferView: 1, componentType: 5123, count: n, type: 'SCALAR' },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    nodes: [{ mesh: 0 }],
    scenes: [{ nodes: [0] }],
    scene: 0,
  });
  while (text.length % 4) text += ' ';
  const json = Buffer.from(text);
  const head = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8);
  head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
  jh.writeUInt32LE(json.length, 0); jh.write('JSON', 4);
  bh.writeUInt32LE(bin.length, 0); bh.write('BIN\0', 4);
  return Buffer.concat([head, jh, json, bh, bin]);
}
