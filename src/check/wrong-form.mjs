// K49 (#6191): a likely but wrong act form, caught on the owner's machine before it reaches the world, with what was
// wrong and a `try` from the client's own copy: ids from `find`, a thing's own offers. `daemon/intents.mjs` `actsOf`
// throws these; nothing is sent. The forms: a name or words where an id goes (`walk:pond`, `sit:the bench near the
// pond`), a missing `:` (`walk pond`, `sit <id>`), and an act the thing does not offer (`eat:<chair>`).
//
// `ctx` is `{ rows, kinds, me, find, findOne, extra }`: the copy's rows by id, the kind entries held here, this Soul's
// body row (or null), `find(words, verb)` → found rows as the `find` command gives them (nearest first), `findOne` the
// same search's whole answer (`found`, `tied`, `unmatched`, `read`), `extra`, the act words no kind names (the
// world's moves, the hands' words), and `hands`, the act of the own body each hands' word is (`take`: `pick_up`).

import { askable, cardWordsOf, givesOf, hit, tokensOf, verbsOf } from '../find/find.mjs';
import { oneOfName } from '../find/exact.mjs';
import { saidId } from '../find/said-id.mjs';
import { CARRIER_VERBS, nearActs, offersOf } from './offers.mjs';
import { unreachedForms } from './no-reach.mjs';
import { calledWithPlace, namedOn } from './named-on.mjs';
import { eachGround, isArea, notOpen } from './area-named.mjs';
import { insideOf } from '../brief/inside.mjs';
import { buildOf, rolesOf } from '../together/join.mjs';
import { metresText } from '../view/where.mjs';
import { NAME_SHOWN, nameSaid, whyShown } from '../soul/clean.mjs';

const ID = /^[0-9a-f]{32}-\d+$/;
/** The acts that change no thing: of several of one name they take the nearest (`oneMatch`). */
const ONE_OF_NAME = new Set(['walk', 'sit', 'lie']);
/** The most choices a refusal names, and of how many things it looks up which are nearest. */
const CHOICES_MOST = 4, NEAREST_OF = 8;
export const CODES = ['act-needs-an-id', 'act-missing-colon', 'act-not-offered'];

/** Whether `w` is an act's word: one of `extra`, or a form of a kind held on this machine. */
export function isActWord(w, { kinds, extra }) {
  const snake = String(w).replace(/-/g, '_');
  return extra.has(snake) || extra.has(String(w)) || Object.values(kinds).some((k) => Object.hasOwn(k?.forms ?? {}, snake));
}

/**
 * soulsimulation/soulsimulation#9535: word `verb` as an act of the Soul's own body on a thing: `{form, arg}`, the body's form (`hands`: `take`
 * is its `pick_up`) and the argument the thing goes in; null for any other. No thing's kind offers such an act, so what
 * its words name is looked for among all things, not among those that offer it (`oneMatch`, `phraseAct`).
 */
export function bodyActOn(verb, { kinds, me, hands = {} }) {
  const form = hands[verb] ?? String(verb).replace(/-/g, '_'), takes = kinds[me?.entry ?? me?.kind]?.forms?.[form]?.takes;
  const arg = Object.entries(takes ?? {}).find(([, t]) => t?.type === 'thing' && !t.select)?.[0];
  return arg ? { form, arg } : null;
}

/** Whether none of what find answers is a thing (a Soul that holds a lamp offers its own `look_at`, and is not the lamp). */
const noThing = (a) => (a?.found ?? []).every((r) => r.soul !== undefined);

/** The things `words` name for an act of the body's own, as `oneMatch` looks for them, each with that act on its id: the
 *  choices of its refusal, or with the gesture that is made at somebody (`wave:Ada`: `wave_at`). Null when a thing's own
 *  kind offers the act, or none is named. */
export function bodyChoices(verb, words, ctx) {
  const act = bodyActOn(verb, ctx) ? verb : toward(snakeOf(verb), ctx);
  if (verb === 'walk' || !act || !noThing(ctx.findOne?.(words, String(verb).replace(/-/g, '_')))) return null;
  const a = ctx.findOne?.(words, null), rows = (a?.found ?? []).slice(0, a?.tied || CHOICES_MOST).filter((r) => ID.test(String(r.id)) && r.id !== ctx.me?.id && !onlyGives(r, snakeOf(act), ctx) && canBeDone(snakeOf(act), r, ctx));
  return rows.length ? rows.map(({ id, name, metres, dir, in: at }) => ({ id, name, ...(metres !== undefined ? { metres } : {}), ...(dir ? { dir } : {}), ...(at ? { in: at } : {}), act: `${act}:${id}` })) : null;
}

/** A refusal by name, with the first of `acts` ({act, name}) as its `try` and the rest as `choices`. `reason`: the
 *  world's refusal of the same act, sent (`intent.not-a-form-on-a-node`, `bad_input`), which the answer keeps as its
 *  shape (`answerOf`); `code` is the wrong form's name, which the answer carries as `wrong`. */
function helped(code, detail, acts, reason = null) {
  return Object.assign(new Error(detail), { code, ...(reason ? { reason } : {}), ...(acts.length ? { try: { act: acts[0].act, name: acts[0].name, checked: 'unknown' } } : {}),
    ...(acts.length > 1 ? { choices: acts.slice(0, CHOICES_MOST) } : {}) });
}

/**
 * The daemon's answer to wrong form `e`, in the shape the same act was answered in before it was caught here: the
 * world's refusal (`answer` 2, `phase` refused, its `reason`, which is the `code` too), or the local refusal it
 * replaced (`was`: a bare word's code). On top: `wrong` (the form's name), `detail`, `try`, `choices`; nothing sent.
 */
export function answerOf(e) {
  return { ok: false, code: e.reason ?? e.was ?? e.code, ...(e.reason ? { answer: 2, phase: 'refused', reason: e.reason } : {}), wrong: e.code,
    detail: whyShown(e.message), sent: false, ...(e.try ? { try: e.try } : {}), ...(e.choices ? { choices: e.choices } : {}) };
}

const snakeOf = (w) => String(w).replace(/-/g, '_');

/** soulsimulation#10850: whether `form` is an act of this Soul's own body that takes one thing and nothing else that must
 *  be said (`pick_up`, `look_at`, `wave_at`; `take`, a hands' word): it is done to any thing named, which offers nothing. */
function onAnyThing(form, { me, kinds, hands }) {
  const f = kinds[me?.entry ?? me?.kind]?.forms?.[hands?.[form] ?? form], asked = Object.values(f?.takes ?? {}).filter((t) => !t?.select);
  return asked.length === 1 && asked[0]?.type === 'thing';
}

/** How a thing moves (its kind's `motion.how`) where an act needs it to be carried or pushed: the world's own rule. */
const MOVES = { carry: new Set(['one_hand', 'two_hands']), push: new Set(['pushed_by_one', 'wheeled', 'two_souls']) };
/** soulsimulation#10850: whether act `form` of the own body on any thing can be done to `row`: `pick_up` needs what is carried,
 *  not a path, a lift or a Soul. */
function canBeDone(form, found, { me, kinds, hands, rows }) {
  const row = rows?.get(found?.id) ?? found; // a found row does not say which entry its kind goes by here
  const f = kinds[me?.entry ?? me?.kind]?.forms?.[hands?.[form] ?? form], need = (f?.needs ?? []).find((n) => n?.need === 'moves' && Object.hasOwn(MOVES, n.by));
  return !need || MOVES[need.by].has(kinds[row?.entry ?? row?.kind]?.motion?.how);
}

/** Whether `form` is an act of this Soul's own body: another Soul's body has it too, for that Soul alone ("dance with Ada"). */
const isOwn = (form, { me, kinds, hands }) => Boolean(kinds[me?.entry ?? me?.kind]?.forms?.[hands?.[form] ?? form]);

/** The things `words` find that offer `form` themselves; for an act of the own body, no other Soul's body. */
const offeringIt = (words, form, ctx) => (ctx.find?.(words, form) ?? []).filter((r) => ID.test(String(r.id)) && r.id !== ctx.me?.id && !(r.soul !== undefined && isOwn(form, ctx)));

/** The act of a found row that gives what was asked for now, as its `why` says it (`gives: cup of coffee (take)`), and what it gives; null for none. */
const givingAct = (r) => { const g = (r.why ?? []).map((l) => /^gives: (.+) \((\w+)\)$/.exec(l)).find(Boolean); return g ? { verb: g[2], what: g[1] } : null; };

/** Whether act `form` of the own body moves a thing off, and `r` is not called by the words but gives what they name: "pick some apples" is no
 *  picking up of the crate they lie in. To look at them is to look at the crate. */
const onlyGives = (r, form, { me, kinds, hands }) => (kinds[me?.entry ?? me?.kind]?.forms?.[hands?.[form] ?? form]?.needs ?? []).some((n) => n?.need === 'moves')
  && Boolean(givingAct(r)) && !(r.why ?? []).some((l) => CALLED.test(l));

