// souls#7032: `look` names who holds each role of a thing and what each is at or holds, from what the world publishes:
// the thing's role links, its public state, and each holder's body (the thing it sits at, the things in its hands).
// The world here is records as the copy holds them (`../brief/copy.mjs` reads them into rows), the band's entry is the
// kit's (`content/kinds/music/band.json`), and no line of the client names the band's kind.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { encode } from 'cborg';
import { rememberPublicWords, rowsOf } from '../brief/copy.mjs';
import { placer } from '../carry/carry.mjs';
import { HOLDERS_NAMED, holdersText, openNear, openPlaces, placesText, toJoinLines } from './join.mjs';

const KINDS = join(import.meta.dirname, '../../kit/share/content/kinds');
const BAND = JSON.parse(readFileSync(join(KINDS, 'music/band.json'), 'utf8'));
const kinds = { [BAND.kind]: BAND }, entryOf = (r) => (r ? kinds[r.entry ?? r.kind] ?? null : null);
const scope = Buffer.from('scope'), hashOf = (raw) => `1220${createHash('sha256').update(raw).digest('hex')}`;
const ref = (n) => [scope, n], idOf = (n) => `${scope.toString('hex')}-${n}`;
const M = 1e6; // a position is held in micrometres

/**
 * A copy of one open ground: the band (node 10) with its tune and playing fields and a role link to each holder's body,
 * a piano and a drum kit each with a player sitting at it, a guitar in a third player's hands, the leader at the stand
 * (in the band itself), and two listeners on a bench. `bodies`: [n, name, soul n, parent n, x m].
 */
function bandWorld({ tune = 'eden:night_train', playing = true, listeners = 2 } = {}) {
  const held = new Map(), raws = [], put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); raws.push(raw); return Buffer.from(h, 'hex'); };
  const words = []; // a body's name is its owner's words, given beside its record (field 30 a reference, key 27 the words)
  const node = (n, kind, parent, x, { fields, links = [], children = [] } = {}) => put(new Map([
    [1, ref(n)], [2, kind], ...(parent ? [[3, ref(parent)]] : []), [5, new Map([[1, 1]])], [7, new Map([[2, [x * M, 0, 0]]])],
    ...(fields ? [[6, new Map(fields)]] : []), [9, links], [10, children]]));
  const body = (n, name, soul, parent, x, children = []) => (words.push([ref(n + 500), Buffer.from(name)]), node(n, 'souls:body', parent, x,
    { fields: [[30, new Map([[21, ref(n + 500)]])]], links: [[1, new Map([[1, 'souls:body-of'], [2, [ref(n), ref(soul)]]])]], children }));
  const guitar = node(40, 'eden:guitar', 23, 0);
  const listen = [[25, 'Ed', 105], [26, 'Fi', 106], [27, 'Gil', 107], [28, 'Hal', 108], [29, 'Ivy', 109], [30, 'Jo', 110], [31, 'Kit', 111], [32, 'Lu', 112]].slice(0, listeners);
  const bodies = { ada: body(20, 'Ada', 100, 10, 2), bo: body(21, 'Bo', 101, 11, 4), di: body(22, 'Di', 102, 12, 6), cy: body(23, 'Cy', 103, 1, 8, [guitar]) };
  const sat = listen.map(([n, name, soul]) => body(n, name, soul, 13, 10));
  const link = (role, n) => [n, new Map([[1, `eden:${role}`], [2, [ref(10), ref(n)]]])];
  const band = node(10, BAND.kind, 1, 3, { fields: [[28, tune], [29, playing]], children: [bodies.ada],
    links: [link('leader', 20), link('player', 21), link('player', 22), link('player', 23), ...listen.map(([n]) => link('listener', n))] });
  const piano = node(11, 'eden:piano', 1, 4, { children: [bodies.bo] }), drums = node(12, 'eden:drum_kit', 1, 6, { children: [bodies.di] });
  const bench = node(13, 'eden:bench', 1, 10, { children: sat });
  const ground = put(new Map([[1, ref(1)], [2, 'eden:ground'], [9, []], [10, [band, piano, drums, bench, bodies.cy]]]));
  const copy = { roots: () => JSON.stringify({ 0: ground.toString('hex') }), record: (h) => held.get(h) };
  rememberPublicWords(copy, encode(new Map([[22, raws], [27, words]])));
  return rowsOf(copy);
}

/** `look`'s line for the band, as the Soul whose body is node `n` (its Soul `n + 80`) reads it: `to_join`'s. */
function lineFor(rows, n) {
  const mine = [idOf(n), idOf(n + 80)], at = placer(rows, () => null, entryOf), here = at(idOf(n))?.pos;
  const metres = (id) => { const p = at(id)?.pos; return p && here ? Math.hypot(p[0] - here[0], p[2] - here[2]) / M : undefined; };
  const nameOf = (id) => (mine.includes(id) ? 'you' : rows.get(id)?.name ?? id);
  const lines = toJoinLines(openNear(rows, { served: { activities: [] }, kinds, mine, metres, entryOf, at, me: idOf(n) }), [], { nameOf });
  return lines.find((l) => l.includes(idOf(10)));
}

