// soulsimulation/soulsimulation#8367, #10092: an ambiguous kind's refusal names its revisions, at most 8; an unknown one's what `god find` gives, at most 3.

import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { choicesFix, kindChoices, wordsOf } from './kind-choices.mjs';
import { withFix } from './souls-god.mjs';

const pin = (n) => `@1220${String(n).repeat(64).slice(0, 64)}`;
const NAMES = ['eden:hall' + pin(1), 'eden:hall' + pin(2), 'eden:dance_hall' + pin(3), 'eden:barn' + pin(4), 'eden:bench' + pin(5), 'souls:room' + pin(6),
  ...Array.from({ length: 12 }, (_, k) => `eden:thing${k}${pin(7)}`)];
const KINDS = fileURLToPath(new URL('../../kit/share/content/kinds', import.meta.url));
const library = readdirSync(KINDS, { recursive: true }).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(KINDS, f), 'utf8'))).filter((e) => typeof e.kind === 'string');
const pinned = library.map((e) => e.kind + pin(8));

test('several revisions of the name asked for are each named by hash; one asked with a hash that is not here, too', () => {
  const a = kindChoices(NAMES, 'eden:hall');
  assert.deepEqual([a.ambiguous, a.choices], [true, [NAMES[0], NAMES[1]]]);
  assert.deepEqual(kindChoices(NAMES, 'hall').choices, [NAMES[0], NAMES[1]], 'a bare name too');
  assert.deepEqual([kindChoices(NAMES, 'eden:hall' + pin(9)).choices, kindChoices(NAMES, 'eden:barn' + pin(9)).choices], [[NAMES[0], NAMES[1]], [NAMES[3]]]);
  const many = Array.from({ length: 11 }, (_, k) => `eden:hall${pin(k)}`);
  assert.deepEqual(kindChoices(many, 'eden:hall'), { ambiguous: true, choices: [...many].sort().slice(0, 8), more: 3 });
});

test('a name no kind has gives what find gives for its words, at most three, by plain names, of the kinds this world has', () => {
  const of = (asked, names = pinned) => kindChoices(names, asked, () => library).choices;
  for (const [asked, first] of [['eden:street_lamp', 'eden:lamp_post'], ['street-lamp', 'eden:lamp_post'], ['eden:couch', 'eden:sofa'], ['eden:dustbin', 'eden:bin'], ['eden:bnech', 'eden:bench']]) {
    const got = of(asked);
    assert.equal(got[0], first, asked);
    assert.ok(got.length <= 3 && got.every((k) => !k.includes('@')), String(got));
  }
  const own = of('mine:garden_gnom', [...pinned, 'mine:garden_gnome' + pin(9)]);
  assert.deepEqual([own.length, own[2]], [3, 'mine:garden_gnome'], `a slip in the creator's own kind, beside what find gives for "garden": ${own}`);
  assert.ok(!of('eden:street_lamp', pinned.filter((n) => !n.startsWith('eden:lamp_post@'))).includes('eden:lamp_post'), 'only what the world has');
  assert.deepEqual(kindChoices(NAMES, 'eden:hal').choices, ['eden:hall', 'eden:dance_hall'], 'a near spelling, without a library; one name once');
  assert.deepEqual([of('eden:zzyzx'), of(''), of(undefined), of('eden:$(x) `y`; "z"').length <= 3], [[], [], [], true]);
  assert.deepEqual([wordsOf('eden:street_lamp@1220ab'), wordsOf('eden:$(x) `y`; "z"'), wordsOf(null)], ['street lamp', 'x y z', '']);
});

test('the fix names the revisions, or the find that gives the names, and never describe; the whole answer is short', () => {
  const choices = kindChoices(NAMES, 'eden:hall').choices;
  const out = withFix({ ok: false, code: 'edit.kind-unknown', detail: 'eden:hall: ambiguous, 2 pinned revisions', choices });
  assert.equal(out.fix, choicesFix(choices));
  assert.ok(out.fix.includes(`${NAMES[0]}, ${NAMES[1]}`) && !out.fix.includes('describe'));
  assert.ok(!withFix({ ok: false, code: 'edit.kind-unknown' }).fix.includes('describe'), 'nor without choices');
  const none = withFix({ ok: false, code: 'edit.kind-unknown', sent: false, local: true, detail: 'eden:street_lamp: no kind of that name here', choices: kindChoices(pinned, 'eden:street_lamp', () => library).choices, try: 'god find street lamp' });
  assert.match(none.fix, / god find street lamp$/);
  assert.equal(none.try, undefined, 'said once');
  assert.ok(JSON.stringify(none).length < 400, JSON.stringify(none));
});
