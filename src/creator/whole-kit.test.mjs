// soulsimulation/soulsimulation#11577: what newer pages draw of a creator's shapes: checked as the page checks it, and written plainer for a world of an older release.
import { strict as assert } from 'node:assert';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { drawable, kitEntry } from './kit.mjs';
import { shapesHere } from './souls-god.mjs';
import { areaOf, drawsWhole, forPage, later, mostHere, mostSaid, notYetDrawn, plain, sizeDrawn, slit, wholeWrong, worldSays } from './whole-kit.mjs';

const sq = (a, o = [0, 0]) => [[-a, -a], [a, -a], [a, a], [-a, a]].map(([x, z]) => [x + o[0], z + o[1]]);
const ex = (m) => ({ kind: 'extrude', at: [0, 0, 0], h: 0.5, polygon: sq(1), ...m }), lo = (m) => ({ kind: 'loft', at: [0, 0, 0], h: 1, polygon: sq(1), top: sq(0.5), ...m }), bx = (m) => ({ kind: 'box', at: [0, 1, 0], size: [2, 1, 0.1], ...m });
const f = (m) => ({ text: 'OPEN', ...m });
const cases = {
  hole: [ex({ holes: [sq(0.3)] })], 'two holes': [ex({ holes: [sq(0.2, [-0.5, 0]), sq(0.2, [0.5, 0])] })], 'hole over the edge': [ex({ holes: [sq(0.3, [0.9, 0])] })], 'hole on the edge': [ex({ holes: [sq(0.5, [0.5, 0])] })],
  'holes meet': [ex({ holes: [sq(0.3), sq(0.3, [0.4, 0])] })], 'hole in a hole': [ex({ holes: [sq(0.6), sq(0.2)] })], 'hole crossed': [ex({ holes: [[[-0.2, -0.2], [0.2, 0.2], [0.2, -0.2], [-0.2, 0.2]]] })], 'hole flat': [ex({ holes: [[[0, 0], [0.1, 0], [0.2, 0]]] })],
  loft: [lo()], 'loft of unequal': [lo({ top: sq(0.5).slice(1) })], 'loft no top': [lo({ top: undefined })], 'loft reversed': [lo({ top: sq(0.5).reverse() })], 'loft twisted': [lo({ top: [2, 3, 0, 1].map((i) => sq(0.5)[i]) })], 'loft quarter': [lo({ top: [1, 2, 3, 0].map((i) => sq(0.5)[i]) })],
  'loft closed': [lo({ polygon: [...sq(1), [-1, -1]], top: [...sq(0.5), [-0.5, -0.5]] })], 'loft beside a crossed extrude': [lo(), ex({ polygon: [[-1, -1], [1, 1], [1, -1], [-1, 1]] })],
  swept: [{ kind: 'sweep', at: [0, 0, 0], path: [[0, 0, 0], [0, 1, 0], [1, 1, 0]], profile: sq(0.05) }], 'swept line': [{ kind: 'sweep', at: [0, 0, 0], path: [[0, 0, 0], [0, 1, 0]], profile: [[0, 0], [0.1, 0]] }], 'swept twice': [{ kind: 'sweep', at: [0, 0, 0], path: [[0, 0, 0], [0, 0, 0], [0, 1, 0]], profile: sq(0.05) }],
  'half cyl': [{ kind: 'cyl', at: [0, 0, 0], r: 1, h: 1, arc: 3 }], 'cyl over a turn': [{ kind: 'cyl', at: [0, 0, 0], r: 1, h: 1, arc: 7 }], 'arch over half': [{ kind: 'arch', at: [0, 0, 0], size: [2, 2, 0.3], arc: 3.5 }], 'arch part': [{ kind: 'arch', at: [0, 0, 0], size: [2, 2, 0.3], arc: 2 }], 'dome': [{ kind: 'lathe', at: [0, 0, 0], profile: [[1, 0], [0.7, 0.7], [0, 1]], arc: 3 }], 'dome under': [{ kind: 'lathe', at: [0, 0, 0], profile: [[1, 0], [-0.7, 0.7], [0, 1]], arc: 3 }],
  planks: [bx({ pattern: 'planks', material: 'wood' })], words: [bx({ faces: [f()] })], 'words on a ball': [{ kind: 'sphere', at: [0, 1, 0], r: 1, faces: [f()] }], 'words and pattern': [bx({ faces: [f({ pattern: 'mosaic' })] })], 'glass': [bx({ faces: [{ pattern: 'stained-glass', palette: ['#aa0000', '#00aa00'] }] })],
  'words too wide': [bx({ faces: [f({ w: 3 })] })], 'words set off': [bx({ faces: [f({ w: 1, h: 0.4, at: [0.4, 0.2] })] })], 'words off the side': [bx({ faces: [f({ w: 1, h: 0.4, at: [0.7, 0.2] })] })], 'words on the thin side': [bx({ faces: [f({ side: 'left' })] })], 'words on the thin side, sharp': [bx({ round: 0, faces: [f({ side: 'left' })] })],
  'words on a turned box': [bx({ size: [0.1, 1, 2], yaw: 1.5708, faces: [f()] })], 'words on a lying extrude': [ex({ faces: [f()] })], 'words on top of an extrude': [ex({ faces: [f({ side: 'top' })] })], 'words on a standing extrude': [ex({ pitch: -1.5708, faces: [f()] })], 'words sized on an extrude': [ex({ faces: [f({ side: 'top', w: 1 })] })],
  'long line': [bx({ faces: [f({ text: 'x'.repeat(65) })] })], '13 lines': [bx({ faces: [f({ text: Array(13).fill('a') })] })], 'words as a param': [bx({ faces: [f({ text: '$label' })] })], 'price': [bx({ faces: [f({ text: '$5' })] })], 'ink for a pattern': [bx({ faces: [{ pattern: 'mosaic', ink: '#000000' }] })], 'odd key': [bx({ faces: [f({ size: 3 })] })], 'bad ink': [bx({ faces: [f({ ink: 'rouge' })] })], '7 faces': [bx({ faces: Array(7).fill(f()) })], '33 faces': Array.from({ length: 33 }, () => bx({ faces: [f()] })),
  '97 boxes': Array.from({ length: 97 }, () => bx()), '512 boxes': Array.from({ length: 512 }, () => bx()), '100 rboxes of many': Array.from({ length: 100 }, () => ({ ...bx(), kind: 'rbox', segments: 8 })), 'flat box with a hole beside': [ex({ holes: [sq(0.3)] }), bx({ size: [1, 0, 1] })], 'scale 0': [lo({ scale: [1, 0, 1] })], 'two pivots': [lo({ role: 'lid', pivot: [0, 0, 0] }), bx({ role: 'lid', pivot: [0, 1, 0] })], 'two wheels': [lo({ role: 'wheel', pivot: [0, 0, 0] }), bx({ role: 'wheel', pivot: [0, 1, 0] })],
};
/** Those the page's own rules refuse (`validateKit`, packages/generators/src/kit.ts), and then draw as one box. Each case was put to both;
 *  a size for words on an extrude alone is refused here only: the page passes over it. */
