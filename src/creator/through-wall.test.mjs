// soulsimulation/soulsimulation#11583: an edit that puts a thing into a wall of the room it is in is made, and its answer
// says how far and the command that takes it out again; one that is clear, thin, held or not known says nothing.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { commandPrefix } from '../cli/help-text.mjs';
import { throughWall, withThroughWall } from './through-wall.mjs';

const S = '4d'.repeat(16), id = (n) => `${S}-${n}`, M = 1e6, Q = 2 ** 30, yaw = (deg) => { const h = (deg * Math.PI) / 360; return [Math.round(Math.cos(h) * Q), 0, Math.round(Math.sin(h) * Q), 0]; };
// a house of 8 by 6 m, turned a quarter, 0.2 m walls to 2.8 m with a doorway in the south one; its floor and its one room
const house = { parent: id(1), kind: 'eden:house@1', pos: [20 * M, 1 * M, -10 * M], rot: yaw(90), fields: { 12: [
  [0, -3000, 4000, 100, 0, 0, 2800, 1, 0], [-2500, 3000, 1500, 100, 0, 0, 2800, 1, 0], [2500, 3000, 1500, 100, 0, 0, 2800, 1, 0], [0, 3000, 1000, 100, 0, 2200, 2800, 1, 0],
  [-4000, 0, 3000, 100, 90000, 0, 2800, 1, 0], [4000, 0, 3000, 100, 90000, 0, 2800, 1, 0], [0, 0, 60, 60, 0, 0, 2800, 4, 0]] } };
const rows = {
  [id(1)]: { parent: null, kind: 'eden:ground@1', fields: {} }, [id(2)]: house,
  [id(3)]: { parent: id(2), kind: 'eden:floor@1', pos: [0, 0, 0], fields: {} },
  [id(4)]: { parent: id(3), kind: 'eden:room@1', pos: [0, 0, 0], fields: { 11: [[-3900, -2900], [3900, -2900], [3900, 2900], [-3900, 2900]] } },
  [id(5)]: { parent: id(4), kind: 'eden:cupboard@1', pos: [0, 0, 0], fields: {} },
  [id(6)]: { parent: id(4), kind: 'eden:shelf@1', pos: [0, 0, 0], slot: 1, fields: {} },
};
const kinds = { 'eden:cupboard@1': { geometry: { bounds_mm: [1000, 2000, 600], solids_mm: [[0, 0, 500, 300, 0, 0, 2000]] } }, 'eden:rug@1': { geometry: { bounds_mm: [2000, 20, 2000] } } };
const read = (ops, more = {}) => throughWall(ops, { rowOf: (k) => ({ ...rows, ...more })[k], entryOf: (k) => kinds[k] });
const place = (at, o = {}) => ({ op: 'place', name: 7, in: id(4), kind: 'eden:cupboard@1', at: at.map((v) => v * M), ...o });

test('#11583: a cupboard through the wall is told, with the spot beside it that is clear', () => {
  const { things, more } = read([place([1, 0, -2.9])]);
  // its back is 0.2 m past the wall's middle: 0.3 m from the wall's face inside
  assert.deepEqual([things, more], [[{ name: 7, metres: 0.3, room: id(4), to: [1, 0, -2.59] }], 0]);
  assert.deepEqual(read([place([1, 0, -2.59])]).things, [], 'there it is clear');
  assert.deepEqual(read([{ op: 'move', node: id(5), at: [3.8 * M, 0, -2.8 * M], orientation: yaw(0) }]).things[0], { id: id(5), metres: 0.4, room: id(4), to: [3.39, 0, -2.59] }, 'out of both walls of a corner');
  assert.equal(read([place([3.7, 0, 0], { yaw: 90_000 })]).things[0].metres, 0.1, 'by the ground it takes as it is turned');
  assert.equal(read([place([3.7, 0, 0], { fields: { 23: 2e6 } })]).things[0].metres, 0.8, 'and as large as it is');
});

