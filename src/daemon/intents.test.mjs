// souls#7394: the world's own verbs on a Soul's life (`life:join`, `life:wave`) are sent as they are, never read as an
// act word on a thing's name. Before, `life` was no namespace here, so `act life:wave` beside a Soul that `find` matched
// to "wave" was refused as "Wren offers no life", and the kit's check 9 saw none of its firings.
import { strict as assert } from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { notLookedUp } from '../check/check.mjs';
import { createHash } from 'node:crypto';
import { encode } from 'cborg';
import { actWords, offersOf } from '../check/offers.mjs';
import { rowsOf } from '../brief/copy.mjs';
import { find } from '../find/find.mjs';
import { actsOf, bind, carrierParams, gestureOf, isNamespace, readOnTheCopy, towardOf, wheelOnly } from './intents.mjs';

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

// soulsimulation/soulsimulation#11090: in a world called `empty`, whose things offer the act `empty`, the client's own `empty:rise`
// was read as that act on a thing called "rise": a seated Soul could not walk away.
test('soulsimulation#11090: the world\'s own prefix before an act is read alike whatever the world is called, also like an act; that act on a thing is still read', () => {
  const scope = Buffer.from('scope'), id = (n) => `${scope.toString('hex').padEnd(32, '0')}-${n}`, ref = (n) => [Buffer.from(id(n).slice(0, 32), 'hex'), n];
  const held = new Map(), put = (m) => { const raw = encode(new Map(m)), h = `1220${createHash('sha256').update(raw).digest('hex')}`; held.set(h, raw); return Buffer.from(h, 'hex'); };
  const node = (n, kind, children = [], links = []) => put([[1, ref(n)], [2, kind], ...(n === 9 ? [] : [[3, ref(9)], [7, new Map([[2, [n * 1e6, 0, 0]]])]]), [9, links], [10, children]]);
  const hall = node(9, 'eden:room', [node(1, 'eden:humanoid', [], [[1, new Map([[1, 'souls:body-of'], [2, [ref(1), ref(101)]]])]]), node(2, 'eden:chair'), node(3, 'eden:bin'), node(4, 'eden:hammock')]);
  const form = { steps: [{ step: 'move', move: 'open' }] }, humanoid = JSON.parse(readFileSync(new URL('../../kit/share/content/kinds/body/humanoid.json', import.meta.url), 'utf8'));
  const kinds = { 'eden:humanoid': humanoid, 'eden:room': { forms: {} }, 'eden:chair': { forms: { sit: form }, slots: { seat: { admits: 'body', stances: ['sitting'] } } }, 'eden:bin': { forms: { empty: form, open: form, play: form } },
    'eden:hammock': { forms: { sleep: form, settle: form, get_up: form } } };
  const read = (ns, ...acts) => {
    bind({ NS: ns, ME: id(101), arrivalNow: () => null, heldKinds: () => kinds, copy: { roots: () => JSON.stringify({ 0: hall.toString('hex') }), record: (h) => held.get(h) }, driveCtx: () => ({}), unreachedNow: () => null, findRows: () => [],
      findOne: (words) => ({ found: /bin/.test(words) ? [{ id: id(3), name: 'bin' }] : [] }) });
    return actsOf(acts.map((a) => a.replace('NS:', `${ns}:`)), { resolve: true }).map((c) => JSON.stringify(c).replaceAll(`"${ns}:`, '"NS:'));
  };
  const alike = [['NS:rise'], ['rise'], ['NS:walk'], [`NS:walk:${id(2)}`], [`walk:${id(2)}`], [`NS:sit:${id(2)}`], [`NS:lie:${id(2)}`], ['NS:lie_down'], ['NS:sit_down'], ['NS:wave'], ['NS:get_up'],
    [`NS:sleep:${id(4)}`], [`NS:settle:${id(4)}`], [`NS:open:${id(3)}`], ['NS:rise', `NS:walk:${id(2)}`], ['NS:rise', 'NS:wave']];
  assert.deepEqual(read('empty', 'NS:rise'), ['{"verb":"NS:rise"}']);
  for (const ns of ['empty', 'open', 'play', 'drive', 'sit', 'walk', 'rise', 'dance', 'take', 'mars-camp']) {
    for (const acts of alike) assert.deepEqual(read(ns, ...acts), read('dev', ...acts), `${ns}: ${acts.join(' ')}`);
  }
  // the act the world is called like, on a thing: by its id and by its name
  assert.deepEqual(read('empty', `empty:${id(3)}`), [JSON.stringify({ verb: 'NS:empty', this: id(3), form: 'empty' })]);
  assert.equal(JSON.parse(read('empty', 'empty:bin')[0]).this, id(3));
});