const REFUSED = new Set(['hole over the edge', 'hole on the edge', 'holes meet', 'hole in a hole', 'hole crossed', 'hole flat', 'loft of unequal', 'loft no top', 'loft reversed', 'loft closed', 'loft beside a crossed extrude', 'swept line', 'swept twice', 'cyl over a turn', 'arch over half', 'dome under', 'words on a ball', 'words and pattern', 'words too wide', 'words off the side', 'words on a lying extrude', 'words sized on an extrude', 'long line', '13 lines', 'words as a param', 'ink for a pattern', 'odd key', 'bad ink', '7 faces', '33 faces', '100 rboxes of many', 'flat box with a hole beside', 'scale 0']);
const said = (fn) => { try { fn(); return null; } catch (e) { return `${e.code} ${e.message}`; } };
const kept = (shapes) => kitEntry(JSON.parse(JSON.stringify({ name: 'case', shapes })), { ns: 'mine' }).entry;

test('a shape is refused where the page would draw one plain box, and nowhere else', () => {
  for (const [name, shapes] of Object.entries(cases)) assert.equal(!!said(() => kept(shapes)), REFUSED.has(name), `${name}: ${said(() => kept(shapes))}`);
  assert.equal(Object.keys(cases).filter((k) => REFUSED.has(k)).length, REFUSED.size);
  assert.match(said(() => kept(cases['hole over the edge'])), /^kit\.invalid shapes\[0\]: holes\[0\] lies wholly inside polygon.*one plain box$/);
  assert.match(said(() => kept(cases['loft of unequal'])), /top has 3 corners and polygon 4/);
  // a record is held to the same, and what has nothing newer in it is drawn as ever
  const record = kept(cases.loft), odd = structuredClone(record);
  odd.geometry.parts[0].top.pop();
  assert.equal(said(() => drawable(record)), null);
  assert.match(said(() => drawable(odd)), /^kind\.not-drawn geometry\.parts\[0\]: top has 3 corners/);
  assert.equal(wholeWrong([{ kind: 'extrude', at: [0, 0, 0], h: 10, polygon: [[0, 0], [9, 9], [9, 0], [0, 9]] }]), null);
});