/** What `form` of the own body is called when it is made at somebody (`wave`: `wave_at`, `bow`: `bow_to`), if it has that. */
const toward = (form, ctx) => (isOwn(form, ctx) ? [`${form}_at`, `${form}_to`].find((f) => onAnyThing(f, ctx)) : undefined);

/** The acts `<verb>:<id>` on the things `words` find: those offering the verb first (`only`: those alone), never this
 *  Soul's own body. A walk takes any thing, and so does an act of the own body on a thing (`onAnyThing`); a Soul found
 *  where none offers the verb has a gesture of the own body made at them, or is walked to (souls#6429), and what gives the thing named is sent the act that gives it
 *  ("drink coffee" at a counter: `take`). Never an act on a thing that doesn't offer it. */
function actsOnFound(verb, words, ctx, only = false) {
  const form = snakeOf(verb), any = onAnyThing(form, ctx), pick = () => (ctx.find?.(words, null) ?? []).filter((r) => ID.test(String(r.id)) && r.id !== ctx.me?.id && (!any || onlyGives(r, form, ctx) || canBeDone(form, r, ctx)));
  const offering = form === 'walk' ? null : offeringIt(words, form, ctx);
  const found = !offering ? pick() : offering.length || only ? offering : pick();
  const gives = (r) => Boolean(offering) && !offering.length && r.soul === undefined && (!any || onlyGives(r, form, ctx));
  const by = (r) => (!gives(r) && (!offering || offering.length || any) ? verb : r.soul !== undefined ? toward(form, ctx) ?? 'walk' : givingAct(r)?.verb);
  return found.map((r) => ({ r, verb: by(r) })).filter((x) => x.verb).slice(0, CHOICES_MOST).map((x) => ({ act: `${x.verb}:${x.r.id}`, name: x.r.name,
    ...(gives(x.r) ? { gives: givingAct(x.r).what } : {}) }));
}

/** Kinds that are where a thing stands (as in `find/resolve.mjs`): "water the garden" may mean what stands there. */
const PLACE = /:(room|floor|ground|world|extent|place|storey|level|terrain)(@.*)?$/;
/** The lines of a found row's `why` that say it is called so; and all that only tell of it: what is written of it, its state, its acts. */
const CALLED = /^(?:name|id|alias|use|kind):/, TOLD = /^(?:card|is|does|state):/, ASKED = /\(--\w+\)$/;

const plainly = (s) => String(s ?? '').toLowerCase().replace(/[-_\s]+/g, ' ').trim();
/** The things found whose whole name `words` are, an article before it and how it is joined aside: "the stage bass bass_guitar". */
const wholeOf = (words, found) => { const said = plainly(words).replace(/^(?:the|an?) /, ''); return (found ?? []).filter((r) => plainly(r.name) === said); };
const saidWhole = (words, ctx) => wholeOf(words, ctx.findOne?.(words, null)?.found);

/**
 * soulsimulation/soulsimulation#11707: the things `words` name, nearest first, when `row`, which `find` gives for act `verb` (none,
 * for nothing), is another: "take prep-spoon" beside a bowl whose description says "spoonfuls" is the spoon, whether it can be taken or
 * not. Things shown by just these words come first; else, where a word of them is no part of what `row` is called, those
 * whose name is these words, or has them all when they only tell of `row`. Each with `can`: whether `verb` can be done to it. None
 * when nothing else is named so: a word of a description then finds its thing. Souls and places are not counted.
 */
function namedInstead(verb, words, row, ctx) {
  const form = snakeOf(verb), all = tokensOf(words).length ? ctx.findOne?.(words, null) : null;
  if (!all) return [];
  const thing = ({ id }) => { const r = ctx.rows.get(id); return Boolean(r) && ID.test(String(id)) && id !== ctx.me?.id && r.soul === undefined && !r.members && (r.scale ? r.scale === 'thing' : !PLACE.test(String(r.kind))); };
  let named = (all.exact?.length ? all.exact : saidWhole(words, ctx)).filter(thing);
  if (!named.length) {
    const why = (row?.why ?? []).filter((l) => !ASKED.test(l)), said = tokensOf(words);
    if (row && why.every((l) => CALLED.test(l))) return [];
    const told = why.every((l) => TOLD.test(l));
    named = (all.found ?? []).filter((r) => thing(r) && (isNamed(r, words) || (told && said.every((w) => hit(w, tokensOf(r.name))))));
  }
  if (named.some((r) => r.id === row?.id)) return [];
  const offer = new Set((ctx.findOne(words, form)?.exact ?? []).map((r) => r.id)), hands = onAnyThing(form, ctx);
  const has = (r) => offer.has(r.id) || offeringIt(words, form, ctx).some((o) => o.id === r.id) || (hands && canBeDone(form, ctx.rows.get(r.id), ctx));
  return named.map((r) => ({ ...r, ...all.found?.find((f) => f.id === r.id), can: has(r) }));
}

/** The lines of a found row's `why` that do not say a word is its own: where it stands, and its description, whose words `find` takes by their beginning. */
const NOT_ITS = /^(?:in|on|card):/;
/** The words of what `r` is, its kind and its entry, each a list: `eden:picnic_table` is picnic, table. */
const kindSaid = (r) => [r.kind, r.entry ?? ''].map((k) => tokensOf(String(k).replace(/^.*:|@.*$/g, '').replace(/_/g, ' ')));
const among = (words) => (w) => hit(w, words, false);
/** Which words are said of `row`, which stands at one of the places `at` and which `find` gave for the reasons `why`: `told`, what it is called and
 *  is; `own`, those or its description's, whole; `theirs`, only of the place's name; `fits`, its own, or of the room it is in, or of what the
 *  place is ("the table lamp on the table"). The last word of the place's kind says what it is ("table"). The others ("picnic") are as well the
 *  name of a thing that is gone, so they count only where the thing there has no name of its own: "the picnic basket" is basket 1, never the bread-basket. */
function wordsOf(row, why, at, ctx) {
  const told = (why ?? []).filter((l) => !ASKED.test(l) && !NOT_ITS.test(l)).flatMap((l) => tokensOf(l.replace(/^\w+:/, ''))), over = [], name = tokensOf(row.name);
  const unnamed = name.every((w) => /^\d+$/.test(w) || kindSaid(row).flat().includes(w)), own = among([...told, ...cardWordsOf(ctx.kinds[row.entry ?? row.kind])]);
  for (let r = ctx.rows.get(row.parent), n = 0; r && n < 64; r = ctx.rows.get(r.parent), n++) if (!at.includes(r)) over.push(...tokensOf(r.name));
  const is = among([...over, ...at.flatMap(kindSaid).flatMap((k) => (unnamed ? k : k.slice(-1)))]), fits = (w) => own(w) || is(w), place = among(at.flatMap((p) => tokensOf(p.name)));
  return { told, name, own, fits, theirs: (w) => !fits(w) && place(w) };
}
const inOneWord = (words) => String(words).split(/\s+/).map(tokensOf).filter((w) => w.length > 1);
/** Words that point and name nothing: a description that has one ("it holds four spoonfuls") does not make its thing the one meant. */
const POINTS = /^(?:it|its|this|that|these|those|them|one|ones|thing|things|something|anything|everything|all)$/;
/** What nobody carries off (a door, a sofa) is not gone from where it stands. */
const stays = (row, ctx) => !MOVES.carry.has(ctx.kinds[row.entry ?? row.kind]?.motion?.how);
/** "Something to eat on the table" names no thing that could be gone: what is there will do. */
const SOMETHING = /\b(?:some|any)thing\b/i;
const thingRow = (row) => row && row.soul === undefined && !row.members;
/** The sentence of a refusal: nothing is called so, and what is at that place, `first` before all. */
function noneCalled(none, at, ctx, first = null) {
  const on = new Set(at.map((p) => p.id)), there = [...ctx.rows.values()].filter((r) => on.has(r.parent) && r.soul === undefined && r.name).sort((a, b) => (b === first) - (a === first)).slice(0, CHOICES_MOST).map((r) => `${nameSaid(r.name)} (${r.id})`);
  return { wrong: `nothing here is called ${JSON.stringify(none)}${there.length ? `; ${nameSaid(at[0].name)} holds ${there.join(', ')}` : ''}` };
}

/** soulsimulation/soulsimulation#11707: a place is named and nothing here is called what was said to be there ("the prep-spoon on the prep-table", the
 *  spoon gone): `{ wrong }`, why nothing is sent, or null where what `find` gives for the act has each of those words itself, whole ("the porridge on
 *  the table" of a bowl described so). A bowl on that table, of "four spoonfuls", has neither. The place is never what is taken up, though it can be
 *  carried and has a word of what was said ("the stack calendar entry on the book stack"): then `{ things }`, what is there and has the words. */