// soulsimulation/soulsimulation#9749: a Soul with no body yet that ran `act wave` first sent the bare word, and the world
// answered `form-not-offered: nothing here offers wave`. It is told that it is not in the world yet, and how to come in.
test('soulsimulation#9749: acts of a body the Soul does not have, with their arguments, are not sent and say how to come in; an act on a thing goes', () => {
  const scope = Buffer.from('scope'), id = (n) => `${scope.toString('hex').padEnd(32, '0')}-${n}`, ref = (n) => [Buffer.from(id(n).slice(0, 32), 'hex'), n];
  const held = new Map(), put = (m) => { const raw = encode(new Map(m)), h = `1220${createHash('sha256').update(raw).digest('hex')}`; held.set(h, raw); return Buffer.from(h, 'hex'); };
  const crate = id(2), hall = put([[1, ref(9)], [2, 'eden:room'], [9, []], [10, [put([[1, ref(2)], [2, 'eden:crate'], [3, ref(9)], [7, new Map([[2, [1e6, 0, 0]]])], [9, []], [10, []]])]]]);
  const say = 'Your Soul is not in the world. Run: act life:join, to come in.';
  const world = (arrivalNow) => bind({ NS: 'eden', ME: id(101), arrivalNow, heldKinds: () => ({ 'eden:room': { forms: {} }, 'eden:crate': { forms: { open: { steps: [{ step: 'move', move: 'open' }] } } } }),
    copy: { roots: () => JSON.stringify({ 0: hall.toString('hex') }), record: (h) => held.get(h) }, findRows: () => [], findOne: () => null });
  world(() => ({ in_world: false, say }));
  for (const [words, named] of [[['wave'], 'wave'], [['wave', 'text=hi'], 'wave'], [['point', `at=${crate}`], 'point'], [['point', crate], 'point'], [['pick_up', crate], 'pick_up'], [['wave', 'point'], 'wave point']]) {
    assert.throws(() => actsOf(words), (e) => e.code === 'not-in-world' && e.message === `not sent: act ${named} needs your Soul's body in the world. ${say}`, words.join(' '));
  }
  assert.deepEqual(actsOf(['life:join']).map((c) => c.verb), ['life:join']);
  assert.deepEqual(actsOf([`open:${crate}`]).map((c) => [c.verb, c.this]), [['eden:open', crate]]);
  // the body's act on a thing, as one word: never "try open:<crate>"
  assert.throws(() => actsOf([`pick_up:${crate}`]), (e) => e.code === 'act-not-offered' && e.try === undefined && e.message.endsWith(`offers no pick_up (it offers walk, open). An act of your Soul's own body needs it in the world. ${say}`));
  assert.deepEqual(actsOf(['wave', `open:${crate}`]).map((c) => c.verb), ['eden:wave', 'eden:open'], 'a list goes on to what can be done');
  assert.throws(() => actsOf(['point', crate, `open:${crate}`]), (e) => e.code === 'act-arg-unnamed', 'as before, beside an act that can be done');
  // nobody can say yet whether the Soul has a body (no copy has come), or it is a creator's client: as before
  world(() => null);
  assert.deepEqual(actsOf(['wave']).map((c) => c.verb), ['eden:wave']);
  assert.throws(() => actsOf(['point', crate]), (e) => e.code === 'act-arg-unnamed');
});

// soulsimulation/soulsimulation#9748: `look` names Souls up to 25 m away, and `say --to` then turned to each. A turn reaches
// 20 m; beyond that the world makes it on the same floor, at most 60 m away, and refused the rest, which nobody had asked for.
test('a thing\'s id alone is a walk to it, so it needs the copy no more than `walk:<id>` does; an id that another act takes does', () => {
  const [a, b] = [7, 8].map((n) => `${'ab'.repeat(16)}-${n}`);
  for (const acts of [[a], [`walk:${a}`], [a, b], [`walk:${a}`, b], [a, 'gait=run'], [`sit:${a}`, `walk:${b}`], ['life:join'], []]) assert.equal(readOnTheCopy(acts), false, acts.join(' '));
  for (const acts of [['wave'], ['point', a], [a, 'wave'], [`play_card:${a}`, b], [`play_card:${a}`, b, `walk:${b}`]]) assert.equal(readOnTheCopy(acts), true, acts.join(' '));
});

test('soulsimulation#9748: say --to makes the turn wherever the world does, and none it refuses; a gesture asked for is always made', () => {
  const scope = Buffer.from('scope'), id = (n) => `${scope.toString('hex').padEnd(32, '0')}-${n}`, ref = (n) => [Buffer.from(id(n).slice(0, 32), 'hex'), n];
  const held = new Map(), put = (m) => { const raw = encode(new Map(m)), h = `1220${createHash('sha256').update(raw).digest('hex')}`; held.set(h, raw); return Buffer.from(h, 'hex'); };
  const node = (n, kind, parent, x, children = [], links = []) => put([[1, ref(n)], [2, kind], ...(parent ? [[3, ref(parent)], [7, new Map([[2, [x * 1e6, 0, 0]]])]] : []), [9, links], [10, children]]);
  const body = (n, parent, x) => node(n, 'eden:humanoid', parent, x, [], [[1, new Map([[1, 'souls:body-of'], [2, [ref(n), ref(n + 100)]]])]]);
  const [ME_, THEM] = [1, 2], open = (far) => [body(ME_, 9, 0), body(THEM, 9, far)];
  const say = (nodes, more = {}) => {
    const ground = node(9, 'eden:ground', null, 0, nodes);
    bind({ NS: 'eden', ME: id(101), heldKinds: () => ({ 'eden:humanoid': { forms: { look_at: { takes: { target: { type: 'thing' } } }, wave: { steps: [{ step: 'move', move: 'wave' }], takes: {} } } } }),
      copy: { roots: () => JSON.stringify({ 0: ground.toString('hex') }), record: (h) => held.get(h) } });
    return towardOf({ op: 'say', to: id(THEM), ...more });
  };
  const hall = (far) => [node(20, 'eden:building', 9, 0, [node(21, 'eden:floor', 20, 0, [node(22, 'eden:room', 21, 0, [body(ME_, 22, 0)]), node(23, 'eden:room', 21, 0, [body(THEM, 23, far)])])])];
  const park = (far) => [body(ME_, 9, 0), node(30, 'eden:place', 9, 0, [node(31, 'eden:bench', 30, far, [body(THEM, 31, 0)])])];
  const inOut = (far) => [body(ME_, 9, 0), node(20, 'eden:building', 9, 0, [node(21, 'eden:floor', 20, 0, [body(THEM, 21, far)])])];
  const storeys = (far) => [node(20, 'eden:building', 9, 0, [node(21, 'eden:floor', 20, 0, [body(ME_, 21, 0)]), node(24, 'eden:floor', 20, 0, [body(THEM, 24, far)])])];
  for (const [where, nodes] of [['open, 10 m', open(10)], ['open, 22 m', open(22)], ['open, 59 m', open(59)], ['one floor of a hall', hall(22)], ['a bench in a park', park(22)], ['in and out, 10 m', inOut(10)]]) {
    const t = say(nodes);
    assert.deepEqual([t.verb, t.args, t.unmade], ['eden:look_at', `target=${id(THEM)}`, undefined], where);
  }
  for (const [where, nodes, why] of [['in and out', inOut(22), '22 m away and not on the same floor'], ['two storeys', storeys(22), '22 m away and not on the same floor'], ['open, 61 m', open(61), '61 m away and out of sight'], ['open, 300 m', open(300), '300 m away and out of sight']]) {
    const t = say(nodes);
    assert.deepEqual([t.verb, t.to.id, t.unmade], [undefined, id(THEM), `they are ${why}: a turn does not reach them`], where);
    assert.equal(say(nodes, { gesture: 'wave' }).verb, 'eden:wave', where);
  }
});

