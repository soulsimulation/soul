// `repeat` in a creator's own shapes (soulsimulation/soulsimulation#11652): written out here, so that a world of any release reads it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { drawable, drawnOut, kitEntry, SHAPES_MOST } from './kit.mjs';
import { KIT, RECORD, writtenOut } from './repeat.mjs';
import { definitionOf, opsOf } from './souls-god.mjs';

const said = (run) => { try { run(); return null; } catch (e) { return `${e.code} ${e.message}`; } };
const parts = (...shapes) => kitEntry({ name: 'thing', shapes }).entry.geometry.parts, ats = (list) => list.map((s) => s.at);
const PI = Math.PI, box = (more) => ({ kind: 'box', at: [0, 0, 0], size: [0.1, 0.1, 0.1], ...more });
/** A kept shape's local point where it stands in the thing: turned as a page turns it (yaw, then pitch, then roll), mm. */
function stands(s, [x, y, z]) {
  const [w, p, r] = [s.yaw, s.pitch, s.roll].map((v) => ((v ?? 0) * PI) / 180_000);
  [x, y] = [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)];
  [y, z] = [y * Math.cos(p) - z * Math.sin(p), y * Math.sin(p) + z * Math.cos(p)];
  [x, z] = [x * Math.cos(w) + z * Math.sin(w), -x * Math.sin(w) + z * Math.cos(w)];
  return [x, y, z].map((v, k) => Math.round(v + s.at[k]) || 0);
}

test('along a line: each a step further, or evenly to where the last one stands; what is not repeated stays as it was', () => {
  const other = { kind: 'cyl', at: [0, 0.5, 0], r: 0.1, h: 1, yaw: 0.3 };
  const [a, b, c, rest] = parts(box({ repeat: { n: 3, step: [0.15, 0.1, 0] }, roll: 0.2 }), other);
  assert.deepEqual(ats([a, b, c]), [[0, 0, 0], [150, 100, 0], [300, 200, 0]]);
  assert.deepEqual([a.roll, b.roll, b.repeat], [a.roll, a.roll, undefined]);
  assert.deepEqual(rest, parts(other)[0]);
  assert.deepEqual(ats(parts(box({ at: [1, 0, 0], repeat: { count: 5, to: [2, 0, 1] } }))), [[1000, 0, 0], [1250, 0, 250], [1500, 0, 500], [1750, 0, 750], [2000, 0, 1000]]);
  assert.deepEqual(parts({ kind: 'cyl', from: [0, 0, 0], to: [0, 1, 0], r: 0.05, repeat: { n: 2, step: [1, 0, 0] } }).map((s) => [s.from, s.to]), [[[0, 0, 0], [0, 1000, 0]], [[1000, 0, 0], [1000, 1000, 0]]]);
  assert.deepEqual(ats(parts({ kind: 'sweep', path: [[0, 0, 0], [0, 1, 0], [1, 1, 0]], r: 0.05, repeat: { n: 2, step: [0, 0, 1] } })), [[0, 0, 0], [0, 0, 1000]]);
});

