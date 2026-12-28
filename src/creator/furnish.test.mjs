// A creator's furnish (#3728): today's recipes on an export of the copy, with no daemon and no world. The served
// proof (a full-Eden townhouse emptied and furnished again through `node eden.mjs god furnish`) is in the pull request.
import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { asSent, bareHouses, bareSaid, checkedFurnish, furnishOps, kindFor, putSaid, roomKindOf, styleOf } from './furnish.mjs';
import { requestOf } from './souls-god.mjs';

const S = '0'.repeat(32);
const hex = (t) => ({ hex: Buffer.from(t).toString('hex') });
const pose = (frame, at = [0, 0, 0]) => ({ frame, at, orientation: [1 << 30, 0, 0, 0], support: { which: 1, node: frame, height: 0 } });
// A townhouse with one 4 × 4 m kitchen whose door (to the ground) is on its +z wall, and a chair already in it.
const house = (chair) => [
  { id: `${S}-1`, kind: 'eden:ground@1', parent: null, fields: {} },
  { id: `${S}-2`, kind: 'eden:townhouse@1', parent: `${S}-1`, fields: { 2: hex('core-townhouse@3') }, pose: pose(`${S}-1`) },
  { id: `${S}-3`, kind: 'eden:floor@1', parent: `${S}-2`, fields: { 5: 0 }, pose: pose(`${S}-2`) },
  { id: `${S}-4`, kind: 'eden:room@1', parent: `${S}-3`, pose: pose(`${S}-3`, [1_000_000, 0, 0]),
    fields: { 1: hex('e_1/kitchen'), 11: [[-2000, -2000], [2000, -2000], [2000, 2000], [-2000, 2000]], 22: [[{ id: `${S}-9` }, 'eden:door', 1000, 2000, 0, 1000, 2100]] },
    links: [{ id: `${S}-9`, type: 'eden:doorway', ends: [`${S}-4`, `${S}-1`], owner: 0 }] },
  ...(chair ? [{ id: `${S}-5`, kind: 'eden:chair@1', parent: `${S}-4`, fields: { 1: hex('e_1/kitchen-chair-1') }, pose: pose(`${S}-4`, [-1_500_000, 0, -1_500_000]) }] : []),
];
const kinds = {
  'eden:room@1': { owner: 'room', admits: ['thing'], slots: {} },
  'eden:workbench@1': { owner: 'thing', admits: [], slots: {} },
  'eden:table@1': { owner: 'thing', admits: [], slots: { 1: ['thing'] } },
  'eden:bowl@1': { owner: 'thing', admits: [], slots: {} },
  'eden:chair@1': { owner: 'thing', admits: [], slots: {} },
};
const entries = { 'eden:workbench': [1600, 900, 600], 'eden:table': [1200, 750, 800], 'eden:bowl': [200, 80, 200], 'eden:chair': [450, 900, 450] };
for (const k of Object.keys(entries)) entries[k] = { geometry: { bounds_mm: entries[k] } };

test('today\'s names: a def\'s style, a room\'s kind, a recipe def\'s pinned kind', () => {
  assert.equal(styleOf(hex('core-townhouse@3')), 'townhouse');
  assert.equal(roomKindOf(hex('e_df85cd6d/bedroom-2')), 'bedroom');
  assert.equal(kindFor('core/bench-seat@1', { 'eden:bench_seat@12ab': {} }), 'eden:bench_seat@12ab');
  assert.equal(kindFor('core/statue@1', kinds), null);
});

