// soulsimulation/soulsimulation#11583: an ok says what was done, in numbers, and what it could not do is said before it
// is. The daemon's side of it, on a copy held in memory with the gateway answered in the test: what a removal takes with
// it, a flag that does nothing, a mark for nobody, a thing into a wall, a list longer than an answer.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { requestOf, resolve, withFix } from '../creator/souls-god.mjs';
import { reparentOps } from '../creator/state.mjs';
import { rowsOf } from '../brief/copy.mjs';
import { linesOf, runLines } from '../creator/lines.mjs';
import { encode } from '../history/day.mjs';
import { bind, creatorOp } from './ops-creator.mjs';

const SCOPE = Uint8Array.from(Buffer.alloc(16, 0x4d)), S = '4d'.repeat(16), id = (n) => [SCOPE, n], text = (n) => `${S}-${n}`;

/** The gateway and the copy of `tree`, `[n, kind, { at, fields, under }]`, as the daemon reads them; what was sent. `become(tree)`: the
 *  copy is this one from now on. `says(ops)`: the world's answer to an edit, when it is not that all of it is done, with its bytes as `frame`. */
function world(t, tree, says = () => null) {
  const home = mkdtempSync(join(tmpdir(), 'souls-said-')), records = new Map(), sent = [], editsWaiting = new Map();
  let asked = 0;
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const put = (m) => { const b = encode(m), h = createHash('sha256').update(b).digest('hex'); records.set(h, b); return Uint8Array.from(Buffer.from(h, 'hex')); };
  const make = ([n, kind, { at, rot = [1 << 30, 0, 0, 0], fields = [], under = [], soul } = {}], parent) => put(new Map([[1, id(n)], [2, kind], ...(parent ? [[3, id(parent)]] : []), ...(fields.length ? [[6, new Map(fields)]] : []),
    ...(at ? [[7, new Map([[2, at.map((v) => v * 1e6)], [3, rot], [4, new Map([[1, 1], [2, id(parent)], [3, 0]])]])]] : []), ...(soul ? [[9, [[id(n + 1000), new Map([[1, 'souls:body-of@1'], [2, [id(n), id(soul)]]])]]]] : []), ...(under.length ? [[10, [under.map((u) => make(u, n))].flat()]] : [])]));
  let local = Buffer.from(make(tree)).toString('hex');
  const copy = { roots: () => JSON.stringify({ local }), record: (h) => records.get(h) ?? null }, daemon = { copyVersion: '00', signedIn: true };
  bind({
    // one sentence is a few edits: more is one that never ends
    answer: (req) => creatorOp(req), ageAfter: async () => { assert.ok(asked++ < 40, 'the edits of one sentence end'); return 0; }, closing: (a, more) => ({ ...a, ...more?.(rowsOf(copy)) }), copy, creatorTrace: { add() {} }, editsWaiting,
    heldKinds: () => ({}), home, INTENT_MOST: 1 << 20, note() {}, queued: [], save() {},
    scope: '', seat: { world: 'local', grant: { actor: 'creator', counter: 1 } }, state: { sequence: 0 }, unhex: () => new Uint8Array(),
    send: (_bytes, sequence) => queueMicrotask(() => { const { frame = null, ...said } = says(sent.at(-1)) ?? {}; editsWaiting.get(sequence)({ kind: 'answer', sequence, answer: 1, names: { 1: text(99) }, ...said }, frame); }),
    wire: { editCheck: () => '{"ok":true}', wireEdit: (...a) => { sent.push(JSON.parse(a.at(-1))); return new Uint8Array(8); }, wireEditAsked: (...a) => { sent.push(JSON.parse(a[5])); return new Uint8Array(8); }, definedKinds: () => '{}', definitionKind: () => 'souls:kind@1' }, daemon,
  });
  const become = (next) => { local = Buffer.from(make(next)).toString('hex'); daemon.copyVersion = String(Number(daemon.copyVersion) + 1).padStart(2, '0'); };
  return { sent, become, next: () => { asked = 0; }, god: (...words) => { const { req } = requestOf(words); return creatorOp(req); } };
}
const SOUL = 90, chair = (n, more = []) => [n, 'eden:chair@1', { at: [n / 100, 0, 0], fields: more }];
const house = (n, under, fields = []) => [n, 'eden:house@1', { at: [n, 0, 0], fields, under: [[n + 1, 'eden:floor@1', { at: [0, 0, 0], under: [[n + 2, 'eden:room@1', { at: [0, 0, 0], fields: [[11, [[-3000, -3000], [3000, -3000], [3000, 3000], [-3000, 3000]]]], under }]] }]] }];
const land = (...things) => [1, 'souls:place@1', { under: [[2, 'eden:field@1', { under: things }]] }];

