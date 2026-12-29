// `look` beside a tennis court: what there is to join never leaves its `here` empty. Eden's two courts by their real
// entry and nodes, the things that stand by them, and the lines `look` really gives for joining.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { placer } from '../carry/carry.mjs';
import { metresFrom } from '../daemon/reads.mjs';
import { openNear, toJoinLines } from '../together/join.mjs';
import { BRIEF_MOST, HERE_KEPT, brief, commandOf, shortJoin, withRoomFor } from './brief.mjs';
import { entriesFrom } from './laid.mjs';

const entry = (path) => JSON.parse(readFileSync(new URL(`../../kit/share/content/kinds/${path}.json`, import.meta.url), 'utf8'));
const KINDS = Object.fromEntries(['play/tennis_court'].map(entry).map((e) => [e.kind, e]));
entriesFrom(() => KINDS);
after(() => entriesFrom(() => ({})));

const id = (n) => `${'cd5ce79e'.repeat(4)}-${n}`, GROUND = id(1), ME = id(2), COURT = id(5811), COURT_2 = id(5813);
const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
/** What stands by the courts, as metres from the middle of the first (99.5, 103.5). */
const BY = [['lamp-district-45', 5, -2], ['east-lamp-101-7', 0, 7], ['lamp-district-39', -7, 1], ['promenade-bench-10', 8, 5], ['trees-set-116', -8, 6], ['east-lamp-109-7', 11, 6], ['trees-set-115', 12, 7],
  ['market-street-shop-1-door-1', 14, 7], ['east-lamp-101-8', -2, 17], ['market-street-shop-1', 17, 5], ['trees-set-117', -18, 3], ['promenade-bench-11', 19, 2]];
function world({ courts = true, slot } = {}) {
  const rows = new Map(), add = (n, name, kind, parent, at, hidden = {}) => {
    const r = { id: n, name, kind, parent, path: parent ? ['ground 1'] : [], children: 0, ...(at ? { pos: [at[0] * 1e6, 0, at[1] * 1e6] } : {}) };
    for (const [k, v] of Object.entries({ fields: new Map(), ...hidden })) Object.defineProperty(r, k, { value: v });
    rows.set(n, r);
    return r;
  };
  add(GROUND, 'ground 1', 'eden:ground', null).children = 99;
  add(ME, 'Ada', 'souls:body', slot ? COURT : GROUND, slot ? [0, 0] : [101.2, 97.3], slot ? { slot } : {}).soul = id(3);
  if (courts) for (const [n, name, z] of [[COURT, 'sports-tennis-1', 94500], [COURT_2, 'sports-tennis-2', 113500]]) add(n, name, 'eden:tennis_court', GROUND, [0, 0], { fields: new Map([[11, rect(93500, z, 105500, z + 18000)]]), ...(slot && n === COURT ? { linked: { 'eden:player': [ME] } } : {}) });
  BY.forEach(([name, x, z], i) => add(id(9000 + i), name, 'eden:lamp', GROUND, [99.5 + x, 103.5 + z]));
  for (const [i, [name, x]] of [['place-region-seafront', 120], ['place-region-market', 130], ['place-region-sports-ground-pitch', 70], ['place-region-south-avenue', 85]].entries()) {
    Object.assign(add(id(11000 + i), name, 'eden:place', GROUND, null, { outline: rect(x * 1000, 95000, x * 1000 + 9000, 110000) }), { titled: true });
  }
  return rows;
}
const mine = [ME, id(3)], entryOf = (r) => KINDS[r?.kind];
const looked = (rows, most = BRIEF_MOST) => {
  const metres = metresFrom(rows, ME, { placed: true }), from = (n) => (rows.get(n) ? metres(rows.get(n)) : undefined);
  const open = openNear(rows, { served: null, kinds: KINDS, mine, metres: from, entryOf, at: placer(rows, (n) => rows.get(n)?.slot ?? null, entryOf) });
  const toJoin = toJoinLines(open, [], { nameOf: (n) => rows.get(n)?.name ?? n });
  return { toJoin, look: brief(rows, { me: ME, metres, toJoin, now: 'standing', holding: [], most }) };
};
const bytes = (b) => Buffer.byteLength(JSON.stringify(b));

test('beside the courts look names the nearest five things, both courts to join, and stays within its size', () => {
  for (const most of [BRIEF_MOST, 1700, 1500]) {
    const { toJoin, look } = looked(world(), most);
    assert.equal(toJoin.length, 2);
    assert.ok(look.here.length >= HERE_KEPT, `${look.here.length} here of ${most} bytes`);
    assert.deepEqual(look.here.slice(0, 2).map((l) => l.split(' ')[0]), ['sports-tennis-1', 'lamp-district-45'], 'nearest first: the court it stands on');
    assert.equal(look.here[0], `sports-tennis-1 (${COURT}, you are there)`);
    assert.ok(bytes(look) <= most, `${bytes(look)} of ${most} bytes`);
    // each court still by its name, how far it is and its whole command
    [COURT, COURT_2].forEach((court, i) => assert.ok(look.to_join[i].includes(`(${court}, `) && look.to_join[i].endsWith(`\`join ${court}\``), look.to_join[i]));
  }
});

