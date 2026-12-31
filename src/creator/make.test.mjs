// soulsimulation/soulsimulation#10091: a kind of one's own from one that exists.
import { strict as assert } from 'node:assert';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DEFAULT_PKG } from '../daemon/client.mjs';
import { boxOf, shapesOf, topOf } from './kind.mjs';
import { asOwn, makeOf, makeRecord, runMake, sendInstead, sized, spotsOn, withFullNames } from './make.mjs';
import { placeAdopted } from './souls-god.mjs';

const KINDS = fileURLToPath(new URL('../../kit/share/content/kinds', import.meta.url));
const slat = (z) => ({ kind: 'extrude', at: [0, 433, z], polygon: [[-785, -50], [785, -50], [785, 50], [-785, 50]], h: 15, tint: 'wood' });
const leg = (x) => ({ kind: 'box', at: [x, 220, 0], size: [40, 420, 470], tint: 'iron' });
const bench = { format: 'souls-entry/1', kind: 'eden:bench', owner: 'thing', geometry: { bounds_mm: [1600, 870, 550] },
  points: { front_left: { role: 'stand', at_mm: [-400, 0, 575] }, front_right: { role: 'stand', at_mm: [400, 0, 575] }, grip: { role: 'grip', at_mm: [785, 440, 0] } },
  slots: { left: { admits: 'body', posture: 'sit', most: 1, at_mm: [-400, 465, 20], stand: 'front_left' }, right: { admits: 'body', posture: 'sit', most: 1, at_mm: [400, 465, 20], stand: 'front_right' } },
  forms: { sit: { who: 'anyone' } }, looks: { model: 'look:bench', shape: { palette: { wood: '#9a6b46', iron: '#2f3633' }, shapes: [leg(-720), leg(720), slat(-160), slat(0), slat(160)] } },
  text: { card: 'A wooden bench with room for two.' }, card: { text: 'card', category: 'seating' } };
const lantern = { format: 'souls-entry/1', kind: 'eden:lantern', geometry: { bounds_mm: [200, 300, 200] }, state: { lit: { type: 'bool', default: false } },
  looks: { shape: { palette: { iron: '#111111', glow: '#ffcc66' }, shapes: [{ kind: 'cyl', at: [0, 150, 0], r: 100, h: 300, tint: 'iron', role: 'lid', pivot: [0, 0, 0] }, { kind: 'sphere', at: [0, 150, 0], r: 60, tint: 'glow', when: '@lit' }] } } };
const library = [bench, lantern], other = (n) => library.find((e) => e.kind === n || e.kind.endsWith(`:${n}`)) ?? null;
const make = (...words) => makeRecord(makeOf(['--name', 'mine:thing', '--like', 'bench', ...words]), bench, { other }).record;
const refused = (code, ...words) => assert.throws(() => make(...words), (e) => e.code === code, code);

test('a longer bench: its slats grow, its legs keep their thickness, four sit evenly on it and stand before it', () => {
  const r = make('--width', '3', '--seats', '4');
  assert.deepEqual(r.geometry.bounds_mm, [3000, 870, 550]);
  const [left, , plank] = shapesOf(r);
  assert.equal(left.size[0], 40);
  assert.ok(left.at[0] < -1300);
  assert.equal(Math.round(boxOf(plank).hi[0]), 1472 + 30, 'and its rounded edge');
  assert.deepEqual(Object.values(r.slots).map((s) => s.at_mm), [[-1050, 465, 20], [-350, 465, 20], [350, 465, 20], [1050, 465, 20]]);
  for (const s of Object.values(r.slots)) assert.deepEqual([r.points[s.stand].at_mm[0], r.points[s.stand].at_mm[2]], [s.at_mm[0], 575]);
  assert.equal(r.points.front_left, undefined);
  assert.deepEqual(r.forms, bench.forms);
  assert.equal(r.looks.model, undefined, 'the library\'s look by its name is not this one\'s');
  assert.deepEqual(r.card.synonyms.map((k) => r.text[k]), ['bench']);
  assert.equal(r.text.card, 'A thing.', 'the old card\'s "room for two" would be untrue');
});

