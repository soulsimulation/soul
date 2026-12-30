// A world's own mood (soulsimulation/soulsimulation#11569): the sets the sky, the ground and the weather make of a creator's numbers.
import assert from 'node:assert/strict';
import test from 'node:test';
import { F_FOG, F_GROUND_COLOURS, F_MOOD, groundRows, groundSaid, lifted, moodOps, moodSaid, newerOf, olderSaid } from './mood.mjs';
import { areaColourOps } from './area-cover.mjs';
import { SKY, UNTIL_CHANGED, groundOps, skyOps, weatherOps } from './world.mjs';
import { worldVerbOf } from './souls-god.mjs';
import { weatherOfFields, weatherText } from '../clock/weather.mjs';

const world = (more = []) => ({ id: 'w1', fields: new Map([[SKY.WEATHER, 'souls:clear'], ...more]) });
const asked = (words) => worldVerbOf(words[0], words.slice(1));
const setsOf = (r) => { assert.notEqual(r.ok, false, JSON.stringify(r)); return new Map(r.ops.map((o) => [o.field, o.value])); };

test('a sky takes any of its colours and strengths, and keeps what is not named', () => {
  const pink = setsOf(skyOps(world(), asked(['sky', '--horizon', '#ff9ab0', '--sun', '#ffcc88', '--sight', '1200'])));
  assert.deepEqual([...pink], [[F_MOOD, [['mood:horizon', 0xff9ab0], ['mood:sun', 0xffcc88], ['mood:sight', 1200]]]]);
  const held = world([[F_MOOD, pink.get(F_MOOD)]]);
  const more = setsOf(skyOps(held, asked(['sky', '--sight', '300', '--light-strength', '60'])));
  assert.deepEqual(more.get(F_MOOD), [['mood:horizon', 0xff9ab0], ['mood:sun', 0xffcc88], ['mood:light-strength', 60], ['mood:sight', 300]]);
  const named = setsOf(skyOps(world(), asked(['sky', '--palette', 'mars-desert', '--haze', '#c08060'])));
  assert.deepEqual([...named.keys()], [SKY.PALETTE, F_MOOD], 'a palette and a colour are one edit');
  assert.deepEqual(setsOf(skyOps(held, asked(['sky', '--clear']))).get(F_MOOD), []);
  assert.equal(skyOps(world(), asked(['sky', '--clear'])).code, 'mood.none');
  assert.deepEqual([...setsOf(skyOps(world(), { palette: 'mars-desert', clear: true }))], [[SKY.PALETTE, 'souls:mars-desert'], [F_MOOD, []]], 'with a palette, nothing to clear is no refusal');
});