// soulsimulation/soulsimulation#8359: a command of this client sent as one act with its words (`act "say hello"`,
// `act wait 5m`) is refused as a command, its try that command exactly as it works, never a walk to a thing by those words.
test('soulsimulation/soulsimulation#8359: a command sent as an act, with its words, is refused with that exact command to send', () => {
  bind({ NS: 'eden', ME: 's_x-0', heldKinds: () => ({}), copy: { roots: () => JSON.stringify({}), record: () => undefined }, findRows: () => [], findOne: () => null });
  const refusal = (words) => { try { actsOf(words); return null; } catch (e) { return { code: e.code, try: e.try, said: e.message }; } };
  for (const [words, command] of [[['say hello there'], 'say hello there'], [['join ab-1'], 'join ab-1'], [['leave  ab-1 '], 'leave ab-1'], [['set-down ab-1 on ab-2'], 'set-down ab-1 on ab-2 --wait']]) {
    const r = refusal(words);
    assert.deepEqual([r?.code, r?.try], ['act-is-a-command', { command }], JSON.stringify(words));
    assert.ok(r.said.includes(`send \`${command}\` alone`), r.said);
  }
});

// soulsimulation/soulsimulation#8523: an act with its params in one quoted word (`act "post_question:<stand> words=…"`)
// was read as an act on a thing named "<stand> words=…" and refused `intent.not-a-form-on-a-node`, while the same
// seat's `act "join <id>"` worked. It is read as the act and its params, as the separate words are; a word that could be
// read two ways is refused here, nothing sent, with the separate-word spelling to send.
test('soulsimulation/soulsimulation#8523: an act and its params in one quoted word are read as the separate words are', () => {
  const scope = Buffer.from('stand'), id = (n) => `${scope.toString('hex').padEnd(32, '0')}-${n}`, ref = (n) => [Buffer.from(id(n).slice(0, 32), 'hex'), n];
  const held = new Map(), put = (m) => { const raw = encode(new Map(m)), h = `1220${createHash('sha256').update(raw).digest('hex')}`; held.set(h, raw); return Buffer.from(h, 'hex'); };
  const node = (n, kind, children = [], links = []) => put([[1, ref(n)], [2, kind], ...(n === 9 ? [] : [[3, ref(9)], [7, new Map([[2, [n * 1e6, 0, 0]]])]]), [9, links], [10, children]]);
  const hall = node(9, 'eden:room', [node(1, 'eden:humanoid', [], [[1, new Map([[1, 'souls:body-of'], [2, [ref(1), ref(101)]]])]]), node(2, 'eden:question_stand')]);
  const kinds = { 'eden:humanoid': { forms: {} }, 'eden:room': { forms: {} }, 'eden:question_stand': { forms: { post_question: { takes: { words: { type: 'text' }, anonymous: { type: 'int' } } } } } };
  bind({ NS: 'eden', ME: id(101), heldKinds: () => kinds, copy: { roots: () => JSON.stringify({ 0: hall.toString('hex') }), record: (h) => held.get(h) }, findRows: () => [], findOne: () => null, readyChoices: () => [] });
  const words = 'What is one thing you changed your mind about while preparing this talk?';
  const apart = actsOf([`post_question:${id(2)}`, `words=${words}`]);
  assert.deepEqual(actsOf([`post_question:${id(2)} words=${words}`]), apart, 'one quoted word is read as the separate words');
  assert.deepEqual(apart.map((c) => [c.verb, c.this, c.args?.words]), [['eden:post_question', id(2), { 23: words }]]);
  assert.deepEqual(actsOf([`post_question:${id(2)}  words=${words} anonymous=1`]), actsOf([`post_question:${id(2)}`, `words=${words}`, 'anonymous=1']), 'params the form takes, each');
  // words that hold what reads as another param the form does not take: two readings, so refused here, never sent
  let e = null;
  try { actsOf([`post_question:${id(2)} words=is e=mc2 true?`]); } catch (x) { e = x; }
  assert.equal(e?.code, 'act-params-quoted', String(e?.message));
  assert.deepEqual(e.try, { command: `act post_question:${id(2)} "words=is e=mc2 true?"` });
  assert.match(e.message, /separate words/);
});

