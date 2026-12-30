// soulsimulation#8796: a refusal's next step through the daemon's own path (`suggestionFor`), from a copy's records and
// the world's published kinds: the card gathering's two refusals, whose steps could not help (`wave`, `leave`).
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { encode } from 'cborg';
import { KIT } from '../../tools/kit.mjs';
import { thingParts } from '../find/find.mjs';
import { actsOf, bind as bindIntents } from './intents.mjs';
import { waitsForRise } from './moves.mjs';
import { askedId, bind, inspect, rememberedThings, suggestionFor } from './ops-inspect.mjs';
import { bind as bindTogether } from './ops-together.mjs';

const kindAt = (f) => JSON.parse(readFileSync(join(KIT, 'share/content/kinds', f), 'utf8'));
const scope = 'ab'.repeat(16), id = (n) => `${scope}-${n}`, ref = (n) => [Buffer.from(scope, 'hex'), n];
const home = mkdtempSync(join(tmpdir(), 'soul-8796-'));
after(() => rmSync(home, { recursive: true, force: true }));

let bindFind;
/** A room with this Soul's body (1), Ada's (2) and a thing of `kind` (3) linked as `links` ({role: [Soul counters]}).
 *  `inIt`: which of the two bodies are in the thing, each with its slot's number. */
function roomWith(entry, links = {}, inIt = {}) {
  const held = new Map(), put = (m) => { const raw = encode(new Map(m)), h = `1220${createHash('sha256').update(raw).digest('hex')}`; held.set(h, raw); return Buffer.from(h, 'hex'); };
  const link = (kind, ends) => [1, new Map([[1, kind], [2, ends.map(ref)]])];
  const node = (n, kind, children = [], own = []) => put([[1, ref(n)], [2, kind], ...(inIt[n] ? [[4, inIt[n]]] : []), ...(n === 9 ? [] : [[3, ref(inIt[n] ? 3 : 9)], [7, new Map([[2, [n * 1e6, 0, 0]]])]]), [9, own], [10, children]]);
  const body = kindAt('body/humanoid.json'), of = (n) => [link('souls:body-of', [n, n + 100])];
  const bodies = (inside) => [1, 2].filter((n) => Boolean(inIt[n]) === inside).map((n) => node(n, body.kind, [], of(n)));
  const hall = node(9, 'eden:room', [...bodies(false), node(3, entry.kind, bodies(true), Object.entries(links).map(([k, e]) => link(`eden:${k}`, [3, ...e])))]);
  const kinds = { [body.kind]: body, [entry.kind]: entry }, copy = { roots: () => JSON.stringify({ 0: hall.toString('hex') }), record: (h) => held.get(h) };
  const asked = [], d = { NS: 'eden', ME: id(101), home, seat: { world: 'w' }, copy, logged: [], heldKinds: () => kinds, heldState: () => ({ nodes: {} }), appliesNow: () => undefined,
    mineIn: () => [id(1), id(101)], namedRows: (rows) => rows, readAge: async () => ({ age: 0 }), closing: async (out) => out, findRows: () => [], findOne: () => null, readyChoices: () => [], unreachedNow: () => null, verdicts: (cs) => { asked.push(...cs); return cs.map(() => ({ verdict: 'yes' })); } };
  bind(d); bindTogether(d); bindIntents(d);
  bindFind = (findOne) => bind({ ...d, findOne });
  return asked;
}
const refused = (verb, target, reason, args) => ({ sequence: 1, verbs: [verb], target, ...(args ? { args } : {}), answers: [{ answer: 'refused', reason }] });

// soulsimulation#9782: a band has no written state until a tune is called, and its leader was named to nobody until then.
test('inspect names who holds a thing none of whose state was ever written, and states no state', async () => {
  roomWith(kindAt('music/band.json'), { leader: [2] });
  const said = await inspect({ this: id(3) });
  assert.deepEqual([said.ok, Object.entries(said.linked ?? {}).map(([k, v]) => [k, v.map((x) => x.id)]), 'state' in said], [true, [['leader', [id(2)]]], false]);
  roomWith(kindAt('music/band.json'));
  assert.equal('linked' in await inspect({ this: id(3) }), false, 'nobody there: nothing is said of holders');
});

test('inspect takes a name one thing here has, and says which it was; one several share, or an id that is gone, is refused with the nearest', async () => {
  roomWith(kindAt('music/band.json'));
  const asked = [], one = (a) => bindFind((words, verb) => { asked.push([words, verb]); return a; });
  one({ found: [{ id: id(3), name: 'band 3' }] });
  const said = await inspect({ this: 'the band' });
  assert.deepEqual([said.ok, said.id, said.resolved], [true, id(3), { words: 'the band', id: id(3), name: 'band 3' }]);
  assert.deepEqual(asked, [['the band', null]]);
  assert.equal('resolved' in await inspect({ this: id(3) }), false, 'an id is itself');
  // soulsimulation/soulsimulation#11396: two named exactly so: the nearest, and the other is named
  one({ found: [{ id: id(2), name: 'band' }, { id: id(3), name: 'band' }], tied: 2, exact: [{ id: id(3), name: 'band', metres: 2 }, { id: id(2), name: 'band', metres: 7 }] });
  const near = await inspect({ this: 'band' });
  assert.deepEqual([near.id, near.resolved.same_name], [id(3), `2 things here go by this name: this is the nearest, 2 m away; else ${id(2)}, 7 m away`]);
  asked.length = 1;
  for (const none of [{ found: [{ id: id(3), name: 'band 3' }, { id: id(2), name: 'band 2' }], tied: 2 }, { found: [{ id: id(3), name: 'band 3' }], unmatched: ['red'] }, { found: [] }, null]) {
    one(none);
    const no = await inspect({ this: 'the red band' });
    assert.deepEqual([no.ok, no.code], [false, 'inspect.unknown-id'], JSON.stringify(none));
  }
  asked.length = 0;
  assert.equal((await inspect({ this: id(77) })).code, 'inspect.unknown-id');
  assert.deepEqual(asked, [], 'an id that is not here is never read as a name');
});

// soulsimulation/soulsimulation#9535
test('inspect says how far a thing is and which way, and neither of the Soul\'s own body', async () => {
  roomWith(kindAt('music/band.json'));
  const [it, own] = [await inspect({ this: id(3) }), await inspect({ this: id(1) })];
  assert.deepEqual([it.metres, it.dir, 'metres' in own, 'dir' in own], [2, 'E', false, false]);
});

