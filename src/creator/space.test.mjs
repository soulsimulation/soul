// A creator's where, clear and free (#3699 follow-on), read from the page's drawn world, and (#5006 finding 5) from the
// creator's copy with no browser, as `look` in words is. The browser is a stand-in here: its page runs `gatherSpace`
// against a small drawn world in this process.
import { pairedHome } from '../../test/paired-home.mjs';
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { ASK, PIN, setupCommand } from '../shoot/setup.mjs';
import { blocking, clearOf, copySpace, freeOf, freeSpots, gatherSpace, givesLight, inside, overlap, parseLook, parseSpace, PROBE_MM, relationSpots, runLook, runSpace, whereOf } from './space.mjs';

// The plaza (an area, 40 m square around 0,0); a house's room from x 10 to 20, z -5 to 5; a 2 x 1 m bench at 0,-3;
// a lamp with no solids at 4,0; a Soul at 1,1.
function drawn() {
  const frame = (x, y, z) => ({ elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1] });
  const nodes = new Map([
    ['s.0', { id: 's.0', kind: 'eden:ground@x', parent: null, at: null }],
    ['s.1', { id: 's.1', kind: 'eden:place@x', parent: 's.0', at: null, outline: [[-20000, -20000], [20000, -20000], [20000, 20000], [-20000, 20000]] }],
    ['s.2', { id: 's.2', kind: 'eden:room@x', parent: 's.0', at: null, outline: [[10000, -5000], [20000, -5000], [20000, 5000], [10000, 5000]] }],
    ['s.3', { id: 's.3', kind: 'eden:bench@x', parent: 's.1', at: null, solids: [[0, 0, 1000, 500, 0, 0, 450]] }],
    ['s.4', { id: 's.4', kind: 'eden:lamp@x', parent: 's.1', at: null }],
    ['s.5', { id: 's.5', kind: 'souls:body@x', parent: 's.1', at: 1 }],
  ]);
  const pos = { 's.3': [0, 0, -3], 's.4': [4, 0, 0], 's.5': [1, 0, 1] };
  const names = { 's.1': 'plaza', 's.2': 'house room', 's.3': 'bench 3', 's.4': 'lamp 4', 's.5': 'Bea' };
  const roles = { 's.1': 'place', 's.2': 'place', 's.5': 'soul' };
  const spot = (id) => ({ id, name: names[id], role: roles[id] ?? 'thing' });
  globalThis.v2 = {
    world: { nodes, tracks: new Map(), frame: (id) => frame(...(pos[id] ?? [0, 0, 0])) },
    director: { t: 5 },
    capture: {
      where: () => [...nodes.keys()].filter((id) => names[id]).map(spot),
      aim: (asked) => { const id = [...nodes.keys()].find((k) => k === asked || names[k] === asked); return id ? { spot: spot(id), aim: null } : null; },
    },
  };
  const page = { evaluate: async (f, arg) => f(arg), goto: async () => {}, waitForFunction: async () => {} };
  return { chromium: { launchPersistentContext: async () => ({ pages: () => [page], clearCookies: async () => {}, close: async () => {} }) } };
}

globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };

test('the arguments, as today\'s', () => {
  assert.deepEqual(parseSpace('where', ['3,-4']), { verb: 'where', at: '3,-4', page: null });
  assert.deepEqual(parseSpace('clear', ['plaza', '--size', '10x8']).size, [10, 8]);
  assert.deepEqual(parseSpace('free', ['10x8', '--near', 'plaza']), { verb: 'free', at: 'plaza', size: [10, 8], page: null });
  for (const [v, a] of [['where', []], ['clear', ['1,1']], ['clear', ['1,1', '--size', '10']], ['free', ['plaza']], ['reach', ['a', 'b']]]) {
    assert.throws(() => parseSpace(v, a), { code: 'usage' }, `${v} ${a.join(' ')}`);
  }
});

test('plan geometry', () => {
  const sq = [[0, 0], [2, 0], [2, 2], [0, 2]];
  assert.ok(inside(sq, [1, 1]) && !inside(sq, [3, 1]));
  assert.ok(overlap(sq, [[1, 1], [3, 1], [3, 3], [1, 3]]), 'corners inside');
  assert.ok(overlap(sq, [[-1, 0.5], [3, 0.5], [3, 1.5], [-1, 1.5]]), 'edges cross, no corner inside');
  assert.ok(!overlap(sq, [[3, 0], [4, 0], [4, 1], [3, 1]]));
});

test('where: the room and areas holding the point, and the nearest things', () => {
  drawn();
  const at = whereOf(gatherSpace(['15,0', 80]));
  assert.deepEqual(at.room, { id: 's-2', name: 'house room' });
  assert.deepEqual(at.areas.map((a) => a.name), ['plaza']);
  assert.deepEqual(at.nearest.map((n) => n.name), ['lamp 4', 'Bea', 'bench 3']);
  assert.equal(at.nearest[1].soul, true);
  const bench = whereOf(gatherSpace(['bench 3', 80]));
  assert.deepEqual([bench.at, bench.of.id, bench.room, bench.nearest[0].name], [[0, -3], 's-3', null, 'Bea'], 'not itself');
  assert.equal(gatherSpace(['nowhere', 80]).code, 'nothing-by-that-name');
});

test('clear: a footprint over a bench, a lamp or a room is not; open plaza is', () => {
  drawn();
  const g = (at) => gatherSpace([at, 80]);
  assert.deepEqual(clearOf(g('0,-3'), [1, 1]).blocked_by.map((b) => b.name), ['bench 3']);
  assert.deepEqual(clearOf(g('4,0'), [0.4, 0.4]).blocked_by.map((b) => b.name), ['lamp 4'], 'a thing with no solids is a small disc');
  assert.deepEqual(clearOf(g('9,0'), [4, 2]).blocked_by, [{ id: 's-2', name: 'house room', room: true }]);
  assert.equal(clearOf(g('-8,8'), [6, 6]).clear, true);
  assert.equal(clearOf(g('1,1'), [1, 1]).clear, true, 'a Soul stands on ground; it never fills it');
  assert.equal(blocking(g('bench 3'), [0, -3], [1, 1]).length, 0, 'the asked-about thing aside');
});

test('free: the nearest free footprint outward from the point', () => {
  drawn();
  const f = freeOf(gatherSpace(['0,-3', 140]), [2, 2]);
  assert.equal(f.distance, 2);
  assert.equal(clearOf({ ...gatherSpace(['0,-3', 140]), point: f.at }, [2, 2]).clear, true);
  const none = freeOf(gatherSpace(['15,0', 140]), [30, 30], 3);
  assert.deepEqual([none.at, none.within], [null, 3]);
});

