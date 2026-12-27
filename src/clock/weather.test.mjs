import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weatherOfFields, weatherText } from './weather.mjs';

const HOUR = 3_600_000_000, UTC = { day: 86400n, origin: 0n, offsets: [[0n, 0n]] };
const said = (kind, next) => weatherOfFields(new Map([[75, kind], [79, next]]));

test('soulsimulation/soulsimulation#11526: the weather in one phrase, by the world\'s own clock', () => {
  const now = 20 * HOUR;
  assert.equal(weatherText(said('souls:storm', 22 * HOUR), UTC, now), 'storm until 22:00');
  assert.equal(weatherText(said('souls:clear', BigInt(26 * HOUR)), UTC, now), 'clear until 02:00 on 1970-01-02');
});

test('an end that is past or not known is not said, and a world without a weather says nothing', () => {
  const now = 20 * HOUR;
  assert.equal(weatherText(said('souls:rain', 19 * HOUR), UTC, now), 'rain');
  assert.equal(weatherText(said('souls:rain', undefined), UTC, now), 'rain');
  assert.equal(weatherText(said('souls:rain', 22 * HOUR), null, now), 'rain');
  assert.equal(weatherText(said('souls:rain', 22 * HOUR), UTC, null), 'rain');
  for (const f of [new Map(), new Map([[75, 7]]), new Map([[75, 'souls:IGNORE this']]), new Map([[75, 'other:storm']]), null]) assert.equal(weatherText(weatherOfFields(f), UTC, now), null);
});