test('a pick_up of a thing that is pushed suggests its push, and never a gesture', () => {
  const asked = roomWith(kindAt('games/card_table.json'));
  assert.deepEqual(suggestionFor(refused('eden:pick_up', id(1), 'moves_by', { thing: id(3) })), { act: `push:${id(3)}`, name: 'push', checked: 'yes' });
  assert.deepEqual(asked.map((c) => [c.verb, c.this, c.args]), [['eden:push', id(1), { thing: id(3) }]], 'the rules were asked of the push, on that thing');
  // any other refusal of an act of its own body: nothing, rather than a gesture that changes nothing of why
  assert.equal(suggestionFor(refused('eden:lie_down', id(1), 'no-room')), null);
  assert.equal(suggestionFor(refused('eden:point', id(1), 'target-moving', { target: id(3) })), null);
});

test('a deal by one who does not play suggests the join, at a card table, and the diner\'s act at a meal; never a leave', () => {
  roomWith(kindAt('games/card_table.json'), { player: [102] });
  assert.equal(suggestionFor(refused('eden:deal', id(3), 'not-permitted'))?.command, `join ${id(3)}`);
  const meal = kindAt('food/shared_meal.json'), [act] = Object.entries(meal.forms).find(([n, f]) => f.who?.link === 'diner' && !/leave|stop/.test(n)) ?? Object.entries(meal.forms).find(([, f]) => f.who?.link === 'diner');
  roomWith(meal, {});
  assert.equal(suggestionFor(refused(`eden:${act}`, id(3), 'not-permitted'))?.command, `join ${id(3)}`);
  // this Soul plays, and the turn is Ada's: to wait is its own to see, never a leave
  roomWith(kindAt('games/card_table.json'), { player: [101, 102], turn: [102] });
  assert.equal(suggestionFor(refused('eden:play_card', id(3), 'not-permitted')), null);
});

test('an act refused because something changed at the same moment is told to be sent again, as it was sent', () => {
  roomWith(kindAt('games/card_table.json'));
  for (const reason of ['edit.stale', 'edit.body-stale']) {
    const put = suggestionFor({ ...refused('hands:set-down', id(3), reason), command: `set-down ${id(3)} on ${id(2)}` });
    assert.deepEqual([put.command, put.name], [`set-down ${id(3)} on ${id(2)}`, 'set-down']);
    assert.match(put.why, /nothing is wrong with what you sent: send the same again/);
    // the same of an act on a thing; one with arguments this cannot write out is said in words alone
    assert.equal(suggestionFor(refused('eden:sit_in', id(3), reason)).act, `sit_in:${id(3)}`);
    assert.equal(suggestionFor(refused('eden:push', id(1), reason, { thing: id(3) })).act, undefined);
  }
});

// soulsimulation#8826: a place's middle is walked to as a point, which names no storey: only on this Soul's own.
test('a set-down in a place past the reach walks to its middle on this Soul\'s storey, and offers no walk on another', () => {
  const body = kindAt('body/humanoid.json'), held = new Map();
  const put = (m) => { const raw = encode(new Map(m)), h = `1220${createHash('sha256').update(raw).digest('hex')}`; held.set(h, raw); return Buffer.from(h, 'hex'); };
  const outline = [[0, 0], [8_000, 0], [8_000, 4_000], [0, 4_000]];
  // This Soul on floor `stands` (a level of house 10), or on the open ground; the place in the house at `level`, or on the ground.
  const tryIn = (stands, within) => {
    const me = (up) => put([[1, ref(1)], [2, body.kind], [3, ref(up)], [7, new Map([[2, [0, 0, 0]]])], [9, [[1, new Map([[1, 'souls:body-of'], [2, [ref(1), ref(101)]]])]]], [10, []]]);
    const floor = (n, level) => put([[1, ref(n)], [2, 'eden:floor'], [3, ref(10)], [6, new Map([[5, level]])], [10, stands === level ? [me(n)] : []]]);
    const house = put([[1, ref(10)], [2, 'eden:building'], [3, ref(9)], [10, [floor(11, 0), floor(12, 1)]]]);
    const place = put([[1, ref(3)], [2, 'eden:place'], [3, ref(9)], [6, new Map([[11, outline], ...(within ? [[107, [ref(10), ...within]]] : [])])], [10, []]]);
    const root = put([[1, ref(9)], [2, 'eden:ground'], [10, [house, place, ...(stands === undefined ? [me(9)] : [])]]]);
    const copy = { roots: () => JSON.stringify({ 0: root.toString('hex') }), record: (h) => held.get(h) };
    const d = { NS: 'eden', ME: id(101), home, seat: { world: 'w' }, copy, logged: [], heldKinds: () => ({ [body.kind]: body }), heldState: () => ({ nodes: {} }), mineIn: () => [id(1), id(101)], findRows: () => [], findOne: () => null, readyChoices: () => [], unreachedNow: () => null, verdicts: () => [] };
    bind(d); bindTogether(d); bindIntents(d);
    return suggestionFor({ ...refused('hands:set-down', id(5), 'out-of-reach'), command: `set-down ${id(5)} in ${id(3)}` })?.act ?? null;
  };
  const there = 'walk:4,2';
  assert.deepEqual([tryIn(undefined), tryIn(0, [0]), tryIn(1, [1])], [there, there, there], 'its own storey, or both on the ground');
  assert.deepEqual([tryIn(undefined, [1]), tryIn(0, [1]), tryIn(1, [0]), tryIn(1)], [null, null, null, null], 'another storey');
  assert.equal(tryIn(1, []), there, 'a place of every storey');
});