test('free and clear test each footprint only against what its box meets, with the same answer as every fill (souls#6733)', () => {
  // A field of squares, turned squares and solid-less discs, two rooms, and one fill wider than the index keeps in cells.
  const sq = (x, z, h, a = 0) => [[-h, -h], [h, -h], [h, h], [-h, h]].map(([u, v]) => [x + u * Math.cos(a) - v * Math.sin(a), z + u * Math.sin(a) + v * Math.cos(a)]);
  const fills = [], rooms = [];
  for (let i = 0; i < 400; i++) {
    const x = ((i * 37) % 97) - 48, z = ((i * 61) % 89) - 44;
    fills.push(i % 5 === 0 ? { id: `d${i}`, name: `disc ${i}`, disc: [x + 0.3, z - 0.2] } : { id: `f${i}`, name: `fill ${i}`, poly: sq(x, z, 0.3 + (i % 7) * 0.2, i % 3) });
  }
  fills.push({ id: 'wall', name: 'long wall', poly: [[-200, 60], [200, 60], [200, 60.4], [-200, 60.4]] });
  rooms.push({ id: 'r1', name: 'hall', outline: sq(20, 20, 6) }, { id: 'r2', name: 'shed', outline: sq(-30, 10, 2.5, 0.4) });
  const input = { point: [0, 0], named: { id: 'f7' }, fills, rooms, areas: [], things: [] };
  // Every fill and room, in order, as before the index.
  const all = (p, [w, d]) => {
    const rect = [[p[0] - w / 2, p[1] - d / 2], [p[0] + w / 2, p[1] - d / 2], [p[0] + w / 2, p[1] + d / 2], [p[0] - w / 2, p[1] + d / 2]], out = new Map();
    for (const f of fills) {
      if (f.id === 'f7') continue;
      const hit = f.poly ? overlap(rect, f.poly) : Math.hypot(Math.max(rect[0][0] - f.disc[0], 0, f.disc[0] - rect[2][0]), Math.max(rect[0][1] - f.disc[1], 0, f.disc[1] - rect[2][1])) < 0.5;
      if (hit) out.set(f.id, { id: f.id, name: f.name });
    }
    for (const r of rooms) if (overlap(rect, r.outline)) out.set(r.id, { id: r.id, name: r.name, room: true });
    return [...out.values()];
  };
  let blocked = 0;
  for (let x = -60; x <= 60; x += 3.5) for (let z = -60; z <= 64; z += 3.5) for (const sz of [[1, 1], [8, 8], [3, 12]]) {
    const b = blocking(input, [x, z], sz);
    assert.deepEqual(b, all([x, z], sz), `at ${x},${z} size ${sz}`);
    blocked += b.length > 0;
  }
  assert.ok(blocked > 100, 'the field blocks');
  const free = freeOf(input, [8, 8]);
  assert.ok(free.at, 'a free 8 x 8');
  assert.deepEqual(all(free.at, [8, 8]), [], 'free by every fill');
  const spots = [...freeSpots(input, [8, 8], 30)].map((x) => x.p.join()), at = [];
  for (let x = -30; x <= 30; x++) for (let z = -30; z <= 30; z++) if (Math.hypot(x, z) <= 30 && !all([x, z], [8, 8]).length) at.push([x, z].join());
  assert.deepEqual([...spots].sort(), at.sort(), 'every free spot, and no other');
});

test('read through the page, answered as JSON', async () => {
  const pw = drawn(), home = mkdtempSync(join(tmpdir(), 'space-'));
  const a = await runSpace('clear', ['0,-3', '--size', '1x1', '--page', 'https://soul.example/v2/'], { home, pw });
  assert.deepEqual([a.ok, a.clear, a.t], [true, false, 5]);
  const w = await runSpace('where', ['lamp 4', '--page', 'https://soul.example/v2/'], { home, pw });
  assert.deepEqual(w.areas.map((x) => x.name), ['plaza']);
  await assert.rejects(runSpace('where', ['nowhere', '--page', 'https://soul.example/v2/'], { home, pw }), { code: 'nothing-by-that-name' });
  await assert.rejects(runSpace('where', ['1,1', '--page', 'https://soul.example/v2/'], { home, pw: null }), { code: 'no-browser' });
});

// #5006 finding 5: the same reads from the creator's copy (the daemon's `space` answer), with no browser.
const Q = 2 ** 30, YAW90 = [Math.round(Math.cos(Math.PI / 4) * Q), 0, Math.round(Math.sin(Math.PI / 4) * Q), 0];
const um = (x, y, z) => [x * 1e6, y * 1e6, z * 1e6];
/** drawn()'s world as the copy holds it, and a cottage turned a quarter at 100,0: a room, a table, a cup in its slot. */
function copied() {
  return [
    { id: 'w-0', name: 'the world', kind: 'souls:place@x', parent: null },
    { id: 'k-0', name: 'kind 0', kind: 'souls:kind@x', parent: 'w-0' },
    { id: 's-0', name: 'ground 0', kind: 'eden:ground@x', parent: 'w-0' },
    { id: 's-1', name: 'plaza', kind: 'eden:place@x', parent: 's-0', outline: [[-20000, -20000], [20000, -20000], [20000, 20000], [-20000, 20000]], aliases: ['the square'] },
    { id: 's-2', name: 'house room', kind: 'eden:room@x', parent: 's-0', outline: [[10000, -5000], [20000, -5000], [20000, 5000], [10000, 5000]] },
    { id: 's-3', name: 'bench 3', kind: 'eden:bench@x', parent: 's-1', pos: um(0, 0, -3), solids: [[0, 0, 1000, 500, 0, 0, 450]] },
    { id: 's-4', name: 'lamp 4', kind: 'eden:lamp@x', parent: 's-1', pos: um(4, 0, 0) },
    { id: 's-5', name: 'Bea', kind: 'souls:body@x', parent: 's-1', pos: um(1, 0, 1), soul: 'ab-1' },
    { id: 's-6', name: 'footpath 6', kind: 'eden:footpath@x', parent: 's-0', line: [[0, 0], [5000, 0]] },
    { id: 'b-1', name: 'cottage 1', kind: 'eden:cottage@x', parent: 's-0', pos: um(100, 0, 0), rot: YAW90, solids: [[2000, 1000, 2100, 1100, 0, 0, 3000]] },
    { id: 'b-2', name: 'floor 2', kind: 'eden:floor@x', parent: 'b-1' },
    { id: 'b-3', name: 'kitchen', kind: 'eden:room@x', parent: 'b-2', outline: [[0, 0], [4000, 0], [4000, 2000], [0, 2000]] },
    { id: 'b-4', name: 'table 4', kind: 'eden:table@x', parent: 'b-3', pos: um(1, 0, 1), slots: [[1, 500, 0, 0, 90000, 1]], solids: [[0, 0, 500, 250, 0, 0, 700]] },
    { id: 'b-5', name: 'cup 5', kind: 'eden:cup@x', parent: 'b-4', slot: 1 },
  ];
}
const asking = (nodes = copied()) => { const asked = []; const ask = async (r) => { asked.push(r.op); return r.op === 'space' ? { ok: true, nodes, at: 42 } : { ok: false, code: 'unknown-op' }; }; return { ask, asked }; };

test('the copy gives the page\'s answers for the same world', () => {
  const s = copySpace(copied()), g = (at, reach = 80) => s.gather(at, reach);
  const at = whereOf(g('15,0'));
  assert.deepEqual(at.room, { id: 's-2', name: 'house room' });
  assert.deepEqual(at.areas.map((a) => a.name), ['plaza']);
  assert.deepEqual(at.nearest.map((n) => n.name), ['lamp 4', 'Bea', 'bench 3'], 'no world, ground, kind, area or footpath among things');
  assert.equal(at.nearest[1].soul, true);
  assert.deepEqual(clearOf(g('0,-3'), [1, 1]).blocked_by.map((b) => b.name), ['bench 3']);
  assert.deepEqual(clearOf(g('4,0'), [0.4, 0.4]).blocked_by.map((b) => b.name), ['lamp 4']);
  assert.deepEqual(clearOf(g('9,0'), [4, 2]).blocked_by, [{ id: 's-2', name: 'house room', room: true }]);
  assert.equal(clearOf(g('2.5,0.5'), [1, 0.4]).clear, true, 'a footpath and a Soul never fill ground');
  const f = freeOf(g('0,-3', 140), [2, 2]);
  assert.equal(f.distance, 2);
  assert.equal(clearOf({ ...g('0,-3', 140), point: f.at }, [2, 2]).clear, true);
});

