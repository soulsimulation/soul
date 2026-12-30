// Getting up from a seat is over where the world sets the Soul down, not where its move is `done` (landing.mjs).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GettingUp, WAY_MS } from './landing.mjs';

test('until its body stands, a Soul that got up is on its way', () => {
  const up = new GettingUp();
  assert.equal(up.now({ rose: 7, ago: 100, speed: 0, seated: true }), true, 'just done, the copy still has it in its seat');
  assert.equal(up.now({ rose: 7, ago: 900, speed: 1_400_000 }), true);
  assert.equal(up.now({ rose: 7, ago: 4000, speed: 700_000 }), true, 'a long way off a boat');
  assert.equal(up.now({ rose: 7, ago: 5000 }), false, 'it stands');
  assert.equal(up.now({ rose: 7, ago: 6000, speed: 1_400_000 }), false, 'once it stood, a step aside is no getting off');
  assert.equal(up.now({ rose: 9, ago: 100, speed: 1_400_000 }), true, 'the next rise begins anew');
});

test('nothing is told of a body that did not just get up', () => {
  const up = new GettingUp();
  assert.equal(up.now({ speed: 1_400_000 }), false, 'a walk, or a ride');
  assert.equal(up.now({ rose: 7, ago: 5000, seated: true }), false, 'in a seat again, or not let out of it');
  assert.equal(new GettingUp().now({ rose: 7, ago: WAY_MS, speed: 1_400_000 }), false, 'moved long after');
});
