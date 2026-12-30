// soulsimulation/soulsimulation#11250: a train that ran no line could be driven, which put its driver in a seat it never
// left, and nobody who found it, looked at it or sat in a wagon was told that it stood, or why.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { brief } from '../brief/brief.mjs';
import { rowsOf } from '../brief/copy.mjs';
import { driveAct } from '../drive/act.mjs';
import { actsOf, bind } from '../daemon/intents.mjs';
import { aboardOf, aboardWords } from './aboard.mjs';
import { noLineOf, pulledBy, standing } from './no-line.mjs';

const id = (n) => `${'ab'.repeat(16)}-${n}`, ref = (n) => [Uint8Array.from(Buffer.from('ab'.repeat(16), 'hex')), n], ME = id(901);
const seat = (into) => ({ who: 'anyone', effects: [{ change: 'reparent', what: 'actor', into }] });
const kinds = {
  'x:engine': { slots: { driver: {}, mate: {} }, ride: { line: { along: ['x:rails'], calls_at: ['x:halt'], hauls: ['x:wagon'] } }, forms: { drive: seat('driver'), board: seat({ arg: 'seat' }) } },
  'x:bus': { slots: { wheel: {}, bench: {} }, ride: { line: { along: ['x:road'], calls_at: ['x:halt'], driver: 'wheel' } }, forms: { take_the_wheel: seat('wheel'), board: seat({ arg: 'seat' }) } },
  'x:wagon': { slots: { bench: {} }, forms: { board: seat({ arg: 'seat' }) } }, 'x:halt': {}, 'x:tree': {}, 'x:body': {},
};
const NO_WAY = ['line-no-way', 'no way it goes along (x:rails) lies under ab:2'], PASSES = ['line-off-its-way', 'it stands 900 mm off its way: it goes on once that is free'];
const fault = ([name, words]) => new Map([[5, Buffer.from(name)], [6, Buffer.from(words)]]);
const runs = (...stops) => new Map([[1, stops.map((n, i) => [i, ref(n)])], [3, 0]]);
/** `things`: `[n, kind, name, x, calls?, parent?]`; this Soul's body (900) stands at 0, or sits in `sits`. */
function world(things, sits = 1) {
  const rows = new Map([[id(1), { id: id(1), kind: 'x:ground', name: 'ground', parent: null }], [id(900), { id: id(900), kind: 'x:body', name: 'Wren', soul: ME, scale: 'soul', parent: id(sits), pos: [0, 0, 0] }]]);
  for (const [n, kind, name, x, calls, parent = 1] of things) {
    const r = { id: id(n), kind, name, scale: 'thing', parent: id(parent), pos: [x * 1e6, 0, 0] };
    if (calls) Object.defineProperty(r, 'calls', { value: calls }); // as `brief/copy.mjs` gives it
    rows.set(r.id, r);
  }
  return rows;
}
const said = (rows, n) => noLineOf(rows.get(id(n)), rows, kinds), engine = `Puffer (${id(2)})`, words = `no way it goes along (x:rails) lies under ${engine}`;
const train = (calls) => [[2, 'x:engine', 'Puffer', 5, calls], [3, 'x:wagon', 'Wagon', 9], [4, 'x:wagon', 'Wagon', 13], [5, 'x:halt', 'Halt', 6], [6, 'x:tree', 'Tree', 2]];

test('an engine, its wagons and its stop all give the one reason the world wrote on the engine', () => {
  const rows = world(train(fault(NO_WAY)));
  assert.equal(said(rows, 2), `runs no line now: ${words}`);
  for (const n of [3, 4]) assert.equal(said(rows, n), `runs no line now: ${engine}, the nearest that could pull it, runs none: ${words}`);
  assert.equal(said(rows, 5), `nothing stops here now: ${engine} runs no line: ${words}`);
  assert.equal(said(rows, 6), null, 'a tree');
  const lines = (l) => l.map((x) => x.line), at = (r) => Math.abs(r.pos?.[0] ?? 0) / 1e6;
  assert.deepEqual(lines(standing(rows, kinds, at)), [`${engine} runs no line now: ${words}; so Wagon (${id(3)}), Wagon (${id(4)}) stand too, and nothing stops at Halt (${id(5)})`], 'look: one line for the one reason');
  assert.deepEqual(lines(standing(rows, kinds, (r) => (r.id === id(5) ? 9 : 40))), [`${engine} runs no line now: ${words}; so nothing stops at Halt (${id(5)})`], 'by its stop, with the engine far off');
  assert.deepEqual([standing(rows, kinds, (r) => at(r) + 40), standing(rows, kinds, null)], [[], []], 'far off, or with no body here');
});