test('soulsimulation/soulsimulation#11032: a kind from one with a pattern, words or an arc keeps them, and one added too; an arc its shape does not read is left out', () => {
  const [first, ...more] = bench.looks.shape.shapes, odd = { ...bench, looks: { ...bench.looks, shape: { ...bench.looks.shape, shapes: [{ ...first, pattern: 'planks', faces: [{ side: 'top', text: 'IVY', w: 30, h: 100 }], round: 0, arc: 90000 }, { kind: 'cyl', at: [0, 200, 0], r: 50, h: 400, arc: 90000 }, { kind: 'torus', at: [0, 200, 0], r: 50, r2: 10, arc: 90000 }, ...more] } } };
  const { record } = makeRecord(makeOf(['--name', 'mine:thing', '--like', 'bench', '--with', 'bench@0,0.87,0']), odd, { other: () => odd });
  const has = (k, kind) => shapesOf(record).filter((s) => s[k] !== undefined && (!kind || s.kind === kind)).length;
  assert.deepEqual([shapesOf(record).length, has('pattern'), has('faces'), has('arc', 'cyl'), has('arc', 'torus'), has('arc', first.kind)], [14, 2, 2, 2, 2, 0]);
});

test('seats alone make it longer; too many for a length are refused with the length they need', () => {
  assert.equal(make('--seats', '3').geometry.bounds_mm[0], 2400);
  assert.throws(() => make('--width', '1.6', '--seats', '6'), (e) => e.code === 'make.seats-too-close' && /at least 2\.9 m/.test(e.message));
  assert.throws(() => makeRecord(makeOf(['--name', 'mine:l', '--like', 'lantern', '--seats', '2']), lantern), (e) => e.code === 'make.no-seat');
});

test('colours by part or whole, parts left out, and a part that is not there', () => {
  assert.equal(make('--colour', 'iron=#aa0000').looks.shape.palette.iron, '#aa0000');
  assert.equal(make('--colour', '#2f6fb5').looks.shape.palette.wood, '#2f6fb5');
  assert.equal(shapesOf(make('--without', 'iron')).length, 3);
  refused('make.no-part', '--colour', 'cushion=#aa0000');
  refused('make.no-part', '--without', 'arms');
});

test('soulsimulation/soulsimulation#11731: a copy says which library thing it was made like, for what that does by itself; a copy of the copy says the first', () => {
  const r = make('--width', '3'), again = makeRecord(makeOf(['--name', 'mine:other', '--like', 'mine:thing']), r, { other }).record;
  assert.deepEqual([r.looks.like, again.looks.like], ['eden:bench', 'eden:bench']);
  assert.equal(make('--with', 'lantern@0.5,0.45,0').looks.like, 'eden:bench', 'what is added to it changes nothing of that');
  const { model: _m, ...looks } = bench.looks, own = { ...bench, kind: 'yours:bench', looks };
  assert.equal('like' in makeRecord(makeOf(['--name', 'mine:third', '--like', 'yours:bench']), own, { other }).record.looks, false, 'one drawn by its maker is like nothing of the library');
});

test('another kind\'s look is added as it is at first, its colours under names of their own', () => {
  const r = make('--with', 'lantern@0.5,0.45,0'), added = shapesOf(r).at(-1);
  assert.equal(shapesOf(r).length, 6, 'the light it shows when lit is left out');
  assert.deepEqual([added.at, added.role, added.pivot, added.tint], [[500, 600, 0], undefined, undefined, 'iron_2']);
  assert.deepEqual([r.looks.shape.palette.iron, r.looks.shape.palette.iron_2], ['#2f3633', '#111111']);
  refused('make.unknown-kind', '--with', 'spaceship@0,1,0');
  // #11583: with no spot it stands on the top, and the answer says where; a kind without a level top asks for one
  const onTop = makeRecord(makeOf(['--name', 'mine:a', '--like', 'bench', '--with', 'lantern']), bench, { other });
  assert.deepEqual([onTop.added, shapesOf(onTop.record).at(-1).at], [[{ kind: 'eden:lantern', at: onTop.added[0].at, on_top: true }], shapesOf(make('--with', `lantern@${onTop.added[0].at.join(',')}`)).at(-1).at]);
  assert.equal(onTop.added[0].at[1], topOf(bench).y / 1000);
  assert.throws(() => makeRecord(makeOf(['--name', 'mine:a', '--like', 'bench', '--with', 'eden:lamp_pole@0,1,0']), bench, { other, near: (w) => [w] }), (e) => e.near[0] === 'lamp pole');
});

