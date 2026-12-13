// souls#7394: the world's own verbs on a Soul's life (`life:join`, `life:wave`) are sent as they are, never read as an
// act word on a thing's name. Before, `life` was no namespace here, so `act life:wave` beside a Soul that `find` matched
// to "wave" was refused as "Wren offers no life", and the kit's check 9 saw none of its firings.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { bind, gestureOf, isNamespace } from './intents.mjs';

bind({ NS: 'eden', heldKinds: () => ({ 'eden:bench': { forms: { sit: {} } }, 'carrier:boat': { forms: {} } }) });

test('souls#7394: life is a namespace of the world\'s verbs, as the world\'s own and a kind\'s are; an act word is not', () => {
  for (const ns of ['life', 'eden', 'carrier']) assert.equal(isNamespace(ns), true, ns);
  for (const word of ['music', 'walk', 'fly']) assert.equal(isNamespace(word), false, word);
});

// souls#8059: `say --gesture wave` with no `--to` is a wave to whoever is near, the body's own `wave`; a gesture only
// made toward someone still asks for `--to`, and an unknown one is named as before.
test('souls#8059: a gesture with no --to is the body\'s own form toward no one; one made only toward someone asks for --to', () => {
  const humanoid = JSON.parse(readFileSync(new URL('../../kit/share/content/kinds/body/humanoid.json', import.meta.url), 'utf8'));
  bind({ NS: 'eden', heldKinds: () => ({ 'eden:humanoid': humanoid }) });
  const me = { id: `${'ab'.repeat(16)}-2`, kind: 'eden:humanoid' };
  assert.deepEqual(gestureOf(me, 'wave'), { verb: 'eden:wave', target: me.id });
  assert.deepEqual(gestureOf(me, 'bow'), { verb: 'eden:bow', target: me.id });
  assert.equal(gestureOf(me, 'point').code, 'gesture-needs-to');
  assert.match(gestureOf(me, 'point').detail, /say --to <name> --gesture point/);
  assert.equal(gestureOf(me, 'no-such').code, 'gesture-unknown');
  assert.equal(gestureOf(me, 'dance').code, 'gesture-unknown', 'a held activity is not a gesture');
  assert.equal(gestureOf(null, 'wave').code, 'gesture-unknown', 'no body in the copy: nothing sent');
});