test('soulsimulation#8122: a refusal whose words name the next step gives that step, never another offer; another offer says it is one', () => {
  const said = (verb, reason, detail) => ({ sequence: 1, verbs: [verb], target: id(3), answers: [{ answer: 'refused', reason, detail }] });
  // a taken seat: the world says to wait or ask for another place; the chair's `pull_out` answers nothing of it
  roomWith(kindAt('seating/chair.json'));
  // soulsimulation#9693: in an archived world nothing can be done, so nothing is suggested
  assert.equal(suggestionFor(said('eden:sit', 'world-archived', 'This world is archived')), null);
  assert.deepEqual(suggestionFor(said('eden:sit', 'place.none-free', 'seat; next: wait until one is free, or ask for another place')), { next: 'wait until one is free, or ask for another place' });
  // full hands at a shelf: put something down, never the shelf's `put_back`
  roomWith(kindAt('storage/bookshelf.json'));
  // (nothing in hand in this copy: the world's words stand; with a thing held, its set-down: `fullHandsTry`)
  assert.deepEqual(suggestionFor(said('eden:take', 'no_free_hand', 'it takes a free hand; you have none; next: put down what you hold')), { next: 'put down what you hold' });
  // words that name no step: another offer of the thing is still given, and says what it is
  roomWith(kindAt('seating/chair.json'));
  const other = suggestionFor(said('eden:sit', 'place-unknown', 'Ada'));
  assert.equal(other.other, true, JSON.stringify(other));
  assert.equal(other.then, undefined, 'no "then": it is not a way to the act refused');
  assert.match(other.why, /another act there; it does not make sit possible/);
  assert.notEqual(other.name, 'sit');
});

// soulsimulation/soulsimulation#8122: a watering can filled far from any tap was told `find tap`, three times over, though the copy
// held the nearest one. The world binds a tap within 20 m of the body in its own building, so going there is the step.
test('soulsimulation#8122: a fill with no tap near names the nearest thing that gives water by its id, then the next, never the same find', () => {
  const body = kindAt('body/humanoid.json'), can = kindAt('garden/watering_can.json'), tap = kindAt('kitchen/tap.json'), held = new Map();
  const put = (m) => { const raw = encode(new Map(m)), h = `1220${createHash('sha256').update(raw).digest('hex')}`; held.set(h, raw); return Buffer.from(h, 'hex'); };
  const node = (n, kind, up, x, children = [], own = []) => put([[1, ref(n)], [2, kind], [3, ref(up)], [7, new Map([[2, [x * 1e6, 0, 0]]])], [9, own], [10, children]]);
  const me = node(1, body.kind, 9, 0, [node(3, can.kind, 1, 0)], [[1, new Map([[1, 'souls:body-of'], [2, [ref(1), ref(101)]]])]]);
  const stood = [node(4, tap.kind, 9, 31), node(5, 'eden:sink', 9, 48), node(6, tap.kind, 9, 90), node(7, 'eden:chair', 9, 2)];
  const kinds = { [body.kind]: body, [can.kind]: can, [tap.kind]: tap }, receipts = new Map();
  const world = (things) => {
    const root = put([[1, ref(9)], [2, 'eden:room'], [10, [me, ...things]]]), copy = { roots: () => JSON.stringify({ 0: root.toString('hex') }), record: (h) => held.get(h) };
    const d = { NS: 'eden', ME: id(101), home, seat: { world: 'w' }, copy, logged: [], receipts, heldKinds: () => kinds, heldState: () => ({ nodes: {} }), appliesNow: () => undefined,
      mineIn: () => [id(1), id(101)], findRows: () => [], findOne: () => null, readyChoices: () => [], unreachedNow: () => null, verdicts: (cs) => cs.map(() => ({ verdict: 'yes' })) };
    bind(d); bindTogether(d); bindIntents(d);
  };
  let minute = 0;
  const sent = (verb, target, answer, reason) => {
    const r = { sequence: receipts.size + 1, verbs: [verb], target, sentAt: new Date(Date.UTC(2026, 0, 1, 0, minute++)).toISOString(), answers: [{ answer, ...(reason ? { reason } : {}) }] };
    receipts.set(r.sequence, r);
    return r;
  };
  const fill = () => {
    const r = sent('eden:fill', id(3), 'refused', 'thing.none-selected');
    r.answers[0].detail = 'from: no eden:tap or eden:sink or eden:washbasin or eden:rain_collector within 20 m; next: stand within 20 m of one';
    return suggestionFor(r);
  };
  world(stood);
  // a walk there from before the first refusal says nothing of it
  sent('eden:walk', id(4), 'receipt');
  const first = fill();
  assert.deepEqual([first.act, first.name, first.then, first.command], [`walk:${id(4)}`, 'walk', `fill:${id(3)}`, undefined]);
  assert.match(first.why, new RegExp(`it needs a tap or sink or washbasin or rain collector or drinking fountain or trough near you: walk to ${id(4)}, the nearest \\(31 m in a straight line\\), then send it again`));
  // asked again without going: the same thing, still the step
  assert.equal(fill().act, `walk:${id(4)}`);
  // a walk its own Soul stopped says nothing of the tap either; one that got there and did not help gives way to the next
  sent('eden:walk', id(4), 'resolved', 'act.stopped');
  assert.equal(fill().act, `walk:${id(4)}`);
  sent('eden:walk', id(4), 'receipt');
  const second = fill();
  assert.equal(second.act, `walk:${id(5)}`, 'another kind the form takes: the sink');
  assert.match(second.why, /the next nearest \(48 m in a straight line\)/);
  // no way to the sink: the far tap; then none is left, and the find says what is new
  sent('eden:walk', id(5), 'refused', 'souls:no-way');
  assert.equal(fill().act, `walk:${id(6)}`);
  sent('eden:walk', id(6), 'receipt');
  const none = fill();
  assert.equal(none.command, 'find tap');
  for (const said of [`${id(4)} (you went there)`, `${id(5)} (no way there)`, `${id(6)} (you went there)`]) assert.ok(none.why.includes(said), `${said} in: ${none.why}`);
  assert.doesNotMatch(none.why, new RegExp(id(7)), 'never the chair');
  // filled once: what was tried before is forgotten; so it is after ten minutes
  sent('eden:fill', id(3), 'receipt');
  assert.equal(fill().act, `walk:${id(4)}`);
  sent('eden:walk', id(4), 'receipt');
  assert.equal(fill().act, `walk:${id(5)}`);
  minute += 11;
  assert.equal(fill().act, `walk:${id(4)}`);
  // an act at a thing that stands, and that does not walk back to it, is never sent to the bin: from there the planter is out of reach
  const planter = kindAt('garden/planter.json'), bin = kindAt('garden/compost_bin.json');
  Object.assign(kinds, { [planter.kind]: planter, [bin.kind]: bin });
  world([node(8, planter.kind, 9, 1), node(2, bin.kind, 9, 30)]);
  const fed = sent('eden:feed', id(8), 'refused', 'thing.none-selected');
  fed.answers[0].detail = 'bin: no eden:compost_bin within 20 m; next: stand within 20 m of one';
  assert.deepEqual([suggestionFor(fed).command, suggestionFor(fed).act], ['find compost bin', undefined]);
  // none in the copy at all: a find, as before
  world([stood[3]]);
  receipts.clear();
  assert.deepEqual([fill().command, fill().act], ['find tap', undefined]);
});