test('a round part that no longer is one is stretched, and an even size keeps every proportion', () => {
  const ball = { kind: 'sphere', at: [0, 500, 0], r: 500, tint: 'a' };
  assert.deepEqual(sized(ball, [2, 1, 1], [1000, 1000, 1000]).scale, [2000, 1000, 1000]);
  assert.deepEqual(sized(ball, [2, 2, 2], [1000, 1000, 1000]), { ...ball, at: [0, 1000, 0], r: 1000 });
  assert.equal(sized(leg(-720), [2, 2, 2], [1600, 870, 550]).size[0], 80);
});

test('what cannot be made is refused by name', () => {
  refused('kind.not-drawn', ...Array.from({ length: 512 }, () => ['--with', 'lantern@0,1,0']).flat());
  assert.throws(() => makeOf(['--name', 'eden:bench', '--like', 'bench']), (e) => e.code === 'make.name');
  assert.throws(() => makeOf(['--like', 'bench']), (e) => e.code === 'usage');
  assert.throws(() => makeOf(['--name', 'mine:a', '--like', 'bench', '--instead', '5', '--place', '--at', '0,0']), (e) => e.code === 'usage');
  assert.throws(() => makeRecord(makeOf(['--name', 'mine:a', '--like', 'x', '--width', '9']), { ...bench, building: {} }), (e) => e.code === 'make.size-fixed');
  assert.throws(() => makeRecord(makeOf(['--name', 'mine:a', '--like', 'x']), { ...bench, looks: { model: 'upload:1' } }), (e) => e.code === 'make.no-shape');
  // A model of one's own is adopted again in the size asked for: twice as wide is twice as high.
  const own = { kind: 'mine:hut', geometry: { bounds_mm: [4000, 3000, 5000] }, looks: { model: 'upload:1' } }, said = (...words) => { try { makeRecord(makeOf(['--name', 'mine:a', '--like', 'x', ...words]), own); } catch (e) { return `${e.code} ${e.message}`; } };
  assert.match(said('--width', '8'), /^make\.no-shape .*god adopt <its file> --name mine:a --height 6$/);
  assert.match(said('--height', '4.5'), /--height 4\.5$/);
  assert.match(said(), /--height <metres>$/);
  assert.match(said('--width', '4.8', '--height', '9'), /--height 9$/, 'a height asked for goes before a width');
  own.slots = { seat: {} };
  assert.match(said('--height', '6'), /--height 6 --like <the same kind as before>, or nobody can use it$/);
});

test('make defines, says what it started from, and puts it where the old one stood in one edit', async () => {
  const home = mkdtempSync(join(tmpdir(), 'souls-make-')), asked = [];
  const world = { nodes: [{ id: 'aabbccdd-1', kind: 'eden:ground@1220', parent: null }, { id: 'aabbccdd-7', kind: 'eden:bench@1220aa', parent: 'aabbccdd-1', fields: {}, pose: { at: [2000000, 0, -3000000], orientation: [1073741824, 0, 0, 0] } }], words: {} };
  const ask = async (r) => {
    asked.push(r);
    if (r.op === 'describe') return { ok: true, nodes: [{ id: 'aabbccdd-7', kind: 'eden:bench@1220aa', parent: 'aabbccdd-1' }] };
    if (r.op === 'fields') return { ok: true, fields: { 145: [['part:wood', 0x2f6fb5]] } };
    if (r.op === 'export') { writeFileSync(r.file, JSON.stringify(world)); return { ok: true }; }
    return { ok: true, sequence: 4 };
  };
  const said = await runMake(makeOf(['--name', 'mine:long', '--like', 'aabbccdd-7', '--seats', '4', '--instead', 'aabbccdd-7']), { home, ask, library: async () => library, place: null,
    instead: async (id, kind, record) => sendInstead(id, kind, record, ask, {}, (e) => ask({ op: 'edit', ...e })) });
  assert.deepEqual([said.ok, said.like, said.parts.wood, said.seats], [true, { kind: 'eden:bench', thing: 'aabbccdd-7' }, '#2f6fb5', 4]);
  const edits = asked.filter((r) => r.op === 'edit').map((r) => r.ops);
  assert.equal(edits[0][0].op, 'define');
  assert.deepEqual(edits[1].map((o) => [o.op, o.node ?? o.kind]), [['remove', 'aabbccdd-7'], ['place', 'mine:long']]);
  assert.deepEqual([edits[1][1].in, edits[1][1].atUm], ['aabbccdd-1', [2000000, 0, -3000000]]);
  assert.equal(JSON.parse(readFileSync(join(home, said.saved), 'utf8')).kind, 'mine:long');
});

