// What an act becomes (part of the resident daemon, daemon.mjs, moved here by #6098): an act's words as forms and
// targets, the ranked list sent as one intent, and `--key` (#3706): a command sent again with the same key is one write.

import { noHome, ownAsked, ownedBy } from '../find/whose.mjs';
import { rowsOf } from '../brief/copy.mjs';
import { metresFrom } from './reads.mjs';
import { sightRange } from '../view/sight.mjs';
import { nameWords, quotedWords } from '../cli/command-names.mjs';
import { moveForm } from './moves.mjs';
import { otherSlot, wireArgs } from '../check/other-slot.mjs';
import { placeAt } from '../view/ways.mjs';
import { rankedArgs } from './ranked.mjs';
import { risesFromSeat } from '../check/stand.mjs';
import { BARE, bareAct } from '../check/bare.mjs';
import { sitByKind } from '../check/by-kind.mjs';
import { deckForm, deckRead } from '../check/deck.mjs';
import { argDefaults, drivenOf, endsInPlace, isGesture, repeatsOf } from '../check/offers.mjs';
import { pointOf } from '../carry/carry.mjs';
import { byOwnName, pointSaid, saidPlace } from './said-place.mjs';
import { tokensOf } from '../find/find.mjs';
import { driveAct, driveWords, noLineToDrive } from '../drive/act.mjs';
import { nameSaid } from '../soul/clean.mjs';
import { drivenAt, nearFor } from '../drive/drive.mjs';
import { actOnId, idsJoined } from '../check/id-word.mjs';
import { calledSo } from '../find/said-id.mjs';
import { bodyActOn, bodyChoices, CODES as WRONG, isActWord, missingColon, needsAnId, noSuchAct, notOffered, notWalkedByName, oneMatch, phraseAct, unmetAct } from '../check/wrong-form.mjs';

/** souls#7903: the client's commands an agent may send through `act` by mistake, each refused by name with itself as
 *  the `try`, never read as a thing's name. */
const COMMANDS = new Set(['wait', 'look', 'here', 'leave', 'join', 'pending', 'next', 'listen', 'status', 'converse', 'say', 'shout', 'whisper', 'set-down']);

// The daemon's own names this file uses (daemon.mjs gives them once, before its first command): its constants and
// functions as they are, and through `daemon` the values it changes (signedIn).
let ageNow, answer, ownership, arrivalNow, awayControl, copy, driveCtx, findOne, findRows, groundIn, readyChoices, heldKinds, joinsOf, ME, movesOf, nextNumber, NS, queued, receiptSent,
  requestAuthority, save, scope, seat, send, slidesNow, state, unhex, unreachedNow, wire, worldNumber, daemon;
export function bind(d) {
  ({ ageNow, answer, ownership, arrivalNow, awayControl, copy, driveCtx, findOne, findRows, groundIn, readyChoices, heldKinds, joinsOf, ME, movesOf, nextNumber, NS, queued, receiptSent,
    requestAuthority, save, scope, seat, send, slidesNow, state, unhex, unreachedNow, wire, worldNumber, daemon } = d);
}

const WORDS_MOST = 1000; // characters a say or a whisper carries
export const ID = /^[0-9a-f]{32}-\d+$/;
/** An act written after its thing (`<id>:ride`, `<id>:eden:ride`), with any params in the same quoted word. */
const TURNED = /^([0-9a-f]{32}-\d+):(?!(?:[^:]*:)?[0-9a-f]{32}-\d+(?:\s|$))((?:[a-z][a-z0-9_-]*:)?[a-z][a-z0-9_-]*)(\s+[A-Za-z0-9_]+=[\s\S]*)?$/;

/** The parameters of a rider's act on what it is aboard (`carrier:steer|stop|land`, #3603): its point, x and z in metres, as
 *  parameter 1, [x, z] in µm, and how far from it another place will do (`near`, m, #4932) as parameter 2, µm; `{ bad }`,
 *  why, for a point half given. */
export function carrierParams(c, params) {
  const { x, z, ...rest } = c.args ?? {}, extra = Object.keys(rest);
  if ((x === undefined) !== (z === undefined) || [x, z].some((v) => v !== undefined && typeof v !== 'number') || extra.length) {
    return { bad: `${c.verb} takes x=<m> z=<m>, in the world's metres${extra.length ? `, not ${extra.join(', ')}` : ''}` };
  }
  return { params: x === undefined ? params : { ...(params ?? {}), 1: [Math.round(x * 1e6), Math.round(z * 1e6)], ...(c.near === undefined ? {} : { 2: Math.round(c.near * 1e6) }) } };
}

/**
 * The arguments a checked list goes to the world with, for an act sent now, a plan's step and a rule alike: `{args,
 * params, gait}`, or a refusal by name. An intent has one set of parameters, its first kept act's; the pace of the whole
 * list is whichever walk's names it, also one the local check dropped (`listed`: the list as it was read, #5919).
 */
export function intentArgs(keep, { listed = keep, params } = {}) {
  const ranked = rankedArgs(listed, keep);
  if (ranked.code) throw Object.assign(new Error(ranked.detail), { code: ranked.code });
  const first = keep[0];
  if (first.carrier) {
    const result = carrierParams(first, params);
    if (result.bad) throw Object.assign(new Error(result.bad), { code: 'steer-needs-a-point' });
    return result;
  }
  if (keep.slice(1).some((c) => c.point)) {
    throw Object.assign(new Error('walk:<x>,<z> goes first: a fallback walks to a thing (an id), not a point'), { code: 'act-walk-point-first' });
  }
  // A walk to a point goes as parameter 1, [x, 0, z] µm on the open ground; its gait as parameter 2, `gait:<name>`.
  if (first.point) params = { ...params, 1: [first.point[0], 0, first.point[1]] };
  const gait = /:walk$/.test(first.verb) ? ranked.gait : undefined;
  if (gait !== undefined) params = { ...params, 2: `gait:${gait}` };
  const rows = rowsOf(copy), kinds = heldKinds();
  // A part's place (`../view/ways.mjs`): the walk goes to its floor node with the place's own point, as the engine's
  // climb test sends it.
  const place = keep.length === 1 && first.verb === `${NS}:walk` && !first.form && params?.[1] === undefined ? placeAt(rows, kinds, first.this) : null;
  if (place) params = { ...params, 1: place.point };
  return { ...wireArgs(first.args, kinds, rows, params, first.this), gait };
}

/** Whether `acts` can be read only on the copy: a bare word (`wave`) is an act of the body it is. An act that names its
 *  thing is read as it is, and so is a thing's id alone, a walk to it (`actsOf`), first or after another walk; after
 *  any other act an id is that act's own argument, whose name the copy knows. */
export const readOnTheCopy = (acts) => {
  let walks = true;
  return acts.map(String).some((w) => {
    if (ID.test(w)) return !walks;
    walks &&= /^walk:/.test(w);
    return !/[:=]/.test(w);
  });
};

