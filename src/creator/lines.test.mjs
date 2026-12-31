import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepAside } from './free-place.mjs';
import { lineFrom, singles, linesOf, readable, runLines, wordsOf } from './lines.mjs';
import { asMeant } from './meant.mjs';
import { paintedOps, painting } from './painted.mjs';
import { flagsApart } from './said.mjs';
import { requestOf, resolve, withFix } from './souls-god.mjs';

const refusal = (f) => { try { f(); } catch (e) { return e; } return null; };
const ground = { id: 'g-1', kind: 'eden:ground@1', parent: 'w-0', at: [0, 0, 0] };
const table = { id: 'g-7', kind: 'eden:table@1', parent: 'g-1', at: [5000, 0, 5000] };
/** A world that takes what it is given, or refuses the operations `not` picks, one at a time as the world does. */
function worldOf(not = () => null) {
  const sent = [];
  let n = 100;
  const nodes = [ground, table];
  return {
    sent, nodes,
    asks: async (req) => {
      sent.push(req);
      if (req.world) return { ok: true, names: { 1: `g-${++n}` }, walked: [{ id: `g-${n}` }] };
      const at = req.ops.findIndex((o) => not(o));
      if (at >= 0) {
        const op = req.ops[at], no = { ok: false, code: 'edit.overlaps-thing', op: at, detail: not(op) }, parent = String(op.in ?? op.node?.parent ?? 'g-1');
        const step = req.aside && stepAside(op, no, { parent, indoors: parent !== 'g-1', close: req.aside.close.includes(at) }); // as the daemon answers
        return { ...no, ...(step ? { aside: { op: at, from: op.at, ...step } } : {}) };
      }
      return { ok: true, names: Object.fromEntries(req.ops.filter((o) => o.name !== undefined).map((o) => [o.name, `g-${++n}`])) };
    },
  };
}
const run = (text, w = worldOf(), more = {}) => runLines(linesOf(text), {
  requestOf, resolve, ask: w.asks, world: async () => ({ nodes: w.nodes, space: w.nodes.map((x) => ({ ...x, pos: x.at.map((v) => v * 1000), rot: [2 ** 30, 0, 0, 0] })), kinds: {}, entries: {}, ground: 'g-1' }), ...more,
});