// Three answers of a sweep of the shipped acts whose printed command was another act of the same thing (steer, fill,
// weed) under client 0.6.35, against the world's own words.
test('soulsimulation#8122: the command printed is the step the world names: a rise, a set-down, a walk; never another act of the thing', () => {
  const body = kindAt('body/humanoid.json'), boat = kindAt('vehicles/narrowboat.json'), kettle = kindAt('kitchen/kettle.json'), planter = kindAt('garden/planter.json');
  const at = (inside, target) => {
    const held = new Map(), put = (m) => { const raw = encode(new Map(m)), h = `1220${createHash('sha256').update(raw).digest('hex')}`; held.set(h, raw); return Buffer.from(h, 'hex'); };
    const node = (n, kind, up, children = [], own = []) => put([[1, ref(n)], [2, kind], ...(up ? [[3, ref(up)], [7, new Map([[2, [n * 1e5, 0, 0]]])]] : []), [9, own], [10, children]]);
    const me = (up, hands = []) => node(1, body.kind, up, hands, [[1, new Map([[1, 'souls:body-of'], [2, [ref(1), ref(101)]]])]]);
    const rows = inside === 'boat' ? [node(8, boat.kind, 9, [me(8)])] : [me(9, inside === 'full' ? [node(4, 'eden:mug', 1), node(5, 'eden:mug', 1)] : []), node(8, target.kind, 9)];
    const hall = node(9, 'eden:room', null, rows), kinds = { [body.kind]: body, [boat.kind]: boat, [target.kind]: target };
    const d = { NS: 'eden', ME: id(101), home, seat: { world: 'w' }, copy: { roots: () => JSON.stringify({ 0: hall.toString('hex') }), record: (h) => held.get(h) }, logged: [], heldKinds: () => kinds, heldState: () => ({ nodes: {} }), appliesNow: () => undefined,
      mineIn: () => [id(1), id(101)], findRows: () => [], findOne: () => null, readyChoices: () => [], unreachedNow: () => null, verdicts: (cs) => cs.map(() => ({ verdict: 'yes' })) };
    bind(d); bindTogether(d); bindIntents(d);
  };
  const said = (verb, reason, detail, args) => { const r = refused(verb, id(8), reason, args); r.answers[0].detail = detail; return suggestionFor(r); };
  at('boat', boat);
  const rise = said('eden:ride', 'resource-held', `you are lying in canal-narrowboat-1 (${id(8)}), which holds your legs; next: rise, then ask again`);
  assert.deepEqual([rise.act, rise.then], ['eden:rise', `ride:${id(8)}`]);
  const named = (args) => { const step = said('eden:ride', 'resource-held', 'your legs are held; next: rise, then ask again', args); return [step.then, /with all you gave it$/.test(step.why)]; };
  assert.deepEqual([named({ seat: 'left' }), named({ words: { 23: 'see you at nine' } })], [[`ride:${id(8)} seat=left`, false], [`ride:${id(8)}`, true]], 'what it was given goes with it, or is said');
  at('full', kettle);
  const down = said('eden:take', 'no_free_hand', 'it takes a free hand; you have none; next: put down what you hold');
  assert.deepEqual([down.command, down.then], [`set-down ${id(5)} here`, `take:${id(8)}`]);
  at('near', planter);
  const walk = said('eden:pick', 'out-of-reach', 'basket: eden:basket within 20 m is told only within reach; next: walk to it, then ask again');
  assert.deepEqual(walk, { next: 'walk to it, then ask again' }, 'its words alone: the walk itself comes as the refusal\'s own step (`next-step.mjs`), when there is one');
});