// soulsimulation/soulsimulation#9724: a text with a line break in it was no argument, and went on as a walk to a thing by its words.
test('soulsimulation#9724: a text keeps its line breaks, at every form that takes one; a word written as an argument that is none says why', () => {
  const scope = Buffer.from('stand'), id = (n) => `${scope.toString('hex').padEnd(32, '0')}-${n}`, ref = (n) => [Buffer.from(id(n).slice(0, 32), 'hex'), n];
  const held = new Map(), put = (m) => { const raw = encode(new Map(m)), h = `1220${createHash('sha256').update(raw).digest('hex')}`; held.set(h, raw); return Buffer.from(h, 'hex'); };
  // every kind of the kit that has a form taking a text, each as one thing in a hall
  const files = readdirSync(new URL('../../kit/share/content/kinds/', import.meta.url), { recursive: true }).map(String).filter((f) => f.endsWith('.json'));
  const all = files.map((f) => JSON.parse(readFileSync(new URL(`../../kit/share/content/kinds/${f.replaceAll('\\', '/')}`, import.meta.url), 'utf8')));
  const texts = (e) => Object.entries(e.forms ?? {}).flatMap(([f, v]) => Object.entries(v.takes ?? {}).filter(([, t]) => t?.type === 'text').map(([a]) => [f, a]));
  const kinds = Object.fromEntries(all.filter((e) => e?.kind && texts(e).length).map((e) => [e.kind, e])), names = Object.keys(kinds);
  assert.ok(names.length > 10 && names.includes('eden:screen_lecture'), names.join(' '));
  const things = names.map((kind, k) => put([[1, ref(k + 2)], [2, kind], [3, ref(1)], [7, new Map([[2, [k * 1e6, 0, 0]]])], [9, []], [10, []]]));
  const hall = put([[1, ref(1)], [2, 'eden:room'], [9, []], [10, things]]);
  bind({ NS: 'eden', ME: id(101), heldKinds: () => kinds, slidesNow: () => null, copy: { roots: () => JSON.stringify({ 0: hall.toString('hex') }), record: (h) => held.get(h) }, findRows: () => [], findOne: () => null, readyChoices: () => [] });
  for (const [k, kind] of names.entries()) for (const [form, arg] of texts(kinds[kind])) for (const words of ['one\ntwo', 'A | a1\r\n---\r\nB: b1\n', '\n']) {
    const [c, ...more] = actsOf([`${form}:${id(k + 2)}`, `${arg}=${words}`]);
    assert.deepEqual([c.this, c.form, c.args?.[arg], more], [id(k + 2), form, { 23: words }, []], `${kind} ${form} ${arg}`);
  }
  const sign = names.indexOf('eden:trail_sign') + 2, refused = (...words) => { try { return actsOf(words); } catch (e) { return `${e.code}: ${e.message}`; } };
  assert.match(refused(`write:${id(sign)}`, 'my-words=North\nto the pond'), /^act-arg-unread: .*letters, digits and _.*"my-words" is no such name.*Nothing was sent/);
  assert.match(refused(`write:${id(sign)}`, 'words =North to the pond'), /^act-arg-unread: .*no space beside it, and "words " is no such name/);
  assert.match(refused('words=North\nto the pond', `write:${id(sign)}`), /^act-arg-unread: words= is an argument, and no act comes before it: .*`act <act>:<id> words=<value>`/);
  assert.match(refused('words=North'), /^act-arg-unread: words= is an argument/);
  assert.match(refused('the old pond'), /^act-needs-an-id: walk:the old pond is not an act/, 'other words as before');
});

test('soulsimulation#9218: a deck sent with no count is counted before the count\'s default would stand for it; a wrong deck is refused; a world with no rule gets the act as before', () => {
  const scope = Buffer.from('scope'), id = (n) => `${scope.toString('hex').padEnd(32, '0')}-${n}`, ref = (n) => [Buffer.from(id(n).slice(0, 32), 'hex'), n];
  const held = new Map(), put = (m) => { const raw = encode(new Map(m)), h = `1220${createHash('sha256').update(raw).digest('hex')}`; held.set(h, raw); return Buffer.from(h, 'hex'); };
  const board = put([[1, ref(9)], [2, 'x:noticeboard'], [9, []], [10, []]]), set = (field, to) => ({ change: 'set', field, to });
  const kind = { state: { pages: { type: 'text', default: null }, left: { type: 'int', default: 0 } }, looks: { shape: { faces: [{ shows: { field: 'pages', slide: 'page' } }] } },
    forms: { hang: { takes: { sheets: { type: 'text' }, many: { type: 'count' } }, effects: [set('pages', { arg: 'sheets' }), set('left', { arg: 'many' })] } } };
  const served = { format: 'souls-slides/1', deck: { slides_part_at: '---', lines_part_at: '|', picture_line: 'picture:', slides: 10, bytes: 2000 }, pictures: [{ id: 'picture:soul_mark', title: 'The mark' }] };
  const act = (rule, ...args) => { bind({ NS: 'x', ME: id(101), heldKinds: () => ({ 'x:noticeboard': kind }), slidesNow: () => rule, copy: { roots: () => JSON.stringify({ 0: board.toString('hex') }), record: (h) => held.get(h) }, findRows: () => [], findOne: () => null }); return actsOf(args[0]?.startsWith('hang') ? args : [`hang:${id(9)}`, ...args])[0].args; };
  const words = 'Tides | --- | Springs | picture: soul_mark';
  assert.deepEqual(act(served, `sheets=${words}`), { sheets: { 23: words }, many: 2 });
  assert.deepEqual(act(served, `sheets=${words}`, 'many=2').many, 2);
  // `object <id> hang` and the bare word `hang` write the default 0 into the words themselves
  const [offer] = offersOf(id(9), kind).filter((o) => o.name === 'hang'), through = actWords(offer, [`sheets=${words}`]);
  assert.ok(through.includes('many=0'), through.join(' '));
  assert.equal(act(served, ...through).many, 2, 'object');
  assert.equal(act(served, 'hang', `sheets=${words}`).many, 2, 'the bare word');
  assert.throws(() => act(served, `sheets=${words}`, 'many=3'), (e) => e.code === 'deck.count-differs' && /many=3 is stated and the deck has 2/.test(e.message));
  assert.throws(() => act(served, 'sheets=A | picture: sunrise'), (e) => e.code === 'deck.picture-unknown' && e.choices.includes('picture:soul_mark'));
  assert.deepEqual(act(null, `sheets=${words}`), { sheets: { 23: words }, many: 0 }, 'as before');
});

test('soulsimulation#10337: `act "take the blue cup"` sends the take and says what the words meant', () => {
  const cup = `${'cd'.repeat(16)}-62`, row = { id: cup, name: 'blue cup', metres: 28 };
  const findOne = (words, verb) => (/cup/.test(words) && (!verb || verb === 'take') ? { found: [row] } : { found: [] });
  bind({ NS: 'eden', ME: `${'cd'.repeat(16)}-1`, heldKinds: () => ({ 'eden:cup': { forms: { take: { who: 'anyone' } } } }), copy: { roots: () => '{}', record: () => null }, findOne, findRows: (w, v) => findOne(w, v).found });
  const [one] = actsOf(['take the blue cup'], { resolve: true });
  assert.deepEqual([one.verb, one.this, one.resolved.name], ['eden:take', cup, 'blue cup']);
  assert.throws(() => actsOf(['take the blue cup']), (e) => e.resolvable && e.code === 'act-needs-an-id', 'on a copy not brought current yet, the words are read again once it is');
  assert.equal(actsOf(['the blue cup'], { resolve: true })[0].verb, 'eden:walk', 'a name alone is still a walk');
});

