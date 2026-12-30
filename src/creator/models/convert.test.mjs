// soulsimulation/soulsimulation#10670: heavy files made light. Every model here is made in the test: shapes by a rule, pictures by our own writers.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ball, shapeGlb } from '../../../test/shape-glb.mjs';
import { glbFacts, overLimit, runAdopt } from '../adopt.mjs';
import { convert } from './convert.mjs';
import { openGlb } from './glb.mjs';
import { readJpeg, writeJpeg } from './jpeg.mjs';
import { LIGHT, LIMITS, RICH } from './limits.mjs';
import { boxOf, facesOf } from './model.mjs';
import { apart } from './measure.mjs';
import { joined, reduced, shared, tidy } from './reduce.mjs';
import { readPng, writePng } from './png.mjs';
import { modelOf } from './read-gltf.mjs';
import { takeAnswers } from './index.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-10670-make-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const HERE = fileURLToPath(new URL('.', import.meta.url));
const picture = (W, H, at) => {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set([...at(x, y), 255], (y * W + x) * 4);
  return { width: W, height: H, data };
};
const glb = (name, ...model) => {
  const path = join(dir, name);
  writeFileSync(path, shapeGlb(...model));
  return path;
};
const paint = (r, g, b, more = {}) => ({
  name: `paint ${r}`,
  pbrMetallicRoughness: { baseColorFactor: [r, g, b, 1], metallicFactor: 0, roughnessFactor: 0.7 },
  ...more,
});
const back = (bytes) => {
  const { json, bin } = openGlb(bytes);
  return { json, model: modelOf(json, bin) };
};

test('the reducer is the one that was looked at: its bytes are the known ones', () => {
  assert.equal(
    createHash('sha256').update(readFileSync(join(HERE, 'vendor/meshopt-simplifier.mjs'))).digest('hex'),
    'c3098ee4cb4fc242b84f064c88898e76e44bf58b0e1f693507f323c08cdbb5ed',
  );
});

test('it is loaded when a model needs it, never when the client starts', () => {
  // Every file that starting `god` loads: what each imports outright, and so on. `await import(...)` is not one of these.
  const seen = new Set(),
    walk = (url) => {
      if (seen.has(url.pathname)) return;
      seen.add(url.pathname);
      for (const m of readFileSync(url, 'utf8').matchAll(/^(?:import|export)\b[^;]*?from '(\.[^']+)'/gm)) walk(new URL(m[1], url));
    };
  walk(new URL('../souls-god.mjs', import.meta.url));
  const models = [...seen].filter((f) => f.includes('/creator/models/')).map((f) => f.split('/creator/models/')[1]).sort();
  assert.ok(seen.size > 20, `${seen.size} files`);
  assert.deepEqual(models, ['index.mjs', 'lights.mjs', 'limits.mjs', 'problem.mjs', 'steps.mjs', 'walk-boxes.mjs', 'words.mjs']);
});

test('a heavy shape becomes a rich and a light file within the limits, and the same file gives the same bytes', async () => {
  const path = glb('ball.glb', [ball(240)], [paint(0.6, 0.2, 0.1)]), a = await convert(path), b = await convert(path);
  assert.ok(a.report.source.triangles > LIMITS.triangles);
  assert.ok(a.rich.equals(b.rich) && a.light.equals(b.light));
  for (const [bytes, target, r] of [[a.rich, RICH, a.report.rich], [a.light, LIGHT, a.report.light]]) {
    const f = glbFacts(bytes);
    assert.equal(overLimit(f), null);
    assert.ok(f.measured, 'its tops can still be measured');
    assert.ok(f.triangles <= target.triangles && bytes.length <= target.bytes);
    assert.equal(f.triangles, r.triangles);
    assert.ok(r.outline.nearly_all_mm < 1000 * target.shift * 2, `${target.name}: ${r.outline.nearly_all_mm} mm`);
  }
  const box = boxOf(back(a.rich).model.pieces);
  assert.ok(Math.abs(box[0][1]) < 1e-3, 'it stands on the ground');
  assert.ok(Math.abs(box[0][0] + box[1][0]) < 0.01, 'its middle is at 0');
});

