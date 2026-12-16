// soulsimulation/soulsimulation#8259: the client's own check of an act reads the links its copy holds, as the world's
// rules read them (worldd `needs.rs`: each link the thing's entry declares, by its type, with the acting Soul's end
// as its body). The world here is records as the copy holds them: each thing with the links it owns (record key 9),
// the Soul's body linked `souls:body-of` to its Soul. The entries are the kit's, the rules the kit's WASM build, and
// the world's answer is those rules over the state the world gives them.
import { strict as assert } from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { encode } from 'cborg';
import { SEEN_HELD, judge } from './check.mjs';
import { stateOf } from './state.mjs';

const KIT = join(import.meta.dirname, '../../kit');
const entry = (path) => JSON.parse(readFileSync(join(KIT, 'share/content/kinds', path), 'utf8'));
const kinds = Object.fromEntries(['rest/piano.json', 'music/music_stand_violin.json', 'together/dance_floor.json', 'play/petanque_piste.json', 'doors/door.json']
  .filter((p) => existsSync(join(KIT, 'share/content/kinds', p))).map(entry).map((e) => [e.kind, e]));
let decide = null;
if (existsSync(join(KIT, 'lib/replica_bg.wasm'))) {
  const r = await import(pathToFileURL(join(KIT, 'lib/replica.js')).href);
  r.initSync({ module: readFileSync(join(KIT, 'lib/replica_bg.wasm')) });
  decide = r.rules_decide;
}

const scope = Buffer.from('cd'.repeat(16), 'hex'), ref = (n) => [scope, n], id = (n) => `${scope.toString('hex')}-${n}`;
const ME = id(100), BODY = 1, THING = 10;

/**
 * A copy of one thing (node 10) of `kind` with `fields` (by name) and, for each of its links `{name: [n, ...]}`, a link
 * it owns to each node n (the Soul's own Soul is 100); bodies 1 (this Soul's) to 4, each linked to its Soul (n + 99).
 * `away`: links another held record owns, `[[type, n, m]]`.
 */
function copyOf(kind, { fields = {}, links = {}, away = [] } = {}) {
  const e = kinds[kind], records = new Map(), put = (h, m) => (records.set(h, encode(m)), Buffer.from(h, 'hex'));
  const owned = Object.entries(links).flatMap(([name, ends]) => ends.map((n, k) => [200 + k, new Map([[1, name === 'owner' ? 'souls:owns' : `${kind.split(':')[0]}:${name}`], [2, [ref(n), ref(THING)]]])]));
  const f = new Map(Object.entries(fields).map(([name, v]) => [e.state[name].n, v]));
  const thing = put('10', new Map([[1, ref(THING)], [2, kind], [3, ref(9)], [6, f], [9, owned]]));
  const bodies = [1, 2, 3, 4].map((n) => put(`0${n}`, new Map([[1, ref(n)], [2, 'souls:body'], [3, ref(9)], [9, [
    [300 + n, new Map([[1, 'souls:body-of'], [2, [ref(n), ref(n + 99)]]])],
    ...away.filter(([, a]) => a === n).map(([ty, a, b], k) => [400 + k, new Map([[1, ty], [2, [ref(a), ref(b)]]])])]]])));
  const root = put('09', new Map([[1, ref(9)], [2, 'eden:place'], [10, [thing, ...bodies]]]));
  return { roots: () => JSON.stringify({ x: root.toString('hex') }), record: (h) => records.get(h) };
}

/** The state the world gives its rules: the thing's declared links, each end its node (the acting Soul's own, its body). */
function worldState(kind, { fields = {}, links = {}, away = [] } = {}) {
  const all = { ...Object.fromEntries(Object.keys(kinds[kind].links ?? {}).map((l) => [l, []])) };
  for (const [l, ends] of Object.entries(links)) all[l] = ends.map((n) => id(n === 100 ? BODY : n));
  for (const [ty, a] of away) all[ty.replace(/^[^:]*:/, '')].push(id(a));
  const body = (n) => ({ kind: 'souls:body', hands: { left: null, right: null } });
  return { actor: id(BODY), nodes: { [id(THING)]: { kind, fields, links: all }, ...Object.fromEntries([1, 2, 3, 4].map((n) => [id(n), body(n)])) } };
}

// #8532: where R2 names no fix, the client reads one from the forms (`from: 'forms'`: another Soul's role, say); R2's
// own answer is the world's.
const tell = (v) => [v.verdict, v.reason ?? null, v.fix?.from === 'forms' ? null : v.fix ?? null, v.detail?.already ?? null];