// A thing this Soul's copy still shows inside a closed container, refused `thing-missing`: the step was the same act on
// the nearest that offers it, which could be that thing again.
test('an act refused thing-missing on a thing in a closed container names the container\'s own act, never the thing again', () => {
  const body = kindAt('body/humanoid.json'), loaf = kindAt('kitchen/bread_loaf.json'), stump = kindAt('containers/hollow_stump.json'), locker = kindAt('storage/lockers.json');
  // a chest that shows what is in it to whoever opened it or looks in (as the world's is now; this kit's is its owner's)
  const looks = (needs) => ({ who: 'anyone', starts: 'act', needs, steps: [], effects: [{ change: 'link', link: 'looker', from: 'actor', event: 'looked_inside' }] });
  const chest = { ...kindAt('storage/chest.json'), links: { looker: { n: 1, from: 'body', most: 40, audience: { rule: 'everyone' } } }, closed: { audience: { rule: 'linked', link: 'looker' }, fields: [] },
    forms: { close: { who: 'anyone', starts: 'act', needs: [], steps: [], effects: [{ change: 'unlink', link: 'looker', from: 'all', event: 'closed' }] }, open: looks([]), look_in: looks([]) } };
  const vault = { ...locker, kind: 'eden:vault', forms: {} };
  const kinds = Object.fromEntries([body, loaf, stump, chest, locker, vault].map((e) => [e.kind, e]));
  // the loaf (4) in `box` (3), another loaf (5) a little further off, on the floor or in that box too
  const world = (box, { looker = [], second = 'floor', no = [] } = {}) => {
    const held = new Map(), put = (m) => { const raw = encode(new Map(m)), h = `1220${createHash('sha256').update(raw).digest('hex')}`; held.set(h, raw); return Buffer.from(h, 'hex'); };
    const link = (kind, ends) => [1, new Map([[1, kind], [2, ends.map(ref)]])];
    const node = (n, kind, up, children = [], own = []) => put([[1, ref(n)], [2, kind], ...(up ? [[3, ref(up)], [7, new Map([[2, [n * 1e5, 0, 0]]])]] : []), [9, own], [10, children]]);
    const other = (up) => node(5, loaf.kind, up);
    const hall = node(9, 'eden:room', null, [node(1, body.kind, 9, [], [link('souls:body-of', [1, 101])]),
      node(3, box.kind, 9, [node(4, loaf.kind, 3), ...(second === 'box' ? [other(3)] : [])], looker.map((n) => link('eden:looker', [3, n]))), ...(second === 'floor' ? [other(9)] : [])]);
    const d = { NS: 'eden', ME: id(101), home, seat: { world: 'w' }, copy: { roots: () => JSON.stringify({ 0: hall.toString('hex') }), record: (h) => held.get(h) }, logged: [], heldKinds: () => kinds, heldState: () => ({ nodes: {} }), appliesNow: () => undefined,
      mineIn: () => [id(1), id(101)], findRows: () => [], findOne: () => null, readyChoices: () => [], unreachedNow: () => null, verdicts: (cs) => cs.map((c) => ({ verdict: no.includes(c.verb.replace(/^.*:/, '')) ? 'no' : 'yes' })) };
    bind(d); bindTogether(d); bindIntents(d);
  };
  const step = (verb = 'eden:take', target = id(4), args) => suggestionFor(refused(verb, target, 'thing-missing', args));
  const said = (s) => [s.act, s.checked, s.then];
  // one searched: its search, which puts the thing in the hand, so the act is not sent again
  world(stump);
  assert.deepEqual(said(step()), [`search:${id(3)}`, 'yes', undefined]);
  assert.match(step().why, /is closed to you: search is its own act for what is in it/);
  assert.equal(step('eden:pick_up', id(1), { thing: id(4) }).act, `search:${id(3)}`, 'named beside the act\'s own thing');
  // hands the rules refuse it for: still its act, said to be one the rules refuse now
  world(stump, { no: ['search'] });
  assert.deepEqual(said(step()), [`search:${id(3)}`, 'no', undefined]);
  // one opened: the act that shows what is in it and that the rules pass now, then the act again
  world(chest);
  assert.deepEqual(said(step()), [`open:${id(3)}`, 'yes', `take:${id(4)}`]);
  assert.equal(step('eden:pick_up', id(1), { thing: id(4) }).then, `pick_up:${id(1)} thing=${id(4)}`);
  world(chest, { no: ['open'] });
  assert.equal(step().act, `look_in:${id(3)}`);
  // open to this Soul already, or a thing in none: gone, and the nearest other
  world(chest, { looker: [1] });
  assert.equal(step().act, `take:${id(5)}`);
  world(stump);
  assert.equal(step('eden:take', id(77)).act, `take:${id(5)}`, 'never one in a closed container');
  // no act of the container's lets it in, and no other loaf in the open: a find, never either loaf there
  world(vault, { second: 'box' });
  assert.deepEqual([step().act, step().command], [undefined, 'find take']);
  // the kit's own lockers open to whoever opens them
  world(locker, { second: 'box' });
  assert.equal(step().act, `open:${id(3)}`);
});

// soulsimulation/soulsimulation#10067: two suggestions that did not work, found by a sweep of every Eden act.
/** A room with this Soul's body (1) and `things`: `[n, entry, the number of what it is in (9 the room, 1 its hand), its fields]`. */
function roomOf(things, verdict = { verdict: 'yes' }) {
  const held = new Map(), put = (m) => { const raw = encode(new Map(m)), h = `1220${createHash('sha256').update(raw).digest('hex')}`; held.set(h, raw); return Buffer.from(h, 'hex'); };
  const body = kindAt('body/humanoid.json'), kinds = { [body.kind]: body, ...Object.fromEntries(things.map(([, e]) => [e.kind, e])) };
  const within = (p) => things.filter(([, , at]) => at === p).map(([n, e, , f]) => node(n, e.kind, p, within(n), [], f));
  const node = (n, kind, up, children, own = [], fields = null) => put([[1, ref(n)], [2, kind], ...(n === 9 ? [] : [[3, ref(up)], [7, new Map([[2, [n * 1e6, 0, 0]]])]]), ...(fields ? [[6, new Map(fields)]] : []), [9, own], [10, children]]);
  const me = node(1, body.kind, 9, within(1), [[1, new Map([[1, 'souls:body-of'], [2, [1, 101].map(ref)]])]]);
  const hall = node(9, 'eden:room', undefined, [me, ...within(9)]);
  const d = { NS: 'eden', ME: id(101), home, seat: { world: 'w' }, copy: { roots: () => JSON.stringify({ 0: hall.toString('hex') }), record: (h) => held.get(h) }, logged: [], heldKinds: () => kinds, heldState: () => ({ nodes: {} }), appliesNow: () => undefined,
    mineIn: () => [id(1), id(101)], findRows: () => [], findOne: () => null, readyChoices: () => [], unreachedNow: () => null, verdicts: (cs) => cs.map(() => verdict) };
  bind(d); bindTogether(d); bindIntents(d);
}

test('a sip from an empty cup names the take of the pitcher before its pour, unless one is in the hand', () => {
  const cup = kindAt('kitchen/cup.json'), pitcher = kindAt('water/pitcher.json');
  const empty = { verdict: 'no', reason: 'field_differs', words: 'its water is 0', fix: { from: 'forms', form: 'pour', this: id(4), args: { into: id(3) } } };
  const step = (things) => { roomOf(things, empty); const s = suggestionFor(refused('eden:sip', id(3), 'field_differs')); return s && [s.act, s.then]; };
  const pour = (n) => `pour:${id(n)} into=${id(3)}`;
  assert.deepEqual(step([[3, cup, 1], [4, pitcher, 9]]), [`take:${id(4)}`, pour(4)]);
  assert.deepEqual(step([[3, cup, 1], [4, pitcher, 1]]), [pour(4), `sip:${id(3)}`]);
  assert.deepEqual(step([[3, cup, 1], [4, pitcher, 9], [5, pitcher, 1]]), [pour(5), `sip:${id(3)}`], 'the one it holds, not the other');
  assert.equal(step([[3, cup, 1], [5, cup, 1], [4, pitcher, 9]]), null, 'no hand free: the world\'s words stand');
});

test('a put_back with nothing in hand names the pick_up of one, never a find of the one that is there already', () => {
  const stand = kindAt('music/bass_stand.json'), guitar = kindAt('music/bass_guitar.json');
  const step = (things) => { roomOf(things); return suggestionFor({ ...refused('eden:put_back', id(3)), answers: [{ answer: 'refused', reason: 'thing.none-selected', detail: 'bass_guitar: no eden:bass_guitar in hand; next: take one first' }] }); };
  const near = step([[3, stand, 9], [4, guitar, 9]]);
  assert.deepEqual([near.act, near.then], [`pick_up ${id(4)}`, `put_back:${id(3)}`]);
  const there = step([[3, stand, 9], [4, guitar, 3]]);
  assert.deepEqual([there.act, there.command, there.next], [undefined, undefined, 'choose another act']);
  assert.ok(there.why.includes(id(4)), there.why);
  assert.equal(step([[3, stand, 9], [4, guitar, 3], [5, guitar, 9]]).act, `pick_up ${id(5)}`, 'the one that is not in it');
  assert.equal(step([[3, stand, 9]]).command, 'find bass guitar');
});