function noneThere(form, words, { none, at }, ctx) {
  const by = onAnyThing(form, ctx) && !offeringIt(words, form, ctx).length ? null : form, a = ctx.findOne(words, by), row = ctx.rows.get(a?.found?.[0]?.id), itself = at.some((p) => p.id === row?.id);
  const whole = inOneWord(none), said = tokensOf(none);
  // A name written as one word (`prep-bowl`) is all the thing's own, by what it is called: a bowl on the prep-table is not the prep-bowl.
  // Of plain words one is the thing's own, and none is only of that place's name: "the prep bowl on the prep table" is no other bowl there.
  const isIt = (row, why) => {
    const { told, name, own, fits, theirs } = wordsOf(row, why, at, ctx);
    return whole.every((w) => w.every(among(told))) && ((said.some(own) && said.every(fits)) || (name.length > 0 && name.every(among(said)) && !said.some(theirs))); // "the big greens-bowl" is the greens-bowl
  };
  // "something to drink from the counter", which gives a coffee: its own act, not the counter picked up
  const some = SOMETHING.test(none), draws = some && itself && givesOf(ctx.kinds[row.entry ?? row.kind], ctx.kinds).some((g) => g.verb === form);
  if (itself && !draws && (ctx.hands?.[form] ?? form) === 'pick_up' && !calledWithPlace(row)) {
    const on = (r) => { for (let p = r?.parent, n = 0; p && n < 64; p = ctx.rows.get(p)?.parent, n++) if (at.some((x) => x.id === p)) return true; return false; };
    const b = said.every((w) => POINTS.test(w)) ? null : ctx.findOne(none, by), fit = (b?.found ?? []).slice(0, b?.tied || 1 + at.length).filter((f) => { const r = ctx.rows.get(f.id); return thingRow(r) && on(r) && isIt(r, f.why); }).map((f) => ctx.rows.get(f.id));
    return fit.length ? { things: b.tied ? fit : fit.slice(0, 1) } : noneCalled(none, at, ctx);
  }
  if (!thingRow(row) || a.read?.length || (itself && by) || some) return null; // "sit down on the bench": the bench
  const why = a.found[0].why;
  if (stays(row, ctx) && said.some(among(wordsOf(row, why, at, ctx).told))) return null; // "the mill-door on the mill"
  if (a.unmatched?.length && !itself && wordsOf(row, why, at, ctx).told.length) return null; // "the big mug" beside a mug: refused already, with the mug to try
  return isIt(row, why) ? null : noneCalled(none, at, ctx);
}

/** The same where no place is said ("take prep-spoon", the spoon gone): what `find` gives is not the thing when a word is only of the name of what it
 *  stands on, and that word is part of a name written as one, or no word is the thing's own. "The prep bowl" may be the bowl on the prep-table, and
 *  "prep-table bowl" is: there the word is the table's whole name. What nobody carries off is not gone: the mill-door is the door of the mill.
 *  And what is to be taken up is not the thing whose name only begins the name said: `stage-bass-bass_guitar`, when none here is called that, is no `stage-bass`. */
function noneSo(verb, form, words, ctx) {
  if (!ctx.findOne || saidId(words) || SOMETHING.test(String(words))) return null; // "something on the stall" names no thing that could be gone
  const by = onAnyThing(form, ctx) && !offeringIt(words, form, ctx).length ? null : form, a = ctx.findOne(words, by), row = ctx.rows.get(a?.found?.[0]?.id), on = ctx.rows.get(row?.parent);
  const name = tokensOf(row?.name), its = thingRow(row) ? wordsOf(row, a.found[0].why, thingRow(on) ? [on] : [], ctx).own : null;
  const longer = its && name.length && inOneWord(words).some((w) => w.length > name.length && name.every((t, k) => t === w[k]) && !/^\d+$/.test(w.at(-1)) && !(w.slice(name.length).every(its) && kindSaid(row).some((k) => k.at(-1) === w.at(-1))));
  if (longer && thingRow(row) && !a.exact?.length && !saidWhole(words, ctx).length && (ctx.hands?.[form] ?? form) === 'pick_up') return noneCalled(String(words), [on?.name ? on : row], ctx, row);
  if (!thingRow(row) || !thingRow(on) || stays(row, ctx) || PLACE.test(String(on.kind)) || a.exact?.length || a.read?.length || a.unmatched?.length || a.tied || namedInstead(verb, words, a.found[0], ctx).length) return null; // the spoon is there: it is named
  const { own, theirs } = wordsOf(row, a.found[0].why, [on], ctx), said = tokensOf(words);
  return inOneWord(words).some((w) => w.some(theirs) && !w.every(among(tokensOf(on.name)))) || (said.some(theirs) && !said.some(own)) ? noneCalled(String(words), [on], ctx, row) : null;
}

/** The places at which act `form` gives what was said to be there, when no such thing stands there: "a coffee from the counter", "something to eat from
 *  the fridge" is that place's own act. Said to stand on it, it is named by more than the cup it comes in: "the cup on the counter" is a cup, gone. */
function giversOf(form, { at, what, where, none }, ctx) {
  const said = tokensOf(what).filter((w) => !POINTS.test(w)), last = none === undefined ? [] : tokensOf(what.split(/\s+/).at(-1)); // words that name nothing here: "another hot coffee" is said by its last
  const given = (g) => {
    const its = last.length && last.every((w) => hit(w, g.words, false)) ? last : said;
    return g.verb === form && its.every((w) => hit(w, [...g.words, ...g.does], false)) && (where !== 'on' || !(g.words.length > 1 && its.every((w) => hit(w, g.words.slice(0, -1), false))));
  };
  return said.length ? at.filter((p) => givesOf(ctx.kinds[p.entry ?? p.kind], ctx.kinds).some(given)) : [];
}
/** For "a cup on the counter", no cup there, or "it from the counter": what the counter gives and the act that draws it, said beside the refusal; else ''. */
function drawnToo(verb, at, ctx) {
  const form = snakeOf(verb), gives = (r) => givesOf(ctx.kinds[r.entry ?? r.kind], ctx.kinds).find((x) => x.verb === form);
  const [p] = tokensOf(at.what).every((w) => POINTS.test(w)) ? at.at.filter(gives) : at.where === 'on' ? giversOf(form, { ...at, where: 'from' }, ctx) : [], g = p && gives(p);
  return g ? `; ${nameSaid(p.name)} gives ${/^[aeiou]/i.test(g.name) ? 'an' : 'a'} ${nameSaid(g.name)}: ${verb}:${p.id}` : '';
}

/**
 * soulsimulation/soulsimulation#11707: the things `words` name where they say (`namedOn`), nearest first, each with `can` as `namedInstead` says it, for
 * an act but a walk; `{ rows, wrong?, away?, which? }`, or null when the words are to be read as a whole. `away`: none of them is known
 * to be there, so nothing is sent. `which`: the refusal where the place may be several.
 */
function namedThere(verb, words, ctx) {
  const form = snakeOf(verb), at = form === 'walk' ? null : namedOn(words, ctx);
  if (at?.wrong) return { rows: [], wrong: at.wrong };
  const drawn = at && !at.things ? giversOf(form, { ...at, what: at.none ?? at.what }, ctx) : [];
  const not = form === 'walk' || drawn.length ? null : !at ? noneSo(verb, form, words, ctx) : at.none ? noneThere(form, words, at, ctx) : null;
  const too = at && !at.things && !drawn.length ? drawnToo(verb, { ...at, what: at.none ?? at.what }, ctx) : '';
  if (not?.wrong) return { rows: [], wrong: `${not.wrong}${too}` };
  if (at?.others && at.none && !not && !drawn.length) { // "something to eat on the table": what `find` gives is on one of several tables, or not on the one at hand
    const row = ctx.rows.get(ctx.findOne(words, onAnyThing(form, ctx) && !offeringIt(words, form, ctx).length ? null : form)?.found?.[0]?.id), over = new Set();
    for (let r = row; r && !over.has(r.id); r = ctx.rows.get(r.parent)) over.add(r.id);
    if (thingRow(row) && at.others.some((p) => over.has(p.row.id)) && (at.which || !over.has(at.at[0].id))) return { rows: [], which: whichPlace(verb, { ...at, which: at.others }, [row], ctx) };
  }
  if (!at || (at.none && !not && !drawn.length)) return null;
  // near a thing or in a room, which the rows' holders do not tell: what the search takes, when it is one so named
  if (at.away && at.loose && at.also.has(ctx.findOne(words, onAnyThing(form, ctx) && !offeringIt(words, form, ctx).length ? null : form)?.found?.[0]?.id)) return null;
  const can = (r) => {
    const shut = unreachedForms(ctx.unreached, r.id), hand = ctx.hands?.[form] ?? form;
    return (verbsOf(ctx.kinds[r.entry ?? r.kind]).includes(form) && !shut.has(form)) || (onAnyThing(form, ctx) && !shut.has(hand) && canBeDone(form, r, ctx));
  };
  // an apple that lies on the stall has no `take_apple`: that act is the stall's
  const gives = drawn.length ? drawn : at.things && !not && !at.things.some(can) ? giversOf(form, at, ctx) : [], several = gives.length ? gives : not?.things ?? at.things ?? at.away;
  const best = !gives.length && at.things?.length > 1 ? ctx.findOne(words, onAnyThing(form, ctx) && !offeringIt(words, form, ctx).length ? null : form) : null;
  // of several so named there, the one the whole words say best, as where no place is said
  const some = best && !best.tied && !best.unmatched?.length && several.some((r) => r.id === best.found?.[0]?.id) ? several.filter((r) => r.id === best.found[0].id) : several;
  // "hang the coat on the hook": the act is the place's, and the thing is what it takes: the words are read as a whole
  const takes = (r) => { const f = ctx.kinds[r.entry ?? r.kind]?.forms?.[form]; return Boolean(f?.takes && Object.keys(f.takes).length); };
  if (!not && !gives.length && at.at?.some(takes) && !onAnyThing(form, ctx) && !some.some(can)) return null;
  const rows = some.map((r) => {
    const { metres, dir, in: inIt } = (some.length <= NEAREST_OF && ctx.findOne(r.id, null)?.found?.[0]) || {};
    return { id: r.id, name: r.name ?? r.page, ...(metres !== undefined ? { metres } : {}), ...(dir ? { dir } : {}), ...(inIt ? { in: inIt } : {}), can: can(r) };
  }).sort((a, b) => (a.metres ?? Infinity) - (b.metres ?? Infinity));
  if (at.which && rows.filter((r) => r.can).length === 1 && (gives.length || (at.things && !not))) return { rows, which: whichPlace(verb, at, some, ctx) };
  return { rows, ...(at.away && !not && !gives.length ? { away: true, too } : {}) };
}