test('a house goes with all that is in it, and the answer counts it; rooms and floors are the house itself', async (t) => {
  const w = world(t, land(house(100, [chair(11), chair(12), [13, 'eden:table@1', { at: [0, 0, 0], under: [[14, `eden:cup@1220${'ab'.repeat(32)}`, { at: [0, 0, 0] }]] }]]), house(200, []), [40, 'eden:bench@1', { at: [5, 0, 0] }]));
  const out = await w.god('remove', text(100));
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.match(out.did, new RegExp(`^removed eden:house \\(${text(100)}\\) at 100, 0 and 4 things in it \\(2 eden:chair, 1 eden:table, 1 eden:cup\\)$`), 'kinds by their plain names');
  assert.deepEqual(w.sent[0].map((o) => [o.op, o.node]), [['remove', text(100)]], 'the same batch as before');
  assert.equal((await w.god('remove', text(200))).did, `removed eden:house (${text(200)}) at 200, 0`, 'an empty one: just done');
  assert.equal((await w.god('remove', text(40))).did, `removed eden:bench (${text(40)}) at 5, 0`);
  assert.equal(w.sent.length, 3);
});

test('#11587: a world that says what went is not said over: its words and its number, and ours without a count', async (t) => {
  const words = 'with it went 3 things that were in or on it: chair (2) and lamp (1); next: an undo brings all of it back';
  const frame = new Map([[2, new Map([[3, 1], [8, new TextEncoder().encode(words)], [14, new Map([[1, 3]])]])]]), tree = land(house(100, [chair(11), chair(12)]));
  const out = await world(t, tree, () => ({ answer: 1, names: {}, frame })).god('remove', text(100));
  assert.deepEqual([out.ok, out.did, out.note, out.went], [true, `removed eden:house (${text(100)}) at 100, 0`, words, { things: 3 }], JSON.stringify(out));
  // and the free spot a refusal names is in the answer as the world gives it
  const free = { op: 0, atUm: [4_200_000, 0, -4_000_000] }, no = await world(t, tree, () => ({ answer: 2, reason: 'edit.overlaps-thing', op: 0, detail: 'it goes through a table', free })).god('move', text(100), '--at', '4,-4');
  assert.deepEqual([no.ok, no.code, no.free], [false, 'edit.overlaps-thing', free], JSON.stringify(no));
});