test('#11583: past the wall, no spot is made up: a free one in the room is asked for', () => {
  const [far] = read([place([1, 0, -3.2])]).things;
  assert.equal(far.to, undefined);
  const { through_wall: [row], warning } = withThroughWall({ ok: true, through_wall: [{ ...far, id: id(9) }] });
  assert.equal(row.fix, `${commandPrefix()} god move ${id(9)} --inside ${id(4)}`);
  assert.match(warning, /into a wall of the room it is in: `[^`]* god move .* --inside .*` finds it a free spot in the room$/);
});

test('#11583: one that stands outside its room is told by the room\'s own outline, whatever its shape', () => {
  assert.deepEqual(read([place([1, 0, -4.4])]).things, [{ name: 7, metres: 1.5, room: id(4), outside: true }]);
  assert.deepEqual(read([place([0, 0, 3.4], { kind: 'eden:rug@1' })]).things, [{ name: 7, metres: 0.5, room: id(4), outside: true }], 'through its doorway');
  assert.match(withThroughWall({ ok: true, through_wall: [{ id: id(9), metres: 1.5, room: id(4), outside: true }] }).warning, /^it stands 1\.50 m outside the room it is in: `.* --inside .*` finds it a free spot in the room$/);
  assert.deepEqual(read([place([0, 0, 3.1], { kind: 'eden:rug@1' })]).things, [], 'on its threshold');
});

test('#11583: nothing is said where it is clear, or not known for sure', () => {
  const quiet = (o, more) => assert.deepEqual(read([o], more).things, []);
  quiet(place([0.2, 0, 0]));                                    // through a post, no wall
  quiet(place([1, 0, -2.62]));                                  // 3 cm: as a shelf or a picture is hung
  quiet(place([0, 0, 2.9]));                                    // in the doorway, under its lintel
  quiet(place([1, 2.79, -2.9]));                                // over the wall's top but for a centimetre
  quiet(place([1, 0, -2.9], { kind: 'eden:rug@1' }));           // without solids
  quiet(place([1, 0, -2.9], { kind: 'mine:unknown@1' }));       // of a kind nobody here holds
  quiet(place([1, 0, -2.9], { slot: 3 }));                      // where its host has a place for it
  quiet(place([1, 0, -2.9], { in: id(6) }));                    // on what hangs in a slot itself
  quiet(place([1, 0, -2.9], { in: 3 }));                        // in something the same batch makes
  quiet(place([1, 0, -2.9], { orientation: [Q / 2, Q / 2, Q / 2, Q / 2] })); // lying on its side
  quiet(place([1, 0, -2.9], { in: id(2) }));                    // in the house and in no room of it
  quiet(place([1, 0, -2.9], { kind: 'eden:door@1' }), {});
  quiet(place([1, 0, -2.9]), { [id(2)]: { ...house, fields: {} } }); // a house without walls
});

test('#11583: many are named up to a bound and counted past it; the first fix is said', () => {
  const { things, more } = read(Array.from({ length: 20 }, (_, k) => place([1, 0, -2.9], { name: k + 1 })));
  assert.deepEqual([things.length, more], [16, 4]);
  const said = withThroughWall({ ok: true, warning: 'it was so', through_wall: things.map((t, k) => ({ ...t, id: id(50 + k) })), through_wall_more: more }, 'ada');
  assert.match(said.warning, /^it was so\. 20 things are in a wall of the room they are in, or outside it; the first reaches 0\.30 m into a wall of the room it is in: `[^`]* god move .*-50 --at 1,0,-2\.59 --creator ada` puts it just clear of the wall, and each has its own fix \(4 more are not named\)$/);
  assert.equal(said.through_wall[0].name, undefined);
  assert.match(withThroughWall({ ok: true, through_wall: [things[0]] }).warning, /^it reaches 0\.30 m into a wall of the room it is in: --at 1,0,-2\.59 is just clear of the wall$/, 'a check placed nothing');
  assert.deepEqual(withThroughWall({ ok: true }), { ok: true });
});
