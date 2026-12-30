// soulsimulation/soulsimulation#11484: a building's part or plan defined again under its name, with another measure: two edits, one undo.
// No world, no daemon: a stand-in that refuses as engine/physical.rs does (the real world: part-again.world.test.mjs).
import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { definedInstead } from './define-instead.mjs';
import { measuresOther } from './part-again.mjs';
import { requestOf } from './souls-god.mjs';

const at = (x, y = 0, z = 0, more = {}) => ({ at: [x * 1e6, y * 1e6, z * 1e6], orientation: [2 ** 30, 0, 0, 0], ...more });
const joint = (from) => ({ joint: { n: 1, from, most: 2 } }), point = { end: { role: 'joint', connector: 'a', mates: 'b' } };
const slots = { a: { kinds: ['garden:frame'], most: 1 }, b: { kinds: ['garden:rail'], most: 1, joins: [{ to: 'a', own: 'end', its: 'end' }] }, c: { kinds: ['garden:roof'], most: 1 } };
const RECORDS = {
  'garden:frame': { kind: 'garden:frame', points: point, geometry: { bounds_mm: [1900, 1900, 100] } },
  'garden:rail': { kind: 'garden:rail', points: point, links: joint('garden:frame'), geometry: { bounds_mm: [2400, 100, 100] } },
  'garden:roof': { kind: 'garden:roof', points: point, links: joint('garden:rail'), geometry: { bounds_mm: [2100, 30, 750] } },
  'garden:shelter': { kind: 'garden:shelter', slots },
  'garden:rack': { kind: 'garden:rack', slots: { a: { admits: 'garden:rail', most: 4 } } },
};
const full = (k) => `${k}@1220aa`, node = (id, kind, parent, pose, fields = {}, more = {}) => ({ id, kind, parent, pose, fields, ...more });
const defs = Object.entries(RECORDS).map(([k, r], i) => node(`0-${i + 1}`, 'souls:kind@1', '1-0', undefined, { 1: full(k), 2: { hex: Buffer.from(JSON.stringify(r)).toString('hex') } }));
const ROOT = node('1-0', 'souls:place@1', null), GROUND = node('1-1', 'eden:ground@1', '1-0', at(0)), rail = (id, x, parent = '1-1', more = {}) => node(id, full('garden:rail'), parent, at(x), {}, more);
const longer = JSON.stringify({ ...RECORDS['garden:rail'], geometry: { bounds_mm: [2460, 100, 100] } });
const OTHER = { ok: false, code: 'kind.invalid', op: 0, detail: 'operation 0: garden:rail has another physical revision, use a distinct name' };

/** `definedInstead` in a world with `things`; `say(req, k)` answers the `k`th request instead of the stand-in. */
async function run(id, things, { say = () => undefined, entry = longer, later, ...more } = {}) {
  const sent = [], waits = [];
  let reads = 0, clock = 0;
  const ask = async (r) => {
    sent.push(r);
    const own = say(r, sent.length);
    if (own) return own;
    if (r.op === 'kept') return { ok: true, kept: { edits: [{ first: 90, state: 'undone', build: 'b' }, ...sent.filter((s) => s.op === 'edit' && s.build).map((s, k) => ({ first: 40 + k, build: s.build, step: s.step })).reverse()] } };
    if (r.op === 'check') return { ok: true, local: true }; // the client's own copy, which does not know this rule
    if (r.op === 'undo') return { ok: true, undone: true };
    if (r.ops[0].op === 'define' && r.ops.some((o) => o.op === 'remove')) return OTHER;
    return { ok: true, names: Object.fromEntries(r.ops.filter((o) => o.name && o.op === 'place').map((o) => [o.name, `9-${o.name}`])) };
  };
  const world = async () => ({ at: 7, nodes: [ROOT, GROUND, ...defs, ...(reads++ && later ? later(reads) : things)], words: {} });
  const said = await definedInstead(id, entry, { ask, world, now: () => clock, sleep: async (ms) => { waits.push(ms); clock += ms; }, ...more });
  return { said, sent, waits, edits: sent.filter((r) => r.op === 'edit').slice(1) };
}
const short = (ops) => ops.map((o) => (o.op === 'remove' ? `-${o.node}` : o.op === 'define' ? `${o.name}=${JSON.parse(o.entry).kind}` : `${o.name}:${o.kind.defined ?? o.kind}@${o.atUm[0] / 1e6}`));