test('kinds the world says to look for name the nearest one that may be taken: none that is another\'s alone, none in a hand', () => {
  const stand = kindAt('music/bass_stand.json'), guitar = kindAt('music/bass_guitar.json'), cup = kindAt('kitchen/cup.json');
  // a stand whose published entry says nothing of what it takes: the world's step alone says it
  const bare = { ...stand, forms: { put_back: { ...stand.forms.put_back, takes: {} } } }, find = (set, kinds = [guitar.kind]) => ({ find: { kinds, set } });
  const step = (things, told, reason = 'thing.none-selected') => { roomOf([[3, bare, 9], ...things]); return suggestionFor({ ...refused('eden:put_back', id(3)), answers: [{ answer: 'refused', reason, detail: 'words; next: take one first', step: told }] }); };
  const theirs = [[143, ref(102)], [144, 2]], mine = [[143, ref(101)], [144, 2]], open = [[143, ref(102)]];
  for (const reason of ['thing.none-selected', 'not_holding_kind']) {
    const said = step([[4, guitar, 9], [5, guitar, 9]], find('held'), reason);
    assert.deepEqual([said.act, said.then], [`pick_up ${id(4)}`, `put_back:${id(3)}`], reason);
    assert.equal(step([[4, guitar, 9, theirs], [5, guitar, 9]], find('held'), reason).act, `pick_up ${id(5)}`, `${reason}: the nearer is another's alone`);
  }
  assert.equal(step([[4, guitar, 9, mine], [5, guitar, 9]], find('held')).act, `pick_up ${id(4)}`, 'its own');
  assert.equal(step([[4, guitar, 9, open], [5, guitar, 9]], find('held')).act, `pick_up ${id(4)}`, 'another\'s, open to all');
  assert.equal(step([[4, guitar, 9, theirs]], find('held')).command, 'find bass guitar', 'no other: a find that names none');
  // the marks pass down from what it is in
  assert.equal(step([[4, stand, 9, theirs], [2, guitar, 4], [8, guitar, 9]], find('held')).act, `pick_up ${id(8)}`);
  assert.equal(step([[4, stand, 9, theirs], [2, guitar, 4, open], [8, guitar, 9]], find('held')).act, `pick_up ${id(2)}`, 'its own mark comes first');
  // any one of the kinds, and near does as well as in the hand
  assert.equal(step([[4, cup, 9], [5, guitar, 9]], find('here', [guitar.kind, cup.kind])).act, `take:${id(4)}`);
  // to be put in it first, or no step told and nothing in the entry: the world's words stand
  assert.equal(step([[4, guitar, 9]], find('this')), null);
  assert.equal(step([[4, guitar, 9]], null), null);
});

test('a tool kept on the thing it works on is the one to take, with the world\'s step and without; an act that puts one there never takes that', () => {
  const step = (thing, tool, act, reason, told) => { roomOf([[3, thing, 9], [4, tool, 3]]); return suggestionFor({ ...refused(`eden:${act}`, id(3)), answers: [{ answer: 'refused', reason, detail: `${Object.keys(thing.forms[act].takes ?? {})[0]}: words`, ...(told ? { step: { find: { kinds: [tool.kind], set: 'held' } } } : {}) }] }); };
  for (const [thing, tool, act, back] of [['repair/gold_seam_station', 'repair/lacquer_brush', 'restore', 'put_back_brush'], ['repair/mendable_tent', 'repair/sewing_awl', 'mend', 'put_back_awl'], ['exercise/carry_course', 'exercise/carry_weight', 'carry_shuttle', 'put_back_weight']]) {
    const [on, it] = [thing, tool].map((f) => kindAt(`${f}.json`));
    for (const told of [false, true]) {
      const said = step(on, it, act, 'not_holding_kind', told);
      assert.deepEqual([said.act?.endsWith(id(4)), said.then], [true, `${act}:${id(3)}`], `${act}, told ${told}: ${JSON.stringify(said)}`);
      assert.equal(step(on, it, back, 'thing.none-selected', told).next, 'choose another act', `${back}, told ${told}`);
    }
  }
});

test('a named seat held by another act: the step offered asks for that seat again, never for any', () => {
  for (const [seat, said] of [[`${id(3)}/left`, `${id(3)}/left`], [{ node: id(3), slot: 'left' }, `${id(3)}/left`], [{ 23: 'left' }, 'left']]) {
    assert.equal(suggestionFor(refused('eden:deal', id(3), 'thing-reserved', { seat }))?.act, `deal:${id(3)} seat=${said}`);
  }
  const long = suggestionFor(refused('eden:deal', id(3), 'thing-reserved', { words: { 23: 'see you at nine' } }));
  assert.deepEqual([long?.act, /with all you gave it$/.test(long?.why)], [`deal:${id(3)}`, true]);
  // a step is run as it is offered: a word with signs a command line reads for itself is said, never offered
  for (const word of ['$(id)', '`id`', "don't", 'a;b', 'a&b', '>out', '*']) {
    const step = suggestionFor(refused('eden:deal', id(3), 'thing-reserved', { seat: 'left', words: { 23: word } }));
    assert.deepEqual([step?.act, /with all you gave it$/.test(step?.why)], [`deal:${id(3)}`, true], word);
  }
  assert.equal(suggestionFor(refused('eden:deal', id(3), 'thing-reserved'))?.act, `deal:${id(3)}`);
});