test('round a ring: each looks away from the middle, about any axis; upright when it says so; an oval as evenly as a round one', () => {
  const pole = (more) => box({ size: [0.02, 0.5, 0.02], at: [0, 1, 0], repeat: { n: 4, ring: 1, ...more } });
  // about y the first stands to the front, and its front looks out
  const y = parts(pole({}));
  assert.deepEqual(ats(y), [[0, 1000, 1000], [1000, 1000, 0], [0, 1000, -1000], [-1000, 1000, 0]]);
  for (const s of y) assert.deepEqual(stands(s, [0, 0, 500]), s.at.map((v, k) => (k === 1 ? v : v * 1.5)), 'its front, half a metre further out');
  // about z and x the first stands on top, and its top looks out
  for (const ax of ['z', 'x']) {
    const ring = parts(pole({ about: ax }));
    assert.deepEqual(ring[0].at, [0, 2000, 0]);
    for (const s of ring) assert.deepEqual(stands(s, [0, 500, 0]), s.at.map((v, k) => (k === 1 ? 1000 + (v - 1000) * 1.5 : v * 1.5)), ax);
  }
  assert.ok(parts(pole({ about: 'z', turn: false })).every((s) => !s.roll && !s.yaw && !s.pitch));
  // a part of a turn: the same to both sides of its middle, each in the middle of its share
  assert.deepEqual(ats(parts(pole({ about: 'z', arc: PI, n: 2 }))), [[707, 1707, 0], [-707, 1707, 0]]);
  assert.deepEqual(ats(parts(pole({ about: 'z', arc: PI, n: 1, start: PI / 2 }))), [[-1000, 1000, 0]]);
  const oval = ats(parts(box({ size: [0.02, 0.02, 0.02], repeat: { n: 40, ring: [3, 1], about: 'z' } }))), apart = oval.map((p, i) => Math.hypot(...p.map((v, k) => v - oval[(i + 1) % 40][k])));
  assert.ok(Math.max(...apart) - Math.min(...apart) < 12, `${Math.min(...apart)} to ${Math.max(...apart)} mm`);
  for (const [x, up] of oval) assert.ok(Math.abs(Math.hypot(x / 3000, up / 1000) - 1) < 0.002);
});

test('the stones of an arch: a box as wide as its share is cut to a wedge that has its neighbours\' corners, to the millimetre', () => {
  for (const about of ['x', 'y', 'z']) for (const ring of [2, [2, 1.4]]) {
    const size = { x: [0.6, 0.3, 0.57], y: [0.57, 0.6, 0.3], z: [0.57, 0.3, 0.6] }[about];
    const stones = parts(box({ at: [1, 2, 3], size, repeat: { n: 11, ring, about, arc: PI } }));
    assert.equal(stones.length, 11);
    for (const [i, s] of stones.entries()) {
      assert.equal(s.kind, 'extrude');
      const m = s.polygon.length / 2;
      if (i) assert.deepEqual([stones[i - 1].polygon[m - 1], stones[i - 1].polygon[m]], [s.polygon[0], s.polygon.at(-1)], `${about}: stone ${i} on stone ${i - 1}`);
    }
    // the middle stone on top (about y: in front), its thickness half inside the ring, half outside
    const [a, b] = Array.isArray(ring) ? ring : [ring, ring], mid = stones[5], ends = mid.polygon.map(([x, z]) => stands(mid, [x, 0, z])), k = about === 'y' ? 2 : 1, c = [1000, 2000, 3000][k];
    assert.deepEqual([Math.min(...ends.map((p) => p[k])) > c + b * 1000 - 175, Math.max(...ends.map((p) => p[k]))], [true, c + b * 1000 + 150], `${about}, ${a} by ${b}`);
    // it reaches as deep along the axis as the box did
    const axis = 'xyz'.indexOf(about), deep = [stands(mid, [0, 0, 0])[axis], stands(mid, [0, mid.h, 0])[axis]].sort((p, q) => p - q);
    assert.deepEqual(deep, [[1000, 2000, 3000][axis] - 300, [1000, 2000, 3000][axis] + 300]);
  }
  const whole = parts(box({ size: [0.8, 0.2, 0.2], repeat: { n: 8, ring: 1, about: 'z' } }));
  assert.deepEqual(whole[0].polygon[0], whole[7].polygon[whole[7].polygon.length / 2 - 1], 'a whole ring closes');
  // a little less wide leaves a joint; a narrow one, one that says so, and one with words stay boxes
  const width = (w) => { const [p, q] = parts(box({ size: [w, 0.2, 0.2], repeat: { n: 8, ring: 1, about: 'z' } })); return Math.hypot(...p.polygon[p.polygon.length / 2 - 1].map((v, k) => v - q.polygon[0][k])); };
  assert.ok(Math.abs(width(0.7) - (785 - 700) * 0.9) < 4, `${width(0.7)}`);
  const kinds = (more, r) => parts(box({ size: [0.8, 0.2, 0.2], ...more, repeat: { n: 8, ring: 1, about: 'z', ...r } })).map((s) => s.kind);
  for (const [more, r] of [[{ size: [0.3, 0.2, 0.2] }], [{}, { wedge: false }], [{ faces: [{ side: 'front', text: 'A' }] }], [{ yaw: 0.1 }], [{}, { turn: false }], [{ kind: 'rbox' }]]) assert.ok(!kinds(more, r).includes('extrude'), JSON.stringify([more, r]));
});

