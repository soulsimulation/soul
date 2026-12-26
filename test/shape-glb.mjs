// GLB models of any shape for tests that need a heavy one (soulsimulation/soulsimulation#10670): there is no model file in the repository.
/** A GLB of `parts`: `{ at: [x y z ...], across?, index, material }`, with `materials` and `images` (JPEG or PNG bytes) as given. */
export function shapeGlb(parts, materials, images = []) {
  const chunks = [], views = [], accessors = [];
  let size = 0;
  const put = (b, target) => {
      const pad = (4 - b.length % 4) % 4;
      views.push({ buffer: 0, byteOffset: size, byteLength: b.length, ...(target ? { target } : {}) });
      chunks.push(b, Buffer.alloc(pad));
      size += b.length + pad;
      return views.length - 1;
    },
    raw = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
  const primitives = parts.map((p) => {
    const at = Float32Array.from(p.at), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    at.forEach((x, i) => {
      lo[i % 3] = Math.min(lo[i % 3], x);
      hi[i % 3] = Math.max(hi[i % 3], x);
    });
    accessors.push({ bufferView: put(raw(at), 34962), componentType: 5126, count: at.length / 3, type: 'VEC3', min: lo, max: hi });
    const a = { POSITION: accessors.length - 1 };
    if (p.across) {
      const u = Float32Array.from(p.across);
      accessors.push({ bufferView: put(raw(u), 34962), componentType: 5126, count: u.length / 2, type: 'VEC2' });
      a.TEXCOORD_0 = accessors.length - 1;
    }
    const ix = Uint32Array.from(p.index);
    accessors.push({ bufferView: put(raw(ix), 34963), componentType: 5125, count: ix.length, type: 'SCALAR' });
    return { attributes: a, indices: accessors.length - 1, material: p.material ?? 0 };
  });
  const json = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives }],
    materials,
    ...(images.length
      ? {
        images: images.map((b) => ({ bufferView: put(b), mimeType: b[0] === 0xff ? 'image/jpeg' : 'image/png' })),
        textures: images.map((_, i) => ({ source: i })),
      }
      : {}),
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: size }],
  };
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, 32)]);
  const head = Buffer.alloc(20), mid = Buffer.alloc(8);
  head.write('glTF');
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + text.length + size, 8);
  head.writeUInt32LE(text.length, 12);
  head.write('JSON', 16);
  mid.writeUInt32LE(size, 0);
  mid.write('BIN\0', 4);
  return Buffer.concat([head, text, mid, ...chunks]);
}
/** A lumpy ball, `n` rings, from `from` to `to` of its height (0 to 1): its lower and upper part share the ring where they meet. */
export function ball(n, { from = 0, to = 1, across = false } = {}) {
  const at = [], u = [], index = [], a = Math.round(n * from), b = Math.round(n * to), w = n * 2 + 1;
  for (let i = a; i <= b; i++) {
    for (let j = 0; j < w; j++) {
      const p = i / n * Math.PI, q = j % (n * 2) / n * Math.PI, r = 0.5 + 0.04 * Math.sin(5 * p) * Math.cos(6 * q);
      at.push(r * Math.sin(p) * Math.cos(q), 0.6 - r * Math.cos(p), r * Math.sin(p) * Math.sin(q));
      u.push(j / (w - 1), i / n);
    }
  }
  for (let i = 0; i < b - a; i++) {
    for (let j = 0; j < w - 1; j++) {
      const k = i * w + j;
      index.push(k, k + w, k + 1, k + 1, k + w, k + w + 1);
    }
  }
  return { at, index, ...(across ? { across: u } : {}) };
}