test('soulsimulation#11484: a place refused for a moment is asked for again as it was offered: the berth, the seat, the swing, the side of the court', () => {
  for (const [file, slot, offered] of [['rest/bunk', 'upper', 'lie berth=upper'], ['seating/bench', 'left', 'sit seat=left'], ['play/swings', 'swing_1', 'swing place=swing_1'], ['play/tennis_court', 'side_a_1', 'play place=side_a_1']]) {
    const entry = kindAt(`${file}.json`); roomWith(entry);
    const offer = thingParts({ id: id(3), name: 'the one', kind: entry.kind, parent: id(9) }, entry, () => []).find((p) => p.id === `${id(3)}/${slot}`).act;
    assert.equal(offer.replace(`:${id(3)}`, ''), offered);
    const [act] = actsOf(offer.split(' ')), again = (reason, detail) => { const r = refused(act.verb, id(3), reason, act.args); if (detail) r.answers[0].detail = detail; return suggestionFor(r); };
    assert.equal(again('thing-reserved')?.act, offer, `${file}: the same place`);
    assert.match(again('thing-reserved').why, /wait until it is free, then send it again$/);
    // taken for good is another matter: never the same place again
    assert.notEqual(again('place-taken')?.act, offer, `${file}: taken`);
  }
  // a join the world says more about: its own next step stands; refused for another reason, a join is told nothing
  const court = kindAt('play/tennis_court.json'); roomWith(court);
  const r = (reason, detail) => { const x = refused('eden:play', id(3), reason, { place: 'side_a_1' }); x.answers[0].detail = detail; return suggestionFor(x); };
  assert.deepEqual(r('thing-reserved', 'held; next: ask Bo to give it'), { next: 'ask Bo to give it' });
  assert.equal(r('place-no-stand-point', 'nowhere to stand there'), null);
});

test('soulsimulation#11484: a full dance floor or audience never sends its dancer or listener to the deck or the stage', () => {
  for (const [file, verb, word, slot] of [['together/dance_hall', 'join_the_dance', 'spot', 'on_the_floor'], ['together/dance_floor', 'join_the_dance', 'spot', 'on_the_floor'], ['hall/audience_floor', 'join_the_audience', 'spot', 'in_the_audience']]) {
    const entry = kindAt(`${file}.json`); entry.slots[slot].most = 1; // full with one
    roomWith(entry, {}, { 2: Object.keys(entry.slots).indexOf(slot) + 1 });
    for (const args of [undefined, { [word]: slot }]) assert.deepEqual(suggestionFor(refused(`eden:${verb}`, id(3), 'place-taken', args)), { next: `every place there for \`${verb}\` is taken: wait until one is free, or find another like it` }, `${file} ${JSON.stringify(args)}`);
  }
  // the band's player and the meal's diner still get the free place beside
  for (const [file, verb, slot, free] of [['music/band', 'join_player', 'in_front', 'beside'], ['food/shared_meal', 'join_diner', 'west_1', 'west_2']]) {
    const entry = kindAt(`${file}.json`); roomWith(entry, {}, { 2: Object.keys(entry.slots).indexOf(slot) + 1 });
    assert.equal(suggestionFor(refused(`eden:${verb}`, id(3), 'place-taken', { place: slot }))?.act, `${verb}:${id(3)} place=${free}`, file);
  }
});

test('an act this Soul stopped is over as it asked: no other offer of the thing, nor the act again', () => {
  for (const [file, verb] of [['furniture/desk.json', 'write'], ['seating/chair.json', 'sit'], ['storage/bookshelf.json', 'take']]) {
    roomWith(kindAt(file));
    for (const reason of ['act.stopped', 'act.stopped-still-seated']) {
      const r = refused(`dev:${verb}`, id(3), reason);
      r.answers.unshift({ answer: 'accepted' });
      assert.equal(suggestionFor(r), null, `${verb}, ${reason}`);
    }
  }
  // one the world itself refused still gets its next step
  roomWith(kindAt('furniture/desk.json'));
  const full = refused('dev:write', id(3), 'pages_full');
  full.answers[0].detail = 'full; next: choose another desk';
  assert.deepEqual(suggestionFor(full), { next: 'choose another desk' });
});

test('soulsimulation#11484: a place that is taken: the step offered names the nearest that is free, and none when all are taken', () => {
  // `inIt`: which of the two bodies (Soul counters) is in which slot of the thing, as the copy shows it
  const at = (entry, inIt) => roomWith(typeof entry === 'string' ? kindAt(`${entry}.json`) : entry, {}, inIt);
  const step = (form, args, detail) => { const r = refused(`eden:${form}`, id(3), 'place-taken', args); if (detail) r.answers[0].detail = detail; return suggestionFor(r); };
  const full = (s) => [s.act, /^every place there for `\w+` is taken: wait until one is free, or find another like it$/.test(s.next)];
  // the request of the playtest: the left of a bench Ada sits on, by the slot's name and by its id
  at('seating/bench', { 2: 1 });
  for (const seat of ['left', `${id(3)}/left`, { node: id(3), slot: 'left' }, { 23: 'left' }]) {
    const s = step('sit', { seat });
    assert.deepEqual([s.act, s.why], [`sit:${id(3)} seat=right`, 'seat=left is taken, seat=right is free: send this only if that one will do too; else keep to seat=left and wait until it is free'], JSON.stringify(seat));
    const [act] = actsOf(s.act.split(' '));
    assert.equal(waitsForRise([act], { onId: id(9), alone: true, verdict: () => ({ verdict: 'no', reason: 'place-already-held' }) }), false, 'whoever sits elsewhere keeps that seat until this one is sure');
  }
  // none named: the place the world had picked was lost to another on the way, in the world's words; the other is free
  for (const inIt of [{ 2: 1 }, {}]) {
    at('seating/bench', inIt);
    assert.equal(step('sit', undefined, `slot 1 of ${id(3)} is taken by Ada (${id(2)}); next: ask for another place, or wait until it is free`).act, `sit:${id(3)} seat=right`);
    assert.equal(step('sit', undefined, `slot 2 of ${id(3)} is kept for Ada (${id(2)}), for 4 s more`).act, inIt[2] ? undefined : `sit:${id(3)} seat=left`);
  }
  at('seating/bench', { 2: 1 });
  assert.equal(step('sit').act, `sit:${id(3)} seat=right`, 'and with no word of which');
  assert.equal(step('sit', undefined, `bench (${id(3)}): held by Ada`).act, `sit:${id(3)} seat=right`, 'the world says so of one place too');
  // the place refused is never offered, though the copy does not show yet that it is taken
  at('seating/bench', {});
  assert.equal(step('sit', { seat: 'left' }).act, `sit:${id(3)} seat=right`);
  // the one beside it, the later first; never the first of the list for being first
  const beside = (file, form, word, asked, inIt = {}) => { at(file, inIt); return step(form, { [word]: asked }).act.split('=')[1]; };
  const car = kindAt('vehicles/open_car.json'), [ride] = Object.entries(car.forms).filter(([, f]) => Object.values(f.takes ?? {}).some((x) => x?.type === 'slot' && (!x.of || x.of.includes('back_left')))), [seatWord] = Object.entries(ride[1].takes).find(([, x]) => x.type === 'slot');
  assert.deepEqual([beside('seating/theatre_seats', 'sit', 'seat', 'back_3'), beside('seating/theatre_seats', 'sit', 'seat', 'front_2'), beside(car, ride[0], seatWord, 'back_left')], ['back_2', 'front_3', 'back_right']);
  // a place its kind gives only by name is told of, never offered
  const named = kindAt('seating/bench.json'); named.slots.right.by_name = true; at(named, { 2: 1 });
  const only = step('sit', { seat: 'left' });
  assert.deepEqual([only.act, /only seat=right is free, which goes to whoever asks for it by name/.test(only.next)], [undefined, true]);
  // the form asked for stays, with what else it was given
  at('rest/bunk', { 2: 2 });
  assert.equal(step('sleep', { berth: 'upper' }).act, `sleep:${id(3)} berth=lower`);
  assert.match(step('sleep', { berth: 'upper', words: { 23: 'good night' } }).why, /will do too, with all you gave it; else keep to berth=upper/);
  // both taken: no act there
  at('seating/bench', { 1: 2, 2: 1 });
  assert.deepEqual([full(step('sit', { seat: 'left' })), full(step('sit')), full(step('sit', undefined, `bench (${id(3)}): held by Ada, Bo`))], [[undefined, true], [undefined, true], [undefined, true]]);
  // a free place whose name a command line would read for itself, or one this machine cannot tell: as before, none is named
  const odd = kindAt('seating/bench.json'); odd.slots = { left: odd.slots.left, '$(id)': odd.slots.right }; at(odd, { 2: 1 });
  assert.equal(step('sit', { seat: 'left' }).act, `sit:${id(3)}`);
  at('seating/bench', { 2: 1 });
  assert.equal(step('sit', { seat: 'middle' }).act, `sit:${id(3)}`);
});

