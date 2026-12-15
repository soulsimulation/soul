// souls#7394: the world's own verbs on a Soul's life (`life:join`, `life:wave`) are sent as they are, never read as an
// act word on a thing's name. Before, `life` was no namespace here, so `act life:wave` beside a Soul that `find` matched
// to "wave" was refused as "Wren offers no life", and the kit's check 9 saw none of its firings.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { encode } from 'cborg';
import { actsOf, bind, gestureOf, isNamespace } from './intents.mjs';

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

test('soulsimulation#8277: a bare word several things offer stays in a list beside an act that names its thing; a list of bare words alone is refused as before', () => {
  // records as the copy holds them: a room with this Soul's body and two chairs in it
  const scope = Buffer.from('scope'), id = (n) => `${scope.toString('hex').padEnd(32, '0')}-${n}`, ref = (n) => [Buffer.from(id(n).slice(0, 32), 'hex'), n];
  const held = new Map(), put = (m) => { const raw = encode(new Map(m)), h = `1220${createHash('sha256').update(raw).digest('hex')}`; held.set(h, raw); return Buffer.from(h, 'hex'); };
  const node = (n, kind, children = [], links = []) => put([[1, ref(n)], [2, kind], ...(n === 9 ? [] : [[3, ref(9)], [7, new Map([[2, [n * 1e6, 0, 0]]])]]), [9, links], [10, children]]);
  const hall = node(9, 'eden:room', [node(1, 'eden:humanoid', [], [[1, new Map([[1, 'souls:body-of'], [2, [ref(1), ref(101)]]])]]), node(2, 'eden:chair'), node(3, 'eden:chair')]);
  const kinds = { 'eden:humanoid': { forms: {} }, 'eden:room': { forms: {} }, 'eden:chair': { forms: {}, slots: { seat: { admits: 'body', stances: ['sitting'] } } } };
  bind({ NS: 'eden', ME: id(101), heldKinds: () => kinds, copy: { roots: () => JSON.stringify({ 0: hall.toString('hex') }), record: (h) => held.get(h) }, findRows: () => [], findOne: () => null });
  assert.deepEqual(actsOf(['walk', `walk:${id(2)}`]).map((c) => [c.verb, c.this]), [['eden:walk', undefined], ['eden:walk', id(2)]]);
  assert.throws(() => actsOf(['walk']), (e) => e.code === 'act-word-ambiguous');
  assert.throws(() => actsOf(['walk', 'gait=run']), (e) => e.code === 'act-word-ambiguous', 'a gait is no other alternative');
});

// soulsimulation/soulsimulation#8359: a command of this client sent as one act with its words (`act "say hello"`,
// `act wait 5m`) is refused as a command, its try that command exactly as it works, never a walk to a thing by those words.
test('soulsimulation/soulsimulation#8359: a command sent as an act, with its words, is refused with that exact command to send', () => {
  bind({ NS: 'eden', ME: 's_x-0', heldKinds: () => ({}), copy: { roots: () => JSON.stringify({}), record: () => undefined }, findRows: () => [], findOne: () => null });
  const refusal = (words) => { try { actsOf(words); return null; } catch (e) { return { code: e.code, try: e.try, said: e.message }; } };
  for (const [words, command] of [[['say hello there'], 'say hello there'], [['join ab-1'], 'join ab-1'], [['leave  ab-1 '], 'leave ab-1']]) {
    const r = refusal(words);
    assert.deepEqual([r?.code, r?.try], ['act-is-a-command', { command }], JSON.stringify(words));
    assert.ok(r.said.includes(`send \`${command}\` alone`), r.said);
  }
});