test('words on a side are kept in the record\'s units', () => {
  const [s] = kept([bx({ faces: [f({ w: 1.2, h: 0.4, at: [0.1, 0], glow: 0.5, text: '$5' })] })]).geometry.parts;
  assert.deepEqual(s.faces, [{ text: '$5', w: 1200, h: 400, at: [100, 0], glow: 500 }]);
});

test('what only newer pages draw is known by name; the rest needs no question', () => {
  assert.deepEqual(later(kept([bx(), { kind: 'torus', at: [0, 0, 0], r: 1, r2: 0.1, arc: 2 }])), []);
  assert.deepEqual(later(kept([...cases.loft, ...cases.hole, ...cases.swept, ...cases['half cyl'], ...cases.planks, ...cases.words])), ['a loft', 'holes', 'a swept outline', 'a part of a cyl', 'patterns', 'words on a side']);
  assert.deepEqual(later(kept(cases['97 boxes'])), ['more than 96 shapes']);
  const hand = (role) => ({ looks: { table: [{ part: role, do: 'rotate' }], shape: { shapes: [{ kind: 'box', at: [0, 0, 0], role }, { kind: 'box', at: [0, 0, 0], role: 'nobody_moves_it' }] } } });
  assert.deepEqual([later(hand('hour_hand')), later(hand('lid')), later(null), later({})], [['parts by any name'], [], [], []]);
});

test('a world tells by its release whether its page draws it all', () => {
  for (const [release, whole] of [['0.203', true], ['0.203.1', true], ['0.210', true], ['1.0', true], ['0.202', false], ['0.201', false], ['0.99', false], [null, false]]) assert.equal(drawsWhole({ release }), whole, String(release));
  assert.equal(drawsWhole(null), false, 'one that did not answer');
});

test('soulsimulation/soulsimulation#11544: another size is sent only where the page draws it; a world that names no release is told of', async () => {
  const said = [], ask = (req, release) => sizeDrawn(req, { world: async () => ({ release }), say: (t) => said.push(t) }), size = { op: 'edit', world: { verb: 'select', ids: 'a-1', size: '2' } };
  for (const r of ['0.205.0', '0.206', '1.0']) assert.equal(await ask(size, r), undefined, r);
  for (const op of ['edit', 'check']) await assert.rejects(ask({ ...size, op }, '0.204.0'), (e) => e.code === 'select.size-not-drawn' && /runs release 0\.204\.0, .*nothing was changed; from 0\.205 on/.test(e.message));
  assert.deepEqual(said, []);
  await ask(size); await sizeDrawn(size, { world: async () => { throw new Error('no answer'); }, say: (t) => said.push(t) });
  assert.equal(said.length, 2); assert.match(said[0], /did not say its release.*before 0\.205/);
  // nobody is asked for anything else
  await sizeDrawn({ op: 'edit', world: { verb: 'select', turn: '5' } }, { world: () => assert.fail('asked'), say: assert.fail });
});

test('an outline with holes becomes one outline of the same area', () => {
  for (const holes of [[sq(300)], [sq(200, [-500, 0]), sq(200, [500, 0])], [sq(150, [-500, -500]), sq(150, [500, -500]), sq(150, [0, 500]), sq(100)], [sq(300).reverse()]]) for (const outer of [sq(1000), sq(1000).reverse()]) {
    const one = slit(outer, holes);
    assert.equal(areaOf(one), 4_000_000 - holes.reduce((sum, h) => sum + Math.abs(areaOf(h)), 0));
    assert.equal(one.length, 4 + holes.reduce((sum, h) => sum + h.length + 2, 0));
  }
});

