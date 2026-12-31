// The library of kinds searched on this machine (#3696): catalog, find, recommend and taxonomy answer from the kind
// entries in the home, with no daemon and no server, as the former eden-god's four verbs do.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { answer, catalog, libraryOf, recommend, search, taxonomy, undrawnNote } from './catalog.mjs';

const GOD = join(dirname(fileURLToPath(import.meta.url)), 'souls-god.mjs');
const entry = (kind, category, card, more = {}) => ({
  format: 'souls-entry/1', kind, owner: 'thing', geometry: { bounds_mm: [500, 900, 500] },
  text: { card, [category]: category, ...(more.text ?? {}) }, card: { text: 'card', category, synonyms: more.synonyms ?? [] },
  ...(more.slots ? { slots: more.slots } : {}), ...(more.forms ? { forms: more.forms } : {}), ...(more.undrawn ? {} : { looks: { shape: { tags: more.tags ?? [] } } }),
});
const ENTRIES = [
  entry('eden:camp_chair', 'camp', 'A wooden camp chair: sit on it or carry it.', { synonyms: ['chair'], text: { chair: 'chair' }, slots: { seat: { posture: 'sit' } }, tags: ['seat'] }),
  entry('eden:campfire', 'camp', 'A ring of stones where a fire is laid and lit.', { forms: { light: {}, put_out: {} } }),
  entry('eden:lamp_post', 'light', 'A tall street lamp that lights at dusk.', { synonyms: ['street_lamp'], text: { street_lamp: 'street lamp' } }),
  entry('eden:bench', 'furniture', 'A long wooden bench for three.', { slots: { seat_1: { posture: 'sit' } } }),
];

test('find ranks by name, synonym, tag and card, every word matching, with why', () => {
  const hits = search(ENTRIES, 'chair');
  assert.equal(hits[0].row.kind, 'eden:camp_chair');
  assert.ok(hits[0].why.some((w) => w.startsWith('aka=') || w.startsWith('name')));
  assert.equal(search(ENTRIES, 'street lamp')[0].row.kind, 'eden:lamp_post', 'a phrase synonym names its kind');
  assert.equal(search(ENTRIES, 'benches')[0].row.kind, 'eden:bench', 'plurals find the singular');
  assert.deepEqual(search(ENTRIES, 'chair', { has: 'form:light' }), []);
  assert.deepEqual(search(ENTRIES, 'zzzq'), []);
});

test('find names the kinds a creator made here too, marked as its own, by their name or what was said of them', () => {
  const own = (name, more = {}) => ({ format: 'souls-entry/1', kind: `mine:${name}`, owner: 'thing', geometry: { bounds_mm: [8000, 6000, 6000], parts: [{ kind: 'box', size: [1, 1, 1] }] }, text: { name, ...more } });
  const made = [own('garden_house', { description: 'A house with a glazed porch.' }), own('garden_house'), own('camp_chair')], said = (...words) => answer('find', words, ENTRIES, { own: made });
  const [house, ...more] = said('garden house').matches;
  assert.deepEqual([house.kind, house.yours, house.drawn, more.length], ['mine:garden_house', true, undefined, 0], 'once, though it was defined twice; a kit is drawn by its parts');
  assert.equal(said('porch').matches[0]?.kind, 'mine:garden_house', 'the newest of the two is told');
  assert.deepEqual(said('chair').matches.map((r) => [r.kind, r.yours]), [['eden:camp_chair', undefined], ['mine:camp_chair', true]]);
  assert.match(said('garden house', '--lines'), /mine:garden_house .*\(yours\)/);
  assert.equal(said('garden house').your_own, undefined, 'nobody has to make what is there');
  assert.equal(answer('find', ['bench'], ENTRIES).own_kinds, undefined);
  assert.match(answer('find', ['garden house'], ENTRIES, { own: null }).own_kinds, /not looked at/, 'where they could not be read it is said');
});

test('catalog filters by category and by what a kind offers', () => {
  assert.equal(catalog(ENTRIES).count, 4);
  assert.deepEqual(catalog(ENTRIES, { category: 'camp' }).rows.map((r) => r.name), ['camp_chair', 'campfire']);
  assert.deepEqual(catalog(ENTRIES, { has: 'slot:sit' }).rows.map((r) => r.name).sort(), ['bench', 'camp_chair']);
});

