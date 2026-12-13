// A small model file for the battery's fifth brief (souls#6462), made here, never committed: a seat of four boxes in
// one mesh (four legs under a top whose upper face is 450 mm up, and a back), as glTF 2.0 binary (GLB), metres,
// y up, front +z. The shape of `v2/crates/gatewayd/tests/uploads.rs` `fn glb` in soulsimulation/soulsimulation, with boxes.

/** [cx, cy, cz, w, h, d] in metres: the seat's boxes. */
const BOXES = [
  [0, 0.425, 0, 0.44, 0.05, 0.42], // the top: its upper face at 0.45 m
  [0, 0.7, -0.19, 0.44, 0.5, 0.04], // the back
  [-0.19, 0.2, -0.18, 0.04, 0.4, 0.04], [0.19, 0.2, -0.18, 0.04, 0.4, 0.04],
  [-0.19, 0.2, 0.18, 0.04, 0.4, 0.04], [0.19, 0.2, 0.18, 0.04, 0.4, 0.04],
];

/** Positions and triangle indices of `boxes` (8 corners and 12 triangles each). */
function mesh(boxes) {
  const pos = [], idx = [];
  for (const [cx, cy, cz, w, h, d] of boxes) {
    const base = pos.length / 3;
    for (let k = 0; k < 8; k++) pos.push(cx + ((k & 1) ? w : -w) / 2, cy + ((k & 2) ? h : -h) / 2, cz + ((k & 4) ? d : -d) / 2);
    for (const [a, b, c, e] of [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]) idx.push(base + a, base + b, base + c, base + a, base + c, base + e);
  }
  return { pos: new Float32Array(pos), idx: new Uint16Array(idx) };
}

const pad4 = (b, fill) => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4), fill)]) : b);

/** The seat as GLB bytes. */
export function seatGlb() {
  const { pos, idx } = mesh(BOXES);
  const p = Buffer.from(pos.buffer), i = pad4(Buffer.from(idx.buffer), 0);
  const bin = Buffer.concat([p, i]);
  const min = [0, 1, 2].map((a) => Math.min(...pos.filter((_, k) => k % 3 === a)));
  const max = [0, 1, 2].map((a) => Math.max(...pos.filter((_, k) => k % 3 === a)));
  const json = {
    asset: { version: '2.0', generator: 'souls creator-eval battery' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'seat' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.55, 0.36, 0.2, 1], metallicFactor: 0, roughnessFactor: 0.8 } }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: p.length, target: 34962 }, { buffer: 0, byteOffset: p.length, byteLength: idx.byteLength, target: 34963 }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: pos.length / 3, type: 'VEC3', min, max },
      { bufferView: 1, componentType: 5123, count: idx.length, type: 'SCALAR' },
    ],
  };
  const j = pad4(Buffer.from(JSON.stringify(json)), 0x20);
  const header = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8);
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + j.length + 8 + bin.length, 8);
  jh.writeUInt32LE(j.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
  bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, jh, j, bh, bin]);
}