test('of rooms over each other, `where` names the one on the storey the thing or the Soul is on; at a point the lowest', () => {
  const box = [[0, 0], [4000, 0], [4000, 2000], [0, 2000]], up = [
    { id: 'h-1', name: 'house 1', kind: 'eden:townhouse@x', parent: 's-0', pos: um(50, 0, 50) },
    // the upper storey first: the order they were made in says nothing
    { id: 'h-2', name: 'floor 2', kind: 'eden:floor@x', parent: 'h-1', pos: um(0, 2.8, 0) }, { id: 'h-3', name: 'Landing', kind: 'eden:room@x', parent: 'h-2', outline: box },
    { id: 'h-4', name: 'floor 4', kind: 'eden:floor@x', parent: 'h-1' }, { id: 'h-5', name: 'Hall', kind: 'eden:room@x', parent: 'h-4', outline: box },
    { id: 'h-6', name: 'Ada', kind: 'souls:body@x', parent: 'h-5', pos: um(1, 0, 1), soul: 'ab-2' }, { id: 'h-7', name: 'Cy', kind: 'souls:body@x', parent: 'h-2', pos: um(1, 0, 1), soul: 'ab-3' },
  ], s = copySpace([...copied(), ...up]), room = (who) => whereOf(s.gather(who, 80)).room?.name;
  assert.deepEqual(['Ada', 'Cy', '51,51', '60,60'].map(room), ['Hall', 'Landing', 'Hall', undefined]);
});

test('frames compose as the engine\'s: a turned building, its room\'s own outline, a cup in a turned slot', () => {
  const s = copySpace(copied()), g = (at) => s.gather(at, 80);
  assert.deepEqual(whereOf(g('101,-2')).room, { id: 'b-3', name: 'kitchen' }, 'the room is x 100..102, z -4..0 once turned');
  assert.equal(whereOf(g('103,1')).room, null);
  assert.deepEqual(whereOf(g('cup 5')).at, [101, -1.5], 'table at 101,-1; its slot 0.5 m along its x, turned to -z');
  assert.deepEqual(whereOf(g('table 4')).nearest[0], { id: 'b-5', name: 'cup 5', distance: 0.5 });
  // The table is 1 x 0.5 m in its own frame: turned, 0.5 m across x and 1 m along z.
  assert.deepEqual(clearOf(g('101.4,-1'), [0.2, 0.2]).blocked_by.map((b) => b.name).sort(), ['cottage 1', 'kitchen']);
  assert.deepEqual(clearOf(g('101,-0.6'), [0.1, 0.1]).blocked_by.map((b) => b.name).sort(), ['cottage 1', 'kitchen', 'table 4']);
});

test('a name is an id, a name or an alias in any case, or the one name holding the words; several are refused', () => {
  const s = copySpace([...copied(), { id: 's-7', name: 'bench 7', kind: 'eden:bench@x', parent: 's-1', pos: um(-6, 0, 0) }]);
  assert.equal(s.gather('s.3', 80).named.id, 's-3');
  assert.equal(s.gather('KITCHEN', 80).named.id, 'b-3');
  assert.deepEqual(s.gather('the square', 80).point, [0, 0], 'an area at its outline\'s middle');
  assert.equal(s.gather('cottage', 80).named.id, 'b-1');
  assert.equal(s.gather('nowhere', 80).code, 'nothing-by-that-name');
  assert.throws(() => s.gather('bench', 80), (e) => e.code === 'name-ambiguous' && e.choices.map((c) => c.id).join() === 's-3,s-7');
});

test('soulsimulation/soulsimulation#11544: a thing made larger or smaller covers what it is, its own solids never scaled twice', () => {
  for (const [size, half] of [[0.5, 0.5], [2, 2]]) {
    const s = copySpace([{ id: 'g-0', kind: 'eden:ground@1', parent: null }, { id: 'b-1', name: 'bench 1', kind: 'eden:bench@1', parent: 'g-0', pos: [0, 0, 0], scale: size * 1e6, solids: [[0, 0, half * 1000, half * 500, 0, 0, 450]] }]);
    assert.deepEqual(s.planOf('b-1').half, [half, half / 2]);
    const at = (x) => blocking(s.gather(`${x},0`, 20), [x, 0], [0.1, 0.1]).length;
    assert.deepEqual([at(half - 0.1), at(half + 0.2)], [1, 0], `size ${size}`);
  }
});

test('where, clear and free from the copy need no browser and no page', async () => {
  const home = mkdtempSync(join(tmpdir(), 'space-')), { ask, asked } = asking();
  const w = await runSpace('where', ['kitchen'], { home, ask, pw: null });
  assert.deepEqual([w.ok, w.from, w.version, w.of.id, w.room.id], [true, 'copy', 42, 'b-3', 'b-3']);
  const c = await runSpace('clear', ['-8,8', '--size', '6x6'], { home, ask, pw: null });
  assert.deepEqual([c.clear, c.blocked_by], [true, []]);
  const f = await runSpace('free', ['2x2', '--near', '0,-3'], { home, ask, pw: null });
  assert.equal(f.distance, 2);
  assert.equal(f.world, 'unasked', 'a daemon that cannot check an edit leaves the plan\'s spot, unasked');
  assert.deepEqual(asked, ['space', 'space', 'space', 'edit', 'space', 'fields'], 'the last two: the ground\'s heights and the arrival place, for its words');
  await assert.rejects(runSpace('where', ['nowhere'], { home, ask, pw: null }), { code: 'nothing-by-that-name' });
  await assert.rejects(runSpace('where', ['1,1'], { home, ask: async () => ({ ok: false, code: 'unknown-op' }), pw: null }), { code: 'unknown-op' }, 'an older daemon says so');
  // --page still reads the page drawn here
  await assert.rejects(runSpace('where', ['1,1', '--page', 'https://soul.example/v2/'], { home, ask, pw: null }), { code: 'no-browser' });
});

test('look with no picture answers in words from the copy: what, where, what is in it, what is around', async () => {
  const { home } = await pairedHome({ world: 'local', creator: true }), { ask } = asking();
  const l = await runLook(['cottage 1'], { home, ask, pw: null, cwd: home });
  assert.deepEqual([l.ok, l.picture, l.name], [true, null, 'cottage 1']);
  assert.match(l.why, /^no-browser: /);
  assert.deepEqual(l.words.of, { id: 'b-1', name: 'cottage 1', kind: 'eden:cottage' });
  assert.deepEqual(l.words.at, [100, 0]);
  assert.deepEqual(l.words.holds.shown.map((h) => [h.name, h.in ?? null]), [['table 4', 'kitchen'], ['cup 5', 'table 4'], ['kitchen', 'floor 2']]);
  assert.deepEqual(l.words.holds.shown[0].at, [101, -1]);
  assert.deepEqual(l.words.nearest.map((n) => n.name).slice(0, 2), ['table 4', 'cup 5']);
  // A page that draws nothing (the world's own page has no capture) answers the same way.
  const pw = drawn();
  const blank = { chromium: { launchPersistentContext: async () => ({ pages: () => [{ evaluate: async () => true, goto: async () => {}, waitForFunction: async () => { throw new Error('timeout'); } }], clearCookies: async () => {}, close: async () => {} }) } };
  const b = await runLook(['kitchen'], { home, ask, pw: blank, cwd: home });
  assert.match(b.why, /^page-not-drawing: /);
  assert.deepEqual([b.words.of.id, b.words.room.id], ['b-3', 'b-3']);
  const down = { chromium: { launchPersistentContext: async () => ({ pages: () => [{ evaluate: async () => true, goto: async () => { throw new Error('net::ERR_CONNECTION_REFUSED at http://127.0.0.1/'); } }], clearCookies: async () => {}, close: async () => {} }) } };
  assert.match((await runLook(['kitchen'], { home, ask, pw: down, cwd: home })).why, /^page-not-reachable: the page did not load: net::ERR_CONNECTION_REFUSED/);
  // A place given as x,z, with no name: where it is and what is around.
  const p = await runLook(['0,-2'], { home, ask, pw: null, cwd: home });
  assert.deepEqual([p.words.of, p.words.nearest[0].name], [undefined, 'bench 3']);
  // With no creator here it is today's shoot: no browser gives its note, a page that draws nothing its refusal.
  assert.match((await runLook(['kitchen'], { home, pw: null, cwd: home })).note, /no Soul/);
  await assert.rejects(runLook(['kitchen'], { home, pw: blank, cwd: home }), { code: 'page-not-drawing' });
  assert.ok(pw, 'drawn() stand-in left as it was');
});