/** The refusal for "a cup from the counter" with several counters known and none, or more than one, at hand: the nearest of them, and the acts any of
 *  them has for these words. None of the acts is the one to try: which counter is meant is the Soul's to say. */
function whichPlace(verb, { which, ...at }, rows, ctx) {
  const from = giversOf(snakeOf(verb), { ...at, at: which.map((p) => p.row), what: at.none ?? at.what }, ctx);
  const far = (r) => { const metres = ctx.metres?.(r), on = from.includes(r) ? null : ctx.rows.get(r.parent); return { act: `${verb}:${r.id}`, name: r.name, ...(metres === undefined ? {} : { metres }), ...(on?.name ? { on: on.name } : {}) }; };
  const acts = [...new Set([...rows, ...from])].map(far).sort((a, b) => (a.metres ?? Infinity) - (b.metres ?? Infinity)).slice(0, CHOICES_MOST);
  const told = (name, metres, on) => [`${nameSaid(name)}${on ? ` on ${nameSaid(on)}` : ''}`, metres !== undefined && metresText(metres)].filter(Boolean).join(', ');
  const e = helped('act-needs-an-id', `nothing was sent: ${which.length} places here go by those words${which[0].metres === undefined ? '' : ', the nearest'}: ${which.slice(0, CHOICES_MOST - 1).map((p) => told(p.row.name, p.metres)).join('; ')}. Say which, or send ${acts.slice(0, 2).map((a) => `${a.act} (${told(a.name, a.metres, a.on)})`).join(' or ')}`, acts, 'intent.not-a-form-on-a-node');
  delete e.try; e.choices = acts;
  return Object.assign(e, { named: true });
}

/**
 * souls#6429: `<verb>:<words>` as the one act `find` on the copy gives for them, `{act, resolved}`; null when it finds
 * none, names several or had to drop a word (`unmatched`): never a guess. A walk takes any placed row (one with a
 * distance), and of several the words fit equally, the nearest when each other is elsewhere (`nearestOf`); any other
 * verb takes a row whose kind offers it (an act of the own body on any thing: any row), and never one of several, save a sit
 * or a lie on things that bear just this name (`exact`): the nearest.
 * `resolved` says what was meant, and how a forgiven word was read (`read`).
 */
export function oneMatch(verb, words, ctx) {
  const home = snakeOf(verb) === 'walk' ? ctx.homeOf?.(words) : null;
  if (home) return home.row ? { act: `${verb}:${home.row.id}`, resolved: { words, id: home.row.id, name: home.row.name, ...(home.row.metres !== undefined ? { metres: home.row.metres } : {}) } } : null;
  const it = matched(verb, words, ctx), area = it || snakeOf(verb) !== 'walk' ? null : areaNamed(words, ctx);
  if (!area || area.not) return it;
  const { row: r, alike } = area;
  return { act: `${verb}:${r.id}`, resolved: { words, id: r.id, name: r.name, metres: r.metres, ...(r.dir ? { dir: r.dir } : {}), ...(r.in ? { in: r.in } : {}), ...oneOfName(alike) } };
}

/**
 * The area (`area-named.mjs`) a walk to `words` means, asked only where nothing with a place of its own is meant: the nearest that bears
 * just this name, or the one ground the words fit: `{ row, alike, not? }`, `not` where a body can't stand all over it. Null for several.
 */
function areaNamed(words, ctx) {
  const first = tokensOf(String(words ?? '')).length ? ctx.findOne?.(words, null) : null;
  if (![...(first?.exact ?? []), ...(first?.found ?? [])].some((r) => isArea(ctx.rows.get(r.id)))) return null; // nothing found is one: nothing more to search
  const a = ctx.findOne(words, null, { areas: true });
  if (!a?.found?.length || a.unmatched?.length) return null;
  const said = tokensOf(words), by = first.found ?? [];
  if (!a.exact?.length && by[0] && !ownSays(said, by[0]) && by.some((r) => r.metres !== undefined && ownSays(said, r))) return null; // several things say the words themselves: which is asked
  const whole = (a.exact?.length ? a.exact : wholeOf(words, a.found)).filter((r) => r.metres !== undefined);
  const some = whole.length ? whole : a.tied > a.found.length ? [] : a.found.slice(0, a.tied ?? 1), held = (r) => Boolean(ctx.kinds[ctx.rows.get(r.id)?.entry ?? ctx.rows.get(r.id)?.kind]);
  const alike = eachGround([...some].sort((x, y) => x.metres - y.metres || held(y) - held(x)), ctx.rows); // of one ground the thing, which has acts, before its place
  const [one] = alike, row = one && ctx.rows.get(one.id);
  if (!isArea(row) || !ID.test(String(one.id)) || some.some((r) => r.metres === undefined) || (!whole.length && alike.length > 1)) return null;
  const not = notOpen(ctx.rows, row);
  return { row: { ...one, ...a.found.find((f) => f.id === one.id) }, alike, ...(not ? { not } : {}) };
}

/** The refusal of a walk to `words` that mean an area where a body can't stand all over it (`notOpen`): which it is, why, and the walk by its id. Null for any other. */
export function notWalkedByName(words, ctx) {
  const { row: r, not } = (words && !oneMatch('walk', words, ctx) && areaNamed(words, ctx)) || {};
  if (!not) return null;
  const act = `walk:${r.id}`, acts = [{ act, name: r.name, metres: r.metres, ...(r.dir ? { dir: r.dir } : {}) }];
  return Object.assign(helped('act-needs-an-id', `nothing was sent: ${nameSaid(r.name)} (${metresText(r.metres, r.dir)}) ${not}, so where a walk to it ends is not known here; to let the world say, send ${act}`, acts, 'intent.not-a-form-on-a-node'), { named: true });
}

const kindOf = (r) => String(r.kind ?? '').split(':').at(-1).replaceAll('_', ' '), saysAll = (said, text) => { const its = tokensOf(text); return said.every((w) => its.includes(w)); };
/** Whether a row's own name and kind say all the words `said`, not what it lies in. */
const ownSays = (said, r) => saysAll(said, `${r.name} ${kindOf(r)}`);

/** For a walk, find's `row`; where that has no distance and the words fit it only by what it lies in ("the football pitch", a sports ground's
 *  zone round the pitch), the first with one whose own name and kind say them all. None where the words are the whole kind of
 *  others found and not of it: "the pond" is no string of lights called pond-4. */
function ownBefore(words, a, row) {
  const said = tokensOf(words), own = (r) => ownSays(said, r), ofKind = (r) => saysAll(said, kindOf(r)) && tokensOf(kindOf(r)).length === said.length;
  if (row?.metres !== undefined && !ofKind(row) && a.tied > 1 && a.found.slice(0, a.tied).some((r) => r.metres === undefined && ofKind(r))) return null;
  if (!row || row.metres !== undefined || own(row)) return row;
  const its = a.found.filter((r) => r.metres !== undefined && own(r));
  return its.length ? nearestOf({ found: its, tied: its.length }) : row;
}

