// The last few edits taken back, what an undo would take, several things described, and commands only tried (#11610).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapOf, MAP_MOST } from './map.mjs';
import { describeSeveral, onlyChecks, runSeveral, TRIED, UNDO_MOST, wouldUndo } from './several.mjs';
import { requestOf } from './souls-god.mjs';
import { parseSpace, runSpace } from './space.mjs';

const said = (words) => { const { creator: _, ...asked } = requestOf(words); return asked; };
const no = (words, code, about) => assert.throws(() => requestOf(words), (e) => e.code === code && about.test(e.message), words.join(' '));

/** A creator's daemon with `kept` edits that stand, newest first, and `undone` ones; `turn` answers an undo or a redo. */
function world(kept, turn = () => ({ ok: true }), undone) {
  const asked = [];
  return { asked, turned: () => asked.filter((r) => r.op !== 'kept').map((r) => [r.op, r.of]), ask: async (r) => {
    asked.push(r);
    if (r.op === 'kept') return kept === null ? { ok: false, code: 'kept.cannot-say', detail: 'cannot say' } : { ok: true, edits: kept.slice(0, r.told), ...(undone ? { undone } : {}), older: 0 };
    return { undone: true, ...turn(r, asked.filter((a) => a.op === r.op).length) };
  } };
}
const EDITS = [{ edit: 41, did: 'placed a lamp', yours: true, when: 'now' }, { edit: 38, did: 'moved a bench', yours: true, build: 'hut', step: 'b' }, { edit: 30, did: 'placed a bench', build: 'hut', step: 'a' }, { edit: 7, did: 'placed a tree', yours: true }];
const OLD = EDITS.map(({ yours: _, ...e }) => e); // the client was started again: it knows none as its own

test('`undo 3` is the last three, `--edit` the one of a number, and a large number is told which it means', () => {
  assert.deepEqual(said(['undo', '3']).several, { op: 'undo', n: 3, bare: true });
  for (const flag of ['--steps', '--count', '--last']) assert.deepEqual(said(['undo', flag, '3']).several, { op: 'undo', n: 3 });
  assert.match(said(['undo', '3']).read_as, /your last 3 edits.*`undo --edit 3`/);
  assert.deepEqual(said(['undo']).req, { op: 'undo' });
  assert.deepEqual(said(['undo', '1']).several, { op: 'undo', n: 1, bare: true });
  assert.deepEqual(said(['undo', '--edit', '41']).req, { op: 'undo', of: '41' });
  assert.deepEqual(said(['redo', '2']).several, { op: 'redo', n: 2, bare: true });
  no(['undo', String(UNDO_MOST + 1)], 'usage', /`undo --edit 21`/);
  no(['undo', '4711'], 'usage', /`undo --edit 4711`.*Nothing was sent/);
  for (const words of [['undo', '0'], ['undo', '-3'], ['undo', '3', '4'], ['undo', '3', '--edit', '4'], ['undo', '3', '--build', 'hut'], ['undo', '3', '--last', '4'], ['undo', 'all']]) no(words, 'usage', /undo/);
});

test('the last edits of this client go newest first, each by its number; the owner\'s own are left and named', async () => {
  const w = world(EDITS), a = await runSeveral({ op: 'undo', n: 3 }, w.ask);
  assert.deepEqual(w.turned(), [['undo', '41'], ['undo', '38'], ['undo', '7']]);
  assert.deepEqual([a.ok, a.undone, a.steps, a.back, a.asked], [true, true, 3, 'redo --last 3', undefined]);
  assert.match(a.note, /^left, as not sent from here: 30\..*ask your owner/);
  // the owner plants a tree on the page after the agent's four
  const page = world([{ edit: 5, did: 'placed a tree' }, ...[4, 3, 2, 1].map((edit) => ({ edit, did: 'placed a lamp', yours: true }))]), b = await runSeveral({ op: 'undo', n: 2 }, page.ask);
  assert.deepEqual(page.turned(), [['undo', '4'], ['undo', '3']]);
  assert.match(b.note, /not sent from here: 5\./);
});

