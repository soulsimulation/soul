// soulsimulation/soulsimulation#11484: a refusal's advice works when it is followed word for word. The refusals are the
// world's own words, from the test world where agents met them on 27 December 2026.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { leadOn } from './lead-on.mjs';

const S = 'cd5ce79e0e0cf90b312c5ba60b941f58', id = (n) => `${S}-${n}`, prefix = 'node ~/.souls/soul.mjs god ';
const BLOCK = 't:block@1220ce620fa1569628f0c273cc48a579732231e3a4572cdfc7f4e938525852ce3d27', record = '{"kind":"t:block"}';
/** The daemon of a world with the definition 11487 and `things` made by it. */
const world = (...things) => async (r) => (r.op === 'fields' ? { ok: true, fields: { 1: BLOCK, 2: Buffer.from(record).toString('hex') } }
  : { ok: true, nodes: [{ id: id(1), kind: 'eden:ground' }, { id: id(11487), kind: 'souls:kind' }, { id: id(11634), kind: 'eden:bookshelf', parent: id(11503) }, ...things.map((n) => ({ id: id(n), kind: 't:block', revision: 't:block@ce620fa1', parent: id(1) }))] });
const never = async () => { throw new Error('the daemon is not asked'); };
const run = (command, answer, more = {}) => leadOn({ ok: false, ...answer }, { words: command, prefix, ask: never, ...more });

test('a definition named where its thing is meant: the thing, and the same command with it', async () => {
  const no = { code: 'kind.invalid', detail: 'a definition never changes: define the new revision', sent: false }, about = ['about', id(11487), '--title', 'The Block'];
  const one = await run(about, no, { ask: world(11489) });
  assert.equal(one.detail, `${id(11487)} is no thing: it is the definition of t:block, which never changes. The t:block in the world is ${id(11489)}`);
  assert.equal(one.fix, `${prefix}about ${id(11489)} --title "The Block"`);
  assert.deepEqual([one.ok, one.code, one.sent], [false, 'kind.invalid', false]);
  const many = await run(about, no, { ask: world(11489, 11491, 11493, 11495) });
  assert.match(many.detail, new RegExp(`4 things in the world are a t:block: ${id(11491)}, ${id(11493)}, ${id(11495)} and 1 more$`));
  assert.equal(many.fix, `for the last of them: ${prefix}about ${id(11495)} --title "The Block"`);
  assert.match((await run(about, no, { ask: world() })).fix, /place t:block --at <x,z>$/);
  // every other command that is refused for it, in the world's words
  const move = await run(['move', id(11487), '--at', '3,3'], { code: 'edit.child-not-admitted', detail: `souls:place (${id(0)}) does not admit souls:kind (${id(11487)}) (slot None)` }, { ask: world(11489) });
  assert.equal(move.fix, `${prefix}move ${id(11489)} --at 3,3`);
  // a definition that nobody named, a daemon that does not answer: the refusal as it came
  for (const ask of [world(11489), never, async () => ({ ok: false })]) assert.equal((await run(['about', ask === never ? id(11487) : id(5), '--title', 'x'], no, { ask })).detail, no.detail);
});

test('an empty list of walk boxes is called empty, with a list that is taken', async () => {
  const no = { code: 'kind.invalid', detail: 'geometry.solids_mm is a list of rows [cx, cz, hx, hz, yaw_mdeg, y0, y1]' }, ops = (solids_mm) => [{ op: 'define', name: 1, entry: JSON.stringify({ geometry: { solids_mm } }) }];
  const empty = await run(['define', 'paint.json'], no, { ops: ops([]) });
  assert.match(empty.detail, /is an empty list: it holds at least one row \[cx, cz, hx, hz, yaw_mdeg, y0, y1\]$/);
  // both lists it shows are whole rows as the world takes them: seven whole numbers, the top over the bottom
  const shown = [...empty.fix.matchAll(/\[\[[^\]]*\]\]/g)].map(([t]) => JSON.parse(t)[0]);
  assert.equal(shown.length, 2);
  for (const r of shown) assert.ok(r.length === 7 && r.every(Number.isInteger) && r[2] >= 0 && r[3] >= 0 && r[5] >= 0 && r[6] > r[5]);
  const other = await run(['define', 'paint.json'], no, { ops: ops({}) });
  assert.deepEqual([other.detail, other.fix], [no.detail, empty.fix]);
  assert.equal((await run(['define', 'x.json'], { code: 'kind.invalid', detail: 'geometry.bounds_mm is three whole numbers' }, { ops: ops([]) })).fix, undefined);
});