test('soulsimulation/soulsimulation#10091: a table made has spots on its top, as the world asks of a creator\'s own kind', () => {
  const table = (y, w = 1200, d = 800, more = {}) => ({ kind: 'mine:t', points: { front: { role: 'stand', at_mm: [0, 0, 700] } }, geometry: { bounds_mm: [w, y, d] }, looks: { shape: { shapes: [{ kind: 'box', at: [0, y - 20, 0], size: [w, 40, d] }] } }, ...more });
  const spots = spotsOn(table(740)), at = Object.values(spots).map((s) => s.at_mm);
  assert.deepEqual(spots.top_1, { admits: 'thing', most: 1, at_mm: [0, 740, 0], fits_mm: [340, 600, 340], stand: 'front' }, 'the middle first');
  assert.equal(at.length, 3);
  assert.ok(at.every(([x, y, z]) => Math.abs(x) <= 500 && y === 740 && Math.abs(z) <= 300));
  assert.equal(Object.keys(spotsOn(table(740, 6000, 6000))).length, 9);
  for (const none of [table(60), table(2600), table(740, 1200, 800, { slots: { seat: { admits: 'body' } } }), table(740, 1200, 800, { building: {} })]) assert.deepEqual(spotsOn(none), {});
  const t0 = Date.now(); spotsOn(table(740, 4_000_000, 4_000_000)); assert.ok(Date.now() - t0 < 1000, 'a lake is no longer a wait');
});

test('soulsimulation/soulsimulation#10091: what its forms make is named in full, as the world asks', () => {
  const bed = { kind: 'mine:bed', forms: { pick: { effects: [{ do: 'create', kind: 'eden:tomato' }, { do: 'set', field: 'stage' }] }, look: {} } };
  const named = withFullNames(bed, ['eden:tomato@1220ab', 'eden:bed@1220cd']);
  assert.deepEqual(named.forms.pick.effects, [{ do: 'create', kind: 'eden:tomato@1220ab' }, { do: 'set', field: 'stage' }]);
  assert.deepEqual(withFullNames(bed, []).forms, bed.forms, 'one the world has not is left for the world to refuse');
});

test('soulsimulation/soulsimulation#10091: what a creator\'s record may not say is left out, and said', () => {
  const shelf = { kind: 'mine:shelf', stock: { books: { kind: 'eden:book', count: 'books', take: 'take' } }, areas: {}, forms: { take: {}, dust: {} } };
  const own = asOwn(shelf);
  assert.deepEqual(own.record, { kind: 'mine:shelf', forms: { dust: {} } });
  assert.equal(own.left_out.length, 2);
  assert.deepEqual(asOwn({ kind: 'mine:a' }).left_out, []);
});

test('soulsimulation/soulsimulation#10091: a copy of a place, which no ground would take, is refused before it is defined', () => {
  assert.throws(() => makeRecord(makeOf(['--name', 'mine:footbridge', '--like', 'bridge', '--width', '6']), { ...bench, kind: 'eden:bridge', owner: 'place' }), (e) => e.code === 'make.place' && /place it as it is/.test(e.message));
});

test('soulsimulation/soulsimulation#10091: a place its forms walk to that only the library may call an area is a standing place', () => {
  const tree = { ...bench, kind: 'eden:tree', slots: undefined, areas: { shade: { at_mm: [0, 0, 1500], radius_mm: 3000 }, top: { at_mm: [0, 800, 0], radius_mm: 100 } }, forms: { go_to_shade: { who: 'anyone', steps: [{ step: 'walk_to', point: 'shade' }] } } };
  const { record, left_out } = makeRecord(makeOf(['--name', 'mine:oak', '--like', 'tree', '--depth', '1.1']), tree);
  assert.deepEqual([record.points.shade, record.points.top, record.areas], [{ role: 'stand', at_mm: [0, 0, 1775] }, undefined, undefined], 'as far from its edge as before');
  assert.deepEqual(left_out, ['a Soul cannot sit or lie anywhere on it']);
});