test('a kitchen furnished from today\'s townhouse recipe: in the room, out of its doorway, a bowl on the table', () => {
  const out = furnishOps(house(false), `${S}-2`, { kinds, entries });
  assert.equal(out.ok, undefined, JSON.stringify(out));
  assert.match(out.says, /townhouse, front s/);
  const by = Object.fromEntries(out.placed.map((p, k) => [p.name, out.ops[k]]));
  assert.deepEqual(Object.keys(by), ['e_1/kitchen-counter', 'e_1/kitchen-table', 'e_1/kitchen-bowl', 'e_1/kitchen-chair-1', 'e_1/kitchen-stool']);
  assert.equal(by['e_1/kitchen-stool'].kind, 'eden:chair@1', 'a stool\'s next def, as today');
  for (const o of out.ops.filter((o) => o.at)) {
    assert.equal(o.in, `${S}-4`);
    assert.ok(Math.abs(o.at[0]) <= 2000 && Math.abs(o.at[2]) <= 2000, `${o.kind} in the room: ${o.at}`);
    assert.deepEqual(o.support, { which: 1, node: `${S}-4`, height: 0 });
  }
  // The door is at x 0, z 2000 in the room's frame: nothing solid within 0.8 m of it.
  for (const o of out.ops.filter((o) => o.at)) assert.ok(!(Math.abs(o.at[0]) < 800 && o.at[2] > 1000), `${o.kind} out of the doorway: ${o.at}`);
  assert.deepEqual(by['e_1/kitchen-bowl'], { op: 'place', name: 3, kind: 'eden:bowl@1', in: 2, slot: 1, fields: { 1: hex('e_1/kitchen-bowl') } });
  // The second chair's poses all cut a way in this small kitchen (today's ways check, `ways.mjs`).
  assert.deepEqual(out.dropped.map((d) => d.name), ['e_1/kitchen-chair-2']);
  assert.match(out.dropped[0].why, /way/);
});

test('a second furnish leaves what is there by today\'s name, and a piece standing there is in the way', () => {
  const out = furnishOps(house(true), `${S}-4`, { kinds, entries });
  assert.ok(out.notes.includes('e_1/kitchen-chair-1 already there'));
  assert.ok(!out.placed.some((p) => p.name === 'e_1/kitchen-chair-1'));
  assert.equal(furnishOps(house(false), `${S}-3`, { kinds, entries }).code, 'furnish.no-rooms');
  assert.equal(furnishOps(house(false), `${S}-2`, { kinds, entries, style: 'igloo' }).code, 'furnish.style');
});

test('with no kinds text here (a served creator\'s home), the kinds the world already uses are its kinds', () => {
  const out = furnishOps(house(true), `${S}-2`, { entries });
  assert.deepEqual(out.placed.map((p) => p.name), ['e_1/kitchen-chair-2', 'e_1/kitchen-stool']);
  assert.ok(out.dropped.some((d) => d.name === 'e_1/kitchen-table' && /no kind/.test(d.why)));
});

test('the edit is checked under its claim: a piece the check refuses is dropped, a claims refusal is the furnish\'s', () => {
  // The table refused (its slot, say): it goes, with the bowl on it; the rest is checked again and sent.
  let asked = 0;
  const out = checkedFurnish(furnishOps(house(false), `${S}-2`, { kinds, entries }), (ops) => {
    asked++;
    const k = ops.findIndex((o) => o.kind === 'eden:table@1');
    return k >= 0 ? { ok: false, code: 'edit.slot', op: k } : { ok: true };
  });
  assert.equal(asked, 2);
  assert.ok(!out.ops.some((o) => o.kind === 'eden:table@1' || o.kind === 'eden:bowl@1'), JSON.stringify(out.ops));
  // The second chair was dropped by the ways check before the edit was checked (#3961).
  assert.match(out.says, /3 pieces in 1 rooms, 3 dropped; dropped: e_1\/kitchen-chair-2 \(would cut the way[^)]*\), e_1\/kitchen-table \(edit.slot\), e_1\/kitchen-bowl \(edit.slot\)/);
  // Inside another's live claim (or outside a helper's own): the whole furnish is refused by name, nothing dropped.
  for (const code of ['edit.claimed', 'edit.outside-claim', 'edit.claim-unknown']) {
    const refused = checkedFurnish(furnishOps(house(false), `${S}-2`, { kinds, entries }), () => ({ ok: false, code, op: 0, detail: 'x' }));
    assert.deepEqual([refused.ok, refused.code, refused.op, refused.ops], [false, code, 0, undefined]);
  }
});