test('left out: every k-th, or the ones named; colours in turn, over the copies of the nearest repeat', () => {
  assert.deepEqual(ats(parts(box({ repeat: { n: 6, step: [1, 0, 0], skip: 3 } }))).map(([x]) => x / 1000), [0, 1, 3, 4]);
  assert.deepEqual(ats(parts(box({ repeat: { n: 6, step: [1, 0, 0], skip: [1, 4] } }))).map(([x]) => x / 1000), [1, 2, 4, 5]);
  assert.deepEqual(parts(box({ color: ['#111111', '#222222', '#333333'], repeat: { n: 5, step: [1, 0, 0], skip: [2] } })).map((s) => s.color[1]), ['1', '3', '1', '2']);
  const two = { at: [0, 0, 0], repeat: { n: 2, step: [0, 1, 0] }, shapes: [box({ tint: ['light', 'dark'] }), box({ tint: ['a', 'b'], repeat: { n: 2, step: [1, 0, 0] } })] };
  assert.deepEqual(parts(two).map((s) => s.tint), ['light', 'a', 'b', 'dark', 'a', 'b']);
  assert.match(said(() => parts(box({ color: ['#111111', '#222222'] }), box({ repeat: { n: 2, step: [1, 0, 0] } }))), /^kit\.invalid shapes\[0\]\.color is/);
});

test('groups: a group stands, turns and repeats as one, groups in groups; a part that turns keeps its hinge', () => {
  const post = { at: [0, 0, 0], shapes: [box({ at: [0, 0.5, 0] }), box({ at: [0, 1, 0.2], pitch: 0.5 })] };
  const one = parts({ ...post, at: [3, 0, 0], yaw: PI / 2 });
  assert.deepEqual(ats(one), [[3000, 500, 0], [3200, 1000, 0]]);
  assert.deepEqual([one[1].yaw, one[1].pitch], [90_000, Math.round((0.5 * 180_000) / PI)]);
  const rows = parts({ repeat: { n: 2, step: [0, 0, 5] }, shapes: [{ ...post, name: 'post', repeat: { n: 3, step: [2, 0, 0] } }] });
  assert.deepEqual(ats(rows.filter((_, i) => i % 2 === 0)), [[0, 500, 0], [2000, 500, 0], [4000, 500, 0], [0, 500, 5000], [2000, 500, 5000], [4000, 500, 5000]]);
  const round = parts({ ...post, repeat: { n: 4, ring: 2 } });
  assert.deepEqual(ats(round).slice(2, 4), [[2000, 500, 0], [2200, 1000, 0]]);
  // the spokes of a wheel all turn about its axle; a door in each house about its own hinge
  const spokes = parts(box({ at: [0, 1, 0], role: 'wheel', pivot: [0, 1, 0], repeat: { n: 6, ring: 0.4, about: 'z' } }));
  assert.ok(spokes.every((s) => s.role === 'wheel' && String(s.pivot) === '0,1000,0'));
  assert.deepEqual(parts(box({ at: [0.5, 1, 0], role: 'door', pivot: [0, 1, 0], repeat: { n: 2, step: [4, 0, 0] } })).map((s) => s.pivot), [[0, 1000, 0], [4000, 1000, 0]]);
});

test('a kind in a selector is sent without its revision, by which the world finds nothing, and the answer says so', () => {
  const record = (kind) => ({ format: 'souls-entry/1', kind: 'mine:rack', owner: 'thing', forms: { hang: { takes: { lantern: { type: 'thing', select: { of: 'things', kind, in: 'held' } } } } } });
  const { entry, said: words } = definitionOf('define', [JSON.stringify(record('mine:lantern@12204215'))]);
  assert.deepEqual(JSON.parse(entry), record('mine:lantern'));
  assert.match(words, /read as mine:lantern, without the part after @/);
  assert.equal(definitionOf('define', [JSON.stringify(record('mine:lantern'))]).said, undefined);
  const two = definitionOf('define', [JSON.stringify(record(['mine:lantern@12204215', 'eden:lamp']))]);
  assert.deepEqual([JSON.parse(two.entry), /read as mine:lantern, without/.test(two.said)], [record(['mine:lantern', 'eden:lamp']), true], 'and in a list of kinds');
});

