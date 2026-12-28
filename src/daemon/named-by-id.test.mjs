// soulsimulation/soulsimulation#11396: an id in the words binds. `walk to Bench (<an id not here>)` walked the Soul to the nearest bench and
// was answered done. Over the kit's own kinds and the search the client uses.
import { strict as assert } from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { answerOf } from '../check/wrong-form.mjs';
import { rowsOf } from '../brief/copy.mjs';
import { copySpace } from '../creator/space.mjs';
import { meantIds } from '../creator/which-one.mjs';
import { exactlyNamed } from '../find/exact.mjs';
import { find } from '../find/find.mjs';
import { boundReq, boundTo, saidId } from '../find/said-id.mjs';
import { driveAct } from '../drive/act.mjs';
import { actsOf, bind } from './intents.mjs';
import { bind as bindInspect, inspect } from './ops-inspect.mjs';

const KINDS = new URL('../../kit/share/content/kinds/', import.meta.url);
const kinds = Object.fromEntries(readdirSync(KINDS, { recursive: true }).filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(new URL(f.replaceAll('\\', '/'), KINDS), 'utf8'))).filter((e) => e?.kind).map((e) => [e.kind, e]));
const id = (n) => `${'ab'.repeat(16)}-${n}`, ME = id(901);
const row = (n, kind, name, x, more = {}) => ({ id: id(n), kind, name, scale: 'thing', path: [], parent: id(1), pos: [x * 1e6, 0, 0], ...more });
const copy = { roots: () => '{}' }, rows = rowsOf(copy);
for (const r of [
  row(1, 'eden:ground', 'ground 1', 0, { scale: 'place', parent: null }),
  row(900, 'eden:humanoid', 'Wren', 0, { soul: ME, scale: 'soul' }), row(800, 'eden:humanoid', 'Ada', 5, { soul: id(801), scale: 'soul' }),
  row(2, 'eden:bench', 'Bench', 3), row(3, 'eden:bench', 'Bench', 9), row(4, 'eden:bench', 'Long bench', 12), row(5, 'eden:bench', 'Bench (east)', 14),
  row(6, 'eden:table', 'Table', 4), row(7, 'eden:table', 'Table', 8), row(8, 'eden:cup', 'cup', 4, { parent: id(6), up: [{ id: id(6), name: 'Table', scale: 'thing' }] }), row(9, 'eden:cup', 'cup', 8, { parent: id(7), up: [{ id: id(7), name: 'Table', scale: 'thing' }] }),
]) rows.set(r.id, r);
const metres = Object.assign((r) => (r.pos ? r.pos[0] / 1e6 : undefined), { dir: () => 'NE' });
const search = (words, verb, self) => find(rows, words, { verb, kinds, self, metres });
bind({ NS: 'eden', ME, heldKinds: () => kinds, copy, driveCtx: () => ({}), groundIn: () => id(1), findRows: (w, v) => search(w, v).found ?? [], unreachedNow: () => null, slidesNow: () => null,
  findOne: (w, v) => ({ ...search(w, v, ME), exact: exactlyNamed(rows, w, { metres, self: ME }) }), readyChoices: (v, w) => search(w, v, ME).found.map((r) => ({ id: r.id, name: r.name, act: `${v}:${r.id}` })) });
const say = (...words) => { try { const [c] = actsOf(words, { resolve: true }); return [c.verb.replace('eden:', ''), ...[c.this, ...Object.values(c.args ?? {})].map((x) => String(x).split('-').pop())].join(' '); } catch (e) { return e.code ? answerOf(e) : e; } };

test('a name with its id is that very thing, in every form a list prints it and for every act; the nearest of the name is not asked', () => {
  for (const [words, sent] of [
    [`walk to Bench (${id(3)})`, 'walk 3'], [`walk:Bench (${id(3)}, 9 m NE)`, 'walk 3'], [`Bench (${id(3)}, 9 m NE)`, 'walk 3'], [`walk:"Bench" (${id(3)}, 9 m)`, 'walk 3'],
    [`walk:${id(3)} (Bench, 9 m NE)`, 'walk 3'], [`walk:Bench ${id(3)}`, 'walk 3'], [`walk to ${id(3)}`, 'walk 3'], [`walk:2 m left of ${id(3)}`, 'walk 1'], [`walk:behind Bench (${id(3)})`, 'walk 1'], [`walk:2 m left of the seat (${id(3)})`, 'walk 1'], [`look at ${id(800)}`, 'look_at 900 800'], [`sit on ${id(3)}`, 'sit 3'], [`walk:the bench (${id(4)})`, 'walk 4'],
    [`walk:Bench (east) (${id(5)})`, 'walk 5'], ['walk:Bench (east)', 'walk 5'], [`sit:Bench (${id(3)})`, 'sit 3'], [`sit on the Bench (${id(3)})`, 'sit 3'],
    [`take:cup (${id(9)})`, 'take 9'], [`take the cup (${id(9)}, 8 m NE)`, 'take 9'], [`pick up the cup (${id(9)})`, 'pick_up 900 9'], [`look at Ada (${id(800)})`, 'look_at 900 800'],
    [`wave at Ada (${id(801)})`, 'wave_at 900 800'], [`take the cup on Table (${id(7)})`, 'take 9'], [`walk:2 m left of Bench (${id(3)})`, 'walk 1'],
    // what the search knows it by: a word of its kind, a plural; and the words before the place, whichever joins them to it
    [`walk to the seat (${id(3)})`, 'walk 3'], [`walk to benches (${id(3)})`, 'walk 3'], [`take the cup from Table (${id(7)})`, 'take 9'], [`take cup off Table (${id(7)})`, 'take 9'],
  ]) assert.equal(say(words), sent, words);
});