test('souls#7032: a player\'s and the leader\'s look name each player at its instrument, the listeners and the tune while it plays', () => {
  const rows = bandWorld(), band = idOf(10);
  const who = 'leader Ada, players Bo at piano 11, Di at drum_kit 12 and you holding guitar 40, listeners Ed at bench 13 and Fi at bench 13';
  assert.equal(lineFor(rows, 23), `you are the player at the band (${band}, night_train (tune), playing, ${who}): stay as long as you like; Ada, Bo, Di, Ed and Fi are here with you, to talk to: \`converse start Ada "<words>"\`; to go: \`leave ${band}\``);
  // the leader stands in the band itself: nothing it is at is named
  assert.equal(lineFor(rows, 20), `you are the leader at the band (${band}, night_train (tune), playing, leader you, players Bo at piano 11, Di at drum_kit 12 and Cy holding guitar 40, listeners Ed at bench 13 and Fi at bench 13): stay as long as you like; yours to send here: call_tune tune=<waltz|harbour_lights|low_tide|night_train|paper_lanterns|open_window>, count_in, end_tune (\`act <verb>:${band}\`); Bo, Di, Cy, Ed and Fi are here with you, to talk to: \`converse start Bo "<words>"\`; to go: \`leave ${band}\``);
  // a listener's seat is named as a player's instrument is: what each holder is at, by the one rule
  assert.match(lineFor(rows, 25), /, listeners you at bench 13 and Fi at bench 13\): stay/);
  // the tune ended: the world clears it to `none` and playing to false; who holds what is still said
  const quiet = lineFor(bandWorld({ tune: 'eden:none', playing: false }), 23);
  assert.doesNotMatch(quiet, /tune|playing|none/);
  assert.match(quiet, new RegExp(`^you are the player at the band \\(${idOf(10)}, leader Ada, players Bo at piano 11`));
});

test('souls#7032: a hall of listeners is named up to its limit and the rest counted; the rule reads roles, never a kind', () => {
  const rows = bandWorld({ listeners: 8 });
  assert.match(lineFor(rows, 23), new RegExp(`listeners ${['Ed', 'Fi', 'Gil', 'Hal', 'Ivy', 'Jo'].map((n) => `${n} at bench 13`).join(', ')} and ${8 - HOLDERS_NAMED} more\\)`));
  // the same words for any thing with roles: holders by role in the entry's order, each with what it is at or holds
  const t = { roles: [{ role: 'speaker', held: ['a', 'b'] }, { role: 'moderator', held: [] }, { role: 'listener', held: ['c'] }], gear: { a: { at: 'lectern 3' }, c: { holding: ['cup 1', 'book 2'] } } };
  assert.deepEqual(holdersText(t, (k) => k.toUpperCase()), ['speakers A at lectern 3 and B', 'listener C holding cup 1 and book 2']);
  const source = readFileSync(join(import.meta.dirname, 'join.mjs'), 'utf8');
  assert.doesNotMatch(source, /eden:band|'band'|"band"/, 'no line of the client names the band\'s kind');
});

test('#8392: the band\'s places, its one leader by name or free with the command that takes it, its players counted', () => {
  const rows = bandWorld(), band = idOf(10), at = placer(rows, () => null, entryOf), mine = [idOf(25), idOf(105)];
  const places = openPlaces(rows, rows.get(band), { entryOf, at, mine });
  assert.deepEqual(places.map((p) => [p.role, p.held]), [['leader', ['Ada']], ['player', ['Bo', 'Di', 'Cy']], ['seated_player', []], ['listener', ['you', 'Fi']]]);
  assert.equal(placesText(places, band), `leader: Ada; player: 3 of ${places[1].room}; seated_player: 0 of ${places[2].room}; listener: 2 of ${places[3].room}`);
  // the leader's place let go: free, with its one command; the same line to a listener, who just joined
  // (a row's links are its own, not enumerable: copied by hand, the leader's left out)
  const was = rows.get(band), row = Object.defineProperty({ ...was }, 'linked', { value: Object.fromEntries(Object.entries(was.linked).filter(([k]) => !k.endsWith('leader'))) });
  const free = new Map(rows).set(band, row);
  const open = openPlaces(free, row, { entryOf, at, mine });
  // #8448: the leader leads the players and listeners (its entry's `leads`), so its free place says what waits on it
  assert.equal(placesText(open, band).split('; ')[0], `leader: free, and players play music only while someone holds it, seated players play music only while someone holds it and listeners wait until someone holds it (\`join ${band} leader\`)`);
  // a role this Soul has just taken counts it, though the copy may not show it yet; one held apart is left first
  assert.equal(placesText([{ role: 'leader', most: 1, room: 1, held: [], apart: ['listener'] }, { role: 'listener', most: 60, room: 60, held: ['Fi'] }], band, { me: 'listener' }),
    `leader: free (\`leave ${band}\`, then \`join ${band} leader\`); listener: 2 of 60`);
  assert.equal(placesText([{ role: 'leader', most: 1, room: 1, held: [] }], band, { me: 'leader' }), 'leader: you');
  assert.equal(openPlaces(rows, null, { entryOf, at }), null);
});