test('a wagon or a stop a creator placed alone says that nothing here goes with it', () => {
  const rows = world([[3, 'x:wagon', 'Wagon', 9], [5, 'x:halt', 'Halt', 6], [7, 'x:engine', 'Other', 5, fault(NO_WAY), 6]]);
  assert.deepEqual([said(rows, 3), said(rows, 5)], ['runs no line now: nothing known here pulls it', 'nothing stops here now: nothing known here calls at it']);
  assert.deepEqual(standing(rows, kinds, (r) => (r.id === id(7) ? 90 : 1)), [], 'look: not a word, each time, on what somebody put there for its looks');
  const bus = world([[2, 'x:bus', 'Puffer', 5, fault(['line-no-way', 'no way it goes along (x:road) lies under ab:2'])], [5, 'x:halt', 'Halt', 6]]);
  assert.equal(said(bus, 2), `runs no line now: no way it goes along (x:road) lies under ${engine}`);
  assert.match(said(bus, 5), /^nothing stops here now: Puffer /);
});

test('what goes says nothing, nor does what the world gives no reason for', () => {
  const rows = world([...train(runs(5)), [8, 'x:halt', 'Far', 90], [9, 'x:bus', 'Bus', 8, fault(NO_WAY)]]);
  for (const n of [2, 3, 5]) assert.equal(said(rows, n), null, `${n}: the bus that stands is no matter to it`);
  assert.match(said(rows, 8), /^nothing stops here now: Bus /);
  const all = world([...train(runs(5)), [8, 'x:halt', 'Far', 90]]);
  assert.equal(said(all, 8), 'nothing stops here now: no line that runs calls at it');
  const silent = world(train());
  for (const n of [2, 3, 5]) assert.equal(said(silent, n), null, `${n}: no reason written`);
  assert.equal(noLineOf(undefined, rows, kinds), null);
});

test('who sits in a wagon reads the reason too; in a stop or a wagon that goes, nothing', () => {
  const at = (calls, n) => { const rows = world(train(calls), n); return aboardWords(aboardOf({ rows, me: ME, courseAt: null, now: 0, noLine: (r) => pulledBy(r, rows, kinds) }), { refused: true }); };
  assert.equal(at(fault(NO_WAY), 3), `aboard Wagon, which runs no line now: ${engine}, the nearest that could pull it, runs none: ${words}; rise to get off, or stay`);
  assert.equal(at(fault(NO_WAY), 2), `aboard Puffer, which runs no line now: ${words}; rise to get off, or stay`);
  assert.deepEqual([at(runs(5), 3), at(fault(NO_WAY), 5), at(fault(NO_WAY), 6)], [null, null, null]);
});