test('an id that is not here, or is another thing\'s, does nothing: one sentence says what goes by the name, with its id, and no act is proposed', () => {
  const there = `Bench here is ${id(2)} (3 m NE), ${id(3)} (9 m NE)`, gone = `nothing was sent: nothing here has the id ${id(77)}; `;
  for (const [words, detail] of [
    ...['walk to Bench (#)', 'walk:Bench (#, 4 m NE)', 'Bench (#)', 'walk:# (Bench, 4 m)', 'sit:Bench (#)', 'sit on the Bench (#)', 'walk:2 m left of Bench (#)', 'fly:Bench (#)'].map((w) => [w.replace('#', id(77)), gone + there]),
    [`take the cup (${id(77)})`, `${gone}cup here is ${id(8)} (4 m NE), ${id(9)} (8 m NE)`], [`wave_at:Ada (${id(77)})`, `${gone}Ada here is ${id(800)} (5 m NE)`],
    [`walk:Bench (${id(6)})`, `nothing was sent: ${id(6)} is Table; ${there}`], [`walk:Bench (${id(4)})`, `nothing was sent: ${id(4)} is "Long bench"; ${there}`], [`pick_up:cup (${id(2)})`, `nothing was sent: ${id(2)} is Bench; cup here is ${id(8)} (4 m NE), ${id(9)} (8 m NE)`],
    [`walk:Lamp (${id(77)})`, `nothing was sent: nothing here has the id ${id(77)}, and nothing here is called Lamp`], [`walk:Lamp (${id(6)})`, `nothing was sent: ${id(6)} is Table, and nothing else here is called Lamp`],
  ]) assert.deepEqual((({ detail, sent, try: t, choices }) => [detail, sent, t, choices])(say(words)), [detail, false, undefined, undefined], words);
  // the thing is the one, and has no such act: that is what is said, of it
  assert.match(say(`take:Bench (${id(3)})`).detail, /^nothing was sent: Bench offers no take/);
  // one that has the act, by more words than name it: the act on that very one, and on no other cup
  const part = say(`take the cup that is on Table (${id(7)})`);
  assert.deepEqual([part.sent, part.try.act, (part.choices ?? []).every((c) => c.id === id(9))], [false, `take:${id(9)}`, true], part.detail);
});

test('a search with a name and an id gives that thing alone; near it, what stands there; a name that has brackets of its own is no id', () => {
  assert.deepEqual(search(`Bench (${id(3)})`).found.map((r) => r.id), [id(3)]);
  assert.deepEqual([search(`Bench (${id(77)})`).found, search(`Bench (${id(77)})`).note], [[], `Nothing here has the id ${id(77)}; Bench here is ${id(2)} (3 m NE), ${id(3)} (9 m NE).`]);
  assert.deepEqual(search(`the cup on Table (${id(7)})`).found.map((r) => r.id), [id(9)]);
  assert.match(search(`the lamp on Table (${id(7)})`).note, /^Nothing in, on or of Table \(\S+-7\) goes by "the lamp on Table"\.$/);
  const near = find(rows, `bench near Table (${id(7)})`, { kinds, metres, spot: (i) => rows.get(i)?.pos ?? null });
  assert.equal(near.found[0].id, id(3));
  for (const w of ['Bench', 'Bench (east)', id(3), '', undefined]) assert.equal(saidId(w), null, w);
  // an id right after a word that says where has no name beside it: read as before
  for (const w of [`2 m N of ${id(3)}`, `the cup on ${id(7)}`, `near ${id(3)}`, `behind ${id(3)}`, `cup off ${id(7)}`]) assert.equal(boundTo(w, rows, { metres }), null, w);
  assert.ok(boundTo(`2 m N of ${id(77)}`, rows, { metres }).wrong);
});

