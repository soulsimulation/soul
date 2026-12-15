// soulsimulation/soulsimulation#8367: an ambiguous or unknown kind's refusal names the kinds to choose from, at most 8.

import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { KIND_CHOICES_MOST, choicesFix, kindChoices } from './kind-choices.mjs';
import { withFix } from './souls-god.mjs';

const pin = (n) => `@1220${String(n).repeat(64).slice(0, 64)}`;
const NAMES = ['eden:hall' + pin(1), 'eden:hall' + pin(2), 'eden:dance_hall' + pin(3), 'eden:barn' + pin(4), 'eden:bench' + pin(5), 'souls:room' + pin(6),
  ...Array.from({ length: 12 }, (_, k) => `eden:thing${k}${pin(7)}`)];

test('an ambiguous name gives each pinned revision; an unknown one the nearest by name, at most 8', () => {
  const a = kindChoices(NAMES, 'eden:hall');
  assert.deepEqual([a.ambiguous, a.choices], [true, [NAMES[0], NAMES[1]]]);
  assert.deepEqual(kindChoices(NAMES, 'hall').choices, [NAMES[0], NAMES[1]], 'a bare name too');
  const u = kindChoices(NAMES, 'eden:hal');
  assert.equal(u.ambiguous, false);
  assert.deepEqual(u.choices.slice(0, 3), [NAMES[0], NAMES[1], NAMES[2]], 'the halls, then the dance hall');
  assert.equal(u.choices.length, KIND_CHOICES_MOST);
  assert.equal(kindChoices(NAMES, 'eden:bnech').choices[0], NAMES[4]);
  const many = Array.from({ length: 11 }, (_, k) => `eden:hall${pin(k)}`);
  assert.deepEqual(kindChoices(many, 'eden:hall'), { ambiguous: true, choices: [...many].sort().slice(0, 8), more: 3 });
});

test('the fix names the choices and never describe', () => {
  const choices = kindChoices(NAMES, 'eden:hall').choices;
  const out = withFix({ ok: false, code: 'edit.kind-unknown', detail: 'eden:hall: ambiguous, 2 pinned revisions', choices });
  assert.equal(out.fix, choicesFix(choices));
  assert.ok(out.fix.includes(`${NAMES[0]}, ${NAMES[1]}`) && !out.fix.includes('describe'));
  assert.ok(!withFix({ ok: false, code: 'edit.kind-unknown' }).fix.includes('describe'), 'nor without choices');
});