test('a line is read as a shell reads it; notes, blank lines and the whole command are understood', () => {
  assert.deepEqual(wordsOf(`place eden:sign --title "Ana's stall" --about 'the "best"' a\\ b # no`), ['place', 'eden:sign', '--title', "Ana's stall", '--about', 'the "best"', 'a b']);
  assert.deepEqual(wordsOf("set g-1 4 ''"), ['set', 'g-1', '4', '']);
  assert.deepEqual(linesOf('# the market\n\nplace a --at 1,2\nnode ~/.souls/soul.mjs god place b \\\n  --at 3,4\ngod remove g-7\n'),
    [{ line: 3, words: ['place', 'a', '--at', '1,2'] }, { line: 4, words: ['place', 'b', '--at', '3,4'] }, { line: 6, words: ['remove', 'g-7'] }]);
  assert.match(refusal(() => linesOf('place a\nplace "b')).message, /^line 2: a " is not closed/);
  assert.equal(refusal(() => linesOf('# nothing\n')).code, 'usage');
});

test('god batch: a list is the list, one other word is a file, - or the lines themselves', () => {
  assert.equal(requestOf(['batch', '[{"op":"remove","node":"g-7"}]']).req.ops.length, 1);
  assert.deepEqual(requestOf(['batch', '-']).lines, { from: '-', verb: 'edit', more: {} });
  assert.equal(requestOf(['check', 'batch', 'market.txt']).lines.verb, 'check');
  assert.throws(() => requestOf(['batch']), /a command on each line/);
  assert.throws(() => requestOf(['batch', 'place', 'eden:bench']), /a command on each line/);
});

test('many lines are one edit, each thing with a name of its own, a later one placed by an earlier one\'s title', async () => {
  const w = worldOf();
  const a = await run("place eden:bench --at 1,2 --title 'the bench'\nplace eden:lamp --in g-1 --at 3,4 --row 3 --gap 2\nplace eden:cup --in 'The Bench' --at 0,1,0\nset 'the bench' 20 eden:line\nplace eden:sign --beside 'the bench' --dir w\nremove g-7", w);
  assert.deepEqual([a.ok, a.lines, a.made, a.edits, a.refused, a.ids], [true, 6, 6, 1, undefined, { 'the bench': 'g-101' }]);
  const { ops } = w.sent[0];
  assert.deepEqual(ops.map((o) => [o.op, o.name]), [['place', 1], ['place', 2], ['place', 3], ['place', 4], ['place', 5], ['set', undefined], ['place', 6], ['remove', undefined]]);
  assert.deepEqual([ops[4].in, ops[5].node, ops[6].at], [1, 1, [0, 0, 2000]], 'the cup is in the bench of this edit, the sign a metre west of it');
  assert.ok(ops.every((o) => !('own' in o)));
});

test('a line is read as a command alone is: its words, its points, its colour; what a line removes is asked about first', async () => {
  const w = worldOf(), a = await run("place eden:bench 3,4\nplace eden:lamp --at '(1, 2)' --yaw 90 --colour red", w);
  assert.deepEqual([a.ok, a.made, a.refused], [true, 2, undefined], JSON.stringify(a));
  assert.deepEqual(w.sent[0].ops.map((o) => [o.at, o.yaw, o.colour?.length]), [[[3000, 0, 4000], undefined, undefined], [[1000, 0, 2000], 90_000, 1]]);
  assert.equal(w.sent[0].taking, undefined);
  const gone = worldOf();
  await run('remove g-7\nplace eden:bench --at 1,2', gone);
  assert.deepEqual(gone.sent[0].taking, { owned: false, waits: false });
  // a Soul's own things are in one of them: that line is left out and says so, the other goes on
  const held = worldOf(), asks = held.asks;
  held.asks = async (req) => (req.taking && !req.taking.owned && req.ops.some((o) => o.op === 'remove') ? (held.sent.push(req), { ok: false, code: 'remove.holds', detail: 'a table. A Soul\'s own: a cup' }) : asks(req));
  const b = await run('remove g-7\nplace eden:bench --at 1,2', held);
  assert.deepEqual([b.made, b.refused?.map((r) => [r.line, r.code])], [1, [[1, 'remove.holds']]], JSON.stringify(b));
});

test('what the world refuses is left out and named with its line, with the lines that need it; the rest is made', async () => {
  const w = worldOf((o) => (o.kind === 'eden:barrel' ? 'it would stand through the table; free spot: (6.00, 0.00, 5.00) m' : null));
  const a = await run("place eden:bench --at 1,2\nplace eden:barrel --at 5,5 --title barrel\nplace eden:cup --near barrel\nplace eden:barrel --at 6,6\nplace eden:lamp --at 9,9", w);
  assert.deepEqual([a.ok, a.made, a.edits], [true, 2, 1]);
  assert.deepEqual(a.refused.map((r) => [r.line, r.code]), [[2, 'edit.overlaps-thing'], [3, 'batch.needs'], [4, 'edit.overlaps-thing']]);
  assert.match(a.refused[0].detail, /free spot/);
  assert.match(a.refused[1].detail, /"barrel", which line 2 was to place/);
  const none = await run('place eden:barrel --at 5,5', worldOf(() => 'no'));
  assert.deepEqual([none.ok, none.code, none.made], [false, 'edit.overlaps-thing', 0]);
});

test('a kind nobody knows is its lines\'; another refusal that names no operation is found by halves', async () => {
  const w = worldOf(), asks = w.asks;
  w.asks = async (r) => (r.ops.some((o) => o.kind === 'eden:nn') ? { ok: false, code: 'edit.kind-unknown', detail: 'eden:nn: no kind of that name here', choices: ['eden:one'] }
    : r.ops.some((o) => o.kind === 'eden:odd') ? { ok: false, code: 'edit.batch', detail: 'odd' } : asks(r));
  const a = await run('place eden:a --at 1,2\nplace eden:nn --at 2,2\nplace eden:b --at 3,2\nplace eden:odd --at 4,2\nplace eden:nn --at 5,2\nplace eden:c --at 6,2', w);
  assert.deepEqual([a.ok, a.made, a.refused.map((r) => [r.line, r.code]), a.refused[0].choices], [true, 3, [[2, 'edit.kind-unknown'], [4, 'edit.batch'], [5, 'edit.kind-unknown']], ['eden:one']]);
});

test('a refusal that is no line\'s fault stops there; nothing not answered is sent again', async () => {
  let n = 0;
  const w = { nodes: [ground], asks: async () => { n++; return { ok: false, code: 'edit.unanswered', detail: 'no answer in time' }; } };
  const a = await run('place a --at 1,2\nplace b --at 3,4', w);
  assert.deepEqual([a.ok, a.code, a.detail, n], [false, 'edit.unanswered', 'no answer in time; nobody knows whether lines 1 to 2 were made: `describe` before you send them again', 1]);
});

test('a line laid along a path goes in its turn, and what comes after can name it', async () => {
  const w = worldOf();
  const a = await run("place eden:bench --at 1,2\nplace eden:pier --path '[[0,0],[0,9]]' --width 4 --title 'the pier'\nplace eden:lamp --in 'the pier' --at 0,2,0", w);
  assert.deepEqual([a.ok, a.made, a.edits, w.sent.map((r) => (r.world ? 'world' : r.ops.length))], [true, 3, 3, [1, 'world', 1]]);
  assert.equal(w.sent[2].ops[0].in, a.ids['the pier']);
  assert.match(a.undo, /3 edits/);
  assert.equal(a.walked.length, 1);
});

test('lines that cannot go together are all named before anything is sent', async () => {
  const w = worldOf();
  const no = await run('place eden:bench --at 1,2\nlook 3,4\nplace eden:bench\nmove g-7 --in g-1 --at 1,1\nundo', w).then(() => null, (e) => e);
  assert.equal(no.code, 'batch.lines');
  assert.deepEqual(no.lines.map((l) => l.line), [2, 3, 4, 5]);
  assert.match(no.lines[1].detail, /where does eden:bench go/);
  assert.equal(w.sent.length, 0);
  assert.equal(refusal(() => readable(linesOf('place a --at 1,2'), requestOf)), null);
});

test('more than one edit holds goes as two; check sends nothing to be made', async () => {
  const w = worldOf(), a = await run(Array.from({ length: 300 }, (_, i) => `place eden:bench --at ${i},0`).join('\n'), w);
  assert.deepEqual([a.made, a.edits, w.sent.map((r) => r.ops.length)], [300, 2, [150, 150]]);
  const c = worldOf(), b = await run('place eden:bench --at 1,2 --title x', c, { verb: 'check' });
  assert.deepEqual([b.ok, b.ready, b.made, b.ids, c.sent[0].op], [true, 1, undefined, undefined, 'check']);
});

test('a batch of more than one edit is one build: one undo takes it back; not inside a build of somebody\'s own', async () => {
  const lines = Array.from({ length: 300 }, (_, i) => `place eden:bench --at ${i},0`).join('\n'), w = worldOf();
  const a = await run(lines, w, { many: 'many-x' });
  assert.deepEqual([a.edits, a.undo, w.sent.map((r) => r.build)], [2, '2 edits: god undo --build many-x takes all back', ['many-x', 'many-x']]);
  const two = worldOf(), b = await run('place eden:bench --at 1,2\nplace eden:footpath --path [[0,0],[9,0]]', two, { many: 'many-x' });
  assert.deepEqual([b.edits, b.undo, two.sent.map((r) => r.build)], [2, '2 edits: god undo --build many-x takes all back', ['many-x', 'many-x']]);
  const one = worldOf(), c = await run('place eden:bench --at 1,2', one, { many: 'many-x' });
  assert.deepEqual([c.undo, one.sent[0].build], [undefined, undefined]);
  const own = worldOf(), d = await run(lines, own, { many: 'many-x', more: { build: 'barn', step: 'floor' } });
  assert.deepEqual([d.undo, own.sent.map((r) => r.build)], ['2 edits: god undo 2 times takes all back', ['barn', 'barn']]);
  // soulsimulation/soulsimulation#12198: kept as one by the daemon, one undo takes them all, in somebody's own build too
  const asked = [], kept = worldOf(), e = await run(lines, { ...kept, asks: async (r) => { asked.push(r); return r.op === 'as-one' ? { ok: true } : { ...await kept.asks(r), sequence: asked.length }; } }, { many: 'many-x', more: { build: 'barn', step: 'floor' } });
  assert.deepEqual([e.undo, asked.at(-1)], ['2 edits: god undo takes all back', { op: 'as-one', sequences: [1, 2], what: 'a batch of 300 lines' }]);
});

test('the third edit in a row sent by itself is answered with the three as one, and what it gives reads back', () => {
  const said = singles(), one = ['place', 'eden:bench', '--at', '1,2', '--title', "Ana's \"long\" bench"];
  assert.deepEqual([said(lineFrom(one), 0), said('set a-1 lit true', 1000)], [{}, {}]);
  const { as_one } = said('remove a-2', 2000), quoted = as_one.match(/god batch '([^]*)'$/)[1].replaceAll("'\\''", "'");
  assert.deepEqual(linesOf(quoted).map((l) => l.words), [one, ['set', 'a-1', 'lit', 'true'], ['remove', 'a-2']]);
  assert.deepEqual(said('remove a-3', 3000), {}, 'not at each one after it');
  assert.deepEqual([said(null, 4000), said('a', 5000), said('b', 6000)], [{}, {}, {}], 'a batch starts the count again');
  assert.deepEqual([said('c', 200_000), said('d', 201_000)], [{}, {}], 'and so does a pause');
});

test('a thing on the ground in another\'s way takes the free spot beside it, once, and the answer says so; a farther one is left out', async () => {
  const says = { '5000,5000': '(6.00, 0.00, 5.50)', '9000,9000': '(13.00, 0.00, 9.00)', '20000,20000': '(21.00, 0.00, 20.00)', '21000,20000': '(21.50, 0.00, 20.00)' };
  const w = worldOf((o) => (says[`${o.at?.[0]},${o.at?.[2]}`] ? `it would stand through the table (g-7) at (5.0, 0.0, 5.0) m; free spot: ${says[`${o.at[0]},${o.at[2]}`]} m` : null));
  const a = await run('place eden:barrel --at 5,5 --title barrel\nplace eden:barrel --at 9,9\nplace eden:crate --at 20,20\nplace eden:cup --in barrel --at 0,1,0\nplace eden:lamp --at 1,1', w);
  assert.deepEqual([a.made, a.edits], [3, 1]);
  assert.deepEqual(a.shifted, [{ line: 1, said: 'place eden:barrel --at 5,5 --title barrel', from: [5, 5], at: [6, 5.5], by_m: 1.12 }]);
  assert.deepEqual(a.refused.map((r) => r.line), [2, 3], 'four metres off is another place; a spot refused again is not tried on and on');
  assert.deepEqual(w.sent.at(-1).ops[0].at, [6000, 0, 5500]);
  const row = await run('place eden:barrel --in g-1 --at 5,0,5 --row 2 --gap 2\nplace eden:cup --in g-7 --at 5,0,5', worldOf(() => 'through the table; free spot: (4.50, 0.00, 5.00) m'));
  assert.equal(row.shifted, undefined, 'nor a row, nor what stands in another thing');
  const near = '(5.00, 0.00, 6.00)', taken = () => worldOf((o) => (o.at?.[2] === 5000 ? `through the table; free spot: ${near} m` : null));
  const move = await run('move g-7 --at 5,5', taken());
  assert.deepEqual([move.made, move.shifted?.[0].at], [1, [5, 6]], 'a move too');
  for (const text of ['place eden:barrel --at 5,5 --exact', 'place eden:barrel --beside g-7 --dir s --dist 0']) assert.deepEqual([(await run(text, taken())).shifted, (await run(text, taken())).made], [undefined, 0], text);
  assert.equal((await run('place eden:barrel --at 5,5', taken(), { exact: true })).made, 0, 'nor any line of a batch --exact');
  const faces = await run('place eden:chair --at 5,5 --facing g-7', taken());
  assert.deepEqual([faces.made, faces.shifted.length], [1, 1]);
});

test('a thing put into one that takes none stands at that spot in what that stands in, also one an earlier line makes', async () => {
  const none = (o) => (o.op === 'place' && ['1', 'g-7'].includes(String(o.in)) ? 'eden:table does not admit eden:cup (slot None)' : null);
  const w = worldOf(), asks = w.asks;
  w.asks = async (req) => {
    const at = (req.ops ?? []).findIndex(none);
    return at < 0 ? asks(req) : { ok: false, code: 'edit.child-not-admitted', op: at, detail: none(req.ops[at]) };
  };
  const a = await run('place eden:shelf --at 1,2 --title shelf\nplace eden:cup --in shelf --at 0.5,1.2,0\nplace eden:cup --in g-7 --at 0,0.8,0', w);
  assert.deepEqual([a.made, a.edits, a.refused], [3, 1, undefined], JSON.stringify(a));
  assert.deepEqual(a.stands, [{ line: 2, in: 'g-1', at: [1.5, 1.2, 2], not_in: '1' }, { line: 3, in: 'g-1', at: [5, 0.8, 5], not_in: 'g-7' }]);
  assert.match(a.note, /no part of it/);
  const room = worldOf();
  room.nodes.push({ id: 'g-8', kind: 'eden:room@1', parent: 'g-1', at: [0, 0, 0] });
  const asked = room.asks;
  room.asks = async (req) => (req.ops?.[0]?.in === 'g-8' ? { ok: false, code: 'edit.child-not-admitted', op: 0, detail: 'no' } : asked(req));
  const no = await run('place eden:tree --in g-8 --at 0,0,0\nplace eden:cup --at 1,1', room);
  assert.deepEqual([no.made, no.refused.map((r) => [r.line, r.code]), no.stands], [1, [[1, 'edit.child-not-admitted']], undefined]);
});

test('a line finds a thing where an earlier line puts it, and not where an earlier line takes it away', async () => {
  const w = worldOf();
  const a = await run('move g-7 --at 20,20\nplace eden:chair --beside g-7 --dir w\nremove g-7\nplace eden:cup --beside g-7 --dir w', w);
  assert.deepEqual([a.made, a.refused.map((r) => r.line)], [3, [4]]);
  assert.deepEqual(w.sent.at(-1).ops[1].at, [19000, 0, 20000]);
});

test('a line that would put a thing into what another belongs to goes alone; the rest is made (soulsimulation/soulsimulation#11684)', async () => {
  const w = worldOf();
  w.nodes.push({ id: 'g-8', kind: 'eden:cup@1', parent: 'g-7', at: [0, 700, 0] }, { id: 'g-9', kind: 'eden:cup@1', parent: 'g-1', at: [0, 0, 0] });
  const a = await run('move g-9 --beside g-8 --dir w\nplace eden:chair --beside g-7 --dir w', w);
  assert.deepEqual([a.made, a.refused.map((r) => [r.line, r.code])], [1, [[1, 'batch.line']]]);
  assert.deepEqual(w.sent.filter((r) => r.op === 'edit').map((r) => r.ops.map((o) => o.op)), [['place']]);
});

test('of an edit nobody answered it is not said that it was not made; a line that needs one not made says so, in any edit after it', async () => {
  const pier = "place eden:pier --path '[[0,0],[0,9]]' --width 4 --title pier\nplace eden:lamp --in pier --at 0,2,0\nplace eden:cup --at 1,1", late = worldOf(), not = worldOf(), gone = worldOf(), half = worldOf();
  const asks = late.asks, no = not.asks, away = gone.asks;
  late.asks = async (r) => (r.world ? { ok: false, code: 'edit.unanswered', detail: 'late' } : asks(r));
  const a = await run(pier, late);
  assert.deepEqual([a.ok, a.made, a.unsure, a.refused, late.sent.length], [false, 0, [1], undefined, 0]);
  assert.match(a.detail, /nobody knows whether line 1 was made.*; 2 lines not made$/);
  not.asks = async (r) => (r.world ? { ok: false, code: 'edit.overlaps-thing', detail: 'no' } : no(r));
  const b = await run(pier, not);
  assert.deepEqual([b.made, b.refused.map((r) => [r.line, r.code])], [1, [[1, 'edit.overlaps-thing'], [2, 'batch.needs']]]);
  gone.asks = async (r) => { if (!r.world) throw Object.assign(new Error('the program does not answer'), { code: 'daemon-not-answering' }); return away(r); };
  const c = await run(pier, gone);
  assert.deepEqual([c.ok, c.code, c.made, c.unsure, Object.keys(c.ids)], [false, 'daemon-not-answering', 1, [2, 3], ['pier']], 'what is made is told');
  // soul#849: the same list again would make its first lines twice
  const some = half.asks;
  half.asks = async (r) => (r.world ? some(r) : { ok: false, code: 'edit.not-done', detail: 'nothing of this edit was done' });
  const d = withFix(await run(pier, half));
  assert.deepEqual([d.ok, d.code, d.made, d.unsure], [false, 'edit.not-done', 1, undefined]);
  assert.match(d.fix, /^what it made before that stands: one `undo` takes it back, then send the same again/);
  assert.equal(withFix({ ok: false, code: 'edit.not-done' }).fix, 'send the same command again');
  // no copy of the world midway through a list (its client started again): what was made stands, so the same again would make it twice
  for (const [undo, back] of [[{}, 'one `undo`'], [{ undo: 'god undo --build a' }, '`undo` as said']]) {
    const { fix } = withFix({ ok: false, code: 'edit.no-copy', made: 3, ...undo });
    assert.ok(fix.startsWith(`what it made before that stands: ${back} takes it back`), fix);
  }
  assert.match(withFix({ ok: false, code: 'edit.no-copy' }).fix, /^nothing was sent: run the same command again/);
});

test('of two things with one title a line means the newer one, whichever edit made it; a refused operation that is no line\'s stops nothing', async () => {
  const w = worldOf(), a = await run("place eden:bench --at 1,1 --title seat\nplace eden:pier --path '[[0,0],[0,9]]' --width 4\nplace eden:bench --at 9,9 --title seat\nset seat lit true", w);
  assert.equal(w.sent[2].ops[1].node, 1); assert.equal(a.made, 4);
  const x = worldOf(), asks = x.asks;
  x.asks = async (r) => (r.ops.some((o) => o.op === 'move') ? { ok: false, code: 'edit.overlaps-thing', op: 7, detail: 'a place that rides along' } : asks(r));
  const b = await run('move g-7 --at 1,1\nplace eden:b --at 3,4', x);
  assert.deepEqual([b.made, b.refused.map((r) => r.line)], [1, [1]]);
});

test('an edit held until a Soul has moved is told as held, not as made', async () => {
  const w = worldOf();
  w.asks = async () => ({ ok: true, sent: false, held: 3, say: 'held: sent when Ana has moved' });
  const a = await run('place a --at 1,2\nplace b --at 3,4', w, { more: { whenClear: {} } });
  assert.deepEqual([a.ok, a.made, a.edits, a.held], [true, 0, 0, [{ held: 3, lines: [1, 2], say: 'held: sent when Ana has moved' }]]);
});

test('a line whose state is unknown is named and the rest is made; what is made is told when the copy cannot be asked any more', async () => {
  const finish = async (ops) => { const o = ops.find((x) => x.value === 'blue'); if (o) throw Object.assign(new Error(`${o.node} has no state blue`), { code: 'state.unknown' }); return ops; };
  const w = worldOf(), a = await run('place a --at 1,2\nplace b --at 3,4\nset g-7 lit blue\nplace c --at 5,6\nset g-7 lit true', w, { finish });
  assert.deepEqual([a.ok, a.made, a.edits, a.refused.map((r) => [r.line, r.code])], [true, 4, 1, [[3, 'state.unknown']]]);
  let n = 0;
  const v = worldOf(), b = await run("place a --at 1,2 --title t\nplace eden:pier --path '[[0,0],[0,9]]' --width 4\nplace c --at 5,6", v, {
    world: async () => { if (n++) throw Object.assign(new Error('the program does not answer'), { code: 'daemon-not-answering' }); return { nodes: v.nodes, space: [], kinds: {}, entries: {}, ground: 'g-1' }; } });
  assert.deepEqual([b.ok, b.code, b.made, Object.keys(b.ids), b.detail], [false, 'daemon-not-answering', 2, ['t'], 'the program does not answer; 1 lines not made']);
});

test('what an edit did beside its lines is told, of every edit of the list, as a command alone tells it (soulsimulation/soulsimulation#11699)', async () => {
  const w = worldOf(), told = { ...w, asks: async (req) => { const a = await w.asks(req), says = req.world ? 'laid 1 path' : '3 things on it went along: a, b, c'; return a.ok ? { ...a, [req.op === 'check' ? 'would' : 'did']: says } : a; } };
  const list = 'move g-7 --at 20,20\nplace eden:chair --at 1,1';
  assert.equal((await run(list, told)).did, '3 things on it went along: a, b, c');
  assert.equal((await run(list, told, { verb: 'check' })).would, '3 things on it went along: a, b, c');
  assert.equal((await run(`${list}\nplace eden:pier --path '[[0,0],[0,9]]' --width 4`, told)).did, '3 things on it went along: a, b, c; laid 1 path');
  assert.equal('did' in await run(list), false, 'nothing said where nothing was');
});

test('a house nobody can walk into is told of whichever edit of the lines placed it (soulsimulation/soulsimulation#11591)', async () => {
  const w = worldOf(), asks = w.asks, shut = (id) => ({ id, kind: 'eden:cottage', at: [0, 0, 0] });
  const a = await run("place eden:cottage --at 40,2\nplace eden:road --path '[[0,0],[9,0]]' --width 3\nplace eden:cottage --at 80,2", { ...w, asks: async (req) => {
    const said = await asks(req), first = Object.values(said.names ?? {})[0];
    return req.ops?.some((o) => o.kind === 'eden:cottage') ? { ...said, no_way_in: [shut(first)], no_way_in_more: 1, in_air: [{ id: first }], in_air_more: 2, furnish: `furnish ${first}` } : said;
  } });
  const houses = w.sent.filter((r) => r.ops?.some((o) => o.kind === 'eden:cottage')).length;
  assert.deepEqual([a.ok, a.made, a.no_way_in?.length, a.no_way_in_more], [true, 3, houses, houses], JSON.stringify(a));
  assert.deepEqual([a.in_air?.length, a.in_air_more], [houses, 2 * houses], 'and so is what hangs in the air');
  assert.equal(a.furnish.split('; ').length, houses, 'a batch leaves its houses empty and says how each is furnished');
});

// soulsimulation/soulsimulation#11608: another word for a command, a flag left out, a colour said with the place.
test('a line with another word for a command goes with the others; how a word was read is said once, by line; a colour counts as one more', async () => {
  const VERBS = ['place', 'move', 'set', 'remove', 'clone'], meant = (w) => asMeant(flagsApart(w), VERBS), w = worldOf();
  const a = await run("add eden:table 3,4 --label counter\nplace eden:cup --in counter --at 0,1,0\nplace eden:stool --at=8,4 --color red\ndelete g-7\nplace eden:bench --at 1,1", w, { meant });
  assert.deepEqual([a.ok, a.made, a.edits, a.ids], [true, 5, 1, { counter: 'g-101' }], JSON.stringify(a));
  const { ops } = w.sent[0];
  assert.deepEqual([ops[0].at, ops[1].in, ops[2].colour, ops[3]], [[3000, 0, 4000], 1, [[null, '#c0392b']], { op: 'remove', node: 'g-7' }]);
  assert.match(a.read_as, /^line 1: add as `place .*; line 3: .*red as #c0392b; line 4: delete as `remove g-7`$/);
  assert.equal(a.read_as.includes('line 5'), false);
  const plan = [], near = await run('place eden:lamp 1,1 --title lamp\nplace eden:stool --near lamp', worldOf(), { meant, world: async ({ planned }) => { plan.push(planned); return { nodes: [ground, table], space: [ground, table].map((x) => ({ ...x, pos: x.at.map((v) => v * 1000), rot: [2 ** 30, 0, 0, 0] })), kinds: {}, entries: {}, ground: 'g-1' }; } });
  assert.deepEqual([near.made, plan[0]], [2, true]);
  const many = worldOf(), red = await run(Array.from({ length: 200 }, (_, k) => `place eden:cup --at ${k},1 --colour red`).join('\n'), many, { meant });
  assert.deepEqual([red.made, red.edits, many.sent.map((r) => r.ops.length)], [200, 2, [100, 100]], '200 things and 200 colours');
  const wrong = refusal(() => readable(linesOf('place eden:cup --at 1,1\nfrobnicate g-1'), requestOf));
  assert.deepEqual(wrong.lines.map((l) => l.line), [2]);
  const taken = worldOf((o) => (o.at?.[0] === 3000 ? 'free spot: (3.40, 0.00, 4.00) m' : null)), moved = await run('place eden:cup 3,4', taken, { meant });
  assert.deepEqual([moved.shifted[0].at, moved.free, moved.shifted[0].free], [[3.4, 4], undefined, undefined]);
});

test('a street whose stalls each need their third spot is still made: those tries do not use up what the list may be refused', async () => {
  const w = worldOf(), asks = w.asks, spot = (z) => ({ to: [0, 0, z], by_mm: Math.abs(z) });
  w.asks = async (req) => {
    const at = req.ops.findIndex((o) => o.at[2] !== 700);
    if (at < 0) return asks(req);
    w.sent.push(req);
    return { ok: false, code: 'edit.overlaps-thing', op: at, detail: 'taken', aside: { op: at, from: req.ops[at].at, ...spot(500), next: [spot(600), spot(700)] } };
  };
  const a = await run(Array.from({ length: 25 }, (_, k) => `place eden:stall --at ${k * 3},0`).join('\n'), w);
  assert.deepEqual([a.ok, a.made, a.refused], [true, 25, undefined], JSON.stringify(a).slice(0, 300));
});

test('a line that colours a part its thing has not is left out by its number, and the rest is made as one edit', async () => {
  const w = worldOf(), put = (ops, id) => ops.find((o) => o.op === 'place' && o.name === id);
  // as the daemon finishes a batch (`batchFor`): the colours of what it places, then the parts the page paints
  const ask = async (req) => { const { ops } = painting(req.ops, undefined, () => undefined), p = paintedOps(ops, { kindOf: (id) => put(ops, id)?.kind }); return p.ok === false ? { ...p, sent: false, local: true } : w.asks({ ...req, ops: p.ops }); };
  const a = await run(Array.from({ length: 25 }, (_, k) => `place eden:stool --at ${k},1 --colour ${k === 12 ? 'door=red' : 'red'}`).join('\n'), w, { ask });
  assert.deepEqual([a.ok, a.made, a.edits], [true, 24, 1], JSON.stringify(a));
  assert.deepEqual(a.refused.map((r) => [r.line, r.code]), [[13, 'recolor.no-part']]);
  assert.match(a.refused[0].detail, /^eden:stool has no part door .*it has seat, wood/, 'no number that nobody gave it');
  const row = await run('place eden:stool --at 0,0 --row 200 --gap 1 --colour red\nplace eden:cup --at 1,5', worldOf(), { ask });
  assert.match(row.refused[0].detail, /400 operations.*Send it by itself/);
});

// The page's own example (help batches): a stool beside a market stall, which is 2.4 m wide, stood in it at 1 m.
test('--beside with no --dist is clear of what is beside: 1 m, or more for something larger; --dist is as asked', async () => {
  const size = (kind, x, z) => ({ kind, geometry: { bounds_mm: [x, 900, z] } });
  const entries = { 'eden:market_stall': size('eden:market_stall', 2400, 1400), 'eden:stool': size('eden:stool', 360, 360), 'eden:bench': size('eden:bench', 1600, 550) };
  const w = worldOf();
  const at = async (...lines) => {
    const sent = [], ask = async (q) => { if (q.op === 'edit') sent.push(...q.ops); return w.asks(q); };
    const a = await runLines(linesOf(lines.join('\n')), { requestOf, resolve, ask, world: async ({ planned }) => ({ nodes: w.nodes, ...(planned ? { space: w.nodes.map((x) => ({ ...x, pos: x.at.map((v) => v * 1000), rot: [2 ** 30, 0, 0, 0] })) } : {}), kinds: {}, entries, ground: 'g-1' }) });
    assert.equal(a.ok, true, JSON.stringify(a));
    return sent.filter((o) => o.op === 'place').at(-1).at;
  };
  const stall = 'place eden:market_stall --at 65,53 --title "fruit stall"';
  assert.deepEqual(await at(stall, 'place eden:stool --beside "fruit stall" --dir w'), [63600, 0, 53000], '1.2 m of stall, 0.18 m of stool');
  assert.deepEqual(await at(stall, 'place eden:stool --beside "fruit stall" --dir n'), [65000, 0, 52000], 'along its short side 1 m is clear');
  assert.deepEqual(await at(stall.replace(' --title', ' --yaw 1.5708 --title'), 'place eden:stool --beside "fruit stall" --dir n'), [65000, 0, 51600], 'the stall turned');
  assert.deepEqual(await at(stall, 'place eden:bench --beside "fruit stall" --dir w'), [62900, 0, 53000], 'the thing\'s own size counts');
  assert.deepEqual(await at(stall, 'place eden:bench --beside "fruit stall" --dir w --yaw 1.5708'), [63500, 0, 53000], 'as it is turned');
  assert.deepEqual(await at(stall, 'place eden:stool --beside "fruit stall" --dir w --dist 0.5'), [64500, 0, 53000], 'as asked');
  assert.deepEqual(await at('place eden:stool --at 5,5 --title s', 'place eden:stool --beside s'), [6000, 0, 5000]);
});
test('a line with --through stands where it was put or is refused; a refused line says how it is meant so, and what the world put into a house is said (soulsimulation/soulsimulation#11654)', async () => {
  const w = worldOf((o) => (o.kind === 'eden:trunk' ? 'it would stand through the table; free spot: (5.50, 0.00, 5.00) m' : null)), asks = w.asks;
  w.asks = async (r) => { const a = await asks(r); return a.ok === false ? { ...a, fix: 'say it' } : { ...a, housed: [{ in: 'g-5' }] }; };
  const a = await run('place eden:trunk --at 5,5 --through\nplace eden:lamp --at 9,9 --through', w);
  assert.deepEqual([a.made, a.refused.map((r) => [r.line, r.fix]), a.shifted, a.housed], [1, [[1, 'say it']], undefined, [{ in: 'g-5' }]]);
  assert.deepEqual(w.sent[0].ops.map((o) => o.through), [true, true]);
});
