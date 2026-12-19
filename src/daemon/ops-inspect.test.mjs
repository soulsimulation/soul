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
import { bind as bindIntents } from './intents.mjs';
import { bind, suggestionFor } from './ops-inspect.mjs';
import { bind as bindTogether } from './ops-together.mjs';

const kindAt = (f) => JSON.parse(readFileSync(join(KIT, 'share/content/kinds', f), 'utf8'));
const scope = 'ab'.repeat(16), id = (n) => `${scope}-${n}`, ref = (n) => [Buffer.from(scope, 'hex'), n];
const home = mkdtempSync(join(tmpdir(), 'soul-8796-'));
after(() => rmSync(home, { recursive: true, force: true }));

/** A room with this Soul's body (1), Ada's (2) and a thing of `kind` (3) linked as `links` ({role: [Soul counters]}). */
function roomWith(entry, links = {}) {
  const held = new Map(), put = (m) => { const raw = encode(new Map(m)), h = `1220${createHash('sha256').update(raw).digest('hex')}`; held.set(h, raw); return Buffer.from(h, 'hex'); };
  const link = (kind, ends) => [1, new Map([[1, kind], [2, ends.map(ref)]])];
  const node = (n, kind, children = [], own = []) => put([[1, ref(n)], [2, kind], ...(n === 9 ? [] : [[3, ref(9)], [7, new Map([[2, [n * 1e6, 0, 0]]])]]), [9, own], [10, children]]);
  const body = kindAt('body/humanoid.json'), of = (n) => [link('souls:body-of', [n, n + 100])];
  const hall = node(9, 'eden:room', [node(1, body.kind, [], of(1)), node(2, body.kind, [], of(2)), node(3, entry.kind, [], Object.entries(links).map(([k, e]) => link(`eden:${k}`, [3, ...e])))]);
  const kinds = { [body.kind]: body, [entry.kind]: entry }, copy = { roots: () => JSON.stringify({ 0: hall.toString('hex') }), record: (h) => held.get(h) };
  const asked = [], d = { NS: 'eden', ME: id(101), home, seat: { world: 'w' }, copy, logged: [], heldKinds: () => kinds, heldState: () => ({ nodes: {} }), appliesNow: () => undefined,
    mineIn: () => [id(1), id(101)], findRows: () => [], findOne: () => null, readyChoices: () => [], unreachedNow: () => null, verdicts: (cs) => { asked.push(...cs); return cs.map(() => ({ verdict: 'yes' })); } };
  bind(d); bindTogether(d); bindIntents(d);
  return asked;
}
const refused = (verb, target, reason, args) => ({ sequence: 1, verbs: [verb], target, ...(args ? { args } : {}), answers: [{ answer: 'refused', reason }] });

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
