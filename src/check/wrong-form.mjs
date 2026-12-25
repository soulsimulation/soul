// K49 (#6191): a likely but wrong act form, caught on the owner's machine before it reaches the world, with what was
// wrong and a `try` from the client's own copy: ids from `find`, a thing's own offers. `daemon/intents.mjs` `actsOf`
// throws these; nothing is sent. The forms: a name or words where an id goes (`walk:pond`, `sit:the bench near the
// pond`), a missing `:` (`walk pond`, `sit <id>`), and an act the thing does not offer (`eat:<chair>`).
//
// `ctx` is `{ rows, kinds, me, find, findOne, extra }`: the copy's rows by id, the kind entries held here, this Soul's
// body row (or null), `find(words, verb)` → found rows as the `find` command gives them (nearest first), `findOne` the
// same search's whole answer (`found`, `tied`, `unmatched`, `read`), `extra`, the act words no kind names (the
// world's moves, the hands' words), and `hands`, the everyday words for the body's hand acts (`take`: `pick_up`).

import { nearActs, offersOf } from './offers.mjs';
import { unreachedForms } from './no-reach.mjs';
import { buildOf, rolesOf } from '../together/join.mjs';
import { metresText } from '../view/where.mjs';
import { NAME_SHOWN, nameSaid } from '../soul/clean.mjs';

const ID = /^[0-9a-f]{32}-\d+$/;
/** The most choices a refusal names. */
const CHOICES_MOST = 4;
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

/** Find's answer to `words` for act `verb`: among the things that offer it, or among all for an act of the body's own
 *  (`bodyActOn`) that none of them offers: a Soul that holds a lamp offers its own `look_at`, and is not the lamp. */
function meantBy(verb, words, ctx) {
  const form = String(verb).replace(/-/g, '_'), a = ctx.findOne?.(words, form === 'walk' ? null : form) ?? null;
  return amongAll(verb, a, ctx) ? ctx.findOne?.(words, null) ?? null : a;
}
const amongAll = (verb, a, ctx) => verb !== 'walk' && Boolean(bodyActOn(verb, ctx)) && (a?.found ?? []).every((r) => r.soul !== undefined);

/** The things `words` name for an act of the body's own, by the same rule (`meantBy`), each with that act on its id: the
 *  choices of its refusal. Null when a thing's own kind offers the act, or none is named. */
export function bodyChoices(verb, words, ctx) {
  if (!amongAll(verb, ctx.findOne?.(words, String(verb).replace(/-/g, '_')), ctx)) return null;
  const a = ctx.findOne?.(words, null), rows = (a?.found ?? []).slice(0, a?.tied || CHOICES_MOST).filter((r) => ID.test(String(r.id)) && r.id !== ctx.me?.id);
  return rows.length ? rows.map(({ id, name, metres, dir, in: at }) => ({ id, name, ...(metres !== undefined ? { metres } : {}), ...(dir ? { dir } : {}), ...(at ? { in: at } : {}), act: `${verb}:${id}` })) : null;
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
    detail: String(e.message).slice(0, 300), sent: false, ...(e.try ? { try: e.try } : {}), ...(e.choices ? { choices: e.choices } : {}) };
}

/** The acts `<verb>:<id>` on the things `words` find: those offering the verb first (`only`: those alone), never this
 *  Soul's own body. A walk takes any thing; a Soul found where none offers the verb is walked to (souls#6429). */
function actsOnFound(verb, words, { find, me }, only = false) {
  const form = String(verb).replace(/-/g, '_');
  const pick = (v) => (find?.(words, v) ?? []).filter((r) => ID.test(String(r.id)) && r.id !== me?.id);
  const offering = form === 'walk' ? null : pick(form);
  const found = !offering ? pick(null) : offering.length || only ? offering : pick(null);
  const by = (r) => (offering && !offering.length && r.soul !== undefined ? 'walk' : verb);
  return found.slice(0, CHOICES_MOST).map((r) => ({ act: `${by(r)}:${r.id}`, name: r.name }));
}

/**
 * souls#6429: `<verb>:<words>` as the one act `find` on the copy gives for them, `{act, resolved}`; null when it finds
 * none, names several or had to drop a word (`unmatched`): never a guess. A walk takes any placed row (one with a
 * distance), and of several the words fit equally, the nearest when each other is elsewhere (`nearestOf`); any other
 * verb takes a row whose kind offers it, and never one of several. `resolved` says what was meant, and how a forgiven
 * word was read (`read`).
 */
