// soulsimulation/soulsimulation#11453: the act `inspect` and `find` offer for a place is one that place is for, over
// every kind of the library: its form lists the place, or lists none, and the rules a world runs (R2, replica's WASM
// build) take the place as one of the form's choices. Before, 22 places were offered another role's act.
import { strict as assert } from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { otherSlot } from '../check/other-slot.mjs';
import { partAct, partsOf } from './find.mjs';

const kit = fileURLToPath(new URL('../../kit', import.meta.url)), KINDS = join(kit, 'share/content/kinds');
const entries = readdirSync(KINDS, { recursive: true }).filter((f) => f.endsWith('.json')).sort()
  .map((f) => JSON.parse(readFileSync(join(KINDS, f), 'utf8'))).filter((e) => e.kind && e.slots);
const id = `${'0a'.repeat(16)}-1`;
/** Every body's place of the library with the act offered for it, read back: `{entry, at, act, form, arg, place}`. */
const offers = entries.flatMap((entry) => partsOf(entry).filter((p) => p.slot && entry.slots[p.at].admits !== 'thing').map((p) => {
  const act = partAct(id, entry, p), [, form, arg, place] = /^(\w+):\S+ (\w+)=(\S+)$/.exec(act) ?? [];
  return { entry, at: p.at, act, form, arg, place };
}));

test('#11453: no place is offered a form that does not list it', () => {
  const taken = offers.filter((o) => o.form);
  assert.ok(taken.length > 200, `${taken.length} offers`);
  assert.deepEqual(taken.filter((o) => { const { of } = o.entry.forms[o.form].takes[o.arg]; return of && !of.includes(o.at); }).map((o) => `${o.entry.kind} ${o.at}: ${o.act}`), []);
  assert.deepEqual([...new Set(offers.filter((o) => !o.form).map((o) => o.act))], [`walk:${id}`], 'one no form takes: a walk to the thing');
  const offered = (kind, at) => offers.find((o) => o.entry.kind === kind && o.at === at)?.act;
  assert.equal(offered('eden:sofa', 'arm_l'), `sit_on_arm:${id} arm=arm_l`);
  assert.equal(offered('eden:sofa', 'seat_2'), `sit:${id} seat=seat_2`);
  assert.equal(offered('eden:shared_meal', 'west_1'), `join_diner:${id} place=west_1`);
  assert.equal(offered('eden:tennis_court', 'side_a_1'), `play:${id} place=side_a_1`);
});

test('#11453: the rules of a world take every place offered as one of the form\'s choices', async () => {
  const r = await import(pathToFileURL(join(kit, 'lib/replica.js')).href);
  r.initSync({ module: readFileSync(join(kit, 'lib/replica_bg.wasm')) });
  // As the client reads the words of an act: `<id>/<slot>` is a slot of a thing, any other word a slot's name.
  const read = (o, place) => otherSlot(place, { [o.entry.kind]: o.entry }, new Map([[id, { kind: o.entry.kind }]])) ?? place;
  const refused = (o, place) => {
    const slots = Object.fromEntries(Object.keys(o.entry.slots).map((s) => [s, []]));
    const v = JSON.parse(r.rules_decide(JSON.stringify({ kinds: { [o.entry.kind]: o.entry }, act: { this: id, form: o.form, args: { [o.arg]: read(o, place) } },
      state: { actor: 'me', nodes: { me: { hands: {} }, [id]: { kind: o.entry.kind, slots } } }, asker: { sees: [] } })));
    return v.verdict === 'no' && v.reason === 'bad_input' ? `${o.act}: ${JSON.stringify(v.detail)}` : null;
  };
  const taken = offers.filter((o) => o.form);
  assert.deepEqual(taken.map((o) => refused(o, o.place)).filter(Boolean), []);
  assert.match(refused(taken.find((o) => o.entry.kind === 'eden:sofa'), 'nowhere'), /nowhere/, 'and refuse one that is none');
});