// #5006 row 22: the Hello Hamlet cottage's bedroom as its world has it (`describe`): 2.23 × 2.72 m, its 1.2 m door to
// the next room halfway along a long wall. Its double bed (1.47 × 2.06 m) leaves at most 0.72 m to that wall.
const smallBedroom = (width = 2230) => [
  { id: `${S}-1`, kind: 'eden:ground@1', parent: null, fields: {} },
  { id: `${S}-2`, kind: 'eden:cottage@1', parent: `${S}-1`, fields: { 2: hex('core-cottage@3') }, pose: pose(`${S}-1`) },
  { id: `${S}-3`, kind: 'eden:floor@1', parent: `${S}-2`, fields: { 5: 0 }, pose: pose(`${S}-2`) },
  { id: `${S}-4`, kind: 'eden:room@1', parent: `${S}-3`, pose: pose(`${S}-3`),
    fields: { 1: hex('e_1/bedroom'), 11: [[-width / 2, -1360], [width / 2, -1360], [width / 2, 1360], [-width / 2, 1360]], 22: [[{ id: `${S}-9` }, 'eden:door', width / 2 + 60, -25, 90012, 1200, 2100]] },
    links: [{ id: `${S}-9`, type: 'eden:doorway', ends: [`${S}-4`, `${S}-5`], owner: 0 }] },
  { id: `${S}-5`, kind: 'eden:room@1', parent: `${S}-3`, pose: pose(`${S}-3`, [3_000_000, 0, 0]), fields: { 1: hex('e_1/landing'), 11: [[-800, -1360], [800, -1360], [800, 1360], [-800, 1360]] } },
];
const beds = (single) => ({
  kinds: { 'eden:room@1': {}, 'eden:bed@1': {}, ...(single ? { 'eden:bunk@1': {} } : {}) },
  entries: { 'eden:bed': { geometry: { bounds_mm: [1470, 960, 2060] } }, 'eden:bunk': { geometry: { bounds_mm: [1010, 1800, 2010] } } },
});