test('look x,z: a picture of the ground there, from a corner nothing stands before; a name nothing has is refused before a page is opened', async () => {
  const home = mkdtempSync(join(tmpdir(), 'look-spot-')), { ask } = asking(), put = [], was = [globalThis.v2, globalThis.__soulsEntity, globalThis.innerWidth, globalThis.innerHeight];
  let opened = 0;
  class P { constructor(x = 0, y = 0, z = 0) { Object.assign(this, { x, y, z }); } applyMatrix4() { return this; } }
  // a wall 40 m high stands south east of the spot
  const still = { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], clone: () => still, invert: () => still }, at = [[-92, 0, 42], [-108, 0, 58], [-108, 40, 58], [-92, 0, 42], [-108, 40, 58], [-92, 40, 42]];
  const mesh = { isMesh: true, name: '', matrixWorld: still, geometry: { attributes: { position: { count: 6, getX: (i) => at[i][0], getY: (i) => at[i][1], getZ: (i) => at[i][2] } }, boundingBox: { min: { x: -108, y: 0, z: 42 }, max: { x: -92, y: 40, z: 58 } } } };
  const wall = { t0: 0, dur: 0, obj: { matrixWorld: { elements: [...Array(12).fill(0), -100, 0, 50, 1] }, traverse: (f) => f(mesh) } };
  Object.assign(globalThis, { innerWidth: 1280, innerHeight: 720, v2: { capture: { ready: () => true }, director: { t: 7 }, world: { nodes: new Map() } },
    __soulsEntity: { layer: { groundAt: (x, z) => (x === -112 && z === 38 ? 3 : null), drawn: new Map([['w', wall]]) }, camera: { position: new P(), updateMatrixWorld: () => {} }, shotCamera: (eye, at) => { put.push([eye, at]); return { eye, at }; } } });
  const page = { goto: async () => {}, screenshot: async () => Buffer.alloc(9), waitForFunction: async () => ({ jsonValue: async () => 'capture' }), evaluate: async (fn, args) => (String(fn).includes('webgl2') ? true : args ? fn(args) : String(fn).includes('director') ? 7 : null) };
  const pw = { chromium: { launchPersistentContext: async () => (opened++, { pages: () => [page], clearCookies: async () => {}, close: async () => {} }) } };
  const env = { SOULS_PAGE: 'https://soul.example/w/local' }, how = { home, ask, pw, env, cwd: home };
  try {
    for (const spot of ['-112,38', ' -112, 38 ']) {
      const seen = await runLook([spot, '--out', 'lake.png'], how);
      assert.deepEqual([seen.ok, seen.picture, seen.at_m, seen.camera.mode, seen.camera.target[0], seen.camera.target[2], seen.sides.length], [true, join(home, 'lake.png'), [-112, 38], 'spot', -112, 38, 2]);
      const { eye } = seen.camera;
      assert.ok(eye[1] > 15 && !(eye[0] > -112 && eye[2] > 38), `from above, not from behind the wall: ${eye}`);
    }
    assert.equal(opened, 2);
    assert.deepEqual([parseLook(['1,-2,60', '--from', 'north']), parseLook(['1,2,9000']), parseLook(['--out', 'a.png'])].map((o) => [o.around, o.from, o.last, o.hour]), [[[1, -2, 60], 270, undefined, '12:00'], [[1, 2, 400], undefined, undefined, '12:00'], [undefined, undefined, true, '12:00']]);
    for (const bad of [['kitchen', '--from', 'up'], ['kitchen', '--from'], ['Ada', '--face', '--from', 'north'], ['--face']]) await assert.rejects(runLook(bad, how), { code: 'usage' });
    await assert.rejects(runLook([], { ...how, ask: null }), { code: 'made.nothing' });
    await assert.rejects(runLook(['0,0', '--face'], how), { code: 'usage' });
    // what the copy says no picture can come of: no page is opened for it, and the nearest name is given
    const before = Date.now(), knows = { ...how, ask: async (r) => (r.op === 'space' ? { ok: true, at: 42, origins: true, nodes: copied().map((n) => (n.id === 's-1' ? { ...n, origin: 'place_market' } : n)) } : { ok: false }) };
    await assert.rejects(runLook(['the old cottage'], how), (e) => e.code === 'nothing-by-that-name' && e.choices[0] === 'cottage 1' && /cottage 1/.test(e.message) && /x,z in metres/.test(e.message));
    await assert.rejects(runLook(['kitchin'], knows), (e) => e.code === 'nothing-by-that-name' && e.choices.join() === 'kitchen');
    await assert.rejects(runLook(['zzqq'], knows), (e) => e.code === 'nothing-by-that-name' && !e.choices && /called zzqq in the world\. A spot/.test(e.message));
    await assert.rejects(runLook(['bench 3', '--face'], how), (e) => e.code === 'face-is-a-souls');
    assert.ok(Date.now() - before < 1000);
    assert.equal(opened, 2, 'refused with no page opened');
    // what only the page can tell is left to it, and so is all when there is no copy to ask
    for (const [name, more] of [['market', knows], ['place_market', knows], ['body 5', knows], ['market'], ['bench 3', { ask: async () => ({ ok: false, code: 'unknown-op' }) }], ['no such thing', { ask: null }]]) await runLook([name], { ...how, ...more }).catch(() => {});
    assert.equal(opened, 8);
  } finally { [globalThis.v2, globalThis.__soulsEntity, globalThis.innerWidth, globalThis.innerHeight] = was; }
});

test('where no picture can be made, look with no name says in words what was just made, and the setup step; a spot with its width too', async () => {
  const home = mkdtempSync(join(tmpdir(), 'look-words-')), { ask: rest } = asking(); let rows = [{ id: 'b-1' }, { id: 'b-3', last: true }, { id: 'b-9', last: true, gone: true }], around = null;
  const how = { home, pw: null, cwd: home, env: { SOULS_PAGE: 'https://soul.example/w/local' }, ask: async (r) => (r.op === 'made' ? { ok: true, rows, made_at: Date.now(), sure: true, around } : rest(r)) };
  const l = await runLook([], how);
  assert.deepEqual([l.picture, l.words.of.id, /^no-browser: /.test(l.why), /look again/.test(l.next)], [null, 'b-3', true, true]);
  assert.deepEqual((await runLook(['0,-2,60'], how)).words.nearest[0].name, 'bench 3');
  rows = []; around = [0, -2, 50];
  assert.equal((await runLook([], how)).words.nearest[0].name, 'bench 3', 'shaped ground, by where it is');
  around = null;
  await assert.rejects(runLook([], how), { code: 'no-browser' });
});