// soulsimulation/soulsimulation#4932: three live agents tried `steer:<car> toward=<id>`, answered done with the car still, and
// `carrier:steer:<car> toward=<id>`, refused for want of a point no answer gives. Each is the drive to that place.
test('soulsimulation#4932: a drive is one steer to the place named, whichever way it is said, and its words are kept with it', () => {
  const scope = Buffer.from('scope'), id = (n) => `${scope.toString('hex').padEnd(32, '0')}-${n}`, ref = (n) => [Buffer.from(id(n).slice(0, 32), 'hex'), n];
  const held = new Map(), put = (m) => { const raw = encode(new Map(m)), h = `1220${createHash('sha256').update(raw).digest('hex')}`; held.set(h, raw); return Buffer.from(h, 'hex'); };
  const me = put([[1, ref(1)], [2, 'eden:humanoid'], [3, ref(2)], [9, [[1, new Map([[1, 'souls:body-of'], [2, [ref(1), ref(101)]]])]]], [10, []]]);
  const at = (x, z) => [7, new Map([[2, [x * 1e6, 0, z * 1e6]]])];
  const car = put([[1, ref(2)], [2, 'eden:cart'], [3, ref(9)], at(0, 0), [9, []], [10, [me]]]), inn = put([[1, ref(3)], [2, 'eden:hut'], [3, ref(9)], at(100, 30), [9, []], [10, []]]);
  const other = put([[1, ref(5)], [2, 'eden:cart'], [3, ref(9)], at(40, 60), [9, []], [10, []]]);
  const road = put([[1, ref(4)], [2, 'eden:way'], [3, ref(9)], [6, new Map([[16, [[-200000, 0], [200000, 0]]], [17, 8000], [120, [2]]])], [9, []], [10, []]]);
  const hall = put([[1, ref(9)], [2, 'eden:ground'], [9, []], [10, [car, inn, road, other]]]);
  const cart = { vehicle: { drive: 'seat', steer: 'steer', ground: 'level' }, slots: { seat: { admits: 'body', posture: 'sit' } }, forms: { ride: {}, steer: {} } };
  const copy = { roots: () => JSON.stringify({ 0: hall.toString('hex') }), record: (h) => held.get(h) }, rows = rowsOf(copy), kinds = { 'eden:cart': cart, 'eden:humanoid': { forms: {} } };
  assert.deepEqual([rows.get(id(4)).line, rows.get(id(4)).wide, rows.get(id(4)).road], [[[-200000, 0], [200000, 0]], 8000, [2]], 'a way in the copy: its line, its width, and that it is a road');
  const findOne = (words) => ({ found: /inn/.test(words) ? [{ id: id(3), name: 'the inn' }] : [], tied: 1 });
  const driveCtx = () => ({ rows, me: rows.get(id(1)), entryOf: (r) => kinds[r.kind], slotOf: () => 1, placeAt: (i) => { const p = rows.get(i)?.pos; return p ? [p[0] / 1e6, p[2] / 1e6] : null; }, findOne, wheelFree: () => false });
  bind({ NS: 'eden', ME: id(101), heldKinds: () => kinds, copy, driveCtx, findRows: () => [], findOne });
  for (const words of [['drive:the inn'], ['drive:the', 'inn'], ['drive to the inn'], [`drive:${id(3)}`], [`steer:${id(2)}`, `toward=${id(3)}`], [`carrier:steer:${id(2)}`, `toward=${id(3)}`], [`carrier:steer:${id(2)}`, id(3)], [`steer:${id(2)}`, 'the', 'inn'], [`steer:${id(2)}`, 'toward=the', 'inn']]) {
    const [c, ...more] = actsOf(words, { resolve: true });
    assert.deepEqual([c.verb, c.this, c.args, more.length], ['carrier:steer', id(2), { x: 100, z: 0 }, 0], words.join(' '));
    assert.equal(c.drive.id, id(3));
    assert.deepEqual(carrierParams(c).params, { 1: [100_000_000, 0], 2: 6_000_000 }, 'a place by its name is come to where there is room by it');
  }
  assert.throws(() => actsOf(['drive:the inn']), (e) => e.resolvable === true, 'a name is looked up on the current copy');
  // The act before may have been the one that got in, and the copy not have it yet: an id or a point is refused for good only
  // on the current copy too. One that can go goes at once.
  const out = () => ({ ...driveCtx(), slotOf: () => null, wheelFree: () => true, me: { ...rows.get(id(1)), parent: id(9) } });
  bind({ NS: 'eden', ME: id(101), heldKinds: () => kinds, copy, driveCtx: out, findRows: () => [], findOne });
  for (const [code, ...words] of [['drive-not-aboard', `drive:${id(3)}`], ['drive-not-aboard', 'drive:9,5'], ['drive-wrong-vehicle', `steer:${id(2)}`, `toward=${id(3)}`]]) {
    assert.throws(() => actsOf(words), (e) => e.code === code && e.resolvable === true && notLookedUp(e, { age: 0, stale: true }).message.startsWith('the copy is not current, so who sits and stands where was not looked up (look --fresh): '), words.join(' '));
    assert.throws(() => actsOf(words, { resolve: true }), (e) => e.code === code && !e.resolvable, `${words.join(' ')}, on the current copy`);
  }
  // the seat it had before is not the one it has: another seat than the wheel
  bind({ NS: 'eden', ME: id(101), heldKinds: () => kinds, copy, driveCtx: () => ({ ...driveCtx(), slotOf: () => 2, entryOf: (r) => (r.kind === 'eden:cart' ? { ...cart, slots: { ...cart.slots, side: cart.slots.seat } } : kinds[r.kind]) }), findRows: () => [], findOne });
  assert.throws(() => actsOf([`drive:${id(3)}`]), (e) => /^drive-(passenger|wheel-free)$/.test(e.code) && e.resolvable === true && e.read === 'who sits and stands where');
  bind({ NS: 'eden', ME: id(101), heldKinds: () => kinds, copy, driveCtx, findRows: () => [], findOne });
  for (const words of [[`drive:${id(3)}`], ['drive:9,5']]) assert.equal(actsOf(words)[0].this, id(2), words.join(' '));
  assert.throws(() => actsOf(['drive:']), (e) => e.code === 'drive-where' && !e.resolvable, 'what no newer copy mends is said at once');
  // still in the bus on the copy, though it got off and took the cart's wheel
  const bus = { slots: { seat: cart.slots.seat }, forms: { board: {} }, ride: { line: { driver: 'seat', calls_at: ['eden:stop'] } } };
  bind({ NS: 'eden', ME: id(101), heldKinds: () => kinds, copy, driveCtx: () => ({ ...driveCtx(), entryOf: (r) => (r.kind === 'eden:cart' ? bus : kinds[r.kind]) }), findRows: () => [], findOne });
  assert.throws(() => actsOf([`drive:${id(3)}`]), (e) => /^drive-(line|no-line)$/.test(e.code) && e.resolvable === true);
  bind({ NS: 'eden', ME: id(101), heldKinds: () => kinds, copy, driveCtx, findRows: () => [], findOne });
  // the form that only turns the wheel is answered done with the car still: no words send it, and no route of the client does
  for (const pre of ['', 'eden:', 'dev:', 'carrier:']) {
    assert.throws(() => actsOf([`${pre}steer:${id(2)}`]), (e) => e.code === 'drive-where', `${pre}steer alone`);
    assert.throws(() => actsOf([`${pre}steer:${id(2)}`, 'speed=3']), (e) => e.code === 'drive-where' || e.code.startsWith('act-'), `${pre}steer with something else`);
    assert.equal(actsOf([`${pre}steer:${id(2)}`, `toward=${id(3)}`])[0].drive.id, id(3), `${pre}steer toward a thing`);
    assert.deepEqual(carrierParams(actsOf([`${pre}steer:${id(2)}`, 'x=5', 'z=6'])[0]).params, { 1: [5_000_000, 6_000_000] }, `${pre}steer to a point`);
  }
  // soulsimulation/soulsimulation#11390: the cart named is the cart driven: another than the one it sits in is refused, however it is said
  for (const words of [[id(3)], [`toward=${id(3)}`], [`to=${id(3)}`], [`at=${id(3)}`], [`place=${id(3)}`], ['the', 'inn'], ['to=the inn'], ['toward=9,5'], []]) for (const pre of ['steer', 'eden:steer', 'carrier:steer']) {
    assert.throws(() => actsOf([`${pre}:${id(5)}`, ...words], { resolve: true }), (e) => e.code === 'drive-wrong-vehicle' && e.message.includes(id(2)) && e.message.includes(id(5)), `${pre} ${words.join(' ')}`);
    if (words.length) assert.equal(actsOf([`${pre}:${id(2)}`, ...words], { resolve: true })[0].this, id(2), `the one it sits in: ${pre} ${words.join(' ')}`);
  }
  // soulsimulation/soulsimulation#11422: a place and an x or a z are two places, and nothing goes to a third made of both
  for (const words of [[`drive:${id(3)}`, 'x=180'], [`steer:${id(2)}`, id(3), 'z=4'], [`steer:${id(2)}`, `toward=${id(3)}`, 'x=1', 'z=2'], ['drive:the inn', 'x=180'], ['drive:9,5', 'x=180']]) {
    assert.throws(() => actsOf(words, { resolve: true }), (e) => e.code === 'drive-place-and-point' && e.try.act === (words[0] === 'drive:9,5' ? 'drive:9,5' : words[0].startsWith('steer:') ? `steer:${id(2)} toward=${id(3)}` : `drive:${id(3)}`), words.join(' '));
  }
  // steered toward another cart, the step offered is still the drive there: `drive:<that cart>` would get into it
  assert.throws(() => actsOf([`steer:${id(2)}`, `toward=${id(5)}`, 'x=1'], { resolve: true }), (e) => {
    assert.equal(e.try.act, `steer:${id(2)} toward=${id(5)}`);
    return actsOf(e.try.act.split(' '), { resolve: true })[0].drive.id === id(5);
  });
  assert.throws(() => actsOf([`steer:${id(2)}`, 'toward=9,5', 'x=1'], { resolve: true }), (e) => {
    assert.equal(e.try.act, `steer:${id(2)} toward=9,5`);
    return actsOf(e.try.act.split(' '), { resolve: true })[0].drive.at.join() === '9,5';
  });
  // no cart here has the id named: nothing is sent, neither for that one nor for the one it sits in, and it says so
  for (const pre of ['', 'eden:', 'carrier:']) for (const words of [[`toward=${id(3)}`], ['toward=the inn'], ['x=5', 'z=6'], []]) {
    assert.throws(() => actsOf([`${pre}steer:${id(77)}`, ...words], { resolve: true }), (e) => e.code === 'steer-not-here' && e.message.includes(id(77)) && e.message.includes(id(2)) && /drives that one$/.test(e.message) && !e.try.act, `${pre} ${words.join(' ')}`);
  }
  // a cart just made may not be on this copy yet: it is asked again on the current one before it is refused
  for (const pre of ['', 'carrier:']) for (const resolve of [false, true]) {
    assert.throws(() => actsOf([`${pre}steer:${id(77)}`, `toward=${id(3)}`], { resolve }), (e) => e.code === 'steer-not-here' && e.resolvable === (resolve ? undefined : true), `${pre}, on the current copy: ${resolve}`);
  }
  // from another seat than its wheel it is told where it sits, and no drive it would be refused
  bind({ NS: 'eden', ME: id(101), heldKinds: () => kinds, copy, driveCtx: () => ({ ...driveCtx(), slotOf: () => 2 }), findRows: () => [], findOne });
  assert.throws(() => actsOf([`steer:${id(77)}`, `toward=${id(3)}`], { resolve: true }), (e) => e.code === 'steer-not-here' && e.message.includes(id(2)) && !e.message.includes('drive:'));
  bind({ NS: 'eden', ME: id(101), heldKinds: () => kinds, copy, driveCtx, findRows: () => [], findOne });
  // every step offered after a refused steer names the cart and the place, and sent as it is it steers that cart there or nothing
  const two = { found: [{ id: id(5), name: 'cart' }, { id: id(3), name: 'cart' }], tied: 2 }, no = (words) => { try { actsOf(words, { resolve: true }); } catch (e) { return e; } return null; };
  bind({ NS: 'eden', ME: id(101), heldKinds: () => kinds, copy, driveCtx: () => ({ ...driveCtx(), findOne: () => two }), findRows: () => [], findOne });
  for (const pre of ['steer', 'carrier:steer']) {
    const which = no([`${pre}:${id(2)}`, 'toward=cart']);
    assert.deepEqual([which.code, which.choices.map((c) => c.act)], ['drive-which', [`steer:${id(2)} toward=${id(5)}`, `steer:${id(2)} toward=${id(3)}`]]);
    for (const c of which.choices) assert.deepEqual(actsOf(c.act.split(' '), { resolve: true }).map((x) => [x.verb, x.this, x.drive.id]), [['carrier:steer', id(2), c.act.split('=')[1]]]);
  }
  bind({ NS: 'eden', ME: id(101), heldKinds: () => kinds, copy, driveCtx, findRows: () => [], findOne });
  const wrong = no([`steer:${id(5)}`, `toward=${id(3)}`]);
  assert.deepEqual([wrong.code, wrong.try.command], ['drive-wrong-vehicle', `plan 'act rise' 'act sit:${id(5)}' 'act steer:${id(5)} toward=${id(3)}'`]);
  // toward another cart: a drive to where it stands, not a seat in it
  assert.deepEqual(actsOf([`steer:${id(2)}`, `toward=${id(5)}`], { resolve: true }).map((c) => [c.verb, c.this, c.drive.id]), [['carrier:steer', id(2), id(5)]]);
  cart.vehicle.steer = 'turn_wheel'; cart.forms.turn_wheel = {};
  assert.throws(() => actsOf([`turn_wheel:${id(2)}`]), (e) => e.code === 'drive-where', 'by the name the entry gives it');
  assert.equal(wheelOnly(['dev:turn-wheel'], id(2), rows, kinds), id(2));
  cart.vehicle.steer = 'steer';
  for (const verb of ['steer', 'dev:steer', 'eden:steer']) assert.equal(wheelOnly([verb], id(2), rows, kinds), id(2), verb);
  assert.equal(wheelOnly(['eden:walk', 'eden:steer'], `${id(3)} ${id(2)}`, rows, kinds), id(2), 'as a fallback too');
  for (const verb of ['carrier:steer', 'carrier:stop', 'eden:ride']) assert.equal(wheelOnly([verb], id(2), rows, kinds), null, verb);
  const [point] = actsOf([`carrier:steer:${id(2)}`, 'x=5', 'z=-6.5']);
  assert.deepEqual([point.drive, carrierParams(point).params], [undefined, { 1: [5_000_000, -6_500_000] }], 'a steer to a point is as it was');
  assert.match(carrierParams({ verb: 'carrier:steer', args: { x: 5 } }).bad, /takes x=<m> z=<m>/);
});