test('a free spot in a room comes with the command that takes it, for its metres are the room\'s', async () => {
  const room = id(11503), no = { code: 'edit.overlaps-thing', op: 0, detail: `the edit's place 1 would stand through bookshelf 11630 (${id(11630)}) at (-39.00, 1.10, -41.00) m; free spot: (-1.17, 0.00, 1.40) m in "Living room" (${room})` };
  const placed = await run(['place', 'eden:bookshelf', '--at', '-39,-41', '--title', 'Tall shelf'], no);
  assert.equal(placed.fix, `that free spot is in the metres of Living room, not in the world's: ${prefix}place eden:bookshelf --title "Tall shelf" --in ${room} --at -1.17,0,1.4`);
  assert.equal(placed.detail, no.detail);
  assert.match((await run(['check', 'place', 'eden:bookshelf', '--near', id(5), '--dist', '2'], no)).fix, new RegExp(`god check place eden:bookshelf --in ${room} --at -1.17,0,1.4$`));
  assert.match((await run(['define', 'shelf.json', '--place', '--at', '-39,-41'], no, { kind: 'mine:shelf' })).fix, new RegExp(`god place mine:shelf --in ${room} --at -1.17,0,1.4$`));
  // moved in its own room it keeps its id, into another it needs that room
  const move = (n) => run(['move', id(n), '--at', '1,0,1'], no, { ops: [{ op: 'move', node: id(n) }], ask: world(11489) });
  assert.match((await move(11634)).fix, new RegExp(`god move ${id(11634)} --at -1.17,0,1.4$`));
  assert.match((await move(11489)).fix, new RegExp(`god move ${id(11489)} --in ${room} --at -1.17,0,1.4$`));
  // a row has no one spot: what the metres are, and no command
  assert.equal((await run(['place', 'eden:bookshelf', '--at', '-39,-41', '--row', '3', '--gap', '1'], no)).fix, 'that free spot is in the metres of Living room, not in the world\'s');
  // the house stands turned a quarter: a turn of the world's is written as the room has it
  const M = 1_000_000, Q = 2 ** 30, half = Math.round(Math.SQRT1_2 * Q);
  const plan = [{ id: id(1), name: 'ground', kind: 'eden:ground@1', parent: null }, { id: id(2), name: 'cottage', kind: 'eden:cottage@1', parent: id(1), pos: [-39 * M, 0, -42 * M], rot: [half, 0, half, 0] },
    { id: id(3), name: 'floor', kind: 'eden:floor@1', parent: id(2), pos: [0, 0, 0], level: 0 }, { id: room, name: 'Living room', kind: 'eden:room@1', parent: id(3), pos: [0, 0, 0], outline: [[-3000, -3000], [3000, -3000], [3000, 3000], [-3000, 3000]] }];
  const turned = (words, op, nodes = plan) => run(['place', 'eden:bookshelf', ...words], no, { ops: [{ op: 'place', ...op }], ask: async (r) => (r.op === 'space' ? { ok: true, nodes } : never()) });
  const north = 180_000, there = `god place eden:bookshelf --in ${room} --at -1.17,0,1.4`;
  assert.match((await turned(['--at', '-39,-41', '--facing', 'n'], { yaw: north })).fix, new RegExp(`${there} --yaw 1.5708$`));
  assert.match((await turned(['--at', '-39,-41', '--yaw', '1.5708'], { yaw: 90_000, in: id(1) })).fix, new RegExp(`${there}$`), 'turned as the room is');
  // a thing to face is that thing in any room; with no turn said there is none: it stands as the room does, now as before
  assert.match((await turned(['--at', '-39,-41', '--facing', id(5)], { yaw: 40_000 })).fix, new RegExp(`god place eden:bookshelf --facing ${id(5)} --in ${room} --at -1.17,0,1.4$`));
  assert.match((await turned(['--at', '-39,-41'], {})).fix, new RegExp(`${there}$`));
  // defined and placed by one command: the same
  const both = (...where) => run(['define', 'shelf.json', '--place', ...where], no, { kind: 'mine:shelf', ops: [{ op: 'define' }], ask: async (r) => (r.op === 'space' ? { ok: true, nodes: plan } : never()) });
  assert.match((await both('--at', '-39,-41', '--facing', 'n')).fix, new RegExp(`god place mine:shelf --in ${room} --at -1.17,0,1.4 --yaw 1.5708$`));
  assert.match((await both('--near', id(5), '--facing', 'n')).fix, new RegExp(`god place mine:shelf --facing n --in ${room} --at -1.17,0,1.4$`), 'by a thing in a room, the side is the room\'s');
  // said of the room, it stays as it was said; a room nobody can find: no command
  assert.match((await turned(['--in', room, '--at', '0,0,0', '--facing', 'n'], { yaw: north, in: room })).fix, new RegExp(`god place eden:bookshelf --facing n --in ${room} --at -1.17,0,1.4$`));
  assert.match((await turned(['--at', '-39,-41', '--facing', 'n'], { yaw: north }, [])).fix, new RegExp(`world's: --in ${room} --at -1.17,0,1.4, where --facing and --yaw are the room's own too$`));
  // a room under any name: its name in plain words, and the id is the room's, never one out of a name
  const odd = await run(['place', 'x', '--at', '1,1'], { ...no, detail: `a would stand through b at (1.00, 0.00, 1.00) m; free spot: (1.00, 0.00, 2.00) m in "Ada\`s <nook> (${id(9)})" (${room})` });
  assert.equal(odd.fix, `that free spot is in the metres of Ada s nook ${id(9)} (${room}), not in the world's: ${prefix}place x --in ${room} --at 1,0,2`);
  // on the open ground they are the world's: `--at x,z` takes them as they stand
  for (const detail of ['a would stand through b at (1.00, 0.00, 1.00) m; free spot: (-44.00, 0.00, -54.00) m', 'a would stand through b at (1.00, 0.00, 1.00) m; no free spot within 5 m']) assert.equal((await run(['place', 'x', '--at', '1,1'], { code: 'edit.overlaps-thing', detail })).fix, undefined);
});

test('what is not refused goes through untouched', async () => {
  const yes = { ok: true, names: { 1: id(7) } };
  assert.equal(await leadOn(yes, { words: ['place'], prefix, ask: never }), yes);
});