test('a record repeats in its own units; what has no repeat is sent byte for byte; the answer says how many were written out', () => {
  const shapes = [{ kind: 'box', at: [0, 1000, 0], size: [150, 100, 100], tint: 'a', repeat: { n: 24, ring: 600, about: 'z', start: 90_000 } }, { kind: 'box', at: [0, 0, 0], size: [100, 100, 100] }];
  const record = { format: 'souls-entry/1', kind: 'mine:wheel', owner: 'thing', geometry: { bounds_mm: [1500, 1800, 200] }, looks: { shape: { shapes } } }, text = JSON.stringify(record);
  const { entry, said: words } = definitionOf('define', [text]), sent = JSON.parse(entry);
  assert.equal(sent.looks.shape.shapes.length, 25);
  assert.ok(sent.looks.shape.shapes.every((s) => [s.at, s.polygon ?? [], [s.yaw ?? 0, s.pitch ?? 0, s.roll ?? 0]].flat(2).every(Number.isInteger)), 'whole numbers, as every record');
  assert.equal(said(() => drawable(sent)), null);
  assert.match(words, /^2 written, 25 sent, .*24 boxes are stones of a ring/);
  assert.equal(record.looks.shape.shapes[0].repeat.n, 24, 'the file read is not changed');
  const plain = JSON.stringify({ ...record, looks: { shape: { shapes: [shapes[1]] } } }, null, 2);
  assert.deepEqual(definitionOf('define', [plain]), { entry: plain });
  assert.equal(drawnOut(JSON.parse(plain)).said, null);
  // the same in a batch, and in a kit; what goes to the world has no word of it
  const [op] = opsOf('batch', [JSON.stringify([{ op: 'define', name: 1, entry: record }])]);
  assert.deepEqual([op.entry.looks.shape.shapes.length, Object.keys(op)], [25, ['op', 'name', 'entry']]);
  assert.equal(JSON.parse(opsOf('define-kit', [JSON.stringify({ name: 'row', shapes: [box({ repeat: { n: 3, step: [1, 0, 0] } })] })])[0].entry).geometry.parts.length, 3);
});

test('a record written in metres by mistake is refused by name, never rounded into another thing; a harmless fraction is made whole', () => {
  const out = (...shapes) => drawnOut({ looks: { shape: { shapes } } }), row = (more, repeat) => ({ kind: 'box', at: [0, 500, 0], size: [100, 100, 100], ...more, repeat: { n: 4, ...repeat } });
  for (const [shapes, where] of [
    [[row({}, { step: [0.15, 0, 0] })], '\\[0\\]\\.repeat\\.step is 0\\.15, 0, 0'], [[row({}, { ring: 2.5 })], '\\[0\\]\\.repeat\\.ring'], [[row({}, { ring: 2500, arc: 3.1416 })], '\\[0\\]\\.repeat\\.arc'],
    [[row({ at: [0, 0.5, 0] }, { step: [150, 0, 0] })], '\\[0\\]\\.at'], [[row({}, { step: [150, 0, 0] }), { kind: 'box', at: [0, 0.5, 0], size: [100, 100, 100] }], '\\[1\\]\\.at'],
  ]) assert.match(said(() => out(...shapes)) ?? 'nothing', new RegExp(`^kind\\.not-drawn looks\\.shape\\.shapes${where}.*a record counts in mm`), where);
  assert.deepEqual(ats(out(row({ at: [6e-14, 500, 0] }, { step: [83.3333, 0, 0] })).record.looks.shape.shapes).map(([x]) => x), [0, 83, 167, 250]);
});