test('with none known as its own they go as the world has them, but for an operator\'s, and whose they may be is said', async () => {
  const w = world([{ edit: 50, did: 'removed a sign', by: 'an operator of the site' }, ...OLD]), a = await runSeveral({ op: 'undo', n: 3 }, w.ask);
  assert.deepEqual(w.turned(), [['undo', '41'], ['undo', '38'], ['undo', '30']]);
  assert.match(a.note, /not sent by this client since it started: 41, 38, 30\./);
});

test('a number that is an edit\'s too is refused with both ways to say it, and nothing is sent', async () => {
  const twelve = [{ edit: 14, did: 'moved a bench', yours: true }, { edit: 12, did: 'placed a tree', yours: true }], w = world(twelve, undefined, twelve);
  for (const [asked, op] of [[said(['undo', '12']).several, 'undo'], [said(['redo', '12']).several, 'redo']]) {
    const a = await runSeveral(asked, w.ask);
    assert.deepEqual([a.ok, a.code, a.sent], [false, 'undo.which', false]);
    assert.ok(a.detail.includes(`\`${op} --last 12\``) && a.detail.includes(`\`${op} --edit 12\``), a.detail);
  }
  assert.equal((await wouldUndo(said(['check', 'undo', '12']).wouldUndo, w.ask)).code, 'undo.which');
  assert.deepEqual(w.turned(), []);
  assert.equal((await runSeveral(said(['undo', '--last', '12']).several, w.ask)).steps, 2);
});

test('an answer that is lost after some went: which went, and how they come back, is told', async () => {
  const gone = () => { throw Object.assign(new Error('the daemon closed the line'), { code: 'daemon-closed' }); };
  const a = await runSeveral({ op: 'undo', n: 3 }, world(EDITS, (r, k) => (k === 2 ? gone() : { ok: true })).ask);
  assert.deepEqual([a.ok, a.code, a.undone, a.steps, a.edits.map((e) => e.edit), a.back, a.not_done], [false, 'daemon-closed', true, 1, [41], 'redo --last 1', 2]);
  assert.match(a.note, /whether edit 38 went too was not answered/);
  await assert.rejects(runSeveral({ op: 'undo', n: 3 }, world(EDITS, gone).ask), { code: 'daemon-closed' });
});

test('it ends at the first the world refuses, and says what went and what did not', async () => {
  const a = await runSeveral({ op: 'undo', n: 3 }, world(EDITS, (r, k) => (k === 2 ? { ok: false, code: 'edit.in-use', detail: 'a Soul sits on it', undone: undefined } : { ok: true })).ask);
  assert.deepEqual([a.ok, a.code, a.undone, a.steps, a.not_done], [false, 'edit.in-use', true, 1, 2]);
  const first = await runSeveral({ op: 'undo', n: 2 }, world(EDITS, () => ({ ok: false, code: 'edit.in-use' })).ask);
  assert.deepEqual([first.ok, first.undone, first.steps, first.back], [false, false, 0, undefined]);
});

test('an edit of which all stays is said and not counted as undone', async () => {
  const a = await runSeveral({ op: 'undo', n: 2 }, world(EDITS, (r) => (r.of === '41' ? { ok: true, undone: false, stands: true, stays: [{ id: 'a-1', why: 'in-use' }] } : { ok: true })).ask);
  assert.deepEqual([a.steps, a.edits[0].stands, a.edits[1].stands], [1, true, undefined]);
});

test('fewer kept than asked for: all of them, and it says so; none kept: a refusal', async () => {
  const a = await runSeveral({ op: 'undo', n: 9 }, world(EDITS).ask);
  assert.deepEqual([a.ok, a.steps, a.asked], [true, 3, 9]);
  assert.match(a.note, /no more than 3 sent from here are kept; left, as not sent from here: 30/);
  assert.equal((await runSeveral({ op: 'undo', n: 2 }, world([]).ask)).code, 'undo.nothing');
  assert.equal((await runSeveral({ op: 'redo', n: 2 }, world(EDITS).ask)).code, 'undo.nothing-to-redo');
});

test('a redo brings back what this client undid, by number, and leaves what was undone on the page', async () => {
  const w = world([], () => ({ ok: true, redone: true }), [{ edit: 60, did: 'placed a tree' }, { edit: 59, did: 'placed a lamp', yours: true }, { edit: 58, did: 'moved a bench', yours: true }]);
  const a = await runSeveral({ op: 'redo', n: 2 }, w.ask);
  assert.deepEqual([w.turned(), a.redone, a.steps, a.back], [[['redo', '59'], ['redo', '58']], true, 2, undefined]);
  assert.match(a.note, /not sent from here: 60\./);
});