test('soulsimulation/soulsimulation#10091: `check make` says its size and parts and makes nothing; the same thing made again is placed', async () => {
  const home = mkdtempSync(join(tmpdir(), 'souls-make-')), asked = [];
  const ask = async (q) => { asked.push(q.op); return q.op === 'edit' ? { ok: false, code: 'kind.collision', detail: 'is defined already' } : { ok: true, kinds: {} }; };
  const run = (...words) => runMake(makeOf(['--name', 'mine:seat', '--like', 'bench', '--width', '2', ...words]), { home, ask, library: async () => library, place: async () => ({ ok: true, names: { 1: 'aa-9' } }) });
  const dry = await run('--place', '--at', '1,2', '--dry-run');
  assert.deepEqual([dry.ok, dry.sent, dry.size_m.width, asked.includes('edit'), existsSync(join(home, 'kinds-own'))], [true, false, 2, false, false]);
  assert.deepEqual((await run('--place', '--at', '1,2')).placed, { ok: true, names: { 1: 'aa-9' } });
  assert.equal((await run()).code, 'kind.collision', 'with no place asked, it says so');
});

// 29 Dec 2026: `check make --like eden:balloon` said yes, and `make` was refused: a creator's kind has no ride section.
test('soulsimulation/soulsimulation#12143: `check make` says what `make` says, for every kind of the library', async () => {
  const wire = await import(pathToFileURL(join(DEFAULT_PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(DEFAULT_PKG, 'replica_bg.wasm')) });
  const all = readdirSync(KINDS, { recursive: true }).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(KINDS, f), 'utf8'))).filter((e) => e.format === 'souls-entry/1');
  const home = mkdtempSync(join(tmpdir(), 'souls-make-')), sent = [], tally = {};
  const ask = async (q) => {
    if (!q.ops) return { ok: true, kinds: {} };
    sent.push(q.op);
    const { ok, code, detail } = JSON.parse(wire.defineName(q.ops[0].entry));
    return ok ? { ok } : { ok, code, detail };
  };
  for (const e of all) {
    const say = (...more) => runMake(makeOf(['--name', 'mine:one', '--like', e.kind, ...more]), { home, ask, library: async () => all }).catch((x) => ({ ok: false, code: x.code, detail: x.message }));
    const checked = await say('--dry-run'), n = sent.length, made = await say();
    assert.ok(checked.ok === true || checked.code, `${e.kind}: ${JSON.stringify(checked)}`);
    assert.deepEqual([checked.ok, checked.code, checked.detail, checked.fix], [made.ok, made.code, made.detail, made.fix], e.kind);
    assert.ok(!sent.slice(0, n).includes('edit'), `${e.kind}: a check makes nothing`);
    sent.length = 0;
    tally[checked.code ?? 'ok'] = (tally[checked.code ?? 'ok'] ?? 0) + 1;
    if (e.ride) assert.match(checked.fix, /^it carries people round, which no kind of your own does yet\. Place the library's own/, e.kind);
    if (e.building && checked.code === 'kind.building') assert.match(checked.fix, /help houses/, e.kind);
  }
  assert.ok(tally.ok > 400 && tally['kind.invalid'] >= 13 && !tally.undefined, JSON.stringify(tally));
  const size = await runMake(makeOf(['--name', 'mine:one', '--like', 'eden:carousel', '--width', '18', '--dry-run']), { home, ask, library: async () => all }).catch((x) => x);
  assert.deepEqual([size.code, /its colours and name can change/.test(size.message)], ['make.size-fixed', false], 'they cannot: none is made like it');
});