test('an activity\'s file repeats too: what goes to the world has no word of it', () => {
  const short = JSON.parse(readFileSync(new URL('../../skills/creator/activities.md', import.meta.url), 'utf8').match(/```json\n([\s\S]*?)```/)[1]);
  const [op] = opsOf('define-activity', [JSON.stringify({ ...short, looks: { shape: { shapes: [{ kind: 'box', at: [0, 500, 0], size: [100, 100, 100], repeat: { n: 4, step: [150, 0, 0] } }] } } })]);
  assert.deepEqual(ats(JSON.parse(op.entry).looks.shape.shapes).map(([x]) => x), [0, 150, 300, 450]);
});

test('refused in words that say what to write, naming the shape and which copy', () => {
  const no = (repeat, more = {}) => said(() => parts(box({ ...more, repeat })));
  for (const [repeat, why] of [
    [12, /shapes\[0\]\.repeat is \{"n": 12, "step"/], [{ step: [1, 0, 0] }, /\.n is how many/], [{ n: 0, step: [1, 0, 0] }, /1 to 1000/], [{ n: 1e9, step: [1, 0, 0] }, /1 to 1000/], [{ n: 3 }, /one of step .* to .* and ring/], [{ n: 3, step: [1, 0, 0], ring: 2 }, /one of step/],
    [{ n: 3, step: 1 }, /\.step is \[x, y, z\]/], [{ n: 3, step: [0, 0, 0] }, /all in one place/], [{ n: 3, step: [1, 0, 0], about: 'z' }, /\.about is for a ring/], [{ n: 3, radius: 1 }, /\.radius is none of its fields: n, with step/], [{ n: 3, ring: 0 }, /\.ring is how far/],
    [{ n: 3, ring: 1, about: 'up' }, /\.about is the axis/], [{ n: 3, ring: 1, arc: 180 }, /at most 6\.2832 \(radians\)/], [{ n: 3, step: [1, 0, 0], skip: [4] }, /counted from 1 to 3/], [{ n: 1, step: [1, 0, 0], skip: [1] }, /leaves out all/],
  ]) assert.match(no(repeat) ?? 'nothing', why, JSON.stringify(repeat));
  assert.match(said(() => parts({ shapes: [box()], color: '#111111' })), /shapes\[0\]\.color: a group has at, yaw/);
  assert.match(said(() => parts({ shapes: [] })), /is the list of shapes of a group/);
  assert.match(said(() => parts(box(), box({ size: [0, 1, 1], tilt: 3, repeat: { n: 4, step: [1, 0, 0] } }))), /^kit\.invalid shapes\[1\] \(number 1\)\.tilt is not a shape field/);
  assert.match(said(() => drawnOut({ looks: { shape: { shapes: [{ kind: 'box', at: [0, 0, 0], repeat: { n: 2 } }] } } })), /^kind\.not-drawn looks\.shape\.shapes\[0\]\.repeat has one of/);
  // too many: before any is made, and which of them are the most
  const many = said(() => parts(box(), { repeat: { n: 30, step: [1, 0, 0] }, shapes: [box({ repeat: { n: 30, step: [0, 1, 0] } })] }));
  assert.match(many, new RegExp(`^kit\\.invalid 901 shapes with every repeat written out \\(shapes\\[1\\] is 900\\).*at most ${SHAPES_MOST}`));
  assert.match(said(() => parts({ kind: 'box', at: [0, 0, 0], mirror: 'x' })), /^kit\.program .*"repeat"/);
});

test('the guide\'s example is a kit of 41 shapes from 4', () => {
  const page = readFileSync(new URL('../../skills/creator/repeat.md', import.meta.url), 'utf8'), kit = JSON.parse(page.match(/```json\n([\s\S]*?)```/)[1]), out = kitEntry(kit);
  assert.match(out.said, /^4 written, 41 sent/);
  assert.match(page, /4 shapes written, 41 drawn/);
  for (const [, text] of page.matchAll(/`"repeat": (\{[^`]*\})`/g)) assert.equal(said(() => writtenOut([box({ repeat: JSON.parse(text) })], KIT)), null, text);
  assert.equal(writtenOut([box()], RECORD).shapes.length, 1);
});