// soulsimulation/soulsimulation#9535: `take:the cup` was read by the cup's name, and `pick_up:the clay vase` was refused with "takes an id":
// a name was looked for only among the things whose own kind offers the act, and no thing offers an act of the body's.
// 135 kinds that are carried or pushed have no take of their own, so such a thing went into a hand by its id alone.
test('soulsimulation#9535: an act of the Soul\'s own body on a thing takes the thing\'s name, as an act the thing offers does', () => {
  const scope = Buffer.from('names'), id = (n) => `${scope.toString('hex').padEnd(32, '0')}-${n}`, ref = (n) => [Buffer.from(id(n).slice(0, 32), 'hex'), n];
  const held = new Map(), put = (m) => { const raw = encode(new Map(m)), h = `1220${createHash('sha256').update(raw).digest('hex')}`; held.set(h, raw); return Buffer.from(h, 'hex'); };
  const kind = (path) => JSON.parse(readFileSync(new URL(`../../kit/share/content/kinds/${path}.json`, import.meta.url), 'utf8'));
  const kinds = Object.fromEntries(['body/humanoid', 'marks/clay_vase', 'music/bass_guitar', 'garden/watering_can', 'lights/floor_lamp', 'lights/crank_lamp', 'music/guitar', 'music/guitar_stand'].map((p) => kind(p)).map((k) => [k.kind, k]));
  const node = (n, is, x) => put([[1, ref(n)], [2, is], [3, ref(9)], [7, new Map([[2, [x * 1e6, 0, 0]]])], [9, []], [10, []]]);
  const soul = (n, x, holds = []) => put([[1, ref(n)], [2, 'eden:humanoid'], [3, ref(9)], [7, new Map([[2, [x * 1e6, 0, 0]]])], [9, [[1, new Map([[1, 'souls:body-of'], [2, [ref(n), ref(n + 100)]]])]]], [10, holds]]);
  const [ME_, ADA, VASE, BASS, CAN, LAMP, CRANK] = [1, 2, 3, 4, 5, 6, 8];
  const world = (more = [], adas = []) => {
    const room = put([[1, ref(9)], [2, 'eden:room'], [9, []], [10, [soul(ME_, 0), soul(ADA, 3, [put([[1, ref(CRANK)], [2, 'eden:crank_lamp'], [3, ref(ADA)], [9, []], [10, []]]), ...adas]), node(VASE, 'eden:clay_vase', 1), node(BASS, 'eden:bass_guitar', 2), node(CAN, 'eden:watering_can', 4), node(LAMP, 'eden:floor_lamp', 5), ...more]]]);
    const copy = { roots: () => JSON.stringify({ 0: room.toString('hex') }), record: (h) => held.get(h) }, at = { [VASE]: 1, [BASS]: 2, [ADA]: 3, [CAN]: 4, [LAMP]: 5, 7: 6, [CRANK]: 3, 10: 7, 11: 8, 12: 3 };
    const rows = new Map([...rowsOf(copy)].map(([k, r]) => [k, k === id(ADA) ? { ...r, name: 'Ada' } : r])); // a Soul's name is words of the world's text store
    const look = (words, verb) => find(rows, words, { verb, kinds, self: id(ME_ + 100), metres: (n) => at[String(n.id ?? n).split('-')[1]] });
    bind({ NS: 'eden', ME: id(ME_ + 100), heldKinds: () => kinds, copy, findOne: look, findRows: (w, v) => look(w, v).found ?? [], readyChoices: () => [] });
  };
  world();
  const read = (...words) => { try { return actsOf(words, { resolve: true }).map((c) => [c.verb, c.this, c.args]); } catch (e) { return `${e.code}: ${e.message}`; } };
  const hand = (n) => [['eden:pick_up', id(ME_), { thing: id(n) }]];
  assert.deepEqual(read(`pick_up:${id(VASE)}`), hand(VASE), 'by its id, as before');
  assert.deepEqual(read('take:watering can'), [['eden:take', id(CAN), undefined]], 'its own take, as before');
  for (const words of [['pick_up:clay vase'], ['pick_up:the clay vase'], ['pick-up:vase'], ['take:clay vase'], ['grab:the clay vase'], ['pick_up:clay', 'vase'], ['pick_up the clay vase'], ['take the clay vase'], ['pick_up', 'clay', 'vase'], ['take', 'the clay vase']]) assert.deepEqual(read(...words), hand(VASE), words.join(' | '));
  assert.deepEqual(read('pick_up:clay vase', 'wave'), [...hand(VASE), ['eden:wave', id(ME_), undefined]], 'the list goes on');
  assert.equal(actsOf(['pick_up:clay vase'], { resolve: true })[0].resolved.id, id(VASE), 'and it is said what was meant');
  // the other acts of a body on a thing, and on a Soul, whose body is of the kind that offers them
  assert.deepEqual(read('look_at:floor lamp'), [['eden:look_at', id(ME_), { target: id(LAMP) }]]);
  assert.deepEqual(read('look_at:the crank lamp'), [['eden:look_at', id(ME_), { target: id(CRANK) }]], 'the lamp Ada holds, not Ada, whose kind offers `look_at`');
  assert.deepEqual(read('point:the bass guitar'), [['eden:point', id(ME_), { toward: id(BASS) }]]);
  for (const words of ['wave_at:Ada', `wave_at:${id(ADA)}`, 'wave_at Ada']) assert.deepEqual(read(words), [['eden:wave_at', id(ME_), { toward: id(ADA) }]], words);
  // never a guess: two of a name, a name of nothing here, an act the thing does not offer and the body does not have
  assert.match(read('pick_up:harpoon'), /^act-needs-an-id: pick_up:harpoon is not an act/);
  assert.match(read('switch_on:clay vase'), /^act-not-offered: nothing was sent: clay_vase 3 offers no switch_on/);
  world([node(7, 'eden:clay_vase', 6)]);
  assert.match(read('pick_up:clay vase'), new RegExp(`^act-needs-an-id: pick_up:clay vase names 2 things, so nothing was sent; send one: pick_up:${id(VASE)} `));
  // two of a name and Ada holds one: the refusal names both, each with the act, not Ada
  world([], [node(12, 'eden:clay_vase', 0)]);
  assert.match(read('pick_up:clay vase'), new RegExp(`names 2 things, so nothing was sent; send one: pick_up:${id(VASE)} \\(clay_vase 3, 1 m\\); pick_up:${id(12)} \\(clay_vase 12, 3 m\\)$`));
  // a name with an act's word in it, as words of their own: the whole name, whether or not a thing of the shorter name is here
  const [GUITAR, STAND] = [10, 11], both = [node(GUITAR, 'eden:guitar', 7), node(STAND, 'eden:guitar_stand', 8)];
  for (const [here, more] of [['both here', both], ['only the longer', both.slice(1)]]) {
    world(more);
    for (const words of [['pick_up', 'guitar', 'stand'], ['pick_up', 'the', 'guitar', 'stand'], ['pick_up:guitar', 'stand'], ['pick_up guitar stand']]) assert.deepEqual(read(...words), hand(STAND), `${here}: ${words.join(' | ')}`);
    assert.deepEqual(read('take', 'guitar', 'stand'), [['eden:take', id(STAND), undefined]], `${here}: its own take`);
    assert.deepEqual(read('pick_up', 'guitar', 'stand', 'wave'), [...hand(STAND), ['eden:wave', id(ME_), undefined]], `${here}: and a second act behind it`);
    assert.deepEqual(read('look_at', 'crank', 'lamp'), [['eden:look_at', id(ME_), { target: id(CRANK) }]], here);
  }
  world(both.slice(0, 1));
  assert.deepEqual(read('pick_up', 'bass', 'guitar', 'stand'), [...hand(BASS), ['eden:stand', id(ME_), undefined]], 'no stand here: the guitar, then to stand up');
  world(both);
  assert.deepEqual(read('pick_up', 'bass', 'guitar', 'wave'), [...hand(BASS), ['eden:wave', id(ME_), undefined]], 'a real second act');
  assert.deepEqual(read('pick_up', 'bass', 'guitar', 'play').map?.(([v, t]) => [v, t]), [['eden:pick_up', id(ME_)], ['eden:play', undefined]], 'one the guitar itself offers: find reads it as what the guitar is for, and it is no part of its name');
  assert.deepEqual(read('walk:floor lamp', 'the clay vase').map?.(([v, t]) => [v, t]), [['eden:walk', id(LAMP)], ['eden:walk', id(VASE)]], 'two alternatives stay two');
  // the first pass, before the copy is brought current, looks nothing up
  assert.throws(() => actsOf(['pick_up:clay vase']), (e) => e.resolvable === true);
  assert.throws(() => actsOf(['pick_up', 'clay', 'vase']), (e) => e.resolvable === true);
});