test('for an older page a thing is written in its shapes, and what is lost is said', () => {
  const p = plain(kept([...cases.loft, ...cases.hole, ...cases.swept, ...cases.planks, ...cases.words, bx()])), parts = p.record.geometry.parts;
  assert.deepEqual(p.lost, ['a loft in 6 steps', 'a round pipe where an outline was swept', 'no pattern', 'no words on its sides']);
  assert.deepEqual([later(p.record), said(() => drawable(p.record))], [[], null]);
  assert.deepEqual(parts.map((s) => s.kind), [...Array(6).fill('extrude'), 'extrude', 'sweep', 'box', 'box', 'box']);
  // the steps stand on one another, each as wide as the loft is at its middle
  assert.deepEqual(parts.slice(0, 6).map((s) => [s.at[1], s.h, s.polygon[2][0]]), [[0, 167, 958], [167, 167, 875], [333, 167, 792], [500, 167, 708], [667, 167, 625], [833, 167, 542]]);
  assert.equal(parts[7].r, 50);
  // a loft that lies goes the way it is turned
  const lying = plain(kept([lo({ roll: Math.PI / 2 })])).record.geometry.parts;
  assert.deepEqual(lying.map((s) => s.at[0]), [0, -167, -333, -500, -667, -833]);
  // where it would be another thing, it is refused, with how to write it
  assert.match(said(() => plain(kept(cases['half cyl']))), /^kind\.not-drawn geometry\.parts\[0\]: a page of release 0\.202 or before draws no part of a cyl/);
  assert.match(said(() => plain(kept(cases['97 boxes']))), /97 shapes, and a page of release .* at most 96/);
});

test('a definition is written for its world\'s page on its way; the world is asked only when it matters', async () => {
  const words = [], asked = [], to = (release) => ({ world: async () => { asked.push(release); if (release === undefined) throw new Error('no answer'); return { release }; }, say: (t) => words.push(t) });
  const define = (shapes) => ({ op: 'edit', ops: [{ op: 'place', at: [0, 0, 0] }, { op: 'define', name: 1, entry: JSON.stringify(kept(shapes)) }] });
  const old = define([bx()]), news = define(cases.loft);
  assert.equal(await forPage(old, to('0.201')), old);
  assert.equal(await forPage({ op: 'describe' }, to('0.201')).then((r) => r.op), 'describe');
  assert.deepEqual(asked, []);
  assert.equal(await forPage(news, to('0.203')), news);
  const sent = await forPage(news, to('0.201'));
  assert.deepEqual([sent.ops[0], sent.ops[1].name, JSON.parse(sent.ops[1].entry).geometry.parts.length], [news.ops[0], 1, 6]);
  assert.match(words[0], /^This world runs release 0\.201; a page of release 0\.202 or before does not draw these: a loft\. So it was sent in plain shapes: a loft in 6 steps\. Send it again when the world says that it runs a later release\.$/);
  await forPage(news, to(undefined));
  assert.match(words[1], /^This world did not say its release, so nobody knows here what its page draws;/);
  await assert.rejects(forPage(define(cases['half cyl']), to('0.202')), { code: 'kind.not-drawn' });
  // one already read is sent as one
  const read = await forPage({ ops: [{ op: 'define', entry: kept(cases.loft) }] }, to('0.201'));
  assert.equal(read.ops[0].entry.geometry.parts.length, 6);
  // one edit that defines it and puts it in another's place: only the record changes, the rest and the order stay
  const rest = [{ op: 'remove', id: 'a-1' }, { op: 'place', kind: { defined: 1 }, at: [1, 0, 2] }], one = await forPage({ op: 'edit', reason: 'finer', ops: [{ ...news.ops[1] }, ...rest] }, to('0.201'));
  assert.deepEqual([one.reason, one.ops[0].op, one.ops[0].name, one.ops.slice(1)], ['finer', 'define', 1, rest]);
});

test('a pack goes in as it was saved, and what its page does not draw yet is said', async () => {
  const text = (shapes) => JSON.stringify(kept(shapes)), to = (release) => async () => ({ release }), never = async () => { throw new Error('asked'); };
  assert.equal(await notYetDrawn([text([bx()]), 'not a record'], never), null);
  assert.equal(await notYetDrawn([text(cases.loft)], to('0.203')), null);
  assert.match(await notYetDrawn([text(cases.loft), text(cases.planks), text(cases.loft)], to('0.202')), /^This world runs release 0\.202; a page of release 0\.202 or before does not draw these: a loft, patterns\. Until the world runs a later release/);
  assert.match(await notYetDrawn([text(cases.loft)], never), /^This world did not say its release, so nobody knows here what its page draws;/);
});