/** What `oneMatch` gives of the things with a place of their own. */
function matched(verb, words, ctx) {
  const there = namedThere(verb, words, ctx);
  if (there) {
    const can = there.wrong || there.away || there.which ? [] : there.rows.filter((r) => r.can), alike = ONE_OF_NAME.has(snakeOf(verb)) && can.every((r) => r.name === can[0].name);
    if (!can.length || (can.length > 1 && !alike)) return null; // `needsAnId` says why, or asks which
    const [{ id, name, metres, dir, in: inIt }] = can;
    return { act: `${verb}:${id}`, resolved: { words, id, name, ...(metres !== undefined ? { metres, ...(dir ? { dir } : {}) } : {}), ...(inIt ? { in: inIt } : {}), ...oneOfName(can) } };
  }
  const { findOne, me } = ctx, form = snakeOf(verb), onAny = form !== 'walk' && onAnyThing(form, ctx) && !offeringIt(words, form, ctx).length, any = form === 'walk' || onAny;
  const a = tokensOf(String(words ?? '')).length ? findOne?.(words, any ? null : form) : null;
  // soulsimulation/soulsimulation#11396: named exactly as it is shown, for a sit and a walk: the nearest that bears the name and can be
  // done there. Another act changes a thing, so of two it still asks which.
  const same = ONE_OF_NAME.has(form) ? a?.exact?.filter((r) => r.id !== me?.id && (form !== 'walk' || r.metres !== undefined) && (form === 'walk' || r.soul === undefined)) : null;
  if (same?.length) {
    const r = { ...same[0], ...a.found?.find((f) => f.id === same[0].id) };
    return { act: `${verb}:${r.id}`, resolved: { words, id: r.id, name: r.name, ...(r.metres !== undefined ? { metres: r.metres, ...(r.dir ? { dir: r.dir } : {}) } : {}), ...(r.in ? { in: r.in } : {}), ...oneOfName(eachGround(same, ctx.rows)) } };
  }
  // Named by these words is another thing than the one found for this act: that thing, or nothing (`needsAnId` says why)
  const named = form === 'walk' || !a?.found?.length ? [] : namedInstead(verb, words, a.found[0], ctx), theOne = named.filter((r) => r.can);
  if (named.length && theOne.length !== 1) return null;
  // of several the words fit equally, the one alone that can be carried ("grab a cup" beside a cup's picture); and the nearest where
  // the act is what gives it (find's `act`): a cup of coffee is the same from any counter (soulsimulation/soulsimulation#12044)
  const able = onAny && a?.tied && a.tied <= a.found.length ? a.found.slice(0, a.tied).filter((r) => canBeDone(form, r, ctx)) : [];
  const row = theOne[0] ?? (form === 'walk' ? ownBefore(words, a, nearestOf(a)) : a?.tied ? (able.length === 1 ? able[0] : a.found[0].act?.startsWith(`${form}:`) ? a.found[0] : null) : a?.found?.[0]);
  if (!row || (!theOne.length && a.unmatched?.length) || !ID.test(String(row.id)) || row.id === me?.id) return null;
  if (form === 'walk' && row.metres === undefined) return null;
  // "walk-north-avenue-tree-3" is a path here, and no walk goes to one by its name: the tree beside it is another thing. What stands in the one named is meant with it.
  const just = form !== 'walk' || theOne.length ? [] : a.exact?.length ? a.exact : wholeOf(words, a.found);
  if (just.length && !just.some((r) => r.id === row.id) && !insideOf(ctx.rows).of(row.id).some((g) => just.some((r) => r.id === g.id))) return null;
  // "look at the light" is no Soul called Mark Light, where a thing fits too
  const its = tokensOf(row.name), said = tokensOf(words);
  if (onAny && row.soul !== undefined && !said.includes(its[0]) && said.some((w) => its.includes(w)) && a.found.some((r) => r.soul === undefined)) return null;
  if (onAny && onlyGives(row, form, ctx)) return null; // the one crate the apples lie in: `needsAnId` names the act that gives one
  if (onAny ? !canBeDone(form, row, ctx) : row.soul !== undefined && form !== 'walk' && isOwn(form, ctx)) return null;
  return { act: `${verb}:${row.id}`, resolved: { words, id: row.id, name: row.name, ...(row.metres !== undefined ? { metres: row.metres, ...(row.dir ? { dir: row.dir } : {}) } : {}),
    ...(row.in ? { in: row.in } : {}), ...(a.read?.length ? { read: a.read } : {}) } };
}

/**
 * souls#7288: the one place find's answer `a` names, for a walk: its first, or, where several fit the words equally (`tied`), the
 * nearest of those with a distance, when each other is somewhere else (`in`) and farther: "the windmill" is the one
 * 91 m away, not the one in another hamlet at 141 m. A tied row with no distance (a region, a path's name) is no place
 * to go to and is passed over. Null when none is found, or when none tied has a distance, or several are as near or
 * share a place (the beams of one rack, the benches of one square).
 */
export function nearestOf(a) {
  const found = a?.found ?? [];
  if (!(a?.tied > 1)) return found[0] ?? null;
  const placed = found.slice(0, a.tied).filter((r) => typeof r.metres === 'number');
  if (!placed.length || placed.some((r) => !r.in)) return null;
  const [first, ...rest] = [...placed].sort((x, y) => x.metres - y.metres);
  return rest.every((r) => r.in !== first.in && r.metres > first.metres) ? first : null;
}

/** The words that only say which thing is meant ("put out the fire", "take your coat off"). */
const WHICH = new Set(['the', 'a', 'an', 'some', 'my', 'your', 'his', 'her', 'its', 'our', 'their', 'this', 'that', 'these', 'those']);
/** The words after an act that show it is one phrase with its thing, also with its words apart (`sit by the fire`). */
const JOINING = new Set([...WHICH, 'by', 'at', 'on', 'in', 'to', 'near', 'from', 'with']);
/** The words before a thing's name that are no part of it, beside those `find` passes over: "drink from your cup". */
const LEADING = new Set([...WHICH, 'from', 'with']);
/** The words that begin where to go, beside those `find` passes over ("near the pond"): a phrase that begins so is a place. */
const WHERE = new Set(['behind', 'under', 'inside', 'outside', 'over', 'past', 'toward', 'towards', 'beyond', 'between', 'opposite', 'up', 'down', 'across', 'along',
  'through', 'from', 'with', 'beneath', 'below', 'above', 'against', 'next', 'all', 'both', 'only', 'which', 'what', 'who', 'anywhere', 'anything', 'someone', 'anyone']);
/** The small words that make another act of the word before them: "take off", "put out", "climb down". */
const PARTICLES = new Set(['out', 'off', 'up', 'down', 'away', 'back', 'over', 'apart', 'round', 'around', 'on', 'in']);
/** The words between an act and the one it is done toward, which an act's name has as `at` or `to`. */
const TOWARD = new Set(['at', 'to', 'toward', 'towards']);
/** The most words of a phrase read as an act's (the longest act in the kit has seven). */
const ACT_WORDS_MOST = 8;
const low = (w) => String(w ?? '').toLowerCase();
const wordsIn = (s) => String(s).trim().replace(/[.!?]+$/, '').split(/\s+/).filter(Boolean);
const parts = (s) => low(s).split(/[^\p{L}\p{N}]+/u);
const passed = (w) => !tokensOf(w).length;
/** The words that name an act's thing, without those before its name that `find` would look for in it. */
function thingIn(rest) {
  let i = 0;
  while (i < rest.length - 1 && (LEADING.has(low(rest[i])) || passed(rest[i]))) i++;
  return (rest.slice(0, i).every(passed) ? rest : rest.slice(i)).join(' ');
}
/** What `row` is called: the words of its name and kind, and those `find` hit by another name of it, what it is or where
 *  it stands (its `why`); not its state (a door that is open), its acts' names or what is written of it. */
const calledBy = (row) => [...parts(row?.name), ...parts(row?.kind), ...(row?.why ?? []).filter((l) => /^(?:alias|is|in|use|with|on|holding):/.test(l)).flatMap((l) => parts(l.slice(l.indexOf(':') + 1)))];
/** Whether the words `said` are the whole name of `row` (a number after it aside). */
const isNamed = (row, said) => Boolean(row) && tokensOf(row.name).filter((w) => !/^\d+$/.test(w)).join(' ') === tokensOf(said).join(' ');
/** Every act's name here. */
const actsHere = ({ extra, kinds }) => new Set([...extra, ...Object.values(kinds).flatMap((k) => Object.keys(k?.forms ?? {}))]);

/**
 * soulsimulation#10850: the ways the words `t` may be an act and its thing, `{form, rest, short}`, in the order they are tried: the
 * act's words together, the most first ("put out | the fire", "add fuel | to the fire"); its words on both sides of the
 * thing ("put | the fire | out"); its words with `at` or `to` for the other of the two
 * ("wave | to Ada" for `wave_at`); its first word alone ("light | the fire", "sit down | on the bench"); and its words with
 * the small ones between them passed over (`short`: "close the vent" for `close_vent`). `acts`: every act's name.
 */
