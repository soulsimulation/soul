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

test('a weather that may go on past its end is said to last at least so long: one a creator set, and one by a rule', () => {
  const now = 20 * HOUR, end = 22 * HOUR, at = (more) => weatherText(weatherOfFields(new Map([[75, 'souls:rain'], [79, end], ...more])), UTC, now);
  const rule = (row) => [170, new Map([[1, new Map(row)], [2, 0]])];
  assert.equal(at([[65, end]]), 'rain until at least 22:00', 'the world\'s own weather after it may be rain too');
  assert.equal(at([rule([[1, ['rule:evening_rain', new Uint8Array(3)]]])]), 'rain until at least 22:00', 'a rule that never changes the weather is asked again once a day');
  for (const more of [[], [[65, 0]], [[65, 3 * HOUR]], [rule([])], [[170, 7]]]) assert.equal(at(more), 'rain until 22:00');
});

test('levels a creator set apart from the kind\'s own are said: the page draws them', () => {
  const at = (kind, ...levels) => weatherText(weatherOfFields(new Map([[75, kind], ...levels.map((l, i) => [76 + i, l])])), UTC, 0);
  assert.equal(at('souls:clear', 10, 80, 10), 'clear (rain 80%)', '`weather --rain 0.8` keeps the kind in force');
  assert.equal(at('souls:storm', 100, 0, 20), 'storm (rain 0%, wind 20%)');
  assert.equal(at('souls:storm', 100n, 90n, 80n), 'storm');
  assert.equal(at('souls:rain'), 'rain', 'a world that does not say them');
});