test('a world is asked once; one that names no release, or does not answer, is not taken for the newest', async () => {
  let n = 0;
  const once = worldSays(async () => { n += 1; return { world: { release: '0.203' } }; });
  assert.equal(n, 0);
  assert.deepEqual([await once(), await once(), n], [{ release: '0.203' }, { release: '0.203' }, 1]);
  await assert.rejects(worldSays(async () => { throw new Error('no answer'); })(), /no answer/);
  assert.deepEqual([null, {}, { release: null }, { release: 'dev' }, { release: '0.202' }, { release: '0.203' }, { release: '1.0' }].map(drawsWhole), [false, false, false, false, false, true, true]);
  // a world made from a checkout: 97 shapes would stand there as one plain box if its page is an older one
  const unnamed = { world: worldSays(async () => ({ world: { release: null, protocol: 2 } })), say: () => {} }, define = (shapes) => ({ op: 'edit', ops: [{ op: 'define', name: 1, entry: JSON.stringify(kept(shapes)) }] });
  await assert.rejects(forPage(define(cases['97 boxes']), unnamed), (e) => e.code === 'kind.not-drawn' && /^This world did not say its release, .* at most 96/.test(e.message));
  assert.equal(JSON.parse((await forPage(define(cases.loft), unnamed)).ops[0].entry).geometry.parts.length, 6);
});

// 29 Dec 2026: a house of 279 shapes was refused at 96 in a world that named no release, and each answer went on to say 512.
test('soulsimulation/soulsimulation#12143: an answer names how many shapes a thing has in this world', () => {
  const text = '3 written, 90 sent, every repeat written out (a thing has 512 at most); 2 boxes are stones';
  assert.equal(mostSaid(text, { release: '0.205' }), text);
  assert.equal(mostSaid(text, { release: '0.202' }), '3 written, 90 sent, every repeat written out (This world runs release 0.202: count on 96 shapes in a thing at most); 2 boxes are stones');
  assert.match(mostSaid(text, null), /written out \(This world did not say its release, .*: count on 96 shapes in a thing at most; a page from after 0\.202 draws 512\); 2 boxes/);
  assert.equal(mostHere({ release: '0.205' }, 512), 'This world runs release 0.205: a thing has 512 shapes at most');
});

test('soulsimulation/soulsimulation#12143: `help shapes` ends with this world\'s number; for a home of no world or several, and a world that is away, with nothing', async () => {
  const home = mkdtempSync(join(tmpdir(), 'souls-shapes-')), put = (name, v) => writeFileSync(join(home, name), JSON.stringify(v), { mode: 0o600 });
  const asked = [], says = (release) => async (site) => { asked.push(String(site)); return { world: { release } }; }, token = 'made-up', seat = `c_${'a'.repeat(32)}-1`;
  assert.equal(await shapesHere(home, says('0.205')), '');
  put('config.json', { worlds: { yard: { url: 'https://yard.test/w/yard' }, pond: { url: 'https://pond.test/w/pond' } } });
  put('credentials.json', { souls: { [seat]: { yard: { token } } } });
  assert.equal(await shapesHere(home, says('0.205')), '\nThis world runs release 0.205: a thing has 512 shapes at most.\n');
  assert.equal(await shapesHere(home, says('0.202')), '\nThis world runs release 0.202: count on 96 shapes in a thing at most.\n');
  assert.ok(asked.length === 2 && asked.every((s) => new URL(s).origin === 'https://yard.test'), asked.join(' '));
  assert.equal(await shapesHere(home, async () => { throw new Error('away'); }), '');
  put('credentials.json', { souls: { [seat]: { yard: { token }, pond: { token } } } });
  assert.equal(await shapesHere(home, says('0.205')), '');
});

test('words that would stand on the edge of a turned box are refused with the side that is its broad one', () => {
  const sign = (yaw, side, size = [0.5, 0.1, 0.02]) => said(() => kept([{ kind: 'box', at: [0, 1, 0], size, yaw, round: 0, faces: [{ ...(side ? { side } : {}), text: 'IVY' }] }]));
  assert.match(sign(0.96), /^kit\.invalid shapes\[0\]: faces\[0\]: as this box is turned, its 20 x 100 mm edge is what looks to the front most, and the words would stand there: "side": "right" is its broad side$/);
  assert.match(sign(-0.96), /"side": "left" is its broad side$/);
  for (const fine of [sign(0.96, 'right'), sign(-0.96, 'left'), sign(0.6), sign(0, 'left', [0.2, 0.3, 0.02]), sign(0.96, 'front', [0.5, 0.1, 0.4])]) assert.equal(fine, null);
});