function readings(t, acts) {
  const n = t.length, most = Math.min(n, ACT_WORDS_MOST), out = [], act = (w) => snakeOf(low(w.join('_'))), one = /[-_]/.test(t[0] ?? '');
  const add = (form, rest, short) => { if (acts.has(form) && !(rest.length && rest.every((w) => WHICH.has(low(w))))) out.push({ form, rest, short }); };
  for (let k = most; k > (one ? 0 : 1); k--) add(act(t.slice(0, k)), t.slice(k));
  for (let k = Math.min(n - 1, most); k > 1; k--) for (let j = k - 1; j > 0; j--) if (!PARTICLES.has(low(t[j]))) add(act([...t.slice(0, j), ...t.slice(n - k + j)]), t.slice(j, n - k + j));
  // "wave to Ada" is `wave_at`, "bow at Ada" is `bow_to`
  for (let k = Math.min(n - 1, most); k > 0; k--) if (TOWARD.has(low(t[k]))) for (const to of ['at', 'to']) if (low(t[k]) !== to) add(`${act(t.slice(0, k))}_${to}`, t.slice(k + 1));
  // "take off the pot" is no `take`, but "sit down on the bench" is a sit, and so is "sit in the chair"
  const down = n > 2 && /^(?:sit|lie) down$/i.test(`${t[0]} ${t[1]}`);
  if (n > 1 && !one && (down || !out.some(({ form, rest }) => rest.length && form.split('_').slice(1).some((w) => PARTICLES.has(w) && !passed(w))))) add(act(t.slice(0, 1)), t.slice(down ? 2 : 1));
  const bare = (w) => w.filter((x) => !WHICH.has(x)).join('_'), short = new Map([...acts].filter((a) => a.includes('_')).map((a) => [bare(a.split('_')), a]));
  for (let k = most; k > 1; k--) if (!WHICH.has(low(t[k - 1]))) add(short.get(bare(act(t.slice(0, k)).split('_'))), t.slice(k), true);
  return out;
}

/** Whether the own body, or a thing here that is no Soul's body, offers act `form`. */
function offeredHere(form, { rows, kinds, me }) {
  const has = (r) => { const f = kinds[r?.entry ?? r?.kind]?.forms; return Boolean(f && Object.hasOwn(f, form) && askable(f[form])); };
  return has(me) || [...rows.values()].some((r) => r.soul === undefined && r.kind !== me?.kind && has(r));
}

/**
 * soulsimulation/soulsimulation#10337: a phrase that says an act (`take the blue cup`, `ride a bicycle`) as `<verb>:<the
 * rest>`, when something the rest names offers that act: it was read as a name, so the Soul walked to the cup and the
 * answer said done. soulsimulation#10850: an act of several words too, together or on both sides of its thing
 * (`readings`), and an act of the own body on the thing named (`pick up the cup`); a phrase that is an act and nothing
 * more is that act (`look around`). Null for a thing whose own name has the word in it (`dance floor`), unless a small
 * word after it says which thing is meant (`dance the dance floor`); and where nothing named offers it: `unmetAct`
 * says so. A reading that gives one thing goes before one that names several or fits in part ("sit by the fire" with one camp
 * fire and four hearths, which alone offer `sit_by`); only with none is the first of those given, to be refused. `together`: the
 * phrase begins with a command's word (`command`: `look`) or its words came apart (`list`); an act of one word is not read
 * there, but for a list whose second word joins it to its thing (`light the fire`, `sit by the fire`).
 */
export function phraseAct(words, ctx, { together = null } = {}) {
  const t = wordsIn(words), going = ['go', 'walk'].includes(low(t[0])), alone = !together || (together === 'list' && JOINING.has(low(t[1])));
  // for an act not of a body (`form`), a Soul called so counts for nothing: "light the fire" beside a player called Fire
  const some = (said, form = null) => (ctx.findOne?.(said, null)?.found ?? []).some((r) => r.id !== ctx.me?.id && isNamed(r, said) && !(form && r.soul !== undefined && !isOwn(form, ctx)));
  // all the words after the first are a thing's name: "take the wooden blank" is a `take` of it, no `take_blank` of a bench
  const after = t.slice(t.findIndex((w, i) => i > 0 && !WHICH.has(low(w))));
  let whole = null;
  const calledSo = () => (whole ??= [after[0], after.at(-1)].every((w) => !passed(w) && !PARTICLES.has(low(w))) && some(after.join(' ')));
  // "go to the living room" is the walk to what is called so, before the `go_to_room` of a house
  if (going && low(t[1]) === 'to' && (ctx.findOne?.(t.join(' '), null)?.found ?? []).some((r) => tokensOf(t.join(' ')).every((w) => calledBy(r).includes(w)))) return together ? `walk:${thingIn(t.slice(2))}` : null;
  // the act that takes up all the words; the first reading that names several or fits in part; one that gives a thing, of an act with `by` or `at`
  let all = null, part = null, one = null;
  for (const { form, rest, short } of readings(t, actsHere(ctx))) {
    if (form === 'walk' || (short && (part || one)) || (rest.length !== t.length - 1 && calledSo())) continue;
    if (!rest.length) {
      if (!offeredHere(form, ctx) || !(alone || form.includes('_'))) continue;
      if (!form.includes('_') || isOwn(form, ctx)) return form;
      all ??= form; continue; // "put out fire" is `put_out` of a fire here, before the `put_out_fire` of a locomotive
    }
    // the thing goes by those words, not its act's ("close the vent" finds what offers `close_vent`), and no other is called just that
    const said = thingIn(rest), found = offeringIt(said, form, ctx);
    const offers = found.some((r) => !r.why || r.why.some((l) => !l.startsWith('does:'))) && (found.some((r) => isNamed(r, said)) || !some(said, form));
    // "go to the pond" is a walk, though a body has an act of that name
    // (nor is "take a look" or "take a break" the hand's `take`)
    if (!offers && (going || !onAnyThing(form, ctx) || (form === 'take' && /^an?$/i.test(rest[0])) || (PARTICLES.has(low(rest[0])) && !passed(rest[0])) || !actsOnFound(form, said, ctx).length)) continue;
    const named = WHICH.has(low(rest[0])) || all ? [] : ctx.findOne?.(t.join(' '), null)?.found ?? [];
    if (named.some((r) => isNamed(r, t.join(' ')) || form.split('_').every((w) => parts(r.name).includes(w)))) break;
    if (!alone && !form.includes('_') && !(all && together === 'list')) break;
    const act = `${form}:${said}`, it = oneMatch(form, said, ctx)?.resolved;
    // `pick_up bass guitar play` is two acts: `play` is what the guitar is for, and no part of what it is called
    const last = low(rest.at(-1));
    if (together === 'list' && rest.length > 1 && it && isActWord(last, ctx) && !calledBy([...found, ...(ctx.findOne?.(said, null)?.found ?? [])].find((r) => r.id === it.id)).includes(last) && oneMatch(form, thingIn(rest.slice(0, -1)), ctx)?.resolved.id === it.id) continue;
    if (!it) { if (!all || !ctx.findOne?.(said, null)?.unmatched?.length) part ??= act; continue; }
    // "sit by the fire" beside a camp fire is no `sit_by` of the hearth in a far house: of the two acts, the one nearer
    if (one) { if (form === one.first && it.id !== one.it.id && it.metres < one.it.metres) return act; continue; }
    if (!/_(?:by|at)$/.test(form) || isNamed(ctx.rows.get(it.id), said)) return act;
    one = { act, it, first: form.slice(0, form.indexOf('_')) };
  }
  return one?.act ?? part ?? all;
}

/**
 * soulsimulation#10850: a phrase that says an act nothing it names offers (`douse the fire`, `turn off the television` of one
 * that is switched off): refused as that thing's missing act, with what it does offer and the walk to it. It is never read
 * as a walk there, which was answered done with the fire still lit. Null for a phrase that names a place or a thing. It says
 * an act when a small word after its first says which thing is meant (`douse the`), or when its first word begins an act's
 * name and is no part of what the thing found is called.
 */
export function unmetAct(words, ctx) {
  const t = wordsIn(words), first = snakeOf(low(t[0]));
  if (t.length < 2 || passed(first) || WHERE.has(first)) return null;
  const acts = actsHere(ctx), whole = ctx.findOne?.(t.join(' '), null)?.found ?? [], which = WHICH.has(low(t[1]));
  if (whole.some((r) => (which ? low(r.name).includes(`${first} ${low(t[1])}`) : calledBy(r).includes(first)))) return null;
  if (!which && ![...acts].some((a) => a === first || a.startsWith(`${first}_`))) return null;
  // the act said is one there is, with a thing after it or between its words, else the first word
  const known = readings(t, acts).filter((r) => r.rest.length);
  for (const { form, rest } of [...known, { form: first, rest: t.slice(1) }]) {
    const said = thingIn(rest), a = ctx.findOne?.(said, null), row = nearestOf(a) ?? a?.found?.[0] ?? a?.near?.find((r) => r.why?.some((l) => !l.startsWith('does:')));
    if (!row || !ctx.rows.get(row.id)) continue;
    // another Soul: an act of a body is that body's own, so it is done alone, or the Soul walks to them
    if (row.soul !== undefined) {
      const mine = known.map((r) => r.form).find((f) => isOwn(f, ctx) && !onAnyThing(f, ctx)), to = { act: `walk:${row.id}`, name: row.name };
      return helped('act-not-offered', `nothing was sent: ${mine ? `${mine} is done by your own body alone, not to ${nameSaid(row.name)}: send ${mine}, or` : `there is no act ${form} toward ${nameSaid(row.name)}:`} walk to them, ${to.act}`,
        mine ? [{ act: mine, name: 'your own body' }, to] : [to], 'bad_input');
    }
    // the thing nearest those words does offer the act: they are not all its name ("put out the fire please")
    const its = ctx.kinds[row.entry ?? row.kind]?.forms ?? {}, has = known.find((r) => Object.hasOwn(its, r.form));
    if (has) return helped('act-needs-an-id', `nothing was sent: ${nameSaid(row.name)} offers ${has.form}, and "${thingIn(has.rest)}" names it only in part: send ${has.form}:${row.id}`, [{ act: `${has.form}:${row.id}`, name: row.name }], 'intent.not-a-form-on-a-node');
    if (a.unmatched?.length || !a.found?.length) continue;
    const e = notOffered(form, row.id, ctx);
    e.message = `nothing was sent: ${e.message}`;
    e.choices = [...(e.choices ?? (e.try ? [{ act: e.try.act, name: e.try.name }] : [])), { act: `walk:${row.id}`, name: row.name }];
    return e;
  }
  return known.length ? needsAnId(known[0].form, thingIn(known[0].rest), ctx) : needsAnId('walk', t.join(' '), ctx);
}

