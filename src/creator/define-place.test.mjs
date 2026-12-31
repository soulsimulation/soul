// soulsimulation/soulsimulation#11484: `define ... --place`, and a record with notes in it. No world, no daemon.
import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { definedAndPlaced, putOf, withoutNotes } from './define-place.mjs';
import { drawable } from './kit.mjs';
import { CREATOR_PAGES_DIR, opsOf, placeAdopted, requestOf, withFix } from './souls-god.mjs';

const dir = mkdtempSync(join(tmpdir(), 'define-place-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const TEXT = /```json\n([\s\S]*?)```/.exec(readFileSync(join(CREATOR_PAGES_DIR, 'acts.md'), 'utf8'))[1];
const file = (name, text) => { const f = join(dir, name); writeFileSync(f, text); return f; };
const refused = (words) => { try { requestOf(words); } catch (e) { return e; } return assert.fail(`${words.join(' ')} was taken`); };

test('a line that starts with // is a note; one inside a text stays, and a text with none is untouched', () => {
  assert.equal(withoutNotes('{\n  // a note\n"a": "http://b",\r\n// last\r\n"c": 1}'), '{\n"a": "http://b",\r\n"c": 1}');
  const plain = '{"a": "// not a note",\n "b": 1}\n';
  assert.equal(withoutNotes(plain), plain);
});

test('the page\'s own text is defined and placed by the command it names', () => {
  const page = readFileSync(join(CREATOR_PAGES_DIR, 'acts.md'), 'utf8');
  const said = /`node ~\/\.souls\/soul\.mjs god (define loom\.json --place [^`]*)`/.exec(page)[1].split(' ');
  const r = requestOf(said.map((w) => (w === 'loom.json' ? file('loom.json', TEXT) : w)));
  assert.deepEqual([r.req.op, r.req.ops.length, r.req.ops[0].op], ['edit', 1, 'define']);
  const record = JSON.parse(r.req.ops[0].entry);
  assert.deepEqual([r.put.kind, r.put.where], [record.kind, { at: [3, 4] }]);
  drawable(record);
});

// The world's own rule (`no-place-to-stand`): a spot within 600 mm of the point, a body's 340 mm clear of every solid.
test('what the page\'s act is done at is in reach of its seat, and of a free spot for one who stands', () => {
  const { forms, geometry: { solids_mm: solids }, points, slots } = JSON.parse(withoutNotes(TEXT));
  const free = ([x, z]) => solids.every(([sx, sz, w, d]) => Math.hypot(Math.max(0, Math.abs(x - sx) - w), Math.max(0, Math.abs(z - sz) - d)) >= 340);
  const spot = ([x, z]) => Array.from({ length: 6 }, (_, k) => Array.from({ length: 36 }, (__, a) => [x + (k + 1) * 100 * Math.cos(a / 5.73), z + (k + 1) * 100 * Math.sin(a / 5.73)])).flat().some(free);
  const flat = ([x, , z]) => [x, z], at = flat(points[forms.weave.steps[0].at].at_mm), seat = flat(slots.bench.at_mm);
  assert.ok(Math.hypot(at[0] - seat[0], at[1] - seat[1]) - 280 <= 600, 'from the seat');
  assert.ok(spot(at), 'a spot to stand within reach');
  assert.ok(!spot([0, 150]), 'the middle of the loom had none, and the world refused whoever stood');
  assert.ok(free(flat(points.side.at_mm)), 'the way up to the seat is free');
});

test('every block of the page\'s record has its note, and what it names is there', () => {
  const lines = TEXT.split('\n'), record = JSON.parse(withoutNotes(TEXT));
  for (const block of ['kind', 'state', 'geometry', 'points', 'slots', 'forms', 'shape', 'table', 'text']) {
    const at = lines.findIndex((l) => new RegExp(`^ +(\\{)?"${block}":`).test(l));
    assert.match(lines[at - 1] ?? '', /^ *\/\/ \S/, `${block}: a note stands before it`);
  }
  const { shapes, palette } = record.looks.shape, roles = new Set(shapes.map((s) => s.role).filter(Boolean));
  assert.ok(record.looks.table.some((r) => ['slide', 'rotate'].includes(r.do)) && record.looks.table.some((r) => r.do === 'glow'), 'a part that moves, a light');
  for (const r of record.looks.table) {
    assert.ok(record.state[r.field], `${r.field} is a field`);
    if (r.do !== 'sound') assert.ok(roles.delete(r.part) || shapes.some((s) => s.role === r.part), `${r.part} is a role of a shape`);
  }
  assert.deepEqual([...roles], [], 'every role does something');
  for (const s of shapes) assert.ok(palette[s.tint], `${s.tint} is a colour`);
  for (const f of Object.values(record.forms)) for (const n of f.needs) if (n.says) assert.ok(record.text[n.says], `${n.says} is a text`);
  assert.ok(record.points[Object.values(record.slots)[0].stand], 'the seat has its way up');
});

test('--place takes one place: --at x,z or --near, with --facing', () => {
  assert.equal(putOf(['loom.json']), null);
  const exact = ['loom.json', '--place', '--at', '3,4', '--exact'];
  assert.deepEqual([putOf(exact), exact], [{ at: [3, 4], exact: true }, ['loom.json']]);
  for (const no of [['--exact'], ['--instead', '1-7', '--exact']]) assert.throws(() => putOf(no), { code: 'usage' });
  const words = ['loom.json', '--place', '--near', '1-3', '--facing', 'n'];
  assert.deepEqual([putOf(words), words], [{ near: '1-3', facing: 'n' }, ['loom.json']]);
  const bare = ['hut.kit.json', '--place', '--at', '3,4', '--bare'];
  assert.deepEqual([putOf(bare), bare], [{ at: [3, 4], bare: true }, ['hut.kit.json']], 'a house without its furniture');
  assert.throws(() => putOf(['--bare']), { code: 'usage' });
  assert.deepEqual(putOf(['--at', '-3.5,4']), { at: [-3.5, 4] }, 'the place alone says it too');
  assert.deepEqual(putOf(['b.json', '--place', '--at', '3,0.4,5']), { at: [3, 0.4, 5] }, 'a bridge at its bank\'s height');
  for (const wrong of [['--place'], ['--place', '--at', '1,2,3,4'], ['--place', '--at', '3'], ['--place', '--at', '3,'], ['--at', '1,2', '--near', '1-3'], ['--facing', 'n']]) assert.throws(() => putOf(['loom.json', ...wrong]), (e) => /--at x,z/.test(e.message));
  assert.match(refused(['define', file('a.json', TEXT), '--place']).message, /--at x,z/);
});

test('a kit too; a check reads the record and places nothing; a plain define is as it was', () => {
  const kit = file('bath.kit.json', '{"name": "birdbath", "shapes": [{"kind": "cyl", "at": [0, 0.4, 0], "r": 0.2, "h": 0.8}]}');
  const k = requestOf(['define-kit', kit, '--ns', 'garden', '--place', '--at', '1,2']);
  assert.deepEqual([k.put.kind, k.put.where], ['garden:birdbath', { at: [1, 2] }]);
  const f = file('b.json', TEXT), c = requestOf(['check', 'define', f, '--place', '--at', '1,2']);
  assert.deepEqual([c.req.op, c.put, c.say], ['check', undefined, { note: 'the record alone was checked, not the place' }]);
  assert.equal(requestOf(['define', f]).put, undefined);
});

test('#11484: `check place` takes --yaw as `place` does', () => {
  const [a, b] = [['place'], ['check', 'place']].map((v) => requestOf([...v, 'mine:loom', '--in', '1-1', '--at', '1,0,2', '--yaw', '1.5708']).req.ops[0]);
  assert.equal(a.yaw, 90000);
  assert.deepEqual(b, a);
  assert.equal(requestOf(['check', 'place', 'mine:loom', '--at', '1,2', '--yaw', '1.5708']).req.ops[0].yaw, 90000);
});

test('placed once the world has the kind, the same one again too; a refused kind places nothing, a refused place says the kind is there', async () => {
  const spots = [], place = (a) => async (kind, where) => { spots.push([kind, where]); return a; };
  const made = { ok: true, defines: ['mine:loom@1'] }, at = { at: [3, 4] };
  // the thing's id first, by its own name: `names` as after `place`, and the definition's apart
  const both = await definedAndPlaced({ ok: true, sequence: 5, names: { 1: '1-7' }, defines: made.defines }, 'mine:loom', at, place({ ok: true, names: { 1: '1-9' } }));
  assert.equal(JSON.stringify(both), JSON.stringify({ ok: true, thing: '1-9', names: { 1: '1-9' }, definition: '1-7', sequence: 5, defines: made.defines, placed: { ok: true, names: { 1: '1-9' } } }));
  const again = await definedAndPlaced({ ok: false, code: 'kind.collision' }, 'mine:loom', at, place({ ok: true }));
  assert.deepEqual([again.ok, again.kind, again.code, again.placed.ok], [true, 'mine:loom', undefined, true]);
  const bad = { ok: false, code: 'kind.invalid', detail: 'n' };
  assert.equal(await definedAndPlaced(bad, 'mine:loom', at, place({ ok: true })), bad);
  assert.deepEqual(spots, [['mine:loom@1', at], ['mine:loom', at]]);
  const no = await definedAndPlaced({ ...made, names: { 1: '1-7' } }, 'mine:loom', at, place({ ok: false, code: 'space.taken', detail: 'a wall' }));
  assert.deepEqual([no.ok, no.code, no.detail, no.defines], [false, 'space.taken', 'mine:loom is defined; it was not placed: a wall', made.defines]);
  assert.deepEqual([no.thing, no.names, no.definition], [undefined, undefined, '1-7'], 'no thing: the one id there is is not taken for one');
});

test('an earlier record again is placed as that revision, not as the newest of its name', async () => {
  const kinds = [], place = async (kind) => { kinds.push(kind); return { ok: true }; }, at = { at: [3, 4] };
  // in the words of this client's own check, and of the world's
  for (const more of ['', ': place it by that name']) await definedAndPlaced({ ok: false, code: 'kind.collision', detail: `mine:loom@1a2b is defined already${more}` }, 'mine:loom', at, place);
  assert.deepEqual(kinds, ['mine:loom@1a2b', 'mine:loom@1a2b']);
});

test('--place --at takes --yaw, as `place` does; one that cannot be read, or beside --near or --facing, is refused before anything is sent', async () => {
  const f = file('y.json', TEXT), turned = async (...w) => {
    const { put } = requestOf(['define', f, '--place', '--at', '3,4', ...w]), sent = [];
    await placeAdopted(`${put.kind}@1a2b`, put.record, put.where, async (r) => { sent.push(r); return r.op === 'describe' ? { ok: true, nodes: [{ id: '1-1', kind: 'eden:ground@1' }], kinds: {} } : { ok: true, names: { 1: '1-9' } }; }, dir);
    return sent.at(-1).ops[0].yaw;
  };
  assert.deepEqual([await turned('--yaw', '90deg'), await turned('--yaw', '-1.5708'), await turned()], [90_000, 270_000, undefined]);
  for (const [words, says] of [[['--at', '3,4', '--yaw', 'left'], /not left/], [['--near', '1-3', '--yaw', '90deg'], /--facing/], [['--at', '3,4', '--yaw', '90deg', '--facing', 'n'], /not both/]]) {
    assert.throws(() => requestOf(['define', f, '--place', ...words]), (e) => e.code === 'usage' && says.test(e.message));
  }
});

test('--place takes --title, the name Souls see it by, as `place` does; alone or beside --instead it is refused with the way to give one', async () => {
  const f = file('t.json', TEXT), titled = async (...w) => {
    const { put, req } = requestOf(['define', f, '--place', ...w]), sent = [];
    assert.equal(req.ops.length, 1, 'the define goes as it does without');
    await placeAdopted(`${put.kind}@1a2b`, put.record, put.where, async (r) => { sent.push(r); return r.op === 'describe' ? { ok: true, nodes: [{ id: '1-1', kind: 'eden:ground@1' }], kinds: {} } : { ok: true, names: { 1: '1-9' } }; }, dir);
    return sent.at(-1).ops[0].fields;
  };
  const asPlace = opsOf('place', ['mine:loom', '--at', '3,4', '--title', 'Ada\'s loom'])[0].fields;
  assert.deepEqual(await titled('--at', '3,4', '--title', 'Ada\'s loom'), asPlace);
  assert.deepEqual(await titled('--at', '3,4', '--yaw', '90deg', '--title', 'Ada\'s loom'), asPlace);
  assert.equal(await titled('--at', '3,4'), undefined);
  for (const words of [['--title', 'Loom'], ['--instead', '1-7', '--title', 'Loom']]) assert.match(refused(['define', f, ...words]).message, /--title .*about <id> --title/);
  assert.equal(refused(['define', f, '--place', '--at', '3,4', '--title']).code, 'usage');
});

test('the thing goes under the claim and the build its kind was defined under, by its full name', async () => {
  const f = file('c.json', TEXT), { put } = requestOf(['define', f, '--place', '--at', '3,4', '--build', 'shop', '--step', 'looms', '--claim', '12']);
  const { req } = requestOf(['define', f, '--build', 'shop', '--step', 'looms', '--claim', '12']);
  const sent = [], ask = async (r) => { sent.push(r); return r.op === 'describe' ? { ok: true, nodes: [{ id: '1-1', kind: 'eden:ground@1' }], kinds: {} } : { ok: true, names: { 1: '1-9' } }; };
  assert.equal((await placeAdopted(`${put.kind}@1a2b`, put.record, put.where, ask, dir, undefined, put.under)).ok, true);
  const { ops: [op], build, step, claim } = sent.at(-1);
  assert.deepEqual([op.kind, build, step, claim], ['mine:loom@1a2b', 'shop', 'looms', req.claim]);
  assert.ok(claim);
});

test('soulsimulation/soulsimulation#11610: with --when-clear the thing waits for a Soul on its spot, as `place` does, and the answer says so', async () => {
  const f = file('w.json', TEXT), sent = [], held = { ok: true, sent: false, held: 4, in_the_way: [{ name: 'Ada' }], within: 3, say: 'held: sent when Ada (at 3, 4) has moved, within 3 min' };
  const ask = async (r) => { sent.push(r); return r.op === 'describe' ? { ok: true, nodes: [{ id: '1-1', kind: 'eden:ground@1' }], kinds: {} } : held; };
  for (const [within, whenClear] of [[[], {}], [['--within', '3'], { within: 3 }]]) {
    const { req, put } = requestOf(['define', f, '--place', '--at', '3,4', '--when-clear', ...within]);
    assert.deepEqual([req.whenClear, put.whenClear], [undefined, whenClear], 'the definition itself waits for nobody');
    const a = await definedAndPlaced({ ok: true, names: { 1: '1-7' }, defines: ['mine:loom@1'] }, put.kind, put.where, (kind, where) => placeAdopted(kind, put.record, where, ask, dir, undefined, { ...put.under, whenClear: put.whenClear }));
    assert.deepEqual(sent.at(-1).whenClear, whenClear);
    assert.deepEqual([a.ok, a.held, a.thing, a.definition, a.sent, a.in_the_way[0].name], [true, 4, undefined, '1-7', undefined, 'Ada']);
    assert.match(a.say, /^mine:loom is defined; the thing itself is held: sent when Ada/);
  }
});

test('a record make or adopt kept is defined by the name their answers give it, wherever that is typed', () => {
  const was = process.env.SOULS_HOME, home = join(dir, 'home', '.souls');
  mkdirSync(join(home, 'kinds-own'), { recursive: true });
  writeFileSync(join(home, 'kinds-own', 'mine.loom.json'), TEXT);
  process.env.SOULS_HOME = home;
  try {
    assert.equal(requestOf(['define', 'kinds-own/mine.loom.json']).req.ops[0].op, 'define');
    assert.equal(refused(['define', 'kinds-own/mine.other.json']).code, 'file-unreadable');
    assert.equal(refused(['define', 'kinds-own/../config.json']).code, 'file-unreadable', 'a record kept there, nothing else of the home');
  } finally { if (was === undefined) delete process.env.SOULS_HOME; else process.env.SOULS_HOME = was; }
});

test('a word `define` does not know is named, with what does it', () => {
  const says = (...w) => { const r = (() => { try { return requestOf(w); } catch (e) { return { detail: e.message }; } })(); return String(r.detail); };
  for (const verb of ['define', 'define-kit']) {
    assert.match(says(verb, 'r.json', '--yaw', '90'), /--place --at x,z.*--yaw 90deg/, 'a turn alone names the place it goes with');
    assert.match(says(verb, 'r.json', '--turn', '90'), /--turn: not a word it knows.*--yaw 90deg.*--facing/);
    assert.match(says(verb, 'r.json', '--place', '--at', '1,2', '--label', 'Hut'), /--label: not a word it knows.*--title '<name>'.*about <id> --title/); // --title itself is taken now
    assert.match(says(verb), /--instead <id>/);
  }
  assert.match(says('set', '1a-2', '11', '[[0,0]]'), /reshape <id> --area/);
});

test('one code of several causes: the way on is that of the cause', () => {
  const fix = (code, detail) => withFix({ ok: false, code, detail }).fix;
  assert.match(fix('place.no-ground', 'this world has no open ground to place it on: use --near <id>'), /--near <id>/);
  assert.match(fix('move.has-contents', '1a-2 holds 1a-3 (eden:door), which cannot be put into the new one. Nothing changed'), /send the same again/);
  assert.match(fix('move.has-contents', '1a-2 holds 1a-3 (eden:floor), 1a-4 (eden:room), which cannot be put into the new one. Nothing changed'), /select --ids <id> --replace mine:<name> --keep-title --drop-contents/);
  assert.match(fix('select.nothing', 'all 3 are mine:lamp@1f212e34 already; nothing changed'), /nothing is left/);
  assert.match(fix('select.nothing', 'nothing matches; nothing changed'), /widen the filters/);
});

test('a record refused for its measures, or for a change this world is too old for, says what to do about that', () => {
  const fix = (code, detail) => withFix({ ok: false, code, detail }).fix;
  assert.match(fix('kind.invalid', 'operation 0: mine:bench has another physical revision, use a distinct name'), /give it a name of its own/);
  assert.match(fix('kind.invalid', 'forms.reply.effects.0.change: this world does not know the change "draw"; it knows set, link'), /use those the detail names.*an older one/);
  assert.match(fix('kind.invalid', 'geometry: missing'), /a souls-entry\/1 record/, 'any other keeps the record to copy');
  assert.match(fix('edit.batch', 'mine:well (ab-12) at 1, 2: "Yes. | No." is not a name (ASCII, at most 64). Nothing changed'), /a state that holds a text is set by its name, `set <id>/);
  assert.match(fix('edit.batch', 'operation 0: "frame 1" is not a name (ASCII, at most 64)'), /in a batch, .*"title": "rack frame 1"/, 'a text among the fields of a batch');
});