export function oneMatch(verb, words, ctx) {
  const form = String(verb).replace(/-/g, '_'), { me } = ctx;
  const a = String(words ?? '').trim() ? meantBy(verb, words, ctx) : null, row = form === 'walk' ? nearestOf(a) : a?.tied ? null : a?.found?.[0];
  if (!row || a.unmatched?.length || !ID.test(String(row.id)) || row.id === me?.id) return null;
  if (form === 'walk' && row.metres === undefined) return null;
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

/**
 * soulsimulation/soulsimulation#10337: a phrase that begins with an act's word (`take the blue cup`, `ride a bicycle`) as
 * `<verb>:<the rest>`, when something the rest names offers that act: it was read as a name, so the Soul walked to the
 * cup and the answer said done. Null for a thing whose own name has the word in it (`dance floor`), for a word that is
 * no act, and where nothing named offers it: those are read as a name, as before.
 */
export function phraseAct(words, ctx) {
  const m = /^([a-z][a-z_-]*)\s+(\S[\s\S]*)$/i.exec(String(words).trim()), verb = m?.[1].toLowerCase();
  if (!m || verb === 'walk' || !isActWord(verb, ctx)) return null;
  const a = actsOnFound(verb, m[2], ctx, true).length ? null : bodyActOn(verb, ctx) ? meantBy(verb, m[2], ctx) : { found: [] };
  if (a && (!a.found?.length || a.unmatched?.length)) return null;
  const whole = nearestOf(ctx.findOne?.(String(words).trim(), null));
  return String(whole?.name ?? '').toLowerCase().split(/[^\p{L}\p{N}]+/u).includes(verb) ? null : `${verb}:${m[2]}`;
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
  const acts = !words ? [] : ready.length ? ready.slice(0, CHOICES_MOST).map((r) => ({ act: r.act ?? `${verb}:${r.id}`, name: r.name, metres: r.metres, ...(r.dir ? { dir: r.dir } : {}) })) : actsOnFound(verb, words, ctx);
  const near = words && !acts.length ? nearNames(words, ctx) : [];
  const after = words ? `not the words "${words}"` : 'and none came after it';
  // several: the candidates in one line, the act on each id, short enough to be read whole (`answerOf` keeps 300)
  if (acts.length > 1) return helped('act-needs-an-id', `${verb}:${words} names ${acts.length} things, so nothing was sent; send one: ${line(acts)}`, acts, 'intent.not-a-form-on-a-node');
  return helped('act-needs-an-id', `${verb}:${words} is not an act: ${verb} takes an id after the colon, ${after}${said(acts, near)}`, acts, 'intent.not-a-form-on-a-node');
}

/** The names `find` gives as nearest to words that name nothing in the copy (its `near`), at most CHOICES_MOST. */
function nearNames(words, { findOne }) {
  try { return [...new Set((findOne?.(words, null)?.near ?? []).map((r) => r.name).filter(Boolean))].slice(0, CHOICES_MOST); } catch { return []; }
}

/**
 * souls#7288: `<verb>:<words>` where the verb is no act here (`music:bandstand`, `fly:windmill`) and the words name a
 * thing in the copy: refused as that thing's missing act (`notOffered`), naming what it does offer. Null when the words
 * name nothing here (the act goes to the world as it is).
 */
export function noSuchAct(verb, words, ctx) {
  const a = ctx.findOne?.(words, null), row = nearestOf(a) ?? a?.found?.[0];
  // `act join:<name>` is run as the `join` command (`joinOfAct`): of two things that go by the name none is taken, each is named with its id
  if (/^(join|leave)$/.test(verb) && a?.tied > 1) {
    const acts = a.found.slice(0, Math.min(a.tied, CHOICES_MOST)).filter((r) => ID.test(String(r.id))).map((r) => ({ command: `${verb} ${r.id}`, name: r.name, ...(typeof r.metres === 'number' ? { metres: r.metres } : {}) }));
    const e = helped('act-needs-an-id', `${verb}:${words} names ${a.tied} things, so nothing was sent; send one: ${line(acts.map((x) => ({ ...x, act: x.command })))}`, acts, 'intent.not-a-form-on-a-node');
    delete e.try; return e;
  }
  if (!row || !ID.test(String(row.id)) || row.id === ctx.me?.id || !ctx.rows.get(row.id)) return null;
  return notOffered(String(verb).replace(/-/g, '_'), row.id, ctx);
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
  const elsewhere = actsOnFound(form, '', ctx, true).filter((a) => !a.act.endsWith(`:${id}`));
  const near = nearActs(own, form, entry, ctx.kinds), offers = `${nameSaid(name)} offers no ${form} (it offers walk${own.map((o) => `, ${o.name}`).join('')})`;
  const mine = (o) => ({ act: o.act, name });
  const acts = [...near.map(mine), ...elsewhere, ...own.filter((o) => !near.includes(o)).map(mine)].slice(0, CHOICES_MOST);
  if (!near.length && !elsewhere.length) {
    const e = helped('act-not-offered', `${offers}${ctx.away ? `. An act of your Soul's own body needs it in the world. ${ctx.away.say}` : ''}`, acts, 'bad_input');
    delete e.try; return e;
  }
  // whose each act is: another thing's is said to be, since two things may go by one name
  const other = elsewhere[0] && `${elsewhere[0].act} (another thing, ${nameSaid(elsewhere[0].name)})`;
  const tries = !other ? said(acts) : near.length ? `${said(acts)}; or ${other}` : `: try ${other}`;
  return helped('act-not-offered', `${offers}${tries}`, acts, 'bad_input');
}