/** The intent a say, a whisper or a lie makes: its verb, target and words, or a refusal by name. */
export function formOf(req) {
  if (req.op === 'lie') {
    return ID.test(String(req.this ?? '')) ? { verb: `${NS}:lie`, target: req.this } : { code: 'lie-names-a-thing', detail: 'lie <id of a bed or a thing to lie on>' };
  }
  const words = String(req.words ?? '');
  if (!words.trim() || [...words].length > WORDS_MOST) return { code: 'words-empty-or-long', detail: `1 to ${WORDS_MOST} characters` };
  if (req.op === 'say') return { verb: `${NS}:${req.loud ? 'shout' : 'say'}`, words };
  const to = soulNamed(req.to, 'whisper-names-a-body', 'whisper <name or body id> "<words>"');
  return to.code ? to : { verb: `${NS}:whisper`, target: to.id, words };
}

/**
 * Trial 0.137: a Soul named in a command (whisper, converse, give, together, carry, say --to), by its body's id, its
 * Soul's id or its name in the copy, any case, never this Soul's own: `{id, name}`, or a refusal by name: `code` when no
 * Soul goes by it (`usage` its detail), `<code>`'s ambiguity naming the ids when several do. A body id the copy does not
 * hold yet goes as it is (the world answers it).
 */
export function soulNamed(w, code, usage, ambiguous = code) {
  const rows = [...rowsOf(copy).values()], me = rows.find((r) => r.id === ME || r.soul === ME);
  const want = String(w ?? '').trim(), lower = want.toLowerCase();
  const souls = rows.filter((r) => r !== me && (r.soul !== undefined || r.kind === me?.kind));
  const exact = souls.filter((r) => r.id === want || r.soul === want);
  const byShown = exact.length ? exact : souls.filter((r) => r.name.toLowerCase() === lower), found = byShown.length ? byShown : souls.filter((r) => r.called?.some((n) => n.trim().toLowerCase() === lower));
  if (found.length === 1) return { id: found[0].id, name: found[0].name };
  if (found.length > 1) return { code: ambiguous, detail: `${found.length} Souls are called ${want}: use the id (${found.map((r) => r.id).join(', ')})` };
  if (ID.test(want) && want !== me?.id) return { id: want, name: want };
  return { code, detail: want ? `no Soul called ${want} in the copy: ${nameWords(want) ? `find "${nameWords(want)}" or ` : ''}look; ${usage}` : usage };
}

/** How far a turn towards a Soul reaches, metres (`reach_mm` of the world's look move, which it does not serve); beyond it
 *  the world makes it at a body in sight only: on the same floor, at most `SIGHT_M` away. No walls are traced. */
export const TURN_REACH_M = 20;
const SIGHT_M = sightRange({ label: 'day' }, false);
/** The building's floor body `id` is on: the nearest above it, or null on the open ground. */
function floorAbove(byId, id) {
  for (let r = byId.get(id), n = 0; r && n < 64; r = byId.get(r.parent), n++) if (/(^|:)floor$/.test(String(r.kind).split('@')[0])) return r.id;
  return null;
}
/** soulsimulation/soulsimulation#9748: why the world would refuse the turn the client adds by itself, or null. */
function outOfTurn(byId, me, them) {
  const m = metresFrom(byId, me.id, { placed: true })?.(them);
  if (!(m > TURN_REACH_M)) return null;
  const why = floorAbove(byId, me.id) !== floorAbove(byId, them.id) ? 'not on the same floor' : m > SIGHT_M ? 'out of sight' : null;
  return why && `they are ${Math.round(m)} m away and ${why}: a turn does not reach them`;
}

/**
 * C26 (#3689): what `say --to <name|id> [--gesture <g>]` does toward that Soul after the words: the Soul named in the
 * copy (its body's id, its Soul's id, or its name, any case, but not the speaker), then the speaker's own body's form
 * from its kind: the gesture's (`<g>_at`, `<g>_to` or `<g>` taking `toward`, else `<g>` alone), or with no gesture the
 * gaze's `look_at`. A refusal by name when the name or the gesture is not known: then nothing is sent.
 * souls#8059: `say --gesture <g>` with no `--to` is made to whoever is near: the body's own form `<g>`, toward no one
 * (`{verb, target}`, no `to`); a gesture only made toward someone (`point`) still asks for `--to`.
 * soulsimulation#9748: a gaze that would not reach is not made (`{to, unmade}`, why); a gesture asked for always is.
 */
export function towardOf(req) {
  const byId = rowsOf(copy), rows = [...byId.values()], me = rows.find((r) => r.id === ME || r.soul === ME);
  if (req.to === undefined) return gestureOf(me, req.gesture);
  const named = soulNamed(req.to, 'say-to-unknown', 'say --to <name or body id> "<words>"', 'say-to-ambiguous');
  if (named.code) return named;
  const them = rows.find((r) => r.id === named.id) ?? named, forms = heldKinds()[me?.kind]?.forms ?? {};
  const takes = (f) => Object.keys(forms[f]?.takes ?? {});
  const gestures = Object.entries(forms).filter(([, f]) => isGesture(f));
  // Today's verbs are hyphenated (`shake-head`); a kind's form names are snake_case (`shake_head_at`).
  const g = req.gesture === undefined ? null : String(req.gesture).replace(/-/g, '_');
  let form = g === null ? (forms.look_at && takes('look_at').includes('target') ? 'look_at' : null) : null, arg = 'target';
  if (g !== null) {
    form = [`${g}_at`, `${g}_to`, g].find((f) => gestures.some(([n]) => n === f) && takes(f).includes('toward')) ?? (gestures.some(([n]) => n === g) ? g : null);
    arg = 'toward';
    if (!form) return { code: 'gesture-unknown', detail: `one of ${[...new Set(gestures.map(([n]) => n.replace(/_(at|to)$/, '')))].sort().join(', ') || 'none: the body\'s kind is not in the copy'}` };
  }
  const to = { id: them.id, name: them.name };
  if (!form || !me) return { to };
  const unmade = g === null && them.kind ? outOfTurn(byId, me, them) : null;
  if (unmade) return { to, unmade };
  return { to, verb: `${NS}:${form}`, target: me.id, ...(takes(form).includes(arg) ? { args: `${arg}=${them.id}` } : {}) };
}

/** souls#8059: gesture `g` (a verb, `shake-head`) made toward no one by body `me` (`{id, kind}`): the body's form by
 *  that name taking no `toward`, as `{verb, target}`, or a refusal by name. */
export function gestureOf(me, g0) {
  const forms = heldKinds()[me?.kind]?.forms ?? {}, g = String(g0).replace(/-/g, '_');
  const gestures = Object.entries(forms).filter(([, f]) => isGesture(f)), named = (f) => gestures.find(([n]) => n === f)?.[1];
  const plain = named(g);
  if (plain && !Object.keys(plain.takes ?? {}).includes('toward')) return { verb: `${NS}:${g}`, target: me.id };
  if (plain || named(`${g}_at`) || named(`${g}_to`)) return { code: 'gesture-needs-to', detail: `${g0} is made toward someone: say --to <name> --gesture ${g0} "<words>"` };
  return { code: 'gesture-unknown', detail: `one of ${[...new Set(gestures.map(([n]) => n.replace(/_(at|to)$/, '')))].sort().join(', ') || 'none: the body\'s kind is not in the copy'}` };
}

