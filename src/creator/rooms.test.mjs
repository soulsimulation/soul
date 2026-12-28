// soulsimulation/soulsimulation#11620: a storey said as a list of rooms is divided so that a body walks into every one of them.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { SHAPES_MOST, drawable, kitEntry } from './kit.mjs';
import { building } from './storeys.mjs';
import { HOUSES } from '../../test/houses.mjs';
import { visited, within } from '../../test/walker.mjs';

const said = (f) => { try { f(); } catch (e) { return `${e.code} ${e.message}`; } return ''; };
/** What is wrong with a house that was built, in words; nothing where all is right. */
function wrong(b) {
  const made = building(b), { section: s } = made, got = visited(made), out = s.rooms.filter((r) => !got.has(r.id)).map((r) => `nobody gets into ${r.id}`);
  const ids = [...s.rooms, ...s.openings, ...s.stairs].map((x) => x.id); if (new Set(ids).size !== ids.length) out.push('two parts of one name');
  for (const r of s.rooms) if (s.rooms.some((x) => x !== r && x.floor === r.floor) && !s.openings.some((o) => o.from === r.id && o.kind !== 'window') && !s.openings.some((o) => o.to === r.id)) out.push(`${r.id} has no door`);
  // a window lies between its own room and the outside
  const room = (id) => { const r = s.rooms.find((x) => x.id === id); return r.polygon.map((p) => [p[0] + r.pose[0], p[1] + r.pose[2]]); };
  for (const o of s.openings.filter((x) => x.kind === 'window' || x.to === 'outside')) { const a = (o.yaw / 180_000) * Math.PI, p = (d, e) => [o.at[0] + Math.sin(a) * d + Math.cos(a) * e, o.at[1] + Math.cos(a) * d - Math.sin(a) * e], e = o.width / 2; if (![-e, 0, e].every((x) => within(room(o.from), p(-400, x)) && !s.rooms.some((r) => r.floor === o.level && within(room(r.id), p(400, x))))) out.push(`${o.id} is not in the outer wall of ${o.from}`); }
  if (made.shapes.length > SHAPES_MOST || made.solids.length > 256 || s.floors.length > 32 || s.openings.length > 64 || s.doors.length > 24) out.push(`too much: ${made.shapes.length} shapes, ${made.solids.length} boxes, ${s.floors.length} floors, ${s.openings.length} openings`);
  for (const p of made.shapes) if (p.polygon && (p.polygon.length > 64 || p.polygon.length < 3)) out.push(`an outline of ${p.polygon.length} points`);
  if (/-?\d+\.\d+|null/.test(JSON.stringify([s, made.solids]))) out.push('a number that is not whole');
  return out;
}

test('twelve houses as people ask for them: a body gets into every room, and each has a door (one alone on its storey has the stairs)', () => {
  for (const [name, b] of Object.entries(HOUSES)) assert.deepEqual(wrong(b), [], name);
});

test('nobody is shut in on a landing, and no part of a room is cut off by the stairs', () => {
  for (const b of [
    { size: [6.7, 6.7], storeys: [['hall', 'hall', 'library'], 'living room'], wall: { thick: 0.15 } },
    { size: [10.4, 7.2], storeys: ['gym', { rooms: ['kitchen', 'library', 'office', 'shop', 'bath', 'gym'], high: 3.6 }, ['library', 'hall']] },
    { size: [7.6, 5.5], storeys: ['hall', 'bedroom', 'attic'], stairs: { wide: 1.4 }, wall: { thick: 0.3 } },
    ...[[7.6, 5.5, 1.2, 0.2], [4, 6.2, 1.4, 0.15], [3.7, 8.7, 1.4, 0.2], [5.4, 4.7, 1.2, 0.2]].map(([w, d, wide, thick]) => ({ size: [w, d], storeys: ['hall', 'bedroom', 'attic'], stairs: { wide }, wall: { thick } })),
    // the second flight went through the rail round the well below it
    { round: 3.6, storeys: [{ name: 'hall', high: 4.2 }, { name: 'b', high: 3 }, { name: 'c', high: 2.9 }], stairs: { wide: 1.3 }, wall: { thick: 0.3 } },
  ]) { let bad = []; const no = said(() => { bad = wrong(b); }); assert.ok(!no || /^kit\.building no room (for|to walk to) .*: (size \[|make)/.test(no), no); assert.deepEqual(bad, [], JSON.stringify(b)); }
  assert.equal(building({ size: [8, 6], storeys: [['constructor', 'hall']] }).section.rooms[0].id, 'constructor');
});

test('any list of rooms is built so, or refused with a size that would do', () => {
  let seed = 11_620; const some = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647, any = (l) => l[Math.floor(some() * l.length)], m = (a, b) => Math.round((a + some() * (b - a)) * 10) / 10;
  const words = ['hall', 'kitchen', 'living room', 'bedroom', 'bedroom', 'bath', 'store', 'studio', 'library', 'dining room', 'office', 'Küche', '寝室'];
  let made = 0, refused = 0;
  for (let i = 0; i < 20; i++) {
    const b = { size: [m(5, 15), m(5, 13)], storeys: Array.from({ length: any([1, 1, 2, 2, 3]) }, () => Array.from({ length: 1 + Math.floor(some() * 6) }, () => any(words))) };
    let bad; try { bad = wrong(b); made++; } catch (e) { assert.equal(e.code, 'kit.building', `${JSON.stringify(b)}: ${e.stack}`); refused++; continue; }
    assert.deepEqual(bad, [], JSON.stringify(b));
  }
  assert.ok(made > 13, `${made} built, ${refused} refused`);
});

test('the world gets its rooms by name, a window in each with an outer wall, and one that fits none of its rooms is refused with what to do', () => {
  const { entry, building: told } = kitEntry({ name: 'family house', building: HOUSES.family }, { ns: 'mine' }), s = drawable(entry).building;
  assert.deepEqual(s.rooms.map((r) => [r.id, entry.text[r.name], r.floor]), [['kitchen', 'kitchen', 0], ['hall', 'hall', 0], ['bedroom', 'bedroom', 0], ['bedroom-2', 'bedroom 2', 0], ['studio', 'studio', 1], ['bath', 'bath', 1]]);
  for (const r of s.rooms) assert.ok(s.openings.some((o) => o.kind === 'window' && o.from === r.id), `${r.id} has a window`);
  assert.equal(s.openings.find((o) => o.to === 'outside').from, 'hall');
  assert.match(told, /^kitchen \d\.\d x \d\.\d m, hall .* \/ studio .*: 2 storeys, 1 way in, 1 flight/);
  const no = said(() => building({ size: [5, 4], storeys: [['hall', 'bedroom', 'bedroom', 'kitchen', 'bath']] })), size = JSON.parse(no.match(/: size (\[[^\]]*\]) would do/)[1]);
  assert.match(no, /^kit\.building no room for the \w+ on storey 1 \(hall, bedroom, /); assert.deepEqual(wrong({ size, storeys: [['hall', 'bedroom', 'bedroom', 'kitchen', 'bath']] }), []);
  assert.match(said(() => building({ round: 9, storeys: [['hall', 'bath']] })), /take straight walls with right corners/);
  assert.match(said(() => building({ size: [9, 9], storeys: [['hall', '']] })), /storeys\[0\] has a name for each room/);
  assert.deepEqual(building(HOUSES.inn), building(HOUSES.inn), 'said twice, built twice alike');
});