test('soulsimulation#11484: a place in a game that is taken: the nearest free one is offered as at a bench, though the act makes a player too', () => {
  const step = (args) => { const r = refused('eden:play', id(3), 'place-taken', args); r.answers[0].detail = `slot 1 of tennis_court (${id(3)}) is taken by Ada (${id(2)}); next: ask for another place, or wait until it is free`; return suggestionFor(r); };
  roomWith(kindAt('play/tennis_court.json'), {}, { 2: 1 });
  const named = step({ place: 'side_a_1' });
  assert.deepEqual([named.act, named.other], [`play:${id(3)} place=side_a_2`, true]);
  assert.match(named.why, /^place=side_a_1 is taken, place=side_a_2 is free: send this only if that one will do too; else keep to place=side_a_1/);
  assert.deepEqual([step().act, step().other], [`play:${id(3)} place=side_a_2`, undefined], 'none named: any place will do');
  // no place in it: the world's own words stay
  const cards = kindAt('play/tennis_court.json'); cards.slots = {}; roomWith(cards);
  assert.deepEqual(step({ place: 'side_a_1' }), { next: 'ask for another place, or wait until it is free' });
});

test('soulsimulation#11484: a place asked for by name is never changed for another unasked: the free one is an offer apart, and one taken meanwhile costs no seat', () => {
  const step = (args) => suggestionFor(refused('eden:sit', id(3), 'place-taken', args));
  const row = kindAt('seating/theatre_seats.json');
  roomWith(row, {}, { 2: 6 });
  const offer = step({ seat: 'back_3' });
  assert.deepEqual([offer.act, offer.other, /else keep to seat=back_3 and wait until it is free$/.test(offer.why)], [`sit:${id(3)} seat=back_2`, true, true], 'told apart from the place asked for');
  // the offer taken up: it asks for that very place, with nobody getting up for it before the world has said yes
  const [act, ...more] = actsOf(offer.act.split(' '));
  assert.deepEqual([more.length, suggestionFor(refused(act.verb, act.this, 'thing-reserved', act.args)).act], [0, offer.act]);
  assert.equal(waitsForRise([act], { onId: id(9), alone: true, verdict: () => ({ verdict: 'no', reason: 'place-already-held' }) }), false);
  // somebody was quicker: refused again, and again only an offer
  const again = step({ seat: 'back_2' });
  assert.deepEqual([again.act, again.other], [`sit:${id(3)} seat=back_1`, true]);
  // whoever named no place asked for any: no place of its own to keep to
  assert.equal(step().other, undefined);
});

test('history finds a Soul by any id it goes by: this one by its home\'s id too; a thing and a place by theirs', () => {
  const rows = new Map([[id(1), { id: id(1), name: 'Wren', soul: id(101) }], [id(2), { id: id(2), name: 'Ada', soul: id(102) }], [id(3), { id: id(3), name: 'the table' }]]);
  const of = (by, asked) => askedId(by, asked, { rows, names: new Map([['s_bo', 'Bo']]), me: id(101), soul: 's_wren' });
  for (const w of ['me', 's_wren', 'Wren', id(1), id(101)]) assert.equal(of('soul', w), id(101), w);
  for (const w of ['ada', id(2), id(102)]) assert.equal(of('soul', w), id(102), w);
  assert.deepEqual([of('soul', 'Bo'), of('soul', 's_other'), of('thing', 'the table'), of('thing', id(2)), of('place', id(3))], ['s_bo', undefined, id(3), id(2), id(3)]);
});

test('history finds a thing by the name memory has for it once it is gone: the latest of that name', () => {
  const act = (thing, name) => ({ value: { type: 'outcome', act: `eat:${thing}`, seen: { [thing]: name } } }), names = new Map();
  rememberedThings([act(id(7), 'cherry-pie'), act(id(8), 'cherry-pie'), { value: { type: 'outcome', act: 'clap', seen: {} } }, { value: { type: 'speech', seen: { x: 'cherry-pie' } } }, act(id(9), 'red bench')], names, new Map([[id(9), { id: id(9), name: 'blue bench' }]]));
  assert.deepEqual([...names.keys()], [id(8), id(7)], 'what still stands goes by the name it has now');
  assert.equal(askedId('thing', 'Cherry-Pie', { rows: new Map(), names, me: id(101), soul: 's_wren' }), id(8));
});