test('a world that cannot say which edits stand, or cannot read the number, takes the newest back as often as asked', async () => {
  const w = world(null, (r, k) => (k > 2 ? { ok: false, code: 'undo.nothing' } : { ok: true })), a = await runSeveral({ op: 'undo', n: 5, bare: true }, w.ask);
  assert.deepEqual(w.asked[1], { op: 'undo' });
  assert.deepEqual([a.ok, a.steps, a.asked], [true, 2, 5]);
  const cannot = (r) => (r.of ? { ok: false, code: 'undo.cannot-name' } : { ok: true }), old = world(EDITS, cannot), b = await runSeveral({ op: 'undo', n: 2 }, old.ask);
  assert.deepEqual([b.ok, b.steps, old.asked.filter((r) => r.op === 'undo' && !r.of).length], [true, 2, 2]);
  // one of the owner's lies between: the newest would be that one, so none goes
  const between = world(EDITS, cannot), d = await runSeveral({ op: 'undo', n: 3 }, between.ask);
  assert.deepEqual([d.ok, d.code, d.steps, between.turned()], [false, 'undo.cannot-name', 0, [['undo', '41']]]);
});

test('`check undo` tells what would go, and asks the world for nothing but its list', async () => {
  const would = async (...words) => { const w = world(EDITS), a = await wouldUndo(said(['check', 'undo', ...words]).wouldUndo, w.ask); assert.ok(w.asked.every((r) => r.op === 'kept')); return a; };
  assert.deepEqual((await would()).would.map((e) => e.edit), [41]);
  const three = await would('3');
  assert.deepEqual([three.sent, three.would.map((e) => e.edit)], [false, [41, 38, 7]]); // as `undo 3` takes them
  assert.match(three.note, /left, as not sent from here: 30\./);
  assert.deepEqual((await would('--edit', '7')).would.map((e) => e.edit), [7]);
  assert.deepEqual((await would('--build', 'hut')).would.map((e) => e.edit), [38, 30]);
  assert.equal((await would('--edit', '9')).code, 'undo.not-kept');
  // plain `undo` takes the newest, the page's too, and so its preview says
  const page = await wouldUndo({}, world([{ edit: 60, did: 'placed a tree' }, ...EDITS]).ask);
  assert.deepEqual(page.would.map((e) => e.edit), [60]); assert.match(page.note, /not sent by this client since it started: 60/);
  // the newest is one of several that one command sent: all of them go, wherever the others lie; `undo 1` is the newest alone
  const many = [{ edit: 70, did: 'changed 3 floors', yours: true, as_one: 'import-a' }, { edit: 69, did: 'placed a tree' }, { edit: 68, did: 'placed 9 things', yours: true, as_one: 'import-a' }, ...EDITS];
  assert.deepEqual((await wouldUndo({}, world(many).ask)).would.map((e) => e.edit), [70, 68]);
  assert.deepEqual((await wouldUndo({}, world(many.slice(1)).ask)).would.map((e) => e.edit), [69]);
  assert.deepEqual((await wouldUndo(said(['check', 'undo', '1']).wouldUndo, world(many).ask)).would.map((e) => e.edit), [70]);
  assert.deepEqual(said(['undo', '3', '--dry']).wouldUndo, { n: 3, bare: true });
  assert.equal(said(['check', 'undo', '--list']).req.op, 'kept');
});

