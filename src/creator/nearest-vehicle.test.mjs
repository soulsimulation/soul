// The library's vehicle a creator is told of whose own kind can't be driven (soulsimulation/soulsimulation#11169).
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { nearestVehicle } from './nearest-vehicle.mjs';

const thing = (kind, bounds_mm, ground) => ({ kind, geometry: { bounds_mm }, ...(ground ? { vehicle: { ground } } : {}) });
const LIBRARY = [thing('eden:open_car', [1700, 1400, 3700], 'level'), thing('eden:bicycle', [550, 1100, 1800], 'level'),
  thing('eden:canoe', [816, 1020, 4200], 'deep_water'), thing('eden:cart', [900, 1000, 2000])];

test('the one driven over the same ground and nearest in size is named, never a thing that is not driven', () => {
  assert.equal(nearestVehicle(thing('yard:cart', [900, 1000, 2000], 'level'), LIBRARY), 'eden:bicycle');
  assert.equal(nearestVehicle(thing('yard:truck', [2000, 2500, 6000], 'level'), LIBRARY), 'eden:open_car');
});
test('of two alike the first by name, whatever order the library is read in', () => {
  const two = [thing('eden:b', [1, 2, 3], 'level'), thing('eden:a@12ab', [1, 2, 3], 'level')];
  for (const l of [two, [...two].reverse()]) assert.equal(nearestVehicle(thing('yard:x', [1, 2, 3], 'level'), l), 'eden:a');
});
test('none is named for a boat, for a record without a size or a ground, nor from an empty library', () => {
  assert.equal(nearestVehicle(thing('yard:raft', [800, 1000, 4000], 'deep_water'), LIBRARY), null);
  for (const own of [null, {}, { vehicle: { ground: 'level' } }, thing('yard:x', [1, 2], 'level'), thing('yard:x', [1, 2, 3])]) assert.equal(nearestVehicle(own, LIBRARY), null);
  assert.equal(nearestVehicle(thing('yard:x', [1, 2, 3], 'level'), []), null);
});