test('#5006 row 22: a double bed that leaves no room to reach it gives way to a single bed, and the answer says so', () => {
  const out = furnishOps(smallBedroom(), `${S}-4`, beds(true));
  assert.deepEqual(out.placed.map((p) => [p.name, p.kind]), [['e_1/bedroom-bed', 'eden:bunk']], JSON.stringify(out));
  // where the world's own furnish put it on that cottage: against the back wall, west of the doorway's way
  assert.deepEqual([out.ops[0].kind, out.ops[0].at, out.ops[0].orientation], ['eden:bunk@1', [-228, 0, -315], [1 << 30, 0, 0, 0]]);
  assert.deepEqual(out.instead, [{ name: 'e_1/bedroom-bed', kind: 'eden:bunk', for: 'eden:bed', why: 'in a doorway' }]);
  assert.match(out.says, /1 pieces in 1 rooms, 4 dropped; e_1\/bedroom-bed is a single bed \(eden:bunk\): a double \(eden:bed\) does not fit with room to reach it/);
  const sent = checkedFurnish(out, () => ({ ok: true }));
  assert.match(sent.says, /^furnish \S+ \(cottage, front s\): 1 pieces in 1 rooms, 4 dropped; e_1\/bedroom-bed is a single bed \(eden:bunk\): .+; dropped: e_1\/bedroom-rug \(no kind/);
  // a check that refuses the single bed drops it, and the answer no longer says it was placed
  const refused = checkedFurnish(furnishOps(smallBedroom(), `${S}-4`, beds(true)), (ops) => (ops.length ? { ok: false, code: 'edit.admits', op: 0 } : { ok: true }));
  assert.equal(refused.code, 'furnish.nothing');
  // a bedroom the double fits keeps it
  assert.deepEqual(furnishOps(smallBedroom(3200), `${S}-4`, beds(true)).placed.map((p) => p.kind), ['eden:bed']);
});

test('#5006 row 22: where no bed fits, the bed is dropped saying so, with why for each', () => {
  const none = furnishOps(smallBedroom(1500), `${S}-4`, beds(true));
  assert.equal(none.ops.length, 0, JSON.stringify(none.ops));
  assert.match(none.dropped[0].why, /^no bed fits: eden:bed .+; eden:bunk .+/);
  assert.equal(none.dropped[0].name, 'e_1/bedroom-bed');
  // a world with no single bed among its kinds says that
  const pinned = furnishOps(smallBedroom(), `${S}-4`, beds(false));
  assert.match(pinned.dropped[0].why, /^no bed fits: eden:bed .+; no single bed among the world's kinds$/);
  assert.match(checkedFurnish(pinned, () => ({ ok: true })).detail, /e_1\/bedroom-bed \(no bed fits: /);
});

test('#3961: a furnish whose ways check dropped a piece is still one edit under its claim: refused edit.claimed in another\'s', () => {
  // The kitchen is inside a live claim. The stand-in judge is the claims rule (#3701): a batch under no claim that
  // places anything in the claimed room is refused edit.claimed at that operation; under the claim it is made.
  const judge = (claim) => (ops) => {
    const k = ops.findIndex((o) => o.in === `${S}-4`);
    return claim === 'c:kitchen' || k < 0 ? { ok: true } : { ok: false, code: 'edit.claimed', op: k, detail: 'inside c:kitchen' };
  };
  const ways = furnishOps(house(false), `${S}-2`, { kinds, entries });
  assert.deepEqual(ways.dropped.map((d) => d.name), ['e_1/kitchen-chair-2'], 'the ways check dropped the second chair first');
  const refused = checkedFurnish(ways, judge(undefined));
  assert.deepEqual([refused.ok, refused.code, refused.op, refused.ops], [false, 'edit.claimed', 0, undefined], JSON.stringify(refused));
  const under = checkedFurnish(furnishOps(house(false), `${S}-2`, { kinds, entries }), judge('c:kitchen'));
  assert.equal(under.ops.filter((o) => o.in === `${S}-4`).length, 4, JSON.stringify(under.ops));
  assert.match(under.says, /5 pieces in 1 rooms, 1 dropped; dropped: e_1\/kitchen-chair-2 \(would cut the way/);
});

test('#5006 row 22: a piece turned east or west is checked by its own footprint turned, never one facing south', () => {
  // A 2.8 × 3.6 m bedroom whose door to the landing is in its east wall; today's cottage bed (1.47 × 2.06 m) facing east
  // along the west wall would stand 2.06 m into the room, its foot in the doorway's way.
  const Q90 = Math.round(Math.SQRT1_2 * (1 << 30));
  const bedroom = (doorZ) => [
    { id: `${S}-1`, kind: 'eden:ground@1', parent: null, fields: {} },
    { id: `${S}-2`, kind: 'eden:cottage@1', parent: `${S}-1`, fields: { 2: hex('core-cottage@3') }, pose: pose(`${S}-1`) },
    { id: `${S}-3`, kind: 'eden:floor@1', parent: `${S}-2`, fields: { 5: 0 }, pose: pose(`${S}-2`) },
    { id: `${S}-4`, kind: 'eden:room@1', parent: `${S}-3`, pose: pose(`${S}-3`),
      fields: { 1: hex('e_1/bedroom'), 11: [[-1500, -1200], [1300, -1200], [1300, 2400], [-1500, 2400]], 22: [[{ id: `${S}-9` }, 'eden:door', 1300, doorZ, 90000, 800, 2100]] },
      links: [{ id: `${S}-9`, type: 'eden:doorway', ends: [`${S}-4`, `${S}-5`], owner: 0 }] },
    { id: `${S}-5`, kind: 'eden:room@1', parent: `${S}-3`, pose: pose(`${S}-3`, [3_000_000, 0, 0]), fields: { 1: hex('e_1/landing'), 11: [[-1600, -1200], [1600, -1200], [1600, 2400], [-1600, 2400]] } },
  ];
  const bed = { kinds: { 'eden:room@1': {}, 'eden:bed@1': {} }, entries: { 'eden:bed': { geometry: { bounds_mm: [1470, 960, 2060] } } } };
  // the door level with the room's middle: no pose keeps the bed out of its way (it was let in, facing east, at x -0.43)
  const blocked = furnishOps(bedroom(600), `${S}-4`, bed);
  assert.equal(blocked.ops.length, 0, JSON.stringify(blocked.ops));
  // (a double bed with no single among the world's kinds is dropped as #5057 words it, the doorway as its why)
  assert.deepEqual(blocked.dropped.find((d) => d.name === 'e_1/bedroom-bed'), { name: 'e_1/bedroom-bed', why: 'no bed fits: eden:bed in a doorway; no single bed among the world\'s kinds' });
  // the door nearer the foot of the room: the bed stands facing south, west of the doorway's way
  const free = furnishOps(bedroom(900), `${S}-4`, bed);
  assert.deepEqual(free.ops.map((o) => [o.kind, o.at, o.orientation]), [['eden:bed@1', [-350, 0, -130], [1 << 30, 0, 0, 0]]]);
  assert.notEqual(free.ops[0].orientation[2], Q90);
});

/** The library's records by kind, as the kit has them. */
const library = () => {
  const dir = new URL('../../kit/share/content/kinds/', import.meta.url);
  return Object.fromEntries(readdirSync(dir).flatMap((d) => readdirSync(new URL(`${d}/`, dir)).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(new URL(`${d}/${f}`, dir), 'utf8')))).map((e) => [e.kind, e]));
};
/** The rows of one `eden:<kind>` as the world puts it down: a floor a level, its rooms, their doorways, its stairs. */
function putDown(kind, all) {
  const b = all[`eden:${kind}`].building, id = (n) => `${S}-${n}`, ids = Object.fromEntries(b.rooms.map((r, i) => [r.id, id(10 + i)]));
  const turned = (mdeg) => { const a = (mdeg / 1000) * (Math.PI / 360); return [Math.round(Math.cos(a) * 2 ** 30), 0, Math.round(Math.sin(a) * 2 ** 30), 0]; };
  return [
    { id: id(1), kind: 'eden:ground@1', parent: null, fields: {} },
    { id: id(2), kind: `eden:${kind}@1`, parent: id(1), fields: { 2: hex(b.def) }, pose: pose(id(1)) },
    ...[...new Set(b.rooms.map((r) => r.floor))].map((level) => ({ id: id(50 + level), kind: 'eden:floor@1', parent: id(2), pose: pose(id(2)),
      fields: { 5: level, 14: b.floors.filter((f) => f.level === level).map((f) => [f.y, f.polygon]), 21: (b.stairs ?? []).filter((s) => s.from === level).map((s, i) => [{ id: id(200 + i) }, 'eden:stairs', s.to, s.width, s.y0, s.y1, s.path]) } })),
    ...b.rooms.map((r) => {
      const doors = b.openings.map((o, i) => ({ ...o, link: id(100 + i) })).filter((o) => o.kind === 'door' && o.from === r.id);
      return { id: ids[r.id], kind: 'eden:room@1', parent: id(50 + r.floor), pose: { ...pose(id(50 + r.floor), r.pose.slice(0, 3).map((v) => v * 1000)), orientation: turned(r.pose[3]) },
        fields: { 1: hex(`e_1/${r.id}`), 11: r.polygon, 22: doors.map((o) => [{ id: o.link }, 'eden:door', ...o.at, o.yaw, o.width, o.height]) },
        links: doors.map((o) => ({ id: o.link, type: 'eden:doorway', ends: [ids[r.id], ids[o.to] ?? id(1)], owner: 0 })) };
    }),
  ];
}
/** What `furnish` puts in a new `kind` of the library, whole. */
function furnished(kind, all) {
  const pinned = Object.fromEntries([...Object.keys(all), 'eden:room'].map((k) => [`${k}@1`, { owner: k === 'eden:room' ? 'room' : 'thing', admits: k === 'eden:room' ? ['thing'] : [], slots: {} }]));
  const out = furnishOps(putDown(kind, all), `${S}-2`, { kinds: pinned, entries: all });
  assert.equal(out.ok, undefined, JSON.stringify(out));
  assert.equal(out.notes?.length ?? 0, 0, `${kind} has a recipe of its own`);
  return out;
}

test('soulsimulation/soulsimulation#11592: a cafe and a bar furnished have places to sit at a table or counter, and the cafe has coffee', () => {
  const all = library(), stands = (kind) => furnished(kind, all).ops.map((o) => o.kind.split('@')[0]);
  const cafe = stands('cafe'), bar = stands('bar'), seats = (list, k) => list.filter((x) => x === k).length;
  assert.ok(seats(cafe, 'eden:chair') >= 3 && seats(cafe, 'eden:round_table') === 2, cafe.join(' '));
  assert.ok(seats(bar, 'eden:stool') >= 2 && seats(bar, 'eden:chair') >= 2 && seats(bar, 'eden:round_table') >= 1, bar.join(' '));
  assert.ok(all['eden:chair'].forms.sit && all['eden:stool'].forms.sit, 'a Soul sits on both');
  assert.ok(cafe.includes('eden:counter'), cafe.join(' '));
  assert.equal(all['eden:counter'].stock.cups.kind, 'eden:cup_of_coffee', 'whose cups are coffee');
});

test('soulsimulation/soulsimulation#11592: a building placed has bare rooms, said with what fills them; anything else is none', () => {
  const all = library(), id = `${S}-7`, bare = (ops, names, entries = () => all) => bareHouses(ops, names, entries);
  const one = bare([{ op: 'place', name: 1, kind: 'eden:cafe@1220ab' }], { 1: id });
  assert.deepEqual(one, [{ name: 1, thing: id }]);
  assert.deepEqual(bareSaid(one), { furnish: `its rooms are empty: \`furnish ${id}\` puts in what belongs there` });
  assert.equal(bareSaid(bare([{ op: 'place', name: 1, kind: 'eden:cafe' }, { op: 'place', name: 2, kind: 'eden:lighthouse' }], { 1: id, 2: `${S}-8` })).furnish, `the rooms of 2 buildings are empty: \`furnish <id>\` puts in what belongs there, for each of ${id}, ${S}-8`);
  assert.match(bareSaid(Array.from({ length: 40 }, (_, i) => ({ thing: `t-${i}` }))).furnish, /t-31 and the 8 after them in `names`$/);
  assert.deepEqual(bare([{ op: 'place', name: 1, kind: 'eden:cafe' }, { op: 'place', name: 2, kind: 'eden:floor', in: 1 }], { 1: id, 2: `${S}-8` }), [], 'a copy of a furnished one');
  assert.deepEqual(bare([{ op: 'place', name: 1, kind: 'eden:chair' }, { op: 'set', node: id, field: 1, value: 2 }], { 1: id }, () => assert.fail('no record is read for it')), []);
  assert.deepEqual(bareSaid([]), {});
  // a creator's own, whatever its name, by its own record: the revision placed, else the only one
  const tower = `mine:round_tower@1220${'c'.repeat(64)}`, rooms = { building: { rooms: [{ id: 'reading room' }] } }, own = (kind, made) => bareHouses([{ op: 'place', name: 1, kind }], { 1: id }, () => assert.fail('the library is not read for it'), () => made);
  for (const made of [{ [tower]: rooms }, { 'mine:round_tower': rooms }]) assert.deepEqual(own(tower, made), one);
  for (const made of [{ [tower]: {}, 'mine:round_tower': rooms }, {}]) assert.deepEqual(own(tower, made), [], 'no rooms in the one placed');
  assert.deepEqual(bareHouses([{ op: 'place', name: 1, kind: 'eden:cafe' }], { 1: id }, () => all, () => assert.fail('no definition is read for the library')), one);
});

test('a house placed by its short name is the one the client chose for it: the library\'s, or a creator\'s own of the same name', () => {
  const all = library(), id = `${S}-7`, rooms = { building: { rooms: [{ id: 'reading room' }] } }, mine = `mine:cottage@1220${'c'.repeat(64)}`;
  const bare = (asked, sent, made = {}) => bareHouses(asSent([{ op: 'place', name: 1, kind: asked }], JSON.stringify([{ op: 'place', name: 1, kind: sent }])), { 1: id }, () => all, () => made).map((h) => h.thing);
  for (const kind of ['cottage', 'cafe', 'house', 'shop']) for (const asked of [kind, `eden:${kind}`]) assert.deepEqual(bare(asked, `eden:${kind}@1220ab`), [id], asked);
  assert.deepEqual(bare('chair', 'eden:chair@1220ab'), []);
  assert.deepEqual([bare('cottage', mine, { [mine]: rooms }), bare('cottage', mine, { [mine]: {} })], [[id], []], 'the creator\'s own: by its own rooms, not the library\'s');
  // an edit that carries more than its operations, and one with a definition between
  const edit = [{ op: 'define', name: 2, entry: {} }, { op: 'place', name: 1, kind: 'cottage' }, { op: 'remove', node: id }];
  assert.deepEqual(asSent(edit, JSON.stringify({ stood: {}, ops: [{ op: 'place', name: 2, kind: 'souls:kind@1220ee' }, { op: 'place', name: 1, kind: 'eden:cottage@1220ab' }, edit[2]] })), [edit[0], { ...edit[1], kind: 'eden:cottage@1220ab' }, edit[2]]);
  const full = [{ op: 'place', name: 1, kind: 'eden:cottage@1220ab' }]; assert.equal(asSent(full, 'not read'), full);
});

test('soulsimulation/soulsimulation#11592: what went into new houses is said in one line, the most of a kind first', () => {
  assert.equal(putSaid(['eden:bed@1', 'eden:chair@1', 'eden:round_table@1', 'eden:chair@1'], 1), 'its rooms got 4 things: 2 chairs, bed, round table');
  assert.equal(putSaid(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'h'].map((k) => `eden:${k}@1`), 2), 'the rooms of 2 houses got 9 things: 2 hs, a, b, c, d, e and 2 more');
});

test('soulsimulation/soulsimulation#11592: `place` asks for furniture, `--bare` for none, and a check, a place that waits or another verb never does', () => {
  const at = ['eden:cottage', '--in', 'aa-1', '--at', '12,0,-4'], furnish = (...argv) => requestOf(argv).furnish;
  assert.deepEqual([furnish('place', 'cottage', ...at.slice(1)), furnish('place', 'cottage', ...at.slice(1), '--bare')], [true, undefined], 'by its short name too');
  assert.equal(furnish('place', ...at), true);
  assert.deepEqual(requestOf(['place', ...at, '--bare']), (({ furnish: _, ...r }) => r)(requestOf(['place', ...at])), 'the same edit');
  assert.deepEqual([furnish('check', 'place', ...at), furnish('check', 'place', ...at, '--bare'), furnish('move', 'aa-3', '--at', '1,0,1')], [undefined, undefined, undefined]);
});

test('soulsimulation/soulsimulation#11592: a round house with a winding stair is furnished in the middle of its rooms, on their floors', () => {
  const all = library(), out = furnished('lighthouse', all), rooms = new Set(out.placed.map((p) => p.room));
  assert.equal(rooms.size, 5, JSON.stringify(out.dropped));
  // over the stair there is no floor: upstairs every corner of a thing lies on the floor's own surface
  const ring = all['eden:lighthouse'].building.floors[1].polygon, r = Math.min(...ring.map(([x, z], i) => { const [a, b] = ring[(i + 1) % ring.length]; return Math.hypot((x + a) / 2, (z + b) / 2); }));
  for (const [i, o] of out.ops.entries()) {
    if (out.placed[i].room === 'e_1/entrance') continue;
    const [w, , d] = all[o.kind.split('@')[0]].geometry.bounds_mm, turned = Math.abs(o.orientation[2]) > 2 ** 29 && Math.abs(o.orientation[0]) > 2 ** 29, [hx, hz] = turned ? [d / 2, w / 2] : [w / 2, d / 2];
    assert.ok(Math.hypot(Math.abs(o.at[0]) + hx, Math.abs(o.at[2]) + hz) <= Math.hypot(...ring[0]) && Math.max(Math.abs(o.at[0]) + hx, Math.abs(o.at[2]) + hz) <= r + 1, `${out.placed[i].name} at ${o.at}`);
  }
  assert.ok(out.placed.some((p) => p.name === 'e_1/lantern-stool'));
});