test('recommend splits a purpose into needs, names what no kind answers, and gives a batch', () => {
  const d = recommend(ENTRIES, 'a fire with a chair and a street lamp and a piano', { root: 7 });
  assert.deepEqual(d.needs.map((n) => n.for), ['street lamp', 'fire', 'chair']);
  assert.deepEqual(d.unmatched, ['piano']);
  assert.deepEqual(d.example.map((o) => [o.op, o.kind, o.in]), [['place', 'eden:lamp_post', 7], ['place', 'eden:campfire', 7], ['place', 'eden:camp_chair', 7]]);
});

test('soulsimulation/soulsimulation#10091: two words are read as people write them, and how a thing looks asks for no kind', () => {
  const all = [...ENTRIES,
    entry('eden:postbox', 'street', 'A red box for letters.', { synonyms: ['letter_box'], text: { letter_box: 'letter box' } }),
    entry('eden:bookcase', 'furniture', 'Shelves of books.'), entry('eden:coffee_mug', 'food', 'A mug.', { synonyms: ['coffee'] }), entry('eden:table', 'furniture', 'A table.'),
    entry('eden:sealed_letter', 'post', 'A red letter.'), entry('eden:wooden_blank', 'craft', 'A blank.'), entry('eden:tram_stop', 'street', 'A shelter where trams halt.', { synonyms: ['bus_stop'] })];
  const firsts = (q) => recommend(all, q).needs.map((n) => n.picks[0].kind.slice(5));
  assert.deepEqual(firsts('a red letter box'), ['postbox']);
  assert.deepEqual(firsts('a wooden table and two chairs'), ['table', 'camp_chair']);
  assert.deepEqual(firsts('a coffee table'), ['table'], 'the last word says what it is');
  assert.deepEqual(firsts('bus shelter'), ['tram_stop']);
  assert.deepEqual(firsts('coffee, table'), ['coffee_mug', 'table'], 'a comma parts them');
  assert.equal(search(all, 'book case')[0].row.kind, 'eden:bookcase');
  assert.equal(search(all, 'a green table')[0].row.kind, 'eden:table');
  assert.equal(search(all, 'wooden')[0].row.kind, 'eden:wooden_blank', 'alone, it is what is looked for');
  const undrawn = { ...entry('eden:coffee_table', 'furniture', 'A low table.'), looks: undefined };
  assert.equal(search([undrawn, ...all], 'a coffee table')[0].row.kind, 'eden:table', 'one nothing draws yet does not hide the tables');
  assert.deepEqual(search([entry('eden:cafe', 'food', 'A cafe.')], 'Café').map((h) => h.row.kind), ['eden:cafe']);
});

test('taxonomy counts categories and what kinds offer', () => {
  const t = taxonomy(ENTRIES);
  assert.equal(t.kinds, 4);
  assert.deepEqual(t.categories[0], { category: 'camp', label: 'camp', count: 2, kinds: ['camp_chair', 'campfire'] });
  assert.equal(t.has.slot['slot:sit'], 2);
  assert.equal(t.has.form['form:light'], 1);
  assert.equal(answer('find', [], ENTRIES).code, 'usage');
  assert.equal(answer('taxonomy', [], []).code, 'no-library');
});