test('soulsimulation/soulsimulation#12143: `check make --place` and `--instead` ask for the place too, with the kind in the same edit', async () => {
  const home = mkdtempSync(join(tmpdir(), 'souls-make-')), sent = [];
  const io = (says) => ({ home, library: async () => library, ask: async (q) => { sent.push(q); return q.ops?.length > 1 ? says : { ok: true, kinds: {} }; },
    place: (kind, _record, where, ask, under) => ask({ op: 'edit', ops: [{ op: 'place', name: 1, kind, in: 'aa-1', at: where.at }], ...under }),
    instead: (id, kind, _record, ask, under) => ask({ op: 'edit', ops: [{ op: 'remove', node: id }, { op: 'place', name: 1, kind, in: 'aa-1' }], ...under }) });
  const run = (says, ...words) => { sent.length = 0; return runMake(makeOf(['--name', 'mine:seat', '--like', 'bench', '--width', '2', ...words, '--dry-run']), io(says)); };
  const no = await run({ ok: false, code: 'edit.overlaps-thing', detail: 'a wall' }, '--place', '--at', '1,2');
  assert.deepEqual([no.ok, no.sent, no.code, no.detail], [false, false, 'edit.overlaps-thing', 'a wall']);
  const { op, sure, ops } = sent.at(-1);
  assert.deepEqual([op, sure, ops.map((o) => o.op), ops[1].kind, ops[0].name], ['check', true, ['define', 'place'], { defined: ops[0].name }, 1000]);
  const yes = await run({ ok: true, unasked: 'the world is away' }, '--instead', 'aa-7');
  assert.deepEqual([yes.ok, yes.sent, yes.unasked, sent.at(-1).ops.map((o) => o.op)], [true, false, 'the world is away', ['define', 'remove', 'place']]);
  assert.ok(sent.every((q) => q.op !== 'edit') && !existsSync(join(home, 'kinds-own')));
});

// A table with a cup on it, and a loom somebody sat at: the kind was made, then the place refused, with "then move it" for advice.
test('soulsimulation/soulsimulation#12143: where the spot is taken, `check make --place` steps aside as `make` does, though the kind goes in front of the place', async () => {
  // the spot 1,2 is taken and 3,2 is free; 7,2 is taken with none free near it; the world counts the operations of the edit it was sent, as it does
  const run = async (dry, ...where) => {
    const home = mkdtempSync(join(tmpdir(), 'souls-make-')), sent = [];
    const ask = async (q) => {
      sent.push(q);
      if (q.op === 'describe') return { ok: true, kinds: {}, nodes: [{ id: 'aa-1', kind: 'eden:ground@1', at: [0, 0, 0] }] };
      if (q.op === 'space') return { ok: true, nodes: [] };
      const k = (q.ops ?? []).findIndex((o) => o.op === 'place');
      if (k < 0 || ![1000, 7000].includes(q.ops[k].at[0])) return { ok: true, names: k < 0 ? {} : { 1: 'aa-9' } };
      return { ok: false, code: 'edit.overlaps-thing', op: k, detail: 'a wall is there', ...(q.aside && q.ops[k].at[0] === 1000 ? { aside: { op: k, from: [1000, 0, 2000], to: [3000, 0, 2000], by_mm: 2000 } } : {}) };
    };
    const said = await runMake(makeOf(['--name', 'mine:seat', '--like', 'bench', '--width', '2', '--place', ...where, ...(dry ? ['--dry-run'] : [])]), { home, ask, library: async () => [bench], near: () => [],
      place: (kind, record, w, a, under) => placeAdopted(kind, record, w, a, home, 'c_x', under) });
    return { said, sent, wrote: existsSync(join(home, 'kinds-own')) };
  };
  for (const [ok, ...where] of [[true, '--at', '5,2'], [true, '--at', '1,2'], [false, '--at', '7,2']]) {
    const made = await run(false, ...where), checked = await run(true, ...where);
    assert.deepEqual([made.said.ok, checked.said.ok, checked.said.code], [ok, ok, made.said.code], `${where}`);
    assert.ok(!checked.wrote && checked.sent.every((q) => q.op !== 'edit'), 'nothing is made');
    if (where[1] === '1,2') assert.match(checked.said.would, /3,2/);
  }
});

