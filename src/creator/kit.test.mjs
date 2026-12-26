// soulsimulation/soulsimulation#10091: a shape's wrong field is refused with those it has, and a kind no page would draw
// before it is defined.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { SHAPES_MOST, drawable, kitEntry, part } from './kit.mjs';

const box = (more = {}) => ({ kind: 'box', at: [0, 0.5, 0], size: [1, 1, 1], ...more });
const said = (f) => { try { f(); } catch (e) { return `${e.code} ${e.message}`; } return ''; };

test('a field a shape does not have is refused with what was meant and what it has', () => {
  assert.match(said(() => part(box({ rotation: 1 }), 0)), /^kit\.invalid shapes\[0\]\.rotation is not a shape field: a turn is yaw .* A box has at, size \[w,h,d\]/);
  assert.match(said(() => part({ kind: 'extrude', at: [0, 0, 0], points: [] }, 3)), /shapes\[3\]\.points .*polygon.*An? extrude has at, polygon/);
});

test('radius, height and colour are read as r, h and color', () => {
  assert.deepEqual(part({ kind: 'cyl', at: [0, 0, 0], radius: 0.2, height: 1, colour: '#aabbcc' }, 0), { kind: 'cyl', at: [0, 0, 0], r: 200, h: 1000, color: '#aabbcc' });
});

test('a kind with more shapes than a page draws is refused, in a kit and in a record', () => {
  const many = Array.from({ length: SHAPES_MOST + 1 }, () => box());
  assert.match(said(() => kitEntry({ name: 'oak', shapes: many })), /^kit\.invalid 97 shapes: a page draws a kind of at most 96, and nothing at all/);
  assert.match(said(() => drawable({ looks: { shape: { shapes: many } } })), /^kind\.not-drawn looks\.shape\.shapes: 97 shapes/);
  assert.match(said(() => drawable({ looks: { shape: { shapes: [{ kind: 'box', at: [0, 0, 0], tilt: 5 }] } } })), /^kind\.not-drawn .*tilt is not a shape field/);
  assert.equal(said(() => drawable({ looks: { shape: { shapes: many.slice(1) } } })), '');
  assert.equal(said(() => drawable({ geometry: { parts: { door: { pivot_mm: [0, 0, 0] } } } })), '', 'a door\'s turning part is no list of shapes');
});

test('a kit with no box is as large as its parts are drawn', () => {
  assert.deepEqual(kitEntry({ name: 'post', shapes: [{ kind: 'cyl', at: [0, 1, 0], r: 0.1, h: 2 }] }).entry.geometry.bounds_mm, [200, 2000, 200]);
  assert.deepEqual(kitEntry({ name: 'bar', shapes: [{ kind: 'cyl', at: [0, 1, 0], r: 0.1, h: 2, roll: Math.PI / 2 }] }).entry.geometry.bounds_mm, [2000, 1100, 200]);
});