/** The candidates in one line, nearest first as found: `walk:<id> (name, 91 m)`. */
const line = (acts) => acts.map((a) => `${a.act} (${nameSaid(a.name)}${typeof a.metres === 'number' ? `, ${metresText(a.metres, a.dir)}` : ''})`).join('; ');
const said = (acts, near = []) => (acts.length ? `: try ${acts[0].act} (${nameSaid(acts[0].name)})`
    : `: nothing in the copy goes by those words${near.length ? `; nearest names: ${near.map((n) => nameSaid(n, '', NAME_SHOWN)).join(', ')}` : ''}; look, or find it by other words`);

/**
 * `<verb>:<words>` where the words are not an id. The world refuses it as sent: a verb on no node. `ready` (souls#7288):
 * the things `resolve` gives for the words, when it gives any (`{id, name, metres}`), which the refusal names, each as
 * the act on its id, in one line; with none, the names nearest the words.
 */
export function needsAnId(verb, words, ctx, ready = []) {
  const form = snakeOf(verb), home = form === 'walk' && words ? ctx.homeOf?.(words) : null;
  if (home) return Object.assign(helped('act-needs-an-id', `nothing was sent: ${home.note}`, (home.rows ?? []).map((r) => ({ act: `${verb}:${r.id}`, name: r.name, ...(r.metres !== undefined ? { metres: r.metres } : {}) })), 'intent.not-a-form-on-a-node'), { named: true });
  const there = words ? namedThere(verb, words, ctx) : null;
  if (there?.wrong) return Object.assign(helped('act-needs-an-id', `nothing was sent: ${there.wrong}`, [], 'intent.not-a-form-on-a-node'), { named: true });
  if (there?.which) return there.which;
  if (there?.away) return notThere(verb, words, there.rows, there.too);
  if (there) return namedCannot(verb, words, there.rows, ctx);
  // soulsimulation/soulsimulation#11396: an id was said: it is that thing or none, and no other is named as the act to send
  if (saidId(words)) {
    const a = ctx.findOne?.(words, null), its = a?.found?.[0];
    if (a?.wrong_id) return helped('act-needs-an-id', `nothing was sent: ${a.wrong_id}`, [], 'intent.not-a-form-on-a-node');
    // a thing that has the act, but by more words than name it, is said below with the act on its id
    const can = its && (offeringIt(words, form, ctx).length || (onAnyThing(form, ctx) && canBeDone(form, its, ctx)));
    if (its && !can && ctx.rows.get(its.id) && verb !== 'walk') { const e = notOffered(form, its.id, ctx); e.message = `nothing was sent: ${e.message}`; return e; }
  }
  const named = words && !saidId(words) && form !== 'walk' ? namedInstead(verb, words, ctx.findOne?.(words, form)?.found?.[0], ctx) : [];
  if (named.length) return namedCannot(verb, words, named, ctx);
  const acts = !words ? [] : ready.length ? ready.slice(0, CHOICES_MOST).map((r) => ({ act: r.act ?? `${verb}:${r.id}`, name: r.name, metres: r.metres, ...(r.dir ? { dir: r.dir } : {}) })) : actsOnFound(verb, words, ctx);
  // the words find things, and none of them offers the act: what the first of them does offer, never the act on it
  const first = words && !saidId(words) && !acts.length && form !== 'walk' ? ctx.findOne?.(words, null)?.found?.find((r) => ID.test(String(r.id)) && r.id !== ctx.me?.id && r.soul === undefined && ctx.rows.get(r.id)) : null;
  if (first) { const e = notOffered(form, first.id, ctx); e.message = `nothing was sent: ${e.message}`; return e; }
  const near = words && !acts.length ? nearNames(words, ctx) : [];
  const after = words ? `not the words "${words}"` : 'and none came after it';
  if (acts.length === 1 && acts[0].gives) return helped('act-needs-an-id', `nothing was sent: ${nameSaid(acts[0].name)} offers no ${form}; it gives ${nameSaid(acts[0].gives)}: try ${acts[0].act}`, acts, 'intent.not-a-form-on-a-node');
  // several: the candidates in one line, the act on each id, short enough to be read whole (`answerOf` keeps 300)
  if (acts.length > 1) return helped('act-needs-an-id', `${verb}:${words} names ${acts.length} things, so nothing was sent; send one: ${line(acts)}`, acts, 'intent.not-a-form-on-a-node');
  return helped('act-needs-an-id', `${verb}:${words} is not an act: ${verb} takes an id after the colon, ${after}${said(acts, near)}${!acts.length && words && form !== 'walk' ? askGod(`${verb} ${words}`) : ''}`, acts, 'intent.not-a-form-on-a-node');
}

/** What a thing called `name` does offer, where it offers no `form`: every act of it by its word. */
const offersNo = (name, form, own) => `${nameSaid(name)} offers no ${form} (it offers walk${own.map((o) => `, ${o.name}`).join('')})`;
/** For a Soul with no body in the world: how to come in, since the act may be its body's own. */
const awaySays = (ctx) => (ctx.away ? `. An act of your Soul's own body needs it in the world. ${ctx.away.say}` : '');

/** The refusal where the things `words` name are not known to be where they say: where each is, and the act on its id; `too`, what else the place gives. */
function notThere(verb, words, rows, too = '') {
  const can = rows.filter((r) => r.can), [first] = can.length ? can : rows, at = (r) => [r.in && `in ${nameSaid(r.in)}`, typeof r.metres === 'number' && metresText(r.metres, r.dir)].filter(Boolean).join(', ');
  const acts = can.slice(0, CHOICES_MOST).map((r) => ({ act: `${verb}:${r.id}`, name: r.name, ...(r.metres !== undefined ? { metres: r.metres, ...(r.dir ? { dir: r.dir } : {}) } : {}) }));
  const e = helped('act-needs-an-id', `nothing was sent: no "${words}" is known here; ${nameSaid(first.name)} is somewhere else${at(first) ? ` (${at(first)})` : ''}${acts.length ? `: if you mean that, ${acts[0].act}` : ''}${too}`, acts, 'intent.not-a-form-on-a-node');
  return Object.assign(e, { named: true });
}

/** The refusal where `words` name things (`namedInstead`) and `verb` can be done to none of them, or to several: it speaks
 *  of these, and beside them only of what stands in the one named or has all the words in its own name ("sink tap" for
 *  "sink"), said to be another thing. */
function namedCannot(verb, words, named, ctx) {
  const can = named.filter((r) => r.can).slice(0, CHOICES_MOST).map((r) => ({ act: `${verb}:${r.id}`, name: r.name, metres: r.metres, dir: r.dir }));
  if (can.length) return Object.assign(helped('act-needs-an-id', `${verb}:${words} names ${can.length} things, so nothing was sent; send one: ${line(can)}`, can, 'intent.not-a-form-on-a-node'), { named: true });
  const [{ id, name }] = named, row = ctx.rows.get(id), entry = ctx.kinds[row?.entry ?? row?.kind], ridden = ridersAct(snakeOf(verb), id, ctx);
  if (ridden) return Object.assign(ridden, { message: `nothing was sent: ${ridden.message}`, named: true });
  const own = offersOf(id, entry, { unreached: unreachedForms(ctx.unreached, id) }).filter((o) => o.name !== 'walk' && !o.act.startsWith('carrier:'));
  const its = tokensOf(words), other = offeringIt(words, snakeOf(verb), ctx).find((r) => r.soul === undefined && (ctx.rows.get(r.id)?.parent === id || its.every((w) => hit(w, tokensOf(r.name)))));
  const also = other ? [{ act: `${verb}:${other.id}`, name: other.name }] : [];
  const acts = [...own.slice(0, CHOICES_MOST - 1 - also.length).map((o) => ({ act: o.act, name })), { act: `walk:${id}`, name }, ...also];
  const e = helped('act-not-offered', `nothing was sent: ${offersNo(name, snakeOf(verb), own)}${other ? `; ${also[0].act} is another thing, ${nameSaid(other.name)}` : ''}${awaySays(ctx)}`, acts, 'bad_input');
  delete e.try; e.choices = acts; e.named = true;
  return e;
}