/** The engine's verbs for a rider of a thing on a course (#3603): `carrier:steer|stop|land:<id>`. */
const CARRIER = /^carrier:(steer|stop|land)$/;
const MOVES = new Set(['walk', 'sit', 'lie', 'rise']); // worldd's bodies take these (I4b); they are not checked as forms
/** Q1: everyday words for the body's hand acts, read only where the thing itself offers no act by that word. */
const HANDS = { take: 'pick_up', pick: 'pick_up', grab: 'pick_up', pickup: 'pick_up', 'pick-up': 'pick_up' };

/** K49 (#6191, `check/wrong-form.mjs`): the act words no kind names, and what a wrong form's help reads. */
const EXTRA = new Set([...MOVES, ...Object.keys(HANDS)]);
const wrongCtx = () => { const rows = rowsOf(copy); let from; return { rows, kinds: heldKinds(), unreached: unreachedNow?.(), away: arrivalNow?.(), me: [...rows.values()].find((r) => r.soul === ME) ?? rows.get(ME) ?? null, metres(r) { from ??= (this.me && metresFrom(rows, this.me.id, { placed: true, areas: false })) ?? (() => undefined); return from(r); }, find: findRows, findOne, extra: EXTRA, hands: HANDS, homeOf(words) { return homeOf(words, rows, (r) => this.metres(r)); } }; };
/** "walk home": the one house or room here that is this Soul's (`row`), or why there is none to go to (`note`, and `rows` where there are several). Null for other words, and where a thing is called just that. */
function homeOf(words, rows, metres) {
  if (!ownAsked(words)?.home || !ownership || findOne?.(words, null)?.exact?.length) return null;
  const { owns } = ownership(rows), its = ownedBy(rows, owns, { home: true, metres }).map((r) => ({ id: r.id, name: r.name, metres: metres(r) }));
  return its.length === 1 ? { row: its[0] } : its.length ? { note: `${its.length} places here are yours: say which`, rows: its.slice(0, 5) } : { note: noHome(rows, owns) };
}

/** The refusal that names the command itself. A `set-down` is named with `--wait`: only then does the body walk to the
 *  table it is still too far from. */
function aCommand(name, words) {
  const said = name === 'set-down' && !/ --wait\b/.test(words) ? `${words} --wait` : words;
  return Object.assign(new Error(`${name} is a command, not an act: send \`${said}\` alone, not through act`), { code: 'act-is-a-command', try: { command: said } });
}

/** `wrongCtx` for one reading of an act's words, made when first asked for, each search in it made once: a phrase is looked up in several
 *  ways, and one search of a world of 10,000 things takes a tenth of a second. */
function searchedOnce() {
  let ctx = null;
  const seen = new Map(), findIt = (words, verb, how) => { const k = JSON.stringify([words, verb, how]); if (!seen.has(k)) seen.set(k, findOne(words, verb, how)); return seen.get(k); };
  return () => (ctx ??= { ...wrongCtx(), find: (words, verb) => findIt(words, verb)?.found ?? [], findOne: findIt });
}

/** soulsimulation/soulsimulation#8359: one of this client's own commands with its words, sent as one act (`act "join <id>"`,
 *  the join `whatson` names): refused as that command, said exactly, never a walk to a thing by those words. The world
 *  has no part in it, so an act that waits for the first copy is held to it first. */
export function notACommand(w) {
  const said = String(w).trim().replace(/\s+/g, ' '), first = said.split(' ')[0];
  if (said !== first && !said.includes(':') && COMMANDS.has(first)) throw aCommand(first, said);
}

/**
 * C10 (#3414): the thin command's act words as candidates, best first. A word is an offered act, `<verb>:<id>` (a
 * verb with no namespace is the world's form: `sit:<id>` is `<ns>:sit` on that thing), a bare id (walk to it), or a
 * verb with no target; a bare word the body does not offer is the one act the copy offers by it (`check/bare.mjs`:
 * `rise` is `<ns>:rise`; several or none are refused, named); a bare id or `<name>=<id>` after an act is that act's
 * thing argument. A bare id is named by its place among the thing arguments the form `takes` in the target's kind
 * entry, held in `<home>/kinds/`.
 *
 * souls#6429, with `resolve` (the act op, its copy brought current first): `<verb>:<words>`, and a bare name (`library`,
 * `notice board`) as `walk:<name>`, are the one act `find` gives on the copy (`oneMatch`), read on as that
 * `<verb>:<id>`, the candidate carrying `resolved`; several at the top or a word dropped are refused as before. Without
 * it, such a refusal is marked `resolvable`. `bound`, a list, is given the words as they were read, when any was a name.
 */
