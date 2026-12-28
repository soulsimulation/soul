// soulsimulation#8369: one edit changes a named area's ground cover; the whole-world palette names the areas that keep
// their own. A small Eden-shaped export: the festival meadow (a named place) holding its wildflowers and a wood.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { areaCoverOps, areaOf, coversOf, groundCover, inside, keptCovers, laying } from './area-cover.mjs';

const hex = (s) => ({ hex: Buffer.from(s).toString('hex') });
const box = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => [x * 1000, z * 1000]);
const G = 'w-1';
const nodes = [
  { id: G, kind: 'eden:ground@1', parent: 'w-0', fields: { 25: [] } },
  { id: 'w-11213', kind: 'eden:place@1', parent: G, fields: { 1: hex('e_b77e432c.area'), 11: box(251, 24, 302, 82), 20: hex('eden:area') } },
  { id: 'w-11214', kind: 'eden:place@1', parent: G, fields: { 11: box(258, 38, 262, 42), 20: hex('eden:area') } },
  { id: 'w-10054', kind: 'eden:zone@1', parent: G, fields: { 11: box(251, 24, 302, 82) } },
  { id: 'w-8965', kind: 'eden:wildflowers@1', parent: G, fields: { 1: hex('e_2d7e0023'), 11: box(252, 25, 301, 81) } },
  { id: 'w-9568', kind: 'eden:woodland@1', parent: G, fields: { 11: box(280, 20, 300, 40) } },
  { id: 'w-9000', kind: 'eden:woodland@1', parent: G, fields: { 11: box(307, -148, 425, 71) } },
  { id: 'w-12', kind: 'eden:football_pitch@1', parent: G, fields: { 11: box(260, 60, 270, 70), 12: [] } },
  { id: 'w-13', kind: 'eden:pond@1', parent: G, fields: { 11: box(262, 62, 264, 64), 18: 0 } },
  { id: 'w-14', kind: 'eden:footpath@1', parent: G, fields: { 11: box(255, 50, 300, 52), 16: [[255000, 51000], [300000, 51000]] } },
];
const names = new Map([['w-11213', 'place-region-festival-meadow'], ['w-11214', 'place-region-festival-meadow-helter-skelter'], ['w-8965', 'land-festival-meadow-borders'], ['w-9568', 'trees-old-14-1'], ['w-9000', 'land-east-hills-groves']]);
// The world's kinds as `describe` gives them (soulsimulation#8371): each cover kind says what it is, and the palettes
// whose ground it lays. The nodes hold other revisions of the meadow and the wood (things placed before).
const thing = { owner: 'thing', admits: ['thing'], slots: {} };
const kinds = {
  'eden:sand_patch@1220aa': { ...thing, ground: { cover: 'ground', palettes: ['desert', 'sand', 'playa'] } },
  'eden:lawn@1220bb': { ...thing, ground: { cover: 'ground', palettes: ['grass', 'garden'] } },
  'eden:wildflowers@1220cc': { ...thing, ground: { cover: 'plants', palettes: ['meadow'] } },
  'eden:woodland@1220dd': { ...thing, ground: { cover: 'plants', palettes: [] } },
  'eden:football_pitch@1220ee': thing, 'eden:place@1220ff': { owner: 'place', admits: [], slots: {} },
};

test('cover is the plants and ground laid on an outline: never a place, a zone, water, a path or anything built', () => {
  assert.deepEqual(coversOf(nodes, G, kinds).map((c) => c.node.id), ['w-8965', 'w-9568', 'w-9000']);
  assert.equal(inside(box(0, 0, 10, 10), [5000, 5000]), true);
  assert.equal(inside(box(0, 0, 10, 10), [11000, 5000]), false);
});

test('the meadow is a desert in one edit: its wildflowers and wood removed, sand laid on its outline', () => {
  const w = areaCoverOps(nodes, G, { palette: 'desert', area: 'meadow' }, kinds, names);
  assert.deepEqual(w.ops.slice(0, 2), [{ op: 'remove', node: 'w-8965' }, { op: 'remove', node: 'w-9568' }]);
  const laid = w.ops[2];
  assert.equal(laid.op, 'place');
  assert.equal(laid.kind, 'eden:sand_patch@1220aa');
  assert.equal(laid.in, G);
  assert.deepEqual(laid.fields[11], box(251, 24, 302, 82));
  assert.equal(w.ops.length, 3, 'the zone, the places, the pitch, the pond, the path and the far wood stay');
  assert.match(w.says, /^place-region-festival-meadow is desert: sand_patch over its outline, its 2 cover things removed \(wildflowers, woodland\)$/);
  // the same by id, and by the cover thing's own name (its outline only)
  assert.deepEqual(areaCoverOps(nodes, G, { palette: 'desert', area: 'w-11213' }, kinds, names).ops, w.ops);
  const own = areaCoverOps(nodes, G, { palette: 'grass', area: 'land-festival-meadow-borders' }, kinds, names);
  assert.deepEqual(own.ops.map((o) => o.op), ['remove', 'remove', 'place'], 'the wood inside the wildflowers goes too');
  assert.equal(own.ops[2].kind, 'eden:lawn@1220bb');
});