test('what any command names is made that id, or refused; what says a place, or names nothing so, stays as it was', () => {
  const now = () => ({ rows, metres, self: ME }), of = (req) => boundReq(req, now);
  assert.deepEqual(of({ op: 'give', thing: `cup (${id(9)}, 8 m NE)`, to: `Ada (${id(801)})` }).req, { op: 'give', thing: id(9), to: id(800) });
  assert.deepEqual(of({ op: 'give', to: ['Ada', `Ada (${id(800)})`] }).req.to, ['Ada', id(800)]);
  assert.equal(of({ op: 'history', soul: `Ada (${id(800)})` }).req.soul, id(801));
  assert.equal(of({ op: 'give', thing: `cup (${id(77)})`, to: 'Ada' }).wrong, `nothing here has the id ${id(77)}; cup here is ${id(8)} (4 m NE), ${id(9)} (8 m NE)`);
  assert.equal(of({ op: 'inspect', this: `Wren (${id(900)})` }).req.this, id(900));
  assert.equal(of({ op: 'carry', where: `2 m N of Bench (${id(3)})` }).req.where, `2 m N of Bench (${id(3)})`);
  for (const where of [`behind Bench (${id(3)})`, `in front of the bench (${id(3)})`, `behind ${id(3)}`]) assert.equal((of({ op: 'carry', where })?.req ?? { where }).where, where);
  assert.ok(of({ op: 'carry', where: `2 m N of Bench (${id(77)})` }).wrong);
  let read = 0;
  for (const req of [{ op: 'inspect', this: id(3) }, { op: 'say', to: 'Ada', words: `see Bench (${id(77)})` }, { op: 'find', near: 4 }]) assert.equal(boundReq(req, () => read++), null);
  assert.equal(read, 0, 'the copy is not read for a command that says no id so');
});

test('a creator\'s command takes a name with its id as that node, beside or in one said so too; else nothing is sent', async () => {
  const space = copySpace([{ id: id(1), name: 'ground 1', kind: 'eden:ground', parent: null }, ...[[2, 'Bench', 0], [3, 'Bench', 40], [4, 'Lamp', 1], [5, 'Lamp', 41]].map(([n, name, x]) => ({ id: id(n), name, kind: 'eden:thing', parent: id(1), pos: [x * 1e6, 0, 0] }))]);
  const node = (s) => space.find(s, { sure: true })?.id;
  assert.equal(node(`Bench (${id(3)})`), id(3));
  assert.equal(node(`Bench (${id(3)}, 4 m NE)`), id(3));
  assert.equal(node(`Lamp near Bench (${id(3)})`), id(5));
  const ops = [{ op: 'remove', node: `Bench (${id(2)})` }];
  await meantIds({ ops }, async () => space);
  assert.equal(ops[0].node, id(2));
  for (const [s, why] of [[`Bench (${id(77)})`, `nothing here has the id ${id(77)}; Bench here is ${id(2)}, ${id(3)}`], [`Bench (${id(4)})`, `${id(4)} is Lamp; Bench here is ${id(2)}, ${id(3)}`]]) {
    await assert.rejects(meantIds({ ops: [{ op: 'remove', node: s }] }, async () => space), { code: 'nothing-by-that-name', message: `nothing was sent: ${why}` });
  }
});

test('a drive to a name with an id that is not here goes nowhere', () => {
  const drive = (said) => driveAct(said, { rows, me: rows.get(id(900)), entryOf: () => null, slotOf: () => null, placeAt: () => null, findOne: (w) => search(w, null, ME) });
  assert.throws(() => drive(`Bench (${id(77)})`), { code: 'drive-unknown-place', message: `nothing was sent: nothing here has the id ${id(77)}; Bench here is ${id(2)} (3 m NE), ${id(3)} (9 m NE)` });
});

test('inspect reads this Soul\'s own body by its whole name, unless another here has it too', async () => {
  const mine = [ME, id(900)];
  bindInspect({ copy, ME, NS: 'eden', heldKinds: () => kinds, readAge: async () => 0, heldState: () => ({ nodes: {} }), closing: (v) => v, namedRows: (r) => r, mineIn: () => mine,
    findOne: (w) => ({ ...search(w, null, ME), exact: exactlyNamed(rows, w, { metres, self: ME }) }) });
  const { resolved, ...own } = await inspect({ this: 'wren' });
  assert.deepEqual([own.id, resolved.id], [id(900), id(900)]);
  assert.deepEqual(own, await inspect({ this: id(900) }));
  assert.equal((await inspect({ this: 'Bench' })).id, id(2), 'any other name as before');
  rows.set(id(802), row(802, 'eden:humanoid', 'Wren', 7, { soul: id(803), scale: 'soul' }));
  const two = await inspect({ this: 'Wren' });
  assert.equal(two.ok, false);
  assert.ok([900, 802].every((n) => two.did_you_mean.some((r) => r.id === id(n))), JSON.stringify(two.did_you_mean));
  rows.delete(id(802));
});