test('where two materials meet nothing is torn, and no part is stretched from one end to the other', async () => {
  // A picture on the one and glass on the other: they stay two materials, and share the ring where they meet.
  const skin = writeJpeg(picture(64, 64, (x) => [200, x * 3, 40]), 85),
    path = glb('two.glb', [{ ...ball(260, { to: 0.5, across: true }), material: 0 }, { ...ball(260, { from: 0.5 }), material: 1 }], [{
      name: 'skin',
      pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0 },
    }, {
      ...paint(0.2, 0.6, 0.6, { alphaMode: 'BLEND' }),
      pbrMetallicRoughness: { baseColorFactor: [0.2, 0.6, 0.6, 0.3], metallicFactor: 0, roughnessFactor: 0.1 },
    }], [skin]);
  const { rich, light } = await convert(path);
  for (const bytes of [rich, light]) {
    const { json, model } = back(bytes);
    assert.equal(json.meshes[0].primitives.length, 2);
    for (const p of model.pieces) {
      assert.equal(p.index.length % 3, 0);
      let longest = 0;
      for (let i = 0; i < p.index.length; i += 3) {
        for (let k = 0; k < 3; k++) {
          const a = p.index[i + k] * 3, b = p.index[i + (k + 1) % 3] * 3;
          longest = Math.max(longest, Math.hypot(p.at[a] - p.at[b], p.at[a + 1] - p.at[b + 1], p.at[a + 2] - p.at[b + 2]));
        }
      }
      assert.ok(longest < 0.35, `an edge of ${longest.toFixed(2)} m`);
    }
    const top = (glass) => boxOf(model.pieces.filter((p) => (model.materials[p.material].see === 'through') === glass));
    assert.ok(top(true)[0][1] > 0.5 && top(false)[1][1] < 0.62, 'each keeps to its half');
  }
});

test('a small detailed thing keeps its shape beside a large plain one', async () => {
  const n = 40, wide = 22, floor = { at: [], index: [] }, lumpy = ball(110), small = 0.3;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) floor.at.push((i / n - 0.5) * wide, 0.05 * Math.sin(i * 0.9) * Math.cos(j * 0.7) - 0.05, (j / n - 0.5) * wide);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const k = i * (n + 1) + j;
      floor.index.push(k, k + 1, k + n + 1, k + n + 1, k + 1, k + n + 2);
    }
  }
  const head = { at: lumpy.at.map((x, i) => x * small + (i % 3 === 1 ? 0.2 : 0)), index: lumpy.index },
    path = glb('head.glb', [{ ...head, material: 0 }, { ...floor, material: 1 }], [paint(0.9, 0.5, 0.4), paint(0.2, 0.3, 0.3)]);
  const only = (bytes) => { // the head alone, both standing on the same ground
    const m = joined(back(bytes).model.pieces.map((p) => ({ ...p, material: 0 })), wide), low = m.at.reduce((l, y, i) => (i % 3 === 1 ? Math.min(l, y) : l), Infinity);
    return tidy({ ...m, at: m.at.map((y, i) => (i % 3 === 1 ? y - low : y)), weight: null }, m.index.filter((_, i) => m.reach[m.index[i - i % 3]] < 1));
  };
  const { rich, report } = await convert(path), off = apart(only(readFileSync(path)), only(rich));
  assert.ok(report.source.triangles < LIMITS.triangles, 'it may keep every one');
  assert.ok(off.nearly < 0.002 && off.most < 0.006, `the head, 30 cm high, is ${off.nearly * 1000} mm off nearly everywhere, ${off.most * 1000} at worst`);
  assert.ok(report.rich.triangles < report.source.triangles / 3, `and still ${report.rich.triangles} triangles do`);
});

/** One mesh of many loose parts. `each(i)`: `{ at, index }` of the i-th. */
const together = (n, size, each) => {
  const at = [], index = [];
  for (let i = 0; i < n; i++) {
    const p = each(i), o = at.length / 3;
    for (const x of p.at) at.push(x);
    for (const x of p.index) index.push(x + o);
  }
  return joined([{ at: Float32Array.from(at), index: Uint32Array.from(index), material: 0 }], size);
};
/** The parts of `m` larger than `most`, or the others, as a mesh of its own. */
const partsOf = (m, most, larger = true) => {
  const j = joined([{ at: m.at, towards: m.towards, index: m.index, material: 0 }], 10);
  return tidy({ ...j, weight: null }, j.index.filter((_, i) => (j.reach[j.index[i - i % 3]] > most) === larger));
};