test('a Soul\'s own things, and a Soul, are said before they go: refused once, with the command that does it all the same', async (t) => {
  const w = world(t, land(house(100, [chair(11), chair(12, [[143, id(77)]])]), chair(41, [[143, id(77)]])));
  const no = await w.god('remove', text(100));
  assert.deepEqual([no.ok, no.code, no.in_them, no.owned, w.sent.length], [false, 'remove.holds', 2, [text(12)], 0], JSON.stringify(no));
  assert.match(no.detail, new RegExp(`with 2 things in it\\. A Soul's own: eden:chair \\(${text(12)}\\).*, the Soul ${text(77)}'s\\. Nothing changed\\. \`remove ${text(100)} --owned\` takes it away with all of that$`));
  assert.ok(withFix(no).fix, 'and what to do');
  assert.equal((await w.god('check', 'remove', text(100))).code, 'remove.holds', 'a check says it too');
  const yes = await w.god('remove', text(100), '--owned');
  assert.equal(yes.ok, true, JSON.stringify(yes));
  assert.match(yes.did, / and 2 things in it \(/);
  const own = await w.god('remove', text(41));
  assert.equal(own.code, 'remove.holds', 'the thing itself too');
  assert.match(own.detail, new RegExp(`^eden:chair \\(${text(41)}\\) at 0\\.41, 0\\. A Soul's own: .*\\. Nothing changed\\. \`remove ${text(41)} --owned\` takes it away$`), 'nothing is in it, so nothing is said of that');
  assert.equal(w.sent.length, 1);
  const full = world(t, land(house(100, [chair(11), [SOUL, 'souls:body@1', { at: [0, 0, 0], fields: [[1, 'ana']], soul: 77 }]])));
  const inside = await full.god('remove', text(100));
  assert.deepEqual([inside.code, inside.souls, full.sent.length], ['remove.holds', [text(77)], 0], JSON.stringify(inside));
  assert.match(inside.detail, / with 1 thing in it\. In it now: .*\. Nothing changed\. `remove \S+ --when-clear` takes it away with all of that, once nobody is in it$/);
});

test('#11608: select --remove, and delete --kind for it, ask of a Soul inside what remove asks; the words that leave it out are whole', async (t) => {
  const body = (n, soul) => [n, 'souls:body@1', { at: [0, 0, 0], fields: [[1, 'ana']], soul }], tree = () => land(house(100, [chair(11), body(SOUL, 77)]), house(200, [chair(12)]), chair(41));
  const w = world(t, tree());
  for (const words of [['select', '--kind', 'eden:house', '--remove'], ['delete', '--kind', 'eden:house'], ['check', 'select', '--kind', 'eden:house', '--remove']]) {
    const no = await w.god(...words);
    assert.deepEqual([no.ok, no.code, no.souls, w.sent.length], [false, 'remove.holds', [text(77)], 0], `${words.join(' ')}: ${JSON.stringify(no)}`);
    assert.match(no.detail, new RegExp(`^Somebody is in there now: .* in eden:house \\(${text(100)}\\) at 100, 0\\. Nothing changed\\. \`select --kind eden:house --not ${text(100)} --remove\` takes the other 1 away; \`remove ${text(100)} --when-clear\` takes that one away once nobody is in it$`));
  }
  // the words it gives do it: the other house goes, and nobody's
  const rest = await w.god('select', '--kind', 'eden:house', '--not', text(100), '--remove');
  assert.equal(rest.ok, true, JSON.stringify(rest));
  assert.deepEqual(w.sent[0].map((o) => o.node), [text(200)]);
  // all that is in an area: what stands in her house is left out with it, so its command empties no home
  const all = await w.god('delete', '--in', text(2));
  assert.equal(all.code, 'remove.holds');
  assert.match(all.detail, new RegExp(`\`select --in ${text(2)} --not ${text(100)},${text(11)} --remove\` takes the other 3 away`));
  assert.equal((await w.god('select', '--in', text(2), '--not', `${text(100)},${text(11)}`, '--remove')).ok, true);
  assert.deepEqual(w.sent[1].map((o) => o.node).sort(), [text(200), text(41)].sort(), 'the other house, with its chair, and the chair outside');
  // so many in it that no command names them all: only what takes it later
  const hall = world(t, land(house(100, [body(SOUL, 77), ...Array.from({ length: 21 }, (_, k) => chair(300 + k))]), chair(41))), no = await hall.god('delete', '--in', text(2));
  assert.deepEqual([no.code, /`select/.test(no.detail), /`remove \S+ --when-clear`/.test(no.detail)], ['remove.holds', false, true], no.detail);
  // more ids than remove takes
  const many = Array.from({ length: 24 }, (_, k) => 300 + k), full = world(t, land(house(100, [body(SOUL, 77)]), ...many.map((n) => chair(n))));
  assert.equal((await full.god('delete', text(100), ...many.map(text))).code, 'remove.holds');
  assert.equal((await full.god('delete', ...many.map(text))).code, 'select.how-many', 'nobody in them: counted first');
  assert.equal(full.sent.length, 0);
});

test('a flag no verb looked at is refused by its name, and nothing is sent; a mark for a Soul who is not there is said', async (t) => {
  // level ground of one tile, 24 m a side, with a bench on it
  const tile = [0, 0, new Uint8Array(new Int32Array(81).buffer), new Uint8Array(64)], w = world(t, [1, 'souls:place@1', { under: [[2, 'eden:ground@1', { fields: [[24, 24_000], [25, [tile]]], under: [chair(11)] }]] }]);
  for (const [words, flag, has] of [[['land', 'raise', '--at', '12,12', '--radius', '4', '--amount', '1', '--step', '2'], '--step', '`land raise` goes by --area, --path, --rect, --circle, --at, --amount, --radius, --title here'], [['place', 'eden:pond', '--at', '12,12', '--width', '4'], '--width', '`place eden:pond` goes by']]) {
    const no = await w.god(...words);
    assert.deepEqual([no.ok, no.code, no.flags], [false, 'flag.does-nothing', [flag]], JSON.stringify(no));
    assert.ok(no.detail.startsWith(`${flag} does nothing in this command, so nothing was sent.`) && no.detail.includes(has), no.detail);
  }
  assert.equal(w.sent.length, 0);
  const { req } = requestOf(['remove', text(11)]);
  const own = await creatorOp({ ...req, ops: [{ op: 'set', node: text(11), field: 143, value: text(77) }], taking: undefined });
  assert.deepEqual([own.ok, own.did], [true, `marked, but no Soul with the id ${text(77)} is in the world now`]);
  // by its body's id, which `describe` shows of a Soul, the owner is the Soul (soulsimulation/soulsimulation#11831)
  const there = world(t, land(chair(11), [SOUL, 'souls:body@1', { at: [0, 0, 0], fields: [[1, 'ana']], soul: 77 }]));
  for (const value of [text(SOUL), text(77)]) assert.equal((await creatorOp({ ...req, ops: [{ op: 'set', node: text(11), field: 143, value }], taking: undefined })).did, "now body 90's", value);
  assert.deepEqual(there.sent.map((ops) => ops.map((o) => o.value)), [[text(77)], [text(77)]], 'the mark is the Soul\'s id both times');
});

test('a list of more things than an answer holds says how many there are; a removal of them takes them all', async (t) => {
  const w = world(t, land(...Array.from({ length: 1100 }, (_, k) => chair(1000 + k))));
  const list = await w.god('select', '--kind', 'eden:chair');
  assert.deepEqual([list.selected, list.things.length, list.more, list.say], [1100, 1000, 100, 'the first 1000 of 1100: a narrower filter lists the rest']);
  const all = await w.god('select', '--kind', 'eden:chair', '--remove');
  assert.equal(all.count ?? all.selected, 1100, JSON.stringify(all).slice(0, 300));
});

test('what is put into a wall of its room is said in the answer, with the command that takes it out', async (t) => {
  const walled = house(100, [[11, 'eden:chest@1', { at: [0, 0, 0], fields: [[12, [[0, 0, 500, 300, 0, 0, 1000]]]] }]], [[12, [[0, -3100, 3000, 100, 0, 0, 2800, 1, 0]]]]);
  const w = world(t, land(walled)), out = await w.god('move', text(11), '--at', '1,0,-3');
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.deepEqual(out.through_wall, [{ id: text(11), metres: 0.3, room: text(102), to: [1, 0, -2.69] }]);
  assert.equal((await w.god('move', text(11), '--at', '1,0,-2.69')).through_wall, undefined);
});

test('a clone says where its copies stand as a move does; one that stopped says how many stand and how they go again', async (t) => {
  const walled = (under = []) => house(100, [[11, 'eden:chest@1', { at: [0, 0, 0], fields: [[12, [[0, 0, 500, 300, 0, 0, 1000]]]], under }]], [[12, [[0, -3100, 3000, 100, 0, 0, 2800, 1, 0]]]]);
  const named = (ops) => ({ names: Object.fromEntries(ops.filter((o) => o.op === 'place').map((o) => [o.name, text(500 + o.name)])) });
  // a check of it says that the world was not asked (soulsimulation/soulsimulation#12090)
  world(t, land(walled()), named);
  const would = await creatorOp({ ...requestOf(['check', 'clone', text(11), '--count', '2', '--step', '0,-3']).req, sure: true });
  assert.deepEqual([would.ok, would.local, would.checked], [true, true, undefined], JSON.stringify(would));
  assert.match(would.unasked, /^a copy is made in several edits: only the first was checked, on the copy of the world/);
  const out = await world(t, land(walled()), named).god('clone', text(11), '--count', '2', '--step', '0,-3');
  assert.deepEqual([out.ok, out.placed, out.copies.length], [true, 2, 2], JSON.stringify(out));
  assert.deepEqual(out.through_wall?.map((r) => [out.copies.indexOf(r.id), r.room]), [[0, text(102)], [1, text(102)]], 'the first in the wall, the second past it');
  assert.deepEqual(['matched', 'set', 'linked'].filter((k) => k in out), [], 'no count of what a copy has nothing to do with');
  // the cup in it is an edit after it, which the world refuses
  let edits = 0;
  const no = await world(t, land(walled([[12, 'eden:cup@1', { at: [0, 1, 0] }]])), (ops) => (++edits > 1 ? { answer: 2, reason: 'edit.child-not-admitted', detail: 'a chest takes no cup' } : named(ops))).god('clone', text(11), '--count', '2', '--step', '1,0');
  assert.deepEqual([no.ok, no.placed, no.edits], [false, 2, 1], JSON.stringify(no));
  assert.match(no.detail, /a chest takes no cup\. 2 of the 2 copies stand, without all that is in them: `undo`, 1 time, takes them back$/);
});

test('what is put in the air over the open ground is said in the answer, with the command that stands it there', async (t) => {
  const tile = [0, 0, new Uint8Array(new Int32Array(81).buffer), new Uint8Array(64)], box = [[12, [[0, 0, 200, 200, 0, 0, 900]]]];
  const w = world(t, [1, 'souls:place@1', { under: [[2, 'eden:ground@1', { fields: [[24, 24_000], [25, [tile]]], under: [[11, 'eden:chair@1', { at: [6, 0, 6], fields: box }], [12, 'eden:table@1', { at: [18, 0, 18], fields: box }]] }]] }]);
  const out = await w.god('move', text(11), '--at', '12,3,12');
  assert.deepEqual([out.ok, out.in_air], [true, [{ id: text(11), metres: 3, at: [12, 12] }]], JSON.stringify(out));
  assert.deepEqual((await w.god('check', 'move', text(11), '--at', '12,3,12')).in_air, out.in_air, 'a check says it before');
  for (const at of ['12,12', '18,0.9,18']) assert.equal((await w.god('move', text(11), '--at', at)).in_air, undefined, at);
});

test('move --in carries the hours, the size and the colours; what stays behind is named', () => {
  const world_ = { format: 'souls-world/1', words: {}, nodes: [{ id: 'aa-0', kind: 'souls:place', parent: null, fields: {} }, { id: 'aa-1', kind: 'eden:room', parent: 'aa-0', fields: {} }, { id: 'aa-2', kind: 'eden:room', parent: 'aa-0', fields: {} },
    { id: 'aa-3', kind: 'eden:stall@1', parent: 'aa-1', fields: { 23: 1_500_000, 80: 7, 81: [[540, 1020]], 145: [['part:roof', 255]] }, links: [{ id: 'l1', type: 'eden:meeting@1', ends: ['aa-3', 'aa-1'] }] }] };
  const own = reparentOps({ node: 'aa-3', into: 'aa-2', at: [0, 0, 0] }, world_, {});
  assert.deepEqual(own.ops[1].fields, { 23: 1_500_000, 81: [[540, 1020]], 145: [['part:roof', 255]] });
  assert.deepEqual([own.not_carried, own.lost], [[80], ['its course', 'its link (eden:meeting)']]);
  const other = reparentOps({ node: 'aa-3', into: 'aa-2', at: [0, 0, 0], as: 'eden:tent@1' }, world_, {});
  assert.deepEqual(other.ops[1].fields, { 81: [[540, 1020]] }, 'another kind has a size and colours of its own');
});

test('soulsimulation/soulsimulation#11699: a deck with more on it than one edit holds is moved, and removed, as several edits, with each thing in one of them', async (t) => {
  const N = 300, ids = Array.from({ length: N }, (_, k) => text(300 + k)), deck = [100, 'own:deck@1', { at: [0, 0, 0], under: [[101, 'eden:floor@1', { at: [0, 0, 0], fields: [[14, [[150, [[-20_000, -20_000], [20_000, -20_000], [20_000, 20_000], [-20_000, 20_000]]]]]] }]] }];
  const cups = ids.map((_, k) => [300 + k, 'eden:cup@1', { at: [(k % 20) - 10, 0.15, Math.floor(k / 20) - 7] }]), tree = [1, 'souls:place@1', { under: [[2, 'eden:ground@1', { at: [0, 0, 0], under: [deck, ...cups] }]] }];
  const go = async (ops) => { const w = world(t, tree), out = await creatorOp({ op: 'edit', ops }); assert.equal(out.ok, true, JSON.stringify(out).slice(0, 400)); return { out, sent: w.sent }; };
  const once = (sent, op) => { const all = sent.flat().filter((o) => o.op === op).map((o) => o.node); assert.ok(sent.every((ops) => ops.length <= 256), String(sent.map((ops) => ops.length))); assert.equal(new Set(all).size, all.length, 'each once'); return all.sort(); };
  const moved = await go([{ op: 'move', node: text(100), at: [100_000, 0, 0], on_ground: true }]), at = new Map(moved.sent.flat().map((o) => [o.node, o.at]));
  assert.deepEqual([once(moved.sent, 'move'), moved.sent.length, moved.out.edits], [[text(100), ...ids].sort(), 2, 2]);
  assert.deepEqual([at.get(text(100)), at.get(text(300)), at.get(text(599))], [[100e6, 0, 0], [90e6, 150_000, -7e6], [109e6, 150_000, 7e6]]);
  assert.match(moved.out.did, /300 things on it went along/);
  const gone = await go([{ op: 'remove', node: text(100) }]);
  assert.deepEqual([once(gone.sent, 'remove'), once(gone.sent, 'move'), gone.sent.length], [[text(100)], ids, 2]);
  assert.ok(gone.sent.flat().every((o) => o.op === 'remove' || o.at[1] === 0), 'on the ground there');
  assert.match(gone.out.did, /300 things on it stand on the ground there now/);
  // read from the copy: a body by its Soul, whatever its kind, and a node with no place, on a deck whose top is at height 0
  const flat = [100, 'own:deck@1', { at: [0, 0, 0], under: [[101, 'eden:floor@1', { at: [0, 0, 0], fields: [[14, [[0, [[-3000, -3000], [3000, -3000], [3000, 3000], [-3000, 3000]]]]]] }]] }];
  const few = world(t, [1, 'souls:place@1', { under: [[2, 'eden:ground@1', { at: [0, 0, 0], under: [flat, [41, 'eden:cup@1', { at: [1, 0, 0] }], [42, 'eden:humanoid@1', { at: [2, 0, 0], soul: SOUL }], [43, 'eden:cup@1']] }]] }]);
  assert.equal((await creatorOp({ op: 'edit', ops: [{ op: 'move', node: text(100), at: [100_000, 0, 0], on_ground: true }] })).ok, true);
  assert.deepEqual(few.sent.flat().map((o) => o.node), [text(100), text(41)]);
  // the few on a small deck in a long list of other things
  const long = await go([{ op: 'move', node: text(100), at: [100_000, 0, 0], on_ground: true }, ...ids.slice(0, 280).map((node, k) => ({ op: 'move', node, at: [(k % 20) * 1000, 0, 50_000 + Math.floor(k / 20) * 1000], on_ground: true }))]);
  assert.deepEqual(once(long.sent, 'move'), [text(100), ...ids].sort());
});

test('soulsimulation/soulsimulation#11699: a list that moves a deck and puts a bench in its floor puts it where the deck comes to, whichever line is first', async (t) => {
  const deck = [84, 'yard:slab_150_6@1', { at: [-4, 0, -32], under: [[85, 'eden:floor@1', { at: [0, 0, 0], fields: [[14, [[150, [[-3000, -3000], [3000, -3000], [3000, 3000], [-3000, 3000]]]]]] }]] }];
  const w = world(t, [1, 'souls:place@1', { under: [[2, 'eden:ground@1', { at: [0, 0, 0], under: [deck] }]] }]);
  const move = { op: 'move', node: text(84), at: [3000, 0, -32_000] }, bench = { op: 'place', name: 1, kind: 'eden:bench', in: text(85), at: [-1500, 150, 0] };
  const by = [move, { ...move, on_ground: true }, { ...move, yaw: 180_000 }].flatMap((m) => [[m, bench], [bench, m]]);
  for (const ops of by) {
    const out = await creatorOp({ op: 'edit', ops });
    assert.equal(out.ok, true, JSON.stringify(out));
    const [put] = w.sent.at(-1).filter((o) => o.op === 'place'), [went] = w.sent.at(-1).filter((o) => o.op === 'move');
    assert.deepEqual([went.at, put.in, put.at], [[3e6, 0, -32e6], text(2), [ops.some((o) => o.yaw) ? 4.5e6 : 1.5e6, 150_000, -32e6]], JSON.stringify(ops));
  }
});

/** The `lines` as `god batch` sends them to this daemon. */
const listed = (lines) => runLines(linesOf(lines), {
  requestOf, resolve, ask: creatorOp, leaves: async (ops) => (await creatorOp({ op: 'space', leaves: ops })).places,
  world: async () => ({ nodes: (await creatorOp({ op: 'describe' })).nodes, space: (await creatorOp({ op: 'space' })).nodes, kinds: {}, entries: {}, ground: text(2) }),
});

test('soulsimulation/soulsimulation#11699: a list that moves a deck finds what rides on it where the deck brings it, by every word for a place, whichever line is first', async (t) => {
  // a deck 6 m square at 0, 0 with a chair and a stool on it, a cup on the stool; a post 40 m off
  const box = [[12, [[0, 0, 250, 250, 0, 0, 500]]]], deck = [100, 'own:deck@1', { at: [0, 0, 0], under: [[101, 'eden:floor@1', { at: [0, 0, 0], fields: [[14, [[150, [[-3000, -3000], [3000, -3000], [3000, 3000], [-3000, 3000]]]]]] }]] }];
  const w = world(t, [1, 'souls:place@1', { under: [[2, 'eden:ground@1', { at: [0, 0, 0], under: [deck, [41, 'eden:chair@1', { at: [1, 0.15, 2], fields: box }], [42, 'eden:stool@1', { at: [1, 0.15, -1], fields: box, under: [[44, 'eden:cup@1', { at: [0, 0.5, 0] }]] }], [43, 'eden:post@1', { at: [40, 0, 0], fields: box }]] }]] }]);
  const go = async (...lines) => { w.next(); const a = await listed(lines.join('\n')); assert.deepEqual([a.ok, a.edits, a.refused], [true, 1, undefined], JSON.stringify(a)); return w.sent.at(-1); };
  const put = (ops) => ops.find((o) => o.op === 'place').at.map((v) => v / 1e6), of = (ops, n) => ops.find((o) => o.op === 'move' && o.node === text(n)).at.map((v) => v / 1e6);
  const both = async (check, ...lines) => { check(await go(...lines)); check(await go(...lines.toReversed())); };
  const deckTo = `move ${text(100)} --at 20,0`, C = text(41), S = text(42);
  await both((ops) => assert.deepEqual([put(ops), of(ops, 41), of(ops, 42)], [[20, 0.15, 2], [21, 0.15, 2], [21, 0.15, -1]]), deckTo, `place eden:lamp --beside ${C} --dir w --dist 1`);
  // turned a quarter: the chair at 1, 2 comes to 2, -1 from the deck's middle
  await both((ops) => assert.deepEqual([put(ops), of(ops, 41)], [[22, 0.15, 0], [22, 0.15, -1]]), `${deckTo} --yaw 90`, `place eden:lamp --beside ${C} --dir s --dist 1`);
  const near = (ops, [x, z], most, why) => { const [a, , c] = put(ops); assert.ok(Math.hypot(a - x, c - z) <= most, `${why}: ${a}, ${c}`); };
  for (const word of ['--near', '--against']) await both((ops) => near(ops, [21, 2], 1.5, word), deckTo, `place eden:lamp ${word} ${C}`);
  await both((ops) => near(ops, [21, 0.5], 1, '--between'), deckTo, `place eden:lamp --between ${C} ${S}`);
  // turned to the chair: from 21, -2 it is straight south
  await both((ops) => assert.equal(ops.find((o) => o.op === 'place').yaw, 0, JSON.stringify(ops)), deckTo, `place eden:lamp --at 21,-2 --facing ${C}`);
  // on it, and in what stands on it: it is a part of that, and goes where that goes
  await both((ops) => { const o = ops.find((x) => x.op === 'place'); assert.deepEqual([o.in, of(ops, 42)], [S, [21, 0.15, -1]]); }, deckTo, `place eden:lamp --on ${S}`);
  // the chair only turned: it goes along all the same; and moved beside something that rides
  await both((ops) => assert.deepEqual([of(ops, 41), ops.filter((o) => o.node === C).length], [[21, 0.15, 2], 1]), deckTo, `move ${C} --facing n`);
  await both((ops) => assert.deepEqual(of(ops, 43).filter((_, k) => k !== 1), [20, -1]), deckTo, `move ${text(43)} --beside ${S} --dir w --dist 1`);
  // a chair the list itself makes, by its title
  assert.deepEqual((await go(deckTo, "place eden:chair --at 21,-2 --title 'the new one'", "place eden:lamp --beside 'the new one' --dir w --dist 1")).filter((o) => o.op === 'place').map((o) => o.at[0] / 1e6), [21, 20]);
  // the deck only turned where it is: the chair goes round with it, and the lamp is put beside it there
  await both((ops) => assert.deepEqual([put(ops), of(ops, 41)], [[2, 0.15, 0], [2, 0.15, -1]]), `move ${text(100)} --facing e`, `place eden:lamp --beside ${C} --dir s --dist 1`);
  // the deck put beside what stands on it: once, from where that stands now
  assert.deepEqual(of(await go(`move ${text(100)} --beside ${C} --dir e --dist 6`), 100), [7, 0, 2], 'alone');
  await both((ops) => assert.deepEqual([of(ops, 100)[0], of(ops, 41), put(ops)], [7, [8, 0.15, 4], [7, 0.15, 4]]), `move ${text(100)} --beside ${C} --dir e --dist 6`, `place eden:lamp --beside ${C} --dir w --dist 1`);
  // the deck taken away: what stood on it is set down, and the lamp beside it
  await both((ops) => assert.deepEqual(put(ops), [0, 0, 2]), `remove ${text(100)}`, `place eden:lamp --beside ${C} --dir w --dist 1`);
});

test('soulsimulation/soulsimulation#11699: a deck put beside what stands on it and another thing beside that, and a small deck turned on one that moves, come right sent a line at a time', async (t) => {
  const box = [[12, [[0, 0, 250, 250, 0, 0, 500]]]], floor = (n, half, high) => [n, 'eden:floor@1', { at: [0, 0, 0], fields: [[14, [[high, [[-half, -half], [half, -half], [half, half], [-half, half]]]]]] }];
  // a deck 10 m square with a chair on it, and a small deck; a post 40 m off
  const things = () => [[100, 'own:deck@1', { at: [0, 0, 0], under: [floor(101, 5000, 150)] }], [110, 'own:deck@1', { at: [2, 0.15, 2], under: [floor(111, 1000, 100)] }], [42, 'eden:chair@1', { at: [-2, 0.15, -2], fields: box }], [43, 'eden:post@1', { at: [40, 0, 0], fields: box }]];
  const D = text(100), E = text(110), C = text(42), P = text(43);
  /** Where each thing is after `lines`, each sent once the one before it is done: x and z, and how far it is turned, degrees. */
  const oneByOne = async (...lines) => {
    let tree = things();
    for (const line of lines) {
      const w = world(t, [1, 'souls:place@1', { under: [[2, 'eden:ground@1', { at: [0, 0, 0], under: tree }]] }]), out = await listed(line);
      assert.equal(out.ok, true, JSON.stringify(out));
      const ops = new Map(w.sent.flat().map((o) => [o.node, o]));
      tree = tree.map(([n, kind, f]) => { const o = ops.get(text(n)); return [n, kind, o ? { ...f, at: o.at.map((v) => v / 1e6), rot: rotOf(o) ?? f.rot } : f]; });
    }
    return new Map(tree.map(([n, , { at, rot = [2 ** 30, 0, 0, 0] }]) => [n, [at[0], at[2], Math.round(Math.atan2(rot[2], rot[0]) * 360 / Math.PI)].map((v) => +v.toFixed(3) || 0)]));
  };
  const rotOf = (o) => o.orientation ?? (o.yaw === undefined ? undefined : [Math.cos(o.yaw / 1000 * Math.PI / 360), 0, Math.sin(o.yaw / 1000 * Math.PI / 360), 0].map((v) => Math.round(v * 2 ** 30)));
  const deck = `move ${D} --beside ${C} --dir e --dist 9`, post = `move ${P} --beside ${C} --dir s --dist 1`;
  const away = `move ${D} --at 20,0`, turned = `move ${E} --facing e`;
  for (const lines of [[deck, post], [post, deck]]) assert.deepEqual([...await oneByOne(...lines)], [[100, [7, -2, 0]], [110, [9, 0, 0]], [42, [5, -4, 0]], [43, [5, -3, 0]]], lines[0]);
  for (const lines of [[away, turned], [turned, away]]) assert.deepEqual([...await oneByOne(...lines)], [[100, [20, 0, 0]], [110, [22, 2, 90]], [42, [18, -2, 0]], [43, [40, 0, 0]]], lines[0]);
});

test('select --remove --when-clear waits for the Soul who is in there, as remove does; with nobody in it, it goes at once', async (t) => {
  const body = [SOUL, 'souls:body@1', { at: [0, 0, 0], fields: [[1, 'ana']], soul: 77 }], w = world(t, land(house(100, [chair(11), body]), house(200, [chair(12)])));
  const held = await w.god('select', '--kind', 'eden:house', '--remove', '--when-clear', '--within', '1');
  assert.deepEqual([held.ok, held.sent, typeof held.held, held.within, w.sent.length], [true, false, 'number', 1, 0], JSON.stringify(held));
  assert.match(held.say, /^held: sent when .* has moved, within 1 min/);
  assert.deepEqual((await w.god('held')).held.map((h) => h.n), [held.held]);
  assert.equal((await w.god('held')).held[0].what, `remove ${text(100)}, remove ${text(200)}`, 'those two, and no house that is built while it waits');
  assert.equal((await w.god('held', 'cancel', String(held.held))).cancelled, held.held);
  const other = await w.god('delete', '--kind', 'eden:house', '--when-clear');
  assert.deepEqual([other.ok, typeof other.held, w.sent.length], [true, 'number', 0], JSON.stringify(other));
  await w.god('held', 'cancel', String(other.held));
  const empty = await w.god('select', '--ids', text(200), '--remove', '--when-clear');
  assert.deepEqual([empty.ok, empty.held, w.sent.map((ops) => ops.map((o) => o.node))], [true, undefined, [[text(200)]]], JSON.stringify(empty));
  assert.throws(() => w.god('check', 'select', '--kind', 'eden:house', '--remove', '--when-clear'), /check changes nothing/);
});

test('what a selection takes away while a Soul leaves is what it found, and what is on it is worked out as it goes', async (t) => {
  const deck = (n, x) => [n, 'own:deck@1', { at: [x, 0, 0], under: [[n + 1, 'eden:floor@1', { at: [0, 0, 0], fields: [[14, [[150, [[-3000, -3000], [3000, -3000], [3000, 3000], [-3000, 3000]]]]]] }]] }];
  const cup = (n, x, y) => [n, 'eden:cup@1', { at: [x, y, 1] }], ana = (x) => [SOUL, 'souls:body@1', { at: [x, 0, 0], fields: [[1, 'ana']], soul: 77 }];
  const tree = (...under) => [1, 'souls:place@1', { under: [[2, 'eden:ground@1', { at: [0, 0, 0], under }]] }];
  for (const words of [['select', '--kind', 'own:deck', '--remove'], ['remove', text(100)]]) {
    const w = world(t, tree(deck(100, 0), cup(41, 1, 0.15), cup(42, -1, 0.15), ana(0)));
    const held = await w.god(...words, '--when-clear');
    assert.deepEqual([typeof held.held, held.what, w.sent.length], ['number', `remove ${text(100)}`, 0], JSON.stringify(held));
    // meanwhile one cup is carried 30 m off, and a second deck is built
    w.become(tree(deck(100, 0), deck(200, 60), cup(41, 30, 0), cup(42, -1, 0.15), ana(50)));
    for (const end = Date.now() + 5000; !w.sent.length && Date.now() < end;) await new Promise((ok) => setTimeout(ok, 50));
    assert.deepEqual(w.sent.map((ops) => ops.map((o) => [o.op, o.node])), [[['remove', text(100)], ['move', text(42)]]], words[0]);
    await new Promise((ok) => setTimeout(ok, 20));
    assert.match((await w.god('held', '--done')).done[0].answer.did, /^removed .*1 thing on it stands on the ground there now/, words[0]);
  }
});