test('a player on the court is told how to leave in full, and still what is around it', () => {
  const { toJoin, look } = looked(world({ slot: 3 }), 1500);
  assert.ok(look.here.length >= HERE_KEPT, `${look.here.length}`);
  assert.equal(look.to_join[0], toJoin[0]);
  assert.match(look.to_join[0], /^you are the player at the tennis court .*`leave /);
});

test('what this Soul is in is never left out, with activities listed before it: how to leave is always said', () => {
  const rows = world({ slot: 3 }), { toJoin } = looked(rows), own = toJoin[0], metres = metresFrom(rows, ME, { placed: true });
  const dances = [1, 2].map((n) => `Bo's dance (${id(700 + n)}, ${n} m, not started yet) has free places: dancer (3): \`join ${id(700 + n)}\``);
  const heard = [1, 2, 3].map((n) => ({ from: id(800 + n), name: 'Bo', words: 'come and dance with us by the water when the game is over, '.repeat(2) }));
  for (const most of [1850, 1500, 1300]) {
    const b = brief(rows, { me: ME, metres, heard, work: ['Bo offers you a place in a carry crew near rack frame 1 (c1): carry accept Bo'], toJoin: [...dances, own, toJoin[1]], most });
    assert.ok(b.to_join.includes(own), `${most}: ${JSON.stringify(b.to_join)}`);
    if (b.to_join.length < 4) assert.ok(b.left[0].startsWith(`${4 - b.to_join.length} more to join near: \`join `), b.left[0]);
  }
});

test('with room for five, nothing gives way', () => {
  const rows = world({ courts: false }), { look } = looked(rows);
  assert.equal(look.outward.length, 4);
  const one = 'the piano (p-1, 8 m, an upright piano: sit at its bench) has free places: pianist. You are not a member. Joining walks you to your place and you stay until you send `leave p-1`: `join p-1`';
  const b = brief(rows, { me: ME, metres: metresFrom(rows, ME, { placed: true }), toJoin: [one] });
  assert.deepEqual([b.to_join, b.outward.length], [[one], 4]);
});

test('the farthest gives way first; what is no longer said is counted, with its command', () => {
  const lines = [1, 2, 3, 4].map((n) => `the piano "p${n}" (${id(n)}, ${n} m, an upright piano) has free places: pianist (1). You are not a member. Joining walks you to your place and you stay until you send \`leave ${id(n)}\`: \`join ${id(n)} pianist\` or \`join ${id(n)}\``);
  assert.equal(shortJoin(lines[0]), `the piano "p1" (${id(1)}, 1 m, an upright piano) has free places: pianist (1). You are not a member: \`join ${id(1)} pianist\` or \`join ${id(1)}\``);
  for (const kept of ['you are the pianist at the piano (p-1, 3 m): to go: `leave p-1`', 'frame_1 of deck row: a loose one 2 m away (b-2): `carry open b-2 --to d-1 frame_1`']) assert.equal(shortJoin(kept), kept);
  const rows = world({ courts: false }), b = brief(rows, { me: ME, metres: metresFrom(rows, ME, { placed: true }), toJoin: lines, most: 1100 });
  assert.ok(b.here.length >= HERE_KEPT, `${b.here.length}`);
  assert.ok(b.to_join.length < 4 && b.to_join[0].includes('"p1"'));
  const gone = [1, 2, 3, 4].slice(b.to_join.length).map((n) => `\`join ${id(n)}\``);
  assert.equal(b.left[0], `${gone.length} more to join near: ${gone.join('; ')}`);
  // a dance someone opened, a rack's open place, and a thing with no free place, whose title holds brackets
  assert.equal(commandOf(`Fin's dance-together (${id(7)}, 3 m, not started yet) has free places: dancer (1): \`join ${id(7)}\``), `\`join ${id(7)}\``);
  assert.equal(commandOf('back beam 1 of rack frame 1: a rack beam, 2 hands, a loose one 2 m away (b-2): `carry open b-2 --to d-1 frame_1`'), '`carry open b-2 --to d-1 frame_1`');
  assert.equal(commandOf(`the stage "The (old) one" (${id(8)}, 4 m, a stage (small)) has no free place. You are not a member.`), 'the stage "The (old) one"');
  assert.ok(bytes(b) <= 1100, `${bytes(b)}`);
});

test('a table this Soul was let out of says so however full the answer: it is no member, and the table\'s event ended', () => {
  const rows = world(), { toJoin } = looked(rows), metres = metresFrom(rows, ME, { placed: true });
  const ended = toJoin[0].replace(' m) has', ' m, its event "A late game" ended at 15:41) has');
  assert.notEqual(ended, toJoin[0]);
  for (const most of [1850, 1500, 1300, 1100, 900]) {
    const b = brief(rows, { me: ME, metres, toJoin: [ended], most });
    assert.match(b.to_join[0], /its event "A late game" ended at 15:41\) has free places: player \(4\)\. You are not a member/, `${most}`);
    assert.ok(b.to_join[0].endsWith(`\`join ${COURT}\``));
    // with others nearer it is not the line left out
    const four = [1, 2, 3].map((n) => ended.replaceAll(COURT, id(700 + n)).replace(/, its event [^)]*/, ''));
    assert.ok(brief(rows, { me: ME, metres, toJoin: [...four, ended], most }).to_join.some((l) => l.includes('its event "A late game" ended at 15:41')), `${most}`);
  }
});

test('where this Soul stands (at_m) never costs a name, and is left out before one is', () => {
  const at = { at_m: [101.2, 97.3] };
  for (let most = 1300; most <= BRIEF_MOST; most += 7) {
    const { look } = looked(world(), most), all = withRoomFor(look, at, most);
    assert.deepEqual(all.here, look.here, `${most}`);
    assert.equal('at_m' in all, bytes({ ...look, ...at }) <= most, `${most}`);
    assert.ok(bytes(all) <= Math.max(most, bytes(look)), `${bytes(all)} of ${most}`);
  }
  assert.deepEqual(withRoomFor(looked(world()).look, at).at_m, at.at_m, 'and is there in an ordinary look');
  assert.equal('at_m' in withRoomFor({ here: ['x'.repeat(80)] }, at, 100), false);
});
