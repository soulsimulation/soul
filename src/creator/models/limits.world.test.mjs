// soulsimulation/soulsimulation#10670: the workshop's limits are the world's. The real gateway with its real check
// (`gatewayd --uploads --assets-check`; an upload asks no world, so none runs) is sent a file exactly at each limit, which
// it must take, and one just over it, which it must refuse with that very number. Run as adopt.world.test.mjs is run.
import { TEST_HOME } from '../../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { stopThenRemove } from '../../../kit/share/v2/tools/teardown/stop.mjs';
import { LIMITS } from './limits.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const GATEWAYD = process.env.GATEWAYD ?? join(root, 'target/debug/gatewayd');
const ASSETS_CHECK = process.env.ASSETS_CHECK ?? join(dirname(GATEWAYD), 'assets-check');

function chunk(type, data) {
  const b = Buffer.alloc(12 + data.length);
  b.writeUInt32BE(data.length, 0);
  b.write(type, 4, 'latin1');
  data.copy(b, 8);
  b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length);
  return b;
}
/** A white PNG of one bit a point; with `bytes`, a note inside it makes the file exactly that long. */
function png(width, height, bytes = 0) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 1;
  const row = Buffer.alloc(1 + Math.ceil(width / 8), 0xff);
  row[0] = 0;
  const parts = [
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(Buffer.concat(Array(height).fill(row)))),
    chunk('IEND', Buffer.alloc(0)),
  ];
  const left = bytes - parts.reduce((n, p) => n + p.length, 0);
  if (bytes) {
    assert.ok(left >= 12);
    parts.splice(3, 0, chunk('tEXt', Buffer.alloc(left - 12, 0x61)));
  }
  return Buffer.concat(parts);
}
const valuesIn = (v) => 1 + (v && typeof v === 'object' ? Object.values(v).reduce((n, x) => n + valuesIn(x), 0) : 0);
/** A GLB of `triangles` that are all the same one, wearing `pictures`; exactly `bytes` long and with `values` in its JSON when asked. */
function glb({ triangles = 1, pictures = [], bytes = 0, values = 0 }) {
  const index = Buffer.alloc(Math.ceil(triangles * 3 / 4) * 4);
  for (let i = 0; i < triangles * 3; i++) index[i] = i % 3;
  const corners = Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer), views = [], parts = [];
  let at = 0;
  const put = (b, length = b.length) => {
    views.push({ buffer: 0, byteOffset: at, byteLength: length });
    const whole = Buffer.concat([b, Buffer.alloc(-b.length & 3)]);
    parts.push(whole);
    at += whole.length;
    return views.length - 1;
  };
  put(corners);
  put(index, triangles * 3);
  const images = pictures.map((p) => ({ bufferView: put(p), mimeType: 'image/png' }));
  const made = (spare) => {
    const json = {
      asset: { version: '2.0' },
      buffers: [{ byteLength: at + spare }],
      bufferViews: views,
      accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }, {
        bufferView: 1,
        componentType: 5121,
        count: triangles * 3,
        type: 'SCALAR',
      }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
      nodes: [{ mesh: 0 }],
      scenes: [{ nodes: [0] }],
      scene: 0,
      ...(images.length ? { images, textures: images.map((_, source) => ({ source })) } : {}),
    };
    if (values) {
      json.asset.filler = [];
      json.asset.filler = Array(values - valuesIn(json)).fill(0);
      assert.equal(valuesIn(json), values);
    }
    const text = Buffer.from(JSON.stringify(json)),
      pad = Buffer.concat([text, Buffer.alloc(-text.length & 3, 0x20)]),
      bin = Buffer.concat([...parts, Buffer.alloc(spare)]);
    const head = Buffer.alloc(20), binHead = Buffer.alloc(8);
    head.write('glTF', 0);
    head.writeUInt32LE(2, 4);
    head.writeUInt32LE(28 + pad.length + bin.length, 8);
    head.writeUInt32LE(pad.length, 12);
    head.write('JSON', 16);
    binHead.writeUInt32LE(bin.length, 0);
    binHead.write('BIN\0', 4);
    return Buffer.concat([head, pad, binHead, bin]);
  };
  if (!bytes) return made(0);
  // The buffer's own length stands in the JSON, so the spare bytes are found in steps.
  let spare = 0;
  for (let i = 0; i < 6; i++) {
    const off = bytes - made(spare).length;
    if (!off) return made(spare);
    spare += off;
  }
  throw new Error(`no model of ${bytes} bytes was made`);
}