test('make --instead of a thing that holds something, or a Soul, is refused before anything is made, with the commands that lead on', async () => {
  const home = mkdtempSync(join(tmpdir(), 'souls-make-'));
  const node = (n, kind, parent, at) => ({ id: `aabbccdd-${n}`, kind, parent, ...(at ? { at } : {}) });
  const nodes = [node(1, 'eden:ground@1', null), node(7, 'eden:bench@1', 'aabbccdd-1', [20000, 0, 20000]), node(8, 'eden:cup@1', 'aabbccdd-7', [100, 400, 0])];
  const edits = [], run = (list, ...words) => runMake(makeOf(['--name', 'mine:long', '--like', 'bench', '--instead', 'aabbccdd-7', ...words]), { home, library: async () => library, place: null, instead: async () => assert.fail('not placed'),
    ask: async (q) => { if (q.op === 'edit') edits.push(q); return { ok: true, kinds: {}, nodes: list }; } });
  const no = await run(nodes, '--width', '3').catch((e) => e);
  assert.equal(no.code, 'move.has-contents');
  assert.match(no.message, /holds aabbccdd-8 \(eden:cup\)\. Nothing was made/);
  assert.match(no.first[0], /god move aabbccdd-8 --in aabbccdd-1 --at 22,20$/);
  assert.match(no.then_back[0], /god move <its id now> --in <the new id> --at 0\.1,0\.4,0$/);
  assert.match((await run(nodes, '--dry-run').catch((e) => e)).code, /has-contents/, 'check says so too');
  // a table made has places on its top, and a thing is put in one of them by its number
  const table = { kind: 'mine:board', geometry: { bounds_mm: [1200, 740, 800] }, looks: { shape: { shapes: [{ kind: 'box', at: [0, 720, 0], size: [1200, 40, 800] }] } } };
  const full = await runMake(makeOf(['--name', 'mine:big', '--like', 'mine:board', '--width', '2', '--instead', 'aabbccdd-7']), { home, library: async () => [table], ask: async () => ({ ok: true, kinds: {}, nodes }) }).catch((e) => e);
  assert.match(full.then_back?.[0] ?? full.message, /--in <the new id> --slot 1$/);
  const sat = await run([...nodes.slice(0, 2), node(9, 'souls:body@1', 'aabbccdd-7')]).catch((e) => e);
  assert.deepEqual([sat.code, /once the Soul has left it/.test(sat.fix)], ['edit.in-use', true]);
  assert.equal((await run([nodes[0]]).catch((e) => e)).code, 'edit.node-missing');
  assert.deepEqual([edits.length, existsSync(join(home, 'kinds-own'))], [0, false], 'nothing sent, nothing written');
});

test('make under a name the world has in another size: said as that, with a name that is free, and the file kept as it was', async () => {
  const home = mkdtempSync(join(tmpdir(), 'souls-make-')), file = join(home, 'kinds-own', 'mine.seat.json');
  let no = false;
  const run = (...words) => runMake(makeOf(['--name', 'mine:seat', '--like', 'bench', ...words]), { home, library: async () => library, place: async () => ({ ok: true }), instead: async () => ({ ok: true }),
    ask: async (q) => (q.op === 'edit' && no ? { ok: false, code: 'kind.invalid', detail: 'operation 0: mine:seat has another physical revision, use a distinct name' } : { ok: true, kinds: { 'mine:seat@1220aa': {}, 'mine:seat_2@1220bb': {} } }) });
  assert.equal((await run('--width', '2')).ok, true);
  const was = readFileSync(file, 'utf8');
  no = true;
  const said = await run('--width', '2.4');
  assert.deepEqual([said.ok, said.code, said.fix], [false, 'kind.other-size', 'send the same with --name mine:seat_3']);
  assert.match(said.detail, /Nothing was made/);
  assert.equal(readFileSync(file, 'utf8'), was, 'the size that stands');
});

test('make --instead whose place the world refuses says that the kind is made', async () => {
  const home = mkdtempSync(join(tmpdir(), 'souls-make-'));
  const said = await runMake(makeOf(['--name', 'mine:long', '--like', 'bench', '--instead', 'aabbccdd-7']), { home, library: async () => library, place: null, ask: async () => ({ ok: true, kinds: {} }), instead: async () => ({ ok: false, code: 'edit.overlaps-thing', detail: 'a wall' }) });
  assert.deepEqual([said.ok, said.code, said.detail], [false, 'edit.overlaps-thing', 'a wall']);
  assert.match(said.fix, /^mine:long is made; only its place was refused/);
});