/** The names `find` gives as nearest to words that name nothing in the copy (its `near`), at most CHOICES_MOST. */
function nearNames(words, { findOne }) {
  try { return [...new Set((findOne?.(words, null)?.near ?? []).map((r) => r.name).filter(Boolean))].slice(0, CHOICES_MOST); } catch { return []; }
}

/** What to do with a wish no act here serves: its world was made by somebody, who can be asked (`help creator`). */
const askGod = (wish) => `; what no act does, ask the world's god for: pray "${String(wish).replace(/["`\\]/g, '').slice(0, 60)}"`;

/**
 * souls#7288: `<verb>:<words>` where the verb is no act here (`music:bandstand`, `fly:windmill`) and the words name a
 * thing in the copy: refused as that thing's missing act (`notOffered`), naming what it does offer. Null when the words
 * name nothing here (the act goes to the world as it is).
 */
export function noSuchAct(verb, words, ctx) {
  const a = ctx.findOne?.(words, null), row = nearestOf(a) ?? a?.found?.[0];
  if (a?.wrong_id) return helped('act-needs-an-id', `nothing was sent: ${a.wrong_id}`, [], 'intent.not-a-form-on-a-node');
  // `act join:<name>` is run as the `join` command (`joinOfAct`): of two things that go by the name none is taken, each is named with its id
  if (/^(join|leave)$/.test(verb) && a?.tied > 1) {
    const acts = a.found.slice(0, Math.min(a.tied, CHOICES_MOST)).filter((r) => ID.test(String(r.id))).map((r) => ({ command: `${verb} ${r.id}`, name: r.name, ...(typeof r.metres === 'number' ? { metres: r.metres } : {}) }));
    const e = helped('act-needs-an-id', `${verb}:${words} names ${a.tied} things, so nothing was sent; send one: ${line(acts.map((x) => ({ ...x, act: x.command })))}`, acts, 'intent.not-a-form-on-a-node');
    delete e.try; return e;
  }
  const none = `no act here is called ${nameSaid(verb)}`, wish = askGod(`${verb} ${words}`);
  // words with a space never go to the world: said here what is missing, not that an act is one word
  if (!row || !ID.test(String(row.id)) || row.id === ctx.me?.id || !ctx.rows.get(row.id)) return /\s/.test(words) && !a?.found?.length ? helped('act-not-offered', `nothing was sent: ${none}, and nothing is called ${nameSaid(words)}${wish}`, [], 'bad_input') : null;
  // several things go by the words, and none is it: the nearest of them (a stove of "eden-house-2") is no "that house"
  if (a?.tied > 1 && !wholeOf(words, a.found).length) return helped('act-not-offered', `nothing was sent: ${none}; ${a.tied} things here go by ${nameSaid(words)}${wish}`, [], 'bad_input');
  const e = notOffered(String(verb).replace(/-/g, '_'), row.id, ctx);
  if (e?.message) e.message += wish;
  return e;
}

/** A bare act word and then a thing (`walk pond`, `sit <id>`): `<verb>:<id>` is one word. Null when `rest` (the words
 *  after it) names no thing. */
export function missingColon(verb, rest, ctx) {
  const words = [];
  for (const w of rest) { if (w.includes(':') || w.includes('=') || isActWord(w, ctx)) break; words.push(w); }
  if (!words.length) return null;
  const one = `${verb}:<id>`;
  if (words.length === 1 && ID.test(words[0])) {
    const acts = [{ act: `${verb}:${words[0]}`, name: ctx.rows.get(words[0])?.name ?? words[0] }];
    return helped('act-missing-colon', `${verb} and its thing are one word, ${one}${said(acts)}`, acts);
  }
  const acts = actsOnFound(verb, words.join(' '), ctx);
  return helped('act-missing-colon', `${verb} and its thing are one word, ${one}, with an id, not "${words.join(' ')}"${said(acts)}`, acts);
}

/** Whether what `row` is goes on a course: a boat, a balloon, a train. */
const goes = (row, entry) => Boolean(row?.moving || entry?.vehicle || entry?.ride);
/** soulsimulation/soulsimulation#12049: `stop`, `steer` or `land` of a thing that goes: its own act for whoever rides in it (`carrier:stop:<id>`), and the act
 *  that takes a seat in it first for one who does not. Null for any other act, or where nobody aboard has it (a train on its line). */
function ridersAct(form, id, ctx) {
  const row = ctx.rows.get(id), entry = ctx.kinds[row?.entry ?? row?.kind], name = row?.name ?? id;
  if (!CARRIER_VERBS.includes(form) || !goes(row, entry)) return null;
  const all = offersOf(id, entry, { moving: true, unreached: unreachedForms(ctx.unreached, id) }), its = all.find((o) => o.name === form && o.act.startsWith('carrier:'));
  if (!its) return null;
  const board = ctx.me?.parent === id ? null : all.find((o) => (entry?.forms?.[o.form]?.effects ?? []).some((x) => x?.change === 'reparent' && x.what === 'actor')) ?? all.find((o) => o.name === 'sit');
  const act = its.usage.replace(/^act /, ''), acts = [...(board ? [{ act: board.act, name }] : []), { act, name }];
  return helped('act-not-offered', `to ${form} ${nameSaid(name)} is for whoever rides in it${row.moving ? '' : ', once it goes'}: ${act}${board ? `; to get in first, ${board.act}` : ''}`, acts, 'bad_input');
}

/** `<form>:<id>` whose thing offers no such form: the thing's own acts near it (souls#8884, `nearActs`: a lamp's
 *  `turn_off` for `switch_off`), then the nearest things that do offer it. With neither there is no "try": the thing's
 *  other offers are named as what it offers, never as the act that was meant (soulsimulation#9749); and a Soul with no
 *  body in the world (`ctx.away`) is told how to come in, since the act may be its body's own. A `join` or
 *  `leave` of a thing with roles (souls#7325: what `to_join` lists, from the same roles, `rolesOf`) is the `join` or
 *  `leave` command, as `to_join` gives it: its `try`, each role's own command among its choices. So is one of an open
 *  activity, and of a thing Souls build together (a rack bay: `buildOf`), whose `join` joins its build or begins it. */
export function notOffered(form, id, ctx) {
  const row = ctx.rows.get(id), name = row?.name ?? id, entry = ctx.kinds[row?.entry ?? row?.kind];
  const roles = rolesOf(entry), asked = form === 'join' || form === 'leave';
  if (asked && (roles.length || row?.members || buildOf(row, { kinds: ctx.kinds, entryOf: (r) => ctx.kinds[r.entry ?? r.kind] }))) {
    const cmds = form === 'leave' ? [`leave ${id}`] : [`join ${id}`, ...roles.map((r) => `join ${id} ${r.role}`)];
    const acts = cmds.slice(0, CHOICES_MOST).map((command) => ({ command, name }));
    return Object.assign(new Error(`${form}:${id} is not an act: ${nameSaid(name)} is ${form === 'join' ? 'joined' : 'left'} by the ${form} command, not \`act\`: try \`${cmds[0]}\``), {
      code: 'act-not-offered', reason: 'bad_input', try: { command: cmds[0], name }, ...(acts.length > 1 ? { choices: acts } : {}) });
  }
  const own = offersOf(id, entry, { unreached: unreachedForms(ctx.unreached, id) }).filter((o) => o.name !== 'walk' && !o.act.startsWith('carrier:'));
  const ridden = ridersAct(form, id, ctx);
  if (ridden) return ridden;
  // to stop a train is not to stop a piano: of a thing that goes, no other thing is meant
  const elsewhere = CARRIER_VERBS.includes(form) && goes(row, entry) ? [] : actsOnFound(form, '', ctx, true).filter((a) => !a.act.endsWith(`:${id}`));
  const near = nearActs(own, form, entry, ctx.kinds), offers = offersNo(name, form, own);
  const mine = (o) => ({ act: o.act, name });
  const acts = [...near.map(mine), ...elsewhere, ...own.filter((o) => !near.includes(o)).map(mine)].slice(0, CHOICES_MOST);
  if (!near.length && !elsewhere.length) {
    const e = helped('act-not-offered', `${offers}${awaySays(ctx)}`, acts, 'bad_input');
    delete e.try; return e;
  }
  // whose each act is: another thing's is said to be, since two things may go by one name
  const other = elsewhere[0] && `${elsewhere[0].act} (another thing, ${nameSaid(elsewhere[0].name)})`;
  const tries = !other ? said(acts) : near.length ? `${said(acts)}; or ${other}` : `: try ${other}`;
  return helped('act-not-offered', `${offers}${tries}`, acts, 'bad_input');
}