test('an area names one place, else it is refused with the choices; a palette the world has no ground for is refused', () => {
  assert.equal(areaOf(nodes, G, 'helter-skelter', names, kinds).node.id, 'w-11214');
  const two = [...nodes, { id: 'w-20', kind: 'eden:place@1', parent: G, fields: { 11: box(0, 0, 5, 5), 20: hex('eden:area') } }];
  const amb = areaOf(two, G, 'meadow', new Map([...names, ['w-20', 'east-meadow']]), kinds);
  assert.equal(amb.code, 'ground.area-ambiguous');
  assert.equal(amb.choices.length, 2);
  const unknown = areaOf(nodes, G, 'lake', names, kinds);
  assert.equal(unknown.code, 'ground.area-unknown');
  const snow = areaCoverOps(nodes, G, { palette: 'snow', area: 'meadow' }, kinds, names);
  assert.equal(snow.code, 'ground.area-kind');
  assert.match(snow.detail, /no kind of this world lays snow's ground: an area here can be desert, sand, playa, grass, garden, meadow$/);
  assert.equal(areaCoverOps(nodes, G, { palette: 'lava', area: 'meadow' }, kinds, names).code, 'ground.area-kind');
  assert.equal(areaCoverOps(nodes, G, { area: 'meadow' }, kinds, names).code, 'ground.palette-unknown');
  assert.equal(areaCoverOps(nodes, G, { palette: 'desert', area: 'meadow' }, {}, names).code, 'ground.area-kind', 'a world whose kinds say nothing');
});

test('the whole-world answer names the areas that keep their own cover, and how to change one', () => {
  const said = keptCovers(nodes, G, 'desert', names, kinds);
  assert.match(said, /^; 2 areas keep their own cover over it \(land-east-hills-groves: woodland; place-region-festival-meadow: wildflowers, woodland\): to change one, ground --palette desert --area <place>$/);
  assert.equal(keptCovers(nodes.filter((n) => !coversOf(nodes, G, kinds).some((c) => c.node.id === n.id)), G, 'desert', names, kinds), '');
});

test('the world\'s own plants, by another name, are cover once their kind says so; a palette is laid by the kinds that say it', () => {
  const prairie = [...nodes, { id: 'w-30', kind: 'mars:prairie_grass@1220ab', parent: G, fields: { 11: box(260, 30, 270, 36) } }];
  assert.ok(!coversOf(prairie, G, kinds).some((c) => c.node.id === 'w-30'), 'its kind says nothing');
  const own = { ...kinds, 'mars:prairie_grass@1220ab': { ...thing, ground: { cover: 'plants' } }, 'mars:dune@1220ac': { ...thing, ground: { cover: 'ground', palettes: ['desert'] } } };
  assert.deepEqual(coversOf(prairie, G, own).map((c) => c.node.id), ['w-8965', 'w-9568', 'w-9000', 'w-30']);
  const w = areaCoverOps(prairie, G, { palette: 'desert', area: 'meadow' }, own, names);
  assert.deepEqual(w.ops.filter((o) => o.op === 'remove').map((o) => o.node), ['w-8965', 'w-9568', 'w-30']);
  assert.equal(w.ops.at(-1).kind, 'eden:sand_patch@1220aa', 'the area\'s own namespace first');
  assert.deepEqual(laying(groundCover(own), 'desert', 'mars'), ['mars:dune@1220ac', 'eden:sand_patch@1220aa']);
  assert.deepEqual(laying(groundCover(own), 'desert', 'eden'), ['eden:sand_patch@1220aa', 'mars:dune@1220ac']);
  assert.equal(groundCover({ 'w:x@1': { ground: { cover: 'water' } } }).size, 0, 'only plants or ground');
});

test('soulsimulation#11569: an area is known by its title and its other names, also where the world has it as a zone', () => {
  const eden = JSON.parse(readFileSync(new URL('../../test/fixtures/eden-park.json', import.meta.url), 'utf8')), called = new Map(Object.entries(eden.names));
  const id = (want) => areaOf(eden.nodes, 'g', want, called, kinds);
  for (const want of ['Village Gardens', 'village gardens', 'place-eden-gardens']) assert.equal(id(want).node?.id, 'z21', want);
  assert.equal(id('waterfront').node?.id, 'z48', 'by another name');
  assert.equal(id('campus-quadrangle').node?.id, 'z60', 'a hyphen reads as a space');
  assert.equal(id('Park').node?.kind, 'eden:place@1', 'where a place and a zone have the name, the place');
  assert.equal(id('garden').code, 'ground.area-ambiguous');
  assert.equal(id('South Lawn').node?.id, 'z2', 'one nobody titled, by the words its name ends with');
  const no = id('ward');
  assert.equal(no.code, 'ground.area-unknown');
});