test('#8259: a thing\'s links in the copy are its entry\'s, by type, with this Soul\'s body as itself, and none stated empty', { skip: !kinds['eden:piano'] }, () => {
  const s = stateOf(copyOf('eden:piano', { links: { player: [2] } }), kinds, ME);
  assert.deepEqual(s.nodes[id(THING)].links, { player: [id(2)], primo: [], secondo: [] }, 'another Soul\'s body plays it');
  const mine = stateOf(copyOf('eden:piano', { links: { player: [BODY] } }), kinds, ME);
  assert.deepEqual(mine.nodes[id(THING)].links, { player: [ME], primo: [], secondo: [] }, 'this Soul\'s body is the actor');
  const none = stateOf(copyOf('eden:piano'), kinds, ME);
  assert.deepEqual(none.nodes[id(THING)].links, { player: [], primo: [], secondo: [] }, 'a link with no ends is stated empty');
  assert.equal(none.nodes[id(BODY)].links, undefined, 'a node whose entry is not held states no links');
});

test('#8259: a door the copy holds no link of states none; one held link is stated, so a door another Soul holds open is a no', { skip: !decide || !kinds['eden:door'] }, () => {
  const links = (world) => stateOf(copyOf('eden:door', world), kinds, ME).nodes[id(THING)].links;
  assert.equal(links({}), undefined, 'no form makes an owner\'s link: one the copy does not hold may be one it was not told of');
  assert.deepEqual(links({ links: { owner: [100] } }).owner, [ME]);
  const held = { fields: { open: true }, links: { holder: [2] } };
  assert.deepEqual(links(held).holder, [id(2)], 'the link it holds is kept, no owner\'s link held');
  const v = judge(decide, { verb: 'hold_open', this: id(THING), form: 'hold_open' }, { kinds, state: stateOf(copyOf('eden:door', held), kinds, ME), asker: { sees: [] }, seen: SEEN_HELD });
  assert.deepEqual([v.verdict, v.reason], ['no', 'already_linked']);
});

test('#8259: while an act of this Soul\'s own is unsettled, a link of its own is unknown and another\'s is still a no', { skip: !decide || !kinds['eden:piano'] }, () => {
  const ask = (form, links, unsettled) => judge(decide, { verb: form, this: id(THING), form }, { kinds, state: stateOf(copyOf('eden:piano', { links }), kinds, ME), asker: { sees: [] }, seen: SEEN_HELD, unsettled });
  for (const links of [{ player: [BODY] }, { player: [100] }]) {
    assert.equal(ask('play', links, false).reason, 'already_linked');
    assert.deepEqual(ask('play', links, true), { verdict: 'unknown', why: 'own-act-unsettled' });
  }
  for (const unsettled of [false, true]) assert.equal(ask('play', { player: [2] }, unsettled).reason, 'already_linked');
});

/** Recorded tries (the shared form-rules cases'), each as the world holds it. The violin and petanque tries agree on main
 *  too with kit 2.41, whose rules read no link for a fix: they bind only once a kit carries the rules of
 *  soulsimulation/soulsimulation#8245 (the player's `stop`, a side's scoring, none for a side full of others). */
const TRIES = [
  ['piano play while another Soul plays it', 'eden:piano', 'play', undefined, { links: { player: [2] } }],
  ['piano play_primo while this Soul plays the secondo part', 'eden:piano', 'play_primo', undefined, { links: { secondo: [100], player: [100] } }],
  ['dance floor join_the_dance while this Soul is a dancer', 'eden:dance_floor', 'join_the_dance', { spot: { node: id(THING), slot: 'on_the_floor' } }, { links: { dancer: [100] } }],
  ['violin stand play_sad while its player (this Soul) plays happy', 'eden:music_stand_violin', 'play_sad', undefined, { fields: { music: 'happy' }, links: { player: [100] } }],
  ['violin stand play_sad while another plays happy', 'eden:music_stand_violin', 'play_sad', undefined, { fields: { music: 'happy' }, links: { player: [2] } }],
  ['petanque side_a_wins at one point, side A full of others', 'eden:petanque_piste', 'side_a_wins', undefined, { fields: { side_a_score: 1 }, links: { side_a: [2, 3, 4] } }],
  ['petanque side_a_wins at one point, this Soul on side A', 'eden:petanque_piste', 'side_a_wins', undefined, { fields: { side_a_score: 1 }, links: { side_a: [100] } }],
];

for (const [name, kind, form, args, world] of TRIES) {
  test(`#8259: the local check gives the world's answer: ${name}`, { skip: !decide || !kinds[kind] }, () => {
    const w = JSON.parse(decide(JSON.stringify({ kinds, act: { this: id(THING), form, ...(args ? { args } : {}) }, state: worldState(kind, world), asker: { sees: [] } })));
    const local = judge(decide, { verb: form, this: id(THING), form, ...(args ? { args } : {}) }, { kinds, state: stateOf(copyOf(kind, world), kinds, ME), asker: { sees: [] }, seen: SEEN_HELD });
    assert.notEqual(local.verdict, 'unknown', `the copy holds what this act needs: ${JSON.stringify(local)}`);
    assert.deepEqual(tell(local), tell(w), JSON.stringify({ local, world: w }));
  });
}