test('many small parts take nothing from the thing they are in, and get what it leaves', async () => {
  const body = ball(42), big = 10, screw = ball(4), small = 0.04, leaf = { at: [0, 0, 0, 0.3, 0, 0, 0.3, 0, 0.2, 0, 0, 0.2], index: [0, 1, 2, 0, 2, 3] };
  const beside = (n, part, scale) =>
    together(n + 1, big, (i) => {
      if (!i) return { at: body.at.map((x) => x * big), index: body.index };
      const h = 2 * (i - 0.5) / n - 1, r = 0.62 * big * Math.sqrt(1 - h * h), a = i * 2.399963, to = [r * Math.cos(a), big * (0.6 + 0.62 * h), r * Math.sin(a)];
      return { at: part.at.map((x, k) => x * scale + to[k % 3]), index: part.index };
    });
  for (const [name, m] of [['200 screws', beside(200, screw, small)], ['1,000 screws', beside(1000, screw, small)], ['4,000 screws', beside(4000, screw, small)], ['3,000 leaves', beside(3000, leaf, 1)]]) {
    const was = partsOf(m, 1), alone = (x) => apart(was, partsOf(x, 1)).nearly;
    for (const target of [LIGHT, RICH]) {
      const even = alone(await reduced({ ...m, weight: null }, target.triangles, big)), now = (await shared(m, target.triangles, big, target)).mesh;
      assert.ok(now.index.length / 3 <= target.triangles, `${name}, ${target.name}: ${now.index.length / 3} triangles`);
      assert.ok(alone(now) <= Math.max(even * 1.6, target.shift * big * 1.1), `${name}, ${target.name}: the large thing ${alone(now) * 1000} mm off, evenly ${even * 1000}`);
    }
  }
  // Taken evenly every screw goes and most of the room stays unused.
  const m = beside(1000, screw, small), roomy = (await shared(m, 40_000, big, RICH)).mesh;
  assert.equal(partsOf(await reduced({ ...m, weight: null }, 40_000, big), 1, false).index.length, 0);
  assert.ok(partsOf(roomy, 1, false).index.length / 3 > 30_000, `${partsOf(roomy, 1, false).index.length / 3} triangles of screws`);
});