test('a longer rail: every loose one and the empty shelter out with their definitions, then back where they were; one undo', async () => {
  const { said, edits, sent } = await run('1-7', [rail('1-7', 3), rail('1-8', 5), node('1-9', full('garden:shelter'), '1-1', at(20)), node('1-10', full('garden:frame'), '1-1', at(9)), node('1-11', full('garden:rack'), '1-1', at(30))]);
  assert.equal(sent.length, 3, 'asked in one edit first, as any other');
  assert.deepEqual(short(edits[0].ops), ['-1-7', '-1-8', '-1-9', '-0-4', '-0-2'], 'the plan counts on the rail while it is defined; a rack that only holds rails does not');
  assert.deepEqual(short(edits[1].ops), ['1=garden:rail', '2=garden:shelter', '3:1@3', '4:1@5', '5:2@20']);
  assert.equal(edits[1].ops[0].entry, longer);
  assert.equal(edits[1].ops[1].entry, JSON.stringify(RECORDS['garden:shelter']), 'letter for letter, so it is the same revision');
  assert.deepEqual([edits[0].at, edits[1].at, edits[0].build === edits[1].build, edits[0].step === edits[1].step], [7, undefined, true, false]);
  assert.deepEqual([said.ok, said.replaced, said.sites, said.defined_again], [true, { '1-7': '9-3', '1-8': '9-4' }, { '1-9': '9-5' }, ['garden:shelter']]);
  assert.equal(said.undo, `undo --build ${edits[0].build}`);
  assert.match(said.says, /^garden:rail has its new measure: 2 of it stand where the old ones did, under new ids; `undo --build /);
});

test('only its looks changed: one edit, as before; the frame, which only the rail leans on, takes the shelter with it too', async () => {
  const one = await run('1-7', [rail('1-7', 3)], { say: () => ({ ok: true, names: { 2: '9-2' } }) });
  assert.deepEqual([one.sent.length, one.said.now, one.said.undo], [1, '9-2', undefined]);
  const frame = JSON.stringify({ ...RECORDS['garden:frame'], geometry: { bounds_mm: [1900, 1960, 100] } }), { edits } = await run('1-10', [node('1-10', full('garden:frame'), '1-1', at(9))], { entry: frame });
  assert.deepEqual(short(edits[0].ops), ['-1-10', '-0-4', '-0-1']);
});

test('built in, joined, carried, on its way, or a site with somebody at it: nothing is sent, and the one in the way is named', async () => {
  const site = node('1-9', full('garden:shelter'), '1-1', at(20)), crew = (id, parent, fields = {}) => node(id, 'souls:carry_activity@1', parent, undefined, fields);
  for (const [things, code, id, why] of [
    [[rail('1-7', 3), site, rail('1-8', 0, '1-9')], 'part.built-in', ['1-9', '1-8'], /1-8 is built into 1-9 \(garden:shelter\)/],
    [[rail('1-7', 3), site, node('1-12', full('garden:frame'), '1-9', at(0))], 'part.built-in', '1-9', /1-9 is garden:shelter with 1 part built in/],
    [[rail('1-7', 3, '1-1', { links: [{ type: 'garden:joint@1', ends: ['1-7', '1-12'] }] }), node('1-12', full('garden:frame'), '1-1', at(3))], 'part.built-in', '1-7', /1-7 is joined to 1-12/],
    [[rail('1-7', 3), crew('1-13', '1-1'), rail('1-8', 0, '1-13')], 'part.in-use', '1-8', /1-8 is in use: Souls are carrying it/],
    [[rail('1-7', 3), crew('1-13', '1-1', { 149: [{ id: '1-7' }] })], 'part.in-use', '1-7', /1-7 is in use: a build is on its way to it/],
    [[rail('1-7', 3), site, node('1-14', 'souls:build_activity@1', '1-9', undefined)], 'part.in-use', '1-9', /1-9 is in use: Souls are building there/],
  ]) {
    const { said, edits } = await run('1-7', things);
    assert.deepEqual([said.ok, said.code, said.sent, said.in_the_way.map((x) => x.id), edits.length], [false, code, false, [id].flat(), 0], JSON.stringify(said));
    assert.match(said.detail, why);
    assert.match(said.detail, /Nothing changed$/);
  }
});

test('--when-clear waits until the crew is done, and no longer than asked; what is built in is not waited for', async () => {
  const busy = [rail('1-7', 3), node('1-13', 'souls:carry_activity@1', '1-1', undefined, { 149: [{ id: '1-7' }] })];
  const { said, waits } = await run('1-7', busy, { clear: 120_000, later: (n) => (n < 6 ? busy : [rail('1-7', 3)]) });
  assert.deepEqual([said.ok, waits.length > 0 && waits.length < 5], [true, true], JSON.stringify(said));
  const never = await run('1-7', busy, { clear: 60_000 });
  assert.deepEqual([never.said.code, never.waits.length, never.edits.length], ['part.in-use', 12, 0]);
  assert.equal(never.sent.length, 1, 'the world is asked once; the looks are at the copy');
  assert.match(never.said.detail, /waited 1 min$/);
  const built = await run('1-7', [rail('1-7', 3), node('1-9', full('garden:shelter'), '1-1', at(20)), rail('1-8', 0, '1-9')], { clear: 60_000 });
  assert.deepEqual([built.said.code, built.waits.length], ['part.built-in', 0]);
});

test('the first edit refused: nothing changed; the second refused: the first is undone by its own number', async () => {
  const held = await run('1-7', [rail('1-7', 3)], { say: (r, k) => (k === 2 ? { ok: false, code: 'kind.in-use', op: 1, detail: '1-20 is still a garden:rail' } : undefined) });
  assert.deepEqual([held.said.ok, held.said.detail, held.sent.length], [false, '1-20 is still a garden:rail. Nothing changed', 2]);
  const no = { ok: false, code: 'kind.invalid', op: 0, detail: 'end has no pair' };
  const { said, sent } = await run('1-7', [rail('1-7', 3)], { say: (r, k) => (k === 3 ? no : undefined) });
  assert.deepEqual(sent.slice(3).map((r) => [r.op, r.of]), [['kept', undefined], ['undo', '40']], 'the first of the two, wherever it is in the list');
  assert.deepEqual([said.ok, said.code, said.undo], [false, 'kind.invalid', undefined]);
  assert.match(said.detail, /^end has no pair\. The old ones were out for a moment and stand again/);
  const stuck = await run('1-7', [rail('1-7', 3)], { say: (r, k) => (k === 3 ? no : r.op === 'undo' ? { ok: false, code: 'edit.would-bury', detail: 'a Soul stands there' } : undefined) });
  assert.match(stuck.said.detail, /The old ones are out: `undo --build \S+` brings them back \(tried: a Soul stands there\)$/);
  assert.match(stuck.said.undo, /^undo --build /);
});

test('the second edit not answered: the copy is asked, nothing is taken back; surely not done: taken back', async () => {
  const lost = { ok: false, code: 'edit.unanswered', sent: true, detail: 'no answer' }, made = node('0-9', 'souls:kind@1', '1-0', undefined, { 1: 'garden:rail@1220bb', 2: { hex: Buffer.from(longer).toString('hex') } });
  const third = { say: (r, k) => (k === 3 ? lost : undefined) }, came = await run('1-7', [rail('1-7', 3)], { ...third, later: (n) => (n < 4 ? [rail('1-7', 3)] : [made, rail('1-20', 3)]) });
  assert.deepEqual([came.said.ok, came.sent.some((r) => r.op === 'undo'), came.said.note.includes('the copy shows')], [true, false, true], JSON.stringify(came.said));
  const never = await run('1-7', [rail('1-7', 3)], { ...third, later: (n) => (n < 3 ? [rail('1-7', 3)] : []) });
  assert.deepEqual([never.said.ok, never.said.code, never.sent.some((r) => r.op === 'undo'), never.waits.length], [false, 'edit.unanswered', false, 4]);
  assert.match(never.said.detail, /nobody knows whether the new ones came.*`undo --build \S+` brings the old ones back, whether the new ones came or not$/);
  const behind = await run('1-7', [rail('1-7', 3)], { say: (r, k) => (k === 3 || k === 4 ? { ok: false, code: 'kind.collision', sent: false, local: true, op: 1, detail: 'garden:shelter@1220aa is defined already' } : undefined) });
  assert.deepEqual([behind.said.ok, behind.sent.length, behind.sent.some((r) => r.op === 'undo')], [true, 5, false], 'its own copy lags behind the first edit: asked again');
  const surely = await run('1-7', [rail('1-7', 3)], { say: (r, k) => (k === 3 ? { ok: false, code: 'edit.not-done', sent: true, detail: 'not done' } : undefined) });
  assert.equal(surely.sent.at(-1).op, 'undo');
});

test('in a build of one\'s own both edits are its; check says it before anything is done; the words', async () => {
  const { said, edits } = await run('1-7', [rail('1-7', 3)], { building: () => 'garden' });
  assert.deepEqual([edits.map((e) => e.build), said.undo], [['garden', 'garden'], 'undo, 2 times'], 'the rest of that build is not to go too');
  const site = node('1-9', full('garden:shelter'), '1-1', at(20)), look = await run('1-7', [rail('1-7', 3), rail('1-8', 5), site], { dry: true });
  assert.deepEqual([look.sent.map((r) => r.op), look.said.ok, look.said.edits], [['check', 'check'], true, 2]);
  assert.match(look.said.would, /^2 of garden:rail and 1 empty building site would go out and come back where they are, in the new measure, under new ids; garden:shelter would be defined again/);
  const words = (...w) => requestOf(w, {}).put;
  assert.deepEqual([words('define', longer, '--instead', '1-7', '--when-clear').clear, words('define', longer, '--instead', '1-7', '--when-clear', '--within', '5').clear, words('check', 'define', longer, '--instead', '1-7').dry], [60_000, 300_000, true]);
  assert.deepEqual([['--instead', '1-7'], []].map((more) => requestOf(['define', longer, ...more, '--when-clear'], {}).req.whenClear), [undefined, {}], 'one that takes a thing\'s place waits with its second edit');
});

test('the client\'s program silent at the second edit: said as one nobody answered, never as a bare error; what the world keeps in its own key order is known again', async () => {
  const silent = () => { throw Object.assign(new Error('the Soul\'s daemon did not answer in 60 s'), { code: 'daemon-not-answering' }); };
  // the stand-in answers with what `say` gives, so the throw is made there
  const { said } = await run('1-7', [rail('1-7', 3)], { say: (r, k) => (k === 3 ? silent() : undefined), later: (n) => (n < 3 ? [rail('1-7', 3)] : []) });
  assert.deepEqual([said.ok, said.code], [false, 'edit.unanswered']);
  assert.match(said.detail, /^the old ones are out, .*did not answer in 60 s\. .*`undo --build \S+` brings the old ones back/);
  const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v), kept = JSON.stringify(sorted(JSON.parse(longer)));
  assert.notEqual(kept, longer);
  const made = node('0-9', 'souls:kind@1', '1-0', undefined, { 1: 'garden:rail@1220bb', 2: { hex: Buffer.from(kept).toString('hex') } });
  const came = await run('1-7', [rail('1-7', 3)], { say: (r, k) => (k === 3 ? silent() : undefined), later: (n) => (n < 4 ? [rail('1-7', 3)] : [made, rail('1-20', 3)]) });
  assert.equal(came.said.ok, true, JSON.stringify(came.said));
});

test('a Soul in the way of the new ones: tried once, also with --when-clear, and never lost that the old ones are out', async () => {
  const bury = { ok: false, code: 'edit.would-bury', detail: 'a Soul stands there' };
  const again = await run('1-7', [rail('1-7', 3)], { clear: 60_000, say: (r, k) => (k === 3 ? bury : undefined) });
  assert.deepEqual([again.said.code, again.waits.length, again.edits.length], ['edit.would-bury', 0, 2]);
  assert.match(again.said.detail, /stand again as they were$/);
  const out = await run('1-7', [rail('1-7', 3)], { clear: 60_000, say: (r, k) => (k === 3 || r.op === 'undo' ? bury : undefined), later: (n) => (n < 3 ? [rail('1-7', 3)] : []) });
  assert.match(out.said.detail, /The old ones are out: `undo --build \S+` brings them back/, JSON.stringify(out.said));
});

test('in a build of one\'s own nobody is told to undo twice while it is not known what was done; a step\'s name fits; an old one still in its place in the copy', async () => {
  const lost = { ok: false, code: 'edit.unanswered', sent: true, detail: 'no answer' };
  for (const at of [2, 3]) {
    const { said } = await run('1-7', [rail('1-7', 3)], { building: () => 'garden', say: (r, k) => (k === at ? lost : undefined), later: (n) => (n < 3 ? [rail('1-7', 3)] : []) });
    assert.deepEqual([said.ok, said.undo], [false, undefined]);
    assert.match(said.detail, /`undo --list` shows which of its two edits stand .*`undo --edit <n>`/);
    assert.doesNotMatch(said.detail, /2 times/);
  }
  const kind = `garden:${'r'.repeat(56)}`, record = { ...RECORDS['garden:rail'], kind }, old = node('0-9', 'souls:kind@1', '1-0', undefined, { 1: `${kind}@1220aa`, 2: { hex: Buffer.from(JSON.stringify(record)).toString('hex') } });
  const { edits } = await run('1-7', [old, node('1-7', `${kind}@1220aa`, '1-1', at(3))], { entry: JSON.stringify({ ...record, geometry: { bounds_mm: [2460, 100, 100] } }) });
  assert.ok(edits.length === 2 && edits.every((e) => Buffer.byteLength(e.step) <= 64), JSON.stringify(edits.map((e) => e.step)));
  const full = await run('1-7', [rail('1-7', 3)], { say: (r, k) => (k === 3 ? { ok: false, code: 'edit.slot-full', sent: false, local: true, detail: 'full' } : undefined) });
  assert.equal(full.said.ok, true, JSON.stringify(full.said));
});

test('in a build of one\'s own, the second edit refused and the undo too: the first is named by its number, for a newer edit may stand on it', async () => {
  const no = { ok: false, code: 'kind.invalid', op: 0, detail: 'end has no pair' }, say = (kept) => (r, k) => (k === 3 ? no : r.op === 'undo' ? { ok: false, code: 'edit.in-use', detail: 'held' } : kept && r.op === 'kept' ? { ok: false, code: 'kept.unread' } : undefined);
  const { said } = await run('1-7', [rail('1-7', 3)], { building: () => 'garden', say: say(false) });
  assert.equal(said.undo, 'undo --edit 40');
  assert.match(said.detail, /The old ones are out: `undo --edit 40` brings them back \(tried: held\)$/);
  const unread = await run('1-7', [rail('1-7', 3)], { building: () => 'garden', say: say(true) });
  assert.equal(unread.said.undo, undefined);
  assert.match(unread.said.detail, /`undo --list` shows which of its two edits stand/);
});

test('a check says two edits where the world will ask for two, by what the world itself compares', () => {
  const garden = Object.fromEntries(JSON.parse(readFileSync(new URL('../../test/fixtures/structure/garden-shelter.json', import.meta.url), 'utf8')).map((r) => [r.kind, r])), rail = garden['garden:rail'], of = (k) => garden[k], bench = { kind: 'my:bench', geometry: { bounds_mm: [1, 2, 3] } };
  const backwards = (v) => (Array.isArray(v) ? v.map(backwards) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, backwards(x)])) : v);
  for (const [was, now, other] of [
    [rail, { ...rail, geometry: { bounds_mm: [2460, 100, 100] } }, true], [rail, { ...rail, points: { ...rail.points, grip_1: { role: 'grip', at_mm: [-900, 50, 0] } } }, true], [rail, { ...rail, state: { ...rail.state, hold_crew: { ...rail.state.hold_crew, default: 1 } } }, true],
    [rail, { ...rail, looks: {}, text: { card: 'x' }, state: { ...rail.state, painted: { n: 40, type: 'bool' } } }, false], [rail, backwards(rail), false], [garden['garden:shelter'], { ...garden['garden:shelter'], children: {} }, true],
    [bench, { ...bench, geometry: { bounds_mm: [2, 2, 3] } }, false], [bench, { ...bench, points: { end: { role: 'joint', connector: 'a', mates: 'b' } } }, true], [undefined, rail, false],
    [{ slots: { a: { kinds: ['garden:rail', 'garden:frame'] } } }, { slots: { a: { kinds: ['garden:rail', 'garden:frame'], most: 2 } } }, true], [{ slots: { a: { admits: 'garden:rail' } } }, { slots: { a: { admits: 'garden:rail', most: 2 } } }, false],
  ]) assert.equal(measuresOther(was, now, of), other, `${was?.kind} ${JSON.stringify(now).slice(0, 200)}`);
});

test('a check of new looks is one edit', async () => {
  const { said, sent } = await run('1-7', [rail('1-7', 3), rail('1-8', 5)], { dry: true, entry: JSON.stringify({ ...RECORDS['garden:rail'], looks: { shape: {} } }) });
  assert.deepEqual([sent.map((r) => r.op), said.edits], [['check'], undefined]);
  assert.match(said.would, /, in one edit$/);
});