test('`check` tries what is one edit of its own: asked about, never sent', async () => {
  for (const words of [['own', 'a-1', 'god'], ['access', 'a-1', 'private'], ['zone', 'green', 'park', '--circle', '0,0,5'], ['event', 'a-1', 'Party', '--when', '20:00'], ['recolor', 'a-1', '#ff0000'], ['kind-words', 'eden:bench', '--alias', 'pew']]) {
    assert.ok(TRIED.includes(words[0]));
    assert.deepEqual(said(['check', ...words]), { ...said(words), check: true }, words.join(' '));
  }
  const got = [], ask = onlyChecks(async (r) => got.push(r));
  await ask({ op: 'edit', ops: [] }); await ask({ op: 'fields' });
  assert.deepEqual(got, [{ op: 'check', ops: [] }, { op: 'fields' }]);
  assert.equal(said(['check', 'import', 'w.json', '--with-land']).req.op, 'import-look');
  assert.equal(said(['check', 'adopt', 'a.glb', '--name', 'my:lamp']).adopt.dry, true);
  assert.equal(requestOf(['--creator', 'c1', 'check', 'own', 'a-1', 'me']).creator, 'c1');
  assert.deepEqual(said(['own', 'a-1', '--to', 'me']).layer, { act: 'own', node: 'a-1', owner: 'owner:god' });
  no(['check', 'export'], 'usage', /does not try export/);
});

test('several things described: each, and what is missing said; refused only when none is there', async () => {
  assert.deepEqual(said(['describe', 'a-1', 'a-2', 'a-1']).things, ['a-1', 'a-2']);
  assert.equal(said(['describe', 'a-1', '--full']).thing, 'a-1');
  assert.deepEqual(said(['describe', '--full']).req, { op: 'describe' });
  no(['describe', 'a-1', '--near', '1,2'], 'usage', /describe/);
  const one = async (id) => (id === 'a-9' ? { ok: false, code: 'edit.node-missing', detail: 'not there' } : { ok: true, id });
  assert.deepEqual(await describeSeveral(['a-1', 'a-9', 'a-2'], one), { ok: true, things: [{ id: 'a-1' }, { id: 'a-2' }], missing: [{ id: 'a-9', code: 'edit.node-missing', detail: 'not there' }] });
  assert.equal((await describeSeveral(['a-9'], one)).ok, false);
});

test('`map --full` cuts nothing', () => {
  assert.deepEqual(said(['map']).map, {});
  const nodes = [{ id: 'g', kind: 'eden:ground', parent: null }, ...Array.from({ length: MAP_MOST + 5 }, (_, k) => ({ id: `a-${k}`, kind: 'eden:lamp', name: `lamp ${k}`, parent: 'g', at: [k * 1000, 0, 0] }))];
  assert.deepEqual([mapOf({ nodes }).named.shown.length, mapOf({ nodes }).named.more], [MAP_MOST, 5]);
  const all = mapOf({ nodes }, {}, {}, said(['map', '--full']).map).named;
  assert.deepEqual([all.shown.length, all.more], [MAP_MOST + 5, undefined]);
});

test('`free 10x10` with no place looks where new Souls arrive', async () => {
  assert.deepEqual(parseSpace('free', ['10x8']), { verb: 'free', at: null, size: [10, 8], page: null });
  for (const words of [['10', '8', '--near', 'plaza'], ['10x8', 'plaza'], ['plaza', '10x8'], ['--size', '10x8', '--near', 'plaza']]) assert.deepEqual(parseSpace('free', words), { verb: 'free', at: 'plaza', size: [10, 8], page: null }, words.join(' '));
  for (const words of [[], ['plaza'], ['10x8', 'plaza', 'b']]) assert.throws(() => parseSpace('free', words), { code: 'usage' });
  const ask = (field) => async (r) => (r.op === 'fields' ? { ok: true, fields: field } : r.op === 'edit' ? { ok: true, checked: true } : { ok: true, at: 5, nodes: [{ id: 'g', kind: 'eden:ground', parent: null, at: [0, 0, 0] }] });
  const at = await runSpace('free', ['4x4'], { ask: ask({ 93: [12000, -3000] }) });
  assert.deepEqual([at.near, at.looked_round], [[12, -3], 'where new Souls arrive, 12,-3 (no --near)']);
  assert.match((await runSpace('free', ['4x4'], { ask: ask({}) })).looked_round, /^the middle of the world, 0,0/);
  assert.equal((await runSpace('free', ['4x4', '--near', '1,1'], { ask: ask({}) })).looked_round, undefined);
});

test('when a place is open, said to `about`, goes as `hours`; with a title too it is two commands', () => {
  assert.deepEqual(said(['about', 'a-1', '--open', '9-17']).req, said(['hours', 'a-1', '--open', '09:00-17:00']).req);
  no(['about', 'a-1', '--title', 'Mill', '--open', '9-17'], 'usage', /two commands: `hours a-1 --open/);
});
