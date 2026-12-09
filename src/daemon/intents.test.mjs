// souls#7394: the world's own verbs on a Soul's life (`life:join`, `life:wave`) are sent as they are, never read as an
// act word on a thing's name. Before, `life` was no namespace here, so `act life:wave` beside a Soul that `find` matched
// to "wave" was refused as "Wren offers no life", and the kit's check 9 saw none of its firings.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { bind, isNamespace } from './intents.mjs';

bind({ NS: 'eden', heldKinds: () => ({ 'eden:bench': { forms: { sit: {} } }, 'carrier:boat': { forms: {} } }) });

test('souls#7394: life is a namespace of the world\'s verbs, as the world\'s own and a kind\'s are; an act word is not', () => {
  for (const ns of ['life', 'eden', 'carrier']) assert.equal(isNamespace(ns), true, ns);
  for (const word of ['music', 'walk', 'fly']) assert.equal(isNamespace(word), false, word);
});