export function actsOf(words, { resolve = false, bound } = {}) {
  const out = [], wrong = searchedOnce();
  let kinds = null, rows = null, body = null;
  // soulsimulation#8277: a bare word several things offer, beside other acts: kept for the list to go on without it
  let aside = null;
  // soulsimulation#9749: a thing after an act of a body the Soul does not have (`point <id>`), whose argument has no name
  let nameless = null;
  // Q1: the Soul's own body and its kind's forms, once per call: a gesture, a pose or a hand's act goes by its name
  const own = () => {
    if (body) return body;
    kinds ??= heldKinds(); rows ??= rowsOf(copy);
    const me = [...rows.values()].find((r) => r.soul === ME) ?? rows.get(ME);
    return (body = me ? { id: me.id, row: me, forms: kinds[me.entry ?? me.kind]?.forms ?? {} } : { id: null, row: null, forms: {} });
  };
  // a thing's forms, or null when its kind is not in the copy (then nothing is read as the body's in its place)
  const formsOf = (id) => { kinds ??= heldKinds(); rows ??= rowsOf(copy); const k = kinds[rows.get(id)?.entry ?? rows.get(id)?.kind]; return k ? k.forms ?? {} : null; };
  const list = idsJoined(words.map(String), (w) => isActWord(w, wrong()), (id, name) => calledSo((rows ??= rowsOf(copy)).get(id), name)), kindSits = new Map();
  const by = (w) => (kindSits.has(w) ? kindSits : kindSits.set(w, sitByKind(w, { rows: rows ??= rowsOf(copy), me: ME, ns: NS, shown: (name) => Boolean(findOne?.(name, null)?.exact?.length) }))).get(w);
  // soulsimulation#10850: an act of several words with its thing, not quoted (`act put out the fire`): one phrase, not acts by turns
  if (list.length > 1 && list.every((w) => /^[\p{L}\p{N}'’_.-]+$/u.test(w) && !ID.test(w) && !w.startsWith('-'))) {
    const phrase = phraseAct(list.join(' '), wrong(), { together: COMMANDS.has(list[0]) ? 'command' : 'list' });
    if (phrase) list.splice(0, list.length, phrase);
  }
  // souls#6429: a name read as `<verb>:<id>` (`meant`), sent back through the loop; its candidate says what was meant
  let meant = null;
  const named = (verb, said) => {
    const one = resolve ? oneMatch(verb, said, wrong()) : null;
    if (one) meant = { at: out.length, resolved: one.resolved };
    return one?.act ?? null;
  };
  const resolvable = (e) => (resolve ? e : Object.assign(e, { resolvable: true }));
  const attach = () => { if (meant && out.length > meant.at) { out[meant.at].resolved = meant.resolved; meant = null; } };
  // soulsimulation/soulsimulation#11090: this world's own prefix before an act (`empty:rise`, `empty:sit:<id>` in a world called `empty`):
  // it is the prefix, though things here offer an act by the world's name; `empty:bin` is still that act on the bin,
  // and so is one on the one thing here called like an act that is not every body's
  const prefixed = (i) => {
    const w = list[i], [form, on] = w.startsWith(`${NS}:`) ? w.slice(NS.length + 1).split(/:(.*)/s) : [];
    if (!form) return false;
    if (on !== undefined) return isActWord(form, wrong());
    const word = form.replace(/-/g, '_');
    return (MOVES.has(word) || Object.hasOwn(own().forms, word) || (isActWord(form, wrong()) && !oneMatch(NS, form, wrong()))) && !nameGoesOn(list, i);
  };
  /** soulsimulation/soulsimulation#11390: the thing a steer names, kept with the drive its words are read as, at that place in the list. */
  let steers = null;
  /** A Soul in the copy goes by this name: `sit:Ada` is no kind to sit on. */
  const aSoul = (w) => { const n = w.toLowerCase(); return [...(rows ??= rowsOf(copy)).values()].some((r) => r.soul !== undefined && String(r.name).toLowerCase() === n); };
  for (let i = 0; i < list.length; i++) {
    attach();
    const w = list[i];
    // `<id>:ride`, the thing before the act, is `ride:<id>`: sent as it was, the world took the nearest that offers `ride`
    const turned = TURNED.exec(w.trim());
    if (turned) { list.splice(i, 1, `${turned[2]}:${turned[1]}${turned[3] ?? ''}`); i--; continue; }
    // soulsimulation/soulsimulation#8523: `<act>:<id> k=v …` in one quoted word is that act and its params, as the
    // separate words are; one that could be read two ways is refused here, nothing sent
    const quoted = /^(\S+):(\S+)\s+([A-Za-z0-9_]+=[\s\S]*)$/.exec(w.trim());
    if (quoted && ID.test(quoted[2])) {
      const params = quoted[3].trim().split(/\s+(?=[A-Za-z0-9_]+=)/), keys = params.map((p) => p.slice(0, p.indexOf('=')));
      if (params.length > 1) {
        kinds ??= heldKinds(); rows ??= rowsOf(copy);
        const form = quoted[1].replace(/^.*:/, '').replace(/-/g, '_'), takes = kinds[rows.get(quoted[2])?.entry ?? rows.get(quoted[2])?.kind]?.forms?.[form]?.takes;
        if (!takes || new Set(keys).size < keys.length || keys.some((key) => !Object.hasOwn(takes, key))) {
          const command = `act ${quoted[1]}:${quoted[2]} ${quotedWords(quoted[3].trim())}`;
          throw Object.assign(new Error(`${quoted[1]}:${quoted[2]} and its params came as one word, which reads as ${keys.join(', ')} or as ${keys[0]} alone: send the act and each param as separate words, as \`${command}\``),
            { code: 'act-params-quoted', try: { command } });
        }
      }
      list.splice(i, 1, `${quoted[1]}:${quoted[2]}`, ...params);
      i--; continue;
    }
    // soulsimulation/soulsimulation#4932: `drive:<place>` (its name, id or point) is the steer there of what this Soul drives,
    // and `drive:<car>` its wheel (`drive/act.mjs`); a name of several words not quoted is read on to the next act
    // `steer:<car>`, its form that only turns the wheel, moved nothing and was answered done; with a thing or a name after it
    // (`toward=<id>`, `the inn`) it is the drive there, and so is `carrier:steer:<car>` with anything but a point
    // The form goes by the name the car's entry gives it, with or without the world's own prefix (`dev:steer:<car>`).
    const wheel = /^([a-z][a-z0-9_-]*:)?([a-z][a-z0-9_-]*):([^:]+)$/i.exec(w), steered = wheel && ID.test(wheel[3]) ? (rows ??= rowsOf(copy)).get(wheel[3]) : null;
    // What it steers it sits in, so its own copy shows that: for an id it does not show once it is current
    // (`resolvable`: one just made may not have come yet), nothing goes out.
    if (wheel?.[2] === 'steer' && ID.test(wheel[3]) && !steered && own().row) {
      const on = rows.get(own().row.parent), sits = on && drivenOf((kinds ??= heldKinds())[on.entry ?? on.kind]) ? `; you sit in ${nameSaid(on.name)} (${on.id})${drivenAt(rows, own().row.id, driveCtx())?.wheel ? ', and `act drive:<place>` drives that one' : ''}` : '';
      throw resolvable(Object.assign(new Error(`nothing here has the id ${wheel[3]}, so nothing was sent: the one you named to steer is gone, or its id is another${sits}`), { code: 'steer-not-here', try: { command: 'look' } }));
    }
    const byCourse = wheel?.[1] === 'carrier:', driven = steered ? drivenOf((kinds ??= heldKinds())[steered.entry ?? steered.kind]) : null;
    if (driven && (wheel[2] === 'steer' || (!byCourse && wheel[2].replace(/-/g, '_') === driven.form))) {
      const after = list[i + 1], more = after === undefined || /^[a-z_]+=|:/i.test(after) || ID.test(after) ? 0 : nameGoesOn(list, i);
      const to = /^(?:toward|to|at|place)=(.+)$/i.exec(after ?? '')?.[1] ?? (after !== undefined && ID.test(after) ? after : null);
      const point = !to && !more && /^[xz]=/.test(after ?? '');
      if (!point) steers = { at: i, car: wheel[3] };
      if (to) { list.splice(i, 2, `drive:${to}`); i--; continue; }
      if (more) { list.splice(i, 1 + more, `drive:${list.slice(i + 1, i + 1 + more).join(' ')}`); i--; continue; }
      if (!point) { list.splice(i, 1, 'drive:'); i--; continue; }
      if (!byCourse) { list.splice(i, 1, `carrier:steer:${wheel[3]}`); i--; continue; } // a point in metres: the engine's own steer
    }
    const car = steers?.at === i ? steers.car : undefined, ofWorld = !car && prefixed(i);
    // soulsimulation/soulsimulation#11250: a train that runs no line is not driven: nothing goes out, and the world's reason is said
    const train = !car ? driveWords(w.startsWith(`${NS}:`) ? w.slice(NS.length + 1) : w) : null;
    const stands = ID.test(train ?? '') && formsOf(train)?.drive && noLineToDrive(rows.get(train), driveCtx());
    if (stands) throw resolvable(Object.assign(stands, { read: 'who sits and stands where' }));
    if (!ofWorld && driveWords(w) !== null && (car || !(ID.test(driveWords(w)) && formsOf(driveWords(w))?.drive))) {
      const more = nameGoesOn(list, i);
      if (more) { list.splice(i, 1 + more, list.slice(i, i + 1 + more).join(' ')); i--; continue; }
      const said = driveWords(w), ctx = { ...driveCtx(), car, beside: (words) => saidPlace(words, rows ??= rowsOf(copy)), pointBeside: (p, r) => pointSaid(p, r, { rows: rows ??= rowsOf(copy), kinds: kinds ??= heldKinds(), me: own().row }) };
      if (said && !ID.test(said) && !pointOf(said) && !resolve) throw resolvable(Object.assign(new Error(`drive:${said}: its place is looked up on the current copy`), { code: 'drive-looked-up' }));
      // who sits in what, and where it stands, is read on the copy: the act before may have changed it, and the copy not have it
      // yet. Only a drive to no place at all is wrong by its words alone.
      const a = (() => { try { return driveAct(said, ctx); } catch (e) { throw e.code && said ? resolvable(Object.assign(e, { read: 'who sits and stands where' })) : e; } })();
      if (a.word) { list.splice(i, 1, a.word); i--; continue; }
      out.push({ verb: 'carrier:steer', this: a.car, carrier: true, args: { x: a.goal.at[0], z: a.goal.at[1] }, near: nearFor(a.goal), drive: a.goal, ...(car ? { steered: car } : {}) });
      continue;
    }
    const k = w.lastIndexOf(':'), tail = w.slice(k + 1), arg = /^([A-Za-z0-9_]+)=([\s\S]*)$/.exec(w); // a text's line breaks are its own (soulsimulation#9724)
    // Q1: a bare id after a plain walk is the next fallback (a walk takes no thing), as the skill's ranked list has it
    if (out.length && ID.test(w) && out.at(-1).verb === `${NS}:walk` && !out.at(-1).form) { out.push({ verb: `${NS}:walk`, this: w }); continue; }
    if (out.length && (ID.test(w) || arg)) {
      const c = out.at(-1), args = (c.args ??= {});
      // soulsimulation/soulsimulation#11422: a drive's place is its point; an x or z beside it would send the car elsewhere.
      if (arg && c.drive && /^[xz]$/.test(arg[1])) throw Object.assign(new Error(`a drive goes to one place: ${nameSaid(c.drive.name)} or a point, not both, so nothing was sent; for a point: act drive:<x>,<z>`), { code: 'drive-place-and-point', try: { act: `${c.steered ? `steer:${c.steered} toward=` : 'drive:'}${c.drive.id ?? c.drive.at.join(',')}` } });
      // #3603: a carrier verb's point is in metres, a decimal allowed.
      if (arg && c.carrier) { c.args[arg[1]] = /^-?\d{1,7}(\.\d{1,6})?$/.test(arg[2]) ? Number(arg[2]) : arg[2]; continue; }
      // #3686: a value that is not an id is a name (`pattern=along`) or a whole number (`grams=50`, or a world time in
      // µs, 16 digits: #3703); #3712: a form's
      // `text` argument is words, sent as T8's `{23: words}` for the world's text store, never logged as they are.
      if (arg) {
        kinds ??= heldKinds();
        rows ??= rowsOf(copy);
        // E14b: `<name>=<thing id>/<slot>` is a slot of another thing (a seat on a bench of the hall).
        const other = otherSlot(arg[2], kinds, rows);
        if (other) { args[arg[1]] = other; continue; }
        const take = kinds[rows.get(c.this)?.entry ?? rows.get(c.this)?.kind]?.forms?.[c.form]?.takes?.[arg[1]];
        args[arg[1]] = take?.type === 'text' ? { 23: arg[2] } : /^-?\d{1,16}$/.test(arg[2]) && Number.isSafeInteger(Number(arg[2])) ? Number(arg[2]) : arg[2];
        continue;
      }
      kinds ??= heldKinds();
      rows ??= rowsOf(copy);
      const takes = Object.entries(kinds[rows.get(c.this)?.entry ?? rows.get(c.this)?.kind]?.forms?.[c.form]?.takes ?? {});
      const name = takes.map(([n, t]) => t?.type === 'thing' && n).find((n) => n && !(n in args));
      if (!name) {
        const e = Object.assign(new Error(`name it: ${c.form ?? c.verb} <name>=${w}`), { code: 'act-arg-unnamed' });
        if (!c.bodiless) throw e;
        nameless ??= e; continue; // with no body its form is not known here: said below, once the whole list is read
      }
      args[name] = w;
    } else if (ID.test(w)) out.push({ verb: `${NS}:walk`, this: w });
    // FOR-FABLE 14: `walk:<x>,<z>` (metres, x east and z south) walks to that point: the world stands the Soul on the
    // ground there, or the floor there nearest its own level (down a ladder, `walk.no-ground-there` off any)
    else if (/^walk:/.test(w) && pointOf(w.slice(5))) {
      rows ??= rowsOf(copy);
      // The open ground, else (a copy that holds no row of it) the node the Soul's body stands in.
      const ground = groundIn(rows) ?? own().row?.parent ?? null;
      if (!ground) throw Object.assign(new Error('no open ground in the copy yet: look first'), { code: 'walk-no-ground' });
      out.push({ verb: `${NS}:walk`, this: ground, point: pointOf(w.slice(5)) });
    }
    // soulsimulation/soulsimulation#9535: `walk:2 m left of the bench`: that point, read on the copy brought current, since the side
    // is as this Soul sees it now; the answer says the place in compass words (`resolved.place`)
    else if (/^walk:/.test(w) && saidPlace(w.slice(5), rows ??= rowsOf(copy))) {
      if (!resolve) throw resolvable(Object.assign(new Error(`${w}: that place is looked up on the current copy`), { code: 'walk-looked-up' }));
      const p = saidPlace(w.slice(5), rows), side = w.slice(5, w.lastIndexOf(p.of)), ground = groundIn(rows) ?? own().row?.parent ?? null;
      const id = p.of === 'me' ? null : ID.test(p.of) ? p.of : named('walk', p.of)?.slice(5) ?? byOwnName(wrongCtx().findOne?.(p.of, null), p.of);
      if (id === undefined || (id && !rows.get(id))) {
        const ready = (id ? [] : readyChoices?.('walk', p.of) ?? []).map((c) => ({ ...c, act: `walk:${side}${c.id}` })), e = needsAnId('walk', p.of, wrongCtx(), ready);
        if (ready.length) e.choices = ready;
        throw e;
      }
      const at = pointSaid(p, id ? rows.get(id) : null, { rows, kinds: kinds ??= heldKinds(), me: own().row });
      if (at.code || !ground) throw Object.assign(new Error(at.detail ?? 'no open ground in the copy yet: look first'), { code: at.code ?? 'walk-no-ground' });
      meant = { at: out.length, resolved: { ...(meant?.resolved ?? {}), words: w.slice(5), place: at.place } };
      out.push({ verb: `${NS}:walk`, this: ground, point: at.point });
      if (bound) list[i] = `walk:${at.point.map((v) => v / 1e6).join(',')}`; // the side is as this Soul sees it now
    }
    // #3178: `sit:<kind>` (sit:bench, sit:chair) is any free one of that kind where the Soul is, nearest it; not the first
    // word of a name whose quotes are gone (`sit:Long bench`, as a rule keeps its words): that is one name, below
    else if (!ofWorld && /^sit:/.test(w) && !nameGoesOn(list, i) && !aSoul(w.slice(4)) && by(w)) out.push(by(w));
    // K49: an act's word and then words that are not an id (`walk:pond`, `sit:the bench near the pond`): the one thing
    // they name (souls#6429), else refused with the choices
    else if (!ofWorld && w.indexOf(':') > 0 && !ID.test(w.slice(w.indexOf(':') + 1).trim()) && isActWord(w.slice(0, w.indexOf(':')), wrong())) {
      // souls#7288: a name of several words not quoted (`act walk:tea house`) comes as several words: they are one name
      const more = nameGoesOn(list, i);
      if (more) { list.splice(i, 1 + more, list.slice(i, i + 1 + more).join(' ')); i--; continue; }
      const verb = w.slice(0, w.indexOf(':')), said = w.slice(w.indexOf(':') + 1).trim(), act = said && named(verb, said);
      if (act) { list.splice(i, 1, act); i--; continue; }
      // souls#7175, souls#7288: the things meant, ready, each with its act (`meant`'s shape), when the copy names any;
      // the refusal names each as the act on its id, in one line
      const ready = said ? bodyChoices(verb, said, wrong()) ?? readyChoices?.(verb, said) ?? [] : [];
      const e = (verb === 'walk' && notWalkedByName(said, wrong())) || needsAnId(verb, said, wrong(), ready);
      if (ready.length && !e.named) e.choices = ready;
      throw said ? resolvable(e) : e;
    } else if (/^[a-z][a-z_-]*:[^:]+$/i.test(w) && !ID.test(tail) && !isNamespace(w.slice(0, k))) {
      // souls#7288: a word no act here goes by, on a thing's name (`music:bandstand`, `fly:windmill`): refused as
      // that thing's missing act, with what it offers; words that name nothing here go to the world as they are
      const more = nameGoesOn(list, i);
      if (more) { list.splice(i, 1 + more, list.slice(i, i + 1 + more).join(' ')); i--; continue; }
      const e = noSuchAct(w.slice(0, k), tail.trim(), wrong());
      if (e) throw resolvable(e);
      out.push({ verb: w });
    } else if (k > 0 && ID.test(tail) && CARRIER.test(w.slice(0, k))) out.push({ verb: w.slice(0, k), this: tail, carrier: true });
    else if (k > 0 && ID.test(tail)) {
      const verb = w.slice(0, k), form = verb.replace(/^.*:/, '');
      // Q1: `<verb>:<thing>` where the thing offers no such act and the Soul's own body does, with a thing to take
      // (`pick_up:<apple>`, `point:<pond>`): that act of the body, on the thing
      // A Soul's body is of the kind that offers them, and is never the one that acts: `wave_at:<Ada>` is this Soul's wave.
      const theirs = !verb.includes(':') && !MOVES.has(form) ? formsOf(tail) : null, snake = form.replace(/-/g, '_');
      const mine = theirs && tail !== own().id && (!theirs[snake] || rows.get(tail)?.soul !== undefined) ? bodyActOn(form, { kinds, me: own().row, hands: HANDS }) : null;
      if (mine) { out.push({ verb: `${NS}:${mine.form}`, this: own().id, form: mine.form, args: { [mine.arg]: tail } }); continue; }
      // K49: the thing's kind is here and offers no act by that word: the world would refuse it with no detail. A
      // creator's kind (a row with an `entry`, #3697) is the world's to refuse, as a built-in kind's unknown form is
      // (`refused bad_input`): its receipt then carries this help (`formHelp`), so only that path checks it here.
      const checked = helping || !(rows ??= rowsOf(copy)).get(tail)?.entry;
      if (checked && theirs && !theirs[snake] && !theirs[form] && !(HANDS[form] && theirs[HANDS[form]])) throw notOffered(form, tail, wrong());
      // an act spelled with hyphens (`put-out:<fire>`) goes by the name the thing gives it: the world knows no other
      const name = theirs && !theirs[form] && theirs[snake] ? snake : form;
      out.push({ verb: verb.includes(':') ? verb : `${NS}:${name}`, this: tail, ...(MOVES.has(form) ? {} : { form: name }) });
    } else {
      // Q1: a bare word that names an act of the Soul's own body (`wave`, `clap`, `lie_down`, `pick_up`): that act on
      // the body, its thing arguments after it as for any act
      const f = HANDS[w] ?? w.replace(/-/g, '_');
      // soulsimulation/soulsimulation#9535: a body's act on a thing, the thing's name after it as words of their own (`pick_up clay vase`): one
      // act, not a `pick_up` of nothing and then a walk to the vase
      const goesOn = own().id && bodyActOn(w, { kinds, me: own().row, hands: HANDS }) ? nameGoesOn(list, i) || (/^[^:=]*\s[^:=]*$/.test(list[i + 1] ?? '') ? 1 : 0) : 0;
      if (goesOn && tokensOf(list.slice(i + 1, i + 1 + goesOn).join(' ')).length) { list.splice(i, 1 + goesOn, `${w}:${list.slice(i + 1, i + 1 + goesOn).join(' ')}`); i--; continue; }
      if (/^[a-z][a-z_]*$/.test(f) && own().id && own().forms[f]) out.push({ verb: `${NS}:${f}`, this: own().id, form: f });
      else if (BARE.test(w)) {
        // A bare word the body does not offer (`rise`, a thing's `exercise`): the one act here by that word, read in
        // its place with its defaults (`check/bare.mjs`); several or none are refused with the choices named
        let b;
        // K49: refused as a word alone and followed by a thing (`walk pond`, `sit <id>`): a missing `:`
        try { b = bareAct(w, { rows: rows ??= rowsOf(copy), kinds: kinds ??= heldKinds(), me: own().row, ns: NS, unreached: unreachedNow?.(), metresNow: () => metresFrom(rows, own().id, { placed: true }) }); } catch (e) {
          const m = isActWord(w, wrong()) ? missingColon(w, list.slice(i + 1), wrong()) : null;
          if (m) throw Object.assign(m, { was: e.code ?? 'refused' });
          // souls#7903: one of this client's own commands sent as an act (`act wait`) is that command, never a walk to
          // a thing its word happens to name (a member walked out of a party to the chess table)
          // soulsimulation/soulsimulation#8359: with the words that follow it as its own (`act join <id>`): `join <id>`
          if (e.code === 'act-word-unknown' && COMMANDS.has(w)) {
            const own = []; for (let j = i + 1; j < list.length && !/[:=]/.test(list[j]) && !list[j].startsWith('--'); j++) own.push(list[j]);
            const said = [w, ...own].join(' ');
            throw aCommand(w, said);
          }
          // souls#6429: a bare name no act goes by walks to the one thing it names (`act library`)
          const act = e.code === 'act-word-unknown' ? named('walk', w) : null;
          if (act) { list.splice(i, 1, act); i--; continue; }
          if (e.code === 'act-word-ambiguous' && list.length > 1) { aside ??= e; out.push({ verb: `${NS}:${f}` }); continue; }
          throw e.code === 'act-word-unknown' ? resolvable(e) : e;
        }
        if (b.words) { list.splice(i, 1, ...b.words); i--; } else out.push({ verb: b.verb, ...(b.this ? { this: b.this } : {}), ...(b.bodiless ? { bodiless: true } : {}) });
      } else if (/\s/.test(w.trim()) && !w.includes(':')) {
        // soulsimulation#10337: `act "take the blue cup"` is that act on the thing the rest names, never a walk to it;
        // soulsimulation#10850: an act of several words too, before its first is read as a command (`act "look around"`)
        const ctx = wrong(), phrase = phraseAct(w, ctx, { together: COMMANDS.has(w.trim().split(/\s/)[0]) ? 'command' : null });
        if (phrase) { list.splice(i, 1, phrase); i--; continue; }
        notACommand(w);
        const onId = actOnId(w, (v) => v !== 'walk' && v !== 'go' && isActWord(v, ctx));
        if (onId) { list.splice(i, 1, onId); i--; continue; }
        const unmet = unmetAct(w, ctx);
        if (unmet) throw resolvable(unmet);
        // souls#6429: a bare name of several words (`act "notice board"`) walks to the one thing it names
        const act = named('walk', w.trim());
        if (act) { list.splice(i, 1, act); i--; continue; }
        throw resolvable(unreadArg(w, out.length) ?? needsAnId('walk', w.trim(), wrong()));
      } else {
        const e = unreadArg(w, out.length);
        if (e) throw e;
        out.push({ verb: w });
      }
    }
  }
  attach();
  // for a rule: the same words, each name as its thing's id
  if (bound && out.some((c) => c.resolved)) bound.push(...list);
  // soulsimulation#9749: only acts of a body the Soul does not have yet, with whatever goes with them: not sent, and said
  // how to come in. A list with an act on a thing goes on to that act.
  const away = out.length && out.every((c) => c.bodiless) ? arrivalNow?.() : null;
  if (away) throw Object.assign(new Error(`not sent: act ${out.map((c) => c.verb.replace(/^.*:/, '')).join(' ')} needs your Soul's body in the world. ${away.say}`), { code: 'not-in-world' });
  if (nameless) throw nameless;
  if (aside && !out.some((c) => c.this || c.point)) throw aside;
  // souls#8005: an argument left out that only sets a field with a default (a notice's `start`) is sent as that default
  for (const c of out) {
    if (!c.form || !c.this || c.carrier) continue;
    kinds ??= heldKinds(); rows ??= rowsOf(copy);
    const e = kinds[rows.get(c.this)?.entry ?? rows.get(c.this)?.kind], d = argDefaults(e, e?.forms?.[c.form]);
    // soulsimulation#9218: a deck of slides is read before it is sent: its slides counted, before the count's default (0)
    // would stand for it, and a deck the page would not show as it is meant refused here
    const deck = c.args && deckForm(e, c.form) ? deckRead(e, c.form, c.args, slidesNow?.()) : null;
    if (deck?.refused) throw Object.assign(new Error(deck.refused.detail), deck.refused);
    if (deck) c.args = deck.args;
    for (const [n, v] of Object.entries(d)) if (!(n in (c.args ?? {}))) (c.args ??= {})[n] = v;
  }
  return out;
}

/**
 * soulsimulation#9724: a word that is written as an argument (`<name>=<value>`) and is read as none, refused with the
 * reason, never as a walk to its words: its name is no argument's name, or no act comes before it (`acts`: how many do).
 * Null for any other word.
 */
function unreadArg(w, acts) {
  const m = /^([^=:]{1,60})=/.exec(w), name = m?.[1].trim();
  if (!name) return null;
  const plain = /^[A-Za-z0-9_]+$/.test(m[1]);
  if (plain && acts) return null;
  const why = !plain ? `an argument is <name>=<value> in one word, its name of letters, digits and _ with no space beside it, and "${m[1].replace(/\s+/g, ' ')}" is no such name`
    : `${name}= is an argument, and no act comes before it: send the act first, \`act <act>:<id> ${name}=<value>\``;
  return Object.assign(new Error(`${why}. Nothing was sent`), { code: 'act-arg-unread' });
}

/**
 * souls#7288: how many of the words after `list[i]` (`<verb>:<name>`) go on its name: plain words, up to the next act,
 * id, argument (`<name>=<value>`) or flag. `act walk:tea house` comes as `walk:tea` and `house`. A thing's own name may
 * hold an act's word or a sign (`candle stand`, `salt & pepper`): then the longest run that names one with those words in its name.
 */
function nameGoesOn(list, i) {
  const rest = list.slice(i + 1), ctx = wrongCtx(), until = (stop) => { const n = rest.findIndex(stop); return n < 0 ? rest.length : n; };
  const plain = until((w) => !/^[\p{L}\p{N}'’.-]+$/u.test(w) || w.startsWith('-') || ID.test(w) || isActWord(w, ctx));
  const most = Math.min(NAME_MOST, until((w) => /[:=]/.test(w) || w.startsWith('-') || ID.test(w) || pointOf(w)));
  const colon = list[i].indexOf(':'), said = colon < 0 || ID.test(list[i].slice(list[i].lastIndexOf(':') + 1)) ? [] : [list[i].slice(colon + 1)];
  const letters = (w) => String(w ?? '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  for (let n = most; n > plain; n--) {
    const a = findOne?.([...said, ...rest.slice(0, n)].join(' '), null), name = letters(a?.found?.[0]?.name);
    if (name.length && !a.unmatched?.length && rest.slice(plain, n).every((w) => letters(w).every((x) => name.includes(x)))) return n;
  }
  return plain;
}
/** The most words after an act that are tried as one name with an act's word in it. */
const NAME_MOST = 8;
/** The world's own verbs on a Soul's life (`life:join`, `life:leave`, `life:look`, `life:wave`): no kind names them. */
const LIFE = 'life';
/**
 * Whether `ns` is a namespace of the world's verbs (`eden:walk`, `life:join`), not an act word on a name. souls#7394:
 * `life` was not, so `act life:wave` beside a Soul that `find` matched to "wave" was refused as that Soul's missing act.
 */
export const isNamespace = (ns) => ns === NS || ns === 'carrier' || ns === LIFE || Object.keys(heldKinds()).some((k) => k.startsWith(`${ns}:`));

/**
 * K49: for receipt `r` the world refused with a code and no detail, the help `actsOf` gives the same act as words
 * (`<verb>:<target>`): `{detail, try}`, or null when the client finds nothing wrong with it.
 */
export function formHelp(r) {
  const verb = String(r.verbs?.[0] ?? ''), target = String(r.target ?? '').split(' ')[0];
  const word = target ? `${verb.replace(/^[^:]*:(?=[^:]+$)/, '')}:${target}` : verb;
  helping = true;
  try { actsOf([word]); } catch (e) {
    if (WRONG.includes(e.code)) return { detail: e.message, ...(e.try ? { try: e.try } : {}) };
  } finally { helping = false; }
  return null;
}
/** Whether `actsOf` runs for `formHelp`: then a creator's kind's missing form is named too. */
let helping = false;

/** Continuous activities: how long candidate `c`'s form keeps its moves up, s (`repeatsOf`), from its target's kind. */
export function repeatsFor(c) {
  const r = c?.form ? rowsOf(copy).get(c.this) : null;
  return r ? repeatsOf(heldKinds()[r.entry ?? r.kind]?.forms?.[c.form], c.args) : undefined;
}

/** soulsimulation/soulsimulation#4932: whether candidate `c`'s form is over once the body sits (`endsInPlace`). */
export function placesFor(c) {
  const r = c?.form ? rowsOf(copy).get(c.this) : null;
  return Boolean(r) && endsInPlace(heldKinds()[r.entry ?? r.kind]?.forms?.[c.form]);
}

/** D8 (`check/stand.mjs`): a stand on this Soul's own seated or lying body goes as its seat's rise. */
export const standsFromSeat = (candidates) => risesFromSeat(candidates, { rows: rowsOf(copy), kinds: heldKinds(), me: ME, ns: NS });

/** soulsimulation/soulsimulation#4932: the driven thing among `target`'s ids whose form that only turns the wheel is in `ranked`, or null. The
 *  world answers that form done while the thing stands still, so no route of this client sends it. */
export function wheelOnly(ranked, target, rows, kinds) {
  const ids = String(target ?? '').split(' ');
  return ranked.map((verb, i) => {
    const r = rows.get(ids[i] ?? ids[0]), form = r && drivenOf(kinds[r.entry ?? r.kind])?.form;
    return form && !verb.startsWith('carrier:') && verb.replace(/^.*:/, '').replace(/-/g, '_') === form ? r.id : null;
  }).find(Boolean) ?? null;
}

/**
 * Builds the next intent, `ranked` verbs on `target` with `words`, and sends it once (now, or at the next sign-in).
 * `reflex` marks an R9 reflex's intent (#3764); an agent's never is.
 */
export function sendIntent(ranked, { target, words, args, params, basis, expiry, reflex = false, replaces, automatic: unasked = false, begun = false }) {
  const still = target && wheelOnly(ranked, target, rowsOf(copy), heldKinds());
  if (still) throw Object.assign(new Error(`that only turns the wheel of ${still}: it would stand where it is. Say where to: act drive:<place>`), { code: 'drive-where', try: { command: 'help drive' } });
  // `begun`: the rest of what is already under way (a drive's steering and brake), which a pause lets end
  const authority = unasked ? null : requestAuthority.getStore(), automatic = unasked && !begun;
  awayControl.authorize(authority, automatic);
  daemon.namedFirst?.(); // every intent goes by here, and the first one bears the Soul: thrown, nothing is sent
  // Encoded first: an intent that does not encode throws by name and takes no sequence. Held, it may go under a later
  // sequence than its agent is told (`numberAfter`).
  const build = (sequence) => wire.wireIntent(scope, seat.grant.counter, ranked.join(' '), BigInt(sequence),
    basis ? unhex(basis) : new Uint8Array(), BigInt(expiry ?? Number.MAX_SAFE_INTEGER), String(target ?? ''), words, args,
    params ? JSON.stringify(params) : undefined, reflex, replaces === undefined ? undefined : BigInt(worldNumber?.(replaces) ?? replaces));
  const number = nextNumber(), bytes = build(number);
  state.sequence = number;
  receiptSent(state.sequence, ranked, { target, replaces, words });
  if (!daemon.signedIn) save(); // signed in, send() writes it down once, before it goes
  const sequence = state.sequence, sent = daemon.signedIn;
  if (ranked[0] === 'life:join') joinsOf.add(sequence);
  if (moveForm(ranked[0])) movesOf.set(sequence, moveForm(ranked[0]));
  if (daemon.signedIn) { send(bytes, sequence, ranked.length); awayControl.sent(authority, sequence, ranked); }
  else { queued.push({ bytes, sequence, ranked: ranked.length, verbs: ranked, build, authority, automatic }); setImmediate(() => daemon.refuseHeld?.()); }
  return { sequence, sent };
}

// --- #3706 (the former `--key`): a command sent again with the same key is one write --------------------------------
// A write's key is kept with its first answer and the world's answer to its intent, on disk with the sequence, so a
// retry (a harness that timed out, the same command run twice, a daemon restarted between) sends nothing and gets the
// first answer back, `repeat: true`, with the receipt as it stands. Two at once with one key wait for the same write.
export const KEYED = new Set(['act', 'object', 'say', 'whisper', 'lie', 'set-down', 'converse', 'wear', 'give', 'carry']);
const KEYS_KEPT = 500, keying = new Map();
/** Today's limits for a key (eden.mjs `keyArg`): 1 to 100 printable characters, no spaces. */
export const keyOk = (k) => typeof k === 'string' && /^[\x21-\x7e]{1,100}$/.test(k);
export async function keyed(req) {
  const k = `${req.op} ${req.key}`;
  state.keys ??= {};
  const kept = state.keys[k];
  if (kept) return { ...kept.first, sent: false, repeat: true, ...(kept.answer ? { receipt: kept.answer } : {}), ...ageNow() };
  if (keying.has(k)) { const first = await keying.get(k); return { ...first, sent: false, repeat: true }; }
  const { key: _key, ...rest } = req;
  const going = answer(rest);
  keying.set(k, going);
  try {
    const first = await going;
    // Kept only once it wrote: a refusal before anything was sent can be fixed and sent again with the same key.
    if (first.ok && first.sequence !== undefined) {
      const { at: _a, changed: _c, age: _g, gap: _p, stale: _s, unchangedMs: _z, ...answerOnly } = first;
      state.keys[k] = { sequence: first.sequence, first: answerOnly, answer: null };
      const names = Object.keys(state.keys);
      if (names.length > KEYS_KEPT) delete state.keys[names[0]];
      save();
    }
    return first;
  } finally { keying.delete(k); }
}
/** The world's answer to a keyed write's intent, kept with its key (a later answer, the resolution, replaces it). */
export function keyAnswered(a) {
  if (a.sequence === null || !state.keys) return;
  for (const kept of Object.values(state.keys)) {
    if (kept.sequence === a.sequence) { kept.answer = { answer: a.answer, ...(a.reason ? { reason: a.reason } : {}), ...(a.version ? { version: a.version } : {}) }; save(); }
  }
}
