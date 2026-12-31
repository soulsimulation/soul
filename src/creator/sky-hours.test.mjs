// soulsimulation/soulsimulation#11318: the sky palettes on offer are the carried list and nothing else, and a name that
// means an hour leads to the command that shows the sky at it.
//   node --test src/creator/sky-hours.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OWN_SKY } from './mood.mjs';
import { PALETTES, SKY_HOURS, hourOps, skyOps, SKY, skyHour } from './world.mjs';

const world = { id: 'w-0', fields: new Map() };

test('each palette on offer is set; the list is what a creator reads', () => {
  assert.ok(PALETTES.length > 1);
  for (const palette of PALETTES) assert.deepEqual(skyOps(world, { palette }).ops, [{ op: 'set', node: 'w-0', field: 89, value: `souls:${palette}` }]);
  assert.equal(skyOps(world, {}).detail, `sky --palette <name>: ${PALETTES.join(', ')}; ${OWN_SKY}`);
  assert.equal(skyOps(world, { palette: 'lm-garden' }).code, 'sky.palette-unknown', 'one that drew the plain sky');
});

test('a name that means an hour is none of them, and its command is one the client takes', () => {
  for (const [name, hour] of Object.entries(SKY_HOURS)) {
    assert.ok(!PALETTES.includes(name), name);
    const no = skyOps(world, { palette: `souls:${name}` });
    assert.equal(no.code, 'sky.palette-hour', name);
    assert.ok(no.detail.includes(`time ${hour} `), no.detail);
    assert.ok(hourOps(world, { hour }).ops, `time ${hour}`);
  }
});

test('a world that still has an hour\'s name for a palette is told what keeps its lamps lit by day', () => {
  const says = (palette, hour = '14:00') => hourOps({ id: 'w-0', fields: new Map(palette === undefined ? [] : [[89, palette]]) }, { hour }).says;
  for (const name of ['night', 'dusk']) assert.match(says(`souls:${name}`), new RegExp(`still ${name}, .*sky --palette clear-day`));
  for (const quiet of [undefined, [], 'souls:clear-day', 'souls:golden-hour']) assert.doesNotMatch(says(quiet), /lamps/);
});

test('sunset is the low sun of the world\'s own day, by its calendar; a clock\'s hour, and a world without one, stay', () => {
  const on = (iso, day = 86_400) => ({ id: 'w-0', fields: new Map([[SKY.DAY_S, day], [SKY.ORIGIN, Date.parse(iso) * 1000], [SKY.OFFSETS, [[0, 0]]]]) });
  const min = (iso, name = 'sunset') => { const [h, m] = skyHour(name, on(iso), 0).split(':').map(Number); return h * 60 + m; };
  // the sun is ahead of the clock by about 16 min early in November and behind it by about 14 in February
  const nov = min('2026-11-03T12:00:00Z'), feb = min('2026-02-11T12:00:00Z'), mid = 17 * 60 + 35;
  assert.ok(mid - nov >= 14 && mid - nov <= 18, `November ${nov - mid}`);
  assert.ok(feb - mid >= 12 && feb - mid <= 16, `February ${feb - mid}`);
  assert.equal(min('2026-02-11T12:00:00Z', 'sunrise') - (6 * 60 + 25), feb - mid, 'the whole day moves with it');
  assert.equal(skyHour('noon', on('2026-02-11T12:00:00Z'), 0), SKY_HOURS.noon);
  assert.equal(skyHour('sunset', world, 0), SKY_HOURS.sunset);
  assert.match(hourOps(on('2026-02-11T12:00:00Z'), { hour: 'sunset' }, 0).says, /the sun low/);
});