test('a look is drawn by daylight unless another hour is asked for, says which, and says when what it shows gives light', async () => {
  const home = mkdtempSync(join(tmpdir(), 'look-day-')), { ask } = asking(), urls = [], was = globalThis.v2;
  let shown = { id: 's.1', name: 'kitchen', role: 'place' };
  globalThis.v2 = { capture: { ready: () => true, aim: () => shown && { spot: shown, aim: { eye: [1, 2, 3], target: [0, 0, 0] } }, why: (n) => (n === 'kitchen' ? 'kitchen is in the world, and the page cannot tell where' : null), where: () => [] }, director: { t: 7 }, world: { nodes: new Map() } };
  const page = { goto: async (u) => urls.push(new URL(u).searchParams.get('hour')), screenshot: async () => Buffer.alloc(9), waitForFunction: async () => ({ jsonValue: async () => 'capture' }), evaluate: async (fn, args) => (String(fn).includes('webgl2') ? true : args ? fn(args) : String(fn).includes('director') ? 7 : undefined) };
  const pw = { chromium: { launchPersistentContext: async () => ({ pages: () => [page], clearCookies: async () => {}, close: async () => {} }) } };
  const kinds = [], lit = async (names) => { kinds.push(...names); return names.filter((n) => /bench/.test(n)); }, how = { home, ask, pw, env: { SOULS_PAGE: 'https://soul.example/w/local' }, cwd: home, lit };
  try {
    const light = async (...args) => { const r = await runLook(['kitchen', '--out', 'k.png', ...args], how); return [urls.at(-1), r.light.hour, r.light.is]; };
    const [hour, said, is] = await light();
    assert.deepEqual([hour, said], ['12:00', '12:00']);
    assert.match(is, /^by daylight/);
    assert.deepEqual(await light('--now'), [null, 'now', 'the hour as it is in the world']);
    assert.deepEqual((await light('--hour', '21:00')).slice(0, 2), ['21:00', '21:00']);
    shown = { id: 's.3', name: 'bench 3', role: 'thing' };
    assert.match((await light())[2], /^by daylight; it gives light: add --now or --hour 21:00 to see it$/);
    assert.ok(kinds.length && kinds.every((k) => !k.includes('@')), 'asked for by the kind\'s plain name');
    // what a Soul sees keeps its hour, and so does a page given with an hour or a moment of its own
    for (const args of [['Ada', '--eyes'], ['x', '--page', 'https://soul.example/w/local?hour=19:00'], ['x', '--page', 'https://soul.example/w/local/#w=1&t=9']]) assert.equal(parseLook(args).hour, null, args.join(' '));
    for (const args of [['x', '--hour', '24:00'], ['x', '--hour'], ['x', '--now', '--hour', '21:00']]) assert.throws(() => parseLook(args), { code: 'usage' });
    assert.equal((await light('--page', 'https://soul.example/w/local?hour=19:00'))[1], 'the page\'s');
    shown = null; // the page has it, and cannot tell where it is
    await assert.rejects(runLook(['kitchen'], how), (e) => e.code === 'not-placed' && /the page cannot tell where: no picture of somewhere else/.test(e.message) && /look x,z/.test(e.message));
  } finally { globalThis.v2 = was; }
  assert.deepEqual([{ looks: { table: [{ part: 'light', do: 'glow' }] } }, { looks: { shape: { shapes: [{ kind: 'box' }, { kind: 'box', glow: 800 }] } } }, { looks: { shape: { shapes: [{ kind: 'box' }] } } }, {}, null].map(givesLight), [true, true, false, false, false]);
});

test('look --message: the view a message came with is drawn, and each thing selected is found in the picture', async () => {
  const home = mkdtempSync(join(tmpdir(), 'look-message-')), { ask: rest } = asking(), view = { from: [100, 8, 12], to: [100, 0, 0] }, evaluated = [];
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'https://soul.example/w/local' } } }));
  const abouts = { m_1: { selected: [{ id: 'b-1', at: '100,0' }, { id: 'b-9', gone: true, at: '9,9' }, { id: 'b-4', name: 'park' }], view }, m_2: { selected: [{ id: 'b-1' }] }, m_3: {}, m_5: { point: '70,70' }, m_6: { box: '70,70,4,4' } };
  const ask = async (r) => (r.op === 'about' ? { ok: true, id: r.id, about: abouts[r.id], middle: { 'b-1': 0.45, 'b-4': 0 } } : rest(r));
  const page = {
    goto: async () => {}, screenshot: async () => Buffer.alloc(9), waitForFunction: async () => ({ jsonValue: async () => 'capture' }),
    evaluate: async (fn, args) => { if (String(fn).includes('webgl2')) return true; if (args) { evaluated.push(args); return { eye: args[0], target: args[1], at: { 'b-1': [640, 360] } }; } return String(fn).includes('director') ? 7 : undefined; },
  };
  const pw = { chromium: { launchPersistentContext: async () => ({ pages: () => [page], clearCookies: async () => {}, close: async () => {} }) } };
  const seen = await runLook([], { home, ask, pw, cwd: home, message: 'm_1' });
  assert.deepEqual([seen.ok, seen.camera.mode, seen.camera.eye, seen.camera.target, seen.in_picture], [true, 'message', view.from, view.to, { 'b-1': [640, 360] }]);
  assert.deepEqual([seen.picture, seen.about], [join(home, 'shot-message-m_1.png'), abouts.m_1]);
  assert.deepEqual(evaluated.at(-1), [view.from, view.to, [['b-1', 0.45]]], 'what is gone, and an area, whose own spot is not where it lies, are not looked for');
  // no browser: the words are of the thing selected, and what the message was about is told all the same
  const words = await runLook([], { home, ask, pw: null, cwd: home, message: 'm_1' });
  assert.deepEqual([words.picture, words.words.of.id, words.about], [null, 'b-1', abouts.m_1]);
  // a computer too slow to give the picture: the words too, not the browser's own error
  const slow = { chromium: { launchPersistentContext: async () => ({ pages: () => [{ ...page, screenshot: async () => { throw new Error('page.screenshot: Timeout 30000ms exceeded.\nCall log:'); } }], clearCookies: async () => {}, close: async () => {} }) } };
  const late = await runLook([], { home, ask, pw: slow, cwd: home, message: 'm_1' });
  assert.deepEqual([late.picture, late.words.of.id, late.about], [null, 'b-1', abouts.m_1]);
  assert.match(JSON.stringify(late), /page-not-drawing: the page is there, and this computer did not get a picture/);
  await assert.rejects(runLook([], { home, ask, pw, cwd: home, message: 'm_2' }), (e) => e.code === 'look.no-view' && /look b-1 shows/.test(e.message));
  await assert.rejects(runLook([], { home, ask, pw, cwd: home, message: 'm_5' }), (e) => e.code === 'look.no-view' && /where 70,70 says/.test(e.message));
  await assert.rejects(runLook([], { home, ask, pw, cwd: home, message: 'm_6' }), (e) => e.code === 'look.no-view' && /the box they drew, 70,70,4,4/.test(e.message));
  await assert.rejects(runLook([], { home, ask, pw, cwd: home, message: 'm_3' }), (e) => e.code === 'look.no-view' && /ask your owner/.test(e.message));
  await assert.rejects(runLook([], { home, ask: async () => ({ ok: false, code: 'look.message-unknown', detail: 'no message' }), pw, cwd: home, message: 'm_4' }), { code: 'look.message-unknown' });
});