test('a drive of what runs no line is refused before it is sent, with the reason and the act that only sits in it', () => {
  const ctxOf = (rows) => ({ rows, me: rows.get(id(900)), entryOf: (r) => kinds[r.kind], slotOf: () => null, placeAt: () => null, wheelFree: () => false, findOne: (w) => { const found = [...rows.values()].filter((r) => r.name === w).map((r) => ({ id: r.id, name: r.name })); return { found, exact: found }; } });
  // the whole path of an act's words: `drive:<engine>` is a form of its own, which `driveAct` is not asked for
  const send = (rows, w) => {
    const copy = { roots: () => '{}' }, kept = rowsOf(copy), c = ctxOf(kept);
    for (const [k, r] of rows) kept.set(k, r);
    bind({ NS: 'x', ME, heldKinds: () => kinds, copy, driveCtx: () => ({ ...c, me: kept.get(id(900)) }), groundIn: () => id(1), findRows: () => [], unreachedNow: () => null, slidesNow: () => null, findOne: c.findOne, readyChoices: () => [] });
    try { return actsOf([w], { resolve: true }).map((a) => `${a.verb}:${a.this}`); } catch (e) { return e; }
  };
  const refused = (rows, w) => { try { return driveAct(w, ctxOf(rows)); } catch (e) { return e; } };
  const stood = world(train(fault(NO_WAY))), e = refused(stood, id(2));
  assert.deepEqual([e.code, e.message, e.try], ['drive-no-line', `Puffer stands and goes nowhere: ${words}; to only sit in it: act board:${id(2)}`, { act: `board:${id(2)}` }]);
  assert.equal(refused(stood, 'Puffer').message, e.message, 'by its name too');
  const bus = world([[2, 'x:bus', 'Puffer', 5, fault(NO_WAY)]]);
  assert.deepEqual([refused(bus, id(2)).code, refused(bus, id(2)).try], ['drive-no-line', { act: `board:${id(2)}` }]);
  assert.deepEqual(refused(world(train(fault(NO_WAY)), 2), id(2)).try, { act: 'rise' }, 'one who sits in it');
  // one that runs, one that goes on by itself, one the world says nothing of: driven as before
  for (const calls of [runs(5), fault(PASSES), undefined]) assert.deepEqual([refused(world(train(calls)), id(2)), refused(world([[2, 'x:bus', 'Puffer', 5, calls]]), id(2))], [{ word: `drive:${id(2)}` }, { word: `take_the_wheel:${id(2)}` }]);
  for (const w of [`drive:${id(2)}`, `drive ${id(2)}`, `x:drive:${id(2)}`, 'drive:Puffer']) assert.deepEqual([send(stood, w).code, send(stood, w).message], ['drive-no-line', e.message], w);
  assert.equal(send(bus, `drive:${id(2)}`).code, 'drive-no-line');
  assert.deepEqual([send(stood, `board:${id(2)}`), send(bus, `take_the_wheel:${id(2)}`)], [[`x:board:${id(2)}`], [`x:take_the_wheel:${id(2)}`]], 'a seat in it is still to be had');
  for (const w of [`drive:${id(2)}`, 'drive:Puffer']) assert.deepEqual(send(world(train(runs(5))), w), [`x:drive:${id(2)}`], w);
});

test('a full look still says why the nearest one stands, and gives up farther things for it', () => {
  const rows = world([...train(fault(NO_WAY)), [9, 'x:bus', 'Bus', 20, fault(['line-no-way', 'no way it goes along (x:road) lies under ab:9'])], ...Array.from({ length: 60 }, (_, i) => [100 + i, 'x:tree', `Tree number ${i} of the long row`, 21 + i / 10])]);
  const metres = (r) => Math.abs(r.pos?.[0] ?? 0) / 1e6, noLine = standing(rows, kinds, metres);
  assert.equal(noLine.length, 2);
  for (const r of rows.values()) Object.assign(r, { path: [], children: r.id === id(1) ? 60 : 0 });
  const toJoin = Array.from({ length: 12 }, (_, i) => `a game of cards at table ${i}, two of four there: join ${id(200 + i)}`);
  const of = (more) => brief(rows, { me: ME, metres, most: 2000, noLine, ...more }), busy = of({ toJoin });
  assert.deepEqual([of({}).no_line, busy.no_line], [noLine.map((l) => l.line), [noLine[0].short]], 'the farther one gives way first, then what else stands by the nearest');
  for (const b of [of({}), busy]) assert.ok(Buffer.byteLength(JSON.stringify(b)) <= 2000 && b.here.length >= 3, JSON.stringify(b));
  assert.equal('no_line' in of({ noLine: [] }), false);
  // long names everywhere: the reason stays, and the look keeps its measure and the thing nearest
  for (const r of rows.values()) if (r.scale === 'thing') r.name = `${r.name} ${'of the long row by the water '.repeat(3)}`.slice(0, 60).trim();
  rows.get(id(2)).calls.set(6, Buffer.from('the stops ab:5 and ab:9 stand 9 m apart: a line needs 30 m between two of them, so that it has room to come to a stand and to go on'));
  const [first] = standing(rows, kinds, metres), long = of({ toJoin, noLine: [first] }), bytes = Buffer.byteLength(JSON.stringify(long));
  assert.deepEqual(long.no_line, [first.short]);
  assert.ok(bytes <= 2000 && long.here.length >= 1, `${bytes} bytes, ${long.here.length} here`);
});