const dir = mkdtempSync(join(tmpdir(), 'souls-10670-')),
  procs = [],
  creator = `${randomBytes(16).toString('hex')}-1`,
  token = `creator-${creator}.${randomBytes(32).toString('hex')}`;
let address;
before(async () => {
  writeFileSync(join(dir, 'tokens'), `creator-${creator} ${createHash('sha256').update(token).digest('hex')}\n`);
  const p = spawn(GATEWAYD, [
    '--listen',
    '127.0.0.1:0',
    '--world',
    join(dir, 'no-world.sock'),
    '--tokens',
    join(dir, 'tokens'),
    '--build',
    `1220${'ab'.repeat(32)}`,
    '--uploads',
    join(dir, 'uploads'),
    '--assets-check',
    ASSETS_CHECK,
  ], { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
  procs.push(p);
  address = await new Promise((ok, fail) => {
    let out = '';
    const take = (d) => {
      out += d;
      const m = /listening (\S+)\n/.exec(out);
      if (m) ok(m[1]);
    };
    p.stdout.on('data', take);
    p.stderr.on('data', take);
    p.on('error', fail);
    p.on('exit', (c) => fail(new Error(`gatewayd ended (${c}): ${out.slice(-1500)}`)));
  });
});
after(() => stopThenRemove(procs, dir));
const send = async (body) => {
  const r = await fetch(`http://${address}/v2/creator-upload`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body });
  return { status: r.status, ...(await r.json()) };
};

const small = png(1, 1), full = png(2048, 2048);
for (
  const [what, limit, code, at, over] of [
    ['the file', LIMITS.bytes, 'upload.size', () => glb({ bytes: LIMITS.bytes }), () => glb({ bytes: LIMITS.bytes + 4 })],
    [
      'triangles',
      LIMITS.triangles,
      'upload.triangle-budget',
      () => glb({ triangles: LIMITS.triangles }),
      () => glb({ triangles: LIMITS.triangles + 1 }),
    ],
    [
      "a picture's side",
      LIMITS.side,
      'upload.texture-side',
      () => glb({ pictures: [png(LIMITS.side, 8)] }),
      () => glb({ pictures: [png(LIMITS.side + 1, 8)] }),
    ],
    [
      "a picture's bytes",
      LIMITS.pictureBytes,
      'upload.image-size',
      () => glb({ pictures: [png(8, 8, LIMITS.pictureBytes)] }),
      () => glb({ pictures: [png(8, 8, LIMITS.pictureBytes + 1)] }),
    ],
    [
      'the number of pictures',
      LIMITS.pictures,
      'upload.texture-count',
      () => glb({ pictures: Array(LIMITS.pictures).fill(small) }),
      () => glb({ pictures: Array(LIMITS.pictures + 1).fill(small) }),
    ],
    [
      'the points of all pictures',
      LIMITS.points,
      'upload.texture-pixels',
      () => glb({ pictures: Array(LIMITS.points / 2048 ** 2).fill(full) }),
      () => glb({ pictures: [...Array(LIMITS.points / 2048 ** 2).fill(full), small] }),
    ],
    ['the values in its JSON', LIMITS.values, 'upload.too-complex', () => glb({ values: LIMITS.values }), () => glb({ values: LIMITS.values + 1 })],
  ]
) {
  test(`${what}: ${limit} is taken, more is refused`, async () => {
    const yes = await send(at());
    assert.deepEqual([yes.status, yes.state], [200, 'allowed'], JSON.stringify(yes));
    const no = await send(over());
    assert.deepEqual([no.status, no.refused], [422, code], JSON.stringify(no));
    if (no.limit !== undefined) assert.equal(no.limit, limit);
    else assert.match(String(no.detail), new RegExp(`\\b${limit}\\b`));
  });
}