// souls#6931: the creator Start's picture on a fresh home. The first look has no browser driver: it answers in words, and
// its `next` names the one setup step. That step (`recordings setup --yes`, here from a stand-in registry whose driver
// draws a stand-in page and writes the file it is asked for) is done, and the same look then writes the picture.
const tgz = (entries) => {
  const blocks = [];
  for (const [name, body] of entries) {
    const data = Buffer.from(body), h = Buffer.alloc(512);
    h.write(name, 0, 100); h.write('0000644\0', 100); h.write('0000000\0', 108); h.write('0000000\0', 116);
    h.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124); h.write('00000000000\0', 136);
    h.write('        ', 148); h.write('0', 156); h.write('ustar\0', 257); h.write('00', 263);
    let sum = 0; for (const b of h) sum += b;
    h.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
    blocks.push(h, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
};
const DRAWING_DRIVER = `const { writeFileSync } = require('node:fs');
const page = {
  goto: async () => {}, waitForTimeout: async () => {},
  waitForFunction: async () => ({ jsonValue: async () => 'capture' }),
  screenshot: async (o) => { const b = Buffer.from('stand-in picture'); if (o && o.path) writeFileSync(o.path, b); return b; },
  evaluate: async (fn, args) => {
    const src = String(fn);
    if (src.includes('webgl2')) return true;
    if (src.includes('capture.aim')) return { spot: { id: 'b-1', name: args[0], role: 'thing' }, aim: { eye: [0, 5, 5], target: [0, 0, 0] } };
    if (src.includes('director')) return 42;
    return undefined;
  },
};
module.exports = { chromium: { launchPersistentContext: async () => ({ pages: () => [page], clearCookies: async () => {}, close: async () => {} }) } };
`;

test('#6931: on a fresh home, look names the one setup step; done, the same look writes the picture', async () => {
  // A computer with Chrome (a stand-in file where the driver looks on Windows) and no driver anywhere.
  const root = mkdtempSync(join(tmpdir(), 'look-setup-')), home = join(root, 'souls'), apps = join(root, 'apps');
  mkdirSync(join(apps, 'Google', 'Chrome', 'Application'), { recursive: true });
  writeFileSync(join(apps, 'Google', 'Chrome', 'Application', 'chrome.exe'), '');
  await pairedHome({ world: 'local', creator: true, home });
  const computer = { env: { LOCALAPPDATA: apps }, cwd: root, platform: 'win32', find: () => null };
  const { ask } = asking(), kept = process.env.SOULS_COMMAND;
  process.env.SOULS_COMMAND = 'node ~/.souls/soul.mjs';
  try {
    const first = await runLook(['cottage 1', '--out', 'first-build.png'], { home, ask, pw: null, cwd: root, setup: computer });
    assert.deepEqual([first.ok, first.picture], [true, null]);
    assert.match(first.why, /^no-browser: /);
    assert.equal(first.words.of.id, 'b-1', 'the words still come');
    assert.equal(first.next, `Ask your owner "${ASK}" On yes: node ~/.souls/soul.mjs recordings setup --yes. Then run this look again: it writes the picture.`);
    assert.equal(existsSync(join(root, 'first-build.png')), false);

    // The step it names, as the owner's yes runs it.
    const archive = tgz([['package/package.json', JSON.stringify({ name: 'playwright-core', version: '9.9.9', main: 'index.js' })], ['package/index.js', DRAWING_DRIVER]]);
    const pin = { ...PIN, version: '9.9.9', sha512: createHash('sha512').update(archive).digest('base64'), bytes: archive.length, url: 'https://registry.example/playwright-core.tgz' };
    const set = await setupCommand(home, ['--yes'], { ...computer, pin, get: async () => new Response(archive, { status: 200 }) });
    assert.deepEqual([set.ok, set.ready], [true, true], JSON.stringify(set));

    // by a browser of its own: the stand-in draws one picture and is no page to keep open (keeper.test.mjs has those)
    const again = await runLook(['cottage 1', '--out', 'first-build.png'], { home, ask, cwd: root, env: { SOULS_PICTURES: join(apps, 'souls-pictures'), SOULS_LOOK_KEPT: '0' }, setup: computer });
    assert.deepEqual([again.ok, again.picture, again.next], [true, join(root, 'first-build.png'), undefined]);
    assert.equal(readFileSync(join(root, 'first-build.png'), 'utf8'), 'stand-in picture');
  } finally {
    if (kept === undefined) delete process.env.SOULS_COMMAND; else process.env.SOULS_COMMAND = kept;
  }
});

// soulsimulation/soulsimulation#8271: the plan holds a picnic table's legs, not the box under its top, which the world
// counts (`edit.overlaps-thing`). So free asks the world about each spot, as a check-only edit, and gives the first it
// would take.
test('soulsimulation/soulsimulation#11484: free --most gives several spots the world takes, none in another\'s ground, each with its areas', async () => {
  const wood = { id: 'w-1', name: 'old wood', kind: 'eden:woodland@x', parent: 's-0', pos: [0, 0, 0], outline: [[24, 20], [60, 20], [60, 60], [24, 60]].map(([x, z]) => [x * 1000, z * 1000]) };
  const path = { id: 'p-1', name: 'mill path', kind: 'eden:footpath@x', parent: 's-0', pos: [0, 0, 0], line: [[0, 36_000], [80_000, 36_000]], width: 4000 };
  // a name laid along the hills, 100 m wide, over all of it: no way, so its ground is free
  const hills = { ...path, id: 'h-1', name: 'the hills', kind: 'eden:place@x', line: [[-90_000, 40_000], [90_000, 40_000]], width: 100_000 };
  const nodes = [...copied().slice(0, 3), wood, path, hills], sent = [];
  const ask = async (r) => {
    if (r.op === 'space') return { ok: true, nodes, at: 7 };
    sent.push(r);
    const [x, , z] = r.ops[1].at.map((v) => v / 1000);
    return Math.hypot(x - 30, z - 30) < 3 ? { ok: false, code: 'edit.overlaps-thing' } : { ok: true, checked: true, names: {} };
  };
  const f = await runSpace('free', ['6x4', '--near', '30,30', '--most', '5', '--within', '40'], { home: tmpdir(), ask, pw: null });
  assert.deepEqual([f.ok, f.world, f.spots.length], [true, 'takes', 5], JSON.stringify(f));
  for (const [i, a] of f.spots.entries()) for (const b of f.spots.slice(i + 1)) assert.ok(Math.abs(a.at[0] - b.at[0]) >= 6 || Math.abs(a.at[1] - b.at[1]) >= 4, `${a.at} and ${b.at}`);
  assert.deepEqual(f.spots[0].areas.filter((a) => a.name === 'old wood'), [{ name: 'old wood', kind: 'eden:woodland' }]);
  assert.ok(f.spots.every(({ at: [, z] }) => Math.abs(z - 36) >= 4), `none on the path: ${JSON.stringify(f.spots.map((x) => x.at))}`);
  assert.ok(sent.every((r) => r.check === true) && f.passed[0].code === 'edit.overlaps-thing');
  // A point deep in a wood, a meadow far off: the answer names both, and the open ground, not five spots under trees.
  const land = [...copied().slice(0, 3), ...[['w-2', 'wood', -40, 40], ['m-2', 'meadow', 60, 160]].map(([i, name, x0, x1]) => ({ id: i, name, kind: `eden:${name}@x`, parent: 's-0', pos: [0, 0, 0], outline: [[x0, -40], [x1, -40], [x1, 40], [x0, 40]].map((p) => p.map((v) => v * 1000)) }))];
  const over = async (no, args) => runSpace('free', ['10x10', '--near', '0,0', ...args], { home: tmpdir(), pw: null, ask: async (r) => (r.op === 'space' ? { ok: true, nodes: land, at: 7 } : no) });
  const wide = await over({ ok: true }, ['--most', '5', '--within', '200']);
  assert.equal(wide.spots.length, 5);
  for (const only of ['wood', '', 'meadow']) assert.ok(wide.spots.some((x) => x.areas.map((a) => a.name).join() === only), `${only}: ${JSON.stringify(wide.spots)}`);
  const none = await over({ ok: false, code: 'edit.overlaps-thing' }, ['--most', '5']);
  assert.deepEqual([none.spots, none.world, none.passed.length], [[], 'refuses', 12]);
  assert.match(none.note, /^the world refused 12 spots, and no more were asked about/);
  for (const bad of [['--most', '9'], ['--most', 'x'], ['--within', '900']]) assert.throws(() => parseSpace('free', ['6x4', '--near', '0,0', ...bad]), { code: 'usage' });
});

test('soulsimulation/soulsimulation#11484: free finds room for something large beside a Soul, and names who it keeps clear of', async () => {
  const nodes = [...copied().slice(0, 3), { id: 'b-9', name: 'Bea', kind: 'souls:body@x', parent: 's-0', pos: [300_000, 0, 200_000], soul: 'soul-1' }], bea = [0.3, 0.2];
  // the world's own rule, in short: nothing is put on one that stands there
  const free = async (size, most = []) => { let asked = 0; return { ...await runSpace('free', [size, '--near', '0,0', ...most], { home: tmpdir(), pw: null, ask: async (r) => {
    if (r.op !== 'edit') return r.heights ? { ok: true } : { ok: true, nodes, at: 7 };
    asked++;
    const [x, , z] = r.ops[1].at.map((v) => v / 1000), [w, , d] = r.ops[0].entry.geometry.bounds_mm.map((v) => v / 1000);
    return Math.abs(x - bea[0]) < w / 2 && Math.abs(z - bea[1]) < d / 2 ? { ok: false, code: 'edit.would-bury' } : { ok: true, checked: true, names: {} };
  } }), asked }; };
  for (const size of ['2x2', '14x14', '30x30']) {
    const f = await free(size), half = Number(size.split('x')[0]) / 2;
    assert.deepEqual([f.world, f.kept_clear_of, f.asked], ['takes', ['Bea'], 1], `${size}: ${JSON.stringify(f)}`);
    assert.ok(Math.max(Math.abs(f.at[0] - bea[0]), Math.abs(f.at[1] - bea[1])) >= half, `${size} at ${f.at} is clear of Bea`);
  }
});

test('#8271: free gives no spot under a picnic table\'s top: it asks the world, and passes over what it refuses', async () => {
  // A 2 x 1.6 m picnic table at 0,0: four 0.1 m legs at its corners, its top 0.75 m up. The world's own rule (a
  // stand-in here): a box over the table's span that reaches through its top's height overlaps it.
  const table = { id: 't-8', name: 'picnic table 8', kind: 'eden:picnic_table@x', parent: 's-0', pos: [0, 0, 0],
    solids: [[-950, -750], [950, -750], [-950, 750], [950, 750]].map(([x, z]) => [x, z, 50, 50, 0, 0, 750]) };
  const nodes = [...copied().slice(0, 3), table], sent = [];
  const span = (x, z, [w, d]) => Math.abs(x) < 1 + w / 2 && Math.abs(z) < 0.8 + d / 2;
  const ask = async (r) => {
    sent.push(r);
    if (r.op === 'space') return { ok: true, nodes, at: 7 };
    const place = r.ops.find((o) => o.op === 'place'), [x, , z] = place.at.map((v) => v / 1000);
    const [, , hx, hz, , y0, y1] = r.ops[0].entry.geometry.solids_mm[0];
    return span(x, z, [hx / 500, hz / 500]) && y0 < 750 && y1 > 750
      ? { ok: false, code: 'edit.overlaps-thing', detail: `the edit's place 2 would stand through picnic table 8` }
      : { ok: true, checked: true, names: { 1: 'k-new', 2: 'id-2' } };
  };
  const plan = freeOf(copySpace(nodes).gather('picnic table 8', 140), [0.4, 0.4]);
  assert.deepEqual(plan.at, [0, 0], 'the plan alone gives the table\'s middle, between its legs');
  const f = await runSpace('free', ['0.4x0.4', '--near', 'picnic table 8'], { home: tmpdir(), ask, pw: null });
  assert.equal(f.ok, true, JSON.stringify(f));
  assert.equal(f.world, 'takes', JSON.stringify(f));
  assert.ok(!span(f.at[0], f.at[1], [0.4, 0.4]), `free gave ${f.at}, under the table's top`);
  assert.ok(f.passed.length > 0 && f.passed.every((p) => p.code === 'edit.overlaps-thing'), JSON.stringify(f.passed));
  const checks = sent.filter((r) => r.op === 'edit');
  assert.ok(checks.every((r) => r.check === true), 'only check-only edits: nothing is written');
  assert.equal(checks.length, f.passed.length + 1, 'one check a spot, up to the one the world takes');
  const [define, place] = checks.at(-1).ops;
  assert.deepEqual([define.op, place.op, place.kind, place.in, place.on_ground], ['define', 'place', { defined: 1 }, 's-0', true]);
  assert.deepEqual(define.entry.geometry.bounds_mm, [400, PROBE_MM, 400], 'a box the footprint\'s size');
  assert.deepEqual(place.at, [f.at[0] * 1000, 0, f.at[1] * 1000]);
  // A world that answers something else than a taken spot: the plan's spot, said to be unasked, with why.
  const busy = await runSpace('free', ['0.4x0.4', '--near', '30,30'], { home: tmpdir(), ask: async (r) => (r.op === 'space' ? { ok: true, nodes, at: 7 } : { ok: false, code: 'edit.unanswered' }), pw: null });
  assert.deepEqual([busy.at, busy.world, busy.why], [[30, 30], 'unasked', 'edit.unanswered']);
});

// A tennis court or a pitch is drawn over an outline, its node at the world's middle: its fences, net posts and goals
// fill the ground they stand on, and the rest of it is free. Eden's first court and its football pitch, as they are.
test('a court\'s fences and net posts and a pitch\'s goals fill ground; the ground inside the outline is free', () => {
  const fence = (cx, cz, hx, yaw) => [cx, cz, hx, 40, yaw, 0, 3000, 5, 0], post = (cx, cz, high, yaw) => [cx, cz, 60, 60, yaw, 0, high, 5, 0];
  const at0 = { parent: 'g-0', pos: [0, 0, 0] }, box = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  const court = { ...at0, id: 'e-1', name: 'sports-tennis-1', kind: 'eden:tennis_court@2', outline: box(93500, 94500, 105500, 112500),
    solids: [post(93200, 103500, 1070, 90000), post(105800, 103500, 1070, 90000), fence(93500, 103500, 9000, 90000), fence(96200, 94500, 2700, 0),
      fence(102800, 94500, 2700, 0), fence(105500, 103500, 9000, 270000), fence(102800, 112500, 2700, 180000), fence(96200, 112500, 2700, 180000)] };
  const pitch = { ...at0, id: 'e-2', name: 'sports-football', kind: 'eden:football_pitch@1', outline: box(36000, 97000, 86000, 127000),
    solids: [[36300, 109000], [36300, 115000], [85700, 109000], [85700, 115000]].map(([x, z]) => post(x, z, 2440, 0)) };
  const lawn = { ...at0, id: 'e-3', name: 'lawn', kind: 'eden:lawn@1', outline: box(-9000, -9000, 9000, 9000) };
  const s = copySpace([{ id: 'w-0', kind: 'eden:world@1', parent: null }, { ...at0, id: 'g-0', kind: 'eden:ground@1', parent: 'w-0' }, court, pitch, lawn]);
  const by = (at, sz) => clearOf(s.gather(at, 80), sz).blocked_by.map((b) => b.name);
  for (const at of ['93.5,100', '105.5,110', '96,94.5', '102,112.5', '93.2,103.5']) assert.deepEqual(by(at, [0.5, 0.5]), ['sports-tennis-1'], at);
  assert.deepEqual(by('85.7,115', [0.5, 0.5]), ['sports-football'], 'a goal post');
  for (const at of ['99.5,103.5', '97.8,109.75', '99.5,94.5', '61,112', '0,0']) assert.deepEqual(by(at, [1, 1]), [], `${at}: inside, in the gate, or at the world's middle`);
  assert.deepEqual(by('99.5,103.5', [11.5, 17.5]), [], 'all the ground between the fences');
  // asked by its name, it is the ground on it that is asked about: its own fences count there too
  assert.deepEqual([by('sports-tennis-1', [10, 10]), by('sports-tennis-1', [14, 10])], [[], ['sports-tennis-1']]);
  // the nearest free ground to a spot on the fence is beside it, and none of them is listed as a thing at the middle
  const f = freeOf(s.gather('93.5,100', 80), [1, 1]);
  assert.ok(f.at && f.distance <= 1.5 && Math.abs(f.at[0] - 93.5) > 0.5, JSON.stringify(f));
  assert.deepEqual(whereOf(s.gather('0,0', 80)).nearest, []);
});

// A hedge, a fence and a bridge's rails are drawn along a line, their node at the world's middle: their solids fill the
// ground they stand on, and a road fills none. Eden's first two rows of vines, its south canal bridge, the playground's
// fence and an avenue, as they are.
test('soulsimulation#10084: a hedge, a fence and a bridge\'s rails fill the ground they stand on; its deck and a road are free', () => {
  const at0 = { parent: 'g-0', pos: [0, 0, 0] };
  const row = (n, z) => ({ ...at0, id: `h-${n}`, name: `land-vine-row-${n}`, kind: 'eden:hedge@1', line: [[25000, z], [65000, z]], solids: [[45000, z, 20000, 225, 0, 0, 900, 5, 0]] });
  const rails = [[129480, 480], [130620, 660], [132075, 795], [133755, 885], [135570, 930], [137430, 930], [139245, 885], [140925, 795], [142380, 660], [143520, 480]];
  const bridge = { ...at0, id: 'b-1', name: 'land-canal-bridge-south', kind: 'eden:bridge@1', line: [[129000, 2000], [144000, 2000]], solids: rails.flatMap(([x, h]) => [3600, 400].map((z) => [x, z, h, 60, 0, 188, 1188, 3, 1])) };
  const road = { ...at0, id: 'p-1', name: 'land-north-avenue', kind: 'eden:footpath@1', line: [[-100000, -69500], [109000, -69500], [109000, -40000]] };
  const fence = { ...at0, id: 'f-1', name: 'park-playground-fence', kind: 'eden:fence@1', line: [[9000, 95500], [27000, 95500], [27000, 110000], [9000, 110000], [9000, 95500]],
    solids: [[12950, 95500, 3950, 40, 0, 0, 900, 5, 0], [23050, 95500, 3950, 40, 0, 0, 900, 5, 0], [27000, 102750, 7250, 40, 270000, 0, 900, 5, 0], [18000, 110000, 9000, 40, 180000, 0, 900, 5, 0], [9000, 106925, 3075, 40, 90000, 0, 900, 5, 0], [9000, 98575, 3075, 40, 90000, 0, 900, 5, 0]] };
  const s = copySpace([{ id: 'w-0', kind: 'eden:world@1', parent: null }, { ...at0, id: 'g-0', kind: 'eden:ground@1', parent: 'w-0' }, row(1, -78000), row(2, -82400), bridge, road, fence]);
  const by = (at, sz) => clearOf(s.gather(at, 80), sz).blocked_by.map((b) => b.name);
  for (const at of ['30,-78', '45,-78.5', '64.9,-77.6']) assert.deepEqual(by(at, [1, 1]), ['land-vine-row-1'], at);
  for (const at of ['129.5,3.6', '136,0.4', '143.5,3.4']) assert.deepEqual(by(at, [0.5, 0.5]), ['land-canal-bridge-south'], at);
  assert.deepEqual(by('9,100', [0.5, 0.5]), ['park-playground-fence']);
  for (const at of ['45,-80.2', '136,2', '130,2', '0,-69.5', '109,-50', '18,102', '0,0']) assert.deepEqual(by(at, [1, 1]), [], `${at}: between two rows, on the deck, on the road, in the playground, or at the world's middle`);
  assert.deepEqual(whereOf(s.gather('0,0', 80)).nearest, [], 'nothing new is listed at the world\'s middle');

  // asked by its name: the point halfway along it, its own solids set aside, another's not
  const c = clearOf(s.gather('land-vine-row-1', 80), [4, 1]);
  assert.deepEqual([c.at, c.clear], [[45, -78], true]);
  assert.deepEqual(by('land-vine-row-1', [4, 9]), ['land-vine-row-2']);
  assert.deepEqual([by('park-playground-fence', [2, 2]), by('land-canal-bridge-south', [3, 4])], [[], []]);

  // --along a fence or a hedge: beside it, clear of its own thickness, each spot free on the plan
  for (const [of, width] of [['park-playground-fence', 0.04], ['land-vine-row-1', 0.225], ['land-canal-bridge-south', 1.66]]) {
    const line = s.planOf(s.find(of).id).line, spots = relationSpots({ along: of, count: 5 }, { kind: 'eden:lamp_post' }, { space: s, ground: 'g-0' });
    assert.equal(spots.length, 5, of);
    for (const { at } of spots) {
      assert.deepEqual(by(at.join(','), [0.5, 0.5]), [], `${of}: ${at}`);
      const out = (v, a, b) => Math.max(Math.min(a, b) - v, 0, v - Math.max(a, b)); // past the ends of a piece of the line
      const from = Math.min(...line.slice(1).map((b, i) => Math.hypot(out(at[0], line[i][0], b[0]), out(at[1], line[i][1], b[1]))));
      assert.ok(Math.abs(from - (width + 0.25 + 0.05)) < 1e-6, `${of}: 5 cm off it, ${from} m from its line`);
    }
  }
});

test('soulsimulation/soulsimulation#11663: a thing by its name is shown inside too, unless a side or a person\'s eyes were asked for', () => {
  const rooms = (...args) => { const o = parseLook(args); return [!!o.rooms, !!o.inside]; };
  assert.deepEqual([rooms('Kitchen'), rooms('Kitchen', '--inside')], [[true, false], [true, true]]);
  for (const words of [['Kitchen', '--eyes'], ['Kitchen', '--from', 'north'], ['Kitchen', '--from', '3,4']]) {
    assert.deepEqual(rooms(...words), [false, false], words.join(' '));
    assert.throws(() => parseLook([...words, '--inside']), /--inside takes a room/, words.join(' '));
  }
  assert.throws(() => parseLook(['3,4', '--inside']), /--inside takes a room/);
});