test('souls-god answers the four verbs from the home with no daemon, and only the world it is paired with', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'souls-3696-'));
  const kinds = join(dir, '.souls', 'kinds');
  mkdirSync(kinds, { recursive: true });
  writeFileSync(join(dir, '.souls', 'config.json'), '{}');
  for (const e of ENTRIES) writeFileSync(join(kinds, `${e.kind.replace(':', '.')}.json`), JSON.stringify(e));
  writeFileSync(join(kinds, 'other.piano.json'), JSON.stringify(entry('other:piano', 'music', 'A piano.')));
  const run = (...args) => new Promise((ok) => execFile(process.execPath, [GOD, ...args], { cwd: dir, env: { PATH: process.env.PATH, HOME: TEST_HOME } }, (e, stdout) => ok({ code: e?.code ?? 0, stdout })));
  const found = JSON.parse((await run('find', 'chair')).stdout);
  assert.equal(found.ok, true);
  assert.equal(found.matches[0].kind, 'eden:camp_chair');
  assert.equal(JSON.parse((await run('catalog')).stdout).count, 5, 'without a pairing mark, every entry');
  const tax = (await run('taxonomy', '--lines')).stdout;
  assert.match(tax, /^5 kinds\. Categories/);
  // soulsimulation#9215: the command it prints for a category is the creator's, and answers as printed
  const [, own] = /find one with `node soul\.mjs god ([^`]+)`/.exec(tax);
  assert.match((await run(...own.replace('<category>', 'camp').split(' '), '--lines')).stdout, /eden:camp_chair \[camp\]/);
  assert.match((await run('recommend', 'a', 'campfire', '--lines')).stdout, /- campfire: eden:campfire \[camp\]/);
  // A world's pairing mark lists its own entries: the other world's piano is not this world's.
  writeFileSync(join(kinds, `.entries-${encodeURIComponent('w1')}.json`), JSON.stringify({ files: ENTRIES.map((e) => `${e.kind.replace(':', '.')}.json`) }));
  assert.equal(libraryOf(join(dir, '.souls'), 'w1').length, 4);
  assert.equal(libraryOf(join(dir, '.souls'), undefined).length, 5);
  const none = await run('find', 'zzz', '--lines');
  assert.match(none.stdout, /nothing matches "zzz".* `node soul\.mjs god recommend <what you want>` or `node soul\.mjs god taxonomy`/);
  // souls#6580 A2: recommend answers the scene that fits first, with the command that places it; a home's saved scene
  // by a shipped one's name is the one it answers
  const dance = JSON.parse((await run('recommend', 'a place to dance')).stdout);
  assert.deepEqual(Object.keys(dance).slice(0, 3), ['ok', 'intent', 'scene'], 'the scene before the kinds');
  assert.deepEqual([dance.scene.name, dance.scene.from, dance.scene.footprint_m], ['dance-hall', 'shipped', [10, 10]]);
  assert.match(dance.scene.what, /dance hall/);
  assert.equal(dance.scene.place, 'node soul.mjs god scene place dance-hall --at <x,z>');
  assert.match((await run('recommend', 'a place to dance', '--lines')).stdout, /^for "a place to dance":\nscene: dance-hall \(10x10 m\) - .* god scene place dance-hall --at <x,z>\n/);
  assert.equal(JSON.parse((await run('recommend', 'a', 'campfire')).stdout).scene, undefined, 'no scene fits: none');
  mkdirSync(join(dir, '.souls', 'scenes'));
  writeFileSync(join(dir, '.souls', 'scenes', 'dance-hall.json'), JSON.stringify({ schema: 'souls-scene/1', name: 'dance-hall', what: 'My own little dance floor.', about: 'x', footprint_m: [3, 3], ops: [{ op: 'place', name: 'bench', kind: 'eden:bench', in: 'spot', at: [0, 0, 0] }] }));
  const mine = JSON.parse((await run('recommend', 'somewhere to dance')).stdout).scene;
  assert.deepEqual([mine.name, mine.from, mine.what], ['dance-hall', 'saved', 'My own little dance floor.']);
});

// #6474: two kinds that match the same words, one with no looks (the page draws nothing of it).
const LINES = [
  entry('eden:clothes_line', 'laundry', 'A line to hang washing on.', { synonyms: ['washing_line'], text: { washing_line: 'washing line' } }),
  entry('eden:drying_line', 'laundry', 'A line to dry washing on.', { undrawn: true }),
];

test('#6474 A1: find, catalog and recommend leave out a kind the page does not draw, and say how many', () => {
  const found = answer('find', ['washing', 'line'], LINES);
  assert.deepEqual(found.matches.map((m) => m.kind), ['eden:clothes_line']);
  assert.equal(found.left_out, 1);
  assert.equal(answer('catalog', [], LINES).left_out, 1);
  assert.deepEqual(answer('catalog', [], LINES).rows.map((r) => r.kind), ['eden:clothes_line']);
  const rec = answer('recommend', ['a', 'line', 'for', 'washing'], LINES);
  assert.ok(rec.needs.every((n) => n.picks.every((p) => p.kind === 'eden:clothes_line')));
  assert.equal(rec.left_out, 1);
  assert.match(answer('find', ['line', '--lines'], LINES), /^1 match "line" \(1 not drawn left out; --undrawn shows them\):/);
  assert.equal(answer('find', ['washing'], ENTRIES).left_out, 0, 'a library that draws every kind leaves none out');
});

test('#6474 A2: --undrawn shows both, the undrawn one marked drawn: false; --all keeps its meaning', () => {
  const found = answer('find', ['washing', 'line', '--undrawn'], LINES);
  assert.deepEqual(found.matches.map((m) => [m.kind, m.drawn]), [['eden:clothes_line', undefined], ['eden:drying_line', false]]);
  assert.equal(found.left_out, 0);
  assert.equal(answer('catalog', ['--undrawn'], LINES).count, 2);
  assert.ok(answer('recommend', ['a', 'drying', 'line', '--undrawn'], LINES).needs[0].picks.some((p) => p.kind === 'eden:drying_line' && p.drawn === false));
  assert.match(answer('find', ['drying', '--undrawn', '--lines'], LINES), /eden:drying_line .*\(not drawn: nobody sees it\)/);
  const many = Array.from({ length: 30 }, (_, i) => entry(`eden:line_${i}`, 'laundry', 'A line.'));
  assert.equal(answer('find', ['line'], many).matches.length, 25);
  assert.equal(answer('find', ['line', '--all'], many).matches.length, 30);
});

test('#6474 A3, soulsimulation/soulsimulation#11627: a place of an undrawn kind says that nobody sees it, and names the nearest that is drawn; a drawn kind, or one with no entry, none', () => {
  const kinds = Object.fromEntries(LINES.map((e) => [e.kind, e]));
  const note = 'this has no shape in its entry, so most likely nobody sees it. eden:clothes_line has one: `souls god place eden:clothes_line`, with the same words';
  assert.deepEqual(undrawnNote({ op: 'edit', ops: [{ op: 'place', name: 1, kind: 'eden:drying_line', in: 7 }] }, () => kinds, {}, 'souls'), { note });
  assert.deepEqual(undrawnNote({ op: 'edit', ops: [{ op: 'place', name: 1, kind: 'drying_line', in: 7 }] }, () => kinds, {}, 'souls'), { note }, 'a bare name');
  assert.deepEqual(undrawnNote({ op: 'edit', world: { verb: 'place', kind: 'eden:drying_line' } }, () => kinds, {}, 'souls'), { note });
  assert.deepEqual(undrawnNote({ op: 'edit', ops: [{ op: 'place', kind: 'eden:drying_line' }, { op: 'place', kind: 'eden:clothes_line' }] }, () => kinds, {}, 'souls'),
    { note: note.replace('this has', 'eden:drying_line has') });
  assert.deepEqual(undrawnNote({ op: 'edit', ops: [{ op: 'place', kind: 'eden:clothes_line' }] }, () => kinds, {}, 'souls'), {});
  assert.deepEqual(undrawnNote({ op: 'edit', ops: [{ op: 'place', kind: 'eden:unknown' }] }, () => kinds, {}, 'souls'), {});
  // soulsimulation/soulsimulation#9928: the world's own words of that edit stay, before it
  assert.deepEqual(undrawnNote({ op: 'edit', ops: [{ op: 'place', name: 1, kind: 'eden:drying_line', in: 7 }] }, () => kinds, { ok: true, note: '99 becomes 6' }, 'souls'), { note: `99 becomes 6; ${note}` });
  assert.deepEqual(undrawnNote({ op: 'describe' }, () => { throw new Error('read only for a place'); }), {});
  // it stands there: the command that puts the other in its place, for each of them
  assert.deepEqual(undrawnNote({ op: 'edit', ops: [{ op: 'place', name: 1, kind: 'eden:drying_line' }] }, () => kinds, { ok: true, names: { 1: '4d-7', 2: '4d-8' } }, 'souls'), { note: 'this has no shape in its entry, so most likely nobody sees it: `souls god look 4d-7` shows. If nothing is there: `souls god select --ids 4d-7,4d-8 --replace eden:clothes_line` puts eden:clothes_line there, which has one' });
  // several kinds in one command, one of them undrawn; none of its sort drawn: no name is made up; a plan shows as it is built
  const more = { ...kinds, 'eden:hug': { ...entry('eden:hug', 'greeting', 'Two hug.', { undrawn: true, synonyms: ['clothes'] }), roles: {} }, 'eden:fog': entry('eden:fog', 'air', 'Fog.', { undrawn: true }), 'eden:gravel': { ...entry('eden:gravel', 'ground', 'Gravel.', { undrawn: true }), owner: 'place' }, 'eden:beach_sign': entry('eden:beach_sign', 'sign', 'A sign.', { undrawn: true }),
    'eden:trail_sign': entry('eden:trail_sign', 'field', 'A sign on a post.', { synonyms: ['sign'] }), 'eden:sign_kit': entry('eden:sign_kit', 'field', 'Parts of a sign.', { synonyms: ['sign'] }), 'eden:oak_shelf_timber': entry('eden:oak_shelf_timber', 'storage', 'Boards.', { undrawn: true }), 'eden:shelf': entry('eden:shelf', 'storage', 'A shelf.'), 'eden:rack': entry('eden:rack', 'storage', 'A rack.', { synonyms: ['shelf'] }),
    'mars:rack': entry('mars:rack', 'construction', 'Where a rack goes.', { tags: ['plan', 'marked'] }) };
  assert.equal(undrawnNote({ op: 'edit', world: { verb: 'place', kind: 'eden:clothes_line,eden:drying_line', scatter: '4' } }, () => more, {}, 'souls').note.split('. ')[0], 'eden:drying_line has no shape in its entry, so most likely nobody sees it');
  assert.deepEqual(undrawnNote({ op: 'edit', ops: [{ op: 'place', kind: 'eden:hug' }] }, () => more, {}, 'souls'), { note: 'this is something Souls do together: there is nothing to see of it' });
  const noteFor = (req) => undrawnNote({ op: 'edit', ...req }, () => more, {}, 'souls').note, at = (kind, op = {}) => noteFor({ ops: [{ op: 'place', kind, ...op }] });
  assert.equal(at('eden:fog'), 'this has no shape in its entry, so most likely nobody sees it');
  // a word of its name is another's whole name; a sign by its last word and its sort is a sign, whatever sort that one is under
  assert.match(at('eden:beach_sign'), /eden:trail_sign has one: `souls god place eden:trail_sign`/);
  assert.match(at('eden:oak_shelf_timber'), /eden:shelf has one/);
  // ground goes over an area: at a point the note says how, laid over one (or along a line) there is none
  assert.equal(at('eden:gravel'), 'this is ground: nothing is seen of it at a point; `souls god place eden:gravel --rect cx,cz,w,d` lays it over an area');
  for (const how of [{ area: '[[0,0],[9,0],[9,9]]' }, { rect: '0,0,9,9' }, { circle: '0,0,9' }, { path: '[[0,0],[9,0]]' }]) assert.equal(noteFor({ world: { verb: 'place', kind: 'eden:gravel', ...how } }), undefined);
  assert.equal(at('eden:gravel', { fields: { 11: [[0, 0], [1000, 0], [1000, 1000]] } }), undefined, 'its outline is given');
  assert.match(noteFor({ world: { verb: 'place', kind: 'eden:fog', scatter: '4', rect: '0,0,9,9' } }), /most likely nobody sees it/, 'four at points in it');
  assert.deepEqual(undrawnNote({ op: 'edit', ops: [{ op: 'place', kind: 'mars:rack' }] }, () => more, {}, 'souls'), { note: 'this is a building plan: it shows as its parts are built' });
  assert.deepEqual(undrawnNote({ op: 'edit', ops: [{ op: 'place', kind: 'mars:site' }] }, () => ({ ...more, 'mars:site': { ...entry('mars:site', 'construction', 'Where a shade goes.'), children: { build: {} } } }), {}, 'souls').note, 'this is a building plan: it shows as its parts are built');
});

test('souls#6723: "sit" names a kind Souls sit on at rest (its form), never a word inside another use\'s synonym', () => {
  const library = [
    entry('eden:exercise_chair', 'exercise', 'A sturdy chair for sets of sit-to-stand rises.', { synonyms: ['chair_rise', 'sit_to_stand'], slots: { seat: { posture: 'sit' } }, forms: { rises_3: {} } }),
    entry('eden:log', 'seat', 'A fallen log with a mossy top where two can sit.', { slots: { seat_1: { posture: 'sit' } }, forms: { sit: {} } }),
    entry('eden:hearth', 'camp', 'A stone hearth where a fire burns.', { synonyms: ['fire'], text: { fire: 'fire' } }),
  ];
  const d = recommend(library, 'a place to sit by a fire');
  assert.deepEqual(d.needs.map((n) => [n.for, n.picks[0].kind, n.picks[0].why]), [['sit', 'eden:log', ['does=sit']], ['fire', 'eden:hearth', ['aka=fire']]]);
  const sit = search(library, 'sit');
  assert.deepEqual(sit.map((h) => [h.row.kind, h.why[0]]), [['eden:log', 'does=sit'], ['eden:exercise_chair', 'aka~sit']]);
});

test('souls#6723: a form scores below a whole synonym: "make" is the workbench (its other name), not the bed one makes', () => {
  const library = [
    entry('eden:bed', 'rest', 'A bed to sleep in.', { slots: { bed: { posture: 'lie' } }, forms: { make: {}, sleep: {} } }),
    entry('eden:workbench', 'work', 'A sturdy bench to make and mend things at.', { synonyms: ['make', 'work_table'], forms: { build: {} } }),
    entry('eden:log', 'seat', 'A fallen log with a mossy top.', { slots: { seat_1: { posture: 'sit' } }, forms: { sit: {} } }),
    entry('eden:pew', 'seat', 'A long wooden pew.', { slots: { seat_1: { posture: 'sit' } }, forms: { sit: {} } }),
    entry('eden:sofa', 'seat', 'A soft sofa for two.', { slots: { seat_1: { posture: 'sit' } }, forms: { sit: {} } }),
    entry('eden:exercise_chair', 'exercise', 'A sturdy chair for sets of rises.', { synonyms: ['sit_to_stand'], forms: { rises_3: {} } }),
  ];
  assert.deepEqual(search(library, 'make').map((h) => [h.row.kind, h.why[0]]), [['eden:workbench', 'aka=make'], ['eden:bed', 'does=make']]);
  assert.deepEqual(search(library, 'sit', { limit: 3 }).map((h) => h.row.kind), ['eden:log', 'eden:pew', 'eden:sofa']);
  assert.deepEqual(recommend(library, 'a place to sit').needs.map((n) => [n.for, n.picks.map((p) => p.kind)]), [['sit', ['eden:log', 'eden:pew', 'eden:sofa']]]);
});

test('find: a kind of that name left out by a filter is named with the command that finds it, not "make your own"', () => {
  const lib = [entry('eden:chair', 'furniture', 'A wooden chair.', { slots: { seat: { admits: 'body', posture: 'sit' } } }), entry('eden:pew', 'seating', 'A pew.')];
  const said = answer('find', ['chair', '--category', 'seating', '--has', 'slot:sit'], lib);
  assert.deepEqual([said.matches, 'your_own' in said], [[], false]);
  assert.match(said.without, /^eden:chair is there, in furniture: `.*god find chair --has slot:sit`$/);
  assert.match(answer('find', ['chair', '--category', 'seating', '--lines'], lib), /eden:chair is there, in furniture: `.*god find chair`\./);
  assert.match(answer('find', ['chair', '--has', 'form:ring'], lib).without, /god find chair`$/);
  // a word with a sign a shell reads is printed in quotes
  for (const [q, printed] of [["captain's chair", `"captain's chair"`], ['chair & table', '"chair & table"'], ['wooden chair', 'wooden chair']]) assert.ok(answer('find', [q, '--has', 'form:ring'], lib).without.endsWith(`god find ${printed}\``), q);
  assert.ok(answer('find', ['rowboat', '--category', 'seating'], lib).your_own, 'none anywhere: your own');
});