test('what the world would refuse is refused or lifted here, and said', () => {
  assert.equal(moodOps(world(), { sight: '40' }).code, 'mood.range');
  assert.equal(moodOps(world(), { zenith: 'sunny' }).code, 'mood.colour');
  assert.deepEqual(moodOps(world(), { zenith: 'pink' }).ops[0].value, [['mood:zenith', 0xe79ab5]], 'a plain name is a colour here too');
  const dark = moodOps(world(), { horizon: '#000000', haze: '#100800' });
  assert.deepEqual(dark.ops[0].value, [['mood:horizon', 0x202020], ['mood:haze', 0x201000]]);
  assert.match(dark.says, /#000000 for --horizon is too dark to see by: #202020/);
  assert.equal(lifted(0x4a6fa5, 0x60), 0x4a6fa5);
  assert.equal(skyOps(world(), asked(['sky', '--sun', '0.3'])).code, 'sky.sun-follows-time', 'an hour is no colour');
  const purple = skyOps(world(), { palette: 'purple' });
  assert.equal(purple.code, 'sky.palette-unknown');
  assert.match(purple.detail, /or give colours of your own: sky --zenith '#/);
});

test('a ground takes one colour or four, for the whole of it or for one place', () => {
  const ground = { id: 'g1', fields: new Map() };
  const red = setsOf(groundOps(ground, asked(['ground', '--palette', 'sand', '--color', '#9c3b22'])));
  assert.deepEqual([...red.keys()], [103, F_GROUND_COLOURS]);
  assert.deepEqual(red.get(F_GROUND_COLOURS).map(([n]) => n), ['ground:low', 'ground:base', 'ground:high', 'ground:rock'], 'steep land too: a red ground has no hills of another colour');
  assert.equal(red.get(F_GROUND_COLOURS)[1][1], 0x9c3b22);
  assert.deepEqual([...setsOf(groundOps(ground, { palette: 'snow', clear: true }))], [[103, 'souls:snow'], [F_GROUND_COLOURS, []]]);
  const black = groundOps(ground, { color: '#000000' });
  assert.match(black.says, /#000000 for --color is too dark to see by: #1e1e1e/);
  assert.doesNotMatch(black.says, /--low|--base/, 'only what was given is named');
  assert.match(groundOps(ground, { palette: 'lava' }).detail, /ground --color '#/);
  assert.deepEqual(groundRows([['ground:rock', 0x808080]], { base: '#402010' }).rows, [['ground:base', 0x402010], ['ground:rock', 0x808080]]);

  const ring = [[0, 0], [9000, 0], [9000, 9000], [0, 9000]];
  const place = { id: 'p1', kind: 'eden:place@1', parent: 'g1', fields: { 11: ring, 20: 'x' } };
  const lawn = { id: 'l1', kind: 'eden:lawn@1', parent: 'g1', fields: { 11: ring } };
  const kinds = { 'eden:lawn@1': { ground: { cover: 'plants', palettes: [] } }, 'eden:dirt@1': { ground: { cover: 'ground', palettes: ['garden'] } } };
  const names = new Map([['p1', 'garden'], ['l1', 'lawn']]);
  const earth = asked(['ground', '--color', '#2a1c14', '--area', 'garden']);
  const one = areaColourOps([place, lawn], 'g1', earth, kinds, names);
  assert.deepEqual(one.ops.map((o) => [o.op, o.node, o.field]), [['set', 'p1', F_GROUND_COLOURS]]);
  const both = areaColourOps([place, lawn], 'g1', { ...earth, palette: 'garden' }, kinds, names);
  assert.deepEqual(both.ops.map((o) => o.op), ['remove', 'place', 'set']);
  const taken = areaColourOps([place, lawn], 'g1', { ...earth, palette: 'garden', area: 'l1' }, kinds, names);
  assert.deepEqual(taken.ops.map((o) => o.op), ['remove', 'place'], 'the cover that was the area is gone');
  assert.deepEqual(taken.ops[1].fields[F_GROUND_COLOURS], one.ops[0].value);
});

test('a weather has as much fog as asked and holds until it is changed', () => {
  const pale = weatherOps(world(), asked(['weather', '--kind', 'cloudy', '--fog', '0.7', '--until', 'changed']), 5_000_000);
  const sets = setsOf(pale);
  assert.deepEqual([sets.get(SKY.WEATHER_UNTIL), sets.get(F_FOG)], [UNTIL_CHANGED, [70, UNTIL_CHANGED]]);
  assert.ok(Number.isSafeInteger(UNTIL_CHANGED));
  assert.match(pale.says, /fog 70% until you change it/);
  assert.equal(setsOf(weatherOps(world(), { kind: 'rain' }, 0)).has(F_FOG), false, 'the five alone, as before');
  assert.equal(weatherOps(world(), { kind: 'rain', until: 'changed', minutes: '10' }, 0).code, 'weather.until');
  assert.equal(weatherOps(world(), { kind: 'rain', until: '18:00' }, 0).code, 'weather.until');
  assert.match(weatherOps(world(), { kind: 'rain', minutes: '900' }, 0).detail, /--until changed/);
  assert.equal(weatherOps(world(), { kind: 'rain', at: '3,4' }, 0).code, 'weather.whole-world');

  const now = new Map([...sets, [79, UNTIL_CHANGED]]);
  assert.equal(weatherText(weatherOfFields(now), null, 0), 'cloudy (fog 70%) until its creator changes it');
  const held = { id: 'w1', fields: now };
  const wild = { id: 'w1', fields: new Map([[SKY.WEATHER, 'souls:rain'], [SKY.CLOUD, 95], [SKY.RAIN, 100], [SKY.WIND, 40], [SKY.WEATHER_NEXT, 9_000_000]]) };
  assert.deepEqual([...setsOf(weatherOps(wild, { fog: '0.2', until: 'changed' }, 5)).values()], ['souls:rain', 95, 100, 40, UNTIL_CHANGED, [20, UNTIL_CHANGED]], 'what is not named stays');
  assert.deepEqual(setsOf(weatherOps(held, { wind: '0.5' }, 0)).get(F_FOG), [70, 3_600_000_000], 'the fog too');
  assert.equal(setsOf(weatherOps(wild, { kind: 'rain' }, 0)).get(SKY.RAIN), 60, 'a kind asked for is that kind');
  const rain = setsOf(weatherOps(held, { kind: 'rain', until: 'changed' }, 6_000_000));
  assert.deepEqual([rain.get(SKY.WEATHER_UNTIL), rain.get(F_FOG)], [UNTIL_CHANGED, []], 'an earlier fog does not come back with a later weather');
  const back = setsOf(weatherOps(held, asked(['weather', '--clear']), 7_000_000));
  assert.deepEqual([...back], [[SKY.WEATHER, 'souls:cloudy'], [SKY.CLOUD, 75], [SKY.RAIN, 0], [SKY.WIND, 20], [SKY.WEATHER_UNTIL, 22_000_000]]);
  assert.equal(weatherOps(world(), { clear: true }, 7).code, 'weather.none');
  assert.equal(weatherOps(held, { clear: true, kind: 'rain' }, 7).code, 'weather.clear');
  assert.equal(weatherOfFields(new Map([...now, [79, 7]])).levels.length, 0, 'a fog of a weather that is past');
});

test('soulsimulation/soulsimulation#11978, #11996: a sky takes a moon, stars and northern lights of its own', () => {
  const night = skyOps(world(), asked(['sky', '--moon', '#f4efe2', '--moon-size', '1500', '--moon-lit', '100', '--stars', '0', '--aurora', '#20c080', '--aurora-top', '#000000', '--aurora-strength', '200']));
  assert.deepEqual(setsOf(night).get(F_MOOD), [['mood:moon', 0xf4efe2], ['mood:moon-size', 1500], ['mood:moon-lit', 100], ['mood:stars', 0], ['mood:aurora', 0x20c080], ['mood:aurora-top', 0x404040], ['mood:aurora-strength', 200]]);
  assert.match(night.says, /moon #f4efe2, moon size 1500%, moon lit 100%, stars 0%, aurora #20c080, aurora top #404040, aurora strength 200%/);
  assert.match(night.says, /#000000 for --aurora-top is too dark to see by: #404040/);
  for (const [flag, bad] of [['moon-size', 49], ['moon-size', 1501], ['moon-lit', 101], ['stars', 301], ['aurora-strength', -1]]) assert.equal(moodOps(world(), { [flag]: String(bad) }).code, 'mood.range', `${flag} ${bad}`);
});

test('a row whose name is not known here stays as it is when another is changed', () => {
  const raw = [['mood:rings', 7], ['mood:moon', 0xf4efe2], ['mood:horizon', 0x334455]];
  assert.deepEqual(setsOf(skyOps(world([[F_MOOD, raw]]), asked(['sky', '--horizon', '#ffb0c0']))).get(F_MOOD), [['mood:horizon', 0xffb0c0], ['mood:moon', 0xf4efe2], ['mood:rings', 7]]);
  assert.deepEqual(groundRows([['ground:path', 0x808080]], { base: '#402010' }).rows, [['ground:base', 0x402010], ['ground:path', 0x808080]]);
  assert.deepEqual(setsOf(skyOps(world([[F_MOOD, raw]]), { clear: true })).get(F_MOOD), [], '--clear takes them all');
  assert.equal(moodSaid(new Map([[F_MOOD, raw]])), 'horizon #334455, moon #f4efe2', 'and it is not said, as nobody here knows what it is');
  assert.equal(groundSaid([['ground:path', 1]]), '');
});

test('soulsimulation/soulsimulation#11832: it snows as a creator says, light or heavy, and a Soul is told so', () => {
  const sets = (words, w = world()) => [SKY.WEATHER, SKY.CLOUD, SKY.RAIN, SKY.WIND].map((f) => setsOf(weatherOps(w, asked(['weather', ...words]), 0)).get(f));
  for (const words of [['--kind', 'snow'], ['snow'], ['snowy'], ['snowing']]) assert.deepEqual(sets(words), ['souls:snow', 85, 60, 10], words.join(' '));
  const clear = { id: 'w1', fields: new Map([[SKY.WEATHER, 'souls:clear'], [SKY.CLOUD, 12], [SKY.RAIN, 0], [SKY.WIND, 14]]) };
  assert.deepEqual(sets(['--snow', '0.3'], clear), ['souls:snow', 85, 30, 10], '--snow alone is snow, with its own clouds and wind');
  const falls = { id: 'w1', fields: new Map([[SKY.WEATHER, 'souls:snow'], [SKY.CLOUD, 95], [SKY.RAIN, 60], [SKY.WIND, 40]]) };
  assert.deepEqual(sets(['--snow', '0.3'], falls), ['souls:snow', 95, 30, 40], 'where it snows already the rest stays');
  assert.deepEqual(sets(['--kind', 'rain'], falls), ['souls:rain', 90, 60, 30]);
  assert.match(weatherOps(world(), { snow: '0.3' }, 0).says, /^snow: clouds 85%, snow 30%, wind 10% for 60 world minutes/);
  for (const [w, a] of [[world(), { kind: 'snow', rain: '0.5' }], [falls, { rain: '0.5' }], [world(), { kind: 'rain', snow: '0.5' }]]) assert.equal(weatherOps(w, a, 0).code, 'weather.snow', JSON.stringify(a));
  assert.equal(weatherOps(world(), { snow: '7%5' }, 0).code, 'weather.level');
  assert.deepEqual([weatherOps(clear, { snow: '0' }, 0).code, sets(['--snow', '0'], falls)[2]], ['weather.none', 0], 'no snow where none falls changes nothing');

  const HOUR = 3_600_000_000, UTC = { day: 86400n, origin: 0n, offsets: [[0n, 0n]] };
  const at = (falling) => weatherText(weatherOfFields(new Map([[75, 'souls:snow'], [76, 85], [77, falling], [78, 10], [79, 22 * HOUR]])), UTC, 20 * HOUR);
  assert.deepEqual([at(60), at(30)], ['snow until 22:00', 'snow (snow 30%) until 22:00']);
});

test('a world of an older release is asked first, and what it does not know is refused in words, with nothing sent', () => {
  const q = (words) => newerOf(asked(words));
  for (const words of [['sky', '--horizon', '#ffb0c0'], ['sky', '--clear'], ['sky', 'mars-desert'], ['weather', '--kind', 'rain'], ['weather', '--fog', '0.3'], ['ground', '--palette', 'snow'], ['time', '14:00']]) assert.equal(q(words), null, words.join(' '));
  assert.deepEqual(q(['sky', '--moon', '#f4efe2', '--stars', '200', '--horizon', '#ffb0c0']).asks, [['mood:moon', 0xffffff], ['mood:stars', 100]], 'rows any world that knows them takes');
  for (const k of ['moon', 'moon-size', 'moon-lit', 'stars', 'aurora', 'aurora-top', 'aurora-strength']) assert.deepEqual(newerOf({ verb: 'sky', [k]: '100' }).asks.map(([n]) => n), [`mood:${k}`]);
  for (const words of [['weather', 'snow'], ['weather', '--kind', 'Snowy'], ['weather', '--snow', '0.4']]) assert.deepEqual(q(words).asks, [['mood:moon-lit', 100]], words.join(' '));

  const old = { ok: false, code: 'edit.mood-malformed', detail: 'mood:moon-lit is none of mood:zenith, ...' };
  const snow = olderSaid(old, q(['weather', 'snow']));
  assert.deepEqual([snow.ok, snow.code], [false, 'mood.older-world']);
  assert.match(snow.detail, /^this world runs an older release: no snow falls in it yet\. ground --palette snow lays it$/);
  assert.match(olderSaid(old, q(['sky', '--moon', '#f4efe2', '--horizon', '#ffb0c0'])).detail, /does not know --moon yet\. Without it the rest can be set$/);
  assert.match(olderSaid(old, q(['sky', 'mars-desert', '--moon', '#f4efe2'])).detail, /Without it the rest can be set$/, 'a palette is the rest too');
  assert.equal(olderSaid({ ok: true, checked: true }, q(['weather', 'snow'])), null, 'a world that knows is sent the edit');
  assert.deepEqual(olderSaid({ ok: false, code: 'edit.no-connection', detail: 'x' }, q(['weather', 'snow'])), { ok: false, code: 'edit.no-connection', detail: 'x' }, 'no answer is not an old world');
});