test('twenty paints are drawn in one part, and six small pictures from one sheet with their own colours', async () => {
  const box = (i) => {
    const x = i * 1.2, at = [], u = [], index = [];
    for (const [k, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
      const o = at.length / 3;
      for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const p = [0, 0, 0];
        p[k] = s > 0 ? 1 : 0;
        p[(k + 1) % 3] = a;
        p[(k + 2) % 3] = b;
        at.push(p[0] + x, p[1], p[2]);
        u.push(a, b);
      }
      index.push(...(s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((v) => v + o));
    }
    return { at, across: u, index, material: i };
  };
  const twenty = await convert(
    glb('paints.glb', [...Array(20)].map((_, i) => box(i)), [...Array(20)].map((_, i) => paint(0.04 * (i + 1), 0.3, 0.5))),
  );
  assert.equal(twenty.report.source.draws, 20);
  assert.equal(twenty.report.rich.draws, 1);
  assert.equal(twenty.report.rich.triangles, 240, 'nothing had to go');
  assert.equal(twenty.light, null, 'light as it is: no second file');
  const colours = [[210, 40, 40], [40, 200, 60], [50, 60, 210], [220, 210, 40], [30, 200, 200], [200, 40, 200]];
  const six = await convert(
    glb(
      'six.glb',
      colours.map((_, i) => box(i)),
      colours.map((_, i) => ({
        name: `cloth ${i}`,
        pbrMetallicRoughness: { baseColorTexture: { index: i }, metallicFactor: 0, roughnessFactor: 0.8 },
      })),
      colours.map((c) => writePng(picture(40, 40, () => c))),
    ),
  );
  assert.equal(six.report.rich.draws, 1);
  const { model } = back(six.rich), [p] = model.pieces, sheet = readJpeg(model.pictures[0].bytes);
  for (let v = 0; v < p.at.length / 3; v++) {
    const i = Math.round((p.at[v * 3] + 3.5 - 0.5) / 1.2),
      x = Math.min(Math.floor(p.across[v * 2] * sheet.width), sheet.width - 1),
      y = Math.min(Math.floor(p.across[v * 2 + 1] * sheet.height), sheet.height - 1),
      got = [...sheet.data.subarray((y * sheet.width + x) * 4, (y * sheet.width + x) * 4 + 3)],
      want = colours[Math.min(Math.max(i, 0), 5)];
    assert.ok(got.every((c, k) => Math.abs(c - want[k]) < 14), `box ${i}: ${got} for ${want}`);
  }
});

test('pictures: our own JPEG and PNG come back as they were', () => {
  const p = picture(96, 72, (x, y) => [x * 2, y * 3, 128 + 60 * Math.sin(x / 9)]), png = readPng(writePng(p)), jpeg = readJpeg(writeJpeg(p, 92));
  assert.deepEqual(png.data, p.data);
  let off = 0;
  for (let i = 0; i < p.data.length; i++) off += Math.abs(p.data[i] - jpeg.data[i]);
  assert.ok(off / p.data.length < 2, `${off / p.data.length}`);
});

test('adopt makes a heavy file light first, and stops at a question with nothing sent', async () => {
  const sent = [],
    io = {
      home: join(dir, 'home'),
      library: [],
      keepUpload: () => ({}),
      withTops: () => ({ record: {}, written: 0, too_high: [] }),
      ask: async (r) => {
        sent.push(r);
        return r.op === 'upload' ? { ok: true, state: 'allowed', hash: `1220${'a'.repeat(64)}` } : { ok: true };
      },
    };
  const said = await runAdopt({ file: glb('heavy.glb', [ball(240)], [paint(0.6, 0.2, 0.1)]), kind: 'mine:ball' }, io);
  assert.deepEqual([said.ok, said.sent, sent.length], [true, false, 0], JSON.stringify(said).slice(0, 300));
  assert.equal((await runAdopt({ file: said.made.file, kind: 'mine:ball' }, io)).ok, true);
  assert.equal(overLimit(glbFacts(readFileSync(sent[0].path))), null);
  assert.match(sent[0].path, /models-made.*rich\.glb$/);
  assert.ok(said.made.changed.length && said.made.true_to);
  sent.length = 0;
  const wide = ball(240);
  wide.at = wide.at.map((x) => x * 1000);
  const asked = await runAdopt({ file: glb('mm.glb', [wide], [paint(0.5, 0.5, 0.5)]), kind: 'mine:mm' }, io);
  assert.deepEqual([asked.ok, asked.code, sent.length], [false, 'model.ask', 0]);
  assert.match(JSON.stringify(asked.found), /--height/);
});

test("the owner's answers, as adopt takes them", () => {
  assert.deepEqual(takeAnswers(['--height', '1.8', '--up', 'z', '--still']), { height: 1.8, up: 'z', still: true });
  for (const w of [['--height', '0'], ['--unit', 'yard'], ['--height', '1', '--unit', 'cm'], ['--up', 'down']]) {
    assert.throws(() => takeAnswers(w), { code: 'usage' }, w.join(' '));
  }
});

test('flat tiles that lose their bevelled edges are still lit flat', async () => {
  // Boxes with two small faces along each upper edge, every face lit by itself, as a program writes a bevel that is not smooth.
  const at = [], towards = [], index = [];
  const face = (corners) => {
    const [a, b, c] = corners, u = b.map((x, k) => x - a[k]), v = c.map((x, k) => x - a[k]), first = at.length / 3;
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
    for (const p of corners) {
      at.push(...p);
      towards.push(...n.map((x) => x / l));
    }
    for (let k = 2; k < corners.length; k++) index.push(first, first + k - 1, first + k);
  };
  for (let t = 0; t < 100; t++) {
    const x = t % 10 * 0.16, z = Math.floor(t / 10) * 0.16;
    // Rings from the ground up: half the width, and the height.
    const rings = [[0.07, 0], [0.07, 0.014], [0.068, 0.0185], [0.064, 0.02]].map((
      [w, y],
    ) => [[x - w, y, z - w], [x - w, y, z + w], [x + w, y, z + w], [x + w, y, z - w]]);
    for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) face([rings[r][k], rings[r][(k + 1) % 4], rings[r + 1][(k + 1) % 4], rings[r + 1][k]]);
    face(rings[3]);
  }
  const whole = joined([{
    at: Float32Array.from(at),
    towards: Float32Array.from(towards),
    across: null,
    tint: null,
    index: Uint32Array.from(index),
    material: 0,
  }], 1.6);
  const few = await reduced(whole, index.length / 3 * 0.4, 1.6), faces = facesOf(few.at, few.index);
  assert.ok(few.index.length < index.length * 0.45);
  let most = 0;
  few.index.forEach((v, i) => {
    const f = faces.subarray(i - i % 3, i - i % 3 + 3), w = few.towards.subarray(v * 3, v * 3 + 3);
    most = Math.max(most, Math.acos(Math.min((f[0] * w[0] + f[1] * w[1] + f[2] * w[2]) / Math.hypot(...f) / Math.hypot(...w), 1)) * 180 / Math.PI);
  });
  assert.ok(most <= 41, `a corner leans ${most.toFixed(1)} degrees from its face`);
});
